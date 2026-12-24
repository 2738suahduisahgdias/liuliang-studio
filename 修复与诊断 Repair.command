#!/bin/zsh
set -eu
umask 077
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
export PYTHONUTF8=1
trap 'echo "启动未完成。检查网络、磁盘空间和上方错误，双击修复入口可重试。"; read -k 1' ERR
arch=$(uname -m)
if [[ "$arch" == arm64 ]]; then
  kind=aarch64; sha=9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1
else
  kind=x86_64; sha=07fdb9ee2c47f75a690aa112499a47795d16f4d4c6003e1fb039d129a7f75f45
fi
dir="$HOME/Library/Caches/LiuLiangStudio/uv-0.14.0-$kind"
mkdir -p "$dir"
if [[ ! -x "$dir/uv" ]]; then
  echo "正在下载并校验 Python 环境管理工具…"
  tmp=$(mktemp -d "$dir/setup.XXXXXXXX")
  curl --retry 3 -fLsS "https://github.com/astral-sh/uv/releases/download/0.14.0/uv-$kind-apple-darwin.tar.gz" -o "$tmp/uv.tar.gz"
  echo "$sha  $tmp/uv.tar.gz" | shasum -a 256 -c -
  tar -xzf "$tmp/uv.tar.gz" -C "$tmp" "uv-$kind-apple-darwin/uv"
  mv "$tmp/uv-$kind-apple-darwin/uv" "$dir/uv"
fi
export LL_UV="$dir/uv"
"$LL_UV" run --no-project --managed-python --python 3.12 python -X utf8 bootstrap.py --repair
