"""Confirmed single-file and exact-copy batch moves to macOS Trash."""
import json, os, secrets, stat, threading, time, subprocess
from local_catalog import D, OLD, connect, safe
from compare_media import review, readhash

class Refused(Exception): pass

_pending={}
_guard=threading.Lock()
_commit=threading.Lock()
_plans={}
_jobs={}
_old_paths={row[0] for row in OLD.values()}

def inspect(row, *, reject_links=False):
    if not row or not safe(row['path'],row['stamp']):
        raise Refused('文件已变化或不在线，请检查硬盘后重新核对。')
    import inventory
    from pathlib import Path
    if any(Path(row['path']).is_relative_to(r) for r in inventory.nas()):raise Refused('共享目录只读')
    s=os.lstat(row['path'])
    if not stat.S_ISREG(s.st_mode) or getattr(s,'st_flags',0)&0x40000000:
        raise Refused('只能移动本地可读的普通视频文件。')
    if reject_links and s.st_nlink!=1:
        raise Refused('文件包含硬链接，请在访达中核对。')
    return (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns)

def check(v,peer,mode):
    if type(v)!=int or type(peer)!=int or min(v,peer)<=100000 or v==peer or mode not in ('exact','version'):
        raise Refused('请选择同组中的两份不同文件。')
    with connect() as c:
        rows=[c.execute("select * from media where v=? and state='ready'",(i,)).fetchone() for i in (v,peer)]
    identity=[inspect(r) for r in rows]
    if identity[0][:2]==identity[1][:2] or os.lstat(rows[0]['path']).st_nlink!=1:
        raise Refused('文件包含硬链接，请在访达中核对。')
    report=review()
    if mode=='exact':
        digest=next((h for _,ids,h in report['groups'] if v in ids and peer in ids),None)
        if not digest:raise Refused('该组的完整文件校验已变化，请刷新后再核对。')
    else:
        if not any(v in ids and peer in ids for ids in report['versions']):
            raise Refused('该版本组已变化，请刷新后再核对。')
        digest=None
    return rows, (identity,digest)

def prepare(body):
    args=tuple(body.get(k) for k in ('v','peer','mode'))
    rows, proof=check(*args)
    t=time.monotonic()
    with _guard:
        for k,entry in list(_pending.items()):
            if t>=entry[0]:del _pending[k]
        if len(_pending)>64:raise Refused('待确认操作过多，请稍后再试。')
        token=secrets.token_urlsafe(32)
        _pending[token]=(t+300,args,proof)
    return dict(token=token,files=[{'v':row['v'],'path':row['path'],'size':row['size']} for row in rows])

def _move(c,v,path,identity):
    # Called only under _commit and a write transaction. Preserve the ID,
    # descriptions, frames and tags for a later Finder put-back.
    changed=c.execute("update media set state='trashed' where v=? and path=? and state='ready'",(v,path))
    if changed.rowcount!=1:raise Refused('文件记录已变化，请刷新后核对。')
    proc=subprocess.run([str(D/'D07.1/trash_one'),path,*map(str,identity[:4])],
                        stdin=subprocess.DEVNULL,capture_output=True)
    if proc.returncode in (2,3,4):
        raise Refused('无法移到废纸篓。请检查磁盘权限、文件状态或该卷是否支持废纸篓。不会永久删除。')
    if proc.returncode or os.path.lexists(path):
        raise Refused('无法确认移动结果，请先在访达检查原路径和废纸篓。')
    c.commit()

