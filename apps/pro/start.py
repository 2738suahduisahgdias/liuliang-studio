"""Run the customer's existing professional edition against a disposable workspace."""
import ast,sys,os,tempfile,shutil,json,webbrowser,threading
from pathlib import Path
from http.server import ThreadingHTTPServer
base=Path(__file__).resolve().parent
if len(sys.argv)==1:
    sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
    from portable import serve
    serve('pro')
    sys.exit(0)
original=Path(sys.argv[1]).expanduser().resolve() if len(sys.argv)>1 else base
if not (original/'release_package.py').is_file():sys.exit('请指定已安装的专业版源码目录，参见 README.md')
tmp=tempfile.TemporaryDirectory(prefix='ll-pro-')
root=Path(tmp.name)
tree=ast.parse((original/'release_package.py').read_text(encoding='utf-8'))
for node in tree.body:
 if isinstance(node,ast.Assign) and getattr(node.targets[0],'id','')=='APP_FILES':
  for rel in ast.literal_eval(node.value):
   src=original/rel
   if rel.startswith(('static/','docs/')) or rel.endswith('.py') and '/' not in rel:
    if not src.is_file() or src.resolve()!=src or not src.is_relative_to(original):continue
    dest=root/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,dest)
for src in (original/'static').rglob('*'):
 if src.is_file() and src.resolve()==src and src.suffix in ('.js','.css','.html','.svg','.png','.webp','.json','.woff2','.jpg'):
  dest=root/src.relative_to(original);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,dest)
shutil.copyfile(original/'VERSION',root/'VERSION')
os.chdir(root);sys.path.insert(0,str(root))
import app
if Path(app.__file__).parent!=root:sys.exit('未找到独立程序副本')
rows,drafts=json.loads((base/'sample.json').read_text(encoding='utf-8'))
def reset():
 app.init()
 s=app.read()
 s['notes']=[dict(id='research',title='中医馆获客 · 脱敏研究',url='',author='',text='',collected_count=len(rows))]
 s['comments']=[];s['drafts']=[]
 for i,(uid,cat,stage,kind,status,date,sent,topic) in enumerate(rows,1):
  cid='c'+str(i)
  s['comments'].append(dict(id=cid,source_id=cid,note_id='research',seq=i,kind=kind,parent_seq=None,user='匿名 '+str(uid),text=cat+' · '+kind,displayed_time=date,category=cat,reason='',stage=stage,media_note='',classification_method='',comment_region='',comment_region_status=''))
  if topic in drafts:s['drafts'].append(dict(id='d'+str(i),comment_id=cid,body=drafts[topic],status='draft',at=date,method='历史草稿'))
 with app.connect() as db:app.save(db,s)
 app.init()
reset()
page=root/'static/index.html'
page.write_text(page.read_text(encoding='utf-8').replace('</body>','<script src="/static/ll-guide.js"></script></body>'))
(root/'static/ll-guide.js').write_text("""const help=document.createElement('section');help.style.cssText='padding:12px;background:white;color:#222';help.textContent='脱敏空间 · 从评论筛选需求，保存草稿和跟进。正式接入请退出此进程，在原版配置门店、区域、竞品及执行器。';const r=document.createElement('button');r.textContent='恢复演示数据';r.onclick=async()=>{const res=await fetch('/api/sample-reset',{method:'POST',headers:{'X-Workbench':'1'}});if(res.ok)location.reload()};help.append(r);document.body.prepend(help)""")
class Sandbox(app.Handler):
 def do_POST(self):
  if not self.valid_host() or self.headers.get('Origin')!='http://127.0.0.1:18793' or self.headers.get('X-Workbench')!='1':return self.respond(403,{})
  if self.path=='/api/sample-reset':
   for p in (root/'data').glob('workbench.sqlite3*'):p.unlink()
   reset();return self.respond(200,{'ok':True})
  if self.path not in ['/api/'+k for k in ('save-draft','user-maintain','user-followup','user-response','contact-followup','contact-response')]:return self.respond(403,{'error':'演示空间禁止外发或联网任务'})
  return super().do_POST()
 def do_GET(self):
  if self.path=='/static/ll-guide.js':return self.respond(200,(root/'static/ll-guide.js').read_bytes(),'text/javascript')
  return super().do_GET()
from http.server import HTTPServer
with HTTPServer(('127.0.0.1',18793),Sandbox) as server:
 webbrowser.open('http://127.0.0.1:18793/')
 server.serve_forever()
