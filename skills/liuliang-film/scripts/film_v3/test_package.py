"""Check the installed CLI and HTTP handlers without creating movies or sending media."""
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1]


class Distribution(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.work = Path(tmp.name)
        self.env = dict(os.environ, LL_FILM_JOBS=str(self.work / 'jobs'))

    def cli(self, *args):
        return subprocess.run([sys.executable, '-B', SCRIPTS / 'produce_sources.py', *args],
                              env=self.env, cwd=self.work, capture_output=True, text=True, timeout=40)

    def test_packaged_entry_and_resource_catalog(self):
        result = self.cli('--entry')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(Path(result.stdout.strip()), SCRIPTS / 'studio.py')
        result = self.cli('--music', '--shortlist', '3')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(result.stdout.strip())

    def test_reject_unsupported_format_and_false_recording(self):
        request = self.work / 'input.json'
        for extra, reason in [({'ratio':'1:1'}, '仅支持横版或竖版'),
                              ({'voiceOrigin':'recording'}, '真人标记须有实录导入依据')]:
            with self.subTest(reason=reason):
                request.write_text(json.dumps(dict(copy='海浪', **extra)))
                result = self.cli(request)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(reason, result.stderr)
                self.assertFalse((self.work / 'voice.lock').exists())
                self.assertFalse((self.work / '草稿').exists())

    def test_reject_unsigned_project(self):
        # An interrupted project has its script and voice locked but no approved design.
        request = self.work / 'input.json'
        request.write_text(json.dumps({'copy':'浪花散开'}))
        result = self.cli(request)
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue((self.work / 'script.lock').is_file())
        self.assertTrue((self.work / 'voice.lock').is_file())
        self.assertFalse((self.work / 'design.lock').exists())
        for flag in ('--render', '--release'):
            result = self.cli(flag)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('design.lock', result.stderr)
        self.assertFalse((self.work / '正式交付').exists())
        from ll_av_gate import deliver
        with self.assertRaisesRegex(ValueError, 'studio.py release'):
            deliver(None, None, None)

    def test_panel_session_and_missing_media(self):
        with patch.dict(os.environ, self.env):
            import panel
        with ThreadingHTTPServer(('127.0.0.1', 0), panel.UI) as server:
            host = '127.0.0.1:' + str(server.server_port)
            with patch.object(panel, 'HOST', host), patch.object(panel, 'JOBS', self.work), \
                 patch.object(panel.UI, 'log_message'):
                thread = Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    def request(method, url, data=None, headers=None):
                        conn = HTTPConnection(host, timeout=5)
                        try:
                            conn.request(method, url, data, headers or {})
                            response = conn.getresponse()
                            return response.status, response.read().decode()
                        finally:
                            conn.close()
                    status, page = request('GET', '/')
                    self.assertEqual(status, 200)
                    self.assertIn('value="9:16"', page)
                    self.assertIn('value="recording"', page)
                    self.assertIn('id="cameraPlan"', page)
                    self.assertEqual(request('POST', '/new')[0], 403)
                    token = re.search("'X-Session':'([a-f0-9]+)'", page).group(1)
                    hdr = {'X-Session':token, 'Origin':'http://' + host}
                    status, data = request('POST', '/new', '', hdr)
                    self.assertEqual(status, 200)
                    job = json.loads(data)['id']
                    status, data = request('POST', '/run/'+job, '{"title":"test","copy":"test"}', hdr)
                    self.assertEqual(status, 400)
                    self.assertIn('选入视频', data)
                    self.assertFalse((self.work / job / '输入.json').exists())
                finally:
                    server.shutdown()
                    thread.join()
