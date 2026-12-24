"""Only the local, authenticated POST can enable Video Read for this job."""
import math

import ll_av_gate as av
import ll_director_project
import ll_review_input as ri
from threading import RLock
BUDGET_LOCK=RLock()
vr = av.reader
import production_policy as policy
from film_process import check_stop


def inspect(job,path,folder,**kwargs):
    with policy.audit_clock(job):
        return _inspect(job,path,folder,**kwargs)

def _inspect(job, path, folder, *, stage, cuts=None, seconds=None, project=None, consent=False):
    check_stop(job)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if folder.resolve() != folder or path.is_symlink() or not path.is_file():
        raise RuntimeError("Video Read 来源或记录目录无效，已停止制作。")
    digest = policy.digest(path)
    try:
        if consent is not True:
            raise ValueError("本次授权不可用。")
        def before():
            with BUDGET_LOCK:policy.audit_before(job)
        def after(usage):
            with BUDGET_LOCK:policy.audit_after(job,usage)
        if stage=='final':
            report=ri.final(path,folder,project,consent=consent,check=lambda:check_stop(job),
                            before_window=before,after_window=after)
        else:
            report = vr.inspect_video(path, folder, stage=stage, enabled=True,
                                      check=lambda: check_stop(job), cuts=cuts, seconds=seconds,
                                      before_window=before,after_window=after)
    except ValueError as exc:
        check_stop(job)
        raise RuntimeError("Video Read 未完成，本版暂不交付。"+str(exc)[:160]) from exc
    check_stop(job)
    if policy.digest(path) != digest or report.get("sha256") != digest:
        raise RuntimeError("Video Read 检查期间视频已变更，请重新制作。")
    valid = ("observed",) if stage == "source" else ("passed", "rejected")
    if stage=="final" and report.get("status")=="rejected":
        # Only a current six-part verdict can reach repair. A missing receipt must never trigger a retry.
        report["hasAudio"]=av.probe(path)[1]
    windows = report.get("windows")
    issues = report.get("issues")
    if (report.get("status") not in valid or type(windows) is not int or windows < (0 if report.get('status')=='rejected' else 1)
            or not isinstance(issues, list)
            or stage == "final" and (report.get("hasAudio") is not True
                                     or bool(issues) != (report["status"] == "rejected"))):
        raise RuntimeError("缺少有效的 Video Read 声画回执，本版暂不交付。")
    if stage=="source":
        try:
            av.accept(path,folder,report,stage=stage,seconds=seconds,cuts=cuts,allow_silent=stage=="source")
        except ValueError as exc:
            raise RuntimeError("真实视听证据不足，本版暂不交付。"+str(exc)[:160]) from exc
    return dict(status=report["status"], summary=str(report["summary"])[:500],
                windows=windows, issues=issues, sha256=digest)


def source(job, path, shot, seconds, status):
    log = status.setdefault("videoReadSources", [])
    result = inspect(job, path, job/"VideoRead"/f"source-{len(log)+1}",
                     stage="source", seconds=seconds, consent=status.get("videoRead"))
    # The original sound is discarded by footage_command (-an), but still checked.
    usable = not any(x["kind"] not in {"sound", "rumble"} for x in result["issues"])
    log.append(dict(shot=shot, usable=usable, **result))
    return usable


def final(job, target, d, status, stage):
    n = status.get("round", 1)
    status.pop("videoReadResult", None)
    stage("review", f"第 {n} 轮 · Video Read 复核成片画面和音轨", 95)
    cuts = [s["startFrame"]/d["fps"] for s in d["shots"][1:]]
    if status.get("videoRead") is not True:raise RuntimeError("需要本次授权。")
    project=ll_director_project.project(job,d,status,cuts)
    report = inspect(job, target, job/"VideoRead"/f"final-{n}", stage="final", cuts=cuts,
                     project=project,consent=status.get("videoRead"))
    status["videoReadResult"] = dict(round=n, **report)
    if report["status"] == "passed":
        return
    if not status.get("closedLoop"):
        try:
            vr.require(report)
        except ValueError as exc:
            raise RuntimeError("Video Read 未通过，本版暂不交付。"+str(exc)[:180]) from exc
        raise RuntimeError("Video Read 未通过，本版暂不交付。")
    # Only repair defects the existing scene and sound editors can actually change.
    kinds = {"action":"motion", "rhythm":"motion", "transition":"motion",
             "framing":"camera", "sound":"sfx", "rumble":"sfx"}
    repairs = []
    for issue in report["issues"]:
        a, b = issue["start"], issue["end"]
        kind = kinds.get(issue["kind"])
        if (not kind or not all(type(t) in (int,float) and math.isfinite(t) for t in (a,b))
                or not 0 <= a <= b <= d["duration"] or a >= d["duration"]):
            raise RuntimeError("Video Read 发现无法安全自动返修的问题，已停止交付。"+str(issue["reason"])[:140])
        shot = next(s["number"] for s in d["shots"] if a < s["endFrame"]/d["fps"])
        repairs.append(dict(shot=shot,kind=kind,
                            reason=f"Video Read {a:.3f}–{b:.3f} 秒　"+str(issue["reason"])[:280]))
    status["videoReadResult"]["repairs"] = repairs


def matching(job, status):
    """Check the stored receipt on every release, including HTTP range requests."""
    import json
    try:
        if status.get("videoRead") is not True:
            return False
        result = status.get("videoReadResult") or {}
        n = status.get("round", 1)
        if type(n) is not int or n < 1 or result.get("round") != n or result.get("status") != "passed":
            return False
        d = json.loads((job/"brief.json").read_text())["direction"]
        cuts = [s["startFrame"]/d["fps"] for s in d["shots"][1:]]
        folder = job/"VideoRead"/f"final-{n}"
        target = job/status["file"]
        if folder.resolve() != folder or target.parent != job or target.resolve() != target:
            return False
        current = json.loads((folder/"视频理解.json").read_text())
        if current.get("hasAudio") is not True or result.get("sha256") != current.get("sha256"):
            return False
        return av.verified(target,folder,cuts=cuts)
    except (OSError,ValueError,KeyError,TypeError,IndexError,AttributeError,ArithmeticError):
        return False
