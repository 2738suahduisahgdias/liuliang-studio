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
  seen={};status=[0,0,0];face_ids=[]
  for v,faces,tags in c.execute('select v,sum(face),sum(tag) from seen group by v'):
   if v in removed:continue
   if faces:face_ids.append(v)
   if tags:seen[v]=tags
   status[0]+=faces;status[1]+=tags;status[2]+=int(bool(faces))
  names=cluster_names(c)
  edits={(v,k,n):val for v,k,n,val in c.execute('select * from edits')}
  raw=collections.defaultdict(list);counts=collections.Counter()
  for v,k,n,t,f,score in c.execute("select v,k,name,t,fid,max(score) from tags group by v,k,name order by 6 desc"):
   if v in removed:continue
   key=(v,k);counts[key]+=1
   if counts[key]> (5 if k=='人物' else 3) and (v,k,n) not in edits and not names.get(n):continue
   raw[v].append([k,n,t,500000+v if v>=100000 and not t else f,edits.get((v,k,n),'')])
  if removed:
   visible={t[1] for group in raw.values() for t in group if t[0]=='人物'}
   names={name:val for name,val in names.items() if name in visible}
 return dict(tags=raw,names=names,seen=seen,totals=status,face_ids=face_ids)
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
   c.execute('delete from cluster_confirmed where g=?',(int(name[3:]),))
   regroup(c)
  elif val in ('yes','no',''):c.execute('insert or replace into edits values(?,?,?,?)',(v,k,name,val))
  else:return h.send({},code=400)
  c.commit()
 return h.send({'ok':True})
def links():
 # One nearest non-identical shot per video, with exact target frame and time.
 with sqlite3.connect((D/'sample.sqlite').as_uri()+'?immutable=1&mode=ro',uri=True) as c:
  rows=c.execute("select vid,id,t,vec from frames where id in (select min(id) from frames group by vid,cast(t/90 as int))").fetchall()
 with connect() as c:
  rows+=c.execute("select v,id,t,vec from frames where t=0 and vec is not null and v not in (select v from media where state in ('trashed','missing','excluded','shelved'))").fetchall()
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
 with db() as cc:
  data['clusterRev']=cluster_revision(cc)
  data['anonymous']={'人物 %03d'%g:'人物 %03d'%a for g,a,m in anon_rows(cc) if m!='review'}
 with teaching_db() as tc:data['examples']=[r for r in teach_public(tc) if r['v'] not in removed]
 with teaching_db() as tc:data['identity']=identity_feed(tc,removed)
 data['near']=json.loads((P/'links.json').read_text()) if (P/'links.json').exists() else {}
 if removed:
  data['near']={v:row for v,row in data['near'].items() if int(v) not in removed and row[0] not in removed}
 data['proxies']=[k for k in proxies if int(k) not in removed]
 return data
def revision(state=None):
 removed,restores=membership() if state is None else state
 hidden=hashlib.blake2b(str(sorted(removed)).encode(),digest_size=8).hexdigest()
 with db() as c:
  changes_rev=cluster_revision(c)
  marks=c.execute('select coalesce(max(rowid),0) from tags').fetchone()[0]
  changes=[c.execute('select coalesce(max(rowid),0) from '+tbl).fetchone()[0] for tbl in ('names','edits','seen')]
 with db() as cc:changes.append(cc.execute('select max(rowid) from portraits').fetchone()[0])
 with teaching_db() as tc:changes.extend(tc.execute('select count(*),max(id) from examples').fetchone())
 with teaching_db() as tc:changes.append(str(person_status(tc).get('ran',0))+str(person_status(tc).get('error','')))
 try:mt=(P/'links.json').stat().st_mtime_ns
 except OSError:mt=0
 return '-'.join(map(str,[marks,*changes,mt,hidden,changes_rev]))+'~'+str(max(restores.values(),default=0))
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
  try:subprocess.run([sys.executable,'-X','utf8','-s','-B',str(D/('content_ai.py' if col!='links' else 'content_api.py')),col],cwd=str(D))
  except OSError:pass
  wake[col].wait(wait);wake[col].clear()
def launch():
 setup()
 watch.start()
 threading.Thread(target=identity_loop,daemon=True).start()
 for col,delay in [('tag',42),('face',95),('links',420)]:
  threading.Thread(target=loop,args=(col,delay),daemon=True).start()
