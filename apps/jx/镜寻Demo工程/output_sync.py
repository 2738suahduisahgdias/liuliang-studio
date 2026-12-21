"""Read-only discovery for the local outputs shelf. Video IDs belong to Watch."""
import base64, hashlib, json, logging, os, re, subprocess, threading, time
from pathlib import Path
from local_catalog import D, connect
from music_index import inspect
from inventory import EXT,app_private

def configured_root(name):
    raw=os.environ.get(name)
    if not raw:return None
    root=Path(raw).expanduser()
    if not root.is_absolute() or '..' in root.parts or app_private(root):
        logging.warning('收集目录配置无效，已停用 %s',name)
        return None
    isolated=os.environ.get('JX_ISOLATED_ROOT')
    if isolated and not root.is_relative_to(Path(isolated)) and not root.is_relative_to(Path(isolated).resolve()):
        return None
    try:
        # macOS aliases /tmp to /private/tmp. Validate the resolved parent too.
        root=root.parent.resolve(strict=True)/root.name
        if isolated and not root.is_relative_to(Path(isolated).resolve()):
            return None
        if root.parent==root or root in (Path.home(),Path('/Users'),Path('/Volumes')):
            return None
        if app_private(root) or root.is_symlink() or not root.is_dir():
            return None
    except (OSError,RuntimeError):
        return None
    return root

ROOT=configured_root('JX_OUTPUTS_ROOT')
DOWNLOADS=configured_root('JX_DOWNLOADS_ROOT')
PREFIX='@downloads/'
if ROOT and DOWNLOADS and (ROOT.is_relative_to(DOWNLOADS) or DOWNLOADS.is_relative_to(ROOT)):
    logging.warning('收集目录重叠，已停用 JX_DOWNLOADS_ROOT')
    DOWNLOADS=None
SOURCES=[(base,prefix) for base,prefix in ((ROOT,''),(DOWNLOADS,PREFIX)) if base is not None]
_scope=hashlib.sha256(json.dumps([(str(base),prefix) for base,prefix in SOURCES]).encode()).hexdigest()[:16]
CACHE=D/'D05'/f'outputs-{_scope}.json'
AUDIO = {'.wav','.mp3','.m4a'}
SUB = {'.srt','.vtt','.ass'}
SKIP = {'node_modules','venv','site-packages','__pycache__'}
META = re.compile(r'^(README|AGENTS|LICENSE|SKILL|DESIGN|CHANGELOG|requirements|source-prompt)$|验收报告|制作大段表|素材任务|素材来源|接入方案|分类方案|QA状态|用户委托|交付验收|原创视觉风格',re.I)

def title(body):
    lines=[s.strip().replace('**','') for s in body.splitlines() if s.strip()]
    for i,line in enumerate(lines[:20]):
        m=re.match(r'^(?:[-#]+\s*)?(?:【标题】|标题|title)\s*(?:[：:]\s*(.*)|$)',line,re.I)
        if m:
            text=m[1] or (lines[i+1] if i+1<len(lines) else '')
            if text:return text.strip(' #"\'')
    for line in lines:
        if line.startswith('# '):return line.strip('# ')
    first=next((s for s in lines if s not in ('---','正文','正文：')), '')
    return re.split(r'(?<=[。！？])',first)[0][:120] or '未命名文案'

def read_json(p,default):
    try:return json.loads(p.read_text())
    except (OSError,ValueError):return default

def pack(items,music):
    data=dict(outputShelf=items,outputMusic=music)
    data['outputRev']=hashlib.sha256((_scope+json.dumps(data,sort_keys=True)).encode()).hexdigest()[:20]
    return data

state=(read_json(CACHE,None) if SOURCES else None) or pack([],{'audio':[],'waves':{}})

_shelf_lock=threading.RLock()
_shelf_file=CACHE.with_name(f'shelf-{_scope}.json')
_view=None

