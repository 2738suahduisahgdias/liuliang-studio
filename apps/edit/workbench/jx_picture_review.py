"""Inspect true frame boundaries and the content of complete shots, independently of retrieval."""
from collections import Counter
from functools import lru_cache
import subprocess
import numpy as np
import jx_vision as vision
import jx_visual_gate as gate
from jx_visual_gate import cv
import jx_face_review as faces
import jx_pacing as pacing
import jx_acoustics as acoustic
import jx_transitions as trans
import jx_story_sound as sound
from workflow import need

# Competing prompts, instead of assuming the nearest index word is a fact.
CONCEPTS={
 '屏幕操作':('低头看手机的手部特写','手里拿着智能手机，正在操作屏幕','手指在手机屏幕上滑动'),
 '环境全景':('旅行时看到的开阔风景','远处的自然景色和天空','开阔的户外环境全景'),
 '人物互动':('人物脸部近景','几个人面对镜头互动','旅行时拍到的人物表情'),
 '活动过程':('户外正在进行的体育活动','人物正在运动，能看见全身','人们正在做一件事情'),
 '物件细节':('一件物品的特写','手部细节近景','桌面上的物品'),
 '饮食':('餐厅里在用餐','食物和饮料特写','餐桌上的美食'),
 '路途':('街道上的车辆','公路上行驶的交通工具','道路和城市街景'),
 '室内':('室内空间陈设','室内环境','房间里的家具'),
 '杂乱近景':('挡住镜头的衣服或地面','误拍的脚和地面','看不出主体的模糊画面')}
@lru_cache(1)
def concepts():
    with vision._LOCK:
        raw=vision._clip().text([s for g in CONCEPTS.values() for s in g])
    return vision._normalize(raw.reshape(len(CONCEPTS),3,-1).mean(axis=1))


