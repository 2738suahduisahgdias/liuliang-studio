"""Community task journal, localhost-only broker and Agent CLI. Python 3.10+."""
import argparse
import csv
import hashlib
import io
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("REDNOTE_DATA", ROOT / "data")).resolve()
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

PORT = int(os.environ.get("REDNOTE_PORT", "8795"))
BASE = f"http://127.0.0.1:{PORT}"
FIELDS = ("id", "title", "author", "text", "likes", "url")
FINAL = {"done", "partial", "failed", "verification"}

def db():
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    c = sqlite3.connect(DATA / "research.sqlite3", timeout=12)
    c.row_factory = sqlite3.Row
    c.executescript("""
      CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, kind TEXT, query TEXT, target INTEGER,
        source TEXT, state TEXT, created REAL, updated REAL, reason TEXT DEFAULT '', lease TEXT DEFAULT '');
      CREATE TABLE IF NOT EXISTS hits(task TEXT, id TEXT, body TEXT, PRIMARY KEY(task,id));
      CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
    """)
    return c

def setting(c,key):
    row = c.execute("SELECT v FROM settings WHERE k=?", (key,)).fetchone()
    return row[0] if row else ""

def put(c,key,value):
    c.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (key,str(value)))

def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()

def task(c, tid):
    row = c.execute("SELECT id,kind,query,target,source,state,created,updated,reason,(SELECT COUNT(*) FROM hits WHERE task=t.id) AS count FROM tasks t WHERE id=?", (tid,)).fetchone()
    if not row: raise ValueError("任务不存在")
    return dict(row)

def hits(c,tid):
    return [json.loads(r[0]) for r in c.execute("SELECT body FROM hits WHERE task=? ORDER BY rowid",(tid,))]

def encode(rows, fmt):
    if fmt == "jsonl": return ''.join(json.dumps(row,ensure_ascii=False)+'\n' for row in rows).encode()
    out = io.StringIO(newline='')
    writer = csv.writer(out)
    writer.writerow(["作品或评论编号","作品标题","作者","评论原文","赞","原帖链接"])
    for row in rows:
        vals = [str(row.get(k) or '') if row.get(k)!=0 else '0' for k in FIELDS]
        writer.writerow(["'"+v if v.lstrip().startswith(('=','+','-','@')) else v for v in vals])
    return out.getvalue().encode('utf-8-sig')

def result_folder(c, t):
    install = Path(setting(c, "install_directory") or ROOT)
    category = "作品搜索" if t["kind"] == "search" else "原帖评论"
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", t["query"]).strip(" .")[:40] or category
    return install / "下载结果" / category / f"{name}_{t['id']}"

def export(c, tid):
    folder = result_folder(c, task(c, tid))
    if not folder.parents[2].is_dir():
        raise OSError("安装目录不可用，请连接安装盘后重试")
    folder.mkdir(parents=True, exist_ok=True)
    rows = hits(c,tid)
    for fmt in ("csv","jsonl"):
        tmp = folder/(secrets.token_hex(6)+".tmp")
        tmp.write_bytes(encode(rows,fmt))
        tmp.replace(folder/("results."+fmt))
    return str(folder)

def allowed_url(value):
    u=urlsplit(value)
    return u.scheme=="https" and u.hostname=="www.xiaohongshu.com" and bool(re.fullmatch(r"/(?:explore|search_result(?:_ai)?|discovery/item)/[a-f0-9]{24}/?",u.path))

def expire(c):
    # Preserve partial data when Chrome closes or the service worker disappears.
    c.execute("UPDATE tasks SET state='partial',reason='浏览器连接中断，已保留此前读到的记录',updated=? WHERE state='running' AND updated<?",(time.time(),time.time()-240))

def bridge(c, action, p, token, origin):
    c.execute("BEGIN IMMEDIATE")
    if action=="pair":
        code=str(p.get("code",""))
        if time.time()>float(setting(c,"expires") or 0) or not secrets.compare_digest(digest(code),setting(c,"code")):
            raise ValueError("配对码无效或已过期")
        new=secrets.token_urlsafe(32)
        put(c,"token",digest(new));put(c,"origin",origin);put(c,"code","");put(c,"expires",0)
        return {"token":new}
    if not token or origin!=setting(c,"origin") or not secrets.compare_digest(digest(token),setting(c,"token")):
        raise PermissionError("请先配对")
    put(c,"seen",time.time());expire(c)
    if action=="claim":
        if c.execute("SELECT 1 FROM tasks WHERE state='running'").fetchone():return {}
        r=c.execute("SELECT id FROM tasks WHERE state='queued' ORDER BY created LIMIT 1").fetchone()
        if not r:return {}
        lease=secrets.token_urlsafe(18)
        c.execute("UPDATE tasks SET state='running',updated=?,lease=? WHERE id=?",(time.time(),lease,r[0]))
        return {"task":task(c,r[0]),"lease":lease}
    if action!="progress":raise ValueError("未知请求")
    tid=p.get("task",""); t=task(c,tid)
    owner=c.execute("SELECT lease FROM tasks WHERE id=?",(tid,)).fetchone()[0]
    if not owner or not secrets.compare_digest(owner,str(p.get("lease",""))):raise PermissionError("任务凭证无效")
    if t["state"]!="running":return {"state":t["state"],"count":t["count"]}
    remaining=t["target"]-t["count"]
    for r in p.get("rows",[]):
        if remaining<=0:break
        row={k:str(r[k])[:4000] if r.get(k) is not None else "" for k in FIELDS}
        if not row['id'] or not allowed_url(row["url"]):continue
        if c.execute("INSERT OR IGNORE INTO hits VALUES(?,?,?)",(tid,row['id'],json.dumps(row,ensure_ascii=False))).rowcount: remaining-=1
    state=p.get('state','running')
    if state not in FINAL|{'running'}:raise ValueError("任务状态无效")
    if remaining<=0:state='done'
    elif state=='done':state='partial'
    c.execute("UPDATE tasks SET state=?,updated=?,reason=? WHERE id=?",(state,time.time(),str(p.get('reason',''))[:400],tid))
    return {"state":state,"count":t["target"]-remaining}

