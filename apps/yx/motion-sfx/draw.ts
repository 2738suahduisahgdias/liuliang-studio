import {kinetic} from './kinetic'
import {foley} from './foley'
import {mix} from './mix'
import {intro} from './intro'
import {study} from './study'

/** t 为 0 到 1 的动画进度。支持按时间寻帧、替换文字和透明背景。 */
export function draw(c:CanvasRenderingContext2D, id:string, t:number, label='', transparent=false) {
  c.save()
  c.setTransform(c.canvas.width/960,0,0,c.canvas.height/540,0,0)
  c.clearRect(0,0,960,540)
  if(!transparent){
    const g=c.createRadialGradient(480,245,34,480,260,534)
    g.addColorStop(0,'#222137')
    g.addColorStop(1,'#0d0e13')
    c.fillStyle=g
    c.fillRect(0,0,960,540)
    c.fillStyle='#a99bff09'
    for(let x=0;x<960;x+=40)c.fillRect(x,0,1,540)
    for(let y=30;y<540;y+=40)c.fillRect(0,y,960,1)
  }
  t=Math.min(1,Math.max(0,t))
  if(/^0[1-6]$/.test(id))kinetic(c,id,t,label)
  else if(['07','08','09','outro'].includes(id))foley(c,id,t,label)
  else if(['grid','pick','fly','layer'].includes(id))mix(c,id,t,label)
  else if(['count','wipe','snap','index','rain','check'].includes(id))intro(c,id,t,label)
  else study(c,id,t,label)
  c.restore()
}
