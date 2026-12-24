"""Run with Python 3.10+: python3 install.py [--start]. No customer data imported."""
import argparse,json,os,platform,plistlib,shutil,subprocess,sys,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def main():
    if sys.version_info<(3,10): raise SystemExit('需要 Python 3.10+')
    p=argparse.ArgumentParser();p.add_argument('--start',action='store_true');a=p.parse_args()
    print('安装目录:',ROOT)
    provider=next((n for n in ('codex','kimi') if shutil.which(n)),None)
    print('文本引擎:',provider or '尚未安装 CLI；基础工作台可用，AI需登录CLI或配置API')
    print('Chrome插件目录:',ROOT/'extension')
    if not a.start:return
    try:
        with urllib.request.urlopen('http://127.0.0.1:8793/api/revision',timeout=2) as response:
            if response.status==200:
                print('8793已有服务；保留现有实例，不启动第二份。');return
    except Exception:pass
    log=Path.home()/'Library/Logs/xhs-workbench' if sys.platform=='darwin' else ROOT/'logs'
    log.mkdir(parents=True,exist_ok=True)
    if sys.platform=='darwin':
        label='com.xhs.workbench';folder=Path.home()/'Library/LaunchAgents';folder.mkdir(parents=True,exist_ok=True)
        target=folder/(label+'.plist')
        spec={'Label':label,'ProgramArguments':[sys.executable,str(ROOT/'app.py')],'WorkingDirectory':str(ROOT),'RunAtLoad':True,'KeepAlive':True,'ThrottleInterval':15,'StandardOutPath':str(log/'service.log'),'StandardErrorPath':str(log/'error.log'),'EnvironmentVariables':{'PATH':os.environ.get('PATH','/usr/bin:/bin')}}
        if target.exists():
            existing=plistlib.loads(target.read_bytes())
            if existing.get('WorkingDirectory')!=str(ROOT):raise SystemExit('已有其他目录的后台服务，请先确认迁移；不会覆盖。')
        target.write_bytes(plistlib.dumps(spec))
        domain='gui/'+str(os.getuid())
        result=subprocess.run(['launchctl','bootstrap',domain,str(target)],capture_output=True)
        if result.returncode: subprocess.run(['launchctl','kickstart',domain+'/'+label],check=True)
    else:
        with (log/'service.log').open('ab') as output:
            opts={'creationflags':subprocess.DETACHED_PROCESS|subprocess.CREATE_NEW_PROCESS_GROUP} if os.name=='nt' else {'start_new_session':True}
            subprocess.Popen([sys.executable,str(ROOT/'app.py')],cwd=ROOT,stdin=subprocess.DEVNULL,stdout=output,stderr=output,**opts)
    print('后台启动已请求：http://127.0.0.1:8793/；日志:',log)
if __name__=='__main__':main()
