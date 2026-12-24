#!/usr/bin/env bash
# video-shotcraft 依赖自检。缺什么会打印修复建议，不会安装任何东西。
set -u

check() {
  local name="$1" cmd="$2" ok="$3"
  if command -v "$cmd" >/dev/null 2>&1; then
    printf '✓ %-14s %s\n' "$name" "$(command -v "$cmd")"
  else
    printf '✗ %-14s 缺失，建议：%s\n' "$name" "$ok"
  fi
}

echo "== video-shotcraft 依赖自检 =="
check "node" node "brew install node / apt install nodejs"
check "npm/npx" npm "随 Node 安装"
check "git" git "brew install git / apt install git"
check "curl" curl "系统自带；缺失时 brew install curl"
check "ffmpeg" ffmpeg "brew install ffmpeg / apt install ffmpeg（样片核验需要）"
check "python3" python3 "brew install python / apt install python3（核验和封面需要）"

if command -v python3 >/dev/null 2>&1; then
  if python3 -c "import PIL" >/dev/null 2>&1; then
    printf '✓ %-14s %s\n' "Pillow" "$(python3 -c 'import PIL;print(PIL.__version__)')"
  else
    printf '✗ %-14s 缺失，建议：pip3 install Pillow（核验和封面需要）\n' "Pillow"
  fi
fi

echo
echo "说明：仅查候选卡和写分镜构想只需 node；下载样片再加 curl；生成封面再加 ffmpeg + python3 + Pillow。"

check "ffprobe" ffprobe "安装 FFmpeg"
check "codex" codex "配置支持视频和音频理解的 Codex CLI，正式选镜需要"
