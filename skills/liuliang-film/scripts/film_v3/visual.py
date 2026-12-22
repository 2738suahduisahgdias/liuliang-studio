"""刘量电影制作 · 统一入口的逐帧插件。仅预检与横竖版草稿，不提供独立成片命令。"""
from contextlib import closing, ExitStack
from pathlib import Path
import math
import hashlib
import json
from functools import lru_cache
import subprocess as sp
import tempfile

import cv2 as cv
import numpy as np
import skia
from cinetic import fx, kinetic, lettering, stage, motion

FPS = 30
PROOF = Path("画面预演")
CACHE = Path("画面分段")


def _dimensions(d):
    if d.get("fps", FPS) not in (30,60):
        raise ValueError("当前原片时间轴须为 30 或 60 fps，不能直接套用其他帧率")
    if d.get("scene3D") or d.get("ratio")=="9:16":return (1080,1920) if d.get("ratio")=="9:16" else (1920,1080)
    chosen = {s["clip"]["sha"] for s in d["shots"]}
    sources = {x["sha"]:x["video"] for x in json.loads(Path("素材声画设计.json").read_text())
               if x["sha"] in chosen and x.get("video")}
    if sources.keys() != chosen:
        raise ValueError("原件缺少尺寸依据")
    unit = min(120, min(min(x["width"]//32, x["height"]//18) for x in sources.values()))
    if not unit:
        raise ValueError("原件尺寸过小")
    return 32*unit, 18*unit


def _pixels(region, size):
    x, y, w, h = region
    if not (x >= 0 and y >= 0 and w > 0 and h > 0 and x+w <= 1.0000001 and y+h <= 1.0000001):
        raise ValueError("文字或保护区超出画幅")
    W, H = size
    return round(x*W), round(y*H), round(w*W), round(h*H)


def _letter_mask(run, size):
    w,h = size
    return kinetic.ink_mask(run, (0,0,w,h))


def _outlined(mask, width):
    # Subtle contrasting contour remains on the actual letter edge, no opaque strip.
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (width*2+1, width*2+1))
    edge = np.maximum(0, cv.dilate(mask, kernel) - mask)
    color = mask[...,None] * 255 + edge[...,None] * np.array([28.,36.,57.], np.float32)
    return np.dstack((color,(mask+edge*.92)*255)).round().clip(0,255).astype(np.uint8)


EXTRA={"track":"tracking-expand","sweep":"gradient-word-sweep","converge":"text-column-converge","sheen":"sheen-sweep","lead":"lead-word-zoom-assemble"}
TEMPLATES = {"mask":"text-as-mask","grain":"grain-dissolve","blur":"blur-slide",
             "digits":"odometer-digit-roll","stagger":"split-text-stagger","fill":"outline-word-fill",
             "spot":"spotlight-sweep","type":"document-typewriter-reveal",
             "letterspace":"letterspace-materialize","ticks":"counter-tick-sparks"}


@lru_cache(maxsize=32)
def _motion(asset, stamp):
    # Only the reference motion is retained. None of the demo pixels enter the composite.
    raw = sp.check_output(["ffmpeg","-v","error","-nostdin","-threads","2","-i",asset,
             "-an","-vf","fps=12,scale=96:54,format=gray","-t","6","-f","rawvideo","-"])
    frames = np.frombuffer(raw,np.uint8).reshape(-1,54,96).astype("f")
    if len(frames) < 4:
        raise ValueError("在册模板有效帧不足")
    diff = np.abs(np.diff(frames,axis=0))
    energy = diff.mean((1,2))
    if energy.max()<.1:
        raise ValueError("在册模板缺少实测运动")
    # Use the most active one-second phrase, preserving its internal accents.
    length = min(len(energy),12)
    start = int(np.argmax(np.convolve(energy,np.ones(length),mode="valid")))
    pulse = np.r_[0.,energy[start:start+length]].cumsum()
    changed = diff[start:start+length]
    mass = changed.sum((1,2))
    center = (changed.sum(1) @ np.arange(96)) / np.maximum(mass,1)
    center = center[mass>.15*mass.max()]
    return (pulse/pulse[-1]).tolist(), (-1 if center[-1]<center[0] else 1),start/12


def _layout(text,font,w,h,limit,minimum,edge):
    def shape(t):
        return lettering.shape(font,t,features={"tnum":True})
    single = shape(text)
    lines = [single]
    if single.width(minimum)>w-4*edge and len(text)>1:
        # Split at a shaped cluster and keep quantities and units together.
        bounds = [c.start for c in single.place(100,0,0).clusters if c.start
                  and not (text[c.start-1].isascii() and text[c.start-1].isalnum()
                           and text[c.start].isascii() and text[c.start].isalnum())
                  and not (text[c.start-1].isdigit() and text[c.start] in "年月日万亿分钟秒元%.，、。")
                  and text[c.start] not in "。，？！：、"]
        if bounds:
            pos = min(bounds,key=lambda i:abs(i-len(text)/2))
            lines = [shape(t) for t in (text[:pos],text[pos:]) if t.strip()]
    height = h/len(lines)
    scale = limit
    for line in lines:
        l,t,r,b = line.place(100,0,0).ink
        scale = min(scale,100*(w-4*edge)/(r-l),100*(height-4*edge)/(b-t))
    if scale < minimum:
        raise ValueError("文字无法在预留范围内清晰显示，请分行或调整构图")
    runs = [line.place(scale,w/2,(i+.5)*height,align=.5,center_ink=True) for i,line in enumerate(lines)]
    return runs,scale


class Titles:
    def __init__(self, design, size, duration):
        self.design, self.size = design, size
        self.text = design.get("text","")
        self.mode = design.get("mode","caption")
        self.events = {}
        if not self.text:
            return
        self.begin,self.read,self.until,self.end = (design[k] for k in ("in","read","until","out"))
        if not 0 <= self.begin <= self.read < self.until <= self.end <= duration:
            raise ValueError("画面文字时窗越界")
        x,y,w,h = _pixels(design["region"],size)
        self.xy = x,y
        self.box = w,h
        self.protected = np.zeros((h,w),np.uint8)
        for region in design.get("protected",[]):
            X,Y,W,H = _pixels(region,size)
            a,b,c,e = max(0,X-x),max(0,Y-y),min(w,X+W-x),min(h,Y+H-y)
            if a<c and b<e:
                self.protected[b:e,a:c] = 1
        self.edge = max(1,round(size[1]/660))
        self.runs,size_px = _layout(self.text,design["font"],w,h,size[1]*design.get("em",.055),
                                    size[1]*.027,self.edge)
        self.clusters = [c for run in self.runs for c in run.clusters]
        self.mask = np.maximum.reduce([_letter_mask(r,self.box) for r in self.runs])
        self.still = _outlined(self.mask,self.edge)
        if design.get("inkRGB"):
            self.still=self.colour(self.mask)
        self._check(self.still)
        self.events = dict(text=self.text,mode=self.mode,
             ink=[[round(q+v,2) for q,v in zip(r.ink,(x,y,x,y))] for r in self.runs],
             sizePx=round(size_px,2),font=design["font"],slots=[[c.text,round(c.left+x,3)]
              for c in self.clusters if c.text.isdigit()])
        self._configure()

    def colour(self,mask):
        rgb=np.array(self.design['inkRGB'],dtype='f')
        return np.dstack((mask[...,None]*rgb,mask*255)).clip(0,255).astype('uint8')
    def _check(self, patch):
        if self.protected.any() and kinetic.ink_contacts(self.protected,patch[:,:,3]/255,gap=self.edge).any():
            raise ValueError("文字或其运动轨迹覆盖保护区")
        return patch

    def _configure(self):
        if self.mode in ("caption","none","plain") and not self.design.get("fx"):
            return
        ref = EXTRA.get(self.mode) or TEMPLATES.get(self.mode)
        if not ref or self.design.get("fx")!="shotcraft-"+ref:
            raise ValueError("动态文字缺少匹配的在册动效编号")
        asset = Path(self.design.get("asset") or ".").resolve(strict=True)
        if asset.parent.name!=ref or asset.name!="preview.mp4":
            raise ValueError("动效模板与原件路径不匹配")
        if self.read-self.begin<2:
            raise ValueError("模板没有足够的运动帧")
        self.pulse,self.direction,start = _motion(str(asset),asset.stat().st_mtime_ns)
        self.events.update(reference=str(asset),pulse=self.pulse,direction=self.direction,
                           sampledSeconds=[start,start+(len(self.pulse)-1)/12])
        w,h = self.box
        if self.mode=="grain":
            self.grain = stage.reveal_mask(self.mask,np.broadcast_to(self.direction*np.arange(w),(h,w)),
                                           jitter=.95,seed=378,cell=max(1,self.edge))
        if self.mode=="fill":
            self.front = fx.Front(np.broadcast_to(self.direction*np.arange(w),(h,w)))
            self.outline = cv.morphologyEx(self.mask,cv.MORPH_GRADIENT,np.ones((3,3),np.uint8))
        if self.mode in ("digits","ticks"):
            if not any(c.text in "0123456789" for c in self.clusters):
                raise ValueError("滚数字效需要可识别的数字")
            self.roll = {}
            for i,c in enumerate(self.clusters):
                if c.text in "0123456789":
                    prev = lettering.shape(self.design["font"],str((int(c.text)-1)%10),features={"tnum":True})
                    self.roll[i] = prev.place(self.events["sizePx"],c.left+c.advance/2,c.baseline,align=.5)

    def _enter(self,u,frame):
        if self.mode in EXTRA:
            w,h=self.box
            t=.22*u+.78*float(np.interp(u,np.linspace(0,1,len(self.pulse)),self.pulse))
            a=1-(1-t)**3
            if self.mode in ('sweep','sheen'):
                x=np.arange(w,dtype='f')/w
                edge=np.clip((1.28*t-x)/.28,0,1)
                q=self.colour(self.mask*(.24+.76*edge[None,:]))
                flash=(np.exp(-((x-1.28*t+.12)/.12)**2)*np.sin(np.pi*t))[None,:,None]
                q[:,:,:3]=np.clip(q[:,:,:3]+flash*q[:,:,3:]*np.array([.25,.2,.36]),0,255)
                return q
            pieces=np.zeros_like(self.mask)
            for c in self.clusters:
                left=max(0,int(c.left));end=min(w,round(c.left+c.advance)+1)
                if end<=left:continue
                offset=round((1-a)*((left-w/2)*.22 if self.mode=='track' else (.13*w if left>w/2 else -.13*w)))
                if self.mode=='lead':offset=round((1-a)*(.3*w-left*.32))
                x1=max(left,-offset);x2=min(end,w-offset)
                if x2>x1:
                    box=pieces[:,x1+offset:x2+offset]
                    np.maximum(box,self.mask[:,x1:x2],out=box)
            return self.colour(pieces)
        if self.mode not in TEMPLATES:
            return self.still
        t = .3*u+.7*float(np.interp(u,np.linspace(0,1,len(self.pulse)),self.pulse))
        w,h = self.box
        if self.mode=="spot":
            # The registered exposure sweeps twice over the ink and ends fully lit.
            xx = np.arange(w,dtype="f")
            cx = w*(.5-.46*math.cos(4*math.pi*t))
            lit = np.exp(-((xx-cx)/(.116*w))**2)
            strength = np.maximum(.07+.93*lit,stage.travel(t,.68,1))
            return _outlined(self.mask*strength[None,:],self.edge)
        if self.mode=="type":
            end = min(len(self.clusters)-1,round(t*len(self.clusters)))
            item = self.clusters[end]
            u0 = min(w-2,max(0,round(item.left)))
            ink = self.mask.copy()
            ink[:,u0:] = 0
            ink[round(h*.32):round(h*.68),u0:u0+2] = 1
            return _outlined(ink,self.edge)
        if self.mode=="letterspace":
            ink = np.zeros_like(self.mask)
            for c in self.clusters:
                left = max(0,round(c.left)-self.edge)
                right = min(w,round(c.left+c.advance)+self.edge)
                if left>=right:continue
                through = min(h,max(0,round((1-(1-t)**2)*h)))
                moved = round((c.left+c.advance/2-w/2)*.13*(1-t))
                start,stop=max(0,left+moved),min(w,right+moved)
                if start<stop:
                    ink[:through,start:stop]=self.mask[:through,start-moved:stop-moved]
            return _outlined(ink,self.edge)
        if self.mode=="blur":
            return fx.rack(self.still,t,shift=(-self.direction*w*.065,0),sigma=h*.055)
        if self.mode=="mask":
            # The underlying shot fills the actual glyphs. No preview letters are copied.
            H,W = frame.shape[:2]
            scale = max(w/W,h/H)
            rw,rh = max(w,round(scale*W)),max(h,round(scale*H))
            image = cv.resize(frame,(rw,rh),interpolation=cv.INTER_AREA)
            image = image[(rh-h)//2:(rh-h)//2+h,(rw-w)//2:(rw-w)//2+w]
            ink = self.still.copy()
            ink[...,:3] = (image.astype("f")*self.mask[:,:,None]).round().astype("uint8")
            return fx.matte(ink,self.still,np.full((h,w),stage.travel(t,.28,1),np.float32))
        if self.mode=="grain":
            if not hasattr(self,"transfer"):
                # Use actual edges from the shot as the incoming grain, never sample demo text.
                x,y = self.xy
                area = cv.cvtColor(frame[y:y+h,x:x+w],cv.COLOR_RGB2GRAY)
                edges = cv.Canny(area,50,130).astype("f")/255
                reach = cv.dilate(self.mask,np.ones((max(3,h//4),max(3,h//3)),np.uint8))
                origin = edges*reach
                if origin.sum() < 4:
                    origin = cv.morphologyEx(self.mask,cv.MORPH_GRADIENT,np.ones((3,3),np.uint8))
                self.transfer = fx.Transfer(origin,self.mask,count=min(12000,max(300,int(self.mask.sum()))),
                                            seed=378,spread=h*.04,bend=(0,-h*.12))
            grain = self.transfer.at(t,sigma=max(.5,h/95))
            return _outlined(np.maximum(grain,self.grain(t)),self.edge)
        if self.mode=="fill":
            on = self.front.at(t)[0]
            return _outlined(np.maximum(self.outline*(1-on),self.mask*on),self.edge)
        surface = skia.Surface(w,h)
        canvas = surface.getCanvas()
        canvas.clear(0)
        paint = skia.Paint(AntiAlias=True,Color=skia.ColorWHITE)
        travel = self.events["sizePx"]*.48
        phases = motion.sweep(t,np.linspace(.56,1,len(self.clusters)),.56,attack=.4)
        for i,c in enumerate(self.clusters):
            p = float(phases[i])
            if self.mode in ("digits","ticks"):
                if i in self.roll:
                    kinetic.roll(canvas,self.roll[i],c,p,paint,down=self.direction<0)
                    if self.mode=="ticks" and .25<p<1:
                        # The spark follows the same tick, with deterministic ballistic motion.
                        age=(p-.25)/.75
                        paint.setAlphaf(1-age)
                        for j in range(7):
                            x=c.left+c.advance*(.5+(j-3)*.24*age)
                            y=c.baseline-self.events["sizePx"]*(.36+(1.6+j%3*.3)*age-1.8*age*age)
                            canvas.drawCircle(x,y,max(1,self.edge),paint)
                        paint.setAlphaf(1)
                else:
                    canvas.drawPath(c.path,paint)
            elif p>0:
                canvas.save()
                canvas.translate(0,self.direction*travel*(1-p))
                paint.setAlphaf(p)
                canvas.drawPath(c.path,paint)
                canvas.restore()
        return _outlined(surface.makeImageSnapshot().toarray()[:,:,3].astype("f")/255,self.edge)

    def apply(self, frame, i):
        if not self.text or not self.begin <= i < self.end:
            return frame
        patch = self.still
        if i < self.read:
            u = stage.phase(i,self.begin,self.read)
            patch = self._check(self._enter(u,frame))
            alpha = stage.arrive(i,self.begin,self.read)
        elif i >= self.until:
            alpha = 1-stage.travel(i+1,self.until,self.end)
        else:
            alpha = 1
        if alpha < 1:
            patch = (patch*alpha).round().astype(np.uint8)
        composed = fx.over(frame,patch,self.xy)
        if self.size in ((640,360),(360,640)) and i in (self.read,(self.read+self.until)//2,self.until-1):
            x,y = self.xy
            w,h = self.box
            crop = np.s_[y:y+h,x:x+w]
            cover,delta = kinetic.ink_change(self.mask,composed[crop],frame[crop],scale=.5625)
            changed = np.abs(delta[cover>.15])
            self.events.setdefault("phoneContrast",[]).append(dict(
                relativeFrame=i,screenWidth=360,medianLumaChange=round(float(np.median(changed)),2) if changed.size else 0,
                faintFraction=round(float((changed<10).mean()),3) if changed.size else 1))
        return composed


def _decode(path, start, n, size, fps=FPS):
    w,h = size
    meta = json.loads(sp.check_output(["ffprobe","-v","error","-select_streams","v:0",
        "-show_entries","stream=color_transfer,color_primaries","-of","json",str(path)]))["streams"][0]
    if meta.get("color_transfer") in ("arib-std-b67","smpte2084") or meta.get("color_primaries") in ("bt2020","smpte432"):
        raise ValueError("原片为 HDR 或宽色域，需要先进行色彩转换")
    filters = (f"fps={fps},scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2,"
               f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=0xf3f1ed,setsar=1,format=rgb24")
    cmd = ["ffmpeg","-nostdin","-v","error","-threads","2","-ss",str(start),"-i",str(path),
           "-an","-vf",filters,"-frames:v",str(n),"-f","rawvideo","-"]
    with sp.Popen(cmd,stdout=sp.PIPE) as proc:
        try:
            for j in range(n):
                data = proc.stdout.read(w*h*3)
                if len(data) != w*h*3:
                    raise ValueError(f"片源有效帧不足，拒绝用尾帧补齐（{j}/{n}）")
                yield np.frombuffer(data,np.uint8).reshape(h,w,3)
            if proc.wait():
                raise ValueError("源片解码失败")
        finally:
            if proc.poll() is None:
                proc.kill()


TRANSITIONS = {"shotcraft-circle-match-iris","shotcraft-bottom-push-stack-wipe",
               "shotcraft-color-block-step-wipe","shotcraft-clock-wipe","shotcraft-mask-wipe",
               "shotcraft-grid-flash-mosaic","shotcraft-barn-door-split","shotcraft-card-footage-cadence","shotcraft-halation-bloom"}


class Transition:
    """A picture-only overlap consuming previously unused tail frames at original speed."""
    def __init__(self, shot, size, fps):
        tr = shot["transition"]
        self.template = tr["fx"]
        asset = Path(tr["asset"]).resolve(strict=True)
        if self.template not in TRANSITIONS or self.template!="shotcraft-"+asset.parent.name or asset.name!="preview.mp4":
            raise ValueError("转场编号与登记原件不匹配")
        self.length = tr["frames"]
        if type(self.length)!=int or not 3 <= self.length < shot["stop"]-shot["start"]:
            raise ValueError("转场应至少三帧并为入镜主体保留展示时间")
        self.pulse,self.direction,start = _motion(str(asset),asset.stat().st_mtime_ns)
        prior = tr["previous"]
        self.info = dict(fx=self.template,reference=str(asset),frames=self.length,
                         sampledSeconds=[start,start+(len(self.pulse)-1)/12],
                         handle=[prior["sourceOut"],prior["sourceOut"]+self.length/fps])
        if self.template in ("shotcraft-clock-wipe","shotcraft-mask-wipe"):
            w,h=size
            yy,xx=np.ogrid[:h,:w]
            if self.template=="shotcraft-clock-wipe":
                field=np.mod(np.arctan2(xx-w*.5,h*.5-yy),math.tau)
            else:
                focus=shot["clip"]["tracking"]["path"][0]
                field=np.maximum(abs(xx/w-focus[1]),abs(yy/h-focus[2]))
            self.front=fx.Front(field.astype("f"))
        if self.template in ("shotcraft-circle-match-iris","shotcraft-halation-bloom"):
            # Use the projected motion centroid on the incoming shot, not a fixed screen center.
            path = shot["clip"].get("tracking",{}).get("path") or [[0,.5,.5]]
            x,y = path[0][1:]
            self.info["center"] = [x,y]
            w,h = size
            yy,xx = np.ogrid[:h,:w]
            self.front = fx.Front(np.hypot(xx.astype("f")-x*w,yy.astype("f")-y*h))

    def apply(self, old, new, i):
        u = i/(self.length-1)
        if u<=0:
            return old
        if u>=1:
            return new
        t = .3*u+.7*float(np.interp(u,np.linspace(0,1,len(self.pulse)),self.pulse))
        if self.template in ("shotcraft-circle-match-iris","shotcraft-clock-wipe","shotcraft-mask-wipe"):
            return self.front.cut(old,new,t,softness=.023)
        if self.template=="shotcraft-grid-flash-mosaic":
            h,w=old.shape[:2]
            return fx.coarse_cut(old,new,t,cell=max(4,w//18),origin=(w//2,h//2))
        if self.template=="shotcraft-barn-door-split":
            return fx.split(old,new,t,pivot=.5,bend=.18,roll=.38)
        if self.template=="shotcraft-halation-bloom":
            cover,rim=self.front.at(t,softness=.06,width=.11)
            base=fx.matte(old,new,cover)
            # Light is driven by the contact edge and actual highlight luminance.
            light=cv.cvtColor(base,cv.COLOR_RGB2GRAY).astype("f")/255
            return fx.spill(base,rim*light,(255,209,168),radius=max(2,old.shape[0]*.022),gain=.7)
        if self.template=="shotcraft-card-footage-cadence":
            # Move only the incoming live frame. The outgoing camera keeps rolling underneath.
            h,w=new.shape[:2]
            v=stage.travel(t,0,1)
            tile=cv.cvtColor(new,cv.COLOR_RGB2RGBA)
            def point(p):
                return (w*(.5+self.direction*.94*(1-p)), h*(.5-.095*math.sin(math.pi*p)))
            step=.5/(self.length-1)
            velocity=np.subtract(point(stage.travel(t+step,0,1)),point(stage.travel(t-step,0,1)))
            return fx.stamp(old,tile,point(v),scale=.62+.39*v,angle=self.direction*6*(1-v),travel=velocity,shutter=.34)
        if self.template=="shotcraft-bottom-push-stack-wipe":
            # Full-width, bottom-to-top push. The incoming layer follows the moving edge.
            return fx.bands(old,new,t,cuts=[],lag=0,direction=-1,axis="y",blur=old.shape[0]*.025)
        # Stepped timing in ordered strips. Material comes entirely from the two selected clips.
        w = old.shape[1]
        cuts = [round(w*j/5) for j in range(1,5)]
        return fx.bands(old,new,t,cuts=cuts,direction=-1,axis="y",lag=.52,
                        order=np.linspace(0,1,5)[::self.direction],blur=old.shape[0]*.014)


def _check_transition(d,j,shot):
    if not shot.get("transition"):
        return
    prior = shot["transition"]["previous"]
    if j==0 or any(d["shots"][j-1]["clip"][k]!=prior[k] for k in ("file","sha","sourceOut")):
        raise ValueError("转场必须引用相邻前镜的实际尾段")
    if prior["sha"]==shot["clip"]["sha"]:
        raise ValueError("连续原声镜头不能套用同源转场")


def _frames(shot,size,info,fps=FPS):
    clip = shot["clip"]
    n = shot["stop"] - shot["start"]
    if abs((clip["sourceOut"]-clip["sourceIn"])*fps-n) > .51:
        raise ValueError("原件区间与镜头时长不符")
    titles = Titles(shot["design"],size,n)
    info["lettering"] = titles.events
    last, repeat, worst = None,0,0
    with ExitStack() as stack:
        scene=None
        if shot.get('scene'):
            from film_v3.scene3d import Take
            scene=Take(shot,size,info,fps)
        srcsize=tuple(shot.get('textureSize',size))
        frames = stack.enter_context(closing(_decode(clip["file"],clip["sourceIn"],n,srcsize,fps)))
        join = None
        if shot.get("transition"):
            join = Transition(shot,size,fps)
            info["transition"] = join.info
            prev = shot["transition"]["previous"]
            handles = stack.enter_context(closing(_decode(prev["file"],prev["sourceOut"],join.length,size,fps)))
        for i,frame in enumerate(frames):
            if scene:frame=scene.apply(frame,i)
            elif shot.get('crop'):
                x,y,w,h=shot['crop']
                frame=cv.resize(frame[y:y+h,x:x+w],size,interpolation=cv.INTER_AREA)
            thumb = cv.resize(frame,(96,54),interpolation=cv.INTER_AREA)
            repeat = repeat+1 if np.array_equal(thumb,last) else 0
            worst = max(worst,repeat)
            if repeat >= fps/2:
                raise ValueError("连续半秒相同底图，拒绝以字效掩盖停帧")
            last = thumb
            if join and i<join.length:
                old = next(handles,None)
                if old is None:
                    raise ValueError("转场前镜尾部余量不足")
                frame = join.apply(old,frame,i)
                if i+1==join.length:
                    next(handles,None)
            yield titles.apply(frame,i)
    info["maxIdenticalSteps"] = worst


def proof(d, push=None):
    W,H = _dimensions(d)
    portrait=H>W
    proxy=(360,640) if portrait else (640,360)
    PROOF.mkdir(exist_ok=True)
    if PROOF.is_symlink():
        raise ValueError("预演目录不可为链接")
    report = {"dimensions":[W,H],"shots":[]}
    rows = []
    faces = []
    for j,shot in enumerate(d["shots"]):
        _check_transition(d,j,shot)
        n = shot["stop"]-shot["start"]
        if n<2:
            raise ValueError("镜头不足两帧")
        ts = shot["design"]
        # Check native outlines too. Every frame at reduced size is actually composited.
        native = Titles(ts,(W,H),n)
        if ts.get("text") and ts.get("fontTests"):
            specimens = []
            for font in ts["fontTests"]:
                sample = dict(ts,font=font["file"],region=[.03,.40,.94,.20],mode="caption",fx="",protected=[])
                try:
                    title = Titles(sample,(960,540),n)
                except ValueError as error:
                    specimens.append({"font":font["font"],"issue":str(error)})
                    continue
                # Crop the same locked line over a neutral field. No alternate copy.
                plate = np.full((540,960,3),[113,127,165],np.uint8)
                printed = title.apply(plate,ts["read"])[195:345].copy()
                cv.putText(printed,f"{j+1} {font['font']}",(12,15),cv.FONT_HERSHEY_SIMPLEX,.44,(255,255,255),1,cv.LINE_AA)
                faces.append(printed)
                specimens.append({"font":font["font"],"row":len(faces),"sizePx":title.events["sizePx"]})
            native.events["fontSpecimens"] = specimens
        points = [0,min(n-1,max(1,ts.get("read",n//4))),n//2,
                  min(n-1,max(0,ts.get("until",n*3//4)-1)),n-1]
        if shot.get("transition"):
            points[1] = shot["transition"]["frames"]//2
        info = {"index":j,"frames":[shot["start"]+i for i in points],
                "native":native.events,"join":shot["clip"].get("join")}
        cells = {}
        for i,frame in enumerate(_frames(shot,proxy,info,d.get("fps",30))):
            if push is not None:push(frame)
            if i in points:
                cell = cv.resize(frame,(180,320) if portrait else (320,180),interpolation=cv.INTER_AREA)
                cv.putText(cell,f"F{shot['start']+i}",(8,17),cv.FONT_HERSHEY_SIMPLEX,.46,(247,248,255),1,cv.LINE_AA)
                cells[i] = cell
        rows.append(np.hstack([cells[k] for k in points]))
        report["shots"].append(info)
    target = PROOF/"接触表.jpg"
    if target.is_symlink() or (PROOF/"检测.json").is_symlink():
        raise ValueError("预演文件不可为链接")
    if not cv.imwrite(str(target),cv.cvtColor(np.vstack(rows),cv.COLOR_RGB2BGR)):
        raise OSError("预演保存失败")
    report["sheet"] = str(target)
    if faces:
        comparison = PROOF/"字样对比.png"
        if comparison.is_symlink() or not cv.imwrite(str(comparison),cv.cvtColor(np.vstack(faces),cv.COLOR_RGB2BGR)):
            raise OSError("字样对比保存失败")
        report["fontSheet"] = str(comparison)
    (PROOF/"检测.json").write_text(json.dumps(report,indent=2,ensure_ascii=False))
    return report


def _segment(shot,size,folder,fps):
    # A cache hit must carry the same signed input key and the actual video digest.
    import studio
    w,h = size
    extras = [shot["design"].get(k) for k in ("font","asset")]
    if shot.get("transition"):
        extras.append(shot["transition"]["asset"])
    if shot.get('scene'):
        extras.extend([shot['scene']['template']['asset'],Path(__file__).with_name('scene3d.py')])
    key_data = [shot,size,fps,[studio.sha(f) for f in extras if f],
                [studio.sha(x.__file__) for x in (fx,kinetic,lettering,stage)],studio.sha(__file__)]
    key = hashlib.sha256(json.dumps(key_data,sort_keys=True).encode()).hexdigest()
    segment = CACHE/(key+".mp4")
    receipt = CACHE/(key+".json")
    if segment.is_symlink() or receipt.is_symlink():
        raise ValueError("缓存路径不可为链接")
    if receipt.exists() and segment.exists():
        signed = studio.opened(receipt)
        if signed["key"] != key or signed["sha"] != studio.sha(segment):
            raise ValueError("分段缓存指纹变化，请重新建立缓存")
        return segment,dict(signed["report"],reused=True)
    new = folder/(key+".mp4")
    chain = ("scale=in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,"
             "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709")
    args = ["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{w}x{h}",
            "-r",str(fps),"-i","-","-an","-vf",chain,"-c:v","libx264","-preset","fast",
            "-threads","3","-crf","16","-color_primaries","bt709","-color_trc","bt709",
            "-colorspace","bt709","-color_range","tv","-video_track_timescale","90000",str(new)]
    result = {"key":key,"reused":False}
    with sp.Popen(args,stdin=sp.PIPE) as proc:
        try:
            for picture in _frames(shot,size,result,fps):
                proc.stdin.write(picture)
            proc.stdin.close()
            if proc.wait():
                raise ValueError("分段编码失败")
        finally:
            if proc.poll() is None:
                proc.kill()
    new.replace(segment)
    pending = folder/(key+".json")
    studio.seal(pending,dict(key=key,sha=studio.sha(segment),report=result))
    pending.replace(receipt)
    return segment,result


def render(d,path):
    import studio
    size = _dimensions(d)
    fps = d.get("fps",30)
    path = Path(path)
    if path.exists() or path.is_symlink() or path.parent.resolve()!=Path("草稿").resolve() or path.parent.is_symlink():
        raise ValueError("需要未占用的草稿路径")
    CACHE.mkdir(exist_ok=True)
    if CACHE.is_symlink():
        raise ValueError("缓存目录不可为链接")
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        folder = Path(tmp)
        for j,shot in enumerate(d["shots"]):
            _check_transition(d,j,shot)
        segments = [_segment(s,size,folder,fps) for s in d["shots"]]
        manifest = folder/"sources.txt"
        manifest.write_text("".join(f"file '../{file.name}'\nduration {(shot['stop']-shot['start'])/fps:.9f}\n"
                                    for (file,info),shot in zip(segments,d["shots"])))
        filmed = folder/"draft.mp4"
        sp.run(["ffmpeg","-v","error","-nostdin","-f","concat","-safe","0","-i",str(manifest),
                "-i","mix.wav","-map","0:v","-map","1:a","-c:v","copy","-c:a","aac",
                "-b:a","192k","-movflags","+faststart","-video_track_timescale","90000",str(filmed)],check=True)
        streams = json.loads(sp.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(filmed)]))["streams"]
        video = next(v for v in streams if v["codec_type"]=="video")
        if int(video["nb_frames"]) != d["frames"] or any(video.get(k)!="bt709" for k in ("color_primaries","color_transfer","color_space")):
            raise ValueError("封装帧数或色彩标记不正确")
        if not any(v["codec_type"]=="audio" and abs(float(v["duration"])-d["frames"]/fps)<.05 for v in streams):
            raise ValueError("音画时长不符")
        if any(studio.opened(file.with_suffix(".json"))["sha"]!=studio.sha(file) for file,_ in segments):
            raise ValueError("封装时分段被改动")
        filmed.rename(path)
    return dict(size=size,segments=[r for _,r in segments])
