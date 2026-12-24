async function llClips(){
 return Promise.allSettled([["fx0.mp4", "AI 响应汇入", "shotcraft-ai-stream-response"], ["fx1.mp4", "骨架装配落字", "shotcraft-assemble-then-type-flyin"], ["fx2.mp4", "对焦框轮换", "shotcraft-avatar-bracket-carousel"], ["fx3.mp4", "分环生长染色", "shotcraft-avatar-grid-radial-build-colorize"], ["fx4.mp4", "空间步进演示", "shotcraft-basic-3d-scene"], ["fx5.mp4", "递进硬切串", "shotcraft-beat-cut-accelerando"], ["fx6.mp4", "逐词模糊入场", "shotcraft-blur-slide"], ["fx7.mp4", "底推换章", "shotcraft-bottom-push-stack-wipe"]].map(async ([file,title,id],index)=>{
  const r=await fetch('/media/'+file)
  if(!r.ok)throw Error('读取素材失败')
  // Only packaged examples keep stable IDs across reloads. Personal imports remain preview-only.
  const v=99000+index,local=URL.createObjectURL(await r.blob()),video=document.createElement('video')
  try{
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('视频加载超时')),12000)
    video.onerror=()=>{clearTimeout(timer);reject(Error('视频读取失败'))}
    video.onloadedmetadata=()=>{video.currentTime=video.duration*.63}
    video.onseeked=()=>{clearTimeout(timer);resolve()}
    video.muted=true;video.preload='auto';video.src=local
   })
   const canvas=document.createElement('canvas'),w=video.videoWidth,h=video.videoHeight
   canvas.width=360;canvas.height=Math.max(1,Math.round(canvas.width*h/w))
   canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height)
   images[v]=canvas.toDataURL('image/jpeg',.9)
   return {v,id:v,t:0,frames:[[v,0]],w,h,title,file:'动效 · '+title+' · '+id+'.mp4',
    dur:video.duration,local,example:true,origin:'示例',dir:'素材库',drive:'本地'}
  }catch(error){URL.revokeObjectURL(local);throw error}
  finally{video.removeAttribute('src');video.load()}
 }))
}

