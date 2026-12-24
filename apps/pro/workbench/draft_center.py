"""Draft workspace tasks. Model work and clone downloads never issue sends implicitly."""
import hashlib,json,os,shutil,subprocess,sys,threading,time,zipfile
from pathlib import Path
from urllib.parse import quote
import app,features,contacts
from task_control import TaskStopped,check_stop
STARTED=False
CLONES=app.ROOT/'data'/'clones'

def key(c,channel):return ':'.join(quote(x,safe='') for x in ('lead',channel,(c.get('user_id') or c['id']) if channel=='dm' else c['id']))
def fingerprint(d):return hashlib.sha256(json.dumps(d or {},sort_keys=True,ensure_ascii=False).encode()).hexdigest()
def tx(fn):return features.transaction(fn)
def get_task(s,kind,tid):return app.get(s.setdefault(kind,[]),tid)

def queue_clone_detail(s, task, note):
    if task.get('media')=='video' or (note.get('detail_at') and note.get('image_urls')):
        return
    if not task.get('read_job_id'):
        job=app.apply(s,'job',{'kind':'collect','value':note['url'],'limit':1,'detail_only':True})
        task['read_job_id']=job['job_id']


def local(s,action,p):
    features.defaults(s)
    if action=='clone-video-document':
        task=get_task(s,'clone_tasks',p.get('id'))
        if task.get('media')!='video' or task['status']!='done':
            raise ValueError('视频克隆尚未完成')
        doc=next((d for d in s['contents'] if d.get('clone_task_id')==task['id']),None)
        if doc is None:
            doc=dict(id=app.ident('content'),source_note=task['note_id'],clone_task_id=task['id'],
                     media='video',original_path=task.get('original_path',''),asset_ids=[],tags=[],
                     visibility='公开可见',status='draft',revision=1,at=app.now(),versions=[])
            source=features.clone_source(s,doc)
            doc.update(title=source['title'],body=source['body'],original_copy=source)
            s['contents'].append(doc)
        task['content_id']=doc['id']
        return {'content_id':doc['id']}
    if action=='clone-start':
        n=app.get(s['notes'],p.get('note_id'))
        old=next((t for t in s.setdefault('clone_tasks',[]) if t['note_id']==n['id'] and t['status'] in ['queued','running','verification']),None)
        if old:return {'task_id':old['id']}
        task={'id':app.ident('clone'),'note_id':n['id'],'title':n['title'],'status':'queued','stage':'准备读取原始图文','done':0,'total':len(n.get('image_urls',[])),'at':app.now(),'step':'read'}
        if n.get('note_type')=='视频':
            task.update(media='video',stage='准备下载视频',total=1)
        queue_clone_detail(s,task,n)
        s['clone_tasks'].append(task);return {'task_id':task['id']}
    if action=='clone-stop':
        task=get_task(s,'clone_tasks',p.get('id'))
        if task['status']=='done':raise ValueError('这条克隆已完成，可在「已保存」查看')
        if task['status']=='cancelled':return {}
        job=next((j for j in s['jobs'] if j['id']==task.get('read_job_id')
                  and (j.get('detail_only') or j.get('video_clone_only'))),None)
        if job and job['status'] not in ['done','cancelled']:
            import executor
            executor.local(s,'stop',{'id':job['id']})
        task.update(status='cancelled',stage='已结束处理',stopped_at=app.now())
        return {}
    if action=='clone-retry':
        t=get_task(s,'clone_tasks',p.get('id'))
        if t['status'] not in ['failed','verification','paused']:raise ValueError('此克隆任务当前不能重试')
        j=next((j for j in s['jobs'] if j.get('id')==t.get('read_job_id')),None)
        if t.get('media')=='video':
            # Old video tasks may refer to an obsolete browser read. Keep its history.
            t.pop('read_job_id',None)
            if p.get('share_link'):
                from video_clone import share_link
                t['video_share_url']=share_link(p['share_link'],t['note_id'])
            elif t.get('needs_video_share'):
                raise ValueError('先粘贴这条作品的完整分享链接。')
            t.pop('needs_video_share',None)
        elif j and j.get('detail_only') and j['status'] in ['failed','paused','verification']:
            j.update(status='queued',result='用户重试克隆，重新读取原始图文');j.pop('lease',None)
        queue_clone_detail(s,t,app.get(s['notes'],t['note_id']))
        t.update(status='queued',error='',stage='准备重试',step='read');return {'task_id':t['id']}
    if action=='draft-batch':
        channel=p.get('channel');ids=p.get('comment_ids');purpose=p.get('purpose','首次回应');context=str(p.get('context','')).strip()
        if channel not in ['comment','dm'] or purpose not in contacts.PURPOSES or not isinstance(ids,list) or not 1<=len(ids)<=200 or len(context)>2000:raise ValueError('拟稿参数无效，每批1至200条')
        items=[];seen=set()
        for cid in ids:
            c=app.get(s['comments'],cid);contacts.ensure_contact_allowed(s,c);k=key(c,channel)
            if k in seen:continue
            seen.add(k);d=s.get('workspace_drafts',{}).get(k)
            items.append({'comment_id':cid,'key':k,'baseline':fingerprint(d),'source':fingerprint([c.get('text'),app.get(s['notes'],c['note_id']).get('title'),app.get(s['notes'],c['note_id']).get('text')]),'status':'queued'})
        single=p.get('request_kind','single' if len(ids)==1 else 'batch')=='single' and len(ids)==1
        task={'priority':'single' if single else 'batch','queued_ms':round(time.time()*1000),'id':app.ident('draft_batch'),'channel':channel,'purpose':purpose,'context':context,'status':'queued','items':items,'done':0,'total':len(items),'at':app.now()}
        if any(t['status'] in ['queued','running'] and t['channel']==channel and any(i['key'] in seen for i in t['items'] if i['status']=='queued') for t in s.get('draft_batches',[])):raise ValueError('所选对象已有拟稿任务，请等待完成后再生成')
        s.setdefault('draft_batches',[]).append(task);return {'batch_id':task['id']}
    if action=='draft-batch-stop':
        batch=get_task(s,'draft_batches',p.get('id'))
        if batch['status']=='cancelled':return {}
        if batch['status'] not in ['queued','running']:raise ValueError('这次拟稿已结束')
        batch.update(status='cancelled',stopped_at=app.now())
        for item in batch['items']:
            if item['status']=='queued':item['status']='cancelled'
        batch['done']=sum(item['status']!='cancelled' for item in batch['items'])
        return {}
    if action=='draft-send':
        c=app.get(s['comments'],p.get('comment_id'));contacts.ensure_contact_allowed(s,c)
        channel=p.get('channel');body=str(p.get('body','')).strip()
        if channel not in ['comment','dm'] or not 1<=len(body)<=500:raise ValueError('请核对渠道与1至500字正文')
        if p.get('account_id')!=s['account'].get('id') or not s['account'].get('id'):raise ValueError('当前账号与确认账号不一致，请先同步账号并重新核对')
        if p.get('user_id')!=c.get('user_id') or p.get('source_id')!=c.get('source_id') or p.get('original_text')!=c.get('text'):raise ValueError('目标用户或原评论已变化，请重新核对')
        if not c.get('user_id') or not c.get('source_id'):raise ValueError('来源缺少稳定用户或评论ID，不能发送')
        kind='reply' if channel=='comment' else 'dm'
        if any(j['kind']==kind and (j.get('target',{}).get('user_id')==c['user_id'] if channel=='dm' else j.get('value')==c['id']) and j['status'] in ['queued','running','verification','paused','uncertain'] for j in s['jobs']):raise ValueError('目标已有发送或待核实任务，请先查看回执，禁止重复入队')
        if any(j['kind']==kind and j.get('send_attempted') and j.get('body')==body and j.get('target',{}).get('user_id')==c['user_id'] for j in s['jobs']):raise ValueError('相同正文已有发送尝试，先核验结果，不重复发送')
        # Reuse the existing frozen account/target/body and receipt contracts.
        collection='drafts' if channel=='comment' else 'message_drafts'
        d={'id':app.ident('draft' if channel=='comment' else 'message'),'comment_id':c['id'],'body':body,'status':'draft','at':app.now(),'channel':channel,'method':'草稿中心逐条确认'}
        s[collection].append(d)
        if channel=='comment':app.apply(s,'approve',{'id':d['id'],'body':body})
        else:features.local(s,'message-approve',{'id':d['id'],'body':body})
        j=next(j for j in reversed(s['jobs']) if j.get('draft_id')==d['id'])
        return {'job_id':j['id'],'draft_id':d['id']}
    raise ValueError('未知草稿中心操作')

