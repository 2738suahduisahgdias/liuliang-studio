// CPU studio renderer for 刘量 · AI 导演工作台与视频特效动效素材库.
// Right handed, Y up. The stream supplies geometry, poses and lights per frame.
// No scene scripts, shaders or paths from the planning model are executed.
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

using namespace std;
namespace {
constexpr float PI = 3.141592654f;
float sq(float x) { return x*x; }
float sat(float x) { return clamp(x, 0.f, 1.f); }
float smooth(float a, float b, float x) {
    float t = sat((x-a)/(b-a));
    return t*t*(3-2*t);
}
float bell(float x) { float a=x*x; return 1.f/(1+a*(1+.55f*a)); }
float strip(float x,float width) { return bell(x/width); }
struct V {
    float x=0, y=0, z=0;
    V operator+(V a) const { return {x+a.x,y+a.y,z+a.z}; }
    V operator-(V a) const { return {x-a.x,y-a.y,z-a.z}; }
    V operator*(float a) const { return {x*a,y*a,z*a}; }
    V operator*(V a) const { return {x*a.x,y*a.y,z*a.z}; }
    V operator/(float a) const { return *this*(1.f/a); }
    float dot(V a) const { return x*a.x+y*a.y+z*a.z; }
    V cross(V a) const { return {y*a.z-z*a.y,z*a.x-x*a.z,x*a.y-y*a.x}; }
    V unit() const { return *this/sqrtf(max(1e-20f,dot(*this))); }
};
struct UV { float u=0, v=0; };
template<class T> T lerp3(T a,T b,float t) { return a+(b-a)*t; }

template<class Callback>
void parallel(int rows,Callback run) {
    atomic<int> next{0};
    auto task = [&] {
        for (;;) {
            int start=next.fetch_add(4);
            if (start>=rows) break;
            for(int y=start;y<min(rows,start+4);++y) run(y);
        }
    };
    static const int threads=clamp(int(thread::hardware_concurrency()),1,6);
    vector<thread> workers;
    for(int i=1;i<threads;++i) workers.emplace_back(task);
    task();
    for(auto& t:workers) t.join();
}

// Quarter-size separable filters for contact shadows, reflections and bloom.
struct Pass {
    int w=0,h=0;
    vector<V> buffer,temp;
    void reset(int width,int height) {
        w=width; h=height;
        buffer.assign(w*h,{});
        temp.resize(w*h);
    }
    void blur(int rx,int ry) {
        auto sweep = [](const V* src,V* dst,int count,int radius,int stride) {
            V sum;
            for(int i=-radius;i<=radius;++i) sum=sum+src[clamp(i,0,count-1)*stride];
            float scale=1.f/(2*radius+1);
            for(int i=0;i<count;++i) {
                dst[i*stride]=sum*scale;
                sum=sum+(src[min(i+radius+1,count-1)*stride]-src[max(0,i-radius)*stride]);
            }
        };
        for(int n=0;n<3;++n) {
            for(int y=0;y<h;++y) sweep(buffer.data()+y*w,temp.data()+y*w,w,rx,1);
            for(int x=0;x<w;++x) sweep(temp.data()+x,buffer.data()+x,h,ry,w);
        }
    }
    V sample(float x,float y) const {
        float u=clamp(x,0.f,w-1.001f),v=clamp(y,0.f,h-1.001f);
        int i=int(u),j=int(v);
        const V *p=buffer.data()+j*w+i;
        return lerp3(lerp3(*p,p[1],u-i),lerp3(p[w],p[w+1],u-i),v-j);
    }
};

using Face=array<int,3>;
float area2(UV a,UV b,UV c) {
    return (b.u-a.u)*(c.v-a.v)-(b.v-a.v)*(c.u-a.u);
}
// Clip ears in the outline's own plane. Concave cutouts cannot be fanned from
// the centre. Strip duplicate endpoints and keep consistently wound triangles.
vector<Face> triangulate(vector<UV>& p) {
    p.erase(unique(p.begin(),p.end(),[](UV a,UV b) {
        return sq(a.u-b.u)+sq(a.v-b.v)<1.e-14f;
    }),p.end());
    if(p.size()>1 && sq(p.front().u-p.back().u)+sq(p.front().v-p.back().v)<1.e-14f) p.pop_back();
    int n=int(p.size());
    if(n<3) return {};
    double winding=0;
    for(int i=0;i<n;++i) winding+=area2({},p[i],p[(i+1)%n]);
    if(winding<0) reverse(p.begin(),p.end());
    vector<int> order;
    for(int i=0;i<n;++i) order.push_back(i);
    vector<Face> faces;
    while(n>2) {
        bool clipped=false;
        for(int j=0;j<n;++j) {
            int a=order[(j+n-1)%n],b=order[j],c=order[(j+1)%n];
            if(area2(p[a],p[b],p[c])<=0) continue;
            bool empty=true;
            for(int d:order) {
                if(d==a || d==b || d==c) continue;
                if(area2(p[a],p[b],p[d])>=0 && area2(p[b],p[c],p[d])>=0 &&
                   area2(p[c],p[a],p[d])>=0) {
                    empty=false;
                    break;
                }
            }
            if(!empty) continue;
            faces.push_back({a,b,c});
            order.erase(order.begin()+j);
            --n;
            clipped=true;
            break;
        }
        if(!clipped) break;
    }
    return faces;
}

V rgb(const string& hex) {
    if(hex.size()!=6 || hex.find_first_not_of("0123456789abcdefABCDEF")!=string::npos)
        throw runtime_error("Expected a six digit colour");
    unsigned h=stoul(hex,nullptr,16);
    return {float(h>>16),float((h>>8)&255),float(h&255)};
}
struct Texture {
    int w=0,h=0;
    vector<unsigned char> pixels;
    void read(const char* path) {
        FILE* f=fopen(path,"rb");
        int peak=0;
        if(!f || fscanf(f,"P6 %d %d %d",&w,&h,&peak)!=3 || peak!=255 ||
                w<2 || h<2 || w>8192 || h>8192 || fgetc(f)==EOF)
            throw runtime_error("Expected binary P6 RGB texture");
        pixels.resize(w*h*3);
        if(fread(pixels.data(),1,pixels.size(),f)!=pixels.size()) throw runtime_error("Short PPM image");
        fclose(f);
    }
    V at(int i) const {
        auto p=pixels.data()+i*3;
        return {float(*p),float(p[1]),float(p[2])};
    }
    V sample(float u,float v) const {
        float x=clamp(u*w-.5f,0.f,w-1.001f),y=clamp(v*h-.5f,0.f,h-1.001f);
        int i=int(x),j=int(y),k=j*w+i;
        return lerp3(lerp3(at(k),at(k+1),x-i),lerp3(at(k+w),at(k+w+1),x-i),y-j);
    }
} texture;

enum Material { Matte, Metal, Ceramic, Glass, Rubber, Glow, Paper, Print, Coat };
struct Object {
    string kind;
    V pos, size, r[3], color;
    float param=0;
    Material finish=Matte;
    UV uv0={0,0},uv1={1,1};
    vector<UV> path;
    V rotate(V p) const { return {p.dot(r[0]),p.dot(r[1]),p.dot(r[2])}; }
    void read() {
        string hex,material;
        int count=0;
        cin >> kind >> pos.x >> pos.y >> pos.z >> size.x >> size.y >> size.z;
        for(V& row:r) cin>>row.x>>row.y>>row.z;
        cin>>hex>>material>>param>>count;
        if(!cin || count<0 || count>2048 || min({size.x,size.y,size.z})<=0 ||
           max({size.x,size.y,size.z})>1e5f) throw runtime_error("Invalid part size or profile");
        if(material=="metal") finish=Metal;
        else if(material=="ceramic") finish=Ceramic;
        else if(material=="glass") finish=Glass;
        else if(material=="rubber") finish=Rubber;
        else if(material=="glow") finish=Glow;
        else if(material=="paper") finish=Paper;
        else if(material=="print") finish=Print;
        else if(material=="coat") finish=Coat;
        else if(material!="matte") throw runtime_error("Unknown material: "+material);
        color=rgb(hex);
        path.resize(count);
        for(UV& q:path) if(!(cin>>q.u>>q.v)) throw runtime_error("Short profile");
        if(finish==Print && !(cin>>uv0.u>>uv0.v>>uv1.u>>uv1.v))
            throw runtime_error("Missing print UV rectangle");
    }
};

struct Vertex { V p,n; UV uv; };
struct Triangle { Face index; int material; };
struct Mesh {
    vector<Vertex> verts;
    vector<Triangle> faces;
    int id=0;
    const Object* o=nullptr;
    int vertex(V p,V n,UV uv={-1,0}) {
        verts.push_back({o->pos+o->rotate(p),o->rotate(n),uv});
        return int(verts.size())-1;
    }
    void quad(int a,int b,int c,int d) {
        faces.push_back({{a,b,c},id});
        faces.push_back({{c,d,a},id});
    }