if __name__=='__main__':
 try:getattr(os,'nice',lambda n:None)(14)
 except PermissionError:pass
 with connect() as c:paused=dict(c.execute('select * from control')).get('paused')=='1'
 if not paused:links()

# Frame teaching. Only selected regions and user decisions stay in this library.
import base64,math
_teachlock=threading.Lock()
_detector=None
def teaching_db():
 c=db()
 c.row_factory=sqlite3.Row
 c.execute("""create table if not exists examples(
 id integer primary key autoincrement,v int,t real,fid int,k text,label text,traits text,
 box text,jpg blob,answer int,unique(v,t,k,label))""")
 return c

def teach_public(c):
 return [dict(r) for r in c.execute('select id,v,t,fid,k,label,traits,box,answer from examples order by id desc')]

def teach_query(c,row,engine,ro):
 global _detector
 k,label=row['k'],row['label']
 samples=list(c.execute('select * from examples where k=? and label=? order by id desc',(k,label)))
 skip={(s['v'],round(s['t'],2)) for s in samples}
 with connect() as cat:
  choices=resource_choices(cat)
  valid={v for v,path in cat.execute("select v,path from media where state='ready'") if not resource_kind(path,choices.get(v))}
 valid.update(map(int,OLD))
 images=[];groups=set()
 for s in [row]+[s for s in samples if s['id']!=row['id']]:
  if not s['answer'] or s['v'] not in valid:continue
  if s['jpg'] and len(images)<5:
   images.append(Image.open(io.BytesIO(s['jpg'])).convert('RGB'))
  elif not s['jpg'] and k=='人物':
   faces=list(c.execute("select name from tags where v=? and abs(t-?)<0.01 and k='人物'",(s['v'],s['t'])))
   if len(faces)==1:groups.add(faces[0][0])
 results=[]
 if k=='人物' and images:
  if not _detector:_detector=People(c)
  people=list(c.execute('select g,vec from people'))
  if people:
   mat=np.stack([np.frombuffer(x[1],'<f4') for x in people])
   for image in images:
    faces=_detector.describe(image)
    if len(faces)!=1:continue
    scores=mat@faces[0][0]
    for i in np.argsort(-scores)[:6]:
     if scores[i]>.48:groups.add('人物 %03d'%people[i][0])
 for group in sorted(groups):
  for v,t,f in c.execute("select v,t,fid from tags where k='人物' and name=? order by score desc",(group,)):
   results.append((v,t,500000+v if v>=100000 and not t else f,'相似面孔'))
 if images:
  e=engine()
  vectors=list(e.model.images(images))
  if k!='人物':
   for s in [s for s in samples if s['answer'] and not s['jpg'] and s['v'] in valid and s['fid']>=500000][:4]:
    try:vectors.append(library_api.local_vector(s['fid'],e.model)[1]*.35)
    except (ValueError,KeyError,IndexError):pass
  vec=np.mean(vectors,axis=0)
  vec/=max(1e-8,np.linalg.norm(vec))
  results.extend((r['vid'],r['t'],r['id'],'画面相似') for r in library_api.matching(vec))
  with ro() as old:idx,arr=e.vectors(old)
  for i in np.argsort(-(arr@vec))[:60]:
   f,v,t=map(int,idx[i]);results.append((v,t,f,'画面相似'))
 out=[];seen=set()
 for v,t,f,why in results:
  if v not in valid or v==row['v'] or v in seen or (v,round(t,2)) in skip:continue
  seen.add(v);out.append(dict(v=v,t=t,fid=f,why=why))
  if len(out)>=18:break
 return out

