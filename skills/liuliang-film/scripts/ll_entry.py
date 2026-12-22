"""Common dispatch used by the local video skills, installers and workbenches."""
from pathlib import Path
import importlib.util
import sys
def studio():
    entry=Path(__file__).resolve().with_name('studio.py').resolve(strict=True)
    if str(entry.parent) not in sys.path:sys.path.insert(0,str(entry.parent))
    spec=importlib.util.spec_from_file_location('ll_studio_main',entry)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    return m
def gate(path):return studio().registered(path)
if __name__=='__main__':studio().main()
