"""Short, local, bounded, ID-only video and audio previews for the paired studio."""
from __future__ import annotations

from contextlib import contextmanager
import studio_lock as fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import threading

import jx_index

_HOME = Path(__file__).resolve().parent
_CACHE = _HOME / "镜寻缓存" / "试剪"
_CAP = 4 * 1024**3
_RESERVE = 96 * 1024**2
_OWN = re.compile(r"jx3-[a-f0-9]{64}(?:\.part)?\.(?:mp4|m4a)")
_LOCK = threading.Lock()
_WHITELIST = ["-protocol_whitelist", "file", "-format_whitelist",
              "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,ogg,asf,flv,mxf,dv,wav,mp3"]
_FF = shutil.which('ffmpeg') or 'ffmpeg'
_PROBE = shutil.which('ffprobe') or 'ffprobe'
_BAD = "试剪缓存不可用，请检查本机存储"
_EFF = "预览未完成，请检查文件是否可解码或缩短区间"
_SCALE = ("scale=w='if(gte(iw,ih),min(1280,iw),min(720,iw))':"
          "h='if(gte(iw,ih),min(720,ih),min(1280,ih))':"
          "force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1:flags=bicubic")


def _num(val):
    if type(val) not in (int, float) or not -1e12 < val < 1e12:
        raise ValueError("时间参数须为有限的秒数")
    return float(val)


def _probe(src, audio):
    fields = ("format=duration:stream=codec_type,codec_name,width,height,avg_frame_rate,duration,"
              "color_transfer:stream_disposition=attached_pic")
    args = [_PROBE, "-v", "error", *_WHITELIST, "-show_entries", fields, "-of", "json", str(src)]
    try:
        data = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, check=True, timeout=24)
        info = json.loads(data.stdout)
        tracks = info["streams"]
        stream = next(s for s in tracks if s["codec_type"] == ("audio" if audio else "video")
                      and not s.get("disposition", {}).get("attached_pic"))
        length = float(stream.get("duration") or info["format"]["duration"])
        if 0 < length < math.inf:
            return length, stream, any(s["codec_type"] == "audio" for s in tracks)
    except (OSError, subprocess.SubprocessError, StopIteration, KeyError, TypeError, ValueError):
        pass
    raise ValueError("本机无法识别这份素材的时长或音视频轨道")


def _regular(file):
    try:
        st = file.lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
        raise ValueError(_BAD)
    return st


