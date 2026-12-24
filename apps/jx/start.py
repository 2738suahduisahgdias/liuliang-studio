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
if sys.platform!='darwin' or (not args.videos and ('LL_UV' in os.environ or not (ROOT/'镜寻Demo工程/D05/probe.dylib').exists())):
    sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
    from portable import serve
    serve('jx')
    sys.exit(0)
if sys.platform != 'darwin':
    sys.exit('此版本需要 macOS 的 Vision 和 CoreServices 框架。')
for file in ('镜寻/.packages', '镜寻/models/model_quantized.onnx',
             '镜寻Demo工程/D06/models/ggml-base.bin', '镜寻Demo工程/D05/probe.dylib',
             '镜寻Demo工程/D07/events', '镜寻Demo工程/D07/vision', '镜寻Demo工程/D07.1/trash_one'):
    if not (ROOT / file).exists():
        sys.exit('请先运行 zsh 安装镜寻.command 以编译本机依赖和校验模型。')
exe = shutil.which('python3.12')
if not exe:
    sys.exit('需要 Python 3.12')
with socket() as sock:
    sock.bind(('127.0.0.1', int(os.environ.get('JX_PORT', '17864'))))
videos = args.videos or ROOT / '视频'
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
    subprocess.run([exe, '-E', '-s', '-B', name, *flags], cwd=APP, check=True)
os.chdir(APP)
os.execv(exe, [exe, '-E', '-s', '-B', 'demo_server.py'])
