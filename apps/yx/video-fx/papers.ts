import type {FxOptions} from './options'

type Ctx = CanvasRenderingContext2D
type Paint = string | CanvasGradient
type Point = [number, number]
type Project = (x:number, y:number, z:number)=>Point
type Scene = {
  c:Ctx, t:number, w:number, h:number, p:FxOptions, data:string[], wide:boolean,
  warm:string, cool:string, light:boolean, power:number, rand:(index:number)=>number
}

const clamp = (v:number, a=0, b=1)=>Math.max(a,Math.min(b,v))
const mix = (a:number,b:number,k:number)=>a+(b-a)*k
const ease = (a:number,b:number,t:number)=>{
  const x=clamp((t-a)/(b-a))
  return x*x*(3-2*x)
}
const TAU=Math.PI*2
const rgb=(hex:string)=>{
  const n=parseInt(hex.slice(1),16)
  return [n>>16&255,n>>8&255,n&255]
}
function tint(color:string, target:string, k:number){
  const b=rgb(target)
  return '#'+rgb(color).map((v,i)=>Math.round(mix(v,b[i],clamp(k))).toString(16).padStart(2,'0')).join('')
}
const alpha=(color:string,k:number)=>color+Math.round(255*clamp(k)).toString(16).padStart(2,'0')
const number=(s:string,def:number)=>s?.trim()&&Number.isFinite(Number(s))?Number(s):def
const digits=(n:number)=>String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,',')
const mono='"Menlo","PingFang SC",monospace'
const sans='"PingFang SC","Hiragino Sans GB",sans-serif'
const roman='Georgia,"Times New Roman","Songti SC",serif'

function fill(c:Ctx,paint:Paint,points:Point[]){
  c.beginPath()
  points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
  c.closePath()
  c.fillStyle=paint
  c.fill()
}
function line(c:Ctx,from:Point,to:Point,color:Paint,width=1){
  c.strokeStyle=color
  c.lineWidth=width
  c.beginPath()
  c.moveTo(...from)
  c.lineTo(...to)
  c.stroke()
}
function ramp(c:Ctx,a:Point,b:Point,...colors:string[]){
  const g=c.createLinearGradient(...a,...b)
  colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col))
  return g
}
function glow(c:Ctx,x:number,y:number,rx:number,ry:number,col:string,k:number){
  if(rx<=0||ry<=0||k<=0)return
  c.save()
  c.translate(x,y)
  c.scale(rx,ry)
  const g=c.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,alpha(col,k))
  g.addColorStop(.35,alpha(col,.45*k))
  g.addColorStop(1,alpha(col,0))
  c.fillStyle=g
  c.fillRect(-1,-1,2,2)
  c.restore()
}
function text(c:Ctx,s:string,x:number,y:number,size:number,color:string,width:number,font=sans,weight=600){
  c.font=weight+' '+size+'px '+font
  c.textAlign='center'
  c.textBaseline='middle'
  c.fillStyle=color
  c.fillText(s,x,y,width)
}
function readout(s:Scene,value:string,y:number,color:string,size:number,unit=''){
  const {c,w,light,power}=s
  c.save()
  c.shadowColor=alpha(color,light?.16:.55)
  c.shadowBlur=9*power
  // Keep digits monospaced without sending a Chinese unit through a Latin-only font.
  if(!unit)text(c,value,w/2,y,size,color,w*.88,mono)
  else{
    c.font='600 '+size+'px '+mono
    const digitsWidth=c.measureText(value).width
    const unitSize=.73*size,gap=size*.24
    c.font='600 '+unitSize+'px '+sans
    const labelWidth=Math.min(w*.31,c.measureText(unit).width+1)
    const factor=Math.min(1,w*.88/(digitsWidth+gap+labelWidth))
    c.translate(w/2,y);c.scale(factor,factor)
    text(c,value,-(gap+labelWidth)/2,0,size,color,digitsWidth+1,mono)
    text(c,unit,(digitsWidth+gap)/2,size*.045,unitSize,color,labelWidth)
  }
  c.restore()
}

