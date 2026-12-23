from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import re,os,json,secrets,sys
from pathlib import Path
import research, csv, argparse
PORT=8794
if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--port', type=int,default=PORT)
    PORT=cli.parse_args().port
ADDR=f'127.0.0.1:{PORT}'
ORIGIN='http://'+ADDR
KEY=secrets.token_hex(32)
WEB=Path(__file__).resolve().parent/'static'

import importlib.util, tempfile, threading
_spec=importlib.util.spec_from_file_location("demo_engine",research.__file__)
sample=importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sample)
sample_dir=WEB.parent/'.demo-v1'
sample_dir.mkdir(exist_ok=True)
def restore():
    with sample.LOCK:
        folder=Path(tempfile.mkdtemp(dir=sample_dir))
        source=json.loads((WEB.parent/'sample.json').read_text())
        sample.ROOT=folder
        sample.calculate(source)

from pathlib import Path
def resume():
    previous=sorted(sample_dir.glob('tmp*'),key=lambda p:p.stat().st_ctime)
    if not previous:return restore()
    folder=previous[-1]
    if hasattr(sample,'ST'):
        sample.ST=folder/'studio'
        sample.OUT=folder/'images'
        sample.R=folder/'versions'
    else:sample.ROOT=folder
resume()

class Handler(BaseHTTPRequestHandler):
    @property
    def addr(self):return '127.0.0.1:'+str(self.server.server_port)
    @property
    def sample_only(self):return self.server.server_port==PORT
    @property
    def nonce(self):return self.server.workspace_key
    def log_message(self,fmt,*a):pass
    def send(self,body,mime='application/json',code=200,download=None):
        if mime=='application/json':body=json.dumps(body,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(code)
        for name,value in [('Content-Type',mime),('Content-Length',str(len(body))),('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),('Referrer-Policy','no-referrer'),('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'self'; img-src 'self' data:; object-src 'none'")]:
            self.send_header(name,value)
        if download:self.send_header('Content-Disposition','attachment; filename="'+download+'"')
        self.end_headers();self.wfile.write(body)
    def valid(self):return self.headers.get('Host')==self.addr and self.headers.get('Sec-Fetch-Site','none') in ('same-origin','none')
    def do_GET(self):
        path=urlsplit(self.path).path
        demo=path.startswith('/demo/')
        if demo:path=path[5:]
        if (path.startswith(('/api/','/images/','/bundle/')) or demo) and demo!=self.sample_only:return self.send({'error':'空间不匹配'},code=403)
        engine=sample if demo else research
        if self.headers.get('Host')!=self.addr or path not in ("/","/research") and not self.valid():return self.send({'error':'仅限本机访问'},code=403)
        try:
            if path=='/health':return self.send({'service':'liuliang-brand-local','version':'0.5.1-local'})
            if path=='/api/index':return self.send(dict(key=self.nonce,**engine.catalog()))
            if path.startswith('/api/study/'):return self.send(engine.load(path.split('/')[-1]))
            for name,mime in [('index.html','text/html'),('app.js','text/javascript'),('style.css','text/css')]:
                if path=='/'+name or (path in ('/','/research') and name=='index.html'):
                    return self.send((WEB/name).read_bytes().replace(b'__LL_PORT__',str(PORT).encode()),mime+'; charset=utf-8')
            self.send({'error':'文件不存在'},code=404)
        except Exception as e:self.failure(e)
    def failure(self,e):
        note=str(e) if isinstance(e,(ValueError,RuntimeError)) else '读取失败，请核对文件格式与本地配置。'
        print(type(e).__name__,note[:180],file=sys.stderr)
        self.send({'error':note[:230]},code=400)
    def do_POST(self):
        if not self.valid() or self.headers.get('Origin')!=('http://'+self.addr) or not secrets.compare_digest(self.headers.get('X-Local-Key',''),self.nonce) or self.headers.get_content_type()!='application/json':
            return self.send({'error':'请从本地后台刷新后重新操作'},code=403)
        demo=self.path.startswith('/demo/')
        engine=sample if demo else research
        if demo!=self.sample_only:return self.send({'error':'空间不匹配'},code=403)
        if demo:self.path=self.path[5:]
        if demo and self.path=='/api/reset':
            self.close_connection=True
            restore()
            return self.send({'ok':True})
        try:
            if self.path not in ('/api/import','/api/annotate'):return self.send({'error':'不存在'},code=404)
            n=int(self.headers['Content-Length'])
            if not 1<=n<=8000000:raise ValueError('单次导入最多 8 MB')
            data=json.loads(self.rfile.read(n))
            self.send(engine.import_csv(data) if self.path=='/api/import' else engine.annotate(data))
        except csv.Error:self.send({'error':'CSV 格式不正确，请检查引号和换行。'},code=400)
        except Exception as e:self.failure(e)
if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',PORT),Handler) as server, ThreadingHTTPServer(('127.0.0.1',PORT+10000),Handler) as own:
        server.workspace_key=secrets.token_hex(32)
        own.workspace_key=secrets.token_hex(32)
        threading.Thread(target=own.serve_forever,daemon=True).start()
        print('刘量 · AI 品牌洞察工作台 '+ORIGIN,flush=True)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
