"""Read-only visual comparison of candidate edit versions. No audio claims."""
from local_catalog import D, safe, json, os, sys, time
import itertools, subprocess, math
from compare_media import assets, review
sys.path.insert(0,str(D.parent/'镜寻'))
from core import np
ROOT=D/'D07'
RESULT=ROOT/'overlap.json'
def sample(row,step):
 p,stamp,dur,w,h=row
 if not safe(p,stamp):return None
 cmd=['ffmpeg','-v','error','-nostdin','-protocol_whitelist','file','-threads','2','-filter_threads','1','-i',p,'-map','0:V:0','-an','-sn','-vf',f'fps=1/{step}:round=near,scale=24:14:flags=area','-frames:v','600','-pix_fmt','rgb24','-f','rawvideo','pipe:1']
 try:
  r=subprocess.run(cmd,capture_output=True,timeout=120)
  if r.returncode or not r.stdout or not safe(p,stamp):return None
  return np.frombuffer(r.stdout,dtype=np.uint8).reshape(-1,14,24,3).astype('f')
 except (OSError,ValueError,subprocess.TimeoutExpired):return None
def match(a,b,step):
 # Find continuous diagonal runs, keep strongest disjoint spans on both timelines.
 if a is None or b is None:return None
 def signal(x):return x.mean(3).std((1,2))>=9
 valid=signal(a)[:,None]&signal(b)[None,:]
 dist=np.empty(valid.shape,'f')
 for i,frame in enumerate(a):dist[i]=np.abs(b-frame).mean((1,2,3))
 mask=valid & (dist<=8)
 candidates=[]
 for offset in range(1-len(a),len(b)):
  test=mask.diagonal(offset)
  if not test.any():continue
  boundaries=np.flatnonzero(np.diff(np.r_[False,test,False]))
  for start,end in boundaries.reshape(-1,2):
   n=int(end-start)
   if n<max(2,math.ceil(1/step)):continue
   x=int(start+max(0,-offset));y=int(start+max(0,offset))
   candidates.append((-n,round(float(dist.diagonal(offset)[start:end].mean()),2),abs(offset),x,y))
 usedA=np.zeros(len(a),bool);usedB=np.zeros(len(b),bool);out=[]
 for neg,err,off,x,y in sorted(candidates):
  n=-neg
  if usedA[x:x+n].any() or usedB[y:y+n].any():continue
  usedA[x:x+n]=True;usedB[y:y+n]=True
  out.append([round(x*step,3),round(y*step,3),round(n*step,3)])
 return sorted(out)
def load():
 try:return json.loads(RESULT.read_text())
 except (OSError,ValueError):return {}
def update():
 try:getattr(os,'nice',lambda n:None)(13)
 except PermissionError:pass
 a=assets();pairs=load()
 for group in review()['versions']:
  step=max(.5,math.ceil(max(a[v][2] for v in group)/500))
  need=[(x,y) for x,y in itertools.combinations(sorted(group),2) if pairs.get(f'{x}-{y}',{}).get('sig')!=[a[x][1],a[y][1]] or pairs.get(f'{x}-{y}',{}).get('spans') is None]
  if not need:continue
  data={v:sample(a[v],step) for v in set(itertools.chain(*need))}
  for x,y in need:
   spans=match(data[x],data[y],step)
   pairs[f'{x}-{y}']=dict(sig=[a[x][1],a[y][1]],spans=spans,step=step)
  print('pairs',len(need),'ok',sum(bool(pairs[f'{x}-{y}']['spans']) for x,y in need),flush=True)
  tmp=RESULT.with_suffix('.tmp');tmp.write_text(json.dumps(pairs));os.replace(tmp,RESULT)
if __name__=='__main__':update()
