"""Product evidence -> shooting constraints. Reusable with any structured director."""
import math
import json
import sys
from pathlib import Path

FIELDS="product silhouette material detail action camera lighting sound evidence".split()
MODES=["box","jar","assembly","cutout","custom"]
SHAPE_SCHEMA=dict(type="object",additionalProperties=False,required=FIELDS+["mode","aspect"],
    properties={**{k:dict(type="string") for k in FIELDS},
                "mode":dict(type="string",enum=MODES),"aspect":dict(type="number")})

INSTRUCTIONS="""先判断实物与使用动作，后决定制作手段。先写产品名称 product（品牌和品名），silhouette 真实外轮廓及部件，aspect 为正视可见高除以宽，material 主材质及表面特性，detail 一眼认得的细节，action 要展示的一个动作，camera 拍摄角度、轴线或轨迹，lighting 怎样通过光线拍出这种材质，sound 与动作相符的声音，evidence 区分实物数据、文字推断、原创概念和未知项。各项简洁中文，每项不超过55字。未知比例填 0。未提供实测资料时不得称为实测。
不得把产品本体替换成它的包装，不得为迁就渲染器修改指定外形。功能性产品优先看独有结构和动作。以辨识点和关键动作为依据选择执行方式 mode。
- box 仅正面规整的硬质长方体纸盒。沿棱线侧移、面间转折、排版肌理，不能凭空开盒。
- jar 仅有宽盖的直筒玻璃罐。用弧面反光、短弧绕行，不能代替饮料易拉罐、细颈瓶、泵头瓶、器具。
- assembly 允许为原创概念产品生成新的三维模型。可由硬质块、细杆、圆柱、椭球、玻璃或发光面组成，并有固定连接或旋转关节的虚构商品，优先选此项。通过部件比例、连接、不同材质和真实旋转自由度表达产品。不能作为已有实物的性能证据。没有精确尺寸可以设计原创概念比例。
- cutout 非上述几何，或要求真实外观，用授权透明商品图保留实际轮廓，限定已有视角、等比取景与局部特写。无图也选此类，交付素材需求。现有实物需要真实背面、开合、运转、液体、穿戴或部件运动证据时选择 custom；虚构概念的简单旋转或发光使用 assembly，列出实拍或模型需求，不能用平面图伪造。
- 仅当明确授权自选产品且需直接做完整样片时，自主选择可用当前几何真实表现的原创商品，先写清商品形态与材质理由，不能违反用户排除项。已有品牌与用户指定商品必须保留。无实物时只能做概念。"""

def validate(profile):
    if not isinstance(profile,dict) or profile.get("mode") not in MODES:
        raise ValueError("缺少产品外形与制作方式。")
    p={"mode":profile["mode"],"revision":2}
    for key in FIELDS:
        v=profile.get(key)
        if not isinstance(v,str) or not v.strip() or len(v)>360:
            raise ValueError("产品分析不完整，请重新生成。")
        p[key]=" ".join(v.split())
    a=profile.get("aspect")
    if type(a) not in (float,int) or not math.isfinite(a) or a<0 or a>100:
        raise ValueError("外形比例无效。")
    p["aspect"]=a
    # Do not stretch a clearly incompatible product to fit a renderer.
    if p["mode"] in ("box","jar") and not .4<=a<=3:
        p["mode"]="cutout"
    return p

def bind(profile, geometry=None, label=False):
    p=validate(profile)
    if p["mode"]=="custom":
        raise ValueError("核心动作需要实拍或专门模型，已保留分镜。请导出执行单并补充实际动作镜头。")
    if p["mode"]=="assembly" and label:
        raise ValueError("多部件商品不能直接使用包装正标。")
    if geometry is not None:
        if label:
            raise ValueError("商品图和包装正标只能选一项。")
        p.update(mode="cutout",aspect=geometry["aspect"],
            silhouette=p["silhouette"][:310]+" · 实测"+geometry["orientation"]+"轮廓",
            evidence="已读取本机商品图的透明轮廓。颜色、文字、材质和功能未自动核实。")
    if p["mode"]=="cutout" and geometry is None:
        raise ValueError("请提供保留真实外形的透明商品 PNG。现有几何不能准确表现该轮廓。")
    return p

def conform(art,profile):
    """Only supported views. Never reinterpret a cutout as the label of a container."""
    mode=profile["mode"]
    if mode not in ("jar","box","cutout","assembly"):
        raise ValueError("当前产品需要专门拍摄或建模。")
    art["shape"]=mode
    art["aspect"]=profile["aspect"]
    for shot in art["shots"]:
        if mode=="cutout" and shot["kind"] not in ("texture","material","atmosphere","impact"):
            shot.update(startAngle=0,endAngle=0)
            if shot["kind"] in ("orbit","array","top"):
                shot["kind"]="hero"
            if shot["motion"] in ("orbit","focus"):
                shot["motion"]="slide"
    return art

if __name__=="__main__":
    import argparse
    cli=argparse.ArgumentParser(description="核对产品形态或输出给导演的分析规范")
    cli.add_argument("profile",nargs="?",type=Path)
    cli.add_argument("--geometry",type=Path)
    args=cli.parse_args()
    try:
        if not args.profile:
            out={"instructions":INSTRUCTIONS,"schema":SHAPE_SCHEMA}
        else:
            load=lambda f:json.loads(f.read_text(encoding="utf-8"))
            out=bind(load(args.profile),load(args.geometry) if args.geometry else None)
        print(json.dumps(out,ensure_ascii=False,indent=2))
    except (ValueError,OSError,KeyError) as e:
        sys.exit(str(e))