// World y points up. Orbit about the ground contact point; local +z points away.
// One perspective division keeps all the page corners, text and reflections coherent.
function camera(x:number,y:number,scale:number,yaw:number,pitch:number,distance:number):Project{
  const co=Math.cos(yaw),si=Math.sin(yaw),up=Math.sin(pitch),front=Math.cos(pitch)
  return (u,v,d)=>{
    const z=d*co-u*si
    const f=scale*distance/(distance+z*front-v*up)
    return [x+(u*co+d*si)*f,y-(v*front+z*up)*f]
  }
}
// Map a short text run into the tangent plane at its baseline.
function inscription(c:Ctx,A:Point,B:Point,U:Point,s:string,color:string,height:number,font=sans){
  const len=Math.hypot(B[0]-A[0],B[1]-A[1])
  if(len<1||height<.6)return
  c.save()
  c.transform((B[0]-A[0])/len,(B[1]-A[1])/len,(A[0]-U[0])/height,(A[1]-U[1])/height,A[0],A[1])
  text(c,s,len/2,0,height,color,len,font)
  c.restore()
}

function chronology(s:Scene){
  const {t,c,w,h,p,data,rand,warm,cool}=s
  const from=clamp(Math.round(number(data[0],1859)),0,9999)
  const to=clamp(Math.round(number(data[1],2026)),0,9999)
  const step=ease(.04,.91,t)
  const year=Math.round(mix(from,to,step))
  const notes=(data.length>2?data.slice(2,5):data.length?[]:['1900','2000'])
    .map(n=>n.match(/^(\d{1,4})\s*(.*)$/))
    .filter(m=>m&&from!==to&&clamp((Number(m[1])-from)/(to-from))===(Number(m[1])-from)/(to-from))

  const small=h<=560
  const pw=Math.min(w*.9,h*1.12),ph=h*(small?.322:.359),rows=clamp(p.amount,8,28)
  const x=w*(.48+t*.036),y=h*(small?.558:.54)
  const gold=tint(p.accent,'#fee5bc',.69),paper=tint(gold,'#fff8df',.6),aging=tint(gold,'#6f421b',.48)
  const ink=tint(aging,'#34221a',.78)
  const p3=camera(x,y,1,.21-.38*t,.12+.045*t,Math.max(pw,ph)*2.05)
  // The document lies on a tilted easel; only its own coordinate system rolls.
  const roll=.024+.067*t
  const pos=(a:number,b:number)=>{
    const [u,v]=p3((a-.5)*pw,(.5-b)*ph,0)
    return [x+(u-x)*Math.cos(roll)-(v-y)*Math.sin(roll),y+(u-x)*Math.sin(roll)+(v-y)*Math.cos(roll)] as Point
  }
  const corners=[pos(0,0),pos(1,0),pos(1,1),pos(0,1)]
  c.save()
  c.shadowColor='#25190955'
  c.shadowBlur=22
  c.shadowOffsetY=12
  fill(c,ramp(c,pos(0,0),pos(1,.6),aging,gold,paper,gold,aging),corners)
  c.restore()
  // Paper fibres and worn edges stay fixed to the moving sheet.
  for(let i=0;i<850;i++){
    const a=rand(i*3),b=rand(i*3+1),len=.002+.017*rand(i*3+2)
    line(c,pos(a,b),pos(Math.min(1,a+len),b+.0004),i%3?alpha(ink,.10):'#ffffff63',.65)
  }
  for(const margin of [.031,.043]){
    for(const b of [margin,1-margin])line(c,pos(.03,b),pos(.97,b),alpha(ink,.48),.65)
    for(const a of [.03,.97])line(c,pos(a,.03),pos(a,.97),alpha(ink,.3),.6)
  }
  const spacing=.78/rows
  const h1=Math.min(ph*spacing*.81,pw*.052)
  const seal=tint(p.accent,'#93331d',.74)
  for(let i=0;i<rows;i++){
    const b=.114+i*spacing
    if(i===0||i===Math.round(rows*.49)){
      const value=String(i===0?from:to)
      inscription(c,pos(.065,b),pos(.235,b),pos(.065,b-h1/ph),value,ink,h1,roman)
      line(c,pos(.25,b),pos(.92,b),alpha(ink,.42),.8)
      continue
    }
    const begin=i%5===1?.1:.066,end=i%5===0?.65:.934
    let a=begin,j=0
    while(a<end-.014){
      const idx=10000+i*60+j++
      const length=Math.min(.017+.105*rand(idx),end-a)
      const weight=h1*(.19+.19*rand(idx+2666))
      line(c,pos(a,b),pos(a+length,b),alpha(ink,.44+.33*rand(idx+1555)),weight)
      // Broken type and tiny ascenders give the paper texture at close range.
      for(let k=0;k<length*120;k++){
        const q=a+k/120
        line(c,pos(q,b-.29*spacing*rand(idx+k)),pos(q,b+.22*spacing*rand(idx+k+10)),alpha(ink,.39),.86)
      }
      a+=length+.014
    }
    if(i===Math.floor(rows*.32)||i===Math.floor(rows*.74)){
      const k=ease(i/rows*.62,i/rows*.62+.26,t)
      if(k)line(c,pos(.22,b+spacing*.28),pos(.22+.52*k,b+spacing*.28),alpha(seal,.75),1.25)
    }
  }
  const stamp=pos(.825,.91)
  c.save()
  c.translate(...stamp);c.rotate(roll-.21)
  c.strokeStyle=alpha(seal,.72)
  for(const r of [.056,.073]){
    c.lineWidth=r>.06?1.35:.7
    c.beginPath();c.arc(0,0,r*ph,0,TAU);c.stroke()
  }
  text(c,String(to),0,0,ph*.034,alpha(seal,.89),ph*.10,roman)
  c.restore()

  const labelSize=small?40:58,trackY=h*.278
  readout(s,String(year),h*.218,warm,labelSize)
  const left=w*.15,right=w*.85,head=mix(left,right,step)
  line(c,[left,trackY],[right,trackY],alpha(p.ink,.24))
  line(c,[left,trackY],[head,trackY],warm,2.2)
  glow(c,head,trackY,17,8,warm,.67)
  notes.forEach((m,i)=>{
    if(!m)return
    const posX=mix(left,right,(Number(m[1])-from)/(to-from))
    const active=from<to?year>=Number(m[1]):year<=Number(m[1])
    line(c,[posX,trackY-4],[posX,trackY+4],active?warm:alpha(p.ink,.44),2)
    if(!active)return
    const ax=mix(left,right,(i+.5)/(notes.length+1))
    text(c,m[1]+(m[2]?' '+m[2]:''),ax,h*.309,small?15:17,p.ink,(right-left)/(notes.length+1)-5)
  })
  c.save();c.globalAlpha*=ease(.83,.955,t)
  text(c,Math.abs(to-from)+' 年',mix(left,right,(notes.length+.5)/(notes.length+1)),h*.309,small?16:19,cool,(right-left)/(notes.length+1)-5)
  c.restore()
}

