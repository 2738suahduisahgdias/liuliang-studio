"""macOS local video discovery: initial reconciliation, mount changes, FSEvents."""
import os,sys,time,json,threading,subprocess,queue,re,stat
from pathlib import Path
import inventory
from local_catalog import D,OLD,connect,safe
from time import monotonic as now

def mount_roots():
 if os.environ.get('JX_SCAN_MOUNTS')!='1' or os.environ.get('JX_ISOLATED_ROOT'):return []
 """Only browsable local disk filesystems. Skip SMB, disk images and backup volumes."""
 raw=subprocess.check_output(['/sbin/mount'],timeout=5).decode('utf8','replace')
 paths=[]
 for line in raw.splitlines():
  m=re.match(r'^/dev/disk\d+(?:s\d+)* on (/Volumes/[^/]+) \(([^)]+)\)$',line)
  if not m:continue
  path=Path(m[1]);flags=m[2].split(', ')
  if 'local' not in flags or 'nobrowse' in flags or path.name.startswith('.') or path.is_symlink():continue
  if (path/'Backups.backupdb').exists() or (path/'.com.apple.timemachine.donotpresent').exists():continue
  if path not in inventory.roots and path not in _accepted:
   import plistlib
   try:
    info=plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil','info','-plist',str(path)],timeout=5,stderr=subprocess.DEVNULL))
    if info.get('BusProtocol')=='Disk Image' or 'Backup' in info.get('APFSVolumeRole',[]):continue
    _accepted.add(path)
   except (ValueError,OSError,subprocess.SubprocessError,plistlib.InvalidFileException):continue
  paths.append(path)
 _accepted.intersection_update(paths)
 return paths
_accepted=set()
def spawn(fn,*args):
 t=threading.Thread(target=fn,args=args,daemon=True);t.start();return t

