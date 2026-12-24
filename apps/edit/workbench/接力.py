"""在第二阶段接力动画基础上，以映序的「注意力弹跳」为动作参考，为重音增加落地形变与回稳。"""
import functools, glob, json, math, os, subprocess, sys
from pathlib import Path
from PIL import Image as I, ImageFont as F, ImageDraw as D, ImageFilter as B

ROOT=Path(__file__).resolve().parent
C=json.loads((ROOT/'动效.json').read_text())
W,H=1080,528
cn=os.environ.get('CJK_FONT') or glob.glob('/System/Library/AssetsV2/*/*/AssetData/PingFang.ttc')[0]
latin=os.environ.get('LATIN_FONT','/System/Library/Fonts/Avenir Next.ttc')
cnindex=int(os.environ.get('CJK_INDEX',11))
icons=[]
for name in C['图标']:
    a=I.open(ROOT/'图标'/name).convert('RGBA')
    icons.append(a.crop(a.getbbox()))
def blank(w=W,h=H):
    return I.new('RGBA',(w,h))
def smooth(x):
    x=min(1,max(0,x))
    return x*x*(3-2*x)
def blend(a,b,k):
    return a+(b-a)*k
def put(stage,tile,x,y,alpha=1):
    if alpha<=0:return
    if alpha<1:
        tile=tile.copy()
        tile.putalpha(tile.getchannel('A').point(lambda n:round(n*alpha)))
    stage.alpha_composite(tile,(round(x-tile.width/2),round(y-tile.height/2)))
def shadow(tile,dx,dy,r,a):
    border=int(r*3+abs(dx)+abs(dy))
    s=blank(tile.width+border*2,tile.height+border*2)
    s.paste((4,6,19,a),(border+dx,border+dy,border+dx+tile.width,border+dy+tile.height),tile.getchannel('A'))
    s=s.filter(B.GaussianBlur(r))
    s.alpha_composite(tile,(border,border))
    return s
@functools.lru_cache(maxsize=100)
def icon(i,p):
    return shadow(icons[i].resize((p,p),I.Resampling.LANCZOS),0,8,9,146)