    void box(float pixels) {
        V s=o->size*.5f;
        float r=clamp(o->param,0.f,min({s.x,s.y,s.z})*.9999f);
        int count=r>0?clamp(int(sqrtf(r*pixels)*.7f)+1,2,9):0;
        int n=2*(count+1);
        V axes[3]={{1,0,0},{0,1,0},{0,0,1}};
        for(int face=0;face<6;++face) {
            V outward=axes[face%3]*(face<3?1:-1);
            V right=axes[(face+1)%3],up=axes[(face+2)%3];
            auto edge=[&](int k,float span) {
                int index=min(k,n-k-1);
                float margin=count?r*tanf((1-float(index)/count)*PI*.25f):0;
                return (k<n/2?-1:1)*(span-r+margin);
            };
            for(int j=0;j<n;++j) for(int i=0;i<n;++i) {
                V p=outward*s+right*edge(i,right.dot(s))+up*edge(j,up.dot(s));
                V normal=outward;
                if(r>0) {
                    V c={clamp(p.x,r-s.x,s.x-r),clamp(p.y,r-s.y,s.y-r),clamp(p.z,r-s.z,s.z-r)};
                    normal=(p-c).unit();
                    p=c+normal*r;
                }
                UV uv=face==2?UV{.5f+p.x/o->size.x,.5f-p.y/o->size.y}:UV{-1,0};
                int k=vertex(p,normal,uv);
                if(i && j) quad(k-n-1,k-n,k,k-1);
            }
        }
    }

    // Revolve a normalized (radius, height) section. Duplicate rings only at
    // sharp changes in slope so rolled edges and lathed shoulders stay smooth.
    void revolve(int n) {
        V s=o->size;
        V inv={1/s.x,1/s.y,1/s.z};
        vector<UV> profile;
        bool torus=o->kind=="torus", sphere=o->kind=="sphere";
        if(torus || sphere) {
            int count=torus?max(16,n/3):n/2;
            float ratio=clamp(o->param,.008f,.99f);
            if(o->param==0) ratio=.2f;
            for(int i=0;i<=count;++i) {
                float a=PI*(torus?2.f*i/count:float(i)/count-.5f);
                float radius=torus?.5f*(1+ratio*cosf(a))/(1+ratio):.5f*max(0.f,cosf(a));
                profile.push_back({radius,.5f*sinf(a)});
            }
        } else if(o->kind=="lathe") {
            profile=o->path;
            if(profile.size()<2) throw runtime_error("Lathe requires a radius profile");
            if(profile.front().v>profile.back().v) reverse(profile.begin(),profile.end());
        } else {
            float top=o->kind=="cone"?clamp(o->param,0.f,1.f):1.f;
            if(top==1) {
                float span=min(s.x,s.z),r=clamp(o->param,0.f,min(span,s.y)*.45f);
                if(o->kind=="cone" || !r) r=min(span,s.y)*.014f;
                for(int end=0;end<=1;++end) for(int k=0;k<=4;++k) {
                    float a=(k*.25f-1+end)*PI*.5f;
                    profile.push_back({.5f-r/span*(1-cosf(a)),(end?.5f:-.5f)+(r/s.y)*(1-2*end+sinf(a))});
                }
            } else profile={{.5f,-.5f},{top*.5f,.5f}};
        }
        int m=int(profile.size());
        vector<V> tangent(n+1);
        for(int i=0;i<=n;++i) {
            float a=(float(i)/n-.5f)*2*PI;
            tangent[i]={sinf(a),0,cosf(a)};
        }
        auto ring=[&](UV q,V normal) {
            int first=int(verts.size());
            for(int j=0;j<=n;++j) {
                V axis=tangent[j];
                V p=(axis*q.u+V{0,q.v,0})*s;
                V N=((axis*normal.x+V{0,normal.y,0})*inv).unit();
                vertex(p,N,{float(j)/n,.5f-q.v});
            }
            return first;
        };
        auto dir=[&](int j) {
            UV a=profile[j],b=profile[j+1];
            return V{b.v-a.v,a.u-b.u,0}.unit();
        };
        auto combine=[](V a,V b) { return a.dot(b)>.74f?(a+b).unit():a; };
        V last;
        int prev=-1;
        for(int j=0;j<m-1;++j) {
            V normal=dir(j);
            V low=j?combine(normal,dir(j-1)):torus?combine(normal,dir(m-2)):normal;
            V high=j+2<m?combine(normal,dir(j+1)):torus?combine(normal,dir(0)):normal;
            if(sphere) {
                low=V{profile[j].u,profile[j].v,0}.unit();
                high=V{profile[j+1].u,profile[j+1].v,0}.unit();
            }
            int a=(prev>=0 && last.dot(low)>.99999f)?prev:ring(profile[j],low);
            int b=ring(profile[j+1],high);
            for(int i=0;i<n;++i) quad(a+i,a+i+1,b+i+1,b+i);
            prev=b;
            last=high;
        }
        if(!torus && !sphere) for(int end=0;end<=1;++end) {
            UV q=profile[end?m-1:0];
            if(q.u<=0) continue;
            V N={0,end?1.f:-1.f,0};
            int a=vertex({0,q.v*s.y,0},N);
            for(int j=0;j<=n;++j) {
                int b=vertex((tangent[j]*q.u+V{0,q.v,0})*s,N);
                if(j) faces.push_back({{a,b,b-1},id});
            }
        }
    }

