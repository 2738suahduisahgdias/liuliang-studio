import {useRef} from 'react'
import type {LibraryItem} from '@/pages/materialLibraryData'
import {VideoEffectDetail as ExistingDetail} from '@/pages/VideoEffectDetail'
import {clock} from '@/pages/videoEffects'
import {referenceIndex,referenceSource as source} from './catalog'
import {frameAtlasReferenceIndex,frameAtlasSource} from './frameAtlas'
import './reference.css'

export function ReferencePlayer({item,reduced}:{item:LibraryItem;reduced:boolean}){
  const video=useRef<HTMLVideoElement>(null)
  const row=(referenceIndex.get(item.id)||frameAtlasReferenceIndex.get(item.id))!
  function seek(key:boolean){
    const el=video.current
    if(!el)return
    el.pause()
    el.currentTime=key?(row.keyFrame-row.startFrame+0.5)/source.fps:0
    if(!key)void el.play().catch(()=>{})
  }
  return <div className="fx-player">
    <video ref={video} aria-label={item.name+'动态预览'} className="library-art library-official-video"
      poster={item.preview?.posterUrl} src={item.preview?.previewUrl} autoPlay={!reduced} muted controls playsInline/>
    <div className="button-row">
      <button className="button" type="button" onClick={()=>seek(false)}>从头播放</button>
      <button className="button" type="button" onClick={()=>seek(true)}>定位关键帧</button>
    </div>
  </div>
}
export function VideoEffectDetail({id}:{id:string}){
  const row=referenceIndex.get(id)||frameAtlasReferenceIndex.get(id)
  if(!row)return <ExistingDetail id={id}/>
  const custom=!referenceIndex.has(id)
  const meta=custom?frameAtlasSource:source
  const {startFrame,endFrame,keyFrame,group,usage,steps,method}=row
  return <div className="library-official-details fx-reference">
    <section><h3>{group} · {((endFrame-startFrame)/meta.fps).toFixed(2)} 秒</h3><p>{usage}</p></section>
    <section><h3>{method}</h3>
      <ol>{steps.map(s=><li key={s}>{s}</li>)}</ol>
    </section>
    <section><h3>原片位置 · 分 / 秒 / 帧</h3>
      <p>{clock(startFrame)} — {clock(endFrame)}　关键帧 {clock(keyFrame)}　{meta.fps} 帧/秒</p>
      <p>抖音 · {meta.author}《{meta.title}》</p>
      <p>{id} · {meta.license}。{custom?'本地静音片段仅用于观察动作与节奏。':'工程独立绘制，渲染时不读取对照片段。'}</p>
    </section>
  </div>
}
