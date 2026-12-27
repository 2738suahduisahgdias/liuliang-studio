"""Cross-platform local runtime shared by the standalone skill and Studio."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
HOME = Path.home()
STUDIO_STORE = HOME/'Documents'/'刘量 Studio'/'工作台三维产品资产'


def photo_python():
    candidate = os.environ.get('LL3D_PYTHON') or sys.executable
    try:
        if subprocess.run([candidate, '-I', '-c', 'from PIL import Image, ImageOps; Image.Resampling'],
                          capture_output=True, timeout=8).returncode == 0:
            return Path(candidate).absolute()
    except (OSError, subprocess.TimeoutExpired):
        pass
    return HERE/'python-with-pillow-missing'


def find_blender():
    if os.getenv('LL_BLENDER'):
        return Path(os.environ['LL_BLENDER']).expanduser().absolute()
    if shutil.which('blender'):
        return Path(shutil.which('blender')).absolute()
    if os.name == 'nt':
        base = Path(os.environ.get('ProgramFiles',r'C:\Program Files'))/'Blender Foundation'
        return next(iter(sorted(base.glob('Blender 4.5*/blender.exe'), reverse=True)),base/'Blender 4.5/blender.exe')
    return Path('/Applications/Blender.app/Contents/MacOS/Blender')


def find_pbr():
    if os.getenv('LL3D_PBR_DIR'):
        return Path(os.environ['LL3D_PBR_DIR']).expanduser().absolute()
    roots = [HOME/'.agents/skills', HOME/'.codex/skills', HERE.parents[2]]
    return next((root/'lizi-pbr-skill' for root in roots
                 if (root/'lizi-pbr-skill/scripts/pbr_skill.py').is_file()), roots[0]/'lizi-pbr-skill')


PYTHON = photo_python()


def save(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(path)