    // A station consists of X and three scalar tracks: bottom, top, half-depth.
    // Monotone Hermite interpolation keeps extrema inside the framing envelope.
    void loft(int n,float pixels) {
        if(o->path.size()<4 || o->path.size()>64 || o->path.size()%2 ||
           !(o->param>=0 && o->param<=1)) throw runtime_error("Invalid loft sections");
        int m=int(o->path.size())/2;
        array<float,32> x;
        array<V,32> track,slope;
        for(int i=0;i<m;++i) {
            UV a=o->path[2*i],b=o->path[2*i+1];
            if(!(a.u>=-.5f && a.u<=.5f && (!i || a.u-x[i-1]>.000099f) &&
                 a.v>=-.5f && b.u<=.5f && b.u-a.v>.000099f && b.v>.000099f && b.v<=.5f))
                throw runtime_error("Unordered or degenerate loft section");
            x[i]=a.u;
            track[i]={a.v,b.u,b.v};
        }
        for(int i=0;i<m;++i) {
            int l=max(0,i-1),r=min(i+1,m-1);
            float h=x[i]-x[l],k=x[r]-x[i];
            V a=(track[i]-track[l])/max(.00001f,h),b=(track[r]-track[i])/max(.00001f,k);
            // One-sided three-point derivatives carry the incoming curvature
            // to each end, with a monotonicity limiter at tight shoulders.
            V next=b,prev=a;
            if(!i && m>2) next=(track[2]-track[1])/(x[2]-x[1]);
            if(i==m-1 && m>2) prev=(track[l]-track[l-1])/(x[l]-x[l-1]);
            auto endpoint=[](float edge,float near,float fraction) {
                float v=edge+fraction*(edge-near);
                return edge>0?clamp(v,0.f,3*edge):clamp(v,3*edge,0.f);
            };
            auto tangent=[&](float u,float v) {
                if(u*v<=0) return 0.f;
                return 3*(h+k)/((h+2*k)/u+(2*h+k)/v);
            };
            V s={tangent(a.x,b.x),tangent(a.y,b.y),tangent(a.z,b.z)};
            if(!i || i==m-1) {
                V e=!i?b:a,near=!i?next:prev;
                float fraction=m==2?0.f:(!i?k/(x[2]-x[0]):h/(x[i]-x[l-1]));
                s={endpoint(e.x,near.x,fraction),endpoint(e.y,near.y,fraction),endpoint(e.z,near.z,fraction)};
            }
            // Limit the Bezier handles together so opposing profiles never cross.
            float gap=track[i].y-track[i].x;
            float inward=max((s.y-s.x)*h,(s.x-s.y)*k);
            float f=min(1.f,2.9f*gap/max(1e-8f,inward));
            slope[i]={s.x*f,s.y*f,s.z};
        }
        // Precompute the superellipse and its gradient just once per part.
        n=clamp(n,36,96);
        float power=2+4*o->param;
        array<UV,96> ring,grad;
        for(int j=0;j<n;++j) {
            float angle=2*PI*j/n;
            // Spend more samples around high-curvature shoulders without
            // increasing the ring size or changing an elliptical section.
            angle+=.105f*o->param*sinf(4*angle);
            float y=cosf(angle),z=sinf(angle);
            float inv=powf(powf(abs(y),power)+powf(abs(z),power),-1.f/power);
            y*=inv; z*=inv;
            ring[j]={y,z};
            grad[j]={copysignf(powf(abs(y),power-1),y),copysignf(powf(abs(z),power-1),z)};
        }
        V size=o->size;
        int first=int(verts.size());
        constexpr float bevel=.082f;
        for(int i=0;i<m-1;++i) {
            float h=x[i+1]-x[i];
            V delta=track[i+1]-track[i];
            float extent=max({h*size.x,abs(delta.x)*size.y,abs(delta.y)*size.y,abs(delta.z)*size.z});
            int steps=clamp(int(.85f*sqrtf(extent*pixels)),5,14);
            auto spanAt=[&](V v) {
                float radiusMin=min(.5f*(v.y-v.x)*size.y,v.z*size.z);
                return min(.20f,bevel*radiusMin/(h*size.x));
            };
            float leftSpan=i==0?spanAt(track[0]):0.f;
            float rightSpan=i==m-2?spanAt(track[m-1]):0.f;
            // Roll each open end into a cap over a short quarter ellipse.
            // Keep bevel dimensions independent of the projected pixel count.
            constexpr int roll=5;
            for(int k=i?1:-roll;k<=steps+(i==m-2?roll:0);++k) {
                float t,radius=1,rate=0;
                bool cap=false;
                if(k<=0 || (i==m-2 && k>=steps)) {
                    bool left=k<=0;
                    float span=left?leftSpan:rightSpan;
                    int level=left?k+roll:steps+roll-k;
                    float angle=PI*level/(2*roll);
                    t=span*(1-cosf(angle));
                    if(!left) t=1-t;
                    radius=1-bevel*(1-sinf(angle));
                    cap=!level;
                    if(!cap && level<roll) rate=(left?1:-1)*bevel*cosf(angle)/(span*h*sinf(angle));
                } else {
                    // Ease the spacing toward both knots, where the normal
                    // typically turns fastest between neighboring sections.
                    float u=float(k)/steps;
                    t=leftSpan+(1-leftSpan-rightSpan)*(u-.075f*sinf(2*PI*u));
                }
                float u=1-t;
                V v=track[i]+delta*(t*t*(3-2*t))+(slope[i]*u-slope[i+1]*t)*(h*t*u);
                V dv=delta*(6*t*u/h)+slope[i]*(u*(1-3*t))+slope[i+1]*(t*(3*t-2));
                int row=int(verts.size());
                for(int j=0;j<n;++j) {
                    float a=(radius*ring[j].u+1)*.5f,b=radius*ring[j].v;
                    V p=V{x[i]+t*h,v.x+(v.y-v.x)*a,v.z*b}*size;
                    float dy=(dv.x+(dv.y-dv.x)*a+.5f*(v.y-v.x)*ring[j].u*rate)*size.y;
                    float dz=(dv.z*b+v.z*ring[j].v*rate)*size.z;
                    float ny=2*grad[j].u/((v.y-v.x)*size.y),nz=grad[j].v/(v.z*size.z);
                    V normal={-(ny*dy+nz*dz)/size.x,ny,nz};
                    if(cap) normal={k<=0?-1.f:1.f,0,0};
                    vertex(p,normal.unit(),{p.x/size.x+.5f,.5f-p.y/size.y});
                    if(row>first) {
                        int l=row+j,r=row+(j+1)%n;
                        quad(l-n,r-n,r,l);
                    }
                }
            }
        }
        // Reuse the exact end rings to keep flat caps watertight.
        int last=int(verts.size())-n;
        for(int i:{0,m-1}) {
            V normal={i?1.f:-1.f,0,0},v=track[i];
            V center=V{x[i],.5f*(v.x+v.y),0}*size;
            int row=i?last:first;
            int c=vertex(center,normal);
            for(int j=0;j<n;++j) {
                int l=row+j,r=row+(j+1)%n;
                faces.push_back({{c,i?l:r,i?r:l},id});
            }
        }
    }
    void prism() {
        auto path=o->path;
        auto caps=triangulate(path);
        int n=int(path.size());
        if(caps.empty()) throw runtime_error("Prism requires a simple outline");
        V s=o->size;
        vector<V> points,edges;
        for(UV q:path) points.push_back({q.u*s.x,q.v*s.y,0});
        for(int i=0;i<n;++i) {
            V e=points[(i+1)%n]-points[i];
            edges.push_back(V{e.y,-e.x,0}.unit());
        }
        float r=clamp(o->param,0.f,min({s.x,s.y,s.z})*.28f);
        for(float sign:{1.f,-1.f}) {
            int first=int(verts.size());
            V z={0,0,sign};
            for(int i=0;i<n;++i) {
                V a=edges[(i+n-1)%n],b=edges[i];
                V p=points[i]+z*(s.z*.5f)-(a+b)*(r/max(.45f,1+a.dot(b)));
                vertex(p,z,sign>0?UV{.5f+p.x/s.x,.5f-p.y/s.y}:UV{-1,0});
            }
            for(auto f:caps) faces.push_back({{first+f[0],first+f[1],first+f[2]},id});
        }
        int start=int(verts.size())-2*n;
        for(int i=0;i<n;++i) {
            int next=(i+1)%n;
            V N=edges[i],d={0,0,s.z*.5f-r};
            auto normal=[&](V a) { return a.dot(N)>.8f?(a+N).unit():N; };
            V A=normal(edges[(i+n-1)%n]),B=normal(edges[next]);
            int a=vertex(points[i]+d,A),b=vertex(points[next]+d,B);
            int c=vertex(points[next]-d,B),e=vertex(points[i]-d,A);
            quad(a,b,c,e);
            if(r>0) {
                quad(a,b,start+next,start+i);
                quad(c,e,start+n+i,start+n+next);
            }
        }
    }
    void add(const Object& part,int index,float pixels) {
        id=index;
        o=&part;
        V s=o->size;
        float diameter=max(s.x,s.z);
        if(o->kind=="sphere" || o->kind=="torus") diameter=max(diameter,s.y);
        int n=clamp(4*int(sqrtf(pixels*diameter)+1),24,144);
        if(o->kind=="box") box(pixels);
        else if(o->kind=="loft") loft(n,pixels);
        else if(o->kind=="prism") prism();
        else if(o->kind=="cylinder" || o->kind=="cone" || o->kind=="lathe" ||
                o->kind=="sphere" || o->kind=="torus") revolve(n);
        else throw runtime_error("Unknown shape: "+o->kind);
        if(verts.size()>1500000 || faces.size()>3000000) throw runtime_error("Geometry budget exceeded");
    }
};

struct Projected { float x,y,q; }; // screen coordinates and reciprocal depth
struct Hit { float q=0; int face=-1; };
struct Film {
    const int w,h;
    float width=0,ground=-100,light=1,shiftX=0,shiftY=0,dist=0,focal=0;
    float centerX=0,centerY=0,sweep=0;
    V bg,eye,target,back,right,up,key,fill,cardRight,cardFront;
    vector<Object> objects;
    Mesh mesh;
    vector<Projected> projected;
    vector<Hit> opaque,glass;
    vector<V> image;
    vector<uint8_t> bytes;
    Pass shadow,mirror,bloom;
    static constexpr int step=6;
    bool stage=false,transparent=false;

