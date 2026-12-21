"""Check sources and the generated offline bundle without opening local media."""
from pathlib import Path
import ast, json, re
import subprocess
import sys

root = Path(__file__).resolve().parent
app = root / '镜寻Demo工程'
for directory in [root, app, root / '镜寻']:
    for source in directory.glob('*.py'):
        if not source.name.startswith('.'):
            compile(source.read_bytes(), str(source), 'exec')
subprocess.run([sys.executable, '-B', 'bundle.py', '--preview'], cwd=app, check=True)
page = (app / 'preview.html').read_text()
assert '<title>刘量 · 镜寻 AI 视频素材管理与智能选片系统</title>' in page
assert all(token not in page for token in ('/*ORGANIZE*/', '/*CSS*/', '/*JS*/', '/*DATA*/', 'LOGO_HERE'))
scripts = re.findall(r'<script\b[^>]*>(.*?)</script>', page, re.I | re.S)
for source in scripts:
    subprocess.run(['node', '--check', '-'], input=source, text=True, check=True)
script, = [source for source in scripts if source.strip().startswith('const DATA=')]
assert 'function reviewedCuts(' in script and 'avConsent' in script
assert 'id="ll-seed"' in page and 'false/*LL_EXAMPLE*/' in script
assert 'http://127.0.0.1:17866/' in page and 'function setupSpaces(' in script
assert 'id="mobileTabs"' in page and 'id="decisionPage"' in page
assert "customElements.define('jx-choice'" in script
assert not re.search(r'<(?:select|dialog|datalist|details)\b|\b(?:alert|prompt|confirm|showModal)\s*\(',page,re.I)
print('Source and offline build OK')
features=ast.literal_eval((app/'features.py').read_text().split('=',1)[1])
routes=script.split('const routes={}',1)[1].split('const partial=',1)[0]
ids=re.findall(r'\b[A-F]\d{2}\b',routes)
assert len(ids)==len(set(ids))==len(features)==75
assert set(ids)=={x[0] for x in features}
assert 'function visual(' not in script and 'const demos=' not in script
assert 'simstate:' not in script and 'function matchDraft()' in script
data=json.JSONDecoder().raw_decode(page.split('const DATA=',1)[1])[0]
assert data['base']==[] and data['audio']==[] and data['images']=={}
if (root/'extension').is_dir():
    json.loads((root/'extension/manifest.json').read_text())
    subprocess.run(['node','--check','extension/capture.js'],cwd=root,check=True)
    subprocess.run(['/bin/zsh','-n','安装镜寻.command'],cwd=root,check=True)
print('Empty boot payload, feature routing and extension syntax OK')
evidence_code=(app/'studio.js').read_text().split('// A directory is a location clue only. Never combine observations across frames.',1)[1]
subprocess.run(['node','-'],input=evidence_code+'''
const assert=require('node:assert/strict')
const q=clausesFor('晚上在贵阳街头吃东西的画面')
assert.equal(q.length,4)
const item={id:1001,t:3,path:'/贵阳/街头'}
const tags=[['场景','城市街道',3,1001],['动作','吃饭用餐',5,1002],['场景','城市夜景',3,1001,'no']]
assert.deepEqual(assess(item,q,tags).no,['夜晚','进食'])
assert.equal(assess(item,q,[...tags,['动作','吃饭用餐',3,1001],['场景','城市夜景',3,1001]]).no.length,0)
assert.equal(assess({title:'通用工厂'},clausesFor('“特定企业”'),[]).no.length,1)
''',text=True,check=True)
print('Query decomposition, rejected labels and frame separation OK')
