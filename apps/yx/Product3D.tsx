import {ProductModel} from './ProductModel'
import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowLeft,Box,Copy,Download,ImagePlus,Layers3} from 'lucide-react'
import './product3d.css'

const endpoint='/liuliang/films/hy3d'
const steps:Record<string,string>={repair:'修整网格与分件',open:'渲染开盖效果',photo:'检查产品图',submit:'提交腾讯混元',query:'等待云端建模',download:'下载白模',import:'导入与校准',material:'处理 UV 与材质',preview:'渲染预览',render:'渲染成图',complete:'渲染完成'}
const finishes:Record<string,string>={auto:'自动识别',clay:'紫砂陶土',metal:'金属',coat:'亮漆',matte:'哑光',ceramic:'陶瓷',glass:'玻璃',rubber:'橡胶'}
const outputs:Record<string,string>={'render.png':'成图 PNG','open.png':'开盖图 PNG','parts.glb':'修整模型 GLB','white.glb':'原白模 GLB','scene.blend':'Blender 工程','report.json':'材质报告'}
type Job={local?:boolean,geometry?:{split?:boolean,liftCheck?:{samples:number,intersections:number[]}},id:string,state:string,stage:string,model:string,assets:string[],remote?:string,message?:string,created:number,credits?:number,
 settings:{finish:string,color:string,size:number,resolution:number},look?:{surface:string,color:string,colorSource:string,meshes:number}}
