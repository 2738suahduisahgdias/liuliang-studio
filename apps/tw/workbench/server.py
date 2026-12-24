from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import re,os,json,secrets,base64,tempfile,sys,shutil
from pathlib import Path
import ops
for _d in ('/usr/local/bin','/opt/homebrew/bin'):
    if _d not in os.environ.get('PATH','').split(':'):os.environ['PATH']=os.environ.get('PATH','')+':'+_d
from tools import graphic,wx_verify
from tools import kimi_publish,astra,editorial,opportunities
from tools.claw_library import Inbox,safeid,VIDEO
from tools.claw_client import ClawClient
from tools.claw_kimi import Downloads
from tools.claw_material import Bundles
from tools import wx_backfill, public_news, agent_snapshot, live_collector, hot_daily
inbox=Inbox(ops.R/'claw')
claw_downloads=Downloads(inbox,ops.deleted_topics)
claw_bundles=Bundles(inbox,ops.deleted_topics)
inbox.on_video=claw_bundles.start
inbox.on_article=claw_bundles.start
inbox.on_link=claw_downloads.start
client=ClawClient(inbox.root,inbox.accept_live,before_download=inbox.stage)
def claw_state():
    info=client.status()
    info.pop('qr',None)
    return {**info,'archives':inbox.states}
