"""把导演台的三种产品起稿方式接到同一条生成式三维制作流程。"""
import base64
import copy
import hashlib
import re
import time
import secrets

from film_plan import save

# 只保存研究器已经核对并重新编码的缩略图。不从提交体接受图片路径或远程下载地址。
RESULTS={}
VERSIONS={}


def remember_versions(query,result):
    if isinstance(query,str) and "options" in result:
        VERSIONS[query]=(copy.deepcopy(result),time.monotonic()+3600)
        while len(VERSIONS)>24:VERSIONS.pop(next(iter(VERSIONS)))
    return result


def remember(result):
    now=time.monotonic()
    for pool in (RESULTS,VERSIONS):
        for key,(_,expiry) in list(pool.items()):
            if expiry<now:pool.pop(key)
    data=copy.deepcopy(result)
    choice=VERSIONS.get(data["query"])
    if choice and any(v["name"]==data["model"] for v in choice[0]["options"]):
        data["selection"]=choice[0]
    token=secrets.token_hex(16)
    RESULTS[token]=(data,now+3600)
    while len(RESULTS)>12:RESULTS.pop(next(iter(RESULTS)))
    result["researchId"]=token


def lookup(d,ratio):
    key=d.get("researchId","")
    if not isinstance(key,str) or not re.fullmatch("[0-9a-f]{32}",key):
        raise ValueError("缺少本次联网调研的资料，请重新查询。")
    data,expiry=RESULTS.get(key,(None,0))
    if not data or expiry<=time.monotonic():raise ValueError("联网调研记录已过期，请重新调研。")
    if (data['model']!=d['subject'] or data["genre"]!=d["genre"] or data["seconds"]!=d["duration"]
            or data["ratio"]!=ratio or not data["images"] or not data["sources"]):
        raise ValueError("型号、规格或资料与本次联网调研不符。")
    return copy.deepcopy(data)


def store(job,record):
    for photo in record["images"]:
        index=photo["index"]
        if type(index)!=int or not 1<=index<=5:raise ValueError("无效的参考图编号。")
        raw=base64.b64decode(photo.pop("preview"),validate=True)
        if not raw.startswith(b'\xff\xd8') or len(raw)>4_000_000:raise ValueError("无效的产品参考图。")
        photo.update(file=f"reference-{index}.jpg",sha256=hashlib.sha256(raw).hexdigest())
        with (job/photo["file"]).open("xb") as fp:fp.write(raw)
    save(job/"联网调研.json",record)


def configure(brief,uploaded,validate):
    d=brief["direction"]
    mode=d.get("oneClick")
    if mode is None:return None
    if mode not in ("ai","research","local"):raise ValueError("无效的起稿方式。")
    if d["genre"] not in ("品牌广告","产品演示") or uploaded:
        if mode=="research":raise ValueError("联网制作仅接受型号调研产生的产品方案。")
        return None
    if not d.get("subject","").strip():raise ValueError("缺少产品名称。")
    data=lookup(d,brief["ratio"]) if mode=="research" else None
    # 按本次产品设计专有的几何程序。资料只能支持概念演绎，不能声称提供原厂 CAD、实拍或实测。
    old=d.get("productProfile") or {}
    if old:old=validate(old)
    plan=data["plan"] if data else {}
    shots=d["shots"]
    def field(*values):
        for s in values:
            if isinstance(s,str) and s.strip():return " ".join(s.split())[:340]
        return "按产品与执行单设计"
    ref=field(old.get("evidence"),"依据用户描述与分镜，未提供精确实物模型")
    if data:
        ref="依据联网核对的 "+str(len(data["images"]))+" 张参考图与公开资料，三维外观概念演绎。"+plan["unknown"]
    p=dict(mode="assembly",aspect=old.get("aspect",0),product=field(data and data["model"],old.get("product"),d["subject"]),
           silhouette=field(plan.get("shape"),old.get("silhouette"),d.get("sourceIdea"),d["subject"]),
           material=field(plan.get("material"),old.get("material"),brief.get("effect")),
           detail=field(plan.get("benefit"),old.get("detail"),d.get("goal"),d["subject"]),
           action=field(old.get("action")," · ".join(x.get("action","") for x in shots[:4])),
           camera=field(old.get("camera")," · ".join(x.get("camera","") for x in shots[:3])),
           lighting=field(plan.get("strategy"),old.get("lighting"),brief.get("effect")),
           sound=field(old.get("sound")," · ".join(x.get("sound","") for x in shots[:3])),
           evidence=ref[:355])
    d["productProfile"]={**validate(p),"generator":"scene-v1"}
    return data

