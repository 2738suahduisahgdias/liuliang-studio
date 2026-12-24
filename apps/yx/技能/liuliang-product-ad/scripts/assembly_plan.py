"""Compile a product-agnostic assembly and its articulated camera tracks. Inputs are data only."""
import itertools
import math
import re

def obj(**properties):
    return dict(type="object",properties=properties,required=list(properties),additionalProperties=False)

def enum(values):
    return dict(type="string",enum=values.split())

num={"type":"number"}
def numbers(names):
    return {n:num for n in names.split()}

def schema(spec):
    part=obj(name={"type":"string"},type=enum("box cylinder sphere"),
        **numbers("cx cy cz sx sy sz rx ry rz px py pz angle"),
        color={"type":"string"},material=enum("metal matte gloss glass emissive"),
        parent={"type":"integer"},axis=enum("x y z"))
    shot=spec["properties"]["shots"]["items"]
    fields=shot["properties"]
    fields["kind"]=enum("reveal macro detail hero orbit top final")
    fields["target"]={"type":"integer"}
    fields.update(numbers("elevation zoom0 zoom1 pose0 pose1 power0 power1"))
    shot["required"]=list(fields)
    spec["properties"]["parts"]=dict(type="array",items=part)
    spec["required"].append("parts")
    return spec

GUIDE="""你是工业设计师和三维摄影指导。根据当前概念产品形态、分镜、有效受力关系，从零设计一件可识别、精致、真实可支撑的多部件商品。只构建单一商品原型，全部镜头共用。不把商品改造成包装。所有镜头拍模型本身，无字幕，只有 final 由引擎完成品牌落版。请令产品本身有辨识度、利落的层次和精密做工，用少量亮色或细窄金属饰件作点睛。
坐标右手系，X向画面右、Y向上、Z朝观众，地面 y=0，主体横向居中，正面是+Z，展开状态最长边约2个世界单位。所有部件都用展开或工作姿态的全局坐标定义（pose=0），静止时部件不能悬空。设计 7–16 个部件（最多25）。编号从0按数组顺序。cx cy cz 为几何中心，sx sy sz 是旋转前的完整尺寸（不是半径），rx ry rz 为依次绕局部原点的世界X Y Z旋转，单位度。圆柱轴沿局部Y，转到Z用 rx=90，径向sx与sz相等。长条在 XY 平面从 A 到 B 时，中心取中点，sy=距离，rz=atan2(-(Bx-Ax),By-Ay)的度数。色彩为六位十六进制。表面按材质区分。自发光表面才用 emissive，必须可见并留在结构外表面。glass 表现暗镜面且不透明，不做透明罩。薄细边缘须有足够厚度。保持部件接合处有真实重叠，色块不能盖住关节。
所有部件给 parent，根节点 -1，附属件必须指向编号更小的直接父件。px py pz 是关节实际支点的展开姿态世界坐标，axis 关节轴，angle 是从展开走向收起的有符号总转角，遵循右手法则。固定连接件 angle=0，随父件运动。仅在确有转动的结构使用非零关节。不要重复应用父旋转。先在同一平面推算各关节的折叠角度，注意继承父角度，折叠时不穿桌面。外壳、装饰与功能面随对应父部件。pose0、pose1 是本镜开始结束时的总折叠量，0 表示原始工作状态，1 表示完全收拢；展开动作从1到0，按分镜连续衔接，最后展示工作状态。不要为静物捏造机械运动。power0、power1 为与功能相关的发光部分在本镜起止的亮度 0 到 1。
startAngle 与 endAngle 是相机绕Y轴方位，0度正面，推荐 -55 到 55，elevation 俯视角 3 到 70 度。zoom0 zoom1 为画面起止垂直覆盖的世界高度，越大越远。hero/reveal/orbit/final 以完整主体为主，target=-1，垂直覆盖建议2.2到2.7；macro/detail 的 target 写要聚焦的具体部件序号，覆盖0.45到1.3，避免对准空处。每镜注意姿态与前镜衔接。灯光强调材料，摩擦碰撞和开关声只在确有该动作时选用，克制合成音，无明确发声动作填 none。末镜姿态和相机稳定，侧视约20度。"""

