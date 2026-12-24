import {Choices,DeskPanel} from './DeskControls'
import {useEffect,useRef,useState} from 'react'
import {adSteps,needs,type Need} from './adRequirements'
import {productionRoute} from './productionRoute'
import {presets} from './directorPresets'
import {Link,useSearchParams} from 'react-router-dom'
import {ArrowLeft,ArrowUpRight,Download,Play,RefreshCw,Square} from 'lucide-react'
import {FilmProgress,releaseReady,submitFilmAction,VideoReadOption,type Job} from './FilmProduction'
import type {handoff,ProductProfile} from './directorPlan'
import './workflow.css'

type Brief=ReturnType<typeof handoff>
type Cue={applied?:string[];motion?:string;kind?:string;note?:string}
type Work={
  产品形态?:ProductProfile;摄影?:string;来源?:string;制作?:string;用途?:string;选材范围?:string
  来源用法?:string;品牌文案?:{原文?:string};独立审片修订?:string;核验边界?:string
  导演参数?:{shots?:Cue[]}
  美术参数?:{tagline?:string;shape?:string;parts?:{name:string;angle:number}[];safePoseMax?:number;shots?:{pose0?:number;pose1?:number}[]}
}
type Finding={start:number;end:number;title:string;detail:string}
type Report={summary:string;coverage:string;opinion:string;items:Finding[]}
type Program={
  source:string;channels?:string;preview?:number;shots?:(Cue&{syncFrame?:number;pose0?:number[];pose1?:number[]})[]
  music?:{instruments:'felt'|'pulse'|'strings'|'mallet'|'none';bpm:number}
}
type Sound={events?:{time:number;event:string}[];silent?:boolean;audioReview?:{fixes?:string[];notes?:string[]}}
type Data={id:string;report?:Report;brief?:Brief;work?:Work;program?:Program;sound?:Sound;check?:{frames:number;decode_ok:boolean;issues?:unknown[]};scan?:{schema?:string;scan_id?:string}}
const root='/liuliang/films'
const isAd=(j:Job)=>j.generator===true||j.skill==='liuliang-product-ad'||(!j.skill&&j.project===true)
async function read<T>(path:string,signal:AbortSignal):Promise<T|undefined>{
  const res=await fetch(root+path,{cache:'no-store',signal})
  if(res.status===404)return
  if(!res.ok||!res.headers.get('Content-Type')?.includes('application/json'))throw Error('记录暂时无法读取，请检查本机连接。')
  return res.json()
}

// 旧版服务只公开独立审片单。只提取与初检批次一致的 JSON，禁止运行报告内脚本或注入 HTML。
export function reviewText(source:string,scanId:string):Report|undefined{
  const found=source.match(/^const groups=(\[.*\]);\s*$/m)
  if(!found||!scanId)return
  try{
    const groups=JSON.parse(found[1])
    if(!Array.isArray(groups))return
    const report=groups.find(g=>g?.scan_id===scanId)
    if(!report||typeof report.summary!=='string'||!Array.isArray(report.items))return
    return {
      summary:report.summary,coverage:typeof report.coverage==='string'?report.coverage:'',
      opinion:typeof report.opinion==='string'?report.opinion:'',
      items:report.items.filter((x:Finding)=>x&&typeof x.title==='string'&&typeof x.detail==='string'&&Number.isFinite(x.start)&&Number.isFinite(x.end))
    }
  }catch{return}
}