def task_is_cancelled(kind,tid):
    return get_task(app.read(),kind,tid)['status']=='cancelled'


def set_running(state,kind,tid,**values):
    task=get_task(state,kind,tid)
    check_stop(lambda:task['status']=='cancelled')
    task.update(**values)
    return task


def pending_drafts(batches):
    """Current item first, then explicit single requests, FIFO within each class."""
    ordered=[]
    for batch in batches:
        if batch['status'] not in ('queued','running'):continue
        for item in batch['items']:
            if item['status']=='queued':ordered.append((batch,item))
    def priority(pair):
        batch,item=pair
        if item.get('started_ms'):return 0
        single=batch.get('priority')=='single' if 'priority' in batch else batch['total']==1
        return 1 if single else 2
    return sorted(ordered,key=priority)


def process_draft(batch_id=None):
    kind='draft_batches'
    def claim(state):
        batches=state.get(kind,[])
        if batch_id:batches=[b for b in batches if b['id']==batch_id]
        pending=pending_drafts(batches)
        if not pending:return None
        batch,item=pending[0]
        started=round(time.time()*1000)
        item['started_ms']=started
        if 'queued_ms' in batch:item['queue_ms']=max(0,started-batch['queued_ms'])
        batch['status']='running'
        return batch,item
    claimed=tx(claim)
    if not claimed:return
    batch,item=claimed
    batch_id=batch['id']
    def cancelled():
        with app.connect() as db:
            row=db.execute("SELECT json_extract(b.value,'$.status') FROM state,json_each(state.value,'$.draft_batches') b WHERE json_extract(b.value,'$.id')=?", (batch_id,)).fetchone()
        return not row or row[0]=='cancelled'
    def commit(state,result=None,error=None):
        current=get_task(state,kind,batch_id)
        if current['status']=='cancelled':return
        target=next(i for i in current['items'] if i['key']==item['key'])
        measured=(result or {}).get('model_ms') if error is None else getattr(error,'model_ms',None)
        if measured is not None:target['model_ms']=measured
        if error is not None:
            target.update(status='failed',error=str(error)[:400])
        else:
            c=app.get(state['comments'],target['comment_id'])
            contacts.ensure_contact_allowed(state,c)
            n=app.get(state['notes'],c['note_id'])
            if target['source']!=fingerprint([c.get('text'),n.get('title'),n.get('text')]):
                raise ValueError('生成期间来源评论或帖子内容变化，请重新生成')
            draft=state.get('workspace_drafts',{}).get(target['key'])
            target.update(body=result['body'],method=result['method'])
            if current['status']=='paused' or (draft or {}).get('body') or fingerprint(draft)!=target['baseline']:
                target.update(status='candidate',reason='生成期间已保存文案变化或任务已暂停，新稿保留为候选')
            else:
                app.apply(state,'workspace-draft',{'comment_id':c['id'],'mode':'lead','channel':current['channel'],
                          'purpose':current['purpose'],'context':current['context'],'body':result['body']})
                target['status']='done'
        current['done']=sum(i['status']!='queued' for i in current['items'])
        if current['done']==current['total'] and current['status']!='paused':
            current['status']='partial' if any(i['status']=='failed' for i in current['items']) else 'done'
    error=None
    result=None
    try:
        result=contacts.generate(app.read(),{'comment_id':item['comment_id'],'purpose':batch['purpose'],
                                'channel':batch['channel'],'context':batch['context']},cancelled=cancelled)
    except TaskStopped:
        return
    except Exception as failure:
        error=failure
    start=time.monotonic()
    try:
        tx(lambda s:commit(s,result=result,error=error))
    except Exception as failure:
        if result and 'model_ms' in result:failure.model_ms=result['model_ms']
        tx(lambda s:commit(s,error=failure))
    elapsed=round((time.monotonic()-start)*1000)
    # Measure through the durable draft commit; write its measurement separately.
    with app.connect() as db:
        db.execute('CREATE TABLE IF NOT EXISTS draft_save_times (batch TEXT, item TEXT, ms INTEGER, PRIMARY KEY(batch,item))')
        db.execute('INSERT OR REPLACE INTO draft_save_times VALUES (?,?,?)',(batch_id,item['key'],elapsed))


