from local_catalog import *
import output_sync,folder_rules,inventory,video_shelf
import os,threading,subprocess
sys.path.insert(0,str(D.parent/'镜寻'))
import core
from core import np
def track_arrivals():
 # Only new inserts have a known import date. Restores keep the first date.
 with connect() as c:
  c.executescript('''
   CREATE TABLE IF NOT EXISTS media_arrivals(v INTEGER PRIMARY KEY,added INTEGER NOT NULL);
   CREATE TRIGGER IF NOT EXISTS jx_arrival AFTER INSERT ON media BEGIN
    INSERT OR IGNORE INTO media_arrivals VALUES(NEW.v,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER));
   END;
  ''')
def music_hidden(c):
 row=c.execute("select val from control where k='musicHidden'").fetchone()
 return json.loads(row[0]) if row else []
def membership(c):
 removed={r[0] for r in c.execute("select v from media where state in ('trashed','missing','excluded','shelved')")}
 restored={int(k[8:]):int(val) for k,val in c.execute("select k,val from control where k glob 'restore:[0-9]*'")}
 removed.update(folder_rules.legacy())
 return removed,restored

def status(c):
 counters={r[0]:r[1] for r in c.execute("select state,count(*) from media where state not in ('trashed','missing','excluded','shelved') group by state")}
 count=c.execute("select count(*),count(distinct case when vec is not null then v end),sum(t=0) from frames where v not in (select v from media where state in ('trashed','missing','excluded','shelved'))").fetchone()
 return dict(counters,base=len(OLD)-len(folder_rules.legacy()),frames=count[0],analyzed=count[1],covers=count[2] or 0,**dict(c.execute("select k,val from control where k not in ('musicHidden','folderRules') and k not glob 'restore:*' and k not glob 'fp:*' and k not glob 'resource:*'")))