function flyby(s:Scene){
  const {c,t,w,h,p,data,power,cool,light,rand,wide}=s
  const count=clamp(p.amount,32,160),end=clamp(Math.round(number(data[0],12363153437138)),1,Number.MAX_SAFE_INTEGER)
  const u=clamp(t/.937)
  const move=1-Math.pow(1-u,2.26)
  const value=Math.expm1(Math.log1p(end)*move)
  const x=w*.806,y=h*.438,gap=4.35/count,travel=move*38.2
  const ratio=travel%1
  const face=tint(p.secondary,light?'#4f6eb5':'#ffffff',light?.42:.49)
  const rim=tint(p.secondary,'#ffffff',.93)
  glow(c,x,y,w*.48,h*.17,cool,.28*power)
  // Ground lines and their vanishing point move with the camera.
  const depth=(i:number)=>1/(.64+gap*(i-ratio))
  for(let i=-1;i<120;i++){
    const z=depth(i)
    const yy=y+z*h*.236
    if(yy>h*.76)continue
    line(c,[x-.68*w*z,yy],[x+.058*w*z,yy],alpha(cool,.14*z),.68)
  }
  for(let i=0;i<4;i++){
    line(c,[x,y],[x+(i-3)*w*.25,y+h*.305],ramp(c,[x,y],[x,y+h*.305],alpha(cool,.27),alpha(cool,0)),.9)
  }
  // Each pillar has a front, top and side. The mirrored front fades with depth.
  for(let i=count*3;i>=0;i--){
    const z=depth(i),back=depth(i+.79)
    const k=i+Math.floor(travel),tone=.22+.15*rand(k+18)
    const l=x-.68*w*z,r=x-.565*w*z,bx=x-.565*w*back
    if(bx<0)continue
    const top=y+h*z*(.044-.028*rand(k)),bottom=y+h*z*.211
    const bTop=y+(top-y)*back/z,bBottom=y+h*back*.211
    const front:Point[]=[[l,top],[r,top],[r,bottom],[l,bottom]]
    const reach=Math.min(.118*h*z,h*.819-bottom)
    if(reach>0){
      const reflection=ramp(c,[r,bottom],[r,bottom+reach],alpha(face,light?.25:.38),alpha(face,0))
      fill(c,reflection,[[l,bottom],[r,bottom],[r,bottom+reach],[l,bottom+reach]])
    }
    fill(c,ramp(c,[l,top],[r,bottom],rim,face,tint(face,p.bg,.39)),front)
    fill(c,ramp(c,[r,top],[r,bottom],tint(face,p.bg,tone*.46),tint(face,p.bg,.34)),[[r,top],[bx,bTop],[bx,bBottom],[r,bottom]])
    fill(c,rim,[[l,top],[r,top],[bx,bTop],[x-.68*w*back,bTop]])
    if(z>.39){
      line(c,[r,top],[r,bottom],alpha(rim,.75),1.2)
      line(c,[l,top],[r,top],alpha('#ffffff',.88),1.45)
      glow(c,(l+r)/2,top,(r-l)*1.52,18*z,face,.35*power)
    }
  }
  // Distant pillars merge into a thin luminous tip at the horizon.
  const last=depth(count*3)
  fill(c,ramp(c,[x-w*last,y],[x,y],face,rim),[[x-.68*w*last,y+.035*h*last],[x,y],[x-.565*w*last,y+.211*h*last]])
  glow(c,x,y,37,7,cool,.68*power)
  const n=t>=.937?end:Math.min(end,Math.round(value))
  readout(s,digits(n),h*.247,cool,wide?43:44)
}

