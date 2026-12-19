#!/usr/bin/env python3
"""独立复核本地影片。退出码 0 通过，1 影片有问题，2 参数、输入或工具错误。"""

import argparse
import json
import re
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path


PROBE = ["ffprobe", "-v", "error", "-protocol_whitelist", "file"]
STREAMS = ("stream=index,codec_name,codec_type,width,height,sample_rate,channels,"
           "avg_frame_rate,time_base,start_time,duration:stream_disposition=attached_pic")
REVIEW = "仅检查首条活动视频轨、音轨信息和解码。须另行实播、复听与对照原件。"


def positive(value):
    try:
        n = Fraction(value)
        if n > 0:
            return n
    except (ValueError, ZeroDivisionError):
        pass
    raise argparse.ArgumentTypeError("请输入正数或正分数")


def dimensions(value):
    if not re.fullmatch(r"[1-9][0-9]*[xX][1-9][0-9]*", value):
        raise argparse.ArgumentTypeError("尺寸示例 1920x1080")
    return tuple(map(int, value.lower().split("x")))


def probe_streams(movie):
    result = subprocess.run(PROBE + ["-show_entries", STREAMS, "-of", "json", movie],
                            capture_output=True)
    if result.returncode:
        raise ValueError(result.stderr.decode(errors="replace").strip()[:800] or "无法读取影片")
    streams = json.loads(result.stdout)["streams"]
    video = next((s for s in streams if s["codec_type"] == "video"
                  and not s.get("disposition", {}).get("attached_pic")), None)
    return video, [s for s in streams if s["codec_type"] == "audio"]


def frame_rows(movie, index, issues):
    # 逐行处理长片。保留字段名，兼容新版 duration 和旧版 pkt_duration。
    cmd = PROBE + ["-select_streams", str(index), "-show_entries",
                   "frame=best_effort_timestamp,duration,pkt_duration",
                   "-of", "compact=p=1:nk=0", movie]
    with tempfile.TemporaryFile() as log, subprocess.Popen(
            cmd, stdout=subprocess.PIPE, stderr=log, text=True, errors="replace") as proc:
        for line in proc.stdout:
            if line.startswith("frame|"):
                yield dict(item.split("=", 1) for item in line.strip().split("|")[1:]
                           if "=" in item)
        code = proc.wait()
        log.seek(0)
        error = log.read(800).decode(errors="replace").strip()
        if code or error:
            issues.append(f"逐帧探测异常（ffprobe {code}）{error}")


def integer(value):
    return None if value in (None, "N/A") else int(value)


def measure(report, args):
    video, issues = report["video"], report["issues"]
    tick = positive(video["time_base"])
    expected = 1 / args.fps / tick if args.fps else None
    first = previous = last_step = shortest = longest = tail = None
    for row in frame_rows(report["file"], video["index"], issues):
        report["frames"] += 1
        pts = integer(row.get("best_effort_timestamp"))
        tail = integer(row.get("duration")) or integer(row.get("pkt_duration"))
        if pts is None:
            report["missing_pts"] += 1
        elif first is None:
            first = pts
        elif previous is not None:
            step = pts - previous
            shortest = step if shortest is None else min(shortest, step)
            longest = step if longest is None else max(longest, step)
            # 允许时间基量化产生的相邻整数间隔，例如 30 fps 的 33/34 毫秒。
            if step <= 0 or (expected is not None and abs(step - expected) >= 1):
                report["bad_intervals"] += 1
                if len(report["examples"]) < 10:
                    report["examples"].append({"frame": report["frames"],
                                               "ms": round(float(step * tick * 1000), 4)})
            if step > 0:
                last_step = step
        previous = pts

    if shortest is not None:
        report["min_ms"] = round(float(shortest * tick * 1000), 4)
        report["max_ms"] = round(float(longest * tick * 1000), 4)
    if not report["frames"]:
        issues.append("未读到视频帧")
    if report["missing_pts"]:
        issues.append(f"缺失显示时间戳 {report['missing_pts']} 帧")
    if report["bad_intervals"]:
        issues.append(f"显示时间间隔异常 {report['bad_intervals']} 处")

    if first is None or previous is None:
        return
    if not tail or tail < 0:
        report["last_duration_estimated"] = True
        tail = last_step
        if tail is None:
            try:
                tail = 1 / positive(video.get("avg_frame_rate", "0")) / tick
            except argparse.ArgumentTypeError:
                issues.append("无法确定末帧时长")
                return
    duration = (previous - first + tail) * tick
    report["seconds"] = round(float(duration), 6)
    if args.seconds and abs(duration - args.seconds) > max(tick, Fraction(1, 1000000)):
        issues.append(f"视频时长 {report['seconds']} 秒，预期 {float(args.seconds)} 秒")


def check(args):
    path = Path(args.movie).expanduser().resolve()
    if not path.is_file():
        raise ValueError("请输入可读取的本地普通文件")
    movie = str(path)
    video, audio = probe_streams(movie)
    issues = []
    report = dict(file=movie, video=video, audio=audio, frames=0, seconds=None,
                  last_duration_estimated=False, min_ms=None, max_ms=None, missing_pts=0,
                  bad_intervals=0, examples=[], decode_ok=False, issues=issues, review=REVIEW)
    if args.require_audio and not audio:
        issues.append("缺少音轨")
    if video is None:
        issues.append("缺少非封面视频轨")
        return report
    actual = (video.get("width"), video.get("height"))
    if args.size and args.size != actual:
        issues.append(f"画幅 {actual[0]}x{actual[1]}，预期 {args.size[0]}x{args.size[1]}")
    measure(report, args)

    # 第二次独立解码，不依赖 ffprobe 的帧数或容器时长。
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file",
           "-i", movie, "-map", f"0:{video['index']}", "-map", "0:a?", "-f", "null", "-"]
    result = subprocess.run(cmd, capture_output=True)
    report["decode_ok"] = result.returncode == 0
    if not report["decode_ok"]:
        issues.append("完整解码失败 " + result.stderr.decode(errors="replace").strip()[:800])
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("movie", help="本地影片路径")
    parser.add_argument("--fps", type=positive, help="指定后检查固定帧率，例如 30 或 30000/1001")
    parser.add_argument("--seconds", type=positive, help="预期视频轨时长（秒）")
    parser.add_argument("--size", type=dimensions, help="预期视频编码尺寸，例如 1920x1080")
    parser.add_argument("--require-audio", action="store_true", help="必须有音轨")
    args = parser.parse_args()
    try:
        report = check(args)
    except (OSError, ValueError, KeyError, argparse.ArgumentTypeError) as error:
        print(f"复核失败 {error}", file=sys.stderr)
        return 2
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if report["issues"] else 0


if __name__ == "__main__":
    sys.exit(main())
