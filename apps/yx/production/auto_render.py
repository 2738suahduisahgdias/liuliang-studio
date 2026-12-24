"""预演和逐帧合成共用同一模型、取景和版式。"""
import math
import json
import re
from pathlib import Path
import sys
import subprocess as sp
import itertools
from functools import lru_cache
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFont
sys.path.insert(0,str(Path(__file__).resolve().parent))
from film_plan import SIZES,save
from scene_lang import describe,Model,clamp,ease,mix
from auto_design import pose

ROOT=Path.cwd()
SONG='/System/Library/Fonts/Supplemental/Songti.ttc'
HEI=str(next(Path('/System/Library/AssetsV2/com_apple_MobileAsset_Font7').glob('*/AssetData/PingFang.ttc'),SONG))

def read(f):return json.loads(Path(f).read_text())
@lru_cache(100)
def font(size,bold=False):
    return ImageFont.truetype(SONG if bold else HEI,size,index=1 if bold else 0)

def print_map(layers):
    im=Image.new("RGB",(2000,2000),"#fff4e3")
    d=ImageDraw.Draw(im)
    for cmd,a,c in layers:
        if cmd=="ink_poly":d.polygon([(x*2,y*2) for x,y in a],fill=c)
        elif cmd=="ink_text":
            x,y,size,label=a
            d.text((2*x,2*y),label,font=font(int(2*size)),anchor='mm',fill=c)
        else:
            x,y,X,Y=a
            (d.ellipse if cmd=="ink_oval" else d.rectangle)((2*min(x,X),2*min(y,Y),2*max(x,X),2*max(y,Y)),fill=c)
    im.save('print.ppm')

@lru_cache(100)
def concept_font(size,bold):
    # 使用简体中文字形，按字体实有字重选择，保留没有苹方的机器上的回退。
    try:return ImageFont.truetype(HEI,size,index=11 if bold else 7)
    except OSError:return font(size,bold)


class ConceptLayers(list):
    """只在一键广告文字侧调整易受棚灯影响的中间调。整个镜头固定字色。"""
    def __init__(self,w,h,bg,clip=False):
        super().__init__()
        wide=w/h>1.24
        self.dark_ink=np.dot(bg,[.299,.587,.114])>=128
        self.color='#15141b' if self.dark_ink else '#fff9ee'
        # 和 framing 的最紧构图共用安全界：主体最左 .393w，最上 .3585h。
        edge=.392 if wide else .357
        extent=int((w if wide else h)*edge)
        size=(extent,h) if wide else (w,extent)
        self.area=(0,0,*size)
        ramp=[round(255*ease((extent-i)/(.042*w if wide else .026*h))) for i in range(extent)]
        self.fade=Image.new("L",(extent,1) if wide else (1,extent))
        self.fade.putdata(ramp)
        self.fade=self.fade.resize(size,Image.Resampling.NEAREST)
        # 近景可能从任一侧越出画幅。将独立字区裁出，禁止运动中的物体透到文字后面。
        self.panel=None
        if clip:
            ramp=Image.linear_gradient("L").resize(size,Image.Resampling.BILINEAR)
            rgb=tuple(int(v) for v in bg)
            self.panel=Image.composite(Image.new("RGB",size,tuple(round(v*.82) for v in rgb)),
                                       Image.new("RGB",size,rgb),ramp)
        # 在本来清晰的背景上保持原色，亮度接近文字时连续加强衬底。
        if self.dark_ink:
            self.tint=(255,249,240)
            self.opacity=[round(255*clamp((168-y)/max(1,250-y),0,.7)) for y in range(256)]
        else:
            self.tint=(18,17,27)
            self.opacity=[round(255*clamp((y-74)/max(1,y-18),0,.78)) for y in range(256)]

    def shade(self,im):
        if self.panel is not None:
            im.paste(self.panel,self.area)
        area=im.crop(self.area)
        mask=ImageChops.multiply(area.convert("L").point(self.opacity),self.fade)
        im.paste(self.tint,self.area,mask)


