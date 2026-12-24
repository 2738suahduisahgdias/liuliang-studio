import type {FxOptions} from './options'
import {sequence} from './sequence'
import {papers} from './papers'
import {towers} from './towers'

const ease=(t:number)=>{const v=Math.min(1,Math.max(0,t));return v*v*(3-2*v)}
export function draw(c:CanvasRenderingContext2D,code:string,t:number,width:number,height:number,p:FxOptions){
  const scale=Math.min(width,height)/540,w=width/scale,h=height/scale
  c.save()
  c.setTransform(scale,0,0,scale,0,0)
  c.clearRect(0,0,w,h)
  if(!p.transparent){
    c.fillStyle=p.bg;c.fillRect(0,0,w,h)
    const sky=c.createRadialGradient(w*(.48+t*.06),h*.53,0,w*.5,h*.57,h*.74)
    sky.addColorStop(0,p.secondary+'31');sky.addColorStop(.59,p.secondary+'0a');sky.addColorStop(1,p.bg+'00')
    c.fillStyle=sky;c.fillRect(0,0,w,h)
    let state=p.seed
    const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
    for(let i=0;i<116;i++){
      c.fillStyle=i%4?p.secondary:p.accent
      const x=rand()*w,y=rand()*h,r=.28+rand()*.88
      c.globalAlpha=.12+rand()*.28
      c.beginPath();c.arc(x,(y-t*r*18+h)%h,r,0,Math.PI*2);c.fill()
    }
    c.globalAlpha=1
  }
  c.save()
  const closing=code==='20'
  const scene=Number(code)<=7?sequence:Number(code)<=13?papers:towers
  scene(c,code,t,w,h,p)
  c.restore()
  if(closing){
    if(p.transparent)c.globalCompositeOperation="destination-out"
    c.globalAlpha=.72*ease((t-.17)/.34)+.28*ease((t-.89)/.11)
    c.fillStyle=p.bg;c.fillRect(0,0,w,h)
  }
  c.globalCompositeOperation='source-over'
  c.textAlign='center';c.textBaseline='middle'
  function caption(str:string,y:number,size:number,limit:number,ending=false){
    if(!str.trim())return
    let rows:string[]=[]
    const fit=()=>{
      rows=[];c.font='600 '+size+'px "PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif'
      for(const line of str.split('|').filter(Boolean)){
        let s=''
        for(const letter of line){
          if(s&&c.measureText(s+letter).width>w*.86){ rows.push(s);s='' }
          s+=letter
        }
        if(s)rows.push(s)
      }
    }
    fit()
    while(size>13&&rows.length>limit){size-=1;fit()}
    if(rows.length>limit)rows[limit-1]=Array.from(rows[limit-1]).slice(0,-1).join('')+'…'
    rows=rows.slice(0,limit)
    for(const [i,line] of rows.entries()){
      const a=ending?ease((t-.23-i*.34/rows.length)/.135):ease(t/.085)
      c.globalAlpha=a*(closing?1-ease((t-.91)/.09):1)
      if(c.globalAlpha<=0)continue
      c.fillStyle=ending&&i===rows.length-1?p.accent:p.ink
      c.shadowColor=p.bg+Math.round(c.globalAlpha*255).toString(16).padStart(2,'0');c.shadowBlur=6*scale
      c.fillText(line,w/2,y+(i-(rows.length-1)/2)*size*1.42+(1-a)*size*.35,w*.9)
    }
  }
  caption(p.title,h*(closing?.465:.089),closing?40:h>600?30:24,closing?5:2,closing)
  caption(p.subtitle,h*.903,h>600?22:18,2)
  c.restore()
}
