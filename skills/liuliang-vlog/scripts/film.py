"""Edition-independent 4:3 motion template. Each frame is 1440x1080 at 30 fps."""
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
import cv2 as cv, numpy as np
import subprocess as sp, json, sys, os, math, tempfile
cv.setNumThreads(2)
W,H,F=1440,1080,30
ink='#112d35'; lake='#076a70'; cream='#fff6da'; red='#cb422c'; gold='#ffd95b'
fontdir=Path('/System/Library/Fonts')
def _find_font(name, idx):
    candidates = [
        fontdir / name,
        Path('/Library/Fonts') / name,
        Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'),
        Path('/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc'),
        Path('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'),
        Path('C:/Windows/Fonts/msyh.ttc'),
    ]
    for cand in candidates:
        if cand.is_file():
            try:
                return cand, idx if cand.parent == fontdir else 0
            except OSError:
                continue
    raise FileNotFoundError(f'未找到可用中文字体（{name}），请通过 LIULIANG_FONT 指定字体文件路径')
@lru_cache(180)
def font(n,kind='cn'):
    name,idx={'cn':('Hiragino Sans GB.ttc',2),'light':('Hiragino Sans GB.ttc',0),'roman':('Avenir Next.ttc',8),'jp':(next(fontdir.glob('* W7.ttc'),fontdir/'Hiragino Sans GB.ttc').name if fontdir.is_dir() else 'Hiragino Sans GB.ttc',0),'mono':('Menlo.ttc',1),'it':('Avenir Next.ttc',9)}[kind]
    custom=os.environ.get('LIULIANG_FONT')
    if custom:return ImageFont.truetype(custom,n)
    path, use_idx = _find_font(name, idx)
    return ImageFont.truetype(str(path),n,index=use_idx)
def tx(d,x,y,s,n,color=ink,kind='cn',maxw=0,anchor='lm'):
    f=font(n,kind)
    if maxw:
        while f.getlength(s)>maxw and n>25:
            n-=1;f=font(n,kind)
        if f.getlength(s)>maxw: raise ValueError('Shorten this line: '+s)
    d.text((x,y),s,font=f,fill=color,anchor=anchor)
def ease(t):
    u=min(1,max(t,0));return u*u*(3-2*u)
def paste(bg,ov,x,y,a=1):
    x,y=round(x),round(y);h,w=ov.shape[:2];i=max(0,-y);j=max(0,-x);h=min(h,H-y);w=min(w,W-x)
    if i>=h or j>=w or a<=0:return
    b=bg[y+i:y+h,x+j:x+w];v=ov[i:h,j:w]
    if ov.shape[2]==4:
        mat=v[:,:,3:4].astype('float32')*(a/255.)
        b[:]=b*(1-mat)+v[:,:,:3]*mat
    elif a>=1:b[:]=v
    else:cv.addWeighted(v,a,b,1-a,0,dst=b)
def layer(sz):
    im=Image.new('RGBA',sz);return im,ImageDraw.Draw(im)
def finish(im):return cv.cvtColor(np.asarray(im),cv.COLOR_RGBA2BGRA)
def media(q,N,w=W,h=H):
    """Decode orientation first. Anchor is the fraction of discarded space above/left."""
    path=Path(q['path'])
    if not path.is_file():raise FileNotFoundError(path)
    x,y=q.get('anchor',[.5,.5])
    if min(x,y)<0 or max(x,y)>1:raise ValueError('anchor must be 0..1')
    still=path.suffix.lower() in ('.jpg','.jpeg','.png','.webp')
    args=['ffmpeg','-v','error','-nostdin','-threads','2','-filter_threads','1']
    if q.get('start',0):args+=['-ss',str(q['start'])]
    vf=f"fps=30,scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h}:(iw-ow)*{x}:(ih-oh)*{y},setsar=1"
    if q.get('lut'):
        lut_esc = str(q['lut']).replace('\\', '\\\\').replace(':', '\\:').replace("'", "\\'")
        vf += f",scale=in_color_matrix=bt2020:out_color_matrix=bt709,format=gbrp,lut3d='{lut_esc}',scale=out_color_matrix=bt709"
    sz=w*h*3
    with sp.Popen(args+['-i',str(path),'-an','-map','0:v:0','-vf',vf,'-frames:v',str(1 if still else N),'-pix_fmt','bgr24','-f','rawvideo','-'],stdout=sp.PIPE) as p:
        for k in range(N):
            if not still or not k:
                b=p.stdout.read(sz)
                if len(b)!=sz: raise RuntimeError(f'{path}: needs {N} frames, got {k}')
                z=np.frombuffer(b,np.uint8).reshape(h,w,3)
            yield z.copy()
        if p.wait(): raise RuntimeError(str(path))
