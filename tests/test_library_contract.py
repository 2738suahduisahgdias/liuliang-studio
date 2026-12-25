"""Contract gate tests for unified library-index.json, HTTP API, CLI, and skill routing."""
import hashlib
import http.client
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
YX_DIR = REPO_ROOT / 'apps' / 'yx'
BASELINE_INDEX = YX_DIR / 'library-index.json'
RUNTIME_INDEX = YX_DIR / '.local' / 'web' / 'library-index.json'
SKILL_DIR = REPO_ROOT / 'skills' / 'liuliang-library'
CLI_SCRIPT = SKILL_DIR / 'scripts' / 'search_library.py'
MANIFEST_PATH = REPO_ROOT / 'apps' / 'skills' / 'manifest.json'

VALID_CATEGORIES = {
    'styles',
    'motion',
    'effects',
    'camera-light',
    'sounds',
    'engineering',
    'methods',
}

REQUIRED_ITEM_FIELDS = (
    'id',
    'name',
    'category',
    'categoryLabel',
    'sourceType',
    'sourceCategory',
    'summary',
    'prompt',
    'palette',
    'tags',
    'hasVideo',
    'mediaKind',
    'posterUrl',
    'previewUrl',
    'mediaPath',
    'license',
    'sourceUrl',
)

TARGET_ROUTING_SKILLS = (
    'liuliang-film',
    'liuliang-product-ad',
    'liuliang-koubo-edit',
    'liuliang-video-direction',
    'liuliang-vlog',
    'liuliang-graphic',
)


def _find_free_port() -> int:
    # start.py also binds port+10000 for the demo server, so keep the base port below 55535.
    import random
    for _ in range(50):
        candidate = random.randint(20000, 50000)
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind(('127.0.0.1', candidate))
            except OSError:
                continue
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as demo_sock:
                try:
                    demo_sock.bind(('127.0.0.1', candidate + 10000))
                except OSError:
                    continue
            return candidate
    raise RuntimeError('No free port pair found')


def _http_get_json(port: int, path: str):
    url = f'http://127.0.0.1:{port}{path}'
    with urllib.request.urlopen(url, timeout=3.0) as resp:
        return resp.status, json.loads(resp.read().decode('utf-8'))


