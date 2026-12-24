from local_catalog import *
sys.path.insert(0,str(D.parent/'镜寻'))
import core
from PIL import Image
import jxlock as fcntl
def cover(r):
 if not safe(r['path'],r['stamp']):return (r['v'],None)
 if r['proxy'] and safe(r['proxy'],r['proxystamp']):
  _,d,w,h,codec,jpg=probe(r['proxy'],True)
  if jpg and abs(d-r['dur'])<=.6 and codec=='h264':return r['v'],jpg
 return r['v'],probe(r['path'],True)[-1]
def run():
 lock=open(D/'D05'/'covers.lock','a')
 try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:return
 with connect() as c,concurrent.futures.ThreadPoolExecutor(2) as pool:
  rows=c.execute("select * from media m where state='ready' and not exists(select 1 from frames where v=m.v and t=0) order by v desc").fetchall()
  for i in range(0,len(rows),30):
   data=list(pool.map(cover,rows[i:i+30]))
   c.executemany('insert or ignore into frames(v,t,jpg) values(?,0,?)',[(v,j) for v,j in data if j]);c.commit()
   if i%300==0:print(i,len(rows),flush=True)
  print('total',c.execute("select count(*) from frames where t=0").fetchone()[0])
if __name__=='__main__':run()
