import {useEffect,useRef,useState} from 'react'
import type {LibraryItem} from '@/pages/materialLibraryData'
import {ReferencePlayer,VideoEffectDetail} from './Detail'
import {codeOf,spec,options,type FxOptions} from './options'
import {draw} from './draw'
import {portable} from './portable'
import {mountEditor} from './editor'
import {videoEffectItems} from './catalog'
import './editor.css'

declare const __RFX_SCRIPT__:string, __RFX_STYLE__:string
export function FxThumb({id,reduced}:{id:string;reduced:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{
  const el=canvas.current!,c=el.getContext('2d')
  if(!c)return
  const code=codeOf(id),p=options(code)
  let anim=0,started=0
  const paint=(t:number)=>draw(c,code,t,el.width,el.height,p)
  const step=(ts:number)=>{paint(((ts-started)*.03/p.frames)%1);anim=requestAnimationFrame(step)}
  const enter=()=>{if(!reduced&&!anim){started=performance.now();anim=requestAnimationFrame(step)}}
  const leave=()=>{cancelAnimationFrame(anim);anim=0;paint(.66)}
  leave()
  const host=el.parentElement!
  host.addEventListener('pointerenter',enter);host.addEventListener('pointerleave',leave)
  return ()=>{cancelAnimationFrame(anim);host.removeEventListener('pointerenter',enter);host.removeEventListener('pointerleave',leave)}
 },[id,reduced])
 return <canvas ref={canvas} width="270" height="480" className="rfx-thumb" aria-label="可编辑工程预览"/>
}

export function FxStudio({item,shot,initial,apply}:{item:LibraryItem;shot:number;initial?:FxOptions;apply:(p:FxOptions)=>void}){
 const code=codeOf(item.id),{row}=spec(code)
 const ref=useRef<HTMLDivElement>(null)
 const [compare,setCompare]=useState(false)
 const send=useRef(apply);send.current=apply
 const current=useRef(initial)
 useEffect(()=>mountEditor(ref.current!,code,current.current||{},p=>portable(code,p,__RFX_SCRIPT__,__RFX_STYLE__),p=>send.current(p),shot),[code,shot])
 return <section className="rfx-work">

   <div className="button-row">
    <button className="button" type="button" aria-pressed={!compare} onClick={()=>setCompare(false)}>编辑工程</button>
    <button className="button" type="button" aria-pressed={compare} onClick={()=>{
      const play=ref.current?.querySelector<HTMLButtonElement>('[data-cmd=play]')
      if(play?.textContent==='暂停')play.click()
      setCompare(true)
    }}>原片对照</button>
    <a className="button" href="/library/director?view=desk">查看分镜</a>
   </div>
   <div ref={ref} hidden={compare}/>
   <div className="rf-notes">
    {compare&&<ReferencePlayer item={videoEffectItems.find(m=>m.id===row.id)!} reduced/>}
    <VideoEffectDetail id={row.id}/>
   </div>
 </section>
}
