"""刘量统一制作入口。文案、人声、导演表及成片按版本锁定。"""
from pathlib import Path as P
import json,hashlib,sys,subprocess as sp,concurrent.futures as cf,math,os
ROOT=P(__file__).resolve().parent
def sha(p):
 h=hashlib.sha256()
 with P(p).open('rb') as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def read(p):return json.loads(P(p).read_text())
def save(p,x):
 with P(p).open('x') as f:json.dump(x,f,ensure_ascii=False,indent=2)
def need(v,s):
 if not v:raise ValueError(s)
def lock(src):
 p=P(src).resolve(strict=True);lines=p.read_text().splitlines()
 need(lines and all(s.strip() for s in lines),'不可漏句')
 save('script.lock',dict(path=str(p),sha=sha(p),lines=lines))
def script():
 s=read('script.lock')
 need(sha(s['path'])==s['sha'] and P(s['path']).read_text().splitlines()==s['lines'],'定稿发生变更，另开版本')
 return s['lines']
def voice():
 need(read('制作输入.json').get('engine')=='liuliang-film-v3','请先创建电影制作工程')
 if P('制作输入.json').exists():
  cfg=read('制作输入.json')
  data=dict(script=sha('script.lock'),tracks=[dict(path=f,sha=sha(f),speed=1) for f in cfg['voice']])
  if cfg.get('engine')=='liuliang-film-v3':
   from film_v3 import takes
   data.update(recording=takes.bindings(cfg),origin=cfg.get('voiceOrigin','external' if cfg['voice'] else 'none'))
  save('voice.lock',data)
  return

sys.path.insert(0,str(ROOT))
import hmac,secrets,shutil
def sign(obj):
 k=P.home()/'.codex/ll8-signing-key'
 k.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
 if not k.exists():
  with os.fdopen(os.open(k,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),'wb') as f:f.write(secrets.token_bytes(32))
 return hmac.digest(k.read_bytes(),json.dumps(obj,sort_keys=True).encode(),'sha256').hex()
def seal(path,data):save(path,[data,sign(data)])
def opened(path):
 d,s=read(path);need(hmac.compare_digest(sign(d),s),'回执有变更');return d
def inputs():
 need(read('制作输入.json').get('engine')=='liuliang-film-v3','请先创建电影制作工程')
 if P('制作输入.json').exists():
  script()
  files=['制作输入.json','素材声画设计.json','voice.lock','script.lock',ROOT/'studio.py',ROOT/'creation.py',ROOT/'source_design.py']
  if read('制作输入.json').get('engine')=='liuliang-film-v3':
   for orig,fp in read('voice.lock').get('recording',{}).items():need(sha(orig)==fp,'录音原件变化')
  for r in read('素材声画设计.json'):
   need(sha(r['file'])==r['sha'],'素材已变动')
  return {str(p):sha(p) for p in files}
def check(d):
 need(d.get('engine')=='liuliang-film-v3' and d.get('workflow')=='sources','需要电影制作 V3 导演表')
 if d.get('workflow')=='sources':
  need([s['copy'] for s in d['shots']]==script(),'镜头和文案不对应')
  pos=0
  for s in d['shots']:
   need(s['start']==pos<s['stop'] and all(s.get(k) for k in ('action','space','audience','copy','sources','mode')),'导演表缺项')
   pos=s['stop']
  need(pos==d['frames'],'时间线不完整')
  return
def pre():
 d=opened('design.lock');need(d['inputs']==inputs() and d['audio']==sha('mix.wav'),'制作依据变化');check(d)
 if d.get('engine')=='liuliang-film-v3':
  need(all(sha(k)==v for k,v in d['filmInputs'].items()),'电影制作依据或独立分轨已变动')
 return d
def film_report(p,d):
 rec=opened('film.receipt')
 need(rec['movie']==sha(p) and rec['design']==sha('design.lock') and all(sha(k)==v for k,v in rec['files'].items()),'复审文件与本轮草稿不符')
 need(not read('电影复审/技术检查.json')['errors'],'电影自动复审有退回项，保留草稿')
