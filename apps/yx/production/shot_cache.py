"""单任务镜头缓存。只拼接逐帧输入与校验值均匹配的无声片段。"""
import hashlib
import json
import os
from pathlib import Path
import subprocess as sp
from concurrent.futures import ThreadPoolExecutor
from tempfile import TemporaryFile
from film_plan import save

FF=["ffmpeg","-nostdin","-loglevel","error","-y"]
CACHE=Path("shot-cache")


def digest(path):
    with path.open("rb") as fp:
        return hashlib.file_digest(fp,"sha256").hexdigest()


def key(data):
    return hashlib.sha256(json.dumps(data,sort_keys=True,allow_nan=False).encode()).hexdigest()


def valid(path,identity):
    if not path.is_file() or path.is_symlink():return False
    try:
        meta=json.loads(path.with_suffix(".json").read_text())
        return meta["key"]==identity and meta["sha"]==digest(path)
    except (OSError,ValueError,TypeError,KeyError):
        return False


def commit(path,tmp,identity,frames):
    # 实际解码计数。未完成的片段不能进入缓存。
    count=sp.check_output(["ffprobe","-v","error","-count_frames","-select_streams","v:0",
        "-show_entries","stream=nb_read_frames","-of","csv=p=0",tmp],timeout=90)
    if int(count)!=frames:raise RuntimeError("镜头帧数不足，请核对素材长度")
    tmp.replace(path)
    save(path.with_suffix(".json"),dict(key=identity,sha=digest(path),frames=frames))


def caption_key(p,s):
    final=s["kind"]=="final"
    text="" if final and p.get("concept") else s.get("headline","")
    if not final and not text:return None
    return [p.get("concept"),text,s["kind"],s["bg"],final and any(x.get("footage") for x in p.get("shots",[])),
            [p[k] for k in ("product","brand","tagline")] if final else None]


def packet(render,model,s,c,t,f):
    u=(f-c["startFrame"])/max(1,c["endFrame"]-1-c["startFrame"])
    parts=render.pose(model,s,c,t,f)
    yaw,pitch,width,focus=render.camera_view(s,u)
    return render.describe(parts,[yaw,pitch,0,*focus,width,0,s["bg"][1:],
        render.mix(*s["light"],render.ease(u)),s["exposure"],*s["framing"]["shift"]])


def encode(dest,reader,w,h,fps,frames,overlay=None):
    cmd=[*FF,"-f","rawvideo","-pix_fmt","rgb24","-s",f"{w}x{h}","-r",str(fps),"-i","pipe:0",
         "-an","-c:v","libx264","-threads","2","-preset","veryfast","-crf","13","-pix_fmt","yuv420p",
         "-vf","scale=out_color_matrix=bt709","-colorspace","bt709","-color_trc","bt709",
         "-color_primaries","bt709","-bf","0","-video_track_timescale",str(fps*1000),dest]
    with sp.Popen(cmd,stdin=sp.PIPE) as enc:
        try:
            for j in range(frames):
                raw=reader.read(3*w*h)
                if len(raw)!=3*w*h:raise RuntimeError("镜头读取中断")
                enc.stdin.write(overlay(raw,j/max(1,frames-1)) if overlay else raw)
            enc.stdin.close()
            if enc.wait(timeout=90):raise RuntimeError("镜头编码失败")
        finally:
            if enc.poll() is None:enc.terminate()


def render_cut(render,p,t,w,h,tex):
    CACHE.mkdir(exist_ok=True)
    fps=t["fps"]
    version=[digest(Path(render.__file__)),digest(Path(__file__)),digest(Path("engine")),
             digest(Path("print.ppm")) if tex else None,w,h,fps]
    def shot(i):
        c,s=t["shots"][i],p["shots"][i]
        frames=c["endFrame"]-c["startFrame"]
        base=CACHE/f"base-{i}.mp4"
        tmp=CACHE/f"pending-{i}.mp4"
        asset=s.get("footage")
        direct=key([version,p["source"],c["number"],c["startFrame"],c["endFrame"],t["frames"],
                    {k:v for k,v in s.items() if k not in ("headline","energy","note","motion","syncFrame")}])
        index=CACHE/f"input-{i}.json"
        try:prior=json.loads(index.read_text())
        except (OSError,ValueError):prior={}
        cmd=None
        with TemporaryFile(dir=CACHE) as stream:
            if asset:
                from production_policy import footage_command
                cmd=footage_command(Path.cwd(),asset,w,h,fps,frames)
                geometry=key([version,asset,frames])
            elif isinstance(prior,dict) and prior.get("direct")==direct and valid(base,prior.get("geometry")):
                geometry=prior["geometry"]
            else:
                # 场景源码跨镜共用。源码改变后比较每镜送往光栅器的全部指令。
                model=render.Model(p["source"])
                sha=hashlib.sha256(key(version).encode())
                for f in range(c["startFrame"],c["endFrame"]):
                    data=packet(render,model,s,c,t,f)
                    stream.write(data)
                    sha.update(data)
                geometry=sha.hexdigest()
                stream.seek(0)
                cmd=[str(Path.cwd()/"engine"),str(w),str(h),str(frames)]+(["print.ppm"] if tex else [])
            reuse=valid(base,geometry)
            if not reuse:
                if cmd is None:raise RuntimeError("使用前底片校验发生变化")
                with sp.Popen(cmd,stdin=stream,stdout=sp.PIPE) as reader:
                    try:
                        encode(tmp,reader.stdout,w,h,fps,frames)
                        if reader.wait(timeout=30):raise RuntimeError("镜头底片生成失败")
                    finally:
                        if reader.poll() is None:reader.terminate()
                commit(base,tmp,geometry,frames)
            save(index,dict(direct=direct,geometry=geometry))
        title=caption_key(p,s)
        output=base
        overlay=False
        if title:
            output=CACHE/f"text-{i}.mp4"
            identity=key([geometry,title,digest(base)])
            if not valid(output,identity):
                overlay=True
                layers=None
                def apply(raw,u):
                    nonlocal layers
                    if layers is None:layers=render.layers_for(p,s,raw,w,h)
                    return render.composite(raw,(w,h),layers,u)
                with sp.Popen([*FF,"-i",base,"-pix_fmt","rgb24","-f","rawvideo","pipe:1"],stdout=sp.PIPE) as reader:
                    try:
                        encode(tmp,reader.stdout,w,h,fps,frames,apply)
                        if reader.wait(timeout=30):raise RuntimeError("底片解码失败")
                    finally:
                        if reader.poll() is None:reader.terminate()
                commit(output,tmp,identity,frames)
        return dict(shot=i+1,frames=frames,baseReused=reuse,subtitleRendered=overlay,
                    path=output.name,source="实拍" if asset else "三维",sha=digest(output))
    workers=2 if (os.cpu_count() or 1)>=6 else 1
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results=[]
        for row in pool.map(shot,range(len(t["shots"]))):
            results.append(row)
            print(t["shots"][row["shot"]-1]["endFrame"],flush=True)
    listing=CACHE/"join.txt"
    listing.write_text("".join(f"file {r['path']}\nduration {r['frames']/fps:.9f}\n" for r in results))
    sp.run([*FF,"-f","concat","-safe","1","-i",listing,"-i","mix.wav","-map","0:v:0","-map","1:a:0",
            "-c:v","copy","-c:a","aac","-ar","48000","-b:a","256k","-movflags","+faststart","render.mp4"],
           check=True,timeout=120)
    save(Path("镜头复用.json"),dict(shots=results,workers=workers))

