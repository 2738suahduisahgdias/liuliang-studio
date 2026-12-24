"""Build event hypotheses from capture time and local visual evidence, before choosing edits."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import datetime as dt
from functools import lru_cache
import io, json, math, re, subprocess
from pathlib import Path
import numpy as np
from PIL import Image
import jx_vision as vision
from workflow import need

ROLES=('环境','人物','动作','细节','回应','结果')
_PHRASES=[
 ('开阔的场景全貌，旅行中的环境远景','让人看清所在地点的全景'),
 ('旅途中表情清楚的人物近景','有一个清晰的人物主体'),
 ('一个人正在进行一项活动','正在发生的运动，清楚完整的动作'),
 ('手的动作或物体的局部特写','活动中值得注意的细节近景'),
 ('人物面对镜头做出反应','人物表情生动，人与人互动'),
 ('活动完成后清楚地展示成果','主体在完整场景中，动作舒展，构图完整')]
@lru_cache(maxsize=1)
def role_vectors():
    with vision._LOCK:
        raw=vision._clip().text([s for pair in _PHRASES for s in pair])
    return vision._normalize(raw.reshape(len(ROLES),2,-1).mean(axis=1))

def roles(vectors):
    scores=vectors@role_vectors().T
    return np.clip(.5+(scores-scores.mean(axis=1,keepdims=True))*10,0,1)

def capture(v):
    # Use camera metadata, never the file copy/edit timestamp. Normalize explicit zones to UTC.
    when=None;basis='无可靠拍摄时间';rotated=False
    try:
        cmd=['ffprobe','-v','error','-protocol_whitelist','file','-select_streams','v:0',
             '-show_entries','format_tags=creation_time,com.apple.quicktime.creationdate:stream_tags=creation_time,rotate:stream_side_data=rotation',
             '-of','json',str(v.path)]
        probe=json.loads(subprocess.check_output(cmd,timeout=12,stderr=subprocess.DEVNULL))
        stream=probe['streams'][0]
        meta=probe.get('format',{}).get('tags',{})
        tags=stream.get('tags',{})
        rotation=next((k['rotation'] for k in stream.get('side_data_list',[]) if 'rotation' in k),tags.get('rotate',0))
        rotated=bool(round(float(rotation)/90)%2)
        for raw in (meta.get('com.apple.quicktime.creationdate'),meta.get('creation_time'),tags.get('creation_time')):
            if not raw:continue
            try:
                parsed=dt.datetime.fromisoformat(raw.replace('Z','+00:00'))
                if not 1980<=parsed.year<=dt.datetime.now().year+1:continue
                when=parsed.astimezone(dt.timezone.utc).replace(tzinfo=None) if parsed.tzinfo else parsed
                basis='拍摄元数据 UTC' if parsed.tzinfo else '相机本地时间'
                break
            except ValueError:pass
    except (ValueError,IndexError,KeyError,OSError,subprocess.SubprocessError):pass
    if when is None:
        match=re.search(r'(?<!\d)((?:19|20)\d{6})[-_T]?(\d{6})(?!\d)',v.path.name)
        if match:
            try:
                when=dt.datetime.strptime(''.join(match.groups()),'%Y%m%d%H%M%S')
                basis='相机文件名时间'
            except ValueError:pass
    return dict(time=when.isoformat(timespec='seconds') if when else None,basis=basis,rotated=rotated)

def descriptor(v,points,stamp,source):
    from jx_visual_gate import assess
    valid=[points[fid] for t,fid in v.frames if fid in points and points[fid][1] and len(points[fid][1])==2048]
    info=dict(id=v.id,source=source,frames=len(valid),duration=v.duration,**stamp)
    info['aspect']='横' if v.width>=v.height else '竖'
    options=[];rejections=Counter()
    if not valid:return info,[]
    vectors=vision._normalize(np.stack([np.frombuffer(p[1],'<f4') for p in valid]))
    evidence=roles(vectors)
    for j,((t,_,jpg),labels) in enumerate(zip(valid,vision._labels(vectors))):
        q=.45
        if jpg:
            try:
                with Image.open(io.BytesIO(jpg)) as im:
                    rgb=np.array(im.convert('RGB'))
                info['aspect']='横' if rgb.shape[1]>=rgb.shape[0] else '竖'
                row=assess(rgb[None,...])[0]
                if row['bad']:
                    rejections.update(row['reasons'] or ['画面不可用']);continue
                q=row['quality']
            except (ValueError,OSError):continue
        strength=max((x['confidence'] for x in labels),default=0)
        # A legible subject, action or response matters as much as empty clean surfaces.
        subject=max(evidence[j,1],evidence[j,2],evidence[j,4])
        rank=.43*q+.20*strength+.24*subject+.13*min(1,min(t,v.duration-t)/2)
        options.append(dict(t=float(t),v=vectors[j],rank=float(rank),q=q,roles=evidence[j],
            tags=[x['label'] for x in labels],groups=[x['group'] for x in labels]))
    info['rejected']=dict(rejections);info['usable']=len(options)
    # Keep alternate viewpoints within a long source. One vote per source in any event.
    picked=[]
    for x in sorted(options,key=lambda r:-r['rank']):
        if any(float(y['v']@x['v'])>.91 for y in picked):continue
        picked.append(x)
        if len(picked)==4:break
    return info,picked

def compatible(a,b):
    return (a['aspect']==b['aspect'] and a['basis']==b['basis'] and
            (a['time'] or '')[:10]==(b['time'] or '')[:10])

def separation(a,b):
    if not a['time'] or not b['time']:return None
    return abs((dt.datetime.fromisoformat(a['time'])-dt.datetime.fromisoformat(b['time'])).total_seconds())

def discover(pool,choices,seconds):
    # A medoid defines a single activity, not a chain that can drift into unrelated events.
    observations=[(i,x) for i,opts in enumerate(choices) for x in opts if pool[i]['duration']>=1.5]
    need(len(observations)>=3,'通过画面检查的候选不足，无法自动组接。')
    vec=np.stack([x['v'] for _,x in observations])
    similarities=vec@vec.T
    hypotheses={}
    for index,(i,seed) in enumerate(observations):
        near={}
        for k,(j,x) in enumerate(observations):
            if not compatible(pool[i],pool[j]):continue
            gap=separation(pool[i],pool[j])
            if gap is not None and gap>5400:continue
            sim=float(similarities[index,k])
            shared=bool(set(x['tags'])&set(seed['tags']))
            if sim<(.66 if gap is None else .50 if shared or gap<1200 else .59):continue
            temporal=0 if gap is None else math.exp(-gap/2200)
            score=.36*x['rank']+.37*sim+.13*shared+.14*temporal
            if j not in near or score>near[j][0]:near[j]=(score,k)
        if len(near)<3:continue
        keep=[];left=list(near.values())
        while left and len(keep)<12:
            def gain(pair):
                overlap=max((float(similarities[pair[1],q]) for q in keep),default=0)
                return pair[0]-max(0,overlap-.79)*1.25
            best=max(left,key=gain);left.remove(best);keep.append(best[1])
        ident=tuple(sorted(observations[k][0] for k in keep))
        strength=np.stack([observations[k][1]['roles'] for k in keep])
        cover=float(np.mean(np.max(strength,axis=0)))
        interaction=float(np.mean(np.max(strength[:,[1,2,4]],axis=1)))
        pairwise=similarities[np.ix_(keep,keep)][np.triu_indices(len(keep),1)]
        variety=float(np.mean(np.clip((.94-pairwise)/.25,0,1)))
        coherence=float(np.mean(np.clip((pairwise-.4)/.36,0,1)))
        completeness=min(1,len(keep)/max(4,min(9,seconds/1.6)))
        # Require an event with enough material. Reward both continuity and differences of view.
        merit=(.22*cover+.14*interaction+.17*variety+.20*coherence+.18*completeness+
               .09*float(np.mean([observations[k][1]['rank'] for k in keep])))
        if ident in hypotheses and merit<=hypotheses[ident]['score']:continue
        members=[(observations[k][0],observations[k][1]) for k in keep]
        tags=Counter(t for _,x in members for t in x['tags'])
        themes=[t for t,n in tags.most_common(3) if n>=2]
        hypotheses[ident]=dict(score=merit,members=members,theme=themes,coverage=round(cover,3),
                                 day=(pool[i]['time'] or '')[:10],coherence=round(coherence,3))
    return sorted(hypotheses.values(),key=lambda h:-h['score'])

def build(videos,features,seconds,update):
    update('读取相机拍摄时间和画幅，核对本批索引')
    with ThreadPoolExecutor(max_workers=3) as workers:stamps=list(workers.map(capture,videos))
    pool=[];choices=[]
    for i,(v,stamp) in enumerate(zip(videos,stamps)):
        if i%10==0:update(f'初筛废镜和主体动作 · {i+1} / {len(videos)}')
        meta,options=descriptor(v,features[v.v],stamp,i+1)
        pool.append(meta);choices.append(options)
    update('按拍摄时间与场景识别事件，比较动作、人物和视角变化')
    events=discover(pool,choices,seconds)
    need(events,'找不到同一时段内有三种可用视角的事件，已避免跨场景拼接。')
    return pool,events

def shortlist(pool,event,seconds):
    selected=[]
    for i,x in event['members']:
        meta=pool[i]
        span=round(min(meta['duration'],max(14,min(32,seconds+3))),3)
        begin=round(max(0,min(meta['duration']-span,x['t']-span/2)),3)
        selected.append(dict(**meta,start=begin,seconds=span,labels=x['tags'],point=x['t'],score=round(x['rank'],3)))
    return sorted(selected,key=lambda s:(s['time'] or '',s['source']))

def describe(event):
    return dict(day=event['day'],theme=event['theme'],sources=len(event['members']),score=round(event['score'],4),
                coherence=event['coherence'],coverage=event['coverage'])
