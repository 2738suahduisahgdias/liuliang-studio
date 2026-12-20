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
            or hs.get_all("X-LL-Video-Read") != ["travel-six-v2"]
            or any(x in hs for x in ("Forwarded","X-Forwarded-For","X-Forwarded-Host","X-Real-IP"))):
        return reply(403, error="请在本机为这次导出单独授权。未授权只可预览。")
    length=hs.get("Content-Length","")
    mode=hs.get("X-LL-Travel")
    if (mode not in CUTS or hs.get_all("X-LL-Travel") != [mode]
            or "Transfer-Encoding" in hs or hs.get_all("Content-Length") != [length]
            or not re.fullmatch(r"\d{1,10}",length) or not 8<int(length)<=2*1024**3
            or hs.get_content_type()!='application/octet-stream'):
        return reply(400,error="请在新版工作台中提交本次完整工程和独立配乐。")
    if not LOCK.acquire(blocking=False):
        return reply(409,error="另一条旅行组合正在核验。")
    try:
        import ll_av_gate as av
        import ll_review_input as ri
        audit=Path(root).resolve()/'travel-review'/secrets.token_hex(12)
        audit.mkdir(mode=0o700,parents=True,exist_ok=False)
        with tempfile.TemporaryDirectory(prefix='ll-travel-') as temp:
            folder=Path(temp)
            path,media,meta=ri.unpack(h.rfile,int(length),folder)
            duration,sound=av.probe(path)
            ri.need(sound and abs(duration-10)<.15,'请重新导出完整十秒组合和音轨。')
            kinds,available=ri.audio_info(media[0])
            ri.need(kinds=={'audio'} and available>=duration-.11,'请提供至少十秒的独立音乐文件。')
            track=ri.stem(folder,'music',[(media[0],0,duration,0,1)],duration)
            slots=([0,1.04,1.91,1.25,4.4,0,0,6.96,7.02,7] if mode=='coast' else [0,.56,2.40,3.24,4.66,5.36,6.43,7.40])
            goal=('出海、入水、留影、日落，按航程检查连续动作和三幅竖拍。' if mode=='coast'
                  else '核对四组旅行镜头的动作承接、胶片过渡、气泡与分屏相纸的逐区运动。')
            clips=meta.get('clips')
            ri.need(type(clips) is list and 0<len(clips)<=len(slots),'缺少入选视频。')
            sources=[];used=set();lines=[]
            for row in clips:
                i=row.get('index');slot=row.get('slot')
                ri.need(type(i) is int and 0<i<len(media) and type(slot) is int and 0<=slot<len(slots)
                        and slot not in used,'镜头来源或时段不正确。')
                used.add(slot);start=slots[slot]
                seconds=min(3.2,av.probe(media[i])[0],duration-start)
                intent=f'第 {slot+1} 格在 {start:.2f} 秒进入，核对原片动作、主体是否完整和转场后画面。'
                lines.append(intent)
                sources.append(ri.source(media[i],0,seconds,start,intent))
            boxes=[ri.FULL,[0,0,.5,1],[.5,0,.5,1]]+[[i/3,0,1/3,1] for i in range(3)]
            project=ri.context('旅行',goal,goal+'\n'+'\n'.join(lines),sources,{'music':track},CUTS[mode],boxes)
            report=av.run(path,audit,consent=True,cuts=CUTS[mode],project=project)
            ri.need(report.get('status')=='passed' and av.verified(path,audit,cuts=CUTS[mode]),'视听证据不足。')
            return reply(200,ok=True,stage='final',sha256=report['sha256'])
    except ValueError as exc:
        msg = str(exc)[:188]+" 请另存独立重混版或调整选段后重新核验。"
        return reply(422,error=msg if not re.search(r"/|\\",msg) else "视频或声音证据不完整，未开放下载。")
    except Exception:
        return reply(503,error="视听核验暂不可用，未开放下载。请检查 FFmpeg、登录及审核工具。")
    finally:
        LOCK.release()