def registered(path):
 p=P(path).resolve(strict=True);need(p.parent.name in ('草稿','正式交付'),'非统一制作目录')
 here=P.cwd()
 try:
  os.chdir(p.parent.parent);d=pre()
  # Only a separate downstream request consumes a rendered draft.
  if not P('production.receipt').exists() and p.parent.name=='草稿':
   pending=opened('render.receipt')
   need(p.name==d['name'] and pending==dict(root=str(P.cwd()),movie=sha(p),design=sha('design.lock')),'制作记录不匹配')
   if d.get('engine')=='liuliang-film-v3':film_report(p,d)
   stats=inspect(p,d['frames'])
   pre();need(pending['movie']==sha(p) and pending['design']==sha('design.lock'),'文件变化')
   seal('production.receipt',dict(pending,stats=stats,passed=True))
  if d.get('engine')=='liuliang-film-v3':film_report(p,d)
  r=opened('production.receipt')
  need(r['root']==str(P.cwd()) and r['design']==sha('design.lock') and r['movie']==sha(p) and r['passed'] and p.name==d['name'],'制作记录不匹配')
  if p.parent.name=='正式交付':need(opened('release.receipt')==r,'无正式放行记录')
  return True
 finally:os.chdir(here)
def film_engine():
 directory=str(ROOT/'film_v3')
 if directory not in sys.path:sys.path.insert(0,directory)
 from film_v3 import engine
 return engine

def film_runtime(a):
 python=P.home()/'.local/share/liuliang-film/v3/bin/python'
 need(python.is_file(),'请按 README.md 安装电影制作 Python 3.12 环境')
 if P(sys.prefix).resolve()!=python.parent.parent.resolve():
  os.execv(str(python),[str(python),'-EB',str(ROOT/'studio.py'),*sys.argv[1:]])
def production_engine():
 need(read('制作输入.json').get('engine')=='liuliang-film-v3','需要电影制作 V3 工程')
 return film_engine()
def prepare_sources():
 c=production_engine()
 before=inputs()
 isfilm=read('制作输入.json').get('engine')=='liuliang-film-v3'
 if isfilm:code={str(k):sha(k) for k in c.dependencies()}
 d=c.plan(read('制作输入.json'),read('素材声画设计.json'))
 check(d)
 if isfilm:
  c.verify(d)
  c.put('预演导演表.json',d)
  extra=c.compose(d)
  need(code=={str(k):sha(k) for k in c.dependencies()} and before==inputs(),'制作依据变化，拒绝锁定')
 c.put('导演表.json',d)
 if isfilm:d['filmInputs']=dict(extra,**{'导演表.json':sha('导演表.json')})
 c.event('剪辑','原片入出点、画面动作、配乐与拟音时间线',detail=d['shots'])
 c.event('混音','按轨道合成 · 保留原速',detail=dict(voice=d['voice'],music=d['music'],cues=[s['cue'] for s in d['shots']]))
 seal('design.lock',dict(d,inputs=before,audio=sha('mix.wav')))
def render_sources():
 c=production_engine()
 d=pre();p=P('草稿')/d['name']
 p.parent.mkdir(exist_ok=True)
 film=d.get('engine')=='liuliang-film-v3'
 need(not p.parent.is_symlink() and not p.is_symlink() and not P('render.receipt').exists(),'工程路径已占用')
 if p.exists():
  need(film and P('composite.receipt').is_file() and opened('composite.receipt')==dict(root=str(P.cwd()),movie=sha(p),design=sha('design.lock')),'工程路径已占用')
  need(not P('film.receipt').exists(),'此轮已复审，禁止覆盖')
  review_dir=P('电影复审')
  if review_dir.exists():
   import time
   need(not review_dir.is_symlink(),'复审目录异常')
   review_dir.rename('中断的复审-'+str(time.time_ns()))
 else:
  c.event('画面','按源时码回套原画 · '+d.get('ratio','16:9'))
  c.render(d,p)
  if film:seal('composite.receipt',dict(root=str(P.cwd()),movie=sha(p),design=sha('design.lock')))
 if d.get('engine')=='liuliang-film-v3':
  fingerprint=sha(p)
  files=c.analyze(d,p)
  pre()
  need(fingerprint==sha(p),'复审期间视频已变化')
  seal('film.receipt',dict(movie=fingerprint,design=sha('design.lock'),files=files))
 seal('render.receipt',dict(root=str(P.cwd()),movie=sha(p),design=sha('design.lock')))
