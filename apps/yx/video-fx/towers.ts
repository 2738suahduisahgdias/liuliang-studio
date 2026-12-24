import type { FxOptions } from './options'

// 右手坐标系，地面为 XZ 平面，所有纹理和标记均由同一相机投影。
type V = [number, number, number]
type P = [number, number]
type Paint = string | CanvasGradient
const tau = Math.PI * 2
const clamp = (v:number, lo=0, hi=1) => Math.max(lo,Math.min(hi,v))
const lerp = (a:number,b:number,t:number) => a+(b-a)*t
const smooth = (a:number,b:number,t:number) => {
  const x=clamp((t-a)/(b-a))
  return x*x*(3-2*x)
}
const noise = (index:number) => {
  let v=Math.imul(index ^ (index>>>16),0x7feb352d)
  v=Math.imul(v ^ (v>>>15),0x846ca68b)
  return ((v ^ (v>>>16))>>>0)/4294967296
}
const blend = (a:string,b:string,x:number) => {
  const color=(s:string)=>parseInt(s.length===4?s.slice(1).split('').map(v=>v+v).join(''):s.slice(1,7),16)
  const u=color(a),v=color(b)
  const channel=(n:number)=>Math.round(lerp((u>>>n)&255,(v>>>n)&255,clamp(x)))
  return '#'+((channel(16)<<16)|(channel(8)<<8)|channel(0)).toString(16).padStart(6,'0')
}
const fade = (s:string,a:number) => s+Math.round(clamp(a)*255).toString(16).padStart(2,'0')

// 先在单位圆上裁出 Voronoi 拼块。固定种子时，移镜不改变地面分区。
let cachedCells: {key:string, paths:P[][], slots:number[]} | undefined
function groundCells(count:number,seed:number) {
  const key=count+'-'+seed
  if(cachedCells?.key===key)return cachedCells
  const points:P[]=Array.from({length:count},(_,i)=>{
    const r=Math.sqrt((i+.2)/count),a=i*2.39996323+seed*.01
    return [Math.cos(a)*r+(noise(i*7+seed)-.5)*.68/Math.sqrt(count),
            Math.sin(a)*r+(noise(i*3+seed+12)-.5)*.68/Math.sqrt(count)]
  })
  const rim:P[]=Array.from({length:120},(_,i)=>[Math.cos(i*tau/120),Math.sin(i*tau/120)])
  const paths=points.map(([x,y],i)=>{
    let shape=rim
    points.forEach(([u,v],j)=>{
      if(i===j)return
      const dx=u-x,dy=v-y,mid=(u*u+v*v-x*x-y*y)*.5
      const side=([a,b]:P)=>a*dx+b*dy-mid
      const cut:P[]=[]
      shape.forEach((p,k)=>{
        const q=shape[(k+1)%shape.length],s=side(p),t=side(q)
        if(s<=0)cut.push(p)
        if((s>0)!==(t>0))cut.push([lerp(p[0],q[0],s/(s-t)),lerp(p[1],q[1],s/(s-t))])
      })
      shape=cut
    })
    return shape
  })
  // 共边的区域优先错开色相，窄边与圆周上的碎片也保留分界线。
  const neighbors=paths.map(()=>new Set<number>())
  const owners=new Map<string,number>()
  paths.forEach((shape,i)=>shape.forEach(([x,y],j)=>{
    const [u,v]=shape[(j+1)%shape.length]
    const k=Math.round((x+u)*1e5)+'/'+Math.round((y+v)*1e5)
    const other=owners.get(k)
    if(other===undefined)owners.set(k,i)
    else {neighbors[i].add(other);neighbors[other].add(i)}
  }))
  const slots:number[]=Array(count).fill(-1)
  const order=points.map((_,i)=>i)
  for(let j=0;j<count;j++){
    const load=(i:number)=>new Set(Array.from(neighbors[i],q=>slots[q])).size*20+neighbors[i].size
    order.sort((a,b)=>load(b)-load(a))
    const idx=order.shift()!
    const rank=(s:number)=>Array.from(neighbors[idx]).filter(n=>slots[n]===s).length+noise(seed+7*idx+s)
    slots[idx]=[0,1,2,3].sort((a,b)=>rank(a)-rank(b))[0]
  }
  cachedCells={key,paths,slots}
  return cachedCells
}

