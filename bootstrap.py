"""刘量 Studio · 用户级依赖管理。只接受已登记的本地应用。"""
from pathlib import Path
import os,sys,platform,subprocess as sp,json,shutil,tarfile,zipfile,hashlib,tempfile,base64,webbrowser,urllib.request,time
import studio
ROOT=Path(__file__).resolve().parent
WIN=os.name=='nt'
ARCH='arm64' if not WIN and platform.machine()=='arm64' else 'x64'
TARGET=('win32' if WIN else 'darwin')+'-'+ARCH
CACHE=(Path(os.environ['LOCALAPPDATA']) if WIN else Path.home()/'Library/Caches')/'LiuLiangStudio'/TARGET
BIN=CACHE/'bin'
UV=os.getenv('LL_UV') or shutil.which('uv')
SPEC=json.loads((ROOT/'runtimes.json').read_text(encoding='utf8'))
REPAIR='--repair' in sys.argv
os.environ.update(PYTHONUTF8='1',PYTHONIOENCODING='utf-8',PYTHONNOUSERSITE='1')
os.chdir(ROOT)
def path(folder):
 os.environ['PATH']=str(folder)+os.pathsep+os.environ.get('PATH','')
def run(*args,where=ROOT):
 sp.run(list(map(str,args)),cwd=where,check=True,timeout=3600)
def fetch(url,file,digest):
 print('下载并校验',url.split('/')[-1],flush=True)
 with urllib.request.urlopen(url,timeout=90) as src,file.open('wb') as f:
  shutil.copyfileobj(src,f)
 with file.open('rb') as f:
  actual=base64.b64encode(hashlib.file_digest(f,'sha512').digest()).decode() if digest.startswith('sha512-') else hashlib.file_digest(f,'sha256').hexdigest()
 if actual!=digest.removeprefix('sha512-'):raise ValueError('校验失败，未使用下载内容')
def node(root,prefix=None):
 name=next(x for x in SPEC['node'] if x.endswith('-'+('win-x64.zip' if WIN else TARGET+'.tar.gz')))
 folder=CACHE/name.split('.tar.gz')[0].removesuffix('.zip')
 home=folder if WIN else folder/'bin'
 exe=home/('node.exe' if WIN else 'node')
 npm=(folder if WIN else folder/'lib')/'node_modules/npm/bin/npm-cli.js'
 if not exe.exists() or not npm.exists() or REPAIR:
  with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
   tmp=Path(tmp);file=tmp/name
   fetch('https://nodejs.org/dist/'+name.split('-')[1]+'/'+name,file,SPEC['node'][name])
   if WIN:
    with zipfile.ZipFile(file) as z:z.extractall(tmp)
   else:
    with tarfile.open(file) as z:z.extractall(tmp,filter='data')
   shutil.copytree(tmp/folder.name,folder,dirs_exist_ok=True)
 path(home)
 if prefix:
  run(exe,npm,'install','--prefix',prefix,'--no-audit','--no-fund','--ignore-scripts','--include=optional','@openai/codex@0.180.0',where=prefix)
  return
 if root is None:return
 pkg=root/'package.json'; deps=json.loads(pkg.read_text(encoding='utf8'))['dependencies']
 marker=root/'node_modules/.studio-platform'
 stamp=TARGET+hashlib.sha256(pkg.read_bytes()).hexdigest()
 def valid():
  return all((root/'node_modules'/k/'package.json').is_file() and json.loads((root/'node_modules'/k/'package.json').read_text(encoding='utf8'))['version']==v for k,v in deps.items())
 if REPAIR or not marker.is_file() or marker.read_text()!=stamp or not valid():
  run(exe,npm,'install','--include=optional','--no-audit','--no-fund','--ignore-scripts',where=root)
  if not valid():raise RuntimeError('前端模块缺失')
  marker.write_text(stamp)
 run(exe,'-e',"require('sharp')" if root.name=='tw' else "require('esbuild').transformSync('1')",where=root)
