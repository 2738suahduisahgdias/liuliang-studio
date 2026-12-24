"""Common loopback server for the portable media and lead workspaces."""
import json,threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parent
def serve(key):
 base=ROOT/'apps'/key
 video=key=='jx'
 port=17864 if video else 18793
 media=base/'镜寻Demo工程'
 files={'/':(base/'portable.html','text/html; charset=utf-8'),'/work.js':(base/'portable.js','application/javascript'),'/base.css':(ROOT/'portable.css','text/css')}
 sample={'/sample':(media/'media-sources.json' if video else base/'sample.json','application/json')}
 if video:sample.update({'/fx%d.mp4'%i:(media/'media'/('fx%d.mp4'%i),'video/mp4') for i in range(8)})
 lock=threading.Lock()
 model=None
 def encode(payload):
  nonlocal model
  import sys,io,base64
  from PIL import Image
  with lock:
   if model is None:
    sys.path[:0]=[str(media),str(base/'镜寻')]
    import models,core
    for name,hashval in models.assets.items():
     if not name.startswith('face_'):
      models.download(models.clip+name,base/'镜寻/models'/Path(name).name,hashval)
    model=core.CLIP()
   if 'text' in payload:return model.text((str(payload['text'])[:220],))[0].tolist()
   with Image.open(io.BytesIO(base64.b64decode(payload['jpg'],validate=True))) as img:
    if img.format!='JPEG' or max(img.size)>640:raise ValueError()
    return model.images([img.convert('RGB')])[0].tolist()
 class Web(BaseHTTPRequestHandler):
  def log_message(self,*args):pass
  def do_POST(self):
   host='127.0.0.1:'+str(self.server.server_port)
   if not video or self.path!='/vector' or self.headers.get('Host')!=host or self.headers.get('Origin')!='http://'+host or self.headers.get('Content-Type')!='application/json':return self.send_error(403)
   try:
    size=int(self.headers['Content-Length'])
    if not 0<size<500000:return self.send_error(413)
    out=json.dumps(encode(json.loads(self.rfile.read(size)))).encode()
   except Exception as e:
    print('本机视觉识别失败',type(e).__name__,flush=True);return self.send_error(503)
   self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(out)
  def do_GET(self):
   addr='127.0.0.1:'+str(self.server.server_port)
   if self.headers.get('Host')!=addr:return self.send_error(403)
   url=urlsplit(self.path).path
   if url=='/health':body=json.dumps({'app':'jxDemo' if video else 'proPortable'}).encode();kind='application/json'
   elif url in files or self.server.server_port==port and url in sample:
    path,kind=files.get(url) or sample[url];body=path.read_bytes()
   else:return self.send_error(404)
   self.send_response(200)
   self.send_header('Content-Type',kind)
   self.send_header('Content-Length',str(len(body)))
   self.send_header('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
   self.send_header('Cache-Control','no-store')
   self.send_header('Referrer-Policy','no-referrer')
   self.end_headers();self.wfile.write(body)
 with ThreadingHTTPServer(('127.0.0.1',port),Web) as server,ThreadingHTTPServer(('127.0.0.1',port+10000),Web) as own:
  threading.Thread(target=own.serve_forever,daemon=True).start()
  print('http://127.0.0.1:%d/'%port,flush=True)
  server.serve_forever()
