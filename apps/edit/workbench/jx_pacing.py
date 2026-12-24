"""Balance shot durations and check whether a hold earns its time after camera motion compensation."""
from collections import defaultdict
import numpy as np
from jx_visual_gate import cv
from workflow import need

def allocate(pattern):
    # Preserve the skill's grouping and order, then share time across the entire sequence.
    cuts=pattern['clips']; n=len(cuts); total=pattern['frames']
    avg=total/n
    # Very short travel pieces need enough changes of viewpoint. Never stretch one
    # shot to fill the time lost when another candidate fails.
    limit=round(max(90,total*.103))
    if total<=180:limit=max(45,round(total*.49))
    if n==3:limit=min(limit,round(total*.46))
    groups=defaultdict(list)
    for i,x in enumerate(cuts):groups[x['group']].append(i)
    holds=[v[-1] for v in groups.values()]
    floor=min(24,max(10,round(total*.15)))
    if n*limit-(n-len(holds))*3<total or n*floor+5*len(holds)>total:raise ValueError('应补充镜头或调整节奏')
    # Blend the rhythm proposal with reading time. Preserve variations, but cap
    # each long beat, redistributing excess *before* source windows are scored.
    target=np.array([avg*.54+.46*x['frames'] for x in cuts])
    count=np.array([min(limit,max(floor,round(x))) for x in target],dtype=int)
    for i in range(n):
        if i not in holds:count[i]=min(limit-3,count[i])
    for _ in range(total+n):
        left=total-int(count.sum())
        if not left:break
        if left>0:
            options=[i for i in range(n) if count[i]<limit-(0 if i in holds else 3)]
            if not options:raise ValueError('无可分配的镜长')
            count[max(options,key=lambda i:target[i]-count[i])]+=1
        else:
            options=[i for i in range(n) if count[i]>floor+(4 if i in holds else 0)]
            if not options:raise ValueError('时长不足')
            count[max(options,key=lambda i:count[i]-target[i])]-=1
    for g in groups.values():
        while count[g[-1]]<max(count[g[:-1]])+3:
            j=max(g[:-1],key=lambda i:count[i])
            if count[j]<=floor or count[g[-1]]>=limit:raise ValueError('节奏无法满足')
            count[j]-=1;count[g[-1]]+=1
    stamp=0
    for clip,value in zip(cuts,count):
        v=int(value)
        clip.update(frames=v,timeline=[stamp,stamp+v],start=0,end=v/30)
        stamp+=v
    need(stamp==total,'节奏复核未对齐成片时间线')
    return pattern


def evidence(seq,face,total,index,n,offset=0):
    """Changes of composition after removing small translation, rotation, scale and brightness shifts."""
    indices=sorted(set(range(0,len(seq),6))|{len(seq)-1})
    frames=[cv.resize(cv.cvtColor(seq[i],cv.COLOR_RGB2GRAY),(160,90),interpolation=cv.INTER_AREA) for i in indices]
    scores=[];still=longest=0.
    for j,(a,b) in enumerate(zip(frames,frames[1:])):
        old=cv.goodFeaturesToTrack(a,70,.022,5,blockSize=5)
        reg=a
        if old is not None and len(old)>=6:
            new,ok,err=cv.calcOpticalFlowPyrLK(a,b,old,None,winSize=(17,17),maxLevel=2)
            good=(ok.ravel()>0)&(err.ravel()<16)
            if good.sum()>=5:
                m,_=cv.estimateAffinePartial2D(old[good],new[good],method=cv.LMEDS)
                if m is not None and np.isfinite(m).all() and np.linalg.norm(m[:,2])<24:
                    reg=cv.warpAffine(a,m,(160,90),borderMode=cv.BORDER_REFLECT_101)
        diff=(cv.GaussianBlur(reg,(5,5),0).astype(float)-cv.GaussianBlur(b,(5,5),0))[6:-6,9:-9]
        diff=np.abs(diff-np.median(diff))
        score=float(.65*(diff>13).mean()+.35*min(1.,diff.mean()/39))
        scores.append(score)
        dt=(indices[j+1]-indices[j])/30
        still=still+dt if score<.079 else 0.
        longest=max(longest,still)
    seconds=(len(seq)+offset)/30
    activity=float(np.mean(scores)) if scores else 0.
    # A readable reaction or a meaningful change can support a longer shot.
    readable=bool(face['faces']>=max(3,face.get('sampled',8)*.40))
    cap=max(3.,total/30*.103)
    if total<=180:cap=min(cap,max(1.5,total/30*.49))
    if n==3:cap=min(cap,total/30*.46)
    local=1.98+min(.99,activity*6.)+(.40 if readable else 0)
    if total>360:local+=min(4.,(total-360)/270)
    if total>900:local=max(local,total/30/n*1.5)
    limit=min(cap,local)
    issues=[]
    if seconds>limit+.016:issues.append('收尾镜占用过久，需重新分配镜长' if index==n-1 else '镜头停留超过画面可支持时长')
    if longest>max(1.96,total/30*.092) and not readable:
        issues.append('扣除相机晃动后，画面连续停留过久')
    return dict(seconds=round(seconds,3),limit=round(limit,3),change=round(activity,4),
                stillSeconds=round(longest,3),issues=issues)