def decode(path,start,frames,wide,extra=0):
    w,h=(640,360) if wide else (360,640)
    cmd=['ffmpeg','-nostdin','-v','error','-threads','3','-filter_threads','1','-protocol_whitelist','file',
         '-ss',str(start),'-t',str((frames+extra)/30),'-i',str(path),'-map','0:v:0','-an','-sn',
         '-vf',f'fps=30:start_time=0,scale={w}:{h}:flags=fast_bilinear,format=rgb24',
         '-f','rawvideo','-threads','1','pipe:1']
    raw=subprocess.check_output(cmd,timeout=max(90,frames//6))
    return np.frombuffer(raw,'u1').reshape(-1,h,w,3)[:frames+extra]


def labels(batch):
    # Fresh CLIP inference on the actual timeline, including positions between library samples.
    idx=np.unique(np.rint(np.linspace(.12,.88,4)*(len(batch)-1)).astype(int))
    rgb=np.stack([cv.resize(batch[i],(224,224),interpolation=cv.INTER_AREA) for i in idx])
    with vision._LOCK:
        vec=vision._clip().images(rgb)
        words=list(vision._labels(vec))
    predictions=vec@concepts().T
    score=predictions.mean(0)
    order=np.argsort(-score)
    best=int(order[0]);margin=float(score[best]-score[order[1]])
    votes=int((predictions.argmax(1)==best).sum())
    category=list(CONCEPTS)[best] if votes>=len(idx)*.65 and margin>.006 else ''
    counter=Counter(t['label'] for row in words for t in row if t['confidence']>=.64)
    tags=[t for t,n in counter.most_common() if n>=max(2,len(idx)*.7)]
    return dict(category=category,agreement=votes,margin=round(margin,4),tags=tags,vec=vision._normalize(vec.mean(0)))


def visual_checks(raw):
    # Require sustained tilt for a mildly oblique horizon. A hard rotation is always disqualifying.
    values=gate.assess(np.stack([cv.resize(x,None,fx=.5,fy=.5,interpolation=cv.INTER_AREA) for x in raw]))
    reasons=Counter(r for row in values for r in row['reasons'])
    tilt='地平线严重倾斜'
    issues=[r for r,n in reasons.items() if r!=tilt or n>=min(5,max(2,len(values)*.13))]
    return dict(checked=len(values),flags=dict(reasons),issues=issues,
                motion=round(float(np.mean([v['motion'] for v in values])),4))


def profile(path,shot,track):
    n=shot['frames']
    extra=min(8,max(0,int((track['end']-shot['b'])*30)))
    raw=decode(path,shot['a'],n,shot['aspect']=='横',extra)
    need(len(raw)>=n,'原片帧数不足，不能核实剪点')
    seq=raw[:n];handle=[]
    if len(raw)>n:
        for f,r in zip(raw[n:],gate.assess(raw[n:])):
            if r['bad']:break
            handle.append(cv.resize(f,(96,54),interpolation=cv.INTER_AREA))
    face=inspect_faces(seq)
    check=visual_checks(seq)
    pace=pacing.evidence(seq,face,shot.get('total',n*5),shot.get('position',0),shot.get('size',5))
    return dict(**check,face=face,pace=pace,**labels(seq),
                head=[cv.resize(f,(96,54),interpolation=cv.INTER_AREA) for f in seq[:12]],
                handle=handle,entry=trans.boundary(seq[:5][::-1]),exit=trans.boundary(seq[-5:]))


def inspect_faces(seq):
    idx=sorted({0,1,2,len(seq)-1,len(seq)-2,len(seq)-3,*np.rint(np.linspace(0,len(seq)-1,10)).astype(int)})
    idx=sorted(set(map(int,idx)) | set(range(max(0,len(seq)-30),len(seq),2)))
    return faces.assess(seq[idx],positions=idx,fps=30)


def evaluate(profiles,plan):
    n=len(profiles);issues=[];observations=[]
    vec=np.stack([x['vec'] for x in profiles]);sim=vec@vec.T
    means=(sim.sum(axis=1)-1)/(n-1)
    middle=float(np.median(means))
    words=Counter(t for p in profiles for t in set(p['tags']))
    cats=Counter(p['category'] for p in profiles if p['category'])
    stable=[t for t,count in words.most_common() if count>=max(2,n*.42)]
    # A category is only shown if it survives independent in-shot and event-level corroboration.
    # A repeated noun may describe the scene. An action label needs more than co-occurrence.
    allowed={word for group,word,_ in vision._TERMS if group in ('地点','内容')}
    stable=[t for t in stable if t in allowed]
    context=[t for t in stable if t not in ('人物特写','手部特写')][:2]
    for i,(p,c) in enumerate(zip(profiles,plan['clips'])):
        face=p['face']
        failures=list(p['issues'])+list(face['issues'])+p.get('pace',{}).get('issues',[])
        cat=p['category']
        if face['speaking'] and c['frames']<45:
            failures.append('人物嘴部持续活动，短镜容易只留下半句话')
        near=[j for j in (i-1,i+1) if 0<=j<n]
        closeness=max(float(sim[i,j]) for j in near)
        recurring=[t for t in p['tags'] if t in stable]
        isolated=(not recurring and (means[i]<middle-.09 or closeness<.56))
        if cat=='屏幕操作' and cats[cat]==1 and not any(profiles[j]['category'] in ('屏幕操作','物件细节') and sim[i,j]>.74 for j in near):
            failures.append('孤立的屏幕操作，前后镜头没有交代用途')
        elif cat=='杂乱近景' and not face['faces'] and p['margin']>.018:
            failures.append('主体不清楚，疑似误拍或遮挡')
        elif not face['faces'] and isolated and (cat=='物件细节' or means[i]<middle-.145 or closeness<.50):
            failures.append('与前后镜头联系弱，细节缺少上下文')
        if i and sim[i-1,i]>.962:failures.append('前后构图和内容过于相似')
        if i==n-1 and cat in ('屏幕操作','杂乱近景') and not face['faces']:
            failures.append('收尾没有可辨认的主体或环境')
        if c['frames']>=75 and p['motion']<.006 and not face['faces']:
            failures.append('长镜缺少可见变化')
        if i==0 and cat=='物件细节' and not face['faces'] and isolated:failures.append('首镜缺少场景或清晰主体')
        for why in dict.fromkeys(failures):issues.append(dict(index=i,reason=why))
        tags=(['人物'] if face['faces'] else [])+([cat] if cat and not face['faces'] else [])+recurring
        observations.append(dict(face=face,pace=p.get('pace'),category=cat,agreement=p['agreement'],confidenceGap=p['margin'],
           tags=list(dict.fromkeys(tags))[:3],contextScore=round(float(means[i]),3),nearest=round(closeness,3),
           frames=p['checked'],flags=p['flags'],motion=p['motion']))
    return issues,observations,context


def check_audio(path,plan,issues):
    raw=acoustic.load_pcm(path,0,plan['frames']/30)
    tags=acoustic.classify(raw)
    observations=[]
    for i,c in enumerate(plan['clips']):
        a,b=[s/30 for s in c['timeline']]
        box=acoustic.analyze(raw[round(a*16000):round(b*16000)],tags,a)
        observations.append(box)
        group=next((g for g in plan.get('audio',[]) if g['first']<=i<g['first']+g['count']),None)
        for reason in box['issues']:
            issue=dict(index=group['source'] if group else i,reason=reason)
            if group:
                begin=group['start']+a-plan['clips'][group['first']]['timeline'][0]/30
                issue['soundRange']=[begin,begin+b-a]
            issues.append(issue)
    return observations

def audit(path,plan,profiles,mix):
    """Reopen the actual encode. Never trust a successful encoder as a content verdict."""
    issues=[];shots=[];joins=[];prev=None;count=0
    levels=audio_levels(path)
    for i,c in enumerate(plan['clips']):
        n=c['frames']
        seq=decode(path,c['timeline'][0]/30,n,mix['width']>=mix['height'])
        need(len(seq)==n,'成片逐帧复查长度不符')
        t=plan['transitions'][i-1] if i else None
        offset=t['frames'] if t else 0
        if t:
            seam=trans.audit(t,prev,seq,profiles)
            joins.append(seam)
            for r in seam['errors']:issues.append(dict(index=i,reason=r,transition=True))
        prev=seq[-1:].copy()
        check=visual_checks(seq[offset:]);face=inspect_faces(seq[offset:])
        check['pace']=pacing.evidence(seq[offset:],face,plan['frames'],i,len(plan['clips']),offset)
        for why in check['issues']+face['issues']+check['pace']['issues']:issues.append(dict(index=i,reason=why))
        db=levels[round(c['timeline'][0]*25/30):round(c['timeline'][1]*25/30)]
        if sound.disruptive(db,i==0):
            issues.append(dict(index=i,reason='编码后现场声出现强烈突响或多次跳变'))
        if face['speaking']:
            group=next((a for a in plan['audio'] if a['first']<=i<a['first']+a['count']),None)
            if not group or group['source']!=i or abs(group['start']+(c['timeline'][0]-plan['clips'][group['first']]['timeline'][0])/30-c['start'])>.001:
                issues.append(dict(index=i,reason='成片中嘴部活动没有使用本镜同期声'))
        shots.append(dict(index=i,frames=n,face=face,transitionFrames=offset,**check));count+=n
    if mix['lufs'] is None or not -24<=mix['lufs']<=-14 or mix['true_peak_dbtp'] is None or mix['true_peak_dbtp']>-1:
        weakest=min(range(len(shots)),key=lambda j:mix['parts'][j].get('input_lufs') or -100)
        issues.append(dict(index=weakest,reason='复测原声响度或真峰值超出交付范围'))
    observations=check_audio(path,plan,issues)
    return dict(frames=count,acoustics=observations,shots=shots,transitions=joins,issues=issues,passed=not issues,
        lufs=mix['lufs'],peak=mix['true_peak_dbtp'],warnings=[x['reason'] for x in issues])


def audio_levels(path):
    buf=subprocess.check_output(['ffmpeg','-v','error','-nostdin','-protocol_whitelist','file',
            '-i',str(path),'-map','0:a:0','-vn','-ac','1','-ar','8000','-f','f32le','pipe:1'],timeout=90)
    pcm=np.frombuffer(buf,'<f4')
    rms=np.sqrt((pcm[:len(pcm)//320*320].reshape(-1,320)**2).mean(axis=1))
    return (20*np.log10(np.maximum(rms,1e-5))).tolist()


def rescan(path,plan,mix):
    # Only evaluate a prior export. It cannot be used as a source of pictures or a recipe for the new edit.
    levels=audio_levels(path)
    checks=[];problems=[]
    for i,c in enumerate(plan['clips']):
        a,b=c['timeline']
        seq=decode(path,a/30,b-a,mix['width']>=mix['height'])
        t=next((t['frames'] for t in plan.get('transitions',[]) if t['at']==i),0)
        face=inspect_faces(seq[t:])
        burst=sound.disruptive(levels[round(a*25/30):round(b*25/30)],i==0)
        pace=pacing.evidence(seq[t:],face,plan['frames'],i,len(plan['clips']),t)
        checks.append(dict(index=i,face=face,burst=burst,pace=pace))
        reasons=list(face['issues'])+pace['issues']
        if face['speaking'] and b-a<45:reasons.append('嘴部活动明显，镜头过短')
        if burst:reasons.append('短促撞击或连续音量跳变')
        problems.extend(dict(index=i,reason=why) for why in reasons)
    observations=check_audio(path,plan,problems)
    return dict(checks=checks,acoustics=observations,issues=problems,passed=not problems)
