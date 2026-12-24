#!/usr/bin/env python3
"""Join exact-frame product shots or check an existing master. Never alter the inputs."""
import argparse
import json
import os
import subprocess
import sys
from fractions import Fraction
from pathlib import Path


def check(value, msg):
    if not value:
        raise ValueError(msg)


def read(p):
    return json.loads(p.read_text(encoding="utf8"))


def write(p, obj):
    with p.open('x', encoding='utf8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2, allow_nan=False)


def run(*argv):
    return subprocess.run(argv, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, text=True).stdout


def probe(p):
    check(p.is_file(), f"文件不存在 {p}")
    return json.loads(run("ffprobe", "-v", "error", "-protocol_whitelist", "file", "-show_streams",
                          "-of", "json", p.resolve()))["streams"]


def video(p, t, frames):
    streams = probe(p)
    vids = [v for v in streams if v["codec_type"] == "video" and not v["disposition"].get("attached_pic")]
    check(len(vids) == 1, f"{p.name} 需要一条活动画面轨")
    v = vids[0]
    w, h = v["width"], v["height"]
    check(Fraction(w,h) == Fraction(t["ratio"].replace(":", "/")) and w % 2 == h % 2 == 0,
          f"{p.name} 的编码尺寸须为偶数并匹配 {t['ratio']}，请先按目标画幅重新构图")
    check(not any(s.get('rotation') for s in v.get('side_data_list', [])), f"{p.name} 需先烘焙旋转方向")
    check(v.get('sample_aspect_ratio') in (None, '1:1', 'N/A'), f"{p.name} 请先转换方形像素")
    check(Fraction(v["avg_frame_rate"]) == t["fps"], f"{p.name} 帧率不匹配 {t['fps']}")
    count = v.get("nb_frames")
    if not count or count == "N/A":
        count = run("ffprobe", "-v", "error", "-protocol_whitelist", "file", "-select_streams",
                    "V:0", "-count_frames", "-show_entries", "stream=nb_read_frames",
                    "-of", "csv=p=0", p.resolve()).strip()
    check(int(count) == frames, f"{p.name} 实际 {count} 帧，分镜要求 {frames} 帧")
    return f"{w}x{h}", [s for s in streams if s['codec_type']=='audio']


def validate_clock(t):
    end = 0
    check(isinstance(t["fps"], int) and t["fps"]>0 and t["shots"], "请传入有效时间线")
    for i, s in enumerate(t["shots"], 1):
        check(s["number"]==i and s["startFrame"]==end and s["endFrame"]>end and
              s["endFrame"]-end==s["frames"], f"第 {i} 镜时间线不连续")
        end = s["endFrame"]
    check(end==t["frames"], "总帧数与分镜不一致")


def check_length(stream,t):
    check(abs(float(stream.get("start_time",0))) < 1/t["fps"], "音轨起点与画面不一致")
    length=float(stream["duration"])
    check(abs(length-t["frames"]/t["fps"]) <= 1/t["fps"], f"声音长度 {length}s 与画面相差超过一帧")


def assembly(t, clips, audio, movie):
    fps=t["fps"]
    args=["ffmpeg","-nostdin","-v","error","-n","-xerror"]
    dims=None
    for s in t["shots"]:
        p=clips/f"{s['number']:02d}.mp4"
        size,tracks=video(p,t,s["frames"])
        check(not tracks, f"{p.name} 含声音。先把要保留的声音编入混音，另存无声镜头供合成")
        check(dims is None or size==dims,"各镜头需以同一分辨率输出")
        dims=size
        args.extend(["-protocol_whitelist","file","-i",p.resolve()])
    n=len(t["shots"])
    if audio:
        streams=probe(audio)
        check(len(streams)==1 and streams[0]["codec_type"]=="audio","配乐文件需只有一条声音轨")
        check_length(streams[0],t)
        args.extend(["-protocol_whitelist","file","-i",audio.resolve()])
    # Retime by frame number on a single clock. No frame duplication, scaling or auto-cropping.
    filters=[f"[{i}:V:0]format=yuv420p,setsar=1,setpts=N/({fps}*TB)[s{i}]" for i in range(n)]
    filters.append("".join(f"[s{i}]" for i in range(n))+f"concat=n={n}:v=1:a=0,settb=1/{fps},setpts=N[ad]")
    args.extend(["-filter_complex",";".join(filters),"-map","[ad]","-r",str(fps),"-fps_mode","cfr",
                 "-c:v","libx264","-threads","4","-preset","fast","-crf","15","-pix_fmt","yuv420p"])
    if audio:
        args.extend(["-map",f"{n}:a:0","-c:a","aac","-ar","48000","-b:a","256k"])
    run(*args,"-movflags","+faststart",movie)


def usage(t, log):
    report=[]
    claimed=set()
    for s in t["shots"]:
        key=str(s["number"])
        entries=log.get(key,{})
        refs={r["id"]:r for r in s["refs"]}
        check(isinstance(entries,dict) and set(entries)<=set(refs),f"镜 {key} 的采用记录包含未入选的编号")
        check(all(isinstance(v,str) and v.strip() for v in entries.values()),"请写清采用方法和落点")
        claimed.add(key)
        report.append({"number":s["number"],"title":s["title"],"applied":entries,
                       "unconfirmed":[r["id"] for r in s["refs"] if r["id"] not in entries]})
    check(set(log)<=claimed,"采用记录含不存在的镜头号")
    return report


def strip(movie, out, t):
    # Keep the frame before and after every cut as well as the middle of each shot.
    picks=sorted({n for s in t["shots"] for n in
                  [s["startFrame"],(s["startFrame"]+s["endFrame"]-1)//2,s["endFrame"]-1]})
    select="+".join(f"eq(n,{n})" for n in picks)
    grid=f"select='{select}',scale=432:-2,tile=3x{min(4,(len(picks)+2)//3)}:padding=3:margin=3"
    run("ffmpeg","-nostdin","-n","-v","error","-protocol_whitelist","file","-i",movie,
        "-map","0:V:0","-vf",grid,"-fps_mode","vfr","-q:v","2",out/"frames-%03d.jpg")
    write(out/"frames.json",picks)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--timeline",type=Path,required=True)
    inp=p.add_mutually_exclusive_group(required=True)
    inp.add_argument("--clips",type=Path,help="01.mp4, 02.mp4… 无声、同尺寸、同帧率的镜头")
    inp.add_argument("--master",type=Path,help="只核验已有成片，不重编码")
    audio=p.add_mutually_exclusive_group()
    audio.add_argument("--audio",type=Path,help="混音文件")
    audio.add_argument("--silent",action="store_true",help="明确要求无声")
    p.add_argument("--usage",type=Path,help="实用手法与落点记录")
    p.add_argument("--scan",action="store_true",help="另跑本机刘量审片初检")
    p.add_argument("--out",required=True,type=Path,help="新目录")
    p.add_argument("--draft-only",action="store_true",help="仅生成工作台内部未审稿，不能交付")
    a=p.parse_args()
    from pathlib import Path as _GuardPath
    _dst=_GuardPath(a.out).resolve()
    if '草稿' not in _dst.parts or '正式交付' in _dst.parts:
        raise ValueError('LL8_DRAFT_ONLY · 旧制作器仅可输出至草稿目录。正式制作请使用 ll_entry.py')
    check(not a.master or not a.audio,"已有成片不另换音轨")
    check(a.master or a.audio or a.silent,"有声片需提供 --audio")
    t=read(a.timeline)
    validate_clock(t)
    log=usage(t,read(a.usage) if a.usage else {})
    skills=Path(os.environ.get("CODEX_HOME") or Path.home()/".codex")/"skills"
    checker=skills/"liuliang-film/scripts/check_cut.py"
    review=skills/"liuliang-review/scripts/review.sh"
    if a.scan and not a.draft_only:check(checker.is_file(),"未找到刘量制作的 check_cut.py")
    check(not a.scan or review.is_file(),"未找到刘量审片的 review.sh")
    out=a.out.resolve()
    out.mkdir()
    movie=a.master.resolve() if a.master else out/"ad.mp4"
    if not a.master:
        assembly(t,a.clips,a.audio,movie)
    if not a.scan or a.draft_only:
        write(out/"usage.json",log)
        print("制作草稿",movie)
        return
    size,tracks=video(movie,t,t["frames"])
    check(bool(tracks)!=a.silent, "音轨与指定有声或无声状态不符")
    for track in tracks:
        check_length(track,t)
    cmd=[sys.executable,"-B",checker,movie,"--fps",str(t["fps"]),"--size",size,
         "--seconds",f"{t['frames']}/{t['fps']}"]
    if not a.silent:
        cmd.append("--require-audio")
    with (out/"check.json").open("x") as dest:
        subprocess.run(cmd,check=True,stdout=dest)
    qc=read(out/"check.json")
    check(qc["frames"]==t["frames"] and qc["decode_ok"] and not qc["issues"], "核验失败，请检查 check.json")
    write(out/"usage.json",log)
    if a.scan:
        strip(movie,out,t)
        run("bash",review,"scan",movie,"--out",out/"qc")
    if a.draft_only:
        print(movie, "未审草稿，等待工作台实际视听验收")
        return
    import sys as _sys
    from pathlib import Path as _Path
    _sys.path.insert(0,str(_Path(__file__).resolve().parent))
    from ll_av_gate import require_output
    require_output(movie,cuts=[x["startFrame"]/t["fps"] for x in t["shots"][1:]],allow_silent=a.silent)
    print(movie, size, t["frames"], "帧，视听和技术检查均已通过。")


if __name__=="__main__":
    try:
        main()
    except (OSError,ValueError,KeyError,TypeError,subprocess.CalledProcessError) as exc:
        sys.exit(f"合成或核验未完成。{exc}")

