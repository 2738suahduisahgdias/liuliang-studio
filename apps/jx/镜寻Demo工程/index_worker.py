"""Resumable low-priority shot indexing for the local catalog, no media writes."""
from local_catalog import *
import subprocess,shutil,select
sys.path.insert(0,str(D.parent/'镜寻'))
import core,jxlock as fcntl
from PIL import Image
from covers import cover

def pause(c):
 row=c.execute("select val from control where k='paused'").fetchone()
 return (row and row[0]=='1') or shutil.disk_usage(D).free<10*1024**3

def option(c,k,v):
 c.execute("insert into control values(?,?) on conflict(k) do update set val=excluded.val where val<>excluded.val",(k,str(v)));c.commit()

def prepare(c):
 c.executescript("""
 create table if not exists progress(v integer primary key,status text);
 create index if not exists pending_vec on frames(id) where vec is null;
 create index if not exists pending_cover_vec on frames(id) where t=0 and vec is null;
 create index if not exists first_frame on frames(id,v) where t=0 and jpg is not null;
 create index if not exists encoded_first on frames(id,v) where t=0 and vec is not null;
 create index if not exists sample_frame on frames(id,v) where t>0 and jpg is not null;
 create index if not exists encoded_sample on frames(id,v) where t>0 and vec is not null;
 create temp table if not exists deferred(v integer primary key,retry_at real);
 create index if not exists temp.deferred_time on deferred(retry_at);
 create temp table if not exists unreadable(id integer primary key);
 """)

def encode(c,model,rows):
 batch=[];ids=[]
 for i,jpg in rows:
  try:im=Image.open(io.BytesIO(jpg)).convert('RGB')
  except Exception:
   # Preserve the source row and keep a corrupt thumbnail from starving new work.
   c.execute("insert or ignore into unreadable values(?)",(i,))
   continue
  batch.append(im);ids.append(i)
 if ids:
  values=model.images(batch)
  c.executemany('update frames set vec=? where id=? and vec is null',[(v.astype('<f4').tobytes(),i) for v,i in zip(values,ids)])
 c.commit()

def actor(c,model,only,batches=None):
 while not pause(c):
  rows=c.execute('select id,jpg from frames where t=0 and vec is null and id not in (select id from unreadable) order by id desc limit 6').fetchall()
  if not rows:
   rows=c.execute('select id,jpg from frames where vec is null and id not in (select id from unreadable) order by id limit 6').fetchall()
  if not rows:return False
  encode(c,model,rows)
  if batches is not None:
   batches-=1
   if not batches:return True
 return False

class Paused(Exception):pass

def frame_bytes(pipe,tick):
 # The decoder may need a long time to reach the next sample. Service the
 # cover queue between chunks without opening a second decoder or CLIP model.
 size=320*180*3
 while True:
  buf=bytearray()
  while len(buf)<size:
   if tick:tick()
   if os.name!="nt" and not select.select([pipe],[],[],1)[0]:continue
   chunk=os.read(pipe.fileno(),size-len(buf))
   if not chunk:return
   buf.extend(chunk)
  yield bytes(buf)

def frames(r,tick=None):
 src=r['path']
 if not safe(src,r['stamp']):raise OSError('missing')
 if r['proxy'] and safe(r['proxy'],r['proxystamp']):
  n,d,w,h,codec,_=probe(r['proxy'])
  if n>=0 and codec=='h264' and abs(d-r['dur'])<.6:src=r['proxy']
 cmd=['ffmpeg','-nostdin','-v','error','-threads','2','-filter_threads','1','-protocol_whitelist','file','-i',src,'-map','0:V:0','-an','-sn','-vf','fps=1/12:start_time=0:round=up:eof_action=pass,scale=320:180:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=320:180:(ow-iw)/2:(oh-ih)/2','-pix_fmt','rgb24','-f','rawvideo','-']
 with subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,bufsize=0) as proc:
  try:
   t=0
   for b in frame_bytes(proc.stdout,tick):
    if t and t<r['dur']:
     im=Image.frombytes('RGB',(320,180),b);buf=io.BytesIO();im.save(buf,'JPEG',quality=75)
     yield t,buf.getvalue()
    t+=12
   if proc.wait() or not t or t+12<r['dur']:raise ValueError('decode')
  finally:
   if proc.poll() is None:proc.kill()

