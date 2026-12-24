#!/bin/bash
set -eu
cd "$(dirname "$0")"
for python_bin in python3 /opt/homebrew/bin/python3 /usr/local/bin/python3; do
  if "$python_bin" -c 'import sys; sys.exit(sys.version_info < (3,10))' 2>/dev/null; then
    "$python_bin" xhs.py start
    if [[ -t 0 ]]; then
      open "http://127.0.0.1:${REDNOTE_PORT:-8795}/"
    fi
    exit 0
  fi
done
echo '需要 Python 3.10 或更高版本。请先安装 Python，再重新运行。' >&2
exit 1