class LibraryContractTest(unittest.TestCase):
    server_proc = None
    server_port = None

    @classmethod
    def setUpClass(cls):
        # Ensure fresh build before running contract checks
        build = subprocess.run(
            ['node', str(YX_DIR / 'build.mjs')],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )
        if build.returncode != 0:
            raise RuntimeError(f'build.mjs failed:\n{build.stdout}\n{build.stderr}')

        cls.server_port = _find_free_port()
        cls.server_proc = subprocess.Popen(
            [sys.executable, '-B', 'start.py', '--port', str(cls.server_port)],
            cwd=YX_DIR,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

        deadline = time.time() + 20.0
        last_err = None
        while time.time() < deadline:
            if cls.server_proc.poll() is not None:
                out, err = cls.server_proc.communicate(timeout=2)
                raise RuntimeError(f'start.py exited early ({cls.server_proc.returncode}):\n{out}\n{err}')
            try:
                status, _ = _http_get_json(cls.server_port, '/api/library/index.json')
                if status == 200:
                    return
            except Exception as exc:
                last_err = exc
                time.sleep(0.2)
        cls.tearDownClass()
        raise RuntimeError(f'Timed out waiting for start.py on port {cls.server_port}: {last_err}')

    @classmethod
    def tearDownClass(cls):
        if cls.server_proc is not None:
            if cls.server_proc.poll() is None:
                cls.server_proc.terminate()
                try:
                    cls.server_proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    cls.server_proc.kill()
                    cls.server_proc.wait(timeout=5)
            for stream in (cls.server_proc.stdout, cls.server_proc.stderr):
                if stream:
                    stream.close()
            cls.server_proc = None

    # T1: Schema & Uniqueness
    def test_index_schema_and_uniqueness(self):
        self.assertTrue(BASELINE_INDEX.is_file(), f'Missing {BASELINE_INDEX}')
        self.assertTrue(RUNTIME_INDEX.is_file(), f'Missing {RUNTIME_INDEX}')

        for idx_path in (BASELINE_INDEX, RUNTIME_INDEX):
            data = json.loads(idx_path.read_text(encoding='utf-8'))
            self.assertEqual(data.get('schemaVersion'), 1)
            self.assertIsInstance(data.get('generatedAt'), str)
            counts = data.get('counts', {})
            items = data.get('items', [])
            self.assertIsInstance(items, list)
            self.assertGreater(len(items), 0)
            self.assertEqual(counts.get('total'), len(items))

            by_cat = counts.get('byCategory', {})
            self.assertEqual(set(by_cat.keys()), VALID_CATEGORIES)
            self.assertEqual(sum(by_cat.values()), len(items))

            seen_ids = set()
            for item in items:
                for field in REQUIRED_ITEM_FIELDS:
                    self.assertIn(field, item, f'Missing field {field} in {item.get("id")}')
                item_id = item['id']
                self.assertTrue(isinstance(item_id, str) and item_id.strip())
                self.assertNotIn(item_id, seen_ids, f'Duplicate id: {item_id}')
                seen_ids.add(item_id)
                self.assertIn(item['category'], VALID_CATEGORIES)
                self.assertIsInstance(item['palette'], list)
                self.assertIsInstance(item['tags'], list)
                self.assertIsInstance(item['hasVideo'], bool)
                media_path = item['mediaPath']
                self.assertFalse(
                    media_path.startswith('/') or bool(re.match(r'^[A-Za-z]:[\\/]', media_path)),
                    f'Absolute mediaPath not allowed: {media_path}',
                )

    # T2: No private info or local absolute paths
    def test_no_private_or_absolute_paths(self):
        forbidden_patterns = (
            '/Volumes/',
            '/Users/',
            'C:\\',
            'C:/',
            '\\\\',
        )
        files_to_scan = [BASELINE_INDEX]
        if RUNTIME_INDEX.is_file():
            files_to_scan.append(RUNTIME_INDEX)
        for path in sorted(SKILL_DIR.rglob('*')):
            if path.is_file() and '__pycache__' not in path.parts:
                files_to_scan.append(path)

        for path in files_to_scan:
            text = path.read_text(encoding='utf-8', errors='replace')
            for pattern in forbidden_patterns:
                self.assertNotIn(pattern, text, f'Forbidden path pattern {pattern!r} found in {path}')

    # T3: HTTP API endpoints + Host check
    def test_http_api_search_and_item(self):
        status, index_data = _http_get_json(self.server_port, '/api/library/index.json')
        self.assertEqual(status, 200)
        self.assertEqual(index_data.get('schemaVersion'), 1)
        self.assertGreater(len(index_data.get('items', [])), 0)

        first_item = index_data['items'][0]
        first_id = first_item['id']
        query = urllib.parse.urlencode({'q': first_item['name']})
        status, search_data = _http_get_json(self.server_port, f'/api/library/search?{query}')
        self.assertEqual(status, 200)
        self.assertEqual(search_data.get('schemaVersion'), 1)
        self.assertGreaterEqual(search_data.get('total', 0), 1)
        returned_ids = [item['id'] for item in search_data.get('items', [])]
        self.assertIn(first_id, returned_ids)

        status, item_data = _http_get_json(
            self.server_port, f'/api/library/item/{urllib.parse.quote(first_id, safe="")}'
        )
        self.assertEqual(status, 200)
        self.assertEqual(item_data.get('id'), first_id)

        with self.assertRaises(urllib.error.HTTPError) as ctx:
            _http_get_json(self.server_port, '/api/library/item/not-exist-id')
        self.assertEqual(ctx.exception.code, 404)
        ctx.exception.close()

        conn = http.client.HTTPConnection('127.0.0.1', self.server_port, timeout=3.0)
        try:
            conn.request('GET', '/api/library/index.json', headers={'Host': 'evil.example.com'})
            resp = conn.getresponse()
            resp.read()
            self.assertEqual(resp.status, 403)
        finally:
            conn.close()

    # T4: CLI online & offline fallback modes
    def test_cli_online_and_offline_fallback(self):
        # 1) Online mode pointing to running test server
        env_online = os.environ.copy()
        env_online['LIULIANG_LIBRARY_URL'] = f'http://127.0.0.1:{self.server_port}'
        proc_online = subprocess.run(
            [sys.executable, str(CLI_SCRIPT), '--limit', '5', '--json'],
            cwd=REPO_ROOT,
            env=env_online,
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc_online.returncode, 0, proc_online.stderr)
        online_data = json.loads(proc_online.stdout)
        self.assertEqual(online_data.get('schemaVersion'), 1)
        self.assertGreater(len(online_data.get('items', [])), 0)

        # 2) Offline fallback mode pointing to unreachable port + explicit --index
        dead_port = _find_free_port()
        env_offline = os.environ.copy()
        env_offline['LIULIANG_LIBRARY_URL'] = f'http://127.0.0.1:{dead_port}'
        proc_offline = subprocess.run(
            [
                sys.executable,
                str(CLI_SCRIPT),
                '--index',
                str(BASELINE_INDEX),
                '--limit',
                '5',
                '--json',
            ],
            cwd=REPO_ROOT,
            env=env_offline,
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc_offline.returncode, 0, proc_offline.stderr)
        offline_data = json.loads(proc_offline.stdout)
        self.assertEqual(offline_data.get('schemaVersion'), 1)
        self.assertGreater(len(offline_data.get('items', [])), 0)

    # T5: CLI filters (--category en/zh, --source, --q, --has-video, --id)
    def test_cli_filters(self):
        fixture = {
            'schemaVersion': 1,
            'generatedAt': '2026-12-25T08:00:00Z',
            'counts': {
                'total': 3,
                'byCategory': {
                    'styles': 1,
                    'motion': 1,
                    'effects': 1,
                    'camera-light': 0,
                    'sounds': 0,
                    'engineering': 0,
                    'methods': 0,
                },
            },
            'items': [
                {
                    'id': 'fixture-style-clay',
                    'name': '黏土定格风',
                    'category': 'styles',
                    'categoryLabel': '视觉风格',
                    'sourceType': 'frame-atlas',
                    'sourceCategory': '手工定格',
                    'summary': '手工黏土微缩质感',
                    'prompt': '手工黏土定格动画，哑光材质，禁止写实照片风',
                    'palette': ['#88B1BC', '#EB792A'],
                    'tags': ['手工定格', '黏土'],
                    'hasVideo': False,
                    'mediaKind': 'image',
                    'posterUrl': '/library/styles/clay/poster.webp',
                    'previewUrl': '',
                    'mediaPath': 'library/styles/clay/poster.webp',
                    'license': 'MIT',
                    'sourceUrl': 'https://example.com/clay',
                },
                {
                    'id': 'fixture-motion-card',
                    'name': '卡片翻转入场',
                    'category': 'motion',
                    'categoryLabel': '动效设计',
                    'sourceType': 'video-shotcraft',
                    'sourceCategory': '卡片动效',
                    'summary': '三维透视卡片翻转',
                    'prompt': '卡片沿 Y 轴缓入缓出翻转并带投影',
                    'palette': [],
                    'tags': ['卡片', '翻转'],
                    'hasVideo': True,
                    'mediaKind': 'video',
                    'posterUrl': '/library/motion/card/poster.jpg',
                    'previewUrl': '/library/motion/card/preview.mp4',
                    'mediaPath': 'library/motion/card/preview.mp4',
                    'license': 'Apache-2.0',
                    'sourceUrl': 'https://example.com/card',
                },
                {
                    'id': 'fixture-fx-film',
                    'name': '胶片跳出转场',
                    'category': 'effects',
                    'categoryLabel': '视频特效',
                    'sourceType': 'bb-video',
                    'sourceCategory': '胶片目录',
                    'summary': '齿孔胶片格跳出切镜',
                    'prompt': '使用胶片齿孔框做段落切镜',
                    'palette': ['#111111'],
                    'tags': ['胶片', '转场'],
                    'hasVideo': True,
                    'mediaKind': 'video',
                    'posterUrl': '/assets/yingxu-travel-fx/film.jpg',
                    'previewUrl': '/assets/yingxu-travel-fx/film.mp4',
                    'mediaPath': 'assets/yingxu-travel-fx/film.mp4',
                    'license': 'MIT',
                    'sourceUrl': 'https://example.com/film',
                },
            ],
        }

        dead_port = _find_free_port()
        env = os.environ.copy()
        env['LIULIANG_LIBRARY_URL'] = f'http://127.0.0.1:{dead_port}'

        with tempfile.TemporaryDirectory() as tmpdir:
            idx_file = Path(tmpdir) / 'library-index.json'
            idx_file.write_text(json.dumps(fixture, ensure_ascii=False), encoding='utf-8')

            def run_cli(*extra_args):
                proc = subprocess.run(
                    [sys.executable, str(CLI_SCRIPT), '--index', str(idx_file), '--json', *extra_args],
                    cwd=REPO_ROOT,
                    env=env,
                    capture_output=True,
                    text=True,
                )
                self.assertEqual(proc.returncode, 0, proc.stderr)
                return json.loads(proc.stdout)

            # English category
            res_en = run_cli('--category', 'styles')
            self.assertEqual([i['id'] for i in res_en['items']], ['fixture-style-clay'])

            # Chinese category
            res_zh = run_cli('--category', '视觉风格')
            self.assertEqual([i['id'] for i in res_zh['items']], ['fixture-style-clay'])

            res_fx = run_cli('--category', '视频特效')
            self.assertEqual([i['id'] for i in res_fx['items']], ['fixture-fx-film'])

            # Source filter
            res_src = run_cli('--source', 'video-shotcraft')
            self.assertEqual([i['id'] for i in res_src['items']], ['fixture-motion-card'])

            # Keyword filter
            res_q = run_cli('--q', '胶片')
            self.assertEqual([i['id'] for i in res_q['items']], ['fixture-fx-film'])

            # Has video filter
            res_vid = run_cli('--has-video')
            self.assertEqual(
                {i['id'] for i in res_vid['items']},
                {'fixture-motion-card', 'fixture-fx-film'},
            )

            # Exact ID lookup
            res_id = run_cli('--id', 'fixture-style-clay')
            self.assertEqual(res_id['id'], 'fixture-style-clay')
            self.assertEqual(res_id['palette'], ['#88B1BC', '#EB792A'])

    # T6: Skills routing & manifest SHA-256 consistency
    def test_skills_routing_and_manifest_sha256(self):
        for skill_name in TARGET_ROUTING_SKILLS:
            skill_md = REPO_ROOT / 'skills' / skill_name / 'SKILL.md'
            self.assertTrue(skill_md.is_file(), f'Missing {skill_md}')
            content = skill_md.read_text(encoding='utf-8')
            self.assertIn(
                'search_library.py',
                content,
                f'{skill_md} is missing search_library.py routing guidance',
            )

        manifest = json.loads(MANIFEST_PATH.read_text(encoding='utf-8'))
        self.assertIn('liuliang-library', manifest)
        for req_file in ('LICENSE', 'README.md', 'SKILL.md', 'scripts/search_library.py'):
            self.assertIn(req_file, manifest['liuliang-library'])

        for skill_name, files in manifest.items():
            for rel_path, expected_sha in files.items():
                file_path = REPO_ROOT / 'skills' / skill_name / rel_path
                self.assertTrue(file_path.is_file(), f'Manifest file missing on disk: {file_path}')
                actual_sha = hashlib.sha256(file_path.read_bytes()).hexdigest()
                self.assertEqual(
                    actual_sha,
                    expected_sha,
                    f'SHA-256 mismatch for skills/{skill_name}/{rel_path}',
                )

    # T7: Existing regression test suite
    def test_existing_regression(self):
        proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / 'tests' / 'test_av_evidence.py')],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc.returncode, 0, f'{proc.stdout}\n{proc.stderr}')


if __name__ == '__main__':
    unittest.main()
