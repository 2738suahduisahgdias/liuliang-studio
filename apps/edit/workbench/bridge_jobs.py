"""Local, scoped bidirectional project conversations for the watch page."""
import atexit, copy, hashlib, json, os, re, secrets, shutil, threading, time, traceback
from pathlib import Path
import workflow as w, studio_jobs as studio, bridge_director as director, bridge_session
import edit_av as vr
from workflow import need
ROOT=w.HERE/'导演会话'
LOCK=threading.RLock()
RUNNING={}
SESSIONS={}
BUSY={'queued','thinking','rendering','reviewing','merging'}
SAFEID=re.compile(r'[0-9a-f]{16}')
MEDIA={}
def folder(source):
    return ROOT/hashlib.sha256(source.encode()).hexdigest()[:20]
def directory(source,key):
    need(type(key) is str and SAFEID.fullmatch(key),'版本号无效。')
    d=folder(source)/key
    need(d.resolve()==d,'版本路径无效。')
    return d
def save(p):
    d=folder(p['source'])
    need(d.resolve()==d,'项目位置无效。')
    d.mkdir(exist_ok=True,parents=True)
    w.save(d/'state.json',p)
def event(task,message,**fields):
    task.update(fields,updated=w.stamp(),message=message[:340])
    task['events'].append(dict(time=task['updated'],message=task['message']))
    task['events']=task['events'][-100:]
def read(source):
    title,_=studio._source(source,'b')
    path=folder(source)/'state.json'
    if not path.is_file():
        return dict(source=source,title=title,skill=director.skill_for(source),active='',adopted='',history=[],tasks=[])
    p=w.load(studio._file(path));need(p['source']==source,'项目标识异常。')
    if p['active'] and source not in RUNNING:
        t=get(p,p['active'])
        if t['state'] in BUSY:
            event(t,'上次执行因服务重启中断，未切换版本。可以重试。',state='done' if t['state']=='merging' else 'failed')
            p['active']='';save(p)
    return p
def get(p,key):
    t=next((x for x in p['tasks'] if x['id']==key),None)
    need(t,'找不到本项目的这个版本。')
    return t
def source_path(source,t):
    if t.get('base'):
        return studio._file(directory(source,t['base'])/'film.mp4')
    return studio._source(source,t['version'])[1]
def fingerprint(src):
    st=src.stat()
    return [st.st_size,st.st_mtime_ns,st.st_ino]
def public_task(p,t,stream):
    source=p['source'];d=directory(source,t['id'])
    out={k:v for k,v in t.items() if k not in ('fingerprint','thread','usage','previewHash','filmHash','base','refs','previous','notes')}
    if t.get('previewHash') and (d/'preview.mp4').is_file() and vr.av.verified(d/'preview.mp4',d/'选段验收'):
        out['preview']=stream(studio._file(d/'preview.mp4'))
        out['original']=stream(source_path(source,t))
    report=t.get('videoRead') or {}
    if report.get('status')=='pending' and t['state'] in BUSY:
        current=vr.latest(d) or {}
        if current.get('status')=='pending':out['videoRead']=current
    if t.get('filmHash') and (d/'film.mp4').is_file() and report.get('status')=='passed' and vr.av.verified(d/'film.mp4',d) and t['state']!='merging':
        out['film']=stream(studio._file(d/'film.mp4'))
    out['brief']=t['notes'][0]
    out['assets']=[]
    for ref in t.get('refs',[]):
        a={k:ref[k] for k in ('name','usage')}
        for kind in ('poster','preview'):
            f=Path(ref.get(kind,''))
            if (f.is_file() and f.suffix.lower() in ('.webp','.png','.jpg','.jpeg','.mp4','.webm','.mov')
                and any(f.resolve().is_relative_to((w.yx.DEFAULT/'public'/s).resolve()) for s in ('assets','library','library/video-shotcraft','library/lieflat-lens'))):
                a[kind]=stream(f)
        out['assets'].append(a)
    return out
