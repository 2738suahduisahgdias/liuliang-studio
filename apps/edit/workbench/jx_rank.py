"""镜寻 · 以原片秒数对齐画面、声场、对白；给出互不重叠的可回放选段。"""
import math, re, subprocess as sp, collections
import numpy as np

def signals(path, start, duration):
    head=['ffmpeg','-nostdin','-v','error','-threads','3','-filter_threads','1',
          '-protocol_whitelist','file','-ss',str(start),'-t',str(duration),'-i',str(path)]
    def read(opts):
        return sp.run(head+opts+['pipe:1'],capture_output=True,timeout=duration*3+60,check=True).stdout
    data=read(['-map','0:v:0','-an','-vf','fps=4,scale=112:64:flags=fast_bilinear,format=gray','-f','rawvideo'])
    frames=np.frombuffer(data,np.uint8).reshape(-1,64,112).astype('f')
    if len(frames)<3: raise ValueError('画面过短或无法采样')
    luma=frames.mean((1,2))
    detail=np.abs(np.diff(frames,axis=2)).mean((1,2)) + np.abs(np.diff(frames,axis=1)).mean((1,2))
    motion=np.r_[0,np.abs(np.diff(frames,axis=0)).mean((1,2))]
    try:
        a=read(['-map','0:a:0','-vn','-ac','1','-ar','8000','-f','s16le'])
    except sp.CalledProcessError: a=b''
    pcm=np.frombuffer(a,dtype='<i2').astype('f')/32768.
    rms=np.sqrt(np.mean(pcm[:len(pcm)//320*320].reshape(-1,320)**2,axis=1))
    db=20*np.log10(np.maximum(rms,.00001))
    return dict(luma=luma.tolist(),detail=detail.tolist(),motion=motion.tolist(),db=db.tolist())

def during(events,a,b,pad=0):
    return [e for e in events if min(b,e['end'])-max(a,e['start'])>pad]

def rank(track,pref='balanced',query='',limit=4):
    start,end=track['start'],track['end']
    visual=track['vision']['frames']
    events=track['audio']['events']
    speech=track['audio']['speech']
    samples=track['samples']
    db=np.array(samples['db'])
    q=query.strip().casefold()
    def edge(t,side):
        # Seek an actual quiet gap. Penalize cuts inside transcribed utterances.
        candidates=[]
        for x in np.arange(t-.9,t+.91,.04):
            x=float(np.clip(x,start,end));pos=round((x-start)*25)
            into=any(s['start']-.04<x<s['end']+.04 for s in speech)
            level=db[max(0,pos-1):pos+2]
            cost=abs(x-t)*10+int(into)*30+(max(-59,float(level.mean())) if level.size else -39)
            candidates.append((cost+max(0,(t-x)*side)*1.5,x))
        return round(min(candidates)[1],3)
    # Anchor both evenly distributed windows and rare sounds. Do not use volume as event identity.
    seeds=list(np.arange(start+1.85,end-1.3,.75)) or [(start+end)/2]
    seeds += [(e['start']+e['end'])/2 for e in events+speech if start<=e['start']<end]
    items=[]
    for t in seeds:
        a=edge(min(max(start,t-2),max(start,end-4)),-1)
        b=edge(max(min(end,t+2),min(end,start+4)),1)
        if b-a<min(2.6,(end-start)*.8):continue
        sl=slice(max(0,round((a-start)*4)),round((b-start)*4))
        lum,det,mot=(np.array(samples[k][sl]) for k in ('luma','detail','motion'))
        if not lum.size or np.mean((lum<14)|(lum>242))>.33:continue
        dur=b-a
        sh=float(np.clip(np.median(det)/16.,0,1))
        exposure=float(np.clip(np.percentile(np.minimum(lum,255-lum),25)/60.,0,1))
        speed=float(np.median(mot))
        action=float(np.clip(speed/18.,0,1))
        jump=float(np.clip(np.percentile(mot,90)/44.-.55,0,1))
        fs=[f for f in visual if a<=f['time']<b]
        lc=collections.Counter()
        for f in fs:
            for e in f['labels']: lc[e['label']]+=e['confidence']
        labels=[k for k,v in lc.most_common(3) if v>=.65]
        strength=max(lc.values(),default=0)/max(1,len(fs))
        relevance=max((f['query_score'] for f in fs),default=0)
        es=during(events,a,b,.10)
        ss=during(speech,a,b,.09)
        sentence=[s for s in ss if s['start']>=a-.05 and s['end']<=b+.05]
        whole=' '.join(s['text'] for s in sentence)[:180]
        heard=' '.join(e['label'] for e in es)
        intact=not any(s['start']+.04<x<s['end']-.04 for s in ss for x in (a,b))
        level=db[max(0,round((a-start)*25)):round((b-start)*25)]
        dyn=float(np.clip((np.percentile(level,90)-np.percentile(level,10))/23.,0,1)) if level.size else 0
        nature=re.compile('鸟|蛙|虫|海浪|溪流|流水|波浪|瀑布|雨声|水声|风吹|钟声')
        react=re.compile('笑|欢呼|鼓掌|掌声|惊呼|猫叫|狗叫')
        def event(pattern):
            return max((min(1,e['confidence']*1.35)*min(1,(min(b,e['end'])-max(a,e['start']))/1.35)
                        for e in es if pattern.search(e['label'])),default=0)
        focus=event(nature)
        joy=max(event(react), .93 if '哈哈' in whole else 0)
        voice=min(1,len(whole)/9)
        points=12*sh+9*exposure+10*strength+5*dyn+5*action-20*jump-abs(dur-4)*2
        points+= max(joy*25,focus*22)+voice*6- (0 if intact else 16)
        if pref=='voice': points+=voice*26+6*intact
        if pref=='nature': points+=focus*29-voice*8
        if pref=='action': points+=action*16+joy*19
        if q:
            match=q in (heard+whole+' '.join(labels)).casefold()
            points+=56*match+38*relevance
        why=[]
        if focus or joy: why.append('、'.join(dict.fromkeys(e['label'] for e in es if nature.search(e['label']) or react.search(e['label']))) or '转写含笑声')
        if whole and intact:why.append('对白起止在段内')
        if sh>.65 and exposure>.70:why.append('画面细节清楚')
        if jump<.12 and speed<8:why.append('镜头平稳')
        elif action>.58:why.append('画面运动明显')
        if q and relevance>.35:why.append('画面接近检索词')
        if not intact:why.append('复听切口')
        waveform=[round(float(np.clip((np.max(p)+64)/58,.03,1)),2) for p in np.array_split(level,min(56,len(level)))] if level.size else []
        items.append(dict(start=a,end=b,labels=labels,why=why,score=round(float(points),2),
                          events=es,speech=ss,wave=waveform,cutCheck=not intact))
    out=[]
    while items and len(out)<limit:
        x=max(items,key=lambda c:c['score'])
        out.append(x)
        items=[c for c in items if c['end']+.35<=x['start'] or c['start']>=x['end']+.35]
        for c in items:
            if x['labels'] and x['labels'][:2]==c['labels'][:2]:c['score']-=4
            if abs(c['start']-x['start'])<10:c['score']-=5
    return out
