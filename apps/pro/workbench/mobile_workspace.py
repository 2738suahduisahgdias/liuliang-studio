"""Authenticated phone workspace using the Mac's existing business routes."""
import gzip
import hashlib
import http.client
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
READ = {'/api/state','/api/revision','/api/draft-progress','/api/work-archive',
        '/export.csv','/clone.zip','/images.zip'}
WRITE = set('''job plan collection-start collection-pause pause resume stop cancel
    note-counts note-count-progress clone-start clone-retry clone-stop clone-video-document
    draft-batch draft-batch-stop workspace-draft draft-send lead user-maintain user-followup
    user-response user-draft contact-response contact-followup contact-generate
    content-create content-save content-restore content-ai clone-text-source clone-text-preview
    clone-image-create clone-image-retry prepare-creator draft message-draft save-draft message-save
    asset-upload authors-index authors-fill comment-screenshot purpose-create purpose-step purpose-report'''.split())


class Devices:
    """A local, unbundled database. Store only digests of device cookies."""
    def __init__(self, db):
        self.path = db.parent / 'mobile-access.sqlite3'

    def connect(self):
        conn = sqlite3.connect(self.path)
        conn.execute('CREATE TABLE IF NOT EXISTS device (digest TEXT PRIMARY KEY)')
        conn.execute('CREATE TABLE IF NOT EXISTS sharing (id INTEGER PRIMARY KEY, port INTEGER)')
        return conn

    def port(self):
        if not self.path.exists():
            return 0
        with closing(self.connect()) as conn:
            row = conn.execute('SELECT port FROM sharing WHERE id=1').fetchone()
        return row[0] if row else 0

    def enable(self, port):
        with closing(self.connect()) as conn, conn:
            conn.execute('INSERT OR REPLACE INTO sharing VALUES (1,?)',(port,))

    def add(self, token):
        with closing(self.connect()) as conn, conn:
            conn.execute('INSERT INTO device VALUES (?)',(self.digest(token),))

    @staticmethod
    def digest(token):
        return hashlib.sha256(token.encode()).hexdigest()

    def known(self, token):
        if not token or len(token)>128:
            return False
        with closing(self.connect()) as conn:
            return bool(conn.execute('SELECT 1 FROM device WHERE digest=?',(self.digest(token),)).fetchone())

    def revoke(self):
        with closing(self.connect()) as conn, conn:
            conn.execute('DELETE FROM device')
            conn.execute('DELETE FROM sharing')


def shell():
    base = (ROOT/'static/index.html').read_text()
    navigation = (ROOT/'static/phone-navigation.html').read_text()
    return (base[:base.index('<body>')].replace('</head>', '<link rel="stylesheet" href="/phone.css"></head>')
            + navigation + base[base.index('<main>'):].replace('/mobile-control.js','/phone.js')).encode()


def business(handler, method, body=None):
    path = urlsplit(handler.path).path
    if not handler.path.startswith('/') or handler.path.startswith('//') or '#' in handler.path:
        return handler.output(400)
    allowed = (path in READ or re.fullmatch(r'/covers/[a-f0-9]{24}/[\w.-]+|/assets/asset_[a-f0-9]{24}\.(png|jpg|webp|gif)',path)) if method=='GET' else path.removeprefix('/api/') in WRITE and path.startswith('/api/')
    if not allowed:
        return handler.output(403,'{"error":"请在 Mac 工作台处理此项设置。"}'.encode(),'application/json')
    port = handler.server.desktop_port
    headers = {'Origin':f'http://127.0.0.1:{port}','X-Workbench':'1','Content-Type':'application/json'}
    # Never forward phone cookies, Host, redirects or user-supplied destination URLs.
    marker = handler.headers.get('X-Phone-Request','')
    if method=='POST' and re.fullmatch('[a-f0-9]{32}',marker):
        headers['X-Phone-Request']=marker
    try:
        with closing(http.client.HTTPConnection('127.0.0.1',port,timeout=240)) as conn:
            conn.request(method,handler.path,body=body,headers=headers)
            response=conn.getresponse()
            data=response.read()
            if path=='/api/state' and response.status==200:
                state=json.loads(data)
                for key in ('local_paths','model_config','image_config','acceptance','events'):
                    state.pop(key,None)
                data=json.dumps(state,ensure_ascii=False).encode()
            extra=[]
            if len(data)>4096 and 'json' in (response.getheader('Content-Type') or '') and 'gzip' in handler.headers.get('Accept-Encoding',''):
                data=gzip.compress(data,compresslevel=1)
                extra.extend([('Content-Encoding','gzip'),('Vary','Accept-Encoding')])
            if response.getheader('Content-Disposition'):
                extra.append(('Content-Disposition',response.getheader('Content-Disposition')))
            return handler.output(response.status,data,response.getheader('Content-Type'),extra)
    except (OSError,http.client.HTTPException):
        return handler.output(503,'{"error":"Mac 暂时未响应，请检查连接并重试。"}'.encode(),'application/json')