HEADLINE_TRACKING=.035
MEASURE=re.compile(r'(?<![a-zA-Z0-9])(?:(?:最高|最大|最小|最长|长达|约|至多|至少|可达)\s*)?[±+\-]?\d+(?:\.\d+)?'
                   r'(?:\s*[至到~～—–-]\s*\d+(?:\.\d+)?)?\s*'
                   r'(?:[A-Za-z]+(?:/[A-Za-z]+)?|英寸|毫米|厘米|千米|公里|毫升|小时|分钟|秒|毫秒|千克|英里|千瓦时|千瓦|升|克|倍|米|天|%|％|℃|°)')
QUALIFIER=re.compile(r'示意|演绎|选装|选配|视配置|仅限|需搭配|以.+为准|条件下|非实测|不代表|仅适用|仅高配|特定配置|因.+而异|^[（(]')

@lru_cache(128)
def headline_width(text):
    # 与逐字绘制共用相同的字距和字宽，避免按字符数估计混排标题。
    face=concept_font(100,True)
    return sum(face.getlength(c) for c in text)/100+max(0,len(text)-1)*HEADLINE_TRACKING


@lru_cache(128)
def headline_rows(text,wide):
    text=" ".join(text.split())
    if not text:return ()
    length=headline_width(text)
    # 显式分隔、括号内限定和独立量值优先成行。长句仍由下方宽度约束处理。
    breaks={m.end() for m in re.finditer(r'[|｜]\s*',text) if m.end()<len(text)}
    suffix=re.search(r'[（(][^（）()]*[）)]$|[^，。；·｜|,（(]+$',text)
    if suffix and suffix.start() and QUALIFIER.search(suffix.group().strip()):
        breaks.add(suffix.start()+len(suffix.group())-len(suffix.group().lstrip()))
    quantity=MEASURE.search(text)
    if quantity and len(breaks)<2:
        start=quantity.start()
        tail=text[quantity.end():].lstrip()
        if start>=2 and text[:start].strip()[-1:] not in ('（','(') and (
                not tail or tail.startswith(('｜','|','（','(','，','·',','))):
            breaks.add(start)
        elif not start and len(tail)>=3 and tail[0] not in '｜|，。,、·':
            breaks.add(len(text)-len(tail))
    target=min(3,max(1+len(breaks),math.ceil(length/(8.2 if wide else 11.8))))
    if target<=1:return (text,)
    # 以型号、数字和单位为整体。只有连续长串无法保持可读字号时才允许在词内换行。
    patterns=(r'[A-Za-z0-9]+(?:[./:+×\-][A-Za-z0-9]+)*',MEASURE)
    protected={i for pattern in patterns for m in re.finditer(pattern,text)
               for i in range(m.start()+1,m.end())}
    close='，。！？、：；·）》」】”’％%℃°,.:;!?)]|｜/／—'
    def penalty(i):
        left,right=text[:i].rstrip(),text[i:].lstrip()
        if right[0] in close or left[-1] in '（《「【“‘([':return 100
        if i in protected:return 9
        if left[-1] in close or text[i-1].isspace():return 0
        return .45 if left[-1].isascii()!=right[0].isascii() else 1
    cuts={i:penalty(i) for i in range(1,len(text)) if text[i]!=' '}
    # 上限 28 个字符，枚举至多两处断行，平衡行宽并优先沿标点或空格断开。
    face=concept_font(100,True)
    prefix=[0.]
    for c in text:prefix.append(prefix[-1]+face.getlength(c)/100+HEADLINE_TRACKING)
    best,rows=math.inf,(text,)
    for count in range(1,4):
        for split in itertools.combinations(cuts,count-1):
            spans=tuple(zip((0,)+split,split+(len(text),)))
            sizes=[prefix[b-int(text[b-1]==' ')]-prefix[a]-HEADLINE_TRACKING for a,b in spans]
            overflow=max(0,max(sizes)-(11.4 if wide else 14.6))
            cost=(abs(count-target)*5+max(sizes)-min(sizes)+2*sum(cuts[i] for i in split)
                  +overflow**2*3+15*len(breaks.difference(split)))
            if cost<best:
                best=cost
                rows=tuple(text[a:b].strip() for a,b in spans)
    return rows


