import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Clapperboard,Copy,Film,Pause,Play,RotateCcw,X} from 'lucide-react'
import {clock,copyStoryboard,makeShots,pad,presetFor,type Project,type handoff} from './directorPlan'
import {reviewText} from './Workflow'
import type {Job} from './FilmProduction'
import {reelRules} from './reelSkills'
import './studioReel.css'

// 展示清单和制作历史互相独立。只用已挑选的完整作品，禁止从最近任务补位。
// 来源与版本说明见「样片/来源.md」。
type Reel={sample:string;genre:string;title:string;source:string;duration:number;src:string;poster:string;moments:[number,string][]}
const id='393416e4f59b7ea5ebcc57ed'
const path='/liuliang/films/'+id+'/'
const scanId='fd42ad307e852e0726dc0c5dd646b2a1cf0d015111a4c10f5041765ba5a40821'
function files(key:string){
  const base='/library/engineering/motiongit/studioreel__'+key+'01/'
  return {src:base+'preview.mp4',poster:base+'poster.jpg'}
}
const ad:Reel={sample:'xichun-393416e4f59b7ea5ebcc57ed',genre:'brand',title:'喜纯玉灵膏 · 一盏喜悦',source:'定制广告 · AI 创意样片',duration:24,
  src:path+'喜纯玉灵膏-一盏喜悦.mp4',poster:path+'poster.jpg',
  moments:[[0,'红罐亮相'],[3.75,'原料微距'],[14.875,'冲饮特写'],[20,'品牌落版']]}
const library:Reel[]=[
  {sample:'jx01',genre:'product',title:'镜寻 · 选出五秒好镜头',source:'刘量产品实录 · 无声',duration:559/24,...files('jx'),
    moments:[[0,'浏览片库'],[5.21,'筛选标签'],[13.48,'预览选段'],[19.82,'加入项目']]},
  {sample:'bianjing01',genre:'story',title:'喵游汴京',source:'城市故事动画',duration:40,...files('bianjing'),
    moments:[[0,'开场'],[2.8,'白猫挥手'],[6,'汴河虹桥'],[36,'举杯收尾']]},
  {sample:'okinawa01',genre:'travel',title:'冲绳那霸海食之旅',source:'旅行纪实 · 实拍',duration:784.5,...files('okinawa'),
    moments:[[0,'开场'],[3484/30,'乘船出海'],[5707/30,'珊瑚与潜伴'],[688.5,'旅行攻略']]},
  {sample:'talk01',genre:'talk',title:'用法拉利拉大粪',source:'真人口播 · 竖屏',duration:8782/30,...files('talk'),
    moments:[[0,'开场'],[27.5,'跑车与拖斗'],[145.1,'重音与图标'],[222.5,'四步工作流']]}
]
async function verifyAd(signal:AbortSignal){
  async function get(name:string){
    const response=await fetch(name?path+name:path.slice(0,-1),{signal,cache:'no-store'})
    if(!response.ok)throw Error()
    return response
  }
  const [job,scan,test,report]=await Promise.all([
    get('').then(r=>r.json() as Promise<Job>),get('qc/初检.json').then(r=>r.json()),
    get('技术核验.json').then(r=>r.json()),get('qc/复核单.html').then(r=>r.text())
  ])
  return job.id===id&&job.state==='done'&&job.ready&&job.reviewed&&job.project&&job.poster&&
    job.seconds===ad.duration&&job.fps===24&&path+job.file===ad.src&&scan.scan_id===scanId&&
    test.decode_ok===true&&test.frames===576&&test.issues?.length===0&&!!reviewText(report,scanId)
}

