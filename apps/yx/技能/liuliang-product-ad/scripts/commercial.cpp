// Pinhole studio, tactile title plates and material inserts. Reuse the standalone pack geometry.
#include <CoreFoundation/CoreFoundation.h>
#include <CoreGraphics/CoreGraphics.h>
#include <CoreText/CoreText.h>
#include <string>
#include <functional>
#define main originalPackshotMain
#include "packshot.cpp"
#undef main

enum Kind{Reveal,Macro,Material,Atmosphere,Hero,Detail,Orbit,Final,Top,Array,Texture,Impact};
enum MaterialType{Coffee,Tea,Fruit,Pearl,Gold,Flower,Particle,Silk,Seed,Rock,Bubble,Paper,Light};
enum Move{Push,Pull,Slide,OrbitMove,Focus,Steady,Fall,Rise,Slow};
float sat(float x){return clamp(x,0.f,1.f);}
float lerp(float a,float b,float t){return a+(b-a)*t;}
float lum(V c){return .3f*c.x+.58f*c.y+.12f*c.z;}
float noise(float x,float y){
 int a=floorf(x),b=floorf(y);float u=smooth(0,1,x-a),v=smooth(0,1,y-b);
 unsigned n=a+3731*b;
 return lerp(lerp(grain(n),grain(n+1),u),lerp(grain(n+3731),grain(n+3732),u),v);
}
V cream{255,237,198};
struct Plate {
 int w,h;
 vector<unsigned char> a;
 CGContextRef ctx;
 Plate(int width,int height):w(width),h(height),a(w*h*4){
  auto space=CGColorSpaceCreateDeviceRGB();
  ctx=CGBitmapContextCreate(a.data(),w,h,8,w*4,space,kCGImageAlphaPremultipliedLast);
  CGColorSpaceRelease(space);
 }
 ~Plate(){CGContextRelease(ctx);}
 void fill(V v,float opacity=1){CGContextSetRGBFillColor(ctx,v.x/255,v.y/255,v.z/255,opacity);}
 void line(V v,float thickness,float opacity=1){
  CGContextSetLineWidth(ctx,thickness);
  CGContextSetRGBStrokeColor(ctx,v.x/255,v.y/255,v.z/255,opacity);
 }
 void type(const string& str,float x,float y,float pt,float maxWidth,float track,V ink,int style=0){
  if(str.empty())return;
  auto string=CFStringCreateWithCString(nullptr,str.c_str(),kCFStringEncodingUTF8);
  auto face=style==1?CFSTR("STSongti-SC-Bold"):style==2?CFSTR("Baskerville"):CFSTR("STSongti-SC-Regular");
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
 void medallion(float x,float y,float r,V ink,int motif){
  CGContextSaveGState(ctx);CGContextTranslateCTM(ctx,x,h-y);
  line(ink,max(1.f,.011f*r));
  CGContextStrokeEllipseInRect(ctx,CGRectMake(-r,-r,2*r,2*r));
  if(motif==0||motif==3){
   for(int k=0;k<16;k++){
    float v=(k-7.5f)*.083f,L=sqrtf(1-v*v)*.84f;
    CGContextMoveToPoint(ctx,-r*L,r*v);
    CGContextAddCurveToPoint(ctx,-.23*r,r*(v-.6f),.39*r,r*(v+.53f),r*L,r*v);
    CGContextStrokePath(ctx);
   }
  }else if(motif==1||motif==4){
   for(int i=0;i<52;i++){
    CGContextRotateCTM(ctx,2*M_PI/52);
    CGContextMoveToPoint(ctx,r*.36f,0);
    CGContextAddLineToPoint(ctx,r*(i%2?.83f:.94f),0);
    CGContextStrokePath(ctx);
   }
   fill(ink);CGContextFillEllipseInRect(ctx,CGRectMake(-.25*r,-.25*r,.5*r,.5*r));
  }else{
   int n=motif==2?8:14;
   for(int i=0;i<n;i++){
    CGContextRotateCTM(ctx,2*M_PI/n);
    if(motif==2){
     CGContextMoveToPoint(ctx,-.62*r,0);
     CGContextAddLineToPoint(ctx,.01*r,.875*r);
     CGContextAddLineToPoint(ctx,.62*r,0);CGContextStrokePath(ctx);
    }else CGContextStrokeEllipseInRect(ctx,CGRectMake(-.15*r,.025*r,.30*r,.89*r));
   }
  }
  CGContextRestoreGState(ctx);
 }
};
struct Commercial:Studio {
 int kind,motif,material,motion,ordinal,cue;
 V ink,accent,key,paper;
 float t,phaseT,s,ratio,offset=0,roll,rollX,rollY,anchor,tilt,base,fall,zoom;
 string brand,name,tag,en,caption;
 vector<unsigned char> copy;
 bool concept,portrait,cutout;
 void prepare(char** a){
  jar=a[1][0]=='j';w=atoi(a[2]);h=atoi(a[3]);ratio=float(w)/h;portrait=ratio<1.16f;
  height=2*atof(a[4]);depth=jar?1:.43;
  body=color(a[5]);cap=color(a[6]);ink=color(a[7]);bg=color(a[8]);accent=color(a[9]);
  motif=atoi(a[10]);material=atoi(a[11]);
  brand=a[12];name=a[13];tag=a[14];en=a[15];
  tw=atoi(a[16]);th=atoi(a[17]);frames=atoi(a[19]);kind=atoi(a[20]);motion=atoi(a[21]);
  angle0=atof(a[22]);angle1=atof(a[23]);caption=a[24];ordinal=atoi(a[25]);cue=atoi(a[26]);
  concept=!tw;
  cutout=a[1][0]=='c';
  if(cutout&&concept)exit(7);
  key=mix(accent,cream,.65f);
  if(lum(bg)>95)bg=bg*(95/lum(bg));
  if(concept){
   tw=1700;th=int(tw*(jar?.602f*height/2.29f:height*.5f));
   Plate label(tw,th);
   label.fill(body);CGContextFillRect(label.ctx,CGRectMake(0,0,tw,th));
   V pen=abs(lum(ink)-lum(body))<65?(lum(body)<126?cream:V{25,18,13}):ink;
   V foil=abs(lum(accent)-lum(body))<40?pen:accent;
   float ref=min(tw,th);
   for(int i:{0,1}){
    float margin=(.044f+.009f*i)*ref;
    label.line(foil,i?1.3f:3.4f,i?.75f:.95f);
    CGContextStrokeRect(label.ctx,CGRectMake(margin,margin,tw-2*margin,th-2*margin));
   }
   if(th<tw*.86f){
    label.medallion(tw*.246f,th*.50f,min(tw*.111f,th*.266f),foil,motif);
    label.type(brand,.604f*tw,.382f*th,.32f*th,.39f*tw,.019f*tw,pen,1);
    label.type(en,.604f*tw,.607f*th,.061f*th,.385f*tw,.012f*tw,foil,2);
    label.type(name,.604f*tw,.764f*th,.119f*th,.38f*tw,.014f*tw,pen);
   }else{
    label.type(en,.5f*tw,.114f*th,.043f*th,.72f*tw,.014f*tw,foil,2);
    label.medallion(.5f*tw,.373f*th,min(th*.184f,tw*.294f),foil,motif);
    label.type(brand,.5f*tw,.687f*th,.195f*th,.73f*tw,.025f*tw,pen,1);
    label.type(name,.5f*tw,.852f*th,.074f*th,.71f*tw,.016f*tw,pen);
   }
   art.swap(label.a);
  }else if(!cutout||!abstract()){
   art.resize(size_t(tw)*th*4);
   FILE* file=fopen(a[18],"rb");
   if(!file||fread(art.data(),1,art.size(),file)!=art.size())exit(6);
   fclose(file);
  }
  if(cutout&&!abstract())readSilhouette();
  float sc=min((jar?2.29f:2.f)/tw,(jar?.602f:1.f)*height/th);
  printWidth=tw*sc;printHeight=th*sc;
  // Reduce subpixel lettering before perspective sampling. Keep the physical print area unchanged.
  float footprint=min(w,h)*(kind==Detail||kind==Macro||kind==Reveal?1.69f:kind==Array?.51f:.885f);
  while(!cutout&&tw>1.67f*footprint&&min(tw,th)>16){
    int nw=tw/2,nh=th/2;
    for(int j=0;j<nh;j++)for(int i=0;i<nw;i++){
      auto origin=art.data()+8*(tw*j+i),dst=art.data()+4*(nw*j+i);
      for(int c=0;c<4;c++)dst[c]=(int(origin[c])+origin[c+4]+origin[c+tw*4]+origin[c+tw*4+4]+2)/4;
    }
    tw=nw;th=nh;
  }
  Plate txt(w,h);
  float f=min(w,h), cx=portrait?w*.50f:w*.273f;
  V text=lum(ink)>166?mix(ink,cream,.25f):mix(cream,ink,.09f);
  if(kind==Final){
    if(portrait) f=min(f,h*.783f);
    float cy=portrait?h*.736f:h*.48f;
    float maxw=w*(portrait?.80f:.347f);
    txt.type(en,cx,cy-.13f*f,.028f*f,.78f*maxw,.009f*f,key,2);
    txt.type(brand,cx,cy,.113f*f,maxw,.012f*f,text,1);
    txt.type(name,cx,cy+.115f*f,.047f*f,maxw,.010f*f,text);
    txt.fill(key,.68);
    CGContextFillRect(txt.ctx,CGRectMake(cx-maxw*.34f,h-cy-.183f*f,maxw*.68f,max(1.f,f*.0013f)));
    txt.type(tag,cx,cy+.247f*f,.038f*f,maxw,.004f*f,text);
  }else if(!caption.empty()&&kind!=Top&&kind!=Array&&kind!=Detail&&kind!=Macro){
    float cy=portrait?h*.84f:h*.515f;
    txt.type(caption,cx,cy,f*.062f,w*(portrait?.74f:.356f),f*.009f,text);
    txt.fill(key,.86);CGContextFillRect(txt.ctx,CGRectMake(cx-f*.044f,h-cy+f*.075f,f*.088f,max(1.f,f*.0024f)));
  }
  copy.swap(txt.a);
 }
 bool abstract()const{return kind==Atmosphere||kind==Impact||kind==Material||kind==Texture;}
 void place(int frame){
   t=float(frame)/max(1,frames-1);
   // Map the chosen foley frame to the centre of the light pass without resampling frames.
   float mark=frames<9||kind==Final?.50f:clamp(float(cue)/(frames-1),.06f,.92f);
   phaseT=t*(1-mark)/(mark+t*(1-2*mark));
   float q=smooth(0,kind==Final?.76f:1.f,phaseT);
   s=motion==Steady?0:motion==Slow?q*.74f:q;
   move=lerp(-1.24f,1.29f,.18f*t+.82f*q);
   base=height*.5f;
   fall=motion==Fall?1:motion==Rise?-1:0;
   if(cutout){
     if(!abstract())placeSilhouette();
     return;
   }
   float a=lerp(angle0,angle1,motion==Slow?q:s);
   if(motion==OrbitMove&&fabsf(angle1-angle0)<6)a+=(1-s)*23;
   bool left=!caption.empty()&&!portrait;
   bool low=!caption.empty()&&portrait;
   float z0=1,z1=1,tilt0=.19,tilt1=.09,r0=0,r1=0;
   offset=0;anchor=0;
   switch(kind){
    case Reveal:z0=1.93f;z1=1.04f;base=height*(.64f-.14f*s);r0=-.19f;tilt0=.29f;
      if(left){offset=.19f;z0=1.32f;}if(low){anchor=-.095f;z1=.89;}break;
    case Macro:z0=3.64f;z1=2.17f;r0=-.19f;r1=.07f;
      base=height*(jar?.874f-.19f*s:.67f-.20f*s);tilt0=.07f;tilt1=.027f;break;
    case Detail:z0=2.28f;z1=2.83f;tilt0=.027f;tilt1=.112f;r0=.116f;r1=-.018f;
      base=height*(jar?.38f:.324f);break;
    case Top:tilt0=1.45f;tilt1=1.16f;z0=1.18f;z1=1.48f;r0=-.50f;r1=.162f;break;
    case Final:offset=portrait?0:.207f;anchor=portrait?-.177f:0;z0=portrait?.68f:1.04f;z1=portrait?.72f:1.10f;
      if(portrait&&ratio<.71f){z0=.83f;z1=.85f;}
      a=motion==Steady?0:angle0*(1-q);tilt0=.113f;tilt1=.052f;break;
    case Array:z0=portrait?.54:.66;z1=portrait?.37f:.755f;tilt0=.31f;tilt1=.123f;break;
    case Hero:case Orbit:z0=kind==Hero?1.24f:.89f;z1=kind==Hero?.99f:1.06f;
      tilt0=kind==Hero?.045f:.48f;tilt1=.089f;
      if(left)offset=.21f;if(low){anchor=-.1;z0*=.82f;z1*=.82f;}break;
    default:break;
   }
   if(motion==Pull&&z0<z1)swap(z0,z1);
   if(motion==Push&&z0>z1)swap(z0,z1);
   if(motion==Slide)offset+=(s-.5f)*.134f;
   if((motion==Rise||motion==Fall)&&kind!=Final)anchor+=fall*(s-.5f)*.139f;
   float angle=a*.017453293f;
   tilt=lerp(tilt0,tilt1,s);roll=lerp(r0,r1,s);
   float radius=jar?1:hypotf(1,depth);
   float distance=9*max(radius,height/2);
   right={cosf(angle),0,-sinf(angle)};
   V front={sinf(angle),0,cosf(angle)};
   ahead=front*(-cosf(tilt))+V{0,-sinf(tilt),0};
   up=front*(-sinf(tilt))+V{0,cosf(tilt),0};
   eye=V{0,base,0}-ahead*distance;
   zoom=lerp(z0,z1,s);
   float margin=kind==Final&&!portrait?1.97f:1.f;
   if((kind==Hero||kind==Orbit||kind==Reveal)&&left)margin=1.85f;
   view=1.325f/distance*max((height+.32f*radius)*ratio,2*radius*margin)/zoom;
   rollX=cosf(roll);rollY=sinf(roll);
 }
 V panel(V p,V n,V d)const{
   V c=shade(p,n,d);
   float y=p.y/height,a=atan2f(p.x,p.z),side=dot(p,right);
   float naked=(jar&&(y>.75f||y<.064f))||!jar&&p.z<depth-.002f;
   float streak=soft(side-move+.23f*(y-.5f),.26f);
   if(!naked&&concept){
     float foil=sat((abs(lum(c)-.90f*lum(body))-17)*.015f);
     c=c+key*(foil*streak*.52f);
   }
   float rim=sq(1-sat(-dot(n,d)));
   if(naked&&p.y>height*.75f&&n.y>.99f&&concept){
     float r=jar?hypotf(p.x,p.z):max(abs(p.x),abs(p.z)/depth);
     float f=soft(r-.737f,.005f)+soft(r-.7f,.003f)+soft(r-.268f,.006f);
     if(r<.255f&&jar)f+=smooth(.9,1,sin(a*24))*.76f;
     c=c+key*(f*.53f);
   }
   return c*(.94f+.06f*y)+key*(.168f*rim+.051f*streak);
 }
 V world(float x,float y)const{
   float shift=.19f+.087f*s;
   float beam=soft(x-shift+y*.32f,.095f)*soft(y+.38f,.36f);
   float sky=soft(x-.18f,.41f)*soft(y,.463f);
   V haze=bg*(.49f+.90f*sky)+accent*(.33f*sky+.15f*beam)+key*(.22f*beam+.083f*soft(x+.33,.19f)*soft(y,.33f));
   return haze;
 }
 // A supplied front view is a separate compositing layer. No new surfaces, skew,
 // perspective, relighting, occlusion, colour grading or inpainting of the product.
 float leftPx,topPx,srcW,srcH,detailX,detailY,scalePx,centerX,centerY,spacing;
 int taps;
 void readSilhouette(){
   int left=tw,top=th,right=-1,bottom=-1;
   for(int j=0;j<th;j++)for(int i=0;i<tw;i++){
     auto p=art.data()+4*(j*tw+i);
     if(p[3]){
       left=min(left,i);right=max(right,i);top=min(top,j);bottom=max(bottom,j);
     }
     // Premultiply before filtering so the RGB of fully transparent texels cannot bleed.
     for(int c=0;c<3;c++)p[c]=(int(p[c])*p[3]+127)/255;
   }
   if(right<left||bottom<top)exit(7);
   leftPx=left;topPx=top;srcW=right-left+1;srcH=bottom-top+1;
   // Prefer a visible patch for close-ups of hollow or asymmetric objects.
   float score=-1e9f;
   for(int j=top;j<=bottom;j+=max(1,int(srcH/150)))
    for(int i=left;i<=right;i+=max(1,int(srcW/150))){
      float u=(i+.5f-left)/srcW,v=(j+.5f-top)/srcH;
      float weight=art[4*(j*tw+i)+3]/255.f;
      float d=weight-2*sq(u-(kind==Macro?.37f:.59f))-2*sq(v-(kind==Top?.21f:kind==Macro?.42f:.59f));
      if(weight>0&&d>score){score=d;detailX=u;detailY=v;}
    }
   if(score< -1e8f)detailX=detailY=.5f;
 }
 void placeSilhouette(){
   bool close=kind==Macro||kind==Detail||kind==Top;
   bool copySpace=kind==Final||(!caption.empty()&&!close&&kind!=Array);
   float width=.78f,height=.76f,cx=.5f,cy=.472f;
   if(copySpace){
     if(portrait){height=kind==Final?.49f:.62f;cy=kind==Final?.313f:.39f;}
     else{width=.40f;cx=.716f;}
   }
   float z0=.90f,z1=1.03f;
   if(kind==Reveal){z0=copySpace?1.04f:1.51f;z1=.985f;}
   if(kind==Orbit){z0=.86f;z1=.975f;}
   if(kind==Array){width=.25f;height=.64f;z0=.82f;z1=1.f;}
   if(kind==Final){z0=.96f;z1=1.f;}
   if(close){
     z0=kind==Macro?2.26f:1.26f;
     z1=kind==Macro?1.67f:1.87f;
   }
   if((motion==Push&&z0>z1)||(motion==Pull&&z0<z1))swap(z0,z1);
   scalePx=min(w*width/srcW,h*height/srcH)*lerp(z0,z1,s);
   if(close){
     cx+=(.5f-detailX+.128f*(s-.5f))*srcW*scalePx/w;
     cy+=(.5f-detailY-.108f*(s-.5f))*srcH*scalePx/h;
   }
   if(kind!=Final){
     if(kind==Orbit||motion==Slide||motion==OrbitMove)cx+=(s-.5f)*(copySpace?.046f:.119f);
     cy+=fall*(s-.5f)*.093f;
   }
   centerX=cx*w;centerY=cy*h;spacing=kind==Array?.296f*w:0;
   offset=cx-.5f;
   taps=clamp(int(ceilf(.80f/scalePx)),1,5);
 }
 struct RGBA{V color;float alpha;};
 RGBA samplePNG(float x,float y,int samples)const{
   V sum;
   float alpha=0;
   // Box-filter minified pixels with bilinear subpixel samples. Outside is transparent.
   for(int j=0;j<samples;j++)for(int i=0;i<samples;i++){
     float u=(x+(i+.5f)/samples-.5f)/scalePx+leftPx+.5f*srcW-.5f;
     float v=(y+(j+.5f)/samples-.5f)/scalePx+topPx+.5f*srcH-.5f;
     int a=floorf(u),b=floorf(v);
     for(int dy=0;dy<2;dy++)for(int dx=0;dx<2;dx++){
       if(a+dx<0||a+dx>=tw||b+dy<0||b+dy>=th)continue;
       float weight=(dx?u-a:1-u+a)*(dy?v-b:1-v+b);
       auto p=art.data()+4*((b+dy)*tw+a+dx);
       sum=sum+V{float(p[0]),float(p[1]),float(p[2])}*weight;
       alpha+=p[3]*weight;
     }
   }
   float factor=1.f/(samples*samples);
   return {sum*factor,sat(alpha*factor/255)};
 }
 float localX(float x)const{
   x-=centerX;
   return spacing?x-spacing*clamp(roundf(x/spacing),-1.f,1.f):x;
 }
 V backplate(float x,float y)const{
   float dx=localX((x+.5f)*w),dy=(y+.5f)*h-centerY;
   float hw=srcW*.5f*scalePx,hh=srcH*.5f*scalePx;
   float X=dx/w,Y=dy/h;
   float floorY=(dy-hh)/h;
   float streak=x+.28f*y-.34f*move;
   float light=soft(streak,.082f)*soft(y+.38f,.315f);
   float halo=soft(X,.25f)*soft(Y,.331f);
   V sky=world(x,y)*.68f+key*(.33f*light+.17f*halo)+accent*(.23f*halo);
   V floor=bg*.64f+accent*(.22f*soft(X,.28f)*soft(floorY,.205f))
           +key*(.101f*soft(streak,.156f)*soft(floorY,.124f));
   float shadow=soft(dx,hw*.8f+h*.047f)*soft(floorY,.028f);
   floor=floor*(1-.79f*shadow);
   V env=mix(sky,floor,smooth(-.196f,-.006f,floorY));
   if(floorY>=0&&floorY<.24f&&abs(dx)<hw+1&&dy<3*hh){
     auto mirror=samplePNG(dx,2*hh-dy,min(taps,2));
     float f=.275f*soft(floorY,.107f);
     env=env*(1-f*mirror.alpha)+mirror.color*f;
   }
   return env;
 }
 V product(float x,float y)const{
   float u=x-offset,v=(anchor-y)/ratio;
   float xx=u*rollX+v*rollY,yy=v*rollX-u*rollY;
   V d=unit(ahead+right*(xx*view)+up*(yy*view));
   V o=eye;
   if(kind==Array){
     float dx=dot(eye,right)+dot(d,right)*(-dot(eye,ahead)/dot(d,ahead));
     int id=dx<-1.345f?-1:dx>1.345f?1:0;
     if(id)o=o-(right*(id*2.84f)+ahead*(.93f+abs(id)*.17f));
   }
   Hit h0=hit(o,d);
   if(h0.t<1e5){
     V p=o+d*h0.t;
     V c=panel(p,h0.normal,d);
     if(kind==Reveal)c=c*(.22f+.78f*smooth(-.16f,.66f,t+x*.19f));
     return c;
   }
   V sky=world(x,y);
   if(d.y>=-.0001f)return sky;
   V f=o+d*(-o.y/d.y);
   float r=hypotf(f.x,f.z);
   if(r>20)return sky;
   float gap=jar?r-1:max(abs(f.x)-1,abs(f.z)-depth);
   float edge=smooth(0,.25f,gap);
   V floor=bg*(.53f+.26f*soft(r-3,.9f))+accent*(.08f+.27f*soft(dot(f,right)+.73f,1.47f));
   float ring=kind==Array?0:soft(r-1.65f,.012f)+.32f*soft(r-1.73f,.011f);
   floor=floor*(.29f+.61f*edge)+key*ring*(.093f+.195f*soft(dot(f,right)-move,.73f));
   V mirror{d.x,-d.y,d.z};
   if(r<6){
    Hit hit2=hit(f,mirror);
    if(hit2.t<1e5){
     V p=f+mirror*hit2.t;
     floor=mix(floor,panel(p,hit2.normal,mirror),.39f*soft(p.y,height*.32f));
    }
   }
   return mix(sky,floor,smooth(15,4,r));
 }