PORT=int(os.environ.get('TW_PORT',17638))
ADDR=f'127.0.0.1:{PORT}'
ORIGIN='http://'+ADDR
KEY=secrets.token_hex(32)
WEB=ops.ROOT/'web'
class Handler(BaseHTTPRequestHandler):
    def log_message(self,fmt,*a):pass
    def send(self,body,mime='application/json',code=200,download=None):
        if mime=='application/json':body=json.dumps(body,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(code)
        for name,value in [('Content-Type',mime),('Content-Length',str(len(body))),('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),('Referrer-Policy','no-referrer'),('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'")]:
            self.send_header(name,value)
        if download:self.send_header('Content-Disposition','attachment; filename="'+download+'"')
        self.end_headers();self.wfile.write(body)
    def valid(self):return self.headers.get('Host')==ADDR and self.headers.get('Sec-Fetch-Site','none') in ('same-origin','none') 
    def do_GET(self):
        # LLNAV_STATUS_BEGIN
        if self.path=='/__ll_workbench_status':
            import json as _js, socket as _socket, concurrent.futures as _f
            if self.headers.get('Host')!='127.0.0.1:'+str(self.server.server_port) or self.headers.get('Sec-Fetch-Site','same-origin')!='same-origin':
                self.send_error(403)
                return
            def _ping(pair):
                key,port=pair
                try:
                    with _socket.create_connection(('127.0.0.1',port),timeout=.4):
                        return key,'online'
                except OSError:
                    return key,'offline'
            with _f.ThreadPoolExecutor(max_workers=8) as _pool:
                _data=_js.dumps({'states':dict(_pool.map(_ping,[('jx', 17864), ('yx', 8765), ('edit', 8867), ('tw', 17638), ('cutskills', 17867), ('red', 8795), ('pro', 8793), ('brand', 8794)]))}).encode()
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(_data)))
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            self.wfile.write(_data)
            return
        # LLNAV_STATUS_END
        path=urlsplit(self.path).path
        if self.headers.get('Host')!=ADDR or path!="/" and not self.valid():return self.send({'error':'仅限本机访问'},code=403)
        try:
            if path=='/api/graphic':return self.send(graphic.status())
            if path=='/api/news/status':return self.send(hot_daily.status())
            if path=='/api/agent-status':return self.send(live_collector.status())
            if path=='/api/dashboard':
                dashboard=astra.dashboard(ops.dashboard(with_prior=True))
                return self.send({**dashboard,'dailyPitches':opportunities.visible(),'directions':editorial.diagnose(dashboard['posts']),'operator':graphic.status(),'agentAnalytics':agent_snapshot.analytics(),'collector':live_collector.status(),'xhsWeek':ops.read(ops.R/'xhs-week.json',{}),'agentStatus':agent_snapshot.status(),'token':KEY,'claw':claw_state(),'wxSync':wx_backfill.status()})
            if path=='/api/directions/today':return self.send(opportunities.visible())
            if path=='/api/wx-progress':return self.send(wx_backfill.status())
            if path=='/api/claw/list':return self.send({'items':ops.active_claw(),'claw':claw_state(),'deleted':list(ops.deleted_topics())})
            if path.startswith('/api/topic-source/'):return self.send(ops.linked_source(path.split('/')[-1]))
            if path=='/health':return self.send({'service':'tuwen-local-01'})
            if path in ['/wx-verify.js','/wx-verify.css','/operator.js','/operator.css','/claw.js','/claw.css','/history.js','/history.css','/flow.js','/flow.css','/date-range.js','/date-range.css','/quality.js','/quality.css',
                        '/compare.css','/workspace.css','/charts-vendor.js','/symbols.js','/trends.js','/navigation.js','/dialogs.js']:
                return self.send((WEB/path[1:]).read_bytes(),('text/javascript' if path.endswith('js') else 'text/css')+'; charset=utf-8')
            if path=='/vendor-licenses.txt':return self.send((WEB/'vendor-licenses.txt').read_bytes(),'text/plain; charset=utf-8')
            if path in ['/','/app.js','/style.css','/template.csv','/mark.svg']:
                mime={'/':'text/html; charset=utf-8','/style.css':'text/css; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/template.csv':'text/csv; charset=utf-8','/mark.svg':'image/svg+xml'}[path]
                return self.send((WEB/('index.html' if path=='/' else path[1:])).read_bytes(),mime)
            m=re.fullmatch(r'/images/([0-9-]{10})/([0-9a-f]{16})/(wx|0[1-9]|wxpic-(?:0[1-9]|1[0-9]|20))\.png',path)
            if m:
                f=ops.OUT/ops.day(m[1])/m[2]/(m[3]+'.png')
                if f.is_file():return self.send(f.read_bytes(),'image/png')
            m=re.fullmatch(r'/bundle/([0-9-]{10})(?:/([0-9a-f]{16}))?(?:/(news|newspic|xhs))?\.zip',path)
            if m:return self.send(ops.bundle(m[1],m[3] or 'all',m[2]),'application/zip',download='tuwen-'+m[1]+('-'+m[3] if m[3] else '')+'.zip')
            m=re.fullmatch(r'/claw/([a-z0-9_]+)/video',path)
            if m:
                key=safeid(m[1]);folder=inbox.folder/key
                if 'claw-'+key in ops.deleted_topics() or folder.is_symlink():raise ValueError('选题不可用')
                files=ops.read(folder/'info.json',{}).get('files',[])
                videos=[n for n in files if Path(n).name==n and Path(n).suffix.lower() in VIDEO]
                if len(videos)!=1:raise ValueError('请下载完整记录包')
                path=folder/videos[0]
                if path.is_symlink() or not path.is_file():raise ValueError('原片不存在')
                with path.open('rb') as f:
                    self.send_response(200)
                    self.send_header('Content-Type','application/octet-stream')
                    self.send_header('X-Content-Type-Options','nosniff')
                    self.send_header('Content-Length',str(os.fstat(f.fileno()).st_size))
                    self.send_header('Content-Disposition','attachment; filename="claw-'+key+path.suffix.lower()+'"')
                    self.send_header('Cache-Control','no-store')
                    self.end_headers();shutil.copyfileobj(f,self.wfile)
                return
            m=re.fullmatch(r'/claw/([a-z0-9_]+)\.zip',path)
            if m:
                with tempfile.TemporaryFile() as f:
                    inbox.package(m[1],f)
                    self.send_response(200)
                    self.send_header('Content-Type','application/zip')
                    self.send_header('Content-Length',str(f.tell()))
                    self.send_header('Content-Disposition','attachment; filename="claw-'+m[1]+'.zip"')
                    self.send_header('Cache-Control','no-store')
                    self.end_headers();f.seek(0);shutil.copyfileobj(f,self.wfile)
                return
            self.send({'error':'文件不存在'},code=404)
        except Exception as e:self.failure(e)
    def failure(self,e):
        note=str(e) if isinstance(e,(ValueError,RuntimeError)) else '读取失败，请核对文件格式与本地配置。'
        print(type(e).__name__,note[:180],file=sys.stderr)
        self.send({'error':note[:230]},code=400)
    def do_POST(self):
        if not self.valid() or self.headers.get('Origin')!=ORIGIN or not secrets.compare_digest(self.headers.get('X-Local-Key',''),KEY) or self.headers.get_content_type()!='application/json':
            return self.send({'error':'请从本地后台刷新后重新操作'},code=403)
        try:
            n=int(self.headers['Content-Length'])
            if not 0<n<=24*1024*1024:raise ValueError('一次最多上传约 16 MB')
            data=json.loads(self.rfile.read(n))
            if self.path=='/api/wx-verify':
                result=wx_verify.dashboard() if data.get('op')=='status' else wx_verify.action(data)
            elif self.path=='/api/settings':
                if 'schedule' in data:raise ValueError('请通过本地定时任务修改运行时间')
                result=ops.settings(data)
            elif self.path=='/api/wx-binding':result=ops.switch_wx_binding(data)
            elif self.path=='/api/select-claw':result=ops.select_claw(data['id'],data.get('keep') is True)
            elif self.path=='/api/graphic':result=graphic.request(data)
            elif self.path=='/api/agent-sync':result=live_collector.dispatch(background=True)
            elif self.path=='/api/kimi/start':result=kimi_publish.public_job(kimi_publish.start(data))
            elif self.path=='/api/kimi/status':result=kimi_publish.status(data['date'],data['kind'],data.get('draft'),compact=True)
            elif self.path in ('/api/kimi/stop','/api/kimi/delete'):result=kimi_publish.control(data,self.path.rsplit('/',1)[1])
            elif self.path=='/api/directions/keep':result=editorial.keep_direction(data['id'])
            elif self.path=='/api/ideas':result=editorial.ideas(data)
            elif self.path=='/api/news':result=public_news.refresh(data.get('force') is True)
            elif self.path=='/api/news/keep':result=public_news.keep(data['id'])
            elif self.path=='/api/approve':result=ops.approve(data['date'],data['version'])
            elif self.path=='/api/make':result=ops.make(data['pack'],data['version'])
            elif self.path=='/api/workbench/deliver':
                v=ops.save_workbench(data['id'],'',data['fields'])
                if ops.BASE==ops.ROOT:astra.start(data['id'],v)
                result=v
            elif self.path.startswith('/api/workbench/'):result=astra.change(self.path.split('/')[-1],data)
            elif self.path=='/api/workbench':result=ops.save_workbench(data['id'],data['version'],data['fields'])
            elif self.path=='/api/classify':result=ops.classify(data['key'],data['kind'])
            elif self.path=='/api/topic/delete':result=ops.trash_topic(data['id'])
            elif self.path=='/api/topic/restore':result=ops.restore_topic(data['id'])
            elif self.path=='/api/claw/login':result=client.login()
            elif self.path=='/api/claw/poll':result=client.poll(data.get('code',''))
            elif self.path=='/api/claw/disconnect':result=client.disconnect()
            elif self.path=='/api/claw/sync':
                result=inbox.sync() if ops.BASE==ops.ROOT else []
            elif self.path=='/api/claw/av':
                from tools.claw_library import review_video
                key=safeid(data['id'])
                if 'claw-'+key in ops.deleted_topics():raise ValueError('请先从回收站恢复选题')
                result=review_video(inbox.folder/key,data.get('consent'))
            elif self.path=='/api/claw/material':
                result=claw_bundles.start(safeid(data['id']))
            elif self.path=='/api/claw/folder':
                result=claw_bundles.reveal(safeid(data['id']))
            elif self.path=='/api/claw/kimi-download':
                result=claw_downloads.start(data.get('id'))
            elif self.path=='/api/claw/retry':
                key=safeid(data['id'])
                if 'claw-'+key in ops.deleted_topics():raise ValueError('请先从回收站恢复选题')
                raw=ops.read(inbox.folder/key/'raw.json',{})
                if raw.get('error') and not key.startswith('wechat_'):result=client.retry(key)
                else:result=inbox.retry(key)
            elif self.path=='/api/sync':result=wx_backfill.start(data.get('days'))
            elif self.path=='/api/scan':ops.scan();result='ok'
            elif self.path=='/api/import':
                if not 1<=len(data['files'])<=12:raise ValueError('请选择 1 到 12 张报表')
                with tempfile.TemporaryDirectory() as td:
                    paths=[]
                    for item in data['files']:
                        name=Path(item['name']).name
                        if not name or name.startswith('.') or len(name)>190:raise ValueError('请检查文件名')
                        p=Path(td)/name
                        if p.exists():raise ValueError('文件名重复')
                        p.write_bytes(base64.b64decode(item['bytes'],validate=True));paths.append(p)
                    result=ops.load_reports(paths,data['platform'],data['account'],data['asof'])
            else:return self.send({'error':'不存在'},code=404)
            self.send({'ok':True,'result':result})
        except Exception as e:self.failure(e)
if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    inbox.start(history=ops.BASE==ops.ROOT)
    if ops.BASE==ops.ROOT:
        claw_bundles.resume()
        agent_snapshot.start_receiver()
        hot_daily.request_refresh(scheduled=True)
        wx_verify.monitor()
    client.start()
    print('图文运营台 '+ORIGIN,flush=True)
    try:server.serve_forever()
    finally:client.stop();server.server_close()