def commit(body,watch):
    token=body.get('token')
    with _guard:
        entry=_pending.pop(token,None) if isinstance(token,str) else None
    if not entry or time.monotonic()>=entry[0]:
        raise Refused('确认已过期，请重新选择要移走的文件。')
    _,args,proof=entry
    v,peer,mode=args
    if body.get('confirm')!=mode or body.get('v')!=v or body.get('peer')!=peer:
        raise Refused('确认信息不匹配。')
    if not _commit.acquire(blocking=False):raise Refused('另一个文件正在处理，请稍后再试。')
    try:
        rows,current=check(*args)
        if proof!=current:raise Refused('文件在确认期间有变化，请重新核对。')
        identity,digest=proof
        if digest:
            for row in rows:
                if readhash((row['v'],(row['path'],row['stamp'])))[2]!=digest:
                    raise Refused('未通过完整文件校验，已停止操作。')
        path=rows[0]['path']
        with connect() as c:
            c.execute('begin immediate')
            for i,row in enumerate(rows):
                live=c.execute("select * from media where v=? and state='ready'",(row['v'],)).fetchone()
                if inspect(live)!=identity[i] or live['path']!=row['path']:
                    raise Refused('文件已变更或离线，已停止操作。')
            _move(c,v,path,identity[0])
        watch.trashed(v,path)
        return dict(ok=True,v=v)
    finally:
        _commit.release()

def _exact_index():
    # Index one report for the entire operation, not one per pair.
    return {v:digest for _,ids,digest in review()['groups'] for v in ids}

def _digest(index,v,peer):
    h=index.get(v)
    if not h or index.get(peer)!=h:
        raise Refused('不属于同一个完全重复组，请刷新后重新核对。')
    return h

def _proof(c,v,peer):
    if v<=100000 or str(v) in OLD:
        raise Refused('原始样本受保护。')
    if c.execute('select 1 from descriptions where v=?',(v,)).fetchone():
        raise Refused('已有个人说明，请单独核对。')
    proof=[]
    for i in (v,peer):
        if str(i) in OLD:
            p,_,s=OLD[str(i)]
            row={'path':p,'stamp':s}
        else:
            row=c.execute("select path,stamp from media where v=? and state='ready'",(i,)).fetchone()
        if not row:raise Refused('找不到在库文件，请重新核对。')
        path=row['path']
        if i==v:
            parts=path.casefold().split('/')
            if path in _old_paths or 'library' in parts or any(p.endswith('.photoslibrary') for p in parts):
                raise Refused('受保护的原片或应用资料库文件。')
        proof.append((path,row['stamp'],inspect(row,reject_links=True)))
    a,b=proof
    if a[2][:2]==b[2][:2] or a[2][2]!=b[2][2]:
        raise Refused('两份文件的标识或大小不符合要求。')
    return tuple(proof)

def _error(v,ex):
    return dict(v=v,error=str(ex) if isinstance(ex,Refused) else '文件核查或移动失败，请检查原路径与废纸篓。')

def batch_prepare(body):
    pairs=body.get('pairs')
    if not isinstance(pairs,list) or not pairs or any(
        not isinstance(pair,list) or len(pair)!=2 or
        any(type(i)!=int or i<1 or i>2**63-1 for i in pair) for pair in pairs):
        raise Refused('请选择要移走与保留的文件。')
    targets={v for v,_ in pairs}
    if len(targets)!=len(pairs):raise Refused('移走清单里出现了重复目标。')
    if any(peer in targets for _,peer in pairs):
        raise Refused('保留文件不能同时出现在移走清单中。')
    index=_exact_index()
    files,skipped,plan=[],[],[]
    with connect() as c:
        for v,peer in pairs:
            try:
                h=_digest(index,v,peer)
                proof=_proof(c,v,peer)
                a,b=proof
                plan.append((v,peer,h,proof))
                files.append(dict(v=v,peer=peer,path=a[0],keepPath=b[0],size=a[2][2]))
            except Exception as ex:
                skipped.append(_error(v,ex))
    token=None
    with _guard:
        now=time.monotonic()
        for k,(expires,_) in list(_plans.items()):
            if now>=expires:del _plans[k]
        if plan:
            if len(_plans)>=16:raise Refused('待确认的批次过多，请稍后再试。')
            token=secrets.token_urlsafe(32)
            _plans[token]=(now+600,tuple(plan))
    return dict(token=token,files=files,skipped=skipped)