# Only field digests are cached. Eviction or a service restart yields a fresh projection.
_progress_digests={}
_progress_lock=threading.Lock()

def reply_progress(db,channel,previous):
    """Read only reply-related fields from SQLite. Skip unchanged work on idle polls."""
    db.execute('BEGIN')
    revision=db.execute('SELECT revision FROM state_meta WHERE id=1').fetchone()[0]
    measured=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='draft_save_times'").fetchone()
    rowid=db.execute('SELECT MAX(rowid) FROM draft_save_times').fetchone()[0] if measured else 0
    cursor=f'{channel}:{revision}:{rowid or 0}'
    if previous==cursor:return {'cursor':cursor}
    fields=('draft_batches','workspace_drafts','contact_records','drafts','message_drafts','jobs','receipts')
    columns=','.join("json_extract(value,'$."+field+"')" for field in fields)
    row=db.execute('SELECT '+columns+' FROM state WHERE id=1').fetchone()
    data={field:json.loads(value) if value else ({} if field=='workspace_drafts' else []) for field,value in zip(fields,row)}
    positions=pending_drafts(data['draft_batches'])
    for index,(_,item) in enumerate(positions):item['ahead']=index
    batches=[b for b in data['draft_batches'] if b['channel']==channel]
    timings=dict(((b,k),ms) for b,k,ms in db.execute('SELECT batch,item,ms FROM draft_save_times')) if measured else {}
    for batch in batches:
        for item in batch['items']:
            ms=timings.get((batch['id'],item['key']))
            if ms is not None:item['save_ms']=ms
    data['draft_batches']=batches
    data['jobs']=[{k:v for k,v in j.items() if k not in ('lease','video_source')} for j in data['jobs'] if j.get('kind') in ('reply','dm')]
    digests={k:fingerprint(v) for k,v in data.items()}
    with _progress_lock:
        old=_progress_digests.get(previous,{})
        _progress_digests[cursor]=digests
        while len(_progress_digests)>12:del _progress_digests[next(iter(_progress_digests))]
    return {'cursor':cursor,'reply':{k:v for k,v in data.items() if old.get(k)!=digests[k]}}