def media():
 if not shutil.which('ffmpeg') or REPAIR:
  import imageio_ffmpeg
  src=next((Path(imageio_ffmpeg.__file__).parent/'binaries').glob('ffmpeg-*'))
  target=BIN/('ffmpeg.exe' if WIN else 'ffmpeg')
  shutil.copy2(src,target);target.chmod(0o755)
 if not shutil.which('ffprobe') or REPAIR:
  url,digest=SPEC['probe'][TARGET];target=BIN/('ffprobe.exe' if WIN else 'ffprobe')
  with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
   f=Path(tmp)/'probe.tgz';fetch(url,f,digest)
   with tarfile.open(f) as a:
    member=a.getmember('package/'+target.name)
    if not member.isfile():raise ValueError('ffprobe 包格式异常')
    dest=Path(tmp)/target.name
    with dest.open('wb') as out:shutil.copyfileobj(a.extractfile(member),out)
    dest.chmod(0o755);dest.replace(target)
 for cmd in ['ffmpeg','ffprobe']:sp.run([cmd,'-version'],stdout=sp.DEVNULL,check=True,timeout=20)
def install_env(name,packages,version='3.12',binary=False):
 folder=CACHE/name
 py=folder/('Scripts/python.exe' if WIN else 'bin/python')
 if not py.is_file():
  run(UV,'venv','--managed-python','--python',version,folder)
 cmd=[UV,'pip','install','--python',py]
 if binary:cmd+=['--only-binary',':all:']
 if REPAIR:cmd+=['--reinstall']
 run(*cmd,*packages)
 return py

def audio_tools(key):
 print('准备本机音频模型，首次下载可能需要几分钟。',flush=True)
 os.environ.setdefault('HF_HUB_DISABLE_TELEMETRY','1')
 os.environ.setdefault('HF_HUB_DOWNLOAD_TIMEOUT','120')
 torch='2.2.2' if TARGET=='darwin-x64' else ('2.5.1' if key=='tw' else '2.8.0')
 common=['numpy==1.26.4','torch=='+torch,'torchaudio=='+torch]
 if key=='tw':
  exe=install_env('separate311-v1',common+['demucs==4.0.1','setuptools<81'],'3.11')
  run(exe,'-c',"""import torch,hashlib
from pathlib import Path
from demucs.pretrained import get_model
p=Path(torch.hub.get_dir())/'checkpoints'/'955717e8-8726e21a.th'
p.parent.mkdir(exist_ok=True,parents=True)
if not p.exists() or not hashlib.sha256(p.read_bytes()).hexdigest().startswith('8726e21a'):
 torch.hub.download_url_to_file('https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th',str(p),hash_prefix='8726e21a')
get_model('htdemucs').cpu().eval()""")
  os.environ['TW_STEM_PYTHON']=str(exe)
 else:
  exe=install_env('events311-v1',common+['transformers==4.46.3','huggingface-hub>=0.26,<1','safetensors>=0.5,<1','scipy>=1.12,<2'],'3.11',True)
  run(exe,'-c',"""from huggingface_hub import snapshot_download
from transformers import pipeline
p=snapshot_download('MIT/ast-finetuned-audioset-10-10-0.4593',revision='f826b80d28226b62986cc218e5cec390b1096902',allow_patterns=['config.json','preprocessor_config.json','model.safetensors'],force_download=__REPAIR__)
pipeline('audio-classification',model=p,device=-1,model_kwargs={'use_safetensors':True})""".replace('__REPAIR__',str(REPAIR)))
  os.environ['LL_EVENT_PYTHON']=str(exe)

def kimi_tool(key):
 if key in ('tw','pro','brand','edit','yx','cutskills','red') and (REPAIR or not shutil.which('kimi')):
  exe=install_env('kimi312-v1',['kimi-cli==1.52.0'])
  path(exe.parent)