def teach(h,url,engine,ro):
 if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
 try:
  n=int(h.headers.get('Content-Length',0))
  if not 0<n<=1500000:raise ValueError()
  o=json.loads(h.rfile.read(n))
  if not isinstance(o,dict):raise ValueError()
  cmd=o.get('cmd')
  with teaching_db() as c:
   if cmd=='identity':
    identity_vote(c,o)
    return h.send(dict(rows=teach_public(c)))
   if cmd=='list':return h.send(dict(rows=teach_public(c)))
   if cmd in ('query','remove','vote'):
    r=c.execute('select * from examples where id=?',(int(o['id']),)).fetchone()
    if not r:raise ValueError()
    if cmd=='query':
     with _teachlock:items=teach_query(c,r,engine,ro)
     return h.send(dict(items=items))
    if cmd=='remove':c.execute('delete from examples where id=?',(r['id'],))
   if cmd in ('save','vote'):
    v,t,f=int(o['v']),round(float(o['t']),3),int(o['fid'])
    if not math.isfinite(t) or t<0 or f<=0:raise ValueError()
    if v>=100000:
     a=library_api.pathinfo(v)
     with connect() as cat:choice=resource_choices(cat).get(v)
     if not a or t>a['dur']+1 or resource_kind(a['path'],choice):raise ValueError()
    elif str(v) not in OLD:raise ValueError()
    if cmd=='save':
     k,label,traits,box=o['k'],o['label'].strip(),o['traits'].strip(),o['box']
     if k not in ('人物','画面') or not 1<=len(label)<=48 or len(traits)>120:raise ValueError()
     if len(box)!=4 or not all(isinstance(z,(int,float)) and 0<=z<=1 for z in box) or min(box[2:])<=0 or max(box[0]+box[2],box[1]+box[3])>1.00001:raise ValueError()
     jpg=base64.b64decode(o['jpg'],validate=True)
     im=Image.open(io.BytesIO(jpg))
     if im.format!='JPEG' or max(im.size)>960:raise ValueError()
     im.verify();answer=1
    else:
     k,label,traits,box,jpg,answer=r['k'],r['label'],'',[],None,int(o['answer'])
     if answer not in (0,1):raise ValueError()
     if c.execute('select 1 from examples where v=? and t=? and k=? and label=? and jpg is not null',(v,t,k,label)).fetchone():raise ValueError()
    if k=='人物':
     face_tables(c)
     c.execute('delete from identity_hits where v=? and label=?',(v,label))
    key=c.execute('insert or replace into examples(v,t,fid,k,label,traits,box,jpg,answer) values(?,?,?,?,?,?,?,?,?)',(v,t,f,k,label,traits,json.dumps(box),jpg,answer)).lastrowid
   elif cmd=='remove':key=None
   else:raise ValueError()
   c.commit()
   return h.send(dict(rows=teach_public(c),id=key))
 except (ValueError,KeyError,TypeError,OSError,OverflowError):return h.send({},code=400)
 except Exception:return h.send({},code=503)

# Local recognition against user examples. Automatic decisions never become training samples.
import datetime
def face_tables(c):
 c.execute("create table if not exists face_vectors(fid int,g int,vec blob,primary key(fid,g))")
 c.execute("create table if not exists identity_hits(v int,label text,t real,fid int,score real,mode text,primary key(v,label))")
 c.execute("create table if not exists identity_status(id integer primary key,stamp text,day text,ran int,usable int,unclear int,error text)")

def person_status(c):
 face_tables(c)
 s=c.execute('select * from identity_status where id=1').fetchone()
 return dict(s) if s else {}

def identity_feed(c,removed):
 s=person_status(c)
 cluster_schema(c)
 # A group has one review surface even when many frames contain the face.
 covered={(v,label) for v,label in c.execute('''select t.v,m.label from tags t join cluster_matches m
  on t.name=printf('人物 %03d',m.g) where t.k='人物'
  union select t.v,n.val from tags t join names n on n.name=t.name where t.k='人物' and length(n.val)>0''')}
 return dict(status=s,items=[dict(r) for r in c.execute("select * from identity_hits order by mode desc,score desc") if r['v'] not in removed and (r['v'],r['label']) not in covered])

def identity_stamp(c):
 return str([tuple(c.execute(q).fetchone()) for q in [
 "select count(*),max(id) from examples where k='人物'",
 "select max(rowid) from tags where k='人物'",
 "select count(*),max(rowid) from names",
 "select count(*),max(rowid) from edits"]])

def face_day(now):
 return (now-datetime.timedelta(hours=3)).date().isoformat()

