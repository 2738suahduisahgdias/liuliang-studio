#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 刘量
"""刘量 Studio 本地入口。仅支持列出的产品，不执行 URL 或网页传入的命令。"""
import argparse
import html
import http.client
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOME = Path(__file__).resolve().parent
REMOTE = 'https://llmseeding.cn'
HOST, PORT = '127.0.0.1', 17866
ADDR = f'{HOST}:{PORT}'
HERE = 'http://' + ADDR
NONCE = secrets.token_hex(24)
REPO = 'https://github.com/2738suahduisahgdias/liuliang-studio'
# 名称、固定端口、工作路径、识别路径、识别值、可随本仓库启动的命令
APPS = {
    'jx': ('刘量 · AI 视频素材管理工作台', 17864, '/', '/health', ('app', 'jxDemo'), ('start.py',)),
    'yx': ('刘量 · AI 导演与特效工作台', 8765, '/library/director', '/library/director', ('刘量 · AI 导演与特效工作台','刘量 · AI 导演与特效工作台', '刘量导演与动效素材库', '刘量 · 映序'), ('start.py',)),
    'edit': ('刘量 · AI 视频剪辑工作台', 8867, '/', '/', ('刘量 · AI 视频剪辑工作台','刘量剪辑工作室', '刘量 · AI 视频剪辑工作台'), ('start.py',)),
    'tw': ('刘量 · AI 图文运营工作台', 17638, '/', '/health', ('service', 'tuwen-local-01'), ('server.py',)),
    'brand': ('刘量 · AI 品牌洞察工作台', 8794, '/research', '/research', ('刘量 · AI 品牌洞察工作台','品牌雷达', '刘量 · AI 品牌洞察工作台'), ('app.py','--port','8794')),
    'pro': ('刘量 · AI 获客雷达工作台（专业版）', 18793, '/', '/health', ('app','proPortable'), ('start.py',)),
    'red': ('刘量 · AI 市场调研工作台（免费版）', 8795, '/', '/health', ('app', 'rednote-agent-workspace'), ('xhs.py','serve')),
    'cutskills': ('刘量 · AI 视频创作技能库', 17867, '/', '/health', ('app','liuliang-cut-skills'), ('start.py',)),
}
LOCK = threading.Lock()
STARTED = {}

def folder(key):
    return HOME / 'apps' / ('skills' if key=='cutskills' else key)

def command(key):
    args = APPS[key][-1]
    if not args:
        return None
    base = folder(key)
    entry = base / args[0]
    if entry.resolve() != entry or not entry.is_file():
        return None
    venv = base / '.venv' / ('Scripts/python.exe' if os.name=='nt' else 'bin/python')
    return [str(venv) if venv.is_file() else sys.executable, '-B', *args]

def check(key):
    _,port,_,path,expected,_ = APPS[key]
    conn = http.client.HTTPConnection(HOST, port, timeout=0.72)
    try:
        conn.request('GET',path,headers={'Connection':'close'})
        with conn.getresponse() as res:
            if res.status != 200:
                return 'busy'
            raw = res.read(16384).decode('utf-8','replace')
        if path == '/health':
            valid = json.loads(raw).get(expected[0]) == expected[1]
        else:
            title = raw.partition('<title>')[2].partition('</title>')[0]
            valid = bool(title) and any(s in title for s in expected)
        return 'running' if valid else 'busy'
    except ConnectionRefusedError:
        return 'ready' if command(key) else 'missing'
    except (OSError,ValueError,AttributeError,http.client.HTTPException,RecursionError):
        return 'busy'
    finally:
        conn.close()

def address(key):
    return 'http://' + HOST + ':' + str(APPS[key][1]) + APPS[key][2]

