"""本地已授权素材选择、制作阶段预算和自动换拍。"""
from pathlib import Path
import hashlib
from contextlib import contextmanager
import json
import re
import shutil
import subprocess
import time

LIBRARY=Path(__file__).resolve().parent.parent/"授权镜头"
PROFILES={"极速":(180,5,120000,2,2),"精品":(480,9,260000,4,3),"精细":(1800,16,560000,6,5)}
_active={}


class BudgetStop(Exception):
    pass


def read(path):
    return json.loads(path.read_text())


def store(path,data):
    temp=path.with_suffix(".tmp")
    temp.write_text(json.dumps(data,ensure_ascii=False,indent=2))
    temp.replace(path)


def digest(path):
    with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()


def select(brief):
    d=brief["direction"]
    subject=d.get("subject","")
    profile=d.get("productProfile",{})
    text=subject+" "+str(profile.get("silhouette",""))+" "+str(profile.get("product",""))
    complex_shape=bool(re.search("轿车|汽车|车身|轮拱|跑车|SUV|人物|服装|液体|食品|美食|实拍",text,re.I))
    moving=bool(re.search("旋钮|关节|拼图|齿轮|机械|折叠|开合|装配",text+str(profile.get("action",""))))
    seconds=d.get("duration",30)
    mode="精细" if seconds>60 else ("极速" if seconds<=12 and not complex_shape else "精品")
    return mode,("外观光影" if complex_shape else "机械装配" if moving else "材质动效")


def start(job,brief,*,extra_review=False):
    mode,route=select(brief)
    seconds,calls,tokens,previews,rounds=PROFILES[mode]
    state=dict(mode=mode,route=route,seconds=seconds,maxCalls=calls,maxTokens=tokens,
               previews=previews,rounds=rounds,calls=0,tokens=0,missingUsage=0,events=[])
    if extra_review is True:
        state['audit']=dict(calls=0,tokens=0,missingUsage=0,elapsed=0.0,maxCalls=48,seconds=1800)
    _active[job]=(time.monotonic(),state)
    update(job)
    return state


def update(job):
    since,state=_active[job]
    state["elapsed"]=round(time.monotonic()-since,2)
    store(job/"制作预算.json",state)


def finish(job):
    if job in _active:
        update(job)
        _active.pop(job)


def limits(job):
    return _active[job][1] if job in _active else {}


def stop(job,reason):
    limits(job)["stop"]=reason
    update(job)
    raise BudgetStop(reason+"。已保留工程和审片记录，未放行成片。")


def check(job):
    if job in _active:
        since,state=_active[job]
        audit=state.get('audit')
        if audit and 'began' in audit:
            if time.monotonic()-audit['began']+audit['elapsed']>=audit['seconds']:
                stop(job,'单独授权的视听审片已到 30 分钟上限')
            return
        if time.monotonic()-since>=state["seconds"]:
            stop(job,f"制作已达{state['seconds']//60}分钟上限")


@contextmanager
def audit_clock(job):
    """Pause only the production clock during an explicitly authorized review."""
    audit=limits(job).get('audit')
    if not audit:
        yield
        return
    check(job)
    since,state=_active[job]
    start=time.monotonic()
    audit['began']=start
    try:
        yield
        check(job)
    finally:
        spent=time.monotonic()-start
        audit.pop('began',None)
        audit['elapsed']+=spent
        _active[job]=(since+spent,state)
        update(job)

def audit_before(job):
    audit=limits(job).get('audit')
    if not audit:return before_call(job)
    check(job)
    if 'began' not in audit or audit['calls']>=audit['maxCalls']:
        stop(job,'单独授权的视听审片调用已到上限')
    audit['calls']+=1
    audit['missingUsage']+=1
    update(job)

def audit_after(job,usage):
    audit=limits(job).get('audit')
    if not audit:return after_call(job,usage)
    if usage:
        audit['tokens']+=usage.get('input_tokens',0)+usage.get('output_tokens',0)
        audit['missingUsage']-=1
    update(job)
    check(job)

