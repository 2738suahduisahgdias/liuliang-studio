// D07.2 · Single-file and reviewed batch moves to macOS Trash.
icons.cleanup='M4 4h16v16H4zM12 4v16M7 9h2m-2 4h2m6-4h2m-2 4h2'
function cleanup(){return cleanReview.load()}
function cleanAction(act){return cleanReview.act(act)}
// Keep both loaded and persisted references. Another tab may have saved a newer project.
function videoReferences(){
 const index=new Map()
 const add=(v,reason)=>{
  const id=Number(v)
  if(!id)return
  if(!index.has(id))index.set(id,new Set())
  index.get(id).add(reason)
 }
 const noteRefs=(text,reason)=>{
  for(const m of String(text||'').matchAll(/\[\[视频:(\d+)\|/g))add(m[1],reason)
 }
 const locks=(project,script)=>{
  for(const [line,key] of Object.entries(script?.locked||{}))
   add(String(key).split('-')[0],project+' · 稿件锁定第 '+(+line+1)+' 段')
 }
 function read(s){
  for(const c of s.cuts||[])add(c.v,(c.project||s.project)+' · 项目选片')
  for(const c of s.used||[])add(c.v,(c.project||s.project)+' · 已用记录')
  for(const c of s.notes||[]){add(c.v,'素材笔记');noteRefs(c.text,'笔记关联')}
  for(const c of s.organizer?.marks||[])add(c.v,'片段标签')
  for(const l of s.links||[])add(l.bound,'绑定书签')
  for(const k of Object.keys(s.stars||{}))add(k.split('-')[0],'收藏镜头')
  for(const snapshot of s.archives||[])for(const c of snapshot.items||[])
   add(c.v||String(c.key).split('-')[0],(snapshot.project||c.project||'项目')+' · 快照 '+(snapshot.time||''))
  locks(s.project,s)
  for(const [key,script] of Object.entries(s.projectScripts||{})){
   const name=key.replace(/^p:/,'')
   if(name!==s.project)locks(name,script)
  }
 }
 try{
  read(S)
  const stored=JSON.parse(localStorage.getItem(storage)||'{}')
  if(!stored||typeof stored!=='object'||Array.isArray(stored))throw Error()
  read(stored)
  for(const [v,n] of Object.entries(inventory.notes)){
   add(v,'素材说明')
   noteRefs(n.body,'被视频 '+v+' 的笔记引用')
  }
 }catch{return ()=> '项目记录读取失败，暂停清理'}
 return v=>[...(index.get(+v)||[])].join('、')
}
const cleanReview=(()=>{
 const store='jingxun-clean-review-1'
 let data,request=0,mode='exact',query='',same=false,picked=0,groups=[],both=[],spans=[],refs,markers={}
 let pairToken=0,refreshing=false,confirming=null,moving=false
 try{markers=JSON.parse(localStorage.getItem(store))||{}}catch{}
 const pathOf=v=>parentOf(find(v))+'/'+find(v).file
 const size=n=>n>0&&n<1e6?Math.ceil(n/1000)+' KB':n?aiSize(n):'大小未知'
 const fmt=t=>{const ms=Math.round(t*1000)
  return tm(ms/1000)+(ms%1000?'.'+String(ms%1000).padStart(3,'0').replace(/0+$/,''):'')}
 const pct=(t,d)=>Math.max(0,Math.min(100,t/d*100))
 const key=(a,b)=>Math.min(a,b)+'-'+Math.max(a,b)
 const matches=(a,b)=>data.pairs?.[key(a,b)]
 const badge=v=>refs(v)||(/\/Library\/|\.photoslibrary\//i.test(pathOf(v))?'应用或图库文件，建议保留':'')
 function singleProtection(v){
  refs=videoReferences()
  try{markers=JSON.parse(localStorage.getItem(store))||{}}catch{return '本地标记读取失败'}
  if(v<=100000||!find(v)?.path||find(v)?.lockedPath)return '受保护的原始素材'
  return markers[v]==='保留'?'已标记保留':badge(v)
 }
 const isVersion=()=>mode==='version'
 // D07.2 · Selection is a snapshot of file ID -> retained ID, never of list positions.
 const batch=(()=>{
  let active=false,choices=new Map(),candidates=new Map(),keepers=new Map()
  let plan=null,job=null,report=null,timer=null,stopSent=false,skip=[],message=''
  const endpoint='/cleanup-trash',session='jx-clean-active-job'
  const enabled=()=>active&&!isVersion()&&!job
  const protectedBy=v=>{
   const a=find(v)
   if(!a?.path||a.lockedPath||v<=100000)return '原始样本'
   if(markers[v]&&markers[v]!=='未标记')return '已标记'+markers[v]
   if(refs(v))return refs(v)
   if(/\/Library\/|\.photoslibrary\//i.test(a.path+'/'))return '应用或图库文件'
   return ''
  }
  function build(){
   candidates.clear()
   if(!enabled())return
   refs=videoReferences()
   const q=query.toLowerCase().trim()
   for(const g of groups){
    const sets=new Map()
    g.targets=[];g.info=[]
    for(const v of g.ids){
     const part=same?parentOf(find(v)):''
     if(!sets.has(part))sets.set(part,[])
     sets.get(part).push({v,reason:protectedBy(v),match:!q||pathOf(v).toLowerCase().includes(q)})
    }
    for(const [part,rows] of sets){
     if(rows.length<2||!rows.some(r=>r.match))continue
     const slot=g.hash+'/'+part
     const keep=rows.find(r=>r.v===keepers.get(slot))||rows.find(r=>markers[r.v]==='保留')||
       rows.find(r=>r.reason)||rows.find(r=>!r.match)||rows[0]
     for(const r of rows){
      const canMove=r.match&&!r.reason&&r!==keep
      if(canMove){g.targets.push(r.v);candidates.set(r.v,keep.v)}
      g.info.push({...r,keep:r===keep,slot,canMove})
     }
    }
   }
   // New arrivals are never checked implicitly, even after "select filtered".
   for(const [v,peer] of choices)if(candidates.get(v)!==peer)choices.delete(v)
  }
  function groupBox(g,i){
   if(!enabled())return ''
   const n=g.targets.filter(v=>choices.has(v)).length
   return '<input type="checkbox" class="cbGroup" aria-label="勾选第 '+(i+1)+' 组的可选副本" data-idx="'+i+'" '+(!g.targets.length?'disabled':n===g.targets.length?'checked':'')+(n&&n<g.targets.length?' data-mixed':'')+'>'
  }
  function checkboxes(){
   for(const el of $$('#cleanList .cbGroup')){
    const g=groups[+el.dataset.idx]
    const n=g.targets.filter(v=>choices.has(v)).length
    el.indeterminate=n>0&&n<g.targets.length
    el.checked=n>0&&n===g.targets.length
    el.onchange=()=>pick(g.targets,el.checked)
   }
  }
  function pick(ids,on){
   if(!enabled())return
   for(const v of ids){
    if(on&&candidates.has(v))choices.set(v,candidates.get(v))
    else choices.delete(v)
   }
   bar();checkboxes()
   for(const cb of $$('#cbCopies input'))cb.checked=choices.has(+cb.dataset.id)
  }
  function copies(){
   const el=$('#cbCopies')
   if(!el)return
   const g=groups[picked]
   if(!enabled()||!g){el.hidden=true;el.innerHTML='';return}
   const scroll=el.scrollTop
   el.hidden=false
   el.innerHTML='<h4>勾选要移走的文件</h4>'+g.info.map(r=>{
    const v=r.v
    const label=r.keep?['本次保留',r.reason].filter(Boolean).join(' · '):r.reason||(!r.match?'筛选范围外':'')
    return '<div class="cbFile"><label><input type="checkbox" aria-label="选中副本 '+esc(pathOf(v))+'" data-id="'+v+'" '+(r.canMove?'':'disabled ')+(choices.has(v)?'checked':'')+'><span>'+esc(pathOf(v))+'</span></label>'+
     (label?'<small>'+esc(label)+'</small>':btn('改留这份','cleanBulkKeep:'+v,'','text'))+'</div>'
   }).join('')
   for(const cb of el.querySelectorAll('input'))cb.onchange=()=>pick([+cb.dataset.id],cb.checked)
   el.scrollTop=scroll
  }
  function bar(){
   const bar=$('#cbBar'),toggle=$('#cbToggle')
   if(!bar||!toggle)return
   toggle.hidden=isVersion()||!!job
   toggle.textContent=enabled()?'退出批量':'批量移至 Mac 废纸篓'
   $('#cleanRoom').classList.toggle('cbActive',enabled())
   bar.hidden=!enabled()
   if(!enabled()){bar.innerHTML='';return}
   let bytes=0
   for(const v of choices.keys())bytes+=find(v)?.size||0
   const n=choices.size
   bar.innerHTML='<div class="cbPick"><label><input type="checkbox" id="cbAll">选全部匹配的可选副本（'+compact(candidates.size)+'）</label>'+
    '<span aria-live="polite">已选 <strong>'+compact(n)+' 份</strong> · '+(n?size(bytes):'0 B')+'</span>'+
    (n?btn('清空选择','cleanBulkClear','','text'):'')+
    '<button type="button" class="cbReview" data-do="cleanBulkReview" '+(n?'':'disabled')+'>核对并移至 Mac 废纸篓</button></div>'+
    '<p>只选当前筛选范围内的完全重复文件，每组至少保留一份。跳过已标记、已有选片、项目快照、稿件锁定、引用或说明、应用和图库文件。</p>'
   const all=$('#cbAll')
   all.disabled=!candidates.size
   all.checked=n>0&&n===candidates.size
   all.indeterminate=n>0&&!all.checked
   all.onchange=()=>pick([...candidates.keys()],all.checked)
  }
  function show(){
   build();bar();copies();listGroups(true)
  }
  function leave(){
   active=false;choices.clear();keepers.clear();candidates.clear();plan=null
  }
  const errorText=e=>e.data?.error||'无法确认处理状态，请检查本机服务。'
  function errors(list){
   if(!list?.length)return ''
   return '<section class="cbErrors"><h4>'+compact(list.length)+' 份跳过或失败的文件</h4>'+
    list.map(r=>'<p>'+esc(r.path||(find(r.v)?pathOf(r.v):'编号 '+r.v))+' · '+esc(r.error)+'</p>').join('')+'</section>'
  }
  function guard(){
   try{markers=JSON.parse(localStorage.getItem(store))||{}}catch{return false}
   const old=choices.size
   build();bar();checkboxes();copies()
   return old>0&&old===choices.size
  }
  async function reviewSelection(){
   if(!enabled()||!choices.size||moving)return
   if(!guard())return flash('部分文件状态有变化，请核对剩余选择。')
   for(const player of $$('#cleanPair video'))player.pause()
   const pairs=[...choices.entries()]
   taskPage('核对批量移至 Mac 废纸篓','<div id="cbCheck">正在检查 '+compact(pairs.length)+' 份文件和各组保留项…</div>'+btn('取消','close','','line'),true)
   const check=$('#cbCheck')
   plan=null
   try{
    const reply=await postLocal(endpoint,{op:'batchPrepare',pairs})
    if(!check.isConnected||!dialog.open)return
    const {token,files:rows,skipped}=reply
    if(!Array.isArray(rows)||!Array.isArray(skipped)||rows.length+skipped.length!==pairs.length||
       rows.some(r=>choices.get(r.v)!==r.peer||pathOf(r.v)!==r.path||pathOf(r.peer)!==r.keepPath))throw Error('stale')
    if(!rows.length||!token){
     check.innerHTML='本次没有可以安全移走的文件。'+errors(skipped)
     return
    }
    plan={token,rows,skipped}
    const groupsByKeep=new Map()
    for(const r of rows){
     if(!groupsByKeep.has(r.keepPath))groupsByKeep.set(r.keepPath,[])
     groupsByKeep.get(r.keepPath).push(r)
    }
    const total=rows.reduce((n,r)=>n+r.size,0)
    check.parentElement.innerHTML='<div id="cbPlan"><b>将移走 '+compact(rows.length)+' 份 · '+size(total)+'</b>　保留 '+compact(groupsByKeep.size)+' 份对照文件'+
     errors(skipped)+'<div class="cbPaths">'+[...groupsByKeep].map(([keep,items])=>
      '<section><p><b>保留</b><span>'+esc(keep)+'</span></p>'+items.map(r=>'<p><b>移走</b><span>'+esc(r.path)+'</span></p>').join('')+'</section>').join('')+'</div>'+
     '<p class="clWarning">请核对备份和外部工程引用。确认后将在后台逐份复验并移到 Mac 废纸篓，关闭网页后仍会继续。清空废纸篓前可在访达放回。</p>'+
     '<label class="clAck"><input type="checkbox" id="cbConsent">我已核对上方的保留和移走路径</label>'+
     '<p id="cbFailure" role="status"></p><div class="clDecision actions">'+btn('取消','close','','line')+
     '<button class="line clTrash" id="cbStart" data-do="cleanBulkStart" disabled>确认移走 '+compact(rows.length)+' 份</button></div></div>'
    $('#cbConsent').onchange=e=>{$('#cbStart').disabled=!e.target.checked}
    $('#cbPlan .clDecision button').focus()
   }catch(e){if(check.isConnected)check.textContent=errorText(e)}
  }
  function statusBox(){
   const box=$('#cbStatus')
   if(!box)return
   box.hidden=!report&&!message
   if(!report){box.textContent=message;return}
   const {total,done,finished,moved,failed,stopped}=report
   const result=finished?(stopped?'批量处理已停止':'批量处理结束'):stopped||stopSent?'正在停止，等待当前文件完成':'后台校验并移动中'
   box.innerHTML='<div class="cbPick"><b>'+result+'</b><span>已移走 '+compact(moved.length)+' 份 · 跳过或失败 '+compact(skip.length+failed.length)+' 份'+
    (finished&&total>done?' · 未处理 '+compact(total-done)+' 份':'')+'</span>'+
    (finished?btn('完成','cleanBulkDismiss','','line'):('<progress max="'+total+'" value="'+done+'"></progress><span>'+compact(done)+' / '+compact(total)+'</span>'+
     (stopSent||stopped?'':btn('停止批量处理','cleanBulkStop','','line'))))+'</div>'+errors([...skip,...failed])+(message?'<p>'+esc(message)+'</p>':'')
  }
  async function watch(key,stop=false){
   clearTimeout(timer)
   try{
    const state=await postLocal(endpoint,{op:stop?'batchStop':'batchStatus',job:key||undefined})
    if(!state.job||job&&job!==state.job||!job&&key&&report?.job===key&&report.finished)return
    if(!job){job=state.job;leave();showIfOpen()}
    report=state;message=''
    if(state.finished){
     job=null;stopSent=false
     try{sessionStorage.removeItem(session)}catch{}
     ingest.remove(state.moved)
     if($('#cbBar')){bar();statusBox();await refresh(-1)}
     ingest.poll()
     if(tab!=='cleanup')flash('批量处理已结束，结果可在视频清理查看。')
     return
    }
   }catch(e){
    if(!key)return
    message=errorText(e)
    if(e.code===409){
     job=null;report=null;stopSent=false
     try{sessionStorage.removeItem(session)}catch{}
     showIfOpen();statusBox();ingest.poll();return
    }
    if(stop)stopSent=false
   }
   statusBox()
   if(job){clearTimeout(timer);timer=setTimeout(()=>watch(job),message?4000:1200)}
  }
  function showIfOpen(){if($('#cbBar'))show()}
  function resume(){
   let key=job
   try{key=key||sessionStorage.getItem(session)}catch{}
   if(key)job=key
   statusBox();bar()
   if(!timer||!job)watch(key)
  }
  async function start(){
   if(moving||!plan||!enabled()||!$('#cbConsent')?.checked)return
   const {rows,token,skipped}=plan
   if(!guard()||rows.some(f=>choices.get(f.v)!==f.peer||protectedBy(f.v))){
    close();plan=null;return flash('文件标记或保留项已改变，请重新核对。')
   }
   moving=true
   const hold=e=>e.preventDefault()
   dialog.addEventListener('cancel',hold)
   dialog.querySelectorAll('button,input').forEach(el=>el.disabled=true)
   try{
    const reply=await postLocal(endpoint,{op:'batchStart',token,count:rows.length,confirm:'exact'})
    job=reply.job
    try{sessionStorage.setItem(session,job)}catch{}
    stopSent=false;message='';skip=skipped
    report={job,total:rows.length,done:0,finished:false,moved:[],failed:[]}
    close();leave();showIfOpen();statusBox();watch(job)
   }catch(e){
    if($('#cbFailure'))$('#cbFailure').textContent=errorText(e)
    dialog.querySelectorAll('[data-do="close"]').forEach(el=>el.disabled=false)
    watch(null)
   }finally{moving=false;dialog.removeEventListener('cancel',hold)}
  }
  function action(cmd,id){
   if(cmd==='cleanBulkStop'&&job){stopSent=true;statusBox();return watch(job,true)}
   if(cmd==='cleanBulkDismiss'){report=null;message='';skip=[];return statusBox()}
   if(job||moving||isVersion())return
   switch(cmd){
    case 'cleanBulk':
     if(active)leave()
     else{active=true;report=null;skip=[];message='';statusBox()}
     return show()
    case 'cleanBulkClear':return pick([...choices.keys()],false)
    case 'cleanBulkKeep':{
     const row=groups[picked]?.info?.find(r=>r.v===id)
     if(!row?.canMove)return
     const before=candidates.get(id),swap=choices.has(id)
     keepers.set(row.slot,id)
     for(const [v,peer] of choices)if(peer===before)choices.set(v,id)
     choices.delete(id);build()
     if(swap&&candidates.has(before))choices.set(before,id)
     return show()
    }
    case 'cleanBulkReview':return reviewSelection()
    case 'cleanBulkStart':return start()
   }
  }
  return {enabled,build,bar,checkboxes,copies,groupBox,leave,action,resume,show,working:()=>!!job}
 })()

 let returning=null,initialized=false
 function capture(){return {mode,query,same,both:[...both],top:$('#cleanList')?.scrollTop||0,y:scrollY,times:$$('#cleanPair video').map(el=>el.currentTime+Number(el.dataset.offset||0))}}
 function restore(s){returning=s;mode=s.mode;query=s.query;same=s.same}
 async function load(){
  const saved=returning;returning=null
  const token=++request
  draw(blank('正在载入视频校验结果…'))
  try{
   const res=await fetch('/compare',{cache:'no-store'})
   if(!res.ok)throw Error()
   const next=await res.json()
   if(token!==request||tab!=='cleanup')return
   data=next;setComparisonTotal(next)
   if(!initialized&&!saved&&!data.groups.length&&data.versions.length)mode='version'
   initialized=true
   refs=videoReferences()

   draw('<div id="cleanRoom"><div class="clTop"><p id="cleanSummary"></p><div class="actions"><button class="line" id="cbToggle" data-do="cleanBulk">批量移至 Mac 废纸篓</button>'+btn('刷新结果','cleanRefresh','time','line')+'</div></div>'+
   '<div class="clStats"></div><p id="cleanExplain"></p>'+
   '<div class="clFilter"><label>'+icon('search')+input('cleanQuery','搜索文件名或路径',query,'search')+'</label><label><input type="checkbox" id="cleanSame" '+(same?'checked':'')+'>同目录</label><span id="cleanCount"></span></div>'+
   '<div id="cbBar" hidden></div><div id="cbStatus" role="status" hidden></div><div class="clLayout"><section id="cleanList" tabindex="0" role="region" aria-label="视频分组，使用上下键切换"></section><section id="cleanPair"></section></div></div>')
   $('#cleanQuery').oninput=e=>{query=e.target.value;reset()}
   $('#cleanSame').onchange=e=>{same=e.target.checked;reset()}
   const list=$('#cleanList')
   list.onscroll=()=>listGroups()
   list.onkeydown=e=>{
    if(!groups.length||!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
    e.preventDefault()
    const n=e.key==='Home'?0:e.key==='End'?groups.length-1:Math.max(0,Math.min(groups.length-1,picked+(e.key==='ArrowUp'?-1:1)))
    if(n!==picked)selectGroup(n,true)
   }
   reset();batch.resume()
   if(saved){
    const n=groups.findIndex(g=>saved.both.length===2&&saved.both.every(v=>g.ids.includes(v)))
    if(n>=0){picked=n;both=saved.both.slice();renderPair();saved.times.forEach((t,i)=>{if(t>0)seek(i,t)})}
    list.scrollTop=saved.top;listGroups(true);scrollTo(0,saved.y)
   }
  }catch{if(token===request&&tab==='cleanup')draw(blank('无法获取比对数据，请检查本机服务。',btn('重试','cleanRefresh','','line')))}
 }
 async function refresh(stamp){
  if(moving||!stamp||!data||(data.reviewed===stamp&&data.count<=base.length)||refreshing||!$('#cleanRoom'))return
  const token=request
  refreshing=true
  try{
   const res=await fetch('/compare',{cache:'no-store',signal:AbortSignal.timeout(15000)})
   if(!res.ok)return
   const next=await res.json()
   if(token!==request||tab!=='cleanup'||dialog.open||!$('#cleanRoom'))return
   const pair=groups[picked]&&both.slice()
   const which=pair&&isVersion()?matches(...pair):null
   if(pair&&isVersion()&&JSON.stringify(which)!==JSON.stringify(next.pairs?.[key(...pair)])&&$$('#cleanPair video').some(el=>!el.paused))return
   data=next;setComparisonTotal(next)
   reset(pair,which)
  }catch{}finally{refreshing=false}
 }
 function preferred(ids){
  const q=query.toLowerCase().trim()
  let fallback=null
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
   const a=ids[i],b=ids[j]
   if(same&&parentOf(find(a))!==parentOf(find(b)))continue
   if(q&&![a,b].some(v=>pathOf(v).toLowerCase().includes(q)))continue
   if(!isVersion()||matches(a,b)?.spans?.length)return [a,b]
   fallback??=[a,b]
  }
  return fallback
 }
 function reset(keep,oldMatch){
  refs=videoReferences()
  $('#cleanSummary').textContent=comparisonSummary(data)+' · 直接移动硬盘原件到 Mac 废纸篓 · 已校验 '+compact(data.checked)+' / '+compact(data.todo)+' 份同大小文件 · 已排除应用与工程资源 · 结果自动更新'
  $('#cleanExplain').textContent=isVersion()?'仅可逐份核对，禁止批量清理。按名称、目录和时长筛选的版本候选，内容可能不同。以下文件不计入上方额外副本统计。':
   !data.extra?'当前没有可计入的额外副本。已排除失效路径、离线文件、硬链接和应用与工程资源。':
   '完全重复的文件共 '+compact(data.groups.length+data.extra)+' 份，每组留 1 份，共留 '+compact(data.groups.length)+' 份，余下 '+compact(data.extra)+' 份。已排除失效路径、离线文件和硬链接。'
  if(!$('#cleanRoom .clStats button')||$('#cleanRoom .clStats').dataset.rev!==String(data.reviewed)){
   const stats=$('#cleanRoom .clStats')
   stats.dataset.rev=String(data.reviewed)
   stats.innerHTML='<button data-do="cleanMode:exact"><b>完全重复</b><strong>'+compact(data.groups.length)+'</strong>组</button><button data-do="cleanMode:version"><b>疑似历史版本</b><strong>'+compact(data.versions.length)+'</strong>组</button><div><b>'+compact(data.extra)+' 份额外副本</b><strong>'+aiSize(data.bytes)+'</strong></div>'
  }
  groups=[]
  const rows=isVersion()?data.versions.map(g=>[0,g,'']):data.groups
  for(const [gain,ids,hash] of rows){
   if(!ids.every(v=>videoMap.has(v)))continue
   const pair=preferred(ids)
   if(pair)groups.push({gain,ids,hash,pair})
  }
  groups.sort((a,b)=>Math.max(...b.ids)-Math.max(...a.ids))
  $$('#cleanRoom .clStats button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.do==='cleanMode:'+mode)))
  $('#cleanCount').textContent=compact(groups.length)+' 组匹配'
  batch.build();batch.bar()
  if(keep){
   const n=groups.findIndex(g=>keep.every(v=>g.ids.includes(v)))
   if(n>=0){
    const scroll=$('#cleanList')
    if(scroll.scrollTop>0)scroll.scrollTop+=rowHeight*(n-picked)
    picked=n;listGroups(true);batch.copies()
    const g=groups[n]
    both.forEach((v,i)=>{
     const sel=$('#cleanPick'+i)
     sel.innerHTML=g.ids.map((id,k)=>'<jx-item value="'+id+'">'+(k+1)+' · '+esc(find(id).file)+'</jx-item>').join('')
     sel.value=v
    })
    if(isVersion()&&JSON.stringify(oldMatch)!==JSON.stringify(matches(...both)))renderPair()
    if(!isVersion())$('#cleanPair .clEvidence p').textContent=proof(g)
    return
   }
  }
  const n=keep?Math.min(picked,Math.max(0,groups.length-1)):0
  if(!keep)$('#cleanList').scrollTop=0
  selectGroup(n,!!keep)
 }
 const rowHeight=64
 function selectGroup(index,reveal=false){
  for(const el of $$('#cleanPair video'))el.pause()
  picked=index
  const g=groups[index],list=$('#cleanList')
  if(reveal){
   const y=index*rowHeight
   if(y<list.scrollTop)list.scrollTop=y
   else if(y+rowHeight>list.scrollTop+list.clientHeight)list.scrollTop=y+rowHeight-list.clientHeight
  }
  const wasFocused=list.contains(document.activeElement)
  listGroups(true)
  if(wasFocused)list.focus({preventScroll:true})
  if(!g){both=[];$('#cleanPair').innerHTML=blank('没有符合条件的素材组。');return}
  both=g.pair.slice();renderPair()
 }
 // Keep thumbnails and DOM proportional to the viewport, even for thousands of groups.
 function listGroups(force=false){
  const list=$('#cleanList')
  if(!list)return
  const start=Math.max(0,Math.floor(list.scrollTop/rowHeight)-6)
  const end=Math.min(groups.length,Math.ceil((list.scrollTop+list.clientHeight)/rowHeight)+6)
  const windowKey=start+'-'+end
  if(!force&&list.dataset.window===windowKey)return
  list.dataset.window=windowKey
  const pad=n=>'<div aria-hidden="true" style="height:'+Math.max(0,n*rowHeight)+'px"></div>'
  list.innerHTML=pad(start)+groups.slice(start,end).map(({pair,ids,gain},i)=>{
   const first=find(pair[0]),n=start+i
   const bulk=batch.enabled()
   return (bulk?'<div class="cbRow">'+batch.groupBox(groups[n],n):'')+'<button type="button" tabindex="-1" data-do="cleanGroup:'+n+'" class="clGroup" aria-pressed="'+(n===picked)+'">'+media(first.id)+'<span><b title="'+esc(first.file)+'">'+esc(first.file)+'</b><small>'+compact(n+1)+'　'+ids.length+' 份 · '+(isVersion()?fmt(first.dur):size(gain))+'</small></span></button>'+(bulk?'</div>':'')
  }).join('')+pad(groups.length-end)
  if(batch.enabled())batch.checkboxes()
  $('#cleanCount').textContent=groups.length?'第 '+compact(picked+1)+' / '+compact(groups.length)+' 组':'0 组匹配'
 }
 window.addEventListener('resize',()=>{if(tab==='cleanup')listGroups(true)})
 const proof=g=>'完整 SHA-256 一致，包含画面及音频。本组 '+g.ids.length+' 份，额外副本合计 '+size(g.gain)+'。'
 function options(side){
  const ids=groups[picked].ids,v=both[side],a=find(v)
  return '<div class="clVideo"><div class="clSelect"><b>'+('AB'[side])+'</b><jx-choice id="cleanPick'+side+'" aria-label="选择视频 '+('AB'[side])+'">'+ids.map((n,i)=>'<jx-item value="'+n+'" '+(n===v?'selected':'')+'>'+(i+1)+' · '+esc(find(n).file)+'</jx-item>').join('')+'</jx-choice></div>'+
   '<video controls playsinline preload="none" id="cleanVideo'+side+'" poster="'+esc(img(a.id))+'" '+(side?'muted':'')+'></video><p class="clError" hidden></p>'+
   '<div class="clMeta"><b>'+fmt(a.dur)+'</b> · '+a.w+' × '+a.h+' · '+size(a.size)+'</div>'+
   '<p>'+(data.times?.[v]?'修改于 '+new Date(data.times[v]).toLocaleString('zh-CN',{hour12:false}):'修改时间未知')+'</p>'+
   '<p class="clPath">'+icon('folder')+esc(pathOf(v))+'</p>'+
   locateButtons(a)+'<div class="clProtect">'+(badge(v)?'<strong>受保护 · '+esc(badge(v))+'</strong>':isVersion()?(ids[0]===v?'修改时间最新':'请对看版本'):'请核对备份用途')+'</div>'+
   '<div class="clActions"><label class="clMark">标记<jx-choice id="cleanMark'+side+'" aria-label="标记视频 '+('AB'[side])+'">'+opts(['未标记','保留','待核对'],markers[v]||'未标记')+'</jx-choice></label>'+(badge(v)?'':btn('移至 Mac 废纸篓','cleanTrash:'+side,'','line clTrash','删除视频 '+('AB'[side])+'，移至 Mac 废纸篓'))+'</div></div>'
 }
 function timeline(side){
  const d=find(both[side]).dur
  return '<div class="clTrack"><b>'+('AB'[side])+'</b><div class="clRail">'+spans.map((s,i)=>'<i data-slot="'+i+'" style="left:'+pct(s[side],d)+'%;width:'+pct(s[2],d)+'%"></i>').join('')+'<em></em><input type="range" id="cleanTrack'+side+'" aria-label="视频 '+('AB'[side])+' 时间线" min="0" max="'+d+'" step="any" value="0"></div><output>'+tm(0)+'</output></div>'
 }
 function renderPair(){
  for(const el of $$('#cleanPair video'))el.pause()
  const [a,b]=both,g=groups[picked],ver=isVersion(),pair=matches(a,b),raw=pair?.spans
  const token=++pairToken
  spans=ver?(raw||[]).map(([l,r,len])=>a<b?[l,r,len]:[r,l,len]).map(([l,r,n])=>[l,r,Math.min(n,find(a).dur-l,find(b).dur-r)]).filter(s=>s[2]>0).sort((x,y)=>x[0]-y[0]):[[0,0,Math.min(find(a).dur,find(b).dur)]]
  const headline=!ver?'整份文件完全相同':!raw?(pair&&Math.min(find(a).dur,find(b).dur)<pair.step?'视频短于采样间隔':'暂时无法比对或尚未分析'):spans.length?spans.length+' 段画面相似 · 约 '+fmt(spans.reduce((n,s)=>n+s[2],0)):'未发现连续相似画面'
  const info=ver?'同目录、文件名含版本标记且时长接近。'+(raw?'每 '+pair.step+' 秒抽样，灰色区域待核对。未比较音频。':'请手动对看画面和音频。'):proof(g)
  $('#cleanPair').innerHTML='<div class="clEvidence '+(ver?'clPartial':'')+'"><div><h3>'+headline+'</h3><p>'+info+'</p></div>'+btn('交换两侧','cleanSwap','','line')+'</div>'+
  '<section id="cbCopies" hidden></section><div class="clDuo">'+options(0)+options(1)+'</div>'+
  '<section class="clCompare"><div class="clToolbar"><b>片段核对</b><span><i></i>'+(ver?'画面相似':'整片一致')+'</span><span><i></i>待核对</span>'+btn('暂停两侧','cleanStop','','line')+'</div>'+
  timeline(0)+timeline(1)+'<p>拖动时间线定位，选中有色片段可联动两侧。B 默认静音。</p>'+
  '<div class="clClips">'+spans.map((s,i)=>'<button data-do="cleanSpan:'+i+'">'+icon('play')+'<b>'+(ver?'片段 '+(i+1):'整片')+'</b><span>A　'+fmt(s[0])+' – '+fmt(s[0]+s[2])+'</span><span>B　'+fmt(s[1])+' – '+fmt(s[1]+s[2])+'</span><small>'+fmt(s[2])+'</small></button>').join('')+'</div></section>'+
  (!ver?'<p class="clHash">SHA-256 · '+esc(g.hash)+'</p>':'')+'<p class="clFoot">标记只保存在本浏览器。引用提示基于当前素材库记录，外部工程需另外核对。</p>'
  batch.copies()
  both.forEach((v,i)=>{
   const a=find(v),el=player(i),track=$('#cleanTrack'+i),mark=$('#cleanMark'+i)
   $('#cleanPick'+i).onchange=e=>{
    const n=Number(e.target.value)
    if(n===both[1-i])both.reverse()
    else{
     both[i]=n
     if(same&&parentOf(find(n))!==parentOf(find(both[1-i]))){
      const other=groups[picked].ids.find(x=>x!==n&&parentOf(find(x))===parentOf(find(n)))
      if(other)both[1-i]=other
      else{e.target.value=v;both[i]=v;flash('该目录只有一份，请先关闭同目录筛选');return}
     }
    }
    renderPair()
   }
   mark.onchange=()=>{
    const draft={...markers,[v]:mark.value}
    try{localStorage.setItem(store,JSON.stringify(draft));markers=draft;if(batch.enabled())batch.show()}
    catch{mark.value=markers[v]||'未标记';flash('无法保存浏览器标记')}
   }
   track.oninput=()=>jump(i,Number(track.value))
   el.onloadedmetadata=()=>{if(!el.dataset.compat&&el.dataset.seek)el.currentTime=Number(el.dataset.seek)}
   el.ontimeupdate=()=>{
    const current=el.currentTime+Number(el.dataset.offset||0)
    if(el.dataset.stop&&current>=Number(el.dataset.stop)){el.pause();delete el.dataset.stop}
    track.value=current;track.previousElementSibling.style.left=pct(current,a.dur)+'%'
    track.parentNode.nextElementSibling.textContent=tm(current)
   }
   el.onerror=()=>{
    if(!el.isConnected||token!==pairToken)return
    const autoplay=el.dataset.requested==='1'||!el.paused
    if(!el.dataset.compat&&a.path){compat(el,v,Number(el.dataset.seek||0));if(autoplay)play(el)}
    else{const err=el.nextElementSibling;err.hidden=false;err.textContent='暂时无法播放，请检查硬盘与文件状态。'}
   }
   el.src='/media?id='+v+'&proxy='+Number(a.proxy&&aiProxy.has(v))
  })
 }
 const player=i=>$('#cleanVideo'+i)
 function compat(el,v,t){el.dataset.compat='1';el.dataset.offset=t;el.src='/compat?id='+v+'&t='+t}
 function play(el){el.dataset.requested='1';el.play().catch(e=>{if(e.name==='NotAllowedError')flash('请点击播放器开始播放')})}
 function seek(i,t,stop){
  const el=player(i);el.pause();el.dataset.requested='';el.dataset.seek=t
  el.dataset.stop=stop||''
  if(el.dataset.compat)compat(el,both[i],t)
  else if(el.readyState)el.currentTime=t
  else{el.preload='metadata';el.load()}
 }
 function highlight(index){
  $$('#cleanRoom [data-slot]').forEach(e=>e.classList.toggle('clOn',+e.dataset.slot===index))
  $$('#cleanRoom .clClips button').forEach((e,i)=>e.setAttribute('aria-pressed',String(i===index)))
 }
 function jump(i,t){
  const index=spans.findIndex(s=>s[i]<=t&&t<s[i]+s[2])
  highlight(index);seek(i,t)
  if(index>=0){const s=spans[index];seek(1-i,s[1-i]+t-s[i])}
 }
 async function askTrash(i){
  if(batch.working())return flash('请等待当前批次结束')
  if(moving||!both[i]||batch.enabled())return
  const why=singleProtection(both[i]);if(why){renderPair();return flash('受保护 · '+why)}
  for(const el of $$('#cleanPair video'))el.pause()
  const v=both[i],peer=both[1-i],ver=isVersion(),side='AB'[i]
  const request={v,peer,mode}
  confirming=request
  taskPage('将视频 '+side+' 移至 Mac 废纸篓？','<p id="clCheck">正在核对两份文件…</p>'+btn('取消','close','','line'))
  try{
   const reply=await postLocal('/cleanup-trash',{op:'prepare',...request})
   if(confirming!==request||!$('#clCheck'))return
   const [target,other]=reply.files
   if(target.v!==v||other.v!==peer||target.path!==pathOf(v)||other.path!==pathOf(peer))throw Error('stale')
   request.token=reply.token
   const file=(lead,f)=>'<div class="clCheckFile"><b>'+lead+' · '+size(f.size)+'</b><p>'+esc(f.path)+'</p></div>'
   $('#clCheck').parentElement.innerHTML=file('将移走 '+side,target)+file('保留在原处 '+'AB'[1-i],other)+
    '<p class="clWarning">'+(ver?'这是疑似历史版本，画面、音频或剪辑可能不同，其他版本不能替代它。':'两份文件内容一致。确认后将重新校验两份文件，仅移动上方这一份。')+
    (badge(v)?' '+esc(badge(v))+'。':'')+' 移动后可能影响引用此路径的工程。可在访达的废纸篓中放回。</p>'+
    (ver?'<label class="clAck"><input id="clAck" type="checkbox">我已核对版本差异，仍要移走这一份</label>':'')+
    '<p id="clError" role="status"></p><div class="actions clDecision">'+btn('取消','close','','line')+btn('确认移至 Mac 废纸篓','cleanConfirm','','line clTrash')+'</div>'
   const confirm=$('[data-do="cleanConfirm"]')
   if(ver){confirm.disabled=true;$('#clAck').onchange=e=>{confirm.disabled=!e.target.checked}}
   $('.clDecision button').focus()
  }catch(e){if($('#clCheck'))$('#clCheck').textContent=e.data?.error||'文件状态无法确认，请刷新后再核对。'}
 }
 async function sendTrash(){
  const req=confirming
  if(!req?.token||moving||!dialog.open||!$('#clError')||req.mode!==mode||!both.includes(req.v)||!both.includes(req.peer))return
  if(req.mode==='version'&&!$('#clAck')?.checked)return
  const why=singleProtection(req.v);if(why){close();confirming=null;renderPair();return flash('已停止清理 · '+why)}
  moving=true
  const msg=$('#clError')
  msg.textContent=req.mode==='exact'?'正在校验两份文件，较大的视频需要一些时间…':'正在核对文件并移至 Mac 废纸篓…'
  const hold=e=>e.preventDefault()
  dialog.addEventListener('cancel',hold)
  dialog.querySelectorAll('button,input').forEach(b=>b.disabled=true)
  try{
   const result=await postLocal('/cleanup-trash',{op:'commit',...req,confirm:req.mode})
   if(result.ok&&result.v===req.v){
    close()
    ingest.remove([req.v])
    flash('已移至 Mac 废纸篓。需要恢复时，可在访达中放回。')
   }
  }catch(e){
   msg.textContent=e.data?.error||'未收到确认，请检查访达中的原文件和废纸篓。'
   dialog.querySelectorAll('[data-do="close"]').forEach(b=>b.disabled=false)
  }finally{
   confirming=null;moving=false;dialog.removeEventListener('cancel',hold)
  }
  if(!dialog.open){await refresh(-1);ingest.poll()}
 }
 function act(act){
  const [cmd,x]=act.split(':'),i=+x
  if(cmd.startsWith('cleanBulk'))return batch.action(cmd,i)
  switch(cmd){
   case 'cleanTrash':return askTrash(i)
   case 'cleanConfirm':return sendTrash()
   case 'cleanRefresh':return load()
   case 'cleanMode':if(mode!==x)batch.leave();mode=x;return reset()
   case 'cleanGroup':return selectGroup(i)
   case 'cleanSwap':both.reverse();return renderPair()
   case 'cleanStop':for(const el of $$('#cleanPair video'))el.pause();return
   case 'cleanSpan':{
    const s=spans[i];highlight(i)
    for(const k of [0,1]){seek(k,s[k],s[k]+s[2]);play(player(k))}
    return
   }
  }
 }
 return {load,act,refresh,capture,restore,bulkIds:()=>groups.flatMap(g=>g.ids)}
})()
