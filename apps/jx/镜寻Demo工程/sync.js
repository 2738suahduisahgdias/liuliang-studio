// D07 · merge backend changes without page reloads or replacing a live editor/player.
const ingest=(()=>{
 let revision=inventory.revision||'',lastF=inventory.latest||1000000,lastV=base.reduce((m,a)=>Math.max(m,a.v),100000)
 let scan=inventory.scan||{},dirty=false,changedAI=false,running=false,offlineService=false,refreshTimer
 function stateText(){
  if(offlineService)return '等待本机服务'
  if(scan.pending)return '等待写入完成 · '+scan.pending
  if(scan.busy)return '核对新增视频'
  return scan.watch?'自动入库中':'定时补扫'
 }
 function message(){
  if(offlineService)return '本机服务暂时不可用，正在尝试重连。'
  return stateText()+' · '+(scan.online||0)+' 个监视位置 · 本次启动已新增 '+(scan.added||0)+' 条'+(scan.changed?' · '+scan.changed+' 条原路径变化待核对':'')+(scan.unverified?' · '+scan.unverified+' 条未通过校验':'')+(scan.blocked?' · '+scan.blocked+' 处无法读取':'')+(scan.errors?' · 部分任务未完成，将自动重试':'')+(scan.last?' · 最近核对 '+new Date(scan.last*1000).toLocaleTimeString('zh-CN'):'')
 }
 function updateStatus(){
  for(const el of $$('.autoSyncInfo'))el.textContent=message()
  const title=$('#autoSync')
  if(title){title.textContent=stateText();title.title=message();title.classList.toggle('offlineSync',offlineService||!scan.watch)}
 }
 function present(){
  if(document.hidden||dialog.open||!(dirty||changedAI))return
  const entered=document.activeElement
  if(entered?.matches('input,textarea,select,[contenteditable]')&&entered.id!=='vxSearch'&&entered.id!=='aiQ')return
  if(tab==='graph'&&$('#vxCanvas')){
   if($('#vxCanvas').matches(':active'))return
   if(dirty)$('#vxFilter').outerHTML=pickList('vxFilter','所有硬盘',drives,vxFilter)
   if(!vxSimilar){
    const y=$('#vxRail').scrollTop
    drawGraph(true);$('#vxRail').scrollTop=y
   }
  }else if(tab==='classify'&&$('#aiQ')){
   const el=$('#aiQ'),active=document.activeElement===el,cursor=el.selectionStart
   classify()
   if(active){$('#aiQ').focus({preventScroll:true});$('#aiQ').setSelectionRange(cursor,cursor)}
  }else if(tab==='all'||tab==='star'){
   if(sel){
    const tags=$('#detail .aiBits')
    if(tags)tags.outerHTML=aiBits(sel)
    return
   }
   if($('#q')?.value!==query)return
   if(query){
    const fresh=localSearch(query)
    hits=unique([...fresh,...hits])
   }
   library()
  }else if(tab==='disk'&&dirty)videoAction('vxProgress')
  dirty=changedAI=false
 }
 function remove(ids){
  const gone=new Set(ids.filter(i=>i>100000&&videoMap.has(i)))
  if(!gone.size)return
  for(let i=base.length-1;i>=0;i--)if(gone.has(base[i].v))base.splice(i,1)
  inventory.items=inventory.items.filter(row=>!gone.has(row[0]))
  hits=hits.filter(a=>!gone.has(a.v))
  for(const v of gone){
   videoMap.delete(v);delete inventory.notes[v];delete inventory.points[v]
   delete AI.tags[v];delete AI.seen[v];delete AI.near[v]
  }
  if(sel&&gone.has(sel.v)&&!dialog.open)sel=null
  for(const [id,row] of Object.entries(AI.near))if(gone.has(row[0]))delete AI.near[id]
  aiUpdate(AI);changedAI=true;revision=''
  buildDirs();dirty=true
  for(const key of dirOpen)if(!dirLookup.get(key)?.children.size)dirOpen.delete(key)
  redrawDirs()
  const label=$('#links [data-do="go:all"] small')
  if(label)label.textContent=everyone().length
  present()
 }
 function merge(data){
  if(data.removed?.length)remove(data.removed)
  if(data.notes)Object.assign(inventory.notes,data.notes)
  const count=base.length
  for(const row of data.items){
   lastV=Math.max(lastV,row[0])
   if(videoMap.has(row[0]))continue
   const a=fromCatalog(row)
   inventory.items.push(row);base.push(a);videoMap.set(a.v,a)
   if(!drives.includes(a.drive))drives.push(a.drive)
  }
  for(const [v,f,t] of data.points){
   lastF=Math.max(lastF,f)
   const a=videoMap.get(v)
   if(a&&t>0&&!a.frames.some(x=>x[0]===f))a.frames.push([f,t])
  }
  if(data.ai){
   // Defer editing data as well as rendering when a dialog holds tag indices.
   if(!dialog.open){aiUpdate(data.ai);revision=data.revision;changedAI=true}
  }
  if(base.length!==count){
   buildDirs();dirty=true
   redrawDirs()
   const label=$('#links [data-do="go:all"] small')
   if(label)label.textContent=everyone().length
   if(!dialog.open)flash('已自动入库 '+(base.length-count)+' 条视频，后台继续分析画面')
  }
  scan=data.scan;updateStatus();present()
  if(tab==='cleanup'&&!dialog.open)cleanReview.refresh(scan.reviewed)
 }
 async function poll(){
  if(!live||running)return
  running=true;clearTimeout(refreshTimer)
  try{
   if(!document.hidden){
    const res=await fetch('/sync?v='+lastV+'&f='+lastF+'&rev='+encodeURIComponent(revision),{cache:'no-store',signal:AbortSignal.timeout(20000)})
    if(!res.ok)throw Error()
    const reply=await res.json();offlineService=false;merge(reply)
   }
  }catch{offlineService=true;updateStatus()}
  finally{running=false;refreshTimer=setTimeout(poll,offlineService?8000:4000)}
 }
 if(live){
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})
  dialog.addEventListener('close',()=>setTimeout(present,0))
  setTimeout(poll,1000)
 }
 return {poll,remove,updateStatus,stateText,message}
})()
