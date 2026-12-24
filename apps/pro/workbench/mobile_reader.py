"""Paired Wi-Fi workspace served by the local Mac."""
import mobile_workspace as workspace
import binascii
import hmac
import ipaddress
import re
import secrets
import struct
import subprocess
import threading
import time
import zlib
from html import escape
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

ROOT = Path(__file__).resolve().parent
LOCK = threading.RLock()
listener = None
PAGE = 20
PRIVATE = [ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')]


def wifi_network():
    import psutil,socket
    networks=psutil.net_if_stats()
    for name,addresses in psutil.net_if_addrs().items():
        if not networks.get(name) or not networks[name].isup:continue
        if not re.search('wi-?fi|wireless|无线|wlan|^en0$',name,re.I):continue
        for addr in addresses:
            if addr.family!=socket.AF_INET or not addr.netmask:continue
            iface=ipaddress.ip_interface(addr.address+'/'+addr.netmask)
            if any(iface.network.subnet_of(net) for net in PRIVATE):return iface
    raise ValueError('请连接使用私有 IPv4 的无线局域网。')

def qr_png(url):
    import qrcode,io
    out=io.BytesIO()
    qrcode.make(url).save(out,format='PNG')
    return out.getvalue()


class Reader(ThreadingHTTPServer):
    daemon_threads = True
    def __init__(self, interface, db, desktop_port=8793):
        self.network = interface.network
        self.db = db.resolve().as_uri()+'?mode=ro'
        self.devices = workspace.Devices(db)
        self.desktop_port = desktop_port
        self.auth_lock = threading.RLock()
        super().__init__((str(interface.ip),self.devices.port()), PhoneHandler)
        self.url = 'http://%s:%s/' % self.server_address
        self.renew()

    def renew(self):
        with self.auth_lock:
            self.code = f'{secrets.randbelow(10**8):08}'
            self.deadline = time.monotonic()+900
            self.tries = 0

    def verify_request(self,request,client_address):
        return ipaddress.ip_address(client_address[0]) in self.network

    def login(self,code):
        with self.auth_lock:
            if not self.active_code():
                return None
            if not hmac.compare_digest(self.code,code):
                self.tries += 1
                return None
            self.code = ''
            session = secrets.token_urlsafe(32)
            self.devices.add(session)
            return session

    def active_code(self):
        return self.code if self.tries<10 and time.monotonic()<self.deadline else ''

    def revoke(self):
        with self.auth_lock:
            self.devices.revoke()
            self.code = ''


def control(action,db,desktop_port=8793):
    global listener
    with LOCK:
        if action=='mobile-stop' and listener:
            listener.revoke()
            listener.shutdown()
            listener.server_close()
            listener=None
        if action in ('mobile-start','mobile-renew'):
            if listener is None:
                service = Reader(wifi_network(),db,desktop_port)
                try:
                    service.qr = qr_png(service.url)
                    service.devices.enable(service.server_port)
                except Exception:
                    service.server_close()
                    raise
                listener=service
                threading.Thread(target=service.serve_forever,daemon=True).start()
            elif action=='mobile-renew':
                listener.renew()
        if listener:
            with listener.auth_lock:
                return dict(enabled=True,url=listener.url,code=listener.active_code(),
                            remaining=max(0,int(listener.deadline-time.monotonic())) if listener.active_code() else 0)
        return dict(enabled=False)


def h(value):
    return escape(str(value if value is not None else ''),quote=True)


def link(label,path,**params):
    url=path+('?' + urlencode({k:v for k,v in params.items() if v}) if params else '')
    return f'<a href="{h(url)}">{h(label)}</a>'


def page(title,body,nav=True):
    links='<nav>'+''.join(link(t,p) for t,p in [('作品','/works'),('评论','/comments'),('客户','/clients')])+'</nav>' if nav else ''
    return ('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>刘量 · 获客雷达专业版｜商机地图、AI 客服与私域客户管理系统</title><link rel="stylesheet" href="/reader.css"><header>刘量AI获客雷达 <small>手机工作台</small></header>'
            +links+'<main><h1>'+h(title)+'</h1>'+body+'</main></html>').encode()


class PhoneHandler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass

    def output(self,status,body=b'',mime='text/html; charset=utf-8',headers=()):
        self.send_response(status)
        for k,v in headers:self.send_header(k,v)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','same-origin')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.xhscdn.com; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def correct_host(self):
        return self.headers.get('Host')==self.server.url[7:-1]

    def authenticated(self):
        cookie=SimpleCookie()
        try:cookie.load(self.headers.get('Cookie',''))
        except CookieError:return False
        key=cookie.get('radar_phone')
        return bool(key and self.server.devices.known(key.value))

    def do_GET(self):
        if not self.correct_host():return self.output(403)
        path=urlsplit(self.path).path
        if path=='/reader.css':
            return self.output(200,(ROOT/'static/mobile-reader.css').read_bytes(),'text/css')
        if not self.authenticated():
            if path.startswith('/api/'):return self.output(401,'{"error":"请在这台手机完成配对。"}'.encode(),'application/json')
            return self.output(200,page('连接你的 Mac','<form method="post" action="/pair"><label>Mac 工作台上的 8 位配对码<input name="code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="one-time-code" required></label><button>配对并打开工作台</button><p>同一 Wi-Fi 下使用。这台手机会记住配对。</p></form>',False))
        if path=='/':return self.output(200,workspace.shell())
        if path=='/help':
            return self.output(200,page('手机工作台使用说明','<article><h2>连接与执行</h2><p>手机和 Mac 连接同一可信 Wi-Fi。搜索、采集和 AI 拟稿在 Mac 上运行，保持 Mac 唤醒。账号登录、扩展配对和模型设置在 Mac 工作台处理。</p><h2>查看进度</h2><p>打开任务记录查看排队、执行状态和回执。草稿中的发送操作需要逐条核对。</p><a href="/">返回工作台</a></article>',False))
        legacy={'/works':'notes','/comments':'library','/clients':'leads'}
        if path in legacy:return self.output(303,headers=[('Location','/#'+legacy[path])])
        if re.fullmatch(r'/[a-z][a-z0-9_-]*\.(?:js|css)',path):
            if path in ('/mobile-control.js','/help.js'):return self.output(404)
            asset=ROOT/'static'/path[1:]
            if asset.is_file():return self.output(200,asset.read_bytes(),'text/css' if path.endswith('.css') else 'text/javascript')
        return workspace.business(self,'GET')

    def do_POST(self):
        if not self.correct_host() or self.headers.get('Origin')!=self.server.url.rstrip('/'):return self.output(403)
        path=urlsplit(self.path).path
        if path!='/pair':
            if not self.authenticated():return self.output(401)
            if self.headers.get('X-Workbench')!='1' or self.headers.get_content_type()!='application/json':return self.output(403)
            size=self.headers.get('Content-Length','')
            limit=17*1024*1024 if path=='/api/asset-upload' else 4*1024*1024 if path.startswith('/api/purpose-') else 20000
            if not size.isdigit() or not 0<int(size)<=limit:return self.output(400)
            return workspace.business(self,'POST',self.rfile.read(int(size)))
        size=self.headers.get('Content-Length','')
        if not size.isdigit() or not 0<int(size)<=128:return self.output(400)
        code=parse_qs(self.rfile.read(int(size)).decode('ascii',errors='ignore')).get('code',[''])[0]
        session=self.server.login(code if re.fullmatch('[0-9]{8}',code) else '')
        if not session:return self.output(403,page('配对码无效','<p>请核对数字；如已使用、过期或多次输错，请在 Mac 工作台换一个配对码。</p>'+link('重新输入','/'),False))
        self.output(303,headers=[('Location','/'),('Set-Cookie','radar_phone='+session+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=34560000')])