def snapshot(changes=None):
    global _view
    with _shelf_lock:
        raw=state
        if not changes and _view and _view['outputRev'].startswith(raw['outputRev']+'.'):
            return _view
        seeded=bool(SOURCES) and _shelf_file.exists()
        meta=json.loads(_shelf_file.read_text()) if seeded else {'dates':{},'hidden':[]}
        dates=meta['dates']
        hidden=set(meta['hidden'])
        rows=raw['outputShelf']
        paths={x['path'] for x in rows}|{a[2] for a in raw['outputMusic']['audio']}
        if changes:
            if not changes.keys()<={x['path'] for x in rows if x['kind'] in ('文案','字幕')}:
                raise ValueError('invalid selection')
            for p,hide in changes.items():
                (hidden.add if hide else hidden.discard)(p)
            meta['hidden']=sorted(hidden)
        def modified(p):
            if Path(p).is_absolute() or '..' in Path(p).parts:return 0
            try:
                _,path=source(p)
                if app_private(path) or path.resolve()!=path:return 0
                return path.stat().st_mtime_ns//1000000
            except (OSError,ValueError):return 0
        new=paths-dates.keys()
        now=time.time_ns()//1000000
        for i,(mtime,p) in enumerate(sorted((modified(p),p) for p in new)):
            dates[p]=now+i/len(new) if seeded else min(now,mtime)
        if SOURCES and (changes or new or not seeded):
            tmp=_shelf_file.with_suffix('.tmp')
            tmp.write_text(json.dumps(meta,ensure_ascii=False))
            os.replace(tmp,_shelf_file)
        removed=[x for x in rows if x['kind'] in ('文案','字幕') and x['path'] in hidden]
        rev=hashlib.sha256(json.dumps(meta,sort_keys=True).encode()).hexdigest()[:16]
        _view=dict(raw,outputRev=raw['outputRev']+'.'+rev,outputAdded={p:dates[p] for p in paths},
                   outputRoots={k:str(p) for k,p in [('outputs',ROOT),('downloads',DOWNLOADS)] if p},
                   textShelf=[{k:x.get(k) for k in ('kind','path','title')} for x in removed],
                   outputShelf=[x for x in rows if x['path'] not in hidden or x['kind']=='视频'])
        return _view

def change_text(h,url):
    if h.command!='POST' or h.headers.get('Origin')!=url or h.headers.get_content_type()!='application/json':
        return h.send({},code=403)
    try:
        size=int(h.headers.get('Content-Length',0))
        if not 0<size<=2000000:raise ValueError
        data=json.loads(h.rfile.read(size))
        paths,hide=data['paths'],data['hide']
        if type(hide)!=bool or not isinstance(paths,list) or not paths or not all(isinstance(p,str) for p in paths):raise ValueError
        result=snapshot(dict.fromkeys(paths,hide))
    except (KeyError,ValueError,TypeError):
        return h.send({'error':'请刷新后重新选择'},code=400)
    return h.send({'outputs':result})

def recording(i):
    return next((r[1:] for r in state['outputMusic']['audio'] if r[0]==i),None)

