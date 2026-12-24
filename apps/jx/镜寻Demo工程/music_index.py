"""只读索引指定的两个音频目录，保留不同编码的独立版本。"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess, hashlib, json, collections, os
D=Path(__file__).resolve().parent
config=D/'music-roots.json'
roots=[Path(p).expanduser().resolve() for p in json.loads(config.read_text())] if config.exists() else [D.parent/'音乐']
if len(set(p.name for p in roots))!=len(roots):raise ValueError('音乐目录名称不可重复')
def afduration(p):
    import re
    try:
        info=subprocess.check_output(['/usr/bin/afinfo',str(p)],text=True,timeout=6)
        return round(float(re.search(r'estimated duration: +([0-9.]+)',info)[1]),3)
    except Exception:return 0
def inspect(pair):
    root,p=pair
    rel=p.relative_to(root).as_posix()
    code=int(hashlib.sha256((root.name+'/'+rel).encode()).hexdigest()[:12],16)+100000
    st=p.stat()
    duration=0
    if p.suffix.lower()!='.mid':
        try:
            duration=round(float(subprocess.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-show_entries','format=duration','-of','default=nw=1:nk=1',str(p)],timeout=10,stderr=subprocess.DEVNULL)),3)
        except Exception:
            duration=afduration(p)
    return [code,root.name,rel,st.st_size,str(st.st_mtime_ns),duration]
if __name__=='__main__':
    files=[(r,p) for r in roots for p in sorted(r.rglob('*')) if not p.name.startswith('.') and p.suffix.lower() in ('.wav','.mp3','.m4a','.mid') and p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(r)]
    out=[]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for n,row in enumerate(pool.map(inspect,files)):
            out.append(row)
            if n%500==0: print('indexed',n,flush=True)
    assert len(set(r[0] for r in out))==len(files)
    print(collections.Counter(Path(r[2]).suffix for r in out if not r[5]),len(files))
    tmp=D/'D03/audio.tmp'
    tmp.write_text(json.dumps(out,ensure_ascii=False,allow_nan=False))
    os.replace(tmp,D/'audio.json')