def identify(now=None):
 global _detector
 now=now or datetime.datetime.now()
 with connect() as cat:
  if cat.execute("select 1 from control where k='paused' and val='1'").fetchone():return
  choices=resource_choices(cat)
  valid={v for v,p in cat.execute("select v,path from media where state='ready'") if not resource_kind(p,choices.get(v))}
  valid.update(map(int,OLD))
  valid.difference_update(library_api.membership(cat)[0])
 with teaching_db() as c:
  cluster_schema(c)
  state=person_status(c)
  day=face_day(now)
  version=identity_stamp(c)
  stamp=version+hashlib.sha256(str(sorted(valid)).encode()).hexdigest()
  if state.get('day')==day and state.get('stamp')==stamp and not state.get('error'):return
  known=collections.defaultdict(list);blocked=set();unclear=0
  groups={'人物 %03d'%g:np.frombuffer(vec,'<f4') for g,vec in c.execute('select g,vec from people')}
  for name,label in c.execute("select name,val from names where val<>''"):
   if name in groups:known[label].append(groups[name])
  for r in c.execute("select * from examples where k='人物'"):
   v,label=r['v'],r['label']
   if v not in valid:continue
   blocked.add((v,label))
   if not r['answer']:continue
   if r['jpg']:
    with _teachlock:
     if not _detector:_detector=People(c)
     hits=_detector.describe(Image.open(io.BytesIO(r['jpg'])).convert('RGB'))
    if len(hits)==1:known[label].append(hits[0][0])
    else:unclear+=1
   else:
    hits=list(c.execute("select name from tags where v=? and k='人物' and abs(t-?)<.01",(v,r['t'])))
    if len(hits)==1 and hits[0][0] in groups:known[label].append(groups[hits[0][0]])
    else:unclear+=1
  excluded=set(map(tuple,c.execute('select g,label from cluster_exclusions')))
  manual=dict(c.execute("select name,val from names where val<>''"))
  anon_schema(c)
  for left,right in c.execute('select a,b from face_apart'):
   for a,b in ((left,right),(right,left)):
    if manual.get('人物 %03d'%a):excluded.add((b,manual['人物 %03d'%a]))
  best={}
  if known:
   rejected={(v,n) for v,n in c.execute("select v,name from edits where k='人物' and val='no'")}
   labels=list(known)
   matrix=np.stack([vec for label in labels for vec in known[label]])
   offsets=np.cumsum([0]+[len(known[k]) for k in labels[:-1]])
   cur=c.execute("""select t.v,t.t,t.fid,t.name,f.vec from tags t left join face_vectors f
    on f.fid=t.fid and f.g=cast(substr(t.name,4) as int) where t.k='人物'""")
   while rows:=cur.fetchmany(512):
    rows=[r for r in rows if r[0] in valid and (r[0],r[3]) not in rejected and r[3] in groups]
    if not rows:continue
    vecs=np.stack([np.frombuffer(r[4],'<f4') if r[4] else groups[r[3]] for r in rows])
    scores=np.maximum.reduceat(vecs@matrix.T,offsets,axis=1)
    for (v,t,fid,name,raw),values in zip(rows,scores):
     i=int(values.argmax());score=float(values[i]);label=labels[i]
     if score<.45 or (v,label) in blocked or name in manual or (int(name[3:]),label) in excluded:continue
     gap=score-float(np.partition(values,-2)[-2]) if len(values)>1 else 1
     mode='auto' if raw and score>=.68 and gap>=.12 else 'review'
     rank=(mode=='auto',score)
     if (v,label) not in best or best[v,label][0]<rank:
      best[v,label]=(rank,(v,label,t,500000+v if v>=100000 and not t else fid,score,mode))
  c.execute('begin immediate')
  if identity_stamp(c)!=version:return
  regroup(c,valid)
  c.execute('delete from identity_hits')
  c.executemany('insert into identity_hits values(?,?,?,?,?,?)',[x[1] for x in best.values()])
  c.execute("insert or replace into identity_status values(1,?,?,?,?,?,'')",(stamp,day,int(time.time()),len(known),unclear))
  c.commit()
  return len(best)

def identity_loop():
 while True:
  try:identify()
  except Exception as e:
   try:
    with teaching_db() as c:
     face_tables(c)
     c.execute("insert into identity_status values(1,'','',0,0,0,?) on conflict(id) do update set error=excluded.error",(type(e).__name__,))
   except sqlite3.Error:pass
  # Reconcile new samples every five minutes and wake for local 03:00.
  now=datetime.datetime.now()
  due=now.replace(hour=3,minute=0,second=0,microsecond=0)
  time.sleep(min(300,max(1,(due-now).total_seconds())) if now<due else 300)

