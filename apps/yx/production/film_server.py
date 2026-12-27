"""仅对同源、已登录的本机导演台提供成片任务和受限媒体文件。"""
import base64
import contextlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import tempfile
from pathlib import Path
import time
from urllib.parse import unquote, urlsplit

from film_plan import HERE, OUTPUT, FILM, REVIEW, PYTHON, CODEX, save, validate, AD, TALK, route
from scene_writer import storyboard, product_skill
import product_job

ROOT = "/liuliang/films"
VIDEO_READ_HEADER = "X-LL-Video-Read"
VIDEO_READ_ACCEPT = "upload-six-v2"
RESEARCH_LOCK = threading.Lock()
PRODUCT_PICTURES = {}


def video_read_consent(h, port):
    """One POST only. Never inherit permission from a brief, model, saved film or URL."""
    consent = h.headers.get_all(VIDEO_READ_HEADER) or []
    budget = h.headers.get_all("X-LL-Review-Budget") or []
    if budget and (not consent or budget!=["audit-48-30"]):
        raise ValueError("请在本机明确选择本次审片额度。")
    if not consent:
        return False
    host = h.headers.get("Host")
    if (consent != [VIDEO_READ_ACCEPT] or h.command != "POST"
            or h.client_address[0] not in ("127.0.0.1", "::1")
            or host not in (f"127.0.0.1:{port}", f"localhost:{port}")
            or h.headers.get_all("Origin") != ["http://" + host]
            or h.headers.get("Sec-Fetch-Site") != "same-origin"
            or not h.headers.get("X-CSRF-Token")
            or any(x in h.headers for x in ("Forwarded", "X-Forwarded-For", "X-Forwarded-Host", "X-Real-IP"))):
        raise ValueError("请从本机页面为本次制作单独勾选 Video Read。")
    return True


def cache_pictures(result):
    with LOCK:
        product_job.remember(result)
        now=time.monotonic()
        for key,(_,expiry) in list(PRODUCT_PICTURES.items()):
            if expiry<=now:PRODUCT_PICTURES.pop(key)
        for pic in result["images"]:
            key=secrets.token_hex(24)
            PRODUCT_PICTURES[key]=(base64.b64decode(pic.pop("preview"), validate=True),now+3600)
            pic["preview"]=ROOT+"/picture/"+key
        while len(PRODUCT_PICTURES)>48:PRODUCT_PICTURES.pop(next(iter(PRODUCT_PICTURES)))
    return result

LOCK = threading.Lock()
ID = r"[0-9a-f]{24}"


def read(job):
    status = json.loads((job/"status.json").read_text())
    if status["state"] == "running":
        try:
            os.kill(int((job/"pid").read_text()), 0)
        except (ProcessLookupError, FileNotFoundError, ValueError):
            status.update(state="error", message="上次任务已中断，请重新制作。")
        if status["state"] == "running" and (job/"stop.requested").exists():
            status.update(cancelling=True, message="正在停止当前版本…")
    status["ready"] = ((job/status["file"]).is_file() and status["stage"] == "done"
                       and status["state"] == "done")
    if status.get("productionOnly"):
        status.update(ready=False,approved=False,draft=True,canRecheck=False,poster=False,previews=[])
        return status
    if status.get("skill") == TALK.name:
        # This route creates a JSON plan only. Never expose a video by relabelling it.
        status["ready"] = False
    else:
        status["canRecheck"] = (status["ready"] and status.get("generator") is True
                                and not status.get("hasCutout") and not status.get("hasLabel")
                                and (not status.get("closedLoop") or status.get("approved") is True))
        if status["ready"]:
            import director_video_read
            status["ready"] = director_video_read.matching(job,status)
        if not status["ready"]:
            status["approved"] = False
            if status["state"] == "done":
                status.update(draft=True, message="未审草稿 · 缺少当前版本的完整视听核验，不能下载或交付。")
                status.pop("videoReadResult",None)
    if status.get("closedLoop"):
        status["ready"] = status["ready"] and status["state"]=="done" and status["stage"]=="done" and status.get("approved") is True
    status["poster"] = status["ready"] and (job/"poster.jpg").is_file() and not (job/"poster.jpg").is_symlink()
    status["reviewed"] = (job/"qc/复核单.html").is_file()
    if status.get("generator"):
        status["hasReviewLog"]=(job/"自动复审.json").is_file()
        status["hasProgram"]=(job/"program.json").is_file()
        status["previews"]=[n for n in range(1,min(99,status.get("iteration",0))+1) if (job/f"preview-{n}.jpg").is_file()]
    return status


