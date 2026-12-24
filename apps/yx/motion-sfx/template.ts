// 下载的 HTML 内嵌渲染器和此条预览的音轨，离线打开即可改字、调速或按帧取图。
import {draw} from './draw'
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T
const canvas=el<HTMLCanvasElement>('frame')
const ctx=canvas.getContext('2d')!
const video=el<HTMLVideoElement>('track')
const title=el<HTMLInputElement>('label')
const seek=el<HTMLInputElement>('seek')
const speed=el<HTMLSelectElement>('speed')
const alpha=el<HTMLInputElement>('alpha')
const toggle=el<HTMLButtonElement>('play')
const {clip,motion,frames,poster}=canvas.dataset
const total=Number(frames)
let frame=Number(poster)
let request=0

function paint(index:number){
  frame=Math.max(0,Math.min(total-1,index))
  draw(ctx,clip!,frame/Number(motion),title.value.trim(),alpha.checked)
  seek.value=String(frame)
  el('time').textContent=(frame+1)+' / '+total
}
function tick(){
  const index=Math.floor(video.currentTime*30)
  if(index!==frame)paint(index)
  if(!video.paused)request=requestAnimationFrame(tick)
}
video.onplay=()=>{toggle.textContent='暂停'; cancelAnimationFrame(request); tick()}
video.onpause=()=>{toggle.textContent='播放';cancelAnimationFrame(request)}
toggle.onclick=()=>video.paused?video.play():video.pause()
seek.max=String(total-1)
seek.oninput=()=>{video.pause();video.currentTime=Number(seek.value)/30;paint(Number(seek.value))}
speed.onchange=()=>{video.playbackRate=Number(speed.value)}
title.oninput=alpha.onchange=()=>paint(frame)
el('png').onclick=()=>{
  const a=document.createElement('a')
  a.download=document.title+'-'+(frame+1)+'.png'
  a.href=canvas.toDataURL();a.click()
}
el('save').onclick=()=>{
  // 保存输入值时由 DOM 序列化，避免把任意文字拼进脚本。
  title.defaultValue=title.value
  alpha.defaultChecked=alpha.checked
  canvas.dataset.poster=String(frame)
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob(['<!doctype html>'+document.documentElement.outerHTML],{type:'text/html;charset=utf-8'}))
  a.href=url;a.download=document.title+'-自定义.html';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
paint(frame)
toggle.textContent='播放'
video.currentTime=frame/30
