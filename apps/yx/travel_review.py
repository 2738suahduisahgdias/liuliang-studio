"""One-shot travel export review. No client paths, network URLs or reusable approvals."""
import hashlib
import json
import re
import secrets
import tempfile
import threading
from pathlib import Path

ROOT = "/liuliang/films"
REVIEW = ROOT + "/travel-check"
TOKEN = secrets.token_urlsafe(32)
LOCK = threading.Lock()
CUTS = {"pairs":[.56,1.83,2.40,3.24,4.63,4.95,5.36,6.48,6.97,7.40,8.23,8.35],
        "coast":[1.06,2.9,3.31,4.03,4.61,6.05,6.86,7,7.24,8.8]}

def handle(h, port, root, token):
    """The private service also checks the authenticated local session before entry."""
    def reply(code, **obj):
        raw = json.dumps(obj, ensure_ascii=False).encode()
        h.send_response(code)
        h.send_header("Content-Type", "application/json; charset=utf-8")
        h.send_header("Cache-Control", "no-store")
        h.send_header("Content-Length", str(len(raw)))
        h.send_header("Cross-Origin-Resource-Policy", "same-origin")
        h.end_headers()
        h.wfile.write(raw)

    host = h.headers.get("Host")
    hs = h.headers
    if (h.command != "POST" or h.client_address[0] != "127.0.0.1"
            or host not in (f"127.0.0.1:{port}", f"localhost:{port}")
            or hs.get_all("Host") != [host] or hs.get_all("Origin") != ["http://"+host]
            or hs.get_all("Sec-Fetch-Site") != ["same-origin"]
            or not token or hs.get_all("X-CSRF-Token") != [token]
            or hs.get_all("X-LL-Video-Read") != ["travel-proxies-v1"]
            or any(x in hs for x in ("Forwarded","X-Forwarded-For","X-Forwarded-Host","X-Real-IP"))):
        return reply(403, error="请在本机为这次导出单独授权。未授权只可预览。")
    length = hs.get("Content-Length", "")
    mode = hs.get("X-LL-Travel")
    if (mode not in (*CUTS, "source") or hs.get_all("X-LL-Travel") != [mode]
            or "Transfer-Encoding" in hs or hs.get_all("Content-Length") != [length]
            or not re.fullmatch(r"\d{1,10}", length)
            or not 8 < int(length) <= (1024**3 if mode=="source" else 128*1024**2)
            or hs.get_content_type() not in ("video/mp4","video/webm","video/quicktime")):
        return reply(400, error="请检查视频类型和大小。单条原片不超过 1 GB，组合不超过 128 MB。")
    if not LOCK.acquire(blocking=False):
        return reply(409,error="另一条旅行素材正在核验，请稍后重试。")
    try:
        import ll_av_gate as av
        stage = "source" if mode == "source" else "final"
        audit = Path(root).resolve() / "travel-review" / secrets.token_hex(12)
        audit.mkdir(mode=0o700, parents=True, exist_ok=False)
        with tempfile.TemporaryDirectory(prefix="ll-travel-") as folder:
            path = Path(folder).resolve() / ("clip.webm" if hs.get_content_type()=="video/webm" else "clip.mp4")
            remaining = int(length)
            digest = hashlib.sha256()
            with path.open("xb") as out:
                while remaining:
                    chunk = h.rfile.read(min(remaining, 256*1024))
                    if not chunk:
                        raise ValueError("视频传输中断。")
                    digest.update(chunk)
                    out.write(chunk)
                    remaining -= len(chunk)
            report = av.run(path, audit, stage=stage, consent=True, cuts=CUTS.get(mode),
                            seconds=3.2 if stage=="source" else None, allow_silent=stage=="source")
            if stage=="source":
                if any(x.get("kind") in ("framing","person","action") for x in report.get("issues",[])):
                    raise ValueError("候选镜头的构图、人物或动作未通过，请重新选片。")
            elif report.get("hasAudio") is not True or report.get("status") != "passed":
                raise ValueError("未通过成片画面和声音复核，请重新选片。")
            if report.get("sha256")!=digest.hexdigest() or not av.verified(path,audit,stage=stage,seconds=3.2 if stage=="source" else None,cuts=CUTS.get(mode)):
                raise ValueError("核验结果与视频不一致。")
            return reply(200, ok=True, stage=stage, sha256=digest.hexdigest())
    except ValueError as exc:
        msg = str(exc)[:188]
        return reply(422,error=msg if not re.search(r"/|\\",msg) else "视频或声音证据不完整，未开放下载。")
    except Exception:
        return reply(503,error="视听核验暂不可用，未开放下载。请检查 FFmpeg、登录及审核工具。")
    finally:
        LOCK.release()
