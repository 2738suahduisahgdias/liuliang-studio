// 任务页与确认页使用文档流。离开时恢复列表、表单、焦点及原滚动位置。
let taskOrigin=null, taskReturnY=0, confirmFinish=null
let previousSelection=null
function keepSelection(){
 if(!dialog.open||!$('#offChoices'))return
 previousSelection={nodes:[...dialog.childNodes],style:dialog.className,y:scrollY,focus:document.activeElement}
 dialog.replaceChildren()
}
function backToSelection(){
 const keep=previousSelection;previousSelection=null
 dialog.className=keep.style
 dialog.replaceChildren(...keep.nodes)
 scrollTo(0,keep.y);keep.focus?.focus({preventScroll:true})
}
function showTask(){
 if(!dialog.open){
  taskOrigin=document.activeElement;taskReturnY=scrollY
  document.querySelectorAll('.workspace video, .workspace audio').forEach(v=>v.pause())
 }
 dialog.open=true;dialog.hidden=false
 document.body.classList.add('inTask')
 scrollTo(0,0);dialog.focus({preventScroll:true})
}
dialog.close=()=>{
 if(!dialog.open)return
 dialog.open=false;dialog.hidden=true;document.body.classList.remove('inTask')
 dialog.dispatchEvent(new Event('close'))
 if(taskOrigin?.isConnected)taskOrigin.focus({preventScroll:true})
 scrollTo(0,taskReturnY)
}
function endTask(){
 if(!dialog.open)return
 if(dialog.dispatchEvent(new Event('cancel',{cancelable:true}))){if(previousSelection)return backToSelection();close()}
}
function askInPage(message){
 if(confirmFinish)return Promise.resolve(false)
 const wrap=$('#decisionPage'),source=document.activeElement,y=scrollY
 wrap.innerHTML='<h2>操作确认</h2><p>'+esc(message)+'</p><div class="actions"><button class="line" id="declineAction">取消</button><button class="primary" id="acceptAction">确认继续</button></div>'
 document.body.classList.add('deciding');wrap.hidden=false;scrollTo(0,0)
 return new Promise(resolve=>{
  confirmFinish=result=>{
   confirmFinish=null;document.body.classList.remove('deciding');wrap.hidden=true;wrap.replaceChildren()
   if(source?.isConnected)source.focus({preventScroll:true})
   scrollTo(0,y);resolve(result)
  }
  $('#declineAction').onclick=()=>confirmFinish(false);$('#acceptAction').onclick=()=>confirmFinish(true)
  $('#declineAction').focus()
 })
}

