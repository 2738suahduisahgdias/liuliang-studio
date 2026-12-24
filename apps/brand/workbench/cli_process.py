"""Invoke Windows npm CLI shims through Node, never through a shell."""
import json,shutil
from pathlib import Path

def command(binary,provider):
 p=Path(binary)
 if p.suffix.lower() not in ['.cmd','.bat']:return [str(p)]
 package={'codex':'@openai/codex','kimi':'@moonshot-ai/kimi-code'}[provider]
 root=p.parent/'node_modules'/package;manifest=root/'package.json';node=shutil.which('node')
 if not manifest.exists() or not node:raise ValueError('请使用官方CLI安装入口；未识别的命令脚本不会通过shell执行')
 meta=json.loads(manifest.read_text());entry=meta.get('bin');entry=entry.get(provider) if isinstance(entry,dict) else entry
 if not entry:raise ValueError('CLI软件包没有可识别入口')
 script=(root/entry).resolve()
 if not script.is_relative_to(root.resolve()) or not script.is_file():raise ValueError('CLI入口无效')
 return [node,str(script)]
