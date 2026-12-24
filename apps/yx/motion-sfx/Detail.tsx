import {useRef,useState} from 'react'
import {Download, Volume2} from 'lucide-react'
import type {LibraryItem} from '@/pages/materialLibraryData'
import {clipMap, clock, cueDetails, pack, soundsURL} from './catalog'
import './detail.css'

// 构建时只嵌入离线绘制代码。配音随用户点击从当前本机预览读取。
declare const __SFX_TEMPLATE__:string
async function saveTemplate(item:LibraryItem){
  const clip=clipMap.get(item.id)!
  const response=await fetch(item.preview!.previewUrl!)
  if(!response.ok)throw Error('读取失败')
  const media=await response.blob()
  const url=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(media)
  })
  const noText=['01','02','05','09'].includes(clip.id)
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${item.name}</title><style>
*{box-sizing:border-box}body{max-width:1050px;margin:auto;padding:2.5vw;background:#14141c;color:#fff9e8;font:16px system-ui}
canvas{width:100%;background:repeating-conic-gradient(#282735 0 25%,#333240 0 50%) 0 /24px 24px;border-radius:12px}
div{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:16px}
button,input,select{color:inherit;background:#282735;border:1px solid #555361;font:inherit;border-radius:8px;padding:8px 12px;min-width:0}
button{cursor:pointer}#play{background:#ffd350;color:#16151e;border:0}#label,#seek{flex:1;min-width:110px;accent-color:#ffd350}
small{display:block;margin-top:20px;color:#c0bcd2}a{color:#c9b9ff}
</style><h2>${item.name}</h2>
<canvas id="frame" width="1920" height="1080" data-clip="${clip.id}" data-motion="${clip.motion}" data-frames="${clip.frames}" data-poster="${clip.poster}"></canvas>
<video id="track" hidden loop playsinline preload="auto" src="${url}"></video>
<div><button id="play">播放</button><input aria-label="帧位置" id="seek" type="range" min="0"><span id="time"></span>
<select aria-label="速度" id="speed"><option value="1">1×</option><option value=".5">0.5×</option><option value="1.5">1.5×</option></select></div>
<div><input ${noText?'hidden':''} aria-label="替换文字" id="label" placeholder="${clip.label||'替换标题'}" maxlength="42">
<label><input id="alpha" type="checkbox">透明背景</label><button id="png">保存当前帧 PNG</button><button id="save">另存模板</button></div>
<small>${clip.label.includes('|')?'多段文字用 | 分隔。 ':''}刘量 Studio · 30 fps · <a href="${item.sourceUrl}">动作参考</a> · 音效由 <a href="${soundsURL}">Wyzowl SFX Kit</a> 提供</small>
<script>${__SFX_TEMPLATE__}</script></html>`
  const link=document.createElement('a')
  const file=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
  link.download=item.name+'.html';link.href=file;link.click()
  setTimeout(()=>URL.revokeObjectURL(file),10000)
}

export function SfxPlayer({item,reduced}:{item:LibraryItem;reduced:boolean}){
  const player=useRef<HTMLVideoElement>(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function listen(){
    const v=player.current
    if(!v)return
    try{
      setError('');v.loop=false;v.muted=false;v.currentTime=0
      await v.play()
    }catch{setError('请使用播放器控制条开启声音。')}
  }
  async function download(){
    setBusy(true);setError('')
    try{await saveTemplate(item)}catch{setError('模板未能保存，请重试或直接下载 MP4。')}
    finally{setBusy(false)}
  }
  return <>
    <video ref={player} className="library-art library-official-video" src={item.preview!.previewUrl}
      poster={item.preview!.posterUrl} aria-label={item.name+'动态预览'} controls autoPlay={!reduced} loop muted playsInline
      onError={()=>setError('此浏览器未能播放预览，请下载 MP4 查看。')}/>
    <div className="sfx-actions">
      <button type="button" onClick={listen}><Volume2 size={15}/>带声重播</button>
      <a download={item.name+'.mp4'} href={item.preview!.previewUrl}><Download size={15}/>下载 MP4</a>
      <button type="button" onClick={download} disabled={busy}>{busy?'正在打包…':'下载 HTML 模板'}</button>
    </div>
    {error&&<p role="alert">{error}</p>}
  </>
}

export function SfxDetails({item}:{item:LibraryItem}){
  const clip=clipMap.get(item.id)!
  const cues=cueDetails(clip)
  const numbered=/^0\d$/.test(clip.id)
  return <div className="library-official-details sfx-detail">
    <section><h3>{pack}{numbered?' · '+clip.id+' / 09':''}</h3>
      <p>{item.fields.composition}。</p>
      <p>适合{item.fields.usage}。下载 HTML 模板后可离线{clip.label||clip.id==='grid'?'换字、':''}调速或导出透明背景单帧。</p>
    </section>
    <section><h3>声画同步 · {Number((clip.frames/30).toFixed(2))} 秒</h3>
      {[...new Set(cues.map(c=>c.id))].map(id=>{
        const hits=cues.filter(c=>c.id===id)
        return <div className="sfx-cue" key={id}>
          <a href={soundsURL+'/blob/main/'+hits[0].path} rel="noreferrer" target="_blank">{id}.wav</a>
          <span>{hits.map(c=>(c.frame/30).toFixed(3)).join(' / ')} 秒</span>
        </div>
      })}
      <p>时间从预览首帧算起。{numbered?'音效与原片标注同名。':''}音效来自 <a href={soundsURL} target="_blank" rel="noreferrer">Wyzowl SFX Kit</a>（CC0）。</p>
    </section>
    <section><h3>原片位置 · 30 帧 / 秒</h3><p>{item.source} 至 {clock(clip.end)}<br/>本地重制，未使用原片画面或旁白。</p></section>
  </div>
}
