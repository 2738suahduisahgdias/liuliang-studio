#!/usr/bin/env python3
"""本地混音，保留口播原有停顿和总时长。只新建 48 kHz 双声道 PCM16 WAV。"""
import argparse
import json
import math
from pathlib import Path
import subprocess
import wave

import numpy as np

RATE = 48000
BLOCK = 480  # 10 ms


def amp(db):
    return 10.0 ** (db / 20.0)


def read_audio(path, length=None, offset=0):
    path = path.expanduser().absolute()
    if not path.is_file():
        raise ValueError(f"找不到本地音频 {path}")
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist",
           "file,pipe", "-i", str(path), "-map", "0:a:0", "-af", "aresample=48000"]
    if length is not None:
        first = round(offset * RATE)
        cmd[-1] += f",atrim=start_sample={first}:end_sample={first + length}"
    cmd += ["-ac", "2", "-ar", str(RATE), "-f", "f32le", "pipe:1"]
    result = subprocess.run(cmd, capture_output=True)
    if result.returncode:
        raise ValueError(f"解码失败 {path} {result.stderr.decode(errors='replace').strip()}")
    audio = np.frombuffer(result.stdout, dtype="<f4").reshape(-1, 2)
    if not np.isfinite(audio).all():
        raise ValueError(f"音频中有无效采样 {path}")
    return audio


def envelope(x, step=BLOCK, peak=False):
    """块内双声道联合电平，保留尾块，不给输出补静音。"""
    i = np.arange(0, len(x), step)
    if peak:
        return np.maximum.reduceat(np.maximum(abs(x[:, 0]), abs(x[:, 1])), i)
    energy = np.einsum("ij,ij->i", x, x) * 0.5
    return np.sqrt(np.add.reduceat(energy, i) / np.minimum(step, len(x) - i))


def reference(rms):
    threshold = max(float(np.percentile(rms, 95)) * 0.15, 1e-6)
    active = rms[rms >= threshold]
    if not active.size:
        raise ValueError("输入音频为静音，请检查人声或所选伴奏区间")
    return np.sqrt(np.mean(active ** 2))


def ride(audio, gain, step=BLOCK):
    # 分段插值，避免为完整长片构造双精度逐样本数组。
    centers = np.arange(len(gain)) * step + step / 2
    for start in range(0, len(audio), RATE * 5):
        part = audio[start:start + RATE * 5]
        curve = np.interp(np.arange(start, start + len(part)), centers, gain)
        part *= curve.astype(np.float32)[:, None]


def duck(rms, level):
    # 语音起点前约 80 ms 预降，短停顿持平，长停顿缓慢恢复。
    active = np.clip((rms / level - 0.07) / 0.24, 0, 1)
    padded = np.pad(active, (16, 8), mode="edge")
    held = np.maximum.reduce([padded[i:i + len(active)] for i in range(25)])
    for i in range(1, len(held)):
        held[i] = max(held[i], held[i-1] * 0.958)
    smooth = np.convolve(np.pad(held, 4, mode="edge"), np.ones(9) / 9, "valid")
    return amp(-25 - 8 * smooth)