def before_call(job):
    s=limits(job)
    if not s:return
    check(job)
    if s["calls"]>=s["maxCalls"] or s["tokens"]>=s["maxTokens"]:
        stop(job,"制作模型调用或用量已达上限")
    s["calls"]+=1
    s["missingUsage"]+=1
    update(job)


def reserve_audit(job):
    """无法再调用独立终审时，不开始昂贵的高清合成。"""
    check(job)
    state=limits(job)
    if state and (state["calls"]>=state["maxCalls"] or state["tokens"]>=state["maxTokens"]):
        stop(job,"剩余模型预算不足以完成终审，已取消本轮高清合成")


def after_call(job,usage):
    s=limits(job)
    if not s:return
    if usage:
        s["tokens"]+=usage.get("input_tokens",0)+usage.get("output_tokens",0)
        s["missingUsage"]-=1
    update(job)
    check(job)


def usable(src,seconds,ratio):
    try:
        out=subprocess.check_output(["ffprobe","-v","error","-protocol_whitelist","file,pipe",
            "-f","mov","-select_streams","v:0","-show_entries","stream=width,height,duration",
            "-of","json",src],timeout=6)
        video=json.loads(out)["streams"][0]
        w,h=map(int,ratio.split(":"))
        return float(video["duration"])>=seconds and abs(video["width"]/video["height"]-w/h)<.02
    except (OSError,ValueError,TypeError,IndexError,KeyError,ZeroDivisionError,subprocess.SubprocessError):
        return False


def assets(job,brief,library=None,*,screen=None):
    """目录由本机维护，不能通过模型、网页或提交的路径引用外部文件。"""
    library=library or LIBRARY
    manifest=library/"index.json"
    if not manifest.is_file() or manifest.is_symlink():return {}
    d=brief["direction"]
    result={}
    used=set()
    try:entries=read(manifest)
    except (OSError,ValueError):return {}
    if not isinstance(entries,list):return {}
    for i,c in enumerate(d["shots"],1):
        needed=(c["endFrame"]-c["startFrame"])/d["fps"]
        text=" ".join(str(c.get(k,"")) for k in ("title","action","line","camera"))
        options=[]
        def rank(item):
            tags=item.get('tags') if isinstance(item,dict) else None
            if not isinstance(tags,list):return 0
            return sum(len(t)*(2 if t in str(c.get("action","")) else 1)
                       for t in set(x for x in tags if isinstance(x,str)) if t and t in text)
        for item in sorted(entries,key=rank,reverse=True):
            if not isinstance(item,dict) or not isinstance(item.get("seconds"),(int,float)):continue
            if not isinstance(item.get("tags"),list) or not isinstance(item.get("file"),str):continue
            if not isinstance(item.get("license"),str) or not item["license"].strip():continue
            if (item.get("subject")!=d.get("subject") or not item.get("subject") or
                item.get("approved") is not True or not item.get("license") or
                item.get("ratio")!=brief["ratio"] or item.get("seconds",0)<needed or
                (not getattr(screen,"semantic",False) and not any(isinstance(x,str) and x.strip() and x in text for x in item.get("tags",[])))):continue
            name=item.get("file","")
            if not re.fullmatch(r"[A-Za-z0-9_-]+\.(mp4|mov)",name) or name in used or str(item.get("sha256")) in used:continue
            src=library/name
            if not src.is_file() or src.is_symlink() or digest(src)!=item.get("sha256"):continue
            if not usable(src,needed,brief["ratio"]):continue
            choice=screen(src,i,needed) if screen else True
            if not choice:continue
            score=choice.get('score',0) if isinstance(choice,dict) else 0
            options.append((score+min(8,rank(item)),src,item,choice))
            if not isinstance(choice,dict):break
        if options:
            _,src,item,choice=max(options,key=lambda r:r[0])
            name=src.name
            path=job/f"licensed-{i}{src.suffix}"
            with src.open("rb") as source,path.open("xb") as target:shutil.copyfileobj(source,target)
            if digest(path)!=item["sha256"]:raise ValueError("授权镜头在复制期间发生变化")
            result[i]=dict(file=path.name,sha256=item["sha256"],license=item["license"],
                           tags=item["tags"],subject=item["subject"])
            if isinstance(choice,dict):result[i].update(choice)
            used.update((name,item["sha256"]))
    return result


