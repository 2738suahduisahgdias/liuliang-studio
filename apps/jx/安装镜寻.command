#!/bin/zsh
set -euo pipefail
umask 077
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
for cmd in clang make pkg-config ffmpeg ffprobe python3.12; do
  command -v "$cmd" >/dev/null || { echo "缺少 $cmd，请按 README 安装依赖"; exit 1; }
done
make native
python3.12 -m pip install --disable-pip-version-check --only-binary=:all: --upgrade --no-deps -r 镜寻/requirements.txt --target 镜寻/.packages
python3.12 -B 镜寻Demo工程/models.py
exec python3.12 -B start.py
