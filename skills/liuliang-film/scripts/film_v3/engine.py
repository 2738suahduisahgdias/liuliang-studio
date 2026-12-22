"""Film v3. studio.py owns locking, rendering and release. This engine has no export CLI."""
from pathlib import Path as P
import json, re, sys, math, subprocess as sp, shutil
from fractions import Fraction
import studio
from studio import ROOT, need, read, sha
from creation import event, put, bounds, semantic_points
from cinetic import review, tempo, study
from film_v3 import continuity, registry, audio, visual, rehearsal, formatting, takes

HERE=P(__file__).resolve().parent
TRANSITIONS=('circle-match-iris','bottom-push-stack-wipe','color-block-step-wipe','clock-wipe','mask-wipe','grid-flash-mosaic','barn-door-split','card-footage-cadence','halation-bloom')
def dependencies():
    return [*registry.dependencies(),*sorted(x for pattern in ('*.py','cinetic/*.py','assets/*.html','cinetic/LICENSE.txt','requirements.txt')
        for x in HERE.glob(pattern) if not x.name.startswith('test_'))]

def reading(text):
    # Digits, decimals, units and CJK cannot share a whitespace-only word count.
    units=re.findall(r'[0-9]+(?:[.,][0-9]+)*(?:[%％]|[a-zA-Z]+)?|[A-Za-z]+(?:[-’\x27][A-Za-z]+)*|[^\W_]',text)
    value=sum(max(1,len(t)*.45) if t[0].isdigit() else max(1.45,len(t)*.32)
              if t[0].isascii() else 1 for t in units)
    return dict(units=len(units),load=round(value,3),seconds=max(.36,round(value/7,4)))

def region(clip,protected):
    def cost(box):
        x,y,w,h=box
        if any(a<x+w and x<a+c and b<y+h and y<b+d for a,b,c,d in protected):return math.inf
        return sum(x<=a<=x+w and y-.04<=b<=y+h+.04 for _,a,b in clip['tracking']['path'])
    options=[[.065,y,.87,.15] for y in (.765,.085,.60,.25)]
    box=min(options,key=cost)
    need(math.isfinite(cost(box)),'主体保护区未留文字位置，需另排构图')
    return box

def timing(line,n,fps,mode,beats=(),start=0,delay=0):
    if not line:return dict(text='',mode='caption',fx='')
    load=reading(line)
    minimum=math.ceil(load['seconds']*fps)
    rise=round(fps*(.12 if mode=='caption' else .31))
    tail=max(2,round(fps*.1))
    last=n-minimum-tail
    need(last>=delay+2,f'中文或数字阅读时长不足，至少需要 {minimum} 帧净读，保留原文、原声，重排镜头。{line}')
    arrival=min(delay+rise,last)
    near=[round(t*fps)-start for t in beats if delay+2<=round(t*fps)-start<=last and abs(round(t*fps)-start-arrival)<=fps*.09]
    if near:arrival=min(near,key=lambda f:abs(f-arrival))
    return {'text':line,'in':delay,'read':arrival,'until':n-tail,'out':n,'reading':load}

def verify(d):
    need(d['engine']=='liuliang-film-v3' and d['fps'] in (30,60),'电影制作版本或帧率错误')
    continuity.check(d['shots'])
    formatting.validate(d)
    used=set()
    for s in d['shots']:
        t=s['design']
        need(all(s.get(k) for k in ('action','space','audience','copy','sources','mode','purpose','composition')) and
             s['start']<=round(s['beat']*d['fps'])<s['stop'],'导演表或落点不完整')
        if t['text']:
            need(t['text']==s['copy'] and t['until']-t['read']>=math.ceil(reading(t['text'])['seconds']*d['fps']),'中文净读不足或原文被改')
        for use in (t,s.get('transition',{})):
            if use.get('fx'):
                need(use['sha256'] not in used and sha(use['asset'])==use['sha256'],'模板重复或原件已变更')
                used.add(use['sha256'])
    return True

