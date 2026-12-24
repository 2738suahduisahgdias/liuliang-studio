import rows from './clips.json'
import tracks from './tracks.json'

// 时间以原片的 30 fps 采样。入场前保留短暂空白，让前置的声音也能完整播放。
const clips=new Map(rows.map(row=>[row.id,row]))
const clamp=(v:number)=>Math.min(1,Math.max(0,v))
const at=<T>(a:T[],i:number)=>a[Math.max(0,Math.min(i,a.length-1))]
const ink='#203056', orange='#e45118'
type Pen=CanvasRenderingContext2D
type Glyph={char:string,x:number,idx:number}
const noise=(i:number)=>{const u=Math.sin(i*17.661+7.351)*9751.28;return u-Math.floor(u)}
function glyphs(label:string,ends=true){
  const chars=Array.from(label)
  const step=86,n=chars.length
  const out=chars.map((char,i)=>({char,x:(i-(n-1)*.5)*step,idx:i}))
  if(ends){
    out.unshift({char:'-',x:-n*step*.5-23,idx:-1})
    out.push({char:'-',x:n*step*.5+23,idx:n})
  }
  return out
}
function mark(c:Pen,g:Glyph,dx=0,dy=0,sx=1,sy=1,angle=0,alpha=1){
  if(alpha<=0||sx<=0||sy<=0)return
  c.save()
  c.globalAlpha*=clamp(alpha)
  c.translate(g.x+dx,dy)
  c.rotate(angle)
  c.transform(sx,0,-.112*sy,sy,0,0)
  if(g.char==='-')c.fillRect(-14,-4,28,8)
  else if(g.char==='*'){
    for(let i=0;i<3;i++){c.fillRect(-18,-4,36,8);c.rotate(Math.PI/3)}
  }else{
    c.scale(.735,1)
    c.font='900 108px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif'
    c.textAlign='center';c.textBaseline='middle'
    const m=c.measureText(g.char)
    const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2
    c.fillText(g.char,0,y)
    c.strokeStyle=c.fillStyle;c.lineWidth=1.45;c.lineJoin='round';c.strokeText(g.char,0,y)
  }
  c.restore()
}
function blur(c:Pen,r:number){
  c.filter=r<.1?'none':'blur('+(r*c.canvas.width/960).toFixed(2)+'px)'
}
function glow(c:Pen,color:string,r:number){
  c.shadowColor=color;c.shadowBlur=r*c.canvas.width/960
}
// 使用与原片相同的横向拖尾方向，前沿不作等量模糊。
function trail(c:Pen,gs:Glyph[],span:number,dx:number,dy:number){
  for(let i=8;i>0;i--){
    for(const g of gs)mark(c,g,-dx*span*i/8,-dy*span*i/8,1,1,0,.18*(1-i/10))
  }
}
function opening(c:Pen,f:number,label:string){
  const parts=label.split('|').slice(0,3)
  const points=[[1,-183,-126,1],[12,105,4,1],[27,0,148,.77]]
  parts.forEach((part,i)=>{
    const [start,x,y,k]=points[i],t=f-start
    if(t<0||!part.trim())return
    const gs=glyphs(part.trim(),false)
    const width=86*gs.length, size=Math.min(k,(i===2?803:664)/width)
    const growth=at([.66,.77,.85,.94,.99,1],t)
    const pos=Math.sign(x)*Math.min(Math.abs(x),430-width*size/2)
    c.save()
    c.translate(pos,parts.length===1?0:parts.length===2?y+63:y)
    c.scale(size*growth,size*growth)
    c.fillStyle=i===2?orange:ink
    if(t<5){
      c.globalAlpha=at([.55,.73,.9,.96,.99],t)
      blur(c,at([4,2,1,.6,.2],t))
      trail(c,gs,at([90,64,39,19,7],t),1,0)
    }
    for(const g of gs)mark(c,g)
    c.restore()
  })
}
function spray(c:Pen,f:number,gs:Glyph[]){
  const [x,y]=at(tracks.spray,f)
  if(!x)return
  c.translate((x-358)*1.82,(y-587)*1.82)
  const scatter=clamp((11-f)/9)
  if(scatter===0){for(const g of gs)mark(c,g);return}
  // 分条只显露当帧已着色的字面；同一颗喷点随时间靠拢，跳帧和倒放均可重现。
  for(let j=0;j<33;j++){
    const shift=(noise(j)-.61)*scatter*scatter*45
    c.save()
    c.beginPath();c.rect(-550,-65+j*4,1100,4.2);c.clip()
    if(f>2||noise(j)>.35)for(const g of gs)mark(c,g,shift,0,1,1,0,1-noise(j+22)*scatter*.39)
    c.restore()
  }
  for(const g of gs){
    for(let i=0;i<145;i++){
      const k=(g.idx+2)*175+i, t=scatter*noise(k+560)
      c.globalAlpha=.77*scatter
      const z=.45+noise(k+111)*2.6
      c.fillRect(g.x+(noise(k)-.5)*76-t*105,(noise(k+333)-.5)*(g.char==='-'?14:102)*(1+t*.5),z,z)
    }
  }
}
function rolling(c:Pen,f:number,gs:Glyph[]){
  if(f<2)return
  // 一圈内先后掠过三次，圆柱上下缘的字压缩成较矮的残像。
  const offsets=[0,0,85,37,-41,6,-50,11,55,-51,-31,-14,0,4,0]
  const opacity=[0,0,.18,.25,.58,.84,.67,1,1,.94,1,1,1,1,1]
  const pos=at(offsets,f),a=at(opacity,f),smear=at([0,0,42,52,47,24,18,12,12,8,5,2,0],f)
  c.save()
  c.beginPath();c.rect(-480,-109,960,218);c.clip()
  for(const h of [pos-156,pos,pos+156]){
    if(Math.abs(h)>143)continue
    const z=Math.cos(Math.min(1,Math.abs(h)/143)*Math.PI/2)
    const copies=smear>0?7:1
    for(let j=0;j<copies;j++){
      const d=copies>1?(j/6-.5)*smear:0
      for(const g of gs)mark(c,g,0,h+d,.88+.12*z,.25+.75*z,0,a*z*(copies===1?1:.24))
    }
  }
  c.restore()
}
function gather(c:Pen,f:number,gs:Glyph[],n:number){
  if(f<6)return
  const t=f-6
  const spread=at([1,.79,.59,.40,.23,.09,.025,0],t)
  const light=t<7
  if(light){c.fillStyle='#ec9014';glow(c,'#ffa614',17)}
  for(const g of gs){
    const dash=g.idx<0||g.idx===n
    const side=g.idx<0?-1:1
    const dx=dash?spread*side*46:spread*(-88+g.x*.24)
    const dy=dash?-spread*116:spread*(132-g.x*.12)
    const angle=spread*(dash?side*-.63:g.idx%2===0?1.64:-1.43)
    if(light)for(let j=9;j>=1;j--){
      const b=j/9
      mark(c,g,dx+b*(dx*.46+g.x*.28),dy+b*(dy*.43+7),1,1,angle+b*.09*spread,(1-b)*.25)
    }
    mark(c,g,dx,dy,1,1,angle)
  }
}
export function draw(c:Pen,id:string,frame:number,label:string,transparent:boolean){
  const clip=clips.get(id)
  if(!clip)throw Error('没有登记该口播字效 '+id)
  const f=Math.round(frame)-clip.lead
  const {width,height}=c.canvas
  c.save()
  try{
    c.setTransform(width/960,0,0,height/540,0,0);c.clearRect(0,0,960,540)
    if(!transparent){
      c.fillStyle='#fffcf7';c.fillRect(0,0,960,540)
      c.fillStyle='rgba(123,97,70,.055)'
      for(let x=0;x<960;x+=32)c.fillRect(x,0,.8,540)
      for(let y=14;y<540;y+=32)c.fillRect(0,y,960,.8)
    }
    if(f<0)return
    c.translate(480,270)
    const value=label.trim()||clip.label
    if(id==='intro')return opening(c,f,value)
    const gs=glyphs(value),n=gs.length-2
    const size=Math.min(1, (id==='shrink'||id==='gold'||id==='snow'?590:775)/(86*n+86))
    c.scale(size,size)
    c.fillStyle=['down','shrink','spray','bounce','gather','gold'].includes(id)?orange:ink
    if(id==='up'||id==='down'){
      const seq=at(tracks[id],f)
      for(const g of gs){
        const i=g.idx<0?0:g.idx===n?5:1+Math.round(g.idx*3/Math.max(1,n-1))
        const [y,a]=seq[i]
        mark(c,g,0,y*1.82,1,1,0,a)
      }
    }else if(id==='grow'||id==='shrink'){
      const [,y,w,,alpha]=at(tracks[id],f)
      if(!alpha)return
      const scale=id==='shrink'&&f<5?at([1.4,1.38,1.34,1.29,1.25],f):w/212
      c.translate(0,id==='grow'?(y-587.72)*1.82:0)
      c.scale(scale,scale)
      for(const g of gs)mark(c,g,0,0,1,1,0,alpha)
    }else if(id==='orbit'){
      const [x,y,,,opacity]=at(tracks.orbit,f)
      if(!opacity)return
      const k=clamp(f/12)
      c.translate((x-355.09)*1.82,(y-587.79)*1.82)
      c.rotate(.18*Math.sin(Math.PI*k))
      c.scale(at([.1,.2,.23,.28,.39,.53,.67,.78,.88,.94,.98,1],f),1+.19*(1-k))
      c.globalAlpha=opacity
      if(k<1){blur(c,4*(1-k));trail(c,gs,155*(1-k)**2,1,0)}
      for(const g of gs)mark(c,g)
    }else if(id==='spray')spray(c,f,gs)
    else if(id==='inhale'){
      const [,,w,h,a]=at(tracks.inhale,f)
      if(!w)return
      c.scale(w/120,h/54)
      blur(c,Math.max(0,6-f)*.85)
      for(const g of gs)mark(c,g,0,0,1,1,0,a)
    }else if(id==='bounce'){
      const heights=at(tracks.bounce,f)
      for(const g of gs){
        const h=heights[Math.round(3*clamp(g.idx/Math.max(n-1,1)))]
        mark(c,g,0,0,Math.min(1.12,h),h)
      }
    }else if(id==='roll')rolling(c,f,gs)
    else if(id==='gather')gather(c,f,gs,n)
    else if(id==='snow'||id==='gold'){
      if(!f)return
      const snow=id==='snow', [,,w,,a]=at(tracks[id],f)
      const z=snow?Math.min(1.32,w/212):Math.min(1.32,w/258)
      c.scale(z,z)
      for(const g of gs){
        const p=clamp((15-f)/5)
        const sparkle=snow?(.55+.45*Math.cos((f-3)*1.36+g.idx*2.08))*p:p
        c.save()
        blur(c,snow?at([0,16,7,1.9,.7,.1,0],f)+1.8*sparkle:at([0,12,10,8,6,5,3,1.5,.7,.3,0],f))
        if(snow){
          c.fillStyle='rgb('+[32+81*sparkle,48+104*sparkle,86+169*sparkle].map(Math.round).join(',')+')'
          if(p)glow(c,'#629cff',20*sparkle)
        }else{
          const heat=clamp((11-f)/6)
          c.fillStyle='rgb('+[228+9*heat,81+76*heat,24+2*heat].map(Math.round).join(',')+')'
          if(heat)glow(c,'#ffb725',15*heat)
        }
        mark(c,g,0,0,1,1,0,a)
        c.restore()
      }
    }
  }finally{c.restore()}
}
