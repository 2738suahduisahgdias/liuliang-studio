"""One-shot local user video discovery. No network or source writes."""
from pathlib import Path
import os,stat,json,collections,concurrent.futures,time
D=Path(__file__).resolve().parent
EXT=set('mp4 m4v mov mkv avi mpv mpeg mpg m2v webm wmv mts m2ts 3gp 3g2 3gpp 3gpp2 flv f4v mxf vob ogv asf rm rmvb ts m2t m2p mpeg4 mp4v divx dv mod tod vro y4m qt m1v 264 265 h264 h265 hevc r3d braw insv 360 m4s lrf lrv'.split())
IGNORE=set('node_modules .git .venv __pycache__ .Trash .Trashes .Spotlight-V100 .fseventsd .DocumentRevisions-V100 .TemporaryItems $RECYCLE.BIN $Recycle.Bin Caches cache Cache GPUCache SteamLibrary SteamLibrary-mac site-packages DerivedData RenderCache CacheClip'.split())|{'System Volume Information','Render Files','Proxy Media','Optimized Media','System Volume Information','Media Cache Files'}
HOME=Path.home()
roots=[D.parent/'视频']
if os.environ.get('JX_ISOLATED_ROOT'):roots=[Path(os.environ['JX_ISOLATED_ROOT']).resolve()]

LIBS=('CloudStorage','Mobile Documents','Containers','Group Containers','Application Support')
def allowed(path,root):
 """Same exclusions for initial walks and events coming from inside a subtree."""
 try:parts=path.relative_to(root).parts
 except ValueError:return False
 if root==HOME and parts and (parts[0]=='Applications' or (parts[0]=='Library' and (len(parts)<2 or parts[1] not in LIBS))):return False
 if root==Path('/Volumes/BOOTCAMP') and parts and parts[0] in ('Windows','Program Files','Program Files (x86)','ProgramData','Recovery','TEMP','Documents and Settings'):return False
 if root==Path('/Volumes/Workspace') and parts and parts[0] in ('AppSupport','Dependencies','Logs','Temporary'):return False
 if path.is_relative_to(D) or path.is_relative_to(D.parent/'镜寻'):return False
 for i,name in enumerate(parts):
  if name.startswith('.') or name in IGNORE or name.lower().endswith(('.app','.framework','.bundle','.kext','.plugin','.pkg','.vst','.vst3','.sparsebundle')):return False
  if i and parts[i-1].endswith('.photoslibrary') and name not in ('originals','Masters'):return False
  if name=='AppData' and parts[max(0,i-2):i]==('Users','LocalUser'):return False
 return True

def record(path,stats=None):
 suffix=path.suffix[1:].lower()
 if suffix not in EXT or suffix=='m4s':return
 st=path.lstat()
 if not stat.S_ISREG(st.st_mode):return
 if getattr(st,'st_flags',0)&0x40000000:
  if stats is not None:stats['cloud']+=1
  return
 if suffix in ('ts','mod'):
  with open(path,'rb') as f:t=f.read(600)
  if not (t[:3]==b'\0\0\1' or len(t)>410 and any(t[i]==t[i+n]==t[i+n*2]==71 for i,n in [(0,188),(4,192),(0,192),(0,204)])):return
 return [str(path),st.st_size,str(st.st_mtime_ns),st.st_dev,st.st_ino]

def scan(root,save=True,*,start=None,emit=None,abort=None):
 root=Path(root);paths=[];issues=[];stats=collections.Counter()
 def walk(p):
  try:
   with os.scandir(p) as entries:
    for e in entries:
     if abort and abort():return
     if e.name.startswith('.') or e.name in IGNORE:continue
     try:
      if e.is_symlink():continue
      if e.is_dir(follow_symlinks=False):
       q=Path(e.path)
       if allowed(q,root) and not getattr(e.stat(follow_symlinks=False),'st_flags',0)&0x40000000:walk(q)
      elif e.name.rsplit('.',1)[-1].lower() in EXT:
       row=record(Path(e.path),stats)
       if row:
        if emit:emit(row)
        else:paths.append(row)
     except OSError as ex:issues.append([str(ex.filename),ex.errno])
  except OSError as ex:issues.append([str(ex.filename),ex.errno])
 p=Path(start) if start else root
 if not allowed(p,root) or p.is_symlink() or os.path.realpath(p)!=str(p):return dict(files=[],issues=[],stats=stats,root=str(root))
 walk(p)
 if p==root==HOME:
  for sub in LIBS:
   q=HOME/'Library'/sub
   if q.is_dir() and not q.is_symlink():walk(q)
 data=dict(files=paths,issues=issues,stats=stats,root=str(root))
 if save:(D/'D05'/('scan-'+root.name+'.json')).write_text(json.dumps(data,ensure_ascii=False))
 return data
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(5) as pool:allroots=list(pool.map(scan,roots))
 print('total',sum(len(r['files']) for r in allroots))

def nas():
 config=D/'nas.json'
 if not config.exists():return []
 return [Path(x) for x in json.loads(config.read_text()) if isinstance(x,str) and Path(x).parent==Path('/Volumes') and Path(x).is_mount() and '..' not in Path(x).parts]