def _timing(cfg,lines,videos,voice,continuous,fps,records):
    if voice:seconds=voice['end']+float(cfg.get('tail',0))
    elif cfg.get('seconds'):seconds=float(cfg['seconds'])
    elif continuous:seconds=videos[0]['end']-videos[0]['start']
    else:seconds=sum(max(1.8,reading(x)['seconds']+.7) for x in lines)
    need(math.isfinite(seconds) and seconds>0,'影片时长无效')
    frames=math.ceil(seconds*fps-1e-6) if voice else round(seconds*fps)
    music,score=audio.choose(cfg,records,lines,frames/fps)
    anchor=voice or (videos[0] if continuous else None)
    edges=bounds(lines,seconds,anchor,music,fps=fps)
    edges[-1]=frames
    if cfg.get('cutFrames') is not None:
        edges=cfg['cutFrames']
        need(len(edges)==len(lines)+1 and edges[0]==0 and edges[-1]==frames and
             all(type(x)==int for x in edges),'指定切点与原文或原声时长不符')
    need(all(b-a>=2 for a,b in zip(edges,edges[1:])),'切点不递增或镜头太短')
    return music,score,edges

def _asset_inputs(cfg,records):
    locked=read('voice.lock')
    need(locked['script']==sha('script.lock') and locked['tracks']==[
        dict(path=f,sha=sha(f),speed=1) for f in cfg['voice']],'原声锁或语速变化')
    need(cfg['copy'].splitlines()==studio.script(),'输入文案变化')
    for key in ('voice','music','effects','video'):
        need({r['file'] for r in records if r['role']==key}==set(cfg[key]),'原件清单与素材记录不一致 '+key)
    # Publicity projects must use the existing top-layer compositor.
    brief=cfg['copy']+' '+cfg.get('intent','')+' '+cfg.get('title','')
    need(not cfg.get('studioPromo') and not (re.search(r'刘量\s*Studio',brief,re.I) and re.search(r'宣传|广告|推广|发布片|品牌片',brief)),
         '刘量 Studio 宣传片须使用具备逐帧品牌与黑猫顶层的专项工程，不得由原片分支代出')

