"""本机素材库。原片只读，个人说明与分析进度保存在独立 SQLite。"""
from pathlib import Path
import os, sys, sqlite3, json, threading, io, subprocess, urllib.request, urllib.parse, secrets
from http.server import ThreadingHTTPServer
BASE=Path(__file__).resolve().parent
sys.path.insert(0,str(BASE.parent/'镜寻'))
import core,search,server
import library_api as lib
import content_api as ca
import trash_api,operations
from PIL import Image
from core import np
PORT=int(os.environ.get('JX_PORT','17864'))
URL='http://127.0.0.1:'+str(PORT)
paths=json.loads((BASE/'paths.json').read_text())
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

def ro():
 c=sqlite3.connect((BASE/'sample.sqlite').as_uri()+'?mode=ro&immutable=1',uri=True)
 c.row_factory=sqlite3.Row
 return c
search.connect=ro
search.BASE=BASE
mutex=threading.RLock()
engine=None
def get():
 global engine
 with mutex:
  if engine is None:
   engine=search.Search(core.CLIP())
   if paths:engine.prepare_labels()
   with ro() as c:engine.vectors(c)
  return engine
def similar(ref,raw):
 e=get()
 with ro() as c:idx,arr=e.vectors(c)
 exclude=0
 if ref:
  if ref>=500000:exclude,v=lib.local_vector(ref,e.model)
  else:
   matches=np.flatnonzero(idx[:,0]==ref) if len(idx) else []
   if not len(matches):raise ValueError('画面不存在')
   v=arr[matches[0]]
 else:
  im=Image.open(io.BytesIO(raw))
  if im.width*im.height>24000000:raise ValueError('请选小于 2400 万像素的图片')
  v=e.model.images([im.convert('RGB')])[0]
 chosen=[];seen=set()
 for i in np.argsort(-(arr@v)):
  fid,vid,t=map(int,idx[i])
  if vid in seen or fid==ref:continue
  seen.add(vid)
  chosen.append({'vid':vid,'id':fid,'t':t,'labels':[]})
  if len(chosen)>=16:break
 return {'items':lib.matching(v,exclude)[:12]+chosen}
from music_index import roots as music_roots
audio={row[0]:row[1:] for row in json.loads((BASE/'audio.json').read_text())}
class LocalServer(ThreadingHTTPServer):
 # Keep loopback bursts of thumbnails from filling the default five slots.
 request_queue_size=64

