"""Read-only comparison. Never move or unlink a source."""
from local_catalog import *
import hashlib,stat,re,unicodedata,csv
ROOT=D/'D06'
def assets():
 res={}
 with connect() as c:
  choices=resource_choices(c)
  for v,p,s,d,w,h in c.execute("select v,path,stamp,dur,w,h from media where state='ready'"):
   if not resource_kind(p,choices.get(v)):res[v]=(p,s,d,w,h)
 with sqlite3.connect((D/'sample.sqlite').as_uri()+'?mode=ro&immutable=1',uri=True) as c:
  meta={v:(d,w,h) for v,d,w,h in c.execute("select id,dur,w,h from videos")}
 from folder_rules import read_old
 with connect() as cc:skip=read_old(cc)
 for k,(p,proxy,s) in OLD.items():
  if int(k) in skip:continue
  if not app_private(p):res[int(k)]=(p,s,*meta.get(int(k),(90,0,0)))
 return res
def atomic(name,obj):
 p=ROOT/name;tmp=p.with_suffix('.tmp')
 tmp.write_text(json.dumps(obj,ensure_ascii=False));os.replace(tmp,p)
def readhash(pair):
 v,(p,s,*_)=pair
 try:
  if not safe(p,s):return [v,s,None,'unavailable']
  with open(p,'rb',buffering=1024*1024) as f:
   st=os.fstat(f.fileno())
   if getattr(st,'st_flags',0)&0x40000000 or not stat.S_ISREG(st.st_mode):return [v,s,None,'offline']
   key=str(st.st_dev)+'/'+str(st.st_ino)
   h=hashlib.file_digest(f,'sha256').hexdigest()
  if not safe(p,s):return [v,s,None,'changed']
  return [v,s,h,key]
 except OSError:return [v,s,None,'read error']
def readlog():
 rows={}
 if (ROOT/'digest.jsonl').exists():
  for line in (ROOT/'digest.jsonl').open():
   try:
    r=json.loads(line);rows[r[0]]=r
   except ValueError:pass
 return rows
def candidates(a):
 groups=collections.defaultdict(list)
 for v,(p,s,*_) in a.items():groups[int(s.split('/')[-1])].append(v)
 return {v for ids in groups.values() if len(ids)>1 for v in ids}
def digest():
 getattr(os,'nice',lambda n:None)(12)
 a=assets();todo=candidates(a);prev=readlog()
 by=collections.defaultdict(list)
 for v in todo:
  p,s,*_=a[v]
  if v in prev and prev[v][1]==s and prev[v][2]:continue
  drive=p.split('/')[2] if p.startswith('/Volumes') else 'home'
  by[drive].append((v,a[v]))
 print(len(a),len(todo),{k:len(v) for k,v in by.items()},flush=True)
 import threading
 lock=threading.Lock()
 with (ROOT/'digest.jsonl').open('a') as f:
  def run(items):
   for j,pair in enumerate(sorted(items,key=lambda i:i[1][0])):
    row=readhash(pair)
    with lock:
     f.write(json.dumps(row)+'\n');f.flush()
    if j%500==499:print('checked',j+1,len(items),flush=True)
  with concurrent.futures.ThreadPoolExecutor(5) as pool:list(pool.map(run,by.values()))
 print('finished',len(readlog()),flush=True)
if __name__=='__main__':digest()

def versions(a,digests):
 # Restrict to explicit edition words or version numbers within a single folder.
 suffix=re.compile(r'(?i)(?:[\s._·\-—]*[\(（【\[]?(?:v(?:er(?:sion)?)?[\s._-]*\d+(?:\.\d+)*|第?\d+版|终版|定稿|初版|终稿|最终版?|初稿|修改版?|修订版?|旧版|备份|副本|样片|草稿|final|draft|old|copy)[\]】)）]?)+$')
 buckets=collections.defaultdict(list)
 for v,(p,s,dur,w,h) in a.items():
  path=Path(p);name=unicodedata.normalize('NFKC',path.stem).lower()
  base=suffix.sub('',name).strip(' _-·.')
  if len(base)<3 or base.isnumeric():continue
  buckets[(path.parent,base)].append((int(s.split('/')[0]),v,name))
 groups=[]
 for (_,base),items in buckets.items():
  if len(items)<2 or len({x[2] for x in items})==1:continue
  unique={}
  for _,v,name in sorted(items,reverse=True):
   sig=digests.get(v,[0,0,None])[2] or v
   unique.setdefault(sig,v)
  if len(unique)>1:
   times=[a[v][2] for v in unique.values()]
   if min(times)>=max(times)*.6:groups.append(list(unique.values()))
 return sorted(groups,key=lambda g:-sum(int(a[v][1].split('/')[1]) for v in g))
def review(export=False):
 a=assets();todo=candidates(a);records=readlog()
 d={v:r for v,r in records.items() if v in todo and a[v][1]==r[1]}
 pool=collections.defaultdict(list)
 for v,r in d.items():
  if r[2]:pool[r[2]].append(v)
 def keep(v):
  p,s,*_=a[v]
  return (str(v) not in OLD, bool(re.search('副本|备份|copy|backup|old',p,re.I)),int(s.split('/')[0]),len(p),v)
 groups=[];bytesum=0;aliases=0
 for h,ids in pool.items():
  if len(ids)<2:continue
  seen=set();vs=[]
  for v in sorted(ids,key=keep):
   path,stamp,*_=a[v]
   try:
    if not safe(path,stamp):continue
    st=os.lstat(path)
    if not stat.S_ISREG(st.st_mode) or getattr(st,'st_flags',0)&0x40000000:continue
    if st.st_nlink!=1:aliases+=1;continue
    dev=(st.st_dev,st.st_ino)
   except OSError:continue
   if dev in seen:aliases+=1;continue
   vs.append(v);seen.add(dev)
  if len(vs)<2:continue
  size=int(a[vs[0]][1].split('/')[-1]);gain=size*(len(vs)-1);bytesum+=gain
  groups.append([gain,vs,h])
 groups.sort(reverse=True)
 ver=versions(a,d)
 result=dict(times={v:int(r[1].split('/')[0])//1000000 for v,r in a.items()},count=len(a),todo=len(todo),checked=sum(bool(r[2]) for r in d.values()),failed=sum(not r[2] for r in d.values()),aliases=aliases,bytes=bytesum,extra=sum(len(g[1])-1 for g in groups),groups=groups,versions=ver)
 if export:
  for mode,entries in [('完全重复',groups),('疑似历史版本',[(0,g,'') for g in ver])]:
   with (D.parent/('镜寻-'+mode+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
    out=csv.writer(f);out.writerow(['组','核查提示','编号','完整路径','字节数','秒数','尺寸','本地修改时间','SHA-256','打开记录'])
    for i,(_,ids,h) in enumerate(entries):
     for j,v in enumerate(ids):
      p,s,dur,w,hh=a[v]
      hint=('优先保留' if not j else '同内容，核对工程引用和备份') if h else ('修改时间最新，须核对成片' if not j else '版本候选，须对看片段')
      if '/Library/' in p:hint+=' · 应用目录勿直接清理'
      out.writerow([i+1,hint,v,p,s.split('/')[-1],dur,str(w)+'×'+str(hh),time.strftime('%Y-%m-%d %H:%M:%S',time.localtime(int(s.split('/')[0])/1e9)),h,f"http://127.0.0.1:{int(os.environ.get('JX_PORT','17864'))}/?v=D06#"+str(v)+'-'+str(v+500000 if str(v) not in OLD else 0)])
  atomic('audit.json',result)
 return result