def defer(c,r):
 # Only session-local deferrals. Neither unplugging a volume nor a changed
 # stamp is evidence of a permanent decode failure.
 if c.execute('select 1 from deferred where v=?',(r['v'],)).fetchone():return
 retry_at=time.monotonic()+60
 parts=Path(r['path']).parts
 if len(parts)>3 and parts[:2]==('/','Volumes') and not os.path.isdir(Path(*parts[:3])):
  # A disconnected drive can contain thousands of queued videos. Avoid
  # touching every path on it, and never apply the delay to another volume.
  prefix=str(Path(*parts[:3]))+'/'
  c.execute('''insert or replace into deferred
               select v,? from media where state='ready'
               and substr(path,1,length(?))=?''',(retry_at,prefix,prefix))
 else:
  c.execute('insert or replace into deferred values(?,?)',(r['v'],retry_at))
 c.commit()

def first_frames(c,model,after=0):
 rows=c.execute("""select * from media m where state='ready' and v>? and not jx_private(m.path)
 and not exists(select 1 from frames where v=m.v and t=0)
 and not exists(select 1 from progress where v=m.v and status='cover_error')
 and not exists(select 1 from deferred where v=m.v) order by v desc limit 6""",(after,)).fetchall()
 for r in rows:
  if pause(c):return False
  try:_,j=cover(r)
  except Exception:j=None
  if j:c.execute('insert or ignore into frames(v,t,jpg) values(?,0,?)',(r['v'],j))
  elif not safe(r['path'],r['stamp']):defer(c,r)
  else:c.execute("insert or replace into progress values(?,'cover_error')",(r['v'],))
  c.commit()
 if rows:actor(c,model,False,1)
 return bool(rows)

class Priority:
 def __init__(self,c,model):
  self.c,self.model=c,model
  self.next_check=0
  self.watermark=self.latest()
 def latest(self):
  return self.c.execute("select coalesce(max(v),0) from media where state='ready'").fetchone()[0]
 def tick(self):
  now=time.monotonic()
  if now<self.next_check:return
  self.next_check=now+1.5
  c=self.c
  if pause(c):raise Paused
  if c.execute("select 1 from deferred where retry_at<=? limit 1",(now,)).fetchone():
   c.execute("delete from deferred where retry_at<=?",(now,));c.commit()
   self.watermark=0
  latest=self.latest()
  if latest>self.watermark:
   # Retain the old watermark until even a multi-file arrival has drained.
   if first_frames(c,self.model,self.watermark):return
   self.watermark=latest
  # Opening a new thumbnail can create its first frame before this worker.
  if c.execute("select 1 from frames where t=0 and vec is null and id not in (select id from unreadable) limit 1").fetchone():
   actor(c,self.model,False,1)

def worker(only=False):
 try:getattr(os,'nice',lambda n:None)(12)
 except PermissionError:pass
 lock=open(D/'D05/index.lock','a')
 try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:return
 init()
 with connect() as c:
  prepare(c)
  while pause(c):
   if only:return
   option(c,'phase','已暂停');time.sleep(5)
  model=core.CLIP()
  if only:
   option(c,'phase','首帧识别');actor(c,model,True);return
  priority=Priority(c,model)
  while True:
   if pause(c):option(c,'phase','已暂停');time.sleep(5);continue
   priority.watermark=priority.latest()
   try:priority.tick()
   except Paused:continue
   if first_frames(c,model):
    option(c,'phase','生成封面与识别首帧')
    continue
   if actor(c,model,False,2):continue
   if pause(c):continue
   rows=c.execute("""select * from media m where state='ready' and dur>12 and not jx_private(m.path)
    and not exists(select 1 from progress where v=m.v)
    and not exists(select 1 from deferred where v=m.v) order by dur limit 10""").fetchall()
   if not rows:
    if c.execute("select 1 from deferred limit 1").fetchone():
     option(c,'phase','等待原片可用');time.sleep(4);continue
    option(c,'phase','当前队列结束');return
   option(c,'phase','每 12 秒抽帧')
   for r in rows:
    if pause(c):break
    try:
     priority.tick()
     for t,j in frames(r,priority.tick):
      if pause(c):raise Paused
      c.execute('insert or ignore into frames(v,t,jpg) values(?,?,?)',(r['v'],t,j));c.commit()
      if t%72==0:actor(c,model,False,1)
     if pause(c):break
     actor(c,model,False,2)
     result='done'
    except Paused:break
    except (OSError,ValueError,subprocess.SubprocessError):
     result='decode_error'
    if pause(c):break
    if not safe(r['path'],r['stamp']):
     defer(c,r);continue
    c.execute('insert or replace into progress values(?,?)',(r['v'],result));c.commit()
if __name__=='__main__':worker('--first' in sys.argv)