def plan(cfg,records):
    _asset_inputs(cfg,records)
    formatting.check_source(cfg,records)
    role=lambda k:[r for r in records if r['role']==k]
    videos=role('video')
    need(videos and all(r['video'] for r in videos),'缺少有效视频原件')
    voice=next(iter(role('voice')),None)
    fps=cfg.get('fps',30)
    need(type(fps)==int and fps in (30,60),'原片时间轴仅支持 30 或 60 fps')
    lines=studio.script()
    continuous=len(videos)==1 and (not voice or len(lines)>1)
    music,score,edges=_timing(cfg,lines,videos,voice,continuous,fps,records)
    event('音乐','候选评分、节拍与原声时轴',detail=dict(edges=edges,score=score))
    budget=shutil.disk_usage(P.cwd()).free
    need(budget>max(64*1024**2,edges[-1]/fps*5_000_000),'本地可用空间不足，需预留分轨和分段缓存')
    pool=registry.Sources(cfg)
    clips=continuity.select(cfg,records,lines,edges,continuous,music)
    event('开场','结果、动作、细节的可用依据',detail=clips[0]['openings'])
    selected={c['file'] for c in clips}
    for file in selected:
        rate=sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=avg_frame_rate','-of','csv=p=0',file],text=True).strip().splitlines()[0]
        if fps==60:need(float(Fraction(rate))>=59.9,'60fps 需要真实高帧率原件，禁止复制帧')
    shots=[];beats=sorted(set(semantic_points(music)+(music or {}).get('accents',[])))
    choices=cfg.get('shotDesigns') or [{} for x in lines]
    need(len(choices)==len(lines),'逐镜设计与锁定文案行数不一致')
    for i,(line,c,opt) in enumerate(zip(lines,clips,choices)):
        event('智能选片',line,detail=dict(source=c['file'],sourceIn=c['sourceIn'],sourceOut=c['sourceOut'],
                                      join=c['join'],candidates=c.get('candidates',[])))
        start,stop=edges[i:i+2];n=stop-start
        peak=max(start,min(stop-1,start+round((c['peak']-c['sourceIn'])*fps)))
        obs=next(iter(c['observations']),{})
        action=obs.get('visual') or ('人工备注待核 · '+c['actionNote'] if c.get('actionNote') else '按文案待核 · '+line)
        if not obs.get('visual'):
            event('选镜复看',action,detail=dict(source=c['file'],start=c['sourceIn'],end=c['sourceOut'],pinned=c.get('pinned',False)))
        s=dict(number=i+1,start=start,stop=stop,clip=c,copy=line,sources=[c['file']],mode='live',action=action,
               purpose=opt.get('purpose') or line,audience=cfg.get('audience') or '本片观众',
               space=f"主体 {c['tracking']['entry']} → {c['tracking']['exit']}（192×108 代理）",
               composition='实拍原件与避让主体的原文字幕' if cfg.get('captions',True) else '实拍原件与同期动作',
               beat=peak/fps,cue=None)
        transition=opt.get('transition','auto' if i and not continuous and c['join'].get('reverse') else 'cut')
        if transition!='cut':
            need(i and not continuous,'首镜或连续同期镜头不能加入跨源转场')
            prev=clips[i-1]
            extra=next(x['end'] for x in videos if x['file']==prev['file'])-prev['sourceOut']
            count=min(round(.26*fps),n//4,math.floor(extra*fps)-1)
            valid=[v for v in TRANSITIONS if registry.fx_guard.catalog()['shotcraft-'+v]['sha256'] not in pool.seen]
            if transition!='auto':need(transition in valid and count>=3,'转场原件重复、未在册或前镜余量不足')
            if valid and count>=3:
                trans=pool.template(valid[0] if transition=='auto' else transition,s,count,fps)
                s['transition']=dict(trans,frames=count,previous=prev)
                pool.rows[-1].update(end=start+count,use='提取在册转场运动曲线，连接相邻原件')
        text=line if cfg.get('captions',True) else ''
        mode=opt.get('mode','auto' if re.search('[0-9]',line) or (i==0 and len(line)<=12) else 'caption')
        design=pool.design(mode,text,s,n,fps)
        design.update(timing(text,n,fps,design['mode'],beats,start,s.get('transition',{}).get('frames',0)))
        if text:
            faces=registry.typography(text,opt.get('font'))
            protected=opt.get('protected',[])
            design.update(font=faces[0]['file'],fontTests=faces,protected=protected,
                          region=opt.get('region') or region(c,protected))
        s['design']=design
        formatting.prepare_shot(s,opt,cfg,records,pool)
        if cfg.get('autoSound',True):
            target=start+design['read'] if design.get('fx') else peak
            s['cue']=pool.sound(line,design['mode'],role('effects'),target/fps,s,fps)
            if s['cue'] and 'cueDB' in opt:
                db=float(opt['cueDB'])
                need(-36<=db<=-6,'音效电平不在安全范围')
                s['cue']['db']=db
            if not s['cue']:s['silence']='无匹配且不重复的音效，保留留白并提示复核'
            if '开源' in line and '免费' in line:
                second=min(stop-1,target+round(.35*fps))
                extra=pool.sound('免费','fill',role('effects'),second/fps,s,fps)
                need(s['cue'] and second>target and extra,'开源和免费需两个独立落点')
                s['cue']['action']='开源';s['cues']=[extra]
        if text:
            s['字效事件']=dict(原文=line,类别='数字' if re.search(r'[0-9]',line) else '文字',
                动效ID=design['fx'] or '常规字幕',动作=design['mode'],入场帧=start+design['in'],
                落定帧=start+design['read'],退场帧=start+design['out'],音效ID=(s['cue'] or {}).get('id'),
                音效帧=round(s['cue']['at']*fps) if s['cue'] else None)
        if s.get('scene'):
            s['beat']=(s['cue'] or {}).get('at',s['beat'])
        shots.append(s)
    d=dict(engine='liuliang-film-v3',workflow='sources',shots=shots,continuous=continuous,
           frames=edges[-1],fps=fps,name='横版制作草稿.mp4',layers=['实拍','在册转场','字幕'],
           music=music and music['file'],voice=voice and voice['file'],score=score,
           syncSound=cfg.get('syncSound',not voice),inventory=str(pool.folder),used=pool.rows,
           history=pool.reports,soundCandidates=pool.candidates)
    d.update(ratio=cfg.get('ratio','16:9'),scene3D=cfg.get('scene3D'),pairedDesign=cfg.get('pairedDesign'),
             voiceOrigin=cfg.get('voiceOrigin','external' if voice else 'none'),recording=cfg.get('recording'))
    if cfg.get('revisionOf'):d['revisionOf']=str(P(cfg['revisionOf']).resolve())
    if d['ratio']=='9:16':d['name']='竖版制作草稿.mp4'
    if d['scene3D']:d['layers']=['在册光场','三维钛金属机身与双摄','实时内外屏','原文字形']
    d['credits']=[dict(role=r['role'],path=r['file'],sha256=r['sha'],
                      selected=r['file'] in selected or r['file'] in (d['music'],d['voice']) or
                      any(q and q['file']==r['file'] for s in shots for q in [s['cue'],*s.get('cues',[])]),
                      provenance=cfg.get('credits',{}).get(P(r['file']).name,'本次输入，未核定对外使用范围'))
                  for r in records]
    verify(d)
    return d

def measured_files(d):
    files=set(dependencies())
    for related in ('pairedDesign','revisionOf'):
        if d.get(related):files.add(P(d[related]))
    files.update([P(d['inventory'])/name for name in ('核验通过.json','全量目录.json')])
    for s in d['shots']:
        files.update(P(i['file']) for i in s['design'].get('fontTests',[]))
        for x in [s.get('cue'),*s.get('cues',[])]:
            if x:
                need(sha(x['file'])==x['sha256'],'拟音原件变化')
                files.add(P(x['file']))
        for x in (s['design'],s.get('transition',{}),s.get('scene',{}).get('template',{})):
            if x.get('asset'):files.add(P(x['asset']))
    return {str(p):sha(p) for p in files}

def compose(d):
    fps=d['fps']
    files=measured_files(d)
    edit=[]
    for i,s in enumerate(d['shots']):
        t=s['design']
        b=dict(frame=s['start'],kind='result' if i==len(d['shots'])-1 else 'action',
               label=s['action'],carry=s['space'],motion=t['mode'])
        if t['text']:b.update(line=t['text'],readable=s['start']+t['read'],read_until=s['start']+t['until'])
        edit.append(b)
    put('文字时轴.json',edit)
    if any('line' in b for b in edit):
        data=review.rehearse([P('文字时轴.json')],d['frames'],fps)
        review.write_script_page(data,P('文字排练'))
        put('文字排练/阅读.json',data)
    event('预演','高清字形、主体避让、逐帧低分辨率预合成与接缝检查')
    audio.mix(d)
    formatting.review_project(d)
    with rehearsal.preview(d,visual.PROOF) as push:
        proof=visual.proof(d,push)
    pre=read(visual.PROOF/'节奏预检.json')
    proof['pace']=dict(weak=pre['inspect'][0],strong=pre['strongest'],revisit=pre['revisit'])
    if pre['revisit']:event('节奏','低变化区间需结合阅读需求复看',detail=pre['revisit'])
    for row in d['used']:
        asset=P(row['source'])
        pulse,_,first=visual._motion(str(asset),asset.stat().st_mtime_ns)
        row.update(source_in=first,source_out=first+(len(pulse)-1)/12)
    put('effects-used.json',{('tall' if d['ratio']=='9:16' else 'wide'):d['used']})
    put('制作来源.json',dict(media=d['credits'],effects=d['used'],
       sound=[q for s in d['shots'] for q in [s['cue'],*s.get('cues',[])] if q],
       fonts=[s['design'].get('font') for s in d['shots']],basis=d['inventory'],
       upstream='Cinetic Studio v3.0.0 / MIT · Leonxlnx',internal=True))
    d['proof']=proof
    need(files==measured_files(d),'预演期间模板、原件或代码变化')
    files.update({str(p):sha(p) for p in [P('实审工程.json'),P('制作来源.json'),P('文字时轴.json'),P('effects-used.json'),P('画面预演/检测.json'),
                                            *P('画面预演').glob('*.*'),*P('声音').glob('*.wav'),*P('文字排练').glob('*.*')]})
    event('预演','预演完成，保留同画面试听和独立分轨',detail=d['score'])
    return files

def render(d,p):
    stats=visual.render(d,p)
    put('画面分段/实测.json',stats)

def analyze(d,movie):
    folder=P('电影复审')
    need(not folder.is_symlink() and not folder.exists(),'电影复审目录已有内容')
    folder.mkdir()
    event('复审','解码导出文件，复查帧率、阅读窗口、色彩、闪帧和声画落点')
    fps=d['fps'];seconds=d['frames']/fps
    mark=[dict(frame=x['frame'],action=x['action']) for x in d['soundDesign']['cues']]
    put(folder/'触点.json',mark)
    cmd=[sys.executable,'-B',HERE/'cinetic/review.py',movie,'--fps',str(fps),'--seconds',str(seconds),
         '--web','--strict-cadence','--max-peak','-1','--auto','--launch','--edit','文字时轴.json',
         '--cues',folder/'触点.json','--html','--out',folder,'--width','224','--radius','2']
    with (folder/'解码日志.txt').open('w') as log:
        result=sp.run(cmd,stdout=log,stderr=sp.STDOUT)
    if not (folder/'report.json').is_file():raise ValueError((folder/'解码日志.txt').read_text()[-900:])
    report=read(folder/'report.json')
    issues=report['errors'][:]
    need(not result.returncode or issues,'复审程序异常退出')
    au=audio.review(d,movie)
    if d.get('voice'):
        try:au['voiceProof']=takes.evidence(d,movie)
        except ValueError as ex:au['issues'].append(str(ex));au['status']='needs-review'
    put(folder/'声音.json',au)
    issues+=au['issues']
    pace=tempo.analyze(movie,tail=0,window=max(.4,min(1.4,seconds/3)))
    put(folder/'节奏.json',pace)
    put(folder/'运镜和片尾.json',study.study(movie))
    study.first_look([movie],folder/'盲看')
    a,b=pace['inspect'][0],pace['strongest']
    anchors=[(x['first']+x['last'])//2 for x in (a,b)]
    study.pair([movie,movie],anchors,folder/'强弱对照',before=.5,after=.65)
    hardest=max(d['shots'],key=lambda s:s['clip']['join'].get('penalty',0))
    frame=hardest['start']
    study.sequence([movie],folder/'接缝逐帧',every=1,span=(max(0,frame-8),min(d['frames'],frame+12)))
    if P('文字排练/index.html').exists():
        event('复审','可对照文字排练、同画面试听和强弱段落')
    checks=dict(errors=issues,review='仍需视听验收',weak=a,strong=b,quiet=pace['quiet_runs'],
                hardest=frame,frames=report['frames'],fps=report['fps'],audio=au['status'],
                files=['电影复审/index.html','声音/同画面试听.html','画面预演/接触表.jpg'])
    put(folder/'技术检查.json',checks)
    event('复审','已完成自动检查，保留视听待审状态',detail=checks)
    return {str(f):sha(f) for f in [*folder.rglob('*.json'),folder/'index.html',P('声音/同画面试听.html'),P('画面分段/实测.json')]}

def study_reference(path,dest,alternative=None,frameA='0',frameB='0'):
    source=P(path).resolve(strict=True)
    dest=P(dest)
    dest.mkdir(parents=True,exist_ok=False)
    info=study.study(source)
    put(dest/'运动.json',info)
    study.first_look([source],dest/'盲看')
    study.sequence([source],dest/'逐帧',every=2)
    if alternative:
        other=P(alternative).resolve(strict=True)
        study.pair([source,other],[int(frameA),int(frameB)],dest/'同点对比')
    return dest
