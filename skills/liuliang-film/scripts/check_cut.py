"""Read-only checks on a local export. Does not judge motion, artwork or sound quality."""
import argparse
import json
import re
import subprocess
import sys
from fractions import Fraction
from pathlib import Path


def run(args):
    return subprocess.run(args, check=True, text=True, stdout=subprocess.PIPE,
                          stdin=subprocess.DEVNULL).stdout


def positive(value):
    try:
        number = Fraction(value)
    except (ValueError, ZeroDivisionError):
        raise argparse.ArgumentTypeError("请输入正数或分数")
    if number <= 0:
        raise argparse.ArgumentTypeError("必须大于零")
    return number


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("movie", type=Path)
    ap.add_argument("--fps", type=positive, help="只在要求恒定帧率时填写")
    ap.add_argument("--seconds", type=positive)
    ap.add_argument("--size", help="编码尺寸，如 1080x1920")
    ap.add_argument("--require-audio", action="store_true")
    ap.add_argument('--final',action='store_true',help='合并检查文件与实际审片回执。默认仅作技术初检。')
    a = ap.parse_args()
    if not a.movie.is_file():
        ap.error("请提供本地视频文件")
    if a.size and not re.fullmatch(r"[1-9]\d*x[1-9]\d*", a.size):
        ap.error("尺寸应为宽x高")
    file = str(a.movie.resolve())
    probe = ["ffprobe", "-v", "error", "-protocol_whitelist", "file"]
    info = json.loads(run(probe + ["-show_entries",
        "stream=index,codec_name,codec_type,width,height,time_base,duration,avg_frame_rate,"
        "sample_rate,channels,start_time:stream_disposition=attached_pic:format=duration",
        "-of", "json", file]))
    streams = info.get("streams", [])
    audios = [s for s in streams if s["codec_type"] == "audio"]
    video = next((s for s in streams if s["codec_type"] == "video"
                  and not s.get("disposition", {}).get("attached_pic")), None)
    if not video:
        raise ValueError("未找到活动视频轨")
    idx = str(video["index"])
    tb = float(Fraction(video["time_base"]))
    avg = video.get("avg_frame_rate", "0/0")
    rate = float(Fraction(avg)) if avg not in ("N/A", "0/0") else 0.0
    step = 1.0 / float(a.fps or rate) if a.fps or rate else None
    issues = []
    size = str(video["width"]) + "x" + str(video["height"])
    if a.size and a.size != size:
        issues.append("编码尺寸与目标不一致")
    if a.require_audio and not audios:
        issues.append("缺音轨")
    if a.fps and (not rate or abs(rate - float(a.fps)) > 0.001 * float(a.fps)):
        issues.append("平均帧率不符合目标或不可用")
    # Decode timestamps in presentation order. Keep only the first few anomalies.
    total = invalid = bad = 0
    first = last = duration = minimum = maximum = None
    samples = []
    cmd = probe + ["-select_streams", idx, "-show_entries",
                   "frame=best_effort_timestamp,duration", "-of", "compact=p=0:nk=0", file]
    with subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, text=True) as ff:
        for line in ff.stdout:
            fields = dict(item.split("=", 1) for item in line.strip().split("|") if "=" in item)
            if not ({"best_effort_timestamp", "duration"} & fields.keys()):
                continue
            total += 1
            try:
                pts = int(fields["best_effort_timestamp"])
            except (ValueError, KeyError):
                invalid += 1
                continue
            if first is None:
                first = pts
            if last is not None:
                gap = (pts - last) * tb
                minimum = min(minimum, gap) if minimum is not None else gap
                maximum = max(maximum, gap) if maximum is not None else gap
                if gap <= 0 or (a.fps and abs(gap - step) > tb * 1.001):
                    bad += 1
                    if len(samples) < 8:
                        samples.append({"frame_zero_based": total-1, "gap_ms": round(1000*gap, 4)})
            last = pts
            d = fields.get("duration", "")
            duration = int(d)*tb if d.isdigit() and int(d) else None
        if ff.wait():
            raise ValueError("逐帧探测失败")
    if not total or first is None:
        raise ValueError("无可核对的显示时间戳")
    video_seconds = (last-first)*tb + (duration or step or 0.0)
    if invalid or bad:
        issues.append("存在缺失、非递增或偏离要求的显示时间戳")
    if a.seconds:
        tolerance = (step or tb) + 0.000001
        container = info.get("format", {}).get("duration", "N/A")
        if abs(video_seconds - float(a.seconds)) > tolerance:
            issues.append("画面时长偏离目标超过一帧")
        if container != "N/A" and abs(float(container) - float(a.seconds)) > tolerance:
            issues.append("封装时长与目标不符，请查音轨或尾部")
        if a.fps and abs(total - float(a.seconds*a.fps)) > 1:
            issues.append("显示帧数与目标不符")
    decoded = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror",
        "-protocol_whitelist", "file", "-i", file, "-map", "0:"+idx, "-map", "0:a?",
        "-f", "null", "-"], stdin=subprocess.DEVNULL).returncode == 0
    if not decoded:
        issues.append("解码出错")
    import sys as _sys
    from pathlib import Path as _Path
    _sys.path.insert(0,str(_Path(__file__).resolve().parent))
    from ll_av_gate import require_output
    if a.final and not issues:require_output(a.movie)
    print(json.dumps({"visual_audio_approved":bool(a.final and not issues),"file": file, "video": video, "audio": audios, "frames": total,
        "seconds": round(video_seconds, 6), "last_duration_estimated": duration is None,
        "min_ms": None if minimum is None else round(1000*minimum, 4),
        "max_ms": None if maximum is None else round(1000*maximum, 4),
        "missing_pts": invalid, "bad_intervals": bad, "examples": samples,
        "decode_ok": decoded, "issues": issues,
        "review": "仅检查首条活动视频轨、音轨信息和解码。须另行实播、复听与对照原件。"},
        ensure_ascii=False, indent=2))
    return int(bool(issues))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, OSError, KeyError, ZeroDivisionError, subprocess.CalledProcessError) as e:
        print("核验无法完成，" + str(e), file=sys.stderr)
        sys.exit(2)
