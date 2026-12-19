from local_catalog import *
import threading,subprocess
import core
from core import np
def membership(c):
 removed={r[0] for r in c.execute("select v from media where state='trashed'")}
 restored={int(k[8:]):int(val) for k,val in c.execute("select k,val from control where k glob 'restore:[0-9]*'")}
 return removed,restored

def status(c):
 counters={r[0]:r[1] for r in c.execute("select state,count(*) from media where state!='trashed' group by state")}
 count=c.execute("select count(*),count(distinct case when vec is not null then v end),sum(t=0) from frames where v not in (select v from media where state='trashed')").fetchone()
 return dict(counters,base=len(OLD),frames=count[0],analyzed=count[1],covers=count[2] or 0,**dict(c.execute("select k,val from control where k not glob 'restore:*' and k not glob 'fp:*'")))
def media_row(r):
 p=Path(r['path']);drive=p.parts[2] if p.parts[1]=='Volumes' else 'Macintosh HD'
 return [r['v'],p.name,str(p.parent),drive,r['size'],r['dur'],r['w'],r['h'],r['codec'],bool(r['proxy'])]
def delta(args):
 import content_api as ca
 v=max(100000,int(args.get('v','100000')))
 f=max(1000000,int(args.get('f','1000000')))
 with connect() as c:
  c.execute('begin')
  removed,restores=membership(c)
  rev=ca.revision((removed,restores))
  sent=args.get('rev','')
  last_restore=sent.rpartition('~')[2] if '~' in sent else ''
  since=int(last_restore) if last_restore.isascii() and last_restore.isdigit() and len(last_restore)<=20 else 0
  put_back={i for i,n in restores.items() if n>since and i not in removed}
  items=[media_row(r) for r in c.execute("select * from media where v>? and state='ready' order by v",(v,))]
  # A formerly unreadable path can re-enter at an ID older than the tab's cursor.
  with ca.watch.mutex:recovered=set(ca.watch.recovered)
  for i in sorted(recovered|put_back):
   if i>v:continue
   row=c.execute("select * from media where v=? and state='ready'",(i,)).fetchone()
   if row:items.append(media_row(row))
  # Return restored notes and original shot IDs even below both tab cursors.
  # New frame IDs still pass through the normal ordered, bounded page below.
  notes={};points=[]
  for i in sorted(put_back):
   row=c.execute('select * from descriptions where v=?',(i,)).fetchone()
   if row:notes[i]=dict(row)
   points.extend(tuple(r) for r in c.execute('select v,id,t from frames where v=? and id<=? order by t',(i,f)))
  points.extend(tuple(r) for r in c.execute("select v,id,t from frames where id>? and v not in (select v from media where state='trashed') order by id limit 3000",(f,)))
 result=dict(items=items,points=points,notes=notes,removed=sorted(removed),scan=ca.watch.status(),revision=rev)
 if sent!=rev:result['ai']=ca.public_state(removed)
 return result
def catalog():
 with connect() as c:
  c.execute('begin')
  items=[]
  for r in c.execute("select * from media where state='ready' order by case when path like '/Users/%' then 1 when path like '%/Camera/%' then 2 else 3 end,v"):
   items.append(media_row(r))
  removed,restores=membership(c)
  notes={r['v']:dict(r) for r in c.execute('select * from descriptions') if r['v'] not in removed}
  marks=collections.defaultdict(list)
  for r in c.execute("select v,id,t from frames where t>0 and v not in (select v from media where state='trashed') order by v,t"):marks[r[0]].append([r[1],r[2]])
  import content_api
  latest=c.execute('select coalesce(max(id),1000000) from frames').fetchone()[0]
  return dict(scan=content_api.watch.status(),revision=content_api.revision((removed,restores)),latest=latest,ai=content_api.public_state(removed),items=items,notes=notes,points=marks,folders={k:str(Path(row[0]).parent) for k,row in OLD.items()},status=status(c))
