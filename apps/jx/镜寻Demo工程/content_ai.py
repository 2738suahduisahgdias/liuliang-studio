from local_catalog import *
sys.path.insert(0,str(D.parent/'镜寻'))
import core,hashlib,jxlock as fcntl
from core import np,ort
from PIL import Image
P=D/'D06'
def db():
 return sqlite3.connect(P/'content.sqlite',timeout=25,uri=True)
def setup():
 with db() as c:
  c.executescript("""
  pragma journal_mode=WAL;
  create table if not exists seen(fid integer primary key,v integer,t real,face int default 0,tag int default 0);
  create table if not exists portraits(fid int,g int,jpg blob,quality real,primary key(fid,g));
  create table if not exists face_vectors(fid int,g int,vec blob,primary key(fid,g));
  create table if not exists people(g integer primary key,vec blob);
  create table if not exists tags(fid integer,v integer,t real,k text,name text,score real,primary key(fid,k,name));
  create index if not exists tag_v on tags(v);
  create table if not exists edits(v integer,k text,name text,val text,primary key(v,k,name));
  create table if not exists names(name text primary key,val text);
  """)
def model(pattern):
 path=next((P/'models').glob(pattern))
 if hashlib.sha256(path.read_bytes()).hexdigest() not in path.with_suffix('.onnx.ref').read_text():raise ValueError('model checksum')
 o=ort.SessionOptions();o.intra_op_num_threads=1;o.log_severity_level=3
 o.add_session_config_entry('session.intra_op.allow_spinning','0')
 return ort.InferenceSession(str(path),o)