@functools.lru_cache(maxsize=240)
def text(s,pt,col,zh=False,lean=False):
    font=F.truetype(cn if zh else latin,pt*2,index=cnindex if zh else 0)
    x0,y0,x1,y1=font.getbbox(s)
    b=blank(x1-x0+20,y1-y0+16)
    D.Draw(b).text((10-x0,8-y0),s,font=font,fill=col,stroke_width=round(pt*.04) if zh else 0)
    if lean:
        b=b.transform((b.width+28,b.height),I.Transform.AFFINE,(1,.14,-27,0,1,0),resample=I.Resampling.BICUBIC)
    b=b.resize((b.width//2,b.height//2),I.Resampling.LANCZOS)
    return shadow(b,0,3,4,180)
def flare(r,col):
    t=blank(r*2,r*2)
    D.Draw(t).polygon([(r,0),(1.19*r,.81*r),(2*r,r),(1.19*r,1.19*r),(r,2*r),(.81*r,1.19*r),(0,r),(.81*r,.81*r)],fill=col)
    return t
shade=blank()
g=D.Draw(shade)
for y in range(H):
    g.line((0,y,W,y),(8,15,26,round((190+14*smooth(y/230))*(1-smooth((y-346)/179)))))
X=[217,540,863]
beats=C['重音']
def frame(f):
    a=blank()
    def t(start,span):return smooth((f-start)/span)
    end=C['退场']
    wrap=C['合排'] or 228
    opacity=t(0,12)*(1-t(end,11))
    if not opacity:return a
    put(a,shade,W/2,H/2,opacity)
    for i,b in enumerate(beats):
        col=C['文字颜色'][i]
        start=C['入场'][i]
        release=beats[i+1]-13 if i<2 else wrap
        opened=t(start,12)
        focus=t(b-10,10)*(1-t(release,11))
        high=math.exp(-((f-b)/3.7)**2)
        anyfocus=t(beats[0]-10,10)*(1-t(wrap,11))
        rest=max(0,anyfocus-focus)
        x=X[i]+(1-i)*31*focus
        alpha=opened*(1-t(end+i*2,7))
        p=round((168+43*focus+17*high-38*rest)*(.72+.28*opened))
        y=198-15*focus+9*rest-52*(1-opened)+21*t(end+i*2,7)
        y+=math.sin(math.pi*opened)*11-6*high-6*focus*math.sin((f-b)*.074)**2
        tile=icon(i,p)
        # 按每个软件名的真人重音固定触地帧。只动图标，不挤压文字或人物。
        if C.get('动作参考')=='shotcraft-attention-bounce':
            phase=f-b
            if -10<=phase<0:
                u=(phase+10)/10
                y-=29*4*u*(1-u)
            elif 0<=phase<10:
                u=phase/10
                y-=9*4*u*(1-u)
            squash=.087*math.exp(-.5*(phase/1.62)**2)-.038*math.exp(-.5*((phase+4.8)/2)**2)-.031*math.exp(-.5*((phase-4.6)/1.95)**2)
            tile=tile.resize((round(tile.width*(1+squash)),round(tile.height*(1-squash))),I.Resampling.LANCZOS)
            y+=.46*p*squash
        angle=(1-i)*-7*math.sin(math.pi*opened)+(5-3*i)*math.sin(math.pi*t(b-8,11))
        if abs(angle)>.1:tile=tile.rotate(angle,resample=I.Resampling.BICUBIC)
        put(a,tile,x,y,alpha*(1-.34*rest))
        for k,(dx,dy,r) in enumerate(((1,-.71,16),(.79,-1,8),(-1.02,.54,10))):
            q=t(b-4+k,16)
            if 0<q<1:
                rad=round(r*math.sin(math.pi*q)**.65)
                if rad:put(a,flare(rad*3,col).resize((rad*2,rad*2),I.Resampling.LANCZOS),x+dx*(116+56*q),y+dy*(95+38*q),alpha)
        pt=round(48+6*focus-6*rest)
        put(a,text(C['名称'][i],pt,'#ffffff'),x,328+17*(1-opened),alpha*(1-.22*rest))
        # 角色字逐个翻出，再回到对应软件下方。
        reveal=t(b-5,8)
        retire=t(release-1,8)
        hero=1-retire
        if hero*reveal>0:
            j=blank()
            for k,ch in enumerate(C['角色'][i]):
                rise=t(b-5+k,8)
                put(j,text(ch,74,'#ffffff' if k<2 else col,True,True),540+76*(k-2),418+73*(1-rise)-69*retire,alpha*rise*hero)
            a.alpha_composite(j.crop((0,371,W,479)),(0,371))
            d=D.Draw(j:=blank(W*2,210))
            w=t(b-3,9)
            for side in (-1,1):
                for k in range(3):
                    xx=(540+side*(225+18*k+51*(1-w)))*2
                    lift=round(10*math.sin((f-b-k*2)*.21)*math.exp(-((f-b-19)/24)**2))
                    d.polygon([(xx+15,76+lift),(xx+36,76+lift),(xx+2,134+lift),(xx-19,134+lift)],fill=col)
            put(a,j.resize((W,105),I.Resampling.LANCZOS),540,419,alpha*reveal*hero)
        lineup=t(wrap+3,8)
        if lineup: put(a,text(C['角色'][i],49,col,True),X[i],407+20*(1-lineup),alpha*lineup)
    return a
def render(out):
    cmd=['ffmpeg','-nostdin','-loglevel','error','-n','-f','rawvideo','-pix_fmt','rgba','-s',f'{W}x{H}','-framerate','30','-i','pipe:0','-vf','format=argb,pad=1080:1920:0:0:color=black@0','-an','-c:v','qtrle','-pix_fmt','argb',str(out)]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as p:
        for f in range(228):p.stdin.write(frame(f).tobytes())
        p.stdin.close()
        if p.wait():raise RuntimeError("渲染失败")
if __name__=='__main__':
    render(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'叠加.mov')
