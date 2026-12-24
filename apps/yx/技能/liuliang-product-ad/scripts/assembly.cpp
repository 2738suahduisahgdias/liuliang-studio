// Analytic studio renderer for articulated solids. One UTF-8 shot in, RGB24 frames out.
// clang++ -O3 -std=c++17 assembly.cpp -framework CoreText -framework CoreGraphics -framework CoreFoundation -o assembly
#include <CoreFoundation/CoreFoundation.h>
#include <CoreGraphics/CoreGraphics.h>
#include <CoreText/CoreText.h>
#include <atomic>
#include <fstream>
#include <sstream>
#include <string>
#include <stdexcept>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
using namespace std;
struct V {
    float x=0,y=0,z=0;
    V operator+(V b) const {return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b) const {return {x-b.x,y-b.y,z-b.z};}
    V operator*(float a) const {return {x*a,y*a,z*a};}
};
float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
V unit(V a){return a*(1/sqrtf(dot(a,a)+1e-10f));}
float sq(float x){return x*x;}
float soft(float x,float w){return expf(-sq(x/w));}
float smooth(float a,float b,float x){
    float t=clamp((x-a)/(b-a),0.f,1.f); return sq(t)*(3-2*t);
}
V mix(V a,V b,float t){return a+(b-a)*t;}
V color(const char* s){
    int v=strtol(s,nullptr,16); return {float(v>>16),float(v>>8&255),float(v&255)};
}
float grain(unsigned x){
    x^=x>>16; x*=0x7feb352d; x^=x>>15; x*=0x846ca68b; x^=x>>16;
    return (x&65535)/65535.f-.5f;
}

