import {Choices} from './DeskControls'
import {ProductResearch,type ResearchHandle} from './ProductResearch'
import {direct,extract} from './productDirection'
import {ProductBrief} from './ProductBrief'
import {ProductAtlas} from './ProductAtlas'
import {useEffect,useRef,useState} from 'react'
import {SlidersHorizontal,Mic,Mountain,Clapperboard,Aperture,ArrowRight,ImagePlus,Loader2,Sparkles,X} from 'lucide-react'
import {copyStoryboard,presetFor,type Project} from './directorPlan'
import {presets} from './directorPresets'
import {productionRoute} from './productionRoute'
import './directorPrompt.css'

import {TemplatePlan,localPlan} from './SceneTemplates'
import {detectProduct,productRule} from './directorProducts'
import {crafts} from './directorCraft'
import {reelRules,type ReelSkill} from './reelSkills'
type Draft={reelSkill?:ReelSkill;prompt:string;genre:string;seconds:number;ratio:string;fps:number}
type Feedback={projectId?:string;error?:boolean;message:string}
const films='/liuliang/films'
const limit=1200
const timeout=240000
const hints:Record<string,string>={
  auto:'输入品牌和型号，或一句话描述你想拍的内容。',
  brand:'想拍哪款产品？可描述真实轮廓、材质、包装、已有素材和想让人记住的卖点。',
  product:'想演示哪项功能？说说操作前的困扰和完成后的变化。',
  story:'写下主角、目标和意外，或者只给导演一个故事开头。',
  travel:'想去哪里？描述一段旅程、时间和沿途想留住的瞬间。',
  talk:'想和谁聊什么？写下一个问题和想让观众带走的观点。'
}

async function read<T>(url:string,signal:AbortSignal,init?:RequestInit):Promise<T>{
  const res=await fetch(url,{...init,signal,cache:'no-store'})
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('本机导演服务尚未就绪，请刷新导演台。')
  const value=await res.json()
  if(!res.ok)throw Error(typeof value?.error==='string'?value.error:'生成分镜失败，请稍后重试。')
  return value
}

function readCutout(file:File){
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(Error('无法读取商品图，请重新选择。'))
    reader.onload=()=>resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}

async function generate(draft:Draft,signal:AbortSignal,cutout?:File){
  const payload=cutout?{...draft,cutoutData:await readCutout(cutout)}:draft
  if(signal.aborted)throw signal.reason
  const {csrf}=await read<{csrf:string}>(films,signal)
  if(!csrf)throw Error('请刷新页面，重新连接本机导演服务。')
  if(signal.aborted)throw signal.reason
  const {project,skill}=await read<{project:Project;skill:string}>(films+'/storyboard',signal,{
    method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(payload)
  })
  // Treat the response as a new project even if its ID happens to match a saved project.
  const fresh=copyStoryboard(project,'')
  delete fresh.copiedFromFilm
  if(!fresh.subject.trim()||skill!==productionRoute(fresh.genre).id||fresh.seconds!==draft.seconds||fresh.ratio!==draft.ratio||fresh.fps!==draft.fps||
     (draft.genre!=='auto'&&fresh.genre!==draft.genre))throw Error('生成结果与识别的片型或规格不一致，已保留原方案，请重试。')
  if(fresh.reelSkill?.id!==draft.reelSkill?.id||fresh.reelSkill?.version!==draft.reelSkill?.version)
    throw Error('生成结果缺少所选场景模板，已停止提交制作。请刷新后重试。')
  fresh.autoSelect=true
  return fresh
}

