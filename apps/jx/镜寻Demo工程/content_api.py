"""Content links and manual review. No media file mutation."""
import subprocess,threading,functools
from content_ai import *
import auto_scan,library_api,overlap
from compare_media import review,atomic
proxies=json.loads((P/'proxies.json').read_text())
def membership():
 with connect() as c:return library_api.membership(c)

def export_graph(removed=None):
 if removed is None:removed,_=membership()
 with db() as c:
  # Collapse repeated detections, keep the frame with strongest evidence.
  seen={};status=[0,0,0]
  for v,faces,tags in c.execute('select v,sum(face),sum(tag) from seen group by v'):
   if v in removed:continue
   if tags:seen[v]=tags
   status[0]+=faces;status[1]+=tags;status[2]+=int(bool(faces))
  names=dict(c.execute('select * from names'))
  edits={(v,k,n):val for v,k,n,val in c.execute('select * from edits')}
  raw=collections.defaultdict(list);counts=collections.Counter()
  for v,k,n,t,f,score in c.execute("select v,k,name,t,fid,max(score) from tags group by v,k,name order by 6 desc"):
   if v in removed:continue
   key=(v,k);counts[key]+=1
   if counts[key]> (5 if k=='人物' else 3) and (v,k,n) not in edits:continue
   raw[v].append([k,n,t,500000+v if v>=100000 and not t else f,edits.get((v,k,n),'')])
  if removed:
   visible={t[1] for group in raw.values() for t in group if t[0]=='人物'}
   names={name:val for name,val in names.items() if name in visible}
 return dict(tags=raw,names=names,seen=seen,totals=status)
def edit(h,url):
 if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
 n=int(h.headers.get('Content-Length',0))
 if not 1<=n<4096:return h.send({},code=400)
 o=json.loads(h.rfile.read(n))
 if not isinstance(o,dict):return h.send({},code=400)
 if o.get('cmd')=='scan':return h.send(watch.scan())
 v,k,name,val=(o.get(t) for t in ['v','k','name','val'])
 if type(v)!=int or not all(isinstance(x,str) and len(x)<=64 for x in (k,name,val)):return h.send({},code=400)
 if v>=100000 and not library_api.pathinfo(v):return h.send({},code=404)
 with db() as c:
  if not c.execute("select 1 from tags where v=? and k=? and name=?",(v,k,name)).fetchone():return h.send({},code=404)
  if o.get('cmd')=='name' and k=='人物':
   c.execute('insert or replace into names values(?,?)',(name,val.strip()))
  elif val in ('yes','no',''):c.execute('insert or replace into edits values(?,?,?,?)',(v,k,name,val))
  else:return h.send({},code=400)
  c.commit()
 return h.send({'ok':True})
def links():
 # One nearest non-identical shot per video, with exact target frame and time.
 with sqlite3.connect((D/'sample.sqlite').as_uri()+'?immutable=1&mode=ro',uri=True) as c:
  rows=c.execute("select vid,id,t,vec from frames where id in (select min(id) from frames group by vid,cast(t/90 as int))").fetchall()
 with connect() as c:
  rows+=c.execute("select v,id,t,vec from frames where t=0 and vec is not null and v not in (select v from media where state='trashed')").fetchall()
 if not rows:return
 arr=np.stack([np.frombuffer(r[3],'<f4') for r in rows])
 best={}
 for i in range(0,len(rows),160):
  sims=arr[i:i+160]@arr.T
  for off,score in enumerate(sims):
   v,src,st,_=rows[i+off]
   for idx in np.argpartition(-score,min(len(score)-1,7))[:8]:
    w,f,t,_=rows[idx];s=float(score[idx])
    if v!=w and .87<=s<.99998 and s>best.get(v,[0,0,0,0])[3]:
     best[v]=[w,500000+w if not t and w>=100000 else f,t,round(s,5),src if v<100000 else 500000+v,st]
 atomic('links.json',best)
def public_state(removed=None):
 if removed is None:removed,_=membership()
 data=export_graph(removed)
 data['near']=json.loads((P/'links.json').read_text()) if (P/'links.json').exists() else {}
 if removed:
  data['near']={v:row for v,row in data['near'].items() if int(v) not in removed and row[0] not in removed}
 data['proxies']=[k for k in proxies if int(k) not in removed]
 return data
def revision(state=None):
 removed,restores=membership() if state is None else state
 hidden=hashlib.blake2b(str(sorted(removed)).encode(),digest_size=8).hexdigest()
 with db() as c:
  marks=c.execute('select coalesce(max(rowid),0) from tags').fetchone()[0]
  changes=[c.execute('select coalesce(max(rowid),0) from '+tbl).fetchone()[0] for tbl in ('names','edits','seen')]
 try:mt=(P/'links.json').stat().st_mtime_ns
 except OSError:mt=0
 return '-'.join(map(str,[marks,*changes,mt,hidden]))+'~'+str(max(restores.values(),default=0))
def audit():
 stamp=watch.status()['reviewed']
 result=review()
 result['reviewed']=stamp
 ids=result['times']
 result['pairs']={key:pair for key,pair in overlap.load().items() if all(int(v) in ids for v in key.split('-'))}
 return result
wake={k:threading.Event() for k in ('tag','face','links')}
def notify(added):
 library_api.wake.set()
 if not added:return
 def update():
  # New covers can finish while longer videos are still decoding.
  for delay in (4,12,28):
   time.sleep(delay)
   wake['face'].set();wake['tag'].set()
   if delay!=4:wake['links'].set()
 if not _notifying.locked():
  threading.Thread(target=notify_locked,args=(update,),daemon=True).start()
_notifying=threading.Lock()
def notify_locked(task):
 with _notifying:task()
watch=auto_scan.Watch(notify)
def loop(col,wait):
 while True:
  try:subprocess.run([sys.executable,'-E','-s','-B',str(D/('content_ai.py' if col!='links' else 'content_api.py')),col],cwd=str(D))
  except OSError:pass
  wake[col].wait(wait);wake[col].clear()
def launch():
 setup()
 watch.start()
 for col,delay in [('tag',42),('face',95),('links',420)]:
  threading.Thread(target=loop,args=(col,delay),daemon=True).start()
if __name__=='__main__':
 try:os.nice(14)
 except PermissionError:pass
 with connect() as c:paused=dict(c.execute('select * from control')).get('paused')=='1'
 if not paused:links()
