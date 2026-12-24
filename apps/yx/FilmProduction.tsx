import {Choices,DeskPanel} from './DeskControls'
import {useEffect,useRef,useState} from 'react'
import {Clapperboard, Copy, Download, Film, Play, ScanEye, Square, X} from 'lucide-react'
import {reelFor,checkReel} from './reelSkills'
import {copyStoryboard,handoff,type Project} from './directorPlan'
import {rainPreset} from './autoCast'
import {productionRoute} from './productionRoute'
import './filmProduction.css'

export type Job={
  id:string; title:string; state:'running'|'cancelled'|'done'|'error'; cancelling?:boolean; stage:string; percent:number
  customModel?:boolean; generator?:boolean; iteration?:number; corrections?:number; parts?:number; reviewNote?:string
  acceptedPreview?:number;hasProgram?:boolean;hasReviewLog?:boolean;previews?:number[]
  closedLoop?:boolean;round?:number;approved?:boolean;verdict?:string
  productionOnly?:boolean;draftFile?:string;canRecheck?:boolean;videoRead?:boolean;videoReadSources?:{shot:number;usable:boolean}[]
  videoReadResult?:{status:'passed'|'rejected';summary:string;round:number;windows:number;issues:{start:number;end:number;reason:string}[]}
  auditOptIn?:boolean;auditCalls?:number;auditSeconds?:number;auditTokens?:number
  budgetMode?:string;budgetSeconds?:number;maxCalls?:number;modelCalls?:number;modelTokens?:number;maxRounds?:number
  productionRoute?:string;footageShots?:number;reusedShots?:number;totalShots?:number;subtitleShots?:number;reusedMusic?:boolean;switches?:number
  oneClick?:'ai' |'research'|'local';researched?:boolean
  history?:{round:number;passed:boolean;issues:string[];fixes:string[];summary:string}[]
  sfx?:{count:number;note?:string;frames?:number}
  message:string; file:string; ready:boolean; reviewed:boolean; ratio:string
  seconds:number; fps:number; created:number; project?:boolean; poster?:boolean; skill?:string; hasLabel?:boolean; hasCutout?:boolean; productMode?:string
}
type Listing={csrf:string;jobs:Job[];videoReadVersion?:number}
class MissingFilm extends Error {}
const root='/liuliang/films'
const at=(j:Job)=>root+'/'+j.id+'/'
export const releaseReady=(j:Job)=>j.ready&&(j.closedLoop!==true||(j.state==='done'&&j.approved===true))&&
  (j.videoRead===true&&(j.state==='done'&&j.videoReadResult?.status==='passed'&&j.videoReadResult.round===(j.round??1)))
export function VideoReadOption({value,disabled,onChange,action,extra,setExtra}:{extra?:boolean;setExtra?:(v:boolean)=>void;value:boolean;disabled:boolean;onChange:(v:boolean)=>void;action:string}){
  return <><label style={{display:'flex',alignItems:'flex-start',gap:8,fontSize:13,lineHeight:1.6,maxWidth:'44rem',minWidth:0,marginBlock:8,overflowWrap:'anywhere',cursor:disabled?'default':'pointer'}}>
    <input type="checkbox" checked={value} disabled={disabled} autoComplete="off" onChange={e=>onChange(e.currentTarget.checked)}
      style={{appearance:'auto',flex:'0 0 16px',width:16,height:16,margin:'2px 0 0',padding:0}}/>
    <span>本次「{action}」启用 Video Read。将本次候选和选段、修订前后各版的视听代理、声音分轨和本片创作要求提交给视频理解服务，使用当前账户额度。{value?'':'未授权可保留分镜草稿，不能制片、返修或交付。'}</span>
  </label>
  {value&&setExtra&&<label style={{display:'flex',alignItems:'flex-start',gap:8,fontSize:13,lineHeight:1.6,maxWidth:'44rem',marginBlock:8}}>
    <input type="checkbox" checked={extra===true} disabled={disabled} autoComplete="off" onChange={e=>setExtra(e.currentTarget.checked)}
      style={{appearance:'auto',flex:'0 0 16px',width:16,height:16,margin:'2px 0 0',padding:0}}/>
    <span>仅本次一键三维广告另计视听审片额度，最多额外调用 48 次、累计 30 分钟，消耗当前账户额度。不勾选沿用原制作上限，额度不足时保留未审稿。</span>
  </label>}</>
}
function filmHeaders(csrf:string,enabled:boolean,version?:number,extra=false){
  if(enabled&&version!==2)throw Error('本机制片服务尚未加载 Video Read，本次未提交。')
  return {'Content-Type':'application/json','X-CSRF-Token':csrf,...(enabled?{'X-LL-Video-Read':'upload-six-v2'}:{}),...(enabled&&extra?{'X-LL-Review-Budget':'audit-48-30'}:{})}
}
const status=(j:Job)=>j.state==='running'?(j.cancelling?'停止中':'制作中'):
  ({done:j.skill==='liuliang-koubo-edit'?'剪辑单已生成':j.productionOnly?'制作草稿':releaseReady(j)?'已出片':'未审草稿',error:'未完成',cancelled:'已停止'})[j.state]
