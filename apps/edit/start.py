"""Start the local workstation with explicit repository dependencies."""
import os
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parent
if __name__ == '__main__':
    os.chdir(ROOT)
    os.umask(0o077)
    if sys.version_info < (3, 11):
        sys.exit('需要 Python 3.11 以上。')
    for name in ('ffmpeg', 'ffprobe'):
        if not shutil.which(name):
            sys.exit('缺少 ' + name + '，请先安装 FFmpeg。')
    try:
        import PIL, numpy
    except ImportError:
        sys.exit('请先在当前虚拟环境执行 python3 -m pip install -r requirements.txt')
    import server,subprocess
    server.launch_example(8867,server.WEB,'index.html',[p.relative_to(server.WEB).as_posix() for p in server.WEB.rglob('*') if p.is_file() and p.suffix in {'.html','.js','.css','.svg','.mp4','.jpg'}])
    sys.exit(subprocess.call([sys.executable,'-X','utf8','-B','server.py'],cwd=ROOT/'workbench'))
