import os, sys, sqlite3, time, json, subprocess as sp, io, threading, functools, shutil
from pathlib import Path
BASE=Path(__file__).resolve().parent
sys.path.insert(0,str(BASE/'.packages'))
os.environ['TOKENIZERS_PARALLELISM']='false'
import numpy as np
from PIL import Image
import onnxruntime as ort
from tokenizers import Tokenizer

DB=BASE/'library.sqlite'
FORMATS={'.mp4','.mov','.m4v','.mkv','.avi','.mts','.m2ts','.webm','.mpg','.mpeg','.flv','.3gp','.mxf'}
def connect():
    c=sqlite3.connect(DB,timeout=30)
    c.row_factory=sqlite3.Row
    c.execute('pragma foreign_keys=on')
    return c

def init():
    with connect() as c:
        c.execute('pragma journal_mode=wal')
        c.executescript("""
        CREATE TABLE IF NOT EXISTS roots(id INTEGER PRIMARY KEY AUTOINCREMENT,path TEXT UNIQUE,recursive INT,step INT DEFAULT 3);
        CREATE TABLE IF NOT EXISTS videos(id INTEGER PRIMARY KEY AUTOINCREMENT,root INT REFERENCES roots ON DELETE CASCADE,path TEXT UNIQUE,
          stamp TEXT,proxy TEXT,dur REAL,w INT,h INT,codec TEXT,step INT,state TEXT,err TEXT,available INT DEFAULT 1);
        CREATE TABLE IF NOT EXISTS frames(id INTEGER PRIMARY KEY AUTOINCREMENT,vid INT REFERENCES videos ON DELETE CASCADE,t INT,vec BLOB, UNIQUE(vid,t));
        CREATE TABLE IF NOT EXISTS thumbs(id INTEGER PRIMARY KEY REFERENCES frames ON DELETE CASCADE,jpg BLOB);
        CREATE TABLE IF NOT EXISTS marks(vid INT REFERENCES videos ON DELETE CASCADE,t INT,created REAL,PRIMARY KEY(vid,t));
        CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,val TEXT);
        """)
def setting(key,default=''):
    with connect() as c:
        r=c.execute('select val from settings where key=?',(key,)).fetchone()
        return r[0] if r else default
def setopt(key,val):
    with connect() as c:
        c.execute('insert or replace into settings values(?,?)',(key,val))

class CLIP:
    def __init__(self):
        opt=ort.SessionOptions()
        opt.intra_op_num_threads=5
        opt.add_session_config_entry('session.intra_op.allow_spinning','0')
        self.net=ort.InferenceSession(str(BASE/'models/model_quantized.onnx'),opt,providers=['CPUExecutionProvider'])
        self.tokenizer=Tokenizer.from_file(str(BASE/'models/tokenizer.json'))
        self.tokenizer.enable_truncation(max_length=52)
        self.tokenizer.enable_padding(pad_id=0,pad_token='[PAD]')
        self.blank=np.zeros((1,3,224,224),np.float32)
        cfg=json.loads((BASE/'models/preprocessor_config.json').read_text())
        self.mean=np.array(cfg['image_mean'],np.float32)
        self.std=np.array(cfg['image_std'],np.float32)
    def run(self,output,pixels,ids,mask):
        opts=ort.RunOptions()
        opts.only_execute_path_to_fetches=True
        x=self.net.run([output],dict(pixel_values=pixels,input_ids=ids,attention_mask=mask),opts)[0]
        return x/np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1.e-8)
    @functools.lru_cache(128)
    def text(self,phrases):
        tok=self.tokenizer.encode_batch(list(phrases))
        return self.run('text_embeds',self.blank,np.array([i.ids for i in tok],np.int64),np.array([i.attention_mask for i in tok],np.int64))
    def images(self,images):
        pix=np.array([np.asarray(im.resize((224,224),Image.Resampling.BICUBIC)) for im in images],np.float32)
        pix=((pix/255.-self.mean)/self.std).transpose(0,3,1,2).copy()
        return self.run('image_embeds',pix,np.array([[101,102]],np.int64),np.ones((1,2),np.int64))

def probe(p):
    cmd=['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height,duration:stream_side_data=rotation:format=duration','-of','json',str(p)]
    meta=json.loads(sp.check_output(cmd,timeout=40,stderr=sp.PIPE))
    v=meta['streams'][0]
    w,h=v['width'],v['height']
    if any(s.get('rotation',0)%180 for s in v.get('side_data_list',[])):w,h=h,w
    return float(v.get('duration') or meta['format']['duration']),w,h,v['codec_name']

def stamp(p):
    s=p.stat()
    return f'{s.st_mtime_ns}/{s.st_size}'
def inspect_file(p):
    dur,w,h,codec=probe(p)
    proxy=''
    for ext in ('.LRF','.lrf'):
        f=p.with_suffix(ext)
        if f.is_file() and not f.is_symlink():
            try:
                d,a,b,k=probe(f)
                if abs(d-dur)<0.5 and abs(w/h-a/b)<0.05 and k=='h264':
                    proxy=str(f)
                    break
            except Exception: pass
    return proxy,dur,w,h,codec

