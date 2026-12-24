"""Transitions between two selected camera takes only. Never read a sample project or a motion reel."""
import math
import numpy as np
from jx_visual_gate import cv
from workflow import need

# Library methods. All pictures (including overlapping frames) come from this job.
METHODS={'motion-prompt-044':'fade','motion-prompt-045':'wipe','motion-prompt-042':'cut',
         'director-motion-serves-information':'cut','craft:match':'cut'}

def boundary(rgb):
    small=np.array([cv.resize(x,(96,54),interpolation=cv.INTER_AREA) for x in rgb],np.uint8)
    gray=[cv.cvtColor(x,cv.COLOR_RGB2GRAY) for x in small]
    h,w=gray[0].shape
    # Estimate visual weight and travel independently on each side of the cut.
    grad=cv.magnitude(cv.Sobel(gray[-1],cv.CV_32F,1,0),cv.Sobel(gray[-1],cv.CV_32F,0,1))
    weight=np.clip(grad-18,0,140)+1
    cy,cx=np.indices(weight.shape)
    center=np.array([(cx*weight).sum()/weight.sum()/w,(cy*weight).sum()/weight.sum()/h])
    flow=cv.calcOpticalFlowFarneback(gray[0],gray[-1],None,.5,3,13,3,5,1.1,0)
    motion=np.median(flow.reshape(-1,2),axis=0)/[w,h]
    change=float(np.abs(small[-1].astype(float)-small[0]).mean()/255)
    return dict(center=center,flow=motion,change=change,pic=small[-1])

def estimate_join(left,right):
    """Cheap 0..1 connection estimate for the edit search, before high-res review."""
    delta=np.subtract(left['last'],right['first'],dtype=float)
    brightness=abs(float(delta[0]*.213+delta[1]*.715+delta[2]*.072))
    hue=max(abs(float(delta[0]-delta[1])),abs(float(delta[1]-delta[2])))
    x=left['flow'];y=right['flow']
    a,b=math.hypot(*x),math.hypot(*y)
    align=.5 if min(a,b)<.004 else .5+.5*float(x[0]*y[0]+x[1]*y[1])/(a*b)
    align=min(1.,max(0.,align))
    scale=min(1.,abs(left['person']-right['person'])*1.5+.5*(left['kind']!=right['kind']))
    return float(.26*max(0.,1-2.5*brightness)+.17*max(0.,1-3*hue)+.24*align+
                 .14*max(0.,1-abs(a-b)*10)+.19*scale)


def _composition(pic):
    gray=cv.cvtColor(pic,cv.COLOR_RGB2GRAY)
    x=cv.Sobel(gray,cv.CV_32F,1,0)
    y=cv.Sobel(gray,cv.CV_32F,0,1)
    power=x*x+y*y
    energy=max(1.,float(power.sum()))
    # The doubled-angle representation treats parallel lines as one orientation.
    axis=np.array([(x*x-y*y).sum(),(2*x*y).sum()],float)/energy
    edges=np.clip(np.sqrt(power)-18,0,140)
    tiles=cv.resize(edges,(6,4),interpolation=cv.INTER_AREA).astype(float)
    detail=float(tiles.mean())
    tiles=tiles/max(1.,tiles.sum())
    rgb=pic.mean(axis=(0,1))/255
    return dict(axis=axis,tiles=tiles,detail=detail,lum=float(gray.mean()/255),chroma=rgb-rgb.mean())