def headline_lines(text,w,h):
    """数据和主句分层，保留限定词与单位，字号按实际字宽和可用高度收敛。"""
    wide=w/h>1.24
    scale=min(w,h)
    rows=[s.rstrip("｜|").strip() for s in headline_rows(text,wide)]
    rows=[r for r in rows if r]
    if not rows:return []
    primary=next((i for i,r in enumerate(rows) if MEASURE.search(r) and not QUALIFIER.search(r)),0)
    limits=[]
    for i,row in enumerate(rows):
        if i==primary:
            preferred=.117 if MEASURE.search(row) else .094
        elif QUALIFIER.search(row):
            preferred=.045
        else:
            preferred=.065
        limits.append(min(preferred,(.31*w if wide else .82*w)/scale/max(.01,headline_width(row))))
    for i,cap in enumerate(limits):
        if i!=primary:limits[i]=min(cap,max(.044,.83*limits[primary]))
    gap=.022
    total=sum(limits)+gap*(len(rows)-1)
    k=min(1.,(.79 if wide else .303)*h/scale/total)
    top=-total*k/2
    lines=[]
    for i,(row,cap) in enumerate(zip(rows,limits)):
        lines.append((row,top+cap*k/2,cap*k,HEADLINE_TRACKING,i==primary))
        top+=(cap+gap)*k
    return lines


def lettering(program,w,h,bg,headline="",*,clip=False):
    # 横屏左右排，窄画幅上下排；按字宽缩放，每一行独立入画。
    wide=w/h>1.24
    scale=min(w,h)
    x=w*(.208 if wide else .5)
    y=h*(.49 if wide else .224)
    color='#fff4df' if np.dot(bg,[.2126,.7152,.0722])<135 else '#211925'
    layers=[]
    lines=[(program["product"],-.109,.030,.20,False),(program["brand"],0,.115,.095,True),(program["tagline"],.131,.042,.09,False)]
    concept=bool(program.get("concept"))
    if concept:
        layers=ConceptLayers(w,h,bg,clip)
        color=layers.color
        # 窄屏取上方留白，方屏也须给最后一行和入场运动留下余量。
        x=w*(.204 if wide else .5)
        y=h*(.48 if wide else .18)
        if headline:
            lines=headline_lines(headline,w,h)
        else:
            compact=not wide and h/w<1.3
            lines=[(program["product"],-.085 if compact else -.102,.038,.08,False),
                   (program["brand"],0,.099,.022,True),
                   (program["tagline"],.083 if compact else .107,.049,.054,False)]
            if program["concept"]=="research" and any(s[0] for s in lines):
                lines.append(("非官方 · 概念演绎" if any(s.get("footage") for s in program.get("shots",[])) else "非官方 · 三维概念演绎",.142 if compact else .188,.030,.043,False))
    elif headline:lines=[(headline,0,.065,.047,True)]
    for i,(label,dy,cap,space,bold) in enumerate(lines):
        if not label:continue
        def display(size):
            return concept_font(size,bold) if concept else font(size,bold)
        face=display(100)
        width=sum(face.getlength(ch) for ch in label)+(len(label)-1)*100*space
        area=(.31 if wide else .82) if concept else (.305 if wide else .75)
        size=max(6,int(min(scale*cap,w*area*100/width)))
        face=display(size)
        gap=size*space
        width=sum(face.getlength(ch) for ch in label)+(len(label)-1)*gap
        image=Image.new("RGBA",(int(width)+2*size,2*size))
        d=ImageDraw.Draw(image)
        pos=size
        for ch in label:
            d.text((pos,size),ch,anchor='lm',fill=color,font=face)
            pos+=face.getlength(ch)+gap
        ink=image.getbbox()
        if not ink:continue
        image=image.crop(ink)
        start=.008*i if concept else .04+.055*i
        layers.append((image,round(x-image.width/2),round(y+dy*scale-image.height/2),start))
    return layers

def composite(rgb,size,layers,u):
    if not layers:return rgb
    im=Image.frombytes("RGB",size,rgb)
    concept=isinstance(layers,ConceptLayers)
    if concept:layers.shade(im)
    for image,x,y,a in layers:
        # 从切镜第一帧就能阅读，保留轻微错落的上移动势。长镜也不延迟声明。
        k=.91+.09*ease((u-a)/.074) if concept else ease((u-a)/.31)
        if k<=0:continue
        mask=image.getchannel('A')
        if k<1:mask=mask.point(lambda v:v*k)
        rise=.081 if concept else .031
        im.paste(image,(x,y+round((1-k)*min(size)*rise)),mask)
    return im.tobytes()

