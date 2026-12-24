"""导演台生成式产品广告。每个制作版本独立写程序和配乐，预演修改后才输出全片。"""
import select
import shutil
import production_policy as policy
import subprocess as sp
import time
from film_plan import HERE,AD,PYTHON,save
from commercial_job import read,editable,references
from film_process import owned_process,check_stop
from auto_design import write,prepare,inspect_code,fix_source,screen,revise,fit_titles

def render(job,t,env,stage):
    cmd=[PYTHON,"-I","-B",HERE/"auto_render.py","0"]
    with owned_process(job,cmd,env=env,stdin=sp.DEVNULL,stdout=sp.PIPE,text=True) as child:
        last=time.monotonic()
        while True:
            check_stop(job)
            if not select.select([child.stdout],[],[],.4)[0]:
                if time.monotonic()-last>200:raise RuntimeError("连续三分钟未收到渲染进度。")
                continue
            line=child.stdout.readline()
            if not line:break
            if line.strip().isdigit():
                last=time.monotonic()
                n=int(line)
                shot=next(x for x in t["shots"] if n<=x["endFrame"])
                stage("render",f"第{shot['number']}镜 · {shot['title']} · {n} / {t['frames']} 帧",24+int(56*n/t["frames"]))
        if child.wait(timeout=60):raise RuntimeError("逐帧合成失败，请查看本次制作日志。")

def preview(job,t,p,iteration,run):
    save(job/f"program-{iteration}.json",p)
    run([PYTHON,"-I","-B",HERE/"auto_render.py",str(iteration)],230,f"预演{iteration}.txt")
    data=read(job/f"camera-{iteration}.json")
    for s,fit in zip(p['shots'],data['framing'],strict=True):s['framing']=fit
    save(job/f"program-{iteration}.json",p)
    return data['metrics']

def unusable(metrics):
    return [row["shot"] for row in metrics if max(row["contrast"])<3 or min(row['clipped'])>.72]

def concept_preview(job,brief,status,run,stage,p,t,metrics,log,usage):
    """把同一份分镜、更新后的程序和新渲染一起交给下一版审片。"""
    from auto_release import apply_plan,digest,repair_plan
    repairs=[]
    seen=set()
    def report():save(job/"自动复审.json",log)
    cap=policy.limits(job).get("previews",12)
    for i in range(1,cap+1):
        check_stop(job)
        shotfile=job/f"preview-{i}.jpg"
        fingerprint=digest(shotfile)
        status.update(iteration=i)
        stage("preview",f"审看第 {i} 版画面，逐镜复核造型、动作和文案",min(20,12+i))
        if fingerprint in seen:
            log["退回原因"]="预演与被拦截版本相同，修改没有改变可见画面"
            report()
            raise RuntimeError(log["退回原因"])
        seen.add(fingerprint)
        prior={k:log['预演'][-1][k] for k in ('待核对','已执行')} if i>1 else {}
        for attempt in range(2):
            try:
                review,u=screen(job,brief,p,metrics,i,prior=prior)
                usage.append(u)
                break
            except (sp.TimeoutExpired,RuntimeError,ValueError):
                if attempt:raise
                stage("preview",f"重新获取第 {i} 版画面的审片意见",min(20,12+i))
        failed=unusable(metrics)
        issues=list(review["issues"])+[f"第{j}镜空白或严重过曝" for j in failed]
        blocked=bool(failed or review["blocking"])
        if blocked and not issues:issues.append(review["summary"])
        row=dict(版本=i,图=shotfile.name,SHA256=fingerprint,测量=metrics,意见=review["summary"],
                 待核对=issues,阻断=blocked,空白或过曝=failed,已执行=[],用量=u)
        log["预演"].append(row)
        status['reviewNote']=review['summary'][:300]
        report()
        # 连续两次无阻断时转入完整动作与声音核对，所有余项传给成片复审。
        if not blocked and (not issues or i==cap or (i>=2 and not log['预演'][-2]["阻断"])):
            return i,p,repairs
        if i==cap:raise RuntimeError(f"{cap}版预演后仍有关键问题，未导出。"+status["reviewNote"][:130])
        stage("revise",f"第 {i} 版发现 {len(issues)} 项，校验修改并重绘预演",min(21,13+i))
        record={"图":shotfile.name,"问题":[dict(kind=k,reason=s) for k,s in
                [("model",review["summary"]),("camera","逐项核对实际取景"),("title","核对卖点和字卡")]+
                [("motion",s) for s in issues]],"印刷异常数列":[]}
        error=None
        plan=review
        if policy.limits(job) and blocked and i>=2 and log["预演"][-2]["阻断"]:
            import re
            targets={int(x) for text in issues for x in re.findall(r"(?:第|镜)\s*(\d+)",text) if 1<=int(x)<=len(p["shots"])}
            targets.update(failed)
            targets.update(x["shot"] for k in ("edits","reshoot","poses") for x in review.get(k,[]) if 1<=x["shot"]<=len(p["shots"]))
            if not targets:policy.stop(job,'连续阻断且无法定位待修镜头')
            policy.switch(job,record,targets)
            # 不沿用已被多次拦截的微调方案。
            plan=None
        for attempt in range(3):
            check_stop(job)
            try:
                if attempt or plan is None:
                    plan,u=repair_plan(job,brief,p,record,error)
                    usage.append(u)
                fit_titles(job,brief,plan,usage)
                new,changes,_=apply_plan(p,t,plan,record)
                policy.enforce(p,new,record)
                parts=inspect_code(new,t,True,lambda:check_stop(job))
                updated=preview(job,t,new,i+1,run)
                if digest(job/f"preview-{i+1}.jpg") in seen:
                    raise ValueError("修改未改变抽帧，必须切实改变有问题的部件造型、动作或机位")
                if unusable(updated) and not failed:raise ValueError("修改后出现空镜或过曝")
                break
            except (ValueError,TypeError,SyntaxError,RecursionError,sp.CalledProcessError,sp.TimeoutExpired,RuntimeError) as exc:
                error=str(exc)[:380]
                row.setdefault("返修重试",[]).append(error)
                report()
                if attempt==2:
                    if not blocked:
                        log["退回原因"]="预演修订无效，剩余意见交由成片逐项复审"
                        return i,p,repairs
                    raise RuntimeError("预演修改未通过运行检查，未导出。"+error) from exc
        row["已执行"]=changes or ["已修改场景或镜头，待下一版复查"]
        row["返修方案"]={k:v for k,v in plan.items() if k not in ("summary","issues","blocking")}
        repairs.extend(row["已执行"])
        status.update(parts=parts,corrections=len(repairs)+len(log["代码修复"]))
        p,metrics=new,updated
        report()

