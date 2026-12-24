import {useEffect,useRef,useState} from 'react'
import {Download,Volume2} from 'lucide-react'
import {stopSound} from '../SoundCards'
import {clipPath,cueSounds,frameTime,kouboMap} from './catalog'
import {makePanel,makeTemplate} from './html'
import {mountEditor} from './editor'
import './editor.css'
import './detail.css'

declare const __KOUBO_TEMPLATE__:string
let playing:HTMLVideoElement|null=null
export function stopKoubo(){
  if(playing){
    const v=playing
    playing=null
    v.pause()
    if(v.hasAttribute('data-koubo'))v.load()
    else v.currentTime=0
  }
}
async function replay(v:HTMLVideoElement){
  stopSound()
  stopKoubo()
  playing=v;v.muted=false;v.currentTime=0
  try{
    await v.play()
  }catch(e){
    // 快速停止或切换时，浏览器会中止尚未开始的播放。
    if(playing!==v||(e instanceof DOMException&&e.name==='AbortError'))return
    playing=null
    throw e
  }
}
export function KouboPreview({id,open}:{id:string;open:()=>void}){
  const clip=kouboMap.get(id)!
  const video=useRef<HTMLVideoElement>(null)
  const [active,setActive]=useState(false)
  const [hover,setHover]=useState(false)
  useEffect(()=>{const v=video.current;return ()=>{if(playing===v)stopKoubo()}},[])
  const root=clipPath(clip.id)
  return <>
    <button className="ll-preview" aria-label={'查看'+clip.name+'详情'} onClick={open}
      onMouseEnter={()=>{if(!active&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)setHover(true)}}
      onMouseLeave={()=>setHover(false)}>
      <div className="library-motion-preview kb-photo">
        <video aria-label={clip.name+'预览'} className="library-art library-photo" data-koubo={id}
          ref={video} src={root+'preview.mp4'} poster={root+'poster.jpg'} playsInline preload="none"
          onPlaying={()=>setActive(true)} onPause={()=>setActive(false)} onEmptied={()=>setActive(false)} onEnded={()=>{if(playing===video.current)playing=null}}/>
        {hover&&!active&&<video className="library-art library-motion-hover" aria-hidden="true" poster={root+'poster.jpg'} src={root+'preview.mp4'} autoPlay muted playsInline loop/>}
      </div>
    </button>
    <button type="button" className="kb-listen" aria-label={(active?'停止':'带声播放')+clip.name} onClick={()=>{
      setHover(false)
      if(playing===video.current){stopKoubo();setActive(false)}
      else if(video.current){
        setActive(true)
        void replay(video.current).catch(()=>{setActive(false);open()})
      }
    }}><Volume2 size={14}/>{active?'停止':'带声播放'} · {(clip.frames/30).toFixed(1)}s</button>
  </>
}

function Editor({id,html,active}:{id:string;html:string;active:boolean}){
  const panel=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const element=panel.current!
    const clip=kouboMap.get(id)!
    // 在工作台中只使用同源媒体和打包的脚本与样式。离线 HTML 仅供下载。
    element.innerHTML=makePanel(clip,clipPath(clip.id)+'preview.mp4')
    const stop=mountEditor(element,clip.name,html)
    return ()=>{stop();element.replaceChildren()}
  },[html,id])
  useEffect(()=>{
    if(!active)panel.current?.querySelector('video')?.pause()
  },[active])
  return <div className="kb-editor" ref={panel} aria-label="换字与导出"/>
}
export function KouboDetail({id}:{id:string}){
  const clip=kouboMap.get(id)!
  const sound=cueSounds.get(String(clip.cues[0][0]))!
  const root=clipPath(clip.id)
  const video=useRef<HTMLVideoElement>(null)
  const [error,setError]=useState('')
  const [html,setHtml]=useState('')
  const [editing,setEditing]=useState(false)
  const [loading,setLoading]=useState(false)
  useEffect(()=>{const v=video.current;return ()=>{if(playing===v)stopKoubo()}},[])
  async function prepare(save:boolean){
    setLoading(true);setError('')
    try{
      let data=html
      if(!data){
        const r=await fetch(root+'preview.mp4')
        if(!r.ok)throw Error()
        const blob=await r.blob()
        const url=await new Promise<string>((ok,fail)=>{
          const reader=new FileReader()
          reader.onload=()=>ok(String(reader.result))
          reader.onerror=fail;reader.readAsDataURL(blob)
        })
        data=makeTemplate(clip,url,__KOUBO_TEMPLATE__)
        setHtml(data)
      }
      if(!save){
        video.current?.pause()
        setEditing(true)
        return
      }
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([data],{type:'text/html;charset=utf-8'}))
      a.download=clip.name+'-带声换字.html'
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)
    }catch{setError('读取模板失败，请重新加载。')}finally{setLoading(false)}
  }
  return <section className="kb-detail">
    <div className="sfx-actions">
      {!editing&&<button type="button" onClick={()=>video.current&&void replay(video.current).catch(()=>setError('请用播放器控制条开启声音。'))}><Volume2 size={15}/>带声重播</button>}
      <button type="button" aria-pressed={editing} disabled={loading} onClick={()=>editing?setEditing(false):void prepare(false)}>{editing?'返回原版':'换字与导出'}</button>
      <a href={root+'preview.mp4'} download={clip.name+'.mp4'}><Download size={15}/>下载原版 MP4</a>
      <button type="button" disabled={loading} onClick={()=>void prepare(true)}>下载原版 HTML 模板</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {html&&<div hidden={!editing}><Editor id={id} html={html} active={editing}/></div>}
    {!editing&&<div className="kb-pair">
      <video ref={video} aria-label={clip.name+'带声预览'} src={root+'preview.mp4'} poster={root+'poster.jpg'} controls playsInline preload="metadata"/>
      <section>
        <h3>{clip.action}</h3>
        <p>配套音效　<a download={sound.name+'.wav'} href={'/liuliang/sfx/'+sound.id+'.wav'}>{sound.name} ↓ WAV</a></p>
        <p>声音卡点　{clip.cues.map(c=>(Number(c[1])/30).toFixed(3)).join(' / ')} 秒</p>
        <p>取自《{clip.sourceTitle}》<br/>{frameTime(clip.start)} 至 {frameTime(clip.end)} · 30 帧/秒</p>
        <p>按原片动作重建，预览前留 3 帧。</p>
      </section>
    </div>}
  </section>
}