function compare(s:Scene){
  const {t,c,w,h,data,p,wide,rand,warm,cool,power,light}=s
  const count=clamp(p.amount,6,42)
  const pairs:number[][]=[]
  for(let i=2;i+1<data.length&&pairs.length<count;i+=2){
    const a=Number(data[i]),b=Number(data[i+1])
    if(Number.isFinite(a)&&Number.isFinite(b))pairs.push([clamp(a,-1e20,1e20),clamp(b,-1e20,1e20)])
  }
  if(!pairs.length){
    const levels=[0,0]
    for(let k=0;k<count;k++){
      for(let col=0;col<2;col++){
        levels[col]+=.23+1.5*rand(7*k+col)
      }
      pairs.push(levels.slice())
    }
  }
  // Both columns use the same domain, including when values are negative.
  const low=Math.min(...pairs.flat()),range=Math.max(...pairs.flat())-low||1
  const progress=.035+.965*ease(.025,.93,t)
  const zoom=1+1.42*(1-ease(.12,.96,t))
  const ground=h*.706,top=h*.267
  const A=w*(.273-.021*(zoom-1)),B=w-A
  const colorA=light?warm:tint(warm,'#ffffff',.64)
  const colorB=light?cool:tint(cool,'#ffffff',.52)
  const bar=Math.min(w*.089,h*.123)*Math.pow(zoom,.3)
  const half=Math.min(3.6,(ground-top)/pairs.length*.184)*Math.pow(zoom,.32)
  line(c,[A,ground+2],[A,top-8],ramp(c,[A,ground],[A,top],alpha(warm,.76),alpha(p.ink,.7)),1.15)
  line(c,[A,ground+2],[A,ground+.053*h],ramp(c,[A,ground],[A,ground+.053*h],alpha(warm,.54),alpha(warm,0)),1.2)
  for(let j=0;j<2;j++){
    const cx=j?B:A,col=j?cool:warm
    const values=pairs.map(row=>(row[j]-low)/range).sort((a,b)=>a-b)
    const base=Math.min(1,values[0]+.006)
    glow(c,cx,ground,bar*1.7,6,col,(1-base)*.35*power)
    line(c,[cx-bar*1.36,ground],[cx+bar*1.36,ground],alpha(col,.32),.76)
    values.forEach((v,i)=>{
      const level=(v*.951+.018)
      const a=ease(level-.02,level+.026,progress)*ease(1.06,.946,level*zoom)
      if(!a)return
      const y=ground-(ground-top)*level*zoom
      const hot=1-ease(.005,.093,progress-level)
      c.save()
      c.globalAlpha*=a
      if(j===0){
        const r=clamp((ground-top)/pairs.length*.258,2.2,6.1)*(1+hot*.48)
        glow(c,A,y,r*4,r*4,warm,(.42+.26*hot)*power)
        c.fillStyle=colorA
        c.beginPath();c.arc(A,y,r,0,TAU);c.fill()
        glow(c,A-r*.25,y-r*.2,r*.87,r*.87,'#ffffff',.8)
      }else{
        const length=bar*(.75+.25*a)
        glow(c,cx,y,length*1.73,half*5,cool,(.39+.24*hot)*power)
        line(c,[cx-length,y],[cx+length,y],colorB,2*half)
        line(c,[cx-length,y-half/3],[cx+length,y-half/3],alpha('#ffffff',light?.25:.77),half*.64)
      }
      if(i<6){
        const d=ground-y
        glow(c,cx,ground+d*.64,j?bar*1.3:7,7,col,(light?.09:.53)*clamp(1-d/(h*.084)))
      }
      c.restore()
    })
    text(c,data[j]||('序列 '+(j?'B':'A')),cx,h*.21,wide?20:24,col,w*.4)
  }
}