def start(key):
    with LOCK:
        if check(key) != 'ready':
            return
        prior = STARTED.get(key)
        if prior and prior.poll() is None:
            return
        cmd = command(key)
        if cmd:
            if os.getenv('LL_UV') and (HOME/'bootstrap.py').is_file():
                cmd=[sys.executable,'-X','utf8',str(HOME/'bootstrap.py'),'--launch',key]
            STARTED[key] = subprocess.Popen(cmd,cwd=folder(key),stdin=subprocess.DEVNULL)
    for _ in range(24):
        if check(key)=='running':
            break
        time.sleep(.15)

def requirements(key):
    import shutil
    if os.environ.get('LL_UV'):
        return '<section><h2>本机环境</h2><p>按工作台自动准备 Python、Node.js 和媒体工具。失败可关闭服务后双击“修复与诊断 Repair”。诊断仅记录平台、组件状态与错误类型。</p></section>'
    checks={'Python 3.11+':sys.version_info>=(3,11)}
    keys=[key] if key else [k for k in APPS if folder(k).is_dir()]
    for k in keys:
        root=folder(k)
        for dep in {'jx':['python3.12','xcode-select','ffmpeg','ffprobe'],'edit':['ffmpeg','ffprobe'],'yx':['node','npm','ffmpeg'],'tw':['node','npm']}.get(k,[]):
            checks[dep]=bool(shutil.which(dep))
        if k=='jx':
            checks['macOS']=sys.platform=='darwin'
            for file in ['镜寻/models/model_quantized.onnx','镜寻Demo工程/D06/models/ggml-base.bin']:
                checks[file.split('/')[-1]]=(root/file).is_file()
        if k=='tw':
            for dep in ('sharp','qrcode-terminal'):checks[dep]=(root/'node_modules'/dep/'package.json').is_file()
        if k=='yx':checks['导演工作台前端依赖']=(root/'node_modules').is_dir()
        if k=='cutskills':checks['技能文件']=(HOME/'skills').is_dir()
        if k in ('tw','edit'):
            checks['Kimi Code（发布）']=bool(shutil.which('kimi') or (Path.home()/'.kimi-code/bin/kimi').is_file())
            checks['刘量发布技能']=any((Path.home()/base/'skills/liuliang-publish/SKILL.md').is_file() for base in ['.agents','.codex'])
    return '<section><h2>本机依赖检测</h2><p>仅检查文件和命令是否存在，不会安装软件或登录账号。</p>'+''.join('<div>'+html.escape(k)+(' · 已找到' if ok else ' · 未找到，请按 README 配置')+'</div>' for k,ok in checks.items())+'</section>'

