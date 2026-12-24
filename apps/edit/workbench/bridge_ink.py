"""局部涌浪透明层。以原工程 wake.h 的双波脊/滞后推进和 eruption.h 的抛物线为参考。
使用成片时码，重复抽同一帧不依赖前后顺序。只在子进程内依赖 Pillow。
"""
from math import cos, exp, pi, sin
from random import Random
import sys
from PIL import Image, ImageDraw


def smooth(u):
    u = min(1., max(0., u))
    return u*u*(3-2*u)


def bell(v):
    return exp(-v*v)


# 固定各水珠起点、发射速度和光泽相位。由出生时刻积分，禁止逐帧重掷。
R = Random(27071)
DROPS = [tuple(R.random() for _ in range(8)) for i in range(700)]
CELADON, SILK, GOLD = (127, 228, 202), (236, 255, 222), (255, 219, 121)


def paint(t, mode, strength, x, y, edge):
    # 画心与龙须留出通道。三种机位仅改变投影，透明层始终独立。
    img = Image.new('RGBA', (2560, 960))
    ctx = ImageDraw.Draw(img)
    burst = mode == 'mountain' and t < 3.9
    if mode == 'mountain':
        edge *= smooth(abs(t-3.90)/.23)
    if burst:
        edge *= smooth((t-1.36)/.30) * (1-.84*smooth((t-2.29)/1.36))
    if edge < .003:
        return img
    factor = (.69, .90, 1.08)[strength-1]
    local = mode == 'point'
    origin = min(360, max(0, int(y*1080)-390)) if local else 360
    s = 4/3  # 以 1920 × 1080 画框作图，送入 FFmpeg 缩采样。
    for side in (-1, 1):
        line_weight = 1.
        sink = 0.
        phase = t*5.2 + side*.83
        if local:
            cx, base, span, rise = x*1920, y*1080+70, 325, 145
            shift, pitch = 22, 40
        elif burst:
            cx, base, span, rise = 959, 950, 640, 224
            shift, pitch = 75, 15
        else:
            cx, base, span, rise = 960, 1065, 770, 152
            shift, pitch = 413, 63
            base += 24*side*sin(1.8*t) + 20*cos(3.21*t)
            if mode == 'mountain':
                # 本片手工锚点。4.10–4.85 秒龙首下潜，先收水膜再起浪；
                # 5.5 秒左金须向外舒开，压低近侧水脊，靠近廊桥时收势。
                rise *= .69+.57*bell((t-5.14)/.56)+.32*bell((t-6.42)/.41)
                base += 70*smooth((t-7.04)/.78)
                dive = 1-smooth((t-4.52)/.37)
                whisker = bell((t-5.44)/.35) if side < 0 else .44*bell((t-5.60)/.34)
                line_weight = (1-.94*dive)*(1-.49*whisker)
                sink = 77*dive+52*whisker
                shift += 58*smooth((t-4.45)/.48)
        span *= 1+.095*cos(phase*.69)
        rise *= factor*(1+.15*sin(phase)+.11*cos(phase*1.73))
        def pos(u, h, airborne=False):
            return ((cx+side*(shift+span*u))*s,
                    (base-pitch*u-h-origin+(0 if airborne else sink))*s)

        def ink(colour, opacity):
            return colour + (min(255, int(opacity*edge*factor*line_weight)),)

        # 三道错峰弧形水膜。重力回落，纹理沿波峰传播，飞白留出间断。
        for layer in (2, 1, 0):
            angle = phase - layer*1.35
            travel = .98+.12*sin(angle*.68)-.063*layer
            elevation = rise*(1-.23*layer)
            fragments = []
            for j in range(85):
                k = j/84
                arc = 4*k*(1-k)
                u = (k+.23*k*k)*travel + .060*layer
                curl = sin(16*k-angle)+.44*cos(35*k-1.81*angle)+.23*sin(66*k-4*angle)
                h = elevation * (arc*(.82+.32*k+.073*curl)+.055*sin(k*pi*3-angle))
                fragments.append((u, h, arc, curl))
            def stroke(v):
                return [pos(u, h-(v*arc)*(elevation*.47+curl*4)-layer*28)
                        for u, h, arc, curl in fragments]
            top = stroke(0)
            ctx.polygon(top + stroke(1.3)[::-1], ink((20, 96, 110), 79))
            ctx.polygon(top + stroke(.74)[::-1], ink((61, 170, 163), 81))
            ctx.polygon(top + stroke(.19)[::-1], ink(CELADON, 121))
            for j in range(8):
                pts = stroke(j*.185)
                if j == 0:
                    ctx.line(pts, ink(SILK, 176), 2, 'curve')
                else:
                    ctx.line(pts[4*j:80-j], ink(CELADON if j%2 else SILK, 132-j*11), 2, 'curve')
                for q in range(2):
                    k = int((13*j + q*48 + 24*t) % 104)
                    if k > 6 and k < 83:
                        ctx.line(pts[k-6:k+1], ink(SILK, 196), 3, 'curve')
            # 游丝弧线，以轻重和长短衔接至飞散的水珠。
            for j in range(5):
                height = elevation*(1.02+j*.097+.053*sin(angle*1.4+j))
                reach = travel*(1.12-.064*j)
                pts = []
                for m in range(72):
                    k = m/71
                    u = (k+.24*k*k)*reach+.056*layer+.02*j
                    arc = 4*k*(1-k)
                    h = height*arc*(1+.016*cos(21*k-angle+j*.57))
                    pts.append(pos(u, h-layer*28))
                ctx.line(pts[4:65-6*j], ink(SILK if j%2 == 1 else CELADON, 152-13*j), 2)
                ctx.line(pts[12+j:19+j], ink(SILK, 180), 3)
        # 水面回纹沿投影扩散，尽量不压实水底的山影。
        for j in range(15):
            v = (t*.7+j/15) % 1
            crest = [pos(k/110+v*.34, 24*sin(k*.038+phase*.45)-110*v+38+2*cos(k*.29-phase))
                     for k in range(63)]
            ctx.line(crest, ink(SILK if j%3 else GOLD, 130*sin(pi*v)), 2)

        # 三个纵深层的青玉水珠和少量金箔，飞行末段拖出速度方向的短笔触。
        line_weight = .55+.45*line_weight
        for r, a, b, c, d, e, f, g in DROPS[:260+strength*135]:
            age = ((t + r*2.12 + side*.34) / (.68 + .6*c)) % 1
            u = a*.34 + age*(.47 + .74*b) + .095*sin(2.12*r)
            height = rise*(.19+1.82*d)*(1.08-.3*b)
            h = 4*age*(1-age)*height + 75*(e-.62)
            px, py = pos(u, h, airborne=True)
            if px < -20 or px > img.width+20 or py < 0 or py > img.height:
                continue
            gilt = g < .14
            light = .58 + .42*cos(t*(7+g*13)+r*83)**2
            alpha = (280 if gilt else 225)*light*smooth(age*8)*smooth((1-age)*6)
            width = 1+int(5*f**3+(1 if gilt else 0))
            vx = side*span*(.47+.74*b)
            vy = -4*height*(1-2*age)
            trail = .0038+.013*f**3
            col = GOLD if gilt else SILK if e < .57 else CELADON
            ctx.line((px-vx*trail, py-vy*trail, px, py), ink(col, .69*alpha), width)
            rad = width*.78
            ctx.ellipse((px-rad, py-rad, px+rad, py+rad), ink(col, alpha))
            if gilt and width >= 3:
                ctx.ellipse((px-1.4, py-1.4, px+1.4, py+1.4), ink(SILK, alpha))
    return img


if __name__ == '__main__':
    mode, time, fps, frames, strength, x, y = sys.argv[1:]
    for i in range(int(frames)):
        fade = smooth(min(i, int(frames)-1-i) / min(.17*float(fps), .23*int(frames)))
        frame = paint(float(time)+i/float(fps), mode, int(strength), float(x), float(y), fade)
        sys.stdout.buffer.write(frame.tobytes())