const query=()=>new URLSearchParams(location.search).get('film')||''
const message=(e:unknown)=>e instanceof Error?e.message:'连接本机服务失败，请稍后重试。'
async function request<T>(url:string,init?:RequestInit):Promise<T>{
  const res=await fetch(url,{...init,cache:'no-store',signal:AbortSignal.timeout(12000)})
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('制作服务尚未就绪，请刷新导演台。')
  const data=await res.json()
  if(res.status===404)throw new MissingFilm('未找到链接指定的版本，请从成片记录中选择。')
  if(!res.ok)throw Error(data.error||'未能连接制作服务。')
  return data
}
export async function submitFilmAction(job:Job,action:'recheck'|'cancel',videoRead=false,extra=false){
  if(!/^[a-f0-9]{24}$/.test(job.id))throw Error('请先选择有效的广告版本。')
  const {csrf,jobs,videoReadVersion}=await request<Listing>(root)
  if(action==='cancel'){
    const current=jobs.find(j=>j.id===job.id)
    if(!current)throw Error('未找到该版本，请刷新成片记录。')
    if(current.state!=='running'||current.cancelling)return current
  }
  return request<Job>(at(job)+action,{method:'POST',body:'{}',headers:filmHeaders(csrf,action==='recheck'&&videoRead,videoReadVersion,extra)})
}
const steps=[['direct','AI 导演'],['sound','配乐与拟音'],['render','画面合成'],['sfx','声画匹配'],['check','技术核验'],['review','刘量审片']]
const generatedSteps=[['direct','导演分镜'],['code','写代码与建模'],['preview','预演与审片'],['sound','配乐'],['render','动效渲染'],['sfx','音效匹配'],['autocheck','声画复审'],['check','技术核验'],['review','成片初检']]
const reviewSteps=[...generatedSteps.slice(0,-1),['review','技术初检'],['finalreview','成片审片']]
function ReviewRounds({job}:{job:Job}){
  const history=job.history??[]
  const headline=job.cancelling?'正在停止':job.state==='cancelled'?'已停止':
    releaseReady(job)?'自动审片通过':job.state!=='running'?(history.length?'未获通过':'成片审片未完成'):
      job.stage==='repair'?'正在自动返修':job.stage==='finalreview'?'正在审片':'等待成片审片'
  return <section className="ll-film-rounds" aria-label="成片审片与返修">
    <div className="ll-round-header">
      <strong role="status">成片第 {job.round||1} 轮 · {headline}</strong>
      {(job.hasReviewLog||history.length>0)&&<a href={at(job)+'自动复审.json'} target="_blank" rel="noreferrer">自动复审记录 ↗</a>}
    </div>
    {job.budgetMode&&<div aria-label="制作预算与镜头复用">
      <p>{job.budgetMode} · 制作上限 {(job.budgetSeconds||0)/60} 分钟 · 模型调用 {job.modelCalls}/{job.maxCalls} 次 · 成片复审最多 {job.maxRounds} 轮</p>
      {job.auditOptIn&&<p>单独授权的视听审片 · 已调用 {job.auditCalls||0}/48 次 · 已用 {job.auditSeconds||0}/1800 秒</p>}
      {job.productionRoute&&<p>{job.productionRoute} · 已选实拍 {job.footageShots} 镜 · 已触发换拍 {job.switches} 次</p>}
      {job.reusedShots!==undefined&&<p>最近一次合成复用底片 {job.reusedShots}/{job.totalShots} 镜 · 重合成字幕 {job.subtitleShots} 镜 · {job.reusedMusic?'沿用配乐':'新制配乐'}</p>}
    </div>}
    {job.verdict&&job.verdict!==history.at(-1)?.summary&&<p>{job.verdict}</p>}
    {!history.length&&job.state==='running'&&!job.cancelling&&<p>成片生成后自动审片。返修时复用未变的镜头，重新合成后复审全片。通过后开放成片。</p>}
    {history.map(item=>{
      const proof=at(job)+'proof-'+item.round+'.jpg'
      return <article key={item.round}>
        <a href={proof} target="_blank" rel="noreferrer"><img src={proof} loading="lazy" alt={'第 '+item.round+' 轮成片抽帧'}/>查看大图 ↗</a>
        <div>
          <strong data-passed={item.passed}>第 {item.round} 轮 · {item.passed?'通过':'未通过'}</strong>
          {item.summary&&<p>{item.summary}</p>}
          {!!item.issues?.length&&<div><b>发现问题</b><ul>{item.issues.map((issue,i)=><li key={i}>{issue}</li>)}</ul></div>}
          {!!item.fixes?.length&&<div><b>已修改</b><ul>{item.fixes.map((fix,i)=><li key={i}>{fix}</li>)}</ul></div>}
        </div>
      </article>
    })}
  </section>
}
export function FilmProgress({job}:{job:Job}){
  if(job.productionOnly)return <div className="ll-film-progress">
    <div role="status"><strong>{job.title}</strong>　{job.message}</div>
    <progress aria-label="制作进度" value={job.percent} max={100}/>
    {job.state==='done'&&job.draftFile&&<a href={at(job)+'draft.mp4'} target="_blank" rel="noreferrer">播放制作草稿 ↗</a>}
  </div>
  const generated=job.generator===true
  const ready=releaseReady(job)
  const flow=job.closedLoop?(job.stage==='repair'?[...reviewSteps,['repair','自动返修']]:reviewSteps):generated?generatedSteps:steps
  // 返修后可能再次预演，也可能首次预演即可采用。两者共用一个阶段。
  const current=generated&&job.stage==='revise'?'preview':job.stage
  const step=job.state==='done'&&(!job.closedLoop||ready)?flow.length:flow.findIndex(([id])=>current===id)
  const counts=generated&&[
    job.iteration?'预演到第 '+job.iteration+' 版':'',
    job.acceptedPreview?'采用第 '+job.acceptedPreview+' 版':'',
    job.parts?'同屏最多 '+job.parts+' 个几何体':'',
    job.corrections!=null?'代码与参数修改 '+job.corrections+' 处':''
  ].filter(Boolean).join(' · ')
  return <><div className="ll-film-progress">
    <div role="status"><strong>{job.title}</strong><span className={job.state==='error'?'dd-warn':''}>{job.message}</span>
      {(job.state==='running'||job.state==='cancelled')&&<b>{job.percent}%</b>}</div>
    <progress aria-label="制作进度" value={job.percent} max={100}/>
    {job.skill!=='liuliang-koubo-edit'&&job.videoRead!==undefined&&<section aria-label="Video Read 声画复核">
      {!job.videoRead?<small>本次未核验画面与音轨，不能交付。</small>:<>
        {!!job.videoReadSources?.length&&<p>Video Read 已检查 {job.videoReadSources.length} 段候选素材。</p>}
        {job.videoReadResult?<><p>Video Read 第 {job.videoReadResult.round} 轮 · {job.videoReadResult.status==='passed'?'通过':'未通过'} · {job.videoReadResult.windows} 个时间段</p>
          <small>{job.videoReadResult.summary}</small>
          {job.videoReadResult.issues.map((x,i)=><p key={i}>{x.start}–{x.end} 秒　{x.reason}</p>)}
        </>:<small>Video Read {job.state==='running'?'已启用，等待成片声画复核。':'未完成成片声画复核。'}</small>}
      </>}
    </section>}
    {job.skill!=='liuliang-koubo-edit'&&<ol>{flow.map(([id,name],i)=>{
      const label=generated?(id==='preview'&&job.stage==='revise'?'审片返修':name):
        job.skill==='liuliang-product-ad'&&id==='render'?(job.hasCutout?'实物图合成':'三维渲染'):job.project&&!job.skill&&id==='direct'?'分镜选材':name
      return <li key={id} aria-current={i===step?'step':undefined} data-stage={i<step?'past':i===step?'here':''}>{label}</li>
    })}</ol>}
    {generated&&(counts||job.reviewNote||ready||job.hasProgram||job.hasReviewLog&&!job.closedLoop)&&<div className="ll-film-revision">
      {counts&&<strong>{counts}</strong>}
      {(ready||job.hasProgram)&&<a href={at(job)+'program.json'} target="_blank" rel="noreferrer">建模与动效代码 ↗</a>}
      {!job.closedLoop&&(ready||job.hasReviewLog)&&<a href={at(job)+'自动复审.json'} target="_blank" rel="noreferrer">自动复审记录 ↗</a>}
      {job.reviewNote&&<span>{job.closedLoop?'预演审片':'自动审片'}　{job.reviewNote}</span>}
    </div>}
  </div>{job.closedLoop&&<ReviewRounds job={job}/>}</>
}
type SoundEvent={id:string;name:string;shot:number;time:number;frame:number;track:string;reason:string;gainDb:number;duckDb:number}
function JobSounds({job}:{job:Job}){
  const [events,setEvents]=useState<SoundEvent[]>()
  const [error,fail]=useState('')
  const [open,show]=useState(false)
  const player=useRef<HTMLVideoElement>(null)
  useEffect(()=>{
    if(!open||events)return
    let cancelled=false
    fail('')
    request<{sfx:{events:SoundEvent[]}}>(at(job)+'声音记录.json')
      .then(r=>{if(!cancelled)setEvents(r.sfx.events)})
      .catch(e=>{if(!cancelled)fail(message(e))})
    return ()=>{cancelled=true}
  },[open,job.id,events])
  if(!job.sfx?.count)return <small>{job.sfx?.note}</small>
  function jump(time:number){
    const video=player.current
    if(!video)return
    video.currentTime=Math.max(0,time-.5)
    void video.play().catch(()=>fail('请点播放器继续试听。'))
  }
  return <DeskPanel className="ll-sfx-log" onVisible={show} label="自动音效" title={<> 自动音效 · {job.sfx.count} 个落点　{job.sfx.frames} 帧已分析</>}>
    {open&&<div className="ll-sfx-review">
      <video aria-label="成片声画回放" ref={player} controls playsInline preload="metadata" src={at(job)+job.file}/>
      <div>
        {error?<small role="alert">{error}</small>:!events?<small>正在读取声音记录…</small>:<small>点选落点，从前半秒开始回放</small>}
        {events?.map(e=><div className="ll-sfx-row" key={e.frame+'-'+e.id}>
          <button type="button" className="dd-text ll-sfx-jump" onClick={()=>jump(e.time)}>
            <strong>第 {e.shot} 镜 · {e.time.toFixed(2)} 秒　{e.name}</strong>
            <small>{e.track} · 第 {e.frame} 帧 · {e.gainDb} dB{e.duckDb?'（含人声避让 '+e.duckDb+' dB）':''}</small>
            <small>{e.reason}</small>
          </button>
          <a className="dd-text" href={'/liuliang/sfx/'+encodeURIComponent(e.id)+'.wav'} download={e.id+'.wav'} aria-label={'下载 '+e.name+' 原声'}>WAV</a>
        </div>)}
      </div>
    </div>}
  </DeskPanel>
}
function readLabel(file:File):Promise<string>{
  return new Promise((resolve,reject)=>{
    const r=new FileReader()
    r.onload=()=>resolve(String(r.result).split(',')[1])
    r.onerror=()=>reject(Error('无法读取正标文件。'))
    r.readAsDataURL(file)
  })
}
export type ProductionIntent=({oneClick:'ai'|'local'}|{oneClick:'research';researchId:string})&{videoRead?:boolean;extraReview?:boolean}
type FilmProps={
  p:Project;incoming?:File;onRemove?:()=>void;onCopy:(copy:Project)=>void;planning?:boolean
  autoStart?:ProductionIntent&{projectId:string};onLaunched?:()=>void;onBusy?:(busy:boolean)=>void
}
export function FilmProduction({p,onCopy,planning,incoming,onRemove,autoStart,onLaunched,onBusy}:FilmProps){
  const [jobs,setJobs]=useState<Job[]>([])
  const [id,select]=useState(query)
  const [opened,show]=useState(()=>!!query()||new URLSearchParams(location.search).get('records')==='1')
  const [error,fail]=useState('')
  const [disconnected,offline]=useState(false)
  const [sourceRead,setSourceRead]=useState(false)
  const [sending,send]=useState(false)
  const [autoSfx,setAutoSfx]=useState(true)
  const [copying,setCopying]=useState(false)
  const [confirmId,setConfirmId]=useState('')
  const [reload,refresh]=useState(0)
  const posting=useRef(false)
  const panel=useRef<HTMLElement>(null)
  const launched=useRef('')
  const active=jobs.find(j=>j.state==='running')
  const occupied=sending||copying||!!active
  useEffect(()=>{onBusy?.(occupied)},[occupied,onBusy])
  useEffect(()=>()=>onBusy?.(false),[onBusy])
  const job=jobs.find(j=>j.id===id)??active??jobs[0]
  const ready=job&&releaseReady(job)
  const confirming=opened&&job?.state==='running'&&job.id===confirmId&&!job.cancelling
  const talk=p.genre==='talk'
  const effects=p.scenes.flatMap((s,i)=>s.refs.filter(r=>r.fx).map(r=>'第 '+(i+1)+' 镜 '+r.title+(r.fx?.transparent?'（透明叠加）':'（全屏）')))
  const ad=p.genre==='brand'
  const [label,pick]=useState<{id:string;file:File;kind:'label'|'cutout'}>()
  const art=ad?(incoming??(label?.id===p.id?label.file:undefined)):undefined
  const cutout=!!art&&(!!incoming||label?.kind==='cutout')
  const mode=ad?p.productProfile?.mode:undefined
  const generated=ad&&!art&&p.productProfile?.generator==='scene-v1'
  const need=mode==='custom'&&!!p.productProfile?.revision?'该动作需实拍或专门模型。已保留分镜，可导出执行单。':mode==='cutout'&&!cutout?'分镜已保留。请先上传商品本体透明 PNG。':''
  useEffect(()=>{pick(undefined)},[p.id,p.genre,p.subject])
  function uploader(kind:'cutout'|'label'){
    return <label className="dd-text">{kind==='cutout'?'上传商品透明 PNG':'上传包装正标'}<input type="file" disabled={sending}
      accept={kind==='cutout'?'image/png':'image/png,image/jpeg,image/webp'} onChange={e=>{
        const file=e.currentTarget.files?.[0]
        e.currentTarget.value=''
        if(!file)return
        if(file.size>4194304){fail('请选择 4 MB 以内的图片。');return}
        fail('');pick({id:p.id,file,kind})
      }}/></label>
  }
  const limit=p.scenes.length>12||p.seconds>120
  const rain=rainPreset(p)
  useEffect(()=>{
    let cancelled=false
    let timer:number|undefined
    async function poll(){
      try {
        const {jobs:all}=await request<Listing>(root)
        if(/^[a-f0-9]{24}$/.test(id)&&!all.some(j=>j.id===id)){
          try{all.push(await request<Job>(root+'/'+id))}
          catch(e){
            if(!(e instanceof MissingFilm))throw e
            if(!cancelled&&!posting.current){select('');fail(e.message)}
          }
        }
        if(cancelled||posting.current)return
        offline(false)
        setJobs(all)
        if(all.some(j=>j.state==='running'))timer=window.setTimeout(poll,1600)
      }catch(e){
        if(!cancelled){offline(true);timer=window.setTimeout(poll,6000)}
      }
    }
    void poll()
    return ()=>{cancelled=true;window.clearTimeout(timer)}
  },[id,reload])
  async function copy(){
    if(copying||sending||!ready||job.project!==true||!/^[a-f0-9]{24}$/.test(job.id))return
    setCopying(true);fail('')
    try{
      const saved=await request<Project>(at(job)+'project.json')
      onCopy(copyStoryboard(saved,job.id))
      show(false)
    }catch(e){fail(message(e))}
    finally{setCopying(false)}
  }
  async function start(intent?:ProductionIntent){
    const concept=intent&&!art&&(ad||p.genre==='product')
    if(posting.current||copying||active||limit||(!concept&&need)){
      if(intent)fail(limit?'分镜已保存。制作最多支持 120 秒、12 镜。':(!concept&&need)||'分镜已保存。当前制作任务尚未结束，本次未提交。')
      return
    }
    posting.current=true;send(true);fail('')
    try{
      const attachment=art?{[cutout?'cutoutData':'labelData']:await readLabel(art)}:{}
      checkReel(p)
      const brief=handoff(p)
      const enabled=!talk&&(intent?intent.videoRead===true:sourceRead)
      setSourceRead(false)
      const route=intent?.oneClick==="research"?{oneClick:intent.oneClick,researchId:intent.researchId}:intent?{oneClick:intent.oneClick}:{}
      const body=JSON.stringify({...brief,direction:{...brief.direction,autoSfx:!talk&&!rain&&autoSfx,...route},...attachment})
      const {csrf,jobs:latest,videoReadVersion}=await request<Listing>(root)
      if(!csrf)throw Error('本机制作服务未连接，请刷新后重试。')
      if(latest.some(j=>j.state==='running')){
        setJobs(latest)
        throw Error('当前已有制作任务。分镜已保留，本次未提交。')
      }
      const next=await request<Job>(root,{method:'POST',body,headers:filmHeaders(csrf,enabled,videoReadVersion)})
      setJobs(old=>[next,...old.filter(j=>j.id!==next.id)])
      select(next.id);show(true)
      const url=new URL(window.location.href)
      url.searchParams.set('film',next.id)
      window.history.replaceState(window.history.state,'',url)
    }catch(e){fail(message(e))}
    finally{posting.current=false;send(false);refresh(v=>v+1)}
  }
  useEffect(()=>{
    if(!autoStart||autoStart.projectId!==p.id||launched.current===p.id)return
    launched.current=p.id
    onLaunched?.()
    void start(autoStart)
    panel.current?.scrollIntoView?.({block:'start'})
  },[autoStart,p.id])
  async function stop(){
    if(posting.current||!confirming||!/^[a-f0-9]{24}$/.test(job.id))return
    posting.current=true;send(true);setConfirmId('');fail('')
    try{
      const next=await submitFilmAction(job,'cancel')
      setJobs(old=>old.map(j=>j.id===next.id?next:j))
    }catch(e){fail(message(e))}
    finally{posting.current=false;send(false);refresh(v=>v+1)}
  }
  return <section className="ll-film" aria-label="AI 成片制作" ref={panel} style={{scrollMarginTop:110}}>
    <div className="dd-line" hidden={opened&&!!job}>
      <div className="ll-film-note"><a className="dd-text" href={'http://127.0.0.1:18746/?skill='+(talk?'liuliang-koubo-edit':ad?'liuliang-product-ad':'liuliang-film')} target="_blank" rel="noreferrer">{talk?'选入口播实录并剪辑':'选入原片与音轨 · 制作监督台'} ↗</a><Clapperboard size={20}/><div>
        <strong>{productionRoute(p.genre).name} · {talk?'实录准备':generated?'生成式三维广告':ad?(cutout?'实物图合成':'按产品形态制作'):rain?'雨夜月台':'原创插画动画'}</strong>
        <DeskPanel className="ll-production-options" label="制作设置" title={<> 制作设置{talk?' · 仅生成剪辑单':rain?'':autoSfx?' · 自动音效':' · 音效关闭'}{art?' · 已附图':''}</>}>
        {effects.length>0&&<small>{talk?'随剪辑单保存特效参数，点击本镜工程可单独渲染。':'以下特效按分镜时长绘制，可点击本镜工程修改。'}{effects.join('、')}</small>}
        {p.reelSkill&&<small>场景模板 · {reelFor(p.reelSkill)?.name} · 已按本片分镜编排</small>}
        <small>{limit?'最多支持 120 秒、12 镜。可缩短方案或导出执行单。':talk?'使用当前 Codex 账号生成剪辑准备单，实际剪辑需要实录素材。':generated?'使用当前 Codex 账号按分镜编写建模与动效代码，审看预演图与成片抽帧。本机渲染、混音和测量，发现问题会返修、重渲染并复审。':'使用当前 Codex 账号处理分镜文字。本机合成画面与声音，自动初检。'}</small>
        {!talk&&!rain&&<div className="ll-sfx-option">
          <label><input type="checkbox" checked={autoSfx} disabled={sending} onChange={e=>setAutoSfx(e.target.checked)}/>按画面自动匹配并叠加音效</label>
          <a className="dd-text" href="/library/all?type=sounds" target="_blank" rel="noreferrer">浏览音效 ↗</a>
        </div>}
        {ad&&<div className="ll-label">
          {mode!=='custom'&&mode!=='assembly'&&(art?<button type="button" className="dd-text" disabled={sending} onClick={()=>{pick(undefined);onRemove?.()}}>移除图片 · {art.name}</button>:
            <>{uploader('cutout')}{mode!=='cutout'&&uploader('label')}</>)}
          <small role={need?'status':undefined}>{need?'手动制作要求　'+need+'功能与动作需实拍验证。':mode==='assembly'?'按分镜生成三维部件与运动，仅供概念评审。':mode==='custom'?'制作时将按当前技能重新判断能否建模。':art?(cutout?'按透明轮廓合成正面。分镜只发送轮廓数据和文字。':'本机贴标，适用于规则盒或宽盖玻璃罐。'):'4 MB 以内。无图时仅可制作适合现有模型的概念样片。'}</small>
        </div>}
        {p.copiedFromFilm&&<small className="ll-copy-note">已复制分镜和选材。{ad?'如需原包装请重新上传正标。':'制作将另存新版本。'}</small>}
        </DeskPanel>
        {(need||limit)&&<small className="dd-warn">{need||"请将方案调整至 120 秒、12 镜以内。"}</small>}
      </div></div>
      <div className="dd-actions">
        {jobs.length>0&&<button className="dd-btn" aria-pressed={opened} onClick={()=>{setConfirmId('');if(!opened)refresh(v=>v+1);show(!opened)}}>
          <Film size={15}/>{'成片记录 · '+jobs.length}</button>}
        {!talk&&!active&&<label><input type="checkbox" checked={sourceRead} onChange={e=>setSourceRead(e.target.checked)}/> 本次用 Video Read 联网读取候选片段和原声，用于选片与声画设计（上传片段，使用账户额度）</label>}
        {active?<button className="dd-btn hot" onClick={()=>{show(true);select(active.id)}}>{status(active)} · {active.percent}%</button>
          :<button className="dd-btn hot" disabled={planning||sending||copying||limit||!!need} onClick={()=>void start()}><Play size={15}/>{sending?'正在提交…':talk?'制作成片（仅口播剪辑单）':'制作成片'}</button>}
        {active&&!active.cancelling&&!confirming&&(!opened||job.id===active.id)&&
          <button type="button" className="dd-btn ll-stop" disabled={sending}
            onClick={()=>{show(true);select(active.id);setConfirmId(active.id)}}>
            <Square size={14} fill="currentColor"/>{sending?'正在请求停止…':'停止制作'}
          </button>}
      </div>
    </div>
    {(error||disconnected)&&<div role="alert" className="dd-warn">{error||'暂时无法刷新进度，将自动重连。若本机会话已失效，请刷新导演台。'} <button className="dd-text" onClick={()=>{fail('');refresh(v=>v+1)}}>重新连接</button></div>}
    {opened&&job&&<section className="ds-history" aria-label="成片记录">
      <header><strong>成片记录</strong><button type="button" aria-label="返回制作设置" onClick={()=>{show(false);setConfirmId('')}}><X size={18}/></button></header>
      <div className="ll-film-list ds-body">
      {error&&<p role="alert">{error}</p>}
      {active&&!confirming&&!active.cancelling&&<button type="button" className="dd-btn" disabled={sending} onClick={()=>{select(active.id);setConfirmId(active.id)}}>停止制作</button>}
      <div className="dd-line">
        <Choices aria-label="本机成片记录" disabled={copying} value={job.id} onPick={next=>{setConfirmId('');select(next)}}>
          {jobs.map(j=><option key={j.id} value={j.id}>{j.title} · {new Date(j.created*1000).toLocaleString('zh-CN')} · {status(j)}</option>)}
        </Choices>
        <small>{job.ratio}　{job.seconds} 秒　{job.fps} fps
          {ready&&<a className="dd-text" href={at(job)+job.file} target="_blank" rel="noreferrer">　{job.generator===true||job.customModel?'播放成片':'查看任务'}</a>}</small>
      </div>
      <FilmProgress job={job}/>
      {job.generator&&!!job.previews?.length&&<DeskPanel className="ll-sfx-log" key={'preview-'+job.id} label="预演图" title={<> 查看预演图 · {job.previews.length} 版</>}>
        <div className="ll-events">{job.previews.map(n=>
          <a key={n} className="dd-text" href={at(job)+'preview-'+n+'.jpg'} target="_blank" rel="noreferrer">
            第 {n} 版{job.acceptedPreview===n?' · 已采用':''} ↗
          </a>)}</div>
      </DeskPanel>}
      {ready&&job.sfx&&<JobSounds job={job} key={job.id}/>}
      {!job.productionOnly&&(job.generator===true||job.skill==='liuliang-product-ad'||(!job.skill&&job.project))&&<a className="dd-text" target="_blank" rel="noreferrer" href={'/library/director?view=workflow&film='+job.id}>查看本版广告技能流程 ↗</a>}
      {job.skill==='liuliang-product-ad'&&<small className="ll-ref-note">刘量产品广告 · {job.generator===true?'按产品编程建模与设计动效':job.customModel?'专门建模与原创配乐':job.productMode==='assembly'?'多部件三维概念模型':job.hasCutout?'本机商品图正面合成':job.hasLabel?'上传正标 · 程序化三维包装':'自动设计概念包装 · 程序化三维画面'}，用于内部预览</small>}
      {job.project&&!job.skill&&<small className="ll-ref-note">本版使用商品公开图和定制合成镜头，用于内部预览。</small>}
      {confirming&&<div className="dd-line ll-stop-confirm">
        <p role="alert">停止制作《{job.title}》？本版进度和制作记录会保留。</p>
        <div className="dd-actions">
          <button type="button" className="dd-btn" onClick={()=>setConfirmId('')}>继续制作</button>
          <button type="button" className="dd-btn ll-stop" disabled={sending} onClick={stop}>确认停止</button>
        </div>
      </div>}

      {ready&&job.project===true&&<div className="ll-film-copy">
        <button type="button" className="dd-btn" disabled={sending||copying} onClick={copy}>
          <Copy size={15}/>{copying?'正在复制…':'复制分镜到导演台'}
        </button>
        <small>保留逐镜选材，另存为新方案。重新制作使用当前片型的技能，原版成片不变。</small>
      </div>}
      <div className="dd-actions">
        {ready&&<a className="dd-btn hot" download={job.file} href={at(job)+job.file}><Download size={15}/>下载 MP4</a>}
        {job.state==='done'&&job.skill==='liuliang-koubo-edit'&&<a className="dd-btn hot" download="口播剪辑单.json" href={at(job)+'口播剪辑单.json'}>下载口播剪辑单</a>}
        {ready&&job.state==='done'&&<a className="dd-btn" target="_blank" rel="noreferrer" href={at(job)+'qc/'+(job.reviewed?'复核单':'审片单')+'.html'}><ScanEye size={15}/>{job.reviewed?'复核单':'自动初检单'}</a>}
        {ready&&<a className="dd-btn" target="_blank" rel="noreferrer" href={at(job)+'制作记录.json'}>{job.project?'制作与用材记录':'AI 调度记录'}</a>}
        <a className="dd-text" download={job.title+'-执行单.json'} href={at(job)+'brief.json'}>本版执行单</a>
        {job.state==='running'&&!job.cancelling&&!sending&&!confirming&&<small>可关闭页面，制作在本机继续。</small>}
        {job.state==='cancelled'&&<small>本版已停止，可重新制作。</small>}
      </div>
    </div></section>}
  </section>
}
