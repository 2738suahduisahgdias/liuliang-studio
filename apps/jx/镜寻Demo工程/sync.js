// D07 · merge backend changes without page reloads or replacing a live editor/player.
const ingest=(()=>{
 let revision=inventory.revision||'',lastF=inventory.latest||1000000,lastV=inventory.items.reduce((m,r)=>Math.max(m,r[0]),100000)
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
  if(document.hidden||document.getElementById('jxChoicePage')||dialog.open||!(dirty||changedAI))return
  const entered=document.activeElement
  if(entered?.matches('input,textarea,jx-choice,jx-choice button,[contenteditable]')&&entered.id!=='vxSearch'&&entered.id!=='aiQ')return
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
   freshMedia()
  }else if(tab==='disk'&&dirty)videoAction('vxProgress')
  dirty=changedAI=false
 }
 function remove(ids){
  for(const v of ids)resourceMap.delete(v)
  const missing=new Set(ids)
  inventory.items=inventory.items.filter(row=>!missing.has(row[0]))
  const gone=new Set(ids.filter(i=>videoMap.has(i)))
  if(!gone.size)return
  for(let i=base.length-1;i>=0;i--)if(gone.has(base[i].v))base.splice(i,1)
  hits=hits.filter(a=>!gone.has(a.v))
  for(const v of gone){
   videoMap.delete(v);delete inventory.notes[v];delete inventory.points[v]
   delete AI.tags[v];delete AI.seen[v];delete AI.near[v]
  }
  if(sel&&gone.has(sel.v)&&!sel.editUid){
   sel=null
   if(['all','star'].includes(tab))library()
  }
  for(const [id,row] of Object.entries(AI.near))if(gone.has(row[0]))delete AI.near[id]
  aiUpdate(AI);changedAI=true;revision=''
  buildDirs();dirty=true
  for(const key of dirOpen)if(!dirLookup.get(key)?.children.size)dirOpen.delete(key)
  redrawDirs()
  const label=$('#links [data-do="go:all"] small')
  if(label)label.textContent=everyone().length
  present()
 }
 function applyOutputs(next){
   const old=inventory.outputMusic||{}
   const changed=JSON.stringify(old.audio)!==JSON.stringify(next.outputMusic.audio)||JSON.stringify(inventory.outputShelf)!==JSON.stringify(next.outputShelf)
   Object.assign(inventory,next)
   if(tab==='web')outputShelf()
   if(changed){
    for(const [id] of old.audio||[]){trackMap.delete(id);delete DATA.waves[id]}
    DATA.audio=DATA.audio.filter(r=>r[1]!=='outputs').concat(next.outputMusic.audio)
    Object.assign(DATA.waves,next.outputMusic.waves)
    for(let j=tracks.length-1;j>=0;j--)if(tracks[j].root==='outputs')tracks.splice(j,1)
    for(const row of next.outputMusic.audio){
     const a=asMusicTrack(row);tracks.push(a);trackMap.set(a.v,a)
    }
    audioCache=null;songFolders=musicFolders();songCountUpdate()
    if(musicNow&&!trackMap.has(musicNow)){
     musicNow=0
     if($('#musicDock'))$('#musicDock').replaceChildren()
    }
    if(tab==='music'){
     if(songActive()&&$('#audioWorks'))$('#audioWorks').innerHTML=workButtons(songActive())
     if(!songFolders.includes(musicDir))musicDir=''
     $('#musicDir').outerHTML=pickList('musicDir','全部原目录',songFolders,musicDir)
     musicList()
    }
   }
  }
 function merge(data){
  const offChanged=data.videoShelf&&JSON.stringify(inventory.videoShelf)!==JSON.stringify(data.videoShelf)
  if(offChanged)inventory.videoShelf=data.videoShelf
  const foldersChanged=offChanged||data.folderRules&&JSON.stringify(data.folderRules)!==JSON.stringify(inventory.folderRules)
  if(foldersChanged){
   inventory.folderRules=data.folderRules
   for(const a of legacyRows)if(!data.removed.includes(a.v)&&!videoMap.has(a.v)){videoMap.set(a.v,a);base.push(a)}
   if(aiFolder&&data.folderRules.some(r=>{const n=dirLookup.get(aiFolder);return n&&(actualDir(n)===r.path||actualDir(n).startsWith(r.path+'/'))}))aiFolder=''
  }
  if(data.removed?.length)remove(data.removed)
  if(data.notes)Object.assign(inventory.notes,data.notes)
  const count=base.length
  for(const row of data.items){
   lastV=Math.max(lastV,row[0])
   if(videoMap.has(row[0])||resourceMap.has(row[0]))continue
   const a=fromCatalog(row)
   inventory.items.push(row)
   if(a.kind){
    resourceMap.set(a.v,a)
    const label=$('#links [data-do="go:resources"] small')
    if(label)label.textContent=resourceMap.size
    if(tab==='resources'&&!dialog.open)resourceRows()
    continue
   }
   base.push(a);videoMap.set(a.v,a)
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
   if(tab==='all'||tab==='star')freshMedia(base.length-count)
  }
  if(data.outputs&&!dialog.open){
   applyOutputs(data.outputs)
  }
  if(foldersChanged){
   buildDirs();redrawDirs();dirty=true
   const countEl=$('#links [data-do="go:all"] small'),resEl=$('#links [data-do="go:resources"] small')
   if(countEl)countEl.textContent=everyone().length
   if(resEl)resEl.textContent=resourceMap.size
   if(tab==='resources'&&!dialog.open)resourceRows()
  }
  if(offChanged&&!dialog.open){
   if(['organize','people','duplicates','cleanup','disk','stack','basket'].includes(tab))render()
   if(tab==='web')web()
   if(tab==='music'&&songActive()&&$('#audioWorks'))$('#audioWorks').innerHTML=workButtons(songActive())
   if(tab==='all'||tab==='star')freshMedia()
  }
  scan=data.scan;updateStatus();present();syncComparisonTotal(scan.reviewed)
  if(tab==='cleanup'&&!dialog.open)cleanReview.refresh(scan.reviewed)
 }
 async function poll(force=false){
  if(force===true&&running){await new Promise(resolve=>setTimeout(resolve,150));return poll(true)}
  if(!live||running)return
  running=true;clearTimeout(refreshTimer)
  try{
   if(!document.hidden){
    const epoch=songEpoch
    const res=await fetch('/sync?v='+lastV+'&f='+lastF+'&outputs='+(inventory.outputRev||'')+'&rev='+encodeURIComponent(revision),{cache:'no-store',signal:AbortSignal.timeout(20000)})
    if(!res.ok)throw Error()
    const reply=await res.json();offlineService=false;merge(reply)
    if(epoch===songEpoch&&!songBusy&&reply.hiddenMusic&&(reply.hiddenMusic.length!==hiddenSongs.size||reply.hiddenMusic.some(v=>!hiddenSongs.has(v))))applySongs(reply.hiddenMusic)
   }
  }catch{offlineService=true;updateStatus()}
  finally{running=false;refreshTimer=setTimeout(poll,offlineService?8000:4000)}
 }
 if(live){
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})
  dialog.addEventListener('close',()=>setTimeout(present,0))
  setTimeout(poll,1000)
 }
 return {applyOutputs,poll,remove,updateStatus,stateText,message}
})()
