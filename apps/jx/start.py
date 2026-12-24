"""Launch in the foreground. Index only a user-selected folder."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from socket import socket

ROOT = Path(__file__).resolve().parent
APP = ROOT / '镜寻Demo工程'
os.umask(0o077)
os.chdir(ROOT)
parser = argparse.ArgumentParser(description='刘量 · AI 视频素材管理工作台 2.1 本机版')
parser.add_argument('--videos', type=Path, help='素材目录，默认本应用下的视频文件夹')
args = parser.parse_args()
exe=sys.executable
os.environ['PYTHONUTF8']='1'
with socket() as sock:
    sock.bind(('127.0.0.1', int(os.environ.get('JX_PORT', '17864'))))
videos = args.videos or ROOT / '视频'
if os.environ.get('JX_PICK_ROOT')=='1':
    if os.name=='nt':
        cmd=['powershell.exe','-NoProfile','-STA','-Command', '[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $f=New-Object Windows.Forms.FolderBrowserDialog; if($f.ShowDialog() -eq "OK"){[Console]::Write($f.SelectedPath)}']
    else:
        cmd=['/usr/bin/osascript','-e','POSIX path of (choose folder with prompt "选择要持续索引的素材目录")']
    value=subprocess.check_output(cmd).decode('utf-8-sig').rstrip('\r\n')
    if not value:sys.exit('已取消选择')
    videos=Path(value)
    if not videos.is_dir() or videos.is_junction() or videos.parent==videos or videos.resolve()==Path.home():
        sys.exit('请指定已有的具体素材文件夹')
    args.videos=videos
if args.videos is None:
    videos.mkdir(exist_ok=True)
if not videos.is_dir() or videos.is_symlink():
    sys.exit('请选择一个已存在的素材文件夹')
os.environ['JX_ISOLATED_ROOT'] = str(videos.resolve())
# Source reviews use the existing app-local export directory by default.
# A production project must be indexed under the selected video root.
export = Path(os.environ.get('JX_EXPORT_ROOT', ROOT/'导出')).expanduser()
if (not export.is_absolute() or export.is_symlink() or
        (export != ROOT/'导出' and not export.resolve().is_relative_to(videos.resolve()))):
    sys.exit('请将 JX_EXPORT_ROOT 设为所选素材目录内的绝对路径')
os.environ['JX_EXPORT_ROOT'] = str(export.resolve())
os.environ.pop('JX_LISTEN_FD', None)
(ROOT/'音乐').mkdir(exist_ok=True)
for name, *flags in [('initialize.py',), ('music_index.py',), ('bundle.py','--publish')]:
    subprocess.run([exe, '-X','utf8', '-s', '-B', name, *flags], cwd=APP, check=True)
os.chdir(APP)
if os.name=='nt':sys.exit(subprocess.call([exe,'-X','utf8','-s','-B','demo_server.py']))
os.execv(exe, [exe, '-X','utf8', '-s', '-B', 'demo_server.py'])