def _batch_one(c,item,index,keepers,watch):
    v,peer,h,proof=item
    if _digest(index,v,peer)!=h or _proof(c,v,peer)!=proof:
        raise Refused('文件在确认后发生变化，已跳过。')
    for i,row in zip((v,peer),proof):
        # Cache only retained files, keyed by path, stamp, device, inode,
        # size, mtime and ctime. Both identities are checked again below.
        if i==peer and keepers.get(row)==h:continue
        path,stamp,identity=row
        result=readhash((i,(path,stamp)))
        if result[2]!=h or result[3]!=f'{identity[0]}/{identity[1]}':
            raise Refused('完整文件校验未通过，已跳过。')
    with c:
        c.execute('begin immediate')
        if _proof(c,v,peer)!=proof:
            raise Refused('文件已变化或离线，已跳过。')
        _move(c,v,proof[0][0],proof[0][2])
    keepers[proof[1]]=h
    watch.trashed(v,proof[0][0])

def _run_batch(job,plan,watch):
    try:
        index=_exact_index()
        keepers={}
        with connect() as c:
            for item in plan:
                with _guard:
                    if job['stopped']:break
                failure=None
                try:_batch_one(c,item,index,keepers,watch)
                except Exception as ex:failure=_error(item[0],ex)
                with _guard:
                    if failure:job['failed'].append(failure)
                    else:job['moved'].append(item[0])
                    job['done']+=1
    except Exception as ex:
        with _guard:
            if not job['stopped']:
                job['failed'].extend(_error(item[0],ex) for item in plan[job['done']:])
                job['done']=len(plan)
    finally:
        with _guard:
            job['finished']=True
            _commit.release()

def batch_start(body,watch):
    if not _commit.acquire(blocking=False):
        raise Refused('已有文件正在处理，请稍后再试。')
    try:
        token=body.get('token')
        with _guard:
            entry=_plans.pop(token,None) if isinstance(token,str) else None
            if not entry or time.monotonic()>=entry[0]:
                raise Refused('批量确认已失效，请重新核对。')
            plan=entry[1]
            if body.get('confirm')!='exact' or type(body.get('count'))!=int or body['count']!=len(plan):
                raise Refused('确认信息与文件清单不一致。')
            while len(_jobs)>=16:del _jobs[next(iter(_jobs))]
            key=secrets.token_urlsafe(24)
            job=_jobs[key]=dict(job=key,total=len(plan),done=0,moved=[],failed=[],finished=False,stopped=False)
            try:
                threading.Thread(target=_run_batch,args=(job,plan,watch),daemon=True).start()
            except Exception:
                del _jobs[key]
                raise
        return dict(job=key)
    except Exception:
        _commit.release()
        raise

def batch_status(body,stop=False):
    key=body.get('job')
    with _guard:
        if key is None and not stop:
            job=next((j for j in _jobs.values() if not j['finished']),None)
            if not job:return dict(job=None)
        else:
            job=_jobs.get(key) if isinstance(key,str) else None
            if not job:raise Refused('找不到该批次，请刷新核对。')
        if stop and not job['finished']:job['stopped']=True
        return dict(job,moved=list(job['moved']),failed=list(job['failed']))

def handle(h,url,watch):
    if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':
        return h.send({},code=403)
    try:
        n=int(h.headers.get('Content-Length','0'))
        if not 1<=n<=2*1024*1024:return h.send({},code=400)
        payload=json.loads(h.rfile.read(n))
        if not isinstance(payload,dict):return h.send({},code=400)
        if payload.get('op')=='prepare':response=prepare(payload)
        elif payload.get('op')=='commit':response=commit(payload,watch)
        elif payload.get('op')=='batchPrepare':response=batch_prepare(payload)
        elif payload.get('op')=='batchStart':response=batch_start(payload,watch)
        elif payload.get('op')=='batchStatus':response=batch_status(payload)
        elif payload.get('op')=='batchStop':response=batch_status(payload,True)
        else:return h.send({},code=400)
    except Refused as ex:return h.send(dict(error=str(ex)),code=409)
    except ValueError:return h.send({},code=400)
    except Exception:return h.send(dict(error='操作未能确认，请先在访达核对原路径与废纸篓。'),code=500)
    return h.send(response)
