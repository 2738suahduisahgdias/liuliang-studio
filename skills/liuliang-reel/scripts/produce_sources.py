"""Run from a new project folder. The request describes local inputs for studio.py."""
import sys,subprocess,os
from pathlib import Path
def main():
    config=Path.home()/'.codex/liuliang-video-entry'
    if not config.is_file(): raise SystemExit('尚未配置刘量视频制作统一入口，见 README.md。')
    entry=Path(config.read_text(encoding='utf-8-sig').strip()).expanduser()
    if not entry.is_absolute() or not entry.is_file(): raise SystemExit('请在配置文件中填写统一制作入口的完整文件路径。')
    entry=entry.resolve(strict=True)
    if sys.argv[1:]==['--entry']:
        print(entry)
        return 0
    if len(sys.argv)!=2:raise SystemExit('python3 scripts/produce_sources.py 输入.json')
    skill=Path(__file__).resolve().parent.parent.name
    return subprocess.call([sys.executable,str(entry),'create',str(Path(sys.argv[1]).resolve(strict=True))],env=dict(os.environ,LL_SOURCE_SKILL=skill))
if __name__=='__main__':raise SystemExit(main())