class Handler(BaseHTTPRequestHandler):
    def parse_request(self):
        if not super().parse_request(): return False
        if self.headers.get("Host") != f"127.0.0.1:{PORT}":
            self.send_error(403)
            return False
        return True

    def log_message(self,*args):pass
    def reply(self,status,data,ctype="application/json",extra=None):
        body=data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status)
        for k,v in (extra or {}).items():self.send_header(k,v)
        self.send_header("Content-Type",ctype);self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'self'; object-src 'none'; frame-ancestors 'none'")
        self.end_headers();self.wfile.write(body)
    def valid_host(self):return self.headers.get('Host') in (f'127.0.0.1:{PORT}',f'localhost:{PORT}')
    def do_GET(self):
        if not self.valid_host():return self.reply(403,{})
        path=urlsplit(self.path).path
        if path=="/health":return self.reply(200,{"app":"rednote-agent-workspace","data":str(DATA)})
        if path=="/api/setup":
            skill_root = ROOT.parent if ROOT.name == "scripts" and (ROOT.parent / "SKILL.md").is_file() else ROOT
            return self.reply(200,{"skill":str(skill_root/"SKILL.md"),"extension":str(ROOT/"extension")})
        if path.startswith("/api/"):
            with db() as c:
                expire(c)
                if path=="/api/tasks":
                    ids=c.execute("SELECT id FROM tasks ORDER BY created DESC").fetchall()
                    return self.reply(200,{"tasks":[task(c,i[0]) for i in ids],"paired":bool(setting(c,"token")),"online":time.time()-float(setting(c,"seen") or 0)<90})
                m=re.fullmatch(r"/api/tasks/([a-f0-9]{16})(?:/(csv|jsonl))?",path)
                if m:
                    tid,fmt=m.groups()
                    try:t=task(c,tid)
                    except ValueError:return self.reply(404,{})
                    rows=hits(c,tid)
                    if fmt:return self.reply(200,encode(rows,fmt),"application/octet-stream",{"Content-Disposition":f'attachment; filename="{tid}.{fmt}"'})
                    return self.reply(200,{"task":t,"rows":rows,"folder":str(result_folder(c,t))})
            return self.reply(404,{})
        name=path.lstrip("/") or "index.html"
        if name not in {"index.html","app.js","style.css","media/wechat.jpg","media/goodpace-home.jpg","media/radar-tour.mp4","media/03-draft.png"}:return self.reply(404,{})
        f=ROOT/"web"/name
        if name.startswith("media/") and not f.is_file():
            f = ROOT / "web" / Path(name).name
        if name=="media/radar-tour.mp4":
            # 支持浏览器拖动播放，仅处理这段演示片的单区间请求。
            media=f.read_bytes()
            total=len(media)
            headers={"Accept-Ranges":"bytes"}
            byte_range=re.fullmatch(r"bytes=([0-9]{0,16})-([0-9]{0,16})",self.headers.get("Range",""))
            if not byte_range:
                return self.reply(200,media,"video/mp4",headers)
            start,end=byte_range.groups()
            if start:
                first=int(start)
                last=min(int(end),total-1) if end else total-1
            else:
                first=max(0,total-int(end or 0))
                last=total-1
            if first>last:
                headers["Content-Range"]=f"bytes */{total}"
                return self.reply(416,b"","video/mp4",headers)
            headers["Content-Range"]=f"bytes {first}-{last}/{total}"
            return self.reply(206,media[first:last+1],"video/mp4",headers)
        self.reply(200,f.read_bytes(),mimetypes.guess_type(f.name)[0] or "application/octet-stream")
    def do_POST(self):
        origin=self.headers.get("Origin","")
        save=re.fullmatch(r"/api/tasks/([a-f0-9]{16})/export",self.path)
        if save:
            if origin != BASE:
                return self.reply(403,{})
            try:
                with db() as c:
                    c.execute("BEGIN IMMEDIATE")
                    folder=export(c,save[1])
                return self.reply(200,{"folder":folder})
            except ValueError as e:return self.reply(404,{"error":str(e)})
            except (OSError,sqlite3.Error):return self.reply(503,{"error":"保存失败，请检查安装盘是否已连接并可写。"})
        if not self.valid_host() or not re.fullmatch(r"chrome-extension://[a-p]{32}",origin):return self.reply(403,{})
        action=self.path.removeprefix("/bridge/")
        if self.path!="/bridge/"+action:return self.reply(404,{})
        try:
            size=int(self.headers.get("Content-Length",0))
            if size<1 or size>2_000_000:raise ValueError("请求大小无效")
            p=json.loads(self.rfile.read(size))
            if not isinstance(p,dict):raise ValueError("请求无效")
            with db() as c:r=bridge(c,action,p,self.headers.get("Authorization","").removeprefix("Bearer "),origin)
            self.reply(200,r)
        except (ValueError,TypeError,AttributeError) as e:self.reply(400,{"error":str(e)})
        except PermissionError as e:self.reply(403,{"error":str(e)})