class Demo(server.Handler):
 timeout=30
 def start(self,mime,*args,**kwargs):
  if mime=='video/mp4' and getattr(self,'audio_mime',None):mime=self.audio_mime
  super().start(mime,*args,**kwargs)
 def request_handler(self):
  # Allow a browser to navigate to the dashboard only. All API and media requests keep their same-origin check.
  landing = (self.command == 'GET' and self.path == '/' and
             self.headers.get('Sec-Fetch-Mode') == 'navigate' and
             self.headers.get('Sec-Fetch-Dest') == 'document')
  if self.headers.get('Host')!='127.0.0.1:'+str(PORT) or (not landing and self.headers.get('Sec-Fetch-Site','none') not in ('none','same-origin')):return self.send({},code=403)
  self.audio_mime=None
  loc=urllib.parse.urlsplit(self.path)
  args={k:v[0] for k,v in urllib.parse.parse_qs(loc.query).items()}
  i=int(args.get('id',0))
  if loc.path.startswith('/ops/'):return operations.handle(self,URL,loc.path[5:])
  if loc.path=='/portraits':return ca.portrait_api(self,URL,i,args)
  if loc.path=='/teach':return ca.teach(self,URL,get,ro)
  if loc.path=='/ai':return self.send(ca.public_state())
  if loc.path=='/ai-edit':return ca.edit(self,URL)
  if loc.path=='/scan-issues':return self.send(ca.watch.issues())
  if loc.path=='/scan-status':return self.send(ca.watch.status())
  if loc.path=='/text-shelf':return lib.output_sync.change_text(self,URL)
  if loc.path=='/video-shelf':return lib.video_shelf.change(self,URL,ca.watch)
  if loc.path=='/output-pictures':return lib.video_shelf.pictures(self,args)
  if loc.path=='/folder-rule':return lib.folder_rules.change(self,URL,ca.watch)
  if loc.path=='/sync':return self.send(lib.delta(args))
  if loc.path=='/reveal':
   if self.command!='POST' or self.headers.get('Origin')!=URL or self.headers.get_content_type()!='application/json':return self.send({},code=403)
   n=int(self.headers.get('Content-Length','0'))
   if not 0<n<128:return self.send({},code=400)
   obj=json.loads(self.rfile.read(n))
   v=obj.get('v') if isinstance(obj,dict) else None
   if type(v)!=int:return self.send({},code=400)
   row=lib.pathinfo(v) if v>100000 else None
   if row:p,stamp=row['path'],row['stamp']
   elif str(v) in paths:p,_,stamp=paths[str(v)]
   else:return self.send({},code=404)
   if not lib.safe(p,stamp) or not Path(p).is_file():return self.send({'error':'原盘未连接或原文件已变化'},code=409)
   result=subprocess.run((['explorer.exe','/select,',p] if os.name=='nt' else ['/usr/bin/open','-R',p]),timeout=12)
   return self.send({'ok':not result.returncode},code=500 if result.returncode else 200)
  if loc.path=='/cleanup-trash':return trash_api.handle(self,URL,ca.watch)
  if loc.path=='/compare':return self.send(ca.audit())
  if loc.path in ['/media/fx0.mp4', '/media/fx1.mp4', '/media/fx2.mp4', '/media/fx3.mp4', '/media/fx4.mp4', '/media/fx5.mp4', '/media/fx6.mp4', '/media/fx7.mp4'] or loc.path in ['/media/ll0.mp4', '/media/ll1.mp4', '/media/ll2.mp4', '/media/ll3.mp4']:return self.stream(str(BASE/loc.path[1:]))
  if loc.path=='/':
   data=lib.page()
   self.send_response(200)
   self.send_header('Content-Type','text/html;charset=utf-8')
   self.send_header('Cache-Control','no-store')
   self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
   self.send_header('Content-Length',str(len(data)))
   self.end_headers()
   if self.command!='HEAD':self.wfile.write(data)
   return
  if loc.path in ('/health','/index-status'):
   with lib.connect() as c:state=lib.status(c)
   return self.send({'app':'jxDemo','videos':state['base']+state.get('ready',0),'status':state})
  if loc.path in ('/description','/index-control','/resource-kind','/music-hide'):return lib.write(self,i,loc.path,URL)
  if loc.path=='/history':
   if i>=100000 and not lib.pathinfo(i):return self.send({},code=404)
   with lib.connect() as c:rows=[dict(r) for r in c.execute('select * from history where v=? order by rev desc limit 30',(i,))]
   return self.send({'items':rows})
  if loc.path=='/offline':
   p=BASE/'D05/offline'/f'{i}.mp4'
   if not (str(i) in paths or lib.pathinfo(i)) or not p.is_file() or p.is_symlink():return self.send({},code=404)
   return self.stream(str(p))
  if loc.path in ('/media','/compat') and i>=100000:
   row=lib.playback(i)
   if not row or not lib.safe(row['path'],row['stamp']):return self.send({},code=409)
   if loc.path=='/compat':
    t=max(0,min(row['dur'],float(args.get('t','0'))))
    return self.transcode(row,t)
   if args.get('proxy')=='1' and lib.safe(row['proxy'],row['proxystamp']):return self.stream(row['proxy'])
   return self.stream(row['path'])
  if loc.path=='/thumb' and i>=500000:
   j=lib.thumb(i)
   if j:return self.send(j,'image/jpeg')
   return self.send(b'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#293245"/><path d="M150 76v28l24-14z" fill="#92a9d0"/></svg>','image/svg+xml')
  if loc.path=='/search':
   q=args.get('q','')[:150]
   r=lib.extend(q,get().query(q),get())
   if q:r['evidence']=operations.evidence(q)
   r['items']=[x for x in r['items'] if x['vid'] not in lib.folder_rules.legacy()]
   return self.send(r)
  if loc.path=='/similar':
   raw=None
   if not i:
    n=int(self.headers.get('Content-Length','0'))
    if not 0<n<=8000000 or self.headers.get('Origin')!=URL:return self.send({},code=400)
    raw=self.rfile.read(n)
   resp=similar(i,raw)
   resp['items']=[x for x in resp['items'] if x['vid'] not in lib.folder_rules.legacy()]
   return self.send(resp)
  if loc.path=='/thumb':
   with ro() as c:r=c.execute('select jpg from thumbs where id=?',(i,)).fetchone()
   if r:return self.send(r[0],'image/jpeg')
  if loc.path=='/audio':
   track=audio.get(i) or lib.output_sync.recording(i)
   if not track:return self.send({},code=404)
   name,rel,size,mtime,_=track
   if i in audio:
    root=next((d for d in music_roots if d.name==name),None)
    if root is None:return self.send({},code=404)
    p=root/rel
   else:
    try:root,p=lib.output_sync.source(rel)
    except ValueError:return self.send({},code=404)
   if lib.inventory.app_private(p):return self.send({},code=404)
   mime={'.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4'}.get(p.suffix.lower())
   if not mime or root.is_symlink() or not p.resolve().is_relative_to(root) or p.is_symlink() or not p.is_file():return self.send({},code=404)
   st=p.stat()
   if st.st_size!=size or str(st.st_mtime_ns)!=mtime:return self.send({},code=409)
   self.audio_mime=mime
   return self.stream(str(p))
  if loc.path=='/media':
   if str(i) not in paths or lib.inventory.app_private(paths[str(i)][0]):return self.send({},code=404)
   p,proxy,stamp=paths[str(i)]
   if core.stamp(Path(p))!=stamp:raise ValueError('原文件已改变')
   return self.stream(proxy if args.get('proxy')=='1' and proxy and lib.safe(proxy,ca.proxies.get(str(i))) else p)
  return self.send({},code=404)