// 切换记录只读数据。必须明确点击按钮才提交复审或停止。
export function Workflow(){
  const [params,setParams]=useSearchParams()
  const id=params.get('film')
  const [jobs,setJobs]=useState<Job[]>()
  const [data,update]=useState<Data>()
  const [error,fail]=useState('')
  const [revision,retry]=useState(0)
  useEffect(()=>{
    const control=new AbortController()
    const signal=control.signal
    let timer:number|undefined
    async function sync(){
      try{
        const result=await read<{jobs:Job[]}>('',signal)
        if(!result||signal.aborted)return
        const list=result.jobs.filter(isAd)
        setJobs(list)
        if(id&&/^[a-f0-9]{24}$/.test(id)&&!list.some(j=>j.id===id)){
          const archived=await read<Job>('/'+id,signal)
          if(archived&&isAd(archived)){list.push(archived);setJobs([...list])}
        }
        const job=id?list.find(j=>j.id===id):list[0]
        if(!job){update(undefined);return}
        const base='/'+job.id+'/'
        const [brief,work,sound,check,scan,program]=await Promise.all([
          read<Brief>(base+'brief.json',signal),
          job.percent>=16||job.ready?read<Work>(base+'制作记录.json',signal):undefined,
          job.percent>=22||job.ready?read<Data['sound']>(base+'声音记录.json',signal):undefined,
          job.percent>=94||job.ready?read<Data['check']>(base+'技术核验.json',signal):undefined,
          job.state==='done'?read<Data['scan']>(base+'qc/初检.json',signal):undefined,
          job.generator===true&&(job.ready||job.hasProgram)?read<Program>(base+'program.json',signal):undefined])
        if(signal.aborted)return
        let report:Report|undefined
        if(job.reviewed&&scan?.scan_id){
          const text=await fetch(root+base+'qc/复核单.html',{cache:'no-store',signal}).then(r=>r.ok?r.text():'').catch(()=>'')
          if(signal.aborted)return
          report=reviewText(text,scan.scan_id)
        }
        update({id:job.id,brief,work,sound,check,scan,report,program})
        fail('')
        if(job.state==='running')timer=window.setTimeout(sync,2300)
      }catch(e){if(!signal.aborted){
        fail(e instanceof Error?e.message:'未连接本机制作服务')
        timer=window.setTimeout(sync,6000)
      }}
    }
    fail('')
    void sync()
    return ()=>{control.abort();window.clearTimeout(timer)}
  },[id,revision])
  const job=id?jobs?.find(j=>j.id===id):jobs?.[0]
  return <section className="run-view" aria-label="广告技能流程">
    <Link to="/library/director"><ArrowLeft size={15}/>回到分镜台</Link>
    <div className="run-heading"><h1>广告技能流程</h1>
      {jobs?.length?<Choices aria-label="选择广告制作记录" value={job?.id||''} onPick={next=>setParams({view:'workflow',film:next})}>
        {!job&&<option value="" disabled>选择一个版本</option>}
        {jobs.map(j=><option value={j.id} key={j.id}>{j.title} · {j.seconds} 秒 · {new Date(j.created*1000).toLocaleString('zh-CN')}</option>)}
      </Choices>:null}
    </div>
    {error?<p role="alert">{error} <button className="button" onClick={()=>retry(n=>n+1)}>重新读取</button></p>:
      !jobs?<p>正在读取本机广告记录…</p>:!job?<p>{id?'找不到对应的广告记录。':'本机暂无广告制作记录。'}</p>:
      job.id!==data?.id?<p>正在读取执行单…</p>:<Execution job={job} data={data} key={job.id} onChange={next=>{
        setJobs(list=>[next,...(list??[]).filter(j=>j.id!==next.id)])
        if(next.id!==job.id)setParams({view:'workflow',film:next.id})
        else retry(n=>n+1)
      }}/>}
    <DeskPanel className="run-routes" label="全部片型和默认技能" title={<> 全部片型和默认技能</>}>
      <div>{presets.map(p=><div key={p.id}><b>{p.name}</b>
        <span>{productionRoute(p.id).name} · {productionRoute(p.id).id}</span>
        <span>{p.id==='brand'?'产品分析 → 分镜选材 → 条件检查 → 逐镜制作 → 核验与初检':p.id==='talk'?'分镜 → 实录需求与剪辑准备单。未交录音或视频时不剪片。':'分镜 → 插画调度 → 配乐拟音 → 逐帧合成 → 核验与初检'}</span>
      </div>)}</div>
      <p>有成片时，刘量电影制作负责技术核验，刘量审片负责自动初检。独立看听和发布另行处理。</p>
    </DeskPanel>
  </section>
}

const branches:Record<string,string>={box:'规整纸盒',jar:'宽盖直筒罐',assembly:'多部件概念模型',cutout:'透明商品图 · 仅原视角',custom:'需实拍或专门模型'}
type RunProps={job:Job;data:Data}
type ActionProps={onChange:(next:Job)=>void}
function Execution(props:RunProps&ActionProps){
  return <>
    {props.job.generator===true?<GeneratedRun {...props}/>:<AdRequirements {...props}/>}
    <ShotList {...props}/>
  </>
}