def sound(p):
    base=DOWNLOADS if DOWNLOADS and p.is_relative_to(DOWNLOADS) else ROOT
    row=inspect((base,p))
    row[1]='outputs'
    if base==DOWNLOADS:row[2]=PREFIX+row[2]
    row[0]=int(hashlib.sha256(('outputs/'+row[2]).encode()).hexdigest()[:12],16)+100000
    if row[-1]<=0:raise ValueError('duration')
    rate=max(1,min(4000,int(120000/row[-1])))
    buf=subprocess.check_output(['ffmpeg','-nostdin','-loglevel','error','-protocol_whitelist','file','-i',str(p),'-vn','-ac','1','-ar',str(rate),'-f','s8','-'],timeout=90,stderr=subprocess.DEVNULL)
    if not buf:raise ValueError('empty audio')
    b=memoryview(buf).cast('b')
    peaks=[max(map(abs,b[i*len(b)//120:(i+1)*len(b)//120]),default=0) for i in range(120)]
    high=max(1,max(peaks))
    return row,base64.b64encode(bytes(round(255*x/high) for x in peaks)).decode()

def fail(e):raise e
def stamp(p):
    s=p.stat()
    return s.st_size,str(s.st_mtime_ns)

def source(key):
    base,rel=(DOWNLOADS,key[len(PREFIX):]) if key.startswith(PREFIX) else (ROOT,key)
    if not base or not rel or Path(rel).is_absolute() or '..' in Path(rel).parts:
        raise ValueError('未配置收集目录或文件路径无效')
    return base,base/rel

def discover(base,prefix,videos):
    found={}
    if app_private(base):return found
    for folder,dirs,files in os.walk(base,onerror=fail):
        d=Path(folder)
        dirs[:]=[n for n in dirs if n not in SKIP and not n.startswith('.') and not (prefix and (n.endswith('-venv') or (d/n/'pyvenv.cfg').exists())) and not app_private(d/n) and not (d/n).is_symlink()]
        for name in files:
            if name.startswith('.'):continue
            p=d/name
            ext=p.suffix.lower()
            text=ext in ('.txt','.md') and not META.search(p.stem)
            if not (text or ext in AUDIO|SUB or ext[1:] in EXT):continue
            if app_private(p) or p.is_symlink() or not p.is_file():continue
            rel=str(p.relative_to(base))
            if not prefix and rel.startswith(PREFIX):continue
            if text and {'repo','tools'} & set(Path(rel).parts):continue
            found[prefix+rel]=(*stamp(p),videos.get(str(p)))
    return found

def collect(known):
    current={}
    with connect() as c:
        videos={}
        for base,_ in SOURCES:
            videos.update((p,v) for v,p in c.execute("select v,path from media where state in ('ready','shelved') and substr(path,1,?)=?",(len(str(base))+1,str(base)+'/')))
    for base,prefix in SOURCES:
        try:
            if not base.is_symlink() and base.is_dir() and base.resolve()==base:
                dev=base.stat().st_dev
                found=discover(base,prefix,videos)
                if base.stat().st_dev==dev:
                    current.update(found)
                    continue
        except OSError:
            logging.warning('网络收集目录暂时不可用 %s',base)
        # A disconnected source does not mean the user removed its files.
        current.update((k,v) for k,v in known.items() if source(k)[0]==base)
    return current

class Scan:
    def __init__(self):
        self.last={r['path']:None for r in state['outputShelf']}
        self.last.update({r[2]:None for r in state['outputMusic']['audio']})
        self.seen=dict(self.last)
        self.retry={}
    def run(self,watch):
        global state
        if not SOURCES:return
        current=collect(self.last)
        stable={k:v for k,v in current.items() if self.seen.get(k)==v}
        missing=set(self.last)-set(current)-set(self.seen)
        self.seen=current
        if not self.last and not stable and current:return
        items={x['path']:x for x in state['outputShelf']}
        old=state['outputMusic']
        songs={r[2]:(r,old['waves'].get(str(r[0]),'')) for r in old['audio']}
        new=dict(self.last)
        for k in missing:
            items.pop(k,None);songs.pop(k,None);new.pop(k,None)
        for k,s in stable.items():
            if self.last.get(k)==s or self.retry.get((k,s),0)>time.monotonic():continue
            base,p=source(k)
            ext=p.suffix.lower()
            try:
                if app_private(p) or base.is_symlink() or p.resolve()!=p:continue
                if ext in AUDIO:
                    if k not in songs or tuple(songs[k][0][3:5])!=s[:2]:
                        row,peaks=sound(p)
                        if stamp(p)!=s[:2]:continue
                        songs[k]=(row,peaks)
                elif ext in SUB or ext in ('.md','.txt'):
                    body=p.read_text(encoding='utf-8-sig')
                    if stamp(p)!=s[:2]:continue
                    ocr=base==DOWNLOADS and p.name=='字幕OCR稿.md'
                    sub=ocr or ext in SUB
                    label=p.name if sub else title(body)
                    if base==DOWNLOADS and p.name=='文案.txt' and label.startswith(('口播转写','原分享文案')):label=p.parent.name
                    if ocr:label=p.parent.name+' · 字幕 OCR'
                    items[k]=dict(kind='字幕' if sub else '文案',path=k,body=body,title=label)
                elif s[2]:
                    items[k]=dict(kind='视频',path=k,v=s[2])
                else:
                    items.pop(k,None)
                    for root in list(watch.volumes):
                        if p.is_relative_to(root):
                            watch.enqueue(root,p,'outputs 自动同步')
                            break
                new[k]=s
            except (ValueError,OSError,subprocess.SubprocessError):
                self.retry[k,s]=time.monotonic()+120
                logging.warning('outputs 文件待重试 %s',k)
        if new==self.last:return
        music=dict(audio=[r for r,w in songs.values()],waves={str(r[0]):w for r,w in songs.values()})
        result=pack(list(items.values()),music)
        if state!=result or not CACHE.exists():
            tmp=CACHE.with_suffix('.tmp')
            tmp.write_text(json.dumps(result,ensure_ascii=False))
            os.replace(tmp,CACHE)
            state=result
            snapshot()
        self.last=new
def start(watch):
    if not SOURCES:return
    def loop():
        scan=Scan()
        while True:
            try:scan.run(watch)
            except Exception:logging.exception('outputs 同步失败')
            time.sleep(6)
    threading.Thread(target=loop,daemon=True,name='outputs').start()