class People:
 def __init__(self,c):
  self.det=model('face_detection*.onnx');self.enc=model('face_recognition*.onnx')
  self.vecs=[np.frombuffer(r[0],'<f4') for r in c.execute('select vec from people order by g')]
 def describe(self,im,portrait=False):
  faces=[]
  s=640/max(im.size)
  w,h=[round(z*s) for z in im.size]
  arr=np.zeros((640,640,3),np.float32);arr[:h,:w]=np.asarray(im.resize((w,h)))[:,:,::-1]
  out=self.det.run(None,{'input':arr.transpose(2,0,1)[None]})
  hits=[]
  for level,stride in enumerate([8,16,32]):
   scores=np.sqrt(np.clip(out[level][0,:,0]*out[level+3][0,:,0],0,1))
   for i in np.nonzero(scores>.88)[0]:
    xy=np.array([i%(640//stride),i//(640//stride)])
    pts=(xy+out[level+9][0,i].reshape(5,2))*stride/s
    span=np.linalg.norm(pts[0]-pts[1])
    if span<10 or not (0<pts[2,0]<im.width and 0<pts[2,1]<im.height):continue
    hits.append((float(scores[i]),span,pts))
  used=[];groups=set()
  for conf,span,pts in sorted(hits,key=lambda h:-h[0]):
   if any(np.linalg.norm(x-pts[2])<span for x in used):continue
   used.append(pts[2])
   target=np.array([[38.2946,51.6963],[73.5318,51.5014],[56.0252,71.7366],[41.5493,92.3655],[70.7299,92.2041]])
   src=target[:,0]+1j*target[:,1];dst=pts[:,0]+1j*pts[:,1]
   z=(src-src.mean());a=np.vdot(z,dst-dst.mean())/np.vdot(z,z);b=dst.mean()-a*src.mean()
   crop=im.transform((112,112),Image.Transform.AFFINE,(a.real,-a.imag,b.real,a.imag,a.real,b.imag),Image.Resampling.BILINEAR)
   vec=self.enc.run(None,{'data':np.asarray(crop,dtype=np.float32).transpose(2,0,1)[None]})[0][0]
   vec=vec/max(np.linalg.norm(vec),1e-8)
   if portrait:
    outbuf=io.BytesIO()
    crop.save(outbuf,'JPEG',quality=91)
    faces.append((vec,conf,outbuf.getvalue(),float(span*conf)))
   else:faces.append((vec,conf))
   if len(faces)>=5:break
  return faces
 def process(self,c,fid,v,t,j):
  groups=set()
  for vec,conf,jpg,quality in self.describe(Image.open(io.BytesIO(j)).convert('RGB'),True):
   sim=np.asarray(self.vecs)@vec if self.vecs else np.array([-1])
   if sim.max()>.53:
    g=int(sim.argmax())+1
   else:
    self.vecs.append(vec);g=len(self.vecs)
    c.execute('insert into people values(?,?)',(g,vec.astype('<f4').tobytes()))
   if g in groups:continue
   groups.add(g)
   c.execute('insert or replace into portraits values(?,?,?,?)',(fid,g,jpg,quality))
   c.execute('insert or replace into face_vectors values(?,?,?)',(fid,g,vec.astype('<f4').tobytes()))
   c.execute('insert or replace into tags values(?,?,?,?,?,?)',(fid,v,t,'人物','人物 %03d'%g,conf))

def fill_portraits():
 import library_api as lib
 with db() as c,connect() as src,sqlite3.connect((D/'sample.sqlite').as_uri()+'?immutable=1&mode=ro',uri=True) as old:
  choices=lib.resource_choices(src)
  valid={v for v,p in src.execute("select v,path from media where state='ready'") if not resource_kind(p,choices.get(v))}
  valid.update(map(int,OLD));valid.difference_update(lib.membership(src)[0])
  rows=collections.defaultdict(list)
  for f,v,name in c.execute("select fid,v,name from tags t where k='人物' and not exists(select 1 from portraits p where p.fid=t.fid and p.g=cast(substr(name,4) as int))"):
   if v in valid:rows[f].append(int(name.split()[1]))
  print('frames',len(rows),flush=True)
  if not rows:return
  model=People(c)
  def load(fid):
   if fid>=1000000:r=src.execute('select jpg from frames where id=?',(fid,)).fetchone()
   else:r=old.execute('select jpg from thumbs where id=?',(fid,)).fetchone()
   return r[0] if r else None
  def infer(task):
   fid,ids,j=task
   if not j:return []
   result=[]
   faces=model.describe(Image.open(io.BytesIO(j)).convert('RGB'),True)
   for g in ids:
    if not faces:break
    vec,conf,jpg,quality=max(faces,key=lambda hit:hit[0]@model.vecs[g-1])
    if vec@model.vecs[g-1]<.529:continue
    result.append((fid,g,jpg,quality,vec.astype('<f4').tobytes()))
   return result
  keys=sorted(rows, key=lambda fid:min(rows[fid]))
  with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
   for i in range(0,len(keys),24):
    if src.execute("select 1 from control where k='paused' and val='1'").fetchone():return
    work=[(fid,rows[fid],load(fid)) for fid in keys[i:i+24]]
    data=[x for batch in pool.map(infer,work) for x in batch]
    for fid,g,jpg,quality,vec in data:
     c.execute('insert or ignore into portraits values(?,?,?,?)',(fid,g,jpg,quality))
     c.execute('insert or ignore into face_vectors values(?,?,?)',(fid,g,vec))
    c.commit()
    if i%240==0:print(i,flush=True)
  c.commit()
  print('portraits',c.execute('select count(*),count(distinct g) from portraits').fetchone(),flush=True)


def pending(c,col,limit=120):
 # Includes the original D01 frame collection and later camera/online media.
 c.execute("attach database ? as src",(str(DB),))
 c.execute("attach database ? as old",((D/'sample.sqlite').as_uri()+'?immutable=1&mode=ro',))
def batch(c,col,limit):
 if col not in ('face','tag'):raise ValueError('unknown model')
 data='jpg' if col=='face' else 'vec'
 def source(first,amount):
  cond='m.t=0' if first else 'm.t>0'
  cond+=f' and m.{data} is not null'
  order='desc' if first else 'asc'
  # Pick frame IDs on the small partial indexes, then fetch only these BLOBs.
  return c.execute(f"""select id,v,t,{data} from src.frames where id in (
    select m.id from src.frames m left join seen s on s.fid=m.id
     where {cond} and coalesce(s.{col},0)=0 order by m.id {order} limit ?
   ) order by id {order}""",(amount,)).fetchall()
 # Prefer fresh covers even when opening a copy with no legacy AI results yet.
 rows=source(True,limit)
 if len(rows)>=limit:return rows
 first="join old.thumbs h on h.id=m.id" if col=='face' else ''
 field='h.jpg' if col=='face' else 'm.vec'
 rows.extend(c.execute(f"""select m.id,m.vid,m.t,{field} from old.frames m {first}
    left join seen s on s.fid=m.id where coalesce(s.{col},0)=0 order by m.id limit ?""",
    (limit-len(rows),)).fetchall())
 if len(rows)<limit:rows.extend(source(False,limit-len(rows)))
 return rows
def run(col,once=True):
 try:getattr(os,'nice',lambda n:None)(15)
 except PermissionError:pass
 setup()
 lock=open(P/(col+'.lock'),'a')
 try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:return
 with db() as c:
  pending(c,col)
  job=None;done=0
  while True:
   if c.execute("select 1 from src.control where k='paused' and val='1'").fetchone():return
   rows=batch(c,col,16 if col=='face' else 192)
   if not rows:return
   if not job:job=People(c) if col=='face' else Concept()
   if col=='face':
    for row in rows:job.process(c,*row)
   else:job.process(c,rows)
   c.executemany(f'insert into seen(fid,v,t,{col}) values(?,?,?,1) on conflict(fid) do update set {col}=1',[r[:3] for r in rows])
   c.commit();done+=len(rows)
   if done%512==0 or done==len(rows):print(col,done,flush=True)

# Zero-shot candidate labels. No pathname, notes or date used as visual evidence.
VOCAB={
 '地点':'城市街道 夜市摊位 商场 商铺 餐厅 厨房 会议室 办公室 演播室 舞台 展厅 博物馆 工厂 机场 火车站 车厢 车内 公路 隧道 古建筑 寺庙 公园 山林 河流 湖泊 海滩 田野 住宅室内 医院 教室 运动场',
 '事件':'街头采访 人物说话 会议讨论 讲台演讲 舞台表演 唱歌跳舞 观众鼓掌 集体合影 行人逛街 商场购物 吃饭用餐 做饭炒菜 驾车行驶 航空旅行 机器生产 产品展示 手工制作 体育运动 电脑操作 直播间',
 '画面':'城市夜景 日落 蓝天白云 雪景 航拍全景 自然风景 高楼 文字招牌 食物特写 饮料 茶具 产品包装 生产设备 花草 宠物 卡通动画 手机屏幕 网页界面 软件操作界面 文档表格 演示文稿 字幕标题 黑屏 空白画面 图案背景 人物特写 人群'
}
class Concept:
 def __init__(self):
  self.labels=[(k,name) for k,names in VOCAB.items() for name in names.split()]
  sig=hashlib.sha256(str(self.labels).encode()).hexdigest()[:10]
  path=P/('clip-'+sig+'.npy')
  if not path.exists():
   net=core.CLIP()
   prompts=[n for k,n in self.labels]+['一张'+n+'的照片' for k,n in self.labels]
   embeds=np.concatenate([net.text(tuple(prompts[i:i+8])) for i in range(0,len(prompts),8)])
   a,b=np.split(embeds,2)
   embeds=(a+b)/np.linalg.norm(a+b,axis=1,keepdims=True)
   np.save(path,embeds)
  self.embeds=np.load(path)
  shift=P/('bias-'+sig+'.npy')
  if not shift.exists():
   with connect() as d:arr=[np.frombuffer(row[0],'<f4') for row in d.execute('select vec from frames where vec is not null limit 4000')]
   with sqlite3.connect((D/'sample.sqlite').as_uri()+'?immutable=1&mode=ro',uri=True) as d:
    old=[np.frombuffer(row[0],'<f4') for row in d.execute('select vec from frames')]
   if len(arr)+len(old)<32:
    self.bias=np.zeros(len(self.labels));return
   center=np.mean([np.mean(x,axis=0) for x in (arr,old) if x],axis=0)@self.embeds.T
   np.save(shift,(center-center.mean())*.77)
  self.bias=np.load(shift)
 def process(self,c,rows):
  mat=np.stack([np.frombuffer(r[3],'<f4') for r in rows])
  scores=mat@self.embeds.T-self.bias
  inserts=[]
  for (fid,v,t,_),values in zip(rows,scores):
   order=np.argsort(-values)
   best=values[order[0]]
   used=set()
   for i in order[:5]:
    k,label=self.labels[i]
    if k in used or values[i]<max(.32,best-.033):continue
    if k=='事件' and i!=order[0] and values[i]<best-.019:continue
    if used and best<.33:break
    inserts.append((fid,v,t,k,label,float(values[i])));used.add(k)
  c.executemany('insert or replace into tags values(?,?,?,?,?,?)',inserts)
if __name__=='__main__':run(sys.argv[1])