def identity_vote(c,o):
 v,label,fid,answer=int(o['v']),o['label'],int(o['fid']),int(o['answer'])
 c.execute('begin immediate')
 r=c.execute('select * from identity_hits where v=? and label=? and fid=?',(v,label,fid)).fetchone()
 if not r or answer not in (0,1):raise ValueError()
 if c.execute("select 1 from examples where v=? and label=? and k='人物'",(v,label)).fetchone():raise ValueError()
 c.execute("insert into examples(v,t,fid,k,label,traits,box,jpg,answer) values(?,?,?,'人物',?,'','[]',null,?)",(v,r['t'],fid,label,answer))
 c.execute('delete from identity_hits where v=? and label=?',(v,label))
 c.commit()

def portrait_api(h,url,i,args):
 if h.command=='GET' and i:
  with db() as c:
   r=c.execute('select jpg from portraits where fid=? and g=?',(i,int(args.get('g',0)))).fetchone()
  return h.send(r[0],'image/jpeg') if r else h.send({},code=404)
 if h.command=='POST':
  if h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
  n=int(h.headers.get('Content-Length',0))
  if not 0<n<32000:return h.send({},code=400)
  o=json.loads(h.rfile.read(n))
  ids=o.get('groups',[]);label=o.get('label','')
  if not isinstance(ids,list) or not ids or not all(type(g)==int and g>0 for g in ids) or not isinstance(label,str) or len(label)>48:return h.send({},code=400)
  with db() as c:
   c.execute('begin immediate')
   cluster_schema(c)
   anon_schema(c)
   if o.get('cmd') in ('anonAccept','anonReject','anonRemove'):
    if o.get('rev')!=cluster_revision(c):return h.send({},code=409)
    pairs=o.get('pairs',[])
    if not isinstance(pairs,list) or not all(isinstance(x,list) and len(x)==2 and all(type(j)==int for j in x) for x in pairs) or sorted(x[0] for x in pairs)!=sorted(ids):return h.send({},code=400)
    sets=collections.defaultdict(set)
    for g,a in pairs:sets[a].add(g)
    for a,chosen in sets.items():
     if not anon_decide(c,dict(cmd=o['cmd'],anchor=a,rev=cluster_revision(c)),chosen):
      c.rollback()
      return h.send({},code=422)
    c.commit()
    return h.send({'ok':True})
   if o.get('cmd') in ('accept','reject','detach'):
    if not decide_clusters(c,set(ids),label,o['cmd'],o.get('rev')):return h.send({},code=409)
   elif o.get('cmd')=='name':
    previous=o.get('previous','')
    if o.get('rev') is not None and o['rev']!=cluster_revision(c):return h.send({},code=409)
    effective=cluster_names(c)
    for g in set(ids):
     name='人物 %03d'%g
     if not c.execute('select 1 from portraits where g=? limit 1',(g,)).fetchone():return h.send({},code=409)
     if effective.get(name,'')!=previous:return h.send({},code=409)
    if previous and previous!=label.strip():
     c.execute("insert or ignore into cluster_exclusions select g,? from cluster_exclusions where label=?",(label.strip(),previous))
    for g in set(ids):
     name='人物 %03d'%g
     if c.execute("select 1 from face_links where g=? and mode!='review'",(g,)).fetchone() and label.strip():
      c.execute('insert or replace into cluster_confirmed values(?,?)',(g,label.strip()))
     if c.execute("select 1 from cluster_matches where g=? and mode='auto'",(g,)).fetchone():continue
     c.execute('delete from cluster_exclusions where g=? and label=?',(g,label.strip()))
     if not label.strip():c.execute('delete from cluster_confirmed where g=?',(g,))
     else:c.execute('update cluster_confirmed set label=? where g=?',(label.strip(),g))
     c.execute('insert or replace into names values(?,?)',(name,label.strip()))
   elif o.get('cmd')=='split':
    g=ids[0];fid=o.get('fid')
    if type(fid)!=int:return h.send({},code=400)
    src=c.execute("select vec from face_vectors where fid=? and g=?",(fid,g)).fetchone()
    if not src:return h.send({},code=409)
    new=c.execute('insert into people(vec) values(?)',src).lastrowid
    root=next((a for k,a,m in anon_rows(c) if k==g and m!='review'),g)
    for k in {root,g}|{k for k,a,m in anon_rows(c) if a==root and m!='review'}:
     c.execute('insert or ignore into face_apart values(?,?)',(min(k,new),max(k,new)))
    old=cluster_names(c).get('人物 %03d'%g)
    if old:c.execute('insert or ignore into cluster_exclusions values(?,?)',(new,old))
    for table in ['portraits','face_vectors']:
     c.execute('update '+table+' set g=? where fid=? and g=?',(new,fid,g))
    c.execute("update tags set name=? where k='人物' and fid=? and name=?",('人物 %03d'%new,fid,'人物 %03d'%g))
    other=c.execute('select vec from face_vectors where g=? order by fid limit 1',(g,)).fetchone()
    if other:c.execute('update people set vec=? where g=?',(other[0],g))
   else:return h.send({},code=400)
   regroup(c)
   c.execute("delete from identity_hits where label=? or label=?",(o.get('previous',''),label))
   c.commit()
  return h.send({'ok':True})
 if h.command!='GET':return h.send({},code=405)
 with connect() as cat:
  choices=resource_choices(cat)
  valid={v for v,p in cat.execute("select v,path from media where state='ready'") if not resource_kind(p,choices.get(v))}
  valid.update(map(int,OLD));valid.difference_update(library_api.membership(cat)[0])
 with db() as c:
  c.execute('begin')
  names=cluster_names(c)
  rev=cluster_revision(c)
  anonymous=anon_rows(c)
  matches=list(c.execute('select g,label,mode from cluster_matches order by score desc'))
  matches.extend(c.execute("select g,label,'confirmed' from cluster_confirmed"))
  checked=sum(1 for v, in c.execute('select distinct v from seen where face=1') if v in valid)
  rows=[(g,f,v,t,round(q,2)) for g,f,v,t,q in c.execute("""select p.g,p.fid,t.v,t.t,p.quality from portraits p
   join tags t on p.fid=t.fid and t.k='人物' and t.name=printf('人物 %03d',p.g)
   where not exists(select 1 from edits e where e.v=t.v and e.k=t.k and e.name=t.name and e.val='no') order by p.quality desc""") if v in valid]
 return h.send(dict(items=rows,names=names,anonymous=anonymous,matches=matches,rev=rev,checked=checked,total=len(valid)))

