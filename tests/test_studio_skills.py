"""Offline checks for the packaged Skill catalog and the shared AV code."""
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
NEW = ('liuliang-copy-review', 'liuliang-product-director', 'liuliang-reel', 'liuliang-text-to-video')


def load(rel):
    spec = spec_from_file_location('studio_test_module', ROOT / rel)
    mod = module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class StudioSkills(unittest.TestCase):
    def test_catalog(self):
        app = load('apps/skills/start.py')
        listed = json.loads(app.get('/skills')[0])
        js = (ROOT / 'apps/skills/cuts.js').read_text(encoding='utf-8')
        for key in NEW:
            self.assertIn(key, listed)
            self.assertIn(key, js)
        for key in listed:
            with self.subTest(skill=key):
                body, mime, name = app.get('/download/' + key)
                self.assertEqual(name, key + '.zip')
                with ZipFile(BytesIO(body)) as archive:
                    self.assertEqual(len(archive.namelist()), listed[key])
                    self.assertEqual(archive.read(key + '/SKILL.md'), app.get('/source/' + key)[0])
                    if key in NEW:
                        self.assertIn(key + '/README.md', archive.namelist())
                        self.assertIn(('$' + key).encode(), archive.read(key + '/agents/openai.yaml'))
                        self.assertIn(('name: ' + key).encode(), archive.read(key + '/SKILL.md'))
                        for path in (ROOT / 'skills' / key).rglob('*'):
                            if path.is_file() and '__pycache__' not in path.parts and not path.name.startswith('.'):
                                self.assertEqual(archive.read(path.relative_to(ROOT / 'skills').as_posix()), path.read_bytes())

    def test_fail_closed(self):
        app = load('apps/skills/start.py')
        with patch.dict(app.INDEX[NEW[1]], {'SKILL.md': 'invalid'}):
            with self.assertRaises(ValueError):
                app.get('/download/' + NEW[1])
        with patch.dict(app.INDEX[NEW[3]], {'SKILL.md': 'invalid'}, clear=True):
            with self.assertRaisesRegex(ValueError, '视听验收'):
                app.get('/download/' + NEW[3])

    def test_film_registration(self):
        film = load('skills/liuliang-film/scripts/ll_av_gate.py')
        normal = load('apps/yx/production/ll_av_gate.py')
        self.assertTrue(film._film_pipeline())
        self.assertFalse(normal._film_pipeline())
        with self.assertRaisesRegex(ValueError, 'studio.py release'):
            film.deliver('draft.mp4', 'review', 'final.mp4')
        with patch.object(film, '_production_lock', side_effect=ValueError('registration required')) as hook:
            self.assertFalse(film.verified('draft.mp4', 'review'))
            hook.assert_called_once_with('draft.mp4')

    def test_handoff_api(self):
        for base in ('apps/edit/workbench', 'apps/yx/production', 'skills/liuliang-publish/scripts',
                     'skills/video-shotcraft/scripts', 'skills/liuliang-text-to-video/scripts'):
            gate = load(base + '/ll_av_gate.py')
            self.assertTrue(issubclass(gate.reader.HandoffPendingError, Exception))
            self.assertTrue(issubclass(gate.reader.PendingHumanAudioError, Exception))