def archive_original(task,n,ids,cancelled=None):
    """Separate immutable original download from editable asset order/content."""
    folder=CLONES/task['id']/'original';folder.mkdir(parents=True,exist_ok=True)
    (folder/'标题.txt').write_text(n.get('title',''),encoding='utf-8');(folder/'正文.txt').write_text(n.get('text',''),encoding='utf-8')
    originals=folder/'图片';originals.mkdir(exist_ok=True);s=app.read()
    for index,aid in enumerate(ids,1):
        check_stop(cancelled)
        a=app.get(s['assets'],aid);source=features.ASSETS/a['file']
        if not source.is_file():raise ValueError('原图文件缺失，未标记克隆成功')
        shutil.copyfile(source,originals/(str(index).zfill(2)+source.suffix))
    metadata={'source_note':n['id'],'source_url':n['url'],'title':n.get('title',''),'author':n.get('author',''),'image_count':len(ids),'saved_at':app.now()}
    (folder/'来源.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
    archive=folder.parent/'原始图文.zip';tmp=archive.with_suffix('.tmp')
    with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED) as z:
        for path in sorted(folder.rglob('*')):
            if path.is_file() and not any(part.startswith('.') for part in path.relative_to(folder).parts):z.write(path,path.relative_to(folder))
    os.replace(tmp,archive)
    return str(folder.relative_to(app.ROOT)),str(archive.relative_to(app.ROOT))