def cluster_schema(c):
 c.execute('create table if not exists cluster_matches(g integer primary key,label text,mode text,score real)')
 c.execute('create table if not exists cluster_exclusions(g integer,label text,primary key(g,label))')
 c.execute('create table if not exists cluster_state(id integer primary key,revision integer)')
 c.execute('create table if not exists cluster_confirmed(g integer primary key,label text)')

def cluster_revision(c):
 cluster_schema(c)
 return c.execute('select coalesce(max(revision),0) from cluster_state').fetchone()[0]

def cluster_names(c):
 cluster_schema(c)
 names={'人物 %03d'%g:label for g,label in c.execute("select g,label from cluster_matches where mode='auto'")}
 names.update(dict(c.execute("select name,val from names where val<>''")))
 return names

def cluster_valid():
 with connect() as cat:
  choices=resource_choices(cat)
  valid={v for v,p in cat.execute("select v,path from media where state='ready'") if not resource_kind(p,choices.get(v))}
  valid.update(map(int,OLD));valid.difference_update(library_api.membership(cat)[0])
 return valid

def regroup(c,valid=None):
 cluster_schema(c)
 if valid is None:valid=cluster_valid()
 anon_schema(c)
 manual={int(n[3:]):label for n,label in c.execute("select name,val from names where val<>''") if n.startswith('人物 ') and n[3:].isdigit()}
 excluded=set(map(tuple,c.execute('select g,label from cluster_exclusions')))
 for left,right in c.execute('select a,b from face_apart'):
  if left in manual:excluded.add((right,manual[left]))
  if right in manual:excluded.add((left,manual[right]))
 blocked=set(map(tuple,c.execute("select v,label from examples where k='人物' and answer=0")))
 faces=collections.defaultdict(list);frames=collections.defaultdict(set);videos=collections.defaultdict(set)
 if manual:
  for g,f,v,vec in c.execute("""select p.g,p.fid,t.v,p.vec from face_vectors p join tags t on t.fid=p.fid and t.k='人物' and t.name=printf('人物 %03d',p.g)
     where not exists(select 1 from edits e where e.v=t.v and e.k=t.k and e.name=t.name and e.val='no')"""):
   if v not in valid:continue
   faces[g].append(np.frombuffer(vec,'<f4'));frames[g].add(f);videos[g].add(v)
 seeds=collections.defaultdict(list);source=collections.defaultdict(set)
 for g,label in manual.items():
  if g in faces:
   seeds[label].extend(faces[g]);source[label].update(frames[g])
 result=[]
 if seeds:
  targets=[g for g in faces if g not in manual]
  if targets:
   matrix=np.vstack([faces[g] for g in targets])
   starts=np.cumsum([0]+[len(faces[g]) for g in targets])
   scores=collections.defaultdict(list)
   for label,refs in seeds.items():
    # Compare each target frame with verified samples, never with automatic neighbours.
    ref=np.stack(refs)
    best=np.full(len(matrix),-1.,dtype=np.float32)
    second=best.copy()
    for j in range(0,len(ref),256):
     d=matrix@ref[j:j+256].T
     top=np.partition(np.column_stack((best,second,d)),-2,axis=1)[:,-2:]
     best=top[:,1];second=top[:,0]
    for i,g in enumerate(targets):
     if (g,label) in excluded or frames[g]&source[label] or any((v,label) in blocked for v in videos[g]):continue
     sl=slice(starts[i],starts[i+1]);s=best[sl];peak=float(s.max())
     if peak<.44:continue
     median=float(np.median(s))
     strong=peak>=.68 and median>=.55 and s.min()>=.42 and (sum(s>=.62)>=2 or second[sl].max()>=.63 or peak>=.82)
     scores[g].append((.6*peak+.4*median,label,strong))
   occupied={label:set(f) for label,f in source.items()}
   for g,values in sorted(scores.items(),key=lambda item:max(item[1])[0],reverse=True):
    values.sort(reverse=True);score,label,strong=values[0]
    if strong and (len(values)==1 or score-values[1][0]>=.10) and not frames[g]&occupied[label]:
     mode='auto';occupied[label].update(frames[g])
    else:mode='review'
    result.append((g,label,mode,score))
 c.execute('delete from cluster_matches')
 c.executemany('insert into cluster_matches values(?,?,?,?)',result)
 anon_group(c,valid)
 c.execute('insert into cluster_state values(1,1) on conflict(id) do update set revision=revision+1')