type Info={jobs:Job[],csrf:string,missing:string[],hasKey:boolean,keySource?:string}
const fileUrl=(job:Job,name:string)=>endpoint+'/'+job.id+'/'+name
const encoded=(file:File)=>new Promise<string>((done,fail)=>{
 const reader=new FileReader()
 reader.onload=()=>done(String(reader.result).split(',')[1])
 reader.onerror=()=>fail(Error('文件读取失败，请重新选择'))
 reader.readAsDataURL(file)
})
function Picture({file}:{file:File}){
 const ref=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{let mounted=true
 createImageBitmap(file).then(pic=>{
  const c=ref.current
  if(mounted&&c){const scale=400/Math.max(pic.width,pic.height);c.width=pic.width*scale;c.height=pic.height*scale;c.getContext('2d')?.drawImage(pic,0,0,c.width,c.height)}
  pic.close()
 }).catch(()=>{})
 return ()=>{mounted=false}
 },[file])
 return <canvas ref={ref} aria-label="待处理产品图"/>
}
function Wire(){
 return <svg className="hy-wire" viewBox="0 0 320 232" aria-hidden="true" fill="none">
 <g stroke="currentColor" strokeWidth=".8">
 {Array.from({length:23},(_,i)=><ellipse key={i} cx="160" cy="116" rx="43" ry="84" transform={'rotate('+i*7.9+' 160 116) skewX(-12) translate(25 0)'}/>)}
 </g></svg>
}
function ModelerSkill(){
 const [message,setMessage]=useState('')
 const prompt='请用 $liuliang-3d-modeler 把这张产品图做成三维模型，按原图还原材质，给我渲染图和工程。'
 async function copy(){
   try{
     await navigator.clipboard.writeText(prompt)
     setMessage('已复制，和产品图一起发给 Codex 即可')
   }catch{
     setMessage(prompt)
   }
 }
 return <div className="hy-employee">
   <span>数字员工 · AI 三维建模师</span>
   <button type="button" onClick={copy}><Copy size={14}/>复制 Skill 调用指令</button>
   <small role="status">{message}</small>
 </div>
}
export function Product3D(){
 const [info,setInfo]=useState<Info>(), [error,fail]=useState(''), [sending,busy]=useState(false)
 const [id,select]=useState(''),[source,reuse]=useState<Job>(),[image,pick]=useState<File>(),[mesh,load]=useState<File>()
 const [model,choose]=useState('flash'),[finish,paint]=useState('auto'),[color,tint]=useState(''),[size,measure]=useState('200'),[res,pixels]=useState(768)
 const [view,setView]=useState('')
 const [manual,setManual]=useState(false),[opened,setOpened]=useState('')
 const secret=useRef<HTMLInputElement>(null), [keyOk,hasKey]=useState(false)
 const local=source?source.assets.includes('white.glb'):model==='local'
 const job=info?.jobs.find(x=>x.id===id)||info?.jobs[0]
 const running=info?.jobs.some(x=>x.state==='running')
 const current=job&&opened===job.id&&job.assets.includes('open.png')?'open.png':job?.assets.includes('render.png')?'render.png':job?.assets.includes('preview.png')?'preview.png':''
 async function refresh(){
  const r=await fetch(endpoint,{cache:'no-store'})
  const v=await r.json()
  if(!r.ok||!v.jobs)throw Error(v.error||'请重新连接本机工作台')
  setInfo(v)
 }
 useEffect(()=>{
  const sync=()=>refresh().catch(e=>fail(e.message))
  sync()
  window.addEventListener('focus',sync)
  return ()=>window.removeEventListener('focus',sync)
 },[])
 useEffect(()=>{if(!running)return
  const timer=setInterval(()=>refresh().catch(e=>fail(e.message)),2400)
  return ()=>clearInterval(timer)
 },[running])
 function usePrevious(j:Job){
   reuse(j);select(j.id);hasKey(false);if(secret.current)secret.current.value='';paint(j.settings.finish);measure(String(j.settings.size));pixels(j.settings.resolution);tint(j.settings.color);fail('')
   window.scrollTo({top:0,behavior:'smooth'})
 }
 async function go(){
  if(!info||sending||running)return
  busy(true);fail('')
  try{
   const payload={key:local||(!manual&&info.hasKey)?undefined:secret.current?.value,source:source?.id,model,finish,size:Number(size),resolution:res,color,
    image:!source&&image?await encoded(image):undefined,mesh:!source&&local&&mesh?await encoded(mesh):undefined,
    submit:!local&&!source?'hy-3d-3.6'+(model==='flash'?'-flash':''):undefined}
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':info.csrf},body:JSON.stringify(payload)})
   const data=await r.json()
   if(!r.ok)throw Error(data.error||'提交失败，请检查本机连接')
   if(secret.current)secret.current.value=''
   hasKey(false);setManual(false);select(data.id);reuse(undefined);pick(undefined);load(undefined)
   await refresh()
   document.getElementById('hy-result')?.scrollIntoView({block:'nearest'})
  }catch(e){fail((e as Error).message)}finally{busy(false)}
 }
 const disabled=!info||sending||running||info.missing.length>0||(!source&&(!image||(local&&!mesh)))||(!local&&(!info.hasKey||manual)&&!keyOk)
 const credits=model==='flash'?10:25
 return <section className="hy-page">
  <Link className="hy-back" to="/library/director"><ArrowLeft size={15}/>导演台首页</Link>
  <header><h1>产品建模与材质渲染</h1><p>上传一张产品图，混元生成白模，本机自动修整网格、匹配材质并渲染。</p><ModelerSkill/></header>
  <div className="hy-layout">
   <div className="hy-form">
    <h2><b>01</b>产品与模型</h2>
    {source?<div className="hy-last"><img src={fileUrl(source,'input.jpg')} alt="原任务"/><span>{local?'复用已下载白模':'继续查询原任务'} · {source.id.slice(0,8)}</span><button onClick={()=>{reuse(undefined);hasKey(false);if(secret.current)secret.current.value=""}}>换新图</button></div>:<>
     <div className="hy-list">{[['flash','混元 3D 3.6 Flash'],['standard','混元 3D 3.6'],['local','已有白模']].map(([v,t])=><button key={v} aria-pressed={model===v} onClick={()=>{choose(v);hasKey(false);if(secret.current)secret.current.value=''}}>{t}</button>)}</div>
     <label className="hy-upload">{image?<Picture file={image}/>:<ImagePlus size={24}/>}<span>{image?image.name:'选择产品图'}<small>单品居中 · JPG / PNG / WebP · 每边 128–5000 px · ≤ 6 MB</small></span>
     <input key={image?.name||'new-photo'} type="file" aria-label="选择产品图"  accept="image/png,image/jpeg,image/webp" onChange={e=>{
      const file=e.target.files?.[0];fail('');pick(undefined)
      if(file&&file.size>6291456){fail('产品图不能超过 6 MB');return}
      pick(file)
     }}/></label>
     {local&&<label className="hy-upload"><Box size={22}/><span>{mesh?.name||'选择单文件 GLB 白模'}<small>限 32 MB · 全程本机处理</small></span><input key={mesh?.name||'new-mesh'} type="file" accept=".glb"  aria-label="选择白模" onChange={e=>{const file=e.target.files?.[0];load(undefined);fail('');if(file&&file.size>33554432)fail('白模不能超过 32 MB');else load(file)}}/></label>}
    </>}
    {!local&&info?.hasKey&&<div className="hy-list hy-connection"><span>{manual?'本次使用手动密钥':'已读取 '+info.keySource}</span><button onClick={()=>{setManual(!manual);hasKey(false)}}>{manual?'恢复自动读取':'更换密钥'}</button></div>}
    {!local&&info&&(!info.hasKey||manual)&&<div className="hy-secret"><label>TokenHub API Key <a href="https://console.cloud.tencent.com/tokenhub/apikey" target="_blank" rel="noreferrer">腾讯云密钥管理 ↗</a>
     <input type="password" ref={secret} autoComplete="off" onChange={e=>hasKey(!!e.target.value.trim())} placeholder={'仅本次使用，不写入项目或浏览器存储'}/></label></div>}
    <p>{local?'本次仅在本机渲染，不调用腾讯建模。':source?'仅查询已有腾讯任务，不重复提交。':'产品图将发送至腾讯云。预计消耗 '+credits+' 积分，实际以腾讯账单为准。'}</p>
    <button className="hy-go" disabled={disabled} onClick={go}>{sending?'正在提交…':running?'任务执行中…':local?'在本机渲染':source?'继续查询并渲染':'一键建模并渲染'}</button>
    {info?.missing.length?<p role="alert">缺少 {info.missing.join('、')}</p>:null}
    {error&&<p role="alert">{error} <button onClick={()=>{fail('');refresh().catch(e=>fail(e.message))}}>刷新状态</button></p>}
    <h2><b>02</b>表面与尺寸（可选）</h2>
    <div className="hy-list">{Object.entries(finishes).map(([v,t])=><button key={v} aria-pressed={finish===v} onClick={()=>paint(v)}>{t}</button>)}</div>
    <p>自动识别会从多处取色，估算表面光泽。识别到可拆分的圆形盖口时，另生成开盖图。</p>
    <div className="hy-fields"><label>最长边（毫米）<input inputMode="numeric" value={size} onChange={e=>measure(e.target.value)}/></label>
    <label>指定颜色（可选）<input placeholder="#RRGGBB" maxLength={7} value={color} onChange={e=>tint(e.target.value)}/></label></div>
    <h2><b>03</b>成图尺寸（可选）</h2>
    <div className="hy-list">{[768,1280,1920].map(n=><button key={n} onClick={()=>pixels(n)} aria-pressed={res===n}>{n} × {n}</button>)}</div>

   </div>
   <div className="hy-right" id="hy-result">
    <div className="hy-card"><div className="hy-head"><h2><Layers3 size={19}/>渲染结果</h2><span role="status">{job?(job.state==='error'?'任务中断':steps[job.stage]):'等待提交'}</span></div>
    {job&&view===job.id&&job.assets.includes('parts.glb')?<ProductModel key={job.id} url={fileUrl(job,'parts.glb')} split={!!job.geometry?.split}/>:<div className="hy-focus">{job&&current?<img src={fileUrl(job,current)} alt={current==='open.png'?'开盖效果':current==='preview.png'?'预览图':'材质成图'}/>:<div><Wire/><strong>{job?job.state==='error'?'请查看任务说明':steps[job.stage]:'白模 → 材质 → 成图'}</strong><p>{job?'任务状态与可用文件会自动更新':'完成后可下载白模、可编辑工程和成图'}</p></div>}</div>}
    {job&&<>
     {job.assets.includes('parts.glb')&&<div className="hy-list hy-views">
      <button aria-pressed={view!==job.id&&opened!==job.id} onClick={()=>{setView('');setOpened('')}}>{job.geometry?.split?'合盖效果':'渲染图'}</button>
      {job.assets.includes('open.png')&&<button aria-pressed={view!==job.id&&opened===job.id} onClick={()=>{setView('');setOpened(job.id)}}>开盖效果</button>}
      <button aria-pressed={view===job.id} onClick={()=>setView(job.id)}>三维查看</button></div>}
     {job.geometry?.split&&<p>盖与主体可独立移动。盖底和内壁由外形推算。</p>}
     {job.geometry?.liftCheck&&<p role={job.geometry.liftCheck.intersections.some(Boolean)?'alert':undefined}>{job.geometry.liftCheck.intersections.some(Boolean)?'提盖时检测到网格穿插，请检查模型。':'提盖检查通过，'+job.geometry.liftCheck.samples+' 个位置未检测到穿插。'}</p>}
     <div className="hy-meta">{job.assets.includes('input.jpg')&&<img src={fileUrl(job,'input.jpg')} alt="建模参考图"/>}
      <div><strong>{job.id.slice(0,8)} · {job.model==='local'?'本地白模':job.local?'复用白模':job.model.endsWith('flash')?'混元 Flash':'混元标准版'} · {job.settings.resolution} px {job.credits!=null?' · 腾讯 '+job.credits+' 积分':''}</strong>
       {job.look&&<p>{finishes[job.look.surface]} · {job.look.colorSource} {job.look.color} · {job.look.meshes} 个网格</p>}
       {job.remote&&<p>腾讯任务号 {job.remote}</p>}</div></div>
     {job.message&&<p role={job.state==='error'?'alert':'status'}>{job.message}</p>}
     <div className="hy-list">{Object.entries(outputs).map(([name,title])=>job.assets.includes(name)&&<a key={name} href={fileUrl(job,name)} download><Download size={14}/>{title}</a>)}
       {job.state!=='running'&&(job.assets.includes('white.glb')||job.remote)&&<button onClick={()=>usePrevious(job)}>{job.assets.includes('white.glb')?'复用白模换材质':'继续原任务'}</button>}</div>
    </>}</div>
    {!!info?.jobs.length&&<div className="hy-card"><h2>最近任务</h2><div className="hy-history">{info.jobs.map(j=><button key={j.id} aria-pressed={job?.id===j.id} onClick={()=>select(j.id)}>{new Date(j.created*1000).toLocaleString()} · {finishes[j.settings.finish]} · {j.state==='error'?'中断':steps[j.stage]}</button>)}</div></div>}
    <p className="hy-license">本机使用 <a href="https://github.com/Dalizi2026/lizi-pbr-skill" target="_blank" rel="noreferrer">栗子老师的材质 Skill 2.1</a> · 抖音「是栗子老师呀」<br/>CC BY-NC-SA 4.0 · 非商业验证，严禁倒卖。商业集成需另行授权。</p>
   </div>
  </div>
 </section>
}