def clamp(x,a,b):
    if type(x) not in (int,float) or not math.isfinite(x):
        raise ValueError("三维参数必须为有限数值。")
    return min(b,max(a,x))

def turn(v,axis,degrees):
    out=list(v)
    i,j=(axis+1)%3,(axis+2)%3
    r=math.radians(degrees)
    c,s=math.cos(r),math.sin(r)
    out[i],out[j]=v[i]*c-v[j]*s,v[i]*s+v[j]*c
    return out

def xyz(p,field):
    return [p[field+c] for c in "xyz"]

def transform(parts,i,v,pose):
    while i!=-1:
        part=parts[i]
        if part["angle"]:
            pivot=xyz(part,"p")
            v=turn([v[k]-pivot[k] for k in range(3)],"xyz".index(part["axis"]),part["angle"]*pose)
            v=[v[k]+pivot[k] for k in range(3)]
        i=part["parent"]
    return v

def cloud(parts):
    corners=[]
    for i,part in enumerate(parts):
        for signs in itertools.product((-.5,.5),repeat=3):
            point=[a*b for a,b in zip(signs,xyz(part,"s"))]
            for ax,angle in enumerate(xyz(part,"r")):
                point=turn(point,ax,angle)
            corners.append((i,[a+b for a,b in zip(point,xyz(part,"c"))]))
    return corners

def compile_art(art,ratio):
    parts=art["parts"]
    if not 1<=len(parts)<=25:
        raise ValueError("概念模型需要 1–25 个部件。")
    for i,p in enumerate(parts):
        if not -1<=p["parent"]<i or type(p["parent"]) is not int:
            raise ValueError("第 %d 个部件的父节点无效。"%(i+1))
        p["color"]=p["color"].strip().lstrip("#")
        if not re.fullmatch("[a-fA-F0-9]{6}",p["color"]):
            raise ValueError("部件颜色无效。")
        for key in "cx cy cz px py pz".split():p[key]=clamp(p[key],-4,4)
        for key in "sx sy sz".split():p[key]=clamp(p[key],.004,4)
        for key in "rx ry rz angle".split():p[key]=clamp(p[key],-360,360)
    points=cloud(parts)
    def extent(pose):
        return [transform(parts,i,q,pose) for i,q in points]
    # Constrain joint travel before a component would dip below the support plane.
    allowed=1.
    ground=min(-.018,min(q[1] for q in extent(0))-.012)
    for j in range(1,65):
        if min(q[1] for q in extent(j/64))<ground:
            allowed=(j-1)/64
            break
    art["safePoseMax"]=allowed
    rw,rh=map(int,ratio.split(":"))
    for scene in art["shots"]:
        for k in ("power0","power1","pose0","pose1"):
            scene[k]=clamp(scene[k],0,1)*(allowed if k.startswith("pose") else 1)
        scene["elevation"]=clamp(scene["elevation"],2,82)
        scene["az0"]=scene["startAngle"]
        scene["az1"]=scene["endAngle"]
        target=scene["target"]
        mid=.5*(scene["pose0"]+scene["pose1"])
        if scene["kind"] in ("detail","macro") and 0<=target<len(parts):
            center=transform(parts,target,xyz(parts[target],"c"),mid)
            near=max(.46,max(xyz(parts[target],"s"))*.53)
        else:
            pts=extent(scene["pose0"])+extent(mid)+extent(scene["pose1"])
            ranges=[(min(row[i] for row in pts),max(row[i] for row in pts)) for i in range(3)]
            center=[(lo+hi)*.5 for lo,hi in ranges]
            near=.65
            for t in (0,.5,1):
                a=scene["az0"]*(1-t)+scene["az1"]*t
                for point in pts:
                    rel=[x-y for x,y in zip(point,center)]
                    vx,vy,_=turn(turn(rel,1,-a),0,scene["elevation"])
                    near=max(near,2.25*abs(vy),2.24*abs(vx)*rh/rw)
        for k,v in zip(("targetX","targetY","targetZ"),center):scene[k]=round(v,5)
        for k in ("zoom0","zoom1"):scene[k]=round(max(near,clamp(scene[k],.25,4.6)),4)
    art["aspect"]=1
    return art