def inject(raw):
 data=json.dumps(catalog(),ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').encode()
 return raw.replace(b'<script>const DATA=',b'<script>window.JXC='+data+b';const DATA=',1)
def playback(i):
 row=pathinfo(i)
 if not row or safe(row['path'],row['stamp']):return row
 with connect() as c:other=c.execute('select val from control where k=?',('alias:'+str(i),)).fetchone()
 return pathinfo(int(other[0])) if other else row
def pathinfo(i):
 with connect() as c:r=c.execute("select * from media where v=? and state='ready'",(i,)).fetchone()
 return r
def write(h,i,route,url):
 if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
 n=int(h.headers.get('Content-Length','0'))
 if not 1<=n<=65536:return h.send({},code=400)
 data=json.loads(h.rfile.read(n))
 if not isinstance(data,dict):return h.send({},code=400)
 with connect() as c:
  c.execute('begin immediate')
  if route=='/index-control':
   if type(data.get('pause')) is not bool:return h.send({},code=400)
   c.execute("insert or replace into control values('paused',?)",('1' if data['pause'] else '0',));c.commit()
   return h.send(status(c))
  if str(i) not in OLD and not c.execute("select 1 from media where v=? and state='ready'",(i,)).fetchone():return h.send({},code=404)
  body=data.get('body')
  if not isinstance(body,str) or len(body)>5000 or '\0' in body:return h.send({},code=400)
  current=c.execute('select * from descriptions where v=?',(i,)).fetchone()
  rev=current['rev'] if current else 0
  if data.get('rev')!=rev:return h.send(dict(current) if current else {'body':'','rev':0},code=409)
  now=int(time.time())
  row=(i,body,rev+1,now)
  c.execute('insert into history values(?,?,?,?)',row)
  c.execute('insert or replace into descriptions values(?,?,?,?)',row)
  c.commit()
  return h.send(dict(v=i,body=body,rev=rev+1,updated=now))
def visible_frame(c,i,fields):
 where='id=?' if i>=1000000 else 'v=? and t=0'
 key=i if i>=1000000 else i-500000
 return c.execute(f"select {fields} from frames where {where} and exists(select 1 from media m where m.v=frames.v and m.state='ready')",(key,)).fetchone()

def thumb(i):
 with connect() as c:
  row=visible_frame(c,i,'jpg')
  if row:return row[0]
 if i<1000000:
  r=pathinfo(i-500000)
  if r and safe(r['path'],r['stamp']):
   from covers import cover
   with thumbnail_lock:
    v,j=cover(r)
    if j:
     with connect() as c:c.execute('insert or ignore into frames(v,t,jpg) values(?,0,?)',(v,j))
     return j
thumbnail_lock=threading.Semaphore(2)
def matching(vec,exclude=0):
 best=[]
 with connect() as c:
  cur=c.execute("select id,v,t,vec from frames where vec is not null and v not in (select v from media where state='trashed')")
  while rows:=cur.fetchmany(3000):
   a=np.frombuffer(b''.join(r[3] for r in rows),dtype='<f4').reshape(-1,512)
   scores=a@vec
   for n in np.argsort(-scores)[:80]:
    fid,v,t,_=rows[n]
    if v!=exclude:best.append((float(scores[n]),v,t,fid if t else 500000+v))
 out=[];counts=collections.Counter()
 for score,v,t,fid in sorted(best,reverse=True):
  if counts[v]>=2:continue
  counts[v]+=1
  out.append(dict(vid=v,t=t,id=fid,labels=[],score=score))
  if len(out)>=32:break
 return out
def extend(q,r,engine):
 if not q:return r
 vec=engine.model.text((q,))[0]
 more=matching(vec)
 r['items']=r['items'][:8]+more+r['items'][8:]
 r['extra']=len(more)
 return r
def local_vector(i,model):
 from PIL import Image
 with connect() as c:
  row=visible_frame(c,i,'v,vec')
 if row and row[1]:return row[0],np.frombuffer(row[1],dtype='<f4')
 j=thumb(i)
 if not j:raise ValueError('画面未就绪')
 return i-500000,model.images([Image.open(io.BytesIO(j)).convert('RGB')])[0]
wake=threading.Event()
def monitor():
 import fcntl
 while True:
  try:
   with open(D/'D05/index.lock','a') as lock:
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
   proc=subprocess.run([sys.executable,'-E','-s','-B',str(D/'index_worker.py')],cwd='/',stdin=subprocess.DEVNULL)
   if proc.returncode==0:
    with connect() as c:
     if dict(c.execute('select k,val from control')).get('phase')=='当前队列结束':
      while not wake.wait(45):
       if c.execute("select 1 from media m where state='ready' and not exists(select 1 from frames where v=m.v) and not exists(select 1 from progress where v=m.v) limit 1").fetchone():break
      wake.clear();continue
  except BlockingIOError:pass
  time.sleep(12)

# Keep only the current local page in memory. New frames and AI revisions arrive
# over /sync. A change of media membership or notes invalidates the whole page.
_page_lock=threading.Lock()
_page=None
def page_key(path):
 with connect() as c:
  c.execute('begin')
  total=c.execute("select count(*),max(v) from media where state='ready'").fetchone()
  notes=c.execute('select count(*),sum(rev) from descriptions').fetchone()
  restored=c.execute("select max(cast(val as integer)) from control where k glob 'restore:*'").fetchone()[0]
 return (path.stat().st_mtime_ns,tuple(total),tuple(notes),restored)
def page():
 global _page
 path=D.parent/'镜寻2.0-交互Demo.html'
 with _page_lock:
  key=page_key(path)
  if not _page or key!=_page[0]:
   _page=(key,inject(path.read_bytes()))
  return _page[1]