def history():
    jobs = []
    if OUTPUT.is_dir():
        for p in OUTPUT.iterdir():
            if re.fullmatch(ID, p.name) and not p.is_symlink() and (p/"status.json").is_file():
                with contextlib.suppress(ValueError, OSError, KeyError):
                    jobs.append(read(p))
    return sorted(jobs, key=lambda j: j["created"], reverse=True)


def cancel(job):
    with LOCK:
        if job.is_symlink() or not (job/"status.json").is_file():
            return None
        status = read(job)
        if status["state"] == "running":
            # 由本任务的工作进程收尾，HTTP 接口不接受也不终止任意 PID。
            (job/"stop.requested").touch(exist_ok=True)
        return read(job)


def label_data(raw):
    if not isinstance(raw,str) or len(raw)>5600000:
        raise ValueError("标签文件需小于 4 MB。")
    data=base64.b64decode(raw,validate=True)
    if len(data)>4194304 or not (data.startswith((b"\x89PNG\r\n\x1a\n",b"\xff\xd8")) or
                                 data.startswith(b"RIFF") and data[8:12]==b"WEBP"):
        raise ValueError("请上传 PNG、JPEG 或 WebP 平面正标。")
    return data


def board_input(data):
    """Allowlist textual fields before the director call. Pixels only go to the local reader."""
    clean={key:data[key] for key in ("prompt","genre","seconds","fps")}
    clean["ratio"]=data.get("ratio","16:9")
    if len(json.dumps(clean,ensure_ascii=False).encode())>16000:
        raise ValueError("请缩短创意文字。")
    if data.get("cutoutData") is not None:
        if clean["genre"] not in ("brand","auto"):
            raise ValueError("商品图仅用于产品广告。")
        image=label_data(data["cutoutData"])
        with tempfile.TemporaryDirectory(prefix="ll-photo-") as work:
            target=Path(work)/"product.png"
            target.write_bytes(image)
            env=dict(os.environ,PATH=os.environ.get("PATH",""))
            check=subprocess.run([PYTHON,"-I","-B",AD/"scripts/silhouette.py",target],capture_output=True,
                                 stdin=subprocess.DEVNULL,timeout=30,env=env,text=True)
            if check.returncode:
                raise ValueError("请检查商品 PNG。"+check.stderr.strip()[:62])
        clean.update(genre="brand",geometry=json.loads(check.stdout))
    if data.get("reelSkill") is not None:
        from reel_skill import selected
        selected(data["reelSkill"],clean["genre"])
        clean["reelSkill"]=data["reelSkill"]
    return clean


def recheck(ident, *, video_read=False,extra_review=False):
    source=OUTPUT/ident
    if (not re.fullmatch(ID,ident) or source.resolve()!=source
            or not all((source/f).is_file() and not (source/f).is_symlink()
                       for f in ("status.json","brief.json","program.json","成片.mp4"))):
        raise ValueError("未找到可复审的三维广告。")
    old=read(source)
    if (old["state"]!="done" or old.get("generator") is not True or not old.get("canRecheck")
            or old.get("hasCutout") or old.get("hasLabel") or old["id"]!=ident):
        raise ValueError("只能复审已完成的原创三维广告。")
    return start(json.loads((source/"brief.json").read_text()),source=ident,video_read=video_read,extra_review=extra_review)


