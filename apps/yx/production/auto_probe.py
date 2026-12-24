"""对混音编码后的成片逐帧取证。每镜保留首尾、同步点和变化明显的独立时点。"""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont


TILES = {"16:9": (448, 252), "1:1": (448, 448), "9:16": (441, 784)}
BAR = 26


def inspect_shot(stream, size, shot, fps, final):
    width, height = size
    start, stop = shot["startFrame"], shot["endFrame"]
    n = stop - start
    sync = min(stop - 1, max(start, shot["syncFrame"]))
    margin = min(round(.06 * n), round(.16 * fps))
    fixed = {start + margin, sync, stop - 1 - margin}
    # 同步点靠近切口，或镜头极短时，尽量保持各张截图的间隔。
    def gap(frame):
        return min(abs(frame - k) for k in fixed)

    while len(fixed) < min(3, n):
        fixed.add(max(range(start, stop), key=gap))
    samples = {}
    prev = peak = None
    peak_score = -1
    changes = []
    blank = longest = peak_delta = 0
    for frame in range(start, stop):
        rgb = stream.read(width * height * 3)
        if len(rgb) != width * height * 3:
            raise RuntimeError(f"成片在第 {frame} 帧解码不完整")
        img = Image.frombytes("RGB", size, rgb)
        a = np.asarray(img.resize((112, 64), Image.Resampling.BOX), dtype=np.float32)
        # 各色道独立测量，避免将彩色纯底误判为有图像内容。
        contrast = max(a[:, :, c].std() for c in range(3))
        blank = blank + 1 if contrast < 2 else 0
        longest = max(longest, blank)
        if frame in fixed:
            samples[frame] = img
        if prev is None:
            first = a
        else:
            delta = float(np.abs(prev - a).mean())
            changes.append(delta)
            peak_delta = max(peak_delta, float(np.abs(first - a).mean()))
            distance = gap(frame)
            if distance >= max(1, n // 9):
                score = delta + .02 * distance / n
                if score > peak_score:
                    peak_score, peak = score, (frame, img)
        prev = a
    if peak is not None:
        samples[peak[0]] = peak[1]

    reason = note = None
    active = shot.get("pose0") != shot.get("pose1")
    if longest == n:
        reason = "整镜接近纯色，检查模型是否出画、曝光和遮挡"
    elif longest >= .35 * fps:
        note = f"连续 {longest} 帧近纯色，请核对转场"
    elif active and not final and n >= fps // 2 and peak_delta < .08:
        reason = "执行单有部件动作，但整镜与首帧几乎完全相同，检查动作是否可见"
    elif active and not final and peak_delta < .5:
        note = "部件动作的画面变化很小，请核对动作可见性"
    metric = dict(frames=sorted(samples), meanDiff=round(sum(changes) / max(1, n - 1), 3),
                  maxFromStart=round(peak_delta, 3), blankRun=longest)
    return samples, metric, reason, note


def probe(program, timeline, path):
    shots, fps = program["shots"], program["fps"]
    if (not shots or len(shots) != len(timeline["shots"]) or
            any(program[k] != timeline[k] for k in ("fps", "frames", "ratio"))):
        raise ValueError("执行单与时间线不一致")
    end = 0
    for shot, row in zip(shots, timeline["shots"]):
        if not (row["startFrame"] == shot["startFrame"] == end
                and row["endFrame"] == shot["endFrame"] > end):
            raise ValueError("执行单与时间线的镜头边界不一致")
        end = row["endFrame"]
    if end != program["frames"]:
        raise ValueError("执行单总帧数不一致")
    width, height = size = TILES[program["ratio"]]
    sheet = Image.new("RGB", (4 * width, (height + BAR) * len(shots)), "#17181d")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(17)
    metrics, issues, notes = [], [], []
    args = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-threads", "3",
            "-i", "成片.mp4", "-map", "0:v:0", "-an", "-vf", f"scale={width}:{height}:flags=area",
            "-fps_mode", "passthrough", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]
    with subprocess.Popen(args, stdout=subprocess.PIPE) as process:
        for i, shot in enumerate(shots, 1):
            samples, metric, reason, note = inspect_shot(
                process.stdout, size, shot, fps, i == len(shots))
            metrics.append(dict(shot=i, **metric))
            if reason:
                issues.append(dict(shot=i, reason=reason))
            if note:
                notes.append(f"第{i}镜{note}")
            for column, frame in enumerate(metric["frames"]):
                x, y = column * width, (i - 1) * (height + BAR)
                sheet.paste(samples[frame], (x, y + BAR))
                minutes, seconds = divmod(frame / fps, 60)
                stamp = f"{int(minutes):02}:{seconds:06.3f}"
                sync = frame == shot["syncFrame"]
                label = f"SHOT {i:02}     {stamp}     F{frame:04}" + ("    SYNC" if sync else "")
                draw.text((x + 8, y + 3), label, fill="#ffbf77" if sync else "#f2f2fa", font=font)
        if process.stdout.read(1) or process.wait():
            raise RuntimeError("成片帧数超出执行单或解码失败")
    sheet.save(path, quality=94, subsampling=0)
    return dict(metrics=metrics, issues=issues, notes=notes)


if __name__ == "__main__":
    program = json.loads(Path("program.json").read_text())
    timeline = json.loads(Path("timeline.json").read_text())
    print(json.dumps(probe(program, timeline, f"proof-{int(sys.argv[1])}.jpg"), ensure_ascii=False))
