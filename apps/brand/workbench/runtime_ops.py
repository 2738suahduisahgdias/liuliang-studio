"""Read-only health, installation preflight, consistent backups and safe diagnostics."""
from contextlib import closing
import hashlib,uuid,json,os,platform,shutil,socket,sqlite3,tempfile,time,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def preflight(target):
 p=Path(target).expanduser();p.mkdir(parents=True,exist_ok=True)
 with tempfile.NamedTemporaryFile(dir=p):pass
 free=shutil.disk_usage(p).free
 if free<512*1024*1024:raise ValueError('可用空间不足512MB，请释放空间或选择其他安装目录')
 s=socket.socket();s.settimeout(1);occupied=s.connect_ex(('127.0.0.1',8794))==0;s.close()
 return dict(os=platform.system(),architecture=platform.machine(),target=str(p.resolve()),writable=True,free_bytes=free,port_occupied=occupied,database_exists=(p/'data/workbench.sqlite3').exists(),codex_installed=bool(shutil.which('codex')),kimi_installed=bool(__import__('cli_fallback').available()))

def database_health(root=ROOT):
 db=Path(root)/'data/workbench.sqlite3'
 if not db.exists():return {'status':'uninitialized','message':'新安装，数据库尚未初始化'}
 try:
  with closing(sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True,timeout=2)) as c:
   result=c.execute('PRAGMA quick_check').fetchone()[0]
   if result!='ok':raise ValueError(result)
   row=c.execute('SELECT value FROM state WHERE id=1').fetchone()
   if row is not None and not isinstance(json.loads(row[0]),dict):raise ValueError('业务状态不是有效对象')
  return {'status':'ok'}
 except (sqlite3.Error,ValueError) as e:return {'status':'error','message':str(e)}

def backup(root=ROOT):
 root=Path(root);check=database_health(root)
 if check['status']=='error':raise ValueError('数据库检查失败，未进行覆盖或重建：'+check['message'])
 dest=root/'backups'/(time.strftime('%Y%m%d-%H%M%S')+'-'+uuid.uuid4().hex[:8]);dest.mkdir(parents=True,exist_ok=False,mode=0o700)
 db=root/'data/workbench.sqlite3'
 if db.exists():
  with closing(sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True)) as src,closing(sqlite3.connect(dest/'workbench.sqlite3')) as dst:src.backup(dst)
 for name in ['research','model-config.json']:
  p=root/'data'/name
  if p.is_dir():shutil.copytree(p,dest/name)
  elif p.is_file():shutil.copy2(p,dest/name)
 (dest/'manifest.json').write_text(json.dumps(dict(created_at=time.strftime('%Y-%m-%dT%H:%M:%S%z'),database=check,version=(root/'VERSION').read_text().strip()),ensure_ascii=False))
 return str(dest)

def restore(backup_dir,root=ROOT):
 root=Path(root);source=Path(backup_dir).resolve();db=source/'workbench.sqlite3'
 if root.resolve()==ROOT.resolve():
  with socket.socket() as sock:
   if sock.connect_ex(('127.0.0.1',int(os.environ.get('BRAND_RADAR_PORT','8794'))))==0:raise ValueError('恢复前请先停止品牌雷达服务，现有数据未改动')
 if not (source/'manifest.json').is_file() or not db.is_file():raise ValueError('请选择品牌雷达生成的完整备份目录')
 with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as c:
  if c.execute('PRAGMA quick_check').fetchone()[0]!='ok':raise ValueError('备份数据库校验失败，未覆盖现有数据')
  c.execute('SELECT value FROM state WHERE id=1').fetchone()
 current=backup(root);data=root/'data';temp=data/'workbench.restore.tmp'
 shutil.copy2(db,temp);os.replace(temp,data/'workbench.sqlite3')
 for suffix in ['-wal','-shm']:
  p=data/('workbench.sqlite3'+suffix)
  if p.exists():p.unlink()
 for name in ['research','model-config.json']:
  p=source/name
  if not p.exists():continue
  target=data/name
  if target.is_dir():shutil.move(str(target),str(Path(current)/(name+'.before-restore')))
  if p.is_dir():shutil.copytree(p,target)
  else:shutil.copy2(p,target)
 return {'restored_from':str(source),'previous_data_backup':current}

def status(root=ROOT):
 root=Path(root);events=root/'data/logs/service-events.jsonl';last=[]
 if events.exists():
  for line in events.read_text().splitlines()[-20:]:
   try:last.append(json.loads(line))
   except ValueError:pass
 return dict(product='品牌雷达',installation_id=hashlib.sha256(os.path.normcase(str((root/'data').resolve())).encode()).hexdigest(),version=(root/'VERSION').read_text().strip(),checked_at=time.strftime('%Y-%m-%dT%H:%M:%S%z'),database=database_health(root),events=last)

def diagnostics(root=ROOT):
 root=Path(root);folder=root/'exports';folder.mkdir(exist_ok=True);path=folder/('品牌雷达诊断-'+time.strftime('%Y%m%d-%H%M%S')+'.zip')
 # Strict whitelist: no configs, credentials, comments or generic log contents.
 with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as z:z.writestr('status.json',json.dumps(status(root),ensure_ascii=False,indent=2))
 return str(path)

if __name__=='__main__':
 import argparse
 p=argparse.ArgumentParser();p.add_argument('action',choices=['status','backup','restore','diagnostics','preflight']);p.add_argument('--backup');p.add_argument('--target',default=str(ROOT));a=p.parse_args()
 if a.action=='restore':
  print(json.dumps(restore(a.backup),ensure_ascii=False,indent=2));raise SystemExit
 print(json.dumps(preflight(a.target) if a.action=='preflight' else status() if a.action=='status' else {'path':backup() if a.action=='backup' else diagnostics()},ensure_ascii=False,indent=2))
