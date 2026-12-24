"""Install source distribution into a user-chosen local directory, preserving data."""
import argparse,shutil,sys
from pathlib import Path

def install(target):
 if sys.version_info<(3,10):raise SystemExit('需要Python 3.10或以上')
 src=Path(__file__).resolve().parent;dst=Path(target).expanduser().resolve()
 if dst==src or src in dst.parents:raise SystemExit('请将安装目标设为解压目录以外的目录')
 import runtime_ops
 runtime_ops.preflight(dst)
 if (dst/'data/workbench.sqlite3').exists():runtime_ops.backup(dst)
 dst.mkdir(parents=True,exist_ok=True)
 for p in src.iterdir():
  if p.name in ['data','backups','exports','dist','review','.git','__pycache__'] or p.name.startswith('.') or p.name.startswith('test_'):continue
  if p.is_symlink():continue
  out=dst/p.name
  if p.is_dir():shutil.copytree(p,out,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__','.*'))
  elif p.is_file():
   if out.exists():
    backup=dst/'.upgrade-backup';backup.mkdir(exist_ok=True);shutil.copy2(out,backup/p.name)
   shutil.copy2(p,out)
 (dst/'启动品牌雷达.command').chmod(0o755)
 print('安装完成：',dst)
 print('AI执行器：', 'Codex CLI' if shutil.which('codex') else 'Kimi CLI' if __import__('cli_fallback').available() else '未安装，请安装并登录Codex CLI或Kimi CLI')
 print('双击启动品牌雷达.command（macOS）或启动工作台.bat（Windows），确认启动成功后可关闭启动窗口；网址 http://127.0.0.1:8794/')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--target',default=str(Path.home()/'BrandRadar'));a=p.parse_args();install(a.target)
