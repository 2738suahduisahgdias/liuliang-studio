import {useState} from 'react'
import {Aperture,Car,ChefHat,ChevronRight,Diamond,Factory,Headphones,Home,MonitorSmartphone,ScanLine,Shirt,Sofa,Sparkles} from 'lucide-react'
import {products,names} from './directorProducts'
import {createProject,pad,presetFor,type Project} from './directorPlan'
import type {ReelRule} from './reelSkills'

const icons:Record<string,typeof Car>={vehicle:Car,electronics:Headphones,software:MonitorSmartphone,appliance:Home,food:ChefHat,beauty:Sparkles,fashion:Shirt,furniture:Sofa,industrial:Factory,jewelry:Diamond}
export const scenarios=['brand','product','talk','travel','story']
export function TemplateChoices({genre,choose,category,change,busy,matched}:{genre:string;choose:(g:string)=>void;category:string;change:(id:string)=>void;busy:boolean;matched?:string}){
  return <section className="dt-choices" aria-label="场景与产品技能">
    <div className="dt-types" aria-label="场景模板">
      <b>场景</b>
      {['auto',...scenarios].map(k=><button type="button" disabled={busy} key={k} aria-pressed={k===genre} onClick={()=>choose(k)}>{k==='auto'?'自动识别':presetFor(k).name}</button>)}
    </div>
    {['brand','auto','product'].includes(genre)&&<div className="dt-types dt-categories">
      <b>产品</b>
      <button type="button" disabled={busy} aria-pressed={!category} onClick={()=>change('')}><ScanLine size={15}/>自动匹配</button>
      {products.map(p=>{const Icon=icons[p.id];return <button type="button" disabled={busy} key={p.id} aria-pressed={p.id===category} data-match={!category&&matched===p.id||undefined} onClick={()=>change(p.id)}>
        <Icon size={15}/>{names[p.id]}</button>})}
      <button type="button" disabled={busy} aria-pressed={category==='generic'} onClick={()=>change('generic')}>通用</button>
    </div>}
  </section>
}
export function TemplatePlan({rule,seconds,match}:{rule:ReelRule;seconds:number;match?:string}){
  const [index,pick]=useState(0)
  const [scope,view]=useState<'shot'|'all'>('shot')
  const p=products.find(x=>rule.id.endsWith('/'+x.id))
  const beat=rule.beats[index]||rule.beats[0]
  const cells=scope==='all'?[['导演',rule.method],['摄影',rule.camera],['动效',rule.motion],['声音',rule.sound],...(p?[['识别',p.identify],['材质',p.material],['证据',p.evidence],['避免',p.avoid]]:[['改编',rule.adapt]])]:
    [['调度',beat.director],['摄影',beat.camera],['动效',beat.motion],['声音',beat.sound],['接续',beat.cut]]
  const total=rule.beats.reduce((a,b)=>a+b.weight,0)
  return <section className="dt-detail" aria-label="导演模板拆解">
    <div className="dt-head"><div><small>{match?'匹配到「'+match+'」':'当前模板'}　/　{rule.beats.length} 步</small>
      <h2>{rule.name}</h2></div>
      <div><button type="button" aria-pressed={scope==='shot'} onClick={()=>view('shot')}>分镜拆解</button><button type="button" aria-pressed={scope==='all'} onClick={()=>view('all')}>全片策略</button></div>
    </div>
    <p>{p?(rule.genre==='product'?p.demoIntent:p.intent):rule.method}</p>
    <div className="dt-plan">
      <div className="dt-steps">{rule.beats.map((b,i)=><button key={i} type="button" aria-pressed={i===index&&scope==='shot'} onClick={()=>{pick(i);view('shot')}}>
        <small>{pad(i+1)}</small><b>{b.task}</b><small>{(seconds*b.weight/total).toFixed(1)}s</small><ChevronRight size={14}/></button>)}</div>
      <div className="dt-notes">
        <h3><Aperture size={17}/>{scope==='all'?'全片策略':beat.task}</h3>
        <dl>{cells.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
    </div>
    <small>按 {seconds} 秒估算节奏，短时长自动合并相邻任务。{p?.evidence||rule.adapt}</small>
  </section>
}
export function localPlan(rule:ReelRule,idea:string,seconds:number,fps:number,ratio:string,lead:string):Project{
  const p=createProject(rule.genre,false)
  const rows=rule.beats.map((b,i)=>({a:i+1,z:i+1,weight:b.weight,b}))
  const n=Math.min(rows.length,12,Math.max(3,Math.floor(seconds/2.2+.5)))
  while(rows.length>n){
    let at=1
    for(let i=2;i<rows.length-2;i++)if(rows[i].weight+rows[i+1].weight<=rows[at].weight+rows[at+1].weight)at=i
    const [x,y]=rows.splice(at,2)
    rows.splice(at,0,{a:x.a,z:y.z,weight:x.weight+y.weight,b:x.weight>=y.weight?x.b:y.b})
  }
  const sum=rows.reduce((a,r)=>a+r.weight,0)
  const scenes=rows.map(({a,z,b,weight},i)=>({title:b.task,purpose:b.task,line:b.director,action:b.director,camera:b.camera,
    sound:b.sound,motion:b.motion,cut:b.cut,check:'核对「'+b.task+'」能否从画面或声音判断。',refs:[],reelBeat:a,reelEnd:z,
    method:i===0?'reveal':i===n-1?'setup':/光|质地|材质/.test(b.task)?'light':/接|切/.test(b.task)?'match':'staging',
    weight:n===3?[30,39,31][i]:Math.min(180,Math.max(1,Math.round(100*weight/sum))),phase:Math.round(3*i/(n-1))}))
  return {...p,subject:idea.split(/[，。\n]/)[0].slice(0,62)||rule.name,goal:rule.method,tone:rule.camera,autoSelect:true,
    sourceIdea:idea,ratio,fps,seconds,scenes,lead:lead||'objective',reelSkill:{id:rule.id,version:1}}
}
