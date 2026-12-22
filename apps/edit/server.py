"""Local-only Liuliang Studio server. UI and render actions use an explicit allowlist."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,unquote,parse_qs
from pathlib import Path
import mimetypes,os,re,secrets,time,threading,shutil,json,hmac,datetime,sys,subprocess,signal
import workflow as w
import ll_av_gate as av
import ll_review_input as ri
import tempfile
from workflow import HERE,RUNS,save,load,need,Job
WEB=HERE/'网页'
PORT=int(os.getenv('EDIT_PORT','8867'))
HOST='127.0.0.1:'+str(PORT)
ORIGIN='http://'+HOST
LOCAL=secrets.token_urlsafe(36)
MUTEX=threading.RLock()
streams={}
pending={}
active=None
ARMED=('queued','running')
ID=r'[0-9]{8}-[0-9]{6}-[a-f0-9]{8}'
def key():return datetime.datetime.now().strftime('%Y%m%d-%H%M%S-')+secrets.token_hex(4)
def safe_dir(id):
 need(isinstance(id,str) and re.fullmatch(ID,id),'任务号无效。')
 d=RUNS/id
 need(d.is_dir() and not d.is_symlink(),'找不到任务。')
 return d
def record(id):
 d=safe_dir(id);j=load(d/'任务.json')
 if j['state']=='done' and not av.verified(d/'成片.mp4',d/'视听验收'):
  j.update(state='draft',review=False,message='缺少当前文件的视听验收记录，仅作未审草稿，不可发布。')
 return j
def jobs():
 result=[]
 for d in sorted(RUNS.iterdir(),reverse=True):
  if re.fullmatch(ID,d.name) and (d/'任务.json').is_file():
   j=record(d.name)
   result.append({k:j.get(k) for k in ['id','name','kind','state','created','stage','message']})
 return result[:60]
def begin(j):
 global active
 need(not active or active.s['state'] not in ARMED,'已有任务在制作，请等待完成或取消。')
 active=j
 threading.Thread(target=j.run,daemon=True,name='LL-'+j.d.name).start()
 return j.s.copy()
def clean_options(o):
 need(o.get('kind')=='upload' and o.get('mode') in ('agents','scripts'),'请选择任务和执行方式。')
 opts=dict(kind=o['kind'],mode=o['mode'])
 if opts['kind']=='upload':
  title=o.get('title','')
  need(type(title)==str and len(title)<=48 and all(c.isprintable() for c in title),'标题只支持不超过 48 个可打印字符。')
  accent=o.get('accent','#ff6031');need(re.fullmatch(r'#[0-9a-fA-F]{6}',accent),'颜色不正确。')
  cuts=o.get('cuts',[])
  need(type(cuts)==list and len(cuts)<=60,'单次最多 60 段。')
  for pair in cuts:
   need(type(pair)==list and len(pair)==2 and all(type(n) in [int,float] and 0<=n<86400 for n in pair) and pair[1]>pair[0],'剪点必须在同一天内且入点先于出点。')
  ref=o.get('ref','');need(type(ref)==str and len(ref)<=160,'参考编号无效。')
  name=o.get('name','口播');need(isinstance(name,str) and len(name)<260,'名称无效。')
  opts.update(name=name,title=title.strip(),accent=accent,cuts=cuts,ref=ref)
 return opts
def stream_id(src):
 now=time.time()
 with MUTEX:
  for tok in list(streams):
   if streams[tok][1]<now:streams.pop(tok)
  if len(streams)>2500:streams.clear()
  tok=secrets.token_urlsafe(24);streams[tok]=(src,now+3600)
  return '/stream/'+tok
def details(id):
 d=safe_dir(id);j=record(id)
 if j['state'] in ARMED and active and active.d==d:
  file=d/'净剪.mp4'
  if file.is_file() and not (d/'时间线.json').exists():j['written']=int(file.stat().st_size/1048576)
 if j['state']=='held' and j.get('pendingHumanAudio') and (d/'待审.mp4').is_file():
  j['preview']=stream_id(d/'待审.mp4')
 if j['state']=='done':
  checks=load(d/'审片结果.json')
  notes=d/'审片/复核意见.json'
  if notes.is_file() and not notes.is_symlink() and notes.stat().st_size<128000:
   try:
    n=load(notes)[0]
    if n.get('scan_id')==checks.get('scan_id') and checks.get('sha256')==j.get('digest'):
     j['notes']={k:n[k] for k in ('opinion','coverage','items')}
   except (AttributeError,ValueError,KeyError,TypeError,IndexError):pass
  j['qc']={k:checks.get(k) for k in ('passed','summary','frames','width','height','audio_equal','changes','warnings','seconds','display_pts_equal')}
  j['links']={x:stream_id(d/p) for x,p in [('film','成片.mp4'),('data','交付.json'),('edl','剪点.csv'),('scan','审片/初检.json')] if (d/p).is_file()}
  j['links']['base']=stream_id(d/'净剪.mp4')
 return j
class Api(BaseHTTPRequestHandler):
 server_version='LLStudio/1'
 def log_message(self,*a):pass
 def headers_for(self,typ,n,code=200):
  self.send_response(code)
  self.send_header('X-Content-Type-Options','nosniff')
  self.send_header('X-Frame-Options','DENY')
  self.send_header('Referrer-Policy','no-referrer')
  self.send_header('Cache-Control','no-store')
  self.send_header('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; media-src 'self' blob:; img-src 'self' blob: data:; connect-src 'self'")
  self.send_header('Content-Type',typ);self.send_header('Content-Length',str(n))
 def reply(self,data,code=200):
  b=json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
  self.headers_for('application/json; charset=utf-8',len(b),code);self.end_headers()
  if self.command!='HEAD':self.wfile.write(b)
 def do_HEAD(self):self.do_GET()
 def do_GET(self):
  target=unquote(urlsplit(self.path).path)
  landing = (self.command == 'GET' and self.path == '/' and
             self.headers.get('Sec-Fetch-Mode') == 'navigate' and
             self.headers.get('Sec-Fetch-Dest') == 'document')
  if self.headers.get('Host')!=HOST or (not landing and self.headers.get('Sec-Fetch-Site','none') not in ('none','same-origin')):return self.reply({},403)
  if target.startswith('/stream/'):
   p,expires=streams.get(target[8:],(None,0))
   if p and p.name=='成片.mp4' and not av.verified(p,p.parent/'视听验收'):
    return self.reply({'error':'文件已改变，请重新验收。'},409)
   if not p or expires<time.time():return self.reply({'error':'请刷新预览。'},410)
  else:
   name=target.lstrip('/') or 'index.html'
   if not re.fullmatch(r'(?:[a-z0-9-]+\.(?:html|css|js|svg)|media/[a-z0-9]+\.(?:jpg|mp4))',name):return self.reply({},404)
   p=WEB/name
   if p.resolve().parent not in (WEB,WEB/'media'):return self.reply({},404)
  if not p.is_file():return self.reply({},404)
  length=p.stat().st_size;i,z=0,length-1;rang=self.headers.get('Range')
  if rang:
   m=re.fullmatch(r'bytes=(\d*)-(\d*)',rang)
   if not m or not any(m.groups()):return self.reply({},416)
   if m[1]:i=int(m[1]);z=min(z,int(m[2])) if m[2] else z
   else:i=max(0,length-int(m[2]))
   if not 0<=i<=z:return self.reply({},416)
  n=z-i+1
  typ=mimetypes.guess_type(str(p))[0] or 'application/octet-stream'
  if typ not in ('text/html','text/css','text/javascript','application/javascript','image/svg+xml','image/webp','video/mp4','image/jpeg','image/png','video/quicktime','video/webm','application/json','text/csv','audio/mp4','audio/x-m4a'):typ='application/octet-stream'
  self.headers_for(typ,n,206 if rang else 200)
  self.send_header('Accept-Ranges','bytes')
  if 'download' in parse_qs(urlsplit(self.path).query):
   self.send_header('Content-Disposition','attachment; filename="liuliang-'+p.parent.name.encode('ascii','ignore').decode()+p.suffix+'"')
  if rang:self.send_header('Content-Range',f'bytes {i}-{z}/{length}')
  self.end_headers()
  if self.command=='HEAD':return
  try:
   with p.open('rb') as f:
    f.seek(i)
    while n:
     b=f.read(min(1048576,n))
     if not b:break
     self.wfile.write(b);n-=len(b)
  except (BrokenPipeError,ConnectionResetError):return
 def do_POST(self):
  try:self.post()
  except (BrokenPipeError,ConnectionResetError):return
  except (ValueError,TypeError,KeyError,FileNotFoundError) as e:self.reply({'error':w.clean_error(e)},400)
  except Exception:
   import traceback;traceback.print_exc();self.reply({'error':'本机没有完成这一步，请检查磁盘和任务日志。'},500)
 def post(self):
  origin=self.headers.get('Origin')
  route=self.path
  if self.headers.get('Host')!=HOST or origin!=ORIGIN or not route.startswith('/api/'):return self.reply({},403)
  self.connection.settimeout(90)
  token=self.headers.get('X-LL-Session','')
  local=origin==ORIGIN
  size=int(self.headers.get('Content-Length',-1))
  if route=='/api/session' and local and token=='open' and size<=8 and self.headers.get('Content-Type')=='application/json':
   return self.reply({'token':LOCAL})
  if not hmac.compare_digest(token,LOCAL):return self.reply({'error':'请重新连接本机。'},403)
  if route=='/api/av-file':
   if self.headers.get_all('X-LL-AV-Consent')!=['upload-six-v2']:return self.reply({'error':'需要本次明确授权。'},403)
   need(self.headers.get('Content-Type')=='application/octet-stream' and 0<size<=2*1024**3,'请提交小于 2 GB 的本次导出文件。')
   cuts=json.loads(self.headers.get('X-LL-Cuts','[]'))
   need(type(cuts) is list and len(cuts)<=512,'剪点格式无效。')
   with tempfile.TemporaryDirectory(prefix='ll-edit-') as tmp:
    try:
     path,media,meta=ri.unpack(self.rfile,size,tmp)
     project=ri.browser_project(path,media,meta,tmp)
     av.run(path,Path(tmp),consent=True,cuts=project['cuts'],project=project)
     need(av.verified(path,Path(tmp),cuts=project['cuts']),'视听验收记录无效。')
    except (ValueError,KeyError,TypeError,subprocess.SubprocessError,OSError):
     return self.reply({'error':'未通过视听验收，请核对画面、原声与本机模型环境。仅可保存未审草稿。'},422)
    return self.reply({'passed':True,'sha256':w.sha(path)})
  if route=='/api/upload':
   need(self.headers.get('Content-Type')=='application/octet-stream' and 0<size<=12*1024**3 and shutil.disk_usage(HERE).free>size+6*10**9,'文件为空、超过 12 GB 或磁盘空间不足。')
   identifier=key();d=RUNS/identifier;d.mkdir()
   try:
    with w.media_file(d).open('xb') as out:
     rest=size
     while rest:
      chunk=self.rfile.read(min(rest,1048576));need(chunk,'导入中断。');out.write(chunk);rest-=len(chunk)
    m=w.probe(w.media_file(d))
   except Exception:
    w.media_file(d).unlink(missing_ok=True);raise ValueError('视频读取失败，需单路原声、8 位 SDR、整数固定帧率的 MP4 或 MOV。')
   pending[identifier]=(token,time.time()+3600)
   return self.reply({'id':identifier,'media':m})
  need(0<=size<=65536 and self.headers.get('Content-Type')=='application/json','请求格式无效。')
  o=json.loads(self.rfile.read(size));need(type(o)==dict,'请求数据无效。')
  if route=='/api/video-publish':
   import publisher
   identifier=o['id'];job=record(identifier);file=safe_dir(identifier)/'成片.mp4'
   need(job['state']=='done' and not file.is_symlink() and av.verified(file,file.parent/'视听验收'),'仅允许通过本机视听验收的成片')
   digest=w.sha(file)
   need(digest==job.get('digest'),'成片和验收记录不匹配')
   return self.reply(publisher.execute(identifier,file,o,digest))
  if route=='/api/plan':
   import director
   return self.reply(director.plan(o))
  if route=='/api/info':return self.reply(dict(**w.summary(),jobs=jobs(),busy=bool(active and active.s['state'] in ARMED)))
  if route=='/api/search':
   q=o.get('query','');need(type(q)==str and len(q)<90,'请缩短关键字。')
   result=w.library(q,900)
   page=o.get('page',0);need(type(page)==int and 0<=page<=100,'页码无效。')
   items=result['items'][page*12:page*12+12]
   rows=[]
   for item in items:
    data={k:str(item.get(k) or '') for k in ['name','usage','source','id','library','restrictions']}
    for kind in ('poster','preview'):
     src=Path(item.get(kind) or '')
     if src.is_file() and src.suffix.lower() in ('.webp','.png','.mp4','.jpg','.webm','.mov','.jpeg') and any(src.resolve().is_relative_to(p.resolve()) for p in w.fx_roots()):data[kind]=stream_id(src)
    rows.append(data)
   return self.reply(dict(items=rows,matches=result['matched'],total=sum(z['total'] for z in result['counts'].values()),previews=sum(z['previews'] for z in result['counts'].values()),missing=len(result['errors'])))
  if route=='/api/job':return self.reply(details(o['id']))
  with MUTEX:
   if route=='/api/cancel':
    need(active and active.d.name==o.get('id') and active.s['state'] in ARMED,'找不到执行中的任务。')
    active.cancel();return self.reply({'ok':True})
   if route in ('/api/start','/api/resume'):
    need(o.get('avConsent') is True and self.headers.get_all('X-LL-AV-Consent')==['upload-six-v2'],'请为本次任务授权视听验收，否则只能保存浏览器未审草稿。')
    need(not active or active.s['state'] not in ARMED,'已有任务在进行中。')
    if route=='/api/resume':
     d=safe_dir(o['id']);j=Job(d)
     need(j.s.get('kind')=='upload' and j.s['state'] in ('held','cancelled'),'此任务不能续跑。')
     j.event(0,'准备接续，复查输入',state='queued')
    else:
     opts=clean_options(o)
     d=safe_dir(o['id']);auth=pending.get(d.name)
     need(auth and auth[0]==token and auth[1]>time.time(),'请重新导入素材。');pending.pop(d.name)
     j=Job(d,opts)
    j.av_consent=True
    j.human_audio_verified=bool(route=='/api/resume' and o.get('humanAudioVerified') is True)
    return self.reply(begin(j))
  return self.reply({},404)
"""Additional loopback origin. Serves only packaged application assets. No business API."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import threading,mimetypes
def launch_example(port,root,index,assets):
    class Static(BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def do_GET(self):
            if self.headers.get('Host')!=f'127.0.0.1:{port+10000}':return self.send_error(403)
            path=urlsplit(self.path).path.lstrip('/') or index
            if path not in assets:return self.send_error(404)
            p=root/path
            if not p.is_file() or p.resolve()!=p:return self.send_error(404)
            data=p.read_bytes()
            if p.suffix in ('.html','.js'):
                data=data.replace(b'false/*LL_EXAMPLE*/',b'true/*LL_EXAMPLE*/')
            self.send_response(200)
            self.send_header('Content-Type',mimetypes.guess_type(path)[0] or 'application/octet-stream')
            self.send_header('Content-Length',str(len(data)))
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' blob: data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'")
            self.end_headers();self.wfile.write(data)
    server=ThreadingHTTPServer(('127.0.0.1',port+10000),Static)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    print('演示空间 http://127.0.0.1:'+str(port+10000)+'/',flush=True)

def serve():
 launch_example(PORT,WEB,"index.html",['edit.js', 'studio.css', 'll-studio.js', 'work.css', 'produce.js', 'produce.css', 'roles.css', 'desk.css', 'll-studio.css', 'main.js', 'mark.svg', 'compare.js', 'work.js', 'index.html', 'media/fx0.mp4', 'media/fx1.mp4', 'media/fx2.mp4', 'media/fx3.mp4', 'media/fx4.mp4', 'media/fx5.mp4', 'media/fx6.mp4', 'media/fx7.mp4'])
 class Server(ThreadingHTTPServer):
  daemon_threads=True
 with Server(('127.0.0.1',PORT),Api) as server:
  for old in jobs():
   if old['state'] in ARMED:
    j=Job(safe_dir(old['id']));j.event(j.s['stage'],'本机服务曾中断，可从已完成阶段继续。',state='held')
  print('刘量 · AI 智能视频剪辑工作台 '+ORIGIN+'/',flush=True)
  try:server.serve_forever()
  finally:
   if active:active.cancel()

