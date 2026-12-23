import {useEffect,useMemo,useRef,useState,memo} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {ArrowUpRight,ArrowRight,BookOpen,Check,ChevronLeft,ChevronRight,Clapperboard,Copy,Download,ExternalLink,FileText,Film,Focus,Image as ImageIcon,Layers,Mic,Pause,Pencil,Play,Plus,RefreshCcw,ScanEye,Scissors,Search,SlidersHorizontal,Sparkles,Volume2,X} from 'lucide-react'
import type { LibraryItem } from '@/pages/materialLibraryData'
import {Modal} from '@/components/ui'
import {ShotFrame} from './ShotFrame'
import {crafts,type Craft} from './directorCraft'
import {scriptCue} from './scriptDirection'
import {presets} from './directorPresets'
import {bookKey,clock,createProject,handoff,makeShots,methodFor,newScript,pad,presetFor,projectTitle,range,readDesk,recommendations,searchCrafts,roles,shotText,toRef,type Project,type Scene} from './directorPlan'
import './directorDesk.css'

export function useDesk(){
  const [book,set]=useState(readDesk)
  const [failed,fail]=useState(false)
  const [msg,say]=useState('')
  const p=book.projects.find(pr=>pr.id===book.id)!
  const shots=useMemo(()=>makeShots(p),[p])
  const s=shots[p.active]
  const changed=useRef(false)
  const last=useRef(book)
  useEffect(()=>{
    if(!changed.current)return
    changed.current=false
    try {
      const disk=readDesk()
      const before=last.current.projects.find(q=>q.id===p.id)
      const remote=disk.projects.find(q=>q.id===p.id)
      const same=(a:Project|undefined,b:Project|undefined)=>JSON.stringify(a&&{...a,active:0})===JSON.stringify(b&&{...b,active:0})
      let target=p
      if(remote&&before&&!same(remote,before)&&!same(remote,p)){
        if(same(before,p))target={...remote,active:Math.min(p.active,remote.scenes.length-1)}
        else {target={...p,id:crypto.randomUUID(),subject:p.subject+' · 副本'};say('另一窗口也有修改，已保留两份方案')}
      }
      const merged={id:target.id,projects:disk.projects.some(q=>q.id===target.id)?disk.projects.map(q=>q.id===target.id?target:q):[target,...disk.projects]}
      localStorage.setItem(bookKey,JSON.stringify(merged))
      if(JSON.stringify(merged)!==JSON.stringify(book))set(merged)
      last.current=merged;fail(false)
    }catch{fail(true)}
  },[book])
  useEffect(()=>{
    if(!msg)return
    const t=setTimeout(()=>say(''),3200)
    return ()=>clearTimeout(t)
  },[msg])
  function commit(project:Project) {
    changed.current=true
    set(prev=>({id:project.id,projects:prev.projects.some(q=>q.id===project.id)?prev.projects.map(q=>q.id===project.id?project:q):[project,...prev.projects]}))
  }
  function select(i:number){if(shots[i] && i!==p.active)commit({...p,active:i})}
  function update(patch:Partial<Scene>){
    commit({...p,scenes:p.scenes.map((x,i)=>i===p.active?{...x,passed:false,...patch}:x)})
  }
  function add(items:LibraryItem[],mix?:string){
    const next=s.refs.filter(r=>!items.some(m=>m.id===r.id)&&(!mix||r.id!=='mix-note'))
    next.push(...items.map(toRef))
    if(mix)next.push({id:'mix-note',category:'混搭',members:items.map(m=>m.id),title:mix.slice(0,2)+'版调度',direction:mix,credit:'本机方案',source:'',rights:'参考',check:''})
    update({refs:next})
    say('已用于第 '+pad(p.active+1)+' 镜 · '+s.title)
  }
  function remove(id:string){
    const inMix=s.refs.find(r=>r.id==='mix-note')?.members?.includes(id)
    update({refs:s.refs.filter(r=>r.id!==id&&(!inMix||r.id!=='mix-note'))})
    if(inMix)say('组合已改变，已撤下原混搭调度，其余参考保留')
  }
  function direct(patch:Pick<Partial<Project>,'lead'|'look'>) {
    commit({...p,...patch,scenes:p.scenes.map(x=>({...x,passed:false}))})
    say('全片意图已更新 · '+shots.length+' 镜待复核')
  }
  return {p,s,book,shots,commit,update,select,add,remove,direct,failed,msg,say}
}
type D=ReturnType<typeof useDesk>
export function DeskRail({d,pick}:{d:D;pick?:{count:number;on:boolean;toggle:()=>void}}){
  return <div className="dd dd-rail"><Link to="/library/director"><Clapperboard size={17}/>导演台<ChevronRight size={15}/><strong>{projectTitle(d.p)}</strong></Link>
    <select aria-label="调度到哪一镜" value={d.p.active} onChange={e=>d.select(+e.target.value)}>{d.shots.map((s,i)=><option key={i} value={i}>镜 {pad(i+1)} · {s.title}</option>)}</select>
    <span>{d.s.method.name}　{d.s.purpose}</span>
    {pick&&pick.count>0&&<button className="dd-btn" aria-pressed={pick.on} onClick={pick.toggle}>{pick.on?<Check size={15}/>:<Focus size={15}/>}本镜推荐 {pick.count}</button>}
    <Link to="/library/director">回到分镜 <ArrowRight size={15}/></Link></div>
}
export function UseInShot({d,item}:{d:D;item:LibraryItem}){
  const used=d.s.refs.some(r=>r.id===item.id)
  return <><button type="button" className="button" onClick={()=>d.add([item])}><Clapperboard size={16}/>{used?'更新第':'用于第'} {pad(d.p.active+1)} 镜</button>
    {item.category==='styles'&&<button className="button" onClick={()=>d.direct({look:toRef(item)})}>{item.id===d.p.look?.id?'已设为全片风格':'设为全片风格'}</button>}</>
}
const genreIcons=[SlidersHorizontal,Mic,ImageIcon,Film,Sparkles]
const Frame=memo(ShotFrame)
function Monitor({d,locked,items}:{d:D;locked:boolean;items:LibraryItem[]}){
  const {p,s,shots}=d
  const [at,seek]=useState(s.at),[playing,play]=useState(false)
  const [useRefArt,refArt]=useState(false)
  const [missing,unavailable]=useState('')
  const reference=useMemo(()=>{
    const refs=s.refs.map(r=>items.find(m=>m.id===r.id))
    const m=refs.find(m=>m?.preview?.posterUrl||m?.imageUrl)
    return m && {title:m.name,url:m.preview?.posterUrl||m.imageUrl}
  },[s.refs,items])
  const showing=reference&&reference.url!==missing&&useRefArt
  const seekRef=useRef(at)
  const selected=useRef(p.active)
  const rail=useRef<HTMLDivElement>(null)
  function to(t:number){
    seekRef.current=t
    seek(t)
    const i=shots.findIndex(x=>x.out>t)
    const next=i===-1?shots.length-1:i
    selected.current=next
    d.select(next)
  }
  useEffect(()=>{
    if(p.active!==selected.current||seekRef.current<s.at||seekRef.current>s.out){
      play(false);selected.current=p.active;seekRef.current=s.at;seek(s.at)
    }
    const card=rail.current?.children[p.active] as HTMLElement|undefined
    if(card&&rail.current)rail.current.scrollLeft=card.offsetLeft-(rail.current.clientWidth-card.clientWidth)/2
  },[p.active,s.at,s.out])
  useEffect(()=>{
    if(locked){play(false);return}
    if(!playing)return
    const origin=performance.now()-seekRef.current*1000
    const timer=window.setInterval(()=>{
      const t=(performance.now()-origin)/1000
      if(t>=p.seconds){to(p.seconds);play(false)}else to(t)
    },1000/24)
    return ()=>clearInterval(timer)
  },[playing,p.active,p.seconds,shots,locked])
  function toggle(){
    if(!playing && at>=p.seconds-.02)to(0)
    play(!playing)
  }
  const t=Math.min(s.out,Math.max(s.at,at))
  return <div className="dd-monitor">
    <div className={'dd-screen '+(p.ratio==='9:16'?'dd-portrait':p.ratio==='1:1'?'dd-square':'')}>
      <div className="dd-frame">{showing?<img src={reference.url} alt={reference.title+'参考静帧'} onError={()=>unavailable(reference.url||'')}/>:<Frame genre={p.genre} phase={s.phase} method={s.method.id} progress={Math.min(1,(t-s.at)/s.seconds)} />}</div>
      {p.ratio!=='16:9'&&<div className="dd-guide" aria-label={p.ratio+' 目标取景范围'}/>}
      <div className="dd-mark"><i/>{showing?"参考静帧":p.id===p.genre&&p.subject===presetFor(p.genre).subject?"分镜示意":"片型示意"} · 无声</div><div className="dd-ratio">{p.ratio}{p.ratio!=='16:9'?' 构图框':''}　{p.fps} FPS</div>
      <div className="dd-caption"><small>镜 {pad(s.number)}　/　{pad(shots.length)}</small><strong>{s.title}</strong>
        <span>{s.line===s.title?s.purpose:s.line||s.purpose}</span></div>
    </div>
    <div className="dd-transport">
      <button onClick={toggle} className="dd-play" aria-label={playing?'暂停分镜':'播放分镜'}>{playing?<Pause size={17} fill="currentColor"/>:<Play size={17} fill="currentColor"/>}</button>
      <button aria-label="上一镜" disabled={!p.active} onClick={()=>{play(false);to(shots[p.active-1].at)}}><ChevronLeft size={17}/></button>
      <button aria-label="下一镜" disabled={!shots[p.active+1]} onClick={()=>{play(false);to(shots[p.active+1].at)}}><ChevronRight size={17}/></button>
      <time>{clock(t)}</time><input aria-label="分镜播放位置" type="range" min={0} max={p.seconds} step={.01} value={t} onChange={e=>{play(false);to(+e.target.value)}}/><time>{clock(p.seconds)}</time>
      {reference&&reference.url!==missing&&<button className="dd-ref-art" aria-pressed={useRefArt} onClick={()=>refArt(v=>!v)}>{showing?'看分镜':'看参考'}</button>}
    </div>
    <div className="dd-strip" ref={rail}>{shots.map((x,i)=><button key={i} aria-label={'选择第'+(i+1)+'镜 '+x.title} aria-pressed={i===p.active} onClick={()=>{play(false);to(x.at)}}>
      <div><Frame genre={p.genre} phase={x.phase} method={x.method.id}/><small>{pad(i+1)}</small><time>{x.seconds.toFixed(1)}s</time></div>
      <strong>{x.passed&&<Check size={14}/>}{x.title}</strong>
    </button>)}</div>
  </div>
}
function MethodInfo({c}:{c:Craft}){
  return <div className="dd-info">
    <p>{c.summary}</p>
    {[['何时用',c.when],['怎么拍',c.do],['怎么避坑',c.avoid],['场景示例',c.example],['如何验收',c.check]].map(([k,v])=><div key={k}><b>{k}</b><span>{v}</span></div>)}
    <a href={c.url} target="_blank" rel="noreferrer">{c.source} <ExternalLink size={14}/></a><small>资料供查阅，拍法、示例与检查项由刘量整理。</small>
  </div>
}
function Methods({d,open}:{d:D;open:(c:Craft)=>void}){
  const [group,choose]=useState('全部')
  const [query,type]=useState('')
  const groups=['全部',...new Set(crafts.map(c=>c.group))]
  const visible=searchCrafts(query,group)

  return <>
    <div className="dd-line dd-methodtop"><div className="dd-tabs">{groups.map(g=><button key={g} aria-pressed={group===g} onClick={()=>choose(g)}>{g}</button>)}</div>
      <label className="dd-search"><Search size={16}/><input aria-label="搜索经典方法" value={query} onChange={e=>type(e.target.value)} placeholder="搜索轴线、声桥、蒙太奇…"/></label></div>
    <DeskRail d={d}/>
    <div className="dd-methods">{visible.map(c=><button key={c.id} onClick={()=>open(c)}>
      <span>{c.group}　/　{pad(crafts.indexOf(c)+1)}{d.s.method.id===c.id&&'　·　本镜正在用'}</span>
      <h3>{c.name}<ArrowUpRight size={18}/></h3><p>{c.summary}</p><small>{c.source}</small></button>)}</div>
    {!visible.length&&<button className="dd-btn" onClick={()=>{type('');choose('全部')}}>没有匹配方法，查看全部</button>}
  </>
}
function ShotInspector({d,show,learn}:{d:D;show:(v:string)=>void;learn:(c:Craft)=>void}){
  const {p,s}=d
  return <aside className="dd-panel">
    <div className="dd-intent">
      <div className="dd-line"><span className="dd-over">全片意图</span><button className="dd-text" onClick={()=>show('intent')}><Pencil size={14}/>编辑意图</button></div>
      <h2>{projectTitle(p)}</h2><p>{p.goal||'填写你希望观众记住的那句话'}</p>
      <div className="dd-tone">{p.tone}</div>
      <div className="dd-wide">{s.through?<button onClick={()=>learn(methodFor(s.through!.id))}><BookOpen size={14}/>{s.through.name}</button>:<Link to="/library/director?view=methods"><Plus size={14}/>全片手法</Link>}
        {p.look?<button onClick={()=>show('intent')}><Layers size={14}/>{p.look.title}</button>:<Link to="/library/styles"><Plus size={14}/>全片风格</Link>}</div>
    </div>
    <div className="dd-instruction">
      <div className="dd-line"><h3>镜 {pad(s.number)}　{s.title}</h3><button className="dd-text" onClick={()=>show('shot')}><Pencil size={14}/>改分镜</button></div>
      <button className="dd-skill" onClick={()=>learn(s.method)}><BookOpen size={16}/>{s.method.name}<ChevronRight size={15}/></button>
      <p>{s.method.do}</p>
      <div className="dd-pair"><Clapperboard size={16}/><b>目的</b><span>{s.purpose}</span></div>
      <div className="dd-pair"><Focus size={16}/><b>画面</b><span>{s.action}</span></div>
      <div className="dd-pair"><ScanEye size={16}/><b>机位</b><span>{s.camera}</span></div>
      <div className="dd-pair"><Volume2 size={16}/><b>声音</b><span>{s.sound}</span></div>
      <div className="dd-pair"><Scissors size={16}/><b>接续</b><span>{s.cut}</span></div>
      <div className="dd-test"><b>看样时问</b>{s.method.check}</div>
    </div>
    <button className="dd-checklink" onClick={()=>show('check')}><Check size={16}/>逐镜验收 <small>{d.shots.filter(x=>x.passed).length} / {d.shots.length}</small><ChevronRight size={16}/></button>
  </aside>
}
function NewProject({d,create,close}:{d:D;create:boolean;close:()=>void}){
  const [draft,write]=useState(()=>create?createProject(d.p.genre,false):d.p)
  const [script,type]=useState('')
  const max=Math.min(80,draft.seconds*2)
  const count=script.split(/\r?\n/).filter(v=>v.trim()).length
  const pr=presetFor(draft.genre)
  const [seconds,setSeconds]=useState(String(draft.seconds))
  return <form className="dd-form" onSubmit={e=>{
    e.preventDefault()
    if(count>max||!draft.subject.trim()||!draft.goal.trim())return
    const changed=draft.subject!==d.p.subject||draft.goal!==d.p.goal
    const scenes=create?newScript(draft.genre,script):draft.scenes.map(x=>({...x,passed:false,...(changed && x.line===undefined?{line:''}:{})}))
    d.commit({...draft,seconds:Number(seconds),scenes});close();d.say(create?'已创建分镜方案':'全片意图已更新，分镜待复核')
  }}>
    {create&&<label>片型<select value={draft.genre} onChange={e=>{const base=createProject(e.target.value,false);write({...draft,genre:base.genre,tone:base.tone})}}>{presets.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
    <label>主体或片名<input required maxLength={64} value={draft.subject} onChange={e=>write({...draft,subject:e.target.value})} placeholder={pr.subject}/></label>
    <label>要让观众记住什么<textarea rows={2} required maxLength={300} value={draft.goal} onChange={e=>write({...draft,goal:e.target.value})} placeholder={pr.goal}/></label>
    <label>基调<input value={draft.tone} maxLength={100} onChange={e=>write({...draft,tone:e.target.value})}/></label>
    <label>贯穿全片的手法<select value={draft.lead||''} onChange={e=>write({...draft,lead:e.target.value||undefined})}><option value="">沿用片型原则</option>{crafts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {draft.look&&<button className="dd-text" type="button" onClick={()=>write({...draft,look:undefined})}>移除全片风格「{draft.look.title}」<X size={15}/></button>}
    <div className="dd-three">
      <label>总时长（秒）<input type="number" min={Math.max(3,create?3:Math.ceil(draft.scenes.length/2))} max={3600} required value={seconds} onChange={e=>{setSeconds(e.target.value);write({...draft,seconds:Number(e.target.value)})}}/></label>
      <label>画幅<select value={draft.ratio} onChange={e=>write({...draft,ratio:e.target.value})}>{['16:9','9:16','1:1'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>帧率<select value={draft.fps} onChange={e=>write({...draft,fps:+e.target.value})}>{[24,25,30,50,60].map(v=><option key={v}>{v}</option>)}</select></label>
    </div>
    {create&&<label>文案或画面备注（选填）<textarea rows={5} value={script} onChange={e=>type(e.target.value)} placeholder="每行一镜，按原文顺序编排。少于四行时补足四个叙事节拍。"/>
      <small>{count>max?'当前时长最多安排 '+max+' 行，请增加时长或合并文案。':'按文案线索、片型和行长在本机排成 '+Math.max(count,4)+' 镜。分镜图为片型示意，文字可逐镜修改。'}</small></label>}
    <p>{pr.principle}</p>
    <button className="dd-btn hot" disabled={count>max||!draft.subject.trim()||!draft.goal.trim()}>{create?'生成分镜方案':'应用全片意图'} <ArrowRight size={16}/></button>
  </form>
}
function EditShot({d,close}:{d:D;close:()=>void}){
  const {p,s}=d
  const [draft,write]=useState<Scene>(p.scenes[p.active])
  return <form className="dd-form" onSubmit={e=>{e.preventDefault()
    const retimed=p.scenes[p.active].weight!==draft.weight
    const scenes=p.scenes.map((x,i)=>i===p.active?{...draft,passed:false}:retimed?{...x,passed:false}:x)
    d.commit({...p,scenes});close()
  }}>
    <div className="dd-two">
      <label>本镜主导方法<select value={draft.method} onChange={e=>write({...draft,method:e.target.value})}>{crafts.map(c=><option key={c.id} value={c.id}>{c.group} · {c.name}</option>)}</select></label>
      <label>时长权重（全片总长不变）<input type="number" min={1} max={200} step={1} required value={draft.weight||''} onChange={e=>write({...draft,weight:Number(e.target.value)})}/></label>
    </div>
    <p>{methodFor(draft.method).do}</p>
    {(draft.line??s.line).trim()&&<button type="button" className="dd-btn" onClick={()=>{
      const line=draft.line??s.line
      const lines=d.shots.map((x,i)=>i===p.active?line:x.line)
      write({...draft,...scriptCue(line,p.active,lines,p.genre),line})
    }}><RefreshCcw size={14}/>按本句重排下方指令</button>}
    {([['title','镜头名'],['line','文案或画面备注'],['purpose','叙事目的'],['action','主体与动作'],['camera','摄影与光影'],['sound','声音'],['cut','与下一镜接续'],['check','验收条件']] as const).map(([k,label])=>
      <label key={k}>{label}<textarea rows={k==='title'?1:2} required={k!=='line'} value={draft[k]??s[k]} onChange={e=>write({...draft,[k]:e.target.value})}/></label>)}
    <button className="dd-btn hot">应用到第 {pad(s.number)} 镜</button>
  </form>
}
function Checks({d}:{d:D}){
  return <div className="dd-review">
    {d.s.through&&<p>全片 · {d.s.through.name}　{d.s.through.check}</p>}
    {d.p.look&&<p>对照「{d.p.look.title}」逐镜核对色彩、材质和字体是否连续。</p>}
    {d.shots.map((s,i)=><section key={i}>
    <div className="dd-line">
      <button className="dd-text" onClick={()=>d.select(i)} aria-pressed={i===d.p.active}>镜 {pad(i+1)} · {s.title}　{range(s)}</button>
      <label><input type="checkbox" checked={s.passed} onChange={e=>d.commit({...d.p,active:i,scenes:d.p.scenes.map((x,k)=>k===i?{...x,passed:e.target.checked}:x)})}/> 已核对</label>
    </div>
    <p>{s.check}</p><p>{s.method.check}</p>
    {s.refs.filter(r=>r.check).map(r=><p key={r.id}>{r.check}</p>)}
    <small>{i===d.shots.length-1?'收尾':'接下一镜'}　{s.cut}</small>
  </section>)}<p>全片对照原声与片源，连看接缝、复听尾音，再核对开场承诺与结尾。这里记录人工核对结果。</p></div>
}
function saveFile(name:string,body:string,mime:string){
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob([body],{type:mime+';charset=utf-8'}))
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function ExportPanel({d}:{d:D}){
  const spec=handoff(d.p)
  const [single,scope]=useState(false)
  const [hint,set]=useState('')
  const file=spec.title.replace(/[\\/:*?"<>|]/g,'-')+'-导演执行单'
  const text=single?['镜头任务　'+spec.title+' · '+spec.ratio+' · '+d.p.fps+' fps',d.p.goal,d.p.tone,shotText(d.s),d.s.method.source+' '+d.s.method.url].join('\n\n'):spec.request
  return <div className="dd-form">
    <div className="dd-tabs"><button aria-pressed={!single} onClick={()=>{scope(false);set('')}}>整片 · {d.shots.length} 镜</button><button aria-pressed={single} onClick={()=>{scope(true);set('')}}>当前镜 {pad(d.s.number)}</button></div>
    <textarea aria-label="导演执行单正文" readOnly rows={14} value={text}/>
    <div className="dd-actions">
      <button className="dd-btn hot" onClick={async()=>{try{await navigator.clipboard.writeText(text);set('已复制'+(single?'本镜':'整片')+'执行单')}catch{set('请在上方文本框中全选并复制')}}}><Copy size={15}/>复制执行单</button>
      <button className="dd-btn" onClick={()=>saveFile(file+(single?'-镜'+d.s.number:'')+'.txt',text,'text/plain')}><Download size={15}/>保存文本</button>
      {!single&&<button className="dd-btn" onClick={()=>saveFile(file+'.json',JSON.stringify(spec,null,2),'application/json')}><Download size={15}/>交接 JSON</button>}
    </div>
    {hint&&<b role="status">{hint}</b>}
    <small>在本机整理分镜与参考，未附实拍片源。JSON 沿用「刘量 · AI 视频剪辑工作台」的交接格式，交由{spec.owner==='liuliang-film'?'刘量电影制作':'刘量口播剪辑'}处理，成片再送审。</small>
  </div>
}
type OpenItem=(item:LibraryItem)=>void
function Picks({d,items,open}:{d:D;items:LibraryItem[];open:OpenItem}){
  const {s,p}=d
  const groups=useMemo(()=>recommendations(items,s,p.genre),[items,s,p.genre])
  const [next,change]=useState(0)
  return <section className="dd-picks">
    <div className="dd-line">
      <h2>为第 {pad(s.number)} 镜选材</h2>
      <div className="dd-actions">
        <span className="dd-muted">{s.method.name} · 按镜头用途推荐</span>
        {groups.some(g=>g.matches.length>1)&&<button className="dd-text" onClick={()=>change(n=>n+1)}><RefreshCcw size={14}/>换一批</button>}
      </div>
    </div>
    {s.refs.length>0&&<div className="dd-bound"><strong>本镜已用</strong>{s.refs.map(r=><span key={r.id}>
      {items.some(x=>x.id===r.id)?<button onClick={()=>open(items.find(x=>x.id===r.id)!)}>{r.title}</button>:r.title}
      <button aria-label={'移除本镜参考 '+r.title} onClick={()=>d.remove(r.id)}><X size={14}/></button>
    </span>)}</div>}
    <div className="dd-sources">{groups.map(({category,matches})=>{
      const {m,why}=matches[next%matches.length]||{}
      const used=m&&s.refs.some(r=>r.id===m.id)
      const src=m?.preview?.posterUrl||m?.imageUrl
      return <article key={category}>
        <Link to={'/library/'+category}>{roles[category]}<ArrowUpRight size={15}/></Link>
        {m?<div><button className="dd-source" onClick={()=>open(m)} aria-label={'查看推荐 '+m.name}>
          {src?<img alt="" loading="lazy" src={src}/>:<span className="dd-swatch"><Layers size={23}/></span>}
          <span><strong>{m.name}</strong><small>{m.engineering?.license||'匹配「'+why+'」'}</small></span>
        </button><button className="dd-add" aria-pressed={used} aria-label={(used?'移出本镜 ':'用于本镜 ')+m.name} onClick={()=>used?d.remove(m.id):d.add([m])}>{used?<Check size={17}/>:<Plus size={17}/>}</button></div>:<Link to={'/library/'+category}>去库中挑选 <ArrowRight size={16}/></Link>}
      </article>
    })}</div>
  </section>
}
const modals:Record<string,string>={intent:'全片意图',new:'新建导演方案',shot:'调整本镜',export:'导演执行单',check:'分镜验收'}
export function DirectorDesk({d,view,items,open,busy}:{busy:boolean;d:D;view:string;items:LibraryItem[];open:OpenItem}){
  const go=useNavigate()
  const [dialog,show]=useState('')
  const [method,learn]=useState<Craft|null>(null)
  const {p,book,commit}=d
  function close(){show('');learn(null)}
  const chooseProject=(v:string)=>{const value=book.projects.find(q=>q.id===v);if(value)commit(value)}
  return <div className="dd">
    <div className="dd-line dd-header">
      <nav className="dd-tabs" aria-label="导演台功能">
        {([['desk','分镜台'],['methods','经典方法 '+crafts.length],['library','实战手法 '+items.filter(m=>m.category==='director').length]]).map(([id,name])=>
          <Link key={id} aria-current={view===id?'page':undefined} to={'/library/director'+(id==='desk'?'':'?view='+id)}>{name}</Link>)}
      </nav>
      <div className="dd-actions">
        <span className={d.failed?'dd-warn':'dd-muted'}>{d.failed?'存储空间不足，请导出备份':'本机自动保存'}</span>
        <select aria-label="切换导演方案" value={p.id} onChange={e=>chooseProject(e.target.value)}>
          {book.projects.map(q=><option key={q.id} value={q.id}>{projectTitle(q)} · {presetFor(q.genre).name}</option>)}</select>
        <button className="dd-btn" onClick={()=>show('new')}><Plus size={15}/>新建方案</button>
        <button className="dd-btn hot" onClick={()=>show('export')}><FileText size={16}/>执行单</button>
      </div>
    </div>
    {view==='desk'&&<>
      <div className="dd-line dd-formats"><div className="dd-tabs" aria-label="切换片型示例">{presets.map((q,i)=>{
        const Icon=genreIcons[i]
        return <button key={q.id} aria-pressed={p.genre===q.id} onClick={()=>chooseProject(q.id)}><Icon size={16}/>{q.name}</button>
      })}</div>
      <span>{d.shots.length} 镜　/　{p.seconds} 秒　/　{p.fps} fps</span></div>
      <div className="dd-main">
        <Monitor d={d} items={items} key={p.id} locked={!!(dialog||method||busy)}/>
        <ShotInspector d={d} show={show} learn={learn}/>
      </div>
      <Picks d={d} items={items} open={open} key={p.id+p.active+d.s.method.id}/>
    </>}
    {view==='methods'&&<Methods d={d} open={learn}/>}
    {view==='library'&&<DeskRail d={d}/>}
    <Modal open={!!(dialog||method)} onOpenChange={x=>{if(!x)close()}} title={method?.name||modals[dialog]||'导演台'} description={method?method.group+' · 经典导演方法':dialog==='new'?'保留当前方案，新方案在此浏览器保存。':projectTitle(p)+' · '+presetFor(p.genre).name}>
      <div className="dd">
        {method&&<><MethodInfo c={method}/><div className="dd-actions">
          <button className="dd-btn" onClick={()=>{d.direct({lead:p.lead===method.id?undefined:method.id});close();go('/library/director')}}>{p.lead===method.id?'取消全片手法':'贯穿全片'}</button>
          <button className="dd-btn hot" onClick={()=>{d.update({method:method.id});close();go('/library/director');d.say('第 '+pad(d.s.number)+' 镜已应用「'+method.name+'」')}}>用于第 {pad(d.s.number)} 镜 <ArrowRight size={15}/></button></div></>}
        {(dialog==='intent'||dialog==='new')&&<NewProject d={d} create={dialog==='new'} close={()=>{close();go('/library/director')}}/>}
        {dialog==='shot'&&<EditShot d={d} close={close}/>}
        {dialog==='export'&&<ExportPanel d={d}/>}
        {dialog==='check'&&<Checks d={d}/>}
      </div>
    </Modal>
  </div>
}