function pile(s:Scene){
  const {t,w,h,p,c,data,rand,warm,wide,power}=s
  const n=clamp(p.amount,6,50),thick=183/n
  const built=.05+.95*ease(-.04,.62,t)
  const dolly=ease(.385,.974,t)
  const sEnd=h*.49/220,sNear=Math.min(w*.0061,sEnd*2.14)
  const scale=mix(sNear,sEnd,dolly)
  const baseY=h*mix(.58,.707,ease(.025,.65,t))
  const yaw=.059+.256*ease(0,1,t)
  const proj=camera(w*.5,baseY,scale,yaw,.178-.042*Math.sin(t*Math.PI),820)
  const floor=(a:number,b:number)=>proj(a,0,b)
  const front=(a:number,b:number)=>proj(a,b,-36)
  const top=(a:number,b:number)=>proj(a,20,b)
  const bronze=tint(p.accent,'#544133',.71)
  const stone=tint(p.accent,'#151c31',.78)
  const white=tint(p.accent,'#fffefd',.88)
  const shade=tint(white,'#635a58',.49)
  const label=data[0]||'研究文稿'
  const footprint=scale*59
  const ref=front(0,0)[1]
  glow(c,w/2,baseY,footprint*1.65,scale*16,'#101832',.49)
  // Ground mirror of the foot and the edge of the paper stack.
  fill(c,ramp(c,[0,ref],[0,ref+scale*24],alpha(bronze,.42),alpha(bronze,0)),[
    front(-58,0),front(58,0),front(57,-24),front(-57,-24)])
  c.save();c.translate(0,2*ref);c.scale(1,-1);c.globalAlpha*=.21
  text(c,label,w/2,ref-8*scale,scale*7.3,warm,85*scale)
  c.restore()
  fill(c,ramp(c,top(-58,36),top(58,-36),bronze,stone,bronze),[top(-58,-36),top(58,-36),top(58,36),top(-58,36)])
  fill(c,ramp(c,front(-58,18),front(58,2),stone,bronze,stone),[front(-58,0),front(58,0),front(58,20),front(-58,20)])
  fill(c,stone,[floor(58,-36),floor(58,36),top(58,36),top(58,-36)])
  line(c,front(-58,19),front(58,19),alpha(p.accent,.8),.65)
  line(c,top(58,-36),top(58,36),alpha(p.accent,.6),.6)
  const labelH=9*scale
  inscription(c,front(-48,9),front(48,9),front(-48,18),label,tint(p.accent,'#ffffff',.66),labelH)

  // The falling packets accelerate, compress on impact and settle into one pile.
  const progress=built*n
  const packetCount=Math.min(n,Math.ceil(progress+1.65))
  for(let i=0;i<packetCount;i++){
    const phase=clamp((progress-i+1.65)/1.65)
    const dy=34*(1-phase*phase)
    const bounce=2.6*Math.sin(Math.PI*clamp((progress-i)/.82))
    const y=20+i*thick+dy+bounce
    const py=Math.min(proj(-42,y+thick,27)[1],proj(42,y+thick,27)[1])
    const opacity=ease(.168,.214,py/h)*ease(0,.23,phase)
    if(opacity===0)continue
    const rx=(rand(i+48)-.5)*2.5,rz=(rand(i+100)-.5)*2.6
    const tilt=(rand(i+666)-.5)*(.02+.12*(1-phase))
    const u=(x:number,k:number,z:number)=>proj(x+rx,y+k+x*tilt,z+rz)
    const l=40.5+rand(i)*.85,r=40+rand(i+108)*1.7
    const a=u(-l,0,-26.5),b=u(r,0,-26.5)
    const d=u(-l,thick,-26.5),e=u(r,thick,-26.5)
    const offset=.5+.12*rand(i+74)
    c.save()
    c.globalAlpha*=opacity
    fill(c,ramp(c,d,b,tint(shade,white,offset),white,tint(white,shade,.32)),[a,b,e,d])
    fill(c,ramp(c,e,u(r,0,27),tint(white,shade,.24),shade),[b,u(r,0,27),u(r,thick,27),e])
    fill(c,ramp(c,d,u(r,thick,27),white,tint(white,shade,.15)),[d,e,u(r,thick,27),u(-l,thick,27)])
    const layers=Math.ceil(265/n)
    for(let j=0;j<layers;j++){
      const step=j*thick/layers
      const idx=1000+75*i+j
      const P=u(-l-1.16*rand(idx),step,-26.5)
      const Q=u(r+.9*rand(idx+20),step,-26.5)
      line(c,P,Q,j?alpha(shade,.35+.38*rand(idx+31)):alpha('#736967',.56),j?.66:1)
      line(c,Q,u(r,step,27),alpha(shade,.56),.58)
    }
    c.restore()
  }
  const yTop=Math.max(h*.195,proj(0,20+183*built,0)[1])
  glow(c,w*.492,mix(yTop,baseY,.45),scale*46,(baseY-yTop)*.58,white,.21*power)
  if(wide)glow(c,w*.5,baseY,scale*110,scale*2,p.accent,.17*power)
}

