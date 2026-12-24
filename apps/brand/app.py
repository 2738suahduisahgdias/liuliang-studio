"""Launch the original application with a separate, loopback-only sample process."""
from pathlib import Path
import os,sys,subprocess as sp
root=Path(__file__).resolve().parent
native=root/'workbench'
if __name__=='__main__':
    env=dict(os.environ,PYTHONUTF8='1')
    env.pop("TW_LOCAL_DIR",None)
    env.pop("TW_PORT",None)
    demo=sp.Popen([sys.executable,'-X','utf8','-B','example.py'],cwd=root,env=env)
    try:
        print('脱敏数据 http://127.0.0.1:18794/',flush=True)
        rc=sp.call([sys.executable,'-X','utf8','-B','app.py',*['--port', '8794']],cwd=native,env=env)
    finally:
        if demo.poll() is None:demo.terminate()
        demo.wait()
    sys.exit(rc)
