"""Local-only Liuliang Studio server. UI and render actions use an explicit allowlist."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,unquote,parse_qs
from pathlib import Path
import mimetypes,os,re,secrets,time,threading,shutil,json,hmac,datetime,sys,subprocess,signal
import workflow as w
import edit_av as vr
import video_read_export as read_export
from workflow import HERE,RUNS,save,load,need,Job
WEB=HERE/'网页'
HOST='127.0.0.1:8867'
ORIGIN='http://'+HOST
SITE='https://liuliang-edit-studio.liuyangfjnu.chatgpt.site'
LOCAL=secrets.token_urlsafe(36)
MUTEX=threading.RLock()
paired={}
streams={}
pending={}
active=None
pair_code=None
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
 if j['state']=='done' and not vr.av.verified(d/'成片.mp4',d):
  j.update(state='failed',review=False,message=vr.draft()['summary'])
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
 j.video_enabled=vr.request_enabled()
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
  if j['kind']=='ferrari':j['links']['base']=stream_id(w.MASTER)
  else:j['links']['base']=stream_id(d/'净剪.mp4')
 if j['kind']=='koubo':
  links=j.setdefault('links',{})
  if j.get('stage')==4:
   try:
    progress_file=next(d.glob('包装-*/output.mp4'),None)
    if progress_file:j['packMB']=round(progress_file.stat().st_size/1048576,1)
   except OSError:pass
  if j['state']=='done' and (d/'字幕预检.json').is_file() and j.get('koubo'):
   j['koubo']['captionNotes']=[{k:row[k] for k in ('id','msg','time') if k in row} for row in load(d/'字幕预检.json').get('issues',[])]
  if j.get('koubo') and j.get('fps') and (d/'字幕入点.json').is_file():
   import ko_versions
   j['koubo']['captionIndex']=ko_versions.index(j['koubo']['cuts'],ko_versions.captions(d,j['fps']),j['fps'])
  if j.get('source') and w.media_file(d).is_file():links['raw']=stream_id(w.media_file(d))
  if (d/'时间线.json').is_file() and (d/'净剪.mp4').is_file() and j.get('stage',0)>=4 and 'base' not in links:links['base']=stream_id(d/'净剪.mp4')
  if (d/'字幕.srt').is_file():links['srt']=stream_id(d/'字幕.srt')
 j['videoRead']=vr.draft() if j.get('message')==vr.draft()['summary'] else vr.latest(d)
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
  if self.headers.get('Origin')==SITE and self.headers.get('Host')==HOST:
   self.send_header('Access-Control-Allow-Origin',SITE);self.send_header('Vary','Origin')
  self.send_header('Content-Type',typ);self.send_header('Content-Length',str(n))
 def reply(self,data,code=200):
  b=json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
  self.headers_for('application/json; charset=utf-8',len(b),code);self.end_headers()
  if self.command!='HEAD':self.wfile.write(b)
 def do_OPTIONS(self):
  if self.headers.get('Host')!=HOST or self.headers.get('Origin')!=SITE or not self.path.startswith('/api/'):return self.reply({},403)
  self.headers_for('text/plain',0,204)
  self.send_header('Access-Control-Allow-Methods','POST, OPTIONS')
  self.send_header('Access-Control-Allow-Headers','content-type, x-ll-session')
  self.send_header('Access-Control-Allow-Private-Network','true')
  self.end_headers()
 def do_HEAD(self):self.do_GET()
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
  target=unquote(urlsplit(self.path).path)
  if self.headers.get('Host')!=HOST:return self.reply({},403)
  if target.startswith('/stream/'):
   p,expires=streams.get(target[8:],(None,0))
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
  global pair_code
  origin=self.headers.get('Origin')
  route=self.path
  if self.headers.get('Host')!=HOST or origin not in (ORIGIN,SITE) or not route.startswith('/api/'):return self.reply({},403)
  self.connection.settimeout(90)
  token=self.headers.get('X-LL-Session','')
  local=origin==ORIGIN
  size=int(self.headers.get('Content-Length',-1))
  if route=='/api/session' and local and token=='open' and size<=8 and self.headers.get('Content-Type')=='application/json':
   return self.reply({'token':LOCAL})
  if route=='/api/pair' and not local and size<=120 and self.headers.get('Content-Type')=='application/json':
   payload=json.loads(self.rfile.read(size))
   with MUTEX:
    if not pair_code or time.time()>pair_code[1] or pair_code[2]<=0:return self.reply({'error':'请先在本机生成配对码。'},403)
    pair_code[2]-=1
    if not hmac.compare_digest(str(payload.get('code','')),pair_code[0]):return self.reply({'error':'配对码不正确。'},403)
    pair_code=None;k=secrets.token_urlsafe(32);paired[k]=time.time()+28800
    return self.reply({'token':k})
  if not (local and hmac.compare_digest(token,LOCAL) or not local and paired.get(token,0)>time.time()):return self.reply({'error':'请重新连接本机。'},403)
  vr.set_enabled(local and self.headers.get_all('X-LL-Video-Read')==['upload-six-v2'])
  if route in ('/api/start','/api/resume','/api/ko-start','/api/jx-start','/api/jx-auto','/api/jx-render',
               '/api/studio-revise','/api/bridge-start','/api/bridge-steer','/api/bridge-adopt'):
   vr.authorized(vr.request_enabled())
  if route.startswith('/api/video-read-') and not local:return self.reply({},403)
  if route=='/api/video-read-export':
   if not vr.request_enabled():return self.reply({'error':'需本次明确启用视频理解。'},403)
   need(self.headers.get('Content-Type')=='application/octet-stream','只接收导出的视频文件。')
   need(shutil.disk_usage('/tmp').free>size+2*10**9,'审片临时空间不足。')
   cuts=json.loads(self.headers.get('X-LL-Cuts','[]'))
   need(type(cuts) is list and len(cuts)<=512 and all(type(c) in (int,float) and 0<=c<86400 for c in cuts),'剪点格式无效。')
   return self.reply(read_export.start(self.rfile,size,cuts=cuts))
  if route in ('/api/upload','/api/ko-upload'):
   ko=route=='/api/ko-upload'
   if ko and not local:return self.reply({},403)
   if ko and active and active.s['state'] in ARMED:
    return self.reply({'error':'已有任务正在制作，请稍后再导入。'},409)
   need(self.headers.get('Content-Type')=='application/octet-stream' and 0<size<=12*1024**3 and shutil.disk_usage(HERE).free>size+6*10**9,'文件为空、超过 12 GB 或磁盘空间不足。')
   identifier=key();d=RUNS/identifier;d.mkdir()
   try:
    with w.media_file(d).open('xb') as out:
     rest=size
     while rest:
      chunk=self.rfile.read(min(rest,1048576));need(chunk,'导入中断。');out.write(chunk);rest-=len(chunk)
    if ko:
     from ko_engine import inspect_source
     m=inspect_source(w.media_file(d))
    else:m=w.probe(w.media_file(d))
   except ValueError:
    w.media_file(d).unlink(missing_ok=True);raise
   except Exception:
    w.media_file(d).unlink(missing_ok=True);raise ValueError('视频读取失败，需单路原声、8 位 SDR、整数固定帧率的 MP4 或 MOV。')
   pending[identifier]=(token,time.time()+3600,'ko' if ko else 'legacy')
   return self.reply({'id':identifier,'media':m})
  need(0<=size<=65536 and self.headers.get('Content-Type')=='application/json','请求格式无效。')
  o=json.loads(self.rfile.read(size));need(type(o)==dict,'请求数据无效。')
  if route in ('/api/video-read-status','/api/video-read-stop'):
   return self.reply(read_export.query(o.get('id'),route.endswith('-stop')))
  if route.startswith('/api/bridge-'):
   if not local:return self.reply({},403)
   import bridge_jobs
   return self.reply(bridge_jobs.handle(route[len('/api/bridge-'):],o,stream_id))
  if route.startswith('/api/studio-'):
   if not local:return self.reply({},403)
   import studio_jobs
   return self.reply(studio_jobs.handle(route[len('/api/studio-'):],o,stream_id))
  if route=='/api/jx-auto' and not local:return self.reply({},403)
  if route.startswith('/api/jx-'):
   import jx_jobs
   return self.reply(jx_jobs.handle(route[8:],o,stream_id))
  if route=='/api/code' and local:
   with MUTEX:pair_code=[secrets.token_hex(5).upper(),time.time()+180,5];return self.reply({'code':pair_code[0]})
  if route=='/api/revoke' and local:
   with MUTEX:paired.clear();streams.clear();pair_code=None;return self.reply({'ok':True})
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
     if src.is_file() and src.suffix.lower() in ('.webp','.png','.mp4','.jpg','.webm','.mov','.jpeg') and any(src.resolve().is_relative_to(p.resolve()) for p in [w.yx.DEFAULT/'public/assets',w.yx.DEFAULT/'public/library',w.yx.DEFAULT/'public/library/video-shotcraft',w.yx.DEFAULT/'public/library/lieflat-lens']):data[kind]=stream_id(src)
    rows.append(data)
   return self.reply(dict(items=rows,matches=result['matched'],total=sum(z['total'] for z in result['counts'].values()),previews=sum(z['previews'] for z in result['counts'].values()),missing=len(result['errors'])))
  if route=='/api/job':
   if not local and record(o['id'])['kind']=='koubo':return self.reply({},403)
   return self.reply(details(o['id']))
  if route=='/api/ko-ready' and local:return self.reply({'busy':bool(active and active.s['state'] in ARMED)})
  if route=='/api/ko-start':
   if not local:return self.reply({},403)
   from ko_engine import start
   with MUTEX:
    need(not active or active.s['state'] not in ARMED,'已有任务在制作，请等待完成。')
    return self.reply(begin(start(o,token,pending,safe_dir,key)))
  with MUTEX:
   if route=='/api/cancel':
    need(active and active.d.name==o.get('id') and active.s['state'] in ARMED,'找不到执行中的任务。')
    if not local and active.s['kind']=='koubo':return self.reply({},403)
    active.cancel();return self.reply({'ok':True})
   if route in ('/api/start','/api/resume'):
    need(not active or active.s['state'] not in ARMED,'已有任务在进行中。')
    if route=='/api/resume':
     d=safe_dir(o['id']);j=Job(d)
     need(j.s.get('kind')=='upload' and j.s['state'] in ('held','cancelled'),'此任务不能续跑。')
     j.event(0,'准备接续，复查输入',state='queued')
    else:
     opts=clean_options(o)
     d=safe_dir(o['id']);auth=pending.get(d.name)
     need(auth and auth[0]==token and auth[1]>time.time() and auth[2]=='legacy','请重新导入素材。');pending.pop(d.name)
     j=Job(d,opts)
    return self.reply(begin(j))
  return self.reply({},404)
if __name__=='__main__':
 class Server(ThreadingHTTPServer):
  daemon_threads=True
 with Server(('127.0.0.1',8867),Api) as server:
  for old in jobs():
   if old['state'] in ARMED:
    j=Job(safe_dir(old['id']));j.event(j.s['stage'],'本机服务曾中断，可以用原片创建新版。' if old['kind']=='koubo' else '本机服务曾中断，可从已完成阶段继续。',state='held')
  print('刘量剪辑工作室 '+ORIGIN+'/produce.html',flush=True)
  try:server.serve_forever()
  finally:
   if active:active.cancel()
