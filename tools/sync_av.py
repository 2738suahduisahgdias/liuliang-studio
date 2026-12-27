"""Sync reviewed AV sources to tracked standalone copies. Run before tests/verify_repo.py."""
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'apps/yx/production'
MODULES = ('ll_av_gate.py', 'll_av_reader.py', 'll_av_six.py', 'll_rules28.py', 'll_review_input.py')


def main():
    source = {key: (SOURCE / key).read_bytes() for key in MODULES}
    tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
    count = 0
    for rel in tracked:
        target = ROOT / rel
        if target.name in source and target.read_bytes() != source[target.name]:
            target.write_bytes(source[target.name])
            count += 1
    # Update only the shared files. Other modifications need their own review.
    manifest = ROOT / 'apps/skills/manifest.json'
    data = json.loads(manifest.read_text(encoding='utf-8'))
    for files in data.values():
        for name, content in source.items():
            if 'scripts/' + name in files:
                files['scripts/' + name] = hashlib.sha256(content).hexdigest()
    manifest.write_bytes((json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode())
    print(f'Synced {count} files and updated AV hashes.')


if __name__ == '__main__':
    main()
