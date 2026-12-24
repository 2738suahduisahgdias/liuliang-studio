"""Shared tools for the original local catalog on Windows and macOS."""
import json, subprocess, os
from pathlib import Path

def probe(path,cover=False):
    empty=(-1,0,0,0,'',None)
    try:
        data=json.loads(subprocess.check_output(['ffprobe','-v','error','-protocol_whitelist','file',
            '-select_streams','V:0','-show_entries','stream=width,height,codec_name,duration:stream_side_data=rotation:format=duration',
            '-of','json',str(path)],timeout=25,stderr=subprocess.DEVNULL))
        if not data.get('streams'):return (-2,*empty[1:])
        s=data['streams'][0]
        w,h=int(s['width']),int(s['height'])
        if any(int(x.get('rotation',0))%180 for x in s.get('side_data_list',[])):w,h=h,w
        dur=data.get('format',{}).get('duration')
        dur=float(s.get('duration',0) if dur in (None,'N/A') else dur)
        jpg=None
        if cover:
            jpg=subprocess.check_output(['ffmpeg','-nostdin','-v','error','-protocol_whitelist','file','-i',str(path),
                 '-map','0:V:0','-frames:v','1','-vf','scale=352:352:force_original_aspect_ratio=decrease','-f','image2pipe','-c:v','mjpeg','pipe:1'],
                 timeout=40,stderr=subprocess.DEVNULL) or None
        return int(bool(jpg)),round(dur,3),w,h,s.get('codec_name',''),jpg
    except (ValueError,KeyError,OSError,subprocess.SubprocessError,TypeError):return empty

def ocr(path,a,b):
    from rapidocr_onnxruntime import RapidOCR
    import numpy as np
    engine=RapidOCR()
    step=max(1,(b-a)/180)
    cmd=['ffmpeg','-nostdin','-v','error','-ss',str(a),'-protocol_whitelist','file','-i',str(path),
         '-t',str(b-a),'-map','0:V:0','-an','-vf',f'fps=1/{step}:start_time=0:round=up,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2',
         '-pix_fmt','bgr24','-f','rawvideo','pipe:1']
    rows=[]
    with subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as p:
        try:
            i=0
            while True:
                raw=p.stdout.read(1280*720*3)
                if not raw:break
                items,_=engine(np.frombuffer(raw,dtype='uint8').reshape(720,1280,3).copy())
                text=' '.join(x[1] for x in items or [] if x[2]>=.55)
                if text and a+i*step<b:rows.append(dict(t=a+i*step,text=text))
                i+=1
            if p.wait():raise ValueError('无法解码所选画面')
        finally:
            if p.poll() is None:p.kill()
    return rows

def recycle(path,identity):
    from send2trash import send2trash
    p=Path(path)
    if os.name=='nt':
        import ctypes,pythoncom
        if ctypes.windll.kernel32.GetDriveTypeW(p.anchor)!=3:
            raise OSError('只允许回收本地固定磁盘上的文件')
        pythoncom.CoInitialize()
    try:
        s=p.lstat()
        if (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns)!=identity or p.resolve()!=p:
            raise OSError('文件已变化')
        send2trash(str(p))
    finally:
        if os.name=='nt':pythoncom.CoUninitialize()

if __name__=='__main__':
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler
    import sys,threading
    mutex=threading.Lock()
    class Changes(FileSystemEventHandler):
        def on_any_event(self,e):
            if e.event_type not in ('created','deleted','modified','moved'):return
            if e.is_directory and e.event_type=='modified':return
            with mutex:
                for path,flag in [(e.src_path,{'created':256,'deleted':512,'modified':4096,'moved':512}[e.event_type]),(getattr(e,'dest_path',''),256)]:
                    if path:
                        sys.stdout.buffer.write(('%x\t%s\0'%(flag|(0x20000 if e.is_directory else 0),path)).encode())
                sys.stdout.buffer.flush()
    watcher=Observer()
    for root in sys.argv[1:]:watcher.schedule(Changes(),root,recursive=True)
    watcher.start()
    sys.stdout.buffer.write(b'READY\0');sys.stdout.buffer.flush()
    try:
        while watcher.is_alive():
            watcher.join(2)
            if os.getppid()==1:break
            if os.name=='nt':
                import ctypes
                api=ctypes.WinDLL('kernel32',use_last_error=True)
                api.OpenProcess.restype=ctypes.c_void_p
                handle=api.OpenProcess(0x100000,False,os.getppid())
                if not handle:break
                code=api.WaitForSingleObject(ctypes.c_void_p(handle),0)
                api.CloseHandle(ctypes.c_void_p(handle))
                if code==0:break
    finally:
        watcher.stop();watcher.join()
