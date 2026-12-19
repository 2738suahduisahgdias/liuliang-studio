"""Build an optional title on a locked, locally rendered dialogue edit.

Only the first three seconds can receive graphics. Raw text is only ever passed
to Pillow. The installed film skill validates the shot and renders a proxy.
"""
import argparse, functools, glob, hashlib, json, math, os, re, shutil, subprocess as sp
import sys, tempfile, unicodedata
from fractions import Fraction
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageColor

SHOT = Path(os.environ['LIULIANG_SKILLS'])/'liuliang-film/scripts/shot.py'
FF = ['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-n','-xerror']
LOCAL = ['-protocol_whitelist','file','-format_whitelist','mov','-i']
VENC = ['-c:v','libx264','-crf','14','-preset','veryfast','-threads','4','-pix_fmt','yuv420p']

def need(ok, text):
    if not ok:
        raise ValueError(text)

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def save(path,data):
    with path.open('x',encoding='utf-8') as f:
        json.dump(data,f,indent=2,ensure_ascii=False)

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def probe(path,stream):
    args=['ffprobe','-v','error','-protocol_whitelist','file','-format_whitelist','mov',
          '-select_streams',stream,'-show_entries',
          'stream=width,height,codec_name,time_base,avg_frame_rate,duration_ts,start_pts,channels,sample_rate:packet=pts,dts,duration,size,data_hash',
          '-of','json']
    if stream=='a':
        args+=['-show_data_hash','sha256']
    x=json.loads(sp.check_output([*args,path]))
    need(len(x['streams'])==1 and x['packets'],'缺少唯一有效音轨或画面')
    return x['streams'][0],x['packets']

def audit(path,w,h,fps,n):
    video,packets=probe(path,'v')
    tb=Fraction(video['time_base'])
    stamps=sorted(p['pts'] for p in packets)
    step=1/(fps*tb)
    need((video['width'],video['height'])==(w,h) and Fraction(video['avg_frame_rate'])==fps,
         '画面或帧率与时间线不符')
    need(len(stamps)==n and stamps[0]==0 and len(set(stamps))==n
         and abs(video['duration_ts']-step*n)<=Fraction(1,2)
         and all(abs(i*step-v)<=Fraction(1,2) for i,v in enumerate(stamps))
         and all(abs(x['duration']-step)<1 for x in packets),'帧数或逐帧时码错误')
    audio,packets=probe(path,'a')
    need(all(p.get('data_hash') and p.get('pts') is not None for p in packets),'无法核验原声包')
    return dict(stream=audio,packets=len(packets),
                packet_and_timing_sha256=hashlib.sha256(json.dumps(packets,sort_keys=True).encode()).hexdigest())

def font_path():
    choices=[(f,11) for f in glob.glob('/System/Library/AssetsV2/*/*/AssetData/PingFang.ttc')]
    choices.extend([('/System/Library/Fonts/Hiragino Sans GB.ttc',2),
                    ('/System/Library/Fonts/STHeiti Medium.ttc',1)])
    if os.getenv('EDIT_FONT'): choices.insert(0,(os.environ['EDIT_FONT'],0))
    for fn,i in choices:
        try:
            ImageFont.truetype(fn,24,index=i)
            return fn,i
        except OSError:
            pass
    raise ValueError('未找到适用的本机中文字体')

def select(ref):
    name=(ref.get('name','')+' '+ref.get('id','')).casefold()
    if re.search('弹跳|弹性|回弹|bounce|spring|冲击|鼓点',name):
        return '弹性落版'
    if re.search('拍立得|胶片|纸|film|polaroid|手账|漏光|复古|相册',name) or ref.get('library')=='travel':
        return '相纸滑入'
    if re.search('书法|国风|笔墨|水墨|毛笔|山水|ink[-_ ]',name):
        return '笔锋显字'
    if re.search('科技|立体|粒子|三维|3d|霓虹|扫描|金属|赛博|仪表|tech|neon|轨道',name):
        return '取景框聚焦'
    return '图文推入'