icons.everywhere=icons.menu
const navGroups=[
 ['找素材',['all','star',...(live?['folders']:[]),'web','music']],
 ['做项目',['basket','script','stack']],
 ['整理素材',['organize',...(live?['classify','people']:[]),'graph',...(live?['resources']:[])]],
 ['维护素材库',[...(live?['duplicates','cleanup']:[]),'disk']],
 ['帮助',['settings','note']]
]
function navMarkup(mobilePage=false){
 const counts={all:everyone().length,star:Object.keys(S.stars).length,basket:project().length,cleanup:comparisonTotal,duplicates:comparisonTotal}
 return navGroups.map(([name,ids])=>'<section class="navGroup"><h2>'+name+'</h2>'+ids.map(id=>
  '<button type="button" class="nav '+(tab===id?'on':'')+'" '+(tab===id?'aria-current="page"':'')+' data-do="go:'+id+'">'+icon(id)+'<span>'+views[id]+'</span><small>'+(counts[id]??'')+'</small></button>').join('')+'</section>').join('')
}
function everywhere(){draw('<div class="featureIndex">'+navMarkup(true)+'</div>')}
function projectDock(){
 const node=$('#selectionDock')
 const list=project()
 node.hidden=!['all','star'].includes(tab)
 if(node.hidden)return
 node.innerHTML='<button class="dockHome" data-do="go:basket">'+icon('basket')+'<strong>'+esc(S.project)+'</strong><small>'+list.length+' 段'+(list.length?' · '+list.reduce((n,c)=>n+c.b-c.a,0).toFixed(2)+' 秒':'')+'</small></button>'+
 '<div class="dockClips">'+(list.length?list.map((c,i)=>'<button data-do="recut:'+i+'" aria-label="查看选片 '+(i+1)+' '+esc(c.title)+'">'+(trackMap.has(c.v)?icon('music'):media(c.key.split('-')[1]))+'<span>'+(c.b-c.a).toFixed(2)+'s</span></button>').join(''):'<small>打开镜头，设置入点和出点后加入项目</small>')+'</div>'+
 btn('排序与交接','go:basket','right','text')
 $('.dockClips').scrollLeft=$('.dockClips').scrollWidth
}
function buildNav(){
 const rail=$('#links'),left=$('#links .navs')?.scrollTop||0
 rail.innerHTML='<div class="navs">'+navMarkup()+'</div><div class="navfoot"><div class="state"><i></i>'+(live?'<button id="autoSync" data-do="aiRules">'+esc(ingest.stateText())+'</button>':'本地快照')+'</div></div>'
 $('#links .navs').scrollTop=left
 const active=$('#links .nav.on'),pane=$('#links .navs')
 if(active&&active.offsetParent&&!pane.matches(':hover')&&(active.getBoundingClientRect().bottom>pane.getBoundingClientRect().bottom||active.getBoundingClientRect().top<pane.getBoundingClientRect().top))active.scrollIntoView({block:'nearest'})
 const more=!['all','star','basket'].includes(tab)
 $('#mobileTabs').innerHTML=[['all','找素材'],['star','收藏'],['basket','项目'],['everywhere','全部功能']].map(([id,label])=>'<button type="button" data-do="go:'+id+'" '+(id===tab||id==='everywhere'&&more?'aria-current="page"':'')+'>'+icon(id)+label+'</button>').join('')
 const tools=['all','star','web','organize'].includes(tab)
 $('#head').innerHTML=(cursor?btn('返回','jxBack','','line jxBack'):'')+'<h1>'+esc(assetDir||views[tab])+'</h1><div class="actions">'+bulkButtons()+(tools?btn('存链接','link','link','line')+btn('添加素材','import','plus','primary'):'')+'</div>'
 projectDock()
}