// The example origin serves only the bundled interface and licensed samples.
function setupSpaces(){
 const root=$('#ll-seed')
 if(!live&&!llDemo){root.hidden=true;return}
 const label=document.createElement('b')
 label.textContent=llDemo?'演示空间':'个人空间'
 root.append(label)
 function action(id,title,run){
  const el=document.createElement('button')
  el.type='button';el.id=id;el.className='text';el.textContent=title;el.onclick=run
  const brief={'ll-mode':llDemo?'个人空间':'体验演示','ll-find':'查找动效','ll-reset':'恢复示例'}[id]
  if(brief){
   el.setAttribute('aria-label',title)
   const full=document.createElement('span'),short=document.createElement('span')
   full.textContent=title;short.textContent=brief;short.className='ll-brief'
   el.replaceChildren(full,short)
  }
  root.append(el)
  return el
 }
 const port=Number(location.port)+(llDemo?-10000:10000)
 action('ll-mode',llDemo?'使用我的数据':'体验演示数据',()=>location.assign('http://127.0.0.1:'+port+'/'))
 action('ll-guide','接入指南',spaceGuide)
 if(!llDemo){
  const settings=personalSettings()
  action('ll-config','共享配置',()=>{
   taskPage('跨工作台共享配置 · 仅个人空间','')
   $('.dialogbody').append(settings)
  })
  return
 }
 const find=action('ll-find','查找素材库动效',()=>{
  close()
  if(tab!=='all')go('all')
  lookup('动效')
 })
 find.disabled=true
 action('ll-reset','恢复演示数据',async()=>{
  if(!await askInPage('恢复演示数据并清除本次演示记录？个人空间不受影响。'))return
  for(const key of Object.keys(localStorage))if(key.startsWith(storage))localStorage.removeItem(key)
  location.replace('/')
 })
 llClips().then(results=>{
  const clips=results.filter(result=>result.status==='fulfilled').map(result=>result.value)
  temp.push(...clips)
  find.disabled=!clips.length
  render()
  if(clips.length!==results.length)flash('部分演示素材无法载入，请检查浏览器的视频解码支持。')
 }).catch(()=>flash('素材无法载入，请在本地工作台中打开'))
}
function spaceGuide(){
 const key='ll.guide.v3.jx'+(llDemo?'.example':'.own')
 const steps=llDemo?['演示记录仅保存在本机的独立演示空间。使用「查找素材库动效」检索示例，打开素材，设置入点和出点后加入选片单。']:
  ['选择本机目录临时预览视频。持续索引可将素材放入 apps/jx/视频，或关闭工作台后双击 apps/jx 中的「选择素材目录」启动。','首次索引请保持硬盘连接，完成后搜索人物动作或镜头。','设置入点和出点，加入选片单后导出研究清单。']
 taskPage(llDemo?'体验演示数据':'接入我的数据','<section id="ll-steps"></section>')
 const section=$('#ll-steps')
 function draw(step){
  if(!Number.isInteger(step)||step<0||step>=steps.length)step=0
  localStorage.setItem(key,String(step))
  section.innerHTML='<h3>第 '+(step+1)+' 步，共 '+steps.length+' 步</h3><p>'+esc(steps[step])+'</p>'
  if(!llDemo&&!step){
   const pick=document.createElement('input')
   pick.type='file';pick.webkitdirectory=true;pick.multiple=true
   pick.setAttribute('aria-label','选择目录临时预览')
   pick.onchange=async()=>{
    const files=[...pick.files].filter(f=>f.type.startsWith('video/'))
    if(!files.length)return flash('此目录内没有可预览的视频')
    close()
    await $('#files').onchange({target:{files}})
    flash('找到 '+files.length+' 个视频，临时预览前 '+Math.min(12,files.length)+' 个，刷新后释放。')
   }
   section.append(pick)
  }
  const actions=document.createElement('div')
  actions.className='actions'
  function button(name,run){
   const b=document.createElement('button')
   b.type='button';b.className='line';b.textContent=name;b.onclick=run
   actions.append(b)
  }
  if(llDemo)button('切换到个人空间',()=>$('#ll-mode').click())
  if(step)button('上一步',()=>draw(step-1))
  if(step===steps.length-1)button('完成阅读',()=>{localStorage.setItem(key,String(steps.length));close()})
  else button('下一步',()=>draw(step+1))
  const a=document.createElement('a')
  a.href='https://llmseeding.cn/';a.rel='noreferrer';a.textContent='联系刘量定制接入'
  actions.append(a)
  section.append(actions)
 }
 draw(Number(localStorage.getItem(key)))
}
function personalSettings(){
 const key='ll.personal.preferences.v1.jx'
 const labels={brand:'品牌或门店名称',audience:'目标客户',voice:'内容风格',region:'服务区域',topic:'重点选题',competitor:'竞争品牌'}
 const section=document.createElement('section')
 section.id='ll-settings'
 section.innerHTML='<p>只共享勾选字段。下载后在其他工作台导入同一份 JSON，请勿填写密码、密钥或客户联系方式。</p><div class="ll-fields"></div><div class="actions"></div><p role="status"></p>'
 const fields={},status=section.querySelector('[role=status]')
 for(const [k,v] of Object.entries(labels)){
  const row=document.createElement('div')
  row.innerHTML='<label><input type="checkbox" aria-label="共享'+v+'">'+v+'</label><input type="text" maxlength="120" placeholder="'+v+'" aria-label="'+v+'">'
  section.querySelector('.ll-fields').append(row)
  const [check,input]=row.querySelectorAll('input')
  fields[k]={check,input}
 }
 function apply(data){
  for(const [k,f] of Object.entries(fields))f.input.value=typeof data?.[k]==='string'?data[k].slice(0,120):''
 }
 function collect(share=false){return Object.fromEntries(Object.entries(fields).filter(([,f])=>!share||f.check.checked).map(([k,f])=>[k,f.input.value.trim()]))}
 try{apply(JSON.parse(localStorage.getItem(key)||'{}'))}catch{status.textContent='原有配置无法读取，请重新填写。'}
 function action(title,fn){
  const b=document.createElement('button')
  b.type='button';b.className='line';b.textContent=title;b.onclick=fn
  section.querySelector('.actions').append(b)
 }
 action('保存本机配置',()=>{
  try{localStorage.setItem(key,JSON.stringify(collect()));status.textContent='已保存到当前工作台。'}
  catch{status.textContent='保存失败，请检查浏览器存储权限。'}
 })
 action('导出选中字段',()=>{
  const data=collect(true)
  if(!Object.keys(data).length){status.textContent='请先勾选允许共享的字段';return}
  download('刘量-共享配置.json',JSON.stringify({schema:'ll.preferences.1',data}),'application/json')
 })
 const file=document.createElement('input')
 file.type='file';file.accept='.json';file.setAttribute('aria-label','导入共享配置')
 section.querySelector('.actions').before(file)
 file.onchange=async()=>{
  try{
   const f=file.files[0];if(!f||f.size>8192)throw Error()
   const obj=JSON.parse(await f.text())
   if(obj.schema!=='ll.preferences.1'||!obj.data||typeof obj.data!=='object'||Array.isArray(obj.data))throw Error()
   apply({...collect(),...obj.data});status.textContent='已填入配置，请核对后保存。'
  }catch{status.textContent='请选择工作台导出的共享配置 JSON'}
  finally{file.value=''}
 }
 action('用于当前任务',()=>{
  const d=collect(),val=d.topic||d.brand
  if(!val){status.textContent='请先填写重点选题或品牌名称。';return}
  const el=$('#q')
  if(!el){status.textContent='请先回到全部素材页，再将配置用于检索。';return}
  if(el.value){status.textContent='当前输入框有内容，已保留原文。';return}
  close()
  el.value=val;el.dispatchEvent(new Event('input',{bubbles:true}));el.focus()
 })
 action('清除本机配置',async()=>{
  if(!await askInPage('清除当前工作台的共享配置和未保存的字段？'))return
  localStorage.removeItem(key);apply({})
  for(const f of Object.values(fields))f.check.checked=false
  status.textContent='已清除当前工作台配置。'
 })
 return section
}
