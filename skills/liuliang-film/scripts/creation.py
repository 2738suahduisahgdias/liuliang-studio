"""Shared source-to-timeline plugin for studio.py. Draft output only."""
import json,sys,os,subprocess as sp,time,math,hashlib,re
from pathlib import Path as P
ROOT=P(__file__).resolve().parent
from source_design import read_source,rank,overlap

def load(p):return json.loads(P(p).read_text())
def put(p,d):
    p=P(p);tmp=p.with_suffix('.pending')
    tmp.write_text(json.dumps(d,ensure_ascii=False,indent=2));tmp.replace(p)
def event(step,msg,**kw):
    row=dict(time=time.strftime('%H:%M:%S'),step=step,message=msg,**kw)
    with open('进度.jsonl','a') as f:f.write(json.dumps(row,ensure_ascii=False)+'\n')
    print(step,msg,flush=True)
def ff(*args):
    sp.run(['ffmpeg','-v','error','-nostdin','-y',*map(str,args)],check=True)
def sources(cfg,sha):
    records=[]
    for role in ('voice','music','effects','video'):
        for f in cfg.get(role,[]):
            path=P(f).resolve(strict=True)
            digest=sha(path)
            if any(r['sha']==digest and r['role']==role for r in records):continue
            label={'voice':'口播时间码与重音','music':'音乐节奏与情绪','effects':'声音事件与用途','video':'镜头与现场声'}[role]
            intent=label+' '+cfg['intent']+' '+cfg['copy']
            online=bool(cfg.get('online'))
            cache=P('素材记录')/(hashlib.sha256((digest+intent+str(online)+str(cfg.get("videoWindow"))).encode()).hexdigest()+'.json')
            cache.parent.mkdir(exist_ok=True)
            event('素材理解',label+' · '+path.name)
            if cache.exists():
                d=load(cache)
                event('素材理解','复用已读取数据 · '+path.name)
            else:
                span=cfg.get('videoWindow') if role=='video' and cfg.get('engine')=='liuliang-film-v3' else None
                if span:
                    d=read_source(path,start=float(span[0]),seconds=float(span[1]),intent=intent,online=online)
                else:d=read_source(path,intent=intent,online=online)
                put(cache,d)
            d.update(file=str(path),sha=digest,role=role)
            records.append(d)
            put('素材声画设计.json',records)
            event('素材理解',d['mode']+' · '+path.name,detail=d['observations'] or dict(motion=d['motion'],accents=d['accents']))
    return records

def semantic_points(track):
    if not track:return []
    hits=[]
    for o in track.get('observations',[]):
        for token in re.findall(r'(?:PEAK\s*=\s*|(?<![.0-9]))([0-9]+(?:\.[0-9]+)?)(?=\s*秒| OUT=)',o['judgement']):
            t=o['origin']+float(token)
            if t<=o.get('until',track['end']):hits.append(round(t,3))
    return sorted(set(hits))

def voice_boundary(track,line):
    if not track:return None
    norm=lambda x:re.sub(r'[^\w]','',x).lower()
    ref=norm(line)
    for o in track.get('observations',[]):
        for m in re.finditer(r'(\d+(?:\.\d+)?)\s*(?:秒)?[–—~至-]\s*(\d+(?:\.\d+)?)\s*秒?([^。；\n]{2,65})',o['heard']):
            phrase=norm(m[3])
            if ref and (ref[:min(4,len(ref))] in phrase or (len(phrase)>=2 and ref.startswith(phrase))):return o['origin']+float(m[1])
    return None
def bounds(lines,seconds,voice,music,fps=30):
    weights=[max(1,len(re.sub(r'\W','',x))) for x in lines]
    edges=[0]
    for i in range(1,len(lines)):
        t=seconds*sum(weights[:i])/sum(weights)
        start=voice_boundary(voice,lines[i])
        if start is not None and edges[-1]/fps+.12<start<seconds-.12*(len(lines)-i):t=start
        for track,k,margin in [(voice,'pauses',.18 if start is not None else .4),(music,'accents',.12)]:
            points=(track or {}).get(k,[])
            if track is music:points=semantic_points(music)+points
            near=[x for x in points if abs(t-x)<=margin and edges[-1]/fps+.15<x<seconds-.15*(len(lines)-i)]
            if near:t=min(near,key=lambda x:abs(x-t))
        edges.append(max(edges[-1]+1,round(t*fps)))
    edges.append(round(seconds*fps))
    return edges

from film_paths import JOBS
PROFILES={'liuliang-film':'空间关系、人物动作和情绪延续'}
def run(st,request):
    path=P(request).resolve()
    cfg=load(path)
    for key in ('video','voice','music','effects'):
        cfg[key]=[str((path.parent/x).resolve(strict=True)) for x in cfg.get(key,[])]
    cfg.setdefault('intent','')
    cfg['skill']='liuliang-film'
    focus=PROFILES.get(cfg.get('skill'))
    if focus:cfg['intent']=(cfg['intent']+' '+focus).strip()
    if cfg.get('skill')=='liuliang-film':
        if cfg.get('engine') not in (None,'liuliang-film-v3'):raise ValueError('电影制作不能切换到其他引擎')
        cfg['engine']='liuliang-film-v3'
    if len(cfg['voice'])>1:raise ValueError('当前工程以单条完整干声定时，请合并分段或选用一条配音')
    if not cfg.get('copy','').strip():raise ValueError('请填写文案，每行一个镜头')
    if P('制作输入.json').exists():raise ValueError('当前项目已有输入，请使用新项目目录或断点继续')
    if cfg.get('engine')=='liuliang-film-v3':
        if cfg.get('recording'):
            from film_v3 import takes
            takes.ingest(cfg,path.parent)
        if cfg.get('ratio','16:9') not in ('16:9','9:16'):raise ValueError('仅支持横版或竖版')
    st.save('制作输入.json',cfg)
    with P('文案.txt').open('x') as out:out.write(cfg['copy'])
    if P.cwd().parent!=JOBS:
        ledger=JOBS/'技能项目'
        ledger.mkdir(parents=True,exist_ok=True)
        key='cli-'+hashlib.sha256(str(P.cwd()).encode()).hexdigest()[:20]
        put(ledger/(key+'.json'),dict(folder=str(P.cwd()),title=cfg.get('title') or cfg['skill'],pid=os.getpid()))
    event('文案','按原文和顺序锁定 · '+cfg.get('skill','刘量视频制作'))
    st.lock('文案.txt')
    st.voice()
    sources(cfg,st.sha)
    st.prepare_sources()
    if cfg.get('engine')=='liuliang-film-v3' and cfg.get('prepareOnly') is True:
        event('预演','按要求停在预演。确认后使用 studio.py render')
        return
    st.render_sources()
    event('制作草稿','制作完成',file='草稿/'+st.opened('design.lock')['name'])
