"""解释有限的三维场景语言。仅借用 Python 语法，绝不把模型文本交给 Python 执行。"""
import ast
import tokenize
import io
import math
import operator
import re

API = """写出可运行的产品专属 source，多行纯代码，Python 语法子集，逐帧从头解释。禁止 import、函数定义、属性、任意调用、推导式、while、分号拼接、代码围栏。赋值、四则、% 和 **、比较、and/or、if/else、列表、下标、for i in range(n)、with group(...) 嵌套可用。sin cos tan atan2 sqrt abs min max floor ceil radians degrees round，三角函数弧度，pi，clamp(v,lo,hi)、mix(a,b,k)、ease(k) 平滑至[0,1]。变量 t=全片秒，q=全片0到1，shot=当前镜序从1起，u=镜内0到1，beat=镜内动作同步点0到1，A B C D=按你为每镜写的四个通道起止值缓动插补的数（可表示角度、行程、亮度等，通道名大写保留）。可用色彩函数 tint("#rrggbb","#rrggbb",k)。
右手坐标，X右，Y高，Z朝观众，地面y=0。物体以底部中心落在原点，最长边约4世界单位。角度均为度，先转局部X，后Y、Z。
box(x,y,z,w,h,d,color,mat,p=0,rx=0,ry=0,rz=0,path=[],uv=[0,0,1,1])
同样签名可换 sphere cylinder cone torus lathe prism loft。位置是中心，w h d是三轴完整尺寸不是半径！color="#rrggbb"，mat只能选 matte metal ceramic rubber paper glow glass print coat。coat 表示有清漆与反光的金属底漆，glass 为透光材质。p为box/prism圆角大小，cone上底/下底，torus管/环半径比。柱、锥、圆环、旋转体轴是Y，面向正面要rx=90。lathe必须path=[(半径0..0.5,高度-0.5..0.5),...]从下到上。prism必须path=[(x,y),...]简单多边形局部XY从-0.5到0.5，沿Z挤出。
流线外壳优先用 loft，沿局部X光滑放样并封端，p控制YZ截面从椭圆0到圆角方形1，默认0.65。path逐项给(X,底Y,顶Y,半深Z)，各值归一化至[-0.5,0.5]，X严格递增，底<顶，半深>0，尖头留0.005。每件2到32截面，每帧共最多240截面。示例 loft(0,.6,0,4,1,1.6,"#74252e","coat",p=.35,path=[(-.5,-.15,.12,.19),(-.46,-.38,.31,.38),(-.28,-.48,.48,.50),(-.09,-.50,.50,.47),(.19,-.46,.37,.45),(.43,-.34,.21,.39),(.5,-.18,.08,.24)])。
根据参考轮廓独立设计侧面上下边与俯视宽度。主壳建议8至16截面，曲率变化处加密，端部逐级收窄，沿长度错开高度峰和宽度峰。弧面建议p=.18到.48。避免连续等宽等高或大平封口造成方盒感。分件沿相邻外壳的弧线贴合，留出拼缝与关节空间。金属涂层用coat，深色玻璃后面保留内构。
with group(x,y,z,rx=0,ry=0,rz=0): 缩进绘制子件，原点在父系(x,y,z)，围绕这个锚点整体转动。不要写end。最多240件。旋转对称物体须做出可见随动标志。
如需贴标，自行设计一张印刷图，用 ink_rect(x0,y0,x1,y1,color)、ink_oval(x0,y0,x1,y1,color)、ink_poly([(x,y),...],color)、ink_text(x,y,字号,"短文",color) 画在1000×1000平面，左上角原点，文字居中，首次预演帧生成。mat="print"的box/prism正Z面接收图，uv可指定其局部区域[u0,v0,u1,v1]。切片印刷应保持图案连续。"""
API+="\n上限按循环全部展开后计算，每帧几何体不超过240件，全部 ink_* 绘制不超过250层，轮廓每件最多160点，总计6000点。密集纹理可复用图案或缩减格数，多留20%的余量。不得覆写A B C D。"
SHAPES=set("box cylinder sphere cone prism lathe torus loft".split())
MATERIAL=set("matte metal ceramic rubber paper glow glass print coat".split())
OPS={ast.Add:operator.add,ast.Sub:operator.sub,ast.Mult:operator.mul,ast.Div:operator.truediv,
     ast.Mod:operator.mod,ast.FloorDiv:operator.floordiv,ast.Pow:math.pow}