def view(p,stream):
    s=p['source']
    now=time.monotonic()
    def url(src):
        if len(MEDIA)>700:MEDIA.clear()
        if (stream,src) not in MEDIA or now>=MEDIA[stream,src][0]:
            MEDIA[stream,src]=now+900,stream(src)
        return MEDIA[stream,src][1]
    result={k:p[k] for k in ('source','title','active','adopted','skill')}
    rows=p['tasks'][:20]
    if p['adopted'] and all(t['id']!=p['adopted'] for t in rows):
        rows=rows[:19]+[get(p,p['adopted'])]
    result.update(tasks=[public_task(p,t,url) for t in rows],available=bridge_session.available(),
        connected=s in SESSIONS and bool(p.get('thread')) and SESSIONS[s].alive())
    if p['adopted']:
        result['currentFilm']=url(studio._file(directory(s,p['adopted'])/'film.mp4'))
    return result
def listing():
    items=[]
    for f in ROOT.glob('*/state.json'):
        try:
            s=w.load(studio._file(f))['source']
            p=read(s)
            if p['tasks']:
                t=max(p['tasks'],key=lambda x:x['updated'])
                items.append({k:t.get(k) for k in ('id','updated','note','state','message','progress','start','end','mode')} | dict(source=s,title=p['title']))
        except (OSError,KeyError,TypeError,ValueError):continue
    return {'items':sorted(items,key=lambda x:x['updated'],reverse=True)}
def note(o):
    n=o.get('note')
    need(type(n)==str and 0<len(n.strip())<=500 and all(c.isprintable() or c in '\t\r\n' for c in n),'请写下修改要求，最多 500 字。')
    return n.strip()
def make(p,o,old=None):
    need(not p['active'],'当前项目还有任务，直接追加意见或停止即可。')
    n=note(o);s=p['source']
    req=old or o;v=req.get('version','b');mode=req.get('mode')
    need(mode in ('local','codex') and v in ('a','b'),'请明确选择版本和执行方式。')
    need(mode!='codex' or bridge_session.available(),'本机未找到 Codex，请检查安装，或主动改用本机处理。')
    key=secrets.token_hex(8)
    t=dict(id=key,state='queued',mode=mode,version=v,base=p['adopted'] if v=='b' else '',
        parent=p['adopted'],note=n,notes=[n],events=[],progress=0,revision=1,created=w.stamp())
    src=source_path(s,t);m=studio._media(src);fps=m['fps']
    a,b=[studio._number(req.get(k),86400) for k in ('start','end')]
    need(.24999<=b-a<=30.00001 and b<=m['seconds']+.001,'请在片内选取 0.25 到 30 秒。')
    for k in ('x','y'):t[k]=studio._number(req.get(k,.5),1)
    t.update(start=round(a*fps)/fps,end=round(b*fps)/fps,fps=fps,marked=req.get('marked') is True,fingerprint=fingerprint(src))
    if not t['marked']:t['x']=t['y']=.5
    if old:
        need(old['parent']==p['adopted'] or old['id']==p['adopted'],'项目版本已改变，请在当前片上重新选段。')
        t['previous']=old.get('plan',{}).get('op','')
        t['notes']=old['notes'][-3:]+[n]
        t['fromTask']=old['id']
    elif p['tasks']:
        t['previous']=p['tasks'][0].get('plan',{}).get('op','')
    directory(s,key).mkdir(exist_ok=False,parents=True)
    p['tasks'].insert(0,t)
    event(t,'收到修改要求 · '+n)
    return t
class Superseded(Exception):pass