// The last framing of the folio shot becomes the fixed scale reference in 13.
function folios(s:Scene,mini:boolean){
  const {c,p,t,h,w,rand,power,light}=s
  const n=mini?4:clamp(p.amount,2,8)
  const retreat=mini?1:ease(.45,1,t),orbit=mini?1:ease(.016,.75,t)
  const yaw=.365-1.21*orbit
  const x=mix(w*.5,w*.786,retreat),y=mix(h*.568,h*.704,retreat)
  const zoom=mix(Math.min(h*.203,w*.852/(n*1.16)),Math.min(h*.038,w*.229/(n*1.16)),retreat)
  const proj=camera(x,y,zoom,yaw,.076+.088*retreat,n*1.17+2)
  const floorY=mix(h*.574,h*.707,retreat)
  // Faceted plane with a vanishing point and falloff. No fill outside the plane.
  const floor=camera(w*.5,floorY,w*.138,yaw,.119,12)
  const base=tint(p.bg,'#19243e',light?.27:.49)
  const colors=[p.secondary,p.accent,'#e5878a','#b4a5ff'].map(k=>tint(base,k,light?.39:.32))
  c.save()
  c.beginPath();c.ellipse(w/2,floorY,w*.66,h*.082,0,0,TAU);c.clip()
  c.globalAlpha*=p.transparent?.58:.77
  for(let i=5;i>=-5;i--){
    for(let j=-5;j<=5;j++){
      const corner=(a:number,b:number)=>{
        const u=a+31*b
        return floor(1.56*a+rand(u)*.7,0,1.67*b+rand(u+400)*.88)
      }
      const points=[corner(j,i),corner(j,i+1),corner(j+1,i+1),corner(j+1,i)]
      const k=(i+8)*16+j+7
      const col=colors[Math.floor(rand(k+570)*4)]
      fill(c,ramp(c,points[0],points[2],alpha(col,.87),alpha(tint(col,base,.34),.75)),points)
      line(c,points[0],points[1],alpha(base,.95),1.5)
      line(c,points[1],points[2],alpha(base,.95),1.5)
    }
  }
  c.restore()
  const sheet=tint(p.accent,'#ffffff',.89),edge=tint(p.secondary,'#f4f8ff',.67)
  const paperShadow=tint(sheet,'#536180',.4)
  const type=tint(edge,'#273655',.84)
  for(let k=0;k<n;k++){
    const index=yaw>=0?k:n-1-k
    const xc=(index-(n-1)/2)*1.16
    const lift=.103+.033*Math.sin(7*t+.51*index)*(1-retreat)
    const on=(u:number,v:number,z=0)=>proj(xc+u-.5,lift+(1-v)*1.56,z)
    const tl=on(0,0),tr=on(1,0),bl=on(0,1),br=on(1,1),mid=on(.5,.5),foot=proj(xc,0,0)
    glow(c,...foot,zoom*.8,zoom*.127,'#0f1d38',.57)
    glow(c,...mid,zoom*1.17,zoom*1.29,edge,.26*power)
    const reflection=on(.5,1.04)[1]
    fill(c,ramp(c,[0,reflection],[0,reflection+zoom*.56],alpha(sheet,.27),alpha(sheet,0)),
      [on(0,1.12),on(1,1.12),on(1,1.46),on(0,1.46)])
    const side=yaw>0?1:0
    fill(c,paperShadow,[on(side,0),on(side,1),on(side,1,.044),on(side,0,.044)])
    fill(c,ramp(c,tl,br,paperShadow,sheet,edge,sheet),[tl,tr,br,bl])
    line(c,tl,tr,'#ffffff',1)
    line(c,tl,bl,alpha(type,.36),.65)
    const name=(mini?['摘要','方法','结果','附录'][index]:s.data[index])||String(index+1).padStart(2,'0')
    inscription(c,on(.08,.104),on(.92,.104),on(.08,.026),name,type,.104*zoom,roman)
    line(c,on(.094,.18),on(.904,.18),p.accent,Math.max(.55,.015*zoom))
    const rows=20
    for(let j=0;j<rows;j++){
      const b=.233+j*.657/rows
      const indent=j%6===0?.113:.089
      const end=j%6===5?.52:.93-.11*rand(100*index+j)
      const tone=j%6===0?.54:.34
      const breakAt=indent+(end-indent)*(.27+.41*rand(321+index*100+j))
      const lineWidth=Math.max(.38,zoom*.016)
      line(c,on(indent,b),on(breakAt,b),alpha(type,tone),lineWidth)
      line(c,on(breakAt+.032,b),on(end,b),alpha(type,tone),lineWidth)
    }
    line(c,on(.4,.935),on(.6,.935),alpha(type,.38),Math.max(.43,zoom*.013))
    // A narrow light moves along the face as its angle to the camera changes.
    const sheen=clamp(1-Math.abs(orbit*n-index)*1.4)*(1-retreat)
    if(sheen)fill(c,alpha('#ffffff',.21*sheen),[tl,tr,br,bl])
  }
}