CORNERS=np.array(list(itertools.product([-.5,.5],repeat=3)))
def bounds(parts):
    r=np.asarray([a[3] for a in parts]).reshape(-1,3,3)
    size=np.asarray([a[2] for a in parts])
    o=np.asarray([a[1] for a in parts])
    return ((CORNERS*size[:,None,:])@r.transpose(0,2,1)+o[:,None,:]).reshape(-1,3)

def frame_view(scene,u):
    k=.25*u+.75*ease(u)
    return [mix(a,b,k) for a,b in zip(scene['start'],scene['end'])]

def frame_focus(fit,u):
    if not fit.get("focusEnd"):return fit["focus"]
    return [mix(a,b,ease(u)) for a,b in zip(fit["focus"],fit["focusEnd"],strict=True)]


def camera_view(scene,u):
    """预演和正片使用同一条摄影机轨迹。补足终点的视野不会把起幅拉远。"""
    fit=scene["framing"]
    yaw,pitch,width=frame_view(scene,u)
    width=width*fit["scale"]+ease(u)*fit.get("endPadding",0.)
    return yaw,pitch,width,frame_focus(fit,u)


def framing(model,program,t,scene,cue,ratio,has_brand):
    full=scene["kind"] in ('hero','top','orbit','final')
    end=(scene['kind']=='final' and has_brand) or bool(scene.get("headline"))
    side=end and ratio>1.24
    shift=(.181,0.) if side else (0.,.14) if end else (0.,-.018)
    lo,hi=cue["startFrame"],cue["endFrame"]-1
    clouds=[(u,bounds(pose(model,scene,cue,t,round(mix(lo,hi,u))))) for u in (0,.24,.5,.76,1)]
    all_pts=np.vstack([v for _,v in clouds])
    focus=(all_pts.min(axis=0)+all_pts.max(axis=0))*.5 if full else np.array(scene["focus"])
    fit={"focus":focus.tolist(),"shift":shift,"full":full}
    if scene["kind"] in ("detail","macro") and scene.get("focusEnd"):
        target=np.asarray(scene["focusEnd"],dtype=float)
        if target.shape!=(3,) or not np.isfinite(target).all() or np.any(abs(target)>15):
            raise ValueError("特写终点必须是有效的三个世界坐标")
        fit["focusEnd"]=target.tolist()
    pull=bool(fit.get("focusEnd") and scene["end"][2]>scene["start"][2])
    terminal=0.
    factor=0.
    for u,pts in clouds:
        yaw,pitch,width=frame_view(scene,u)
        a,b=map(math.radians,(yaw,pitch))
        back=np.array([math.sin(a)*math.cos(b),math.sin(b),math.cos(a)*math.cos(b)])
        right=np.array([math.cos(a),0,-math.sin(a)])
        up=np.cross(back,right)
        v=pts-frame_focus(fit,u)
        z=v@back/2.5
        if full or (pull and u==1):
            sx=.542 if side else .815
            sy=.535 if end and not side else .783
            if scene.get("reframe",1)<1:
                # 复审要求收紧构图时可缩小留白，仍保留完整主体与落版文字区域。
                sx=.576 if side else .907
                sy=.563 if end and not side else .879
            need=np.maximum(abs(v@right)*2/sx, abs(v@up)*2*ratio/sy)+z
            if full:factor=max(factor,float(need.max())/width)
            else:terminal=float(need.max())
        if not full:
            factor=max(factor,1.,float(z.max()+.16)/width)
    # 保留导演设计的镜内推拉比例，整镜固定缩放以避免逐帧呼吸。
    if full:factor=max(factor,1. if "reframe" in scene else min(1.,factor*1.115))
    fit["scale"]=round(factor,6)
    if pull:fit["endPadding"]=max(0.,terminal-scene["end"][2]*fit["scale"])
    return fit