if __name__=='__main__':
 if '--open' in sys.argv:
  try:
   if json.load(urllib.request.urlopen(URL+'/health',timeout=1))['app']=='jxDemo':
    __import__('webbrowser').open(URL);sys.exit(0)
  except Exception:pass
 subprocess.run([sys.executable,'-B','bundle.py','--preview'],cwd=BASE,check=True)
 launch_example(PORT,BASE,'preview.html',['preview.html', 'media/fx0.mp4', 'media/fx1.mp4', 'media/fx2.mp4', 'media/fx3.mp4', 'media/fx4.mp4', 'media/fx5.mp4', 'media/fx6.mp4', 'media/fx7.mp4'])
 if 'JX_LISTEN_FD' in os.environ:
  import socket
  sock=socket.socket(fileno=int(os.environ.pop('JX_LISTEN_FD')))
  sock.set_inheritable(False)
  srv=LocalServer(('127.0.0.1',PORT),Demo,bind_and_activate=False)
  srv.socket.close();srv.socket=sock
 else:srv=LocalServer(('127.0.0.1',PORT),Demo)
 print('刘量 · AI 视频素材管理工作台 2.1 本机版',URL,'按 Control + C 退出',flush=True)
 if '--open' in sys.argv:__import__('webbrowser').open(URL)
 lib.folder_rules.setup()
 lib.track_arrivals()
 ca.launch()
 lib.output_sync.start(ca.watch)
 threading.Thread(target=lib.page,daemon=True).start()
 threading.Thread(target=get,daemon=True).start()
 threading.Thread(target=lib.monitor,daemon=True).start()
 try:srv.serve_forever()
 except KeyboardInterrupt:pass
 finally:
  srv.server_close()
  proc=getattr(ca.watch,'stream',None)
  if proc and proc.poll() is None:proc.terminate()