    Film(int w,int h):w(w),h(h),opaque(w*h*4),image(w*h),bytes(w*h*3) {}
    void read() {
        int count=0;
        float yaw,pitch,roll,az;
        string hex;
        if(!(cin>>count>>yaw>>pitch>>roll>>target.x>>target.y>>target.z>>width>>ground
             >>hex>>az>>light>>shiftX>>shiftY) || count<0 || count>4096 || width<1e-5f || width>1e5f)
            throw runtime_error("Invalid frame header");
        bg=rgb(hex);
        yaw*=PI/180; pitch*=PI/180; roll*=PI/180; az*=PI/180;
        back={sinf(yaw)*cosf(pitch),sinf(pitch),cosf(yaw)*cosf(pitch)};
        V axis={cosf(yaw),0,-sinf(yaw)};
        V vertical=back.cross(axis);
        right=axis*cosf(roll)+vertical*sinf(roll);
        up=vertical*cosf(roll)-axis*sinf(roll);
        centerX=(.5f+shiftX)*w;
        centerY=(.5f+shiftY)*h;
        dist=2.5f*width;
        focal=2.5f*w;
        eye=target+back*dist;
        key=V{sinf(az),.97f,cosf(az)}.unit();
        fill=V{-.87f*sinf(az),.23f,-cosf(az)}.unit();
        cardRight={cosf(az),0,-sinf(az)};
        cardFront={sinf(az),0,cosf(az)};
        sweep=sinf(az-yaw);
        stage=ground>-99.999f && eye.y>ground;
        transparent=false;
        objects.clear();
        objects.reserve(count);
        mesh.verts.clear();
        mesh.faces.clear();
        size_t sectionCount=0;
        for(int i=0;i<count;++i) {
            objects.emplace_back();
            Object& o=objects.back();
            o.read();
            if(o.kind=="loft" && (sectionCount+=o.path.size()/2)>240)
                throw runtime_error("Too many loft sections");
            transparent|=o.finish==Glass;
            mesh.add(o,i,w/width);
        }
        if(transparent) glass.resize(w*h*4);
    }
    Projected project(V p,float scale) const {
        V a=p-target;
        float depth=dist-a.dot(back);
        if(depth<=width*.003f) return {0,0,0};
        float q=1.f/depth;
        return {(centerX+a.dot(right)*q*focal)/scale-.5f,
                (centerY-a.dot(up)*q*focal)/scale-.5f,q};
    }
    // A band owns its output rows. Triangles are scan converted in two
    // trapezoids, including for long, thin bevels seen in close-up.
    template<class F>
    void raster(const vector<Projected>& pts,int columns,int y0,int y1,F span,
                const vector<int>* indices=nullptr) const {
        int count=indices?int(indices->size()):int(mesh.faces.size());
        for(int k=0;k<count;++k) {
            int fi=indices?(*indices)[k]:k;
            Face ids=mesh.faces[fi].index;
            Projected a=pts[ids[0]],b=pts[ids[1]],c=pts[ids[2]];
            if(max({a.y,b.y,c.y})<y0 || min({a.y,b.y,c.y})>=y1 ||
               max({a.x,b.x,c.x})<0 || min({a.x,b.x,c.x})>=columns ||
               min({a.q,b.q,c.q})<=0) continue;
            if(a.y>b.y) swap(a,b);
            if(a.y>c.y) swap(a,c);
            if(b.y>c.y) swap(b,c);
            float det=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
            if(fabsf(det)<1e-7f) continue;
            float inv=1.f/det;
            float dqdx=((b.q-a.q)*(c.y-a.y)-(b.y-a.y)*(c.q-a.q))*inv;
            float dqdy=((b.x-a.x)*(c.q-a.q)-(b.q-a.q)*(c.x-a.x))*inv;
            auto band=[&](Projected s,Projected t) {
                int first=int(ceilf(clamp(s.y,float(y0),float(y1)))),end=int(ceilf(clamp(t.y,float(y0),float(y1))));
                if(first>=end) return;
                float dx1=(c.x-a.x)/(c.y-a.y),dx2=(t.x-s.x)/(t.y-s.y);
                for(int y=first;y<end;++y) {
                    float x=(y-a.y)*dx1+a.x,u=(y-s.y)*dx2+s.x;
                    int start=int(ceilf(clamp(min(x,u)-.0003f,0.f,float(columns))));
                    int stop=int(ceilf(clamp(max(x,u)+.0003f,0.f,float(columns))));
                    if(start<stop) span(fi,y*columns+start,stop-start,a.q+(start-a.x)*dqdx+(y-a.y)*dqdy,dqdx);
                }
            };
            band(a,b);
            band(b,c);
        }
    }

