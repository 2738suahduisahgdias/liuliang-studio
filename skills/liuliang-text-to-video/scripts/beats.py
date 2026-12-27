"""Estimate a constant beat grid from a local audio excerpt, in programme time.

Requires Python 3.10+, NumPy and ffmpeg on PATH. The CLI creates a new JSON
file. Import analyze() to get the same result without writing anything.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
from pathlib import Path

import numpy as np

SR, HOP, WIN = 12000, 60, 768
RATE = SR / HOP  # envelope samples per second


def _decode(music, offset, duration):
    path = Path(music).expanduser().resolve()
    if not path.is_file():
        raise ValueError(f"找不到本地音频文件 {path}")
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{offset:.9f}",
           "-i", str(path), "-t", f"{duration:.9f}", "-map", "0:a:0",
           "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"]
    try:
        decoded = subprocess.run(cmd, capture_output=True, check=True)
    except FileNotFoundError as exc:
        raise ValueError("找不到 ffmpeg，请先安装并加入 PATH") from exc
    except subprocess.CalledProcessError as exc:
        raise ValueError("音频解码失败，" + exc.stderr.decode(errors="replace").strip()) from exc
    audio = np.frombuffer(decoded.stdout, dtype="<f4")
    # Resampler and timestamp rounding can cost a couple of samples.
    if len(audio) + 2 < round(duration * SR):
        raise ValueError(f"音源时长不足，从 {offset:g} 秒起需 {duration:g} 秒，"
                         f"实际只有 {len(audio) / SR:.6f} 秒")
    if not np.isfinite(audio).all():
        raise ValueError("音源含有无效采样值")
    if np.max(np.abs(audio)) < 1e-5:
        raise ValueError("该段为静音或接近静音，无法测量节拍")
    return audio


def _flux(audio):
    """Positive log spectral flux, split so bass and hats both contribute."""
    padded = np.pad(audio, WIN // 2)
    frames = np.lib.stride_tricks.sliding_window_view(padded, WIN)[::HOP]
    window = np.hanning(WIN + 1)[:-1].astype(np.float32)
    # Normalise input level without changing dynamics within the excerpt.
    window *= 600 / (WIN * max(np.max(np.abs(audio)), 0.05))
    edges = [math.ceil(hz * WIN / SR) for hz in (30, 150, 2400, 5800)]
    bands = np.empty((3, len(frames)), dtype=float)
    last = None
    for start in range(0, len(frames), 512):
        chunk = frames[start:start+512] * window
        spec = np.log1p(np.abs(np.fft.rfft(chunk, axis=1)))
        delta = np.diff(spec, axis=0, prepend=spec[:1] if last is None else last)
        last = spec[-1:].copy()
        np.maximum(delta, 0, out=delta)
        for row, (lo, hi) in enumerate(zip(edges, edges[1:])):
            bands[row, start:start+len(chunk)] = delta[:, lo:hi].sum(axis=1)
    ref = np.maximum(np.percentile(bands, 98, axis=1), bands.max(axis=1) * .04)
    if ref.max() < 1e-5:
        raise ValueError("有效瞬态不足，无法测量节拍")
    flux = np.array([.38, .23, .39]) @ (bands / np.maximum(ref[:, None], 1e-6))
    smooth = np.convolve(flux, [1, 6, 10, 6, 1], mode="same") / 24
    baseline = np.convolve(smooth, np.ones(45) / 45, mode="same")
    return np.maximum(0, smooth - baseline * .7)

def _tempo(env):
    """Search 45–210 BPM. Check repeated peaks to disambiguate subdivisions."""
    signal = env - env.mean()
    n = len(signal)
    spec = np.fft.rfft(signal, n=2*n)
    ac = np.fft.irfft(np.abs(spec)**2, n=2*n)[:n//2]
    ac /= n - np.arange(len(ac))
    if ac[0] < 1e-10:
        raise ValueError("缺少可检测的律动，请换一段节奏清晰的音频")
    ac /= ac[0]
    lags = np.arange(math.floor(RATE*60/210), min(len(ac)-1, math.ceil(RATE*60/45)+1))
    peaks = lags[(ac[lags] >= ac[lags-1]) & (ac[lags] > ac[lags+1])]
    if len(peaks) == 0 or ac[peaks].max() < .10:
        raise ValueError("找不到稳定节拍，请指定 --bpm 或换用更长的片段")
    # The fraction of coincident peaks over multiple cycles favours a true
    # beat over a subdivision. Keep the shortest close tie for equal clicks.
    def score(lag):
        vals, weights = [ac[lag]], [1.]
        for count, wt in ((2, .48), (3, .32), (4, .24)):
            i = count * lag
            if i + 3 < len(ac):
                vals.append(ac[i-2:i+3].max())
                weights.append(wt)
        return np.average(vals, weights=weights)

    values = np.array([score(i) for i in peaks])
    best = peaks[np.argmax(values >= .95 * values.max())]
    # Refine with longer lags instead of rounding a single beat to 5 ms.
    x, y, weights = [], [], []
    for k in range(1, min(65, (len(ac)-10)//best + 1)):
        centre = round(best*k) if not x else round(k * np.average(y, weights=weights))
        radius = min(best//6, 3+k//4)
        if centre + radius + 1 >= len(ac):
            break
        i = centre - radius + int(np.argmax(ac[centre-radius:centre+radius+1]))
        if ac[i] < .1:
            continue
        left, middle, right = ac[i-1:i+2]
        curve = 2 * middle - left - right
        frac = np.clip(.5 * (right - left) / curve, -.5, .5) if curve > 0 else 0
        x.append(k)
        y.append((i + frac) / k)
        weights.append(k*k*ac[i]**2)
    return round(float(RATE * 60 / np.average(y, weights=weights)), 3) if y else float(RATE * 60 / best)


def _align(env, period):
    # Circular folding keeps beats next to the start/end of a cycle together.
    size = round(period * RATE)
    pos = np.arange(len(env)) / (RATE * period)
    bins = np.rint((pos % 1) * size).astype(int) % size
    hist = np.bincount(bins, weights=env, minlength=size)
    hist = hist + .8*(np.roll(hist, 1) + np.roll(hist, -1)) + .4*(np.roll(hist, 2) + np.roll(hist, -2))
    return float(hist.argmax() * period / size)


def analyze(music, offset, duration, fps, bpm=None):
    """Return a JSON-compatible, zero-based edit timeline. Never write files.

    Beat and offbeat times are relative to the selected excerpt. The phase is
    the first nominal grid time. Strong hits snap to measured peaks within
    ±30 ms. Weak or missing hits retain the grid time with low strength.
    """
    offset, duration, fps = map(float, (offset, duration, fps))
    if not all(map(math.isfinite, (offset, duration, fps))) or offset < 0 or duration <= 0 or fps <= 0:
        raise ValueError("offset 须为非负秒数，duration 和 fps 须为正数")
    if bpm is not None:
        bpm = float(bpm)
        if not math.isfinite(bpm) or not 20 <= bpm <= 400:
            raise ValueError("请提供 20 至 400 之间的有效 BPM")
    if duration < 3:
        raise ValueError("选段太短，节拍分析至少需要 3 秒音频")
    env = _flux(_decode(music, offset, duration))
    if env.max() < 1e-4:
        raise ValueError("有效瞬态不足，无法测量节拍")
    supplied = bpm is not None
    if not supplied:
        bpm = _tempo(env)
    period = 60 / bpm
    if duration < 3 * period:
        raise ValueError("选段太短，请提供至少三个完整节拍周期")
    phase = _align(env, period)
    grid = np.arange(phase, duration, period / 2)
    count = max(1, round(duration * fps))
    floor = float(np.median(env))
    scale = max(1e-6, float(np.percentile(env, 99.5)) - floor, float(env.max()) * .12)
    beats, half = [], []
    for i, predicted in enumerate(grid):
        at = round(predicted * RATE)
        lo, hi = max(at-6, 0), min(at+7, len(env))
        peak = lo + int(env[lo:hi].argmax())
        strength = float(np.clip((env[peak]-floor)/scale, 0, 1))
        actual = peak/RATE if strength >= .20 else float(predicted)
        frame = math.floor(actual * fps + .5)
        if frame >= count or actual >= duration:
            continue
        group = half if i % 2 else beats
        group.append({"time": round(actual, 6), "frame": frame, "strength": round(strength, 4)})
    if sum(b["strength"] >= .2 for b in beats) < 3:
        raise ValueError("有效节拍少于 3 个，请核对速度或选择其他音乐片段")
    return {"bpm": bpm, "bpm_source": "specified" if supplied else "estimated",
            "phase": round(phase, 6), "fps": fps, "offset": offset, "duration": duration,
            "frame_base": 0, "beats": beats, "half": half}


def main():
    parser = argparse.ArgumentParser(description="分析音乐节拍，导出相对节目起点的秒数和从 0 开始的视频帧号")
    parser.add_argument("--music", type=Path, required=True, help="本地音乐路径")
    parser.add_argument("--offset", type=float, default=0, help="音乐入点，单位为秒")
    parser.add_argument("--duration", type=float, required=True, help="分析长度，单位为秒")
    parser.add_argument("--fps", type=float, default=30, help="视频帧率")
    parser.add_argument("--bpm", type=float, help="指定 BPM，默认在 45–210 范围内自动估计")
    parser.add_argument("--out", type=Path, required=True, help="要新建的 JSON 文件")
    args = parser.parse_args()
    if args.out.exists():
        parser.error(f"输出文件已存在，拒绝覆盖 {args.out}")
    try:
        data = analyze(args.music, args.offset, args.duration, args.fps, args.bpm)
        with args.out.open("x", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2, ensure_ascii=False, allow_nan=False)
            handle.write("\n")
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(f"{data['bpm']:g} BPM，起拍 {data['phase']:.3f} 秒，{len(data['beats'])} 个主拍，已写入 {args.out}")


if __name__ == "__main__":
    main()
