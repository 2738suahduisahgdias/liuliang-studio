import os
"""Persistent exclusions for the local catalog. Source files are never changed."""
import json,threading,time
from pathlib import Path
import inventory
from local_catalog import connect,OLD

lock=threading.RLock()
def read_old(c):
 row=c.execute("select val from control where k='hiddenOldVideos'").fetchone()
 return frozenset(json.loads(row[0])) if row else frozenset()
with connect() as _db:hidden_old=read_old(_db)
_db.close()
def legacy():
 return [int(i) for i,r in OLD.items() if int(i) in hidden_old or inventory.excluded(r[0])]

def setup():
 with connect() as c:
  c.execute('begin immediate')
  c.execute('create table if not exists folder_prior(v integer primary key,previous text not null)')
  if not c.execute("select 1 from control where k='folderRules'").fetchone():
   c.execute("insert or ignore into folder_prior select v,case when dur>0 then 'ready' else 'invalid' end from media where state='excluded'")
   c.execute("insert into control values('folderRules',?)",(json.dumps(list(inventory.rules)),))
  for path in inventory.rules:
   c.execute("insert or ignore into folder_prior select v,state from media where state not in ('missing','trashed','excluded','shelved') and substr(path,1,?)=?",(len(path)+1,path+os.sep))
  c.execute("update media set state='excluded' where state not in ('excluded','trashed','missing','shelved') and v in (select v from folder_prior)")

def info(c):
 prior=dict(c.execute('select v,previous from folder_prior'))
 files=[p for v,p in c.execute("select v,path from media where state='excluded'") if prior.get(v)=='ready']
 files.extend(OLD[str(i)][0] for i in legacy() if i not in hidden_old)
 return [dict(path=Path(p).as_posix(),count=sum(f.startswith(p+os.sep) for f in files),
              parent=next((q for q in inventory.rules if p.startswith(q+os.sep)),'')) for p in inventory.rules]

def change(h,url,watch):
 if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
 size=int(h.headers.get('Content-Length',0))
 if not 0<size<=16384:return h.send({},code=400)
 try:
  data=json.loads(h.rfile.read(size))
  path=data['path']
  if os.name=='nt' and isinstance(path,str):path=path.replace('/',os.sep)
  exclude=data['exclude']
  if type(path)!=str or type(exclude)!=bool or not Path(path).is_absolute() or str(Path(path))!=path or '..' in Path(path).parts or '\0' in path:raise ValueError
 except (ValueError,TypeError,KeyError):return h.send({},code=400)
 with lock:
  rules=set(inventory.rules)
  with connect() as c:
   c.execute('begin immediate')
   if exclude:
    if Path(path).parent==Path(path) or path in ('/','/Users','/Volumes') or Path(path) in inventory.roots or (path.startswith('/Volumes/') and len(Path(path).parts)<4) or inventory.excluded(path):return h.send({},code=409)
    hits=[(v,s) for v,p,s in c.execute("select v,path,state from media where state not in ('missing','trashed','excluded','shelved')") if p.startswith(path+os.sep)]
    if not any(s=='ready' for _,s in hits) and not any(r[0].startswith(path+os.sep) for r in OLD.values()):return h.send({},code=404)
    rules.add(path)
    c.executemany('insert or ignore into folder_prior values(?,?)',hits)
    c.executemany("update media set state='excluded' where v=?",[(v,) for v,s in hits])
   else:
    if path not in rules:return h.send({},code=404)
    rules.remove(path)
    rows=[(v,s) for v,p,s in c.execute("select m.v,m.path,f.previous from media m join folder_prior f on f.v=m.v where m.state='excluded'") if p.startswith(path+os.sep) and not any(p.startswith(q+os.sep) for q in rules)]
    epoch=time.time_ns()
    c.executemany("update media set state=? where v=?",[(s,v) for v,s in rows])
    c.executemany("delete from folder_prior where v=?",[(v,) for v,s in rows])
    c.executemany("insert or replace into control(k,val) values(?,?)",[('restore:'+str(v),str(epoch)) for v,s in rows if s=='ready'])
   updated=tuple(sorted(rules))
   c.execute("update control set val=? where k='folderRules'",(json.dumps(updated),))
   c.commit()
   inventory.rules=updated
  with watch.mutex:
   for p in list(watch.rows):
    if inventory.excluded(p):watch.rows.pop(p,None)
   watch.reviewed()
   roots=list(watch.volumes)
  if not exclude and not inventory.excluded(path):
   for root in roots:
    if Path(path).is_relative_to(root):
     watch.enqueue(root,Path(path),'恢复已排除文件夹')
     break
   watch.notify(True)
  watch.next_hash.set()
  return h.send({'ok':True})
