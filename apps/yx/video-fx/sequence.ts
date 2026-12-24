import type {FxOptions} from './options'

type XY = [number,number]
type Paint = string | CanvasGradient
type Projection = (x:number,y:number,z:number)=>XY
type Ctx = CanvasRenderingContext2D
const TAU = 2*Math.PI
const bound = (x:number,a=0,b=1)=>Math.max(a,Math.min(b,x))
const lerp = (a:number,b:number,t:number)=>a+(b-a)*t
const smooth = (a:number,b:number,x:number)=>{
  const q=bound((x-a)/(b-a))
  return q*q*(3-2*q)
}
const rgb = (s:string)=>parseInt(s.slice(1),16)
function mix(a:string,b:string,k:number) {
  const x=rgb(a),y=rgb(b)
  return '#'+[16,8,0].map(j=>Math.round(lerp(x>>j&255,y>>j&255,bound(k))).toString(16).padStart(2,'0')).join('')
}
const fmt=(n:number)=>n.toLocaleString('en-US')
function decimals(text:string){
  return (text||'').split(/[,，、\s]+/).filter(Boolean).map(Number).filter(Number.isFinite).slice(0,80)
}
// 只为图中的整数编号生成标记，计数与动画指针用相同的表。
const marks=new Uint8Array(10001).fill(1,2)
const counts=new Uint16Array(marks.length)
for(let i=2;i<marks.length;i++){
  if(marks[i]) for(let j=i*i;j<marks.length;j+=i)marks[j]=0
  counts[i]=counts[i-1]+marks[i]
}
function raised(n:number,values:number[]){
  const positions=new Set(values.map(Math.round).filter(v=>v>0&&v<=n))
  const levels=[0]
  for(let i=1;i<=n;i++)levels[i]=levels[i-1]+(positions.size?Number(positions.has(i)):marks[i])
  return levels
}

// 单位跃迁去掉线性项后是周期锯齿。每百项留一个前缀，拖动时间轴时无须从头累加。
const samples=800
const harmonic=Float64Array.from({length:samples},(_,i)=>Math.sin(TAU*i/samples)/Math.PI)
const blocks:Float64Array[]=[new Float64Array(samples)]
function oscillations(layers:number){
  const add=(a:Float64Array,begin:number,end:number)=>{
    for(let k=begin;k<=end;k++){
      const dx=k%samples
      for(let x=0,j=0;x<samples;x++,j=(j+dx)%samples)a[x]+=harmonic[j]/k
    }
    return a
  }
  const block=Math.floor(layers/100)
  while(blocks.length<=block){
    const b=blocks.length
    blocks.push(add(blocks[b-1].slice(),(b-1)*100+1,b*100))
  }
  return add(blocks[block].slice(),block*100+1,layers)
}

