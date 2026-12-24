"""Rescan registered user media roots, adding verified paths only."""
from local_catalog import *
import inventory
def admit(data,detail=None):
 with connect() as c:old={p:t for p,t in c.execute("select path,stamp from media where state='ready'")}
 old.update({p:t for p,_,t in OLD.values()})
 names={os.path.splitext(p)[0].casefold() for p,*_ in data if p.lower().endswith(('.mov','.mp4'))}
 proxies={os.path.splitext(p)[0].casefold():(p,t+'/'+str(n)) for p,n,t,*_ in data if p.lower().endswith(('.lrf','.lrv'))}
 new=[];changed=0;bad=0
 for p,n,t,*_ in data:
  if inventory.excluded(p):continue
  s=t+'/'+str(n)
  if p in old:
   if old[p]!=s:changed+=1
   continue
  key=os.path.splitext(p)[0].casefold()
  if not Path(p).suffix or not n or (key in names and p.lower().endswith(('.lrv','.lrf'))):continue
  if not safe(p,s):continue
  kind,d,w,h,codec,_=probe(p)
  if kind<0 or d<=0 or w<=0 or h<=0 or not safe(p,s):bad+=1;continue
  proxy,ps=proxies.get(key,('','')) if key in names else ('','')
  if proxy:
   ok,d2,_,_,c2,_=probe(proxy)
   if ok<0 or abs(d2-d)>=.6 or c2!='h264':proxy=ps=''
  if safe(p,s):new.append((p,s,proxy,ps,n,d,w,h,codec,'ready'))
 with connect() as c:
  c.execute('begin immediate')
  rules=inventory.read_rules(c)
  new=[r for r in new if not any(r[0].startswith(p+os.sep) for p in rules)]
  c.executemany("insert into media(path,stamp,proxy,proxystamp,size,dur,w,h,codec,state) values(?,?,?,?,?,?,?,?,?,?) on conflict(path) do update set stamp=excluded.stamp,proxy=excluded.proxy,proxystamp=excluded.proxystamp,size=excluded.size,dur=excluded.dur,w=excluded.w,h=excluded.h,codec=excluded.codec,state=excluded.state where media.state not in ('ready','trashed','missing','excluded','shelved')",new)
  c.commit()
  if detail is not None:detail['paths']=[row[0] for row in new]
  return c.total_changes,changed,bad
if __name__=='__main__':
 try:getattr(os,'nice',lambda n:None)(12)
 except PermissionError:pass
 if '--batch' in sys.argv:
  result={}
  result['totals']=admit(json.load(sys.stdin),result)
  print(json.dumps(result));sys.exit(0)
 total=[0,0,0];blocked=0
 for root in inventory.roots:
  if not root.is_dir():continue
  data=inventory.scan(root,save=False)
  blocked+=len(data['issues'])
  total=[a+b for a,b in zip(total,admit(data['files']))]
 print(json.dumps(dict(added=total[0],changed=total[1],unverified=total[2],blocked=blocked)))