def thumb(q):
    return list(media(q,1,432,324))[0]
def film_jump(frame,n,tiles,total=32):
    """Three moving perforated strips, indexed central frame lifted in front of film."""
    if n>=total:return frame
    u=n/(total-1);p=ease((u-.34)/.66)
    canvas=np.zeros_like(frame);canvas[:]=(187,216,230)
    for r in (-1,0,1):
        cy=540+r*357
        shift=round((1-ease(u/.46))*(450 if r==0 else -640)*(1 if r!=1 else -.7))
        cv.rectangle(canvas,(0,cy-171),(W,cy+171),(22,22,19),-1)
        for j in range(-4,5):
            x=720+shift+j*378
            if x<-190 or x>W+190:continue
            cell=tiles[(r*4+j+len(tiles)+2)%len(tiles)]
            paste(canvas,cv.resize(cell,(356,267)),x-178,cy-134,.86)
            cv.putText(canvas,f'{(j+8)+(r+1)*9:02} A',(x-169,cy-136),cv.FONT_HERSHEY_SIMPLEX,.32,(72,147,209),1,cv.LINE_AA)
            for dx in range(-176,176,42):
                for sy in (cy-154,cy+154):
                    cv.rectangle(canvas,(x+dx,sy-7),(x+dx+23,sy+7),(199,223,234),-1,cv.LINE_AA)
        if not r:cx=720+shift
    if p:canvas=cv.convertScaleAbs(canvas,alpha=1-.53*p)
    w=round(356+(W-356)*p);h=round(w*.75)
    cx=round(cx+(720-cx)*p)
    cy=round(540-106*math.sin(math.pi*p))
    x=cx-w//2;y=cy-h//2
    m=round(4+16*math.sin(p*math.pi))
    if p:cv.rectangle(canvas,(x-m+12,y-m+22),(x+w+m+12,y+h+m+22),(28,21,17),-1)
    cv.rectangle(canvas,(x-m,y-m),(x+w+m,y+h+m),(188,238,255),-1)
    paste(canvas,cv.resize(frame,(w,h)),x,y)
    flash=math.exp(-((u-.46)/.068)**2)
    if flash>.02:
        canvas=cv.add(canvas,(12*flash,35*flash,57*flash,0))
    return canvas
def card(item):
    title,where,info,tag=item['title'],item['where'],item['info'],item['tag']
    im,d=layer((790,202)); col=lake if item.get('type')!='drink' else red
    d.rounded_rectangle((6,7,784,198),radius=13,fill=(12,17,18,102))
    d.rounded_rectangle((0,0,778,190),radius=13,fill=cream)
    d.rounded_rectangle((0,0,778,54),radius=12,fill=col)
    d.rectangle((0,28,778,54),fill=col)
    for xx in range(580,768,25):d.rectangle((xx,18,xx+12,34),fill=cream)
    tx(d,22,25,where,29,'white','cn',554)
    tx(d,23,98,title,50,ink,item.get('font','cn'),536)
    d.rounded_rectangle((568,69,755,124),radius=9,fill=gold)
    tx(d,662,96,tag,31,ink,item.get('tagfont','roman'),175,'mm')
    tx(d,23,155,info,34,ink,item.get('infofont','cn'),728)
    return finish(im)
def tint(im,amount=.25):
    return cv.addWeighted(im,1-amount,np.zeros_like(im),amount,0)