def metrics(u,v):
    a=u['exit'];b=v['entry']
    x=a['flow'];y=-b['flow'] # entry sampled backwards to put the first frame last
    dx,dy=np.linalg.norm(x),np.linalg.norm(y)
    direction=float(x@y/max(1e-6,dx*dy))
    d=float(np.linalg.norm(a['center']-b['center']))
    delta=float(np.abs(a['pic'].astype(float)-b['pic']).mean()/255)
    older=_composition(a['pic']);newer=_composition(b['pic'])
    axis=older['axis'];other=newer['axis']
    strength=float(np.linalg.norm(axis)*np.linalg.norm(other))
    lines=float(axis@other/max(1e-6,strength)) if strength>.045 else None
    layout=float(np.minimum(older['tiles'],newer['tiles']).sum())
    x0=u['face'].get('faceEndX');x1=v['face'].get('faceStartX')
    focus=float((x1 if x1 is not None else b['center'][0])-(x0 if x0 is not None else a['center'][0]))
    return dict(direction=round(direction,3),shift=round(d,3),delta=round(delta,3),
                speed=round(float(max(dx,dy)),3),bothMoving=bool(min(dx,dy)>.006),
                dx=round(float(x[0]+y[0]),4),dy=round(float(x[1]+y[1]),4),
                change=round(float(max(a['change'],b['change'])),3),
                brightness=round(abs(older['lum']-newer['lum']),3),
                color=round(float(np.linalg.norm(older['chroma']-newer['chroma'])),3),
                focus=round(focus,3),lines=None if lines is None else round(lines,3),
                layout=round(layout,3),detail=round(max(older['detail'],newer['detail']),2))


def _protected(row):
    if row.get('speech'):return True
    return any(e.get('label') in ('人声','说话声','歌声','喊声','对话','欢呼','笑声','掌声','敲击声')
               and e.get('confidence',1)>.4 for e in row.get('events',()))


def _direct(u,v,m,c,bridge):
    # Keep faces, dialogue and existing on-screen movement fully visible.
    start=u['face'].get('faceEndX');end=v['face'].get('faceStartX')
    if start is not None and end is not None and abs(end-start)<.14:
        return '人物位置匹配切','motion-prompt-042','两侧人物位置接近，保留完整表情'
    if m['bothMoving'] and m['direction']>.62:
        return '顺势接切','craft:match','前后运动同向，保留动作速度'
    if bool(u['face']['faces'])!=bool(v['face']['faces']):
        return '景别切换','director-motion-serves-information',('由环境转向人物' if v['face']['faces'] else '由人物转向环境')
    if m['lines'] is not None and m['lines']>.84 and m['shift']<.15 and m['layout']>.48:
        return '线条匹配切','motion-prompt-042','主要线条方向和画面重心接近'
    if m['layout']>.62 and m['shift']<.11 and m['delta']<.23:
        return '构图匹配切','motion-prompt-042','轮廓分布和视觉重心相近'
    if m['brightness']<.07 and m['color']<.065:
        return '色调匹配切','motion-prompt-042','前后亮度与色调相近'
    if bridge:
        return '原声衔接','director-motion-serves-information','现场声连续，画面直接换景'
    return '节奏切','director-motion-serves-information',('停留前直接换景' if c['role']=='收尾' else '按镜长直接切入下一视角')