function FilmActions({job,onChange}:{job:Job}&ActionProps){
  const posting=useRef(false)
  const [videoRead,setVideoRead]=useState(false)
  const [extraReview,setExtraReview]=useState(false)
  useEffect(()=>{if(!videoRead)setExtraReview(false)},[videoRead])
  useEffect(()=>setVideoRead(false),[job.id])
  const [sending,send]=useState(false)
  const [error,fail]=useState('')
  const [confirming,confirmStop]=useState(false)
  const recheck=job.state==='done'&&job.canRecheck===true
  const stop=job.closedLoop&&job.state==='running'&&!job.cancelling
  if(!recheck&&!stop)return null
  async function submit(){
    if(posting.current)return
    posting.current=true
    send(true)
    fail('')
    try{
      setVideoRead(false)
      const next=await submitFilmAction(job,recheck?'recheck':'cancel',recheck&&videoRead,recheck&&extraReview)
      onChange(next)
    }catch(e){
      fail(e instanceof Error?e.message:'提交失败，请检查本机连接。')
      posting.current=false
      send(false)
    }
  }
  return <div className="run-actions">
    {recheck?<><button type="button" disabled={sending||!videoRead} onClick={submit}><RefreshCw size={15}/>{sending?'正在创建新版本…':'一键复审并返修'}</button>
      <VideoReadOption action="一键复审并返修" extra={extraReview} setExtra={job.oneClick?setExtraReview:undefined} value={videoRead} onChange={setVideoRead} disabled={sending}/>
      <span>使用当前 Codex 账号审看成片抽帧和声画测量结果，发现问题时自动返修、重新渲染并复审。创建新版本，保留原片。</span>
    </>:confirming?<><span role="alert">停止本版制作？已完成的审片记录会保留。</span>
      <button type="button" disabled={sending} onClick={()=>confirmStop(false)}>继续制作</button>
      <button type="button" className="run-stop" disabled={sending} onClick={submit}>{sending?'正在请求停止…':'确认停止'}</button>
    </>:<button type="button" className="run-stop" onClick={()=>confirmStop(true)}><Square size={14} fill="currentColor"/>停止制作</button>}
    {error&&<span role="alert" className="dd-warn">{error}</span>}
  </div>
}

function GeneratedRun({job,data,onChange}:RunProps&ActionProps){
  const {brief,program,work,check,sound,report}=data
  const plan=brief?.direction
  const profile=work?.产品形态||plan?.productProfile
  const path=root+'/'+job.id+'/'
  const link=(file:string,title:string)=><a href={path+file} target="_blank" rel="noreferrer">{title}<ArrowUpRight size={14}/></a>
  const music=program?.music
  const instruments={felt:'毡音钢琴',pulse:'电子脉冲',strings:'弦乐',mallet:'木琴',none:'无配乐'}
  const audioNotes=[...(sound?.audioReview?.fixes||[]),...(sound?.audioReview?.notes||[])]
  // 新服务逐一列出可读的预演图。归档可能缺版，不能用总轮次数替代实际文件。
  const previews=job.previews??(job.ready?Array.from({length:Math.min(job.iteration||0,99)},(_,i)=>i+1):[])
  const adopted=job.acceptedPreview??(job.ready?program?.preview:undefined)
  return <>
    <div className="run-top run-auto-top">
      <strong>生成式三维广告</strong>
      <span>{job.ratio} · {job.seconds} 秒 · {job.fps} fps{plan&&' · '+plan.shots.length+' 镜'}</span>
      {releaseReady(job)&&<>
        <a href={path+job.file} target="_blank" rel="noreferrer"><Play size={15}/>播放成片</a>
        <a href={path+job.file} download={job.file}><Download size={15}/>下载 MP4</a>
      </>}
    </div>
    <FilmActions job={job} onChange={onChange}/>
    <FilmProgress job={job}/>
    <dl className="run-auto-log">
      {job.oneClick&&<><dt>生成方式</dt><dd>{{ai:'一句话需求',research:'品牌型号 · 联网调研',local:'本地模板'}[job.oneClick]} · 三维概念广告 {job.researched&&link('联网调研.json','调研资料与图源')}</dd></>}
      {plan&&<><dt>本版需求</dt><dd>{plan.sourceIdea||plan.goal} {link('brief.json','执行单')}</dd></>}
      {profile&&<>
        <dt>产品设计</dt><dd>{[profile.product,profile.silhouette,profile.material,profile.detail].filter(Boolean).join(' · ')}</dd>
        <dt>动作与摄影</dt><dd>{[profile.action,profile.camera,profile.lighting].filter(Boolean).join(' · ')} {work&&link('制作记录.json','制作记录')}</dd>
      </>}
      {previews.length>0&&<><dt>预演对照</dt><dd className="run-auto-previews">
        {previews.map(n=>{
          const image=path+'preview-'+n+'.jpg'
          return <a key={n} href={image} target="_blank" rel="noreferrer"><img alt="" loading="lazy" src={image}/>第 {n} 版{adopted===n?' · 已采用':''}<ArrowUpRight size={14}/></a>
        })}
        <small>可查看 {previews.length} 版预演图{!adopted&&job.state==='error'?' · 未采用':''}</small>
      </dd></>}
      {(music||sound||job.sfx)&&<><dt>配乐与音效</dt><dd>
        {sound?.silent?'全片静音':<>
          {music&&<span>{music.instruments==='none'||(sound?.events&&!sound.events.some(e=>e.event.startsWith('配乐')))?'无配乐':instruments[music.instruments]+' · '+music.bpm+' BPM'}　</span>}
          {job.sfx&&(job.sfx.count?'自动匹配 '+job.sfx.count+' 个音效落点':job.sfx.note)}
        </>}
        {sound&&link('声音记录.json','声音记录')}
      </dd></>}
      {!!audioNotes.length&&<><dt>声音复测</dt><dd>{audioNotes.join(' · ')}</dd></>}
      {check&&<><dt>成片检查</dt><dd>
        {check.frames} 帧 · {check.decode_ok&&!check.issues?.length&&check.frames===Math.round(job.seconds*job.fps)?'技术核验通过':'需核对'}
        {link('技术核验.json','技术核验')}{data.scan&&link('qc/审片单.html','自动初检单')}
      </dd></>}
      {job.reviewed&&<><dt>另行复核</dt><dd>{report?.summary} {link('qc/复核单.html','复核意见')}</dd></>}
    </dl>
    {program?.source&&<DeskPanel className="run-auto-code" label="建模与动效代码" title={<> 查看本版建模与动效代码</>}>
      {program.channels&&<p className="run-note">动作通道　{program.channels}</p>}
      <pre tabIndex={0}><code>{program.source}</code></pre>
    </DeskPanel>}
    <p className="run-note">本版用于概念审片。产品外观、功能与品牌文案需另行确认。</p>
  </>
}