const modeNames={assembly:'多部件三维概念模型',box:'盒形三维模型',jar:'直筒罐三维模型',cutout:'商品正面合成',custom:'需实拍或专门建模'}
function ProductApproach({project}:{project:Project}){
  const profile=project.productProfile
  if(!profile||project.genre!=='brand')return null
  const {mode,aspect}=profile
  const field=(label:string,value:unknown)=><div><dt>{label}</dt><dd>{typeof value==='string'&&value.trim()?value:'待核对'}</dd></div>
  return <section className="dd-profile" aria-label="产品形态与拍法">
    <div className="dd-profile-title">
      <strong>产品形态与拍法</strong>
      <span>{profile.product||project.subject} · {profile.generator==='scene-v1'?'按产品编写三维场景和动效代码':mode==='custom'&&!profile.revision?'原分镜 · 制作时重新评估建模':modeNames[mode]}</span>

    </div>
    <dl className="dd-profile-grid">
      {field('轮廓',profile.silhouette)}
      {field('镜头',profile.camera)}
    </dl>
    <dl className="dd-profile-grid" id="dd-profile-more">
      {field('材质',profile.material)}
      {field('辨识点',profile.detail)}
      {field('动作',profile.action)}
      {field('布光',profile.lighting)}
      {field('声音',profile.sound)}
      {field('高宽比',Number.isFinite(aspect)&&aspect>0?'约 '+Number(aspect.toFixed(2))+' ∶ 1':undefined)}
      {field('依据与未知项',profile.evidence)}
    </dl>
    {mode==='custom'&&!!profile.revision&&<p className="dd-warn">已保留分镜。此拍法需要实拍或专门建模，单张商品图无法替代。</p>}
    {mode==='cutout'&&<p className="dd-warn">缺少素材时请保留产品原形，不套用其他模型。可在下方上传商品透明 PNG，仅合成正面。</p>}
    <small>文字推断和虚构概念仅供参考。现有 SKU 需按实物核对。</small>
  </section>
}