type Layout={onCopy:(v:Project)=>void}
type BreakdownProps=Layout&{
  film:Reel;time:number;running:boolean;error:boolean;play:(v:number)=>void;pause:()=>void;close:()=>void
}
function Breakdown({film,time,running,error,play,pause,close,onCopy}:BreakdownProps){
  const rule=reelRules[film.genre]
  const [overview,showOverview]=useState(false)
  const list=useRef<HTMLDivElement>(null)
  const index=rule.beats.reduce((last,b,i)=>time>=b.at?i:last,0)
  const beat=rule.beats[index]
  const end=rule.beats[index+1]?.at??rule.seconds
  const stamp=(v:number)=>film.duration<60?v.toFixed(2)+'s':clock(v)
  useEffect(()=>{
    const box=list.current
    const item=box?.querySelector<HTMLElement>('[aria-current="true"]')
    if(!box||!item)return
    const top=item.offsetTop,bottom=top+item.offsetHeight
    if(top<box.scrollTop)box.scrollTop=top
    else if(bottom>box.scrollTop+box.clientHeight)box.scrollTop=bottom-box.clientHeight
  },[index,overview])
  const [plan,show]=useState<{project:Project;shots:ReturnType<typeof handoff>['direction']['shots']}>()
  const [failed,fail]=useState(false)
  useEffect(()=>{
    if(film!==ad)return
    const ctrl=new AbortController()
    async function json(name:string){
      const r=await fetch(path+name+'.json',{cache:'no-store',signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(6000)])})
      if(!r.ok)throw Error()
      return r.json()
    }
    void Promise.all([json('project'),json('brief')]).then(([source,brief])=>{
      const project=copyStoryboard(source,id)
      const timeline=makeShots(project)
      const shots:ReturnType<typeof handoff>['direction']['shots']=brief.direction.shots
      if(project.subject!==ad.title||project.genre!=='brand'||project.seconds!==ad.duration||
        project.fps!==24||timeline.length!==10||shots.length!==timeline.length||shots.some((s,i)=>
        s.title!==timeline[i].title||s.startFrame!==timeline[i].startFrame||s.endFrame!==timeline[i].endFrame))throw Error()
      if(!ctrl.signal.aborted)show({project,shots})
    }).catch(()=>{if(!ctrl.signal.aborted)fail(true)})
    return ()=>ctrl.abort()
  },[film])
  const shot=plan?.shots[index]
  const design=overview?rule:beat
  return <aside className="sr-shelf sr-shots" aria-label={film.title+'拍法拆解'}>
    <div className="sr-heading"><h2>{rule.name}</h2><button onClick={close}><X size={15}/>返回片单</button></div>
    <div className="sr-modes">
      <button aria-pressed={!overview} onClick={()=>showOverview(false)}>{rule.unit==='镜'?'逐镜':'分段'}拆解</button>
      <button aria-pressed={overview} onClick={()=>showOverview(true)}>全片拍法</button>
      <button disabled={error} onClick={()=>running?pause():play(time>=film.duration?0:time)}>
        {running?<><Pause size={13}/>暂停细看</>:<><Play size={13}/>{time>0&&time<film.duration?'继续播放':'播放样片'}</>}
      </button>
    </div>
    {!overview&&<div className="sr-index" ref={list} aria-label="跳到原片对应位置">
      {rule.beats.map((b,i)=><button key={b.at} title={stamp(b.at)+' '+b.title}
        aria-current={index===i} onClick={()=>play(b.at)}>
        <span>{pad(i+1)}</span><b>{b.title}</b>
      </button>)}
    </div>}
    <div className="sr-analysis">
      {overview?<><h3>换产品或主题怎么拍</h3><p>{rule.adapt}</p></>:<>
        <small>原片 · {rule.unit} {pad(index+1)} / {pad(rule.beats.length)}　{stamp(beat.at)} – {stamp(end)}</small>
        <p><b>{beat.title}</b>　{beat.seen}</p>
        <h3>可复用拍法 · {beat.task}</h3>
      </>}
      <dl>
        <dt>导演</dt><dd>{overview?rule.method:beat.director}</dd>
        <dt>摄影</dt><dd>{design.camera}</dd>
        <dt>动效</dt><dd>{design.motion}</dd>
        <dt>声音</dt><dd>{design.sound}</dd>
        {!overview&&<><dt>转场</dt><dd>{beat.cut}</dd></>}
      </dl>
      {overview?<details><summary>拆解依据</summary><p>{rule.evidence}</p></details>:
        shot&&<details><summary>查看原镜执行单 · {shot.method.name}</summary>
          <p>{shot.line}</p><dl><dt>机位</dt><dd>{shot.camera}</dd><dt>声音</dt><dd>{shot.sound}</dd></dl>
        </details>}
    </div>
    {film===ad&&(plan?<><button className="dd-btn" onClick={()=>onCopy(plan.project)}><Copy size={15}/>复制原片 10 镜到工作台</button>
      <p>复制会保留原分镜和选材。换产品请用「用这套拍法创作」。</p>
    </>:<p role="status">{failed?'原片执行单暂时无法复制，仍可沿用拍法。':'正在读取原片执行单…'}</p>)}
  </aside>
}

