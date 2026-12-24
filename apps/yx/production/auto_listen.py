"""核听导出后的 AAC，按全片综合响度和真峰值校正电平，视频原码流直拷。"""
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile

FF = ["ffmpeg", "-hide_banner", "-nostdin", "-nostats"]


def read(name):
    path = Path(name)
    if path.is_symlink() or not path.is_file():
        raise ValueError("缺少本次导出的本地文件")
    return json.loads(path.read_text(encoding="utf8"))


def measure(path):
    run = subprocess.run([*FF, "-i", path, "-map", "0:a:0", "-af",
                          "ebur128=peak=true:framelog=verbose", "-f", "null", "-"],
                         stderr=subprocess.PIPE, check=True)
    text = run.stderr.decode(errors="replace").rsplit("Summary:", 1)[-1]
    loud = float(re.search(r"I:\s*([+-]?[\d.]+|[-+]inf)\s*LUFS", text)[1])
    peak = float(re.search(r"Peak:\s*([+-]?[\d.]+|[-+]inf)\s*dBFS", text)[1])
    if math.isnan(loud) or math.isnan(peak):
        raise ValueError("无法测量成片音轨")
    silent = peak < -85
    return dict(lufs=loud if loud > -70 else None, peakDbTP=None if silent else peak, silent=silent)


def review():
    src = Path("render.mp4")
    if src.is_symlink() or not src.is_file():
        raise ValueError("未找到本次成片")
    timeline, program, record = map(read, ("timeline.json", "program.json", "声音记录.json"))
    before = after = measure(src)
    fixes, notes = [], []
    idea = " ".join(str(d.get("sourceIdea") or "") for d in (program, timeline))
    silent = re.search(r"(?:全片|全程|完全)(?:都)?(?:保持)?(?:无声|静音)|静音版|无声版|不要任何声音|无音轨", idea)
    quiet = re.search(r"低音量|小声|微弱|若隐若现|轻声|安静|静音|无声|留白|旁白|对白|口播",
                      idea + " ".join(str(s.get("sound", "")) for s in timeline["shots"]))
    music = program["music"]["instruments"] != "none"
    loud, peak = before["lufs"], before["peakDbTP"]
    gain = 0.
    if before["silent"]:
        notes.append("成片音轨为静音，未抬升电平")
    elif silent:
        gain = None
    else:
        if peak > -1.:
            gain = -2.1 - peak
        if loud is not None and loud > -15:
            gain = min(gain, -17-loud)
        if music and not quiet and loud is not None and -35 <= loud < -23 and peak < -3:
            gain = min(-19-loud, -2.4-peak)
        if loud is None or (loud < -23 and not gain):
            notes.append("声音较轻或留白较多，保留原片动态")
    if gain != 0:
        with tempfile.TemporaryDirectory(dir=".") as folder:
            out = Path(folder)/"corrected.mp4"
            volume = "volume=0" if gain is None else f"volume={gain:.3f}dB"
            subprocess.run([*FF, "-v", "error", "-i", src, "-map", "0:v:0", "-map", "0:a:0",
                            "-c:v", "copy", "-af", volume, "-c:a", "aac", "-ar", "48000",
                            "-b:a", "256k", "-movflags", "+faststart", out], check=True)
            after = measure(out)
            if (gain is None) != after["silent"]:
                raise RuntimeError("修正后声音状态异常，已保留原片")
            if gain is not None and after["peakDbTP"] > -1.:
                notes.append("复测真峰值仍高于 -1 dBTP，建议再核听")
            fixes.append("按全片静音要求关闭音轨声音" if gain is None else f"全片音量调整 {gain:+.1f} dB，视频码流未重编码")
            out.replace(src)
    details = dict(before=before, after=after, fixes=fixes, notes=notes)
    record.update(**after, audioReview=details)
    with tempfile.NamedTemporaryFile("w", dir=".", delete=False, encoding="utf8") as f:
        json.dump(record, f, ensure_ascii=False, indent=2, allow_nan=False)
    Path(f.name).replace("声音记录.json")
    return details


if __name__ == "__main__":
    print(json.dumps(review(), ensure_ascii=False, allow_nan=False))