class Worker:
    def __init__(self,s,key,merge,video_enabled=False):
        self.s=s;self.key=key;self.merge=merge
        self.video_enabled=video_enabled is True
        self.stop=threading.Event()
        self.d=directory(s,key)
        self.session=None
        self.rev=0
        self.steered=0
    def check(self):
        if self.stop.is_set():raise InterruptedError
    def latest(self):
        self.check()
        if self.steered>self.rev:raise Superseded
    def review(self,path,label,stage='final',**window):
        def notify(message,report):
            with LOCK:
                self.latest()
                self.update(message,videoRead=report)
        with LOCK:
            self.latest()
            enabled=self.video_enabled
        evidence=self.d/'选段验收' if path.name=='preview.mp4' else self.d
        if stage=='final':
            import ll_edit_local
            with LOCK:task=get(read(self.s),self.key)
            base=source_path(self.s,task)
            preview=path.name=='preview.mp4'
            span=task['end']-task['start'] if preview else studio._media(path)['seconds']
            plan=task.get('plan') or {}
            gain=10**(-3*plan['strength']/20) if plan.get('op')=='quiet' else 1
            window['project']=ll_edit_local.segment(base,task['start'] if preview else 0,span,
                                ' '.join(task['notes'])[:1000],self.d,window.get('cuts'),gain=gain)
        return w.read_video(path,evidence,stage=stage,enabled=enabled,check=self.latest,
                            notify=notify,label=label,**window)
    def update(self,msg=None,**data):
        with LOCK:
            self.check()
            p=read(self.s);t=get(p,self.key)
            if p['active']!=self.key:raise InterruptedError
            if msg:event(t,msg,**data)
            else:t.update(data)
            save(p)
    def notify(self,kind,value):
        if kind=='thread':
            with LOCK:
                p=read(self.s);t=get(p,self.key)
                if p.get('thread')!=value:
                    event(t,'会话已重新建立，沿用项目里的选段和修改要求。' if p.get('thread') else '已建立该项目的独立 Codex 会话。')
                p['thread']=value;t['thread']=value;save(p)
        elif kind=='usage' and type(value)==dict and type(value.get('totalTokens'))==int:
            with LOCK:
                nt=get(read(self.s),self.key)
                self.update(tokens=sum(a['totalTokens'] for a in nt.get('usage',[]))+value['totalTokens'])
        elif kind=='progress' and isinstance(value,str):
            self.update(value)
    def refs(self,op):
        need(op in director.OPS,'无效动作。')
        with LOCK:
            if get(read(self.s),self.key).get('refOp')==op:return
        refs=[]
        for a in w.library(director.KEYS[op],2)['items']:
            refs.append({k:str(a.get(k) or '')[:600] for k in ('name','usage','poster','preview')})
        self.update('从映序找到 %d 个参考，未直接套用。'%len(refs),refs=refs,refOp=op)
    def call(self,name,args):
        self.check()
        with LOCK:t=get(read(self.s),self.key)
        if name=='read_selection':
            self.update('Codex 已读取选段的时间、坐标和声音约束。')
            return director.selection(t)
        if name=='report_progress':
            message={'check':'正在核对选段约束。','choose':'正在选择可执行的动作。','confirm':'正在核对建议是否符合要求。'}[args['stage']]
            self.update(message);return {'ok':True}
        if name=='find_effects':
            self.refs(args['op'])
            with LOCK:return {'op':args['op'],'matches':len(get(read(self.s),self.key)['refs'])}
        if name=='ask_director':
            need(type(args.get('question'))==str,'问题格式错误。')
            self.update('Codex 有一个选择需要你决定。',pendingQuestion=args['question'][:240])
            return {'pending':True,'next':'return ask'}
        if name=='submit_plan':
            if args.get('revision')!=t['revision']:return {'stale':True,'revision':t['revision']}
            draft=director.plan_ok(args,t)
            self.update('Codex 已提交建议，等待本机复核。',draft=draft)
            return {'accepted':True,'next':'return JSON now'}
        raise ValueError('工作台只接受登记过的项目操作。')
    def decide(self,p,t):
        if t['mode']=='local':
            self.update('正在本机匹配选段操作，未调用 Codex。',state='thinking')
            return director.direct(t)
        with LOCK:
            if self.s not in SESSIONS:SESSIONS[self.s]=bridge_session.Session()
            self.session=SESSIONS[self.s]
        self.update('准备交给 Codex，只发送本次要求和选段参数。',state='thinking')
        r=self.session.run(p.get('thread'),director.prompt(p['skill'],t),director.PLAN,
                           director.TOOLS,self.notify,self.call,self.check)
        with LOCK:
            nt=get(read(self.s),self.key)
            if type(r.get('tokens'))==int:
                self.update(tokens=sum(a['totalTokens'] for a in nt.get('usage',[]))+r['tokens'],usage=nt.get('usage',[])+[r.get('usage') or {'totalTokens':r['tokens']}])
            if nt['revision']!=t['revision']:
                if r['result'].get('revision')!=nt['revision']:raise Superseded
                self.rev=nt['revision']
            return director.plan_ok(r['result'],nt)
    def produce(self):
        import bridge_render
        while True:
            self.check()
            with LOCK:
                p=read(self.s);t=get(p,self.key);self.rev=t['revision']
                self.update(progress=0,question='',choices=[],pendingQuestion='',draft={},refs=[],refOp='',videoRead=None)
            try:
                plan=self.decide(p,t)
                self.latest()
                if plan['op']=='ask':
                    with LOCK:
                        self.latest()
                        self.update('等待你的选择，暂未渲染。',state='waiting',question=plan['reason'],
                                    choices=director.OPTIONS,progress=0)
                        return
                self.update(plan['reason'],state='rendering',plan=plan)
                self.refs(plan['op']);self.latest()
                src=source_path(self.s,t)
                need(fingerprint(src)==t['fingerprint'],'来源文件已改变，请重新选段。')
                self.review(src,'修改前的选段','source',start=t['start'],seconds=t['end']-t['start'])
                self.latest()
                work=self.d/('r%d'%self.rev);work.mkdir()
                def emit(msg,fraction):
                    self.latest()
                    f=max(0,min(float(fraction),1))
                    self.update(msg,progress=f,state='reviewing' if f>=.77 else 'rendering')
                qc=bridge_render.render(src,work,dict(t,source=self.s),plan,emit,self.latest)
                self.latest()
                need(qc['passed'] and (plan['op']=='quiet' or qc['audio_equal']),'选段没有通过技术检测，未交付。')
                digest=w.sha(work/'preview.mp4')
                self.review(work/'preview.mp4','修改后的选段')
                need(w.sha(work/'preview.mp4')==digest,'检查期间选段已改变。')
                with LOCK:
                    self.latest()
                    need(fingerprint(src)==t['fingerprint'],'渲染期间来源文件已改变。')
                    os.replace(work/'preview.mp4',self.d/'preview.mp4')
                    self.update('新版选段已通过技术检测，可以和修改前对照。',progress=1,state='done',
                        qc={k:qc[k] for k in ('passed','frames','audio_equal')},previewHash=digest)
                    return
            except Superseded:
                self.update('已放弃过时的草稿，按最新意见重新处理。',state='queued',progress=0)
    def conform(self):
        import tempfile
        with tempfile.TemporaryDirectory(dir=self.d,prefix='合入-') as tmp:
            self.conform_to(Path(tmp))
    def conform_to(self,work):
        import bridge_merge
        with LOCK:t=get(read(self.s),self.key)
        src=source_path(self.s,t)
        need(fingerprint(src)==t['fingerprint'] and w.sha(self.d/'preview.mp4')==t['previewHash'],'版本指纹变化，请重新生成选段。')
        # Adoption is a separate request. Even a restored film must pass a fresh
        # check when requested. Keep an unapproved merge out of the public path.
        self.review(src,'合入前的原片选段','source',start=t['start'],seconds=t['end']-t['start'])
        vr.ensure(self.d/'preview.mp4',self.d/'选段验收')
        restore=bool(t.get('filmHash'))
        if restore:
            work=self.d
            qc=t['filmQc']
        else:
            shutil.copyfile(self.d/'preview.mp4',work/'preview.mp4')
            need(w.sha(work/'preview.mp4')==t['previewHash'],'选段副本与通过版不符。')
            self.check()
            qc=bridge_merge.merge(src,work,t,lambda msg,f:self.update(msg,progress=f),self.check)
        film=studio._file(work/'film.mp4')
        digest=w.sha(film)
        need(not restore or digest==t['filmHash'],'已存版本发生变化，未恢复。')
        self.review(film,'整版及修改接缝',cuts=[t['start'],t['end']])
        need(w.sha(film)==digest,'检查期间整版已改变，未采用。')
        with LOCK:
            self.check()
            p=read(self.s)
            need(p['adopted']==t['parent'] and fingerprint(src)==t['fingerprint'],'基线已改变，未采用。')
            if not restore:
                os.replace(work/'整版核验.json',self.d/'整版核验.json')
                os.replace(film,self.d/'film.mp4')
            p['history'].append(p['adopted']);p['adopted']=self.key
            event(get(p,self.key),'已恢复该整版。' if restore else '整版已另存，原片保留。可随时撤回。',progress=1,state='merged',filmHash=digest,filmQc=qc)
            save(p)
    def run(self):
        error=''
        try:
            if self.merge:self.conform()
            else:self.produce()
        except InterruptedError:error='已停止，当前影片没有改动。'
        except Exception as exc:
            error=w.clean_error(exc) if isinstance(exc,(ValueError,RuntimeError)) else '执行中断，请检查本机环境后重试。'
            with (self.d/'错误.log').open('a') as out:traceback.print_exc(file=out)
        finally:
            with LOCK:
                p=read(self.s);t=get(p,self.key)
                if error:
                    state='done' if self.merge else ('cancelled' if self.stop.is_set() else 'failed')
                    event(t,error,state=state)
                if t['state']!='waiting':p['active']=''
                elif self.stop.is_set():
                    event(t,'已停止等待，影片没有改动。',state='cancelled')
                    p['active']=''
                save(p);RUNNING.pop(self.s,None)