function codeTower(s:Scene){
  const {c,w,h,t,p,rand,data,wide,warm,cool,power,light}=s
  folios(s,true)
  const n=clamp(p.amount,30,180)
  const target=clamp(Math.round(number(data[0],17374215)),1,Number.MAX_SAFE_INTEGER)
  const fraction=ease(.006,.943,t)
  const value=Math.round(target*fraction)
  const projected=n*fraction
  const x=w*(wide?.461:.428),y=h*.707
  const scale=h*.365/190
  const proj=camera(x,y,scale,.072+.254*ease(.017,.93,t),.112,655)
  const span=wide?50:37,depth=span*.72
  const z=-depth
  const height=190*fraction
  const side=tint(p.bg,'#192744',light?.80:.49)
  const base=tint(side,cool,.22)
  const flat=tint(p.secondary,'#f9f8ff',.82)
  const colors=[flat,tint(p.accent,'#fff6ec',.41),p.secondary,'#c9b5ff','#f0a4b0']
  const rowHeight=190/n
  const shade=scale*span*1.68
  const mid=proj(0,height/2,0)
  const foot=proj(0,0,0)
  glow(c,...foot,shade*1.28,shade*.2,'#0d183a',.61)
  glow(c,...mid,shade*1.32,Math.max(shade*.3,scale*height*.89),cool,.22*power)
  const topLeft=proj(-span,height,z),topRight=proj(span,height,z)
  const lowLeft=proj(-span,0,z),lowRight=proj(span,0,z)
  const rightBack=proj(span,height,depth)
  fill(c,ramp(c,lowLeft,topRight,base,side,base),[lowLeft,lowRight,topRight,topLeft])
  fill(c,ramp(c,lowRight,rightBack,side,tint(base,side,.3)),[lowRight,proj(span,0,depth),rightBack,topRight])
  // Each row is revealed continuously across the front, then around the corner.
  for(let j=0;j<Math.ceil(projected);j++){
    const appear=clamp(projected-j)
    const hot=clamp((j-projected+n*.08)/(n*.08))
    const yy=(j+.48*appear)*rowHeight
    const id=j*51
    let u=.028+(Math.floor(rand(id)*4)*.055)
    const end=Math.min(appear,j%12===1?.55:.69+rand(id+7)*.302)
    const width=clamp(scale*rowHeight*.77,.7,4.7)
    for(let k=0;k<16&&u<end;k++){
      const next=Math.min(end,u+.014+.154*rand(id+8+k))
      const col=colors[Math.floor(rand(id+25+k)*colors.length)]
      const ink=alpha(col,clamp((.78+hot*.18)*(.73+.27*power)))
      line(c,proj((2*u-1)*span,yy,z),proj((2*next-1)*span,yy,z),ink,width)
      u=next+.009+.016*rand(id+43+k)
    }
    if(j%5!==1){
      const edgeInk=alpha(flat,.36+.22*rand(id))
      line(c,proj(span,yy,z+3),proj(span,yy,z+depth*(.79+.89*rand(id+3))*appear),edgeInk,width*.75)
    }
    if(j%12===0){
      line(c,proj(-span*.97,yy,z),proj(-span*.87,yy,z),alpha(p.accent,.94),width)
      line(c,proj(span,yy,z),proj(span+4,yy,z),flat,width)
    }
  }
  if(height>.01){
    const ridge=proj(0,height,z)
    if(height<.112*655){
      fill(c,ramp(c,topLeft,rightBack,flat,cool),[topLeft,topRight,rightBack,proj(-span,height,depth)])
    }
    line(c,topLeft,lowLeft,alpha(flat,.52),.74)
    line(c,topRight,lowRight,alpha(cool,.85),1.09)
    line(c,topLeft,topRight,flat,1.58)
    line(c,topRight,rightBack,alpha(flat,.8),1)
    glow(c,...ridge,shade,7,cool,(.56+.22*(1-fraction))*power)
    glow(c,...topRight,12,10,'#ffffff',.87*power)
  }
  readout(s,digits(value),h*.226,warm,wide?41:46,data[1]||'行')
}

export function papers(c:CanvasRenderingContext2D,code:string,t:number,w:number,h:number,p:FxOptions):void{
  const [r,g,b]=rgb(p.bg)
  const light=.2126*r+.7152*g+.0722*b>148
  const data=p.data.trim()?p.data.split(/[,，]/).map(v=>v.trim()):[]
  // Integer hashing makes frame seeking independent of playback direction.
  const rand=(index:number)=>{
    let q=Math.imul((index+p.seed*173)|0,0x9e3779b1)
    q=Math.imul(q^(q>>>16),0x85ebca6b)
    q=Math.imul(q^(q>>>13),0xc2b2ae35)
    return ((q^(q>>>16))>>>0)/4294967296
  }
  const scene:Scene={t:clamp(t),c,p,w,h,wide:w>h,rand,power:p.intensity,
    warm:p.accent,cool:p.secondary,light,data}
  c.save()
  c.lineJoin='round'
  try{
    switch(code){
      case '08':chronology(scene);break
      case '09':flyby(scene);break
      case '10':compare(scene);break
      case '11':pile(scene);break
      case '12':folios(scene,false);break
      case '13':codeTower(scene);break
    }
  }finally{c.restore()}
}