    void visibility() {
        projected.resize(mesh.verts.size());
        for(size_t i=0;i<projected.size();++i) projected[i]=project(mesh.verts[i].p,.5f);
        // 2 x 2 multisampling. Only shade all four samples at boundaries.
        // Partitioning by scanline means no lock or atomic depth updates.
        int w=2*this->w,h=2*this->h;
        int bands=(h+63)/64;
        vector<vector<int>> lists(bands);
        // Cull triangle/band pairs once per frame. A small rivet on a large
        // assembly should contribute work only to rows it actually touches.
        for(int k=0;k<int(mesh.faces.size());++k) {
            Face ids=mesh.faces[k].index;
            float a=projected[ids[0]].y,b=projected[ids[1]].y,c=projected[ids[2]].y;
            float lo=min({a,b,c}),hi=max({a,b,c});
            if(hi<0 || lo>=h) continue;
            int last=int(min(hi,float(h-1)))/64;
            for(int j=int(max(0.f,lo))/64;j<=last;++j) lists[j].push_back(k);
        }
        parallel(bands,[&](int band) {
            int y0=band*64,y1=min(y0+64,h);
            fill_n(opaque.data()+y0*w,(y1-y0)*w,Hit{});
            if(transparent) fill_n(glass.data()+y0*w,(y1-y0)*w,Hit{});
            raster(projected,w,y0,y1,[&](int face,int index,int count,float q,float dq) {
                bool second=transparent && objects[mesh.faces[face].material].finish==Glass;
                Hit* p=(second?glass:opaque).data()+index;
                for(int i=0;i<count;++i) {
                    float z=q+i*dq;
                    if(z>p[i].q) p[i]={z,face};
                }
            },&lists[band]);
        });
    }

