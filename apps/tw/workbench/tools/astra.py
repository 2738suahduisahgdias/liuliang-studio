"""Generate independent preview versions. No generator is allowed to publish."""
import json, subprocess, tempfile, shutil, threading, secrets, re
from pathlib import Path
import ops

MODEL='gpt-6.3-astra'
HOME=ops.R/'astra'
KEYS=('xhs','wx','wxpic')
def obj(**props):
    return dict(type='object',properties=props,additionalProperties=False,required=list(props))
S={'type':'string'}
cards={'type':'array','items':obj(title=S,text=S)}
schema=obj(xhs=obj(title=S,body=S,cards=cards),wx=obj(title=S,body=S,cover=S),wxpic=obj(title=S,body=S,cards=cards))
READING=obj(subject=S,audience=S,claim=S,limits=S,store={'type':'boolean'},complete={'type':'boolean'},
            sections={'type':'array','items':obj(point=S,quote=S)})

def generate(topic,fields,progress=None):
    from tools import workshop
    prompt,content,sequence,shop_supported=workshop.prepare(topic,fields)
    spec=obj(**schema['properties'],reading=obj(subject=S,audience=S,evidence=S,store={'type':'boolean'}))
    read=None
    if topic.get('source')=='微信 Claw':
        if progress:progress('正在逐段核对原文')
        read=workshop.understand(content,sequence,model_json,READING)
        prompt+='\n已核对的原文理解\n'+json.dumps(read,ensure_ascii=False)
        shop_supported=read['store']
        spec=schema
        if progress:progress('正在生成图文')
    correction=''
    for attempt in range(2):
        output=model_json(prompt+correction,spec)
        if read:
            output['reading']=dict(read,evidence=read['sections'][0]['quote'])
            output['sourceReading']=dict(subject=read['subject'],audience=read['audience'],claim=read['claim'],
              characters=len(content),parts=len(read['sections']),sha256=workshop.signature(content))
        try:
            output['visualStyle']=workshop.validate(output,content,sequence,shop_supported)
            return output
        except ValueError as exc:
            if attempt:raise
            correction='\n上次校对未通过，请重新生成三版。'+str(exc)

def model_json(prompt,schema,effort='medium',images=()):
    cli=Path.home()/'.local/bin/codex'
    exe=str(cli) if cli.is_file() else shutil.which('codex')
    if not exe:raise ValueError('未找到 Codex CLI，请检查本机安装')
    with tempfile.TemporaryDirectory() as td:
        root=Path(td)
        ops.save(root/'schema.json',schema)
        cmd=[exe,'exec','--model',MODEL,'--sandbox','read-only','--ephemeral','--skip-git-repo-check',
             '-c','model_reasoning_effort='+json.dumps(effort),'-c','mcp_servers={}','--output-schema','schema.json','-o','draft.json','-']
        for path in images:cmd[-1:-1]=["--image",str(path)]
        try:
            result=subprocess.run(cmd,cwd=td,input=prompt,text=True,capture_output=True,timeout=480)
        except subprocess.TimeoutExpired:raise ValueError('生成超过 8 分钟，请稍后重试')
        if result.returncode or not (root/'draft.json').is_file():
            msg=result.stderr.lower()
            if 'unauthorized' in msg or '401' in msg:raise ValueError('请先登录本机 Codex CLI')
            if 'rate limit' in msg or 'usage limit' in msg:raise ValueError('Codex 用量受限，请稍后重试')
            raise ValueError('Codex CLI 未返回稿件，请检查模型权限、网络和登录状态')
        if re.search(r'(?m)^model:\s*(?!\s*gpt-6\.3-astra\s*$)\S+',result.stderr):raise ValueError('实际模型不匹配，已停止生成')
        return json.loads((root/'draft.json').read_text())


RUNNING=set()
LIMIT=threading.Semaphore(2)
def key(uid):
    if not isinstance(uid,str) or not uid:raise ValueError('请指定工坊草稿')
    return ops.fingerprint(['draft',uid])
