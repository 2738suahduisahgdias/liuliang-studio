"""Scene templates for product work. Only reads bundled data. No media access."""
import argparse
import json
from pathlib import Path
import re

BASE=Path(__file__).resolve().parents[1]/"references"
KINDS="vehicle electronics appliance software food beauty fashion furniture industrial jewelry".split()
MODES={"brand":"品牌广告","product":"产品演示"}

def get(key):
    if key not in KINDS:
        raise ValueError("未找到这类产品的导演模板。")
    data=json.loads((BASE/(key+".json")).read_text(encoding='utf-8-sig'))
    if data["id"]!=key or not all(3<=len(data[k])<=12 for k in ("beats","demoBeats")):
        raise ValueError("产品模板内容不完整。")
    for b in data["beats"]+data["demoBeats"]:
        if type(b["weight"]) is not int or not 1<=b["weight"]<=200 or not all(
            isinstance(b[k],str) and b[k].strip() for k in ("task","director","camera","motion","sound","cut")):
            raise ValueError("请检查产品模板的调度字段。")
    return data

def detect(text):
    text=re.sub(r"(不要|不拍|不包含|禁止|避免|排除|不用|不出现)[^，。；！？,;\n]*","",text.lower())
    hits=[]
    for k in KINDS:
        for name in get(k)["match"]:
            term=name.lower()
            m=re.search(r"(?<![a-z])"+re.escape(term)+r"(?![a-z])" if term.isascii() else re.escape(term),text)
            if m:hits.append((-len(name),m.start(),k))
    return min(hits)[2] if hits else None

def template(ref,genre):
    parts=ref.split("/")
    if len(parts)!=3 or parts[0]!="product" or parts[1] not in MODES or genre not in (parts[1],MODES[parts[1]]):
        raise ValueError("产品技能与当前场景不一致。")
    mode,key=parts[1:]
    p=get(key)
    brief="先建立辨识点，用材质和光线形成记忆，收回整件产品。" if mode=="brand" else "先给任务起点，在同一个对象上完成操作并复查结果。"
    if mode=="product":
        p.update(intent=p["demoIntent"],beats=p["demoBeats"])
    return dict(id=ref,genre=mode,name=p["name"]+" · "+MODES[mode],method=brief+p["intent"],
        camera=p["camera"],motion=p["action"]+p["motion"],sound=p["sound"],
        adapt=p["identify"]+p["material"]+p["evidence"]+p["avoid"],beats=p["beats"],
        productType=key,material=p["material"],evidence=p["evidence"],avoid=p["avoid"])

if __name__=="__main__":
    cli=argparse.ArgumentParser(description="仅编排场景与调度要求，不启动视频任务。")
    cli.add_argument("idea",nargs="?",default="")
    cli.add_argument("--category",choices=KINDS)
    cli.add_argument("--scene",choices=list(MODES),default="brand")
    opts=cli.parse_args()
    choice=opts.category or detect(opts.idea)
    if choice:
        ref="product/"+opts.scene+"/"+choice
        out={"reelSkill":{"id":ref,"version":1},"idea":opts.idea,"template":template(ref,opts.scene)}
    else:
        out={"category":None,"available":{k:get(k)["name"] for k in KINDS}}
    print(json.dumps(out,ensure_ascii=False,indent=2))