def codex_tool():
 if not shutil.which('codex') or REPAIR:
  # Install the platform-specific native executable without global npm changes.
  prefix=CACHE/'codex-0.180.0'
  def native():
   return next((p for p in prefix.rglob('codex.exe' if WIN else 'codex') if p.is_file() and p.parent.name=='codex' and 'vendor' in p.parts),None)
  if not native() or REPAIR:
   prefix.mkdir(exist_ok=True,parents=True)
   node(None,prefix)
  tool=native()
  if not tool:raise RuntimeError('Codex 可执行文件缺失')
  path(tool.parent)
def optional(label,fn,*args):
 try:fn(*args)
 except Exception as exc:
  errors.append(label)
  print(label,'准备失败',type(exc).__name__,'，对应功能不可用。检查网络后重启或运行修复与诊断。',flush=True)
errors=[]
def compiler():
 exe=install_env('zig312',['ziglang==0.14.1'],binary=True)
 zig=Path(sp.check_output([exe,'-c','import ziglang;print(ziglang.__path__[0])'],text=True).strip())/('zig.exe' if WIN else 'zig')
 if not zig.is_file():raise FileNotFoundError('zig')
 os.environ['LL_ZIG']=str(zig)

def prepare(key):
 errors.clear()
 root=studio.folder(key)
 BIN.mkdir(exist_ok=True,parents=True);path(BIN)
 python=sys.executable
 if key in ('pro','edit','yx','jx','cutskills','tw'):
  folder=CACHE/('python312-'+key+'-v3')
  py=folder/('Scripts/python.exe' if WIN else 'bin/python')
  if not py.exists():run(UV,'venv','--python',sys.executable,folder)
  extra={
   'pro':['psutil>=6,<8','qrcode>=8,<9','yt-dlp>=2025.1.1'],
   'tw':['rapidocr-onnxruntime>=1.4,<2','faster-whisper>=1.1,<2'],
   'edit':['faster-whisper>=1.1,<2','mediapipe==0.10.21','numpy<2','onnxruntime>=1.20,<2','tokenizers>=0.21,<1','scipy>=1.12,<2'],
  }.get(key,[])
  run(UV,'pip','install','--python',py,'--only-binary',':all:',*(['--reinstall'] if REPAIR else []),*extra,'imageio-ffmpeg==0.6.0','Pillow>=10,<14','numpy>=1.26,<3',*(['opencv-python-headless>=4.9,<5','scipy>=1.12,<2'] if key in ('cutskills','yx') else []),*(['onnxruntime>=1.20,<2','tokenizers>=0.21,<1','watchdog>=6,<7','rapidocr-onnxruntime>=1.4,<2','Send2Trash>=1.8.3,<3','pywhispercpp==1.2.0' if TARGET=='darwin-x64' else 'pywhispercpp==1.5.1',*(['pywin32'] if WIN else [])] if key=='jx' else []))
  run(py,'-X','utf8',__file__,'--media',*(['--repair'] if REPAIR else []))
  if key=='jx':
   sp.run([str(py),'-X','utf8','-B',str(root/'镜寻Demo工程/models.py')],check=True,timeout=6000)
  python=py
  path(py.parent)
 if key in ('tw','yx'):node(root)
 if key=='tw':
  optional('Chromium',run,'node',root/'node_modules/playwright/cli.js','install','chromium','--only-shell')
 if key in ('tw','edit'):
  optional('音轨分离' if key=='tw' else '声音事件识别',audio_tools,key)
  optional('语音转录',run,python,'-c',"from faster_whisper.utils import download_model;download_model('small')")
 if key in ('yx','cutskills','edit'):
  optional('C++ 编译器',compiler)
 if key in ('cutskills','edit','pro'):optional('Node.js',node,None)
 optional('Kimi CLI',kimi_tool,key)
 optional('Codex CLI',codex_tool)
 if python!=sys.executable:path(python.parent)
 return python