def decide_clusters(c,ids,label,cmd,rev):
 if not label or rev!=cluster_revision(c):return False
 matches={g:m for g,m in c.execute('select g,mode from cluster_matches where label=?',(label,))}
 confirmed={g for g, in c.execute('select g from cluster_confirmed where label=?',(label,))}
 names=cluster_names(c)
 for g in ids:
  if cmd=='detach':
   if names.get('人物 %03d'%g)!=label or not (matches.get(g)=='auto' or g in confirmed):return False
  elif matches.get(g)!='review' or names.get('人物 %03d'%g):return False
 for g in ids:
  name='人物 %03d'%g
  if cmd=='accept':
   c.execute('insert or replace into names values(?,?)',(name,label))
   c.execute('insert or replace into cluster_confirmed values(?,?)',(g,label))
  else:
   if cmd=='detach':
    c.execute('delete from names where name=? and val=?',(name,label))
    c.execute('delete from cluster_confirmed where g=?',(g,))
   c.execute('insert or ignore into cluster_exclusions values(?,?)',(g,label))
 return True

def anon_schema(c):
 c.execute('create table if not exists face_links(g integer primary key,anchor integer,mode text,score real)')
 c.execute('create table if not exists face_apart(a integer,b integer,primary key(a,b))')

def anon_rows(c):
 anon_schema(c)
 return [(g,a,m) for g,a,m in c.execute('select g,anchor,mode from face_links order by score desc')]