// 草稿不混入已提交搜索，按本机当前浏览会话和时间点保存。
let galleryY=0,searchInput='',mediaKind='all',listMode='时间',userSort='',browseSort='最新添加',focusCard='',lateArrivals=0
const memoDrafts=new Map()
function memoKey(){return 'jx-note:'+key(sel)+':'+sel.t}
function memoText(){
 const id=memoKey()
 if(memoDrafts.has(id))return memoDrafts.get(id)
 try{return sessionStorage.getItem(id)||''}catch{return ''}
}
function saveMemoDraft(value){
 if(!sel)return
 const id=memoKey()
 if(value)memoDrafts.set(id,value);else memoDrafts.delete(id)
 try{if(value)sessionStorage.setItem(id,value);else sessionStorage.removeItem(id)}catch{}
}
document.addEventListener('input',e=>{
 if(e.target.id==='q'){searchInput=e.target.value;describeQuery()}
 if(e.target.id==='memo'){saveMemoDraft(e.target.value);$('#memoStatus').textContent=e.target.value?'本次会话已暂存':'可记录本段用途'}
})
function describeQuery(){
 const line=$('#queryState')
 if(!line)return
 const draft=searchInput.trim()!==query
 line.textContent=draft?(query?'尚未提交修改，当前仍显示「'+query+'」的结果':'尚未搜索，当前列表仅应用筛选条件'):''
 line.hidden=!draft
 $('#finder [data-do="clear"]').hidden=!query&&!searchInput
}
function uxReset(){
 galleryY=0;searchInput='';mediaKind='all';listMode='时间';focusCard='';lateArrivals=0
 userSort='';browseSort=sort
}
function captureUX(){return {galleryY,searchInput,mediaKind,listMode,userSort,browseSort,focusCard,orgFacets:structuredClone(orgFacets)}}
function restoreUX(obj){
 const saved=obj.ux||{};galleryY=saved.galleryY??obj.y??0
 searchInput=saved.searchInput??obj.query??'';mediaKind=saved.mediaKind||'all';listMode=saved.listMode||'时间'
 userSort=saved.userSort||'';browseSort=saved.browseSort||'最新添加';focusCard=saved.focusCard||'';orgFacets=structuredClone(saved.orgFacets||{})
}
function leaveInspector(){
 if(!sel)return
 if(sel.editUid){go('basket');return}
 const last=focusCard||key(sel)
 sel=null;loop=false;view='证据';render();scrollTo({top:galleryY,behavior:'instant'})
 const original=[...shotGroups].find(([,g])=>g.rows.some(a=>key(a)===last))?.[0]
 const node=$$('.tile .shot').find(n=>n.dataset.do==='open:'+(original||last))
 if(node){node.focus({preventScroll:true});node.scrollIntoView({block:'nearest',behavior:'instant'})}
 else $('#q')?.focus({preventScroll:true})
}
function stepInspector(direction){
 const cards=visibleShots(homeItems())
 const group=[...shotGroups.values()].find(g=>g.rows.slice(1).some(a=>key(a)===focusCard))
 const candidates=group?.rows||cards,idx=candidates.findIndex(a=>key(a)===focusCard)
 const next=idx>=0&&candidates[idx+direction]
 if(!next)return flash(direction<0?'已到第一条':'已到最后一条')
 page=Math.max(page,idx+direction+1);checkpoint();openAsset(next)
}
function inspectorBar(){
 return '<div class="inspectHead">'+(!sel.editUid?btn('上一条','uxPrev','','plain')+btn('下一条','uxNext','','plain'):'')+
 '<b title="'+esc(sel.file)+'">'+esc(cardTitle(sel))+'</b>'+btn('','back','close','plain','关闭详情')+'</div>'
}
function uxHotkeys(e){
 if($('#jxChoicePage')||e.isComposing||e.defaultPrevented)return
 if(confirmFinish){if(e.key==='Escape')confirmFinish(false);return}
 if(dialog.open){if(e.key==='Escape')endTask();return}
 if(e.key==='Escape'&&sel){e.preventDefault();leaveInspector();return}
 if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,[contenteditable=true],video,audio,jx-choice,[role=slider]'))return
 if(e.key==='/'&&$('#q')&&!$('#q').closest('[hidden]')){e.preventDefault();$('#q').focus()}
 if(sel&&$('#tin')&&['i','o'].includes(e.key.toLowerCase()))handle(e.key.toLowerCase()==='i'?'in':'out')
 if(sel&&!sel.editUid&&['ArrowLeft','ArrowRight'].includes(e.key)&&!e.target.closest('.timeline,.track')){e.preventDefault();stepInspector(e.key==='ArrowRight'?1:-1)}
}


