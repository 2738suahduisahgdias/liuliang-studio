"""Select an editor-curated technique and fit its beats to the requested duration."""
import argparse
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GENRES = {"brand":"品牌广告", "product":"产品演示", "story":"剧情短片", "travel":"旅行纪实", "talk":"知识口播"}
SAMPLES = {'xichun-393416e4f59b7ea5ebcc57ed': 'brand', 'jx01': 'product', 'bianjing01': 'story', 'talk01': 'talk', 'okinawa01': 'travel'}
VERSION = 1


def load(key):
    if not isinstance(key, str) or key not in SAMPLES:
        raise ValueError("样片技能不存在，请重新选择样片。")
    genre=SAMPLES[key]
    if genre not in GENRES:
        raise ValueError("样片技能不存在，请重新选择样片。")
    rule = json.loads((ROOT/"references"/(genre+".json")).read_text(encoding="utf8"))
    beats = rule["beats"]
    if rule["id"] != key or rule["genre"] != genre or not beats or beats[0]["at"] != 0:
        raise ValueError("样片和分镜规则不一致。")
    last = -1
    for b in beats:
        if not last < b["at"] < rule["seconds"] or not 0 < b["weight"] or not all(
                isinstance(b[k],str) and b[k].strip() for k in ("task","director","camera","motion","sound","cut","seen","title")):
            raise ValueError("样片的时码或镜头要求不完整。")
        last = b["at"]
    return rule


def selected(ref, genre):
    if ref is None:
        return None
    if not isinstance(ref,dict) or set(ref)!={"id","version"} or type(ref["version"]) is not int or ref["version"] != VERSION:
        raise ValueError("样片技能版本已改变，请刷新后重新选择。")
    key=ref["id"]
    # The first local beta saved the five initial selections with short keys.
    if isinstance(key,str) and key in GENRES:
        key=next(k for k,v in SAMPLES.items() if v==key)
    rule = load(key)
    if genre not in (rule["genre"], GENRES[rule["genre"]]):
        raise ValueError("样片技能和片型不一致，请更换样片或移除拍法。")
    return rule


def groups(rule, seconds):
    """Contiguous source spans. Preserve opening and resolution, pool short intervening beats."""
    if type(seconds) not in (int,float) or not math.isfinite(seconds) or not 5 <= seconds <= 120:
        raise ValueError("样片改编支持 5 至 120 秒。")
    beats = rule["beats"]
    n = min(len(beats), 12, max(3, round(seconds/2.2)))
    spans = [[i+1,i+1,b["weight"]] for i,b in enumerate(beats)]
    while len(spans)>n:
        # Merge the shortest neighbouring interior pair. Break ties away from the opening.
        i = min(range(1,len(spans)-2),key=lambda k:(spans[k][2]+spans[k+1][2],-k))
        spans[i:i+2]=[[spans[i][0],spans[i+1][1],spans[i][2]+spans[i+1][2]]]
    # A long documentary chapter should not consume the whole short or make the rest unreadable.
    avg=sum(x[2] for x in spans)/len(spans)
    scale=1 if rule["genre"]=="brand" and n==len(beats) else 65/avg
    if n==3:
        # Keep the result and the first readable view in very short adaptations.
        return [dict(reelBeat=a,reelEnd=z,weight=w) for (a,z,_),w in zip(spans,(30,39,31))]
    return [dict(reelBeat=a,reelEnd=z,weight=max(1 if scale==1 else 35,min(180,round(w*scale)))) for a,z,w in spans]


def recipe(rule, spans):
    def tasks(s):
        items=rule["beats"][s["reelBeat"]-1:s["reelEnd"]]
        if len(items)>2:
            # Use the dominant action only instead of squeezing an entire long episode into a shot.
            items=[max(items,key=lambda b:(b.get("op")=="contact",b["weight"]))]
        return [{k:b[k] for k in ("task","director","camera","motion","sound","cut")} for b in items]
    # Exclude work titles, media, transcript, original observations and any brand copy from inference.
    return dict(技法=rule["name"],导演=rule["method"],摄影=rule["camera"],动效=rule["motion"],声音=rule["sound"],
                换题=rule["adapt"],镜头=[
        {"镜号":i,"节奏权重":s["weight"],"镜内任务":tasks(s)} for i,s in enumerate(spans,1)])


def validate_direction(direction,resolve=selected):
    rule=resolve(direction.get("reelSkill"),direction["genre"])
    if not rule:
        return None
    next_index=1
    for s in direction["shots"]:
        a=s.get("reelBeat")
        z=s.get("reelEnd")
        if (type(a) is not int or type(z) is not int or a!=next_index or not a<=z<=len(rule["beats"])
            or not all(isinstance(s.get(k),str) and s[k].strip() and len(s[k])<=600 for k in
                       ("motion","purpose","action","camera","sound","cut"))):
            raise ValueError("导演模板与分镜不对应，请检查镜号、导演、摄影、动效、声音和接续。")
        next_index=z+1
    if next_index!=len(rule["beats"])+1:
        raise ValueError("分镜遗漏了模板的结尾，请重新生成。")
    return rule


def render_guide(direction,resolve=selected):
    rule=validate_direction(direction,resolve)
    if not rule:
        return ""
    data=recipe(rule,[dict(reelBeat=s["reelBeat"],reelEnd=s["reelEnd"],weight=s["endFrame"]-s["startFrame"])
                      for s in direction["shots"]])
    return ("刘量导演模板在本片的制作要求（权重为该镜帧数）。沿用叙事关系、光路、运动、声画落点。"
            "现在的产品、场地、已改分镜及真实素材优先。每镜把摄影、动效和声音转成渲染参数，不能增加虚假部件和效果。"
            "合并的任务仅取可在同一镜成立的主动作。"+json.dumps(data,ensure_ascii=False,separators=(',',':')))


if __name__=="__main__":
    cli=argparse.ArgumentParser(description="按样片提取拍法与相对节奏，屏蔽原作具体内容。")
    cli.add_argument("sample",choices=[*SAMPLES,*GENRES])
    cli.add_argument("--seconds",type=int,default=30)
    args=cli.parse_args()
    rule=load(next((k for k,v in SAMPLES.items() if v==args.sample),args.sample))
    plan=groups(rule,args.seconds)
    print(json.dumps({"reelSkill":{"id":rule["id"],"version":VERSION},"spans":plan,
                      "instructions":recipe(rule,plan)},ensure_ascii=False,indent=2))

