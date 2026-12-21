"""Only indexed IDs may select inputs. Exports always go into a fresh directory."""
from pathlib import Path
import json, os, re, subprocess, tempfile, shutil, threading, math, sqlite3, sys
from local_catalog import D,connect,OLD,safe
import library_api as lib
lock=threading.BoundedSemaphore(2)
def source(v):
 if type(v)!=int:raise ValueError('请选择一个视频')
 if str(v) in OLD:
  path,_,stamp=OLD[str(v)]
  with sqlite3.connect((D/'sample.sqlite').as_uri()+'?mode=ro&immutable=1',uri=True) as c:
   dur=c.execute('select dur from videos where id=?',(v,)).fetchone()[0]
 else:
  row=lib.pathinfo(v)
  if not row:raise ValueError('视频未入库')
  path,stamp,dur=row['path'],row['stamp'],row['dur']
 if not safe(path,stamp):raise ValueError('原片离线或已变动，请重新连接并检查目录')
 return path,dur
def ff(p,a,b,*args):
 return subprocess.run(['ffmpeg','-v','error','-nostdin','-n','-threads','2','-filter_threads','1','-protocol_whitelist','file,pipe','-ss',str(a),'-t',str(b-a),'-i',p,*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=900).stdout
def segment(data):
 p,dur=source(data['v'])
 a,b=float(data.get('a',0)),float(data.get('b',dur))
 if not 0<=a<b<=dur+.01 or b-a>1800:raise ValueError('请将选区设在片内，每次不超过 30 分钟')
 return p,a,b
def parse(text,dur):
 rows=[]
 for chunk in re.split(r'\n\s*\n',text.replace('\r','').strip()):
  m=re.search(r'(?m)^\s*((?:\d+:)?\d+:\d+[,.]\d+)\s+-->[^\n]*\n([\s\S]+)',chunk)
  if not m:continue
  t=0.
  for part in m[1].replace(',','.').split(':'):t=60*t+float(part)
  if 0<=t<dur:rows.append(dict(t=t,text=m[2].strip()[:2000]))
 if not rows:raise ValueError('没有片内有效字幕，请选择 UTF-8 的 SRT 或 WebVTT 文件')
 return rows
def save(v,kind,rows,a,b):
 with connect() as c:
  c.execute('create table if not exists evidence(v integer,kind text,t real,body text,primary key(v,kind,t))')
  c.execute('delete from evidence where v=? and kind=? and t>=? and t<?',(v,kind,a,b))
  c.executemany('insert or replace into evidence values(?,?,?,?)',[(v,kind,r['t'],r['text'][:2000]) for r in rows])
def evidence(q=None,v=None):
 with connect() as c:
  if not c.execute("select 1 from sqlite_master where name='evidence'").fetchone():return []
  clause,args=('v=?',(v,)) if v is not None else ('instr(lower(body),lower(?))>0',(q,))
  return [dict(r) for r in c.execute('select v,t,kind,body from evidence where '+clause+' order by v,t limit 500',args)]
def _ll8_dir():
 # Only the operator may select executable code. Nothing from the HTTP request
 # can select an entry point, a review record or a Python module.
 value=os.environ.get('JX_LL8_DIR','')
 if not value:raise ValueError('未配置 JX_LL8_DIR，请安装可信的刘量视听核验组件后再试。')
 directory=Path(value).expanduser()
 if not directory.is_absolute() or directory.is_symlink() or not directory.is_dir():
  raise ValueError('请将 JX_LL8_DIR 指向已安装的核验组件目录。')
 directory=directory.resolve()
 for name in ('ll_av_gate.py','ll_av_reader.py','ll_av_six.py','ll_rules28.py','ll_entry.py'):
  path=directory/name
  if path.is_symlink() or not path.is_file():raise ValueError('刘量视听核验组件不完整，请检查 JX_LL8_DIR。')
 return directory

def _review(path,folder,stage,data,**interval):
 if data.get('avConsent') is not True:
  raise ValueError('未审核。请先允许本次向模型发送所选片段的画面与声音。')
 try:
  import ll_av_gate as av
 except ImportError as e:
  raise ValueError('未安装视听核验组件，不能交付选片') from e
 folder.mkdir(mode=0o700,parents=True,exist_ok=True)
 report=av.run(Path(path),folder,stage=stage,consent=True,**interval)
 if not report or report.get('issues'):
  raise ValueError('视听核验未通过，请调整选区后重试。'+str((report or {}).get('summary',''))[:110])
 if not av.verified(Path(path),folder,stage=stage,**interval):
  raise ValueError('交付文件与验收记录不符，已停止导出。')
 return report

def _deliver(p,a,b,data,root):
 # Only the production entry may release a registered, reviewed whole draft.
 # Run it in a separate process because its verification changes cwd.
 entry=_ll8_dir()/'ll_entry.py'
 draft=Path(p)
 if a!=0 or abs(b-source(data['v'])[1])>.01 or draft.parent.name!='草稿':
  raise ValueError('请先在刘量统一制作入口完成选区制作和验收，再选择已登记的完整草稿放行。')
 project=draft.parent.parent
 destination=project/'正式交付'/draft.name
 if not project.is_relative_to(root.resolve()) or draft.resolve()!=draft or destination.parent.is_symlink():
  raise ValueError('仅支持 JX_EXPORT_ROOT 下已登记的刘量制作工程。')
 if destination.exists() or destination.is_symlink():
  raise ValueError('已存在交付版本，请在统一制作入口另开版本。')
 if segment(data)!=(p,a,b):raise ValueError('原片已变更，请重新核验。')
 # The draft must match the production receipt before release. Verify the
 # actual release receipt again before reporting success to the browser.
 dispatch="""import importlib.util,sys
entry,draft,output=sys.argv[1:]
spec=importlib.util.spec_from_file_location('ll_entry',entry)
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
if module.gate(draft) is not True:raise ValueError()
sys.argv=[entry,'release']
module.studio().main()
if module.gate(output) is not True:raise ValueError()
"""
 try:
  subprocess.run([sys.executable,'-I','-B','-c',dispatch,str(entry),str(draft),str(destination)],
    cwd=project,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True,timeout=900)
 except (OSError,subprocess.SubprocessError) as e:
  raise ValueError('刘量统一制作入口未确认放行，请检查安装、制作锁、工程记录与本版视听验收。') from e
 if not destination.is_file() or destination.is_symlink():raise ValueError('未取得正式交付文件。')
 return dict(path=str(destination),reviewed=True,stage='final',repaired=False,reviewDir=str(project/'视听验收'))

def _release(p,a,b,data,export):
 import hashlib
 if data.get('avConsent') is not True:
  raise ValueError('未授权视听核验，仍可检索、预览或导出研究清单。')
 if export:_ll8_dir()
 root=Path(os.environ.get('JX_EXPORT_ROOT',D.parent/'导出')).expanduser()
 isolated=os.environ.get('JX_ISOLATED_ROOT')
 if not root.is_absolute() or root.is_symlink() or (isolated and root!=D.parent/'导出' and not root.resolve().is_relative_to(Path(isolated).resolve())):
  raise ValueError('请设置有效的 JX_EXPORT_ROOT 导出目录')
 if export:return _deliver(p,a,b,data,root)
 ref=hashlib.sha256(json.dumps([data['v'],str(p),a,b]).encode()).hexdigest()
 evidence=Path(tempfile.mkdtemp(prefix='run-',dir=_review_root(root,ref)))
 source_report=_review(p,evidence/'source','source',data,start=a,seconds=b-a)
 if segment(data)!=(p,a,b):raise ValueError('原片已变更，请重新核验。')
 return dict(reviewed=True,stage='source',summary=source_report.get('summary',''))

def _review_root(root,ref):
 folder=root/'.av-reviews'/ref
 folder.mkdir(mode=0o700,parents=True,exist_ok=True)
 return folder

def perform(op,data):
 if op=='checkurl':return check_url(data['url'])
 if op=='cache':return cache(data['v'])
 if op=='fingerprint':
  v=data['v'];h=fingerprint(v)
  with connect() as c:c.execute('insert or replace into control values(?,?)',('fp:'+str(v),h))
  return dict(hash=h)
 if op=='relink':return link_copy(data['v'],data['peer'])
 if op in ('preflight','scan'):
  import content_api,inventory
  raw=data['path'].strip()
  if not raw:raise ValueError('请输入目录的完整路径')
  p=Path(raw).expanduser()
  isolated=os.environ.get('JX_ISOLATED_ROOT')
  if '..' in p.parts or inventory.app_private(p) or (isolated and not p.is_relative_to(Path(isolated)) and not p.is_relative_to(Path(isolated).resolve())):
   raise ValueError('请选择允许扫描的目录')
  try:p=p.resolve(strict=True)
  except (OSError,RuntimeError):raise ValueError('目录不存在或不可读')
  watch=content_api.watch
  root=next((r for r in list(watch.volumes) if p.is_relative_to(r) and inventory.allowed(p,r)),None)
  if not p.is_dir() or root is None:raise ValueError('请选择已连接的受监视目录，不支持系统或隐藏目录')
  if op=='scan':
   watch.enqueue(root,p,'指定目录补扫')
   return dict(ok=True)
  result=inventory.scan(root,save=False,start=p)
  return dict(files=len(result['files']),blocked=len(result['issues']),known=sum(r[0] in watch.signature for r in result['files']))
 if op=='status':
  usage=shutil.disk_usage(D)
  with connect() as c:fail=c.execute("select count(*) from progress where status like '%error'").fetchone()[0]
  return dict(free=usage.free,failed=fail,models=[p.name for root in [D/'D06/models',D.parent/'镜寻/models'] for p in root.glob('*') if p.suffix in ('.onnx','.bin') and not p.name.startswith('.')])
 if op=='retry':
  with connect() as c:n=c.execute("delete from progress where status in ('decode_error','cover_error')").rowcount
  lib.wake.set();return dict(count=n)
 if op=='list':return dict(rows=evidence(v=data['v']))
 if op=='sub':
  p,dur=source(data['v']);rows=parse(data['text'],dur);save(data['v'],'字幕',rows,0,dur);return dict(rows=rows)
 if op in ('review','export') and data.get('avConsent') is not True:
  raise ValueError('未授权视听核验，仍可检索、预览或导出研究清单。')
 p,a,b=segment(data)
 if op=='refine':return refine(data['v'],p,a,b)
 if op in ('review','export'):return _release(p,a,b,data,op=='export')
 if op=='ocr':
  rows=json.loads(subprocess.check_output([str(D/'D07/vision'),p,str(a),str(b),str(max(1,(b-a)/180))],timeout=900))
  save(data['v'],'画面文字',rows,a,b)
 elif op=='speech':
  from pywhispercpp.model import Model
  import numpy as np
  pcm=ff(p,a,b,'-vn','-ac','1','-ar','16000','-f','f32le','pipe:1')
  audio=np.frombuffer(pcm,dtype='<f4')
  if not voice_candidate(audio):
   return dict(rows=[],message='仅检测到静音或稳定纯音，未生成转写')
  model=Model(str(D/'D06/models/ggml-base.bin'),n_threads=3,print_progress=False)
  rows=[dict(t=a+s.t0/100,text=s.text.strip()) for s in model.transcribe(audio.copy(),language='auto') if s.text.strip() and a+s.t0/100<b]
  save(data['v'],'对白',rows,a,b)
 elif op=='shots':
  raw=ff(p,a,b,'-an','-vf','fps=2,scale=96:54','-pix_fmt','gray','-f','rawvideo','pipe:1')
  import numpy as np
  x=np.frombuffer(raw,'u1').reshape(-1,54,96).astype('f')
  if not len(x):raise ValueError('请扩大区间后重试')
  delta=np.abs(np.diff(x,axis=0)).mean((1,2))
  starts=[0]+list(np.flatnonzero(delta>33)+1)
  rows=[]
  for lo,hi in zip(starts,starts[1:]+[len(x)]):
   sample=x[lo:hi]
   sharp=np.abs(np.diff(sample,axis=2)).mean()
   motion=delta[lo:hi-1].mean() if hi-lo>1 else 0
   rows.append(dict(t=a+float(lo)/2,text=f'{min(b,a+float(hi)/2):.2f} 秒结束 · 平均亮度 {sample.mean():.1f}/255 · 画面变化 {motion:.1f} · 水平细节 {sharp:.1f}'))
  save(data['v'],'分镜',rows,a,b)
 else:raise ValueError('操作不存在')
 return dict(rows=rows)
def handle(h,url,op):
 if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':return h.send({},code=403)
 if not lock.acquire(False):return h.send({'error':'已有两个任务，请稍后重试'},code=429)
 try:
  n=int(h.headers.get('Content-Length','0'))
  if not 1<=n<=2_000_000:return h.send({},code=413)
  d=json.loads(h.rfile.read(n))
  if not isinstance(d,dict):raise ValueError('请求格式错误')
  return h.send(perform(op,d))
 except (ValueError,KeyError,AttributeError,TypeError) as e:return h.send({'error':str(e)[:640 if op=='export' else 180]},code=400)
 except Exception as e:
  print(type(e).__name__,op,file=sys.stderr,flush=True)
  return h.send({'error':'处理失败，请检查磁盘空间、音视频轨、模型或读取权限'},code=422)
 finally:lock.release()

def check_url(url):
 import urllib.parse,socket,ipaddress
 parsed=urllib.parse.urlsplit(url)
 if parsed.scheme!='https' or parsed.username or parsed.password or parsed.port not in (None,443) or not parsed.hostname:
  raise ValueError('只检查无登录信息的 HTTPS 链接')
 host=parsed.hostname.encode('idna').decode()
 if not re.fullmatch('[A-Za-z0-9.-]+',host):raise ValueError('无效域名')
 ip=next((x[4][0] for x in socket.getaddrinfo(host,443,socket.AF_INET) if ipaddress.ip_address(x[4][0]).is_global),None)
 if not ip:raise ValueError('不检查内网链接')
 result=subprocess.run(['curl','-q','-s','--noproxy','*','-I','--proto','=https','--resolve',f'{host}:443:{ip}','--max-time','12','-o','/dev/null','-w','%{http_code}','--',url],stdout=subprocess.PIPE,timeout=15)
 return dict(status=int(result.stdout or 0))

def cache(v):
 p,dur=source(v)
 if dur>1800:raise ValueError('超过 30 分钟，请先选择区间导出')
 if shutil.disk_usage(D).free<10*1024**3:raise ValueError('剩余空间低于 10 GB')
 target=D/'D05'/'offline'
 target.mkdir(exist_ok=True)
 with tempfile.TemporaryDirectory(dir=target) as temp:
  out=Path(temp)/'cache.mp4'
  ff(p,0,dur,'-map','0:v:0','-map','0:a:0?','-vf','scale=min(640\\,iw):-2','-pix_fmt','yuv420p','-c:v','libx264','-threads','2','-preset','veryfast','-crf','26','-c:a','aac','-movflags','+faststart',str(out))
  out.replace(target/f'{v}.mp4')
 return dict(ok=True)
def fingerprint(v):
 import hashlib
 p,d=source(v)
 before=os.stat(p)
 with open(p,'rb') as f:h=hashlib.file_digest(f,'sha256').hexdigest()
 if os.stat(p).st_mtime_ns!=before.st_mtime_ns:raise ValueError('文件已变动')
 return h
def link_copy(v,peer):
 if not all(type(n)==int and n>100000 for n in [v,peer]) or v==peer:raise ValueError('请选择另一条本机记录')
 row=lib.pathinfo(v)
 if not row or safe(row['path'],row['stamp']):raise ValueError('只有已离线的原记录可以重连')
 with connect() as c:
  old=c.execute('select val from control where k=?',('fp:'+str(v),)).fetchone()
 if not old:raise ValueError('原视频缺少已验证的指纹，请先连接原盘并建立指纹')
 if old[0]!=fingerprint(peer):raise ValueError('文件内容不一致，未更改关联')
 with connect() as c:c.execute('insert or replace into control values(?,?)',('alias:'+str(v),str(peer)))
 return dict(ok=True)


def voice_candidate(samples):
 # Reject silence and sustained calibration tones before speech recognition.
 import numpy as np
 n=len(samples)//1600
 if not n:return False
 windows=samples[:n*1600].reshape(n,1600)
 # Bounded memory for long segments.
 window=np.hanning(1600)
 for i in range(0,n,256):
  chunk=windows[i:i+256]
  audible=chunk[np.max(np.abs(chunk),axis=1)>.002]
  if len(audible):
   power=np.abs(np.fft.rfft(audible*window,axis=1))**2
   top=np.partition(power,-4,axis=1)[:,-4:].sum(axis=1)
   if np.count_nonzero(top<.985*power.sum(axis=1))>=min(2,n):return True
 return False

def refine(v,p,a,b):
 # Additional second-level keyframes without changing the automatic sampling pass.
 import core,io,content_api
 from PIL import Image
 if v<=100000:raise ValueError('旧库片段请使用原有索引点')
 if b-a>90:raise ValueError('精细采样每次最多 90 秒')
 first=math.ceil(a)
 if first>=b:raise ValueError('区间中没有整秒时间点')
 raw=ff(p,first,b,'-an','-vf','fps=1:round=up,scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2','-pix_fmt','rgb24','-f','rawvideo','pipe:1')
 stride=320*180*3
 with connect() as c:known={r[0] for r in c.execute('select t from frames where v=?',(v,))}
 frames={first+i:Image.frombytes('RGB',(320,180),raw[i*stride:(i+1)*stride]) for i in range(len(raw)//stride) if first+i<b and first+i not in known}
 rows=[]
 if frames:
  model=core.CLIP()
  for i in range(0,len(frames),6):
   times=list(frames)[i:i+6]
   vectors=model.images([frames[t] for t in times])
   with connect() as c:
    for t,vector in zip(times,vectors):
     buf=io.BytesIO();frames[t].save(buf,'JPEG',quality=82)
     if c.execute("insert or ignore into frames(v,t,jpg,vec) select ?,?,?,? where exists(select 1 from media where v=? and state='ready')",(v,t,buf.getvalue(),vector.astype('<f4').tobytes(),v)).rowcount:
      rows.append(dict(t=t,text='已加入精细索引'))
  content_api.notify(True)
 return dict(rows=rows,message='该范围已有索引，或没有更多完整画面')