namespace assembly {
constexpr float rad=.01745329252f;
float sat(float v){ return clamp(v,0.f,1.f); }
float blend(float x,float y,float f){ return x+(y-x)*f; }
float peak(V c){return max(c.x,max(c.y,c.z));}
float luma(V c){return .24f*c.x+.64f*c.y+.12f*c.z;}
float falloff(float x){float q=1+.37f*x; return 1/(q*q*q);}
float strip(float x,float width){return falloff(sq(x/width));}
V cross3(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
struct Basis {
 V x{1,0,0},y{0,1,0},z{0,0,1};
 V operator*(V p)const{return x*p.x+y*p.y+z*p.z;}
 V local(V p)const{return {dot(x,p),dot(y,p),dot(z,p)};}
 Basis chain(Basis b)const{return {*this*b.x,*this*b.y,*this*b.z};}
};
Basis rotation(V axis,float degrees){
 axis=unit(axis); float c=cosf(rad*degrees),s=sinf(rad*degrees);
 auto turn=[&](V b){return b*c+cross3(axis,b)*s+axis*(dot(axis,b)*(1-c));};
 return {turn({1,0,0}),turn({0,1,0}),turn({0,0,1})};
}
V ink(string s){
 if(s.size()==7&&s.front()=='#')s.erase(0,1);
 if(s.size()!=6||s.find_first_not_of("0123456789abcdefABCDEF")!=string::npos)
  throw runtime_error("expected a six-digit RGB color");
 return color(s.c_str());
}
istream& operator>>(istream& in,V& v){return in>>v.x>>v.y>>v.z;}
struct Plate {
 int w,h;
 vector<unsigned char> a;
 CGContextRef ctx;
 Plate(int width,int height):w(width),h(height),a(w*h*4){
  auto space=CGColorSpaceCreateDeviceRGB();
  ctx=CGBitmapContextCreate(a.data(),w,h,8,w*4,space,kCGImageAlphaPremultipliedLast);
  CGColorSpaceRelease(space);if(!ctx)throw runtime_error("title bitmap unavailable");
 }
 ~Plate(){CGContextRelease(ctx);}
 void fill(V v,float opacity=1){CGContextSetRGBFillColor(ctx,v.x/255,v.y/255,v.z/255,opacity);}
 void type(const string& str,float x,float y,float pt,float maxWidth,float track,V ink,int style=0){
  if(str.empty())return;
  auto string=CFStringCreateWithCString(nullptr,str.c_str(),kCFStringEncodingUTF8);
  if(!string)throw runtime_error("invalid UTF-8 title");
  auto face=style==1?CFSTR("PingFangSC-Semibold"):style==2?CFSTR("AvenirNext-Medium"):CFSTR("PingFangSC-Regular");
  auto font=CTFontCreateWithName(face,pt,nullptr);
  auto kern=CFNumberCreate(nullptr,kCFNumberFloatType,&track);
  const void*keys[]={kCTFontAttributeName,kCTKernAttributeName,kCTForegroundColorFromContextAttributeName};
  const void*values[]={font,kern,kCFBooleanTrue};
  auto attrs=CFDictionaryCreate(nullptr,keys,values,3,&kCFTypeDictionaryKeyCallBacks,&kCFTypeDictionaryValueCallBacks);
  auto txt=CFAttributedStringCreate(nullptr,string,attrs);
  auto row=CTLineCreateWithAttributedString(txt);
  CGContextSaveGState(ctx);
  CGContextSetTextMatrix(ctx,CGAffineTransformIdentity);
  CGContextSetTextPosition(ctx,0,0);
  auto b=CTLineGetImageBounds(row,ctx);
  if(b.size.width>0&&isfinite(b.size.width)){
    double scale=min(1.,maxWidth/b.size.width);
    CGContextTranslateCTM(ctx,x,h-y);
    CGContextScaleCTM(ctx,scale,scale);
    CGContextSetTextPosition(ctx,-CGRectGetMidX(b),-CGRectGetMidY(b));
    fill(ink);
    CTLineDraw(row,ctx);
  }
  CGContextRestoreGState(ctx);
  CFRelease(row);CFRelease(txt);CFRelease(attrs);CFRelease(kern);CFRelease(font);CFRelease(string);
 }
};
enum Shape{Box,Cylinder,Sphere};
enum Finish{Matte,Metal,Gloss,Glass,Emissive};
enum Surface{Plain,Wood,Brushed,Concentric,Rubber,Ceramic,Weave};
enum Sweep{Auto,Still,Left,Right,Rise,Fall};
struct Part{
 Shape shape; Finish finish;
 Surface texture=Plain;
 V center,radius,angles,base,pivot,axis;
 int parent; float angle;
 // The joint chain acts in bind-pose world space. Surface Euler angles stay local.
 Basis joints,basis;
 V shift,pos,inv,origin;
 float bevel,depth,reach;
 vector<int> neighbors;
 // Closest-approach attenuation for small gaps and seams. Evaluate in the neighbor's frame.
 float proximity(V world,V n)const{
  V offset=pos-world;
  float side=dot(offset,n);
  if(side<-.02f||dot(offset,offset)>sq(reach+.30f))return 0;
  V q=basis.local(offset);
  V margin{max(0.f,abs(q.x)-radius.x),max(0.f,abs(q.y)-radius.y),max(0.f,abs(q.z)-radius.z)};
  float d2=dot(margin,margin);
  if(d2>.072f)return 0;
  if(shape!=Box){
   float r=sqrtf(sq(q.x*inv.x)+sq(q.z*inv.z)+(shape==Sphere?sq(q.y*inv.y):0));
   if(r>1){
    float gap=(r-1)*min(radius.x,radius.z);
    d2=max(d2,sq(gap));
   }
  }
  float size=min(.145f,.016f+.32f*reach);
  return sat( (side+.02f)/(.08f+reach*.10f) )*sq(sat(1-d2/.072f))/(1+3*d2/sq(size));
 }
 void pose(float f,V focus,V forward,const Part* all){
  joints=rotation(axis,angle*f);
  shift=pivot-joints*pivot;
  if(parent>=0){
   const auto &p=all[parent];
   shift=p.joints*shift+p.shift; joints=p.joints.chain(joints);
  }
  pos=joints*center+shift;
  basis=joints.chain(rotation({0,0,1},angles.z)).chain(rotation({0,1,0},angles.y)).chain(rotation({1,0,0},angles.x));
  origin=basis.local(focus-pos);
  inv={1/radius.x,1/radius.y,1/radius.z};
  reach=sqrtf(dot(radius,radius));
  bevel=min(.022f,.21f*min({radius.x,radius.y,radius.z}));
  depth=dot(pos-focus,forward)-fabsf(dot(basis.x,forward))*radius.x
      -fabsf(dot(basis.y,forward))*radius.y-fabsf(dot(basis.z,forward))*radius.z;
 }
 // All intersections use a ray origin near the focal plane to keep small fasteners precise.
 bool test(V off,V ray,float& best,V& normal)const{
  V o=origin+basis.local(off),d=basis.local(ray);
  float a=-1e8f,b=1e8f;
  auto slab=[&](float p,float v,float r){
   if(abs(v)<1e-8f)return abs(p)<=r;
   float t=1/v,l=(-r-p)*t,h=(r-p)*t;
   a=max(a,min(l,h)); b=min(b,max(l,h));return a<=b&&a<best;
  };
  V n;
  if(shape==Box){
   if(!slab(o.x,d.x,radius.x)||!slab(o.y,d.y,radius.y)||!slab(o.z,d.z,radius.z))return false;
   V p=o+d*a;
   auto delta=[](float x,float h){return copysignf(max(0.f,abs(x)-h),x);};
   auto corner=[&](V v){return V{delta(v.x,radius.x-bevel),delta(v.y,radius.y-bevel),delta(v.z,radius.z-bevel)};};
   n=corner(p);
   // Intersect the edge fillet by solving the piecewise quadratic for the active axes.
   if(dot(n,n)>1.0002f*sq(bevel)){
    for(int i=0;i<3;i++){
     V dir={n.x?d.x:0,n.y?d.y:0,n.z?d.z:0};
     float C=dot(n,n)-sq(bevel),B=dot(n,dir),A=dot(dir,dir);
     if(C<=1e-4f*sq(bevel))break;
     if(B>=0||B*B<A*C)return false;
     a+=C/(-B+sqrtf(B*B-A*C));
     if(a>b||a>=best)return false;
     n=corner(o+d*a);
    }
   }
  }else{
   if(shape==Cylinder&&!slab(o.y,d.y,radius.y))return false;
   V q{o.x*inv.x,shape==Sphere?o.y*inv.y:0,o.z*inv.z};
   V v{d.x*inv.x,shape==Sphere?d.y*inv.y:0,d.z*inv.z};
   float A=dot(v,v);
   if(A>1e-12f){
    float t=-dot(q,v)/A;
    V m=q+v*t;float dist=1-dot(m,m);
    if(dist<0)return false;
    float dt=sqrtf(dist/A);
    a=max(a,t-dt);
    if(a>min(b,t+dt)||a>=best)return false;
   }else if(dot(q,q)>1)return false;
   V p=o+d*a;
   n={p.x*sq(inv.x),p.y*sq(inv.y),p.z*sq(inv.z)};
   if(shape==Cylinder){
    n.y=0;
    float k=sqrtf(dot(n,n)+1.e-14f);
    float r=sat(1+(dot(p,n)-1)/max(1e-8f,2*k*bevel));
    n=n*r;
    n.y=copysignf(k*sat(1+(abs(p.y)-radius.y)/bevel),p.y);
   }
  }
  best=a;normal=basis*unit(n);return true;
 }
};
constexpr int tile=24;
struct Shot{
 int w,h,count,ordinal,nx,ny;
 string brand,name,en,tag,kind,motion;
 float beat,a0,a1,elev,z0,z1,j0,j1,e0,e1;
 V target,accent,bg;
 vector<Part> parts;
 vector<int> luminous;
 vector<vector<int>> bins;
 vector<unsigned char> letters;
 bool ending,vertical;
 Sweep light=Auto;
 void read(const char* path){
  ifstream in(path);in.exceptions(ios::badbit|ios::failbit);
  for(auto p:{&brand,&name,&en,&tag}){
   getline(in,*p);if(!p->empty()&&p->back()=='\r')p->pop_back();
  }
  string c,b;int n;
  in>>b>>c>>kind>>motion>>ordinal>>beat>>a0>>a1>>elev>>z0>>z1>>target>>j0>>j1>>e0>>e1>>n;
  if(n<=0||n>8192||z0<=0||z1<=0)throw runtime_error("invalid part count or view height");
  accent=ink(c);bg=ink(b);
  if(luma(bg)>44)bg=bg*(44/luma(bg));
  ending=kind=="final";vertical=w<=h*1.15f;
  parts.resize(n);
  for(int i=0;i<n;i++){
   Part &p=parts[i];string shape,finish,axis;
   in>>shape>>p.center>>p.radius>>p.angles>>c>>finish>>p.parent>>p.pivot>>axis>>p.angle;
   if(p.parent>=i||p.parent< -1||min({p.radius.x,p.radius.y,p.radius.z})<=0)
    throw runtime_error("invalid parent or dimensions at part "+to_string(i));
   p.radius=p.radius*.5f;p.base=ink(c);
   if(shape=="box")p.shape=Box;
   else if(shape=="cylinder")p.shape=Cylinder;
   else if(shape=="sphere")p.shape=Sphere;
   else throw runtime_error("unknown shape "+shape);
   if(finish=="metal")p.finish=Metal;
   else if(finish=="matte")p.finish=Matte;
   else if(finish=="glass")p.finish=Glass;
   else if(finish=="gloss")p.finish=Gloss;
   else if(finish=="emissive")p.finish=Emissive;
   else throw runtime_error("unknown material "+finish);
   if(p.finish==Emissive)luminous.push_back(i);
   if(axis=="x")p.axis={1,0,0};
   else if(axis=="y")p.axis={0,1,0};
   else if(axis=="z")p.axis={0,0,1};
   else throw runtime_error("unknown joint axis "+axis);
  }
  // Optional tagged trailers leave existing shot files byte-for-byte compatible.
  in.exceptions(ios::badbit);
  string feature,mode;
  while(in>>feature){
   if(feature=="surfaces"){
    for(auto &p:parts){
     if(!(in>>mode))throw runtime_error("missing surface");
     if(mode=="plain")p.texture=Plain;
     else if(mode=="wood")p.texture=Wood;
     else if(mode=="brushed")p.texture=Brushed;
     else if(mode=="concentric")p.texture=Concentric;
     else if(mode=="rubber")p.texture=Rubber;
     else if(mode=="ceramic")p.texture=Ceramic;
     else if(mode=="weave")p.texture=Weave;
     else throw runtime_error("unknown surface "+mode);
    }
   }else if(feature=="light"&&(in>>mode)){
    if(mode=="auto")light=Auto;
    else if(mode=="still")light=Still;
    else if(mode=="left")light=Left;
    else if(mode=="right")light=Right;
    else if(mode=="rise")light=Rise;
    else if(mode=="fall")light=Fall;
    else throw runtime_error("unknown light move "+mode);
   }else throw runtime_error("unknown shot data "+feature);
  }
  nx=(w+tile-1)/tile;ny=(h+tile-1)/tile;
  bins.resize(nx*ny);
  if(ending){
   Plate plate(w,h);
   float em=min(float(h)*.92f,float(w)),x=w*(vertical?.5f:.268f),y=h*(vertical?.733f:.474f);
   float width=w*(vertical?.81f:.354f);
   if(vertical)em=min(em,.68f*h);
   V white{247,247,250},foil=mix(accent,white,.35f);
   plate.type(en,x,y-.119f*em,.025f*em,width,.007f*em,foil,2);
   plate.type(brand,x,y,.103f*em,width,.007f*em,white,1);
   plate.type(name,x,y+.107f*em,.047f*em,width,.004f*em,white);
   if(!tag.empty()){
    plate.fill(foil,.78f);
    CGContextFillRect(plate.ctx,CGRectMake(x-.035f*em,h-y-.177f*em,.07f*em,max(1.f,em*.002f)));
    plate.type(tag,x,y+.238f*em,.036f*em,width,.005f*em,V{210,213,224});
   }
   letters.swap(plate.a);
  }
 }
 V eye,right,up,forward,focus,key,fill;
 float t,sweep,power,view,x0,y0,dist,fade,fit=1;
 // Project convex bounds once per frame. A ray only visits parts in its screen tile.
 void project(int k){
  Part &p=parts[k];
  float l=w,r=0,a=h,b=0;
  for(int i=0;i<8;i++){
   V point=p.pos-eye+p.basis*V{(i&1)?p.radius.x:-p.radius.x,(i&2)?p.radius.y:-p.radius.y,(i&4)?p.radius.z:-p.radius.z};
   float scale=dist/max(.0001f,dot(point,forward))/view;
   float x=x0+dot(point,right)*scale,y=y0-dot(point,up)*scale;
   l=min(l,x);r=max(r,x);a=min(a,y);b=max(b,y);
  }
  if(r<=0||b<=0||l>=w||a>=h)return;
  for(int y=int(max(0.f,a))/tile;y<=min(ny-1,int(min(float(h),b))/tile);y++)
   for(int x=int(max(0.f,l))/tile;x<=min(nx-1,int(min(float(w),r))/tile);x++)
    bins[y*nx+x].push_back(k);
 }
 void place(int index){
  t=count==1?1.f:float(index)/(count-1);
  float k=ending?smooth(0,.87f,t):.16f*t+.84f*smooth(0,1,t);
  float mark=clamp(beat,.07f,.93f);
  float phase=t*(1-mark)/(mark+t*(1-2*mark));
  sweep=blend(-1.22f,1.22f,.35f*t+.65f*phase)*(ordinal%2?1:-1);
  if(light!=Auto)sweep=light==Still?0:blend(-1.22f,1.22f,phase)*(light==Left||light==Fall?-1:1);
  float az=blend(a0,a1,k);
  if(abs(a1-a0)<.01f&&motion!="steady")az+=(k-.5f)*(ending?2.f:5.f);
  float yaw=az*rad,tilt=(elev+(ending?0:1.8f*(.5f-k)))*rad;
  right={cosf(yaw),0,-sinf(yaw)};
  V front{sinf(yaw),0,cosf(yaw)};
  forward=front*(-cosf(tilt))+V{0,-sinf(tilt),0};
  up=cross3(right,forward);
  key=unit(right*(-.65f)+V{0,.86f,0}+front*.48f);
  fill=unit(right*.81f+V{0,.53f,0}-front*.48f);
  focus=target;
  float coverage=blend(z0,z1,k);
  if(motion=="slide")focus=focus+right*(coverage*.13f*(k-.5f));
  if(motion=="rise"||motion=="fall")focus.y+=coverage*.14f*(k-.5f)*(motion=="rise"?1:-1);
  x0=w*.5f;y0=h*.5f;
  if(ending){
   x0=w*(vertical?.5f:.709f);y0=h*(vertical?.315f:.495f);
   coverage*=vertical?1.58f:1.13f;
  }
  // Fit the entire articulated silhouette into the title-safe region for every aspect.
  // Use one scale per shot to prevent small camera pulses as the joint turns.
  if(ending&&index==0){
   fit=1;
   for(int j=0;j<=16;j++){
    float q=j/16.f, az=blend(a0,a1,q)*rad;
    V r{cosf(az),0,-sinf(az)},f{-sinf(az)*cosf(tilt),-sinf(tilt),-cosf(az)*cosf(tilt)},u=cross3(r,f);
    float cov=blend(z0,z1,q)*(vertical?1.58f:1.13f);
    for(Part& p:parts){
     p.pose(blend(j0,j1,q),target,f,parts.data());
     auto span=[&](V d){
      float a=abs(dot(p.basis.x,d))*p.radius.x,b=abs(dot(p.basis.y,d))*p.radius.y,c=abs(dot(p.basis.z,d))*p.radius.z;
      return p.shape==Box?a+b+c:p.shape==Cylinder?sqrtf(a*a+c*c)+b:sqrtf(a*a+b*b+c*c);
     };
     V off=p.pos-target;
     float horizontal=(abs(dot(off,r))+span(r))*(float(h)/w)/(vertical?.427f:.221f);
     float height=(abs(dot(off,u))+span(u))/(vertical?.268f:.417f);
     float padding=max(0.f,span(f)-dot(off,f))/3.6f;
     fit=max(fit,(max(horizontal,height)+padding)/cov);
    }
   }
  }
  if(ending)coverage*=fit;
  dist=max(5.f,coverage*3.6f);view=coverage/h;
  eye=focus-forward*dist;
  float act=smooth(0,1,phase);
  power=sat(blend(e0,e1,act));fade=count<3?1:smooth(0,.21f,t);
  for(auto &list:bins)list.clear();
  for(int i=0;i<int(parts.size());i++){
   parts[i].pose(blend(j0,j1,act),focus,forward,parts.data());project(i);
  }
  for(auto &list:bins)sort(list.begin(),list.end(),[&](int a,int b){return parts[a].depth<parts[b].depth;});
  for(Part& p:parts){
   p.neighbors.clear();
   for(int j=0;j<int(parts.size())&&p.neighbors.size()<32;j++){
    const Part &other=parts[j];
    V d=other.pos-p.pos;
    if(&p!=&other&&dot(d,d)<sq(p.reach+other.reach+.3f))p.neighbors.push_back(j);
   }
  }
  shadowMap();
  reflection();
 }
 static constexpr int N=192;
 float shade[N*N];
 // Integrate projected footprints onto a short-range receiver. Penumbra grows with height.
 void shadowMap(){
  fill_n(shade,N*N,1.f);
  for(const Part& p:parts){
   V x=p.basis.x*p.radius.x,y=p.basis.y*p.radius.y,z=p.basis.z*p.radius.z;
   float bottom=max(0.f,p.pos.y-abs(x.y)-abs(y.y)-abs(z.y));
   if(bottom>1.7f)continue;
   for(int layer=0;layer<2;layer++){
    float blur=layer?.04f+bottom*.48f:.19f+p.pos.y*.27f;
    float xx=sq(x.x)+sq(y.x)+sq(z.x)+sq(blur);
    float zz=sq(x.z)+sq(y.z)+sq(z.z)+sq(blur);
    float xz=x.x*x.z+y.x*y.z+z.x*z.z;
    float inv=1.f/max(1e-12f,xx*zz-xz*xz);
    float u=p.pos.x+(layer?0:.34f*p.pos.y),v=p.pos.z-(layer?0:.19f*p.pos.y);
    float strength=layer?.91f*strip(bottom,.122f):.42f*strip(bottom,.78f);
    const float P=N/8.f;
    for(int j=max(0,int((4+v-2*sqrtf(zz))*P));j<min(N,int((4+v+2*sqrtf(zz))*P)+1);j++)
     for(int i=max(0,int((4+u-2*sqrtf(xx))*P));i<min(N,int((4+u+2*sqrtf(xx))*P)+1);i++){
      float a=i/P-4-u,b=j/P-4-v;
      float d=(zz*a*a+xx*b*b-2*xz*a*b)*inv;
      shade[j*N+i]*=1-strength*smooth(layer?2.35f:4.f,layer?.5f:-.4f,d);
     }
   }
  }
 }
 float shadow(float x,float z)const{
  float a=(x+4)*(N/8.f),b=(z+4)*(N/8.f);
  if(a<0||b<0||a>=N-1||b>=N-1)return 1;
  int i=int(a),j=int(b);const float *p=shade+i+j*N;
  return blend(blend(p[0],p[1],a-i),blend(p[N],p[N+1],a-i),b-j);
 }
 V world(float x,float y,V ray)const{
  float dx=(x-x0)/h,dy=(y-y0)/h;
  V cool{162,186,239};
  float halo=falloff(3*sq(dx-.11f)+4*sq(dy+.1f));
  bool lift=light==Rise||light==Fall;
  float box=strip(dx+.38f+.36f*dy-(lift?0:.09f*sweep),.38f)*strip(dy+.42f+(lift?.09f*sweep:0),.41f);
  V sky=bg*(.36f+.77f*halo)+cool*(.024f+.066f*halo+.12f*box)+accent*(.065f*halo+.027f*box);
  if(ray.y>=-.0001f||eye.y<=0)return sky;
  V g=eye-ray*(eye.y/ray.y);
  float r2=sq(g.x)+sq(g.z);
  if(r2>80)return sky;
  float X=dot(right,g),Z=right.x*g.z-right.z*g.x;
  float q=shadow(g.x,g.z);
  V stage=bg*.72f+cool*(.043f+.19f*falloff(sq(X+.44f)+sq((Z+.56f)*1.29f)))+
          accent*(.053f+.084f*power)*falloff(.54f*r2);
  for(int index:luminous){
   const Part &source=parts[index];V r=source.pos-g;
   stage=stage+source.base*(power*.38f*sq(source.reach)/(.05f+sq(source.reach)+dot(r,r)));
  }
  stage=stage*(.11f+.89f*q)+mirror.at(x,y)*(.63f+.37f*q);
  return mix(sky,stage,smooth(80,5,r2));
 }
 // Evaluate in the posed solid's own frame, never in screen space. Attenuate
 // each harmonic before the projected pixel footprint reaches half a cycle.
 void finishMap(const Part& o,V p,V n,V d,float pixel,V& base,float& gloss,float& rough,float& glint)const{
  V q=o.basis.local(p-o.pos),m=o.basis.local(n),h=o.basis.local(unit(key-d));
  float face=sat(-dot(n,d)),foot=pixel/max(.055f,face);
  auto wave=[&](float u,float freq){return sinf(u*freq)*(1-smooth(1.f,3.f,foot*freq));};
  float a=q.x+.17f*q.z,b=q.y+.28f*q.z;
  float fresnel=sq(1-face)*(1-face);
  if(o.texture==Wood){
   float r=sqrtf(sq(q.z+.18f)+sq(q.y+.31f));
   float k=r+.011f*sinf(6*a+3*r)+.003f*sinf(19*a+9*r);
   float ring=wave(k,112)+.41f*wave(k,224);
   float fiber=wave(k+.0015f*sinf(a*9),573)+.55f*wave(k,973);
   base=base*(1+.082f*ring+.052f*fiber+.054f*wave(k,35));
   rough=.14f+.019f*ring;gloss=.24f+.036f*fiber;glint=.16f*fresnel;
  }else if(o.texture==Brushed||o.texture==Concentric){
   bool disk=o.texture==Concentric;
   float r=sqrtf(sq(q.x)+sq(q.z));
   float k=disk?r:q.y+.17f*q.z;
   if(disk&&o.shape==Box&&o.radius.z<o.radius.y)k=sqrtf(sq(q.x)+sq(q.y));
   V axis=disk?unit(o.shape==Box&&o.radius.z<o.radius.y?V{-q.y,q.x,0}:V{-q.z,0,q.x}):V{1,0,0};
   V tangent=axis-m*dot(m,axis);
   float grain=.62f*wave(k,348)+.42f*wave(k,737)+.29f*wave(k,1127)+.25f*wave(k,143);
   float sheen=strip(dot(unit(tangent),h),.19f)*sat(dot(tangent,tangent)*6)*sat(dot(m,h));
   base=base*(1+.10f*grain);rough=.095f+.025f*grain;gloss=.74f+.09f*grain;
   glint=(.32f+.075f*grain)*sheen+.24f*fresnel;
  }else{
   float stipple=wave(a+b,375)*wave(b-a,483)+.53f*wave(a*.5f-b,211);
   if(o.texture==Rubber){
    base=base*(.90f+.052f*stipple);rough=.32f;gloss=.075f;glint=.035f*fresnel;
   }else if(o.texture==Ceramic){
    base=base*(1+.013f*stipple);rough=.052f+.006f*stipple;gloss=.66f;glint=.22f*fresnel;
   }else{
    float warp=wave(a,214),weft=wave(b,236);
    base=base*(.98f+.09f*warp*weft+.055f*(wave(a,428)+wave(b,472)));
    rough=.28f;gloss=.095f;glint=(.10f+.025f*warp*weft)*fresnel;
   }
  }
 }
 V surface(const Part& obj,V p,V n,V d,float sampleScale=1)const{
  float face=sat(-dot(n,d)),edge=sq(1-face);
  float main=max(0.f,dot(n,key)),bounce=max(0.f,dot(n,fill));
  float X=dot(p,right),Y=p.y-target.y;
  V refl=d+n*(2*face);
  float u=dot(refl,right),v=dot(refl,up),z=-dot(refl,forward);
  bool metal=obj.finish==Metal,glass=obj.finish==Glass,matte=obj.finish==Matte;
  float gloss=matte?.12f:metal?.81f:glass?.87f:.52f;
  float rough=matte?.22f:metal?.095f:glass?.03f:.047f;
  V base=obj.base;float glint=0;
  if(obj.texture!=Plain&&obj.finish!=Emissive)
   finishMap(obj,p,n,d,sampleScale*view*max(.01f,dot(p-eye,forward)/dist),base,gloss,rough,glint);
  float height=sat(.50f+Y*.49f);
  float sheen=strip(.79f*u+.62f*z+.15f*X+.11f*v,.042f+rough)*sat(.72f+.53f*v);
  float side=strip(.37f*u+.93f*z+.18f*X,.11f+rough)*strip(v-.08f,.65f);
  float ceiling=strip(v-.81f+.12f*Y,.083f+rough)*(.58f+.42f*sat(z));
  bool lift=light==Rise||light==Fall;
  float streak=lift?v+.35f*Y-.84f*sweep-.13f*X:u+.35f*X-.84f*sweep+.13f*Y;
  float pass=strip(streak,.12f+rough)*strip((lift?u:v)-.16f,.54f);
  float line=strip(streak+.075f,.023f+rough*.23f)*strip((lift?u:v)-.22f,.36f);
  V white{255,246,234},cold{169,196,251};
  if(obj.finish==Emissive){
   float center=lift?strip(X,1.37f)*strip(Y-.33f*sweep,.89f):strip(X-.33f*sweep,1.37f)*strip(Y,.89f);
   return base*(.14f+.17f*main+power*(.71f+.23f*center))+white*(power*(.25f+.24f*center)+.13f*edge);
  }
  float diffuse=.28f+.68f*main+.20f*bounce+.09f*n.y+.095f*height+.14f*pass;
  if(metal)diffuse=.14f+.36f*main+.21f*bounce+.15f*height+.24f*strip(v-.41f,.34f);
  if(glass)diffuse=.17f+.18f*main+.18f*edge;
  V tint=metal?mix(white,base,.34f):white;
  V c=base*diffuse+tint*(gloss*(.83f*sheen+.67f*ceiling+.32f*pass+.48f*line));
  if(obj.texture!=Plain)c=c+tint*glint;
  c=c+cold*(.025f+.055f*main+.85f*gloss*side+.33f*edge+.28f*sq(bounce));
  c=c+accent*(.39f*edge+.12f*bounce+.07f*pass);
  if(glass)c=c+cold*(.29f*strip(u+.27f*v-.35f,.08f)+.18f*strip(v+.39f,.1f));
  // Near-field bounce from the actual lit parts follows their joint chains.
  if(power>0){
   for(int index:luminous){
    const Part &source=parts[index];
    V dir=source.pos-p;float d2=dot(dir,dir)+.0001f;
    float cosI=dot(n,dir)/sqrtf(d2);
    float area=source.reach*source.reach;
    c=c+source.base*(power*(.035f+.37f*sat(cosI))*area/(area+d2));
   }
  }
  float occlusion=0;
  for(int i:obj.neighbors)occlusion=max(occlusion,parts[i].proximity(p,n));
  return c*((1-.52f*occlusion)*(.69f+.31f*smooth(-.04f,.16f,p.y)));
 }
 struct Pixel{V rgb; int id;};
 Pixel sample(float x,float y,const vector<int>& list)const{
  V off=right*((x-x0)*view)+up*((y0-y)*view);
  V ray=forward+off*(1/dist);
  float best=1e8f;V normal;int id=-1;
  for(int i:list){
   const Part& p=parts[i];if(p.depth>best+.0001f)break;
   if(p.test(off,ray,best,normal))id=i;
  }
  if(id<0)return {world(x,y,ray),-1};
  V pos=focus+off+ray*best;
  return {surface(parts[id],pos,normal,unit(ray)),id};
 }
 template<class Fn>void parallel(int rows,Fn fn){
  atomic<int> next{0};
  int threads=clamp(int(thread::hardware_concurrency()),1,8);
  vector<thread> workers;
  auto run=[&]{
   for(;;){
    int start=next.fetch_add(4);if(start>=rows)return;
    for(int j=start;j<min(rows,start+4);j++)fn(j);
   }
  };
  for(int a=1;a<threads;a++)workers.emplace_back(run);
  run();for(auto& p:workers)p.join();
 }
 vector<Pixel> image;
 vector<V> antialias;
 vector<unsigned char> rgb;
 struct Bloom{
  int width,height,scale;
  vector<V> a,b;
  void build(const Shot& shot,int factor){
   scale=factor;width=(shot.w+scale-1)/scale;height=(shot.h+scale-1)/scale;
   a.assign(width*height,{});b.resize(width*height);
   for(int y=0;y<shot.h;y++){
    int row=y/scale*width;
    for(int x=0;x<shot.w;x++){
     int m=y*shot.w+x;V col=shot.antialias[m];
     int id=shot.image[m].id;
     if(id>=0&&shot.parts[id].finish==Emissive)col=col*(shot.power*.91f);
     else col=col*(.35f*sat((peak(col)-165)/100));
     int k=row+x/scale;
     a[k]=a[k]+col;
    }
   }
   for(auto& p:a)p=p*(1.f/sq(float(scale)));
   for(int j=0;j<height;j++)for(int i=0;i<width;i++){
    V v;for(int u=-4;u<=4;u++)v=v+a[j*width+clamp(i+u,0,width-1)]*float(5-abs(u));
    b[j*width+i]=v*.04f;
   }
   for(int j=0;j<height;j++)for(int i=0;i<width;i++){
    V v;for(int u=-4;u<=4;u++)v=v+b[clamp(j+u,0,height-1)*width+i]*float(5-abs(u));
    a[j*width+i]=v*.04f;
   }
  }
  V at(float x,float y)const{
   float u=max(0.f,(x+.5f)/scale-.5f),v=max(0.f,(y+.5f)/scale-.5f);
   int i=int(u),j=int(v),k=min(width-1,i+1),l=min(height-1,j+1);
   return mix(mix(a[j*width+i],a[j*width+k],u-i),mix(a[l*width+i],a[l*width+k],u-i),v-j);
  }
 } halo,glow,mirror;
 void reflection(){
  // Trace a rough floor reflection in a small buffer using the reflected pinhole.
  int step=max(2,h/145);
  auto &m=mirror;m.scale=step;
  m.width=(w+step-1)/step;m.height=(h+step-1)/step;
  m.a.assign(m.width*m.height,{});m.b.resize(m.a.size());
  if(eye.y<=0)return;
  auto flip=[](V v){return V{v.x,-v.y,v.z};};
  parallel(m.height,[&](int j){
   for(int i=0;i<m.width;i++){
    V off=right*((step*(i+.5f)-x0)*view)+up*((y0-step*(j+.5f))*view);
    V d=flip(forward+off*(1/dist));
    if(d.y<=.0001f)continue;
    V floorPoint=flip(eye)+d*(eye.y/d.y);
    if(dot(floorPoint,floorPoint)>32)continue;
    V start=flip(focus+off)-focus;
    float best=1e8f;V normal;int id=-1;
    for(int k=0;k<int(parts.size());k++)if(parts[k].test(start,d,best,normal))id=k;
    if(id<0)continue;
    V p=focus+start+d*best;
    if(p.y<0||p.y>1.25f)continue;
    V c=surface(parts[id],p,normal,unit(d),step);
    m.a[i+j*m.width]=c*(.215f*strip(p.y,.29f));
   }
  });
  for(int j=0;j<m.height;j++)for(int i=0;i<m.width;i++){
   V sum;
   for(int k=-2;k<=2;k++)sum=sum+m.a[j*m.width+clamp(i+k,0,m.width-1)]*float(3-abs(k));
   m.b[i+j*m.width]=sum*(1.f/9);
  }
  for(int j=0;j<m.height;j++)for(int i=0;i<m.width;i++){
   V sum;
   for(int k=-1;k<=1;k++)sum=sum+m.b[clamp(j+k,0,m.height-1)*m.width+i]*float(2-abs(k));
   m.a[i+j*m.width]=sum*.25f;
  }
 }
 void frame(int index){
  place(index);image.resize(w*h);antialias.resize(w*h);rgb.resize(3*w*h);
  parallel(h,[&](int y){
   for(int x=0;x<w;x++)image[y*w+x]=sample(x+.5f,y+.5f,bins[y/tile*nx+x/tile]);
  });
  parallel(h,[&](int y){
   for(int x=0;x<w;x++){
    int k=y*w+x;Pixel p=image[k];V c=p.rgb;
    auto edge=[&](int i){return image[i].id!=p.id||abs(luma(image[i].rgb)-luma(c))>26;};
    if((x&&edge(k-1))||(x<w-1&&edge(k+1))||(y&&edge(k-w))||(y<h-1&&edge(k+w))){
     auto &list=bins[y/tile*nx+x/tile];
     c=(c+sample(x+.13f,y+.36f,list).rgb+sample(x+.64f,y+.13f,list).rgb+
          sample(x+.87f,y+.64f,list).rgb+sample(x+.36f,y+.87f,list).rgb)*.2f;
    }
    antialias[k]=c;
   }
  });
  halo.build(*this,max(3,h/142));glow.build(*this,max(8,h/35));
  parallel(h,[&](int y){
   for(int x=0;x<w;x++){
    int k=y*w+x;float u=(x+.5f)/w,v=(y+.5f)/h;
    V c=antialias[k]+halo.at(x,y)*.30f+glow.at(x,y)*.38f;
    c=c*(1-.49f*sq(u-.5f)-.39f*sq(v-.5f));
    if(ending){
     float mask=vertical?smooth(.53f,.67f,v):smooth(.565f,.37f,u);
     c=c*(1-.52f*mask);
     const auto *p=&letters[k*4];
     c=c*(1-fade*p[3]/255.f)+V{float(p[0]),float(p[1]),float(p[2])}*fade;
    }
    float dither=grain(k*34411u+index)*1.74f+.5f;
    auto channel=[&](float q){
     if(q>218)q=255-1369/(q-181);
     return static_cast<unsigned char>(clamp(q+dither,0.f,255.f));
    };
    rgb[3*k]=channel(c.x);rgb[3*k+1]=channel(c.y);rgb[3*k+2]=channel(c.z);
   }
  });
 }
};
}
int main(int argc,char**argv){
 if(argc!=5)return 1;
 try{
  assembly::Shot shot;
  shot.w=stoi(argv[1]);shot.h=stoi(argv[2]);shot.count=stoi(argv[3]);
  if(shot.w<1||shot.w>8192||shot.h<1||shot.h>8192||shot.count<1)return 1;
  shot.read(argv[4]);
  for(int i=0;i<shot.count;i++){
   shot.frame(i);
   if(fwrite(shot.rgb.data(),1,shot.rgb.size(),stdout)!=shot.rgb.size())return 3;
  }
 }catch(const exception& ex){fprintf(stderr,"assembly: %s\n",ex.what());return 2;}
 return 0;
}
