"""Articulated hard-surface product stage. Headless OpenGL. Only returns pixels to studio.py."""
import math
from functools import lru_cache
import numpy as np
from scipy.spatial.transform import Rotation
from scipy.interpolate import PchipInterpolator
import moderngl as gl

VERT="""#version 330
in vec3 pos,normal;
in vec2 meta;
out vec3 N,P,L;
flat out int material;
uniform mat4 leafA,leafB;
uniform vec3 camera;
uniform float aspect;
void main(){
 mat4 m=meta.x<0. ? leafA:leafB;
 vec4 q=m*vec4(pos,1.);
 float w=4.4-q.z;
 gl_Position=vec4(q.x*camera.z/aspect+camera.x*w,q.y*camera.z+camera.y*w,-q.z,w);
 N=mat3(m)*normal;P=q.xyz;L=pos;material=int(meta.y+.1);
}
"""
FRAG="""#version 330
in vec3 N,P,L;
flat in int material;
out vec4 outC;
uniform sampler2D film;
uniform vec4 view;
uniform float now,press,preview;
float circle(vec2 p,float r){return 1.-smoothstep(r-.0017,r+.0017,length(p));}
float rd(vec2 p,vec2 b,float r){vec2 a=abs(p)-b+r;return length(max(a,0.))+min(max(a.x,a.y),0.)-r;}
float ease(float q){return exp(-q*q);}
vec3 metal(vec3 r){
 float b=.62+.18*r.y+.17*r.x+.12*sin(4.*r.x+2.*r.z);
 b+=.63*ease((r.y+.24*r.x-.47)*14.)+.4*ease((r.x+.72)*18.)-.45*ease((r.y+.44)*13.)-.36*ease((r.x-.62)*8.);
 return vec3(b)*vec3(.96,.98,1.)+vec3(.08,.036,.01)*max(0.,r.x);
}
void main(){
 vec3 n=normalize(N),v=normalize(vec3(0,0,4.4)-P);
 vec3 r=reflect(-v,n);
 float fres=pow(1.-abs(dot(v,n)),3.);
 float rim=ease((r.x+.45*r.y+.4)*11.);
 int k=material;vec3 c=metal(r);
 if(k==1)c=c*.31+.65+vec3(.028,.01,0.);
 if(k==2)c=.025+.072*c;
 if(k==3||k==4){
   bool outside=k==4;
   vec2 xy=outside?vec2(-L.x-.4115,L.y):L.xy;
   vec2 halfsize=vec2(outside?.384:.797,.562);
   float d=rd(xy,halfsize,.087);
   vec2 uv=vec2(xy.x,-xy.y)/(2.*halfsize)+.5;
   vec2 src=(uv-.5)*view.zw*vec2(outside?-.69:1.419,1.)+view.xy;
   vec3 image=texture(film,clamp(src,0.,1.)).rgb;
   image=pow(image,vec3(.88))*1.055;
   vec3 glass=vec3(.028,.046,.085);
   if(outside){
     float w=sin(uv.y*4.+uv.x*4.+now*.56)*.19+uv.y;
     vec3 wallpaper=mix(vec3(.16,.34,.99),vec3(.98,.78,.64),smoothstep(.06,.75,w));
     wallpaper=mix(wallpaper,vec3(.86,.91,1.),.79*ease((w-.35)*10.));
     image=mix(wallpaper,image,preview);
   }else{
     vec2 q=xy-vec2(.672,0.);
     image=mix(image,vec3(.08,.09,.12),.30*(1.-smoothstep(.034,.038,rd(q,vec2(.074,.252),.059))));
     image=mix(image,vec3(1.),circle(q,.058)+.82*(circle(q,.069)-circle(q,.064)));
     vec2 ico=q-vec2(0.,.151);
     image=mix(image,mix(vec3(.94),vec3(.98,.78,.25),press),circle(ico,.042+press*.009));
     float a=abs(rd(ico-vec2(-.009,0),vec2(.009,.013),.003));
     float b=abs(rd(ico-vec2(.011,0),vec2(.009,.013),.003));
     image=mix(image,glass,1.-smoothstep(.0014,.003,min(a,b)));
     image=mix(image,vec3(1.),(circle(ico,.055+press*.036)-circle(ico,.052+press*.036))*4.*press*(1.-press));
     image=mix(image,vec3(.99),circle(q+vec2(0.,.15),.029));
   }
   c=mix(glass,image,1.-smoothstep(-.0015,.001,d));
   if(outside)c=mix(c,vec3(.012,.014,.024),1.-smoothstep(-.001,.001,rd(xy-vec2(0.,.514),vec2(.091,.022),.022)));
   if(!outside)c*=1.-.047*ease(xy.x*86.);
   c+=.05*rim+.20*fres+.013*metal(r);
 }
 if(k==5||k==6){
   vec2 q=(L.xy-vec2(k==5?.669:.422,.434))/.092;
   float a=length(q),h=atan(q.y,q.x);
   c=vec3(.023,.032,.062)+vec3(.042,.066,.115)*(.5+.5*cos(h*2.+r.x*4.));
   c+=vec3(.09,.10,.14)*ease((a-.89)*48.)+.047*ease((a-.62)*29.);
   c*=.23+.77*smoothstep(.32,.40,a);
   c+=vec3(.16,.32,.68)*ease(length(q+vec2(.19,.22)+r.xy*.30)*8.);
   c+=vec3(.48,.22,.64)*ease(length(q-vec2(.18,.21)+r.xy*.23)*11.);
   c+=.6*ease(length(q-vec2(.43,.54)+r.xy*.08)*16.);
 }
 if(k==7)c=vec3(1.,.96,.86)*(.92+.08*cos(length(L.xy-vec2(.143,.434))*600.));
 if(k==8){
    c=vec3(.927,.94,.963)+.055*n.y+.03*rim+.03*r.x-.18*ease((L.y-.29)*43.);
    vec2 q=vec2(.410-L.x,L.y+.02)*8.;
    float fruit=min(length((q-vec2(-.206,.009))*vec2(1.,.86))-.475,length((q-vec2(.206,.009))*vec2(1.,.86))-.475);
    fruit=max(fruit,.26-length(q-vec2(.709,.187)));
    float leaf=length(vec2(.75*q.x+.66*(q.y-.74),-.66*q.x+.75*(q.y-.74))*vec2(1.,2.35))-.233;
    c=mix(c,metal(r)*.49+.34,1.-smoothstep(-.008,.008,min(fruit,leaf)));
 }
 if(k==9)c*=.42;
 outC=vec4(clamp(c,0.,1.),1.);
}
"""
BGV="""#version 330
out vec2 uv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,.998,1.);}
"""
BGF="""#version 330
in vec2 uv;out vec4 C;
uniform sampler2D light;
uniform float t,shadow,aspect;
uniform vec2 center;
void main(){
 vec2 p=uv;float l=texture(light,vec2(p.x,1.-p.y)).r;
 float w=sin(p.x*4.1+1.4*t+2.7*p.y)*.18+p.y+.42*l;
 vec3 c=mix(vec3(.77,.856,.99),vec3(.984,.968,.948),smoothstep(.10,1.,w));
 c=mix(c,vec3(.99,.795,.716),.55*smoothstep(.9,1.54,w)*smoothstep(.18,1.,p.x));
 c+=.042*sin((l*.5+p.x*.4+p.y*.2+t*.12)*5.)+.04*l;
 vec2 q=(p-center)*vec2(aspect,1.);
 c-=vec3(.17,.15,.114)*exp(-q.x*q.x*9.-q.y*q.y*492.)*shadow;
 C=vec4(c,1.);
}
"""
def shell(side,kind,x,y,z,w,h,d,r,b=.004):
    """Closed, beveled rounded solid, Y up, dimensions in 100 mm units."""
    rings=[]
    for top in (-1,1):
        for a in ([90,60,30,0] if top<0 else [0,30,60,90]):
            a=math.radians(a);layer=[]
            for j in range(4):
                for u in np.linspace(j*math.pi/2,(j+1)*math.pi/2,14):
                    co,si=math.cos(u),math.sin(u)
                    rad=r-b*(1-math.cos(a))
                    X=x+(1 if j in (0,3) else -1)*(w/2-r)+co*rad
                    Y=y+(1 if j<2 else -1)*(h/2-r)+si*rad
                    layer.append([X,Y,z+top*(d/2-b+b*math.sin(a)),co*math.cos(a),si*math.cos(a),top*math.sin(a),side,kind])
            rings.append(layer)
    rows=[]
    for a,b1 in zip(rings,rings[1:]):
        for i in range(len(a)):rows.extend((a[i-1],a[i],b1[i],a[i-1],b1[i],b1[i-1]))
    for top,a in [(-1,rings[0]),(1,rings[-1])]:
        for i in range(len(a)):rows.extend(([x,y,z+top*d/2,0,0,top,side,kind],a[i-1],a[i]))
    return rows