def lines_for(text,font,max_w):
    # Balance visual line widths, prefer punctuation boundaries and whole words.
    n=len(text)
    @functools.lru_cache(None)
    def fit(i):
        if i>=n:
            return 0,()
        options=[]
        for j in range(i+1,n+1):
            part=text[i:j].strip()
            if not part:continue
            width=font.getlength(part)
            if width>max_w:
                break
            if j<n and unicodedata.combining(text[j]):continue
            loss,rest=fit(j)
            word_break=(j<n and text[j-1].isascii() and text[j].isascii()
                        and text[j-1].isalnum() and text[j].isalnum())
            bad=j<n and (text[j] in '，。、：；！？》〉）】!?,.:;' or text[j-1] in '（《【')
            options.append((loss+1+(1-width/max_w)**2+.3*word_break+.5*bad,(part,)+rest))
        return min(options,default=(1e9,()))
    penalty,lines=fit(0)
    return lines if penalty<1e9 else ()

def lettering(text,w,h,mode):
    fn,index=font_path()
    lo,hi=5,round(min(w*.082,h*.41))
    found=None
    while lo<=hi:
        size=(lo+hi)//2
        font=ImageFont.truetype(fn,2*size,index=index)
        lines=lines_for(text,font,w*1.6)
        step=round(size*2.46)
        if lines and step*len(lines)<=1.25*h and len(lines)<=3:
            found=(size,font,lines,step)
            lo=size+1
        else:hi=size-1
    need(found,'片名过长，无法在当前画幅内清楚展示')
    size,font,lines,step=found
    width=math.ceil(max(font.getlength(x) for x in lines))+8
    mask=Image.new('L',(width,step*len(lines)))
    draw=ImageDraw.Draw(mask)
    for i,line in enumerate(lines):
        x0,y0,x1,y1=font.getbbox(line)
        xy=((width-x1-x0)/2,i*step+(step-y1-y0)/2)
        draw.text(xy,line,fill=255,font=font,stroke_width=max(0,round(size*.012)),stroke_fill=255)
    tile=Image.new('RGBA',mask.size,(28,31,38,255) if mode=='相纸滑入' else (255,255,255,255))
    if mode=='取景框聚焦':
        d=ImageDraw.Draw(tile)
        for y in range(mask.height):
            a=(y%step)/step
            c=round(48*max(0,(a-.26)/.74))
            d.line((0,y,width,y),fill=(249-c,252-c//2,255))
    tile.putalpha(mask)
    tile=tile.resize((round(width/2),round(mask.height/2)),Image.Resampling.LANCZOS)
    return tile,dict(font=font.getname(),font_size=size,lines=lines,face_index=index)

def ease(t):
    t=max(0,min(t,1))
    return 1-(1-t)**3

def graphics(w,h,title,color,mode,total,fps,dest):
    top=2*round(h*.128)
    ink,layout=lettering(title,w,top,mode)
    center=(w//2,round(top*.52))
    shade=Image.new('RGBA',(w,top))
    draw=ImageDraw.Draw(shade)
    for y in range(top):
        a=round((70 if mode=='相纸滑入' else 171)*min(1,(1-y/top)**.68*1.31))
        draw.line((0,y,w,y),fill=(9,14,26,a))
    ff=[*FF,'-f','rawvideo','-video_size',f'{w}x{top}','-pix_fmt','rgba','-framerate',str(fps),'-i','pipe:0',
        '-an','-vf',f'pad={w}:{h}:0:0:color=black@0,format=argb','-c:v','qtrle','-threads','2',dest]
    landing=min(max(1,round(fps*.46)),total//4)
    fade=min(max(1,round(fps*.28)),total//4)
    scale=min(w,h)/1080
    stroke=max(1,round(4*scale))
    with sp.Popen(ff,stdin=sp.PIPE) as p:
        try:
            for k in range(total):
                t=1 if not landing else min(1,k/landing)
                a=ease(t)
                b=1 if not fade else ease((total-1-k)/fade)
                opacity=ease(t*2.8)*b
                scene=shade.copy()
                x,y=center
                y-=round((1-b)*top*.065)
                tile=ink
                if mode=='弹性落版':
                    z=1-.23*math.exp(-4*t)*math.cos(math.pi*2*t)*(1-t)
                    tile=ink.resize((max(1,round(ink.width*z)),max(1,round(ink.height*z))),Image.Resampling.LANCZOS)
                    y-=round(.18*top*math.exp(-3*t)*math.cos(math.pi*2*t)*(1-t))
                elif mode=='图文推入':
                    x-=round((1-a)*w*.076)
                elif mode=='取景框聚焦':
                    z=.94+.06*a
                    tile=ink.resize((max(1,round(ink.width*z)),max(1,round(ink.height*z))),Image.Resampling.LANCZOS)
                elif mode=='相纸滑入':
                    y-=round((1-a)*top*.16)
                left,up=x-tile.width//2,y-tile.height//2
                right,down=left+tile.width,up+tile.height
                pen=ImageDraw.Draw(scene)
                if mode=='取景框聚焦':
                    length=max(3,round(min(top*.082,w*.029)))
                    margin=round(w*(.024+.038*(1-a)))
                    for xx,dx in [(left-margin,1),(right+margin,-1)]:
                        for yy,dy in [(up-stroke*2,1),(down+stroke*2,-1)]:
                            pen.line([(xx,yy+dy*length),(xx,yy),(xx+dx*length,yy)],fill=color,width=stroke)
                    if t<1:
                        xx=left+round(tile.width*t)
                        pen.line((xx,up,xx,down),fill=(*color,int(200*(1-t))),width=stroke)
                elif mode=='相纸滑入':
                    m=stroke*5
                    pen.rectangle((left-m,up-m,right+m,down+m),fill=(255,251,238))
                    pen.rectangle((left-m,down+m-stroke,right+m,down+m),fill=color)
                elif mode=='笔锋显字':
                    border=max(1,round(tile.width*a))
                    tile=ink.crop((0,0,border,tile.height))
                    pen.polygon([(left,down+stroke),(left+border,down+2*stroke),
                                 (left+border//4,down+stroke*3)],fill=color)
                else:
                    half=round(min(w*.075,tile.width*.36)*a)
                    pen.rounded_rectangle((x-half,down+stroke,x+half,down+3*stroke),radius=stroke,fill=color)
                scene.alpha_composite(tile,(left,up))
                if opacity<1:
                    scene.putalpha(scene.getchannel('A').point(lambda a:round(a*opacity)))
                p.stdin.write(scene.tobytes())
            p.stdin.close()
            need(p.wait()==0,'标题透明层编码失败')
        except BaseException:
            p.kill()
            raise
    layout.update(landing_frame=landing,fade_frames=fade,editable_top_rows=top)
    return layout

def run(root):
    root=root.resolve(strict=True)
    clean=root/'净剪.mp4'
    output=root/'待审.mp4'
    record=root/'电影记录.json'
    need(not (record.exists() and output.exists()),'已有合成结果，另建版本')
    params=read(root/'参数.json')
    sel=read(root/'选材.json')['items']
    ref=sel[0] if sel else {}
    timeline=root/'时间线.json'
    line=read(timeline)
    need(line['schema']=='liuliang.dialogue.v1' and (root/line['clean']).resolve()==clean.resolve(),'净剪片与时间线不匹配')
    meta=line['clean_info']
    n,w,h,fps=meta['frames'],meta['width'],meta['height'],line['fps']
    need(all(type(v)==int for v in (w,h,n,fps)) and 0<n==line['round_trip_frames']
         and line['segments'][-1]['end_frame']==n and 1<=fps<=240
         and min(w,h)>=64 and w*h<=8847360 and not (w%2 or h%2),'帧数或画幅不合规')
    title=params.get('title','')
    color=params.get('accent','#ff6031')
    need(type(title) is str and len(title)<=48,'片名限 48 字')
    title=' '.join(title.split())
    need(not any(unicodedata.category(c) in ('Cc','Cs') for c in title),'片名含不可用控制字符')
    need(type(color) is str and re.fullmatch(r'#[0-9a-fA-F]{6}',color),'强调色格式无效')
    rgb=ImageColor.getrgb(color)
    mode=select(ref) if title else '原画直出'
    baseline=audit(clean,w,h,fps,n)
    stage=Path(tempfile.mkdtemp(prefix='片头-',dir=root))
    inputs={p.name:digest(p) for p in (clean,timeline,root/'选材.json',root/'参数.json')}
    shutil.copyfile(Path(__file__),stage/'custom.py')
    count=min(n,3*fps)
    shot=dict(schema='liuliang.shot.v1',shot_id='lead',fps=fps,width=w,height=h,
              start_frame=0,end_frame=count,context_frames=0,timeline='../时间线.json',
              timeline_sha256=inputs['时间线.json'],owner='liuliang-koubo-edit',
              locked=['speech','duration','adjacent'],editable=['overlay' if title else 'picture'])
    assets=[dict(file=p,role=r,version='v1') for p,r in (
        ('custom.py','片头合成程序'),('../选材.json','仅作手法参考'),('../参数.json','主剪设置'))]
    movement=[(0,'净剪开场')]
    # The preview uses only a short base. Never substitute its audio for the master.
    base=stage/'片头基准.mp4'
    sp.run([*FF,*LOCAL,clean,'-t',f'{count/fps:.9f}','-map','0:v:0','-map','0:a:0',*VENC,
            '-c:a','copy','-movflags','+faststart',base],check=True)
    overlay=stage/'标题.mov'
    if title:
        layout=graphics(w,h,title,rgb,mode,count,fps,overlay)
        shot['locked'].append('background')
        shot.update(base=base.name,base_sha256=digest(base),base_frames=count,base_start_frame=0)
        layer,movie='overlay',overlay
        movement.extend([(layout['landing_frame'],mode),(count-1,'退场，交回真人画面')])
    else:
        layout={}
        layer,movie='picture',base
        movement.append((count-1,'保持原构图和原声'))
    events=[dict(frame=i,picture=t,sound='净剪原声原速') for i,t in movement]
    plan=dict(shot_id='lead',handoff='片头交接.json',version='v1',layer=layer,movie=movie.name,
              camera=dict(version='原片',entry='原构图进入',exit='原构图继续，无视角变化'),
              assets=assets,sound='主剪原声，不另加配乐和音效',events=events)
    save(stage/'片头交接.json',shot)
    planfile=stage/'镜头.json'
    save(planfile,plan)
    preview=stage/'预演'
    def call(*args):
        return json.loads(sp.check_output([sys.executable,'-B',SHOT,planfile,*args]))
    proof=call('--out',preview)
    checked=call('--verify',preview/'核对.json')
    need(proof['sha256']==checked['sha256'] and proof['proxy']['frames']==count,
         '交接材料或电影预演校验失败')
    candidate=stage/'候选.mp4'
    if title:
        graph=f'[0:v]settb=1/{fps},setpts=N[b];[1:v]settb=1/{fps},setpts=N[o];[b][o]overlay=alpha=straight:eof_action=pass:repeatlast=0[v]'
        sp.run([*FF,*LOCAL,clean,*LOCAL,overlay,'-filter_complex',graph,'-map','[v]','-map','0:a:0',
                *VENC,'-fps_mode','passthrough','-c:a','copy','-movflags','+faststart',candidate],check=True)
    else:
        shutil.copyfile(clean,candidate)
        need(digest(candidate)==inputs['净剪.mp4'],'无标题直出文件发生变化')
    checked_audio=audit(candidate,w,h,fps,n)
    need(checked_audio==baseline,'合成后音频包或时码不一致')
    need(all(digest(root/f)==v for f,v in inputs.items()),'制作中净剪或输入发生变更')
    report=dict(schema='liuliang.custom-film.v1',frames=n,fps=fps,size=[w,h],
        reference={k:ref.get(k) for k in ('library','id','name','source','usage','restrictions')},
        reference_use='借鉴所选案例所属类型的入场手法，以用户文字和强调色在本机重做。未嵌入库中视频或音频。' if title and ref else
                      ('未选案例，使用简洁图文入场' if title else '只作选型记录，无片名，不叠加任何图层'),
        direction=mode,title=title,accent=color,layout=layout,
        title_frames=[0,count] if title else [],visible_frames=proof.get('visible_span',[]),
        preview=str((preview/'预演.mp4').relative_to(root)),shot=str(planfile.relative_to(root)),
        technical_check=str((preview/'核对.json').relative_to(root)),inputs=inputs,
        audio_copy=True,audio_method='-c:a copy' if title else '整文件原样复制',
        audio_check=checked_audio,video_method='H.264 全画面重编码，片头区间之外无新增图层' if title else '净剪整文件字节一致',
        notes='片名固定在画面上部，需实际查看主体避让与可读时间。' if title else '保留全部净剪画面。',
        output_sha256=digest(candidate))
    save(stage/'记录.json',report)
    for p in (output,record):
        if p.exists():
            p.rename(stage/('上次未完成-'+p.name))
    candidate.rename(output)
    (stage/'记录.json').rename(record)
    print(json.dumps({k:report[k] for k in ('direction','frames','fps','audio_copy','output_sha256')},ensure_ascii=False))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('job',type=Path)
    run(parser.parse_args().job)
