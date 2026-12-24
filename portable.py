"""Common loopback server for the customer follow-up workspace."""
import json,threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parent
def serve(key):
 base=ROOT/'apps'/key
 if key!='pro':raise ValueError('仅用于客户跟进工作区')
 port=18793
 files={'/':(base/'portable.html','text/html; charset=utf-8'),'/work.js':(base/'portable.js','application/javascript'),'/base.css':(ROOT/'portable.css','text/css')}
 sample={'/sample':(base/'sample.json','application/json')}
 class Web(BaseHTTPRequestHandler):
  def log_message(self,*args):pass
  def do_GET(self):
   addr='127.0.0.1:'+str(self.server.server_port)
   if self.headers.get('Host')!=addr:return self.send_error(403)
   url=urlsplit(self.path).path
   if url=='/health':body=json.dumps({'app':'proPortable'}).encode();kind='application/json'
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
