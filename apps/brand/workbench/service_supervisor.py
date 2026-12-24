"""Monitor Brand Radar, record actual exits, restart with bounded backoff."""
import json,os,signal,subprocess,sys,time
from service_launcher import healthy,PORT
from pathlib import Path
ROOT=Path(__file__).resolve().parent
LOGS=ROOT/'data/logs';LOGS.mkdir(parents=True,exist_ok=True)
def event(kind,**kw):
 with (LOGS/'service-events.jsonl').open('a') as f:f.write(json.dumps(dict(time=time.strftime('%Y-%m-%d %H:%M:%S%z'),event=kind,**kw),ensure_ascii=False)+'\n')
def run():
 lock=(LOGS/'supervisor.lock').open('a+')
 try:
  import process_lock
  process_lock.acquire(lock,False)
 except (BlockingIOError,OSError):return
 (LOGS/'supervisor.pid').write_text(str(os.getpid()));event('supervisor_started',pid=os.getpid());failures=0
 while True:
  import runtime_ops
  check=runtime_ops.database_health(ROOT)
  if check['status']=='error':
   event('database_error',message=check['message']);time.sleep(30);continue
  started=time.monotonic()
  with (LOGS/'server.log').open('ab',buffering=0) as out:
   child=subprocess.Popen([sys.executable,'-u',str(ROOT/'app.py'),'--port',str(PORT)],cwd=ROOT,stdin=subprocess.DEVNULL,stdout=out,stderr=out)
   (LOGS/'server.pid').write_text(str(child.pid));event('server_started',pid=child.pid)
   unhealthy=0
   while child.poll() is None:
    time.sleep(2)
    if time.monotonic()-started<10:continue
    unhealthy=0 if healthy() else unhealthy+1
    if unhealthy>=3:
     event('health_check_failed',pid=child.pid,consecutive_failures=unhealthy)
     child.terminate()
     try:child.wait(timeout=5)
     except subprocess.TimeoutExpired:child.kill();child.wait()
     break
   code=child.wait()
  lifetime=time.monotonic()-started;failures=failures+1 if lifetime<30 else 0;delay=min(30,2**min(failures,5))
  event('server_exited',pid=child.pid,exit_code=code,signal=-code if code<0 else None,running_seconds=round(lifetime),restart_in_seconds=delay)
  time.sleep(delay)
if __name__=='__main__':run()