class Watch:
 def __init__(self,notify):
  self.notify=notify
  self.volumes={}
  self.state=dict(busy=False,watch=False,added=0,changed=0,unverified=0,blocked=0,last=0,reason='启动核对',errors=0)
  self.mutex=threading.RLock()
  self.jobs=queue.PriorityQueue()
  self.queued=set();self.rows={};self.serial=0
  self.checking=False;self.stream=None
  self.signature={p:s for p,_,s in OLD.values()}
  with connect() as c:
   self.signature.update(c.execute("select path,stamp from media where state!='trashed'"))
  self.modified=set()
  self.inaccessible={}
  self.recovered=set()
  # Changes to either result file can refresh open comparison views.
  self.state['reviewed']=time.time_ns()//1000000
  self.next_hash=threading.Event()
  self.started=False
 def reviewed(self):
  with self.mutex:
   self.state['reviewed']=max(self.state['reviewed']+1,time.time_ns()//1000000)
 def trashed(self,v,path):
  # The caller has already committed the filesystem operation and tombstone.
  p=str(path)
  with self.mutex:
   self.signature.pop(p,None)
   self.modified.discard(p)
   self.recovered.discard(int(v))
   self.rows.pop(p,None)
   self.reviewed()
  # A very fast Finder put-back can race the callback and its FSEvent.
  root=next((r for r in self.volumes if Path(p).is_relative_to(r)),None)
  if root:
   try:self.on_event(p,0,(root,))
   except OSError:pass
 def put_back(self,p,stamp):
  # A tombstone owns its old ID and evidence. It is never a fresh admission,
  # even if another video now occupies the same pathname.
  with connect() as c:
   row=c.execute("select v,stamp from media where path=? and state='trashed'",(p,)).fetchone()
   if not row:return False
   v,original=row
   if stamp!=original:
    with self.mutex:
     self.modified.add(p)
     self.signature[p]=stamp
    return True
   if not safe(p,stamp):return True
   c.execute('begin immediate')
   if not safe(p,stamp):return True
   updated=c.execute("update media set state='ready' where v=? and path=? and state='trashed' and stamp=?",(v,p,stamp))
   if not updated.rowcount:return True
   # Retain the restore cursor across restarts for tabs older than the change.
   epoch=max(time.time_ns(),1+int(c.execute("select coalesce(max(cast(val as integer)),0) from control where k glob 'restore:*'").fetchone()[0]))
   c.execute("insert or replace into control(k,val) values(?,?)",('restore:'+str(v),str(epoch)))
   pending=not c.execute("select 1 from frames where v=? and t=0 and vec is not null",(v,)).fetchone()
   c.commit()
  with self.mutex:
   self.signature[p]=stamp
   self.modified.discard(p)
   self.rows.pop(p,None)
   self.state['reason']='视频已放回'
   self.reviewed()
  if pending:self.notify(True)
  return True
 def start(self):
  if self.started:return
  self.started=True
  self.next_hash.set()
  for f in (self.discover,self.discover,self.commit,self.compare,self.monitor):spawn(f)
 def status(self):
  with self.mutex:
   return dict(self.state,blocked=sum(n for r,n in self.inaccessible.items() if r in self.volumes),busy=bool(self.queued or self.rows or self.checking),pending=len(self.rows),online=len(self.volumes),changed=len(self.modified))
 def scan(self,reason='手动补扫'):
  for r in list(self.volumes):self.enqueue(r,r,reason)
  return self.status()
 def enqueue(self,root,p,reason):
  if root not in self.volumes or not inventory.allowed(p,root):return
  with self.mutex:
   key=(root,p,self.volumes[root])
   if key in self.queued:return
   self.serial+=1;self.queued.add(key)
   self.jobs.put((1 if root==p else 0,self.serial,key))
   self.state['reason']=reason
 def offer(self,row,root,retry=0):
  p,n,t,*_=row
  s=t+'/'+str(n)
  with self.mutex:
   if self.signature.get(p)==s or not n:return
   last=self.rows.get(p)
   if last and last[0]==row:return
   self.rows[p]=(row,root,now()+(6 if not retry else 8*retry),retry)
 def discover(self):
  while True:
   _,_,key=self.jobs.get()
   r,p,dev=key
   try:
    if self.volumes.get(r)!=dev:continue
    d=inventory.scan(r,save=False,start=p,emit=lambda row:self.offer(row,r),abort=lambda:self.volumes.get(r)!=dev)
    if p==r and self.volumes.get(r)==dev:
     with self.mutex:self.inaccessible[r]=len(d['issues'])
   except Exception:self.state['errors']+=1
   finally:
    with self.mutex:
     self.queued.discard(key);self.state['last']=int(time.time())
 def on_event(self,path,flags,roots):
  p=Path(path)
  root=next((r for r in roots if p.is_relative_to(r)),None)
  if flags&15:
   if root:self.enqueue(root,root,'事件补扫')
   else:self.scan('事件补扫')
   return
  if not root or not inventory.allowed(p,root):return
  if flags&0x20000:
   if flags&(0x100|0x800) and p.is_dir() and not p.is_symlink():self.enqueue(root,p,'目录变化')
   return
  if p.suffix[1:].lower() not in inventory.EXT:return
  try:
   if os.path.realpath(p)!=str(p):return
   row=inventory.record(p)
   if row:
    self.offer(row,root)
  except OSError:pass
 def listen(self,proc,roots,ready):
  buf=b''
  try:
   while True:
    block=os.read(proc.stdout.fileno(),65536)
    if not block:break
    pieces=(buf+block).split(b'\0');buf=pieces.pop()
    for item in pieces:
     if item==b'READY':ready.set();continue
     flag,_,raw=item.partition(b'\t')
     try:self.on_event(raw.decode(),int(flag,16),roots)
     except (OSError,ValueError):continue
  finally:
   proc.stdout.close()
   if self.stream is proc:self.state['watch']=False
 def subscribe(self,roots):
  prev=self.stream;self.stream=None;self.state['watch']=False
  try:
   if roots:
    proc=subprocess.Popen([str(D/'D07/events'),*map(str,roots)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,stdin=subprocess.DEVNULL)
    self.stream=proc
    ready=threading.Event()
    spawn(self.listen,proc,tuple(roots),ready)
    self.state['watch']=ready.wait(3) and proc.poll() is None
  except OSError:self.state['errors']+=1
  finally:
   if prev and prev.poll() is None:prev.terminate()
 def monitor(self):
  retry=next_check=0
  while True:
   try:
    paths=[r for r in inventory.roots if r.parent!=Path('/Volumes') or os.environ.get('JX_ISOLATED_ROOT')]+list(mount_roots())
    if not os.environ.get('JX_ISOLATED_ROOT'):paths+=inventory.nas()
    online={}
    for r in paths:
     try:
      s=r.lstat()
      if stat.S_ISDIR(s.st_mode) and os.path.realpath(r)==str(r):online[r]=(s.st_dev,s.st_ino)
     except OSError:pass
    changed=online!=self.volumes
    if changed or (not self.state['watch'] and now()>=retry):
     old=self.volumes;self.volumes=online
     self.subscribe(online)
     retry=now()+90
     for r,dev in online.items():
      if old.get(r)!=dev or not changed:
       self.enqueue(r,r,'启动核对' if not old else '硬盘接入' if changed else '监听恢复补扫')
     if changed:self.notify(False)
     next_check=now()+(1800 if self.state['watch'] else 60)
    elif now()>=next_check:
     self.scan('定时补漏')
     next_check=now()+(1800 if self.state['watch'] else 60)
   except Exception:self.state['errors']+=1
   time.sleep(4)
 def commit(self):
  while True:
   time.sleep(1)
   with self.mutex:
    due=[p for p,x in self.rows.items() if now()>=x[2]][:40]
    if not due:continue
    self.checking=True
    batch=[self.rows.pop(p) for p in due]
   try:self.commit_batch(batch)
   except Exception:
    self.state['errors']+=1
    for row,root,_,retry in batch:
     if retry<3:self.offer(row,root,retry+1)
   finally:
    self.state['last']=int(time.time());self.checking=False
 def commit_batch(self,batch):
  valid={};companions=[]
  for row,root,_,retry in batch:
   p=Path(row[0])
   if root not in self.volumes:continue
   try:
    if os.path.realpath(p)!=str(p):continue
    check=inventory.record(p)
   except OSError:continue
   if check!=row:
    if check:self.offer(check,root)
    continue
   if self.put_back(str(p),row[2]+'/'+str(row[1])):continue
   if p.suffix.lower() in ('.lrf','.lrv','.mov','.mp4'):
    try:others=[s for s in p.parent.iterdir() if s.stem.casefold()==p.stem.casefold() and s!=p]
    except OSError:continue
    if p.suffix.lower() in ('.lrf','.lrv') and any(s.suffix.lower() in ('.mov','.mp4') for s in others):continue
    if p.suffix.lower() in ('.mov','.mp4'):
     for q in others:
      if q.suffix.lower() in ('.lrf','.lrv'):
       try:
        alt=inventory.record(q)
        if alt and abs(time.time()-int(alt[2])/1e9)>6:companions.append(alt)
       except OSError:pass
   valid[str(p)]=(row,root,retry)
  if not valid:return
  # Probe out of process; a bad container must not take down the HTTP service.
  data=[x[0] for x in valid.values()]+companions
  r=subprocess.run([sys.executable,'-B','-E','-s',str(D/'admit.py'),'--batch'],input=json.dumps(data).encode(),capture_output=True,timeout=45+20*len(data))
  if r.returncode:raise RuntimeError('probe failed')
  result=json.loads(r.stdout)
  added,changed,bad=result['totals']
  with self.mutex,connect() as c:
   for p,(row,root,retry) in valid.items():
    stamp=row[2]+'/'+str(row[1])
    old=c.execute("select stamp,v,state from media where path=?",(p,)).fetchone()
    if old and old[2]=='trashed':continue
    if old and old[2]!='ready':old=None
    if old and p in self.signature and p not in self.modified and old[0]==stamp:
     self.recovered.add(old[1])
    if old or p in self.signature and changed:
     if old and old[0]!=stamp or not old:self.modified.add(p)
     self.signature[p]=stamp
    elif retry<2:self.offer(row,root,retry+1)
    else:
     self.signature[p]=stamp;self.state['unverified']+=1
  if added:
   self.state.update(added=self.state['added']+added,lastAdded=int(time.time()),reason='新视频入库')
   self.notify(True);self.next_hash.set()
 def compare(self):
  while True:
   self.next_hash.wait();time.sleep(6);self.next_hash.clear()
   for script in ('compare_media.py','overlap.py'):
    try:
     proc=subprocess.run([sys.executable,'-E','-s','-B',str(D/script)],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,cwd=str(D))
     if proc.returncode:self.state['errors']+=1
     else:self.reviewed()
    except OSError:self.state['errors']+=1