    // Directional depth map in the key light's basis. It only darkens
    // direct illumination, leaving the other studio panels and fill intact.
    static constexpr int shadowSize=640;
    V lightX,lightY;
    vector<float> lightDepth;
    Projected fromLight(V position) const {
        V local=(position-target)*(shadowSize/(width*1.65f));
        return {lightX.dot(local)+shadowSize*.5f,
                lightY.dot(local)+shadowSize*.5f,
                key.dot(local)+shadowSize*4};
    }
    void lightPass() {
        lightX=V{key.z,0,-key.x}.unit();
        lightY=key.cross(lightX);
        vector<Projected> map(mesh.verts.size());
        for(size_t i=0;i<map.size();++i)
            map[i]=fromLight(mesh.verts[i].p);
        lightDepth.assign(shadowSize*shadowSize,0);
        raster(map,shadowSize,0,shadowSize,[&](int fi,int index,int n,float q,float dq) {
            Material mat=objects[mesh.faces[fi].material].finish;
            if(mat==Glow || mat==Glass) return;
            float *row=lightDepth.data()+index;
            for(int i=0;i<n;++i) row[i]=max(row[i],q+i*dq);
        });
    }
    float lightShadow(V p,V normal) const {
        float cosine=normal.dot(key);
        if(cosine<.12f) return 0;
        Projected q=fromLight(p);
        if(q.x<6 || q.y<6 || q.x>=shadowSize-6 || q.y>=shadowSize-6) return 0;
        int x=int(q.x),y=int(q.y);
        float dx=normal.dot(lightX)/cosine,dy=normal.dot(lightY)/cosine;
        // Compare depths on the local tangent plane to avoid self-shadow
        // bands on surfaces at a grazing angle.
        float z=q.q+.78f/cosine-(x-q.x)*dx-(y-q.y)*dy;
        const float* depth=lightDepth.data()+y*shadowSize+x;
        float amount=0;
        // Fractional tent filter remains continuous during camera travel.
        for(int j=-3;j<=4;++j) {
            float row=0,ty=max(0.f,4-fabsf((y+j)-q.y));
            for(int i=-3;i<=4;++i) {
                float tx=max(0.f,4-fabsf((x+i)-q.x));
                float diff=depth[i+j*shadowSize]-z+i*dx+j*dy;
                row+=tx*sat(diff*.72f);
            }
            amount+=row*ty;
        }
        return amount*(1.f/256)*smooth(.12f,.49f,cosine);
    }

    void groundPass() {
        if(!stage) return;
        int sw=(w+step-1)/step,sh=(h+step-1)/step;
        shadow.reset(sw,sh);
        mirror.reset(sw,sh);
        vector<Projected> map(mesh.verts.size());
        vector<float> fade(objects.size());
        for(size_t i=0;i<objects.size();++i) {
            const Object& o=objects[i];
            V extent={fabsf(o.r[1].x),fabsf(o.r[1].y),fabsf(o.r[1].z)};
            float height=max(0.f,o.pos.y-ground-.5f*extent.dot(o.size));
            fade[i]=bell(height*6/width);
        }
        for(size_t i=0;i<map.size();++i) {
            V p=mesh.verts[i].p;
            V d=p-key*(max(0.f,p.y-ground)*.415f/key.y);
            d.y=ground;
            map[i]=project(d,step);
        }
        raster(map,sw,0,sh,[&](int fi,int index,int n,float,float) {
            float v=fade[mesh.faces[fi].material];
            V* row=shadow.buffer.data()+index;
            for(int j=0;j<n;++j) row[j].x=max(row[j].x,v);
        });
        for(size_t i=0;i<map.size();++i) {
            V p=mesh.verts[i].p;
            p.y=2*ground-p.y;
            map[i]=project(p,step);
        }
        vector<float> z(sw*sh,0);
        raster(map,sw,0,sh,[&](int fi,int index,int n,float q,float dq) {
            int id=mesh.faces[fi].material;
            const Object& o=objects[id];
            V reflected=(o.color*(o.finish==Glow?1.65f:.8f)-bg)*(.143f*fade[id]);
            for(int j=0;j<n;++j) {
                float v=q+j*dq;
                if(v>z[index+j]) {
                    z[index+j]=v;
                    mirror.buffer[index+j]=reflected;
                }
            }
        });
        shadow.blur(max(2,sw/55),max(2,sh/64));
        mirror.blur(max(1,sw/130),max(2,sh/45));
    }

    V background(int x,int y,V ray) const {
        float dx=(x+.5f)/w-.5f, dy=(y+.5f)/h-.5f;
        float gx=dx-.115f*sweep+.18f*dy;
        float halo=bell(2.1f*gx)*bell(2.5f*(dy+.09f));
        float soft=strip(gx-.22f+.36f*dy,.23f)*strip(dy+.37f,.32f);
        float dark=1-sat((bg.x+bg.y+bg.z)/770.f);
        V tone=lerp3(V{212,190,176},V{160,189,236},sat(.54f+(bg.z-bg.x)/35.f));
        V sky=bg*(.65f+.31f*halo+.08f*soft)+
              tone*(dark*(.015f+.142f*halo+.054f*soft)*light);
        if(!stage || ray.y>-.0005f) return sky;
        V floor=eye+ray*((ground-eye.y)/ray.y);
        float distance=(eye-floor).dot(back)/dist;
        float strength=smooth(1.45f,1.025f,distance)*smooth(.25f,.68f,distance);
        if(strength<=0) return sky;
        float sx=(x+.5f)/step-.5f,sy=(y+.5f)/step-.5f;
        float contact=shadow.sample(sx,sy).x;
        V base=sky*(.85f+.08f*dark)+tone*(light*dark*(.024f+.09f*strip(dx,.34f)*strip(distance-1,.18f)));
        V reflection=mirror.sample(sx,sy)*strip(distance-.98f,.129f);
        V groundColor=base*(1-.72f*contact)+reflection*(1-.57f*contact);
        return lerp3(sky,groundColor,strength);
    }

