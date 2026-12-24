"""本机镜寻选镜与导出。只接受镜寻素材标识，分析和采用记录独立于原库。"""
import collections, csv, datetime as dt, hashlib, json, math, os, re, secrets, shutil, subprocess as sp, sys, threading, traceback
from pathlib import Path
import jx_index as idx
import edit_av as vr
import ll_edit_local
import jx_video_read as reading

def check_stop():
    if STOP.is_set():raise InterruptedError

def inspect_range(parent,t):
    result=vr.inspect_video(idx.resolve(t['id']),parent,stage='source',enabled=True,
        check=check_stop,start=t['start'],seconds=t['end']-t['start'])
    t['videoRead']=result
    return result
from workflow import need, load, save, HERE, sha
ROOT=HERE/'镜寻任务'
CACHE=HERE/'镜寻缓存'/'分析'
for p in (ROOT,CACHE):p.mkdir(exist_ok=True,parents=True)
ACTIVE=threading.Lock()
STOP=threading.Event()
running=None
def new_id():return dt.datetime.now().strftime('%Y%m%d-%H%M%S-')+secrets.token_hex(4)
def job(k):
    need(type(k)==str and re.fullmatch(r'\d{8}-\d{6}-[a-f0-9]{8}',k),'任务号无效')
    d=ROOT/k
    need(d.is_dir() and not d.is_symlink(),'任务不存在')
    return d
def numeric(x,lo,hi):
    need(type(x) in (int,float) and lo<=x<=hi,'请选择有效的时间范围。')
    return round(float(x),3)