def files(root,recursive):
    def failure(e): raise e
    for d,dirs,names in os.walk(root,onerror=failure):
        dirs[:]=[n for n in dirs if recursive and not n.startswith('.') and Path(d,n)!=BASE and not Path(d,n).is_symlink()]
        for n in sorted(names):
            p=Path(d,n)
            if not n.startswith('.') and p.suffix.lower() in FORMATS and not p.is_symlink() and p.is_file():
                yield p
def discover(root,retry=False):
    rid=root['id']
    paths=list(files(root['path'],root['recursive']))
    with connect() as c:
        old={r['path']:r for r in c.execute('select * from videos where root=?',(rid,))}
        seen=set()
        for p in paths:
            name=str(p)
            seen.add(name)
            st=stamp(p)
            row=old.get(name)
            if not row:
                c.execute("insert or ignore into videos(root,path,stamp,step,state) values(?,?,?,?,'pending')",(rid,name,st,root['step']))
            elif row['stamp']!=st:
                c.execute("delete from videos where id=?",(row['id'],))
                c.execute("insert into videos(root,path,stamp,step,state) values(?,?,?,?,'pending')",(rid,name,st,root['step']))
            elif row['step']!=root['step'] or (retry and row['state']=='error'):
                c.execute("update videos set available=1,step=?,state='pending',err=null where id=?",(root['step'],row['id']))
            elif not row['available']:
                c.execute("update videos set available=1 where id=?",(row['id'],))
        for name in old.keys()-seen:
            c.execute("update videos set available=0 where path=?",(name,))

def sample(video,model,stop):
    vid,step=video['id'],video['step']
    with connect() as c:
        done={r[0] for r in c.execute('select t from frames where vid=?',(vid,))}
    src=video['proxy'] or video['path']
    ratio=video['w']/video['h']
    w,h=(480,max(2,round(480/ratio))) if ratio>=1 else (max(2,round(480*ratio)),480)
    t=0
    while t in done:t+=step
    if t>=video['dur'] and done:return
    cmd=['ffmpeg','-nostdin','-v','error','-threads','3','-ss',str(t),'-i',src,'-map','0:v:0','-an','-vf',
         f'fps=1/{step}:start_time=0:round=up:eof_action=pass,scale={w}:{h}:flags=fast_bilinear','-pix_fmt','rgb24','-f','rawvideo','-']
    with sp.Popen(cmd,stdout=sp.PIPE,stderr=sp.DEVNULL) as proc:
        try:
            while not stop():
                batch=[]
                end=False
                while len(batch)<6:
                    raw=proc.stdout.read(w*h*3)
                    if len(raw)!=w*h*3:
                        end=True
                        break
                    if t not in done and t<video['dur']:
                        batch.append((t,Image.frombytes('RGB',(w,h),raw)))
                    t+=step
                if batch:
                    vec=model.images([im for _,im in batch])
                    with connect() as c:
                        for (sec,im),v in zip(batch,vec):
                            buf=io.BytesIO()
                            im.save(buf,'JPEG',quality=82)
                            fid=c.execute('insert into frames(vid,t,vec) values(?,?,?)',(vid,sec,v.astype('<f4').tobytes())).lastrowid
                            c.execute('insert into thumbs values(?,?)',(fid,buf.getvalue()))
                if end:
                    if proc.wait() or t==0 or video['dur']-t>step:
                        raise ValueError('视频未完整解码，请检查原件后重新扫描')
                    return
        finally:
            if proc.poll() is None:proc.kill()

def run_index(model,stop=lambda:False,report=lambda s:print(s,flush=True),retry=False):
    with connect() as c:roots=list(c.execute('select * from roots'))
    active=[]
    issues=[]
    for r in roots:
        if stop():return issues
        try:
            report('扫描 '+r['path'])
            discover(r,retry)
            active.append(r['id'])
        except OSError as e:issues.append(str(e))
    with connect() as c:
        queue=[v for v in c.execute("select * from videos where available=1 and state='pending' order by id desc") if v['root'] in active]
    for v in queue:
        if stop():break
        try:
            report(Path(v['path']).name)
            info=inspect_file(Path(v['path']))
            with connect() as c:
                c.execute('update videos set proxy=?,dur=?,w=?,h=?,codec=? where id=?',(*info,v['id']))
                row=c.execute('select * from videos where id=?',(v['id'],)).fetchone()
            if row is None:continue
            try:sample(row,model,stop)
            except ValueError:
                if not row['proxy']:raise
                sample(dict(row,proxy=''),model,stop)
            if stop():break
            with connect() as c:c.execute("update videos set state='ready',err=null where id=?",(v['id'],))
        except Exception as e:
            report('失败 '+str(e))
            with connect() as c:c.execute("update videos set state='error',err=? where id=?",(str(e),v['id']))
    return issues

if __name__=='__main__':
    import jxlock as fcntl
    lock=open(BASE/'.worker','a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    init()
    for path in sys.argv[1:]:
        with connect() as c:c.execute('insert or ignore into roots(path,recursive) values(?,0)',(str(Path(path).resolve()),))
    def report(msg):
        print(time.strftime('%T'),msg,flush=True)
        setopt('current',msg)
    try:print(run_index(CLIP(),lambda:setting('pause')=='1',report))
    finally:setopt('current','')
