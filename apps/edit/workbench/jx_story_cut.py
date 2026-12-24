"""Evaluate actual source intervals and their joins. Never use old cuts or scores from a different interval."""
from collections import Counter
from functools import lru_cache
import math
import subprocess
import numpy as np
import jx_vision as vision
import jx_visual_gate as gate
import jx_story_events as events
import jx_story_sound as sound
import jx_rhythm as rhythm
import jx_pacing as pacing
import jx_transitions as transitions
from workflow import need

FPS=30
SAMPLE=6


def decode(path,start,seconds,wide,fps=SAMPLE):
    w,h=(320,180) if wide else (180,320)
    cmd=['ffmpeg','-nostdin','-v','error','-threads','3','-filter_threads','1','-protocol_whitelist','file',
         '-ss',str(start),'-t',str(seconds),'-i',path,'-map','0:v:0','-an','-sn','-dn',
         '-vf',f'fps={fps}:start_time=0,scale={w}:{h}:flags=fast_bilinear,format=rgb24',
         '-f','rawvideo','-threads','1','pipe:1']
    raw=subprocess.check_output(cmd,timeout=max(60,seconds*4))
    return np.frombuffer(raw,'u1').reshape(-1,h,w,3)


def samples(path,track,info):
    """Inspect motion densely and infer subjects at the actual timestamps."""
    a=track['start'];span=round(track['end']-a,3)
    rgb=decode(path,a,span,info['aspect']=='横')
    inspected=gate.assess(rgb)
    need(len(inspected)>=6,'采样不足一秒')
    stat=path.stat()
    with vision._LOCK:
        t,vec,counts=vision._sample(str(path),float(a),span,stat.st_size,stat.st_mtime_ns)
    need(len(t)>0,'未取得原片画面特征。')
    fields=list(vision._labels(vec))
    dims=events.roles(vec)
    # Dense boundary color, detail and motion descriptors are independent of the sparse index.
    colors=rgb[:,::12,::12].mean((1,2))/255.
    return dict(time=np.array(t)+a,vec=vec,labels=fields,faces=counts,dims=dims,colors=colors,
                values=inspected,source=info,track=track,
                excluded=Counter(s for f in inspected for s in f['reasons']))


def runs(items):
    begin=None
    for i,s in enumerate(items+[dict(bad=True)]):
        if not s['bad'] and begin is None:begin=i
        if s['bad'] and begin is not None:
            if i-begin>=4:yield begin,i
            begin=None


def describe(shot):
    return dict(source=shot['src'],start=shot['a'],end=shot['b'],labels=shot['tags'],
                quality=round(shot['quality'],3),motion=round(shot['motion'],3),
                speechRisk=round(shot['risk'],3),role=events.ROLES[shot['kind']])


