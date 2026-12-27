import {codeOf,type FxOptions} from './video-fx/options'
import {FxThumb} from './video-fx/Studio'
import {fxId} from './video-fx/match'
import {Choices,DeskPanel} from './DeskControls'
import {useEffect,useMemo,useRef,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {ArrowUpRight,ArrowRight,BookOpen,Check,ChevronRight,Clapperboard,Copy,Download,ExternalLink,FileText,Focus,Layers,Lock,LockOpen,Pencil,Plus,RefreshCcw,ScanEye,Scissors,Sparkles,Undo2,Volume2,X} from 'lucide-react'
import type { LibraryItem } from '@/pages/materialLibraryData'
import {reelFor,beatLabel} from './reelSkills'
import {DirectorChecks} from './DirectorChecks'
import './directorTemplates.css'
import {crafts,type Craft} from './directorCraft'
import {CaseStudy} from './MethodIndex'
import {scriptCue} from './scriptDirection'
import {bookKey,createProject,handoff,makeShots,methodFor,pad,presetFor,projectTitle,range,readDesk,roles,shotText,toRef,type Project,type Scene} from './directorPlan'
import {autoCast,rankForShot,withoutAuto} from './autoCast'
import './directorDesk.css'
import {FilmProduction,type ProductionIntent} from './FilmProduction'
import {DirectorPrompt} from './DirectorPrompt'

export function useDesk(items:LibraryItem[]=[]){
  const [book,set]=useState(()=>{
    const saved=readDesk()
    const current=saved.projects.find(q=>q.id===saved.id)
    if(!current||current.id!==current.genre||current.sourceIdea||current.subject!==presetFor(current.genre).subject||current.goal!==presetFor(current.genre).goal)return saved
    // Keep old demo data on disk, never open it as an active director project.
    const draft={...createProject('product',false),id:'director-scratch',autoSelect:false}
    draft.scenes=draft.scenes.map((shot,i)=>({...shot,title:'待编排 '+pad(i+1),line:'',action:'',purpose:'',camera:'',sound:'',cut:'',check:'',refs:current.scenes[i]?.refs.filter(r=>!r.auto&&current.genre!=='story')||[]}))
    const old=saved.projects.find(q=>q.id===draft.id)
    return {id:draft.id,projects:old?saved.projects:[draft,...saved.projects]}
  })
  const [failed,fail]=useState(false)
  const [msg,say]=useState('')
  const stored=book.projects.find(pr=>pr.id===book.id)!
  // 旧方案的候选只作为本次交接的预览，浏览和切镜不把建议写回存档。
  const p=useMemo(()=>stored.autoSelect==null?autoCast(stored,items):stored,[stored,items])
  const preview=p!==stored
  const shots=useMemo(()=>makeShots(p),[p])
  const s=shots[p.active]
  const candidates=useMemo(()=>rankForShot(items,s,p),[items,s,p])
  const [undo,remember]=useState<{before:Project;after:Project}>()
  const canUndo=!!undo&&undo.after.id===stored.id&&undo.after.scenes===stored.scenes
  const changed=useRef(false)
  const last=useRef(book)
  useEffect(()=>{
    if(!changed.current)return
    changed.current=false
    try {
      const disk=readDesk()
      const before=last.current.projects.find(q=>q.id===stored.id)
      const remote=disk.projects.find(q=>q.id===stored.id)
      const same=(a:Project|undefined,b:Project|undefined)=>JSON.stringify(a&&{...a,active:0})===JSON.stringify(b&&{...b,active:0})
      let target=stored
      if(remote&&before&&!same(remote,before)&&!same(remote,stored)){
        if(same(before,stored))target={...remote,active:Math.min(stored.active,remote.scenes.length-1)}
        else {target={...stored,id:crypto.randomUUID(),subject:stored.subject+' · 副本'};say('另一窗口也有修改，已保留两份方案')}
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
  function select(i:number){if(shots[i] && i!==p.active)commit({...stored,active:i})}
  function edit(project:Project,only?:number){
    commit(project.autoSelect===false?project:autoCast(project,items,{only}))
  }
  function materialChange(next:Project,before=p){
    remember({before,after:next});commit(next)
  }
  function cast(mode:'all'|'rotate'|'off'|'save'){
    const next=mode==='off'?withoutAuto(p):mode==='save'?p:
      autoCast(p,items,mode==='rotate'?{only:p.active,rotate:true}:{})
    if(mode==='rotate'&&next.scenes[p.active]===p.scenes[p.active]){
      say('没有更合适的替换项，已保留当前参考');return
    }
    materialChange(next,preview&&mode==='save'?stored:p)
    say(mode==='off'?'已关闭自动选材，保留手选和锁定项':mode==='rotate'?'已更换本镜未锁定的自动参考':
      '已保存全片选材，手选和锁定项保持不变')
  }
  function undoCast(){
    if(canUndo&&undo){commit({...undo.before,active:p.active});remember(undefined);say('已撤销上次选材')}
  }
  function lock(id:string){
    const refs=s.refs.map(r=>r.id===id&&r.auto?{...r,auto:{...r.auto,locked:!r.auto.locked}}:r)
    materialChange({...p,scenes:p.scenes.map((sc,i)=>i===p.active?{...sc,refs}:sc)})
  }
  function update(patch:Partial<Scene>){
    const changed={...p,scenes:p.scenes.map((x,i)=>i===p.active?{...x,passed:false,...patch}:x)}
    if(patch.refs)materialChange(changed)
    else edit(changed,p.active)
  }
  function add(items:LibraryItem[],mix?:string,fx?:FxOptions){
    const effects=items.filter(m=>codeOf(m.id))
    if(effects.length>1){say('每镜只渲染一套独立工程，请将其余特效分到相邻镜头。');return}
    const next=s.refs.filter(r=>!(effects.length&&codeOf(r.id))&&!items.some(m=>fxId(m.id)===r.id)&&(!mix||r.id!=='mix-note')&&
      (!r.auto||r.auto.locked||(!mix&&!items.some(m=>roles[m.category]===r.category))))
    next.push(...items.map(m=>{
      const ref=toRef(m)
      return ref.fx&&fx?{...ref,fx}:ref
    }))
    if(mix)next.push({id:'mix-note',category:'混搭',members:items.map(m=>fxId(m.id)),title:mix.slice(0,2)+'版调度',direction:mix,credit:'本机方案',source:'',rights:'参考',check:''})
    update({refs:next,skippedRefs:p.scenes[p.active].skippedRefs?.filter(id=>!items.some(m=>fxId(m.id)===id))})
    say('已用于第 '+pad(p.active+1)+' 镜 · '+s.title)
  }
  function remove(id:string){
    const inMix=s.refs.find(r=>r.id==='mix-note')?.members?.includes(id)
    update({refs:s.refs.filter(r=>r.id!==id&&(!inMix||r.id!=='mix-note')),
      skippedRefs:[...new Set([...(p.scenes[p.active].skippedRefs||[]),id])]})
    if(inMix)say('组合已改变，已撤下原混搭调度，其余参考保留')
  }
  function direct(patch:Pick<Partial<Project>,'lead'|'look'>) {
    edit({...p,...patch,scenes:p.scenes.map(x=>({...x,passed:false}))})
    say('全片意图已更新 · '+shots.length+' 镜待复核')
  }
  return {p,s,book,shots,commit,edit,update,select,add,remove,direct,failed,msg,say,candidates,preview,cast,lock,canUndo,undoCast}
}
type D=ReturnType<typeof useDesk>
export function DeskRail({d,pick}:{d:D;pick?:{count:number;on:boolean;toggle:()=>void}}){
  return <div className="dd dd-rail" role="group" aria-label="当前选材目标">
    <div className="ds-field">用于<Choices aria-label="调度到哪一镜" title={projectTitle(d.p)} value={d.p.active} onPick={next=>d.select(+next)}>{d.shots.map((s,i)=><option key={i} value={i}>镜 {pad(i+1)} · {s.title}</option>)}</Choices></div>
    {pick&&(pick.count>0||pick.on)&&<button className="dd-btn" aria-pressed={pick.on} onClick={pick.toggle}>{pick.on?<Check size={15}/>:<Focus size={15}/>}本镜推荐 {pick.count}</button>}
  </div>
}
export function UseInShot({d,item}:{d:D;item:LibraryItem}){
  const used=d.s.refs.some(r=>r.id===item.id)
  return <><button type="button" className="button" onClick={()=>d.add([item])}><Clapperboard size={16}/>{used?'更新第':'用于第'} {pad(d.p.active+1)} 镜</button>
    {item.category==='styles'&&<button className="button" onClick={()=>d.direct({look:toRef(item)})}>{item.id===d.p.look?.id?'已设为全片风格':'设为全片风格'}</button>}</>
}
function MethodInfo({c}:{c:Craft}){
  return <div className="dd-info">
    <CaseStudy craft={c}/>
    <p>{c.summary}</p>
    {[['何时用',c.when],['怎么拍',c.do],['怎么避坑',c.avoid],['场景示例',c.example],['如何验收',c.check]].map(([k,v])=><div key={k}><b>{k}</b><span>{v}</span></div>)}
    <a href={c.url} target="_blank" rel="noreferrer">{c.source} <ExternalLink size={14}/></a><small>资料供查阅，拍法、示例与检查项由刘量整理。</small>
  </div>
}
function ShotInspector({d,show,learn}:{d:D;show:(v:string)=>void;learn:(c:Craft)=>void}){
  const {p,s}=d
  const rule=reelFor(p.reelSkill)
  return <aside className="dd-panel">
    <section className="dd-intent">
      <div className="dd-line"><span className="dd-over">全片意图</span><button className="dd-text" onClick={()=>show('intent')}><Pencil size={14}/>编辑意图</button></div>
      <p>{p.goal||'填写你希望观众记住的那句话'}</p>
      <div className="dd-tone">{p.tone}</div>
      {rule&&<small className="dd-reel-origin">场景模板 · {rule.name}</small>}
      <div className="dd-wide">{s.through?<button onClick={()=>learn(methodFor(s.through!.id))}><BookOpen size={14}/>{s.through.name}</button>:<Link to="/library/all?type=methods&group=classic"><Plus size={14}/>全片手法</Link>}
        {p.look?<button onClick={()=>show('intent')}><Layers size={14}/>{p.look.title}</button>:<Link to="/library/styles"><Plus size={14}/>全片风格</Link>}</div>
    </section>
    <div className="dd-instruction">
      <div className="dd-line"><h3>镜 {pad(s.number)}　{s.title}</h3><button className="dd-text" onClick={()=>show('shot')}><Pencil size={14}/>改分镜</button></div>
      <button className="dd-skill" onClick={()=>learn(s.method)}><BookOpen size={16}/>{s.method.name}<ChevronRight size={15}/></button>
      {rule&&s.reelBeat?<DeskPanel className="dd-reel-source" label="对照模板" title={<> 对照模板第 {beatLabel(s.reelBeat,s.reelEnd)} {rule.unit}的拍法</>}>
        {rule.beats.slice(s.reelBeat-1,s.reelEnd).map((b,i)=><p key={i}><b>{b.task}</b>　{b.director} {b.camera} {b.motion} {b.sound} {b.cut}</p>)}
      </DeskPanel>:<p>{s.method.do}</p>}
      <div className="dd-pair"><Clapperboard size={16}/><b>目的</b><span>{s.purpose}</span></div>
      <div className="dd-pair"><Focus size={16}/><b>画面</b><span>{s.action}</span></div>
      <div className="dd-pair"><ScanEye size={16}/><b>机位</b><span>{s.camera}</span></div>
      {s.motion&&<div className="dd-pair"><Sparkles size={16}/><b>动效</b><span>{s.motion}</span></div>}
      <div className="dd-pair"><Volume2 size={16}/><b>声音</b><span>{s.sound}</span></div>
      <div className="dd-pair"><Scissors size={16}/><b>接续</b><span>{s.cut}</span></div>
      <div className="dd-test"><b>看样时问</b>{s.method.check}</div>
    </div>
    <button className="dd-checklink" onClick={()=>show('check')}><Check size={16}/>逐镜验收 <small>{d.shots.filter(x=>x.passed).length} / {d.shots.length}</small><ChevronRight size={16}/></button>
  </aside>
}
function IntentEditor({d,close}:{d:D;close:()=>void}){
  const [draft,write]=useState(()=>d.p)
  const pr=presetFor(draft.genre)
  const [seconds,setSeconds]=useState(String(draft.seconds))
  return <form className="dd-form" onSubmit={e=>{
    e.preventDefault()
    if(!draft.subject.trim()||!draft.goal.trim())return
    const changed=draft.subject!==d.p.subject||draft.goal!==d.p.goal
    const scenes=draft.scenes.map(x=>({...x,passed:false,...(changed && x.line===undefined?{line:''}:{})}))
    d.edit({...draft,...(changed?{productProfile:undefined,sourceIdea:undefined}:{}),seconds:Number(seconds),scenes});close();d.say('全片意图已更新，分镜待复核')
  }}>
    <label>主体或片名<input required maxLength={64} value={draft.subject} onChange={e=>write({...draft,subject:e.target.value})} placeholder="填写本次拍摄的主体或工作片名"/></label>
    <label>要让观众记住什么<textarea rows={2} required maxLength={300} value={draft.goal} onChange={e=>write({...draft,goal:e.target.value})} placeholder="观众看完能说出什么，或能完成哪一步？"/></label>
    <label>基调<input value={draft.tone} maxLength={100} onChange={e=>write({...draft,tone:e.target.value})}/></label>
    <div className="ds-field">贯穿全片的手法<Choices aria-label="全片手法" value={draft.lead||''} onPick={next=>write({...draft,lead:next||undefined})}><option value="">沿用片型原则</option>{crafts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Choices></div>
    {draft.look&&<button className="dd-text" type="button" onClick={()=>write({...draft,look:undefined})}>移除全片风格「{draft.look.title}」<X size={15}/></button>}
    <div className="dd-three">
      <label>总时长（秒）<input type="number" min={Math.max(3,Math.ceil(draft.scenes.length/2))} max={3600} required value={seconds} onChange={e=>{setSeconds(e.target.value);write({...draft,seconds:Number(e.target.value)})}}/></label>
      <div className="ds-field">画幅<Choices aria-label="画幅" value={draft.ratio} onPick={next=>write({...draft,ratio:next})}>{['16:9','9:16','1:1'].map(v=><option key={v}>{v}</option>)}</Choices></div>
      <div className="ds-field">帧率<Choices aria-label="帧率" value={draft.fps} onPick={next=>write({...draft,fps:+next})}>{[24,25,30,50,60].map(v=><option key={v}>{v}</option>)}</Choices></div>
    </div>
    <p>{pr.principle}</p>
    <button className="dd-btn hot" disabled={!draft.subject.trim()||!draft.goal.trim()}>{'应用全片意图'} <ArrowRight size={16}/></button>
  </form>
}
function EditShot({d,close}:{d:D;close:()=>void}){
  const {p,s}=d
  const [draft,write]=useState<Scene>(p.scenes[p.active])
  return <form className="dd-form" onSubmit={e=>{e.preventDefault()
    const retimed=p.scenes[p.active].weight!==draft.weight
    const scenes=p.scenes.map((x,i)=>i===p.active?{...draft,passed:false}:retimed?{...x,passed:false}:x)
    d.edit({...p,scenes},p.active);close()
  }}>
    <div className="dd-two">
      <div className="ds-field">本镜主导方法<Choices aria-label="本镜主导方法" value={draft.method} onPick={next=>write({...draft,method:next})}>{crafts.map(c=><option key={c.id} value={c.id}>{c.group} · {c.name}</option>)}</Choices></div>
      <label>时长权重（全片总长不变）<input type="number" min={1} max={200} step={1} required value={draft.weight||''} onChange={e=>write({...draft,weight:Number(e.target.value)})}/></label>
    </div>
    <p>{methodFor(draft.method).do}</p>
    {(draft.line??s.line).trim()&&<button type="button" className="dd-btn" onClick={()=>{
      const line=draft.line??s.line
      const lines=d.shots.map((x,i)=>i===p.active?line:x.line)
      write({...draft,...scriptCue(line,p.active,lines,p.genre),line})
    }}><RefreshCcw size={14}/>按本句重排下方指令</button>}
    {([['title','镜头名'],['line','文案或画面备注'],['purpose','叙事目的'],['action','主体与动作'],['camera','摄影与光影'],['motion','动效与落点'],['sound','声音'],['cut','与下一镜接续'],['check','验收条件']] as const).map(([k,label])=>
      <label key={k}>{label}<textarea rows={k==='title'?1:2} required={k!=='line'&&(k!=='motion'||!!p.reelSkill)} value={draft[k]??s[k]??''} onChange={e=>write({...draft,[k]:e.target.value})}/></label>)}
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
    <small>在本机整理分镜与参考，未附实拍片源。JSON 沿用剪辑工作室交接格式，交由{spec.owner==='liuliang-film'?'刘量电影制作':'刘量口播剪辑'}处理，成片再送审。</small>
  </div>
}
type OpenItem=(item:LibraryItem)=>void
function Picks({d,items,open}:{d:D;items:LibraryItem[];open:OpenItem}){
  const {s}=d
  const groups=d.candidates.filter(g=>g.category!=='director'||g.matches.length>0)
  const [next,change]=useState(0)
  return <section className="dd-picks">
    <div className="dd-line">
      <h2>为第 {pad(s.number)} 镜选材</h2>
      <div className="dd-actions">
        {d.canUndo&&<button className="dd-text" onClick={d.undoCast}><Undo2 size={14}/>撤销选材</button>}
        {s.refs.some(r=>r.auto&&!r.auto.locked)&&<button className="dd-btn" onClick={()=>d.cast('rotate')}><RefreshCcw size={14}/>换选本镜</button>}
        {groups.some(g=>g.matches.length>1)&&<button className="dd-text" onClick={()=>change(n=>n+1)}>换一批候选</button>}
        <Link className="dd-text" to="/library/all?recommended=1">全库推荐 <ArrowUpRight size={14}/></Link>
      </div>
    </div>
    {s.refs.length>0&&<div className="dd-bound"><strong>本镜参考</strong>{s.refs.map(r=><span key={r.id}>
      {items.some(x=>x.id===r.id)?<button onClick={()=>open(items.find(x=>x.id===r.id)!)}>{r.title}</button>:r.title}
      {r.fx&&<small>{r.fx.transparent?'透明叠加':'独立绘制'} · 可编辑</small>}{r.auto?<><small>自动 · {r.auto.reason}</small>
        <button type="button" aria-label={(r.auto.locked?'解锁 ':'锁定 ')+r.title} title={r.auto.locked?'解锁后允许自动替换':'锁定后不自动替换'}
          onClick={()=>d.lock(r.id)}>{r.auto.locked?<Lock size={14}/>:<LockOpen size={14}/>}</button></>:<small>手选</small>}
      <button aria-label={'移除本镜参考 '+r.title} onClick={()=>d.remove(r.id)}><X size={14}/></button>
    </span>)}</div>}
    <div className={'dd-sources'+(groups.length===5?' dd-sources-five':'')}>{groups.map(({category,matches})=>{
      const {m,why}=matches[next%matches.length]||{}
      const used=m&&s.refs.some(r=>r.id===m.id)
      const src=m?.preview?.posterUrl||m?.imageUrl
      const effects=category==='styles'&&m?.sourceCategory==='视频特效'
      const path=category==='director'?'/library/all?type=methods&group=practice':effects?'/library/styles?collection=video-effects':'/library/'+category
      return <article key={category}>
        <Link to={path}>{effects?'视频特效':roles[category]}<ArrowUpRight size={15}/></Link>
        {m?<div><button className="dd-source" onClick={()=>open(m)} aria-label={'查看推荐 '+m.name}>
          {codeOf(m.id)?<FxThumb id={m.id} reduced/>:src?<img alt="" loading="lazy" src={src}/>:<span className="dd-swatch"><Layers size={23}/></span>}
          <span><strong>{m.name}</strong><small>{why}</small></span>
        </button><button className="dd-add" title={used?'移出本镜':'用于本镜'} aria-pressed={used} aria-label={(used?'移出本镜 ':'用于本镜 ')+m.name} onClick={()=>used?d.remove(m.id):d.add([m])}>{used?<Check size={17}/>:<Plus size={17}/>}</button></div>:<Link to={path}>去库中挑选 <ArrowRight size={16}/></Link>}
      </article>
    })}</div>
  </section>
}
const modals:Record<string,string>={projects:'我的方案',intent:'全片意图',shot:'调整本镜',export:'导演执行单',check:'分镜验收'}
export function DirectorDesk({d,items,open,view='desk'}:{view?:'desk'|'templates';busy:boolean;d:D;items:LibraryItem[];open:OpenItem}){
  const go=useNavigate()
  const {p,book,commit}=d
  const list=book.projects.filter(q=>q.id==='director-scratch'?q.scenes.some(s=>s.refs.length||s.line)||!!q.subject:
    q.id!==q.genre||q.sourceIdea||q.copiedFromFilm||q.subject!==presetFor(q.genre).subject||q.goal!==presetFor(q.genre).goal)
  const workspace=view==='desk'&&list.some(q=>q.id===p.id)
  function copyPlan(copy:Project){
    commit(copy)
    d.say('已复制 '+copy.scenes.length+' 镜到新方案，原方案已保留')
    go('/library/director?view=desk')
  }
  const [planning,setPlanning]=useState(false)
  const [producing,setProducing]=useState(false)
  const [autoStart,setAutoStart]=useState<ProductionIntent&{projectId:string}>()
  const [photo,setPhoto]=useState<{id:string;subject:string;file:File}>()
  useEffect(()=>{if(photo&&(p.id!==photo.id||p.subject!==photo.subject))setPhoto(undefined)},[p.id,p.subject,photo])
  const [dialog,show]=useState('')
  const [method,learn]=useState<Craft|null>(null)
  useEffect(()=>{if(dialog||method)document.querySelector<HTMLElement>('.ds-editor')?.scrollIntoView?.({block:'start'})},[dialog,method])
  function close(){show('');learn(null)}
  const chooseProject=(v:string)=>{const value=book.projects.find(q=>q.id===v);if(value)commit(value)}
  return <div className="dd dt-workspace">
    <div className="dd-line dd-header">
      <nav className="dt-nav" aria-label="导演台视图">
        <Link aria-current={!workspace?'page':undefined} to="/library/director" onClick={close}>导演台首页</Link>
        <button type="button" className="dd-text" onClick={()=>{close();show('projects')}}>我的方案 · {list.length}</button>
      </nav>
      <div className="desk-section-title">
        <Link to="/library/all?type=methods"><BookOpen size={15}/>导演方法<ArrowUpRight size={14}/></Link>
        <Link to="/library/director?view=hy3d">产品建模与材质渲染<ArrowUpRight size={14}/></Link>
        <Link to="/library/director?view=workflow"><ScanEye size={15}/>广告技能流程</Link>
      </div>
    </div>
    <div hidden={!!(dialog||method)} className="ds-work">
      <DirectorPrompt project={workspace?p:undefined} activeId={p.id} onPlanning={setPlanning}
        producing={producing||!!autoStart} onReady={(project,cutout,intent)=>{
        setPhoto(cutout?{id:project.id,subject:project.subject,file:cutout}:undefined)
        d.edit(project)
        setAutoStart(intent?{...intent,projectId:project.id}:undefined)
        go('/library/director?view=desk',{replace:true})
      }}/>
      {workspace&&<>
      <section className="ds-project">
      <div className="dd-line dd-formats dt-edit">
        <div className="ds-title"><h2>{projectTitle(p)}</h2><small>{presetFor(p.genre).name}　·　{d.shots.length} 镜　·　{p.seconds} 秒　·　{p.ratio}　·　{p.fps} fps</small></div>
      <div className="dd-actions">
        <span className={d.failed?'dd-warn':'dd-muted'}>{d.failed?'存储空间不足，请导出备份':'本机自动保存'}</span>
        <button className="dd-btn" onClick={()=>show('export')}><FileText size={16}/>执行单</button>
      </div>
      </div>
      <FilmProduction p={p} incoming={photo?.id===p.id&&p.subject===photo.subject?photo.file:undefined} onRemove={()=>setPhoto(undefined)} planning={planning} onCopy={copyPlan}
        autoStart={autoStart} onLaunched={()=>setAutoStart(undefined)} onBusy={setProducing}/>

      </section>
      <div className="dd-main">
        <div className="ds-list"><div className="dd-line"><h3>分镜列表</h3><small>{pad(p.active+1)} / {pad(d.shots.length)}</small></div>
        <div className="dt-board">{d.shots.map((shot,i)=><button type="button" key={i} aria-pressed={p.active===i} onClick={()=>d.select(i)}>
          <span className="ds-index">{pad(i+1)}</span>
          <strong>{shot.title}</strong><small>{(shot.out-shot.at).toFixed(1)} 秒</small>
          <span className="ds-action">{shot.action}</span>
          <span className="ds-time">{shot.at.toFixed(1)} – {shot.out.toFixed(1)} s</span>
        </button>)}</div></div>
        <ShotInspector d={d} show={show} learn={learn}/>
      </div>
      <DirectorChecks project={p} onSelect={i=>d.select(i)}/>
      <DeskPanel label="本镜选材与参考" title={<> 本镜选材与参考</>}><Picks d={d} items={items} open={open} key={p.id+p.active+d.s.method.id}/></DeskPanel>
      </>}
    </div>
    {(dialog||method)&&<section className="ds-editor">
      <div className="dd-line"><h2>{method?.name||modals[dialog]}</h2><button className="dd-btn" onClick={close}>返回导演台</button></div>
      {dialog==='projects'&&<>{list.length?(
        <Choices panel aria-label={workspace?"切换导演方案":"打开导演方案"} disabled={!list.length} value={workspace?p.id:''} onPick={next=>{if(next){chooseProject(next);close();go('/library/director?view=desk')}}}>
          <option value="" disabled>我的方案 · {list.length}</option>
          {list.map(q=><option key={q.id} value={q.id}>{projectTitle(q)}</option>)}
        </Choices>
      ):<p>还没有保存的方案。输入品牌型号或一句话生成第一份方案。</p>}</>}
        {method&&<><MethodInfo c={method}/><div className="dd-actions">
          <button className="dd-btn" onClick={()=>{d.direct({lead:p.lead===method.id?undefined:method.id});close();go('/library/director?view=desk')}}>{p.lead===method.id?'取消全片手法':'贯穿全片'}</button>
          <button className="dd-btn hot" onClick={()=>{d.update({method:method.id});close();go('/library/director?view=desk');d.say('第 '+pad(d.s.number)+' 镜已应用「'+method.name+'」')}}>用于第 {pad(d.s.number)} 镜 <ArrowRight size={15}/></button></div></>}
        {dialog==='intent'&&<IntentEditor d={d} close={()=>{close();go('/library/director?view=desk')}}/>}
        {dialog==='shot'&&<EditShot d={d} close={close}/>}
        {dialog==='export'&&<ExportPanel d={d}/>}
        {dialog==='check'&&<Checks d={d}/>}
    </section>}
  </div>
}
