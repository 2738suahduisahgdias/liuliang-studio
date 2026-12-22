"""刘量电影制作。只有统一入口可以制作影片，测试和曲目检索独立运行。"""
import sys,subprocess,os
from pathlib import Path

def main():
    entry=Path(__file__).resolve().with_name('studio.py').resolve(strict=True)
    args=sys.argv[1:]
    if args==['--entry']:
        print(entry)
        return 0
    skill='liuliang-film'
    folder=entry.parent/'film_v3'
    python=Path.home()/'.local/share/liuliang-film/v3/bin/python'
    env=dict(os.environ,LL_SOURCE_SKILL=skill)
    if args==['--test']:
        env['PYTHONPATH']=os.pathsep.join(map(str,[folder,entry.parent]))
        return subprocess.call([python,'-B','-m','unittest','discover','-v'],env=env,cwd=folder)
    if args[:1]==['--music']:
        return subprocess.call([python,'-EB',folder/'cinetic/sound.py','suggest','music',*args[1:]],env=env)
    if args[:1]==['--study'] and len(args) in (3,6):
        cmd=['film-study',*args[1:]]
    elif args==['--audit','--authorize-proxy']:
        cmd=['film-audit','--authorize-proxy']
    elif args in (['--resume'],['--render'],['--release']):
        cmd=[args[0][2:]]
    elif len(args)==1 and not args[0].startswith('--'):
        cmd=['create',str(Path(args[0]).resolve(strict=True))]
    else:
        raise SystemExit('用法：produce_sources.py 输入.json | --entry | --resume | --render | --audit --authorize-proxy | --release | --study 原片 新目录 [另一原片 帧A 帧B] | --music --shortlist 3 | --test')
    return subprocess.call([sys.executable,str(entry),*cmd],env=env)

if __name__=='__main__':raise SystemExit(main())
