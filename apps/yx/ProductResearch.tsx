import {Choices} from './DeskControls'
import {useImperativeHandle,type Ref,useEffect,useState,useRef} from 'react'
import {Globe,ArrowUpRight} from 'lucide-react'
import {createProject,pad,type Project} from './directorPlan'
import './productResearch.css'
type Variant={name:string;generation:string;date:string;status:string;signal:string;evidence:string;url:string}
type Selection={market:string;checked:string;options:Variant[];selected:string;reason:string}
type Point={anchor:string;name:string;kind:string;source:number;fact:string;value:string;difference:string;expression:string;proof:string}
type Shot={stage:string;point:number;title:string;reason:string;action:string;camera:string;motion:string;sound:string;cut:string;check:string;weight:number;source:number}
type Result={researchId?:string;market?:{core:string;audience:string;source:number;anchor:string;decision:string;idea:string;limit:string;rivals:{model:string;fit:string;fact:string;url:string}[];alternatives:{name:string;reason:string}[]};model:string;query:string;genre:string;seconds:number;ratio:string;sources:{title:string;url:string;facts:string}[];images:{url:string;preview:string;index:number}[]
 plan:{points:Point[];shape:string;material:string;function:string;benefit:string;unknown:string;strategy:string;shots:Shot[]}}
