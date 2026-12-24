import {codeOf,spec,options,type FxOptions} from './video-fx/options'
import {productionRoute} from './productionRoute'
import type { LibraryItem, WhiteModel, LocalCandidate } from '@/pages/materialLibraryData'
import {scriptCue} from './scriptDirection'
import {crafts} from './directorCraft'
import {caseWords} from './directorCases'
import {presets,productDraft,sampleLines} from './directorPresets'
import rain from './示例/雨夜月台-导演执行单.json'

export const roles = {'camera-light':'运镜光影',motion:'动效设计',styles:'视觉风格',engineering:'工程模板',director:'导演手法',identity:'形象'}
export const libraries = ['camera-light','motion','styles','engineering'] as const
export const pad=(n:number)=>String(n).padStart(2,'0')
export const clock=(t:number)=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))
export type Ref={id:string;fx?:FxOptions;category:string;title:string;direction:string;source:string;credit:string;rights:string;check:string;params?:WhiteModel;members?:string[]
  auto?:{reason:string;locked?:boolean}
}
import {beatLabel,checkReel,reelFor,type ReelSkill} from './reelSkills'
export type Scene={
  motion?:string;reelBeat?:number;reelEnd?:number
  phase:number; weight:number; method:string; keywords?:string[]; line?:string; title?:string; purpose?:string; action?:string; camera?:string; sound?:string; cut?:string; check?:string
  refs:Ref[]; passed?:boolean; skippedRefs?:string[]
}
export type ProductProfile={
  generator?:'scene-v1'
  product:string;silhouette:string;material:string;detail:string;action:string;camera:string;lighting:string;sound:string;evidence:string
  mode:'box'|'jar'|'assembly'|'cutout'|'custom';aspect:number;revision?:number
}
export type Project={reelSkill?:ReelSkill;productProfile?:ProductProfile;id:string;lead?:string;look?:Ref;genre:string;subject:string;goal:string;tone:string;seconds:number;ratio:string;fps:number;scenes:Scene[];active:number;autoSelect?:boolean;copiedFromFilm?:string;sourceIdea?:string}
export type Desk={projects:Project[];id:string}
export const bookKey='ll-director-desk-v1'
export const presetFor=(id:string)=>presets.find(p=>p.id===id) || presets[0]
function baseProject(genre:string,example:boolean):Project{
  const p=presetFor(genre)
  return {id:example?p.id:crypto.randomUUID(),genre:p.id,subject:example?p.subject:'',goal:example?p.goal:'',tone:p.tone,
    seconds:p.id==='product'?15:30,ratio:'16:9',fps:30,active:0,
    scenes:p.beats.map((b,phase)=>({phase,weight:b.weight,method:b.method,refs:[]}))}
}
export function createProject(genre:string,example=true):Project{
  const project=baseProject(genre,example)
  if(example&&project.genre==='product'){
    project.seconds=23
    project.fps=24
  }
  if(example&&project.genre==='story'){
    const {lead,shots}=rain.direction
    project.lead=lead.id
    project.scenes[1].camera=shots[1].camera
    project.scenes[2].action=shots[2].action
    project.scenes.forEach((s,i)=>{s.refs=shots[i].refs.map(r=>({...r}))})
  }
  return project
}
// 导入定制片的调度快照。保留出片时的选材，不沿用原工程 ID、验收状态或定制渲染入口。
export function copyStoryboard(raw:Project,film:string):Project{
  const text=(v:unknown)=>typeof v==='string'
  const validRef=(r:Ref)=>r&&[r.id,r.title,r.direction,r.category].every(text)
  if(!raw||!presets.some(g=>g.id===raw.genre)||![raw.subject,raw.goal,raw.tone].every(text)||
    ![24,25,30,50,60].includes(raw.fps)||!['16:9','9:16','1:1'].includes(raw.ratio)||
    !Number.isFinite(raw.seconds)||raw.seconds<1||raw.seconds>3600||raw.look&&!validRef(raw.look)||
    !Array.isArray(raw.scenes)||!raw.scenes.length||raw.scenes.length>80||
    !raw.scenes.every(s=>s&&[0,1,2,3].includes(s.phase)&&Number.isFinite(s.weight)&&s.weight>0&&
      crafts.some(m=>m.id===s.method)&&Array.isArray(s.refs)&&s.refs.every(validRef)&&
      [s.title,s.line,s.action,s.purpose,s.sound,s.motion,s.camera,s.cut,s.check].every(x=>x==null||text(x))&&
      [s.keywords,s.skippedRefs].every(x=>x==null||Array.isArray(x)&&x.every(text))))
    throw Error('该版本的分镜数据不完整，当前方案未改动。')
  checkReel(raw)
  return {...raw,id:crypto.randomUUID(),active:0,copiedFromFilm:film,autoSelect:raw.autoSelect??true,
    scenes:raw.scenes.map(s=>({...s,passed:false}))}
}
export function readDesk():Desk {
  try {
    const s:Desk=JSON.parse(localStorage.getItem(bookKey)||'null')
    if(s?.projects?.some(p=>p.id===s.id) && s.projects.every(p=>presets.some(v=>v.id===p.genre)&&p.scenes[p.active]&&p.scenes.every(x=>x.phase>=0&&x.phase<4&&x.weight>0&&Array.isArray(x.refs)))){
      // 只更新未编辑的旧示例，保留当前选择及所有自定义内容。
      const old=s.projects.find(p=>p.id==='story')
      if(old&&JSON.stringify({...old,active:0})===JSON.stringify(baseProject('story',true))){
        Object.assign(old,createProject('story'),{active:old.active})
      }
      const product=s.projects.find(p=>p.id==='product'&&p.genre==='product')
      if(product){
        const legacy={...baseProject('product',true),subject:'人声降噪开关',goal:'用同一句原声，听清风扇声和人声各有什么变化'}
        if(JSON.stringify({...product,active:0})===JSON.stringify(legacy)){
          Object.assign(product,createProject('product'),{active:product.active})
        }
      }
      return s
    }
  } catch { /* Local storage may be disabled. */ }
  return {projects:presets.map(v=>createProject(v.id)),id:presets[0].id}
}
export function newScript(genre:string,script:string) {
  const base=createProject(genre,false)
  const lines=script.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
  if(!lines.length) return base.scenes
  const count=Math.max(4,lines.length)
  return Array.from({length:count},(_,i)=>{
    const phase=Math.round(i*3/(count-1))
    const index=lines.length>=4?i:lines.findIndex((_,k)=>Math.round(k*3/Math.max(1,lines.length-1))===i)
    const line=lines[index]||''
    return {...base.scenes[phase],...scriptCue(line,index,lines,genre),line,weight:line?Math.min(110,line.length+10):10}
  })
}
export function searchCrafts(query:string,group='全部'){
  const words=query.toLowerCase().trim().split(/\s+/)
  return crafts.filter(c=>(group==='全部'||group===c.group)&&words.every(t=>[c.name,c.summary,c.terms,c.do,c.when,c.example,c.source,caseWords(c.id)].join(' ').toLowerCase().includes(t)))
}
export const methodFor=(id:string)=>crafts.find(c=>c.id===id)||crafts[0]
export function makeShots(p:Project){
  const preset=presetFor(p.genre)
  const sample=p.id===p.genre&&p.subject===preset.subject&&p.goal===preset.goal
  const frames=Math.round(p.seconds*p.fps)
  const total=p.scenes.reduce((v,s)=>v+s.weight,0)
  let acc=0,start=0
  const fill=(s:string)=>s.replace(/\{主体\}|\{目标\}/g,key=>key==='{主体}'?(p.subject.trim()||'主体'):(p.goal.trim()||'待明确的结论'))
  return p.scenes.map((s,i)=>{
    const beat=preset.beats[s.phase],method=methodFor(s.method)
    const enter=start
    acc+=s.weight
    // Reserve one frame per shot, apportion the rest by cumulative weight to avoid drift.
    start=i+1+Math.round(acc/total*(frames-p.scenes.length))
    const draft=sample&&p.genre==='product'?productDraft[s.phase]:undefined
    const field=(k:'title'|'purpose'|'action'|'camera'|'sound'|'cut'|'check')=>s[k]??draft?.[k]??fill(beat[k])
    const line=s.line??(sample?sampleLines[p.genre]?.[s.phase]:'')??''
    const lead=p.lead?methodFor(p.lead):undefined
    const through=lead&&{id:lead.id,name:lead.name,do:lead.do,avoid:lead.avoid,check:lead.check,source:lead.source,url:lead.url}
    return {through,look:p.look,number:i+1,phase:s.phase,startFrame:enter,endFrame:start,at:enter/p.fps,out:start/p.fps,seconds:(start-enter)/p.fps,
      ...(s.motion?{motion:s.motion}:{}),...(s.reelBeat?{reelBeat:s.reelBeat,reelEnd:s.reelEnd}:{}),
      title:field('title'),purpose:field('purpose'),line,action:field('action'),camera:field('camera'),sound:field('sound'),cut:field('cut'),
      method,check:field('check'),passed:!!s.passed,refs:s.refs,keywords:[...new Set([...(s.keywords||[]),...beat.keywords])]}
  })
}
export type Shot=ReturnType<typeof makeShots>[number]
export function parameters(w:WhiteModel) {
  return [w.duration==null?'':'时长 '+w.duration+' 秒', w.delay==null?'':'延迟 '+w.delay+' 秒',w.distance==null?'':'幅度 '+w.distance+' px',
    w.direction&&w.direction!=='暂未整理'?'方向 '+w.direction:'',w.easing&&w.easing!=='暂未整理'?'缓动 '+w.easing:''].filter(Boolean).join('，')
}
export function editedPrompt(w:WhiteModel){
  return [w.skeleton,parameters(w),w.skin].filter(Boolean).join('。').replace(/。+/g,'。')
}
export function toRef(m:LibraryItem):Ref {
  const code=codeOf(m.id)
  if(code){
    const {row}=spec(code)
    return {id:row.id,category:'视频特效',title:row.name,credit:'本机独立工程 '+code,source:'eng-riemann-'+code,
      direction:'调用可编辑特效工程绘制「'+row.method+'」，按本镜长度适配，保留原声。',fx:options(code),
      rights:'本机绘制，参考原片商用授权未核实',check:'核对场景数据、标记位置和文字，确认主体可见。'}
  }
  return {id:m.id,category:roles[m.category],title:m.name,source:m.sourceUrl||m.specUrl||'',credit:m.source,
    rights:m.engineering?.license||m.lens?.license||m.shotcraft?.license||'仅作参考，复用前核对来源与授权',
    direction: /gaussian blur|高斯模糊/i.test(m.name)?'将高斯模糊限制在非主体区域，主体、文字和关键动作保持清晰。':(m.director?.do?.join('。')||m.whiteModel?.skeleton||m.prompt||m.summary).slice(0,650),
    check:m.director?.check.join('。')||'',params:m.whiteModel}
}
const methodKeywords:Record<string,string[]> = {
  objective:['特写','强调'],pov:['主观','跟拍'],reveal:['遮罩显现','焦点转移'],setup:['匹配','转场'],
  blocking:['跟拍','横移'],acting:['特写','反应'],axis:['过肩','固定'],staging:['纵深','全景'],
  framing:['构图','特写'],light:['轮廓光','侧光'],move:['推镜头','推进'],sound:['波形','音频'],
  match:['匹配','转场'],montage:['快切','拼贴'],rhythm:['卡拍','交错动画'],bridge:['声音','转场']
}
export function recommendations(items:LibraryItem[],s:Shot,genre:string) {
  const cues=[...(methodKeywords[s.method.id]||[]),...(s.through?methodKeywords[s.through.id]||[]:[])]
  const terms=[...new Set([...cues,...s.keywords])]
  return libraries.map(category=>{
    const matches=items.filter(m=>m.category===category&&m.sourceCategory!=='自定义动效').map(m=>{
      const name=m.name.toLowerCase()
      let score=0,why=''
      const manual=genre==='talk'?['口播']:genre==='product'?['产品讲解','产品演示']:genre==='travel'?['旅行','风景']:genre==='brand'?['产品','品牌']:['电影','胶片']
      ;[...terms,...manual].forEach((t,k)=>{
        const term=t.toLowerCase()
        const points=(name===term?100:name.includes(term)?(cues.includes(t)?86:70):0)-k
        if(points>score){score=points;why=t}
      })
      return {m,score,why}
    }).filter(v=>v.score>0).sort((a,b)=>b.score-a.score)
    return {category,matches}
  })
}
export const range=(s:Shot)=>s.at.toFixed(2)+'–'+s.out.toFixed(2)+' 秒'
export const projectTitle=(p:Project)=>p.subject.trim()||'未命名'+presetFor(p.genre).name
function globalNotes(s:Shot){
  return [s.through?'全片手法　'+s.through.name+'　'+s.through.do+'　避免　'+s.through.avoid+'　复核　'+s.through.check+'　'+s.through.source+'　'+s.through.url:'',
    s.look?'全片风格　'+s.look.title+'　'+s.look.direction+'　'+s.look.credit+'　'+s.look.source+'　'+'#'+s.look.id:''].filter(Boolean)
}
export function shotText(s:Shot,standalone=true){
  return [
    '镜 '+pad(s.number)+'　'+s.title+'　'+range(s)+'　['+s.startFrame+', '+s.endFrame+') 帧',
    ...(standalone?globalNotes(s):[]),
    '目的　'+s.purpose,s.line&&'文案 / 画面备注　'+s.line,
    '调度　'+s.action,'摄影　'+s.camera,s.motion&&'动效　'+s.motion,s.reelBeat&&'对应模板步骤　'+beatLabel(s.reelBeat,s.reelEnd),'声音　'+s.sound,'接续　'+s.cut,
    s.method.name+'　'+s.method.do,'避免　'+s.method.avoid,
    ...s.refs.flatMap(r=>[r.category+' · '+r.title+'　'+r.direction+(r.params?'　'+parameters(r.params):''),r.auto?'选材依据　'+r.auto.reason+(r.fx?'。用本机工程独立绘制。':'。只借鉴方法，不使用示例媒体。'):'','来源　'+r.credit+'　'+r.source+'　'+'#'+r.id]),
    (s.passed?'[已核对] ':'[待核对] ')+[s.check,s.method.check,...s.refs.map(r=>r.check)].filter(Boolean).join('　')
  ].filter(Boolean).join('\n')
}
export function handoff(p:Project){
  const shots=makeShots(p),pr=presetFor(p.genre),owner=productionRoute(p.genre).id
  const checks=shots.filter(s=>s.passed).length
  const technique=reelFor(p.reelSkill)
  const request=[
    ...(technique?['场景模板　'+technique.name+' · '+(technique.id.startsWith('product/')?'liuliang-product-director':'liuliang-reel')+' v1',technique.method,technique.camera,technique.motion,technique.sound,technique.adapt]:[]),
    '导演执行单　'+projectTitle(p)+' · '+pr.name,
    '观众要记住　'+(p.goal.trim()||'待填写'),'基调　'+p.tone,'全片原则　'+pr.principle,
    p.ratio+'　'+p.seconds+' 秒　'+p.fps+' fps　出帧不含在本镜内。'+(p.ratio==='9:16'?'竖幅重新构图，主体和字幕避开边缘控件。':'核对画幅内的视线、留白与字幕。'),
    '交给 '+owner+' 制作，交给 liuliang-review 复核。先核对原片和原声。'+(p.genre==='talk'?'原词与原声优先，镜头时长按实录调整。':'以真实素材和确认版时间线为准。'),
    '分镜为方案，示意图和参考资料不作为片源。镜头核对 '+checks+'/'+shots.length+'，成片另审。',
    ...(p.genre==='brand'&&p.productProfile?['产品与轮廓　'+p.productProfile.product+' · '+p.productProfile.silhouette+' · '+p.productProfile.material,
       '依据　'+p.productProfile.evidence,'识别与动作　'+p.productProfile.detail+' · '+p.productProfile.action,
       '摄影与声音　'+p.productProfile.camera+' · '+p.productProfile.lighting+' · '+p.productProfile.sound]:[]),
    ...globalNotes(shots[0]),
    ...shots.map(s=>shotText(s,false)),
    '整片复核　连看相邻两镜，检查视线、动作落点和声桥。复听原声与尾音，核实开头的问题在结尾得到回应。',
    ...[...new Set(shots.map(s=>'方法参考　'+s.method.source+'　'+s.method.url))]
  ].join('\n\n')
  return {schema:'liuliang.brief.v1',role:'导演',title:projectTitle(p),request,owner,review:'liuliang-review',ratio:p.ratio,effect:p.tone,
    clock:'seconds, out exclusive',clips:[],references:[...(p.look?[{...p.look,shot:'all'}]:[]),...shots.flatMap(s=>s.refs.map(r=>({...r,shot:s.number})))],
    direction:{...(p.reelSkill?{reelSkill:p.reelSkill}:{}),productProfile:p.genre==='brand'?p.productProfile:undefined,sourceIdea:p.sourceIdea,lead:shots[0].through,look:p.look,genre:pr.name,subject:p.subject,goal:p.goal,principle:pr.principle,fps:p.fps,duration:p.seconds,shots:shots.map(({keywords,method,through,look,...shot})=>{
      const {id,name,do:instruction,avoid,check,source,url}=method
      return {...shot,method:{id,name,do:instruction,avoid,check,source,url}}
    })}}
}
export function mixNote(items:LibraryItem[],variant:string){
  const strong=variant==='强化'
  const push=items.some(m=>m.category==='camera-light'&&/推镜|推近|推进/.test(m.name))
  const blur=items.some(m=>/gaussian blur|高斯模糊/i.test(m.name))
  const primary=push?'对准变化区域，用'+(strong?' 0.5 秒推近至 145%':' 1 秒推近至 115%'):'用'+(strong?' 0.5 秒完成主变化，位移上限为画宽的 12%':' 1 秒完成主变化，位移上限为画宽的 5%')
  return variant+'版 · 先交代起始状态。'+primary+(blur?'，背景高斯模糊增至 '+(strong?6:2)+' px，保持主体清晰':'')+'。结果保持 '+(strong?'0.8':'1.2')+' 秒。运动以本镜指定参数为准。'
}
export function mixDirections(items:LibraryItem[],shot?:Shot):LocalCandidate[] {
  const names=items.map(m=>m.name).join(' × ')
  const directions=items.map(toRef)
  return ['克制','强化'].map((variant,i)=>({
    id:JSON.stringify([items.map(m=>m.id),i]),variant,name:names+' · '+variant,sourceIds:items.map(m=>m.id),status:'candidate',
    prompt:[variant+'版 · '+names,
      ...(shot?[...globalNotes(shot),'镜 '+pad(shot.number)+' · '+shot.title+'　'+shot.purpose,shot.method.do,shot.action,shot.sound,shot.cut]:[]),
      mixNote(items,variant),
      ...directions.map(r=>r.category+' · '+r.title+'　'+r.direction+(r.params?'　'+parameters(r.params):'')),
      '逐项核对来源，仅作创作参考。',...directions.map(r=>[r.title,r.credit,r.source].filter(Boolean).join('　'))
    ].join('\n')
  }))
}