def anon_group(c,valid):
 anon_schema(c)
 labelled={int(n[3:]) for n,label in cluster_names(c).items() if label and n.startswith('人物 ') and n[3:].isdigit()}
 reserved={g for g, in c.execute('select g from cluster_matches')}
 apart=set(map(tuple,c.execute('select a,b from face_apart')))
 confirmed={g:a for g,a,m in anon_rows(c) if m=='verified'}
 frames=collections.defaultdict(set);vecs=collections.defaultdict(list)
 for g,f,v,x in c.execute("""select p.g,p.fid,t.v,p.vec from face_vectors p join tags t on t.fid=p.fid and t.k='人物' and t.name=printf('人物 %03d',p.g)
   where not exists(select 1 from edits e where e.v=t.v and e.k=t.k and e.name=t.name and e.val='no') order by p.g,p.fid"""):
  if v in valid and g not in labelled:
   frames[g].add(f);vecs[g].append(np.frombuffer(x,'<f4'))
 ids=list(vecs)
 links=[]
 if ids:
  X=np.vstack([vecs[g] for g in ids])
  offsets=np.cumsum([0]+[len(vecs[g]) for g in ids])
  # One row per observation, best similarity to each original group.
  best=np.empty((len(X),len(ids)),np.float32)
  for j in range(0,len(X),384):
   best[j:j+384]=np.maximum.reduceat(X[j:j+384]@X.T,offsets[:-1],axis=1)
  peak=np.maximum.reduceat(best,offsets[:-1],axis=0)
  members={g:{g} for g in ids}
  occupied={g:set(frames[g]) for g in ids}
  def join(g,a,mode,score):
   links.append((g,a,mode,float(score)))
   members[a].add(g);occupied[a].update(frames[g])
   del members[g]
  def allowed(g,a):
   return not frames[g]&occupied[a] and not any((min(g,k),max(g,k)) in apart for k in members[a])
  for g,a in confirmed.items():
   if g in members and a in members and allowed(g,a):join(g,a,'verified',1.)
  edges=collections.defaultdict(list)
  for i,j in zip(*np.nonzero(np.triu(peak>=.46,1))):
   g,h=ids[i],ids[j]
   if g in reserved or h in reserved or frames[g]&frames[h] or (g,h) in apart:continue
   l=best[offsets[i]:offsets[i+1],j];r=best[offsets[j]:offsets[j+1],i]
   mx=float(peak[i,j]);mid=min(float(np.median(l)),float(np.median(r)))
   strong=mx>=.70 and mid>=.55 and min(l.min(),r.min())>=.42 and (mx>=.83 or max(sum(l>=.63),sum(r>=.63))>=2)
   if not strong and mid<.35:continue
   score=.55*mx+.45*mid
   edges[g].append((strong,score,h));edges[h].append((strong,score,g))
  order=sorted(ids,key=lambda g:(g in confirmed.values(),len(vecs[g]),-g),reverse=True)
  # Direct anchor matches only. A weak bridge cannot merge two identities.
  for a in order:
   if a not in members:continue
   for strong,score,g in sorted(edges[a],reverse=True):
    if not strong or g not in members or len(members[g])>1 or not allowed(g,a):continue
    if any(s and v>score+.04 and k in members for s,v,k in edges[g]):continue
    join(g,a,'auto',score)
  # Review sets are disjoint so a batch cannot select conflicting anchors.
  pending=set();anchors=set()
  for a in order:
   if a not in members or a in pending:continue
   for strong,score,g in sorted(edges[a],reverse=True):
    if g not in members or g in anchors or g in pending or len(members[g])>1 or not allowed(g,a):continue
    if any(v>score+.045 and k in members and k not in pending for _,v,k in edges[g]):continue
    pending.add(g);anchors.add(a);links.append((g,a,'review',float(score)))
 c.execute('delete from face_links')
 c.executemany('insert into face_links values(?,?,?,?)',links)
 return len(ids),collections.Counter(l[2] for l in links)

def anon_decide(c,o,ids):
 if o.get('rev')!=cluster_revision(c):return False
 a=o.get('anchor');cmd=o.get('cmd')
 if type(a)!=int:return False
 rows={g:m for g,h,m in anon_rows(c) if h==a}
 modes=['auto','verified'] if cmd=='anonRemove' else ['review']
 if not ids or any(rows.get(g) not in modes for g in ids):return False
 others={g for g,m in rows.items() if m!='review'}|{a}
 if cmd=='anonAccept':
  used=set()
  for g in sorted(others|ids):
   here={f for f, in c.execute('select fid from face_vectors where g=?',(g,))}
   if here&used:return False
   used.update(here)
  c.executemany("update face_links set mode='verified' where g=?",[(g,) for g in ids])
 else:
  for g in ids:
   for k in others-ids:
    c.execute('insert or ignore into face_apart values(?,?)',(min(g,k),max(g,k)))
   c.execute('delete from face_links where g=?',(g,))
 c.execute('insert into cluster_state values(1,1) on conflict(id) do update set revision=revision+1')
 return True