export function DirectorPrompt({activeId,project,onReady,onPlanning,producing}:{producing?:boolean;onPlanning?:(v:boolean)=>void;activeId:string;project?:Project;onReady:(project:Project,cutout?:File,intent?:import('./FilmProduction').ProductionIntent)=>void}){
  const [prompt,write]=useState('')
  const [sourceRead,setSourceRead]=useState(false)
  const [method,setMethod]=useState('auto')
  const sendingLocal=useRef(false)
  useEffect(()=>{sendingLocal.current=false},[activeId])
  const [cutout,pick]=useState<File>()
  const picker=useRef<HTMLInputElement>(null)
  const [page,setPage]=useState(project?'当前方案':'场景模板')
  useEffect(()=>setPage(project?'当前方案':'场景模板'),[project?.id])
  const [lead,setLead]=useState('')
  const [notes,setNotes]=useState({audience:'',message:'',source:'',avoid:''})
  const input=prompt.trim()
  const explicit=/剧情|故事短片|悬疑短片|微电影/.test(input)?'story':/口播|讲解稿|科普/.test(input)?'talk':/旅行纪实|旅行日记|游记|旅行片|旅游攻略/.test(input)?'travel':
    /品牌广告|广告片|广告大片|宣传片|广告$|\btvc\b/i.test(input)?'brand':/产品演示|功能演示|操作演示|使用教程|演示如何/.test(input)?'product':''
  const modelHint=input.length<=100&&!explicit&&/^[\p{L}\p{N} .+&'’()（）_/-]+$/u.test(input)&&/\d/.test(input)&&/[a-z]/i.test(input)&&!/(秒|分钟|帧|竖屏|横屏|拍|帮我|做一|生成|设计|展示|介绍|突出|如何|讲|的|广告|短片|视频|\b(?:make|show|create|ad|video)\b)/i.test(input)
  const productIntent=['brand','product'].includes(explicit)
  const [seconds,duration]=useState('30')
  const [manual,setManual]=useState<string[]>([])
  const parsed=extract(prompt)
  if(notes.message)parsed[4]=notes.message
  const values=manual.length?manual:parsed
  const [preview,viewTemplate]=useState('')
  const local=method==='local'||method==='auto'&&/^(?:按|用)?本地模板/.test(input)
  const activeGenre=explicit||((cutout||local||method==='ai'&&modelHint)?'brand':'auto')
  const available=['brand','product','auto'].includes(activeGenre)
  const hit=available?detectProduct(prompt):undefined
  const chosen=hit?.p
  const dynamic=available&&(productIntent||manual.length>0)&&values.some(Boolean)
  const plan=dynamic?direct(values,activeGenre==="product",+seconds>=5&&+seconds<=120?+seconds:30):undefined
  const rule=chosen&&['brand','product'].includes(activeGenre)?productRule(chosen,activeGenre):reelRules[activeGenre]
  const reelSkill:ReelSkill|undefined=rule?{id:rule.id,version:1}:undefined
  const canAttach=activeGenre==='auto'||activeGenre==='brand'
  const director=crafts.find(c=>c.id===lead)
  const autoAd=canAttach&&!manual.length&&!cutout&&!!prompt.trim()
  const idea=[prompt.trim(),!autoAd&&plan&&plan.brief+'。逐镜参考　'+plan.shots.map(s=>s.camera+' / '+s.motion+' / '+s.sound).join(' → '),notes.audience&&'目标受众　'+notes.audience,notes.message&&'核心信息　'+notes.message,notes.source&&'可用素材　'+notes.source,notes.avoid&&'避开　'+notes.avoid,director&&'导演手法　'+director.name+'　'+director.do].filter(Boolean).join('\n')
  useEffect(()=>{if(!canAttach)pick(undefined)},[canAttach])

  const [ratio,aspect]=useState('16:9')
  const [fps,rate]=useState(24)
  const [pending,wait]=useState(false)
  const lookup=useRef<ResearchHandle>(null)
  const [searching,setSearching]=useState(false)
  const research=available&&!cutout&&!local&&(method==='research'||method==='auto'&&modelHint)
  useEffect(()=>onPlanning?.(pending||searching),[pending,searching,onPlanning])
  useEffect(()=>{if(method==='research'&&(!available||cutout))setMethod('auto')},[method,available,cutout])
  const [elapsed,tick]=useState(0)
  const [note,notify]=useState<Feedback>()
  const current=useRef<AbortController>(undefined)
  const ready=useRef(onReady)
  // The full catalog can arrive while the model is writing. Use the latest matching callback.
  useEffect(()=>{ready.current=onReady},[onReady])
  useEffect(()=>()=>{const old=current.current;current.current=undefined;old?.abort()},[])
  useEffect(()=>{
    if(!pending)return
    const start=Date.now()
    const timer=window.setInterval(()=>tick(Math.floor((Date.now()-start)/1000)),1000)
    return ()=>window.clearInterval(timer)
  },[pending])
  const busy=pending||searching
  const validLength=Number.isInteger(+seconds)&&+seconds>=5&&+seconds<=120
  const valid=validLength&&input.length>=2&&idea.length<=limit&&(!research||input.length<=100)&&(!local||!!rule)
  async function submit(produce=false){
    if(!valid||busy||current.current||sendingLocal.current||produce&&producing)return
    if(local&&rule){
      sendingLocal.current=true
      try{
        const draft=localPlan(rule,idea,+seconds,fps,ratio,lead)
        if(produce)setSourceRead(false)
        onReady(draft,canAttach?cutout:undefined,produce?{oneClick:'local',videoRead:sourceRead}:undefined)
        notify({projectId:draft.id,message:produce?'本地分镜已保存，制作进度见下方。':'本地分镜已保存，未提交制作。'})
      }catch(e){
        sendingLocal.current=false
        notify({error:true,message:e instanceof Error?e.message:'本地模板起稿失败。'})
      }
      return
    }
    const controller=new AbortController()
    current.current=controller
    let timedOut=false
    const timer=window.setTimeout(()=>{timedOut=true;controller.abort()},timeout)
    tick(0);notify(undefined);wait(true)
    try{
      let target=activeGenre
      if(research){window.clearTimeout(timer);await lookup.current?.start(produce);return}
      if(target==='auto'&&!cutout&&method==='auto'){
        const {csrf}=await read<{csrf:string}>(films,controller.signal)
        if(!csrf)throw Error('请刷新页面，重新连接本机导演服务。')
        const {route}=await read<{route:string}>(films+'/versions',controller.signal,{
          method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({query:{intent:Array.from(input).slice(0,450).join("")}})})
        if(controller.signal.aborted)return
        if(route==='model'&&input.length>=2&&input.length<=100){window.clearTimeout(timer);await lookup.current?.start(produce);return}
        if(!presets.some(p=>p.id===route))throw Error('未能识别片型，请重试。')
        target=route
      }
      const matched=chosen&&['brand','product'].includes(target)?productRule(chosen,target):undefined
      const selected=matched?{id:matched.id,version:1 as const}:reelSkill||(reelRules[target]?{id:reelRules[target].id,version:1 as const}:undefined)
      const project=await generate({genre:target,...(selected?{reelSkill:selected}:{}),seconds:+seconds,ratio,fps,prompt:idea},controller.signal,canAttach?cutout:undefined)
      if(current.current!==controller||controller.signal.aborted)throw controller.signal.reason
      if(lead)project.lead=lead
      if(produce)setSourceRead(false)
      ready.current(project,project.genre==='brand'?cutout:undefined,produce?{oneClick:'ai',videoRead:sourceRead}:undefined)
      pick(undefined)
      notify({projectId:project.id,message:'已新建「'+project.subject+'」 · '+presetFor(project.genre).name+' · '+project.scenes.length+' 镜 · '+productionRoute(project.genre).name})
    }catch(e){
      if(current.current!==controller)return
      if(controller.signal.aborted)notify({error:timedOut,message:timedOut?'等候超过 4 分钟，请重试。原方案未改动。':'已取消等待。本机可能仍在生成，本次分镜不会保存或提交制作。'})
      else notify({error:true,message:e instanceof TypeError?'无法连接本机导演服务，请检查后重试。':e instanceof Error?e.message:'无法生成分镜，原方案未改动。'})
    }finally{
      window.clearTimeout(timer)
      if(current.current===controller){current.current=undefined;wait(false)}
    }
  }
  return <form className="dd-prompt" aria-label="导演方案" aria-busy={busy}
    onChange={()=>{if(note)notify(undefined)}}
    onSubmit={e=>{e.preventDefault();void submit()}}>
    <div className="dd-line dd-prompt-heading" id="product-skills" style={{scrollMarginTop:130}}>
      <label htmlFor="ll-shot-prompt"><Sparkles size={17}/>创作需求</label>
      <small aria-live="polite">{research?'品牌型号 · 联网查证并对比竞品':local?'本地模板起稿':activeGenre==='auto'?'自动识别片型与技能 · 使用当前账号额度':presetFor(activeGenre).name+' · '+productionRoute(activeGenre).name}</small>
    </div>
    <textarea id="ll-shot-prompt" aria-label="品牌型号或一句话需求" rows={2} required maxLength={limit} value={prompt}
      placeholder={chosen?'写下'+chosen.name+'的具体产品、希望观众看到的变化和手头素材。':hints[activeGenre]} onChange={e=>{
        const text=e.target.value
        write(text);setManual([])
        const length=text.match(/(?:^|[^\d.])(\d{1,3})\s*秒(?!钟?后)/)
        if(length&&+length[1]>=5&&+length[1]<=120)duration(length[1])
        const size=text.match(/(16:9|9:16|1:1|竖屏|横屏|方形画幅)/)
        if(size)aspect(size[1]==='竖屏'?'9:16':size[1]==='横屏'?'16:9':size[1]==='方形画幅'?'1:1':size[1])
        const speed=text.match(/(24|25|30|50|60)\s*(?:fps|帧每秒|帧\/秒)/i)
        if(speed)rate(+speed[1])
      }} disabled={busy}/>
    <div className="ds-field">生成方式<Choices aria-label="生成方式" value={method} disabled={busy} onPick={v=>{notify(undefined);setMethod(v)}}>
      <option value="auto">自动识别</option>
      <option value="ai">一句话 · AI 分镜</option>
      <option value="research" disabled={!available||!!cutout}>品牌型号 · 联网调研</option>
      <option value="local">本地模板起稿</option>
    </Choices></div>
    <div className="dd-prompt-controls">
      <section className="dd-prompt-options">
        <label><input aria-label="生成时长（秒）" type="number" required min={5} max={120} step={1}
          value={seconds} onChange={e=>duration(e.target.value)} disabled={busy}/> 秒</label>
        <b>画幅</b><Choices aria-label="生成画幅" value={ratio} onPick={next=>aspect(next)} disabled={busy}>
          {['16:9','9:16','1:1'].map(v=><option key={v}>{v}</option>)}
        </Choices>
        <b>帧率</b><Choices aria-label="生成帧率" value={fps} onPick={next=>rate(+next)} disabled={busy}>
          {[24,25,30,50,60].map(v=><option key={v} value={v}>{v} fps</option>)}
        </Choices>
        {!research&&canAttach&&<div className="dd-prompt-file">
          <input hidden type="file" ref={picker} accept="image/png" disabled={busy} onChange={e=>{
            e.stopPropagation()
            const file=e.target.files?.[0]
            e.target.value=''
            if(!file)return
            notify(undefined)
            if(file.type!=='image/png'||!file.size||file.size>4*1024*1024){
              pick(undefined)
              notify({error:true,message:'请选择不超过 4 MB 的透明 PNG 商品图。'})
              return
            }
            pick(file)
          }}/>
          <button type="button" className="dd-btn" disabled={busy} onClick={()=>picker.current?.click()}
            title="透明 PNG，最大 4 MB。分镜阶段只向 AI 发送轮廓数据与文字。">
            <ImagePlus size={15}/>{cutout?'换商品图':'附商品图'}
          </button>
        </div>}
      </section>
      {activeGenre!=='talk'&&<label><input type="checkbox" checked={sourceRead} onChange={e=>setSourceRead(e.target.checked)}/> 本次用 Video Read 联网读取候选片段和原声，用于选片与声画设计（上传片段，使用账户额度）</label>}
      <div className="dd-actions">
        {busy?<button type="button" className="dd-btn" onClick={()=>{current.current?.abort();lookup.current?.stop()}}><X size={15}/>取消等待</button>:<>
          {idea.length>limit*.8&&<small>{idea.length} / {limit}</small>}
          <button type="submit" className="dd-btn" disabled={!valid}>生成导演方案 <ArrowRight size={15}/></button>
          <button type="button" className="dd-btn hot" disabled={!valid||producing} onClick={()=>void submit(true)}>生成并制作 <ArrowRight size={15}/></button>
        </>}
      </div>
    </div>
    {producing&&<small>制作任务进行中，可继续生成导演方案。</small>}
    {!producing&&available&&!cutout&&<small>{local?'本地起稿，制作使用当前账号额度。':research?'联网参考图用于建模，调研与制作使用当前账号额度。':'AI 分镜与制作使用当前账号额度。'}合成后保留视频草稿。</small>}
    <ProductResearch key={input} query={input} handle={lookup} genre={activeGenre} seconds={+seconds} ratio={ratio} fps={fps} onBusy={setSearching} onSave={(p,researchId)=>{
      if(researchId)setSourceRead(false)
      ready.current(p,undefined,researchId?{oneClick:'research',researchId,videoRead:sourceRead}:undefined)
    }}/>
    {!research&&canAttach&&cutout&&<div className="dd-prompt-attachment">
      <button type="button" onClick={()=>pick(undefined)} disabled={busy} aria-label="移除商品图">
        <span>{cutout.name}</span><X size={14}/>
      </button>
      <small>分镜阶段仅将轮廓数据与文字交给 AI。启用 Video Read 时，上传的成片代理中会出现商品图。</small>
    </div>}
    {pending&&!searching?<div className="dd-prompt-result" role="status"><Loader2 size={15}/>
      {rule?'正在用「'+rule.name+'」改编分镜':'正在分析创意并编排分镜'} · {elapsed} 秒 · 请停留在分镜台。
    </div>:note&&(!note.projectId||note.projectId===activeId)?<div className="dd-prompt-result" role={note.error?'alert':'status'}>{note.message}</div>:
      !validLength?<small role="alert">请输入 5 到 120 之间的整数秒数。</small>:
      activeGenre==='talk'?<small>知识口播将生成剪辑执行单，制作视频需要实录片源。</small>:null}
    <nav className="ds-tabs" aria-label="导演工具">
      {[...(project?['当前方案']:[]),'场景模板','拍摄细节','产品技能'].map(t=><button type="button" key={t} aria-pressed={page===t} onClick={()=>setPage(t)}>{t}</button>)}
    </nav>
    {page==='场景模板'&&<section className="ds-templates">
      <div className="ds-strip"><strong>查看模板拍法</strong><small>仅供参考，生成时按输入内容自动匹配</small></div>
      <div className="ds-cards">{presets.map((g,i)=>{
        const r=reelRules[g.id]
        const Icon=[SlidersHorizontal,Mic,Mountain,Clapperboard,Aperture][i]
        return <button type="button" key={g.id} disabled={busy} aria-pressed={preview===g.id} onClick={()=>viewTemplate(g.id)}>
          <span className="ds-kind"><Icon size={20}/>{g.name}<em>0{i+1}</em></span><strong>{r.name}</strong><span>{r.method}</span>
          <span className="ds-beats" aria-hidden>{r.beats.map((_,j)=><i key={j}/>)}</span><small>{r.beats.length} 个步骤　·　{productionRoute(g.id).name}</small>
        </button>
      })}</div>
      {preview&&<TemplatePlan key={preview} rule={reelRules[preview]} seconds={validLength?+seconds:30}/>}
    </section>}
    {page==='拍摄细节'&&<section className="ds-settings">
      {available&&<ProductBrief values={values} update={v=>{
      if(v.length&&v[0]!==values[0]&&v.slice(1).every((x,i)=>x===values[i+1])){
        setManual([v[0],...extract(v[0]).slice(1)])
      }else setManual(v)
    }} busy={busy} plan={plan} seconds={+seconds>=5&&+seconds<=120?+seconds:30}/>}
    <section className="dt-intent">
      <strong>导演意图与限制{director?' · '+director.name:''}</strong>
      <div>
        <div className="ds-field">全片手法<Choices aria-label="全片手法" disabled={busy} value={lead} onPick={next=>setLead(next)}>
          <option value="">导演自动选择</option>{crafts.map(c=><option key={c.id} value={c.id}>{c.group} · {c.name}</option>)}
        </Choices></div>
        {([['audience','目标受众'],['message','核心信息'],['source','已有素材与证据'],['avoid','不出现的内容']] as const).map(([key,label])=>
          <label key={key}>{label}<input type="text" maxLength={200} disabled={busy} value={notes[key]} onChange={e=>setNotes({...notes,[key]:e.target.value})}/></label>)}
      </div>
      {director&&<p>{director.do}　核对　{director.check}</p>}
    </section>
    </section>}
    {page==='产品技能'&&<div id="category-atlas" style={{scrollMarginTop:130}}><ProductAtlas key={chosen?.id||'auto'} current={chosen?.id} mode={activeGenre} seconds={validLength?+seconds:30}/></div>}

    {project?.id===activeId&&<ProductApproach key={activeId} project={project}/>}
  </form>
}