function Player({film,useGenre,onCopy,children}:Layout&{film:Reel;useGenre:()=>void;children:ReactNode}){
  const rule=reelRules[film.genre]
  const [details,expand]=useState(false)
  const ref=useRef<HTMLVideoElement>(null)
  const [time,seek]=useState(0)
  const [started,begin]=useState(false)
  const [running,setRunning]=useState(false)
  const [error,fail]=useState(false)
  useEffect(()=>{
    const el=ref.current
    const pause=()=>{if(el&&!el.paused)el.pause()}
    const background=()=>{if(document.hidden)pause()}
    document.addEventListener('visibilitychange',background)
    window.addEventListener('pagehide',pause)
    return ()=>{pause();document.removeEventListener('visibilitychange',background);window.removeEventListener('pagehide',pause)}
  },[])
  function play(at:number){
    const el=ref.current
    if(!el)return
    seek(at)
    if(error)return
    el.currentTime=at
    begin(true)
    void el.play()?.catch(()=>{if(el.error)fail(true)})
  }
  function apply(){
    if(ref.current&&!ref.current.paused)ref.current.pause()
    useGenre()
  }
  return <><article className="sr-feature">
    <div className="sr-cinema" data-started={started}>
      <video ref={ref} key={film.src} playsInline preload="metadata" controls={started&&!error}
        aria-label={film.title+'完整样片'} poster={film.poster} src={film.src}
        onError={()=>{setRunning(false);fail(true)}} onTimeUpdate={e=>seek(e.currentTarget.currentTime)}
        onSeeked={e=>seek(e.currentTarget.currentTime)} onPlay={()=>{begin(true);setRunning(true)}}
        onPause={()=>setRunning(false)} onEnded={()=>{begin(false);setRunning(false)}}/>
      {!started&&!error&&<button className="sr-watch" aria-label={'播放样片 '+film.title} onClick={()=>play(0)}>
        <span>{time>=film.duration-.1?<RotateCcw size={18}/>:<Play size={17} fill="currentColor"/>}{time>=film.duration-.1?'重新播放':'播放全片'}</span>
      </button>}
      {error&&<div role="status">暂时无法读取这部样片，请切换作品或重试。<button onClick={()=>{begin(false);fail(false);ref.current?.load()}}>重试</button></div>}
    </div>
    <div className="sr-info">
      <div><h2>{film.title}</h2><small>{film.source}　·　{clock(film.duration)}</small></div>
      <div className="sr-use">
        <button className="sr-detail" aria-expanded={details} onClick={()=>expand(!details)}><Film size={15}/>{details?'收起拆解':'拆解 '+rule.beats.length+' '+rule.unit}</button>
        <button className="dd-btn hot" onClick={apply}><Clapperboard size={16}/>用这套拍法创作</button>
      </div>
    </div>
    <div className="sr-moments" aria-label="跳到样片片段">
      {film.moments.map(([second,label],i)=><button key={second} disabled={error} onClick={()=>play(second)}
        aria-current={time>=second&&time<(film.moments[i+1]?.[0]??Infinity)}>
        <time>{clock(second)}</time>{label}</button>)}
    </div>
    <p className="sr-use-help">用一句话换产品或主题，沿用样片的分镜、摄影、动效和声音设计。原片素材不会带入新方案。</p>
  </article>
  {details?<Breakdown film={film} time={time} running={running} error={error} play={play}
    pause={()=>ref.current?.pause()} close={()=>expand(false)} onCopy={onCopy}/>:children}</>
}

export function StudioReel({genre,onSelect,onUse,onCopy}:Layout&{genre:string;onSelect:(v:string)=>void;onUse:(v:string,sample:string)=>void}){
  const [ok,verified]=useState<boolean>()
  const list=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const line=list.current
    const item=line?.querySelector('button[aria-pressed="true"]') as HTMLElement|null
    if(line&&item&&line.scrollWidth>line.clientWidth){
      line.scrollLeft=item.offsetLeft-(line.clientWidth-item.clientWidth)/2
    }
  },[genre,ok])
  useEffect(()=>{
    const ctrl=new AbortController()
    const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(5000)])
    void verifyAd(signal).then(v=>{if(!ctrl.signal.aborted)verified(v)}).catch(()=>{if(!ctrl.signal.aborted)verified(false)})
    return ()=>ctrl.abort()
  },[])
  const reels=(ok?[ad,...library]:library).filter(f=>{
    const rule=reelRules[f.genre]
    return rule?.id===f.sample&&rule.title===f.title&&Math.abs(rule.seconds-f.duration)<.01
  })
  const current=reels.find(f=>f.genre===genre)
  const shelf=<aside className="sr-shelf" aria-label="选择样片">
      <div className="sr-heading"><h2>刘量作品</h2><small>{reels.length} 部完整样片</small></div>
      <div className="sr-list" ref={list}>
        {reels.map(f=><button key={f.genre} aria-pressed={current===f} onClick={()=>onSelect(f.genre)}>
          <span className="sr-cover"><img alt="" src={f.poster}/><time>{clock(f.duration)}</time></span>
          <span className="sr-copy"><small>{presetFor(f.genre).name}</small><strong>{f.title}</strong></span>
        </button>)}
      </div>
    </aside>
  return <section className="sr-display" aria-label="刘量样片">
    {current?<Player key={current.genre} film={current} useGenre={()=>onUse(current.genre,current.sample)} onCopy={onCopy}>{shelf}</Player>:
      <><div className="sr-loading">{ok===undefined?'正在读取本机样片…':'这部样片暂不可用，请选择其他作品。'}</div>{shelf}</>}
  </section>
}
