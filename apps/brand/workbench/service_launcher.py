"""Verified single-instance Brand Radar startup, never opens a failed page."""
import json,os,socket,subprocess,sys,time,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parent
PORT=int(os.environ.get('BRAND_RADAR_PORT','8794'))
def healthy():
 try:
  with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/api/service-health',timeout=2) as r:
   v=json.load(r);return r.status==200 and v.get('product')=='品牌雷达' and v.get('database',{}).get('status')=='ok'
 except Exception:return False

def start():
 import runtime_ops
 check=runtime_ops.database_health(ROOT)
 if check['status']=='error':raise SystemExit('数据库检查失败，原文件已保留：'+check['message'])
 logs=ROOT/'data/logs';logs.mkdir(parents=True,exist_ok=True)
 lock=(logs/'startup.lock').open('a+')
 import process_lock
 process_lock.acquire(lock)
 if healthy():print(f'品牌雷达已运行：http://127.0.0.1:{PORT}/');return
 with socket.socket() as s:
  if s.connect_ex(('127.0.0.1',PORT))==0:raise SystemExit(f'端口{PORT}已占用，但未通过品牌雷达健康检查。请查看运行状态；未结束其他进程。')
 log=logs/'server.log'
 with log.open('ab',buffering=0) as out:
  options=dict(cwd=ROOT,stdin=subprocess.DEVNULL,stdout=out,stderr=out,close_fds=True)
  if sys.platform=='win32':options['creationflags']=subprocess.CREATE_NEW_PROCESS_GROUP|subprocess.DETACHED_PROCESS
  else:options['start_new_session']=True
  target='app.py' if sys.platform=='win32' else 'service_supervisor.py'
  args=[sys.executable,'-u',str(ROOT/target)]
  if target=='app.py':args+=['--port',str(PORT)]
  child=subprocess.Popen(args,**options)
 (logs/'supervisor.pid').write_text(str(child.pid))
 for _ in range(60):
  if healthy():print(f'品牌雷达已独立启动：http://127.0.0.1:{PORT}/');return
  if child.poll() is not None:break
  time.sleep(.3)
 raise SystemExit('启动未通过健康检查，请查看日志：'+str(log))
if __name__=='__main__':
 start()
 if '--open' in sys.argv:
  import webbrowser
  webbrowser.open(f'http://127.0.0.1:{PORT}/')