def reveal(p):
 if WIN:os.startfile(str(p))
 else:run('/usr/bin/open',p)
def extension():
 root=ROOT/'apps/capture'
 if not root.exists():root=ROOT
 print('在 Chrome 或 Edge 扩展管理页打开开发者模式，选择“加载已解压的扩展程序”，选择已打开的文件夹。')
 reveal(root)
 webbrowser.open('https://llmseeding.cn/studio/desk/capture/#install')
def launch(key):
 if key=='capture':return extension()
 if studio.check(key)=='running':return webbrowser.open(studio.address(key))
 if studio.check(key)!='ready':raise RuntimeError('工作台未包含或端口已被其他程序占用，请先关闭冲突的服务。')
 python=prepare(key)
 args=studio.APPS[key][-1]
 print('启动',studio.APPS[key][0],flush=True)
 proc=sp.Popen([python,'-X','utf8','-B',*args],cwd=studio.folder(key))
 for i in range(1800 if key=='jx' else 180):
  if proc.poll()!=None:raise RuntimeError('服务提前退出，请查看上方信息')
  if studio.check(key)=='running':
   webbrowser.open(studio.address(key));break
  time.sleep(.4)
 else:
  proc.terminate();raise RuntimeError('服务未就绪，检查端口与依赖')
 sys.exit(proc.wait())
def diagnose(keys):
 report={'platform':TARGET,'python':platform.python_version(),'apps':{}}
 for k in keys:
  if k=='capture':continue
  try:
   py=prepare(k)
   item={'dependencies':list(errors) or 'OK','service':studio.check(k)}
   if k in ('edit','yx','jx','cutskills'):
    result=sp.check_output([py,'-X','utf8','-c','import json,ll_av_reader as a;print(json.dumps(a.provider_status()))'],cwd=ROOT/'skills/liuliang-review/scripts' if k=='cutskills' else studio.folder(k)/('镜寻Demo工程' if k=='jx' else '.'),timeout=65)
    status=json.loads(result)
    item['AI']={n:status.get(n) for n in ['provider','tier','ready']}
    print(studio.APPS[k][0],item['AI'],'仅检查配置和本地登录态，未上传素材或验证额度。')
    hosts={'openai-api':'api.openai.com','codex':'chatgpt.com','gemini':'generativelanguage.googleapis.com','gemini-api':'generativelanguage.googleapis.com','kimi-api':'api.moonshot.cn','qwen-omni-api':'dashscope.aliyuncs.com'}
    host=hosts.get(status.get('provider'))
    if host:
     import socket,ssl
     try:
      with socket.create_connection((host,443),timeout=6) as sock,ssl.create_default_context().wrap_socket(sock,server_hostname=host):
       item['AI']['tls']='OK'
     except OSError:item['AI']['tls']='unreachable'
     print('AI 网络连通性',item['AI']['tls'],'不代表模型调用成功')
    if not status.get('ready'):print('请参考 快速开始.md 的 AI 接入章节，登录服务商后重试。')
   report['apps'][k]=item
  except Exception as exc:
   report['apps'][k]={'error':type(exc).__name__};print(k,'检查未通过',type(exc).__name__)
 f=ROOT/'Studio-diagnostics.json';f.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
 print('脱敏报告',f);input('按回车关闭')
if __name__=='__main__':
 keys=[k for k in studio.APPS if studio.folder(k).is_dir()]
 if (ROOT/'apps/capture/manifest.json').exists():keys.append('capture')
 if '--media' in sys.argv:media()
 elif '--launch' in sys.argv:launch(sys.argv[sys.argv.index('--launch')+1])
 elif REPAIR:diagnose(keys)
 elif os.getenv('JX_PICK_ROOT')=='1' and 'jx' in keys:launch('jx')
 elif len(keys)==1:launch(keys[0])
 else:studio.main()