def main():
 a=sys.argv[1]
 film_runtime(a)
 if a=='film-study':return film_engine().study_reference(sys.argv[2],sys.argv[3],*sys.argv[4:])
 if a=='film-audit':
  d=pre();need(d.get('engine')=='liuliang-film-v3','不是电影制作工程')
  path=P('草稿')/d['name']; registered(path)
  import ll_av_gate as av
  need('--authorize-proxy' in sys.argv,'需要已获授权的视听代理')
  av.run(path,P('视听验收'),stage='final',consent=True,project=P('实审工程.json'))
  need(av.verified(path,P('视听验收'),'final'),'实审未通过')
  return
 if a=='resume':
  import creation as c
  if not P('design.lock').exists():
   cfg=read('制作输入.json')
   if not P('导演表.json').exists():c.sources(cfg,sha)
   prepare_sources()
   if cfg.get('engine')=='liuliang-film-v3' and cfg.get('prepareOnly') is True:return
  render_sources()
  c.event('制作草稿','制作完成',file='草稿/'+opened('design.lock')['name'])
  return
 if a=='create':
  import creation
  import studio as api
  return creation.run(api,sys.argv[2])
 if a=='sources':
  import argparse
  args=argparse.ArgumentParser()
  args.add_argument('files',nargs='+')
  args.add_argument('--online',action='store_true')
  args.add_argument('--roles',nargs='+',choices=['voice','video','music','effects'])
  args.add_argument('--intent',default='')
  args.add_argument('--start',type=float,default=0)
  args.add_argument('--seconds',type=float)
  cfg=args.parse_args(sys.argv[2:])
  from source_design import read_source
  data=[read_source(f,cfg.start,cfg.seconds,cfg.intent,cfg.online) for f in cfg.files]
  if cfg.roles:need(len(cfg.roles)==len(data),'文件和声音角色数量不同')
  for i,r in enumerate(data):
   r.update(sha=sha(r['file']),intent=cfg.intent,role=cfg.roles[i] if cfg.roles else ('video' if r['video'] else 'music'))
  save('素材声画设计.json',data)
  print('素材声画设计.json',len(data))
  return
 if a=='lock':return lock(sys.argv[2])
 if a=='voice':return voice()
 if a=='prepare':return prepare_sources()
 if a=='render':return render_sources()
 d=pre();p=P('草稿')/d['name'];need(not p.parent.is_symlink() and not p.is_symlink(),'目录异常')
 need(a=='release','无此入口');registered(p)
 import ll_av_gate as av
 need(av.verified(p,P('视听验收'),'final'),'缺少原有视听验收，保留草稿')
 q=P('正式交付');need(not q.is_symlink(),'目录异常');q.mkdir(exist_ok=True)
 r=opened('production.receipt');tmp=p.with_suffix('.verified')
 with tmp.open('xb') as out,p.open('rb') as src:shutil.copyfileobj(src,out)
 need(sha(tmp)==r['movie'] and not (q/p.name).exists(),'文件变化')
 seal('release.receipt',r);tmp.rename(q/p.name)
def inspect(p,n):
 import cv2 as c,numpy as np
 vf='fps=5,scale=224:126,format=gray'
 design=pre()
 if design.get('ratio')=='9:16':vf='fps=5,scale=126:224,transpose=clock,format=gray'
 elif 'portrait' in design:vf='crop=1080:608:0:656,'+vf
 proc=sp.Popen(['ffmpeg','-v','error','-i',str(p),'-vf',vf,'-f','rawvideo','-'],stdout=sp.PIPE)
 prev=None;rows=[];streak=worst=0
 while True:
  b=proc.stdout.read(224*126)
  if not b:break
  a=np.frombuffer(b,np.uint8).reshape(126,224)
  if prev is not None:
   delta=c.absdiff(a,prev)>6
   grid=delta.reshape(6,21,8,28).mean((1,3))
   pts=c.goodFeaturesToTrack(prev,150,.006,4);res=0
   if pts is not None and len(pts)>7:
    z,ok,_=c.calcOpticalFlowPyrLK(prev,a,pts,None)
    m,inliers=c.estimateAffinePartial2D(pts[ok==1],z[ok==1],ransacReprojThreshold=1.2) if ok.sum()>6 else (None,None)
    if m is not None:res=1-inliers.mean()
   rows.append([delta.mean(),(grid>.02).mean(),res,np.mean(grid[:,[0,-1]])])
   streak=streak+1 if delta.mean()<.004 else 0;worst=max(worst,streak)
  prev=a
 need(proc.wait()==0 and abs(len(rows)-n*5/design.get('fps',30))<3,'输出不完整')
 data=np.array(rows);stats=dict(mean=data.mean(0).tolist(),freeze=worst/5)
 print(stats,flush=True)
 need(worst<20 and stats['mean'][1]>.19 and stats['mean'][2]>.045 and stats['mean'][3]>.015,'静止背景、单源轮播或整体假运镜风险')
 for i in range(0,len(rows)-39,20):
  x=data[i:i+40];need(x[:,1].mean()>.075 and x[:,2].mean()>.012,'局部重复/假运镜 '+str(i/5))
 return stats
if __name__=='__main__':main()
