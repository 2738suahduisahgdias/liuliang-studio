"""按单一时间线制作一个新版本，先检验，再向播放器开放导出。"""
import json
import production_policy as policy
from commercial_job import render_job,talk_job
from film_plan import route, AD, TALK
import os
import select
import subprocess
import sys
import time
from pathlib import Path

from film_plan import HERE, FILM, REVIEW, PYTHON, direct, save, validate, SIZES
from film_process import run_tool, owned_process, Cancelled, check_stop


def produce(job, *, ad_renderer=None):
    """本地专门建模工程可提供逐镜渲染函数。网页提交始终沿用默认渲染器。"""
    status = json.loads((job/"status.json").read_text())
    brief = json.loads((job/"brief.json").read_text())
    station = validate(brief)
    d = brief["direction"]
    target = job/status["file"]
    frames = d["shots"][-1]["endFrame"]
    env = dict(os.environ, NODE_ENV="production", REVIEW_PYTHON=str(PYTHON),
               PATH=os.environ.get("PATH",""))

    def stage(step, text, percent, state="running"):
        budget=policy.limits(job)
        if budget:
            if budget.get("audit"):
                a=budget["audit"]
                status.update(auditCalls=a["calls"],auditSeconds=round(a["elapsed"]),auditTokens=a["tokens"])
            status.update(modelCalls=budget["calls"],modelTokens=budget["tokens"],maxCalls=budget["maxCalls"],
                          maxRounds=budget["rounds"],totalShots=len(d["shots"]),switches=sum(
                          row["action"]=="改拍" for row in budget["events"]))
        status.update(stage=step, message=text, percent=percent, state=state, updated=time.time())
        save(job/"status.json", status)

    def run(cmd, timeout, out):
        with (job/out).open("w") as fp:
            run_tool(cmd, check=True, env=env, cwd=job, timeout=timeout, stdout=fp,
                           stdin=subprocess.DEVNULL)

    try:
        skill=route(d["genre"])
        if status.get("generator") and d["genre"]=="产品演示" and d.get("oneClick"):
            skill=AD
        if skill==TALK:
            return talk_job(job,brief,stage)
        making=status.get("productionOnly",not (status.get("auditOptIn") or status.get("recheckOf")))
        status["productionOnly"]=making
        if not making and status.get("videoRead") is not True:
            status.update(approved=False,draft=True)
            raise RuntimeError("未授权本次视听核验，仅保留未审分镜草稿。")
        screen=None
        if making:
            from source_design import select as choose_source
            def screen(path,shot,seconds):
                stage("direct",f"第 {shot} 镜 · 素材动作、构图与原声设计",3)
                row=d["shots"][shot-1]
                return choose_source(job,path,shot,seconds,status,
                    " ".join(str(row.get(k,"")) for k in ("title","action","line","camera","sound")),lambda:check_stop(job))
            screen.semantic=status.get("videoRead") is True
        elif status.get("videoRead") is True:
            import director_video_read
            def screen(path,shot,seconds):
                stage("direct",f"Video Read 检查第 {shot} 镜候选素材的画面和音轨",3)
                return director_video_read.source(job,path,shot,seconds,status)
        loop=skill==AD and status.get("generator") and not ad_renderer
        original=False
        if loop:
            if not making:import auto_release
            status.update(closedLoop=not making,round=1,history=[],approved=False)
            original=bool(status.get("recheckOf"))
            if d.get("oneClick") or status.get("oneClick"):
                budget=policy.start(job,brief,extra_review=status.get("auditOptIn") is True)
                status.update(budgetMode=budget["mode"],budgetSeconds=budget["seconds"])
                if not original:
                    policy.plan(job,brief,screen=screen)
                    status.update(footageShots=len(budget["events"][0]["footage"]),productionRoute=budget["route"])
                    stage("direct",f"{budget['mode']} · 已匹配 {len(budget['events'][0]['footage'])} 个授权实拍镜头，其余采用{budget['route']}",3)
        if skill==AD:
            if original:
                stage("direct","读取原始需求与原版成片，独立复审",5)
                auto_release.import_cut(job,brief,status)
                if screen:
                    p=json.loads((job/"program.json").read_text())
                    for shot,scene in zip(d["shots"],p["shots"],strict=True):
                        if scene.get("footage"):
                            # First pass must remain byte-identical to the original export.
                            if not screen(job/scene["footage"]["file"],shot["number"],
                                          (shot["endFrame"]-shot["startFrame"])/d["fps"]):
                                raise RuntimeError("原版引用素材存在未解决的视听问题，已暂停返修。")
            elif loop:
                from auto_job import generate
                generate(job,brief,status,env,run,stage)
            else:
                (ad_renderer or render_job)(job,brief,status,env,run,stage)
        else:
            stage("direct", "刘量电影制作 · AI 调度镜头与声画", 5)
            direct(job, brief, station)
            stage("sound", "按动作落点合成音乐与拟音", 18)
            run([PYTHON, "-I", "-B", HERE/"soundtrack.py", "brief.json", "cues.json", "sound.wav"],
                240, "声音记录.json")
            stage("render", "合成画面与声音", 25)
            with owned_process(job, ["node", HERE/"render.mjs"], env=env, text=True,
                               stdout=subprocess.PIPE, stdin=subprocess.DEVNULL) as encoder:
                from progress_pipe import progress
                next_line=progress(encoder.stdout)
                last = time.monotonic()
                while True:
                    check_stop(job)
                    line=next_line()
                    if line is None:
                        if time.monotonic()-last > 180:
                            raise RuntimeError("画面合成连续三分钟没有进度，已停止本次制作。")
                        continue
                    if not line:
                        break
                    if line.strip().isdigit():
                        last = time.monotonic()
                        n = int(line)
                        stage("render", f"逐帧合成 · {n} / {frames} 帧", 25 + int(62*n/frames))
                if encoder.wait(timeout=60) != 0:
                    raise RuntimeError("画面合成失败，请检查本机渲染环境和剩余空间。")
        while True:
            check_stop(job)
            if not original:
                from effect_pass import render_effects
                render_effects(job,brief,status,run,stage)
                stage("sfx", "逐帧分析画面，匹配动作并混入音效", 88)
                run([PYTHON, "-I", "-B", HERE/"sfx_mix.py"], 420, "自动音效.json")
                status["sfx"] = json.loads((job/"自动音效.json").read_text())
            if making:
                check_stop(job)
                draft=job/"草稿"/target.name
                draft.parent.mkdir(exist_ok=True)
                (job/"render.mp4").rename(draft)
                status.update(productionOnly=True,approved=False,draft=True,draftFile=str(draft.relative_to(job)))
                stage("done","横版制作完成 · 草稿" if brief["ratio"]=="16:9" else "制作完成 · 草稿",100,"done")
                return
            if status.get("generator"):
                from auto_job import verify
                verify(job,status,run,stage,original=original)
            stage("check", "核验帧间隔、音轨与完整解码", 89)
            size = "%dx%d" % SIZES[brief["ratio"]]
            # 保留核验记录中的最终路径。服务只在通过检查后才开放媒体。
            (job/"render.mp4").rename(target)
            run([sys.executable, "-B", FILM/"scripts/check_cut.py", target,
                 "--fps", str(d["fps"]), "--seconds", str(d["duration"]), "--size", size, "--require-audio"],
                300, "技术核验.json")
            check = json.loads((job/"技术核验.json").read_text())
            if check["frames"] != frames or not check["decode_ok"] or check.get("issues"):
                raise RuntimeError("帧数或解码不符合执行单，请查看技术核验。")
            stage("review", "刘量审片 · 检查画面与声音", 94)
            run([sys.executable, REVIEW/"scripts/review.py", "scan", target, "--out", job/"qc"],
                600, "审片日志.txt")
            if screen:
                director_video_read.final(job,target,d,status,stage)
            if not loop:break
            original=False
            if auto_release.review(job,brief,status,run,stage):break
            auto_release.rebuild(job,brief,status,env,run,stage)
        check_stop(job)
        if screen:
            report=status.get("videoReadResult",{})
            if (report.get("status")!="passed" or report.get("round")!=status.get("round",1)
                    or report.get("sha256")!=policy.digest(target)):
                raise RuntimeError("Video Read 回执与当前版本不符，本版暂不交付。")
        message="广告已生成 · 自动初检完成" if skill==AD else "成片已生成 · 自动初检完成"
        if loop:
            if not status["approved"]:raise RuntimeError("未通过成片复审。")
            message=f"第 {status['round']} 轮成片复审通过 · 可以播放"
        if not director_video_read.matching(job,status):
            status["approved"]=False
            raise RuntimeError("本轮画面和声音核验记录不完整，不能交付。")
        status.update(approved=True,draft=False)
        stage("done",message,100,"done")
    except policy.BudgetStop as exc:
        status["approved"]=False
        stage(status["stage"],str(exc),status["percent"],"error")
    except Cancelled:
        if status.get("closedLoop"):status["approved"]=False
        stage(status["stage"], "已停止制作，原有成片和执行单已保留。", status["percent"], "cancelled")
    except Exception as exc:
        if status.get("closedLoop"):status["approved"]=False
        issue = {"direct":"AI 方案不完整或参数超出范围，请重试。",
                 "sound":"拟音或配乐失败，请检查声音合成环境。",
                 "render":"视频合成失败，请检查空间和编码器。",
                 "sfx":"声画匹配失败，请检查本机音效目录和制作日志。",
                 "check":"成片没有通过技术检查，请检查帧数和音轨。",
                 "finalreview":"未完成声画复审，本版暂不开放。",
                 "repair":"自动返修未完成，本版暂不开放。",
                 "review":"成片已导出，自动初检未完成。"}
        message = str(exc) if isinstance(exc, RuntimeError) else issue.get(status["stage"],"制作中断，请查看本次任务的制作日志。")
        if isinstance(exc, subprocess.TimeoutExpired):
            message = status["message"]+"超时，请稍后重试。"
        stage(status["stage"], message, status["percent"], "error")
        raise
    finally:
        policy.finish(job)


if __name__ == "__main__":
    produce(Path.cwd())