def windows(sample,src,frames,excluded=()):
    # Recompute all scores for exactly what would play. One frame of margin at a detected fault.
    duration=frames/FPS
    track=sample['track'];origin=track['start']
    candidates=[]
    for l,r in runs(sample['values']):
        first=math.ceil((origin+l/SAMPLE)*FPS)+(3 if l else 1)
        last=math.floor(min(track['end'],origin+r/SAMPLE)*FPS)-frames-(3 if r<len(sample['values']) else 1)
        if first>last:continue
        for f in sorted(set(range(first,last+1,5))|{last}):
            a=f/FPS;b=(f+frames)/FPS
            if any(a<y and b>x for x,y in excluded):continue
            ii=np.flatnonzero((sample['time']>=a)&(sample['time']<b))
            if not len(ii):continue
            x=max(l,math.floor((a-origin)*SAMPLE));y=min(r,math.ceil((b-origin)*SAMPLE))
            section=sample['values'][x:y]
            if len(section)<3 or any(o['bad'] for o in section):continue
            span=np.array([o['motion'] for o in section])
            peak=float(span.max());move=float(span.mean());edge=max(float(span[0]),float(span[-1]))
            if peak>.93 or edge>.78 or move>.65:continue
            q=float(np.mean([o['quality'] for o in section]))
            if q<.25:continue
            direction=np.array([[o['dx'],o['dy']] for o in section])
            flow=direction.mean(0)
            reversal=float(np.linalg.norm(direction,axis=1).mean()-np.linalg.norm(flow))
            if reversal>.045:continue
            var=np.mean(sample['vec'][ii],axis=0)
            coherence=float(np.linalg.norm(var))
            if coherence<.8:continue
            tags=Counter(t['label'] for j in ii for t in sample['labels'][j])
            roles=np.mean(sample['dims'][ii],axis=0)
            person=sum(bool(sample['faces'][j]) for j in ii)/len(ii)
            actors=sum(any(t['group'] in ('动作','人物') for t in sample['labels'][j]) for j in ii)/len(ii)
            roles[1]=min(1.,roles[1]+.26*person)
            roles[2]=min(1.,roles[2]+.17*actors)
            # A cut through a speaking face cannot be hidden with ambience.
            risk=sound.voice_risk(track,a,b)
            # Prefer independently clean foreground sound and avoid admitting a new face at the exit.
            arrivals=[float(sample['time'][j])-a for j in ii if sample['faces'][j]]
            if arrivals and min(arrivals)>duration-.42 and len(ii)>1:continue
            box=sample.get('soundmap')
            noise=box.estimate(a,b) if box is not None else 0.
            if person and noise>=.93 and risk>=.50:continue
            if person>.25 and risk>=.7:continue
            movement=math.exp(-((move-.18)/.27)**2)
            quiet_end=max(0.,1.-float(np.mean(span[-2:]))*2)
            interest=max(roles[1],roles[2],roles[4])
            quality=.41*q+.17*movement+.14*coherence+.10*interest+.10*person+.08*actors
            quality-=.26*risk+1.55*reversal+.12*edge
            if move<.014:quality-=.10
            if quality<.23:continue
            quality-=.13*noise
            if duration>1.9 and not person:
                novelty=float(1.-np.min(sample['vec'][ii]@sample['vec'][ii].T))
                if novelty<.028:quality-=.16
                if duration>2.45 and novelty<.018:continue
            values=sample['colors'][x:y]
            shot=dict(src=src,a=a,b=b,frames=frames,tags=[k for k,n in tags.most_common(3)],
                      roles=roles,kind=int(np.argmax(roles)),person=person,motion=move,flow=flow,
                      quiet=quiet_end,quality=float(quality),risk=risk,vec=var/coherence,
                      first=values[0],last=values[-1],time=sample['source']['time'],aspect=sample['source']['aspect'])
            candidates.append(shot)
    best=[]
    for c in sorted(candidates,key=lambda s:-s['quality']):
        if any(abs(c['a']-v['a'])<duration*.65 for v in best):continue
        best.append(c)
        if len(best)>=3:break
    return best


def link(u,v):
    if u['aspect']!=v['aspect'] or u['src']>=v['src']:return None
    cos=float(u['vec']@v['vec'])
    shared=bool(set(u['tags'])&set(v['tags']))
    jump=float(np.linalg.norm(u['last']-v['first']))
    if cos>.964 or (cos<.46 and not shared) or (jump>.86 and cos<.6):return None
    du,dv=u['flow'],v['flow']
    opposition=bool(du@dv<-.00025)
    if opposition and np.linalg.norm(du-dv)>.075:return None
    viewpoint=float(abs(u['roles'][0]-v['roles'][0]))+abs(u['person']-v['person'])
    role_change=u['kind']!=v['kind']
    # Related content at a different scale, carrying action or gaze across the cut.
    match=.27*min(1.,max(0.,(cos-.4)/.31))+.15*shared+.14*role_change
    match+=.13*min(1.,viewpoint*2)+.16*max(0.,1.-jump)+.15*(not opposition)
    match-=max(0.,cos-.82)*2.25
    return float(match)


def position(c,i,n,ending):
    wide,actor,action,detail,response,result=c['roles']
    if i==0:
        return .55*max(wide,actor,action)+.23*c['person']+.22*(1-c['risk'])
    if ending:
        return .40*max(response,result,actor)+.26*c['quiet']+.18*c['person']+.16*(1-c['risk'])
    return .65*max(action,detail,actor)+.35*min(1,c['motion']*4)


def purpose(c,i,n,ending):
    if i==0:return '引入人物' if c['person']>=.25 else '交代环境'
    if ending:return '停留看结果' if i==n-1 else '看清第一段动作'
    return ('补充环境','切回人物','承接动作','展示细节','观察反应','展示变化')[c['kind']]


def layout(n,seconds):
    # Ask the installed rhythm skill for relative durations only after establishing a story.
    shots=[dict(source=str(i),start=0,end=seconds+1) for i in range(n)]
    return pacing.allocate(rhythm.arrange(dict(style='auto',shots=shots,seconds=seconds)))


