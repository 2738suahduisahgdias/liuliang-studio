# SPDX-License-Identifier: AGPL-3.0-only
"""Read the reviewed, packaged editing skills only. No access to user workspaces."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
import json
import hashlib
import argparse
import webbrowser

BASE=Path(__file__).resolve().parent
SKILLS=BASE.parent.parent/'skills'
HOST='127.0.0.1'
PORT=17867
def read(key, name):
    entry=SKILLS/key/name
    if entry.resolve()!=entry or not entry.is_relative_to(SKILLS/key) or '..' in entry.parts:
        raise ValueError('文件路径异常')
    data=entry.read_bytes()
    if hashlib.sha256(data).hexdigest()!=INDEX[key][name]:
        raise ValueError('本地文件已更改，请使用原始版本或在检查后重建清单')
    return data
INDEX=json.loads((BASE/'manifest.json').read_text())
def get(path):
    static={'/':('index.html','text/html'),'/cuts.js':('cuts.js','text/javascript'),'/cuts.css':('cuts.css','text/css'),
            '/ll-studio.css':('ll-studio.css','text/css'),'/ll-studio.js':('ll-studio.js','text/javascript')}
    if path in static:
        file,mime=static[path]
        return (BASE/file).read_bytes(),mime,None
    if path=='/health':
        return b'{"app":"liuliang-cut-skills"}','application/json',None
    if path=='/skills':
        return json.dumps({key:len(value) for key,value in INDEX.items()}).encode(),'application/json',None
    for key in INDEX:
        if path=='/source/'+key:
            return read(key,'SKILL.md'),'text/plain',None
        if path=='/download/'+key:
            b=BytesIO()
            with ZipFile(b,'w',compression=ZIP_DEFLATED) as z:
                for name in sorted(INDEX[key]):
                    z.writestr(key+'/'+name,read(key,name))
            return b.getvalue(),'application/zip',key+'.zip'
    return None
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get_all('Host')!=[f'{HOST}:{PORT}'] or self.headers.get('Sec-Fetch-Site')=='cross-site' and self.path!='/':
            return self.send_error(403)
        try:
            answer=get(self.path)
        except (ValueError,OSError):
            return self.send_error(409,'Modified or missing files')
        if not answer:
            return self.send_error(404)
        body,mime,name=answer
        self.send_response(200)
        self.send_header('Content-Type',mime if name else mime+'; charset=utf-8')
        if name:self.send_header('Content-Disposition','attachment; filename="'+name+'"')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'")
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*args): pass
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--open',action='store_true',help='打开浏览器')
    args=p.parse_args()
    with ThreadingHTTPServer((HOST,PORT),Handler) as server:
        url=f'http://{HOST}:{PORT}/'
        print('刘量 · Skills  '+url,flush=True)
        if args.open:webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
