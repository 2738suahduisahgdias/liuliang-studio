#!/bin/bash
set -eu
base=$(cd "$(dirname "$0")" && pwd)
for py in "${REVIEW_PYTHON:-}" python3; do
    if [ -n "$py" ] && "$py" -B -c 'import sys,numpy; assert sys.version_info >= (3,10)' >/dev/null 2>&1; then
        exec "$py" -B "$base/review.py" "$@"
    fi
done
echo "需要带 NumPy 的 Python 3.10 或以上版本。可用 REVIEW_PYTHON 指向已有解释器。" >&2
exit 2
