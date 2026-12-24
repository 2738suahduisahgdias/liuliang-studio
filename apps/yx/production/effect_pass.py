"""将分镜中的本机绘制工程写入当前版本，不读取参考样片。"""
import json
import re
from film_plan import HERE, save

def render_effects(job, brief, status, run, stage):
    shots=brief["direction"]["shots"]
    chosen=[r for s in shots for r in s.get("refs",[]) if isinstance(r,dict) and isinstance(r.get("fx"),dict)
            and re.fullmatch(r"fx-riemann-(?:0[1-9]|1[0-9]|20)",str(r.get("id","")))]
    if not chosen:
        return
    stage("render",f"按分镜绘制 {len(chosen)} 项视频特效",87)
    run(["node",HERE.parent/"video-fx"/"render.mjs","--compose"],900,"特效渲染.json")
    result=json.loads((job/"特效渲染.json").read_text())
    layers=result["effects"]
    if [r["id"] for r in layers]!=[r["id"] for r in chosen]:
        raise RuntimeError("分镜特效与实际绘制记录不一致。")
    status["videoEffects"]=[row["id"] for row in layers]
    path=job/"制作记录.json"
    record=json.loads(path.read_text())
    record["视频特效"]=result
    cues=record.get("导演参数",{}).get("shots",[])
    for layer in layers:
        i=layer["number"]-1
        if 0<=i<len(cues):
            used=cues[i].setdefault("applied",[])
            if isinstance(used,list) and layer["id"] not in used:
                used.append(layer["id"])
    save(path,record)