const fields=[['shape','形态与结构'],['material','材质与反光'],['function','功能与参数'],['benefit','观众收益'],['unknown','待核实与补拍']] as const
export type ResearchHandle={start:(produce:boolean)=>Promise<void>;stop:()=>void}
export function ProductResearch({query,handle,seconds,ratio,fps,genre,onSave,onBusy}:{query:string;handle:Ref<ResearchHandle>;onBusy:(v:boolean)=>void;seconds:number;ratio:string;fps:number;genre:string;onSave:(p:Project,researchId?:string)=>void}){
 useImperativeHandle(handle,()=>({start:produce=>research(produce&&variant?variant.name:undefined,produce),stop:()=>ctrl.current?.abort()}))
 const [selection,select]=useState<Selection>()
 const [version,change]=useState('')
 const variant=selection?.options.find(v=>v.name===version)
 const [result,show]=useState<Result>()
 const [busy,wait]=useState(false)
 const [time,tick]=useState(0)
 const [note,say]=useState('')
 const [saved,mark]=useState(false)
 const ctrl=useRef<AbortController>(undefined)
 const scene=genre==='product'?'产品演示':'品牌广告'
 useEffect(()=>()=>ctrl.current?.abort(),[])
 useEffect(()=>{if(!busy)return;const timer=setInterval(()=>tick(t=>t+1),1000);return ()=>clearInterval(timer)},[busy])
 const valid=query.trim().length>=2&&query.trim().length<=100&&Number.isInteger(seconds)&&seconds>=5&&seconds<=120
 async function research(picked?:string,produce=false){
   if(ctrl.current)return
   if(!valid){say('请输入 2 到 100 字的品牌和型号，时长为 5 到 120 秒。');return}
   const c=new AbortController()
   ctrl.current=c
   onBusy(true);wait(true);tick(0);say('');show(undefined);mark(false)
   try{
    const root='/liuliang/films'
    const {csrf}=await (await fetch(root,{cache:'no-store',signal:c.signal})).json()
    if(!csrf)throw Error('请重新连接本机导演服务。')
    async function post(path:string,body:object){
      const r=await fetch(root+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body),signal:c.signal})
      const value=await r.json()
      if(!r.ok)throw Error(value.error||'查询未完成')
      return value
    }
    const input=query.trim()
    let choiceForSave=selection
    let target=picked
    if(!target){
      select(undefined);change('')
      const choice:Selection=await post('/versions',{query:input})
      choiceForSave=choice;select(choice);change(choice.selected);target=choice.selected
    }else change(target)
    const value=await post('/research',{query:input,version:target,seconds,ratio,genre:scene,...(produce?{oneClick:true}:{})})
    if(value.model!==target||value.query!==input||value.genre!==scene||value.seconds!==seconds||value.ratio!==ratio)
      throw Error('查询结果与当前版本或规格不一致，请重新查证。')
    if(!c.signal.aborted){save(value,choiceForSave,produce);show(value)}
   }catch(e){say(c.signal.aborted?'已停止等待。后台请求可能仍在完成，不会提交制作。':e instanceof Error?e.message:'请检查本机服务。')}
   finally{ctrl.current=undefined;onBusy(false);wait(false)}
 }
 const data=result?.query===query.trim()&&result.genre===scene&&result.seconds===seconds&&result.ratio===ratio?result:undefined
 const total=data?.plan.shots.reduce((n,s)=>n+s.weight,0)||1
 function save(d:Result,choice?:Selection,produce=false){
   const variant=choice?.options.find(v=>v.name===d.model)
   const p=d.plan
   const researchId=produce&&d.researchId&&/^[a-f0-9]{32}$/.test(d.researchId)?d.researchId:undefined
   onSave({...createProject(scene==='品牌广告'?'brand':'product',false),subject:d.model,goal:p.benefit,tone:p.strategy,seconds,ratio,fps,autoSelect:true,
    sourceIdea:[d.query,d.model,variant?.evidence,variant?.url,...(d.market?[d.market.core,d.market.audience,d.market.decision,d.market.limit,d.market.idea,...d.market.rivals.map(x=>[x.model,x.fit,x.fact,x.url].join("　")),...d.market.alternatives.map(x=>x.name+"　"+x.reason)]:[]),...p.points.map(x=>[x.name,x.fact,x.value,x.difference,x.expression,x.proof].join('　')),...fields.map(([k,label])=>label+'　'+p[k]),...d.sources.map((s,i)=>'['+(i+1)+'] '+s.url),...d.images.map(x=>'图'+x.index+' '+x.url)].join('\n'),
    scenes:p.shots.map((s,i)=>({title:s.title,purpose:p.points[s.point-1].name+' · '+s.stage+'　'+s.reason,line:'来源 '+s.source+'　'+d.sources[s.source-1].url,action:s.action,camera:s.camera,motion:s.motion,sound:s.sound,cut:s.cut,check:s.check+'　'+p.points[s.point-1].proof,refs:[],weight:s.weight,method:/光|材质/.test(s.title)?'light':i===0?'reveal':i===p.shots.length-1?'setup':'staging',phase:Math.round(3*i/(p.shots.length-1))}))},researchId)
   mark(true)
   if(produce&&!researchId)say('分镜已保存。未收到本次联网调研记录编号，无法提交制作，请重新查证。')
 }
 if(!busy&&!selection&&!note&&!data)return null
 return <section className="pr-direct" aria-label="联网产品导演">
  <header><Globe size={18}/><h3>品牌与型号</h3><small>{scene} · {seconds} 秒 · {ratio}</small></header>
  <small>查证版本与参数 → 对比竞品 → 确定核心卖点 → 生成分镜并保存。</small>
  {selection&&variant&&<section className="pr-choice">
   <header><strong>{version===selection.selected?'默认选择':'手动选择'}</strong>
    <Choices aria-label="切换产品版本" value={version} disabled={busy} onPick={next=>void research(next)}>
     {selection.options.map(v=><option value={v.name} key={v.name}>{v.name} · {v.status}</option>)}
    </Choices><small>{selection.market} · {selection.checked}</small></header>
   <p>{version===selection.selected?selection.reason:'已按手选版本重新查证。'}。</p>
   <p><b>{variant.status} · {variant.signal}</b>　{variant.evidence}　<a href={variant.url} rel="noreferrer" target="_blank">查看官方依据 ↗</a></p>
   <section><strong>候选版本与选择依据 · {selection.options.length}</strong>
    {selection.options.map(v=><p key={v.name}><a href={v.url} target="_blank" rel="noreferrer">{v.name} ↗</a>　{v.date} · {v.status} · {v.signal}　{v.evidence}</p>)}
   </section>
   <small>切换版本将重新查图、编排并另存方案，使用当前账号额度。重新生成导演方案可恢复自动选择。</small>
  </section>}
  {busy&&<p role="status">{version?'正在核对「'+version+'」的产品图与参数，联网比较竞品后设计分镜':'正在查证官网在售代际及主推配置'}，已等待 {time} 秒。请保持页面打开。</p>}
  {note&&<p role="alert">{note}</p>}
  {result&&!data&&<small>查询条件已变，请重新查证。</small>}
  {data&&<>
   <h2>{data.model}</h2>
   {data.market&&<section className="pr-points">
    <header><h3>竞品对比 · 为什么主打这一点</h3><small>本品与 {data.market.rivals.length} 款替代产品</small></header>
    <p>{data.market.audience}</p>
    <div className="pr-point-grid">
     <section className="pr-point"><b>本品 · {data.model}</b><h3>{data.market.core}</h3><a href={data.sources[data.market.source-1].url} target="_blank" rel="noreferrer">{data.market.anchor} · 本品依据 ↗</a></section>
     {data.market.rivals.map(x=><section className="pr-point" key={x.model}><b>{x.model}</b><p>{x.fit}</p><a href={x.url} target="_blank" rel="noreferrer">{x.fact} ↗</a></section>)}
    </div>
    <p><b>选它的理由</b>　{data.market.decision}</p>
    <p><b>比较边界</b>　{data.market.limit}</p>
    {data.market.alternatives.map(x=><p key={x.name}><b>未选 · {x.name}</b>　{x.reason}</p>)}
    <p><b>创意主线</b>　{data.market.idea}</p>
   </section>}
   <section className="pr-points" aria-label="卖点与镜头对应关系">
    <header><h3>每个卖点怎么拍</h3><small>{data.plan.points.length} 项卖点 · {data.plan.shots.length} 镜　点击镜号查看调度</small></header>
    <p>{data.plan.strategy}</p>
    <div className="pr-point-grid">{data.plan.points.map((point,i)=>{
     const linked=data.plan.shots.map((s,n)=>({s,n})).filter(x=>x.s.point===i+1)
     return <section key={i} className="pr-point">
      <small>{pad(i+1)}　{point.kind}　·　{(linked.reduce((v,x)=>v+x.s.weight,0)*seconds/total).toFixed(1)} 秒</small>
      <h3>{point.name}</h3><p>{point.value}</p><p><b>镜头必须拍到</b>　{point.anchor}</p>
      <a href={data.sources[point.source-1].url} target="_blank" rel="noreferrer">[{point.source}] {point.fact} ↗</a>
      <p><b>换产品要重拍什么</b>　{point.difference}</p>
      <p><b>怎么拍</b>　{point.expression}</p>
      <div>{linked.map(({s,n})=><button key={n} type="button" data-proof={s.stage==='验证'} onClick={()=>document.getElementById('product-shot-'+n)?.focus()}>镜 {pad(n+1)} · {s.stage}　{s.title}</button>)}</div>
      <p><b>怎么验证</b>　{point.proof}</p>
     </section>
    })}</div>
   </section>
   <div className="pr-images">{data.images.map(x=><a key={x.url} href={x.url} target="_blank" rel="noreferrer"><img alt={data.model+' 产品图 '+x.index} src={x.preview}/><small>图 {x.index}　原图 ↗</small></a>)}</div>
   <small>公开图片仅作分析参考，商用授权待核实。</small>
   {data.sources.map((s,i)=><div key={i}><a href={s.url} target="_blank" rel="noreferrer">[{i+1}] {s.title}<ArrowUpRight size={14}/></a><p>{s.facts}</p></div>)}
   <div className="pr-facts">{fields.map(([k,label])=><div key={k}><b>{label}</b><p>{data.plan[k]}</p></div>)}</div>
   <h3>导演构思 · {data.plan.shots.length} 镜</h3>
   <div className="pb-list">{data.plan.shots.map((s,i)=><article key={i} tabIndex={-1} id={'product-shot-'+i}><small>{data.plan.points[s.point-1].name}　·　{s.stage}</small><strong>{pad(i+1)}　{s.title.replace(/^\d+[｜|、.\s]+/,'')}　{(s.weight*seconds/total).toFixed(1)}s</strong>
    <p>{s.reason} <a href={data.sources[s.source-1].url} target="_blank" rel="noreferrer">[{s.source}] ↗</a></p>
    {[['调度',s.action],['摄影',s.camera],['动效',s.motion],['声音',s.sound],['接续',s.cut],['验收',s.check]].map(([k,v])=><p key={k}><b>{k}</b>　{v}</p>)}</article>)}</div>
   {saved&&<small role="status">已保存到我的方案</small>}
  </>}
 </section>
}
