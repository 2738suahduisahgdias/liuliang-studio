"""Render a new local film using only installed skill entry points and inert art parameters."""
import json
import re
import select
import subprocess
import time
import uuid
from film_plan import AD, TALK, PYTHON, SIZES, GENRES, save
from film_process import owned_process, check_stop
from scene_writer import art_direction, spoken, inspect_product, product_skill
from film_process import run_tool


def read(p):
    return json.loads(p.read_text(encoding="utf8"))


def editable(brief):
    d=brief["direction"]
    scenes=[]
    for s in d["shots"]:
        fields={key:s.get(key) for key in ("title","line","action","camera","cut","check","sound","purpose","phase","refs")}
        fields.update({k:s[k] for k in ("motion","reelBeat","reelEnd") if k in s})
        scenes.append(dict(**fields,weight=max(.00001,s["endFrame"]-s["startFrame"]-1),method=s["method"]["id"]))
    return dict(**({"reelSkill":d["reelSkill"]} if d.get("reelSkill") else {}),id=str(uuid.uuid4()),subject=d["subject"],goal=d["goal"],tone=brief["effect"],
                fps=d["fps"],seconds=d["duration"],ratio=brief["ratio"],scenes=scenes,
                active=0,autoSelect=True,genre=next(k for k,v in GENRES.items() if v==d["genre"]),
                lead=(d.get("lead") or {}).get("id"),look=d.get("look"),sourceIdea=d.get("sourceIdea"),productProfile=d.get("productProfile"))


def references(shot,scene):
    # Record a match only when the renderer actually receives a corresponding camera or shot mode.
    words={"orbit":"环绕|转台旋转","pull":"拉远","push":"推近|慢推","slide":"横移|滑轨",
           "focus":"拉焦|虚焦","slow":"慢动作","steady":"固定机位","rise":"摇臂上升","fall":"下坠"}
    kinds={"final":"收尾|落版","top":"俯视|俯拍","detail":"贴面游走","macro":"贴面游走",
           "array":"阵列","reveal":"揭示"}
    result={}
    for r in shot["refs"]:
        if re.search(words[scene["motion"]],r["title"]) or re.search(kinds.get(scene["kind"],r"(?!)"),r["title"]):
            result[r["id"]]="对应的渲染参数 · "+scene["kind"]+" / "+scene["motion"]
    return result