def guide(g):
    im,d=layer((1440,566))
    d.rectangle((0,6,1440,566),fill=cream)
    for x in range(0,1450,36):d.ellipse((x-5,0,x+5,12),fill=cream)
    d.line((62,48,1378,48),fill=ink,width=3)
    d.rectangle((64,79,77,122),fill=red)
    tx(d,101,97,g['section'],51,ink,'cn',920)
    for i in range(9):
        x=1102+i*7;d.line((x,117,x+16,82),width=3,fill=red)
    tx(d,1376,102,g['index'],36,red,'mono',422,'rm')
    lines=g['rows']
    if not 1<=len(lines)<=3:raise ValueError('Split into guide pages of at most three rows each')
    for j,(label,desc,tag) in enumerate(lines):
        y=146+j*121 if len(lines)==3 else 173+j*165
        d.line((62,y,1378,y),fill='#bdb595',width=2)
        tx(d,64,y+39,label,41,ink,'cn',1003)
        tx(d,64,y+93,desc,35,lake,'light',1009)
        if tag:
            x=1112
            d.rounded_rectangle((x,y+25,1377,y+99),radius=9,fill=red if '推荐' in tag or '回访' in tag else ink)
            tx(d,(x+1377)//2,y+60,tag,34,cream,'cn',250,'mm')
    if g.get('mark')=='water':
        # Dry-ink stamp. The waves are drawn at video resolution.
        stamp,pen=layer((316,316))
        for r,b in [(150,6),(138,2)]:
            pen.ellipse((158-r,158-r,158+r,158+r),outline=red,width=b)
        for y0 in (84,101,209,226):
            pts=[(x,y0+6*math.sin((x-79)*math.pi/26)) for x in range(72,246)]
            pen.line(pts,width=5,fill=red)
        tx(pen,158,137,g['port'],40,red,'roman',225,'mm')
        tx(pen,158,180,g['date'],29,red,'mono',218,'mm')
        im.alpha_composite(stamp.rotate(12,resample=Image.Resampling.BICUBIC),(1055,170))
    tx(d,1376,539,g.get('footer',''),25,ink,'cn',1300,'rm')
    pix=finish(im)
    # Subtle grain, fixed in page coordinates.
    noise=np.random.default_rng(1967).normal(0,2,(566,W,1))
    pix[:,:,:3]=np.clip(pix[:,:,:3].astype(np.int16)+noise,0,255)
    return pix
def bar(label):
    im,d=layer((1440,102));d.rectangle((0,0,1439,101),fill=(10,25,32,234))
    for x in range(15,1450,43):
        d.rounded_rectangle((x,9,x+22,23),radius=3,fill=cream)
    tx(d,55,64,label['episode'],34,gold,'cn',470)
    tx(d,1383,64,label['title'],39,cream,'cn',825,'rm')
    return finish(im)
def subtitle(t):
    im,d=layer((1440,94));w=font(54).getlength(t)+54
    d.rounded_rectangle(((1440-w)/2,0,(1440+w)/2,88),radius=5,fill=(21,28,27,230))
    tx(d,720,42,t,54,cream,'cn',1310,'mm');return finish(im)
def soundtrack(config,n,dest):
    sr=48000; count=n*1600;mix=np.zeros((count,2),dtype=np.float32)
    for track in config['audio']:
        start=round(track.get('at',0)*sr)
        total=min(count-start,round(track.get('duration',n/30)*sr))
        if total<=0 or start<0:raise ValueError('Invalid audio boundaries')
        b=sp.check_output(['ffmpeg','-v','error','-nostdin','-ss',str(track.get('start',0)),'-i',track['path'],'-map','0:a:0','-vn','-t',str(total/sr),'-ar','48000','-ac','2','-f','f32le','-'])
        v=np.frombuffer(b,'<f4').reshape(-1,2).copy()[:total]
        if len(v)<total-3600:raise ValueError('Audio too short '+track['path'])
        fi,fo=track.get('fade',[.012,.08])
        for arr,duration in ((v,fi),(v[::-1],fo)):
            k=min(len(arr),round(sr*duration))
            if k:arr[:k]*=np.linspace(0,1,k)[:,None]
        for t0,t1,db in track.get('duck',[]):
            at=(np.arange(len(v))+start)/sr
            gate=np.clip(np.minimum(at-t0,t1-at)/.14,0,1)
            v*=1-(1-10**(db/20))*gate[:,None]
        mix[start:start+len(v)]+=v*10**(track.get('db',0)/20)
    peak=np.max(abs(mix))
    if not .001<peak<10:raise ValueError('Check audio levels')
    mix*=min(1,.955/peak)
    mix.astype('<f4').tofile(dest)
def validate(data):
    parts=data['shots']; count=sum(x['frames'] for x in parts)
    if not parts or any(type(q['frames'])!=int or q['frames']<=0 for q in parts):raise ValueError('Use positive whole frame counts')
    pages=data.get('guide',[])
    if pages:
        previous=0
        for i,g in enumerate(pages):
            if g['in']!=previous or not g['in']<g['out']<=count:raise ValueError('Page gap/overlap at '+str(previous))
            previous=g['out']
            g.setdefault('index',f'{i+1:02}  /  {len(pages):02}')
            if ''.join(g['index'].split())!=f'{i+1:02}/{len(pages):02}':raise ValueError('Page number mismatch; omit index to derive it')
            if g.get('mark')=='water' and any(tag for _,_,tag in g['rows']):raise ValueError('The stamp needs an empty right margin')
        if previous!=count:raise ValueError('Guide must cover the last frame')
    jumps=data.setdefault('jumps',[g['in'] for g in pages] if pages else [0])
    length=data.get('jump_frames',32)
    if length<2 or any(n<0 or n+length>count for n in jumps) or any(b-a<length for a,b in zip(jumps,jumps[1:])):raise ValueError('Invalid jump length or timing')
    if any(p['in'] not in jumps for p in pages):raise ValueError('Move jumps with each guide page')
    size=len(data.get('tiles',parts))
    if not size:raise ValueError('No film cells')
    for q in parts:
        if q.get('wide_box') and any(not 0<=n<size for n in q.get('wings',[3,4])):raise ValueError('Specify two valid wings indices for wide_box')
    for i in data.get('cards',[]):
        if not 0<=i['in']<i['out']<=count:raise ValueError('Card is outside the edit')
    for a,b,s in data.get('captions',[]):
        if not 0<=a<b<=count or not s:raise ValueError('Caption is outside the edit or empty')
    if not data.get('audio'):raise ValueError('Supply the intended audio')
    return count
def render(data,output):
    validate(data)
    parts=data['shots'];count=sum(x['frames'] for x in parts)
    if output.exists():raise FileExistsError(output)
    if not count or min(q['frames'] for q in parts)<1:raise ValueError('Empty shot')
    layers=[(x,card(x)) for x in data.get('cards',[])]
    subtitles=[(a,b,subtitle(s)) for a,b,s in data.get('captions',[])]
    pages=[(x,guide(x)) for x in data.get('guide',[])]
    top=bar(data) if pages else None
    tiles=[thumb(x) for x in data.get('tiles',parts)]
    jumps=data.get('jumps',[0]);jump_length=data.get('jump_frames',32)
    with tempfile.TemporaryDirectory() as temp:
        pcm=Path(temp)/'mix.f32';soundtrack(data,count,pcm)
        cmd=['ffmpeg','-v','error','-nostdin','-n','-f','rawvideo','-pix_fmt','bgr24','-s','1440x1080','-r','30','-i','-','-f','f32le','-ar','48000','-ac','2','-i',str(pcm),'-c:v','libx264','-crf','16','-preset','veryfast','-threads','5','-pix_fmt','yuv420p','-c:a','aac','-b:a','224k','-movflags','+faststart',str(output)]
        proc=sp.Popen(cmd,stdin=sp.PIPE)
        f=0
        try:
            for part in parts:
                for k,img in enumerate(media(part,part['frames'])):
                    if pages:
                        offset=round(652*part.get('window',.45))
                        sky=img[offset:offset+428].copy()
                        if not 0<=offset<=652:raise ValueError("window must be 0..1")
                        if part.get('wide_box'):
                            sky=np.full((428,W,3),19,dtype="uint8")
                            sky[:,436:1004]=cv.resize(img,(568,428))
                            left,right=part.get('wings',[3,4])
                            sky[0:428,:420]=cv.resize(tiles[left],(570,428))[:,75:495]
                            sky[0:428,1020:]=cv.resize(tiles[right],(570,428))[:,75:495]
                        img[100:528]=sky
                        img[:100]=0;img[528:]=0
                        paste(img,top,0,0)
                        for g,graphic in pages:
                            if g['in']<=f<g['out']:paste(img,graphic,0,514)
                    for j in jumps:
                        if 0<=f-j<jump_length:
                            if pages:
                                # Anchor the moving film in the photo window; type stays sharp.
                                pane=img[102:514].copy()
                                movie=np.pad(pane,((334,334),(0,0),(0,0)),mode='edge')
                                roll=film_jump(movie,f-j,tiles,jump_length)
                                img[102:514]=roll[334:746]
                            else:img=film_jump(img,f-j,tiles,jump_length)
                    for item,graphic in layers:
                        if item['in']<=f<item['out']:
                            u=ease((f-item['in'])/7)*ease((item['out']-f)/5)
                            x,y=item.get('pos',[48,48])
                            paste(img,graphic,x-68*(1-u),y,u)
                    for a,b,v in subtitles:
                        if a<=f<b:paste(img,v,0,945)
                    proc.stdin.write(img.tobytes());f+=1
        finally:
            proc.stdin.close();ret=proc.wait()
        if ret or f!=count:raise RuntimeError(f'encode stopped at {f}/{count}')
        import sys as _sys
        from pathlib import Path as _Path
        _sys.path.insert(0,str(_Path(__file__).resolve().parent))
        from ll_av_gate import require_output
        require_output(output,cuts=[sum(q['frames'] for q in parts[:i])/30 for i in range(1,len(parts))])
        print(output.name,count,round(count/30,3))
if __name__=='__main__':
    if sys.argv[1]=='--check':
        cfg=Path(sys.argv[2]).resolve();os.chdir(cfg.parent)
        data=json.loads(cfg.read_text())
        print('layout OK, frames:',validate(data))
        for item in data['shots']+data['audio']+data.get('tiles',[]):
            for name in ('path','lut'):
                if name in item and not Path(item[name]).is_file():raise FileNotFoundError(item[name])
        print('sources present, check actual playback separately')
        sys.exit(0)
    cfg=Path(sys.argv[1]).resolve();out=Path(sys.argv[2]).resolve()
    os.chdir(cfg.parent)
    render(json.loads(cfg.read_text()),out)




