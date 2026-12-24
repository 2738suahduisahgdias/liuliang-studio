from core import *
from search import Search
import jxlock as fcntl, mimetypes, re, secrets, webbrowser, traceback
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qs

PORT=int(os.getenv('JX_PORT','17863'))
HOST='127.0.0.1'
URL=f'http://{HOST}:{PORT}'
TOKEN=secrets.token_hex(24)
events=threading.Event()
halt=threading.Event()
issues=[]
lock=threading.Lock()
engine=None
indexing=False
def monitor():
    global issues,indexing
    with open(BASE/'.worker','a') as f:
        while not halt.is_set():
            try:
                fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:
                halt.wait(2)
                continue
            try:
                if setting('pause')!='1':
                    indexing=True
                    retry=events.is_set()
                    events.clear()
                    issues=run_index(engine.model,lambda:halt.is_set() or events.is_set() or setting('pause')=='1',lambda msg:setopt('current',msg),retry)
            except Exception as e:
                traceback.print_exc()
                issues=[str(e)]
            finally:
                setopt('current','')
                indexing=False
                fcntl.flock(f,fcntl.LOCK_UN)
            events.wait(90 if setting('pause')!='1' else 2)
            if setting('pause')=='1':events.clear()

def status():
    with connect() as c:
        roots=[]
        for r in c.execute('select * from roots order by id desc'):
            row=dict(r)
            row.update(dict(c.execute("""select count(*) total,count(case when state='ready' then 1 end) ready,
                count(case when available=0 then 1 end) missing,coalesce(sum(dur),0) seconds,
                count(case when state='error' then 1 end) errors from videos where root=?""",(r['id'],)).fetchone()))
            row['online']=Path(r['path']).is_dir()
            roots.append(row)
        failures=[dict(i) for i in c.execute("select path,err from videos where state='error' limit 50")]
        return dict(roots=roots,frames=c.execute('select count(*) from frames').fetchone()[0],
                    stars=c.execute('select count(*) from marks').fetchone()[0],paused=setting('pause')=='1',
                    current=setting('current'),errors=failures,issues=issues)
def op(action,data):
    if action=='pick':
        script='POSIX path of (choose folder with prompt "选择要识别的视频目录")'
        proc=sp.run(['osascript','-e',script],capture_output=True,text=True,timeout=180)
        if proc.returncode and '-128' not in proc.stderr:raise ValueError('无法弹出系统选择框，请直接粘贴目录路径')
        return {'path':proc.stdout.strip()}
    if action=='add':
        path=data['path'].strip()
        if not path or not Path(path).expanduser().is_absolute():raise ValueError('请填写绝对路径')
        p=Path(path).expanduser().resolve()
        recurse=bool(data.get('recursive'))
        if p==BASE or BASE in p.parents or not p.is_dir() or not os.access(p,os.R_OK|os.X_OK):
            raise ValueError('无法读取该目录，请检查路径或硬盘连接')
        with lock,connect() as c:
            for r in c.execute('select * from roots'):
                old=Path(r['path'])
                if old==p or (r['recursive'] and old in p.parents) or (recurse and p in old.parents):
                    raise ValueError('此目录与库内已有扫描范围重叠，请选择独立目录')
            c.execute('insert into roots(path,recursive,step) values(?,?,?)',(str(p),int(recurse),1 if data.get('fine') else 3))
        setopt('pause','0')
        events.set()
    elif action=='scan':
        setopt('pause','0')
        events.set()
    elif action=='pause':
        setopt('pause','1')
    elif action=='fine':
        with connect() as c:c.execute('update roots set step=1 where id=?',(int(data['id']),))
        setopt('pause','0')
        events.set()
    elif action=='remove':
        if setting('current'):raise ValueError('请先暂停识别，待当前批次保存后再移除')
        with connect() as c:c.execute('delete from roots where id=?',(int(data['id']),))
    elif action=='mark':
        with connect() as c:
            row=c.execute('select vid,t from frames where id=?',(int(data['id']),)).fetchone()
            if not row:raise ValueError('索引已更新，请刷新')
            if data['star']:c.execute('insert or replace into marks values(?,?,?)',(*row,time.time()))
            else:c.execute('delete from marks where vid=? and t=?',tuple(row))
    elif action=='show':
        v=getvideo(int(data['id']))
        sp.run(['open','-R',v['path']],check=True)
    else:raise ValueError('未知操作')
    return {'ok':True}

def getvideo(vid):
    with connect() as c:v=c.execute('select * from videos where id=?',(vid,)).fetchone()
    if not v or not Path(v['path']).is_file():raise ValueError('原片不在线，请连接硬盘')
    if stamp(Path(v['path']))!=v['stamp']:raise ValueError('原片已变更，请重新扫描')
    return v