@lru_cache(maxsize=1)
def geometry():
    points=[]
    def add(*args):points.extend(shell(*args))
    for s in (-1,1):
        add(s,0,.4115*s,0,-.030,.820,1.178,.052,.105,.008)
        add(s,2,.4115*s,0,-.005,.818,1.171,.008,.102,.002)
        add(s,3,.408*s,0,-.001,.816,1.164,.003,.10,.001)
        # Continue the flexible panel up to the spine; no circular nick at the fold.
        add(s,3,.069*s,0,-.0011,.138,1.164,.003,.005,.0008)
        add(s,0,.015*s,0,-.030,.033,1.151,.051,.016,.012)
        for y in [-.42,.42]:
            add(s,9,.821*s,y,-.029,.004,.012,.044,.002,.001)
        for i in range(6):
            add(s,2,s*(.61+i*.023),-.589,-.03,.013,.004,.012,.002,.001)
    add(1,0,.826,.111,-.03,.011,.204,.026,.005,.004)
    add(1,0,.826,-.319,-.03,.011,.149,.026,.005,.004)
    for x in [.21,.375]:add(1,0,x,.591,-.031,.135,.009,.026,.004,.003)
    add(-1,2,-.412,0,-.056,.809,1.163,.004,.102,.001)
    add(-1,4,-.412,0,-.058,.805,1.16,.003,.098,.0008)
    add(1,8,.412,0,-.056,.807,1.158,.004,.101,.001)
    add(1,1,.414,.434,-.077,.76,.285,.047,.111,.012)
    for k,x in enumerate([.669,.422]):
        for m,z,r,d in [(0,-.107,.113,.022),(2,-.118,.103,.009),(0,-.123,.095,.005),(5+k,-.126,.092,.004)]:
            add(1,m,x,.434,z,2*r,2*r,d,r,min(.003,d*.32))
    add(1,0,.143,.434,-.104,.091,.091,.012,.045,.004)
    add(1,7,.143,.434,-.111,.076,.076,.004,.038,.001)
    add(1,2,.143,.367,-.101,.017,.017,.004,.008,.001)
    return np.array(points,'f4')