CMP={ast.Lt:operator.lt,ast.LtE:operator.le,ast.Gt:operator.gt,ast.GtE:operator.ge,ast.Eq:operator.eq,ast.NotEq:operator.ne}
def clamp(x,lo=0.,hi=1.):return max(lo,min(hi,x))
def mix(a,b,k):return a+(b-a)*k
def ease(t):
    t=clamp(t)
    return t*t*(3.-2.*t)
def num(x):
    if type(x) not in (int,float,bool) or not -1e7<=x<=1e7:raise ValueError("数字超限")
    return float(x)
def color(x):
    if not isinstance(x,str) or not re.fullmatch("#?[0-9a-fA-F]{6}",x):raise ValueError("颜色需要六位十六进制")
    return x[-6:]
def tint(x,y,k):
    a,b=color(x),color(y)
    return '#'+''.join('%02x'%round(mix(int(a[i:i+2],16),int(b[i:i+2],16),clamp(k))) for i in (0,2,4))
FUNCS={k:getattr(math,k) for k in "sin cos tan sqrt atan2 radians degrees ceil floor".split()}
FUNCS.update(abs=abs,round=round,min=min,max=max,clamp=clamp,mix=mix,ease=ease)
def rot(x=0,y=0,z=0):
    a,b,c=map(math.radians,(x,y,z))
    A,B,C=map(math.cos,(a,b,c))
    D,E,F=map(math.sin,(a,b,c))
    return (C*B,C*E*D-F*A,C*E*A+F*D,F*B,F*E*D+C*A,F*E*A-C*D,-E,B*D,B*A)
def transform(m,v,offset=(0,0,0)):
    return tuple(sum(m[3*i+j]*v[j] for j in range(3))+offset[i] for i in range(3))
def compose(m,n):
    return tuple(sum(m[i*3+k]*n[k*3+j] for k in range(3)) for i in range(3) for j in range(3))
def points(path,limit):
    if type(path)!=list or len(path)>160:raise ValueError("轮廓点数上限160")
    out=[(num(x),num(y)) for x,y in path]
    if any(max(abs(x),abs(y))>limit for x,y in out):raise ValueError("轮廓坐标超限")
    return out

def sections(path):
    """Pack each normalized section as two profile pairs for the mesh stream."""
    if type(path) != list or not 2 <= len(path) <= 32:
        raise ValueError("loft 需要2至32个截面 (X,底Y,顶Y,半深Z)")
    out=[]
    last=-1.
    for row in path:
        if type(row)!=list or len(row)!=4:
            raise ValueError("loft 截面为 (X,底Y,顶Y,半深Z)")
        x,lo,hi,z=map(num,row)
        if not (-.5<=x<=.5 and x-last>=.0001):
            raise ValueError("loft X 在[-0.5,0.5]内严格递增，最小间距0.0001")
        if not (-.5<=lo<hi<=.5 and hi-lo>=.0001 and .0001<=z<=.5):
            raise ValueError("loft 需 -0.5≤底Y<顶Y≤0.5，厚度与半深至少0.0001，半深≤0.5")
        out.extend(((x,lo),(hi,z)))
        last=x
    return out