 // A projected relief field. Normal changes are evaluated in camera space before specular lighting.
 V surface(float x,float y)const{
   float tempo=motion==Slow?.65f:1;
   float z=(kind==Impact?abs(phaseT-.5f)*(phaseT>.5f?2.f:.64f):phaseT)*tempo;
   float dx=(motion==Slide?(s-.5f)*.32f:.024f*s);
   float k=motion==Pull?.75f+s*.37f:1.07f-s*.26f;
   float X=(x+dx-(caption.empty()?.047f:.204f))*k;
   float Y=(y+(fall*.16f)*s)*k;
   float u=X*1.8f,v=Y+.24f*X;
   V bg0=world(x,y);
   if(kind==Atmosphere){
     float haze=noise(u*4+7-z*1.2f,v*2.8f-z);
     haze+=.43f*noise(u*9+haze,v*6.25f+z*1.7f);
     float band=x+.36f*y-.097f*s;
     float sun=soft(band-.191f,.218f)*soft(y+.529f,.43f);
     float shafts=.51f+.25f*sin(61*band)+.22f*sin(34*band+3.19f);
     float aura=soft(x-.16f,.17f)*soft(y-.09f,.23f);
     return bg0*(.83f+.26f*haze)+accent*(.37f*aura*(1+haze))
           +key*(sun*(.48f+.26f*haze+.48f*shafts)+.13f*haze);
   }
   if(kind==Material&&motif!=3){
     float b=soft(y+.3f,.31f)*soft(x-.21f-.073f*s,.24f);
     return bg0*.79f+accent*(.22f*soft(x-.21f,.34f)*soft(y-.16f,.21f))+key*b*.55f;
   }
   if(motif==0 || (kind==Impact&&material==Bubble)){
     float a=kind==Impact?.086f+.92f*z:.56f+.41f*z;
     float u=X*(kind==Texture?1.94f:1.21f),v=(Y-.016f)*(kind==Texture?.66f+.32f*s:1.21f+.56f*s);
     float r=sqrtf(sq(u)+sq(v))+.00001f;
     float warp=.012f*(sinf(21*u+v+5*a)+.52f*sinf(34*v-u-4*a)+sinf(12*v-7*u+2*a));
     float d=r-.95f*a+.6f*warp;
     float slope=1.06f*cosf(29*d)*soft(d,.23f)/(1+1.4f*r);
     slope+=.49f*cosf(46*d+1.2f)*soft(d+.33f,.26f)*smooth(.06f,.36f,a);
     slope+=.32f*sinf(55*d-.8f)*soft(d+.56f,.25f)*smooth(.26f,.57f,a);
     slope+=.16f*sinf(49*d+1)*soft(d+.79f,.38f)*smooth(.51f,.88f,a);
     slope+=.17f*sinf(v*17+a*3-u*5);
     V n=unit({u/r*slope+.077f*sinf(9*v+6*u+a),1,v/r*slope+.043f*cosf(u*3+4*v-2*a)});
     V D=unit({u*.29f,-.63f-.28f*v,-.77f});
     V R=D-n*(2*dot(D,n));
     float band=R.y+.4f*R.x+.14f*R.z;
     float ribbon=soft(band-.58f,.122f)+.81f*soft(band-.68f,.039f);
     float glint=soft(band-.57f,.018f)*soft(R.x+.18f,.38f);
     float sun=soft(R.x+.31f,.18f)*soft(R.y-.65f,.44f);
     return bg0*.55f+body*(.29f+.19f*sinf(4*v-u-.5f*a))
           +accent*(ribbon*.52f+.47f*sun+.13f*soft(d,.5f))
           +key*(glint*.69f+sun+.61f*soft(R.z+.22f,.112f)*soft(R.x-.35f,.41f));
   }
   float p=v+.19f*sinf(3.78f*u-.16f+1.13f*z)+.087f*sinf(7.13f*u+v*3-z*2.7f);
   float slope=.64f*sinf(18*p-3*z)+.25f*sinf(31*p+u*7-2*z)+.18f*cosf(22*p-.73f*u+3*z);
   if(motif==2){
     float ix=floorf((u+v)*8),iy=floorf((v-u)*6);
     float facet=grain(int(ix)+unsigned(int(iy))*171);
     slope=.34f*slope+facet+.29f*sinf(7*u+v-2*z);
   }
   float fold=.56f+.41f*sin(19*p+1.24f-z*3);
   float weave=.5f+.5f*sinf(1156*p-z*22);
   float sheen=soft(slope-.46f,.23f)*(.61f+.33f*sin(u*8+v*5+z*3));
   float keyline=soft(slope-.52f,.038f);
   float band=soft(x-.32f+.55f*s+.31f*y,.27f);
   float flecks=motif==1||motif==5?noise(u*237,p*289)*.14f:0;
   V cloth=bg0*.38f+body*(.16f+.74f*fold)+accent*(.39f*sheen+.11f*band+.026f*weave+flecks)+key*(.29f*sheen+keyline*.38f*band);
   return kind==Material?mix(cloth,bg0,.61f):cloth;
 }
 struct Object{float x,y,r,angle,depth,phase;};
 void emit(vector<V>& image)const{
   int count=kind==Material?48:kind==Impact?97:31;
   if(kind==Texture)count=material==Silk||material==Light||material==Paper?0:11;
   if(kind==Atmosphere)count=material==Light?0:16;
   if(material==Particle||material==Light||material==Silk)count=kind==Impact?70:20;
   float unitPx=min(w,h);
   float Z=phaseT*(motion==Slow?.55f:1.f);
   for(int i=0;i<count;i++){
     int id=ordinal*337+i*17;
     float depth=(i+.5f)/count;
     float phase=(grain(id)+.5f)*6.28318f;
     float phi=phase+Z*(.13f+grain(id+3)*.51f);
     float spin=kind==Material?1.14f:1.76f;
     float a=phase+.5f+Z*spin*(grain(id+4)+.4f),c=cosf(a),e=sinf(a);
     float radius=unitPx*(.016f+.117f*depth*depth)*(1+.84f*grain(id+14));
     if(kind==Impact)radius*=.54f;
     if(kind==Atmosphere)radius*=.51f;
     if(kind==Texture)radius*=1.86f;
     if(material==Light||material==Particle||material==Gold||material==Silk)radius*=.39f;
     float x=(.50f+1.38f*grain(id+1))*w+Z*unitPx*.34f*grain(id+6);
     float y=(.50f+1.55f*grain(id+2))*h+Z*unitPx*(fall?fall*.57f:.38f);
     if(kind==Impact){
       float power=.19f+.91f*(grain(id+1)+.5f);
       float dt=(phaseT-.5f)*2;
       float burst=dt<0?.42f*dt*dt:1.12f*sqrtf(dt+.025f)-.177f;
       float travel=(.062f+power*burst*(motion==Slow?.62f:1))*unitPx;
       x=(caption.empty()?.5f:.66f)*w+cosf(phi)*travel;
       y=.51f*h-sinf(phi)*travel+unitPx*.19f*Z*(Z-.75f);
     }
     bool star=kind==Material&&i==count-1&&material!=Light&&material!=Particle&&material!=Silk;
     if(star){
       x=w*(caption.empty()?.49f:.68f)+unitPx*(s-.5f)*.147f;
       y=h*.493f+unitPx*(s-.5f)*(fall?fall*.137f:-.078f);
       radius=unitPx*(.202f+.073f*s);
       a=.6f+1.09f*s;c=cosf(a);e=sinf(a);
     }
     if(x+radius<0||x-radius>w||y+radius<0||y-radius>h)continue;
     float aspect=material==Tea?.35f:material==Seed?.48f:material==Coffee?.694f:
                  material==Flower?.66f:material==Gold||material==Paper?.62f:1.f;
     if(material==Bubble||material==Pearl)radius*=.74f;
     float focus=star?1:smooth(.15,.68,depth)*smooth(1,.94,depth);
     float blur=clamp((1.18f/radius)+(.95f-focus)*.24f,.017f,.8f);
     for(int j=max(0,int(y-radius*1.1));j<min(h,int(y+radius*1.1f+1));j++){
       for(int m=max(0,int(x-radius*1.1f));m<min(w,int(x+radius*1.1f+1));m++){
         float X=(m+.5f-x)/radius,Y=(j+.5f-y)/radius;
         float u=c*X+e*Y,v=(c*Y-e*X)/aspect;
         if(material==Flower)v+=.26f*(u*u-.5f);
         float d=u*u+v*v;
         if(material==Tea||material==Seed)d+=.69f*abs(u*v);
         if(material==Paper||material==Gold)d=max(sq(u*1.35f),sq(v*1.35f));
         if(material==Rock)d+=.11f*noise(u*5,v*5);
         if(d>1.12f)continue;
         V& dst=image[j*w+m];
         float alpha=smooth(1.05f,.99f-blur,d);
         float z=sqrtf(max(0.f,1-d));
         float key1=sat(.26f+.56f*z+.54f*X-.53f*Y);
         float rim=soft(z-.21f,.25f)*(.56f+.51f*X);
         float glint=soft(X-.43f,.23f)*soft(Y+.53f,.26f);
         float rough=grain(int(347*(u+1))*313u+int(276*(v+1)));
         V col;
         if(material==Coffee||material==Tea||material==Seed||material==Flower||material==Fruit||material==Rock){
           float ridge=noise(7*u,9*v)+.36f*noise(23*u,29*v)+.20f*noise(56*u,76*v);
           float dimple=v+.086f*sinf(u*4+phase)+.022f*ridge;
           float seam=soft(dimple,.054f);
           float detail=soft(abs(dimple)-.072f,.041f)*.17f;
           V pigment=material==Coffee?V{114,56,29}:material==Tea?V{143,93,43}:material==Seed?mix(accent,cream,.36f):
                     material==Flower?mix(body,accent,.48f):material==Rock?mix(body,cream,.13f):mix(body,accent,.61f);
           float micro=.92f+.081f*rough+.31f*ridge;
           if(material==Tea||material==Flower){
             micro+=(.076f+.085f*sinf((u-abs(v)*.41f)*67+ridge*2.2f))*focus;
             detail*=.36f;seam*=.21f;
           }
           if(material==Fruit){
             micro+=.21f*noise(u*31,v*41);
             detail=0;seam=0;glint*=2;
           }
           if(material==Rock){
             seam=0;detail=.27f*sat(ridge);glint*=.3f;
           }
           col=pigment*((.28f+1.05f*key1)*(1-.68f*seam)*micro)+key*(rim*.64f+detail+.18f*glint);
         }else if(material==Bubble){
           col=dst*(.41f+.78f*z)+key*(.74f*rim+.9f*glint+.29f*soft(z-.39f,.09f)*(.51f-.5f*X));
         }else if(material==Gold||material==Paper){
           col=mix(accent,cream,material==Gold?.16f:.67f)*(.41f+.51f*key1+.53f*soft(v+.28f*u+.41f*sin(a),.42f)+.056f*rough);
         }else{
           col=accent*(.12f+.58f*key1)+key*(.49f*key1+.34f*rim+.51f*glint);
           if(material==Particle||material==Light||material==Silk)alpha*=.13f+.73f*z;
         }
         dst=mix(dst,col,alpha*(.22f+.78f*focus));
       }
     }
   }
 }
 void dust(vector<V>& img)const{
  int count=abstract()?226:59;
  for(int n=0;n<count;n++){
    int id=5327*ordinal+n*317;
    float d=grain(id)+.5f;
    float m=1.12f+.20f*s*d;
    float a=grain(id+2)*6.28f+s;
    float x=w*(.5f+grain(id+3)*m)+8*sin(a*3);
    float y=h*(.51f+grain(id+4)*m+.15f*d*lerp(.5f,-.5f,t));
    if(!abstract()&&abs(x/w-.5f-offset)<.205f&&abs(y/h-.5f)<.42f)continue;
    float r=(.9f+d*4.7f)*min(w,h)/720;
    if(n%12==0)r*=3.1f;
    float alpha=(.045f+.34f*sq(sinf(2*a)))/(1+r*.31f);
    for(int i=max(0,int(y-1.72f*r));i<min(h,int(y+1.72f*r)+1);i++)
     for(int j=max(0,int(x-1.72f*r));j<min(w,int(x+1.72f*r)+1);j++){
       float d=(sq(i-y)+sq(j-x))/sq(r);
       V& p=img[i*w+j];p=p+key*(alpha*soft(d,.81f));
     }
  }
 }
 void frame(int frame,vector<V>& img,vector<unsigned char>& rgb){
   place(frame);
   auto around=[&](auto f){
    thread pool[5];
    for(int k=0;k<5;k++)pool[k]=thread([&,k]{
      for(int j=h*k/5;j<h*(k+1)/5;j++)
       for(int i=0;i<w;i++)f(i,j);
    });
    for(auto& th:pool)th.join();
   };
   around([&](int i,int j){
     float x=(i+.5f)/w-.5f,y=(j+.5f)/h-.5f;
     img[j*w+i]=abstract()?surface(x,y):cutout?backplate(x,y):product(x,y);
   });
   // Supersample actual contrast edges only, including the rolled cap and print.
   if(!abstract()&&!cutout){
     vector<unsigned char> edge(w*h);
     around([&](int i,int j){
       int m=j*w+i;
       if(i>0&&j>0&&i+1<w&&j+1<h){
         float val=lum(img[m]);
         edge[m]=max(max(abs(val-lum(img[m-1])),abs(val-lum(img[m+1]))),
                     max(abs(val-lum(img[m-w])),abs(val-lum(img[m+w]))))>31;
       }
     });
     around([&](int i,int j){
       if(!edge[j*w+i])return;
       float x=(i+.5f)/w-.5f,y=(j+.5f)/h-.5f;
       V& v=img[j*w+i];
       v=(v+product(x-.33f/w,y-.24f/h)+product(x+.19f/w,y-.35f/h)+
          product(x+.38f/w,y+.21f/h)+product(x-.18f/w,y+.38f/h))*.2f;
     });
   }
   if(abstract())emit(img);
   dust(img);
   float fade=frames<5?1:kind==Final?smooth(.016f,.225f,t):smooth(.064f,.262f,t)*smooth(.97f,.815f,t);
   float focus=motion==Focus?.88f*smooth(.5f,.033f,phaseT):0;
   if(focus>.008f){
     int radius=max(1,int(focus*min(w,h)*.009f));
     vector<V> blur(w*h);
     around([&](int i,int j){
       V a;
       for(int d=-radius;d<=radius;d++)a=a+img[j*w+clamp(i+d,0,w-1)];
       blur[j*w+i]=a*(1.f/(1+2*radius));
     });
     around([&](int i,int j){
       V a;
       for(int d=-radius;d<=radius;d++)a=a+blur[clamp(j+d,0,h-1)*w+i];
       img[j*w+i]=mix(img[j*w+i],a*(1.f/(1+2*radius)),focus);
     });
   }
   around([&](int i,int j){
     int k=j*w+i;
     float x=(i+.5f)/w-.5f,y=(j+.5f)/h-.5f;
     V c=img[k]*(1-.48f*x*x-.43f*y*y);
     if(kind==Impact){
       float glow=soft(phaseT-.5f,.082f)*soft(x-(caption.empty()?0:.16f),.17f)*soft(y,.276f);
       c=c+key*(.61f*glow);
     }
     if(kind==Final||(!caption.empty()&&kind!=Macro&&kind!=Detail&&kind!=Array&&kind!=Top)){
       float wash=portrait?smooth(.062f,.27f,y):smooth(.08f,-.17f,x);
       c=c*(1-.73f*wash*fade);
     }
     auto p=&copy[4*k];
     c=c*(1-fade*p[3]/255.f)+V{float(p[0]),float(p[1]),float(p[2])}*fade;
     float random=grain(k*6841u+frame)*2;
     auto ch=[&](float a){if(a>223)a=223+32*(1-expf((223-a)*.03125f));return static_cast<unsigned char>(clamp(a+random+.5f,0.f,255.f));};
     auto dst=rgb.data()+3*k;dst[0]=ch(c.x);dst[1]=ch(c.y);dst[2]=ch(c.z);
     // Composite last. Even reveal, focus, grain and title treatments leave the supplied pixels intact.
     if(cutout&&!abstract()){
       float dx=localX(i+.5f),dy=j+.5f-centerY;
       float margin=.5f+scalePx*.5f;
       if(abs(dx)<=srcW*scalePx*.5f+margin&&abs(dy)<=srcH*scalePx*.5f+margin){
         auto src=samplePNG(dx,dy,taps);
         V out=src.color+V{float(dst[0]),float(dst[1]),float(dst[2])}*(1-src.alpha);
         auto byte=[](float a){return static_cast<unsigned char>(clamp(a+.5f,0.f,255.f));};
         dst[0]=byte(out.x);dst[1]=byte(out.y);dst[2]=byte(out.z);
       }
     }
   });
 }
};
int main(int argc,char**argv){
 if(argc!=27)return 1;
 Commercial set;
 set.prepare(argv);
 vector<V> view(set.w*set.h);
 vector<unsigned char> rgb(set.w*set.h*3);
 for(int n=0;n<set.frames;n++){
   set.frame(n,view,rgb);
   if(fwrite(rgb.data(),1,rgb.size(),stdout)!=rgb.size())return 3;
 }
 return 0;
}