export function sequence(c:Ctx,code:string,t:number,w:number,h:number,p:FxOptions):void {
  c.save()
  c.lineJoin='round'
  c.lineCap='round'
  const tall=h>w, a=p.accent,b=p.secondary,ink=p.ink,bg=p.bg
  const light=rgb(bg)>0x888888
  const warm=mix(a,light?'#762600':'#fffdee',light?.28:.68)
  const cool=mix(b,light?'#002967':'#fafaff',light?.22:.42)
  const ember=light?'#d4492b':'#ff896f'
  const body=light?'#c9d5e7':'#212d42'
  const depth=light?'#9cb2d0':'#080f21'
  const glow=bound(p.intensity,.3,2)
  const nums=decimals(p.data)
  const amount=Math.round(p.amount)
  function path(pts:XY[],close=false){
    c.beginPath()
    c.moveTo(...pts[0])
    for(let i=1;i<pts.length;i++)c.lineTo(...pts[i])
    if(close)c.closePath()
  }
  function face(pts:XY[],color:Paint,alpha=1){
    if(alpha<=.001)return
    c.save(); c.globalAlpha*=bound(alpha); c.fillStyle=color
    path(pts,true); c.fill(); c.restore()
  }
  function grad(start:XY,end:XY,...colors:string[]){
    const g=c.createLinearGradient(...start,...end)
    colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s))
    return g
  }
  function line(pts:XY[],color:Paint,width=1,alpha=1,halo=0,close=false) {
    if(alpha<.001||pts.length<2)return
    c.save(); c.globalAlpha*=bound(alpha); c.strokeStyle=color
    path(pts,close)
    if(halo){
      const old=c.globalAlpha
      for(const f of [3,1,.35]){
        c.lineWidth=width+halo*f
        c.globalAlpha=old*bound((light?.052:.086)*glow/Math.sqrt(f))
        c.stroke()
      }
      c.globalAlpha=old
    }
    c.lineWidth=width;c.stroke();c.restore()
  }
  function bloom([x,y]:XY,color:string,r:number,alpha:number,flat=1){
    if(r<.01||alpha<.001)return
    c.save(); c.translate(x,y); c.scale(r,r*flat); c.globalAlpha*=bound(alpha*glow)
    const g=c.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,color); g.addColorStop(.32,color+'73'); g.addColorStop(1,color+'00')
    c.fillStyle=g; c.fillRect(-1,-1,2,2); c.restore()
  }
  function dot([x,y]:XY,r:number,color:Paint,alpha=1){
    if(r<.05||alpha<.001)return
    c.save(); c.globalAlpha*=bound(alpha); c.fillStyle=color
    c.beginPath();c.arc(x,y,r,0,TAU); c.fill();c.restore()
  }
  function text(s:string,[x,y]:XY,sz:number,paint:string,alpha=1,max=w*.6,angle=0){
    if(alpha<=.001||sz<4)return
    c.save(); c.globalAlpha*=bound(alpha); c.translate(x,y); c.rotate(angle)
    c.font='600 '+sz+'px "Avenir Next","PingFang SC",sans-serif'
    c.textAlign='center'; c.textBaseline='middle'; c.fillStyle=paint
    c.fillText(s,0,0,max); c.restore()
  }
  function bead(pt:XY,r:number,color:string,lit=true){
    const [x,y]=pt
    if(lit)bloom(pt,color,3.1*r,.36)
    const g=c.createRadialGradient(x-r*.37,y-r*.48,.05*r,x,y,r)
    g.addColorStop(0,'#ffffff')
    g.addColorStop(.48,mix(color,'#ffffff',.24))
    g.addColorStop(.87,mix(color,depth,light?.46:.28))
    g.addColorStop(1,mix(color,b,.22))
    dot(pt,r,g)
    dot([x-r*.36,y-r*.46],r*.19,'#ffffff',.64)
  }
  // 序号和高光贴在方块顶面，正面和侧面的颜色分别沿投影深度递减。
  function tile(project:Projection,x:number,y:number,label:string,hit:boolean,pulse:number,half=.46,thick=.24){
    const lo=x-.485,hi=x+.485
    const top=[project(lo,y,-half),project(hi,y,-half),project(hi,y,half),project(lo,y,half)]
    const lower=[project(lo,y-thick,-half),project(hi,y-thick,-half),project(hi,y-thick,half),project(lo,y-thick,half)]
    const cx=project(x,y,0)
    const unit=Math.max(1,Math.hypot(top[0][0]-top[1][0],top[0][1]-top[1][1]))
    const fill=mix(hit?mix(body,a,.38):body,warm,pulse*.88)
    const winding=(top[1][0]-top[0][0])*(top[3][1]-top[0][1])-(top[1][1]-top[0][1])*(top[3][0]-top[0][0])
    for(let j=0;j<4;j++){
      const k=(j+1)%4
      if(winding*((top[k][0]-top[j][0])*(lower[j][1]-top[j][1])-(top[k][1]-top[j][1])*(lower[j][0]-top[j][0]))<0)
        face([top[j],top[k],lower[k],lower[j]],grad(top[j],lower[j],mix(fill,ink,.14),depth))
    }
    face(top,grad(top[0],top[2],mix(fill,depth,.54),mix(fill,ink,.16),fill))
    line(top,hit?warm:mix(body,ink,.52),hit?bound(unit*.038,.8,3):.65,hit?.95:.52,hit?3:0,true)
    if(hit)line([top[0],top[1]],'#fffdf1',1.1,light?.25:.9)
    if(pulse>.01){
      bloom(cx,a,unit*1.09,pulse*.55,.57)
      face(top,warm,pulse*.56)
    }
    if(label&&unit>=10)text(label,cx,bound(unit*.18,8,22),pulse>.58?depth:ink,.83,unit*.7,Math.atan2(top[1][1]-top[0][1],top[1][0]-top[0][0]))
    return top
  }
  function score(n:number,total:number,custom=false,impact=0){
    const y=h*(tall?.257:.255),sz=tall?52:36
    bloom([w/2,y],a,130,.083+impact*.12,.48)
    text('数到 '+fmt(n),[w/2,y-sz*.77],tall?17:14,ink,.82)
    text(fmt(total),[w/2,y],sz*(1+impact*.09),light?warm:a)
    text(custom?'次命中':'个质数',[w/2,y+sz*.78],tall?16:14,ink,.84)
  }

  // 侧视轨道。相机沿格子移动，但只跟随地面高度，保留球体的自由落体弧线。
  function sideTrack(cursor:number,levels:number[],fall:number,scale=1,showFactors=true){
    const i=Math.floor(cursor),q=cursor-i
    const level=levels[i]||0,rise=(levels[i+1]??level)-level
    const worldY=(level+rise*smooth(.58,1,q))*.27
    const unit=(tall?87:82)*scale
    const pitch=tall?.53:.38
    const project:Projection=(x,y,z)=>{
      const dx=x-cursor,dist=.42*dx+.91*z,s=unit/(1+dist*.053)
      return [w*.455+s*(.91*dx-.42*z),h*(tall?.536:.566)-s*((y-worldY)+dist*pitch)]
    }
    const bounce=4*q*(1-q)*(tall?.83:.49)
    const hit=level>(levels[i-1]||0)
    const ball=project(cursor,(level+rise*q)*.27+bounce+.283+fall,0)
    const shadow=project(cursor,(level+rise*q)*.27+.03,0)
    const flash=hit?Math.pow(1-q,3):0
    for(let k=Math.min(i+11,levels.length-1);k>=Math.max(1,i-7);k--){
      const special=levels[k]>levels[k-1]
      const y=levels[Math.min(i,k)]*.27
      const pos=project(k,y,0)
      if(pos[0]<-unit*1.7||pos[0]>w+unit*1.5)continue
      if(special){
        const reflection=project(k,y-1.3,0)
        bloom(reflection,a,unit*.82,.13,.23)
      }
      tile(project,k,y,String(k),special,k===i?flash:0,.62,.23)
      if(k<i&&k>=i-4&&showFactors){
        const beacon=project(k,y+.46,.75)
        const count=special?1:2
        for(let j=0;j<count;j++)bead([beacon[0],beacon[1]-j*unit*.24],unit*.108,special?a:b)
      }
    }
    if(showFactors&&i>=2&&!nums.length){
      let div=1
      for(let d=2;d*d<=i;d++)if(i%d===0){div=d;break}
      const place=project(i,(level*.27)+(tall?1.46:1.2),.44)
      text(i+' = '+div+' × '+(i/div),[bound(place[0]-unit*.85,68,w-68),place[1]],tall?19:16,hit?warm:ink,smooth(.01,.14,q)*(1-smooth(.7,1,q)),unit*1.55,-.07)
    }
    bloom(shadow,depth,unit*.57,.66,.24)
    bloom(shadow,warm,unit*.43,flash*.82,.34)
    bead(ball,unit*.282,'#fff9ed')
    return flash
  }
  if(code==='01'){
    const n=bound(amount,6,28),levels=raised(n+8,nums)
    const cursor=1+(n-1)*Math.pow(bound((t-.08)/.92),1.32),at=Math.floor(cursor)
    const pulse=sideTrack(cursor,levels,(1-smooth(0,.08,t))*(tall?1.25:.63))
    score(at,levels[at],!!nums.length,pulse)
  }
  if(code==='02'){
    const n=bound(amount,100,10000),first=Math.min(73,Math.floor(n*.4))
    const start=first+Math.floor(4*bound(t/.17))
    const power=Math.pow(smooth(.13,.96,t),1.23)
    const current=Math.min(n,Math.round(start*Math.pow(n/start,power)))
    const open=smooth(.048,.22,t)
    if(open<1){
      c.save(); c.globalAlpha*=1-smooth(.09,.21,t)
      sideTrack(first+4*bound(t/.17),raised(first+15,[]),0,1-.98*open,false)
      c.restore()
    }
    if(open>0){
      c.save();c.globalAlpha*=smooth(.07,.2,t)
      const sx=w*(tall?.64:.74),sy=h*(tall?.42:.36)
      const x0=(w-sx)/2,y0=h*.746
      const fraction=(i:number)=>Math.log(1+i/30)/Math.log(1+n/30)
      const point=(i:number):XY=>[x0+sx*fraction(i),y0-sy*Math.log(1+counts[i]/14)/Math.log(1+counts[n]/14)]
      const tip=point(current)
      const zoom=lerp(1.83,1,smooth(.08,.93,t))
      c.translate(lerp(.45*w,tip[0],smooth(.04,.5,t)),lerp(.53*h,tip[1],smooth(.05,.65,t)))
      c.scale(zoom,zoom);c.translate(-tip[0],-tip[1])
      const points:XY[]=[point(0)]
      for(let j=2;j<=current;j++)if(marks[j])points.push(point(j))
      points.push(tip)
      face([...points,[tip[0],y0]],grad(tip,[tip[0],y0],a+'61',b+'0a'),.61)
      line(points,warm,2,.94,4)
      let lastX=-1e3
      for(const j of [...new Set([...(nums.length?nums:[10,100,1000]),n].map(Math.round))].sort((x,y)=>x-y)){
        if(j<1||j>current)continue
        const [x,y]=point(j)
        if(j!==n&&(x-lastX<54||x0+sx-x<54))continue
        lastX=x
        line([[x,y+4],[x,y0]],b,.88,.27)
        dot([x,y],3,warm)
        text(fmt(j),[x-14,y-14],14/zoom,ink,.86,82)
      }
      bloom(tip,a,35,.78);bead(tip,4.2/zoom,'#fff9e8')
      c.restore()
    }
    score(current,counts[current])
  }
  if(code==='03'||code==='05'){
    const adding=code==='05',n=adding?20:bound(amount,10,36),levels=raised(n,nums)
    const zoom=adding?0:smooth(0,.66,t)
    const startX=(adding?-.06:.09-zoom*.21)*w
    const endX=(adding?1.04:.92+.03*zoom)*w
    const startY=h*(adding?.683:.665+.04*zoom)
    const rise=h*(adding?.34:.36+.045*zoom)
    const stairs=Math.min(rise*.78,h*(tall?.023:.031)*levels[n])
    const perspective=adding?.34:.54+.67*zoom
    const edge=tall?23:26
    const project:Projection=(x,level,z)=>{
      const u=x/n, k=(1+perspective)/(1+perspective*u+.027*z)
      return [startX+k*(u*(endX-startX)+edge*z),startY-k*((rise-stairs)*u+stairs*level/levels[n]-z*(tall?14:9))]
    }
    const reference=(x:number)=>levels[n]*x/n
    const front=(x:number,y:number)=>project(x,y,.61)
    const dash:XY[]=[],guide:XY[]=[],steps:XY[]=[]
    const outlineAlpha=adding?1-.62*smooth(.72,.98,t):1
    const curveOffset=tall?1.2:1
    for(let i=0;i<n;i++){
      const value=levels[i+1]
      steps.push(front(i,value),front(i+1,value))
      if(i>=n-1||levels[i+2]>value) {
        const r=front(i+1,value)
        bloom([r[0]+3,r[1]+(tall?85:43)],a,40,.094,.23)
      }
    }
    c.save();c.globalAlpha*=outlineAlpha
    for(let i=n;i>0;i--){
      const hit=levels[i]>levels[i-1]
      const corners=tile(project,i-.5,levels[i],String(i),hit,0,.61,.53)
      if(hit)line([corners[0],corners[3]],warm,1.9,.97,2.2)
    }
    c.restore()
    if(!adding) {
      // 实线与每个水平台面共用坐标。路径交叉处一分为二，避免以整块矩形代替误差。
      const reveal=n*smooth(.13,.81,t)
      for(let i=0;i<n;i++){
        const r=levels[i+1],end=Math.min(reveal,i+1)
        if(end<=i)break
        const cross=bound(r*n/levels[n],i,end)
        for(const [x0,x1] of [[i,cross],[cross,end]]){
          if(x1-x0<=.001)continue
          face([front(x0,r),front(x1,r),front(x1,reference(x1)),front(x0,reference(x0))],
             reference((x0+x1)/2)>r?cool:ember,.82)
        }
      }
      for(let j=0;j<=110;j++){
        const d=n*j/110
        guide.push(front(d,reference(d)))
        const [x,y]=project(d,reference(d),-.61)
        dash.push([x,y-curveOffset*17-13*Math.sin(Math.PI*j/110)])
      }
      line(steps,warm,1.2,.86,2)
      line(guide,ink,2.7,.99,5)
      c.save(); c.setLineDash([9,8]); c.lineDashOffset=-t*17
      line(dash,ink,1.6,.9); c.restore()
      if(reveal>0&&reveal<n)bloom(front(reveal,reference(reveal)),warm,20,.91)
    }else{
      // 每个抬升级是一个平移的单位跃迁，按相同的层数做线性叠加。
      const kMax=bound(amount,8,10000)
      const layers=Math.round(Math.pow(kMax,Math.pow(bound(t/.944),1.48)))
      const partial=oscillations(layers), offsets:number[]=[]
      for(let i=1;i<=n;i++)if(levels[i]>levels[i-1])offsets.push((i-1)*samples/n)
      const output:XY[]=[],ribbons:XY[][]=[[],[]]
      const sweep=(Math.log(layers+1)/Math.log(kMax+1))
      for(let j=0;j<=samples;j++){
        let amplitude=0
        for(const shift of offsets)amplitude+=.5+(j-shift)/samples+partial[(samples+j-shift)%samples]
        const x=n*j/samples
        output.push(front(x,amplitude))
        if(t<.925){
          const [u,v]=project(x,reference(x),-.72)
          for(let r=0;r<2;r++){
            const phase=TAU*(t*(r+3.2)-j/samples*(r*3+9+23*sweep))
            const lift=(tall?70:42)*Math.pow((1+Math.cos(t*TAU*7-r*.98))*.5,.63)
            ribbons[r].push([u,v-lift+Math.sin(phase)*(r?4:7)*glow])
          }
        }
      }
      for(const [i,r] of ribbons.entries()){
        const alpha=smooth(.02,.09,t)*(1-smooth(.68,.925,t))
        line(r,i?mix(cool,'#ba96fc',.58):cool,2.2,alpha*.92,5)
      }
      line(output,a,5,.78,8);line(output,warm,3.2,1,4)
      const pin=output[Math.round(samples*(.09+.83*bound(t/.955)))]
      bloom(pin,warm,30,.48)
      text(fmt(layers)+' 层',[w*.211,h*.24],tall?31:26,cool,.98,w*.36)
    }
  }

  if(code==='04'){
    const count=bound(amount,3,9)
    const spin=lerp(-.074,.044,smooth(0,1,t))
    const center=w*.37,base=h*.635,l=tall?178:w===h?155:190
    const peak=base-l*.94
    const poly=(back:boolean):XY[]=>{
      const dx=(back?-.19:.085)*l+(back?-1:1)*spin*l
      const dy=back?-.056*l:0
      return [[center+dx-l*.57,base+dy],[center+dx,peak+dy],[center+dx+l*.57,base+dy]]
    }
    const f=poly(false),r=poly(true)
    const glass=grad(f[1],f[2],cool+'30',ink+'09',b+'28')
    const entry:XY=[r[0][0]+l*.193,r[0][1]-l*.318]
    const exit:XY=[f[1][0]+l*.245,f[1][1]+l*.404]
    const incoming:XY[]=[[-3,h*.54],[entry[0]*.52,h*.58],[entry[0]*.52,h*.48],entry]
    const phase=bound(.12+t*2.84)*3
    const trace=incoming.slice(0,Math.floor(phase)+1)
    if(phase<3){
      const k=Math.floor(phase),q=phase-k
      trace.push([lerp(incoming[k][0],incoming[k+1][0],q),lerp(incoming[k][1],incoming[k+1][1],q)])
    }
    line(trace,mix(a,ember,.65),6,.97,6)
    line(trace,warm,1,.84)
    for(const [q1,q2] of [[r,f],[f,r]]){
      line(q1,ink,1.2,.47,1,true)
      for(let i=0;i<3;i++)line([q1[i],q2[i]],cool,1,.58)
    }
    for(let i=0;i<3;i++){
      const nxt=(i+1)%3
      face([r[i],r[nxt],f[nxt],f[i]],glass,.81)
    }
    const inside=smooth(.3,.435,t)
    const fx:XY=[lerp(entry[0],exit[0],inside),lerp(entry[1],exit[1],inside)]
    line([entry,fx],grad(entry,exit,a,cool),2.8,inside,6)
    face(f,glass,.86)
    line(f,ink,1.9,.92,3,true)
    line([r[0],r[1],f[1]],ink,2.3,.95,4)
    bloom(trace[trace.length-1],warm,23,.77)
    for(let i=0;i<count;i++){
      const v=i/(count-1),u=smooth(.409+.322*v,.629+.327*v,t)
      if(u<=.0001)continue
      const hue=mix(cool,light?'#a830bc':'#efadff',v)
      const freq=bound(Math.abs(nums[i]??(5+1.9*i)),1,28)
      const end:XY=[w*.936,h*(.286+.336*v)]
      const pts:XY[]=[]
      const start:XY=[exit[0]+9*(v-.5),exit[1]+17*(v-.5)]
      const seg=Math.ceil(u*240)
      for(let j=0;j<=seg;j++){
        const s=u*j/seg
        const envelope=(tall?14:10)*bound(1-.43*v)*Math.min(glow,1.35)*smooth(0,.13,s)
        const wave=Math.sin(TAU*(s*freq-t*1.6+.07*i))*envelope*(1-.48*s)
        pts.push([lerp(start[0],end[0],s),lerp(start[1],end[1],s)+wave])
      }
      line(pts,hue,tall?2.6:2.2,.97,5)
      const tip=pts[pts.length-1]
      bloom(tip,hue,13,.63)
      line(pts.map(([x,y])=>[x,base+(base-y)*.47+6] as XY),hue,2.5,.063,2)
    }
    bloom(exit,cool,66,inside*.62)
    bloom(exit,ink,19,inside*.75)
    const mirror=f.map(([x,y])=>[x,base+(base-y)*.52+9] as XY)
    line(mirror,ink,1.75,.09,6,true)
  }

  if(code==='06'){
    const count=bound(amount,5,24)
    const progress=bound(.006+t*1.002)
    const cursor=1+count*(.56*progress+.44*smooth(0,1,progress))
    const tileId=Math.floor(cursor),f=cursor-tileId
    const slope=tall?.382:.164
    const unit=tall?94:103
    const step=tall?.214:.145
    const unitToLabel=(i:number)=>{
      if(!nums.length)return String(i)
      const n=nums.length
      return String(i<=n?nums[i-1]:nums[n-1]+(i-n)*(n>1?nums[n-1]-nums[n-2]:1))
    }
    const angle=(tall?.207:.35)+.068*Math.sin(Math.PI*(t+.03))
    const project:Projection=(x,y,z)=>{
      const d=cursor-x,zoom=unit/(1-.155*d)
      return [w*.527+zoom*(angle*d+z),h*.535+zoom*(slope*d-.055*z-(y-cursor*step))]
    }
    for(let i=tileId+48;i>=Math.max(1,tileId-4);i--){
      const d=cursor-i
      const zoom=unit/(1-.155*d)
      const value=i*step
      const center=project(i,value,0)
      const touched=tileId===i
      const bright=touched?Math.pow(1-f,3):0
      const chosen=(i%3===0||i%5===0||touched)
      if(center[1]>h*1.02)continue
      c.save()
      c.globalAlpha*=smooth(49,24,-d)*(1-smooth(.645,.83,center[1]/h))
      const points=tile(project,i,value,'',chosen,bright,.635,step*.92)
      const edge=points[2]
      line([points[3],points[2],project(i+.485,value+step,.635)],warm,
         bound(zoom*.027,.76,4),.97,3)
      bloom([edge[0]-zoom*1.54,edge[1]+zoom*.5],a,zoom*.34,.089,.67)
      if(zoom>26)text(unitToLabel(i),center,bound(zoom*.185,7,34),bright>.53?depth:ink,.93,zoom*.8,-.055)
      c.restore()
    }
    const foot=project(cursor,tileId*step,0)
    const jump=4*f*(1-f)*(tall?.86:.68)
    const ball=project(cursor,cursor*step+.31+jump,0)
    bloom(foot,depth,unit*.52,.72,.31)
    bloom(foot,warm,unit*.67,Math.pow(1-f,3)*.94,.45)
    const ring=bound(f/.53)
    if(ring<1){
      const pts:XY[]=[]
      for(let k=0;k<=50;k++)pts.push(project(cursor+Math.sin(TAU*k/50)*ring*.45,tileId*step,Math.cos(TAU*k/50)*ring*.52))
      line(pts,warm,1.8,1-ring,3)
    }
    bead(ball,unit*.30,'#fff8e9')
  }

  if(code==='07'){
    const n=bound(amount,8,24)
    const bump=smooth(.155,.87,t)
    const focal=Math.round((n-1)*.4)
    const pitch=.011*Math.sin(t*2.6)
    const k=(w*1.045)/n
    const targetX=w*(.399+.044*smooth(.04,.94,t))
    const floor=h*(.645+.079*smooth(.33,.95,t))
    const unit=h*(.257-.087*smooth(.27,.94,t))
    const column=(i:number)=>{
      const v=Math.sin((i+1)*13.564+p.seed*4.551)*137.265
      return bound(nums[i]??(54+(v-Math.floor(v))*36),10,90)*.01
    }
    const baseline=column(focal)
    const point=(x:number,y:number,z=0):XY=>{
      const dx=x-focal,depthScale=1/(1+dx*.019+z*.054)
      return [targetX+(k*(dx+z*.22)+h*y*.016)*depthScale,floor+depthScale*(k*(dx*pitch-z*.21)-unit*y)]
    }
    const height=lerp(baseline,(floor-.219*h)/unit,bump)
    const selected=mix(cool,mix(ember,a,.18),smooth(.093,.258,t))
    const threshold=[point(-2,1),point(n+2,1)]
    line(threshold,ink,1.4,.89,5)
    const half=.327
    for(let i=n-1;i>=0;i--){
      const active=i===focal,level=active?height:column(i),color=active?selected:b
      const x0=i-half,x1=i+half
      const l=point(x0,level),r=point(x1,level)
      const f0=point(x0,0),f1=point(x1,0)
      const lt=point(x0,level,.61),rt=point(x1,level,.61)
      const f2=point(x1,0,.61)
      const shine=mix(color,'#fff6f4',active?.22:.45)
      const side=mix(color,depth,.38)
      const bottom=mix(color,bg,.43)
      face([f0,f1,point(x1,-.48),point(x0,-.48)],grad(f0,point(x0,-.48),color+'79',color+'00'))
      face([r,rt,f2,f1],grad(rt,f1,side,bottom))
      face([l,r,f1,f0],grad(l,f0,shine,color,bottom))
      face([l,r,rt,lt],mix(shine,warm,.29))
      line([f0,l,r],shine,1,.9,active?3:0)
      line([lt,rt,r],warm,1.2,.73)
      bloom(point(i,0),color,k*.86,.28,.58)
      if(active)bloom(point(i,level),selected,72,.25+.21*bump)
    }
    const response=smooth(.305,.948,t)
    const wave:XY[]=[]
    for(let j=0;j<=250;j++){
      const x=(j/250)*(n+4)-2,u=x/n
      const y=1+response*(.25*Math.sin(TAU*(u*1.56-.33*t))+.063*Math.sin(TAU*(u*6.48-t*.7))+.038*Math.cos(TAU*(u*11.35+t))+.23*u)
      wave.push(point(x,y))
    }
    line(wave,selected,2.5,smooth(.27,.42,t),3)
    const [tx,ty]=point(focal,height)
    const show=smooth(1,1.29,height)
    const labelX=tx+k*half+46
    text('假设',[labelX,ty+17],tall?22:18,light?mix(ember,ink,.35):selected,show)
    const hit=1-smooth(0,.27,Math.abs(height-1))
    bloom(point(focal,1),warm,61,hit*.79,.62)
    line([[tx,ty-3],[tx,ty-7],[labelX-1,ty-7]],selected,1.2,show*.58)
  }
  c.restore()
}
