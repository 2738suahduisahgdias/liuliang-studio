"""浏览器本机导出稿。任务内临时保存，审后清除，报告仅本次服务会话可查询。"""
from pathlib import Path
from tempfile import TemporaryDirectory
import secrets,threading,time
import edit_av as vr
import ll_review_input as ri
LOCK=threading.Lock()
TASKS={}
def start(stream,size,cuts=None):
    vr.authorized(vr.request_enabled())
    if not 0<size<=2*1024**3:raise ValueError('导出视频需小于 2 GB。')
    key=secrets.token_hex(16)
    stop=threading.Event()
    with LOCK:
        for k,v in list(TASKS.items()):
            if v[1]['state']!='running' and time.time()-v[2]>3600:TASKS.pop(k)
        if any(x[1]['state']=='running' for x in TASKS.values()):raise ValueError('已有浏览器导出视频正在审片。')
        result=dict(state='running',videoRead=dict(status='pending',summary='正在读取实际导出视频。',issues=[],windows=0))
        TASKS[key]=stop,result,time.time()
    temp=TemporaryDirectory(prefix='ll-export-');folder=Path(temp.name)
    path=folder/'export.mp4'
    def check():
        if stop.is_set():raise InterruptedError
    def run():
        try:
            project=ri.browser_project(path,media,meta,folder)
            report=vr.inspect_video(path,folder,enabled=True,check=check,cuts=project["cuts"],project=project)
            vr.require(report)
            vr.ensure(path,folder)
            result.update(state='done',videoRead=report)
        except Exception:
            result.update(state='failed',videoRead=vr.latest(folder) or dict(status='error',summary='视频理解未完成。',issues=[],windows=0))
        finally:temp.cleanup()
    try:
        path,media,meta=ri.unpack(stream,size,folder)
        threading.Thread(target=run,daemon=True).start()
    except Exception:
        with LOCK:TASKS.pop(key,None)
        temp.cleanup()
        raise
    return dict(id=key)
def query(key,cancel=False):
    with LOCK:
        if not isinstance(key,str) or key not in TASKS:raise ValueError('导出审片任务不存在。')
        stop,res,_=TASKS[key]
        if cancel:stop.set()
        return res.copy()