def spline(rows):
    a=np.array(rows,float)
    if a.ndim!=2 or a.shape[1]!=7 or a[0,0]!=0 or a[-1,0]!=1 or not np.isfinite(a).all() or np.any((a[:,1]<0)|(a[:,1]>180)) or np.any(a[:,5]<=0):
        raise ValueError('三维关键帧须含进度、开合角、偏航、俯仰、滚转、取景高度与水平中心')
    return PchipInterpolator(a[:,0],a[:,1:])

class Stage:
    def __init__(self,size):
        self.w,self.h=size
        self.ctx=c=gl.create_standalone_context(require=330)
        self.f=c.simple_framebuffer(size,components=4,samples=4)
        self.out=c.simple_framebuffer(size,components=4)
        self.program=m=c.program(vertex_shader=VERT,fragment_shader=FRAG)
        self.env=b=c.program(vertex_shader=BGV,fragment_shader=BGF)
        self.mesh=c.vertex_array(m,[(c.buffer(geometry().tobytes()),'3f 3f 2f','pos','normal','meta')])
        self.sky=c.vertex_array(b,[])
        self.tex=None
        self.light=c.texture((96,54),1)
        self.light.use(1)
        b['light']=1
        m['film']=0
        m['aspect']=b['aspect']=self.w/self.h

    def image(self,source,light,t,pose,sourceView,cy,press,preview):
        c=self.ctx;m=self.program;b=self.env
        angle,yaw,pitch,roll,height,cx=pose
        h,w=source.shape[:2]
        if self.tex is None or self.tex.size!=(w,h):
            if self.tex:self.tex.release()
            self.tex=c.texture((w,h),3)
            self.tex.repeat_x=self.tex.repeat_y=False
        self.tex.write(np.ascontiguousarray(source).tobytes())
        self.tex.use(0)
        self.light.write(light.tobytes());self.light.use(1)
        self.f.use(); self.f.clear(1,1,1,1,depth=1)
        c.disable(gl.DEPTH_TEST)
        b['center']=(cx,1-cy-min(.418,height*.537))
        b['t']=t;b['shadow']=min(1.,height*1.6)
        self.sky.render(vertices=3)
        c.enable(gl.DEPTH_TEST)
        base=Rotation.from_euler('xyz',[pitch,yaw,roll],degrees=True).as_matrix()
        hinge=Rotation.from_euler('y',180-angle,degrees=True).as_matrix()
        pivot=np.array([.4115,0,0])
        center=(pivot+hinge@(-pivot))/2
        for name,mat in [('leafA',hinge),('leafB',np.eye(3))]:
            q=np.eye(4);q[:3,:3]=base@mat;q[:3,3]=-base@center
            m[name].write(q.T.astype('f4').tobytes())
        m['camera']=(2*cx-1,1-2*cy,2*4.4*height/1.178)
        m['now']=t;m['press']=press;m['preview']=preview
        x,y,span=sourceView
        m['view']=(x,y,span*h/w,span)
        self.mesh.render()
        c.copy_framebuffer(self.out,self.f)
        return np.frombuffer(self.out.read(components=3,alignment=1),np.uint8).reshape(self.h,self.w,3)[::-1].copy()

    def close(self):
        for obj in (self.tex,self.light,self.mesh,self.sky,self.program,self.env,self.out,self.f,self.ctx):
            if obj:obj.release()

