"""One-shot local user video discovery. No network or source writes."""
from pathlib import Path
import os,stat,json,collections,concurrent.futures,time
D=Path(__file__).resolve().parent
EXT=set('mp4 m4v mov mkv avi mpv mpeg mpg m2v webm wmv mts m2ts 3gp 3g2 3gpp 3gpp2 flv f4v mxf vob ogv asf rm rmvb ts m2t m2p mpeg4 mp4v divx dv mod tod vro y4m qt m1v 264 265 h264 h265 hevc r3d braw insv 360 m4s lrf lrv'.split())
IGNORE=set('node_modules .git .venv __pycache__ .Trash .Trashes .Spotlight-V100 .fseventsd .DocumentRevisions-V100 .TemporaryItems $RECYCLE.BIN $Recycle.Bin Caches cache Cache GPUCache SteamLibrary SteamLibrary-mac site-packages DerivedData RenderCache CacheClip'.split())|{'System Volume Information','Render Files','Proxy Media','Optimized Media','System Volume Information','Media Cache Files'}
HOME=Path.home()
roots=[D.parent/'视频']
if os.environ.get('JX_ISOLATED_ROOT'):roots=[Path(os.environ['JX_ISOLATED_ROOT']).resolve()]

# Do not stat or resolve paths in app containers, including cached catalog entries.
def read_rules(c):
 row=c.execute("select val from control where k='folderRules'").fetchone()
 return tuple(json.loads(row[0])) if row else ()
def load_rules():
 import sqlite3
 db=D/'D05/library.sqlite'
 if db.exists():
  with sqlite3.connect(db.as_uri()+'?mode=ro',uri=True,timeout=15) as c:
   if c.execute("select 1 from sqlite_master where name='control'").fetchone():return read_rules(c)
 return ()
rules=load_rules()
def excluded(path):
 s=os.path.normpath(os.fspath(path))
 return any(s==root or s.startswith(root+os.sep) for root in rules)
def app_private(path):
 if excluded(path):return True
 s=os.path.normpath(os.fspath(path)).replace(os.sep,'/').casefold()+'/'
 if '/library/' in s:
  if s.startswith(str(HOME).casefold()+'/library/') or '/users/' in s and '/library/' in s.split('/users/',1)[1] and s.split('/users/',1)[1].split('/',2)[1:2]==['library']:return True
  if any(x in s for x in ('/library/containers/','/library/group containers/','/library/application support/')):return True
 return '.photoslibrary/' in s or '.photolibrary/' in s or '.app/' in s
def allowed(path,root):
 """Same exclusions for initial walks and events coming from inside a subtree."""
 try:parts=path.relative_to(root).parts
 except ValueError:return False
 if (os.name=="nt" and any(n.lower() in ("appdata","windows","programdata","program files","program files (x86)") for n in parts)) or app_private(path) or (root==HOME and parts and parts[0]=='Applications'):return False
 if root.parent==Path('/Volumes') and parts and parts[0] in ('Windows','Program Files','Program Files (x86)','ProgramData','Recovery','TEMP','Documents and Settings'):return False
 if root.parent==Path('/Volumes') and parts and parts[0] in ('AppSupport','Dependencies','Logs','Temporary'):return False
 if path.is_relative_to(D) or path.is_relative_to(D.parent/'镜寻'):return False
 for i,name in enumerate(parts):
  if name.startswith('.') or name in IGNORE or name.lower().endswith(('.app','.framework','.bundle','.kext','.plugin','.pkg','.vst','.vst3','.sparsebundle')):return False
  if i and parts[i-1].endswith('.photoslibrary') and name not in ('originals','Masters'):return False
  if name=='AppData' and i>=2 and parts[i-2]=='Users':return False
 return True

def record(path,stats=None):
 if app_private(path):return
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
     if e.name.startswith('.') or e.name in IGNORE or app_private(e.path):continue
     try:
      if e.is_symlink() or (os.name=='nt' and e.is_dir(follow_symlinks=False) and Path(e.path).is_junction()):continue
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
 data=dict(files=paths,issues=issues,stats=stats,root=str(root))
 if save:(D/'D05'/('scan-'+root.name+'.json')).write_text(json.dumps(data,ensure_ascii=False))
 return data
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(5) as pool:allroots=list(pool.map(scan,roots))
 print('total',sum(len(r['files']) for r in allroots))


def nas():
 if os.environ.get('JX_ISOLATED_ROOT'):return []
 config=D/'nas.json'
 if not config.exists():return []
 return [Path(x) for x in json.loads(config.read_text()) if isinstance(x,str) and Path(x).parent==Path('/Volumes') and Path(x).is_mount() and '..' not in Path(x).parts]

# Path-only classification. Never resolve, open or stat a protected package.
def resource_kind(path,choice=None):
 p='/'+str(path).replace('\\','/').casefold().strip('/')
 if app_private(path):
  if '/mobile documents/' in p and '/library/' in p.split('/mobile documents/',1)[1]:return 'iCloud 工程备份'
  return '受保护的资料库'
 if choice=='ordinary':return ''
 if choice=='project':return '手动归类'
 if '/web/react-dist/library/' in p:return '网站运行资源'
 if '/webapp/public/library/' in p:return '网站源码资源'
 if any(x in p for x in ('/node_modules/','/site-packages/','/vendor/bundle/','/webapp/public/','/web/react-dist/','/src/assets/','/public/assets/','/dist/assets/','/build/static/','/web/static/','/assets.xcassets/')):return '开发工程资源'
 if any(x in p for x in ('/contents/resources/','/applications/','/browser/extensions/','/chrome/extensions/','/extensions/','/backend/assets/samples/','.framework/','.bundle/','.plugin/')):return '软件内置资源'
 return ''