def process_clone(task_id):
    kind='clone_tasks'
    state=app.read()
    task=get_task(state,kind,task_id)
    if task['status'] not in ['queued','running']:return
    n=app.get(state['notes'],task['note_id'])
    is_video=task.get('media')=='video'
    def cancelled():return task_is_cancelled(kind,task_id)
    def update(s,**values):return set_running(s,kind,task_id,**values)
    try:
        if is_video:
            import video_clone
            folder=CLONES/task_id/'original'
            url=task.get('video_share_url') or n.get('video_share_url') or n['url']
            tx(lambda s:update(s,status='running',stage='Kimi 正在下载视频'))
            path=video_clone.run(url,folder,cancelled=cancelled)
            def save_video(s):
                t=update(s,status='done',stage='视频已保存',done=1,
                         original_path=str(folder.relative_to(app.ROOT)),video_file=path.name,completed_at=app.now())
                if t.get('video_share_url'):
                    app.get(s['notes'],n['id'])['video_share_url']=t.pop('video_share_url')
            tx(save_video)
            return
        if not n.get('detail_at') or not n.get('image_urls'):
            def request(s):
                t=update(s)
                j=next((j for j in s['jobs'] if j.get('id')==t.get('read_job_id')),None)
                if j and j['status'] in ['failed','paused','verification','cancelled','done']:
                    t.update(status=j['status'] if j['status']!='done' else 'failed',
                             error=j.get('result'),stage='原帖读取未完成')
                    return
                if not j:
                    t.pop('read_job_id',None)
                    queue_clone_detail(s,t,n)
                t.update(status='running',stage='后台读取原帖标题、正文和全部图片，不采评论')
            tx(request)
            return
        total=len(n['image_urls'])
        if not total or total>18:raise ValueError('原图数量不受支持，未创建空白克隆')
        tx(lambda s:update(s,status='running',stage='正在自动保存原始图片',total=total))
        ids=[];cached=n.get('asset_ids',[])
        for index,url in enumerate(n['image_urls']):
            check_stop(cancelled)
            aid=cached[index] if len(cached)==total else None
            a=next((a for a in state['assets'] if a['id']==aid),None)
            if not a or not (features.ASSETS/a['file']).is_file():
                image=features.fetch_image(url,cancelled=cancelled)
                check_stop(cancelled)
                a=features.store_image(image,n['id']+'-'+str(index+1),url)['asset']
            ids.append(a['id'])
            tx(lambda s:update(s,done=index+1))
        check_stop(cancelled)
        folder,archive=archive_original(task,n,ids,cancelled)
        def commit(s):
            t=update(s)
            existing=next((d for d in s['contents'] if d.get('clone_task_id')==task_id),None)
            if not existing:
                d={'id':app.ident('content'),'title':n['title'],'body':n.get('text',''),'tags':[],'asset_ids':ids,'visibility':'公开可见','status':'draft','revision':1,'source_note':n['id'],'clone_task_id':task_id,'at':app.now(),'versions':[],'original_path':folder,'original_archive':archive}
                s['contents'].append(d);existing=d
            app.get(s['notes'],n['id']).update(asset_ids=ids,image_errors=[])
            t.update(status='done',content_id=existing['id'],stage='原始图文和完整压缩包已自动保存',
                     original_path=folder,original_archive=archive,done=total,completed_at=app.now())
        tx(commit)
    except TaskStopped:
        return
    except Exception as error:
        def fail(s):
            t=get_task(s,kind,task_id)
            if t['status']=='cancelled':return
            t.update(status='failed',error=str(error)[:400],
                     stage='视频下载失败' if is_video else '保存失败，已保留原帖与已下载素材')
            if is_video:t['needs_video_share']=isinstance(error,video_clone.ShareLinkRequired)
        tx(fail)


def folder_path(task_id):
    t=get_task(app.read(),'clone_tasks',task_id)
    if t.get('status')!='done':raise ValueError('原始图文尚未保存完成')
    path=(app.ROOT/t['original_path']).resolve()
    if not path.is_relative_to(CLONES.resolve()) or not path.is_dir():raise ValueError('原始图文目录不存在')
    return path

def open_folder(task_id):
    path=folder_path(task_id)
    try:
        if sys.platform=='darwin':subprocess.Popen(['open',str(path)])
        elif os.name=='nt':os.startfile(str(path))
        else:subprocess.Popen(['xdg-open',str(path)])
    except OSError:raise ValueError('无法打开文件管理器，请按页面显示的保存路径查找原始图文') from None
    return {'path':str(path)}


def loop(kind):
    while True:
        try:
            if kind=='draft':
                with app.connect() as db:
                    pending=db.execute("SELECT 1 FROM state,json_each(state.value,'$.draft_batches') b WHERE json_extract(b.value,'$.status') IN ('queued','running') LIMIT 1").fetchone()
                if pending:
                    process_draft()
                    continue
            else:
                s=app.read()
                clones=next((t for t in (s or {}).get('clone_tasks',[]) if t['status'] in ['queued','running']),None)
                if clones:process_clone(clones['id'])
        except Exception:pass
        time.sleep(1)

def start_worker():
    global STARTED
    if not STARTED:
        STARTED=True
        for kind in ['clone','draft']:threading.Thread(target=loop,args=(kind,),daemon=True,name='draft-center-'+kind).start()
