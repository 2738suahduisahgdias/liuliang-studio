"""Add missing files to a new library. Never reset an existing database."""
import json, sqlite3, sys
from pathlib import Path
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D.parent/'镜寻'))

def initialize():
 for name in ('D03','D04','D05','D06','D07','D07.1'):
  (D/name).mkdir(exist_ok=True)
 for name,data in [('paths.json',{}),('audio.json',[]),('D04/waveforms.json',{}),('D06/proxies.json',{})]:
  p=D/name
  if not p.exists():
   if name=='paths.json' and (D/'sample.sqlite').exists():
    with sqlite3.connect((D/'sample.sqlite').as_uri()+'?mode=ro',uri=True) as c:
     if c.execute('select count(*) from videos').fetchone()[0]:raise RuntimeError('旧库路径表缺失，请先恢复备份')
   with p.open('x') as f:json.dump(data,f)
 import core,local_catalog,content_ai,index_worker
 if not (D/'sample.sqlite').exists():
  core.DB=D/'sample.sqlite'
  core.init()
  with core.connect() as c:c.execute('pragma wal_checkpoint(truncate)')
 local_catalog.init()
 content_ai.setup()
 with local_catalog.connect() as c:index_worker.prepare(c)
if __name__=='__main__':initialize()