def storylines(samples,seconds,excluded=None):
    # Joint search over different shot counts, not one shot per file or a fixed divisor.
    @lru_cache(None)
    def alternatives(src,frames):
        choices=windows(samples[src],src,frames,(excluded or {}).get(src,()))
        if excluded is not None:
            # A rejected interval can never return. Prefer a new take to an adjacent salvage.
            choices=[c for c in choices if c['risk']<.7]
            for c in choices:
                if src in excluded:c['quality']-=.19
                if c['risk']>.38:c['quality']-=.12
        return choices
    @lru_cache(None)
    def paired(a,b):
        u=positions[a];v=positions[b]
        base=link(u,v)
        if base is None:return None
        return .77*base+.23*transitions.estimate_join(u,v)
    proposals=[];positions={}
    for n in range(3,min(len(samples),12)+1):
        try:pattern=layout(n,seconds)
        except ValueError:continue
        lengths=[c['frames'] for c in pattern['clips']]
        if min(lengths)<min(24,round(seconds*5)) or max(lengths)>max(165,seconds*18):continue
        if n>4 and max(lengths)>max(125,seconds*11):continue
        stages=[]
        for i,clip in enumerate(pattern['clips']):
            eligible=sorted(samples)[i:len(samples)-(n-1-i)]
            stages.append([v for src in eligible for v in alternatives(src,clip['frames'])])
        if any(not v for v in stages):continue
        positions.update((id(c),c) for stage in stages for c in stage)
        beam=[(0.,[],[])]
        for i,stage in enumerate(stages):
            ending=pattern['clips'][i]['role']=='收尾'
            expanded=[]
            for score,sequence,joins in beam:
                for c in stage:
                    relation=paired(id(sequence[-1]),id(c)) if sequence else .65
                    if relation is None:continue
                    if sequence:
                        sims=[float(s['vec']@c['vec']) for s in sequence]
                        if max(sims)>.976 or np.mean(sims)<.42:continue
                    repeats=sum(x['kind']==c['kind'] for x in sequence[-2:])
                    value=.53*c['quality']+.25*relation+.22*position(c,i,n,ending)-.044*repeats
                    expanded.append((float(score+value),sequence+[c],joins+[relation]))
            # Keep several distinct routes even when a single source has many near-identical windows.
            beam=[];paths=Counter()
            for row in sorted(expanded,key=lambda x:-x[0]):
                path=tuple(c['src'] for c in row[1])
                if paths[path]>=2:continue
                paths[path]+=1;beam.append(row)
                if len(beam)==75:break
            if not beam:break
        for score,sequence,joins in beam:
            diversity=len(set(c['kind'] for c in sequence))
            role_span=np.stack([c['roles'] for c in sequence]).max(axis=0).mean()
            motion=float(np.mean([c['motion'] for c in sequence]))
            # More movement tolerates shorter lead-ins. Penalize unreadable flashes and static waits.
            dwell=1.34-.85*min(.45,motion)
            durations=np.array([c['frames']/FPS for c in sequence])
            pauses=np.array([c['role']=='收尾' for c in pattern['clips']])
            pace=np.mean(np.abs(np.log(durations/np.where(pauses,1.72*dwell,dwell))))
            merit=score/n+.07*min(diversity,4)/4+.16*role_span-.16*pace
            proposals.append((float(merit),sequence,joins,pattern))
    return sorted(proposals,key=lambda x:-x[0],reverse=False)


def independent_check(path,shot):
    # Re-seek from the actual in point at a different sampling rate from the first pass.
    raw=decode(path,shot['a'],shot['frames']/FPS,shot['aspect']=='横',10)
    checks=gate.assess(raw)
    reasons=[r for row in checks for r in row['reasons']]
    if len(checks)<int(shot['frames']/3)-1:reasons.append('画面不足')
    return len(checks),reasons


def review_export(path,plan,width,height):
    """Read every encoded frame at display cadence, resetting motion at real cut points."""
    report=[];warnings=[]
    for p in plan['clips']:
        f=p['frames'];start=p['timeline'][0]
        raw=decode(path,start/FPS,f/FPS,width>=height,FPS)
        checks=gate.assess(raw)
        counts=Counter(r for c in checks for r in c['reasons'])
        if len(checks)!=f:counts['复查帧数与剪辑表不一致']+=1
        if counts:warnings.append(f"第 {p['index']+1} 镜建议复看"+'、'.join(counts))
        report.append(dict(index=p['index'],frames=len(checks),issues=dict(counts),
                           horizonEvidence=sum(c['tilt'] is not None for c in checks)))
    return dict(frames=sum(c['frames'] for c in report),shots=report,warnings=warnings)