def page(key):
    status = check(key) if key else None
    title = APPS[key][0] if key else '刘量 Studio'
    if not key:
        body = '<p>选择工作台查看运行状态。首次启动自动准备基础依赖，请保持联网和终端开启。商业服务和账号需另行授权。</p>' + ''.join(
            f'<a href="/app/{k}">{v[0]}</a>' for k,v in APPS.items() if folder(k).is_dir())
        body += '<p>刘量 · AI 账号采集与复盘插件位于 apps/capture。在扩展管理页选择“加载已解压的扩展程序”。</p><a href="https://llmseeding.cn/studio/plugins/">插件安装说明</a><p>AI 接入：安装并登录支持的命令行客户端，或在启动前配置服务商环境变量。运行“修复与诊断”检查登录态与能力等级。正式制作仍须取得视听回执。</p>'
    else:
        info = REMOTE + '/studio/desk/'+key+'/'
        if status == 'running':
            body = f'<p>工作台正在本机运行。</p><a href="{address(key)}">打开工作台 →</a>'
        elif status=='ready':
            running = key in STARTED and STARTED[key].poll() is None
            body = ('<p>正在启动，请查看本机终端输出。</p>' if running else
                    f'<p>使用双击入口启动时自动准备依赖。准备完成后会另开工作台。</p><form method="post" action="/start/{key}"><input type="hidden" name="confirm" value="{NONCE}"><button>在本机启动 {APPS[key][0]}</button></form>')
        elif status=='busy':
            body = '<p>没有确认该端口上的应用身份。请检查是否有其他服务占用端口。</p>'
        else:
            note = '（正式版默认 8793；开源脱敏演示请进入 apps/pro 运行 python3 start.py，端口 18793）' if key == 'pro' else ''
            body = f'<p>暂未连接。若已安装，请先启动工作台。尚未安装可查看对应产品的安装方式。{note}</p>'
        body += f'<a href="/app/{key}">重新检查</a><a href="{info}#install">安装说明</a><a href="/">其他产品</a>'
    return f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>{html.escape(title)}</title><style>body{{font:17px/1.7 -apple-system,BlinkMacSystemFont,sans-serif;background:#faf8f6;color:#222031;margin:10vh auto;padding:0 22px;max-width:680px}}article{{border:1px solid #dedbe3;border-radius:22px;background:white;padding:28px}}h1{{font-size:30px;margin:0}}a,button{{display:inline-block;font:inherit;padding:9px 16px;border-radius:12px;background:#ffead6;color:#823309;margin:8px 9px 0 0;border:0;text-decoration:none;cursor:pointer}}button{{background:#9a4106;color:white}}footer{{font-size:14px;margin-top:25px}}</style>
    <article><h1>{html.escape(title)}</h1>{body}{requirements(key)}</article><footer>仅本机运行 · 保持终端开启 <a href="{REPO}">源码与许可</a></footer></html>'''

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,code,data='',mime='text/plain',cors=False,redirect=None):
        data=data.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        if cors:
            self.send_header('Access-Control-Allow-Origin',REMOTE)
            self.send_header('Access-Control-Allow-Methods','GET')
            self.send_header('Access-Control-Allow-Private-Network','true')
            self.send_header('Vary','Origin')
        if redirect:
            self.send_header('Location',redirect)
        self.end_headers()
        if data:
            self.wfile.write(data)

    def allowed(self):
        return self.headers.get_all('Host')==[ADDR] and 'Transfer-Encoding' not in self.headers

    def product(self,name):
        return next((key for key in APPS if self.path==f'/{name}/{key}'),None)

    def do_OPTIONS(self):
        if (self.allowed() and self.product('presence') and self.headers.get_all('Origin')==[REMOTE]
            and self.headers.get('Access-Control-Request-Method')=='GET'):
            return self.reply(204,cors=True)
        self.reply(403)

    def do_GET(self):
        if not self.allowed():
            return self.reply(403)
        key=self.product('presence')
        if key:
            if self.headers.get_all('Origin')!=[REMOTE]:
                return self.reply(403)
            return self.reply(200,json.dumps({'app':'liuliang-studio','product':key,'status':check(key)}),'application/json',True)
        key=self.product('app')
        if key or self.path=='/':
            return self.reply(200,page(key),'text/html')
        self.reply(404)

    def do_POST(self):
        key=self.product('start')
        h=self.headers
        if (not key or not self.allowed() or h.get_all('Origin')!=[HERE] or
            h.get('Content-Type')!='application/x-www-form-urlencoded' or h.get_all('Content-Length')!=[str(len(NONCE)+8)]):
            return self.reply(403)
        if not secrets.compare_digest(self.rfile.read(len(NONCE)+8),('confirm='+NONCE).encode()):
            return self.reply(403)
        try:
            start(key)
        except OSError:
            return self.reply(500,'启动失败，请在终端查看对应工作台的安装说明。')
        self.reply(303,redirect=address(key) if check(key)=='running' else '/app/'+key)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    try:
        server=ThreadingHTTPServer((HOST,PORT),Handler)
    except OSError:
        raise SystemExit('端口已被使用。请检查已有助手是否仍在运行。')
    print('刘量 Studio 本机入口：'+HERE+'/  ·  Ctrl+C 停止助手，已启动的程序请分别关闭。',flush=True)
    if not args.no_browser:
        webbrowser.open(HERE+'/')
    with server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__=='__main__':
    main()
