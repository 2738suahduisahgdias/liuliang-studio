#!/usr/bin/env python3
"""Repository-wide integrity check: syntax, manifest hashes, core module sync, and unit tests."""
from concurrent.futures import ThreadPoolExecutor
import ast, hashlib, json, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]

def main():
    for p in ROOT.rglob('*.py'):
        if '.git' not in p.parts and 'node_modules' not in p.parts:
            ast.parse(p.read_text(encoding='utf-8-sig'))
    scripts = [p for p in ROOT.rglob('*')
               if p.suffix in ('.js', '.mjs', '.cjs') and '.git' not in p.parts
               and 'node_modules' not in p.parts and 'apps/yx/fx' not in str(p)]
    def check_script(p):
        subprocess.run(['node', '--check', str(p)], check=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(check_script, scripts))
    m = json.loads((ROOT / 'apps/skills/manifest.json').read_text(encoding='utf-8'))
    for sk, files in m.items():
        for rel, h in files.items():
            p = ROOT / 'skills' / sk / rel
            assert p.is_file() and hashlib.sha256(p.read_bytes()).hexdigest() == h, f'Manifest drift: {sk}/{rel}'
    for fname in ('ll_av_reader.py', 'll_av_six.py', 'll_rules28.py', 'll_review_input.py', 'll_av_gate.py'):
        hashes = {hashlib.sha256(p.read_bytes()).hexdigest() for p in ROOT.rglob(fname) if '.git' not in p.parts}
        assert len(hashes) == 1, f'Module drift in {fname}: {len(hashes)} variants'
    subprocess.run([sys.executable, '-B', '-m', 'unittest', 'tests/test_av_evidence.py', 'tests/test_studio_skills.py', '-v'], cwd=ROOT, check=True)
    print('verify_repo.py: ALL CHECKS PASSED')

if __name__ == '__main__':
    main()