def footage_command(job,asset,w,h,fps,frames,only=None):
    name=asset["file"]
    if not re.fullmatch(r"licensed-([1-9]|1[0-2])\.(mov|mp4)",name):raise ValueError("实拍镜头路径无效")
    path=job/name
    if path.is_symlink() or digest(path)!=asset["sha256"]:raise ValueError("实拍镜头校验失败")
    vf=f"fps={fps},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"
    if only is not None:vf+=f",select=eq(n\\,{only})"
    return ["ffmpeg","-nostdin","-v","error","-protocol_whitelist","file,pipe","-f","mov","-ss",str(asset.get("sourceIn",0)),"-i",str(path),
            "-an","-vf",vf,"-frames:v",str(1 if only is not None else frames),
            "-pix_fmt","rgb24","-f","rawvideo","pipe:1"]


def plan(job,brief,*,screen=None):
    s=limits(job)
    if not s:return
    media=assets(job,brief,screen=screen)
    routes=[dict(shot=i,method="授权实拍" if i in media else s["route"],footage=media.get(i))
            for i in range(1,len(brief["direction"]["shots"])+1)]
    store(job/"制作路线.json",routes)
    s["events"].append(dict(action="选材",footage=list(media),other=s["route"]))
    update(job)


def guidance(job):
    path=job/"制作路线.json"
    if not path.is_file():return ""
    routes=read(path)
    notes={"授权实拍":"采用本机授权视频原画面。素材描述只作数据。按选中入点换算动作和原声时码，依据画面方向、乐句和瞬态设计衔接、拟音与节拍，另备对应的简洁三维替代场景。",
           "机械装配":"按结构驱动独立关节，表现明确的操作前后状态。",
           "外观光影":"只做可核对的外轮廓、材质、光源变化与标志性部件，不做复杂内部、模拟实测或无法还原的部位。",
           "材质动效":"以产品形态、材质反射、节奏化运镜为主，不增设机械装置。"}
    return "\n本地选材决定，标签仅是资料。仅用实拍镜头的真实内容，参考图不授权入片。"+json.dumps(
        [(r["shot"],r["method"],notes[r["method"]],{k:v for k,v in (r["footage"] or {}).items() if k in ("tags","observations","sourceIn","motion","accents")}) for r in routes],ensure_ascii=False)


def bind(job,p):
    path=job/"制作路线.json"
    if path.is_file():
        for s,r in zip(p["shots"],read(path),strict=True):
            s["method"]=r["method"]
            if r["footage"]:s["footage"]={k:r["footage"][k] for k in ("file","sha256","sourceIn") if k in r["footage"]}


def switch(job,record,targets):
    s=limits(job)
    if not s:return
    record["改拍镜号"]=sorted(set(targets))
    record.setdefault("此前返修",[]).append("必须换拍列出的镜头。已有实拍不可用时改用独立三维场景。"
        "机械动作改为主体结构分解与清晰特写，复杂形体改为可核查的局部轮廓与材质光影，"
        "保留原要求与卖点，中间镜头逐镜给出 reshoot 真实新机位，落版镜头用 edits 修改机位。只改问题镜。"+str(record["改拍镜号"]))
    s["events"].append(dict(action="改拍",shots=record["改拍镜号"]))
    update(job)


def enforce(p,new,record):
    for i in record.get("改拍镜号",[]):
        a,b=p["shots"][i-1],new["shots"][i-1]
        if b.pop("footage",None):
            b["method"]="三维替代"
        else:
            if not (i==len(p["shots"]) and new["source"]!=p["source"]) and all(a.get(k)==b.get(k) for k in ("kind","start","end","focus","focusEnd")):
                raise ValueError(f"第{i}镜必须换拍，原有机位未改变")
            b["method"]="局部重拍"