def fade(x, head, tail):
    for ms, part in ((head, x), (tail, x[::-1])):
        n = min(len(x) // 2, int(ms * RATE / 1000))
        if n:
            part[:n] *= np.linspace(0, 1, n, dtype=np.float32)[:, None]


def limit(x, ceiling):
    # 峰值前后各留出一块保护区，插值后左右声道保持相同的增益。
    step = RATE // 500
    peaks = envelope(x, step, peak=True)
    if peaks.max() <= ceiling:
        return
    padded = np.pad(peaks, (1, 4), mode="edge")
    peaks = np.maximum.reduce([padded[i:i + len(peaks)] for i in range(6)])
    gain = np.minimum(1, ceiling / np.maximum(peaks, 1e-8))
    for i in range(1, len(gain)):
        gain[i] = min(gain[i], 1 - (1 - gain[i-1]) * 0.98)
    ride(x, gain, step)


def effects(config, n):
    events = json.loads(config.read_text(encoding="utf-8-sig"))
    if not isinstance(events, list):
        raise ValueError("--sfx 文件须为 JSON 数组")
    bus = np.zeros((n, 2), dtype=np.float32)
    for idx, item in enumerate(events):
        if not isinstance(item, dict) or not isinstance(item.get("file"), str):
            raise ValueError(f"sfx[{idx}] 缺少音频文件 file")
        t, db = item.get("time"), item.get("gain_db", 0)
        if not all(type(v) in (float, int) and math.isfinite(v) for v in (t, db)):
            raise ValueError(f"sfx[{idx}] 的 time 和 gain_db 必须为有限数值")
        if not 0 <= t < n / RATE or round(t * RATE) >= n or not -160 <= db <= 60:
            raise ValueError(f"sfx[{idx}] 起点超出口播范围，或增益超出 -160 至 60 dB")
        pos = round(t * RATE)
        clip = read_audio(config.parent / item["file"], n - pos).copy()
        if not len(clip):
            raise ValueError(f"sfx[{idx}] 音效为空")
        fade(clip, 1, 9)
        bus[pos:pos + len(clip)] += clip * amp(db)
    limit(bus, amp(-14))
    return bus


def mix(args):
    out = args.out.expanduser()
    if out.suffix.lower() != ".wav" or out.exists() or out.is_symlink():
        raise ValueError(f"--out 必须指向未占用的新 WAV 文件 {out}")
    if not math.isfinite(args.offset) or args.offset < 0 or (args.offset and not args.music):
        raise ValueError("--offset 须为非负秒数，并配合 --music 使用")
    audio = read_audio(args.voice).copy()
    n = len(audio)
    if not n:
        raise ValueError("未读到人声采样")
    rms = envelope(audio)
    level = reference(rms)
    audio *= amp(-17) / level
    if args.music:
        music = read_audio(args.music, n, args.offset).copy()
        if len(music) < n:
            raise ValueError(f"伴奏不足，从 {args.offset:g} 秒起仅余 {len(music)/RATE:.5f} 秒，"
                             f"口播需要 {n/RATE:.5f} 秒。请降低偏移或换用更长的伴奏")
        ride(music, duck(rms, level) / reference(envelope(music)))
        fade(music, 75, 620)
        audio += music
        del music
    if args.sfx:
        audio += effects(args.sfx.expanduser(), n)
    limit(audio, amp(-2.5))
    peak = float(np.max(abs(audio)))
    if not 0 < peak < 1:
        raise ValueError("输出电平异常，未写入")
    pcm = np.rint(audio * 32767).astype("<i2")
    out.parent.mkdir(parents=True, exist_ok=True)
    # 排他创建，连运行期间被其他程序创建的同名文件也不覆盖。
    with out.open("xb") as stream, wave.open(stream, "wb") as dest:
        dest.setparams((2, 2, RATE, n, "NONE", "not compressed"))
        dest.writeframes(memoryview(pcm).cast("B"))
    print(json.dumps({"out": str(out), "seconds": n / RATE, "samples": n,
                      "peak_dbfs": round(20 * math.log10(peak), 2)}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--voice", type=Path, required=True, help="本地口播音频")
    parser.add_argument("--music", type=Path, help="可选的本地伴奏音频")
    parser.add_argument("--offset", type=float, default=0, help="伴奏起点秒数，默认 0")
    parser.add_argument("--sfx", type=Path, help="音效 JSON 数组，file 相对 JSON，time 为起点秒数，gain_db 为源增益")
    parser.add_argument("--out", type=Path, required=True, help="新 WAV 文件")
    try:
        mix(parser.parse_args())
    except (ValueError, OSError, OverflowError, wave.Error) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