@lru_cache(maxsize=6)
def light_strip(path,stamp):
    import subprocess as sp
    data=sp.check_output(['ffmpeg','-v','error','-nostdin','-threads','2','-i',path,'-an','-vf','fps=24,scale=96:54:flags=area,format=gray','-t','8','-f','rawvideo','-'])
    frames=np.frombuffer(data,np.uint8).reshape(-1,54,96)
    if len(frames)<4:raise ValueError('背景光场的运动原件过短')
    from scipy.ndimage import gaussian_filter
    return gaussian_filter(frames, sigma=(0,6,7), mode="nearest")

@lru_cache(maxsize=2)
def stage_for(size):
    return Stage(size)

class Take:
    def __init__(self,shot,size,info,fps):
        from film_v3.visual import _motion
        from pathlib import Path
        s=self.s=shot['scene']
        self.fps=fps;self.start=shot['start'];self.n=shot['stop']-self.start
        self.stage=stage_for(size)
        self.curve=spline(s['keys'])
        p=Path(s['template']['asset'])
        self.pulse=_motion(str(p),p.stat().st_mtime_ns)[0]
        self.grid=np.linspace(0,1,len(self.pulse))
        self.light=light_strip(str(p),p.stat().st_mtime_ns)
        self.info=info['geometry']=dict(gpu=self.stage.ctx.info['GL_RENDERER'],triangles=len(geometry())//3,
            viewport=size,template=s['template']['fx'],poses=[],source='原速原片 · 外屏水平镜像，内屏保留方向')
    def apply(self,frame,i):
        u=i/max(1,self.n-1)
        v=.82*u+.18*np.interp(u,self.grid,self.pulse)
        pose=self.curve(v)
        # Keep the camera on the physical spine through a continuous half-turn.
        t=(i+self.start)/self.fps
        press=float(np.clip((t-self.s['tap'])*6+.5,0,1))
        Light=self.light[min(len(self.light)-1,round(u*min(len(self.light)-1,24*self.n/self.fps)))]
        if i in [0,self.n//2,self.n-1]:
            self.info['poses'].append(dict(frame=self.start+i,angles=pose[:4].round(4).tolist(),height=float(pose[4]),cx=float(pose[5]),tap=press))
        return self.stage.image(frame,Light,t,pose,self.s['view'],self.s['cy'],press,press)
