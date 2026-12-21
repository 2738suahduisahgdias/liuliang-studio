"""Local paths stay in this private catalog. Only a numeric ID can be opened."""
from pathlib import Path
from inventory import app_private,resource_kind
import json,os,sqlite3,ctypes as C,sys,io,concurrent.futures,time,collections
D=Path(__file__).resolve().parent
DB=D/'D05'/'library.sqlite'
OLD=json.loads((D/'paths.json').read_text())
def connect():
 c=sqlite3.connect(DB,timeout=20)
 c.row_factory=sqlite3.Row
 c.create_function('jx_private',1,app_private,deterministic=True)
 return c
def init():
 with connect() as c:
  c.executescript("""
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS media(v INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT UNIQUE, stamp TEXT, proxy TEXT, proxystamp TEXT, size INTEGER, dur REAL,w INTEGER,h INTEGER,codec TEXT, state TEXT);
  INSERT OR IGNORE INTO sqlite_sequence(name,seq) SELECT 'media',100000 WHERE NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='media');
  CREATE TABLE IF NOT EXISTS frames(id INTEGER PRIMARY KEY AUTOINCREMENT, v INTEGER, t INTEGER, jpg BLOB, vec BLOB, UNIQUE(v,t));
  INSERT OR IGNORE INTO sqlite_sequence(name,seq) SELECT 'frames',1000000 WHERE NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='frames');
  CREATE INDEX IF NOT EXISTS frames_v ON frames(v);
  CREATE TABLE IF NOT EXISTS descriptions(v INTEGER PRIMARY KEY, body TEXT, rev INTEGER, updated INTEGER);
  CREATE TABLE IF NOT EXISTS history(v INTEGER,body TEXT,rev INTEGER,updated INTEGER,PRIMARY KEY(v,rev));
  CREATE TABLE IF NOT EXISTS control(k TEXT PRIMARY KEY,val TEXT);
  """)
lib=None
def probe(path,cover=False):
 global lib
 if lib is None:
  lib=C.CDLL(str(D/'D05/probe.dylib'))
  lib.inspect.argtypes=[C.c_char_p,C.c_void_p,C.c_void_p,C.c_void_p]
 data=(C.c_double*6)()
 codec=C.create_string_buffer(40)
 raw=C.create_string_buffer(352*352*3+128) if cover else None
 n=lib.inspect(os.fsencode(path),data,codec,raw)
 dur,w,h,angle,a,b=data
 if angle%180:w,h=h,w
 jpg=None
 if n==1:
  from PIL import Image
  im=Image.frombytes('RGB',(int(a),int(b)),raw.raw)
  if angle:im=im.rotate(angle,expand=True)
  buf=io.BytesIO();im.save(buf,'JPEG',quality=78);jpg=buf.getvalue()
 return n,round(dur,3),int(w),int(h),codec.value.decode(),jpg
def stamp(p):
 st=os.stat(p);return str(st.st_mtime_ns)+'/'+str(st.st_size)
def safe(p,st):
 try:return bool(p) and not app_private(p) and os.path.realpath(p)==p and stamp(p)==st
 except OSError:return False
def add(root):
 data=json.loads(root.read_text())
 skip={x[0] for x in OLD.values()}
 with connect() as c: skip.update(r[0] for r in c.execute("select path from media where state='ready'"))
 rows=[r for r in data['files'] if Path(r[0]).suffix]
 names={os.path.splitext(p)[0].casefold() for p,*_ in rows if p.lower().endswith(('.mp4','.mov'))}
 proxies={os.path.splitext(p)[0].casefold():(p,t+'/'+str(size)) for p,size,t,*_ in rows if p.lower().endswith(('.lrf','.lrv'))}
 batch=[];paired=0
 for p,size,t,dev,ino in rows:
  stem=os.path.splitext(p)[0].casefold()
  if p.lower().endswith(('.lrf','.lrv')) and stem in names:paired+=1;continue
  if p in skip:continue
  proxy,ps=proxies.get(stem,('','')) if stem in names else ('','')
  batch.append((p,t+'/'+str(size),proxy,ps,size,'pending'))
 with connect() as c:
  c.executemany('insert or ignore into media(path,stamp,proxy,proxystamp,size,state) values(?,?,?,?,?,?)',batch)
 print(root.name,len(batch),'paired',paired,flush=True)
def check(r):
 path=r['path']
 if not safe(path,r['stamp']):return (0,0,0,'','unavailable',r['v'])
 n,d,w,h,codec,_=probe(path)
 return d,w,h,codec,'ready' if n>=0 and w and h else 'no_video' if n==-2 else 'invalid',r['v']
def scan():
 init()
 for f in sorted((D/'D05').glob('scan-*.json')):add(f)
 with connect() as c,concurrent.futures.ThreadPoolExecutor(3) as pool:
  rows=c.execute("select * from media where state='pending' order by v").fetchall()
  for i in range(0,len(rows),75):
   updates=list(pool.map(check,rows[i:i+75]))
   c.executemany('update media set dur=?,w=?,h=?,codec=?,state=? where v=?',updates);c.commit()
   if i%375==0:print(i,len(rows),flush=True)
  print([tuple(r) for r in c.execute('select state,count(*),sum(size) from media group by state')])
if __name__=='__main__':scan()

def resource_choices(c):
 return {int(k[9:]):val for k,val in c.execute("select k,val from control where k glob 'resource:[0-9]*'")}
