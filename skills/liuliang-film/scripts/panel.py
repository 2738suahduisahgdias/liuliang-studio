"""Loopback-only production console. Uploaded inputs never become commands."""
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from pathlib import Path as P
import json,secrets,sys,threading,subprocess as sp,time,os,webbrowser,shutil,re,mimetypes
ROOT=P(__file__).resolve().parent
from film_paths import JOBS
JOBS.mkdir(parents=True,exist_ok=True,mode=0o700)
PORT=int(os.getenv('LL_FILM_PORT','18746'))
HOST='127.0.0.1:'+str(PORT)
TOKEN=secrets.token_hex(24)
active={};lock=threading.Lock()
def read(p):return json.loads(p.read_text())
def jobs():
    rows={p.name:p for p in JOBS.iterdir() if p.is_dir() and not p.is_symlink() and (p/'输入.json').exists()}
    for m in (JOBS/'技能项目').glob('cli-*.json'):
        try:
            folder=P(read(m)['folder'])
            if (folder/'制作输入.json').exists():rows[m.stem]=folder
        except (ValueError,KeyError,OSError):continue
    return rows
class UI(BaseHTTPRequestHandler):
    def answer(self,body,status=200,mime='application/json; charset=utf-8'):
        if not isinstance(body,bytes):body=json.dumps(body,ensure_ascii=False).encode()
        self.send_response(status);self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def do_GET(self):
        if self.headers.get('Host')!=HOST or self.headers.get('Sec-Fetch-Site')=='cross-site':return self.send_error(403)
        if self.path.split('?')[0]=='/':return self.answer((ROOT/'制作监督台.html').read_text().replace('__TOKEN__',TOKEN).encode(),mime='text/html; charset=utf-8')
        if self.path=='/jobs':
            return self.answer([dict(id=k,title=(read(JOBS/'技能项目'/(k+'.json'))['title'] if k.startswith('cli-') else read(p/'输入.json')['title'])) for k,p in sorted(jobs().items(),key=lambda row:row[1].stat().st_mtime,reverse=True)])
        kind,_,key=self.path[1:].partition('/')
        job=jobs().get(key)
        if not job:return self.send_error(404)
        if kind in ('draft','mix'):
            info=read(job/'制作输入.json') if (job/'制作输入.json').is_file() else {}
            tall=info.get('engine')=='liuliang-film-v3' and info.get('ratio')=='9:16'
            path=job/(('草稿/竖版制作草稿.mp4' if tall else '草稿/横版制作草稿.mp4') if kind=='draft' else 'mix.wav')
            if path.is_symlink() or not path.resolve().is_relative_to(job.resolve()) or not path.is_file() or not (job/'render.receipt').is_file():return self.send_error(404)
            length=path.stat().st_size
            m=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''))
            a,b=(int(m[1]),min(length-1,int(m[2] or length-1))) if m else (0,length-1)
            if a>b:return self.send_error(416)
            self.send_response(206 if m else 200)
            if m:self.send_header('Content-Range',f'bytes {a}-{b}/{length}')
            self.send_header('Accept-Ranges','bytes');self.send_header('Content-Length',str(b-a+1));self.send_header('Content-Type','video/mp4' if kind=='draft' else 'audio/wav');self.end_headers()
            with path.open('rb') as f:
                f.seek(a);left=b-a+1
                while left:
                    data=f.read(min(262144,left))
                    if not data:break
                    self.wfile.write(data);left-=len(data)
            return
        log=job/'进度.jsonl';events=[]
        for line in log.read_text().splitlines() if log.exists() else []:
            try:events.append(json.loads(line))
            except ValueError:pass
        done=(job/'render.receipt').is_file()
        info=read(job/'制作输入.json') if (job/'制作输入.json').exists() else {}
        external=False
        if key.startswith('cli-'):
            try:
                os.kill(read(JOBS/'技能项目'/(key+'.json'))['pid'],0)
                external=True
            except OSError:pass
        state='已生成草稿' if done else '制作中' if key in active or external else '已停止'
        return self.answer(dict(events=events,state=state,done=done,info=info,folder=str(job),error=(job/'错误.txt').read_text() if (job/'错误.txt').exists() else ''))
    def do_POST(self):
        if self.headers.get('Host')!=HOST or self.headers.get('X-Session')!=TOKEN or self.headers.get('Origin')!='http://'+HOST:return self.send_error(403)
        try:
            size=int(self.headers.get('Content-Length','0'))
            if size<0:return self.send_error(400)
            if self.path=='/new':
                k=time.strftime('%Y%m%d-%H%M%S-')+secrets.token_hex(4)
                (JOBS/k).mkdir(mode=0o700)
                return self.answer(dict(id=k))
            op,k=self.path[1:].split('/')
            if not re.fullmatch(r'\d{8}-\d{6}-[a-f0-9]{8}',k):return self.send_error(404)
            job=JOBS/k
            if not job.is_dir() or job.is_symlink() or k in active or ((job/'输入.json').exists() and op!='resume'):return self.send_error(409)
            if op=='upload':
                role=self.headers['X-Role']
                ext=self.headers['X-Ext'].lower()
                if role not in ('video','music','voice','effects') or ext not in ('mp4','mov','m4v','mkv','webm','wav','mp3','m4a','flac','aac'):raise ValueError('请选择支持的视频或音频文件')
                from urllib.parse import unquote
                stem=re.sub(r'[^\w .-]','_',unquote(self.headers.get('X-Name','素材')))[:72]
                path=job/(role+'-'+str(time.time_ns())+'-'+secrets.token_hex(3)+'-'+stem+'.'+ext)
                with path.open('xb') as f:
                    while size>0:
                        block=self.rfile.read(min(size,1048576))
                        if not block:raise ValueError('文件接收中断')
                        f.write(block);size-=len(block)
                return self.answer(dict(name=path.name))
            if op=='resume':
                if not (job/'制作输入.json').exists() or (job/'render.receipt').exists():return self.send_error(409)
                if read(job/'制作输入.json')['online'] and self.headers.get('X-Read')!='once':raise ValueError('请勾选本次联网读取后继续')
                (job/'错误.txt').unlink(missing_ok=True)
            elif op!='run' or size>1000000:return self.send_error(400)
            if op=='run':
                cfg=json.loads(self.rfile.read(size))
                allowed={'title','copy','intent','audience','skill','takeKind','ratio','online','syncSound',
                         'autoSound','seconds','shotDesigns','scene3D','videoWindow','cutFrames','fps','tail','sourceNotes'}
                if not isinstance(cfg,dict) or set(cfg)-allowed:raise ValueError('请通过表单选择文件并确认分镜参数')
                if not cfg.get('title','').strip():raise ValueError('请填写项目名称')
                for role in ('video','music','voice','effects'):
                    cfg[role]=[x.name for x in sorted(job.glob(role+'-*')) if x.is_file() and not x.is_symlink()]
                if not cfg['video'] or not cfg['copy'].strip():raise ValueError('请填写文案并选入视频')
                cfg.pop('recording',None)
                kind=cfg.pop('takeKind','external')
                cfg['skill']='liuliang-film'
                if kind=='recording':
                    if len(cfg['voice'])!=1:raise ValueError('实录需选择一条与定稿一致的原声')
                    cfg['recording']=dict(path=cfg['voice'].pop(),transcript=cfg['copy'].strip())
                elif cfg['voice']:
                    if kind not in ('external','synthesized'):raise ValueError('配音类型错误')
                    cfg['voiceOrigin']=kind
                cfg['online']=cfg.get('online') is True
                with (job/'输入.json').open('x') as f:json.dump(cfg,f,ensure_ascii=False)
            def worker():
                try:
                    with (job/'运行日志.txt').open('a') as out:
                        p=sp.run([sys.executable,ROOT/'studio.py','resume' if op=='resume' else 'create','输入.json'],cwd=job,stdout=out,stderr=sp.STDOUT)
                    if p.returncode:(job/'错误.txt').write_text((job/'运行日志.txt').read_text()[-1200:])
                except Exception as e:(job/'错误.txt').write_text(str(e))
                finally:active.pop(k,None)
            active[k]=True;threading.Thread(target=worker,daemon=False).start()
            self.answer(dict(id=k))
        except Exception as e:self.answer(dict(error=str(e)),400)
if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',PORT),UI)
    if '--open' in sys.argv:webbrowser.open('http://'+HOST)
    server.serve_forever()