class Handler(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*args):pass
    def handle(self):
        try:super().handle()
        except (ConnectionResetError,BrokenPipeError):pass
    def start(self,mime,size=None,code=200,headers={}):
        self.send_response(code)
        self.send_header('Content-Type',mime)
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'")
        self.send_header('Cache-Control','private, max-age=86400' if mime=='image/jpeg' else 'no-store')
        if size is not None:self.send_header('Content-Length',str(size))
        else:
            self.send_header('Connection','close')
            self.close_connection=True
        for k,v in headers.items():self.send_header(k,v)
        self.end_headers()
    def send(self,data,mime='application/json',code=200,headers={}):
        if isinstance(data,dict):data=json.dumps(data,ensure_ascii=False).encode()
        self.start(mime,len(data),code,headers)
        if self.command!='HEAD':self.wfile.write(data)
    def stream(self,p):
        with open(p,'rb') as f:
            size=os.fstat(f.fileno()).st_size
            a,b=0,size-1
            extra={'Accept-Ranges':'bytes'}
            rng=self.headers.get('Range','')
            if rng:
                m=re.fullmatch(r'bytes=(\d*)-(\d*)',rng)
                if not m or not any(m.groups()):
                    return self.send(b'',code=416,headers={'Content-Range':f'bytes */{size}'})
                first,last=m.groups()
                a=int(first) if first else max(0,size-int(last))
                if first and last:b=min(int(last),b)
                if a>b:return self.send(b'',code=416,headers={'Content-Range':f'bytes */{size}'})
                extra['Content-Range']=f'bytes {a}-{b}/{size}'
            self.start(mimetypes.guess_type(p)[0] if Path(p).suffix.lower() in ('.webm','.mov') else 'video/mp4',b-a+1,206 if rng else 200,extra)
            if self.command=='HEAD':return
            f.seek(a)
            left=b-a+1
            while left:
                raw=f.read(min(left,256*1024))
                if not raw:break
                self.wfile.write(raw)
                left-=len(raw)
    def transcode(self,v,sec):
        cmd=['ffmpeg','-nostdin','-v','error','-threads','3','-ss',str(max(0,min(sec,v['dur']))),'-i',v['path'],'-map','0:v:0','-map','0:a:0?',
             '-vf',"scale='min(1280,iw)':-2",'-c:v','libx264','-preset','ultrafast','-threads','3','-g','25','-pix_fmt','yuv420p','-c:a','aac',
             '-movflags','frag_keyframe+empty_moov+default_base_moof','-f','mp4','-']
        self.start('video/mp4')
        if self.command=='HEAD':return
        with sp.Popen(cmd,stdout=sp.PIPE,stderr=sp.DEVNULL) as proc:
            try:shutil.copyfileobj(proc.stdout,self.wfile,65536)
            finally:proc.kill()
    def request_handler(self):
        if self.headers.get('Host')!=f'{HOST}:{PORT}':return self.send({},code=403)
        loc=urlsplit(self.path)
        route=loc.path
        args={k:v[0] for k,v in parse_qs(loc.query).items()}
        if self.command=='POST':
            self.close_connection=True
            if self.headers.get('Origin')!=URL or self.headers.get('X-JX')!=TOKEN:return self.send({},code=403)
            n=int(self.headers.get('Content-Length',0))
            if not 0<n<20000:return self.send({},code=400)
            return self.send(op(route.removeprefix('/api/'),json.loads(self.rfile.read(n))))
        if route=='/':
            return self.send((BASE/'index.html').read_text().replace('TOKEN_HERE',TOKEN).encode(),'text/html; charset=utf-8')
        if route in ('/app.js','/app.css','/logo.svg'):
            return self.send((BASE/route[1:]).read_bytes(),mimetypes.guess_type(route)[0])
        if route=='/api/health':return self.send({'app':'jingxun'})
        if route=='/api/status':return self.send(status())
        if route=='/api/query':
            return self.send(engine.query(args.get('q',''),int(args.get('root',0)),args.get('scope','all'),int(args.get('video',0)),args.get('order','rank'),max(0,int(args.get('offset',0)))))
        if route=='/api/frame':
            with connect() as c:
                row=c.execute('select f.id,f.vid,f.t,v.path,v.dur,v.w as width,v.h as height,v.step from frames f join videos v on f.vid=v.id where f.id=?',(int(args['id']),)).fetchone()
            if not row:return self.send({'error':'该镜头已不在当前索引中'},code=404)
            return self.send(dict(row))
        if route=='/api/info':
            v=getvideo(int(args['id']))
            return self.send({'online':True,'proxy':bool(v['proxy'] and Path(v['proxy']).is_file())})
        if route=='/thumb':
            with connect() as c:r=c.execute('select jpg from thumbs where id=?',(int(args['id']),)).fetchone()
            if r:return self.send(r[0],'image/jpeg')
        if route in ('/media','/compat'):
            v=getvideo(int(args['id']))
            if route=='/compat':return self.transcode(v,float(args.get('t',0)))
            proxy=v['proxy']
            return self.stream(proxy if args.get('proxy')=='1' and proxy and Path(proxy).is_file() else v['path'])
        self.send({},code=404)
    def do_GET(self):
        try:self.request_handler()
        except (BrokenPipeError,ConnectionResetError):pass
        except (OSError,KeyError,ValueError,sp.SubprocessError) as e:self.send({'error':str(e)},code=400)
        except Exception:
            traceback.print_exc()
            self.send({'error':'处理失败，请检查本地服务日志'},code=500)
    do_POST=do_HEAD=do_GET

if __name__=='__main__':
    import urllib.request
    if '--open' in sys.argv:
        try:
            with urllib.request.urlopen(URL+'/api/health',timeout=2) as resp:
                if json.load(resp)['app']=='jingxun':
                    sp.run(['open',URL])
                    sys.exit(0)
        except Exception:pass
    server=ThreadingHTTPServer((HOST,PORT),Handler)
    init()
    engine=Search(CLIP())
    worker=threading.Thread(target=monitor,daemon=True)
    worker.start()
    print('刘量 · AI 视频素材管理工作台  '+URL+'   按 Control + C 退出',flush=True)
    if '--open' in sys.argv:sp.Popen(['open',URL])
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:
        halt.set()
        events.set()
        worker.join(8)
        server.server_close()