def render_job(job,brief,status,env,run,stage):
    scripts=AD/"scripts"
    stage("direct","刘量产品广告 · 读取选材与分镜",4)
    run(["node",scripts/"director.mjs","--in",job/"brief.json","--out",job/"desk"],80,"导入日志.txt")
    t=read(job/"desk/timeline.json")
    profile=brief["direction"].get("productProfile")
    geometry=None
    if status.get("hasCutout"):
        stage("direct","在本机测量商品外轮廓、可见比例和重心",5)
        result=run_tool([PYTHON,"-I","-B",scripts/"silhouette.py",job/"product.png"],
            cwd=job,env=env,capture_output=True,text=True,timeout=50)
        if result.returncode:
            raise RuntimeError("商品图需为有真实透明边界的完整 PNG。"+result.stderr.strip()[-90:])
        geometry=json.loads(result.stdout)
    if not profile or (profile["mode"]=="custom" and not profile.get("revision")):
        stage("direct","分析产品形态、识别点与拍摄条件",6)
        _,profile,_=inspect_product(job,dict(genre="brand",subject=brief["direction"]["subject"],
            goal=brief["direction"]["goal"],prompt=brief["direction"].get("sourceIdea"),geometry=geometry,
            previous=profile, instruction="保留现有分镜商品及品牌，按当前能力重新选择执行方式。",cues=[s["line"] for s in t["shots"]]))
    try:
        profile=product_skill().bind(profile,geometry,status["hasLabel"])
    except ValueError as e:
        raise RuntimeError(str(e)) from e
    save(job/"profile.json",profile)
    brief["direction"]["productProfile"]=profile
    status["productMode"]=profile["mode"]
    assembly=profile["mode"]=="assembly"
    stage("direct","根据产品形态设计三维部件、连接约束与机位" if assembly else "按产品形态设计布光、镜头运动与声画落点",8)
    art,usage=art_direction(job,brief,profile,geometry)
    direction=brief["direction"]
    reel=direction.get("reelSkill")
    idea=direction.get("sourceIdea") or ""
    mute=reel and re.search(r"(全片|全程|完全)(无声|静音)|无声版|静音版|不要任何声音|无音轨|(?:^|[，。 、])静音(?:$|[，。 、])",idea)
    if mute:
        for scene in art["shots"]:
            scene["foley"]="none"
    style="none" if mute or reel and re.search(r"(不要|无需|去掉|无|不加|不用|不配)(背景)?(音乐|配乐|BGM)",idea,re.I) else art["style"]
    save(job/"art.json",art)
    cues=[]
    used={}
    for shot,scene in zip(t["shots"],art["shots"],strict=True):
        at=shot["startFrame"]+int(shot["frames"]*scene["beat"])
        shot["foley"]=[] if scene["foley"]=="none" else [dict(type=scene["foley"],frame=at,gain=.68)]
        selected=references(shot,scene)
        used[str(shot["number"])]=selected
        cues.append(dict(beat=scene["beat"],note=scene["note"],applied=list(selected),kind=scene["kind"],motion=scene["motion"],material=scene.get("material")))
        if reel:
            ref=direction["shots"][len(cues)-1]
            shot.update(reelBeat=ref["reelBeat"],reelEnd=ref["reelEnd"],motionPlan=ref["motion"],syncFrame=at)
            cues[-1].update(reelBeat=ref["reelBeat"],reelEnd=ref["reelEnd"],syncFrame=at,foley=scene["foley"],lightMove=scene.get("lightMove"))
    if reel:
        t["reelSkill"]=reel
    save(job/"timeline.json",t)
    save(job/"used.json",used)
    save(job/"制作记录.json",dict(片型=brief["direction"]["genre"],样片拍法=reel,配乐=style,技能=(["liuliang-reel"] if reel else [])+[AD.name,"liuliang-film"],
        导演="Codex CLI",用量=usage,费用="实扣未核实",产品形态=profile,几何测量=geometry,来源="用户提供透明商品本体" if geometry else "用户提供平面正标" if status["hasLabel"] else "自动生成的多部件概念模型" if assembly else "自动生成的概念包装",
        摄影="透明商品图正面合成，未生成侧背角度" if geometry else "多部件三维模型、关节与棚景，非实物摄影" if assembly else "程序化三维棚拍与材质演绎，非实物摄影",参考="按镜头与运动参数记录对应手法，未拼入库内预览。文字描述为创作意图，以画面为准。",
        原始需求=brief["direction"].get("sourceIdea"),美术参数=art,导演参数=dict(shots=cues)))
    stage("sound","刘量产品广告 · 按镜头编配音乐和拟音",16)
    score=scripts/"score.py"
    if reel:
        from reel_materials import RENDERER
        score=RENDERER.with_name("score.py")
    run([PYTHON,"-I","-B",score,"--timeline",job/"timeline.json","--style",style,
         "--seed",str(int(job.name[:7],16)),"--out",job/"mix.wav"],300,"配乐日志.txt")
    save(job/"声音记录.json",dict(events=read(job/"mix.events.json")))
    size="%dx%d"%SIZES[brief["ratio"]]
    renderer=scripts/"commercial.py"
    if assembly and reel:
        from reel_materials import RENDERER
        renderer=RENDERER
    cmd=[PYTHON,"-I","-B",renderer,"--timeline",job/"timeline.json",
         "--spec",job/"art.json","--out",job/"clips","--size",size]
    if geometry:
        cmd.extend(["--cutout",job/"product.png"])
    elif status["hasLabel"]:
        cmd.extend(["--label",job/"label.image"])
    stage("render","按实物轮廓布置合成场景" if geometry else "搭建产品与棚景，准备逐镜渲染",22)
    n=len(cues)
    with owned_process(job,cmd,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,text=True) as proc:
        from progress_pipe import progress
        next_line=progress(proc.stdout)
        last=time.monotonic()
        while True:
            check_stop(job)
            line=next_line()
            if line is None:
                if time.monotonic()-last>600:
                    raise RuntimeError("当前镜头超时，任务已停止。")
                continue
            if not line:
                break
            if line.strip().isdigit():
                i=int(line)
                last=time.monotonic()
                stage("render",f"广告镜头 {i} / {n} · "+t["shots"][i-1]["title"],22+int(55*i/n))
        if proc.wait(timeout=60)!=0:
            raise RuntimeError("广告镜头合成失败，请检查制作日志与包装素材。")
    stage("render","合成成片与立体声，核对分镜帧数",80)
    cut_dir=job/"草稿"/"cut"
    cut_dir.parent.mkdir(exist_ok=True)
    run([PYTHON,"-I","-B",scripts/"finish.py","--draft-only","--timeline",job/"timeline.json","--clips",job/"clips",
         "--audio",job/"mix.wav","--usage",job/"used.json","--out",cut_dir],700,"合成日志.txt")
    (cut_dir/"ad.mp4").rename(job/"render.mp4")
    save(job/"project.json",editable(brief))
    status["project"]=True
    run(["ffmpeg","-nostdin","-n","-v","error","-ss",str(max(0,t["seconds"]-.5)),"-i",job/"render.mp4",
         "-frames:v","1","-q:v","2",job/"poster.jpg"],80,"封面日志.txt")


def talk_job(job,brief,stage):
    stage("direct","刘量口播剪辑 · 整理实录需求与剪口",10)
    notes,usage=spoken(job,brief)
    result=dict(样片拍法=brief["direction"].get("reelSkill"),技能=TALK.name,标题=brief["title"],状态="等待原声与实录，未剪辑视频",剪辑准备=notes,用量=usage)
    effects=[dict(镜号=s["number"],起始帧=s["startFrame"],出点帧=s["endFrame"],工程=r["id"],参数=r["fx"])
             for s in brief["direction"]["shots"] for r in s.get("refs",[]) if r.get("fx")]
    if effects:
        result.update(视频特效=effects,画幅=brief['ratio'],帧率=brief["direction"]["fps"])
    save(job/"口播剪辑单.json",result)
    save(job/"制作记录.json",result)
    stage("done","口播剪辑准备单已生成 · 实际剪辑需原始录音或视频",100,"done")