def launch(p,t,merge=False):
    s=p['source']
    need(s not in RUNNING,'正在收尾，请稍后再试。')
    worker=Worker(s,t['id'],merge,vr.request_enabled())
    t['videoRead']=None
    p['active']=t['id'];save(p);RUNNING[s]=worker
    threading.Thread(target=worker.run,daemon=True,name='bridge-'+t['id']).start()
def handle(action,o,stream):
    interrupt=steer=None
    with LOCK:
        if action=='list':return listing()
        s=o.get('source');p=read(s)
        if action=='state':return view(p,stream)
        if action=='start':
            launch(p,make(p,o))
        else:
            t=get(p,o.get('id'));key=t['id']
            current=p['active']==key
            worker=RUNNING.get(s)
            if action=='stop':
                need(current and t['state'] in BUSY|{'waiting'},'这次执行已经结束。')
                if worker:
                    worker.stop.set();interrupt=worker.session
                    event(t,'正在停止，未采用的内容不会写入当前版本。')
                else:
                    event(t,'已停止等待，影片没有改动。',state='cancelled');p['active']=''
                save(p)
            elif action=='steer':
                n=note(o)
                if not current:
                    need(t['state'] in ('done','failed','cancelled'),'请从当前版本重新选择片段。')
                    launch(p,make(p,o,t))
                else:
                    need(t['state'] in (BUSY-{'merging'})|{'waiting'},'整版合成时请先停止再改。')
                    need(len(t['notes'])<16,'本次意见已达上限，可另建一次修改。')
                    t.update(revision=t['revision']+1,note=n,previous=t.get('plan',{}).get('op',t.get('previous','')))
                    t['notes'].append(n);event(t,'追加意见 · '+n)
                    if t['state']=='waiting':
                        t.update(state='queued',question='',choices=[])
                        launch(p,t)
                    else:
                        worker.video_enabled=vr.request_enabled() is True
                        worker.steered=t['revision']
                        if t['state']=='thinking' and worker.session:steer=worker.session
                        save(p)
            elif action=='adopt':
                need(not p['active'] and t['state']=='done' and t.get('qc',{}).get('passed'),'请先等待选段检测完成。')
                need(fingerprint(source_path(s,t))==t['fingerprint'],'来源文件已改变，请重新选段。')
                need(t['parent']==p['adopted'],'当前版本已变化，请重新选段，避免覆盖其他修改。')
                event(t,'正在重新核对已存整版。' if t.get('filmHash') else '将选段合入一份新影片，原件不动。',state='merging',progress=0)
                launch(p,t,True)
            elif action=='undo':
                need(not p['active'] and key==p['adopted'] and p['history'],'只能撤回当前采用的整版。')
                prev=p['history'][-1]
                if prev:studio._file(directory(s,prev)/'film.mp4')
                p['adopted']=p['history'].pop()
                event(t,'已切回采用前的整版，新文件仍然保留。',state='done')
                save(p)
            else:raise ValueError('未知的项目操作。')
    if interrupt:interrupt.interrupt()
    if steer:
        ok=steer.steer('修订 '+str(t['revision'])+'。请重新 read_selection 并以这次意见为准。修改要求 '+json.dumps(n,ensure_ascii=False))
        with LOCK:
            p=read(s);t=get(p,key)
            event(t,'Codex 已接收这条追加意见。' if ok else '意见已保存，将核对最新编号再交付。')
            save(p)
    with LOCK:return view(read(s),stream)
@atexit.register
def close():
    for sess in list(SESSIONS.values()):sess.close()