const genericVideo=/^(preview|demo|render|output|index|final|export|预览|预览片|成片)(?:[-_ .]\d+)?\.[^.]+$/i
function footageType(a){
 if(genericVideo.test(a.file)||/(特效库分发|native-build|\/templates?\/|\/(?:previews?|renders?)\/)/i.test(a.path))return 'preview'
 if(a.origin==='自摄'||/^(DJI|DSC|IMG|MVI|VID|GOPR|GX|GH|C\d{4}|PXL)[_\d-]/i.test(a.file)||/\/(DCIM|相机原片|实拍原片)\//i.test(a.path))return 'camera'
 return 'other'
}
function cardTitle(a){
 if(!genericVideo.test(a.file)&&!/^(fx|pick)\d+\./i.test(a.file))return a.title||a.file
 const names=(a.path||a.dir||'').split('/').filter(s=>s&&!/^(dist|out|build|output|render|public|preview|video|assets|media|mp4|docs|web|catalog|预览|横版|竖版)$/i.test(s))
 const label=names.pop()||a.title||a.file
 return genericVideo.test(a.file)?label:label+' · '+a.title
}
function hitLabel(a){
 if(!query)return ''
 if(a.file.toLowerCase().includes(query.toLowerCase()))return '文件名'
 if(/对白|语音|字幕|台词|转写|转录|口播/.test(a.why))return '对白'
 if(/人工标注|个人笔记|个人说明|歌单笔记/.test(a.why))return '标注'
 if(/相似画面/.test(a.why))return '画面候选'
 if(/AI 候选|自动识别/.test(a.why))return '画面标签'
 return '标题或标签'
}
function hitScore(a){
 const kind=hitLabel(a)
 if(kind==='文件名')return a.file.toLowerCase()===query.toLowerCase()?10000:9000
 return (a.confirmedTerms||0)*100+({对白:70,标注:60,标题或标签:50,画面标签:40,画面候选:10}[kind]||0)+(footageType(a)==='camera'?5:footageType(a)==='preview'?-3:0)
}
function coverFrame(a){
 if(query||tab==='star'||aiFilter||a.frames.length<2||a.t||a.markId)return a.id
 const subject=aiTags(a).find(t=>t[4]!=='no'&&t[2]>0&&t[2]<a.dur*.92&&a.frames.some(f=>f[0]===t[3]))
 return subject?.[3]||a.frames[Math.floor(a.frames.length/2)][0]
}
const shotGroups=new Map()
function visibleShots(list){
 shotGroups.clear()
 if(tab==='star'||listMode==='逐条'||(query&&listMode==='时间'))return list
 const groups=new Map(),leaders=new Map(),ids=new Set(list.map(a=>a.v))
 function leader(v){
  if(!leaders.has(v))return v
  const r=leader(leaders.get(v));leaders.set(v,r);return r
 }
 if(listMode==='相似画面')for(const a of list){
  const peer=AI.near?.[a.v]?.[0]
  if(!ids.has(peer))continue
  const r=leader(a.v),p=leader(peer)
  if(r!==p)leaders.set(Math.max(r,p),Math.min(r,p))
 }
 for(const a of list){
  const path=a.path||a.dir||'',single='i'+key(a)
  let group=single
  if(listMode==='来源')group=[a.origin,a.drive].join('/')
  else if(listMode==='相似画面')group='v'+leader(a.v)
  else if(listMode==='拍摄日')group=a.file.match(/(?:^|_)(20[12]\d[01]\d[0-3]\d)/)?.[1]||single
  else if(listMode==='工程目录')group=path||single
  else if(genericVideo.test(a.file)&&path.includes('/'))group=path.substring(0,path.lastIndexOf('/'))
  else if(a.size>0&&!a.local)group=[a.file,a.size,a.dur,a.w,a.h].join(' · ')
  if(!groups.has(group))groups.set(group,[])
  groups.get(group).push(a)
 }
 const first=[]
 for(const [name,rows] of groups){
  first.push(rows[0])
  if(rows.length>1)shotGroups.set(key(rows[0]),{name,rows})
 }
 return first
}
function groupLink(a){
 const g=shotGroups.get(key(a))
 return g?btn('同组 '+g.rows.length,'uxGroup:'+key(a),'stack','groupLink',g.name+' · 查看同组 '+g.rows.length+' 项'):''
}
function groupPage(k,limit=36){
 const g=shotGroups.get(k)
 if(!g)return
 taskPage('同组素材 · '+g.rows.length,'<p>'+esc(g.name)+'</p><div class="grid all">'+g.rows.slice(0,limit).map(a=>card(a,true)).join('')+'</div>'+(g.rows.length>limit?btn('继续显示','uxGroup:'+k+':'+(limit+36),'','line'):'') ,true)
}
function segment(name,cmd,values,active){
 return '<div class="uxSeg" role="group" aria-label="'+name+'">'+values.map(v=>{
  const [value,text]=Array.isArray(v)?v:[v,v]
  return '<button type="button" data-do="'+cmd+':'+value+'" aria-pressed="'+(active===value)+'">'+text+'</button>'
 }).join('')+'</div>'
}
function filterChips(){
 const list=[['scope',scope!=='全部来源'&&scope],['orient',orient!=='全部画幅'&&orient],['duration',duration!=='全部时长'&&duration],['permit',permit!=='全部状态'&&permit],
 ['drive',localDrive],['ai',aiFilter],['folder',aiFolder&&(dirLookup.get(aiFolder)?.label||aiFolder)],['dir',orgFilter.dir&&folderPath(orgFilter.dir)],['tags',orgFilter.tags?.join('、')],['site',orgFilter.site],['days',orgFilter.days&&'近 '+orgFilter.days+' 天'],['asset',assetDir],
 ['mode',listMode!=='时间'&&listMode],['kind',mediaKind==='preview'?'工程预览':mediaKind==='camera'?'实拍原片':'']]
 return list.filter(x=>x[1])
}
function libraryTools(list,count,busy){
 const chips=filterChips()
 let orders=[['最新添加','最新'],['时长优先','时长'],['最早添加','最早'],['文件名','文件名']]
 if(query)orders.unshift(['推荐顺序','相关度'])
 return '<div id="uxUpdates" role="status">'+refreshLabel()+'</div>'+
 '<div class="uxTools">'+segment('素材类型','uxKind',[['all','全部'],['camera','实拍原片'],['preview','工程预览']],mediaKind)+
 btn('筛选'+(chips.length?' '+chips.length:''),'filter','settings',chips.length?'soft':'line')+
 '<div class="uxSide">'+segment('排序','uxOrder',orders,sort)+'<div class="pair">'+['all','list'].map(i=>btn('','layout:'+i,i,layout===i?'on':'',i==='all'?'网格':'列表')).join('')+'</div></div></div>'+
 (chips.length?'<div class="uxChips">'+chips.map(([k,v])=>btn(v,'uxDrop:'+k,'close','soft','取消 '+v)).join('')+btn('重置条件','unfilter','','text')+'</div>':'')+
 '<div class="uxCount"><span id="uxTotal">'+(busy&&!count?'检索中…':totalLabel(count,list.length))+'</span>'+
 (tab==='all'?btn(listMode==='时间'?(query?'分组':'同名分组'):listMode,'uxGrouping','stack','plain'):'')+
 (query?btn('保存搜索','keep','add','plain')+btn('评价','extra:quality','','plain'):'')+(live&&tab==='all'?btn('隐藏与恢复','uxManage','','plain manageLibrary'):'')+'</div>'
}
function totalLabel(count,n){return count+(query?' 个时间点':' 项')+(n<count?' · 分组后 '+n+' 项':'')}
function refreshLabel(){return lateArrivals?btn((lateArrivals>0?'新增 '+lateArrivals+' 条素材':'索引已更新')+' · 刷新列表','uxRefresh','','soft'):''}
function freshMedia(n=0){
 lateArrivals=n?Math.max(0,lateArrivals)+n:lateArrivals||-1
 if($('#uxUpdates'))$('#uxUpdates').innerHTML=refreshLabel()
}
const filterDefs=[['Origin','素材来源',['全部来源','自摄','网络','本机','AI 生成','未知']],['Orient','画幅',['全部画幅','横屏','竖屏']],['Duration','时长',['全部时长','短于 1 分钟','1 分钟以上']],['Permit','使用状态',['全部状态','已确认可用','待核实','仅参考','受限','已使用','未记录使用']]]
function filtersPage(){
 const current=[scope,orient,duration,permit]
 taskPage('筛选素材','<div class="uxFilter">'+filterDefs.map(([id,title,choices],i)=>'<section><h3>'+title+'</h3><jx-choice aria-label="'+title+'" id="fx'+id+'">'+opts(choices,current[i])+'</jx-choice></section>').join('')+
 '<section><h3>位置与标签</h3>'+pickList('fxDrive','全部硬盘',drives,localDrive)+orgFilters().replaceAll('id="ox','id="fx')+'</section>'+
 '<p>实拍原片和工程预览根据来源、文件名和目录推断，全部保留未识别项。</p></div><div class="actions">'+btn('应用筛选','uxApply','check','primary')+btn('重置条件','unfilter','','line')+btn('取消','close','','plain')+'</div>',true)
}
function uxAction(action){
 const [cmd,value,num]=action.split(':')
 if(cmd==='uxPrev'||cmd==='uxNext')return stepInspector(cmd==='uxPrev'?-1:1)
 if(cmd==='uxManage')return taskPage('隐藏与恢复',banner('隐藏只影响素材库列表，原文件和项目引用保留。')+btn('从全库隐藏','offBatch','','line')+btn('恢复已隐藏 · '+(inventory.videoShelf||[]).length,'offList','','line'))
 if(cmd==='uxGroup')return groupPage(value,+num||36)
 if(cmd==='uxGrouping')return taskPage('浏览方式','<div class="groupChoices">'+[['时间','同名分组','通用预览按上级目录分组，其他同名文件按大小、时长和画幅归组。搜索时逐条显示。'],['逐条','逐条查看','显示每一个素材和版本'],['来源','按来源','按素材来源和硬盘分组'],['工程目录','按工程目录','同一文件夹内的素材归为一组'],['相似画面','按相似画面','使用已索引的相似关系，保留每条原片'],['拍摄日','按拍摄日','按文件名中的日期分组，未识别日期的素材单独列出']].map(([v,label,detail])=>block(label,detail,btn(v===listMode?'已选择':'选用','uxMode:'+v,'',v===listMode?'soft':'line'))).join('')+'</div>')
 if(cmd==='uxRefresh'){
  lateArrivals=0
  if(query)hits=annotate(unique([...hits,...localSearch(query)]),query)
  return library()
 }
 checkpoint()
 if(cmd==='uxApply'){
  const get=k=>$('#fx'+k).value
  ;[scope,orient,duration,permit]=filterDefs.map(([k])=>get(k))
  localDrive=get('Drive')
  orgFilter={site:get('Site'),dir:get('Dir'),tags:get('Tag')?[get('Tag')]:null,days:get('Days')}
 }
 if(cmd==='uxDrop'){
  switch(value){
   case 'scope':scope='全部来源';break
   case 'orient':orient='全部画幅';break
   case 'duration':duration='全部时长';break
   case 'permit':permit='全部状态';break
   case 'drive':localDrive='';break
   case 'folder':aiFolder='';break
   case 'ai':aiFilter='';break
   case 'asset':assetDir='';break
   case 'kind':mediaKind='all';break
   case 'mode':listMode='时间';break
   default:delete orgFilter[value]
  }
 }
 if(cmd==='uxOrder'){sort=value;if(query)userSort=value;else browseSort=value}
 if(cmd==='uxMode')listMode=value
 if(cmd==='uxKind')mediaKind=value
 close();page=18;nav();library()
}
document.addEventListener('click',e=>{
 const pick=e.target.closest('[data-teach-name]')
 if(pick){$('#teachName').value=pick.dataset.teachName;$('#teachName').focus()}
})
document.addEventListener('jxSwitch',e=>{
 const links=e.detail
 taskPage('切换工作台','<div class="uxLinks">'+links.map(([id,name,url])=>id==='jx'?btn(name+' · 当前工作台','close','','soft'):'<a referrerpolicy="no-referrer" href="'+esc(url)+'">'+esc(name)+icon('right')+'</a>').join('')+'</div>',true)
})


function openDirectory(path){
 const earlier=trail.slice(0,cursor).reverse().find(entry=>entry?.tab==='all')
 go('all')
 if(earlier){
  restoreUX(earlier)
  ;({query,hits,notice,scope,orient,duration,permit,sort,localDrive,aiFilter}=earlier)
  orgFilter={...earlier.orgFilter}
 }
 aiFolder=path;render()
 if(earlier?.query&&notice?.startsWith('正在本地分析'))lookup(query)
}
// 只按指针位置取已建立的帧。没有更多帧时，停留后短暂静音预览。
document.addEventListener('pointerover',e=>{
 const shot=e.target.closest('.shot[data-video]')
 if(!shot||e.pointerType==='touch'||shot.contains(e.relatedTarget)||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const a=find(shot.dataset.video),image=shot.querySelector('img')
 if(!image||!a||offline(a)||a.still||a.audio)return
 const first=image.getAttribute('src')
 let video,timer
 const at=event=>{
  if(!live||a.frames.length<2)return
  const rect=shot.getBoundingClientRect(),p=Math.min(.999,Math.max(0,(event.clientX-rect.left)/rect.width))
  const [id,t]=a.frames[Math.floor(a.frames.length*p)]
  if(image.getAttribute('src')!==img(id))image.src=img(id)
  shot.style.setProperty('--progress',(p*100)+'%')
 }
 shot.addEventListener('pointermove',at)
 if(live&&a.frames.length<2)timer=setTimeout(()=>{
  if(!shot.isConnected||!shot.matches(':hover'))return
  video=document.createElement('video');video.playsInline=true;video.muted=true;video.preload='none'
  video.src=a.local||'/media?id='+a.v+'&proxy='+Number(!!a.proxy)
  video.onplaying=()=>video.classList.add('ready')
  shot.prepend(video)
  video.play().catch(()=>video?.remove())
 },450)
 shot.addEventListener('pointerleave',()=>{
  clearTimeout(timer);shot.removeEventListener('pointermove',at)
  shot.style.removeProperty('--progress');image.src=shot.dataset.cover&&shotCache.get(a.v)||first
  if(video){video.pause();video.removeAttribute('src');video.load();video.remove()}
 },{once:true})
})


// 仅处理当前视口中首帧近乎空白的小视频。取原片内部帧，缓存仅在本页内存中。
const shotCache=new Map(),pendingCovers=new Map()
let readingCovers=0
function frameContrast(source){
 const c=document.createElement('canvas');c.width=32;c.height=18
 const ctx=c.getContext('2d',{willReadFrequently:true})
 ctx.drawImage(source,0,0,32,18)
 const bytes=ctx.getImageData(0,0,32,18).data
 let total=0,square=0
 for(let i=0;i<bytes.length;i+=4){
  const light=(bytes[i]+2*bytes[i+1]+bytes[i+2])/4
  total+=light;square+=light*light
 }
 return Math.sqrt(Math.max(0,square/576-(total/576)**2))
}
function cacheCover(id,url){
 if(shotCache.size>=64)shotCache.delete(shotCache.keys().next().value)
 shotCache.set(id,url)
 if(url)for(const target of $$('.shot[data-cover="'+id+'"] img'))if(target.getAttribute('src')!==url)target.src=url
}
function getPoster(a){
 const el=document.createElement('video')
 let ended=false,step=0
 const timer=setTimeout(()=>done(''),4300)
 function done(url){
  if(ended)return
  ended=true;clearTimeout(timer)
  el.onloadedmetadata=el.onseeked=el.onerror=null
  el.removeAttribute('src');el.load()
  pendingCovers.delete(a.v);cacheCover(a.v,url);readingCovers--
  runCovers()
 }
 el.preload='metadata';el.muted=true;el.playsInline=true
 el.onloadedmetadata=()=>{el.currentTime=a.dur*.43}
 el.onseeked=()=>{
  try{
   if(frameContrast(el)<12&&step++===0){el.currentTime=a.dur*.69;return}
   if(frameContrast(el)<9)return done('')
   const c=document.createElement('canvas'),scale=Math.min(1,440/Math.max(el.videoWidth,el.videoHeight))
   c.width=Math.max(1,Math.round(el.videoWidth*scale));c.height=Math.max(1,Math.round(el.videoHeight*scale))
   c.getContext('2d').drawImage(el,0,0,c.width,c.height)
   done(c.toDataURL('image/jpeg',.84))
  }catch{done('')}
 }
 el.onerror=()=>done('')
 el.src='/media?id='+a.v+'&proxy=0'
}
function runCovers(){
 for(const [v,a] of pendingCovers){
  if(readingCovers>=2)return
  if(!a)continue
  if(!document.querySelector('.shot[data-cover="'+v+'"]')){pendingCovers.delete(v);continue}
  pendingCovers.set(v,null);readingCovers++;getPoster(a)
 }
}
document.addEventListener('load',e=>{
 const el=e.target
 if(!live||el.tagName!=='IMG'||!el.parentElement?.matches('.shot[data-cover]'))return
 const a=find(el.parentElement.dataset.cover)
 if(!a||a.lockedPath||a.local||a.frames.length!==1||a.dur<.4||a.dur>40||!a.size||a.size>5000000||a.codec!=='h264')return
 if(shotCache.has(a.v)){
  const url=shotCache.get(a.v)
  if(url&&el.getAttribute('src')!==url)el.src=url
  return
 }
 try{
  if(!pendingCovers.has(a.v)&&frameContrast(el)<14){pendingCovers.set(a.v,a);runCovers()}
 }catch{}
},true)