def _option(u,v,p,c,m,room,bridge):
    """Rank only transitions for which the actual handles and shot content allow an overlap."""
    # Reserve clean screen time for a legible action. Avoid ghosting people or fast contours.
    if room<5 or min(p['frames'],c['frames'])<22 or m['speed']>.115 or m['change']>.17:
        return None
    if u['face'].get('issues') or v['face'].get('issues') or m['delta']<.035 or m['delta']>.48:
        return None
    if m['bothMoving'] and m['direction']<-.45:return None
    if u['face'].get('faceEndX') is not None or v['face'].get('faceStartX') is not None:return None
    # A passing face confined to the middle of a long take need not veto a clean boundary.
    # If the boundary detector is unavailable, keep the conservative whole-shot protection.
    for f,side in ((u['face'],'faceEndX'),(v['face'],'faceStartX')):
        if f['faces'] and (side not in f or f['faces']>=.25*f.get('sampled',1)):return None
    if m['brightness']>.35 or m['color']>.30:return None
    split=p['group']!=c['group']
    hold=c['role']=='收尾'
    steady=m['speed']<.022 and m['change']<.087
    horizontal=abs(m['dx'])>.007 and abs(m['dx'])>abs(m['dy'])*1.1
    same=m['bothMoving'] and m['direction']>.7
    # A decisive motion match makes a cleaner direct cut than a superimposed image.
    if same and m['speed']>.024:return None
    dissimilar=m['lines'] is not None and m['lines']<-.42
    if horizontal or (abs(m['focus'])>.095 and (dissimilar or not steady)):
        direction=m['dx'] if horizontal else m['focus']
        name='向右划像' if direction>0 else '向左划像'
        fx='wiperight' if direction>0 else 'wipeleft'
        method='motion-prompt-045'
        why='顺着水平运动揭开下一景' if horizontal else '沿视觉重心的移动方向换景'
        n=min(room, max(5,round(8-32*m['speed'])))
        fit=.35+.21*horizontal+.13*min(1,abs(direction)*12)-.12*same
    elif steady and not dissimilar and m['delta']<.27 and m['brightness']<.22 and m['color']<.21:
        name='短叠化';fx='fade';method='motion-prompt-044'
        why='两侧运动平缓，短叠化衔接环境变化'
        n=min(room, max(5,round(5+min(p['frames'],c['frames'])/18-28*m['speed'])))
        fit=.36+.14*m['layout']+.1*(1-m['brightness']*4)-.15*(m['detail']>60)
    else:return None
    # Reject a handle that crosses a new action/cut beyond the proposed out point.
    last=u['exit']['pic'].astype(float)
    for frame in u['handle'][:n]:
        jump=float(np.abs(frame.astype(float)-last).mean()/255)
        if jump>.15:return None
        last=frame.astype(float)
    if bridge:why+='，延续现场声'
    elif split:why+='，分隔两个段落'
    fit+=.24*split+.09*hold+.09*bridge+.08*min(1,min(p['frames'],c['frames'])/51)
    return dict(type=name,filter=fx,method=method,frames=n,reason=why,score=round(float(fit),4))


def design(profiles,plan,rows,talking,blocked=()):
    transitions=[];issues=[];candidates=[]
    for i in range(1,len(profiles)):
        u=profiles[i-1];v=profiles[i];m=metrics(u,v)
        p,c=plan['clips'][i-1:i+1]
        a=rows[p['key']];b=rows[c['key']]
        bridge=any(s['first']<i<s['first']+s['count'] for s in plan.get('audio',[]))
        m['audioContinuous']=bridge
        if m['bothMoving'] and m['direction']<-.77 and m['speed']>.066:
            issues.append(dict(index=i,reason='切口两侧快速反向移动'))
        if m['delta']<.022:
            issues.append(dict(index=i,reason='相邻镜头近乎重复'))
        label,mid,why=_direct(u,v,m,c,bridge)
        available=math.floor((a['high']-p['end'])*30+.00001)
        room=min(available,int(c['frames']*.26),len(u['handle']),8)
        speech=bool({i-1,i}&talking) or u['face']['speaking'] or v['face']['speaking']
        for pos,row in ((i-1,a),(i,b)):
            original=next((g['source'] for g in plan.get('audio',[]) if
                           g['first']<=pos<g['first']+g['count'] and 'source' in g),pos)
            if pos==original and _protected(row):speech=True
        m['speechProtected']=speech
        item=dict(at=i,type=label,reason=why,frames=0,method=mid,filter='cut',metrics=m,
                  frame=c['timeline'][0],leftExtra=None)
        transitions.append(item)
        if speech or (a['id'],b['id']) in blocked:continue
        candidate=_option(u,v,p,c,m,room,bridge)
        if candidate:
            m['overlapFit']=candidate['score']
            candidates.append((item,candidate,p))
    # Compare the entire sequence first. Avoid repeating an effect at every group boundary.
    if candidates:
        item,chosen,p=max(candidates,key=lambda x:x[1]['score'])
        item.update(chosen,leftExtra=[p['end'],round(p['end']+chosen['frames']/30,9)])
    return transitions,issues


