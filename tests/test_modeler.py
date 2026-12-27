"""Offline distribution and request contract tests. No API or modeling jobs."""
import importlib.util
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
KEY = 'liuliang-3d-modeler'
SKILL = ROOT/'skills'/KEY


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Modeler(unittest.TestCase):
    def test_skill_download(self):
        catalog = load('catalog', ROOT/'apps/skills/start.py')
        package, mime, _ = catalog.get('/download/'+KEY)
        self.assertEqual(mime,'application/zip')
        with ZipFile(BytesIO(package)) as z:
            self.assertIn(KEY+'/scripts/engine/hy3d_render.py', z.namelist())
            for file in SKILL.rglob('*'):
                if file.is_file() and '__pycache__' not in file.parts:
                    self.assertEqual(z.read(file.relative_to(SKILL.parent).as_posix()),file.read_bytes())

    def test_submission(self):
        model = load('model', SKILL/'scripts/model.py')
        with tempfile.TemporaryDirectory() as tmp:
            photo = Path(tmp)/'photo.jpg'
            photo.write_bytes(b'fixture')
            args = SimpleNamespace(command='run', photo=photo, mesh=None, cloud='flash',
                finish='auto', size=200, resolution=768, color='', backend='auto', output=None)
            with patch.object(model,'Studio') as studio, patch.object(model,'start_local') as local:
                studio.return_value.start.side_effect = ConnectionResetError()
                with self.assertRaises(ConnectionResetError):
                    model.execute(args)
                studio.return_value.start.assert_called_once()
                data = studio.return_value.start.call_args.args[0]
                self.assertEqual(data['submit'],'hy-3d-3.6-flash')
                self.assertNotIn('key',data)
                local.assert_not_called()
            args.mesh = Path(tmp)/'missing.glb'
            with self.assertRaises(model.engine.Problem):
                model.payload(args)

    def test_windows_lock(self):
        model = load('model', SKILL/'scripts/model.py')
        with tempfile.TemporaryFile() as file, patch.dict('sys.modules',{'msvcrt':SimpleNamespace(LK_NBLCK=2,locking=lambda *a:None)}), patch.object(model.os,'name','nt'):
            model.try_lock(file)


if __name__=='__main__':
    unittest.main()