def start(brief,*,source=None,video_read=False,extra_review=False):
    brief=dict(brief)
    brief.setdefault("ratio","16:9")
    production_only=not source
    raw=brief.pop("labelData",None)
    picture=brief.pop("cutoutData",None)
    if picture is not None and raw is not None:
        raise ValueError("商品图与正标只能选择一种。")
    if len(json.dumps(brief,ensure_ascii=False).encode())>300000:
        raise ValueError("分镜与参考过多，请精简后再试。")
    station = validate(brief)
    import ll_rules28
    ll_rules28.board(brief)
    d=brief["direction"]
    skill=route(d["genre"])
    data=None
    if not source and d.get("oneClick") is not None:
        with LOCK:
            data=product_job.configure(brief,raw is not None or picture is not None,product_skill().validate)
    if d.get("oneClick") and d["genre"]=="产品演示" and (d.get("productProfile") or {}).get("generator")=="scene-v1":
        skill=AD
    if (raw is not None or picture is not None) and skill!=AD:
        raise ValueError("仅品牌广告支持上传包装正标。")
    label=label_data(raw) if raw is not None else None
    cutout=label_data(picture) if picture is not None else None
    if cutout and not cutout.startswith(b"\x89PNG"):
        raise ValueError("完整商品需要透明 PNG。")
    if skill==AD and brief["direction"].get("productProfile") is not None:
        spec=product_skill()
        profile=spec.validate(brief["direction"]["productProfile"])
        if (not cutout or profile["mode"]=="custom") and not (profile["mode"]=="custom" and not brief["direction"]["productProfile"].get("revision")):
            spec.bind(profile,label=bool(label))
        if cutout or label or profile["mode"]!="assembly":
            brief["direction"]["productProfile"].pop("generator",None)
    brief["owner"]=route(d["genre"]).name
    if not (HERE/'produce.py').is_file():
        raise ValueError('本机尚未接入正式制作引擎。可继续编辑分镜或导出执行单，正式制作需配置 LL_DIRECTOR_ENGINE。')
    required=[CODEX,skill/"SKILL.md"]
    if skill!=TALK and not production_only:
        if video_read is not True:
            raise ValueError("请为本次制作授权核验画面和实际音轨。未授权时可保留分镜草稿。")
        required.extend((HERE/"director_video_read.py", HERE/"ll_av_gate.py", HERE/"ll_av_reader.py", HERE/"ll_av_six.py", HERE/"ll_review_input.py", HERE/"ll_director_project.py"))
    if skill!=TALK and not production_only:
        required.extend([PYTHON,FILM/"scripts/check_cut.py",REVIEW/"scripts/review.py"])
    if skill==FILM:
        required.extend([HERE/"render.mjs",HERE/"soundtrack.py"])
    generated=skill==AD and (brief["direction"].get("productProfile") or {}).get("generator")=="scene-v1"
    if source and (not generated or cutout or label or brief.get("clips")):
        raise ValueError("当前工程不支持自动返修。")
    if generated:
        required.extend([AD/"scripts/product_form.py",AD/"scripts/director.mjs"])
        required.extend(HERE/x for x in ("scene_lang.py","auto_job.py","auto_design.py","auto_render.py","auto3d.cpp",
            "auto_music.py","auto_listen.py","auto_check.py","sfx_match.py","sfx_mix.py",
            "auto_release.py","auto_probe.py","auto_soundcheck.py","production_policy.py","shot_cache.py"))
        for tool in ("node","clang++","ffmpeg","ffprobe"):
            if tool=='clang++' and os.getenv('LL_ZIG'):continue
            if not shutil.which(tool,path=os.environ.get("PATH","")):
                raise ValueError(f"本机缺少 {tool}，请先配置三维制作环境。")
    elif skill==AD:
        required.extend(AD/"scripts"/x for x in ("product_form.py","silhouette.py","assembly_plan.py","assembly.cpp","director.mjs","score.py","commercial.py","commercial.cpp","finish.py"))
    if skill==AD and not generated and brief["direction"].get("reelSkill"):
        from reel_materials import RENDERER
        required.extend([RENDERER,RENDERER.with_name("assembly.cpp"),RENDERER.with_name("score.py")])
    if not all(x.is_file() for x in required):
        raise ValueError(f"本机制作环境不完整，请检查 {skill.name} 的安装。")
    with LOCK:
        if any(j["state"] == "running" for j in history()):
            raise ValueError("已有成片正在制作，请查看进度。")
        job = OUTPUT/secrets.token_hex(12)
        job.mkdir(mode=0o700, parents=True)
        if data:product_job.store(job,data)
        name = "雨夜月台" if station else brief["title"][:80]
        d = brief["direction"]
        status = dict(id=job.name, productionOnly=production_only, title=name, skill=skill.name, hasLabel=bool(label), hasCutout=bool(cutout), file="雨夜月台.mp4" if station else "成片.mp4",
                      videoRead=video_read is True and skill!=TALK,
                      auditOptIn=bool(not production_only and extra_review is True and video_read is True and generated and d.get("oneClick")),
                      fps=d["fps"], seconds=d["duration"], ratio=brief["ratio"], created=time.time(),
                      state="running", stage="queued", percent=1, message="已接收导演执行单")
        if generated:
            status.update(generator=True,productMode="assembly",closedLoop=not production_only,approved=False,round=1,history=[])
            if d.get("oneClick"):status["oneClick"]=d["oneClick"]
            if d.get("oneClick")=="research":status["researched"]=True
            if source:status["recheckOf"]=source
        if label:
            (job/"label.image").write_bytes(label)
        if cutout:
            (job/"product.png").write_bytes(cutout)
        save(job/"brief.json", brief)
        save(job/"status.json", status)
        with (job/"制作日志.txt").open("w") as log:
            child = subprocess.Popen([sys.executable, "-B", HERE/"produce.py"], cwd=job, start_new_session=os.name!='nt',
                                     stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        (job/"pid").write_text(str(child.pid))
        threading.Thread(target=child.wait, daemon=True).start()
        return status


def send(h, status, obj):
    raw = json.dumps(obj, ensure_ascii=False).encode()
    h.send_response(status)
    h.send_header("Cache-Control", "no-store")
    h.send_header("Content-Type", "application/json; charset=utf-8")
    h.send_header("Content-Length", str(len(raw)))
    h.send_header("Cross-Origin-Resource-Policy", "same-origin")
    h.end_headers()
    h.wfile.write(raw)


def media(h, job, asset):
    if job.is_symlink() or not (job/"status.json").is_file():
        return send(h, 404, {"error":"没有这个版本。"})
    status = read(job)
    if asset == "":
        return send(h, 200, status)
    files = {"brief.json", "制作记录.json", "技术核验.json", "声音记录.json",
             "qc/初检.json", "qc/审片单.html", "qc/复核单.html"}
    if status.get("generator") is True:
        files.update({"program.json","自动复审.json"})
        if status.get("researched"):files.add("联网调研.json")
        files.update(f"preview-{n}.jpg" for n in status["previews"])
        files.update(f"proof-{n}.jpg" for n in range(1,min(status.get("round",0),99)+1))
    if status["ready"]:
        files.add(status["file"])
        if status["poster"]:
            files.add("poster.jpg")
        if status.get("project") is True:
            files.add("project.json")
    if status.get("skill")==TALK.name and status["state"]=="done":
        files.add("口播剪辑单.json")
    if asset=="draft.mp4" and status.get("productionOnly") and status["state"]=="done":
        if status["file"] in ("成片.mp4","雨夜月台.mp4"):
            asset="草稿/"+status["file"]
            files.add(asset)
    path = job/asset
    if asset not in files or not path.is_file() or path.resolve() != path:
        return send(h, 404, {"error":"文件尚未生成。"})
    size = path.stat().st_size
    lo, hi = 0, size - 1
    requested = h.headers.get("Range")
    if requested:
        parts = re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})", requested)
        if not parts or not any(parts.groups()):
            return send(h, 416, {"error":"无效区间"})
        left, right = parts.groups()
        lo = int(left) if left else max(0, size - int(right))
        if left and right:
            hi = min(hi, int(right))
        if lo > hi:
            return send(h, 416, {"error":"无效区间"})
    with path.open("rb") as src:
        h.send_response(206 if requested else 200)
        if requested:
            h.send_header("Content-Range", f"bytes {lo}-{hi}/{size}")
        mime = {".jpg":"image/jpeg", ".mp4":"video/mp4", ".html":"text/html; charset=utf-8", ".json":"application/json; charset=utf-8"}
        h.send_header("Content-Type", mime[path.suffix])
        h.send_header("Content-Length", str(hi-lo+1))
        h.send_header("Cache-Control", "private, no-store")
        h.send_header("Accept-Ranges", "bytes")
        h.send_header("X-Content-Type-Options", "nosniff")
        h.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if path.suffix == ".html":
            h.send_header("Content-Security-Policy", "default-src 'none'; media-src 'self'; script-src 'unsafe-inline'; "
                          "style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'")
        h.end_headers()
        src.seek(lo)
        remaining = hi-lo+1
        while remaining:
            data = src.read(min(remaining, 256*1024))
            if not data:
                break
            h.wfile.write(data)
            remaining -= len(data)