class Model:
    def __init__(self,source):
        if not isinstance(source,str) or len(source)>18000:raise ValueError("场景源码过长")
        tree=ast.parse(source)
        if any(token.string==";" for token in tokenize.generate_tokens(io.StringIO(source).readline)):
            raise ValueError("请将每条命令分行书写")
        self.tree=tree.body
    def frame(self,**variables):
        self.env=dict(variables,pi=math.pi)
        self.parts=[]
        self.prints=[]
        self.transform=((0,0,0),rot())
        self.cost=0
        self.vertices=0
        self.sections=0
        try:
            self.run(self.tree)
        except Exception as e:
            raise ValueError(f"第{self.line}行 {str(e)[:150]}") from e
        if not self.parts:raise ValueError("模型为空")
        return self.parts
    def tick(self,node):
        self.cost+=1
        if self.cost>40000:raise ValueError("计算量超限")
        self.line=node.lineno
    def value(self,n):
        self.tick(n)
        if isinstance(n,ast.Constant):
            if isinstance(n.value,str) and len(n.value)<=100:return n.value
            return num(n.value)
        if isinstance(n,ast.Name):return self.env[n.id]
        if isinstance(n,(ast.Tuple,ast.List)):
            if len(n.elts)>200:raise ValueError("列表过长")
            return [self.value(x) for x in n.elts]
        if isinstance(n,ast.Subscript):
            v=self.value(n.value)
            if type(v)!=list:raise ValueError("只允许列表下标")
            return v[int(num(self.value(n.slice)))]
        if isinstance(n,ast.IfExp):return self.value(n.body if self.value(n.test) else n.orelse)
        if isinstance(n,ast.UnaryOp):
            x=num(self.value(n.operand))
            return {ast.USub:-x,ast.UAdd:x,ast.Not:not x}[type(n.op)]
        if isinstance(n,ast.BinOp):
            return num(OPS[type(n.op)](num(self.value(n.left)),num(self.value(n.right))))
        if isinstance(n,ast.Compare):
            a=self.value(n.left)
            for op,b in zip(n.ops,n.comparators):
                b=self.value(b)
                if isinstance(a,list) or isinstance(b,list):raise ValueError("只比较数字和字符串")
                if not CMP[type(op)](a,b):return False
                a=b
            return True
        if isinstance(n,ast.BoolOp):
            return (all if isinstance(n.op,ast.And) else any)(bool(self.value(x)) for x in n.values)
        if isinstance(n,ast.Call) and isinstance(n.func,ast.Name) and not n.keywords:
            args=[self.value(x) for x in n.args]
            if n.func.id=="tint":return tint(*args)
            v=[num(x) for x in args]
            if n.func.id=="round" and len(v)==2:v[1]=int(clamp(v[1],-10,10))
            return num(FUNCS[n.func.id](*v))
        raise ValueError("未允许的表达式 "+type(n).__name__)
    def args(self,c):
        if not isinstance(c,ast.Call) or not isinstance(c.func,ast.Name):raise ValueError("只允许场景命令")
        if any(k.arg is None for k in c.keywords):raise ValueError("禁止展开参数")
        return c.func.id,[self.value(x) for x in c.args],{k.arg:self.value(k.value) for k in c.keywords}
    def group(self,x,y,z,rx=0,ry=0,rz=0):
        o,r=self.transform
        return transform(r,list(map(num,(x,y,z))),o),compose(r,rot(*map(num,(rx,ry,rz))))
    def shape(self,kind,x,y,z,w,h,d,color,mat,p=None,rx=0,ry=0,rz=0,path=None,uv=None):
        if len(self.parts)>=240:raise ValueError("几何体超过240件，需减少重复结构或改为印刷纹理")
        if mat not in MATERIAL:raise ValueError("材质无效")
        pos,matrix=self.group(x,y,z,rx,ry,rz)
        size=tuple(map(num,(w,h,d)))
        if min(size)<.00005 or max(size)>30 or max(map(abs,pos))>50:raise ValueError("部件位置或尺寸越界")
        if p is None:p=.65 if kind=="loft" else 0
        if kind=="loft":
            if not 0<=num(p)<=1:raise ValueError("loft 的截面方正度 p 须在0到1之间")
            path=sections(path)
            self.sections+=len(path)//2
            if self.sections>240:raise ValueError("loft 每帧最多240个截面")
        else:path=points(path or [],.51)
        self.vertices+=len(path)
        if self.vertices>6000:raise ValueError("轮廓点总量过多")
        if kind=="lathe" and (len(path)<2 or any(x<0 for x,y in path)):raise ValueError("缺少有效的旋转轮廓")
        if kind=="lathe" and (path[-1][1]<=path[0][1] or any(a[1]>b[1] for a,b in zip(path,path[1:]))):
            raise ValueError("旋转轮廓必须自下而上")
        if kind=="prism":
            if path and path[0]==path[-1]:path.pop()
            if len(path)<3 or abs(sum(x*v-y*u for (x,y),(u,v) in zip(path,path[1:]+path[:1])))<1e-8:
                raise ValueError("多边形面积无效")
        uv=list(map(num,[0,0,1,1] if uv is None else uv))
        if len(uv)!=4 or not all(-.001<=x<=1.001 for x in uv):raise ValueError("uv范围0..1")
        self.parts.append((kind,pos,size,matrix,hex_color(color),mat,clamp(num(p),0,2),path,uv))
    def ink(self,name,*a):
        if len(self.prints)>=250:raise ValueError("印刷图层超过250层，需降低循环次数或减少 ink_* 调用")
        paint='#'+color(a[-1])
        if name=='ink_poly':
            xy=points(a[0],3000)
            if len(xy)<3:raise ValueError('印刷轮廓不完整')
        elif name=='ink_text':
            x,y,s,text=a[:-1]
            if type(text)!=str:raise ValueError('印刷文字格式不符')
            xy=(num(x),num(y),clamp(num(s),2,400),text[:40])
        elif name in ('ink_rect','ink_oval') and len(a)==5:
            xy=[clamp(num(v),-3000,3000) for v in a[:-1]]
        else:raise ValueError('印刷命令无效')
        self.prints.append((name,xy,paint))
    def assign(self,n,v):
        if isinstance(n,ast.Name) and not n.id.startswith('_') and n.id not in ('A','B','C','D'):self.env[n.id]=v
        elif isinstance(n,(ast.Tuple,ast.List)) and type(v)==list and len(n.elts)==len(v):
            for child,x in zip(n.elts,v):self.assign(child,x)
        else:raise ValueError("仅允许变量赋值")
    def run(self,body):
        for n in body:
            self.tick(n)
            if isinstance(n,ast.Assign):
                value=self.value(n.value)
                for target in n.targets:self.assign(target,value)
            elif isinstance(n,ast.AugAssign):
                self.assign(n.target,num(OPS[type(n.op)](num(self.value(n.target)),num(self.value(n.value)))))
            elif isinstance(n,ast.For) and not n.orelse:
                name,a,kw=self.args(n.iter)
                if name!='range' or kw:raise ValueError('循环仅支持range')
                seq=range(*(int(num(x)) for x in a))
                if len(seq)>240:raise ValueError('循环次数过多')
                for i in seq:
                    self.assign(n.target,i)
                    self.run(n.body)
            elif isinstance(n,ast.If):self.run(n.body if self.value(n.test) else n.orelse)
            elif isinstance(n,ast.With) and len(n.items)==1 and not n.items[0].optional_vars:
                name,a,kw=self.args(n.items[0].context_expr)
                if name!='group':raise ValueError('仅允许group')
                previous=self.transform
                self.transform=self.group(*a,**kw)
                self.run(n.body)
                self.transform=previous
            elif isinstance(n,ast.Expr):
                name,a,kw=self.args(n.value)
                if name in SHAPES:self.shape(name,*a,**kw)
                elif name.startswith('ink_'):self.ink(name,*a,**kw)
                else:raise ValueError('未知场景命令 '+name)
            else:raise ValueError('未允许的语句 '+type(n).__name__)
hex_color=color

def describe(parts,header):
    line=[str(len(parts))+' '+' '.join(map(str,header))]
    for kind,pos,size,matrix,rgb,mat,p,path,uv in parts:
        values=' '.join('%.7g'%x for x in (*pos,*size,*matrix))
        spec=f'{kind} {values} {rgb} {mat} {p} {len(path)}'
        if path:spec+=' '+' '.join('%.7g %.7g'%xy for xy in path)
        if mat=='print':spec+=' '+' '.join(map(str,uv))
        line.append(spec)
    return ('\n'.join(line)+'\n').encode('ascii')