    // Perspective-correct interpolation. The visibility pass only stores an
    // index and 1/depth so hidden fragments never run the studio shader.
    void interpolate(float x,float y,Hit hit,V& N,UV& uv) const {
        Face ids=mesh.faces[hit.face].index;
        Projected a=projected[ids[0]],b=projected[ids[1]],c=projected[ids[2]];
        float u=b.x-a.x,v=b.y-a.y,s=c.x-a.x,t=c.y-a.y;
        float B=((x-a.x)*t-(y-a.y)*s);
        float C=((y-a.y)*u-(x-a.x)*v);
        float A=u*t-v*s-B-C;
        A*=a.q; B*=b.q; C*=c.q;
        const Vertex& p=mesh.verts[ids[0]];
        const Vertex& q=mesh.verts[ids[1]];
        const Vertex& r=mesh.verts[ids[2]];
        N=(p.n*A+q.n*B+r.n*C).unit();
        if(texture.w && p.uv.u>=0 && q.uv.u>=0 && r.uv.u>=0) {
            float scale=1.f/(A+B+C);
            uv.u=(p.uv.u*A+q.uv.u*B+r.uv.u*C)*scale;
            uv.v=(p.uv.v*A+q.uv.v*B+r.uv.v*C)*scale;
        } else uv.u=-1;
    }

    // Local contact darkening from neighbouring depth samples. The normal
    // term excludes points on the same planar face, even at grazing angles.
    float occlusion(float sampleX,float sampleY,Hit hit,V ray,V n) const {
        // MSAA centres are halfway between the depth samples. Retain this
        // offset in the local plane test, including in small proofs.
        int x=int(sampleX),y=int(sampleY);
        float offsetX=x-sampleX,offsetY=y-sampleY;
        int w=2*this->w,h=2*this->h;
        int d=max(2,w/215),r=d*2;
        if(x<r || y<r || x+r>=w || y+r>=h) return 0;
        const Hit* ptr=opaque.data()+y*w+x;
        float nx=n.dot(right),ny=-n.dot(up),nz=n.dot(ray);
        auto test=[&](int i,int j) {
            float q=ptr[i+j*w].q;
            float dz=(hit.q-q)*(2*focal)/hit.q;
            float along=nx*(i+offsetX)+ny*(j+offsetY)+nz*dz;
            float dr=sq(i+offsetX)+sq(j+offsetY);
            return sat((along-.065f*d)/sqrtf(dr+sq(dz)))*sat(1-sq(dz/(6*r)));
        };
        return .111f*(test(d,0)+test(-d,0)+test(0,d)+test(0,-d)+
                      test(-r,-r)+test(-r,r)+test(r,-r)+test(r,r));
    }
    V surface(float x,float y,Hit hit,V ray,V behind) const {
        const Object& obj=objects[mesh.faces[hit.face].material];
        Material m=obj.finish;
        V normal;
        UV uv;
        interpolate(x,y,hit,normal,uv);
        V base=obj.color;
        if(m==Print && uv.u>=0)
            base=texture.sample(lerp3(obj.uv0.u,obj.uv1.u,uv.u),lerp3(obj.uv0.v,obj.uv1.v,uv.v));
        V p=eye+ray/hit.q;
        V view=ray.unit()*(-1);
        if(normal.dot(view)<0) normal=normal*(-1);
        float facing=sat(normal.dot(view));
        float fresnel=sq(1-facing);
        V reflection=normal*(2*facing)-view;
        V diff=p-target;
        float sx=diff.dot(right)/width,sy=diff.dot(up)/width;
        float u=reflection.dot(right)+.66f*sx;
        float v=reflection.dot(up)+.38f*sy;
        float z=reflection.dot(back);
        if(m==Coat) {
            // The paint reflects panels in the light rig, anchored in world
            // space. Their reflection travels across the body on a dolly/orbit.
            u=reflection.dot(cardRight)+.19f*diff.dot(cardRight);
            v=reflection.y+.14f*diff.y;
            z=reflection.dot(cardFront)+.19f*diff.dot(cardFront);
        }
        float main=sat((normal.dot(key)+.14f)/1.14f);
        float rim=sat(normal.dot(fill));
        float dome=.5f+.5f*normal.y;
        constexpr V white={255,247,234},ice={176,201,255};
        if(m==Glow) {
            float core=.67f+.39f*facing;
            return base*(light*core*1.18f)+white*(.045f*light*core);
        }

        // A large softbox, its near edge, a roof strip and two narrow rim
        // lights appear in the reflected direction. The panels turn with
        // the shot light instead of being painted onto the product texture.
        static constexpr float roughness[]={.25f,.055f,.062f,.018f,.31f,.02f,.34f,.16f,.027f};
        static constexpr float specular[]={.16f,.92f,.58f,.88f,.088f,.3f,.055f,.19f,.45f};
        float rough=roughness[m],ks=specular[m];
        float sweep=m==Coat?0.f:this->sweep;
        float panel=u-.46f*sweep+.18f*v-.12f;
        float pass=strip(panel,.16f+rough)*strip(v-.2f,.55f);
        float edge=strip(panel+.125f,.022f+rough*.63f)*strip(v-.17f,.57f);
        float side=strip(.73f*u-.69f*z+.26f*sweep,.082f+rough)*strip(v-.12f,.76f);
        float line=strip(.74f*u+.66f*z-.14f*sweep,.037f+rough)*strip(v-.23f,.72f);
        float top=strip(v-.83f,.08f+rough)*sat(.8f+.22f*z);
        float horizon=strip(v+.43f,.12f+rough);
        float lit=.23f+.52f*main+.22f*dome+.11f*rim+.06f*pass;
        V tint=white;
        if(m==Ceramic) {
            float ivory=sat((min({base.x,base.y,base.z})-130.f)/100.f);
            lit*=1-.088f*ivory;
            ks*=1-.43f*ivory;
        } else if(m==Metal) {
            lit=.13f+.3f*main+.13f*dome+.23f*strip(v-.31f,.46f)+.16f*horizon;
            tint=lerp3(white,base,.66f);
        } else if(m==Paper || m==Print) lit=.51f+.41f*main+.13f*dome;
        else if(m==Glass) lit=.19f+.12f*main+.16f*fresnel;
        V color=base*lit;
        V highlights=tint*(ks*(.33f*pass+.41f*edge+.83f*line+.75f*top))
                    +ice*(ks*(.8f*side+.12f*horizon)+.21f*sq(rim)+.28f*fresnel);
        if(m==Coat) {
            // Broad, tinted base reflections under a narrow, neutral clear-coat
            // lobe. Reflected light cards reveal curvature as the light moves.
            float band=v-.35f+.10f*u;
            float card=strip(band,.24f)*strip(u,1.1f);
            float lip=strip(band+.20f,.044f)*strip(u,.91f);
            float flag=strip(band+.46f,.19f);
            float film=.04f+.96f*sq(fresnel)*(1-facing);
            float flake=.15f+.49f*main+.21f*dome+.33f*card+.15f*pass+.11f*rim;
            color=base*(flake*(1-.36f*flag)*(1-.5f*film));
            V environment=lerp3(bg,ice,.45f+.30f*sat(v));
            highlights=highlights*(.44f+.41f*film)+environment*(.36f*film)+
                       ice*((.13f+.25f*film)*card+.115f*lip)+
                       white*(.10f*edge+.20f*line+.14f*top);
        }
        if(m==Glass) {
            V tinted=behind*(base*.0012f+V{.705f,.705f,.705f});
            // Transmitted radiance already carries the scene's exposure.
            color=color*.37f+tinted*((.86f-.61f*fresnel)/max(.1f,light));
            highlights=highlights*(.29f+.55f*fresnel)+ice*(.075f*strip(v+.38f,.056f)+.07f*strip(u+v*.24f-.47f,.04f));
        }
        float ao=m==Glass?0:occlusion(x,y,hit,ray,normal);
        float shade=m==Glass?0:lightShadow(p,normal);
        float floorFade=stage?(.68f+.32f*smooth(0,.038f*width,p.y-ground)):1.f;
        return (color*(1-.43f*shade)+highlights*(1-.14f*shade)+ice*.012f)
                *((1-.55f*ao)*floorFade*light);
    }