def handle(h, app, port):
    path = unquote(urlsplit(h.path).path)
    host, origin = h.headers.get("Host"), h.headers.get("Origin")
    write = h.command == "POST"
    if (host not in (f"127.0.0.1:{port}", f"localhost:{port}") or
            ((origin or write) and origin != f"http://{host}") or
            h.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin","none")):
        return send(h, 403, {"error":"仅接受本机同源请求。"})
    try:
        session = app.V2.authenticate(h, write=write)
        if path == ROOT+"/hy3d" or path.startswith(ROOT+"/hy3d/"):
            engine = Path(__file__).resolve().parents[3]/"skills/liuliang-3d-modeler/scripts/engine"
            if not (engine/"hy3d.py").is_file():
                return send(h, 503, {"error":"请在 Studio 的 skills 目录安装 AI 三维建模师。"})
            if str(engine) not in sys.path:
                sys.path.insert(0, str(engine))
            import hy3d
            return hy3d.handle(h, path, app.V2.csrf(session), send)
        if write and path == ROOT+"/travel-check":
            import travel_review
            return travel_review.handle(h, port, OUTPUT.parent/".av-travel", app.V2.csrf(session))
        picture=re.fullmatch(ROOT+r"/picture/([0-9a-f]{48})",path)
        if picture and not write:
            with LOCK:
                raw,expiry=PRODUCT_PICTURES.get(picture[1],(None,0))
            if expiry<=time.monotonic():return send(h,404,{"error":"图片预览已过期，请访问原图。"})
            h.send_response(200)
            h.send_header("Content-Type","image/jpeg")
            h.send_header("X-Content-Type-Options","nosniff")
            h.send_header("Cache-Control","private, no-store")
            h.send_header("Cross-Origin-Resource-Policy","same-origin")
            h.send_header("Content-Length",str(len(raw)))
            h.end_headers()
            h.wfile.write(raw)
            return
        if path == ROOT and not write:
            with LOCK:
                return send(h, 200, {"csrf":app.V2.csrf(session), "jobs":history()[:20], "videoReadVersion":2, "avRequired":False})
        stop = re.fullmatch(ROOT + "/("+ID+")/cancel", path)
        rerun = re.fullmatch(ROOT + "/("+ID+")/recheck", path)
        if write and (path in (ROOT, ROOT+"/storyboard",ROOT+"/research",ROOT+"/versions") or stop or rerun):
            sizes = h.headers.get_all("Content-Length") or []
            if (h.headers.get("Transfer-Encoding") or h.headers.get_content_type() != "application/json"
                    or len(sizes) != 1 or not re.fullmatch(r"\d{1,7}", sizes[0]) or not 0 < int(sizes[0]) <= (6000000 if not stop else 16000)):
                return send(h, 400, {"error":"请检查执行单长度及附件大小。"})
            body = h.rfile.read(int(sizes[0]))
            if path in (ROOT+"/research",ROOT+"/versions"):
                if len(body)>2048:return send(h,400,{"error":"仅需品牌、型号与拍摄规格。"})
                if not RESEARCH_LOCK.acquire(False):return send(h,409,{"error":"已有型号正在查询，请稍后再试。"})
                try:
                    import importlib.util
                    file=HERE.parent/"技能"/"liuliang-product-director"/"scripts"/"research.py"
                    spec=importlib.util.spec_from_file_location("product_research",file)
                    module=importlib.util.module_from_spec(spec)
                    spec.loader.exec_module(module)
                    params=json.loads(body)
                    if path==ROOT+"/versions":
                        result=module.versions(params["query"])
                        with LOCK:product_job.remember_versions(params["query"],result)
                    else:
                        result=cache_pictures(module.research(params))
                except subprocess.TimeoutExpired:
                    return send(h,503,{"error":"产品检索或图像分析超时。未生成替代方案。"})
                except RuntimeError as exc:
                    return send(h,503,{"error":str(exc)})
                finally:
                    RESEARCH_LOCK.release()
                return send(h,200,result)
            if path==ROOT+"/storyboard":
                try:
                    result=storyboard(board_input(json.loads(body)))
                except (RuntimeError,subprocess.TimeoutExpired) as exc:
                    msg="分镜生成超时，请稍后重试。" if isinstance(exc,subprocess.TimeoutExpired) else str(exc)
                    return send(h,503,{"error":msg})
                return send(h,200,result)
            if rerun:
                if json.loads(body)!={}:return send(h,400,{"error":"请直接选择原片，复审不接收外部修改。"})
                return send(h,202,recheck(rerun[1],video_read=video_read_consent(h,port),extra_review=h.headers.get("X-LL-Review-Budget")=="audit-48-30"))
            if stop:
                if json.loads(body) != {}:
                    return send(h, 400, {"error":"无效的停止请求。"})
                status = cancel(OUTPUT/stop[1])
                if not status:
                    return send(h, 404, {"error":"没有这个任务。"})
                return send(h, 200, status)
            return send(h, 202, start(json.loads(body),video_read=video_read_consent(h,port),extra_review=h.headers.get("X-LL-Review-Budget")=="audit-48-30"))
        match = re.fullmatch(ROOT + "/("+ID+")(?:/(.+))?", path)
        if match and not write:
            return media(h, OUTPUT/match[1], match[2] or "")
        return send(h, 404, {"error":"没有这个任务。"})
    except app.DomainError as e:
        return send(h, e.status, {"error":e.message})
    except (BrokenPipeError, ConnectionResetError):
        return
    except (KeyError, AttributeError, TypeError, UnicodeError, RecursionError, OverflowError, json.JSONDecodeError):
        return send(h, 400, {"error":"导演执行单不完整。"})
    except ValueError as e:
        return send(h, 400, {"error":str(e)[:100]})
    except OSError:
        return send(h, 500, {"error":"无法访问制作目录，请检查本机磁盘。"})