def ensure():
    def probe():
        try:
            with urlopen(BASE+"/health",timeout=1) as r: h=json.load(r)
        except OSError:return False
        if h.get("app")!="rednote-agent-workspace" or h.get("data")!=str(DATA):raise SystemExit("端口已被其他实例占用")
        return True
    if probe():return
    subprocess.Popen([sys.executable,str(Path(__file__).resolve()),"serve"],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
    for _ in range(40):
        time.sleep(.1)
        if probe():return
    raise SystemExit("本地服务启动失败，请运行 xhs.py serve 查看原因")

def main():
    cli=argparse.ArgumentParser();sub=cli.add_subparsers(dest='command',required=True)
    for name in ('serve','start','pair'):sub.add_parser(name)
    s=sub.add_parser('search');s.add_argument('keyword');s.add_argument('--limit',type=int,default=20)
    s=sub.add_parser('comments');s.add_argument('--run',required=True);s.add_argument('--item',required=True,type=int);s.add_argument('--limit',type=int,default=30)
    for name in ('search','comments'):
        sub.choices[name].add_argument('--queue-offline', action='store_true', help='已配对的插件离线时仍保留排队任务')
    for name in ('status','export','cancel'):sub.add_parser(name).add_argument('id')
    a=cli.parse_args()
    if a.command=='serve':
        launch_example(PORT,ROOT/'web','index.html',['style.css', 'app.js', 'index.html', 'media/fx0.mp4', 'media/fx1.mp4', 'media/fx2.mp4', 'media/fx3.mp4', 'media/fx4.mp4', 'media/fx5.mp4', 'media/fx6.mp4', 'media/fx7.mp4'])
        db().close();ThreadingHTTPServer(('127.0.0.1',PORT),Handler).serve_forever();return
    ensure()
    with db() as c:
        c.execute("BEGIN IMMEDIATE");expire(c)
        if a.command=='pair':
            code=secrets.token_urlsafe(12);put(c,'code',digest(code));put(c,'expires',time.time()+600);result={"code":code,"extension":str(ROOT/'extension'),"expires_in_minutes":10}
        elif a.command in ('search','comments'):
            if a.limit<1:cli.error('--limit 必须为正数')
            source=''
            if a.command=='comments':
                if task(c,a.run)['kind']!='search':cli.error('--run 需要搜索任务编号')
                rows=hits(c,a.run)
                if not 1<=a.item<=len(rows):cli.error('作品序号不在该次结果中')
                row=rows[a.item-1];source=row['url'];query=row['title']
            else:query=a.keyword.strip()
            if not query:cli.error('请填写关键词')
            if not setting(c,'token'):
                cli.error('未配对，未创建任务。请先运行 python3 xhs.py pair 并在扩展中完成配对。')
            if not a.queue_offline and time.time()-float(setting(c,'seen') or 0)>=90:
                cli.error('已配对的插件离线，未创建任务。请打开已配对的 Chrome 个人资料，检查扩展是否已启用。需要离线排队可加 --queue-offline。')
            tid=secrets.token_hex(8);now=time.time()
            c.execute("INSERT INTO tasks(id,kind,query,target,source,state,created,updated) VALUES(?,?,?,?,?,'queued',?,?)",(tid,a.command,query,a.limit,source,now,now))
            result=task(c,tid)
        elif a.command=='status':result=task(c,a.id)
        elif a.command=='cancel':
            c.execute("UPDATE tasks SET state='cancelled',reason='已取消',updated=? WHERE id=? AND state IN ('running','queued')",(time.time(),a.id));result=task(c,a.id)
        elif a.command=='export':result={"folder":export(c,a.id),"task":task(c,a.id)}
        else:result={}
    view_id=result.get("id") or result.get("task",{}).get("id")
    if view_id:result["task_url"]=BASE+"/?task="+view_id
    print(json.dumps({**result,"workspace":BASE+"/"},ensure_ascii=False))
if __name__=="__main__":
    try:main()
    except (ValueError,sqlite3.Error) as e:sys.exit(str(e))