function AdRequirements({job,data}:RunProps){
  const [need,filter]=useState<Need>('全部')
  const chosen=adSteps.map((step,i)=>({...step,i})).filter(s=>need==='全部'||s.need===need)
  const {brief,work,sound,check,scan,report}=data
  const plan=brief?.direction
  const shots=plan?.shots||[]
  const manual=!job.skill||!!job.customModel
  const profile=work?.产品形态||plan?.productProfile
  const mode=profile?.mode||job.productMode
  const art=work?.美术参数
  const cues=work?.导演参数?.shots
  const count=shots.reduce((n,s)=>n+(s.refs?.length||0),0)
  const uses=cues?.reduce((n,c)=>n+(c.applied?.length||0),0)
  const path=root+'/'+job.id+'/'
  const events=sound?.events
  const span=art?.safePoseMax
  const parts=art?.parts
  const file=job.ready
  const active=job.state==='running'
  const step=(p:number,ok:boolean)=>ok?'有记录':job.percent===p&&active?'进行中':job.percent===p&&job.state==='error'?'出错':job.percent===p&&job.state==='cancelled'?'已停止':job.percent<p?(active?'等待':'未到达'):'无记录'
  const src='制作记录.json',board='brief.json'
  const label=manual?'专项制作':'刘量产品广告'
  // 阶段百分比来自调度器。相同百分比的任务只有组合状态，无单独计时。
  type Row=[string,string,string,string,string,string?,string?]
  const rows:Row[] & {length:typeof adSteps.length}=[
    ['导演台',plan?'有记录':'无记录','原始需求 → 片长与目标',plan?.sourceIdea||plan?.goal||job.title,'保存用户原话，把自动补充的假设单独列出。',board,'输入'],
    [manual?'原项目执行单':'导演台 · inspect_product',plan?'有记录':'无记录','创意 → 选用制作技能',(plan?.genre||'未记录片型')+' · '+(manual?'专项制作，原执行单交给 '+brief?.owner:job.skill),'显示选用这项技能的依据和它能做到的范围。',board,'分镜前'],
    [manual?'专项搜集':'一键流程缺项',manual?(work?.来源用法?'专项完成':'无记录'):'未接通','品牌、型号 → 原图、动作视频、话术、许可',manual?[work?.来源用法,work?.品牌文案?.原文,work?.用途].filter(Boolean).join(' '):'分镜程序禁止联网，当前流程没有独立的取材步骤。'+(art?.tagline?' 本版标语“'+art.tagline+'”未关联品牌出处。':''),'真实商品先查官网及授权来源，锁定款式。按镜保留链接、许可和采用范围，缺少真实动作证据时暂停该镜。',work?src:undefined,'分镜前'],
    [manual?'专项制作':'广告技能 · product_form.py',profile?'有记录':manual?'专项处理':'无记录','资料 → 轮廓、材质、识别点、动作、证据',profile?[profile.product,profile.silhouette,profile.material,profile.detail,profile.action,profile.evidence].join(' · '):work?.制作||'旧记录没有产品档案。','分开显示已验证的事实、推断和未知。明确真实商品与虚构设计。',profile&&work?src:board,'分镜前'],
    [manual?'专项编排':'导演台 · storyboard',plan?'有记录':'无记录','产品档案 → 逐镜目标、动作、摄影、声音与验收项',plan?[plan.goal,plan.lead?.name,shots.length+' 镜'].filter(Boolean).join(' · '):'','以可用实物资料约束机位，逐镜传递验收项。',board,'分镜'],
    ['素材库 · autoCast',plan?'有记录':'无记录','分镜 → 候选参考',work?.选材范围||('共 '+count+' 条参考，素材库预览未拼进画面。'),'分别记录手法参考、实际素材和实际入片区间。',board,'分镜后'],
    [manual?'专项归档':'导演台 · film_server',brief?'有记录':'无记录','分镜、选材、附件 → 任务编号',job.id+' · '+(job.hasCutout?'商品透明图':job.hasLabel?'包装正标':manual?'专项归档':'未附商品图'),'记录需求版本与附件变更，保留上游依据。',board,'1%'],
    [manual?'专项调度':'广告技能 · director.mjs',manual?'专项处理':step(4,!!work),'执行单 → 统一帧时钟',job.seconds+' 秒 · '+job.fps+' fps · 计划 '+Math.round(job.seconds*job.fps)+' 帧','逐镜显示帧数和剪口，验证时间线能被后续程序读取。',board,'4%'],
    [manual?'专项制作':'广告技能 · silhouette / bind',manual?'专项处理':mode?(mode==='custom'?'需补料':'仅核形态'):'无记录','图片与产品档案 → 可执行的制作方式',[job.customModel?'专门建模':(mode&&branches[mode])||work?.来源,manual?'':job.hasCutout?'有透明图，测量外轮廓':'未上传透明图，跳过轮廓测量'].filter(Boolean).join(' · '),'按镜选实拍、原图、模型或合成。仅有正面照片时禁用背面视角。',work?src:board,'分支 5–6%'],
    [manual?'专项摄影':'导演台 · art_direction',step(8,!!work),'形态、分镜、参考 → 机位和光线参数',[profile?.camera,profile?.lighting,work?.摄影||work?.制作].filter(Boolean).join(' · '),'先检查标志和材质能否看清，让每项拍法对应镜头验收条件。',src,'8%'],
    [manual?'专项制作':mode==='assembly'?'广告技能 · assembly_plan.py':label,manual?'专项处理':mode==='cutout'?'免建模':span!=null&&span<1?'行程受限':step(8,!!art),'产品部件和运动 → 实际可用行程',parts?parts.length+' 个部件 · '+parts.filter(x=>x.angle!==0).length+' 处转轴'+(span==null?'':' · 行程上限 '+Number((span*100).toFixed(4))+'%')+'。'+parts.map(p=>p.name).join('、'):work?.制作||work?.来源||'','关键动作先做可行性检查。行程被限制时，对照目标动作，保留缺口并停止该镜。',src,'8%'],
    [manual?'专项记录':'广告调度 · references',count?step(8,!!cues):plan?'无参考':'无记录','参考清单和拍法 → 采用记录',uses==null?'':manual?uses+' 条手法采用记录':count+' 条参考中 '+uses+' 条与镜头或运动参数匹配。实际效果仍需看片。','把标题和参数匹配、真实素材使用、画面验证分成三列。',src,'8%'],
    [manual?'专项声音工程':'广告技能 · score.py',step(16,!!events),'预计动作帧 → 音乐与拟音',events?events.length+' 个声音事件 · '+[...new Set(events.map(e=>e.event))].join('、'):'','先出声音草案，成镜后按真实动作帧复核同步和声源。','声音记录.json','16%'],
    [manual?'专项制作':'广告技能 · commercial.py',file?'已合成':active&&job.stage==='render'&&job.percent<80?'进行中':step(22,false),'摄影、灯光、动作 → 分镜画面',file?(work?.摄影||work?.制作||'')+' · 可在下方对照 '+shots.length+' 镜的计划与参数。':job.message,'每镜完成时展示实际画面、验收条件和失败位置，允许单镜返工。',src,'22–77%'],
    [manual?'专项合成':'广告技能 · finish.py',file?'已出片':step(80,false),'各镜与混音 → 成片、可复制分镜',file?job.file+(job.project?' · 已归档分镜':''):job.message,'保留音轨、素材和版本依赖，换镜后重新核对前后接缝。',job.project?'project.json':undefined,'80%'],
    ['刘量电影制作 · check_cut.py',check?(check.decode_ok&&!check.issues?.length&&check.frames===Math.round(job.seconds*job.fps)?'通过':'待核对'):step(89,false),'成片 → 解码、帧数与音轨报告',check?check.frames+' 帧 · '+(check.decode_ok?'完整解码成功':'解码失败'):'','分开记录技术通过与创意验收。','技术核验.json','89%'],
    ['刘量审片 · scan',scan?'有报告':step(94,false),'成片 → 画面与声音信号检查',scan?'已生成初检报告，程序的制作进度到此结束。':'','标出异常区间，连到对应镜头。','qc/初检.json','94–100%'],
    ['另行看听 · 刘量审片',job.reviewed?'有复核单':'待核实','分镜验收项和成片 → 带时间码的复核意见',[report?.opinion,report?.coverage,work?.独立审片修订,work?.核验边界,job.reviewed?'复核单另行生成。结论请查看复核单。':'尚未找到独立复核单。'].filter(Boolean).join(' '),'逐镜核实外观、动作、声音、话术和许可，单独记录投放决定。',job.reviewed?'qc/复核单.html':undefined,'另行复核']
  ]
  const link=(fileName:string,title:string)=><a href={path+fileName} target="_blank" rel="noreferrer">{title}<ArrowUpRight size={14}/></a>
  return <>
    <div className="run-top" role="status">
      <strong>{manual?'专项归档':job.skill}</strong>
      <span>{active?job.percent+'% · ':''}{job.message}</span>
      {job.customModel&&job.ready&&link(job.file,'播放成片')}
      {job.reviewed&&link('qc/复核单.html','复核意见')}
    </div>
    {report&&<div className="run-finding"><strong>另行复核</strong><span>{report.summary}</span></div>}
    <p className="run-note">{manual?'本版为独立制作，按相同环节对照。执行细节取自该版归档。':'百分比是制作程序的阶段标记。早期步骤和同一阶段内的子步骤没有独立计时。'}</p>
    <div className="run-scope">
      <h2>真实品牌广告 · 交付要求</h2>
      <p>必做项要有结果。按需项在条件满足时必做。可选项可跳过。右侧显示本版执行记录，当前程序仍会自动配乐和初检。</p>
    </div>
    <div className="run-filters" role="group" aria-label="按必要性筛选">
      {needs.map(kind=><button type="button" key={kind} aria-pressed={need===kind} onClick={()=>filter(kind)}>
        {kind} {adSteps.filter(s=>kind==='全部'||s.need===kind).length}
      </button>)}
    </div>
    <div className="run-head" aria-hidden="true"><b>序</b><span>必要性</span><span>环节与适用条件</span><span>谁介入</span><span>{manual?'':'介入点'}</span><span>本版状态</span></div>
    <div className="run-list run-stages">{chosen.map(({name,need:level,reason,rule,i})=>{
      const [owner,state,input,output,proposal,proof,when]=rows[i]
      const hasProof=proof&&((proof===board&&brief)||(proof===src&&work)||(proof==='技术核验.json'&&check)||(proof==='qc/初检.json'&&scan)||(proof==='声音记录.json'&&sound)||proof==='qc/复核单.html'||proof==='project.json')
      return <article key={name}>
        <div className="run-label">
          <b>{String(i+1).padStart(2,'0')}</b><span className="need-tag" data-need={level}>{level}</span>
          <strong>{name}<span className="stage-rule">{reason}</span></strong><span className="run-owner">{owner}</span>
          <small>{manual?'':when}</small><em data-warn={['未接通','需补料','待核对','出错','已停止','待核实','行程受限','仅核形态'].includes(state)}>{state}</em></div>
        <dl>
          <dt>必要性</dt><dd>{rule}</dd>
          <dt>交接内容</dt><dd>{input}</dd>
          <dt>本版记录</dt><dd>{output||'本版尚无对应记录。'} {hasProof&&proof?link(proof,'查看依据'):null}</dd>
          <dt>建议改动</dt><dd>{proposal}</dd>
        </dl>
      </article>})}</div>
  </>
}
const cueNames:Record<string,string>={
  reveal:'亮相',macro:'微距',material:'材质',atmosphere:'氛围',hero:'产品全貌',detail:'特写',orbit:'环绕',
  final:'品牌落版',top:'俯拍',array:'阵列',texture:'纹理',impact:'冲击',push:'推进',pull:'拉远',slide:'横移',
  focus:'变焦',steady:'固定',fall:'下降',rise:'上升',slow:'慢动作'
}
function ShotList({job,data}:RunProps){
  const shots=data.brief?.direction?.shots||[]
  if(!shots.length)return null
  const {work,sound,report,program}=data
  const manual=job.generator!==true&&(!job.skill||!!job.customModel)
  const art=job.generator===true?undefined:work?.美术参数
  const parts=art?.parts
  const events=sound?.events
  const method=(v?:string)=>v&&job.generator===true?(cueNames[v]||v):v
  return <><h2>逐镜对照</h2><p className="run-note">执行单写明拍摄目标。参数记录说明程序接收了什么，实际效果以复核意见为准。</p>
      <div className="run-list">{shots.map((s,i)=>{
        const scene=program?.shots?.[i]
        const cue=work?.导演参数?.shots?.[i]??scene
        const geometry=art?.shots?.[i]
        const a=s.startFrame/job.fps,b=s.endFrame/job.fps
        const reviews=report?.items.filter(r=>Math.min(r.end,b)-Math.max(r.start,a)>.01)
        const travel=geometry?.pose0!=null&&geometry?.pose1!=null?Math.abs(geometry.pose1-geometry.pose0):undefined
        const turns=travel!=null&&parts?[...new Set(parts.filter(p=>p.angle!==0).map(p=>Number((Math.abs(p.angle)*travel).toFixed(2))+'°'))]:[]
        const channels=scene?.pose0?.map((start,n)=>{
          const end=scene.pose1?.[n]
          if(end!=null&&start!==end)return 'ABCD'[n]+' '+start+' → '+end
        }).filter(Boolean)
        return <article key={s.number}>
          <div className="run-label"><b>{String(i+1).padStart(2,'0')}</b><strong>{s.title}</strong><span>{s.method?.name}</span><small>{a.toFixed(2)}–{b.toFixed(2)}s</small><em>{s.refs?.length||0} 条参考</em></div>
          <dl>
            <dt>计划</dt><dd>{s.line} {s.camera}</dd>
            <dt>参数记录</dt><dd>{[method(cue?.kind),method(cue?.motion),cue?.note,turns.length?'关节角度变化 '+turns.join(' / '):''].filter(Boolean).join(' · ')||'无参数记录'}</dd>
            {scene?.syncFrame!=null&&<><dt>动作同步点</dt><dd>{(scene.syncFrame/job.fps).toFixed(2)} 秒{channels?.length?' · '+channels.join(' · '):''}</dd></>}
            <dt>手法参考</dt><dd>{s.refs?.map(r=>r.title+(cue?.applied?.includes(r.id)?(manual?'（采用）':'（参数匹配）'):'')).join('、')||'无'}</dd>
            <dt>声音事件</dt><dd>{events?.filter(e=>e.time>=a&&e.time<b).map(e=>e.time.toFixed(2)+'s '+e.event).join(' · ')||'无记录'}</dd>
            <dt>验收要求</dt><dd>{s.check}</dd>
            <dt>另行复核</dt><dd>{reviews?.length?reviews.map(r=>r.title+'。'+r.detail).join(' '):'该时间段未记录单独意见。'}</dd>
          </dl>
        </article>
      })}</div>
  </>
}