def path(uid):return HOME/(key(uid)+'.json')
def get(uid):
    data=ops.read(path(uid),{})
    if data.get('busy') and data['busy'] not in RUNNING:
        data.pop('busy')
        data['error']='生成中断，请重新生成'
    return data
def source(uid,version=None):
    row=ops.read(ops.R/'workbench.json',{}).get(uid)
    if not row or (version is not None and row['version']!=version):
        raise ValueError('草稿已变更，请刷新后再操作')
    return row
def topic_for(uid):
    item=next((x for x in ops.library() if x['id']==uid),None)
    if not item:raise ValueError('选题已移除，请先恢复选题')
    return item
def receipt_file(uid):return ops.R/'records'/('draft-'+key(uid)+'.json')
def receipts(uid):return ops.read(receipt_file(uid),{})
def current(uid,version,kind,*,preview_base=None):
    s=get(uid)
    if not s.get('pack') or s['version']!=version or s.get('busy'):raise ValueError('请先预览最新生成稿')
    source(uid,s['base'])
    topic_for(uid)
    if preview_base is not None:
        if s['base']!=preview_base:raise ValueError('底稿已变更，请重新预览')
    elif s.get('checked',{}).get(kind)!=version:raise ValueError('请在工坊预览并确认这个版本')
    return s['pack']
def unlocked(uid):
    from tools import kimi_publish as kp
    if receipts(uid) or any(kp.status(ops.today(),k,uid).get('state') not in (None,'blocked') for k in KEYS):
        raise ValueError('稿件已进入发布流程，请先核对回执')
def build(uid,base,output,old):
    pack={k:output[k] for k in KEYS}
    style=output.get('visualStyle',old.get('pack',{}).get('visualStyle'))
    if style:pack['visualStyle']=style
    pack.update(date=ops.today(),topic=topic_for(uid)['title'],sourceId=uid,wxFormat='newspic',reason='GPT-6.3-Astra 生成，工坊预览',draftBase=base)
    ops.check_pack(pack)
    ops.render_version(pack,old.get('pack'))
    result=dict(pack=pack,version=ops.fingerprint(pack),base=base,model=MODEL,updated=ops.now())
    reading=output.get('sourceReading') or old.get('sourceReading')
    if reading:result['sourceReading']=reading
    return result
def finish(uid,base,ticket,output):
    if output.get('sourceReading'):
        from tools import workshop
        latest=workshop.original(topic_for(uid))
        if workshop.signature(latest)!=output['sourceReading']['sha256']:
            raise ValueError('生成期间原文已变化，请重新生成')
    with ops.locked():
        old=get(uid)
        if old.get('busy')!=ticket:return
        source(uid,base)
        unlocked(uid)
        data=build(uid,base,output,old)
        ops.save(path(uid),data)
def worker(uid,record,topic,ticket):
    import time
    def progress(stage):
        with ops.locked():
            job=get(uid)
            if job.get('busy')!=ticket:raise ValueError('任务已取消')
            job['stage']=stage
            ops.save(path(uid),job)
    try:
        claw=topic.get('source')=='微信 Claw'
        if claw:
            deadline=time.monotonic()+900
            while topic.get('state') in ('下载中','等待整理','整理中') or topic.get('kimiStatus') in ('queued','running'):
                if time.monotonic()>=deadline:raise ValueError('待补齐原文，下载仍未完成，请稍后重试')
                if get(uid).get('stage')!='正在等待原文下载':progress('正在等待原文下载')
                time.sleep(3)
                if get(uid).get('busy')!=ticket:return
                topic=topic_for(uid)
        with LIMIT:
            if get(uid).get('busy')!=ticket:return
            if claw:
                progress('正在读取完整原文')
                output=generate(topic,record['fields'],progress)
            else:output=generate(topic,record['fields'])
            progress('正在排版入库')
            finish(uid,record['version'],ticket,output)
    except Exception as e:
        with ops.locked():
            job=get(uid)
            if job.get('busy')==ticket:
                job.pop('busy')
                job.pop('stage',None)
                job['error']=str(e)[:180] if type(e) is ValueError else '生成或排版失败，请检查 Codex CLI 后重试'
                ops.save(path(uid),job)
    finally:RUNNING.discard(ticket)
