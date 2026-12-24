"""Reproducible, allowlisted source bundles. Never package runtime data."""
import hashlib,io,json,stat,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent
EXT_FILES=('manifest.json','background.js','legacy-default.js','foundation-fields.js','content.js','search-render.js','search-data.js','merchant-page-data.js','merchant-page.js','workbench.js','popup.html','popup.js','安装说明.txt')
APP_FILES=('docs/developer/render_catalog.py','docs/developer/radar-catalog.json','docs/developer/data-fields.md','docs/developer/mcp-interfaces.md','radar_mcp.py','mobile_workspace.py','mobile_reader.py','mobile_qr.js','install.py','export_library.py','更新本地资料.command','INSTALL-AGENT.md','AI安装指引.html','安装与升级注意事项.md','Agent安装提示词.txt','draft_center.py','video_clone.py','task_control.py','app.py','market_store.py','market_intercept.py','diagnosis_refresh.py','note_counts.py','work_archive.py','cover_cache.py','purpose_analysis.py','collection_schema.py','foundation.py','contacts.py','authors.py','comment_media.py','worker.py','features.py','executor.py','delivery.py','model_backend.py','image_backend.py','release_package.py','VERSION','README.md','启动工作台.command','安装并启动.command','安装并启动.cmd','使用说明.html')
def archive(entries):
 out=io.BytesIO()
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for name,data in sorted(entries.items()):
   info=zipfile.ZipInfo(name,date_time=(2026,1,1,0,0,0));info.create_system=3;info.compress_type=zipfile.ZIP_DEFLATED
   info.external_attr=(stat.S_IFREG|(0o755 if name.endswith('.command') else 0o644))<<16
   z.writestr(info,data)
 return out.getvalue()
def extension_zip():
 return archive({'xhs-extension/'+name:(ROOT/'extension'/name).read_bytes() for name in EXT_FILES})
def write_immutable(path,body):
 if path.exists() and path.read_bytes()!=body:raise ValueError('已存在不同内容的安装包，请先提升版本号：'+path.name)
 if not path.exists():path.write_bytes(body)
def build():
 target=ROOT/'dist';target.mkdir(exist_ok=True)
 ext_version=json.loads((ROOT/'extension/manifest.json').read_text())['version'];version=(ROOT/'VERSION').read_text().strip()
 ext=extension_zip();ext_name=f'xhs-extension-{ext_version}.zip';full_name=f'xhs-workbench-{version}.zip'
 entries={'xhs-workbench/'+name:(ROOT/name).read_bytes() for name in APP_FILES}
 entries['xhs-workbench/WORKFLOW.txt']=(ROOT/'docs/developer/executor-workflow.txt').read_bytes()
 entries['xhs-workbench/docs/developer/executor-workflow.txt']=entries['xhs-workbench/WORKFLOW.txt']
 for name,keys in [('功能目录',('id','page_id','page','name','description','logic','status','code')),('按钮目录',('id','page','feature','key','name','logic','implementation'))]:
  rows=json.loads((ROOT/'docs'/f'{name}.json').read_text())
  definitions=[{key:row[key] for key in keys} for row in rows]
  entries[f'xhs-workbench/docs/{name}.json']=(json.dumps(definitions,ensure_ascii=False,indent=2)+'\n').encode()
 entries.update({'xhs-workbench/extension/'+name:(ROOT/'extension'/name).read_bytes() for name in EXT_FILES})
 for f in sorted((ROOT/'static').iterdir()):
  if f.is_file() and not f.name.startswith('.') and f.suffix in ['.js','.css','.html']:entries['xhs-workbench/static/'+f.name]=f.read_bytes()
 for f in sorted((ROOT/'static'/'market-map-assets').rglob('*')):
  if f.is_file() and not any(part.startswith('.') for part in f.relative_to(ROOT/'static'/'market-map-assets').parts):
   entries['xhs-workbench/'+f.relative_to(ROOT).as_posix()]=f.read_bytes()
 entries['xhs-workbench/插件下载/xhs-extension.zip']=ext
 manifest={'workbench':version,'extension':ext_version,'files':{name:{'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)} for name,data in sorted(entries.items())}}
 entries['xhs-workbench/PACKAGE-MANIFEST.json']=json.dumps(manifest,ensure_ascii=False,indent=2).encode()
 full=archive(entries)
 write_immutable(target/ext_name,ext);write_immutable(target/full_name,full)
 (target/'SHA256SUMS').write_text(''.join(hashlib.sha256(data).hexdigest()+'  '+name+'\n' for name,data in [(full_name,full),(ext_name,ext)]))
 return target/full_name
if __name__=='__main__':print(build())