def handles(plan,tracks):
    n=len(tracks);result=[0]*n
    if not plan or not plan.get('transitions'):return result
    need(len(plan['transitions'])==n-1,'转场数量与镜头数不一致')
    for k,t in enumerate(plan['transitions'],1):
        fx=t['filter'];amount=t['frames']
        need(t['at']==k and t['method'] in METHODS and
             fx in {'cut','fade','wiperight','wipeleft'} and fx.startswith(METHODS[t['method']]) and
             type(amount) is int and ((amount==0 and fx=='cut') or
              (fx!='cut' and 3<=amount<=min(12,tracks[k][2]//3))),'转场方式或时长无效')
        result[k-1]=amount
    return result

def video_input(folder,plan,parts,extra,ff,duration):
    """Extend the outgoing video handle only. The incoming video and both audio clocks stay fixed."""
    if not any(extra):
        (folder/'videos.txt').write_text(''.join(f'file v{i}.mp4\n' for i in range(len(parts))))
        return ['-f','concat','-safe','1','-i','videos.txt']
    inputs=[];edges=[];groups=[];piece=[]
    for i,p in enumerate(parts):
        piece.append(f'file v{i}.mp4\n')
        if extra[i] or i==len(parts)-1:
            j=len(groups);file=f'parts{j}.txt'
            (folder/file).write_text(''.join(piece));piece=[]
            inputs+=['-threads','2','-f','concat','-safe','1','-i',file]
            edges.append(f'[{j}:v]fps=30,format=yuv444p,settb=1/30,setpts=N[seg{j}]')
            if extra[i]:groups.append(plan['transitions'][i])
    left='seg0'
    for j,t in enumerate(groups,1):
        fx=t['filter'];dur=t['frames']/30;offset=t['frame']/30
        edges.append(f'[{left}][seg{j}]xfade=transition={fx}:duration={dur:.9f}:offset={offset:.9f}[join{j}]')
        left=f'join{j}'
    edges.append(f'[{left}]format=yuv420p,trim=end_frame={plan["frames"]},setpts=N/(30*TB)[out]')
    ff(folder,[*inputs,'-filter_complex',';'.join(edges),'-map','[out]','-an','-c:v','libx264','-threads:v','4',
        '-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709',
        '-colorspace','bt709','-video_track_timescale','30000','-movflags','+faststart','joined.mp4'],duration)
    return ['-i','joined.mp4']

def audit(t,before,after,preview):
    # Compare the encoded boundary with the two actual source handles, on a small RGB grid.
    i=t['at'];n=t['frames']
    def small(frame):return cv.resize(frame,(96,54),interpolation=cv.INTER_AREA).astype(float)
    view=[small(f) for f in after[:n+2]]
    if (not len(before) or len(view)<n+2 or len(preview[i]['head'])<n+2 or
            len(preview[i-1]['handle'])<n):
        return dict(at=i,frames=n,method=t['method'],type=t['type'],errors=['缺少接缝复查帧'],mae=[],change=[])
    distances=[];diffs=[]
    for k,actual in enumerate(view):
        expected=preview[i]['head'][k].astype(float)
        if k<n:
            tail=preview[i-1]['handle'][k].astype(float)
            frac=k/n
            if t['filter']=='fade':expected=tail*(1-frac)+expected*frac
            elif t['filter']=='wipeleft':expected[:,:round(96*(1-frac))]=tail[:,:round(96*(1-frac))]
            else:expected[:,round(96*frac):]=tail[:,round(96*frac):]
        distances.append(round(float(np.abs(actual-expected).mean()),2))
        diffs.append(round(float(np.abs(actual-(view[k-1] if k else small(before[-1]))).mean()),2))
    issues=[]
    if max(distances,default=255)>30:issues.append('实际转场和原片接缝不一致')
    if n and len(distances)>1 and np.median(distances)>16:
        issues.append('转场连续多帧偏离实际原片')
    if n and max(diffs,default=0)>72:issues.append('过渡中出现明显跳变')
    if n and sum(x<.16 for x in diffs)>=3:issues.append('转场中有连续定格')
    if any(v.mean()<7 or v.mean()>249 for v in view):issues.append('切口出现异常黑白帧')
    return dict(at=i,frames=n,method=t['method'],type=t['type'],errors=issues,mae=distances,change=diffs)