    void shade() {
        parallel(h,[&](int y) {
            for(int x=0;x<w;++x) {
                int i=y*w+x, first=4*y*w+2*x;
                auto common=[&](const vector<Hit>& hits) {
                    const Hit *p=hits.data()+first;
                    return p[0].face==p[1].face && p[0].face==p[2*w].face && p[0].face==p[2*w+1].face;
                };
                auto sample=[&](float sx,float sy,Hit a,Hit b) {
                    V ray=up*((centerY-.5f*sy-.25f)/focal)+right*((.5f*sx+.25f-centerX)/focal)-back;
                    V c=a.face<0?background(x,y,ray):surface(sx,sy,a,ray,{});
                    if(b.q>a.q) c=surface(sx,sy,b,ray,c);
                    return c;
                };
                if(common(opaque) && (!transparent || common(glass))) {
                    auto center=[&](const vector<Hit>& hits) {
                        Hit a=hits[first];
                        a.q=.5f*(a.q+hits[first+2*w+1].q);
                        return a;
                    };
                    image[i]=sample(2*x+.5f,2*y+.5f,center(opaque),transparent?center(glass):Hit{});
                } else {
                    V sum;
                    for(int j=0;j<4;++j) {
                        int offset=first+(j&1)+(j>>1)*2*w;
                        sum=sum+sample(2*x+(j&1),2*y+(j>>1),opaque[offset],transparent?glass[offset]:Hit{});
                    }
                    image[i]=sum*.25f;
                }
            }
        });
    }

    void finish() {
        bloom.reset((w+step-1)/step,(h+step-1)/step);
        parallel(bloom.h,[&](int j) {
            for(int i=0;i<bloom.w;++i) {
                V sum;
                for(int y=j*step;y<min(h,(j+1)*step);++y) for(int x=i*step;x<min(w,(i+1)*step);++x) {
                    int k=y*w+x;
                    int face=opaque[4*y*w+2*x].face;
                    V c=image[k];
                    bool luminous=face>=0 && objects[mesh.faces[face].material].finish==Glow;
                    float amount=luminous?.26f:.095f*sat((max({c.x,c.y,c.z})-212)/155.f);
                    sum=sum+c*amount;
                }
                bloom.buffer[j*bloom.w+i]=sum*(1.f/(step*step));
            }
        });
        int radius=max(1,w/540);
        bloom.blur(radius,radius);
        parallel(h,[&](int y) {
            for(int x=0;x<w;++x) {
                int k=y*w+x;
                V c=image[k];
                if(x && y && x+1<w && y+1<h) {
                    // A light post filter attenuates isolated glints.
                    V lr=image[k-1]+image[k+1],ud=image[k-w]+image[k+w];
                    V delta=lr+ud-c*4;
                    float blend=sat(delta.dot(delta)/5200.f);
                    c=c+delta*(.069f*blend);
                }
                c=c+bloom.sample((x+.5f)/step-.5f,(y+.5f)/step-.5f);
                // Fixed sub-LSB dither prevents banding in long gradients.
                uint32_t hash=uint32_t(k)*0x7feb352dU;
                hash=(hash^(hash>>16))*0x846ca68bU;
                float noise=float(hash>>24)/255.f;
                auto channel=[&](float v) {
                    if(v>217) v=255-1444/(v-179);
                    return uint8_t(clamp(v+noise,0.f,255.f));
                };
                bytes[k*3]=channel(c.x);
                bytes[k*3+1]=channel(c.y);
                bytes[k*3+2]=channel(c.z);
            }
        });
    }
    void frame() {
        read();
        visibility();
        groundPass();
        lightPass();
        shade();
        finish();
        if(fwrite(bytes.data(),1,bytes.size(),stdout)!=bytes.size() || fflush(stdout)!=0)
            throw runtime_error("Failed to write RGB frame");
    }
};
} // namespace

int main(int argc,char** argv) {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    try {
        if(argc!=4 && argc!=5) throw runtime_error("Usage: auto3d WIDTH HEIGHT FRAMES [texture.ppm]");
        int w=stoi(argv[1]),h=stoi(argv[2]),frames=stoi(argv[3]);
        if(w<12 || h<12 || w>8192 || h>8192 || int64_t(w)*h>9437184 || frames<1)
            throw runtime_error("Invalid film dimensions");
        if(argc==5) texture.read(argv[4]);
        Film film(w,h);
        for(int i=0;i<frames;++i) film.frame();
    } catch(const exception& e) {
        cerr<<"auto3d: "<<e.what()<<'\n';
        return 2;
    }
}