def generate(job,brief,status,env,run,stage):
    d=brief['direction']
    profile=d['productProfile']
    if profile.get('mode')!='assembly' or status.get('hasLabel') or status.get('hasCutout'):
        raise RuntimeError("仅原创概念三维模型可以使用场景编程。")
    log=dict(说明="同一场景代码预演，逐镜抽取两帧审看。采用的代码按全片帧号重算，导出后核对声音和视频。",预演=[],代码修复=[],采用修改=[])
    def report():
        if not status.get("productionOnly"):save(job/'自动复审.json',log)
    stage('direct','读取产品构造和镜头调度',4)
    try:
        run([PYTHON,"-I","-B","-c","import sys;sys.path.insert(0,sys.argv[1]);import numpy,PIL.ImageFont,sfx_match",HERE],45,"制作环境.txt")
    except sp.CalledProcessError as exc:
        raise RuntimeError("请检查三维制作环境中的 NumPy、Pillow、OpenCV 和音效库。") from exc
    run(["node",AD/"scripts/director.mjs","--in",job/"brief.json","--out",job/"desk"],80,"导入日志.txt")
    t=read(job/"desk/timeline.json")
    t["sourceIdea"]=d.get("sourceIdea") or ""
    save(job/'timeline.json',t)
    save(job/'profile.json',profile)
    stage('code','编写本片的模型、关节、运镜和配乐方案',7)
    run([*( [__import__('os').environ['LL_ZIG'],'c++'] if __import__('os').getenv('LL_ZIG') else ['clang++'] ),"-std=c++17","-O3","-march=native","-ffast-math",HERE/"auto3d.cpp","-o",job/"engine"],100,"编译日志.txt")
    p,u=write(job,brief)
    usage=[u]
    for attempt in range(3):
        parameters_valid=False
        try:
            fit_titles(job,brief,p,usage)
            p=prepare(p,t)
            parameters_valid=True
            status['parts']=inspect_code(p,t,True,lambda:check_stop(job))
            stage("preview","按本片代码搭建场景，逐镜渲染预演图",12)
            metrics=preview(job,t,p,1,run)
            break
        except (SyntaxError,ValueError,TypeError,RecursionError,sp.CalledProcessError) as exc:
            if attempt==2:raise RuntimeError("自动修复后仍未通过模型检查，请检查部件描述或简化动作。") from exc
            stage("revise","检查未通过，正在修改并重新运行场景代码",12)
            save(job/f"invalid-{attempt+1}.json",p)
            err=str(exc) if not isinstance(exc,sp.CalledProcessError) else "几何光栅化失败，检查 prism 自交、闭合点、零长度边和材质。"
            if parameters_valid:
                p,reason,u=fix_source(job,p,err)
            else:
                # 镜头的向量长度与色值在源码之外，重写源码无法纠正这些字段。
                p,u=write(job,brief,err)
                reason="重新生成并验证镜头参数与场景"
            usage.append(u)
            log["代码修复"].append(dict(原因=err[:300],修改=reason))
            status['corrections']=len(log["代码修复"])
            report()
    # 审片看预演图及同任务查证过的产品参考图，不附加用户上传的本地素材。
    if status.get("productionOnly"):
        p.update(preview=1,fps=t["fps"],ratio=t["ratio"],frames=t["frames"])
        return emit(job,brief,status,env,run,stage,p,t,usage)
    chosen=1
    repairs=[]
    accepted=None
    if p.get("concept"):
        chosen,p,repairs=concept_preview(job,brief,status,run,stage,p,t,metrics,log,usage)
    for i in (() if p.get("concept") else range(1,4)):
        status.update(iteration=i)
        stage("preview",f"审看第 {i} 版合成画面，检查结构、取景和动作",12+i)
        try:
            review,u=screen(job,brief,p,metrics,i,final=i==3)
        except (sp.TimeoutExpired,RuntimeError,ValueError) as exc:
            if not accepted:raise
            log["退回原因"]="新版复审未完成，保留已通过版本"
            chosen,p,repairs,status['parts'],status['reviewNote']=accepted
            break
        usage.append(u)
        failed=unusable(metrics)
        log["预演"].append(dict(版本=i,图=f"preview-{i}.jpg",测量=metrics,意见=review['summary'],
                            待核对=review["issues"],阻断=review["blocking"],空白或过曝=failed,调整建议=review.get('edits',[])))
        status['reviewNote']=review["summary"][:300]
        report()
        if failed or review["blocking"]:
            if accepted:
                log["退回原因"]="新版未通过复审，恢复上一个通过的版本"
                chosen,p,repairs,status['parts'],status['reviewNote']=accepted
                break
        else:
            accepted=(chosen,p,list(repairs),status['parts'],status['reviewNote'])
        if i>1 and not failed and not review["blocking"]:
            # 对上一轮的真实修改复看。仍属主观的小建议保留在记录，不无限重做。
            break
        if i==3:
            if failed or review["blocking"]:raise RuntimeError("连续预演仍有关键问题，未导出。"+status['reviewNote'][:125])
            break
        try:
            new,changes=revise(p,review)
        except (TypeError,ValueError):
            if not accepted:raise
            log["退回原因"]="修改参数超出可执行范围，保留已通过版本"
            break
        if not changes:
            if failed or review["blocking"]:
                raise RuntimeError("预演存在关键问题，未导出。"+status['reviewNote'][:125])
            break
        stage("revise",f"按审片意见修改 {len(changes)} 处，重新渲染预演",13+i)
        try:
            new=prepare(new,t)
            for attempt in range(2):
                try:
                    parts=inspect_code(new,t,True,lambda:check_stop(job))
                    break
                except (ValueError,SyntaxError,TypeError,RecursionError) as exc:
                    if attempt:raise
                    new,reason,u=fix_source(job,new,exc)
                    usage.append(u)
                    changes.append(reason)
            updated=preview(job,t,new,i+1,run)
        except (ValueError,SyntaxError,TypeError,RecursionError,sp.CalledProcessError,sp.TimeoutExpired,RuntimeError) as exc:
            log["退回原因"]="修改未通过运行检查 "+str(exc)[:180]
            if failed or review["blocking"]:raise RuntimeError("预演修改仍有结构问题，未导出。") from exc
            break
        if unusable(updated) and not failed and not review['blocking']:
            status['iteration']=i+1
            log["退回原因"]="修改后出现空白或严重过曝，沿用上一版"
            break
        chosen=i+1
        p,metrics=new,updated
        repairs.extend(changes)
        status.update(parts=parts,corrections=len(repairs)+len(log["代码修复"]))
    log.update(采用版本=chosen,采用修改=repairs)
    report()
    status['corrections']=len(repairs)+len(log["代码修复"])
    status['acceptedPreview']=chosen
    p.update(preview=chosen,fps=t["fps"],ratio=t["ratio"],frames=t["frames"])
    emit(job,brief,status,env,run,stage,p,t,usage)

