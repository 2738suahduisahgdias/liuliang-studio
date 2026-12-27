"""Common dispatch used by the local video skills, installers and workbenches."""
from pathlib import Path
import importlib.util
import sys
def studio():
    file=Path.home()/'.codex/liuliang-video-entry'
    if not file.is_file():raise ValueError('未安装刘量统一制作入口，只能保留草稿')
    entry=Path(file.read_text(encoding='utf-8-sig').strip()).expanduser().resolve(strict=True)
    if str(entry.parent) not in sys.path:sys.path.insert(0,str(entry.parent))
    spec=importlib.util.spec_from_file_location('ll_studio_main',entry)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    return m
def gate(path):return studio().registered(path)
if __name__=='__main__':studio().main()