def inspect(id,start,seconds,query,asr,update):
    import jx_vision, jx_audio, jx_rank
    path=idx.resolve(id)
    duration=float(sp.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-show_entries','format=duration','-of','csv=p=0',path],timeout=25))
    end=round(min(duration,start+seconds),3)
    need(end-start>=1,'该片段不足一秒')
    span=round(end-start,3)
    def get(label,module,opt,f):
        update(label+' · '+path.name)
        key=json.dumps([id,start,span,module.__name__,Path(module.__file__).stat().st_mtime_ns,opt])
        obj=CACHE/(hashlib.sha256(key.encode()).hexdigest()+'.json')
        if obj.is_file():return load(obj)
        v=f()
        if not v.get('warnings'):save(obj,v)
        return v
    pic=get('识别画面',jx_vision,query,lambda:jx_vision.analyze(path,start,span,query))
    aud=get('听原声和对白',jx_audio,asr,lambda:jx_audio.analyze(path,start,span,asr))
    samples=get('检查运动与剪口',jx_rank,None,lambda:jx_rank.signals(path,start,span))
    idx.resolve(id)
    return dict(id=id,name=path.name,group=path.parent.name,duration=duration,start=start,end=end,vision=pic,audio=aud,
                samples=samples,tags=idx.evidence(id,start,span))
def analyze(d,req,update):
    import jx_rank
    candidates=[];notes=[];sources=[];methods=set()
    for i,r in enumerate(req['files']):
        def progress(s):update(f"{i+1}/{len(req['files'])}　"+s)
        try:
            t=inspect(r['id'],r['start'],r['seconds'],req['query'],req['asr'],progress)
            if vr.request_enabled():
                progress('Video Read 核对候选画面与原声')
                inspect_range(d,t)
                methods.add('Video Read · 对照音画排除有问题的区间')
            save(d/f'{i}.json',t)
            for m in ('vision','audio'):
                methods.add(t[m]['method'])
                notes.extend(t[m]['warnings'])
            sources.append(dict(id=t['id'],name=t['name'],start=t['start'],end=t['end'],videoRead=t.get('videoRead'),frames=len(t['vision']['frames']),
                                events=len(t['audio']['events']),speech=len(t['audio']['speech'])))
            for pos,c in enumerate(jx_rank.rank(t,req['pref'],req['query'])):
                if reading.problems(t,c['start'],c['end']):continue
                candidates.append(dict(**c,id=t['id'],name=t['name'],source=i,order=pos,link=idx.link(t['id'],c['start']),
                                       low=t['start'],high=t['end']))
        except InterruptedError:raise
        except Exception as e:
            if vr.request_enabled() and (vr.latest(d) or {}).get('status')=='error':raise
            with (d/'记录.log').open('a') as log:traceback.print_exc(file=log)
            notes.append(f'第 {i+1} 条读取失败，请核对挂载和时码。')
    need(candidates,'没有提取到可用片段，请检查硬盘、时间范围和视频格式。')
    candidates.sort(key=lambda x:(x['order'],-x['score']))
    for k,c in enumerate(candidates):c['key']=k
    save(d/'选镜.json',dict(candidates=candidates,sources=sources,notes=list(dict.fromkeys(notes)),methods=sorted(methods),
                            query=req['query'],pref=req['pref']))
    return f'找出 {len(candidates)} 个候选镜头'
def history():
    for p in sorted(ROOT.glob('*/状态.json'),reverse=True):
        try:
            rec=load(p)
            if rec['state']=='running' and rec['id']!=running:rec.update(state='stopped',message='上次分析已中断')
            yield rec
        except (ValueError,KeyError,OSError):continue
def begin(req,func):
    vr.authorized(vr.request_enabled())
    global running
    need(shutil.disk_usage(HERE).free>4*10**9,'可用空间不足 4 GB。')
    need(ACTIVE.acquire(False),'已有镜寻任务在运行，请查看最近任务。')
    STOP.clear()
    try:
        k=new_id();running=k
        d=ROOT/k;d.mkdir()
        save(d/'请求.json',req)
        rec=dict(id=k,kind=req['kind'],created=dt.datetime.now().isoformat(timespec='seconds'),name=req['name'],parent=req.get('parent'),automatic=req.get('automatic',False))
        def write(message,state='running'):
            save(d/'状态.json',dict(**rec,state=state,message=message))
            if state=='running' and STOP.is_set():raise InterruptedError
        write('准备读取本机素材')
        enabled=vr.request_enabled()
        rec['videoReadEnabled']=enabled
        def work():
            global running
            vr.set_enabled(enabled)
            try:write(func(d,req,write),'done')
            except InterruptedError:write('已停止分析','stopped')
            except Exception as e:
                with (d/'记录.log').open('a') as log:traceback.print_exc(file=log)
                write('本机任务未通过，请核对来源及本机记录。' if type(e)!=ValueError or '/' in str(e) else str(e)[:200],'failed')
            finally:running=None;ACTIVE.release()
        threading.Thread(target=work,daemon=True).start()
    except Exception:
        running=None;ACTIVE.release();raise
    return dict(id=k)
def scan(o):
    files=o.get('files')
    need(type(files)==list and 1<=len(files)<=12 and all(type(r)==dict for r in files),'请选 1 至 12 条镜寻原片')
    pref=o.get('pref','balanced');q=o.get('query','')
    need(pref in ('balanced','nature','action','voice') and type(q)==str and len(q)<=80,'筛选条件无效')
    clean=[]
    for f in files:
        src=idx.resolve(f['id'])
        clean.append(dict(id=f['id'],start=numeric(f.get('start',0),0,86400),seconds=numeric(f.get('seconds',90),1,180),name=src.name))
    need(sum(r['seconds'] for r in clean)<=900,'本次分析总长度超过 15 分钟，请缩小范围。')
    return begin(dict(kind='scan',files=clean,pref=pref,query=q.strip(),name=clean[0]['name']+(' 等 '+str(len(files))+' 条' if len(files)>1 else ''),asr=o.get('asr',True) is True),analyze)

def mix(d,req,update,review=None):
    import jx_mix
    prep=[]
    for c in req['clips']:prep.append(dict(path=str(idx.resolve(c['id'])),start=c['start'],end=c['end']))
    music=idx.resolve_music(req['music']) if req['music'] else None
    enabled=vr.request_enabled()
    vr.authorized(enabled)
    if enabled and not review:
        for i,c in enumerate(req['clips']):
            update(f"Video Read 核对选段 {i+1}/{len(prep)}")
            inspect_range(d/f'入选-{i}',dict(c))
    update('按采用顺序合成画面与声音')
    result=jx_mix.render(prep,d/'待审.mp4',mode=req['mode'],music=music,offset=req['offset'],rhythm=req.get('rhythm'))
    plan=req.get('rhythm')
    if plan:
        need(result['frames']==plan['frames'] and [p['frames'] for p in result['parts']]==[c['frames'] for c in plan['clips']],
             '成片与自动排片帧数不一致，请复核剪点。')
    if review:
        update('逐帧检查成片和转场，复测声音与人物画面')
        review(d/'待审.mp4',result)
    elif req.get('auto',{}).get('story') and plan:
        import jx_story_cut
        update('逐帧复查编码后的成片，按实际切口分镜')
        report=jx_story_cut.review_export(d/'待审.mp4',plan,result['width'],result['height'])
        save(d/'逐帧复查.json',report)
        result['warnings'].extend(report['warnings'])
    if review and enabled:
        verdict=vr.latest(d)
        need(verdict and verdict['status']=='passed' and verdict['stage']=='final','未取得此版本的 Video Read 审片通过记录。')
    else:
        update('Video Read 核对剪辑成片与转场' if enabled else '仅在本机检查成片')
        points=[];frame=0
        for p in result['parts'][:-1]:
            frame+=p['frames'];points.append(frame/30)
        project=ll_edit_local.mix_project(d,req,result['parts'],points)
        verdict=vr.inspect_video(d/'待审.mp4',d,enabled=enabled,check=check_stop,cuts=points,project=project,remix=True)
    vr.require(verdict)
    save(d/'混音.json',result)
    update('刘量审片 · 独立全片解码与音轨检查')
    with (d/'质检.log').open('w') as log:
        sp.run([sys.executable,'-B',str(HERE/'quality.py'),d,'--fps','30','--frames',str(result['frames'])],
           stdout=log,stderr=log,timeout=1000)
    qc=load(d/'审片结果.json')
    need(qc['passed'],qc['summary'])
    check_stop()
    if enabled:need(sha(d/'待审.mp4')==verdict['sha256'],'待交付文件与 Video Read 审片版本不一致。')
    vr.ensure(d/'待审.mp4',d)
    (d/'待审.mp4').rename(d/'成片.mp4')
    timer=0
    with (d/'采用.csv').open('x',encoding='utf-8-sig') as f:
        w=csv.writer(f)
        w.writerow(['镜号','原片','入点秒','出点秒','成片起点秒','素材编号','镜寻','声音']+(['组次','作用','帧数','连续原声来源','切入转场','过渡帧数','原片延伸至秒'] if plan else []))
        for n,c in enumerate(req['clips']):
            extra=[]
            if plan:
                cut=plan['clips'][n]
                group=next((x for x in plan['audio'] if x['first']<=n<x['first']+x['count']),None)
                extra=[cut['group'],cut['role'],cut['frames'],f"第 {group['source']+1} 镜，自 {group['start']} 秒" if group else '同期']
                trans=next((x for x in plan.get('transitions',[]) if x['at']==n),{})
                out=next((x for x in plan.get('transitions',[]) if x['at']==n+1),{})
                extra.extend([trans.get('type',''),trans.get('frames',0),(out.get('leftExtra') or ['',c['end']])[1]])
            w.writerow([n+1,"'"+c['name'] if c['name'].startswith(('+','-','=','@')) else c['name'],
                        c['start'],c['end'],round(timer/30,4),c['id'],c['link'],req['mode']]+extra)
            timer+=round((c['end']-c['start'])*30)
    save(d/'交付.json',dict(**req,sha256=sha(d/'成片.mp4'),qc=qc,mix=result,musicName=music.name if music else '',
         videoRead=verdict,usage='授权本次任务使用 Video Understanding 读取视听代理，调用当前 Codex 额度。' if enabled else '整批自动选镜使用本机模型和工具，详见 auto.methods。未向外部模型提交素材或标签。' if req.get('auto') else '分析、剪辑与验收使用本机模型和工具。对话 token 无逐片数据，平台计费未核实。'))
    return qc['summary']
def arrange_job(par, options):
    import jx_rhythm as rhythm
    need(type(options) is dict,'请先自动排片')
    # Replay only the server-generated, independently checked plan for this exact request.
    saved_path=par/'故事排片.json'
    if saved_path.is_file() and not saved_path.is_symlink():
        saved=load(saved_path)
        if {k:v for k,v in options.items() if k!='id'}==saved['settings']:
            return saved
    rows=load(par/'选镜.json')['candidates']
    windows=options.get('windows')
    sound=options.get('audio',[])
    need(type(windows) is list and 3<=len(windows)<=12,'请选择 3 至 12 段镜头。')
    need(type(sound) is list and len(sound)<=4,'连续原声分组无效')
    selected=[];shots=[];tracks=[]
    for c in windows:
        need(type(c) is dict and type(c.get('key')) is int and 0<=c['key']<len(rows),'选镜编号无效')
        row=rows[c['key']]
        a=numeric(c.get('start',row['start']),row['low'],row['high'])
        b=numeric(c.get('end',row['end']),row['low'],row['high'])
        need(b-a>=.3-1e-6,'选段不足 0.3 秒')
        track=load(par/f"{row['source']}.json")
        speech=track['audio']['speech']
        shot=dict(source=row['id'],start=a,end=b)
        if c.get('focus') is not None:
            t=numeric(c['focus'],a,b)
            shot['keep']=[max(a,t-.05),min(b,t+.05)]
        selected.append(row);shots.append(shot);tracks.append(speech)
    style=options.get('style','auto')
    need(style in ('auto','pair','build'),'节奏无效')
    groups=dict(rhythm.sections(shots,style))
    fixed={};audio=[];covered=set()
    for s in sound:
        need(type(s) is dict and type(s.get('source')) is int and type(s.get('first')) is int
             and type(s.get('wind',False)) is bool,'原声参数无效')
        i,src=s['first'],s['source']
        need(i in groups and i not in fixed and i<=src<i+groups[i],'请重新选择组内原声')
        row=selected[src]
        a=numeric(s.get('start'),row['low'],row['high'])
        b=numeric(s.get('end'),row['low'],row['high'])
        frames=round((b-a)*30)
        need(frames>0 and abs((b-a)-frames/30)<=.001 and a+frames/30<=row['high']+1e-6,
             '请将连续原声时长对齐 30 帧，且不超过已分析范围。')
        for j in range(i,i+groups[i]):
            for line in tracks[j]:
                if line['start']<shots[j]['end'] and line['end']>shots[j]['start']:
                    need(j==src and a<=line['start'] and a+frames/30>=line['end'],
                         '连续原声会覆盖其他对白或截断原句。请更换分组或保留同期声。')
        need(not any(line['start']<t<line['end'] for line in tracks[src] for t in (a,a+frames/30)),
             '连续原声切口落在对白中，请扩大原声范围。')
        fixed[i]=frames
        covered.update(range(i,i+groups[i]))
        audio.append(dict(source=src,start=a,first=i,count=groups[i],wind=s.get('wind',False),trim=numeric(s.get('trim',0),-12,0)))
    for i,shot in enumerate(shots):
        if i in covered:continue
        a,b=shot['start'],shot['end']
        for line in tracks[i]:
            x,y=line['start'],line['end']
            if y<=a or x>=b:continue
            need(a<=x and y<=b,f'第 {i+1} 镜切口在对白中，请重选完整原句。')
            k=shot.get('keep',[x,y])
            shot['keep']=[min(k[0],x),max(k[1],y)]
    result=rhythm.arrange(dict(style=style,shots=shots,groupFrames=fixed,seconds=options.get('seconds')))
    need(result['frames']<=9000 and max(c['frames'] for c in result['clips'])<=2700,'单镜最多 90 秒，试剪最多 5 分钟。')
    for j,clip in enumerate(result['clips']):
        clip.update(key=selected[j]['key'],name=selected[j]['name'])
        frame=windows[j].get('framing')
        if frame is not None:
            need(type(frame) is dict,'取景范围无效')
            clip['framing']=dict(zoom=numeric(frame.get('zoom'),100,200),
                                 left=numeric(frame.get('left'),0,100),right=numeric(frame.get('right'),0,100),
                                 top=numeric(frame.get('top'),0,100))
    # Sync the donor shot with its continuous sound when the selected picture allows it.
    for s in audio:
        src=s['source'];c=result['clips'][src]
        a=s['start']+(c['timeline'][0]-result['clips'][s['first']]['timeline'][0])/30
        b=a+c['frames']/30
        x=shots[src]
        if x['start']<=a and b<=x['end'] and ('keep' not in x or (a<=x['keep'][0] and b>=x['keep'][1])):
            c.update(start=round(a,9),end=round(b,9))
        else:
            result['warnings'].append(f'第 {src+1} 镜与连续原声错开，请核对口型与动作。')
    for j,c in enumerate(result['clips']):
        for k,p in enumerate(result['clips'][:j]):
            need(selected[k]['id']!=selected[j]['id'] or min(c['end'],p['end'])<=max(c['start'],p['start'])+1e-6,
                 '同步原声后有画面重复，请调整选段。')
    result['audio']=audio
    result['settings']=dict(style=style,seconds=options.get('seconds'),
        windows=[dict(key=r['key'],start=s['start'],end=s['end'],focus=w.get('focus'),framing=c.get('framing'))
                 for r,s,w,c in zip(selected,shots,windows,result['clips'])],
        audio=[dict(first=x['first'],source=x['source'],start=x['start'],wind=x['wind'],trim=x['trim'],
                    end=round(x['start']+fixed[x['first']]/30,3)) for x in audio])
    return result

def export(o):
    return begin(prepare_export(o),mix)

def prepare_export(o):
    par=job(o.get('id'))
    rows=load(par/'选镜.json')['candidates']
    clips=o.get('clips');mode=o.get('mode','live');music=o.get('music') or ''
    need(mode in ('voice','live','ambient') and type(clips)==list and 1<=len(clips)<=12,'请选择 1 至 12 个片段和声音方式。')
    rhythm=None
    if 'rhythm' in o:
        rhythm=arrange_job(par,o['rhythm'])
        preview=[dict(key=c['key'],start=c['start'],end=c['end']) for c in rhythm['clips']]
        need(preview==clips,'剪点与当前排片不符，请重新自动排片。')
    if music:idx.resolve_music(music)
    selected=[]
    for c in clips:
        need(type(c)==dict and type(c.get('key'))==int and 0<=c['key']<len(rows),'镜头序号不正确')
        r=rows[c['key']];idx.resolve(r['id'])
        a=numeric(c.get('start',r['start']),r['low'],r['high']);b=numeric(c.get('end',r['end']),r['low'],r['high'])
        if rhythm:a,b=c['start'],c['end']
        need(.3-1e-6<=b-a<=90+1e-6,'每镜请选 0.3 至 90 秒')
        selected.append(dict(id=r['id'],key=c['key'],name=r['name'],start=a,end=b,link=idx.link(r['id'],a)))
    need(sum(x['end']-x['start'] for x in selected)<=300+1e-6,'一次试剪最多 5 分钟。')
    return dict(kind='render',name='选镜成片 · '+selected[0]['name'],parent=par.name,clips=selected,mode=mode,
                      music=music,offset=numeric(o.get('offset',0),0,86400),rhythm=rhythm)
def soundhits(q):
    rows=[];seen=set()
    key=re.sub(r'\s+','',q).casefold().replace('鸟鸣','鸟叫').replace('大笑','笑声')
    for rec in history():
        if rec['kind']!='scan' or rec['state']!='done':continue
        for f in job(rec['id']).glob('[0-9]*.json'):
            t=load(f)
            for e in t['audio']['speech']+t['audio']['events']:
                desc=e.get('text') or e.get('label','')
                if key not in desc.casefold():continue
                k=(t['id'],round(e['start'],1),desc)
                if k in seen:continue
                seen.add(k)
                rows.append(dict(name=t['name'],id=t['id'],group=t['group'],duration=t['duration'],tags=[desc],t=e['start'],
                                 match=desc,link=idx.link(t['id'],e['start'])))
    return rows
def handle(action,o,stream):
    if action=='search':
        q=o.get('query','');mode=o.get('mode','keyword');limit=o.get('limit',12);offset=o.get('offset',0)
        need(type(q)==str and len(q)<=100 and type(limit)==int and 1<=limit<=60 and type(offset)==int and 0<=offset<=100000,'检索范围无效')
        if mode=='sound':
            a=soundhits(q);data=dict(items=a[offset:offset+limit],total=len(a),limit=limit,offset=offset)
        else:
            func={'keyword':idx.search,'semantic':idx.semantic,'music':idx.music}.get(mode)
            need(func,'搜索类别无效')
            data=func(q,limit,offset)
        used=collections.Counter()
        for j in history():
            if j['kind']=='render' and j['state']=='done':
                for c in load(job(j['id'])/'请求.json')['clips']:used[c['id']]+=1
        for x in data['items']:x['used']=used[x['id']]
        return dict(data,summary=idx.summary())
    if action in ('preview','listen'):
        import jx_preview
        return (jx_preview.listen if action=='listen' else jx_preview.preview)(o,stream)
    if action=='auto':
        import jx_auto
        return jx_auto.submit(o)
    if action=='rhythm':
        import jx_rhythm
        return jx_rhythm.arrange({k:o[k] for k in ('shots','style','seconds') if k in o})
    if action=='arrange':return arrange_job(job(o.get('id')),o)
    if action=='start':return scan(o)
    if action=='render':return export(o)
    if action=='history':return dict(items=list(history())[:50])
    d=job(o.get('id'));rec=load(d/'状态.json')
    if action=='stop':
        need(running==d.name,'找不到运行中的分析')
        STOP.set();return dict(ok=True)
    need(action=='status','未知选镜操作')
    rec['videoRead']=vr.latest(d)
    if rec.get('automatic') and rec['state']=='failed' and (d/'复审记录.json').is_file():
        rec['auto']=dict(story=dict(review=load(d/'复审记录.json')))
    if rec['state']=='running' and running!=d.name:rec.update(state='stopped',message='本机服务曾中断，请重新分析。')
    if rec['state']=='done':
        if rec['kind']=='scan':
            rec.update(load(d/'选镜.json'),asr=load(d/'请求.json').get('asr'))
            for f in d.glob('[0-9]*.json'):
                track=load(f)
                for src in rec['sources']:
                    if src['id']==track['id'] and src['start']==track['start']:
                        src['audio']={k:track['audio'][k] for k in ('events','speech')}
        else:
            evidence=d
            if (d/'复查通过.json').is_file():
                key=load(d/'复查通过.json')
                d=job(key['parent'])
                need(load(d/'交付.json')['sha256']==key['sha256'],'历史成片版本改变。')
                rec.update(reviewJob=d.name,unchanged=True)
            if not vr.av.verified(d/'成片.mp4',evidence):
                rec.update(state='failed',videoRead=vr.draft(),message=vr.draft()['summary'],
                           canRecheck=bool(rec.get('automatic') and (d/'整批输入.json').is_file()))
                return rec
            x=load(d/'交付.json')
            rec.update(parent=x.get('parent'),auto=x.get('auto'),url=stream(d/'成片.mp4'),edl=stream(d/'采用.csv'),report=stream(d/'交付.json'),qc=x['qc'],
                       mode=x['mode'],rhythm=x.get('rhythm'),lufs=x['mix']['lufs'],peak=x['mix']['true_peak_dbtp'],notes=x['mix']['warnings'])
    return rec
