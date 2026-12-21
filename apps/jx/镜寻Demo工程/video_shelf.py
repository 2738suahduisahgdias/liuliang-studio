"""Reversible removal from the catalog, without moving any file."""
import json,time
from pathlib import Path
from local_catalog import connect,OLD
import inventory,folder_rules,output_sync

def hidden(c):
 return [r[0] for r in c.execute("select v from media where state='shelved'")]+list(folder_rules.hidden_old)

def listing(c):
 from library_api import media_row
 return [{'v':r['v'],'path':r['path'],'row':media_row(r,{})} for r in c.execute("select * from media where state='shelved' order by path")]+[{'v':v,'path':OLD[str(v)][0]} for v in sorted(folder_rules.hidden_old)]

def change(h,url,watch):
 if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
 size=int(h.headers.get('Content-Length',0))
 if not 0<size<=256000:return h.send({},code=400)
 try:
  obj=json.loads(h.rfile.read(size));hide=obj['hide'];ids=obj['ids']
  if type(hide)!=bool or not isinstance(ids,list) or not ids or any(type(v)!=int or not 0<v<2**53 for v in ids):raise ValueError
 except (ValueError,KeyError,TypeError):return h.send({},code=400)
 with folder_rules.lock:
  old=set(folder_rules.hidden_old)
  with connect() as c:
   c.execute('begin immediate')
   touched=[];pending=[]
   for v in set(ids):
    if str(v) in OLD:
     if inventory.excluded(OLD[str(v)][0]):return h.send({'error':'请先恢复上级目录'},code=409)
     if (v in old)!=hide:
      (old.add if hide else old.discard)(v);touched.append(v)
     continue
    r=c.execute('select path,state from media where v=?',(v,)).fetchone()
    if not r or r[1] not in ('ready','shelved') or inventory.excluded(r[0]):return h.send({'error':'请检查素材状态或先恢复上级目录'},code=409)
    if (r[1]=='shelved')==hide:continue
    if not hide and not Path(r[0]).is_file():return h.send({'error':'原片不在线，请连接硬盘后恢复'},code=409)
    pending.append(('shelved' if hide else 'ready',v))
    touched.append(v)
   c.executemany('update media set state=? where v=?',pending)
   if not hide:
    now=str(time.time_ns())
    c.executemany('insert or replace into control(k,val) values(?,?)',[('restore:'+str(v),now) for v in touched if v>100000])
   c.execute("insert or replace into control values('hiddenOldVideos',?)",(json.dumps(sorted(old)),))
   c.commit()
   folder_rules.hidden_old=frozenset(old)
  watch.reviewed();watch.next_hash.set()
  if not hide:watch.notify(True)
  return h.send({'changed':touched})

def pictures(h,args):
 try:
  src=args['doc']
  if not any(x['path']==src and x['kind']=='文案' for x in output_sync.state['outputShelf']):raise ValueError
  base,doc=output_sync.source(src)
  d=doc.parent
  if base.is_symlink() or not d.resolve().is_relative_to(base) or inventory.app_private(d):raise ValueError
  photos=sorted(p for p in d.iterdir() if p.stem.isdigit() and p.suffix.lower() in ('.jpg','.png','.jpeg','.webp') and not p.is_symlink() and p.is_file())
  if base==output_sync.DOWNLOADS:
   images=d/'images'
   if images.is_dir() and not images.is_symlink() and not inventory.app_private(images):
    photos.extend(sorted(p for p in images.iterdir() if p.suffix.lower() in ('.jpg','.jpeg','.png','.webp') and p.is_file() and not p.is_symlink()))
   photos.extend(sorted(p for p in d.glob('*.webp') if p.is_file() and not p.is_symlink()))
  if 'n' not in args:return h.send({'count':len(photos)})
  p=photos[int(args['n'])]
  return h.send(p.read_bytes(),{'.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.png':'image/png'}[p.suffix.lower()])
 except (IndexError,ValueError,OSError,KeyError):return h.send({},code=404)
