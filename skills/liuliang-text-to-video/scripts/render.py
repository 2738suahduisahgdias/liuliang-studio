#!/usr/bin/env python3
"""根据 plan.json、逐镜素材清单及混音渲染 H.264/AAC，保留可追查的逐镜来源。"""
import argparse, json, math, subprocess as sp, tempfile
from functools import lru_cache
from pathlib import Path
from fx_guard import verify
import visual28
from PIL import Image, ImageDraw, ImageFont
import cv2
import numpy as np

cv2.setNumThreads(1)


def run(args):
    return sp.check_output([str(x) for x in args])


def probe(path):
    return json.loads(run(['ffprobe','-v','error','-protocol_whitelist','file','-show_streams',
                           '-show_format','-of','json',path]))


def font_path(user):
    if user:
        return user.resolve(strict=True)
    paths = [Path('/System/Library/Fonts/PingFang.ttc'),Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc')]
    paths += list(Path('/System/Library/AssetsV2').glob('*/*/AssetData/PingFang.ttc'))
    for path in paths:
        if path.is_file():
            return path
    raise ValueError('请用 --font 指定支持原文的字体')


@lru_cache(maxsize=40)
def glyph(font,idx,text,sz,max_w,fill):
    stroke = max(1,round(sz*.07))
    d = ImageDraw.Draw(Image.new('L',(1,1)))
    while sz>5:
        tf=ImageFont.truetype(str(font),sz,index=idx)
        box=d.multiline_textbbox((0,0),text,font=tf,align='center',stroke_width=stroke)
        if box[2]-box[0]<=max_w:
            break
        sz-=1
    if sz<=5:
        raise ValueError('文字过长，请分句')
    layer=Image.new('RGBA',(box[2]-box[0]+4,box[3]-box[1]+4))
    ImageDraw.Draw(layer).multiline_text((2-box[0],2-box[1]),text,font=tf,fill=fill,
                                        align='center',stroke_width=stroke,stroke_fill='#142f52')
    return np.asarray(layer)


def write_text(frame,font,idx,s,y,sz,color='#ffffff',scale=1.0):
    h,w=frame.shape[:2]
    ink=glyph(font,idx,s,sz,round(w*.86),color)
    if abs(scale-1)>.003:
        ink=cv2.resize(ink,None,fx=scale,fy=scale,interpolation=cv2.INTER_LINEAR)
    ih,iw=ink.shape[:2]
    left,top=(w-iw)//2,round(h*y-ih/2)
    if min(left,top)<0 or top+ih>h:
        raise ValueError('文字超出画面，请调整位置或拆句')
    roi=frame[top:top+ih,left:left+iw]
    a=ink[:,:,3:].astype('f')/255
    roi[:]=ink[:,:,:3]*a+roi*(1-a)


def validate(cfg,p,mode,proof):
    shots=[]
    prev=0
    for raw,entry in zip(cfg['shots'],proof,strict=True):
        x={**raw,**raw.get(mode,{})}
        start,end=x['start'],x['end']
        if not isinstance(start,int) or not isinstance(end,int) or start!=prev or end<=start:
            raise ValueError(f'{mode} 镜头缺口或重叠，应从第 {prev} 帧接续')
        prev=end
        if 'rows' in entry:x['_cards']=entry['rows']
        x['file']=entry['source']
        if not Path(x['file']).is_file():
            raise ValueError(x['file'])
        if float(x.get('in',0))<0 or not 0<float(x.get('speed',1))<=16:
            raise ValueError('检查片源入点与倍率')
        for key in ['focus','to']:
            fx,fy,z=x.get(key,[.5,.5,1])
            if not(0<=fx<=1 and 0<=fy<=1 and 1<=z<=12):
                raise ValueError(f'取景参数错误 {key}')
        if x.get('layout','full') not in ('screen','full'):
            raise ValueError('layout 请选择 screen 或 full')
        if not 0<=x.get('caption_y',.83)<=1 or not 0<=x.get('title_y',.56)<=1:
            raise ValueError('字幕或大字位置异常')
        if 'hit' in x and not (start<=x['hit']<end):
            raise ValueError('强调帧须落在本镜内')
        shots.append(x)
    if prev!=p['frames']:
        raise ValueError(f"{mode} 需覆盖 {p['frames']} 帧，现有 {prev} 帧")
    return shots


def source(x,fps):
    file=x['file']
    still=Path(file).suffix.lower() in ('.png','.webp','.jpg','.jpeg','.bmp')
    n=x['end']-x['start']
    if still:
        with Image.open(file) as im:
            im=np.asarray(im.convert('RGB'))
        for _ in range(n):
            yield im
        return
    info=probe(file)
    vid=next(t for t in info['streams'] if t['codec_type']=='video')
    w,h=vid['width'],vid['height']
    rotation=next((d.get('rotation',0) for d in vid.get('side_data_list',[]) if 'rotation' in d),0)
    if rotation%180==90:
        w,h=h,w
    filt=f"setpts=(PTS-STARTPTS)/{float(x.get('speed',1))},fps={fps}:round=near,format=rgb24"
    cmd=['ffmpeg','-nostdin','-v','error','-threads','2','-protocol_whitelist','file',
         '-ss',str(float(x.get('in',0))),'-i',file,'-map','0:v:0','-filter_threads','1',
         '-vf',filt,'-frames:v',str(n),'-an','-f','rawvideo','-']
    with sp.Popen(cmd,stdout=sp.PIPE,bufsize=10**7) as proc:
        try:
            for i in range(n):
                block=proc.stdout.read(w*h*3)
                if len(block)!=w*h*3:
                    raise ValueError(f'{file} 素材时长不足或解码失败，第 {i+1}/{n} 帧')
                yield np.frombuffer(block,np.uint8).reshape(h,w,3)
            if proc.wait():
                raise ValueError('片源解码失败')
        finally:
            if proc.poll() is None:
                proc.terminate()


@lru_cache(maxsize=1)
def base_color():
    y,x=np.mgrid[:36,:36]
    q=((x+2*y)/105)[:,:,None]
    return ((1-q)*np.array([255,246,232])+q*np.array([216,235,255])).astype(np.uint8)


def reframe(im,x,frame,w,h):
    oh,ow=im.shape[:2]
    a,b,r,s=x.get('rect',[0,0,ow,oh])
    if min(a,b)<0 or min(r,s)<1 or a+r>ow or b+s>oh:
        raise ValueError('原片取景框越界')
    k=(frame-x['start'])/max(1,x['end']-x['start']-1)
    q=.5-.5*math.cos(k*math.pi)
    v=x.get('focus',[.5,.5,1])
    fx,fy,z=[p+(t-p)*q for p,t in zip(v,x.get('to',v))]
    if x.get('layout')=='screen':
        # 原始比例留出字幕带。镜头需要局部运动时，在 rect 内按焦点放大。
        cw,ch=max(1,round(r/z)),max(1,round(s/z))
        left=a+round(fx*(r-cw))
        top=b+round(fy*(s-ch))
        cut=im[top:top+ch,left:left+cw]
        limit=round(h*(.76 if w>h else .71))
        scale=min(1,w/cw,limit/ch)
        nw,nh=max(1,round(cw*scale)),max(1,round(ch*scale))
        bg=cv2.resize(cut,(36,36),interpolation=cv2.INTER_AREA)
        bg=cv2.GaussianBlur(bg,(19,19),6)
        # 浅色边缘衔接画面色温，无暗蒙版。
        bg=cv2.addWeighted(bg,.09,base_color(),.91,0)
        layer=cv2.resize(bg,(w,h))
        l=(w-nw)//2
        t=round((limit-nh)*(.72 if h>w else .5))
        layer[t:t+nh,l:l+nw]=cv2.resize(cut,(nw,nh),interpolation=cv2.INTER_AREA if scale<1 else cv2.INTER_LINEAR)
        return layer
    m=min(r/w,s/h)/z
    cw,ch=max(1,round(w*m)),max(1,round(h*m))
    left=a+round(fx*(r-cw))
    top=b+round(fy*(s-ch))
    return cv2.resize(im[top:top+ch,left:left+cw],(w,h),interpolation=cv2.INTER_AREA if m>1 else cv2.INTER_LINEAR)


def encode(a,folder,p,mode,shots,font):
    fps=p['fps']
    short=a.short_edge
    long=round(short*16/9/2)*2
    w,h=(long,short) if mode=='wide' else (short,long)
    dest=folder/('横版.mp4' if mode=='wide' else '竖版.mp4')
    cmd=['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r',str(fps),'-i','-',
         '-protocol_whitelist','file','-i',str(a.mix.resolve()),'-map','0:v','-map','1:a:0',
         '-filter_threads','1','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
         '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
         '-c:v','libx264','-crf','17','-threads','4','-preset','veryfast','-c:a','aac','-b:a','224k',
         '-ar','48000','-movflags','+faststart','-t',str(p['frames']/fps),str(dest)]
    k=0
    cues=p['cues']
    with sp.Popen(cmd,stdin=sp.PIPE) as enc:
        try:
            for x in shots:
                wall='_cards' in x
                stream=visual28.frames(x,fps,w,h,source,write_text,font,a.index) if wall else source(x,fps)
                for f,im in enumerate(stream,x['start']):
                    frame=im if wall else reframe(im,x,f,w,h)
                    while k<len(cues) and f>=cues[k]['end']:
                        k+=1
                    if k<len(cues) and cues[k]['start']<=f and x.get('caption',True):
                        default=.86 if mode=='wide' else .80
                        write_text(frame,font,a.index,cues[k]['text'],x.get('caption_y',default),round(short*.061))
                    if x.get('title'):
                        sc=1.0
                        write_text(frame,font,a.index,x['title'],x.get('title_y',.56),round(short*.068),'#ffce37',sc)
                    enc.stdin.write(frame.data)
        finally:
            enc.stdin.close()
        if enc.wait():
            raise ValueError('输出失败')
def main(a):
    from pathlib import Path as _GuardPath
    _dst=_GuardPath(a.out).resolve()
    if '草稿' not in _dst.parts or '正式交付' in _dst.parts:
        raise ValueError('LL8_DRAFT_ONLY · 旧制作器仅可输出至草稿目录。正式制作请使用 ll_entry.py')
    p=json.loads(a.plan.read_text(encoding='utf-8-sig'))
    cfg=json.loads(a.shots.read_text(encoding='utf-8-sig'))
    cfg['base']=a.shots.resolve().parent
    if a.out.exists() or a.short_edge%2 or a.short_edge<1080:
        raise ValueError('输出目录必须是新目录，短边须为不小于 1080 的偶数')
    font=font_path(a.font)
    info=probe(a.mix.resolve(strict=True))
    audio=next((x for x in info['streams'] if x['codec_type']=='audio'),None)
    if not audio or abs(float(audio.get('duration',info['format']['duration']))-p['frames']/p['fps'])>1/p['fps']+.002:
        raise ValueError('请提供与文案时间轴等长的最终混音')
    modes=('wide','tall') if a.mode=='both' else (a.mode,)
    provenance=verify(cfg,cfg['base'],modes)
    shots={mode:validate(cfg,p,mode,provenance[mode]) for mode in modes}
    visual28.pre(cfg,p,modes,provenance,a.short_edge)
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=a.out.parent) as tmp:
        stage=Path(tmp)/'cut'
        stage.mkdir()
        for mode in modes:
            encode(a,stage,p,mode,shots[mode],font)
        (stage/'导演预检.json').write_text(json.dumps(cfg['direction'],ensure_ascii=False,indent=2))
        (stage/'effects-used.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2),encoding='utf-8')
        (stage/'sources.json').write_text(json.dumps(shots,ensure_ascii=False,indent=2),encoding='utf-8')
        if a.out.exists():
            raise FileExistsError(a.out)
        stage.rename(a.out)
    print('制作草稿', a.out)
if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    for f in ['plan','shots','mix','out','font']:
        cli.add_argument('--'+f,type=Path,required=f!='font')
    cli.add_argument('--index',type=int,default=0)
    cli.add_argument('--short-edge',type=int,default=1080)
    cli.add_argument('--mode',choices=['both','wide','tall'],default='wide')
    try:
        main(cli.parse_args())
    except (OSError,ValueError,KeyError,sp.CalledProcessError) as e:
        cli.error(str(e))
