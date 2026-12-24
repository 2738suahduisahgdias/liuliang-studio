"""Map supported per-part finishes and shot lighting to the local 3D renderer."""
import re
from pathlib import Path

RENDERER=Path(__file__).resolve().parents[1]/"技能"/"liuliang-product-ad"/"scripts"/"commercial.py"
SURFACES=("plain","wood","brushed","concentric","rubber","ceramic","weave")
LIGHT_MOVES=("auto","still","left","right","rise","fall")

def detail_schema(spec):
    for node,key,values in ((spec["properties"]["parts"]["items"],"surface",SURFACES),
                            (spec["properties"]["shots"]["items"],"lightMove",LIGHT_MOVES)):
        node["properties"][key]={"type":"string","enum":list(values)}
        node["required"].append(key)

def part_detail(part):
    # Compiled projects from before the finish field can be replayed without another model call.
    if part["material"] in ("glass","emissive"):
        return "plain"
    if "surface" in part:
        if part["surface"] not in SURFACES:
            raise ValueError("部件表面不在渲染范围内。")
        return part["surface"]
    for pattern,kind in ((r"胡桃木|木纹|木质|木制|枫木|橡木|实木","wood"),
                         (r"拉丝|发丝纹","brushed"),(r"同心|环纹|环形沟槽","concentric"),
                         (r"胶垫|橡胶|硅胶","rubber"),(r"瓷|陶釉","ceramic"),(r"织物|编织|织带","weave")):
        if re.search(pattern,part["name"]):
            return kind
    return "plain"

def finish_art(art,d):
    for part in art["parts"]:
        part["surface"]=part_detail(part)
    for scene,s in zip(art["shots"],d["shots"],strict=True):
        move=scene.get("lightMove","auto")
        if move not in LIGHT_MOVES:
            raise ValueError("无法识别光线调度。")
        # A user's unambiguous revision overrides the proposed key-light motion.
        for pattern,key in ((r"固定光|光线不动|无扫光|光照不变|光线固定","still"),(r"从左.{0,6}右|由左.{0,6}右","right"),
                            (r"从右.{0,6}左|由右.{0,6}左","left"),(r"自下而上|从下往上","rise"),(r"自上而下|从上往下","fall")):
            if re.search(r"光|亮区|反射",s["motion"]) and re.search(pattern,s["motion"]):
                move=key
                break
        scene["lightMove"]="still" if scene["kind"]=="final" else move
    return art
