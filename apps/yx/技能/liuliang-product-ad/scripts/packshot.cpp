// Pinhole camera and softbox studio in product coordinates. Front is +Z.
// The jar follows a piecewise conical profile. Both products meet y=0.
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
struct Hit {float t=1e6; V normal;};
struct Studio {
    bool jar;
    int w,h,frames,tw,th;
    float height,depth,angle0,angle1,zoom0,zoom1;
    V body,cap,bg;
    vector<unsigned char> art;
    V eye,right,up,ahead;
    float view,move,printWidth,printHeight;
    static constexpr V light={250,226,200};

    void camera(int frame){
        float t=frames>1?float(frame)/(frames-1):1;
        float s=smooth(0,.94f,t);
        float angle=(angle0+(angle1-angle0)*s)*.017453293f;
        move=-1.35f+2.7f*s;
        float tilt=.157f-.053f*s, radius=jar?1:hypotf(1,depth);
        float distance=10*max(radius,height/2);
        right={cosf(angle),0,-sinf(angle)};
        V front={sinf(angle),0,cosf(angle)};
        ahead=front*(-cosf(tilt))+V{0,-sinf(tilt),0};
        up=front*(-sinf(tilt))+V{0,cosf(tilt),0};
        eye=V{0,height/2,0}-ahead*distance;
        view=1.31f/distance*max((height+.32f*radius)*w/h,2*radius)/(zoom0+(zoom1-zoom0)*s);
        float scale=min((jar?2.29f:2.f)/tw,(jar?.602f:1.f)*height/th);
        printWidth=scale*tw; printHeight=scale*th;
    }
    V tex(int x,int y) const {
        auto p=art.data()+(x+y*tw)*4;
        return mix(body,{float(p[0]),float(p[1]),float(p[2])},p[3]/255.f);
    }
    V label(float x,float y) const {
        float u=(.5f+x/printWidth)*(tw-1),v=(.5f-y/printHeight)*(th-1);
        if(u<0 || u>tw-1 || v<0 || v>th-1) return body;
        int i=min(int(u),tw-2),j=min(int(v),th-2);
        return mix(mix(tex(i,j),tex(i+1,j),u-i),mix(tex(i,j+1),tex(i+1,j+1),u-i),v-j);
    }
    Hit carton(V o,V d) const {
        float t=-1e6,far=1e6;
        auto slab=[&](float a,float b,float r){
            if(fabsf(b)<1e-8f)return fabsf(a)<=r;
            float l=(-r-a)/b,h=(r-a)/b;
            t=max(t,min(l,h)); far=min(far,max(l,h)); return t<far;
        };
        if(!slab(o.x,d.x,1)||!slab(o.z,d.z,depth)||!slab(o.y-height/2,d.y,height/2)||t<=0)return {};
        V p=o+d*t;
        // Narrow folded-paper highlight at panel edges.
        auto bevel=[](float v,float r){return copysignf(smooth(r-.014f,r,fabsf(v)),v);};
        return {t,unit({bevel(p.x,1),bevel(p.y-height/2,height/2),bevel(p.z,depth)})};
    }
    Hit vessel(V o,V d) const {
        static const float profile[][2]={{0,.91},{.005,.951},{.015,.975},{.04,.99},
            {.062,.99},{.065,1},{.67,1},{.673,.99},{.7,.98},{.72,.95},{.74,.89},
            {.75,.89},{.754,.98},{.762,.988},{.77,.983},{.775,.979},{.965,.979},
            {.982,.973},{.993,.956},{1,.928},{1,0}};
        float a=sq(d.x)+sq(d.z),b=d.x*o.x+d.z*o.z,c=sq(o.x)+sq(o.z);
        float disc=b*b-a*(c-1);
        if(disc<=0) return {};
        float z=sqrtf(disc),y0=o.y+d.y*(-b-z)/a,y1=o.y+d.y*(-b+z)/a;
        Hit hit;
        for(size_t i=1;i<sizeof(profile)/sizeof(*profile);++i){
            auto l=profile[i-1],r=profile[i];
            float low=l[0]*height,high=r[0]*height;
            if(max(y0,y1)<low-.0001f||min(y0,y1)>high+.0001f)continue;
            if(low==high){
                if(d.y>=0)continue;
                float t=(high-o.y)/d.y;
                V p=o+d*t;
                if(t>0&&t<hit.t&&sq(p.x)+sq(p.z)<=sq(l[1]))hit={t,{0,1,0}};
                continue;
            }
            float m=(r[1]-l[1])/(high-low),v=l[1]+m*(o.y-low),k=m*d.y;
            float A=a-k*k,B=b-v*k,C=c-v*v,F=B*B-A*C;
            if(F<0)continue;
            float q=-B-copysignf(sqrtf(F),B);
            auto test=[&](float t){
                if(!(t>0&&t<hit.t))return;
                V p=o+d*t;
                if(p.y<low-.000025f||p.y>high+.000025f)return;
                hit={t,unit({p.x,-m*hypotf(p.x,p.z),p.z})};
            };
            if(A!=0)test(q/A);
            if(q!=0)test(C/q);
        }
        return hit;
    }
    Hit hit(V o,V d) const {return jar?vessel(o,d):carton(o,d);}
    V shade(V p,V n,V d) const {
        float y=p.y/height,angle=atan2f(p.x,p.z);
        float edge=sq(1-clamp(-dot(d,n),0.f,1.f));
        float a=atan2f(dot(n,right),-dot(n,ahead));
        float l=soft(a+.85f,.22f),r=soft(a-.91f,.19f);
        float sweep=soft(a-move,.26f),strip=soft(a-move,.05f);
        float key=soft(a+.42f,.88f);
        if(jar && y>.75f){
            float metal=.36f+.53f*key+.24f*sweep+.31f*edge+.16f*n.y;
            float glint=.52f*l+.46f*r+.67f*strip+.29f*sweep;
            float top=soft(dot(p,right)+move*.39f,.54f);
            float rim=soft(n.y-.49f,.32f);
            if(y<.775f)glint*=.26f;
            return cap*metal+light*(glint*(1-n.y)+.48f*top*n.y+.48f*rim);
        }
        if(jar && (y<.065f||y>.67f)){
            float arc=soft(y-.706f,.008f)*soft(a+.35f,.47f);
            float gleam=soft(a+.51f,.091f)*soft(y-.696f,.017f)+soft(a-.79f,.05f);
            V glass=body*.115f+light*(.22f*edge+.53f*arc+.43f*gleam+.15f*strip);
            return glass*(y>.736f?.31f:1.f);
        }
        bool front=jar||p.z>depth-.00003f;
        float x=jar?angle:p.x;
        V ink=front?label(x,p.y-(jar?.3675f:.5f)*height):body;
        float tex=grain(unsigned(int((x+4)*775))*1181u+unsigned(int((y+2)*970)));
        float falloff=jar?.69f+.24f*key+.15f*l+.12f*sweep:
                       .58f+.36f*max(n.z,0.f)+.22f*n.y+.04f*y;
        float spec=jar?.036f*sweep+.15f*edge:.06f*soft(p.x-move+.22f*(y-.5f),.29f);
        if(!jar)spec+=.28f*smooth(.01f,.25f,abs(n.z*n.x)+abs(n.z*n.y));
        float shadow=jar?.75f+.25f*smooth(.68f,.62f,y):1;
        return ink*((falloff+tex*.023f)*shadow)+light*spec;
    }
    V sample(float u,float v) const {
        V d=unit(ahead+right*(u*view)+up*(v*view));
        Hit surface=hit(eye,d);
        if(surface.t<1e5)return shade(eye+d*surface.t,surface.normal,d);
        V backdrop=bg*(.38f+1.17f*soft(u-.23f,.36f)*soft(v,.35f))
                  +light*(.11f*soft(u+.26f,.15f)*soft(v+.03f,.27f));
        if(d.y>=0)return backdrop;
        V f=eye+d*(-eye.y/d.y);
        float radius=hypotf(f.x,f.z);
        if(radius>12)return backdrop;
        float gap=jar?radius-1:max(abs(f.x)-1,abs(f.z)-depth);
        float shadeFloor=.31f+.69f*smooth(0,.6f,gap);
        V floor=(bg*.86f+light*(.12f*soft(dot(f,right)+.69f,.55f)))*shadeFloor;
        V reflected={d.x,-d.y,d.z};
        Hit mirror=hit(f,reflected);
        if(mirror.t<1e5){
            V p=f+reflected*mirror.t;
            floor=mix(floor,shade(p,mirror.normal,reflected),.29f*soft(p.y,height*.47f));
        }
        return mix(backdrop,floor,smooth(11,2,radius));
    }
    void draw(int frame,vector<unsigned char>& img){
        camera(frame);
        vector<thread> pool;
        for(int k=0;k<5;k++)pool.emplace_back([&,k]{
            for(int j=k;j<h;j+=5)for(int i=0;i<w;++i){
                float x=(i+.5f-w*.5f)/w,y=(h*.5f-j-.5f)/w;
                V col;
                // Rotated sampling grid for fine type and diagonal edges.
                for(float f:{-1.f,1.f})
                    col=col+sample(x+.125f*f/w,y+.375f*f/w)+sample(x-.375f*f/w,y+.125f*f/w);
                col=col*(.25f*(1-.43f*sq(x)-.29f*sq(y*w/h)));
                float grainVal=grain((i+j*w)*1431u+frame)*1.6f;
                auto channel=[&](float v){return static_cast<unsigned char>(clamp(v+grainVal+.5f,0.f,255.f));};
                auto dst=img.data()+3*(i+j*w);
                dst[0]=channel(col.x);dst[1]=channel(col.y);dst[2]=channel(col.z);
            }
        });
        for(auto& th:pool)th.join();
    }
};
int main(int argc,char**argv){
    if(argc!=16)return 1;
    Studio s{argv[1][0]=='j',atoi(argv[2]),atoi(argv[3]),atoi(argv[4]),atoi(argv[5]),atoi(argv[6]),
        2*float(atof(argv[7])),float(atof(argv[8])),float(atof(argv[9])),float(atof(argv[10])),
        float(atof(argv[11])),float(atof(argv[12])),color(argv[13]),color(argv[14]),color(argv[15])};
    s.art.resize(size_t(s.tw)*s.th*4);
    if(fread(s.art.data(),1,s.art.size(),stdin)!=s.art.size())return 2;
    vector<unsigned char> pixels(s.w*s.h*3);
    for(int n=0;n<s.frames;n++){
        s.draw(n,pixels);
        if(fwrite(pixels.data(),1,pixels.size(),stdout)!=pixels.size())return 3;
    }
}

