import {useEffect, useId, useRef, useState} from 'react'
import {ChevronDown, Download, ExternalLink, Pause, Play, Star} from 'lucide-react'
import {soundGroups, soundDurations, type Sound} from './SoundCatalog'
import {soundsURL} from './catalog'
import {pairedIds} from './koubo/catalog'
import './SoundCards.css'

const wav = (sound:Sound)=>'/liuliang/sfx/'+encodeURIComponent(sound.id)+'.wav'
const time = (seconds:number)=>seconds.toFixed(3)+' 秒'
let active:HTMLAudioElement|null = null
export function stopSound(){
  const prev = active
  active = null
  if(prev){prev.pause();prev.currentTime=0}
}

export function SoundFilters({group,duration,onGroup,onDuration}:{
  group:string;duration:string;onGroup:(v:string)=>void;onDuration:(v:string)=>void
}){
  return <>
    <label className="lb-option">
      <select aria-label="音效分类" value={group} onChange={e=>onGroup(e.target.value)}>
        <option value="">全部分类 · {soundGroups.size}</option>
        {Array.from(soundGroups,([name,n])=><option key={name} value={name}>{name} · {n}</option>)}
      </select><ChevronDown size={14}/>
    </label>
    <label className="lb-option">
      <select aria-label="音效时长" value={duration} onChange={e=>onDuration(e.target.value)}>
        <option value="">音效时长</option>
        {soundDurations.map(d=><option key={d}>{d}</option>)}
      </select><ChevronDown size={14}/>
    </label>
  </>
}

function Listen({sound,onListen}:{sound:Sound;onListen?:()=>void}){
  const ref = useRef<HTMLAudioElement>(null)
  const progress = useRef<SVGRectElement>(null)
  const [playing,setPlaying] = useState(false)
  const [failed,setFailed] = useState(false)
  const clip = useId()
  // 一次只听一条。浏览、筛选和收藏均不主动加载 WAV。
  useEffect(()=>{
    const el=ref.current
    return ()=>{if(active===el)stopSound()}
  },[])
  useEffect(()=>{
    if(!playing)return
    let frame:number
    function tick(){
      const ratio=(ref.current?.currentTime||0)/sound.seconds
      progress.current?.setAttribute('width',String(256*Math.min(ratio,1)))
      frame=requestAnimationFrame(tick)
    }
    tick()
    return ()=>cancelAnimationFrame(frame)
  },[playing,sound.seconds])
  async function toggle(){
    const el=ref.current!
    if(active===el&&!el.paused){el.pause();return}
    if(active!==el)stopSound()
    active=el
    setFailed(false)
    try {
      await el.play()
      onListen?.()
    }catch(e){
      if(active===el&&(e as Error).name!=='AbortError')setFailed(true)
    }
  }
  const bars=sound.wave.map((v,i)=>{
    const a=1+Math.round(v*.26)
    return 'M'+(i*4+2)+' '+(32-a)+'v'+(2*a)
  }).join('')
  const marker=Math.min(254,Math.max(2,256*sound.sync/sound.seconds))
  return <>
    <button className="sound-listen" type="button" onClick={toggle} aria-label={(playing?'暂停':'试听')+sound.name}>
      <span>{playing?<Pause size={16} fill="currentColor"/>:<Play size={16} fill="currentColor"/>}</span>
      <svg className="sound-wave" viewBox="-3 0 262 64" preserveAspectRatio="none" aria-hidden="true">
        <defs><clipPath id={clip}><rect ref={progress} width="0" height="64"/></clipPath></defs>
        <g strokeLinecap="round" strokeWidth="2.4">
          <path d={bars} stroke="currentColor"/>
          <path d={bars} stroke="var(--ll-brand)" clipPath={'url(#'+clip+')'}/>
        </g>
        <path d={'M'+marker+' 0v64'} stroke="var(--ll-mark)" strokeWidth="1.5"/>
        <path d={'M'+marker+' 7l-5 -7h10z'} fill="var(--ll-mark)"/>
      </svg>
    </button>
    <audio ref={ref} preload="none" src={wav(sound)} onPlaying={()=>setPlaying(true)}
      onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);progress.current?.setAttribute('width','0')}}
      onSeeked={e=>{if(!e.currentTarget.currentTime)progress.current?.setAttribute('width','0')}}
      onError={()=>setFailed(true)}/>
    {failed&&<p className="sound-error" role="alert">试听失败，请重试或下载 WAV。</p>}
  </>
}

