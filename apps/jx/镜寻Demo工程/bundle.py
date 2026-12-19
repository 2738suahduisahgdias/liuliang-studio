"""支持空库和旧版资料。"""
from pathlib import Path
import sys,os,json
D=Path(__file__).resolve().parent
os.chdir(D)
preview='--preview' in sys.argv
from features import FEATURES
if preview and '--publish' in sys.argv:raise SystemExit('预览不允许覆盖在线库')
data=dict(base=[],req=[[i,g,n,'','','','',stage,'',''] for i,g,n,stage in FEATURES],tests=[],audio=[],waves={},songs=[],sings=[],images={})
if not preview:
 snapshot=D/'private.json'
 legacy=D/'D03/基线/镜寻2.0-交互Demo.html'
 if snapshot.exists():data=json.loads(snapshot.read_text())
 elif legacy.exists():data=json.JSONDecoder().raw_decode(legacy.read_text().split('<script>const DATA=',1)[1])[0]
 paths=json.loads(Path('paths.json').read_text())
 if set(paths)!={str(a['v']) for a in data['base']}:raise SystemExit('路径与原库快照不匹配，取消发布')
 data['audio']=json.loads(Path('audio.json').read_text())
 data['waves']=json.loads(Path('D04/waveforms.json').read_text())
 from music_index import roots
 data['musicRoots']={r.name:str(r) for r in roots}
js=Path('demo.js').read_text().replace('/*ORGANIZE*/',Path('organize.js').read_text()+'\n'+Path('music.js').read_text()+'\n'+Path('videos.js').read_text()+'\n'+Path('content.js').read_text()+'\n'+Path('sync.js').read_text()+'\n'+Path('cleanup.js').read_text()+'\n'+Path('studio.js').read_text())
css=Path('demo.css').read_text()+Path('organize.css').read_text()+Path('music.css').read_text()+Path('videos.css').read_text()+Path('content.css').read_text()+Path('cleanup.css').read_text()
doc=Path('shell.html').read_text().replace('/*CSS*/',css).replace('/*JS*/',js).replace('/*DATA*/',json.dumps(data,ensure_ascii=False).replace('</','<\\/')).replace('LOGO_HERE',(D.parent/'镜寻/logo.svg').read_text())
target=D.parent/'镜寻2.0-交互Demo.html'
tmp=D/('preview.html' if preview else 'D07/preview.html')
tmp.parent.mkdir(exist_ok=True)
tmp.write_text(doc)
if '--publish' in sys.argv:os.replace(tmp,target)