def layers_for(program,s,raw,w,h):
    headline=s.get("headline","")
    if program.get("concept") and s["kind"]=="final":headline=""
    layers=[]
    if s["kind"]=="final" or headline:
        bg=list(bytes.fromhex(s['bg'][1:]))
        clip=bool(headline and s["kind"] in ("detail","macro"))
        if program.get("concept") and not clip:
            pixels=np.frombuffer(raw,dtype=np.uint8).reshape(h,w,3)
            region=(pixels[h//3:2*h//3:6,w//16:w//3:6] if w/h>1.24
                    else pixels[h//16:h//3:6,w//6:5*w//6:6])
            bg=np.median(region,axis=(0,1))
        layers=lettering(program,w,h,bg,headline,clip=clip)
    return layers

def run(program,t,preview):
    w,h=SIZES[t['ratio']]
    size=(w//4,h//4) if preview else (w,h)
    w,h=size
    model=Model(program['source'])
    pose(model,program['shots'][0],t['shots'][0],t,0)
    tex=bool(model.prints)
    if tex:print_map(model.prints)
    banner=any(program[k] for k in ('brand','tagline','product'))
    if not preview:
        from shot_cache import render_cut
        return render_cut(sys.modules[__name__],program,t,w,h,tex)
    samples=[]
    for i,(s,c) in enumerate(zip(program["shots"],t["shots"],strict=True)):
        s['framing']=framing(model,program,t,s,c,w/h,banner)
        lo,hi=c["startFrame"],c["endFrame"]
        which=[round(mix(lo,hi-1,u)) for u in (.18,.80)]
        samples.extend((i,f) for f in which)
    cmd=[str(ROOT/'engine'),str(w),str(h),str(len(samples))]+(['print.ppm'] if tex else [])
    metrics=[]
    last=None
    cols=2 if len(samples)<8 else 4
    if h>w and len(samples)>=12:cols=6
    sheet=Image.new('RGB',(w*cols,(h+23)*math.ceil(len(samples)/cols)),(12,12,17))
    with sp.Popen(cmd,stdin=sp.PIPE,stdout=sp.PIPE) as engine:
        for j,(i,f) in enumerate(samples):
            s,c=program["shots"][i],t["shots"][i]
            u=(f-c["startFrame"])/max(1,c["endFrame"]-1-c["startFrame"])
            parts=pose(model,s,c,t,f)
            yaw,pitch,width,focus=camera_view(s,u)
            fit=s["framing"]
            head=[yaw,pitch,0,*focus,width,0,s['bg'][1:],mix(*s["light"],ease(u)),s["exposure"],*fit['shift']]
            engine.stdin.write(describe(parts,head))
            engine.stdin.flush()
            raw=engine.stdout.read(3*w*h)
            if len(raw)!=3*w*h:raise ValueError(f"镜{i+1}几何未能渲染，请检查轮廓和尺寸")
            if s.get("footage"):
                from production_policy import footage_command
                raw=sp.check_output(footage_command(ROOT,s["footage"],w,h,t["fps"],0,f-c["startFrame"]),timeout=30)
                if len(raw)!=3*w*h:raise ValueError("实拍镜头不够长")
            if last!=i:
                layers=layers_for(program,s,raw,w,h)
                last=i
            raw=composite(raw,size,layers,u)
            im=Image.frombytes('RGB',size,raw)
            Y=np.asarray(im.convert('L'))
            x=j%cols*w
            y=j//cols*(h+23)
            sheet.paste(im,(x,y+23))
            ImageDraw.Draw(sheet).text((x+8,y+3),f"{i+1:02}  /  {f/t['fps']:.2f}s",fill='#eee7d8',font=font(13))
            if not j%2:
                first=Y.astype('f')
                metrics.append(dict(shot=i+1,parts=len(parts),contrast=[],clipped=[]))
            metrics[-1]['contrast'].append(round(float(Y.std()),2))
            metrics[-1]['clipped'].append(round(float((Y>248).mean()),3))
            if j%2:metrics[-1]['movement']=round(float(np.abs(Y-first).mean()),2)
        engine.stdin.close()
        if engine.wait(timeout=30):raise RuntimeError('渲染器未完成')
    sheet.save(f"preview-{preview}.jpg",quality=94,subsampling=0)
    save(ROOT/f'camera-{preview}.json',dict(metrics=metrics,framing=[s['framing'] for s in program['shots']]))

if __name__=="__main__":
    iteration=int(sys.argv[1])
    draft=Path(f"program-{iteration}.json")
    run(read(draft if iteration and draft.exists() else "program.json"),read("timeline.json"),iteration)