export function towers(c:CanvasRenderingContext2D,code:string,t:number,w:number,h:number,p:FxOptions):void {
  const {amount,accent,secondary,seed,intensity}=p
  const data=p.data.split(/[,，]/).map(s=>s.trim()?Number(s):NaN)
  const value=(i:number,d:number,lo:number,hi:number)=>clamp(Number.isFinite(data[i])?data[i]:d,lo,hi)
  const tall=h>w, daylight=parseInt(p.bg.slice(1,3),16)>145
  const navy='#121d3d', white='#fffdf7'
  const sky=blend(secondary,'#335ce8',daylight?.56:.16)
  const gold=blend(accent,'#ed872c',daylight?.45:.06)
  const base=blend(p.bg,navy,daylight?.65:.45)
  const shadow=blend(navy,sky,.13)
  const light=blend(secondary,white,daylight?.42:.68)
  const dim=code==='20'?smooth(.07,.36,t):0
  const focal=h*.94
  let camera:V=[0,0,0], cs=1,sn=0,cp=1,sp=0, ox=w/2,oy=h/2
  function view(tx:number,ty:number,tz:number,d:number,yaw:number,pitch:number,cx=.5,cy=.47){
    cs=Math.cos(yaw); sn=Math.sin(yaw)
    cp=Math.cos(pitch);sp=Math.sin(pitch)
    ox=cx*w;oy=cy*h
    camera=[tx+d*sn*cp,ty+d*sp,tz+d*cs*cp]
  }
  function eye(x:number,y:number,z:number):V {
    const dx=x-camera[0],dy=y-camera[1],dz=z-camera[2],u=dx*sn+dz*cs
    return [dx*cs-dz*sn,dy*cp-u*sp,-dy*sp-u*cp]
  }
  const screen=([x,y,z]:V):P=>[ox+focal*x/z,oy-focal*y/z]
  const proj=(x:number,y:number,z:number)=>screen(eye(x,y,z))
  function poly(points:P[],color:Paint,stroke?:Paint,weight=1) {
    if(points.length<3)return
    c.beginPath();c.moveTo(...points[0])
    for(let i=1;i<points.length;i++)c.lineTo(...points[i])
    c.closePath();c.fillStyle=color;c.fill()
    if(stroke){c.lineWidth=weight;c.strokeStyle=stroke;c.stroke()}
  }
  function line(a:P,b:P,color:Paint,width:number) {
    c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke()
  }
  function gradient(a:P,b:P,start:string,end:string) {
    const g=c.createLinearGradient(...a,...b)
    g.addColorStop(0,start);g.addColorStop(1,end)
    return g
  }
  function glow([x,y]:P,rx:number,ry:number,color:string,opacity:number) {
    if(rx<=0||ry<=0||x+rx<0||x-rx>w||y+ry<0||y-ry>h)return
    c.save();c.translate(x,y);c.scale(rx,ry)
    const g=c.createRadialGradient(0,0,0,0,0,1)
    const a=opacity*intensity
    g.addColorStop(0,fade(color,a));g.addColorStop(.43,fade(color,a*.48));g.addColorStop(1,fade(color,0))
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
  }
  function orb(at:P,r:number,color:string,bloom:number) {
    const [x,y]=at
    if(bloom)glow(at,2.5*r,2.5*r,color,bloom)
    const g=c.createRadialGradient(x-.32*r,y-.42*r,0,x,y,r)
    g.addColorStop(0,blend(color,white,.85));g.addColorStop(.58,color)
    g.addColorStop(.92,blend(color,navy,.27));g.addColorStop(1,blend(color,white,.32))
    c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,tau);c.fill()
  }
  function floor(x:number,z:number,r:number,n:number,saturation:number,custom=false){
    const colors=[sky,gold,'#ec7897','#ae99f5'].map(color=>
      blend(base,blend(color,white,.24),saturation))
    const {paths,slots}=groundCells(n,seed)
    paths.forEach((cell,i)=>{
      const face=cell.map(([a,b])=>eye(x+a*r,0,z+b*r))
      // 低机位下圆盘会从相机下方经过，先裁近面再做透视除法。
      const path:P[]=[]
      face.forEach((a,j)=>{
        const b=face[(j+1)%face.length],near=.6
        if(a[2]>=near)path.push(screen(a))
        if((a[2]<near)!==(b[2]<near)){
          const u=(near-a[2])/(b[2]-a[2])
          path.push(screen([lerp(a[0],b[0],u),lerp(a[1],b[1],u),near]))
        }
      })
      if(path.every(q=>q[1]>h)||path.every(q=>q[0]<0)||path.every(q=>q[0]>w))return
      const slot=custom&&data.length&&Number.isFinite(data[i%data.length])?
        Math.round(value(i%data.length,1,1,4))-1:slots[i]
      poly(path,fade(colors[slot],p.transparent?.78:.96),fade(navy,.72),.8+Math.min(w,h)/650)
    })
  }
  // 朝向相机的立面。沿高、宽方向都重新投影，绕角时条纹不会滑过棱边。
  function box(x:number,z:number,bottom:number,height:number,size:number,depth:number,
               material:'stone'|'code'|'glass'|'city',rows=0,variant=0,scan=-1,pass=0) {
    if(height<=0)return
    const x0=x-size/2,x1=x+size/2,z0=z-depth/2,z1=z+depth/2,y1=bottom+height
    const center=eye(x,bottom+height*.5,z)
    if(center[2]<=0)return
    const radius=focal*size/center[2],top=proj(x,y1,z),foot=proj(x,bottom,z)
    if(foot[0]+radius*2<0||foot[0]-radius*2>w)return
    const glass=material==='glass'||material==='city',isCity=material==='city'
    const albedo=glass?sky:gold
    const ice=blend(light,base,.66*dim)
    if(rows){
      glow(screen(center),Math.min(w*1.6,radius*(isCity?2.9:1.6)),Math.min(h*2,Math.abs(top[1]-foot[1])*.9),albedo,isCity?.21-.14*dim:.16)
      if(!bottom){
        glow(foot,radius*1.42,radius*.38,albedo,.32-.2*dim)
        glow([foot[0],foot[1]+radius*.95],radius*.85,radius*3.9,albedo,.23-.16*dim)
      }
    }
    const corners:P[]=[[x0,z0],[x0,z1],[x1,z1],[x1,z0]]
    const seen=[camera[0]<x0,camera[2]>z1,camera[0]>x1,camera[2]<z0]
    const front=glass?blend(navy,sky,(daylight?.32:.63)*(1-.59*dim)):material==='stone'?
      (bottom===0&&size<1?blend(shadow,navy,.45):'#d9d9df'):navy
    const edge=glass?ice:blend(white,sky,.29)
    const bands=[white,light,blend(white,accent,.58),blend(white,'#c9a1ff',.68),blend(white,'#ff8eaf',.36)]
    if(camera[1]>y1){
      const lid=corners.map(([a,b])=>proj(a,y1,b))
      poly(lid,gradient(lid[0],lid[2],blend(front,edge,.3),blend(front,white,.65)),edge,.8)
    }
    // 特写增加副行，两个相邻的字行共享一个代码层。
    if(code==='14'||code==='18')rows*=2
    for(let i=0;i<4;i++){
      if(!seen[i])continue
      const [ax,az]=corners[i],[bx,bz]=corners[(i+1)%4]
      const at=(u:number,v:number)=>proj(lerp(ax,bx,u),bottom+height*v,lerp(az,bz,u))
      const left=at(0,0),right=at(1,0),lt=at(0,1),rt=at(1,1)
      if(Math.max(left[0],right[0],lt[0],rt[0])<0||Math.min(left[0],right[0],lt[0],rt[0])>w)continue
      const side=i===1||i===3
      const a=blend(front,navy,side?0:.36)
      const b=blend(a,edge,material==='stone'?.14:glass?.31:.12)
      const panel=gradient(left,right,b,a)
      panel.addColorStop(.18,blend(b,a,.3))
      poly([left,right,rt,lt],panel,fade(edge,.4),.8)
      if(!rows)continue
      if(scan>=0||pass){
        const cap=pass?1:scan
        poly([left,right,at(1,cap),at(0,cap)],fade(sky,pass?.85:.69))
      }
      const pitch=(Math.abs(left[1]-lt[1])+Math.abs(right[1]-rt[1]))/(2*rows)
      const margin=isCity?.07:.008
      const opaque=clamp((side?.94:.78)*intensity,.4,1)
      const highlight=blend(white,base,.64*dim)
      c.save()
      c.globalAlpha*=opaque
      for(let j=0;j<rows;j++){
        const row=j/rows,y=(j+.68)/rows
        const yl=at(0,row)[1],yr=at(1,row)[1]
        if(Math.max(yl,yr)<0||Math.min(yl,yr)>h+pitch*3)continue
        const key=seed+variant*7237+i*431+j*89
        let u=margin+noise(key)*.024
        if(!isCity&&!(code==='14'&&i===2))u+=.028*Math.floor(5*noise(seed+Math.floor(j/4)))
        const lit=scan>=row||pass>0
        for(let m=0;m<12&&u<1-margin-.02;m++){
          const end=Math.min(1-margin,u+(isCity?.18:.035)+noise(key+17*m+3)*(isCity?.55:.196))
          const tone=noise(key+123+m)
          const color=lit?(tone>.36?white:light):glass?(tone>.62?highlight:ice):bands[Math.floor(tone*bands.length)]
          const dash=[at(u,row),at(end,row),at(end,y),at(u,y)]
          if(pitch>5 && (code==='18'||code==='14')){
            const colorGlow=fade(color,.25*clamp((pitch-5)/16)*intensity)
            poly(dash,color,colorGlow,clamp(pitch*.13,1,5))
          }else poly(dash,color)
          u=end+(isCity?.073:.012)+noise(key+13*m+4)*.021
        }
      }
      c.restore()
      line(left,lt,fade(edge,.72),isCity?.6:1.2)
      if(!isCity){
        for(let j=1;j<11;j++){
          const y=j/11
          const pos=at(.96,y),tip=at(1.02,y)
          line(pos,tip,light,Math.min(4,Math.max(1,radius*.009)))
        }
      }
      if(scan>0&&scan<1){
        const low=Math.max(scan-.13,0)
        const u=at(0,scan),v=at(1,scan)
        poly([u,v,at(1,low),at(0,low)],gradient(at(.5,low),at(.5,scan),fade(light,0),fade(light,.94)))
        line(u,v,fade(secondary,.55),8);line(u,v,white,2.6)
        const center=at(.5,scan)
        glow(center,radius*.85,15,light,.78)
        glow(u,14,14,white,.8);glow(v,14,14,white,.8)
      }
    }
  }
  function person(x:number,z:number,size:number,main=false) {
    const at=eye(x,0,z)
    if(at[2]<.7)return
    const foot=screen(at),u=focal*size/at[2]
    if(foot[0]<-u*.15||foot[0]>w+u*.15||foot[1]<0||foot[1]>h+u)return
    const pigment=main?blend(white,sky,.19):blend(white,sky,.37)
    const tint=blend(pigment,shadow,main?.09:.28)
    const stripe=gradient([foot[0]-u*.14,foot[1]],[foot[0]+u*.11,foot[1]],blend(tint,navy,.4),pigment)
    glow(foot,.27*u,.045*u,shadow,.5)
    const body=(offset:number,y:number,width:number,height:number)=>{
      const [a,b]=proj(x,y*size,z),[d,e]=proj(x,(y+height)*size,z)
      const l=(offset-width*.5)*u,r=l+width*u
      poly([[a+l,b],[a+r,b],[d+r,e],[d+l,e]],stripe)
    }
    for(const s of [-1,1]){
      body(.052*s,0,.08,.48)
      body(.123*s,.38,.046,.4)
    }
    body(0,.31,.19,.47)
    orb(proj(x,.91*size,z),u*.087,pigment,0)
  }
  function crowd(n:number) {
    for(let i=0;i<n;i++){
      const j=seed+97*i
      const x=-10.5+7.41*noise(j),z=-3.85+4.65*i/n
      person(x,z,.86+.42*noise(j+23))
    }
  }
  function desk(show:number) {
    const at=eye(.43,.86,.01)
    if(at[2]<.8||screen(at)[0]>w+focal/at[2])return
    person(-.48,-.16,1.78,true)
    box(.43,0,0,.79,.76,.66,'stone')
    const tile=proj(.43,.885,0),r=focal*.34/at[2]
    box(.43,0,.79,.09,.33,.24,'stone')
    glow(tile,r,.41*r,accent,.69)
    poly([[.26,-.13],[.6,-.13],[.6,.13],[.26,.13]].map(([x,z])=>proj(x,.886,z)),white,accent,1.2)
    if(show<=0)return
    const mid=proj(.43,1.28,0),len=r*.5,red='#ff6560'
    glow(mid,1.1*r,1.1*r,red,.26*show)
    for(const k of [0,1]){
      const draw=clamp(2*show-k)
      if(draw===0)continue
      const a:P=[mid[0]-len,mid[1]+(k?1:-1)*len*1.16]
      const b:P=[a[0]+2*len*draw,a[1]+(k?-1:1)*len*2.32*draw]
      line(a,b,fade(red,.24),r*.36)
      line(a,b,red,r*.18)
      line(a,b,blend(red,white,.55),r*.1)
    }
  }
  function buildingPan() {
    const zoom=smooth(.025,.41,t)-smooth(.63,.995,t)
    const reveal=smooth(.66,1,t)
    const angle=.04+1.09*smooth(.11,.7,t)-.45*reveal
    const side=smooth(.05,.35,t)-reveal
    const d=lerp(16.7+reveal*1.7,.69*focal/w,zoom)
    const sweep=.13*Math.cos(Math.PI*smooth(.24,.71,t))*zoom
    view(side,5.12+zoom*.53,side,d,angle,0,.5+.19*reveal+sweep,.469)
    floor(0,0,11,54,.24)
    if(reveal>0)box(tall?-3.85:-7.3,0,0,10*value(0,65,15,135)/100,1.63,1.4,'stone')
    box(0,0,0,10,2,2,'code',amount)
  }
  function switchScene(scan:boolean) {
    const cue=scan?value(0,27,18,67)/100:value(0,48,28,89)/100
    const reach=scan?1-smooth(cue*.11,cue,t):smooth(.015,Math.min(cue,.45),t)
    const settle=scan?smooth(cue,.97,t):0
    const frac=scan?clamp((t-cue)/(.96-cue))*amount:0
    const pass=Math.floor(frac)
    const beam=scan&&t>=cue?smooth(0,.95,frac-pass):-1
    const zoom=scan?lerp(12.7,19.2,settle):15.85
    const d=lerp(zoom,4.05-.23*(scan?0:t),reach)
    view(lerp(-7,0,reach),lerp(4.79+settle*.47,1,reach),lerp(-4,0,reach),
         d,lerp(.44,-.18,reach),lerp(.139-.13*settle,.138,reach),.49,.475)
    floor(-4,-2,13.6,63,.24+.04*(1-reach))
    box(-7,-4,0,10,2.45,2.45,'code',96,0,beam,pass)
    crowd(scan?32:amount)
    desk(scan?reach:smooth(cue,cue+.09,t))
  }
  function overhead(){
    const lift=smooth(0,.82,t),reveal=smooth(.01,.5,t)
    const d=lerp(18.95,24.7,lift)+Math.sin(Math.PI*lift)*1.8
    view(0,lerp(4.83,2.67,lift),0,d,-.26+.61*t,.15+.88*lift,.5,.49)
    floor(0,0,tall?6.75:8.45,amount,lerp(.18,.94,reveal),true)
    box(0,0,0,10,1.9,1.9,'glass',105)
  }
  function dashZoom(){
    const push=smooth(.04,.68,t)
    const back=smooth(.692,.88,t)
    const end=smooth(.84,.983,t)
    const d=1+focal/w*Math.exp(lerp(lerp(Math.log(4.35),Math.log(.47),push),Math.log(tall?4.9:7.8),back))
    view(0,5,1,d-1,.125*(1-push)-.14*back,.115*smooth(1,4,d-1)*(1-back),.49,.472)
    floor(0,0,10,48,.26)
    box(0,0,0,10,2,2,'glass',amount)
    if(end){
      const center:P=[w*.49,h*(.69-.215*end)]
      const r=Math.min(w,h)*.069
      const delta=w*(tall?.196:.141)
      const a:P=[center[0]-delta,center[1]],b:P=[center[0]+delta,center[1]]
      c.save();c.globalAlpha*=end
      line(a,b,fade(navy,.42),4.5);line(a,b,light,1.75)
      for(const i of [0,1]){
        const at=i?b:a
        const size=r*value(i,100,25,190)/100
        const marker=i?gold:sky
        orb(at,size,marker,.65)
        c.strokeStyle=blend(marker,white,.57);c.lineWidth=1.55
        c.beginPath();c.arc(...at,size,0,tau);c.stroke()
      }
      c.restore()
    }
  }
  function skyline(ending:boolean){
    const travel=ending?1+.32*(1-(1-t)**1.6):smooth(0,1,t)
    const dist=4.24+8.1*travel
    const targetY=3.38+travel*.6
    view(.1,targetY,0,dist,-.052+.026*travel,0,.5,.495)
    if(!p.transparent){
      c.fillStyle=gradient([0,h*.495],[0,h],fade(sky,.07),fade(base,.35))
      c.fillRect(0,h*.495,w,h*.505)
    }
    const buildings=[]
    const places=[-.103,.274,-.274,.388,-.369,.109,-.403,.201,-.185]
    const maxDepth=12.34+14
    // 固定世界坐标，近塔移动更快。后增塔楼分列两侧，始终给台阶留缝。
    for(let j=0;j<amount;j++){
      const rnd=(i:number)=>noise(seed+29*j+i)
      const pos=places[j]??((j%2?1:-1)*(.052+.407*((j*.618034)%1)))
      const z=-14+(j?rnd(1)*6.1-3:0)
      const x=pos*w*maxDepth/focal
      const height=9.74*value(j,j?45+rnd(3)*50:100,10,150)/100
      const delay=j?(.071+.785*(j-1)/Math.max(1,amount-2)):0
      const growth=ending||!j?1:smooth(delay,delay+.12,t)
      if(!growth)continue
      const width=tall?.69+rnd(2)*.48:1.21+.6*rnd(2)
      buildings.push({x,z,height:height*growth,width,j})
    }
    buildings.sort((a,b)=>a.z-b.z)
    c.save()
    for(const {x,z,height,width,j} of buildings){
      const foot=proj(x,0,z),top=proj(x,height,z)
      const r=focal*width/(dist-z)*.66
      const length=(foot[1]-top[1])*.72
      const reflected=gradient(foot,[foot[0],foot[1]+length],fade(secondary,.25-.15*dim),fade(secondary,0))
      poly([[foot[0]-r,foot[1]],[foot[0]+r,foot[1]],[foot[0]+r*.75,foot[1]+length],[foot[0]-r*.75,foot[1]+length]],reflected)
      box(x,z,0,height,width,width,'city',42,j)
    }
    c.globalAlpha*=1-.56*dim
    const stairs=23
    const stair=(i:number):V=>[-.64+.069*i,.12+i*.163,4.1-.79*i]
    for(let j=stairs-1;j>=0;j--){
      const [x,y,z]=stair(j)
      if(dist-z<.85)continue
      const size=.68,s=focal*size/(dist-z)
      const quad=(dy:number)=>[proj(x-size*.5,y-dy,z+.37),proj(x+size*.5,y-dy,z+.37),
        proj(x+size*.5+.064,y-dy,z-.37),proj(x-size*.5+.064,y-dy,z-.37)]
      const q=quad(0)
      if(q[2][1]>h)continue
      const bottom=quad(.124)
      const hit=!ending?clamp(1-Math.abs(j-5-t*32)):0
      const bright=blend(gold,white,.36+hit*.54)
      poly([q[0],q[1],bottom[1],bottom[0]],shadow)
      poly([q[1],q[2],bottom[2],bottom[1]],base)
      poly(q,gradient(q[2],q[0],blend(gold,base,.48),bright),bright,clamp(s*.02,.66,1.6))
      line(q[0],q[1],light,clamp(s*.018,.5,1.8))
      glow(proj(x,y,z),s*.91,s*.35,accent,.19+hit*.41)
    }
    if(!ending&&t<.53){
      const n=5+t*32
      const [x,y,z]=stair(n)
      const hop=n-Math.floor(n)
      const at=proj(x,y+.182+1.52*hop*(1-hop),z)
      c.globalAlpha*=1-smooth(.37,.53,t)
      orb(at,.182*focal/(dist-z),white,.55)
    }
    c.restore()
  }
  c.save()
  c.lineJoin='round';c.lineCap='round'
  if(code==='14')buildingPan()
  else if(code==='15'||code==='16')switchScene(code==='16')
  else if(code==='17')overhead()
  else if(code==='18')dashZoom()
  else if(code==='19'||code==='20')skyline(code==='20')
  c.restore()
}