type SoundProps = {sound:Sound;favorite:boolean;onFavorite:()=>void}
function Favorite({sound,favorite,onFavorite}:SoundProps){
  return <button type="button" className="ll-star" title={favorite?'取消收藏':'收藏'}
    aria-label={(favorite?'取消收藏':'收藏')+sound.name} aria-pressed={favorite} onClick={onFavorite}>
    <Star size={17} fill={favorite?'currentColor':'none'}/>
  </button>
}
function DownloadSound({sound}:{sound:Sound}){
  return <a className="sound-download" download={sound.id+'.wav'} href={wav(sound)} aria-label={'下载 '+sound.name+' WAV'}>
    <Download size={15}/>下载 WAV
  </a>
}

export function SoundCard(props:SoundProps & {onOpen:()=>void;onListen:()=>void}){
  const {sound,onOpen,onListen}=props
  return <article className="library-card ll-card sound-card" data-sound-id={sound.id}>
    <div className="ll-copy">
      <div className="ll-card-meta"><span>音效 · {sound.group}</span><Favorite {...props}/></div>
      <h2><button type="button" onClick={onOpen} aria-label={'查看'+sound.name+'详情'}>{sound.name}</button></h2>
      {sound.sourceGroup==='local-sounds'&&<p>本地采集　{pairedIds.has(sound.id)&&<a className="kb-related" href={'/library/motion?q='+sound.id}>配套字效</a>}</p>}
      <Listen sound={sound} onListen={onListen}/>
      <div className="sound-facts"><span>{time(sound.seconds)}</span><span>卡点 {time(sound.sync)}</span></div>
      <div className="sound-actions">
        <button type="button" onClick={onOpen}>旁白避让 {sound.duck} dB</button>
        <DownloadSound sound={sound}/>
      </div>
    </div>
  </article>
}

export function SoundDetail(props:SoundProps){
  const {sound}=props
  const tags=sound.tags.split(/\s+/).filter(tag=>tag!==sound.group&&!sound.name.includes(tag))
  return <div className="sound-detail">
    <div className="sound-actions"><span>{sound.id}.wav</span><Favorite {...props}/></div>
    <Listen sound={sound}/>
    <dl>
      <div><dt>时长</dt><dd>{time(sound.seconds)}</dd></div>
      <div><dt>卡点</dt><dd>{time(sound.sync)}</dd></div>
      <div><dt>旁白避让</dt><dd>{sound.duck} dB</dd></div>
    </dl>
    <p>{sound.sync?'将音效起点放在画面动作前 '+time(sound.sync)+'，让波形上的橙线与动作对齐。':'将音效起点与画面动作对齐。'}
      与旁白重叠时，建议将音效降低 {Math.abs(sound.duck)} dB。</p>
    {sound.sourceGroup==='local-sounds'
      ? <p>来自《{sound.sourceTitle}》，原名「{sound.sourceName}」。这条音效不参与自动选声。可下载 WAV 手动使用。</p>
      : <p>导演台会按画面自动选声。要指定这一条，可将 <b>{sound.id}</b> 填进对应分镜的「声音」栏。</p>}
    {tags.length>0&&<p>适用动作与关键词　{tags.join(' · ')}</p>}
    <div className="sound-actions">
      {sound.sourceGroup==='local-sounds'
        ? <span>本地采集</span>
        : <a href={soundsURL} target="_blank" rel="noreferrer">Wyzowl SFX Kit <ExternalLink size={13}/></a>}
      <DownloadSound sound={sound}/>
    </div>
  </div>
}