def start(uid,version,previous=''):
    with ops.locked():
        record=source(uid,version)
        item=topic_for(uid)
        unlocked(uid)
        job=get(uid)
        if job.get('busy'):return
        if previous!=job.get('version',''):raise ValueError('已有更新的生成稿，请刷新后核对')
        ticket=secrets.token_hex(12)
        RUNNING.add(ticket)
        job.pop('error',None)
        job.update(busy=ticket,updated=ops.now(),stage='正在读取完整原文' if item.get('source')=='微信 Claw' else '正在生成图文')
        ops.save(path(uid),job)
        threading.Thread(target=worker,args=(uid,record,item,ticket),daemon=True).start()
def change(action,data):
    uid=data['id']
    if action=='generate':return start(uid,data['version'],data.get('previous',''))
    if action=='status':
        s=get(uid)
        return {'busy':bool(s.get('busy')),'stage':s.get('stage',''),'version':s.get('version',''),'error':s.get('error','')}
    with ops.locked():
        old=get(uid)
        record=source(uid,data['version'])
        if old.get('version','')!=data.get('previous',''):raise ValueError('生成稿已更新，请刷新')
        if action=='delete':
            unlocked(uid)
            store=ops.read(ops.R/'workbench.json')
            backup={'id':uid,'original':record,'preview':old,'deleted':ops.now()}
            ops.save(HOME/'trash'/(key(uid)+'-'+secrets.token_hex(8)+'.json'),backup)
            opts=ops.options()
            if opts['pick']==uid:ops.save(ops.R/'settings.json',{**opts,'pick':''})
            del store[uid]
            ops.save(ops.R/'workbench.json',store)
            ops.save(path(uid),{})
            return
        if old.get('busy') or not old.get('pack') or old['base']!=record['version']:
            raise ValueError('请先根据最新草稿生成')
        if action=='review':
            kind=data['kind']
            if kind not in KEYS or data.get('confirmed') is not True:raise ValueError('请核对预览稿')
            old.setdefault('checked',{})[kind]=old['version']
            ops.save(path(uid),old)
            return
        if action=='edit':
            unlocked(uid)
            output={k:old['pack'][k] for k in KEYS}
            kind=data['kind']
            if kind not in KEYS:raise ValueError('请选择稿件')
            output[kind]=data['item']
            ops.save(path(uid),build(uid,record['version'],output,old))
            return
        raise ValueError('未知草稿操作')
def dashboard(data):
    from tools import kimi_publish
    data['dailyPublishNotice']={k:kimi_publish.daily_notice(k) for k in ('xhs','wxpic')}
    data['autoGenerate']=ops.BASE==ops.ROOT
    data['generated']={}
    history=list(kimi_publish.picture_history())
    data['wxGallery']={}
    def gallery(pack,version):
        if version and version not in data['wxGallery'] and any(m.get('version')==version for _,m in history):
            data['wxGallery'][version]=kimi_publish.picture_badge(pack,version,history)
    for pack in data.get('packs',[]):gallery(pack,pack.get('version'))
    data['draftReceipts']=[]
    for uid in data['workbench']:
        s=get(uid)
        if s:
            gallery(s.get('pack'),s.get('version'))
            records=receipts(uid)
            picture=ops.verified_long(records.get('wx',{}),uid,'wxpic',s.get('version'),kimi_publish.CONFIG['wxpic'][3])
            s={**s,'busy':bool(s.get('busy')),'records':records,'pictureAvailable':picture}
        data['generated'][uid]=s
    for f in (ops.R/'records').glob('draft-*.json'):
        rec=ops.read(f,{})
        data['draftReceipts'].extend(rec.values())
    return data

