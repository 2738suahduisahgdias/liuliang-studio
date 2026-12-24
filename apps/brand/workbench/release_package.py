"""Distribute source-only bundles; runtime data and credentials are never included."""
import io,json,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent
EXT_FILES=('manifest.json','background.js','legacy-default.js','foundation-fields.js','content.js','search-render.js','workbench.js','popup.html','popup.js','安装说明.txt')
def extension_zip():
 out=io.BytesIO()
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for name in EXT_FILES:z.write(ROOT/'extension'/name,'xhs-extension/'+name)
 return out.getvalue()
def build():
 target=ROOT/'dist';target.mkdir(exist_ok=True)
 version=json.loads((ROOT/'extension/manifest.json').read_text())['version']
 (target/f'xhs-extension-{version}.zip').write_bytes(extension_zip())
 with zipfile.ZipFile(target/f'brand-radar-{(ROOT/"VERSION").read_text().strip()}-agent-install.zip','w',zipfile.ZIP_DEFLATED) as z:
  for name in ['app.py','collection_schema.py','research_demo_data.py','research_engine.py','research_store.py','research_reply.py','cli_process.py','codex_cli.py','cli_fallback.py','install.py','runtime_ops.py','process_lock.py','service_launcher.py','service_supervisor.py','service_status.py','查看品牌雷达状态.command','启动品牌雷达.command','INSTALL.md','启动工作台.bat','authors.py','comment_media.py','worker.py','features.py','executor.py','delivery.py','model_backend.py','image_backend.py','release_package.py','VERSION','README.md','启动工作台.command','使用说明.html']:
   z.write(ROOT/name,'brand-radar/'+name)
  for name in EXT_FILES:z.write(ROOT/'extension'/name,'brand-radar/extension/'+name)
  for f in (ROOT/'static').iterdir():
   if f.is_file() and not f.name.startswith('.') and f.suffix in ['.js','.css','.html']:z.write(f,'brand-radar/static/'+f.name)
  
  for name in ['功能目录.json','按钮目录.json','研究基础数据采集审查.md','品牌研究v2验收.md','启动场景验收.md']:z.write(ROOT/'docs'/name,'brand-radar/docs/'+name)
  z.writestr('brand-radar/插件下载/xhs-extension.zip',extension_zip())
 return target/f'brand-radar-{(ROOT/"VERSION").read_text().strip()}-agent-install.zip'
if __name__=='__main__':print(build())
