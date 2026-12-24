"""Local RGB shot checks. No file lookup, decoding, model downloads or clip selection."""
import math
from pathlib import Path
import sys

import numpy as np


def _opencv():
    # Use the installed interpreter's matching wheel without changing global search order.
    try:
        import cv2
    except ImportError:
        abi = 'python%d.%d' % sys.version_info[:2]
        site = Path.home()/'.local/share/uv/tools/rea-video/lib'/abi/'site-packages'
        if not (site/'cv2').is_dir():
            raise ValueError('本机未安装匹配版本的 OpenCV，无法进行画面检查') from None
        sys.path.append(str(site))
        try:
            import cv2
        finally:
            sys.path.remove(str(site))
    return cv2


cv = _opencv()
cv.setNumThreads(1)


def _limit(value):
    return max(0., min(1., float(value)))


def _horizon(frame):
    """Test for a sustained bright sky/ground transition, not just a straight line.

    Each of the four sides is tested as a possible top. The transition has
    to span much of the frame; a vertical building edge alone is not evidence.
    """
    h,w=frame.shape[:2]
    img=cv.resize(frame,(96,64),interpolation=cv.INTER_AREA).astype(np.float32)
    r,g,b=img.transpose(2,0,1)
    y=.299*r+.587*g+.114*b
    blue=(b>r+12)&(b>=g+3)&(g>=r-4)&(b>124)&(y>88)
    white=(y>168)&(abs(r-g)<33)&(abs(b-g)<39)
    sky=blue|white
    if sky.mean()<.062 or blue.mean()<.016:
        return None
    # Lighter blue and cloud cover give stronger evidence than dark, saturated water.
    value=np.clip((y-65)/145,0.,1.)*(.45+.55*sky)
    value=cv.GaussianBlur(value,(5,5),.95)
    candidates=[]
    for rotation in range(4):
        m,s,bl,l,red,green,bb=[np.rot90(a,rotation) for a in (value,sky,blue,y,r,g,b)]
        rows,cols=m.shape
        if s[:rows//6].mean()<.40 or bl[:rows//3].mean()<.08:
            continue
        # Find the strongest descending edge in strips; fit a robust line
        # including oblique horizons that may intersect a side of the image.
        profile=m.reshape(rows,16,cols//16).mean(2)
        gap=max(2,rows//25)
        diff=profile[:-2*gap]-profile[2*gap:]
        peak=np.argmax(diff,axis=0)
        valid=diff[peak,np.arange(16)]>.145
        if valid.sum()<6:continue
        pts=peak+gap
        x=np.arange(16)[valid]
        z=pts[valid]
        # Vote among well-separated strip pairs. Occluders can produce
        # stronger peaks than the horizon in a few contiguous strips.
        first,last=np.where((x[None,:]-x[:,None])>=3)
        if not len(first):continue
        slopes=(z[last]-z[first])/(x[last]-x[first])
        lines=z[first,None]+slopes[:,None]*(x[None,:]-x[first,None])
        error=abs(lines-z)
        vote=np.argmax(np.maximum(0,1-error/(rows*.065)).sum(axis=1))
        support=error[vote]<rows*.066
        partial=support.sum()<6 or np.ptp(x[support])<7
        if partial and (rotation not in (1,3) or support.sum()<4):continue
        xs=x[support].astype(float)
        zs=z[support].astype(float)
        slope=float(np.sum((xs-xs.mean())*(zs-zs.mean()))/np.sum((xs-xs.mean())**2))
        intercept=float(np.median(zs-slope*xs))
        good=valid&(abs(pts-(intercept+np.arange(16)*slope))<=rows*.074)
        if good.sum()<(4 if partial else 6):continue
        x2=(np.arange(cols)+.5)*16/cols-.5
        line=intercept+slope*x2
        if not .045*rows<np.mean(line)<.88*rows:continue
        a=np.arange(rows)[:,None]-line
        upper=a<-1
        lower=a>1
        if upper.sum()<220 or lower.sum()<350:continue
        # Require a sky-like region reaching across both halves of the edge.
        fill=float(s[upper].mean())
        if fill<.56 or bl[upper].mean()<.135:continue
        fall=float(l[upper].mean()-l[lower].mean())
        if fall<23 or fill-s[lower].mean()<.20:continue
        confidence=good.sum()/16+.48*fill+min(.46,fall/220)
        if rotation in (1,3):
            # A sky strip next to a tall facade is ambiguous. A second expanse
            # of cooler, darker colour below the horizon supports a sideways shot.
            water=((green>red+10)&(bb>red+14)&(bb>=green-17)&(l<163))
            landscape=((green>red+5)&(green>bb+6))
            if (water|landscape)[lower].mean()<.175:continue
            if partial and (fill<.62 or water[lower].mean()<.33 or fall<38):continue
        wh=(w/h) if rotation%2==0 else (h/w)
        angle=math.degrees(math.atan(slope*16/rows/wh))+rotation*90
        candidates.append((confidence,((angle+180)%360)-180))
    if not candidates:return None
    # Prefer a plausible upright horizon over an ambiguous vertical edge.
    score,angle=max(candidates,key=lambda v:v[0]+(.16 if abs(v[1])<12 else 0))
    return round(float(angle),2)


def _static(frame):
    gray=cv.cvtColor(frame,cv.COLOR_RGB2GRAY)
    luma=float(gray.mean())
    clipped=float(np.mean((gray<12)|(gray>244)))
    contrast=float(gray.std())
    lap=float(cv.Laplacian(gray,cv.CV_32F).var())
    edge=cv.Sobel(gray,cv.CV_32F,1,0)
    grad=float(np.mean(cv.magnitude(edge,cv.Sobel(gray,cv.CV_32F,0,1))))
    reasons=[]
    if luma<17 or luma>242 or clipped>.79:
        reasons.append('严重欠曝或过曝')
    if contrast<4.5 or (grad<3 and contrast<12):
        reasons.append('镜头被遮挡或画面近乎空白')
    elif lap<5.4 and grad<14 and clipped<.75:
        reasons.append('严重失焦或缺少可辨细节')
    if clipped>.52 and min((gray<12).mean(),(gray>244).mean())<.04:
        reasons.append('大面积黑白遮挡')
    tilt=_horizon(frame)
    if tilt is not None and abs(tilt)>17:
        reasons.append('画面侧倒或倒置' if abs(tilt)>=60 else '地平线严重倾斜')
    detail=.5*_limit(math.log1p(lap)/5.7)+.5*_limit(grad/54)
    light=_limit(1-abs(luma-125)/160)*_limit(1-clipped*2)
    quality=.46*detail+.36*light+.18*_limit(contrast/48)
    if tilt is not None:quality-=.15*_limit((abs(tilt)-6)/12)
    return gray,reasons,tilt,quality


def _motion(prev,gray):
    # Phase correlation captures dominant displacement. Reject low-confidence
    # vectors rather than guessing travel direction from moving people.
    h,w=gray.shape
    scale=128/max(h,w)
    size=(max(16,round(scale*w)),max(16,round(scale*h)))
    old,new=[cv.resize(im,size,interpolation=cv.INTER_AREA).astype(np.float32) for im in (prev,gray)]
    change=float(np.abs(new-old).mean())
    if change<.25:return 0.,0.,0.,False
    (vx,vy),response=cv.phaseCorrelate(old-old.mean(),new-new.mean())
    if response<.18 or not math.isfinite(vx+vy+response):
        vx=vy=0.
    dx=max(-1.,min(1.,vx/size[0]))
    dy=max(-1.,min(1.,vy/size[1]))
    speed=math.hypot(dx,dy)
    amount=_limit(max(change/74,speed/.24))
    cut=(change>68 or (response<.15 and change>47) or
         (speed>.20 and change>19 and response>.25))
    return amount,dx,dy,cut


def assess(frames):
    """Report one JSON-compatible observation per RGB frame, sampled at 6 fps.

    dx and dy are displacements in frame-width and frame-height units.
    tilt measures sky-backed horizon orientation in degrees, or None.
    """
    batch=np.asarray(frames)
    if batch.size==0:return []
    if batch.dtype!=np.uint8 or batch.ndim!=4 or batch.shape[-1]!=3 or min(batch.shape[1:3])<16:
        raise ValueError('画面检查需要 RGB uint8 [帧数,高度,宽度,3]，短边至少 16 像素')
    out=[]
    prev=None
    for frame in batch:
        gray,reasons,tilt,quality=_static(frame)
        motion=dx=dy=0.
        if prev is not None:
            motion,dx,dy,cut=_motion(prev,gray)
            if cut:reasons.append('画面跳变或快速甩动')
            p=out[-1]
            if (math.hypot(dx,dy)>.074 and math.hypot(p['dx'],p['dy'])>.074
                and dx*p['dx']+dy*p['dy']<-.005):
                reasons.append('连续反向抖动')
        prev=gray
        score=0. if reasons else _limit(quality-.19*max(0,motion-.45))
        out.append(dict(bad=bool(reasons),reasons=reasons,quality=round(score,4),
                        motion=round(motion,4),dx=round(dx,5),dy=round(dy,5),tilt=tilt))
    # A short occlusion inside a consistently tilted shot does not suddenly
    # create usable frames. Leave isolated unknown horizons untouched.
    rejected=[i for i,t in enumerate(out) if t['tilt'] is not None and abs(t['tilt'])>17]
    for i,j in zip(rejected,rejected[1:]):
        if j-i>4:continue
        if abs((out[i]['tilt']-out[j]['tilt']+180)%360-180)>14:continue
        for t in out[i+1:j]:
            if t['tilt'] is None and not t['bad']:
                t.update(bad=True,quality=0.,reasons=['连续倾斜段中地平线短暂被遮挡'])
    return out