def media_row(r,choices):
 p=Path(r['path']);drive=p.drive or (p.parts[2] if p.parts[1]=='Volumes' else 'Macintosh HD')
 return [r['v'],p.name,p.parent.as_posix(),drive,r['size'],r['dur'],r['w'],r['h'],r['codec'],bool(r['proxy']),resource_kind(r['path'],choices.get(r['v'])),app_private(r['path']),r['added'] if 'added' in r.keys() and r['added'] else int((r['stamp'] or '0').split('/')[0])//1000000]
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
  choices=resource_choices(c)
  items=[media_row(r,choices) for r in c.execute("select * from media left join media_arrivals using(v) where v>? and state='ready' order by v",(v,))]
  # A formerly unreadable path can re-enter at an ID older than the tab's cursor.
  with ca.watch.mutex:recovered=set(ca.watch.recovered)
  for i in sorted(recovered|put_back):
   if i>v:continue
   row=c.execute("select * from media left join media_arrivals using(v) where v=? and state='ready'",(i,)).fetchone()
   if row:items.append(media_row(row,choices))
  # Return restored notes and original shot IDs even below both tab cursors.
  # New frame IDs still pass through the normal ordered, bounded page below.
  notes={};points=[]
  for i in sorted(put_back):
   row=c.execute('select * from descriptions where v=?',(i,)).fetchone()
   if row:notes[i]=dict(row)
   points.extend(tuple(r) for r in c.execute('select v,id,t from frames where v=? and id<=? order by t',(i,f)))
  points.extend(tuple(r) for r in c.execute("select v,id,t from frames where id>? and v not in (select v from media where state in ('trashed','missing','excluded','shelved')) order by id limit 3000",(f,)))
  shelf=video_shelf.listing(c)
  rules=folder_rules.info(c)
  hidden=music_hidden(c)
 result=dict(videoShelf=shelf,folderRules=rules,hiddenMusic=hidden,items=items,points=points,notes=notes,removed=sorted(removed),scan=ca.watch.status(),revision=rev)
 snapshot=output_sync.snapshot()
 if args.get('outputs')!=snapshot['outputRev']:result['outputs']=snapshot
 if sent!=rev:result['ai']=ca.public_state(removed)
 return result
def catalog():
 with connect() as c:
  c.execute('begin')
  choices=resource_choices(c)
  items=[]
  for r in c.execute("select * from media left join media_arrivals using(v) where state='ready' order by v"):
   items.append(media_row(r,choices))
  removed,restores=membership(c)
  notes={r['v']:dict(r) for r in c.execute('select * from descriptions') if r['v'] not in removed}
  marks=collections.defaultdict(list)
  for r in c.execute("select v,id,t from frames where t>0 and v not in (select v from media where state in ('trashed','missing','excluded','shelved')) order by v,t"):marks[r[0]].append([r[1],r[2]])
  import content_api
  latest=c.execute('select coalesce(max(id),1000000) from frames').fetchone()[0]
  return dict(videoShelf=video_shelf.listing(c),folderRules=folder_rules.info(c),hiddenLegacy=folder_rules.legacy(),hiddenMusic=music_hidden(c),scan=content_api.watch.status(),revision=content_api.revision((removed,restores)),latest=latest,ai=content_api.public_state(removed),items=items,notes=notes,points=marks,folders={k:str(Path(row[0]).parent) for k,row in OLD.items()},status=status(c))
def inject(raw):
 payload=catalog()
 payload['ll8Configured']=bool(os.environ.get('JX_LL8_DIR'))
 payload.update(output_sync.snapshot())
 data=json.dumps(payload,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').encode()
 return raw.replace(b'<script>const DATA=',b'<script>window.JXC='+data+b';const DATA=',1)
def playback(i):
 with connect() as c:row=c.execute("select * from media where v=? and state in ('ready','shelved')",(i,)).fetchone()
 if not row or safe(row['path'],row['stamp']):return row
 with connect() as c:other=c.execute('select val from control where k=?',('alias:'+str(i),)).fetchone()
 return pathinfo(int(other[0])) if other else row
def pathinfo(i):
 with connect() as c:r=c.execute("select * from media where v=? and state='ready'",(i,)).fetchone()
 return r
def write(h,i,route,url):
 if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
 n=int(h.headers.get('Content-Length','0'))
 if not 1<=n<=(512000 if route=='/music-hide' else 65536):return h.send({},code=400)
 data=json.loads(h.rfile.read(n))
 if not isinstance(data,dict):return h.send({},code=400)
 with connect() as c:
  c.execute('begin immediate')
  if route=='/music-hide':
   ids=data.get('ids',[]) if isinstance(data,dict) else []
   if not isinstance(ids,list) or not ids or any(type(v)!=int or not 0<v<2**53 for v in ids) or type(data.get('hide'))!=bool:return h.send({},code=400)
   old=set(music_hidden(c))
   new=old.union(ids) if data['hide'] else old.difference(ids)
   if new:c.execute("insert or replace into control(k,val) values('musicHidden',?)",(json.dumps(sorted(new)),))
   else:c.execute("delete from control where k='musicHidden'")
   c.commit()
   return h.send(dict(hiddenMusic=sorted(new),changed=sorted(new^old)))
  if route=='/resource-kind':
   choice=data.get('choice')
   if choice not in ('ordinary','project','auto') or i<=100000:return h.send({},code=400)
   row=c.execute("select path from media where v=? and state='ready'",(i,)).fetchone()
   if not row or app_private(row[0]):return h.send({},code=403)
   key='resource:'+str(i)
   prior=c.execute('select val from control where k=?',(key,)).fetchone()
   if choice=='auto':c.execute('delete from control where k=?',(key,))
   else:c.execute('insert or replace into control values(?,?)',(key,choice))
   c.commit()
   return h.send({'ok':True,'previous':prior[0] if prior else 'auto','kind':resource_kind(row[0],choice)})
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
  cur=c.execute("select id,v,t,vec from frames where vec is not null and v not in (select v from media where state in ('trashed','missing','excluded','shelved'))")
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
 import jxlock as fcntl
 while True:
  try:
   with open(D/'D05/index.lock','a') as lock:
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
   proc=subprocess.run([sys.executable,'-X','utf8','-s','-B',str(D/'index_worker.py')],cwd=str(D),stdin=subprocess.DEVNULL)
   if proc.returncode==0:
    with connect() as c:
     if dict(c.execute('select k,val from control')).get('phase')=='当前队列结束':
      while not wake.wait(45):
       if c.execute("select 1 from media m where state='ready' and not jx_private(m.path) and not exists(select 1 from frames where v=m.v) and not exists(select 1 from progress where v=m.v) limit 1").fetchone():break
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
  classification=resource_choices(c)
  restored=c.execute("select max(cast(val as integer)) from control where k glob 'restore:*'").fetchone()[0]
  hidden=tuple(music_hidden(c))
 return (folder_rules.hidden_old,inventory.rules,hidden,output_sync.snapshot()['outputRev'],classification,path.stat().st_mtime_ns,tuple(total),tuple(notes),restored)
def page():
 global _page
 path=D.parent/'镜寻2.0-交互Demo.html'
 with _page_lock:
  key=page_key(path)
  if not _page or key!=_page[0]:
   _page=(key,inject(path.read_bytes()))
  return _page[1]