@contextmanager
def _slot():
    # Serialize writes, including separate local server processes. Never follow a cache symlink.
    with _LOCK:
        for p in (_CACHE.parent, _CACHE):
            p.mkdir(mode=0o700, exist_ok=True)
            if p.is_symlink() or not p.is_dir() or p.resolve() != p:
                raise ValueError(_BAD)
        lock = _CACHE / ".jx-preview.lock"
        _regular(lock)
        if lock.is_symlink():raise OSError("索引锁路径异常")
        fd = os.open(lock, os.O_CREAT | os.O_RDWR | getattr(os,'O_NOFOLLOW',0), 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            os.close(fd)


def _trim(target):
    # Only delete files this module owns. A stopped process can leave a .part file.
    files = []
    for p in _CACHE.iterdir():
        if _OWN.fullmatch(p.name):
            st = _regular(p)
            if not st:
                continue
            if ".part." in p.name:
                p.unlink()
            else:
                files.append((st.st_mtime_ns, p, st.st_size))
    size = sum(s for _, _, s in files)
    for _, p, n in sorted(files):
        if size <= target:
            break
        p.unlink()
        size -= n


def _build(src, output, start, length, info, sound, audio):
    tmp = output.with_suffix(".part" + output.suffix)
    args = [_FF, "-nostdin", "-hide_banner", "-loglevel", "error", "-n",
            "-filter_threads", "3", "-threads", "3", "-ss", f"{start:.6f}", *_WHITELIST,
            "-i", str(src), "-t", f"{length:.6f}", "-map_metadata", "-1", "-map_chapters", "-1",
            "-dn", "-sn"]
    if audio:
        args += ["-vn", "-map", "0:a:0"]
    else:
        scale = _SCALE
        if info.get("color_transfer") in ("arib-std-b67", "smpte2084"):
            # FFmpeg 9 swscale handles HLG/PQ Apple camera footage on this local build.
            scale += ":out_color_matrix=bt709:out_primaries=bt709:out_transfer=bt709:out_range=tv:intent=perceptual"
        args += ["-map", "0:V:0", "-map", "0:a:0?", "-vf", f"fps=30,{scale},format=yuv420p",
                 "-c:v", "libx264", "-preset", "veryfast", "-threads:v", "3",
                 "-crf", "20", "-maxrate", "5600k", "-bufsize", "9000k", "-g", "60"]
    if sound:
        args += ["-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"]
    args += ["-movflags", "+faststart", "-f", "ipod" if audio else "mp4", str(tmp)]
    try:
        subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, check=True, timeout=60 + length * 6)
        duration, track, had_audio = _probe(tmp, audio)
        # A corrupt stream can produce a truncated but nominally successful encode.
        if (sound != had_audio or abs(duration - length) > max(.25, length * .01)
                or track.get("codec_name") != ("aac" if audio else "h264")
                or _regular(tmp).st_size > _RESERVE):
            raise ValueError(_EFF)
        if not audio:
            h, w = sorted((track["height"], track["width"]))
            if h > 720 or w > 1280 or track.get("avg_frame_rate") != "30/1":
                raise ValueError(_EFF)
        os.replace(tmp, output)
    except subprocess.SubprocessError:
        raise ValueError(_EFF) from None
    finally:
        tmp.unlink(missing_ok=True)


def _make(o, stream_id, audio):
    if not isinstance(o, dict):
        raise ValueError("请选择一条镜寻素材")
    token = o.get("id")
    resolve = jx_index.resolve_music if audio else jx_index.resolve
    start = _num(o.get("start", 0))
    seconds = _num(o.get("seconds", 15 if audio else 12))
    if start < 0 or not 0 < seconds <= (15 if audio else 90) or (not audio and seconds < 1):
        raise ValueError("试听时长不能超过 15 秒，试剪时长须为 1 至 90 秒，入点不能为负")
    src = resolve(token)
    total, info, sound = _probe(src, audio)
    if start >= total:
        raise ValueError("入点超过素材时长")
    length = min(seconds, total - start)
    if length < (0.01 if audio else 1/30):
        raise ValueError("剩余素材太短，请将入点稍微提前")
    st = src.stat()
    key = f"v1|{token}|{st.st_mtime_ns}|{st.st_size}|{start:.6f}|{length:.6f}"
    name = "jx3-" + hashlib.sha256(key.encode()).hexdigest() + (".m4a" if audio else ".mp4")
    path = _CACHE / name
    with _slot():
        state = _regular(path)
        if not state or not state.st_size:
            _trim(_CAP - _RESERVE)
            if shutil.disk_usage(_CACHE).free < 2 * _RESERVE:
                raise ValueError("试剪缓存的可用空间不足")
            if state:
                path.unlink()
            if resolve(token) != src:
                raise ValueError("原素材发生变动，请重新检索")
            _build(src, path, start, length, info, sound, audio)
        else:
            os.utime(path, follow_symlinks=False)
        if resolve(token) != src:
            raise ValueError("原素材发生变动，请重新检索")
        _trim(_CAP)
    return dict(url=stream_id(path), name=jx_index._public_text(src.name), id=token,
                start=start, end=start + length, duration=total)


def preview(o, stream_id) -> dict:
    """Generate a short viewing proxy without changing the source."""
    try:
        return _make(o, stream_id, False)
    except OSError:
        raise ValueError(_BAD) from None


def listen(o, stream_id) -> dict:
    """Audition up to 15 seconds of a locally indexed audio file."""
    try:
        return _make(o, stream_id, True)
    except OSError:
        raise ValueError(_BAD) from None
