'use strict'
const port=17864,demo=Number(location.port)===port
const $=s=>document.querySelector(s),panel=$('article'),msg=s=>$('#status').textContent=s
$('#switch').href='http://127.0.0.1:'+(demo?port+10000:port)+'/'
$('#switch').textContent=demo?'进入个人空间 →':'返回演示空间 →'
const store='studio-jx-v1'
let state=JSON.parse(localStorage.getItem(store)||'{}'),rows=[],selected
function save(){localStorage.setItem(store,JSON.stringify(state))}
function el(tag,text,click){const e=document.createElement(tag);e.textContent=text;if(click)e.onclick=click;return e}
function list(){
 const q=$('#query').value.trim().toLowerCase(),found=rows.filter(x=>label(x).toLowerCase().includes(q))
 $('aside').replaceChildren(...found.map(x=>{const b=el('button',label(x),()=>{selected=x;list();show(x)});if(x===selected)b.className='active';return b}))
 if(!found.length)$('aside').append('没有匹配项')
}
function refresh(){selected=rows[0];list();panel.replaceChildren();if(selected)show(selected)}
$('#query').oninput=list
$('#reset').hidden=!demo
$('#reset').onclick=()=>{if(demo){localStorage.removeItem(store);location.reload()}}
function download(data,title){
 const a=el('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=title+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
const label=x=>x.name+' '+(x.tag||'')+' '+(state.notes[x.id]||'')
state.notes??={};state.clips??=[];state.links??=[]
$('#scope').textContent=demo?'演示空间 · 在真实动效中检索、预览，标入点和出点，再导出选片单。':'个人空间 · 视频只在浏览器本地读取。标签、网页书签和选片单保存在此浏览器，重开后请重新选择原片。'
$('#export').textContent='导出选片单与书签'
$('#export').onclick=()=>download(state,'选片单与书签')
function show(x){
 panel.replaceChildren(el('strong',x.name))
 if(x.link){const a=el('a',x.link);a.href=x.link;a.target='_blank';a.rel='noreferrer';panel.append(el('p','网页书签'),a);return}
 const v=el('video','');v.controls=true;v.src=x.src;v.preload='metadata'
 const note=el('textarea',state.notes[x.id]||'');note.placeholder='镜头描述、人物、对白、项目标签'
 note.oninput=()=>{state.notes[x.id]=note.value;save();list()}
 const start=el('input',''),end=el('input','')
 for(const e of [start,end]){e.type='number';e.step='0.01';e.min='0';e.value=0}
 v.onloadedmetadata=()=>{end.value=v.duration.toFixed(3)}
 v.onerror=()=>msg('浏览器无法解码该视频，请使用支持的 MP4 或 WebM。')
 const bar=el('section','')
 bar.append(el('button','设入点',()=>start.value=v.currentTime.toFixed(3)),start,el('button','设出点',()=>end.value=v.currentTime.toFixed(3)),end,el('button','加入选片单',()=>{
  let a=+start.value,b=+end.value
  if(!(b>a&&a>=0&&b<=v.duration+.001))return msg('请核对原片时长和起止时间')
  state.clips.push({id:x.id,name:x.name,inSeconds:a,outSeconds:b,description:note.value});save();draw()
 }))
 const picks=el('div','')
 function draw(){picks.replaceChildren(el('h3','选片单 · '+state.clips.length));state.clips.forEach((p,i)=>{const row=el('p',p.name+'　'+p.inSeconds+' – '+p.outSeconds+' 秒　');row.append(el('button','移除',()=>{state.clips.splice(i,1);save();draw()}));picks.append(row)})}
 panel.append(v,bar,note,picks);draw()
}
async function init(){
 if(demo){
  if(location.hash.startsWith('#capture?')){location.replace($('#switch').href+location.hash);return}
  rows=(await (await fetch('/sample')).json()).map((x,i)=>({...x,tag:x.category+' '+x.group,src:'/fx'+i+'.mp4'}))
 }else{
  $('#add').hidden=false;$('#files').accept='video/*'
  $('#files').onchange=e=>{for(const f of e.target.files){const id=JSON.stringify([f.name,f.size,f.lastModified]);if(!rows.some(x=>x.id===id))rows.unshift({name:f.name,id,src:URL.createObjectURL(f)})}refresh()}
  const folder=$('#add').cloneNode(true);folder.id='folder';folder.firstChild.nodeValue='导入目录';const input=folder.querySelector('input');input.id='directory';input.webkitdirectory=true;input.onchange=e=>$('#files').onchange({target:{files:[...e.target.files].filter(f=>f.type.startsWith('video/'))}});$('#add').after(folder)
  if(location.hash.startsWith('#capture?')){
   const q=new URLSearchParams(location.hash.slice(9)),url=new URL(q.get('url'))
   if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)panel.append(el('button','保存网页书签 · '+url.hostname,()=>{state.links.unshift({id:url.href,name:q.get('title')||url.hostname,link:url.href});save();history.replaceState(null,'','/');location.reload()}))
   return
  }
  rows=state.links.slice()
 }
 refresh()
}
init().catch(()=>msg('读取素材失败，请核对包内素材是否齐全。'))
async function vector(body){
 const res=await fetch('/vector',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(!res.ok)throw Error('视觉模型未就绪，请核对网络、依赖和模型校验结果。')
 return res.json()
}
function ready(v,event,fn){return new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>finish(false),15000)
 function finish(ok){clearTimeout(timer);v.onerror=null;v['on'+event]=null;ok?resolve():reject(Error('无法解码'))}
 v.onerror=()=>finish(false);v['on'+event]=()=>finish(true);fn()
})}
async function indexVideo(x){
 const v=document.createElement('video');v.muted=true;v.preload='auto'
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=224
 const ctx=canvas.getContext('2d')
 try{
  await ready(v,'loadedmetadata',()=>v.src=x.src)
  const points=[]
  for(let t=.04;t<v.duration;t+=Math.max(3,v.duration/40)){
   await ready(v,'seeked',()=>v.currentTime=t)
   ctx.drawImage(v,0,0,320,224)
   points.push({t,vec:await vector({jpg:canvas.toDataURL('image/jpeg',.82).split(',')[1]})})
  }
  return points
 }finally{v.removeAttribute('src');v.load()}
}
const search=el('button','AI 按画面找镜头',async()=>{
 const term=$('#query').value.trim()
 if(!term)return msg('输入想找的画面，再点 AI 按画面找镜头。首次使用会下载校验中文视觉模型，原片仅在本机处理。')
 search.disabled=true
 try{
  msg('准备本机视觉模型，首次使用需要下载权重…')
  const q=await vector({text:term}),matches=[]
  for(const x of rows.filter(x=>x.src)){
   msg('本机抽帧检索 · '+x.name)
   try{x.frames??=await indexVideo(x)}catch(e){if(e.message==='无法解码')continue;throw e}
   for(const f of x.frames)matches.push({x,t:f.t,score:f.vec.reduce((sum,n,i)=>sum+n*q[i],0)})
  }
  const sorted=matches.sort((a,b)=>b.score-a.score).slice(0,40)
  $('aside').replaceChildren(...sorted.map(({x,t})=>el('button',x.name+' · '+t.toFixed(2)+' 秒',()=>{
   selected=x;show(x);const v=$('video');v.onloadeddata=()=>{v.currentTime=t}
  })))
  msg(sorted.length?'按画面相似度排序 · 抽帧结果供人工选片核对':'没有可预览的视频，请先导入素材。')
 }catch(e){msg(e.message)}finally{search.disabled=false}
})
$('#query').after(search)