def emit(job,brief,status,env,run,stage,p,t,usage):
    d=brief['direction']
    profile=d['productProfile']
    if not status.get("productionOnly"):policy.reserve_audit(job)
    chosen=p['preview']
    cues=[]
    for shot,s in zip(t['shots'],p['shots'],strict=True):
        shot.update(syncFrame=s['syncFrame'],foley=[])
        s.update(startFrame=shot['startFrame'],endFrame=shot['endFrame'])
        cues.append({k:s[k] for k in ("note","kind","motion","beat","syncFrame")}|{"applied":[] if s.get("footage") else list(references(shot,s))})
    save(job/"program.json",p)
    (job/"model.scene").write_text(p['source']+"\n")
    save(job/"timeline.json",t)
    art=dict(brand=p['brand'],product=p['product'],style=p['music']['instruments'],shots=p['shots'])
    save(job/"art.json",art)
    sources=[dict(镜号=i,方式=s.get("method","三维"),素材=(s.get("footage") or {}).get("file")) for i,s in enumerate(p["shots"],1)]
    save(job/"制作记录.json",dict(逐镜制作方式=sources,片型=d['genre'],技能=[AD.name,"liuliang-film"]+([] if status.get("productionOnly") else ["liuliang-review"]),样片拍法=d.get("reelSkill"),
        导演="Codex CLI",用量=usage,费用="实扣未核实",原始需求=t['sourceIdea'],产品形态=profile,
        起稿方式=d.get("oneClick"),联网调研="联网调研.json" if status.get("researched") else None,
        来源="授权镜头与概念演绎，非原厂模型或实测" if any(x["素材"] for x in sources) else "按本次资料生成的三维概念模型，非原厂模型或实测",
        摄影="按帧解释场景程序，三维光栅化，灯光与材质为模拟效果",参考="采用记录仅按镜头参数比对，未拼入库内预览",
        程序="program.json",审片=None if status.get("productionOnly") else "自动复审.json",采用预演=chosen,美术参数=art,配乐=p["music"],导演参数=dict(shots=cues)))
    stage('sound','检查配乐与动作节拍是否需要更新',18)
    from shot_cache import key,valid,digest
    identity=key([digest(HERE/'auto_music.py'),p["music"],p.get("sourceIdea"),t,
                  [{k:s.get(k) for k in ("energy","beat","mute","syncFrame")} for s in p["shots"]]])
    cache=job/"shot-cache"
    cache.mkdir(exist_ok=True)
    wav=cache/"score.wav"
    events=cache/"score-events.txt"
    cached=valid(wav,identity) and valid(events,identity)
    if cached:
        shutil.copyfile(wav,job/"mix.wav")
        shutil.copyfile(events,job/"mix.events.json")
    else:
        run([PYTHON,'-I','-B',HERE/'auto_music.py','--timeline',job/'timeline.json','--program',job/'program.json',
             '--out',job/'mix.wav'],320,'配乐日志.txt')
        for src,dst in ((job/"mix.wav",wav),(job/"mix.events.json",events)):
            if src.is_file():
                shutil.copyfile(src,dst)
                save(dst.with_suffix(".json"),dict(key=identity,sha=digest(dst)))
    save(job/"声音记录.json",dict(events=read(job/'mix.events.json')))
    stage("render","逐镜核对缓存，合成变动的画面和字幕",24)
    render(job,t,env,stage)
    if (job/"镜头复用.json").exists():
        reuse=read(job/"镜头复用.json")
        reuse["musicReused"]=cached
        save(job/"镜头复用.json",reuse)
        status["reusedMusic"]=cached
        status["subtitleShots"]=sum(r["subtitleRendered"] for r in reuse["shots"])
        status["reusedShots"]=sum(r["baseReused"] for r in reuse["shots"])
        stage("render",f"复用 {status['reusedShots']} / {len(reuse['shots'])} 个镜头底片，已合成声音",81)
    save(job/"project.json",editable(brief))
    status['project']=True
    run(["ffmpeg","-nostdin","-n","-v","error","-ss",str(max(0,t["seconds"]-.45)),"-i",job/"render.mp4",
         "-frames:v","1","-q:v","2",job/"poster.jpg"],80,"封面日志.txt")

def verify(job,status,run,stage,*,original=False):
    stage("autocheck","复测混音响度与真峰值，核对输出画面",88)
    log=read(job/'自动复审.json')
    if not original:
        run([PYTHON,"-I","-B",HERE/'auto_listen.py'],200,"复听.json")
        answer=read(job/'复听.json')
        log["混音复测"]=answer
        status["corrections"]+=len(answer["fixes"])
    run([PYTHON,"-I","-B",HERE/'auto_check.py'],200,"画面复测.json")
    log["成片复测"]=read(job/'画面复测.json')
    save(job/'自动复审.json',log)
    if log["成片复测"]["异常镜号"] and not status.get("closedLoop"):
        raise RuntimeError("成片与预演严重偏离，已暂停交付，请检查画面复测。")
