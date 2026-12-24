'use strict'
const llDemo=false/*LL_EXAMPLE*/
const {base,images,req,tests,songs,sings}=DATA, $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], live=!llDemo&&location.protocol==='http:'&&location.hostname==='127.0.0.1'
const icons={all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',star:'M12 3l3 6 6.6 1-4.8 4.5 1.2 6.4-6-3-6 3 1.2-6.4L2.4 10 9 9Z',web:'M21 12a9 9 0 11-18 0 9 9 0 1118 0M3 12h18M12 3Q4 12 12 21Q20 12 12 3',stack:'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',basket:'M3 8h18l-2 12H5zM8 8l3-5M16 8l-3-5M10 12v4M14 12v4',disk:'M3 15l3-11h12l3 11v5H3zM3 14h18M16 17h1',script:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h4',settings:'M3 6h4m4 0h10M3 18h10m4 0h4M3 12h11m4 0h3M7 6a2 2 0 104 0 2 2 0 10-4 0M14 12a2 2 0 104 0 2 2 0 10-4 0M13 18a2 2 0 104 0 2 2 0 10-4 0',plus:'M12 4v16M4 12h16',close:'M5 5l14 14M19 5L5 19',menu:'M3 5h18M3 12h18M3 19h18',search:'M17 10a7 7 0 11-14 0 7 7 0 1114 0M15 15l6 6',spark:'M10 4q1 9 8 9-7 1-8 9-1-8-8-9 7 0 8-9ZM19 2q.4 4 4 4-3.6.5-4 4-.5-3.5-4-4 3.5 0 4-4Z',list:'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',play:'M7 4l13 8-13 8z',copy:'M9 8h11v13H9zM15 5V3H4v13h2',folder:'M3 6a2 2 0 012-2h5l2 3h7a2 2 0 012 2v9a2 2 0 01-2 2H5z',image:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h.1',add:'M5 4h14v16l-7-4-7 4zM9 10h6M12 7v6',link:'M9 8l3-3a5 5 0 017 7l-3 3M8 9l-3 3a5 5 0 107 7l3-3M8 16l8-8',right:'M9 5l7 7-7 7',check:'M4 12l5 5L20 6',down:'M12 3v12M6 10l6 6 6-6M4 17v4h16v-4',time:'M21 12a9 9 0 11-18 0 9 9 0 1118 0M12 7v5l3 2',film:'M3 5h18v14H3zM7 5v14M17 5v14M3 10h4M17 10h4M3 14h4M17 14h4',expand:'M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5',note:'M4 4h16v13l-4 4H4zM8 9h8M8 13h5',people:'M16 20v-2a6 5 0 00-13 0v2M13 7a3.5 3.5 0 11-7 0 3.5 3.5 0 117 0M16 4q6 3 0 6M18 14q4 1 3 6'}
const icon=k=>k?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>':''
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>'&#'+m.charCodeAt(0)+';'),btn=(name,act,ic='',cl='',tip='')=>'<button type="button" data-do="'+esc(act)+'" class="'+cl+'" title="'+esc(tip||name)+'" aria-label="'+esc(tip||name)+'">'+icon(ic)+esc(name)+'</button>',tag=(t,c='')=>'<span class="tag '+c+'">'+esc(t)+'</span>',opts=(l,v)=>l.map(t=>'<jx-item '+(t===v?'selected':'')+'>'+esc(t)+'</jx-item>').join('')
const tm=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].slice(t>=3600?0:1).map(n=>String(n).padStart(2,'0')).join(':'),key=a=>a.v+'-'+a.id+(a.evidenceTime!=null?'-at'+a.evidenceTime:a.markId?'-'+a.markId:''), img=id=>images[id]||(live?'/thumb?id='+Number(id):''),media=(i,cl='')=>'<img class="'+cl+'" src="'+img(i)+'" loading="lazy" alt="">'
const storage=(llDemo?'llsample.':'')+'jingxun-demo-20261213-v2', init={stars:{},notes:[],links:[],flags:{},rights:{},projects:['旅行项目'],project:'旅行项目',cuts:[],used:[],queries:[],feedback:[],review:{},draft:'',locked:{},picks:{},avoid:{},archives:[],offline:[],labels:{},tasks:{},sort:'推荐顺序',log:[]}
let S=JSON.parse(JSON.stringify(init))
try{Object.assign(S,JSON.parse(localStorage.getItem(storage)||'{}'))}catch(e){}
let tab='all',layout='all',hits=[],query='',scope='全部来源',orient='全部画幅',duration='全部时长',permit='全部状态',page=18,sel=null,view='证据',range=[0,0],project=()=>S.cuts.filter(c=>c.project===S.project),pending=0,notice='',moreFilters=false,loop=false,proxy=false,chosen=null,dialog=$('#modal'),temp=[],focusId='',draftRows=[],statusTimer,activeReq='',rdFilter='',rdSearch='',flagFilter='',sort='最新添加',assetDir='',basketMode=false,aiError=false
const inventory=(!llDemo&&window.JXC)||{notes:{},items:[],points:{},status:{}}
function fromCatalog([v,file,path,drive,size,dur,w,h,codec,proxy,kind,lockedPath,added]){
 const id=500000+v,dir=path.split('/').pop()
 return {v,file,path,dir,drive,size,dur,w,h,codec,proxy,kind,lockedPath,added,id,t:0,origin:'本机',title:file.replace(/\.[^.]+$/,''),tags:dir,frames:[[id,0],...(inventory.points[v]||[])]}
}
const resourceMap=new Map()
icons.resources=icons.folder
let resourceQuery='',resourceType='',resourceLimit=40
function resources(){
 const types=new Map()
 for(const a of resourceMap.values())types.set(a.kind,(types.get(a.kind)||0)+1)
 draw(stepTitle('资源分库','按来源目录自动归类，不参与普通素材检索和视频清理。修改分类不会移动文件。')+
 '<div class="aiBar">'+input('resourceQ','搜索文件名、项目或路径',resourceQuery,'search')+
 '<jx-choice aria-label="资源类型" id="resourceType"><jx-item value="">全部类型 · '+resourceMap.size+'</jx-item>'+
 [...types].map(([k,n])=>'<jx-item value="'+esc(k)+'" '+(k===resourceType?'selected':'')+'>'+esc(k)+' · '+n+'</jx-item>').join('')+'</jx-choice>'+orderSelect('resourceSort',resourceSort)+'</div><div id="resourceRows"></div>')
 $('#resourceQ').oninput=e=>{resourceQuery=e.target.value;resourceLimit=40;resourceRows()}
 $('#resourceSort').onchange=e=>{resourceSort=e.target.value;resourceRows()}
 $('#resourceType').onchange=e=>{resourceType=e.target.value;resourceLimit=40;resourceRows()}
 resourceRows()
}
function resourceResults(){
 const q=resourceQuery.trim().toLowerCase()
 const list=[...resourceMap.values()].filter(a=>(!resourceType||a.kind===resourceType)&&[a.file,a.path,a.kind,parentOf(a)+'/'+a.file].join(' ').toLowerCase().includes(q))
 list.sort((a,b)=>shelfCompare(resourceSort,a.v,b.v,a.file,b.file))
 return list
}
function resourceRows(){
 const list=resourceResults()
 $('#resourceRows').innerHTML='<p>'+compact(list.length)+' 条记录 · 受保护的路径只显示索引信息</p>'+list.slice(0,resourceLimit).map(a=>
 '<article class="jxResource"><div><small>'+esc(a.kind)+' · '+esc(a.drive)+' · '+aiSize(a.size)+'</small><b>'+esc(a.file)+'</b><p>'+esc(a.path)+'</p></div><div class="actions">'+
 (a.lockedPath?'<small>仅索引</small>':btn('预览','resourcePlay:'+a.v,'','line')+btn('文件管理器','jxReveal:'+a.v,'folder','line')+btn('转为普通素材','resourceSet:'+a.v,'','text')+offButton(a.v))+'</div></article>').join('')+
 (list.length>resourceLimit?btn('加载更多','resourceMore','','line'):'')
}
// Local writing buffer is separate from the last matched text and its locks.
const uxDraftKey=()=>storage+'-editor-'+S.project
const draftMemory=new Map()
function writingBuffer(){
 const field=$('#draft')
 if(field?.dataset.project===S.project)return {text:field.value,noWeb:$('#noweb').checked}
 const key=uxDraftKey()
 let draft=draftMemory.get(key)
 try{draft=draft||JSON.parse(localStorage.getItem(key))}catch{}
 return typeof draft?.text==='string'?draft:{text:S.draft,noWeb:!!S.noWeb}
}
function cacheWriting(){
 if(!$('#draft'))return
 const data=writingBuffer(),key=uxDraftKey()
 draftMemory.set(key,data)
 let saved=true
 try{localStorage.setItem(key,JSON.stringify(data))}catch{saved=false}
 cancelDraftMatch()
 refreshSuggestions(saved)
 const check=$('#avProject')
 if(check?.childElementCount)checkProject(false)
}
function writingEditor(){
 $('#draft').dataset.project=S.project
 $('#draft').oninput=cacheWriting
 $('#noweb').onchange=cacheWriting
 refreshSuggestions()
}
async function fillExample(){
 const field=$('#draft')
 if(!field||field.value&&!await askInPage('用示例替换当前输入框中的内容？')||!field.isConnected)return
 field.value='贵阳的街头，总能闻到小吃的香气。\n（切至铁板特写）\n有人停下脚步，听一段熟悉的前奏。\n晚上在街头吃东西。'
 cacheWriting()
}
function switchProject(name){
 cancelDraftMatch()
 S.projectScripts??={}
 const copy=()=>Object.fromEntries(['draft','locked','picks','avoid','matches','noWeb','draftRevision'].map(k=>[k,S[k]]))
 S.projectScripts['p:'+S.project]=copy()
 S.project=name
 Object.assign(S,S.projectScripts['p:'+name]||{draft:'',locked:{},picks:{},avoid:{},matches:[],noWeb:false,draftRevision:0})
}
function bindPicker(i){
 const id=S.links[i].bound
 taskPage('关联已有版本',input('bindQuery','搜索文件名或目录…','','search')+
 field('选择视频','<jx-choice id="bv"></jx-choice>')+'<p id="bindCount" role="status"></p>'+
 banner('关联保存在当前浏览器。剪辑版的网页时间码需要单独校准，不自动继承。')+btn('保存关联','savebind:'+i,'link','primary'))
 let limit=40
 function update(){
  const q=$('#bindQuery').value.toLowerCase().trim()
  const list=base.filter(a=>(a.file+' '+parentOf(a)).toLowerCase().includes(q))
  const selected=$('#bv').value??'',wanted=$('#bv').options.length?+selected:+id
  const slice=list.slice(0,limit)
  if(wanted&&videoMap.has(wanted)&&!slice.some(a=>a.v===wanted))slice.unshift(find(wanted))
  $('#bv').innerHTML='<jx-item value="">仅书签</jx-item>'+slice.map(a=>'<jx-item value="'+a.v+'" '+(a.v===wanted?'selected':'')+'>'+esc(a.file+' · '+tm(a.dur)+' · '+a.drive+' · '+parentOf(a))+'</jx-item>').join('')
  $('#bindCount').textContent='匹配 '+list.length+' 条'+(wanted&&!videoMap.has(wanted)?' · 旧关联不可用，请重选':'')
  if(list.length>limit){
   const more=document.createElement('button');more.type='button';more.textContent='加载更多';more.className='line'
   more.onclick=()=>{limit+=40;update()};$('#bindCount').append(more)
  }
 }
 $('#bindQuery').oninput=()=>{limit=40;update()};update();$('#bindQuery').focus()
}
let resourceBusy=false,priorKind=null
async function resourceSet(v,undo=false){
 const a=find(v)
 if(!a||a.lockedPath||resourceBusy)return
 const ordinary=resourceMap.has(v),y=scrollY
 resourceBusy=true
 try{
  const reply=await postLocal('/resource-kind?id='+v,{choice:undo?priorKind:(ordinary?'ordinary':'project')})
  priorKind=reply.previous
  if(ordinary){
   resourceMap.delete(v);a.kind='';videoMap.set(v,a);base.push(a)
   if(!drives.includes(a.drive))drives.push(a.drive)
  }else{
   a.kind=reply.kind||'手动归类';resourceMap.set(v,a);videoMap.delete(v)
   const index=base.findIndex(x=>x.v===v)
   if(index>=0)base.splice(index,1)
   hits=hits.filter(x=>x.v!==v);if(sel?.v===v)sel=null
  }
  buildDirs();aiUpdate(AI);comparisonRevision=null;syncComparisonTotal()
  const from=tab
  if(tab==='resources')resources()
  else if(tab==='all'||tab==='star')library()
  else render()
  nav();scrollTo(0,y)
  $('#resourceNotice')?.remove()
  $('main').insertAdjacentHTML('afterbegin','<div id="resourceNotice" class="uxToast"><span role="status">'+esc(a.file)+' 已转入'+(ordinary?'普通素材':'应用与工程资源')+'</span>'+(!undo?btn('撤销','undoResource:'+v,'','line'):'')+btn('查看去向','destination:'+v,'','line')+btn('关闭','dismissResource','','plain')+'</div>')
  const noticeEl=$('#resourceNotice')
  setTimeout(()=>noticeEl?.remove(),15000)
  fetch('/ai').then(r=>r.json()).then(aiUpdate).catch(()=>{})
 }catch(e){flash('分类未完成，请刷新核对本机记录')}
 finally{resourceBusy=false}
}
async function showIssues(){
 taskPage('扫描异常','<p role="status">正在读取异常路径…</p>')
 try{
  const r=await fetch('/scan-issues',{cache:'no-store'})
  if(!r.ok)throw Error()
  const data=await r.json()
  if(!dialog.open||$('#modalTitle').textContent!=='扫描异常')return
  taskPage('扫描异常','<p>保留原记录和说明。原片发生变化时，请先核对来源。受保护目录无需扩大权限。</p>'+
   (data.items.map(x=>'<article class="uxIssue"><strong>'+esc(x.drive)+' · '+esc(x.reason)+'</strong><p>'+esc(x.path)+'</p><small>'+esc(x.tip)+'</small></article>').join('')||blank('当前没有需要核对的异常。'))+
   '<p id="aiScan" role="status"></p>'+btn('重新核对','aiScan','','primary')+btn('刷新列表','issues','','line')+btn('关闭','close','','line'),true)
 }catch{if(dialog.open)flash('无法读取异常，请检查本机服务后重试')}
}
const legacyRows=base.slice()
function projectVideo(v){
 if(!S.cuts.some(c=>c.v===v)&&!Object.values(S.locked||{}).some(k=>Number(String(k).split('-')[0])===v))return
 const meta=inventory.videoShelf?.find(x=>x.v===v)
 if(!meta)return
 return meta.row?fromCatalog(meta.row):legacyRows.find(a=>a.v===v)
}
if(inventory.hiddenLegacy)for(let j=base.length-1;j>=0;j--)if(inventory.hiddenLegacy.includes(base[j].v))base.splice(j,1)
for(const row of inventory.items){
 const a=fromCatalog(row)
 if(a.kind)resourceMap.set(a.v,a)
 else base.push(a)
}
const videoMap=new Map(base.map(a=>[a.v,a]))
const everyone=()=>[...temp,...base],find=v=>videoMap.get(+v)||resourceMap.get(+v)||temp.find(a=>a.v==v)||trackMap.get(Number(v))||projectVideo(Number(v)),offline=a=>!a||(!live&&S.offline.includes(a.drive)),stamp=a=>a.file+' @ '+tm(a.t),occupied=a=>S.used.some(c=>c.v===a.v&&a.t>=c.a&&a.t<c.b)
$('#jumpMain').onclick=()=>$('main').focus()
function flash(msg){
 const el=$('#hint'),host=dialog.open?$('.dialogtop'):$('#head')
 if(!host||!el)return
 host.after(el);el.hidden=false;el.textContent=msg;clearTimeout(statusTimer)
 statusTimer=setTimeout(()=>el.hidden=true,3800)
}
function save(note=''){if(note)S.log.unshift([new Date().toLocaleString('zh-CN'),note]);S.log=S.log.slice(0,100);try{localStorage.setItem(storage,JSON.stringify(S))}catch(e){flash('本次未能持久化，请导出备份')}}
function close(){
 if(!dialog.open||dialog.firstChild)previousSelection=null
 const hint=$('#hint')
 if(hint&&dialog.contains(hint)){hint.hidden=true;document.body.append(hint)}
 dialog.close();dialog.innerHTML=''
}
function taskPage(title,body,wide=false){
 close();dialog.className=wide?'wide':''
 dialog.innerHTML='<div class="dialogtop">'+btn('返回','close','','line','关闭并返回')+'<h2 id="modalTitle">'+esc(title)+'</h2></div><div class="dialogbody">'+body+'</div>'
 showTask()
}
function field(label,h){return '<label class="field"><span>'+esc(label)+'</span>'+h+'</label>'}
function input(id,pl='',val='',ty='text'){return '<input autocomplete="off" name="'+id+'" '+(ty==='search'&&pl?'aria-label="'+esc(pl)+'" ':'')+'id="'+id+'" type="'+ty+'" placeholder="'+esc(pl)+'" value="'+esc(val)+'">'}
function block(title,sub,actions=''){return '<div class="row"><div><b>'+esc(title)+'</b><p>'+esc(sub)+'</p></div><div class="actions">'+actions+'</div></div>'}
const banner=(str)=>'<p class="alert">'+esc(str)+'</p>',blank=(s,extra='')=>'<div class="blank">'+esc(s)+'<br>'+extra+'</div>'
const views={everywhere:'全部功能',folders:'素材目录',people:'人物相册',resources:'应用与工程资源',cleanup:'视频清理',classify:'AI 分类',duplicates:'重复与版本',graph:'知识图谱',all:'全部素材',star:'收藏镜头',web:'网络收集',organize:'目录与标签',music:'音乐素材',stack:'专题与笔记',basket:'项目选片',script:'文案配画面',disk:'硬盘与任务',settings:'功能地图',note:'研发记录'}
let comparisonTotal='…',comparisonRevision=null,comparisonBusy=false
function comparisonSummary(report){
 const count=report.groups.length+report.versions.length
 return count+' 组 · '+comparisonTotal+' 份素材（含保留项）'
}
function setComparisonTotal(report){
 if(!Array.isArray(report.groups)||!Array.isArray(report.versions))return
 if(comparisonRevision!=null&&report.reviewed<comparisonRevision)return
 const ids=new Set(report.versions.flat())
 for(const [,group] of report.groups)for(const id of group)ids.add(id)
 comparisonTotal=ids.size
 comparisonRevision=report.reviewed
 for(const id of ['cleanup','duplicates']){
  const label=$('#links [data-do="go:'+id+'"] small')
  if(label){label.textContent=comparisonTotal;label.parentElement.title=comparisonSummary(report)}
 }
}
async function syncComparisonTotal(revision){
 if(!live||comparisonBusy||(comparisonRevision!=null&&comparisonRevision===revision))return
 comparisonBusy=true
 try{
  const res=await fetch('/compare',{cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(res.ok)setComparisonTotal(await res.json())
 }catch{}finally{comparisonBusy=false}
}
function nav(){updateAddress();buildNav()}
const shelfOrders={}
function go(t){if($('#hint'))$('#hint').hidden=true;if(confirmFinish)confirmFinish(false);shelfOrders[tab]=['all','star'].includes(tab)?browseSort:sort;sort=shelfOrders[t]||'最新添加';uxReset();graphObserver?.disconnect();aiFolder=aiFilter='';localDrive='';orgResetFilters();pending++;tab=t;assetDir='';sel=null;query='';hits=[];notice='';scope='全部来源';orient='全部画幅';duration='全部时长';permit='全部状态';view='证据';page=18;moreFilters=false;close();render();scrollTo(0,0);if(t==='disk'&&live)videoAction('vxProgress')}
function render(){nav();const main=$('main');main.className='';main.innerHTML='';if(['all','star'].includes(tab))library();else{main.innerHTML='<div class="inner" id="body"></div>';({everywhere,folders:foldersView,people,resources,cleanup,classify,duplicates,graph,music,organize,web,stack,basket,script,disk,settings,note})[tab]()}}
function frame(a,id,t,extra={}){
 // A fresh search may see a time point indexed after this tab opened.
 if(a.path&&id>=1000000&&!a.frames.some(x=>x[0]===id)){
  a.frames.push([id,t]);a.frames.sort((x,y)=>x[1]-y[1])
 }
 return {...a,id,t,...extra}
}
function getByKey(k){if(!k)return;const cue=k.match(/^(\d+-\d+)-at([\d.]+)$/);if(cue){let a=getByKey(cue[1]);return a&&{...a,t:+cue[2],evidenceTime:+cue[2]}}if(k.split("-")[2])return markedFrame(k);let [v,id]=k.split('-').map(Number),a=find(v);if(!a)return;let f=a.frames.find(x=>x[0]===id)
 return f?frame(a,id,f[1],{title:(songs.length&&v===65?songs[id-4000]:a.title)}):a}
function rights(a){const u=S.rights[S.project+'|'+a.v];return u&&(!u.until||u.until>=new Date().toLocaleDateString('sv-SE'))?u.status:'待核实'}
function homeItems(){
 let items=query?hits.filter(a=>!resourceMap.has(a.v)):everyone()
 if(tab==='star')items=query?items.filter(a=>S.stars[key(a)]):Object.keys(S.stars).reverse().map(getByKey).filter(Boolean)
 items=items.filter(a=>!hiddenSongs.has(a.v)&&!videoOff(a.v)&&(!assetDir||a.dir===assetDir)&&(scope==='全部来源'||scope===a.origin||scope==='网络'&&S.links.some(l=>l.bound===a.v))&&(orient==='全部画幅'||orient===(a.w>a.h?'横屏':'竖屏'))&&(duration==='全部时长'||(duration==='短于 1 分钟'?a.dur<60:a.dur>=60))&&(permit==='全部状态'||(permit==='已使用'?occupied(a):permit==='未记录使用'?!occupied(a):rights(a)===permit)))
 if(aiFolder||aiFilter)items=items.filter(aiResult).map(a=>aiFilter&&!query?aiEvidence(a):a)
 if(localDrive)items=items.filter(a=>a.drive===localDrive)
 if(Object.values(orgFilter).some(Boolean)){
 const pass=new Set(orgRows().filter(r=>r.a&&matches(r,orgFilter)).map(r=>r.a.v))
 items=items.filter(a=>pass.has(a.v))
 }
 if(mediaKind!=='all')items=items.filter(a=>footageType(a)===mediaKind)
 if(query&&sort==='推荐顺序')items=items.map(a=>[a,hitScore(a)]).sort((a,b)=>b[1]-a[1]).map(x=>x[0])
 if(sort==='最新添加'||sort==='最早添加'){
  if(tab==='star'&&!query){if(sort==='最早添加')items.reverse()}
  else items.sort((a,b)=>((b.local?Number.MAX_SAFE_INTEGER:b.v)-(a.local?Number.MAX_SAFE_INTEGER:a.v))*(sort==='最新添加'?1:-1))
 }
 if(sort==='时长优先')items=items.slice().sort((a,b)=>b.dur-a.dur)
 if(sort==='文件名')items=items.slice().sort((a,b)=>a.file.localeCompare(b.file))
 return items
}
function library(){
 const focus=document.activeElement,editing=focus?.id==='q',caret=editing?[focus.selectionStart,focus.selectionEnd]:null
 const raw=homeItems(),list=visibleShots(raw),a=sel,busy=!!query&&notice.startsWith('正在本地分析')
 let chips=llDemo?['动效','对焦框','骨架装配','分环生长']:['晚上在贵阳街头吃东西的画面','铁板上做小吃','海边日落','戴眼镜的人吃饭']
 $('main').innerHTML='<div class="searchZone"><form id="finder">'+icon('spark')+'<input aria-label="查找镜头" id="q" name="q" autocomplete="off" maxlength="180" value="'+esc(searchInput)+'" placeholder="搜画面、台词或文件名…">'+btn('','clear','close','plain','清空搜索')+btn('','image','image','plain','上传参考图，以图搜镜头')+'<button class="primary" type="submit">'+icon('search')+'搜索</button></form><p id="queryState" role="status"></p><div class="chips"><span>试试看</span>'+chips.map((s,i)=>btn(s,'suggest:'+i)).join('')+(S.queries.length?btn('保存的搜索','saved','time'):'')+'</div></div>'+
 '<div class="work '+(a?'selected':'')+'"><div class="results">'+libraryTools(list,raw.length,busy)+
  searchClauses(query)+(mediaKind==='all'?musicResults()+orgResults():'')+ (notice?'<div class="notice" role="status">'+esc(notice)+(!notice.startsWith('正在本地分析')&&!notice.startsWith('模型暂不可用')&&!hits.length&&query.includes('晚上')?btn('放宽夜晚','relax','','text'):'')+'</div>':'')+
 '<div class="grid '+layout+'">'+(list.length?list.slice(0,page).map(a=>card(a)).join(''):busy?'':blank(query?(notice.startsWith('模型暂不可用')?'关键词没有命中，请稍后重试画面检索。':'当前条件无可显示结果，试试其他描述或放宽筛选。'):'还没有符合条件的素材。',btn('重置筛选','unfilter','','line')+(query?btn('清空搜索','clear','','text'):'')))+'</div>'+(page<list.length?'<div class="center">'+btn('显示更多 · 还有 '+(list.length-page)+' 项','more','','line')+'</div>':'')+'</div>'+(a?'<section id="inspect"></section>':'')+'</div>'
 describeQuery();$('#finder').onsubmit=e=>{e.preventDefault();checkpoint();lookup($('#q').value)}
 if(a)inspect()
 if(editing){$('#q').focus({preventScroll:true});$('#q').setSelectionRange(...caret)}
}
function card(a,inGroup=false){
 let k=key(a),st=S.stars[k],isWeb=songs.length>0&&a.v===65,pc=a.h>a.w
 const time=a.t>0||query||tab==='star'?'<span class="time">'+icon('play')+tm(a.t)+'</span>':''
 const detail=[cardTitle(a),a.file,a.path||a.dir,a.why].filter(Boolean).join(' · ')
 return '<article class="tile '+(key(sel||{})===k?'picked':'')+'"><button class="shot '+(pc?'portrait':'')+'" data-do="open:'+k+'" aria-label="'+esc(cardTitle(a))+'" data-video="'+a.v+'" data-cover="'+(!query&&!aiFilter&&tab==='all'?a.v:'')+'">'+(a.audio?icon('time'):media(coverFrame(a)))+time+'<span class="dur">'+tm(a.dur)+'</span>'+(offline(a)?'<span class="offline">离线</span>':'')+'</button>'+(inGroup?'':groupLink(a))+btn('','star:'+k,'star','heart '+(st?'gold':''),st?'取消收藏':'收藏镜头')+'<button class="desc" title="'+esc(detail)+'" data-do="open:'+k+'"><b>'+esc(cardTitle(a))+'</b><small>'+esc(a.origin)+'<i></i><span>'+esc(a.example?'动效':isWeb?'音乐参考':a.file.replace(/DJI_\d+_/,'DJI ').replace('_D.MP4',''))+'</span><i></i><span>'+esc(a.h>a.w?'竖屏':a.dir)+'</span></small>'+(a.why?'<span class="why">'+esc([hitLabel(a),a.why].filter(Boolean).join(' · '))+'</span>':'')+'</button>'+(layout==='all'?aiBits(a,true):'')+(live&&!a.local&&!a.audio?offButton(a.v):'')+'</article>'
}
function localSearch(q){
 const s=q.toLowerCase(),out=[]
 const add=(v,id,t,why,title)=>{const a=find(v);if(a)out.push(frame(a,id,t,{why,title:title||a.title}))}
 for(const [j,song] of songs.entries())if((song+' '+sings[j]+' 街访 歌曲 前奏').toLowerCase().includes(s)){
 const a=videoMap.get(65);if(a)add(65,...a.frames[j],'歌单笔记 · '+sings[j],song)}
 for(const a of everyone())if([a.title,a.tags,a.file,a.dir,S.labels[a.v],a.url].join(' ').toLowerCase().includes(s))out.push({...a,why:'标题、文件或标签'})
 for(const m of S.notes)if(m.text.toLowerCase().includes(s)&&getByKey(m.key))out.push({...getByKey(m.key),why:'个人笔记'})
 return [...teachingHits(s),...descriptionHits(s),...orgHits(q),...out,...aiHits(s)].filter(a=>!videoOff(a.v))
}
async function lookup(q){
 q=q.trim();searchInput=q;sort=q?(userSort||'推荐顺序'):browseSort;const token=++pending;sel=null;query=q;page=18;hits=[];notice=''
 if(!q){library();return}
 let local=localSearch(q);hits=unique(local);notice=live?'正在本地分析画面…':llDemo?'在演示素材中按标题、文件名或笔记查找。':'离线关键词检索 · 启动本机服务可用图文模型'
 library()
 if(live)try{
 const reply=await fetch('/search?q='+encodeURIComponent(q),{signal:AbortSignal.timeout(90000)});if(!reply.ok)throw Error();const r=await reply.json();if(token!==pending)return
 let remote=r.items.filter(x=>videoMap.has(x.vid)).map(x=>frame(find(x.vid),x.id,x.t,{title:x.labels.join(' · ')||find(x.vid).title,why:'相似画面 · 请回看确认'}))

 hits=annotate(unique([...(r.evidence||[]).map(textHit).filter(Boolean),...local,...remote]),q);notice='本地模型与库内文字提供候选，请回看确认。'
 }catch{if(token!==pending)return;notice='模型暂不可用，已保留关键词匹配。'}
 if(token!==pending)return
 if(clausesFor(q).length&&notice.startsWith('本地模型'))notice='结果包含画面标签和目录线索。时间、地点与动作请回看核实。'
 if(sel){
  const old=$('#inspect')
  if(old){
   const marker=$('.notice')
   if(marker)marker.innerHTML=esc(notice)+(!notice.startsWith('正在本地分析')&&!notice.startsWith('模型暂不可用')&&!hits.length&&query.includes('晚上')?btn('放宽夜晚','relax','','text'):'')
   const raw=homeItems(),list=visibleShots(raw);$('.grid').innerHTML=list.slice(0,page).map(a=>card(a)).join('')
   $('#uxTotal').textContent=totalLabel(raw.length,list.length)
   $('[data-do="more"]')?.closest('.center')?.remove()
   if(page<list.length)$('.grid').insertAdjacentHTML('afterend','<div class="center">'+btn('显示更多 · 还有 '+(list.length-page)+' 项','more','','line')+'</div>')
  }
  return
 }
 library()
}
function unique(list){const seen=new Set();return list.filter(a=>{if(seen.has(key(a)))return false;seen.add(key(a));return true})}
function openAsset(a,start,end,play=false){
 if(!a)return flash('此记录需重新关联本地文件')
 if(trackMap.has(a.v))return musicOpen(a.v,start??0,end??null)
 if(!['all','star'].includes(tab))go('all');close();if(!sel)galleryY=window.scrollY
 sel=a;focusCard=key(a);range=[start??a.t,end??a.markEnd??Math.min(a.t+4,a.dur)];view='证据';proxy=!!a.proxy&&aiProxy.has(a.v);loop=false;render()
 if(live&&!a.local&&!a.still&&!a.audio){
  const el=document.createElement('video');el.preload='metadata';el.playsInline=true;el.hidden=true
  el.src=playURL(a,false);$('#stage').append(el)
 }
 if(innerWidth<=900)scrollTo(0,0)
 $('#inspect [data-do="back"]')?.focus({preventScroll:true})
 if(play)startVideo()
}
function teachingBar(a){
 if(!live||a.local||a.still||a.audio||!videoMap.has(a.v))return ''
 return '<div class="teachBar">'+btn('标注画面','teach:draw','','primary')+btn('我的标注','teach:list','','line')+'<small id="teachCount">'+(AI.examples||[]).filter(r=>r.v===a.v&&r.answer).length+' 处</small></div>'
}
function teachingIndex(rows){
 AI.examples=rows
 aiUpdate(AI)
 const count=$('#teachCount')
 if(count)count.textContent=rows.filter(x=>x.v===sel?.v&&x.answer).length+' 处'
}
function teachingHits(q){
 return (AI.examples||[]).filter(x=>x.answer&&videoMap.has(x.v)&&(x.label+' '+x.traits).toLowerCase().includes(q)).map(x=>frame(find(x.v),x.fid,x.t,{evidenceTime:x.t,why:'人工标注 · '+x.label+' · '+tm(x.t)}))
}
async function teachAction(action){
 const a=sel
 if(!a)return
 const video=$('#stage video:not([hidden])')
 video?.pause()
 if(action==='draw'){
  if(video&&(video.readyState<2||video.seeking)){
   flash('正在读取当前帧…')
   for(let i=0;i<100&&(video.readyState<2||video.seeking);i++)await new Promise(resolve=>setTimeout(resolve,100))
   if(!video.isConnected||sel!==a||dialog.open)return
   if(video.seeking||video.readyState<2)return flash('画面尚未就绪，请稍后重试')
   video.pause()
  }
  return teachDraw(a,video)
 }
 const host=()=>$('#teachList')
 taskPage('我的画面标注','<div id="teachList">读取中…</div>',true)
 const root=host()
 try{
 const data=await postLocal('/teach',{cmd:'list'})
 teachingIndex(data.rows)
 if(host()!==root)return
 function show(){
 const rows=AI.examples.filter(r=>videoMap.has(r.v)).sort((x,y)=>Number(y.v===a.v)-Number(x.v===a.v))
 root.innerHTML='<p>当前视频优先 · 已确认的名字和特征可直接搜索。点「找同类」重新核对新入库的镜头。</p>'+(rows.map(r=>'<div class="teachRow">'+media(r.fid)+'<div><b>'+esc(r.label)+'</b> · '+(r.answer?(r.k==='人物'?'人物':'特征'):'已排除')+'<br>'+esc(r.traits)+'<small>'+esc(find(r.v).file)+' · '+tm(r.t)+'</small></div><button data-jump="'+r.id+'">回看</button>'+(r.answer&&JSON.parse(r.box).length?'<button data-query="'+r.id+'">找同类</button>':'')+'<button data-remove="'+r.id+'">撤销</button></div>').join('')||'播放时点「标注画面」，框出一个人或物体。')
 }
 show()
 root.onclick=async e=>{
 const b=e.target.closest('button')
 if(!b)return
 const r=AI.examples.find(x=>x.id===Number(b.dataset.query||b.dataset.remove||b.dataset.jump))
 if(!r)return
 if(b.dataset.query)return teachQuery(r)
 if(b.dataset.jump)return teachJump(r)
 if(!await askInPage('撤销这一条标注或判断？其他已确认镜头会保留。'))return
 try{teachingIndex((await postLocal('/teach',{cmd:'remove',id:r.id})).rows);show()}catch{flash('撤销失败，请重试')}
 }
 }catch{root.textContent='暂时无法读取标注，请重试'}
}
function teachJump(r){
 checkpoint()
 openAsset(frame(find(r.v),r.fid,r.t,{evidenceTime:r.t}),r.t,undefined,true)
}
function teachDraw(a,video){
 const src=video||$('#stage img')
 if(!src||(video?video.readyState<2:!src.naturalWidth))return flash('请先播放到要标注的画面')
 const w=video?video.videoWidth:src.naturalWidth,h=video?video.videoHeight:src.naturalHeight
 const t=video?video.currentTime+Number(video.dataset.offset||0):a.t
 const snap=document.createElement('canvas'),scale=Math.min(1,1920/Math.max(w,h))
 snap.width=w*scale;snap.height=h*scale;snap.getContext('2d').drawImage(src,0,0,snap.width,snap.height)
 const fid=a.frames.reduce((best,p)=>Math.abs(p[1]-t)<Math.abs(best[1]-t)?p:best,a.frames[0]||[a.id,a.t])[0]
 const names=distinct((AI.examples||[]).filter(r=>r.answer&&videoMap.has(r.v)).map(x=>x.label))
 taskPage('标注画面 · '+tm(t),'<div class="teachDraw"><canvas id="teachCanvas" aria-label="拖动框选人物或特征"></canvas><div class="teachForm"><p>拖动框选一个人或特征。标人时尽量只框一张清晰的脸。</p><jx-choice aria-label="标注类型" id="teachKind"><jx-item>人物</jx-item><jx-item value="画面">外观特征 / 物品</jx-item></jx-choice><label>名称<input id="teachName" maxlength="48" autocomplete="off" placeholder="例如 小林、红色背包"></label><div class="actions" id="teachNames">'+names.map(n=>'<button type="button" class="line" data-teach-name="'+esc(n)+'">'+esc(n)+'</button>').join('')+'</div><label>这帧的特征（可选）<input id="teachTraits" maxlength="120" placeholder="例如 戴眼镜、蓝色外套"></label><small>只在本机保存选区和时间点。特征仅记录在这一帧。</small><button class="primary" id="teachSave">保存并找同类</button><span role="status" id="teachMsg"></span></div></div>',true)
 const c=$('#teachCanvas'),ctx=c.getContext('2d'),msg=$('#teachMsg')
 c.width=snap.width;c.height=snap.height
 c.style.aspectRatio=c.width+'/'+c.height
 let start=null,box=null
 function point(e){const r=c.getBoundingClientRect(),unit=n=>Math.max(0,Math.min(1,n));return [unit((e.clientX-r.left)/r.width),unit((e.clientY-r.top)/r.height)]}
 function paint(){
 ctx.drawImage(snap,0,0)
 if(!box)return
 const [x,y,u,v]=box.map((n,i)=>n*(i%2?c.height:c.width))
 ctx.fillStyle='#06132288';ctx.fillRect(0,0,c.width,c.height)
 ctx.drawImage(snap,x,y,u,v,x,y,u,v)
 ctx.lineWidth=Math.max(2,c.width/260);ctx.strokeStyle='#65f0cf';ctx.strokeRect(x,y,u,v)
 }
 paint()
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);start=point(e);box=null;paint()}
 c.onpointermove=e=>{if(!start)return;const [x,y]=point(e),[a,b]=start;box=[Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)];paint()}
 c.onpointerup=e=>{c.onpointermove(e);start=null}
 c.onpointercancel=()=>{start=null}
 $('#teachSave').onclick=async e=>{
 const b=e.currentTarget,label=$('#teachName').value.trim()
 if(!box||box[2]*c.width<12||box[3]*c.height<12){msg.textContent='请在画面上拖出稍大一点的框';return}
 if(!label){msg.textContent='请填写名称';return}
 const crop=document.createElement('canvas'),[x,y,u,v]=box.map((n,i)=>n*(i%2?c.height:c.width)),z=Math.min(1,896/Math.max(u,v))
 crop.width=u*z;crop.height=v*z;crop.getContext('2d').drawImage(snap,x,y,u,v,0,0,crop.width,crop.height)
 b.disabled=true;msg.textContent='正在保存到本机…'
 try{
 const data=await postLocal('/teach',{cmd:'save',v:a.v,t,fid,k:$('#teachKind').value,label,traits:$('#teachTraits').value,box,jpg:crop.toDataURL('image/jpeg',.93).split(',')[1]})
 teachingIndex(data.rows)
 if(c.isConnected&&dialog.open)teachQuery(data.rows.find(r=>r.id===data.id))
 }catch{b.disabled=false;msg.textContent='保存失败，请检查本机服务或重新框选'}
 }
}
async function teachQuery(r){
 taskPage('找同类 · '+r.label,'<p>只将你确认的镜头加入标注。画面相似可能仅是背景或衣着相似。</p><div id="teachMatches" role="status">正在本机比对已索引的画面…</div>'+btn('回到播放','close','','line'),true)
 const root=$('#teachMatches')
 try{
 const data=await postLocal('/teach',{cmd:'query',id:r.id})
 if(!root.isConnected)return
 const items=data.items.filter(x=>videoMap.has(x.v))
 root.innerHTML=items.map((x,i)=>'<div class="teachRow" data-i="'+i+'">'+media(x.fid)+'<div><b>'+x.why+' · '+tm(x.t)+'</b><small>'+esc(find(x.v).file)+'</small></div><button data-review="play">回看</button><button class="soft" data-review="1">是</button><button data-review="0">不是</button></div>').join('')||'暂无其他候选，可以在「我的标注」里稍后重试。'
 root.onclick=async e=>{
 const b=e.target.closest('button')
 if(!b||root.inert)return
 const row=b.closest('.teachRow'),x=items[+row.dataset.i]
 if(b.dataset.review==='play'){
  teachJump(x)
  const bar=$('.teachBar')
  if(!bar)return
  const prompt=document.createElement('div')
  prompt.className='teachBar'
  prompt.innerHTML='<strong>是「'+esc(r.label)+'」吗？</strong><button class="soft">是</button><button>不是</button>'
  bar.after(prompt)
  ;[...prompt.querySelectorAll('button')].forEach((el,i)=>el.onclick=async()=>{
   prompt.inert=true
   try{
    teachingIndex((await postLocal('/teach',{cmd:'vote',id:r.id,...x,answer:1-i})).rows)
    prompt.textContent=i?'已排除':'已确认'
    const next=document.createElement('button')
    next.textContent='继续核对';next.onclick=()=>{$('#stage video:not([hidden])')?.pause();teachQuery(r)}
    prompt.append(next)
   }catch{flash('提交失败，请重试')}finally{prompt.inert=false}
  })
  return
 }
 root.inert=true
 try{
 const yes=Number(b.dataset.review),reply=await postLocal('/teach',{cmd:'vote',id:r.id,...x,answer:yes})
 teachingIndex(reply.rows)
 row.innerHTML='<span>'+(yes?'已确认':'已排除')+' · '+tm(x.t)+' · 可在「我的标注」撤销</span>'
 }catch{flash('提交失败，请重试')}finally{root.inert=false}
 }
 }catch{root.textContent='比对失败，已保存的标注仍可在「我的标注」中重试。'}
}

function inspect(){
 const a=sel,root=$('#inspect'),k=key(a),f=a.frames.filter(x=>live||images[x[0]]),idx=Math.max(0,f.findIndex(x=>x[0]===a.id)),strip=f.slice(Math.max(0,idx-4),idx+5)
 root.innerHTML=inspectorBar()+'<div class="stage" id="stage">'+(a.audio?icon('time'):media(a.id))+(a.still?'':btn('','play','play','big','从选中时间播放'))+'<span>'+tm(a.t)+' / '+tm(a.dur)+'</span></div><div class="mediaTools">'+btn('相似镜头','sim:'+a.id,'image','plain')+(a.proxy?btn(proxy?'切换原片':'切换代理','proxy','film','plain'):'')+btn('复制定位','copy','copy','plain')+(!a.local?btn('说明','vxEdit:'+a.v,'note','plain','个人说明'):'')+'</div>'+
 '<div class="timeline">'+strip.map(([id,t])=>'<button class="'+(id===a.id?'now':'')+'" data-do="jump:'+id+'">'+media(id)+'<span>'+tm(t)+'</span></button>').join('')+'</div>'+
 (a.still?'':trimControls(a))+
 '<div class="insert">'+(a.editUid!=null?btn('保存本段','saveCut','check','primary')+btn('另存为新片段','addcut','plus','line'):btn('加入选片 · '+S.project,'addcut','plus','primary'))+btn('','star:'+k,'star','line '+(S.stars[k]?'gold':''),'收藏此帧')+'</div><div class="tabs">'+(a.local?['证据','来源','笔记','分析']:['证据','标签','来源','笔记','分析']).map(t=>btn(t,'detail:'+t,'',view===t?'on':'')).join('')+'</div><div id="detail"></div>'+teachingBar(a)+locateButtons(a)
 wireTrim();drawRange();detail()
 const active=$('.timeline .now');if(active)active.parentNode.scrollLeft=active.offsetLeft-active.parentNode.offsetLeft-active.parentNode.clientWidth/2+41
}
function editTime(t){
 if(!Number.isFinite(t))return '—'
 const cs=Math.round(t*100)
 return tm(Math.floor(cs/100))+'.'+String(cs%100).padStart(2,'0')
}
function validRange(a,x,y){return Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<y&&y<=a.dur}
function trimControls(a){
 const ends=['入点','出点']
 return '<div class="trim"><div class="trimInfo"><small>'+(a.editUid!=null?'调整「'+esc(S.project)+'」 · ':'')+'拖动两端 · 微调 1 帧（25 fps）</small>'+btn('循环','loop','',loop?'soft':'plain')+'</div>'+
 '<div class="track editTrack" id="trimRail"><div id="band"></div>'+ends.map((label,i)=>'<button type="button" role="slider" aria-label="'+label+'" data-end="'+i+'" aria-valuemin="0" aria-valuemax="'+a.dur+'"></button>').join('')+'</div>'+
 '<div class="trimGrid">'+ends.map((label,i)=>'<div>'+btn(i?'O':'I',i?'out':'in','','key','设为当前播放位置 · '+label)+'<label>'+label+'<input aria-label="'+label+'秒数" type="number" step=".01" min="0" max="'+a.dur+'" id="'+(i?'tout':'tin')+'" value="'+range[i]+'"></label>'+[-1,1].map(d=>btn(d===1?'＋':'−','trimNudge:'+i+':'+d,'','line',label+(d===1?'后移':'前移')+'一帧')).join('')+'</div>').join('')+'</div><small role="status" id="span"></small></div>'
}
function setTrim(i,value){
 const field=$(i?'#tout':'#tin')
 field.value=String(value)
 drawRange()
 const media=$('#stage video:not([hidden]),#stage audio')
 if(media&&media.readyState&&value>=Number(media.dataset.offset||0)){
  media.pause();media.currentTime=value-Number(media.dataset.offset||0)
 }
}
function nudgeTrim(i,d){
 const next=Number((range[i]+d/25).toFixed(2))
 if(i?validRange(sel,range[0],next):validRange(sel,next,range[1]))setTrim(i,next)
}
function wireTrim(){
 const rail=$('#trimRail')
 if(!rail)return
 let drag=null
 const value=e=>{
  const rect=rail.getBoundingClientRect()
  return Math.min(sel.dur,Math.max(0,Number(((e.clientX-rect.left)/rect.width*sel.dur).toFixed(2))))
 }
 rail.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary)return
  const x=value(e),i=e.target.dataset.end==null?Number(Math.abs(range[1]-x)<Math.abs(range[0]-x)):Number(e.target.dataset.end)
  drag={i,id:e.pointerId,offset:e.target.dataset.end==null?0:x-range[i]}
  rail.setPointerCapture(e.pointerId)
  if(e.target.dataset.end==null)rail.onpointermove(e)
 }
 rail.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const {i,offset}=drag,low=i?Number((range[0]+.01).toFixed(2)):0,high=i?sel.dur:Number((range[1]-.01).toFixed(2))
  if(low<=high&&Number.isFinite(offset))setTrim(i,Math.max(low,Math.min(high,Number((value(e)-offset).toFixed(2)))))
 }
 rail.onlostpointercapture=()=>{drag=null}
 rail.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault();e.stopPropagation()
  nudgeTrim(Number(e.target.dataset.end),['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)
 }
}
function syncAnalysis(){
 const info=$('#analysisRange')
 if(!info||!sel)return
 const [a,b]=range,valid=validRange(sel,a,b),long=b-a>1800
 info.textContent=valid?editTime(a)+' — '+editTime(b)+' · '+(b-a).toFixed(2)+' 秒'+(long?' · 超过 30 分钟':''):'请先调整入点和出点'
 document.querySelectorAll('#detail [data-do^="runTool:"]').forEach(button=>button.disabled=!valid||long&&!['runTool:list','runTool:sub'].includes(button.dataset.do))
 const stamp=range.join(',')
 if(info.dataset.range&&info.dataset.range!==stamp){
  if($('#avOnceClip'))$('#avOnceClip').checked=false
  const last=$('#analysisLast')
  if(last?.dataset.range)last.textContent=(stamp===last.dataset.range?'结果区间 · ':'上次结果 · ')+last.dataset.label+(stamp!==last.dataset.range?'，与当前选区不同':'')
  if($('#avStatusClip'))$('#avStatusClip').textContent='已更改选段，放行前请先恢复全片并重新授权。'
 }
 info.dataset.range=stamp
}
function drawRange(){
 if(!$('#tin'))return
 range=[$('#tin').valueAsNumber,$('#tout').valueAsNumber]
 const [a,b]=range,valid=validRange(sel,a,b)
 const label=$('#span')
 label.textContent=valid?editTime(a)+' — '+editTime(b)+' · '+(b-a).toFixed(2)+' 秒':'入点须早于出点，范围为 0 至 '+sel.dur+' 秒'
 label.classList.toggle('rangeError',!valid)
 $('#band').style.cssText=valid?'left:'+100*a/sel.dur+'%;width:'+100*(b-a)/sel.dur+'%':'width:0'
 for(const node of $('#trimRail').querySelectorAll('[data-end]')){
  const i=Number(node.dataset.end),val=Math.min(sel.dur,Math.max(0,range[i]||0))
  node.style.left=100*val/(sel.dur||1)+'%'
  node.setAttribute('aria-valuenow',val)
  node.setAttribute('aria-valuetext',editTime(val))
  $(i?'#tout':'#tin').setAttribute('aria-invalid',String(!valid))
  for(const d of [-1,1]){
   const next=Number((range[i]+d/25).toFixed(2))
   $('[data-do="trimNudge:'+i+':'+d+'"]').disabled=!(i?validRange(sel,a,next):validRange(sel,next,b))
  }
 }
 if(!valid){loop=false;$('[data-do="loop"]').classList.remove('soft')}
 document.querySelectorAll('#inspect [data-do="addcut"],#inspect [data-do="saveCut"],#inspect [data-do="loop"],#inspect [data-do="copy"],#inspect [data-do="play"]').forEach(button=>button.disabled=!valid)
 syncAnalysis()
}
function detail(){
 const a=sel,t=$('#detail'),notes=S.notes.filter(m=>inLibrary(m)&&m.v===a.v)
 if(view==='标签')return orgDetail(a,t)
 if(view==='证据'){
 const proof=a.why||'代表帧 · '+a.title
 t.innerHTML=aiBits(a)+descriptionBlock(a)+(songs.length>0&&a.v===65?'<p class="quiet">以下时间和歌曲来自配套歌单，可在分析面板识别画面文字。</p>'+songs.map((s,j)=>block(tm(a.frames[j][1])+'　'+s,sings[j]+' · 笔记评分 '+[8.5,10,9,10,8][j],btn('定位','jump:'+(4000+j),'','text'))).join(''):block(tm(a.t)+'　画面依据',proof)+block('位置线索',(a.path||a.dir)+' · 目录名称无法独立确认拍摄地点'))+block('人工补充',S.labels[a.v]||'可补充或纠正画面标签',btn('编辑','label','','text'))
 }else if(view==='来源')t.innerHTML=block(a.origin+' · '+a.drive,(a.path?a.path+'/':'')+a.file)+block('当前项目使用状态',rights(a),btn('核对依据','right','','text'))+(a.url?block('原网页 · '+a.author,a.url,btn('复制','urlcopy','','text')):'')+S.links.filter(l=>l.bound==a.v).map(l=>block(l.title,l.url)).join('')+block('使用记录',S.used.filter(c=>c.v===a.v).map(c=>c.project+' '+tm(c.a)).join('、')||'未记录使用')
 else if(view==='笔记')t.innerHTML=field('给第 '+a.t+' 秒添加备注','<textarea id="memo" placeholder="写下用途或需要核实的细节">'+esc(memoText())+'</textarea><small id="memoStatus">'+(memoText()?'本次会话已暂存':'可记录本段用途')+'</small>')+btn('保存备注','memo','note','line')+notes.map(m=>block(tm(m.t),m.text,btn('定位','open:'+m.key,'','text'))).join('')
 else t.innerHTML=block('文件信息',a.w+' × '+a.h+' · '+a.frames.length+' 个定位点')+analysisPanel(a)
 syncAnalysis()
}
function playURL(a,compat){
 return a.local||(compat?'/compat?id='+a.v+'&t='+range[0]:'/media?id='+a.v+'&proxy='+Number(proxy))
}
function startVideo(compat=false,fallback=false,resume=null){
 const a=sel,st=$('#stage')
 if(offline(a))return flash('原片离线，请检查硬盘')
 if(!a.local&&!live){return taskPage('在本机播放',banner('请按项目说明安装并启动本机服务，再使用原片播放和 AI 搜索。')+btn('返回','close','','primary'))}
 const seekTo=resume??range[0],url=compat&&resume!==null?'/compat?id='+a.v+'&t='+seekTo:playURL(a,compat),pre=st.querySelector('video[hidden]')
 const reuse=pre&&pre.getAttribute('src')===url&&!pre.error
 const v=reuse?pre:document.createElement(a.audio?'audio':'video')
 v.hidden=false;v.controls=true;v.playsInline=true
 if(reuse){for(const e of [...st.children])if(e!==v)e.remove()}else st.replaceChildren(v)
 const toggle=$('[data-do="proxy"]')
 if(toggle)toggle.lastChild.textContent=proxy?'切换原片':'切换代理'
 const play=()=>{if(sel!==a||!v.isConnected)return;if(!compat)v.currentTime=seekTo;if(resume!==null)return;v.play().catch(()=>{})}
 v.onloadedmetadata=play
 v.dataset.offset=compat?seekTo:0;v.ontimeupdate=()=>{if(loop&&v.currentTime+Number(v.dataset.offset)>=range[1])v.currentTime=compat?0:range[0]}
 v.onerror=()=>{if(sel!==a||!v.isConnected)return
 if(a.proxy&&!fallback&&!compat){proxy=!proxy;flash(proxy?'已切换相机代理':'代理不可用，正在打开原片');startVideo(false,true,resume)}else if(a.path&&!compat){flash('尝试本机兼容播放');startVideo(true,false,resume)}else{flash('视频不可用，请检查原盘与编码');inspect()}}
 if(reuse){if(v.readyState>=1)play()}else v.src=url
}
const stepTitle=(t,s,buttons='')=>'<div class="sectionhead"><div><h2>'+esc(t)+'</h2><p>'+esc(s)+'</p></div><div class="actions">'+buttons+'</div></div>'
const draw=h=>$('#body').innerHTML=h
let outputSort='最新添加',resourceSort='最新添加',orgSort='最新添加'
const orderSelect=(id,value)=>'<jx-choice aria-label="排序" id="'+id+'">'+opts(['最新添加','最早添加','名称排序'],value)+'</jx-choice>'
function shelfCompare(order,a,b,ta,tb){
 return order==='名称排序'?ta.localeCompare(tb,'zh',{numeric:true}):(order==='最早添加'?a-b:b-a)
}
function textPicker(op,index){
 const hide=op!=='textShelfList',single=op==='textShelfDrop',kind=outputFilter
 const rows=single?[inventory.outputShelf[index]]:hide?$$('#outputRows [data-do^="textShelfDrop:"]').map(b=>inventory.outputShelf[+b.dataset.do.split(':')[1]]):(inventory.textShelf||[]).filter(x=>x.kind===kind).sort((a,b)=>inventory.outputAdded[b.path]-inventory.outputAdded[a.path])
 if(!rows.length)return flash(hide?'没有匹配项':'暂无已移出的'+kind)
 const verb=hide?'移出':'恢复'
 taskPage((single?'':'批量')+verb+kind,'<p>只更改素材库的收录状态，保留硬盘原文件和关联记录。移出后自动同步会跳过该文件。</p>'+
 (single?'':'<div class="actions">'+input('textQuery','搜索标题或路径','','search')+'<button type="button" class="line" id="textAll">全选匹配项</button><button type="button" class="line" id="textNone">清空选择</button></div>')+
 '<div id="textChoices" style="max-height:45vh;overflow:auto"></div><div class="actions"><button type="button" class="primary" id="textApply"></button>'+btn('取消','close','','line')+'</div>',true)
 const selected=new Set(single?[0]:[]),apply=$('#textApply'),box=$('#textChoices')
 function count(){apply.disabled=!selected.size;apply.textContent=verb+' '+selected.size+' 项'}
 function list(){
  const q=$('#textQuery')?.value.trim().toLowerCase()||''
  box.innerHTML=rows.map((x,i)=>[x.title,x.path].join(' ').toLowerCase().includes(q)?'<label class="row" style="cursor:pointer;justify-content:flex-start"><input style="width:18px;flex:none" type="checkbox" value="'+i+'" '+(selected.has(i)?'checked':'')+'><span style="overflow-wrap:anywhere">'+esc(x.title||x.path.split('/').pop())+'<br><small>'+esc(x.path)+'</small></span></label>':'').join('')||'<p>没有匹配项</p>'
  count()
 }
 box.onchange=e=>{const i=+e.target.value;e.target.checked?selected.add(i):selected.delete(i);count()}
 if(!single){
  $('#textQuery').oninput=list
  $('#textAll').onclick=()=>{box.querySelectorAll('input').forEach(c=>selected.add(+c.value));list()}
  $('#textNone').onclick=()=>{selected.clear();list()}
 }
 apply.onclick=async()=>{
  const paths=[...selected].map(i=>rows[i].path)
  apply.disabled=true
  try{
   const reply=await postLocal('/text-shelf',{paths,hide})
   if(apply.isConnected)close()
   ingest.applyOutputs(reply.outputs)
   flash('已'+verb+' '+paths.length+' 项'+kind)
  }catch{count();flash('操作失败，请刷新后重试')}
 }
 list()
}
let outputFilter='文案',outputSearch='',webSource='全部来源'
const outStem=p=>p.split('/').pop().replace(/\.[^.]+$/,'')
const outDir=p=>p.split('/').slice(0,-1).join('/')
function outCues(body){
 const time=s=>s.replace(',','.').split(':').reduce((a,n)=>a*60+Number(n),0)
 const cues=[]
 for(const line of body.split(/\r?\n/)){
  if(!/^Dialogue:/i.test(line))continue
  const f=line.split(',')
  if(f.length>=10)cues.push([time(f[1]),time(f[2]),f.slice(9).join(',').replace(/\{[^}]*\}/g,'').replace(/\\[nN]/g,'\n')])
 }
 if(!cues.length)for(const part of body.split(/\r?\n\s*\r?\n/)){
  const m=part.match(/([\d:,.]+)\s*-->\s*([\d:,.]+)[^\n]*\n([\s\S]+)/)
  if(m)cues.push([time(m[1]),time(m[2]),m[3].trim()])
 }
 if(!cues.length){
  const timed=[...body.matchAll(/^\[([\d:,.]+)\]\s*(.+)$/gm)]
  timed.forEach((m,i)=>cues.push([time(m[1]),timed[i+1]?time(timed[i+1][1]):time(m[1])+4,m[2]]))
 }
 return cues.filter(([a,b])=>a>=0&&b>a&&Number.isFinite(b)).sort((a,b)=>a[0]-b[0])
}
const videoOff=v=>(inventory.videoShelf||[]).some(x=>x.v===v)
function workLink(r){
 const url=r?.body?.match(/(?:原文链接|作品链接|视频链接)\s*[：:]\s*(https:\/\/(?:www\.|v\.)?douyin\.com\/[a-zA-Z0-9_/?=&.%~-]+)/)?.[1]
 return url?'<a class="line" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">抖音原作品 ↗</a>':''
}
function workFor(a){
 const {rows,videos,titles}=outCatalog(),rel=a.rel,dir=outDir(rel)
 const docs=rows.filter(x=>x.kind==='文案')
 const choices=[...videos,...docs]
 const selected=S.originalWorks?.[a.v]
 let work=selected&&choices.find(x=>x.path===selected)
 const number=rel.match(/\d{16,20}/)?.[0]
 const same=choices.filter(x=>outDir(x.path)===dir)
 const local=same.filter(x=>x.v),notes=same.filter(x=>!x.v)
 if(!selected){
  if(number)work=choices.find(x=>x.v&&x.path.includes(number))||docs.find(x=>x.body.includes(number))
  if(!work)work=same.find(x=>outStem(x.path)===outStem(rel))
  if(!work&&local.length===1)work=local[0]
  if(!work&&!local.length&&notes.length===1)work=notes[0]
 }
 const doc=work?.v?docs.find(x=>outDir(x.path)===outDir(work.path)&&work.path.match(/\d{16,20}/)?.some(n=>x.body.includes(n))):work
 return {work,doc,choices,titles}
}
function workButtons(a){
 if(a.root!=='outputs')return ''
 const {work,doc}=workFor(a)
 const direct=work?btn('查看原作品','workOpen:'+a.v,'','soft')+workLink(doc):''
 return direct+btn(direct?'更改关联':'关联原作品','workPick:'+a.v,'','line')
}
function showWorkDoc(r){
 taskPage(r.title||outStem(r.path),'<p>'+workLink(r)+'</p><div id="workPhotos"></div><div style="white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;line-height:1.75">'+esc(r.body)+'</div>',true)
 const box=$('#workPhotos'),src='/output-pictures?doc='+encodeURIComponent(r.path)
 fetch(src).then(x=>x.json()).then(d=>{
  if(!box.isConnected)return
  for(let n=0;n<d.count;n++){
   const pic=new Image();pic.loading='lazy';pic.alt='原图 '+(n+1);pic.src=src+'&n='+n;pic.style.cssText='max-width:100%;max-height:64vh;display:block;margin:8px auto;object-fit:contain';box.append(pic)
  }
 }).catch(()=>{})
}
function audioWork(cmd,id){
 const a=trackMap.get(id)
 if(!a)return
 const {work,doc,choices,titles}=workFor(a)
 if(cmd==='workOpen'){
  if(!work)return flash('请重新关联原作品')
  if(!work.v)return showWorkDoc(work)
  songEl()?.pause();songSync();outPreview(work.v)
  if($('#outTools'))$('#outTools').insertAdjacentHTML('beforeend',workLink(doc))
  return
 }
 if(cmd==='workPick'){
  taskPage('关联原作品',field(a.title,'<jx-choice id="workChoice" style="width:100%"><jx-item value="">自动匹配</jx-item>'+choices.map(x=>'<jx-item value="'+esc(x.path)+'" '+(x.path===S.originalWorks?.[id]?'selected':'')+'>'+(x.v?'视频':'图文 / 文案')+' · '+esc(titles.get(x.v)||x.title||x.path)+' · '+esc(x.path)+'</jx-item>').join('')+'</jx-choice>')+'<p>当前关联 · '+esc(work?.path||'未指定')+'</p><div class="actions">'+btn('取消','close','','line')+btn('保存关联','workSave:'+id,'','primary')+'</div>',true)
  return
 }
 S.originalWorks??={}
 S.originalWorks[id]=$('#workChoice').value
 save('关联音频原作品');close()
 if($('#audioWorks'))$('#audioWorks').innerHTML=workButtons(a)
 flash('已更新原作品关联')
}
let videoPending=[],lastVideoChange
function offButton(v){return ['basket','script','duplicates','cleanup'].includes(tab)?'':btn('隐藏','offAsk:'+v,'','plain offBtn','从全库隐藏，保留硬盘原文件')}
// Lists restrict removal to the current results. Recovery covers the whole library.
const bulkViews=['resources','organize','classify','graph','people','stack','disk']
const inLibrary=x=>!x.shelved
function bulkButtons(){
 return live&&bulkViews.includes(tab)?btn('从全库隐藏','offBatch','','line')+btn('恢复已隐藏','offList','','line'):''
}
function scopeVideos(){
 switch(tab){
 case 'web':return $$('.outCard [data-do^="offAsk:"]').map(b=>+b.dataset.do.split(':')[1])
 case 'resources':return resourceResults().map(a=>a.v)
 case 'organize':return visibleRows(orgSet()).filter(r=>!r.l&&r.a).map(r=>r.a.v)
 case 'graph':return (vxGraph?.list||[]).map(n=>n.id)
 case 'people':return $('#portraitGrid')?.bulkIds||[]
 case 'classify':return $('#aiResults')?.bulkIds||[]
 case 'stack':return S.notes.filter(inLibrary).map(n=>n.v)
 case 'disk':return [...videoMap.keys(),...resourceMap.keys()]
 default:return homeItems().map(a=>a.v)
 }
}
function bulkPicker(restore,onlyLinks=false){
 if(!restore&&['basket','script','duplicates','cleanup'].includes(tab))return
 if(!restore&&tab==='people'&&!$('#portraitGrid')?.bulkIds)return flash('当前列表尚未加载完成，请稍后再试')
 const action=restore?'恢复':'隐藏'
 const sets=new Map()
 const add=(type,items)=>sets.set(type,items)
 const records=(type,list,title,detail)=>add(type,list.filter(r=>!!r.shelved===restore).map(r=>({r,title:title(r),detail:detail(r)})))
 const linkRows=tab==='organize'&&!restore?visibleRows(orgSet()).filter(r=>r.l).map(r=>r.l):S.links
 if(onlyLinks||['organize','disk'].includes(tab))records('书签',linkRows,x=>x.title,x=>x.url)
 if(['stack','disk'].includes(tab)){
  records('笔记',S.notes,x=>x.text,x=>find(x.v)?.title||String(x.v))
  records('收藏的搜索',S.queries,x=>x.q,x=>x.scope)
 }
 if(tab==='disk'){
  for(const k of ['文案','字幕']){
   const docs=restore?inventory.textShelf:inventory.outputShelf
   add(k,(docs||[]).filter(x=>x.kind===k).map(x=>({title:x.title||x.path.split('/').pop(),detail:x.path})))
  }
 }
 if(!onlyLinks){
  const ids=restore?[]:[...new Set(scopeVideos())]
  const archived=inventory.videoShelf||[]
  const videos=restore?archived.map(x=>({id:x.v,title:x.path.split('/').pop(),detail:x.path,kind:x.row?.[10]})):
   ids.map(id=>videoMap.get(id)||resourceMap.get(id)).filter(a=>a&&!a.lockedPath&&!videoOff(a.v)).map(a=>({id:a.v,title:a.file||a.title,detail:a.path||a.dir,kind:a.kind}))
  add('视频',videos.filter(x=>!x.kind))
  if(restore||['resources','disk','web','basket','star','script','stack','organize'].includes(tab))add('工程资源',videos.filter(x=>x.kind))
  if(['organize','basket','disk','star','stack'].includes(tab)){
   const songs=restore?musicRows(true).map(r=>r.a):tab==='disk'?musicRows().map(r=>r.a):ids.map(v=>trackMap.get(v)).filter(a=>a&&!hiddenSongs.has(a.v))
   add('音频',songs.map(a=>({id:a.v,title:a.title,detail:a.dir+' / '+a.file})))
  }
 }
 let kind=onlyLinks?'书签':tab==='resources'?'工程资源':tab==='stack'?'笔记':'视频'
 if((!restore||onlyLinks||tab==='disk')&&!sets.get(kind)?.length)kind=[...sets].find(([,v])=>v.length)?.[0]||kind
 const scope=restore?'全库已隐藏':onlyLinks?'网络书签':tab==='disk'?'全部收录':views[tab]
 taskPage('批量'+action+' · '+scope,'<div class="actions" id="bulkKinds"></div><p id="bulkInfo"></p>'+
 (restore&&lastVideoChange&&!onlyLinks?btn('撤销上次视频操作','offUndo','','line'):'')+
 '<div class="actions">'+input('offSearch','搜索名称、目录或路径','','search')+btn('选已加载','offLoaded','','line')+btn('选全部匹配','offAll','','line')+btn('只看已选','offPicked','','line')+btn('清空选择','offNone','','line')+'</div><div id="offChoices" style="max-height:42vh;overflow:auto"></div><div class="actions"><small id="bulkCount"></small>'+btn(action+'所选','offSelected','','primary')+btn('取消','close','','line')+'</div>',true)
 const box=$('#offChoices'),q=$('#offSearch'),apply=$('[data-do="offSelected"]'),byKind=new Map()
 let matches=[],limit=100,selected,onlySelected=false
 function count(){
  apply.disabled=!selected.size
  apply.textContent=action+'所选 ('+selected.size+')'
  const shown=matches.slice(0,limit),hidden=selected.size-shown.filter(i=>selected.has(i)).length
  $('#bulkCount').textContent='匹配 '+matches.length+' 项 · 已选 '+selected.size+' 项 · 当前未显示 '+hidden+' 项'
  $('[data-do="offLoaded"]').textContent='选已加载 '+shown.length+' 项'
  $('[data-do="offAll"]').textContent='选全部匹配 '+matches.length+' 项'
  $('[data-do="offPicked"]').textContent=onlySelected?'查看全部':'只看已选'
 }
 function paint(){
  box.innerHTML=matches.slice(0,limit).map(i=>{
   const x=sets.get(kind)[i]
   return '<div class="row"><label style="min-width:0;display:flex;align-items:center;gap:10px;padding:9px;cursor:pointer;overflow-wrap:anywhere"><input style="width:18px;flex:none" type="checkbox" value="'+i+'" '+(selected.has(i)?'checked':'')+'><span>'+esc(x.title)+'<br><small>'+esc(x.detail)+'</small></span></label>'+(restore&&['工程资源','视频'].includes(kind)?btn('恢复','offRestore:'+x.id,'','line'):'')+'</div>'
  }).join('')||'<p>暂无匹配的'+kind+'</p>'
  if(matches.length>limit)box.insertAdjacentHTML('beforeend','<button type="button" id="bulkMore" class="line">显示更多</button>')
  count()
 }
 function search(){
  const needle=q.value.trim().toLowerCase()
  matches=[]
  sets.get(kind).forEach((x,i)=>{if((!onlySelected||selected.has(i))&&(!needle||[x.title,x.detail].join(' ').toLowerCase().includes(needle)))matches.push(i)})
  box.scrollTop=0;limit=100;paint()
 }
 function choose(t){
  kind=t;onlySelected=false;q.value=''
  if(!byKind.has(t))byKind.set(t,new Set())
  selected=byKind.get(t)
  $('#bulkKinds').innerHTML=[...sets].filter(([k,v])=>v.length||k===kind).map(([k,v])=>'<button type="button" class="'+(k===kind?'soft':'line')+'" data-shelf-kind="'+k+'">'+k+' '+v.length+'</button>').join('')
  $('#bulkInfo').textContent=(restore?'恢复到原来的分类，保留标注和项目引用。':(['视频','工程资源','音频','文案','字幕'].includes(kind)?'从全库隐藏，保留硬盘原文件和项目引用。受保护路径不参与批量操作。':'仅隐藏当前浏览器里的'+kind+'，保留原文件。'))+' 只处理当前类型，跨搜索保留勾选。'
  search()
 }
 $('#bulkKinds').onclick=e=>{if(e.target.dataset.shelfKind)choose(e.target.dataset.shelfKind)}
 q.oninput=search
 box.onchange=e=>{const i=+e.target.value;e.target.checked?selected.add(i):selected.delete(i);if(onlySelected)search();else count()}
 box.onclick=e=>{if(e.target.id==='bulkMore'){limit+=100;paint()}}
 choose(kind)
 box.command=async cmd=>{
  if(cmd==='offLoaded'){matches.slice(0,limit).forEach(i=>selected.add(i));return paint()}
  if(cmd==='offPicked'){onlySelected=!onlySelected;q.value='';return search()}
  if(cmd==='offAll'){matches.forEach(i=>selected.add(i));return paint()}
  if(cmd==='offNone'){selected.clear();onlySelected=false;return search()}
  const rows=[...selected].map(i=>sets.get(kind)[i]),ids=rows.map(x=>x.id)
  if(!rows.length)return
  if(kind==='视频'||kind==='工程资源'){
   if(restore)return moveVideos(ids,false)
   return confirmVideoRemoval(ids)
  }
  if(kind==='文案'||kind==='字幕'){
   apply.disabled=true
   try{
    const reply=await postLocal('/text-shelf',{paths:rows.map(x=>x.detail),hide:!restore})
    if(apply.isConnected)close()
    ingest.applyOutputs(reply.outputs)
    flash('已'+action+' '+rows.length+' 项'+kind)
   }catch{if(apply.isConnected)count();flash('保存失败，请刷新后重试')}
   return
  }
  if(kind==='音频'){
   songPending={ids,hide:!restore}
   return taskPage('确认'+action+' '+ids.length+' 条音频','<p>保留原文件、收藏、标签及项目引用。</p>'+btn('确认'+action,'oxCommitSongs','','primary')+btn('取消','close','','line'))
  }
  for(const {r} of rows)r.shelved=!restore
  try{localStorage.setItem(storage,JSON.stringify(S))}catch{
   for(const {r} of rows)r.shelved=restore
   return flash('本地记录空间不足，操作未保存')
  }
  for(const {r} of rows)if(r.oid)picked.delete(r.oid)
  close();render();flash('已'+action+rows.length+' 项'+kind)
 }
}
function videoActionOff(cmd,id){
 if(cmd==='offList'||cmd==='offBatch')return bulkPicker(cmd==='offList')
 if(cmd==='offLinks'||cmd==='offLinksBack')return bulkPicker(cmd==='offLinksBack',true)
 if(cmd==='offRestore')return moveVideos([id],false)
 if(cmd==='offUndo'&&lastVideoChange)return moveVideos(lastVideoChange.ids,lastVideoChange.hide,true)
 if(cmd==='offCommit')return moveVideos(videoPending,true)
 if(['offLoaded','offPicked','offAll','offNone','offSelected'].includes(cmd))return $('#offChoices')?.command(cmd)
 if(cmd==='offAsk')return confirmVideoRemoval([id])
}
function confirmVideoRemoval(ids){
 videoPending=ids
 if(!videoPending.length)return flash('请先勾选视频')
 const reason=videoReferences(),used=videoPending.filter(reason).length
 keepSelection();taskPage('从全库隐藏 · '+videoPending.length+' 条视频','<p>从素材库、搜索、网络收集和清理统计中隐藏。硬盘原文件保留，可从「恢复已隐藏」找回。</p>'+(used?'<p>其中 '+used+' 条有项目引用或记录，这些关联仍会保留。</p>':'')+
 '<div class="offReview">'+videoPending.map(v=>{const a=find(v);return block(a?.file||v,[a&&parentOf(a),reason(v)].filter(Boolean).join(' · '))}).join('')+'</div><div class="actions">'+btn('取消','close','','line')+btn('确认从全库隐藏','offCommit','','primary')+'</div>')
}
async function moveVideos(ids,hide,undo=false){
 taskPage('更新素材库','正在保存…')
 try{
  const r=await postLocal('/video-shelf',{ids,hide})
  lastVideoChange=undo?null:{ids:r.changed,hide:!hide}
  for(const v of r.changed)picked.delete('v'+v)
  close();await ingest.poll(true)
  if(!dialog.open&&['all','star'].includes(tab)){
   if(hide&&sel&&r.changed.includes(sel.v)&&!sel.editUid)sel=null
   if(query&&!hide)hits=annotate(unique([...hits,...localSearch(query)]),query)
   lateArrivals=0;render()
  }else if(!dialog.open&&tab==='script')script()
  flash((hide?'已从全库隐藏 ':'已恢复 ')+r.changed.length+' 条视频')
 }catch(e){close();flash(e.data?.error||'操作失败，请检查本机服务')}
}

function outCatalog(){
 const rows=inventory.outputShelf||[],videos=rows.filter(x=>x.v&&!videoOff(x.v)),subs=rows.filter(x=>x.kind==='字幕')
 const titles=new Map(),pairs=new Map(),cues=new Map()
 const norm=s=>outStem(s).replace(/完整版$|[._-](zh|en|zh-cn|zh-hans)$/i,'').toLowerCase()
 for(const x of videos){
  const f=outStem(x.path),dir=outDir(x.path)
  const docs=rows.filter(r=>r.kind==='文案'&&outDir(r.path)===dir)
  const id=f.match(/(\d{16,20})$/)?.[1]
  const doc=docs.find(r=>id&&r.body.includes(id))||docs.find(r=>norm(r.path)===norm(x.path))||
    (docs.length===1&&videos.filter(y=>outDir(y.path)===dir).length===1?docs[0]:null)
  let title=doc?.title||f.replace(/^抖音-/,'').replace(/-\d{16,20}$/,'').replace(/\s+#.*$/,'').replace(/_/g,' · ')
  titles.set(x.v,title)
 }
 for(const s of subs){
  const parts=outCues(s.body);cues.set(s,parts)
  const duration=Math.max(0,...parts.map(c=>c[1]))
  const nearby=videos.filter(v=>outDir(v.path)===outDir(s.path))
  let matches=nearby.filter(v=>norm(v.path)===norm(s.path))
  if(!matches.length&&/^transcript$/i.test(outStem(s.path))&&duration){
   matches=nearby.filter(v=>Math.abs((find(v.v)?.dur||0)-duration)<1.5)
  }
  if(!matches.length&&s.path.startsWith('@downloads/')){
   const work=s.path.match(/\d{16,20}/)?.[0]
   if(work)matches=videos.filter(v=>v.path.startsWith('@downloads/')&&v.path.includes(work))
   else if(nearby.length===1)matches=nearby
  }
  const manual=S.outputPairs?.[s.path]
  const target=manual===undefined?(matches.length===1?matches[0]:null):videos.find(v=>v.path===manual)
  if(target)pairs.set(s,target)
 }
 return {rows,videos,subs,titles,pairs,cues,attached:x=>subs.filter(s=>pairs.get(s)===x).sort((a,b)=>Number(/\.ass$/i.test(a.path))-Number(/\.ass$/i.test(b.path)))}
}
function outSubName(s,rows){
 const dir=outDir(s.path),name=outStem(s.path)
 const article=rows.find(x=>x.kind==='文案'&&outDir(x.path)===dir)
 if(s.path.startsWith('@downloads/')&&name==='字幕OCR稿')return s.title
 if(name==='transcript')return (article?.title||dir.split('/').pop()||'原视频')+' · 原始转写'
 return name
}
function outCover(x){
 const frames=find(x.v)?.frames||[]
 return img(frames.find(r=>r[1]>0)?.[0]||500000+x.v)
}
function outPreview(id,selected){
 const {videos,titles,attached,cues}=outCatalog(),x=videos.find(r=>r.v===id)
 if(!x)return flash('视频已移出收集目录')
 const subs=attached(x)
 taskPage(titles.get(id),'<video id="outVideo" controls playsinline autoplay style="display:block;width:100%;max-height:45vh;background:#101319;border-radius:10px" poster="'+esc(outCover(x))+'"></video><div id="outMsg"></div><div id="outTools" class="actions" style="margin:12px 0"></div><div id="outCues" style="overflow:auto;max-height:23vh"></div><p style="overflow-wrap:anywhere">'+esc(x.path)+'</p>',true)
 const player=$('#outVideo'),tools=$('#outTools'),list=$('#outCues')
 dialog.addEventListener('close',()=>{player.onerror=null;player.pause();player.removeAttribute('src');player.load()},{once:true})
 player.onerror=()=>{
  if(!player.isConnected)return
  if(player.src.includes('/compat?'))$('#outMsg').textContent='无法预览，请检查原文件或硬盘'
  else player.src='/compat?id='+id
 }
 player.src='/media?id='+id+'&proxy=1'
 function show(s){
  const lines=cues.get(s)
  list.innerHTML=lines.map(([t,end,text],j)=>'<button type="button" class="outLine" data-line="'+j+'"><span>'+tm(t)+'</span><span>'+esc(text)+'</span></button>').join('')||'<p>'+esc(s.body)+'</p>'
  let last=-1
  player.ontimeupdate=()=>{
   const j=lines.findIndex(([a,b])=>a<=player.currentTime&&player.currentTime<b)
   if(j===last)return
   list.children[last]?.classList.remove('soft')
   const el=list.children[j]
   if(el){el.classList.add('soft');if(!list.matches(':hover'))list.scrollTop=el.offsetTop-list.offsetTop-list.clientHeight/3}
   last=j
  }
  list.onclick=e=>{
   const b=e.target.closest('[data-line]')
   if(b){player.currentTime=lines[+b.dataset.line][0];player.play().catch(()=>{})}
  }
 }
 if(subs.length){
  const select=document.createElement('jx-choice');select.setAttribute('aria-label','字幕文件');select.style.maxWidth='100%'
  subs.forEach((s,i)=>select.add({textContent:s.path.split('/').pop(),value:i,selected:s===selected}))
  tools.append(select)
  select.onchange=()=>show(subs[select.selectedIndex])
  select.onchange()
  tools.insertAdjacentHTML('beforeend',btn('关联字幕','outBind:'+id,'','line'))
 }else tools.innerHTML=btn('关联字幕','outBind:'+id,'','line')
 tools.insertAdjacentHTML('beforeend',offButton(id))
}
function outBind(id,subIndex){
 const {rows,subs,videos,titles,pairs}=outCatalog()
 const opts=(items,text)=>items.map((x,i)=>'<jx-item value="'+i+'">'+esc(text(x))+'</jx-item>').join('')
 taskPage('关联字幕','<label class="field"><span>字幕文件</span><jx-choice id="outSub">'+opts(subs,s=>s.path)+'</jx-choice></label><label class="field"><span>对应视频</span><jx-choice id="outTarget"><jx-item value="-1">暂不关联</jx-item>'+opts(videos,v=>titles.get(v.v)+' · '+v.path)+'</jx-choice></label><p id="outPrior"></p><div class="actions">'+btn('恢复自动匹配','outAuto','','line')+btn('保存关联','outSave','','primary')+'</div>',true)
 const pick=$('#outSub'),target=$('#outTarget')
 if(!subs.length){return taskPage('关联字幕','暂无字幕，请将字幕文件放入 outputs 对应视频目录。')}
 pick.selectedIndex=Math.max(0,subs.indexOf(rows[subIndex]||subs.find(s=>pairs.get(s)?.v===id)||subs.find(s=>!pairs.has(s))))
 pick.onchange=()=>{
  const old=pairs.get(subs[pick.selectedIndex])
  target.value=String(id?videos.findIndex(v=>v.v===id):videos.indexOf(old))
  $('#outPrior').textContent=old?'当前关联 · '+titles.get(old.v):'尚未关联'
 }
 pick.onchange()
}
function outSave(auto){
 const {subs,videos}=outCatalog(),s=subs[$('#outSub').selectedIndex]
 S.outputPairs??={}
 if(auto)delete S.outputPairs[s.path]
 else S.outputPairs[s.path]=videos[+$('#outTarget').value]?.path||''
 save('更新字幕关联');close();outputShelf()
}

function outputShelf(){
 if($('#outputShelf'))return $('#outputShelf').refresh()
 const panel=document.createElement('section')
 panel.id='outputShelf'
 panel.innerHTML='<div class="sectionhead"><h2>网络素材 · 自动同步</h2><jx-choice aria-label="网络收集来源" id="webSource">'+opts(['全部来源','outputs','downloads'],webSource)+'</jx-choice><div class="oxFind">'+input('outputSearch','搜索文件名、目录或正文',outputSearch,'search')+'</div></div><div class="actions" id="outputTabs"></div><div id="outputRows"></div>'
 $('#body').firstElementChild.after(panel)
 function list(){
  const {rows,titles,pairs,attached}=outCatalog()
  const matches=x=>(webSource==='全部来源'||(x.path.startsWith('@downloads/')?'downloads':'outputs')===webSource)&&!videoOff(x.v)&&[x.path,x.body,x.title,x.kind==='字幕'?outSubName(x,rows):'',titles.get(x.v),titles.get(pairs.get(x)?.v),...(x.v?attached(x).map(s=>s.body):[])].join(' ').toLowerCase().includes(outputSearch.toLowerCase())
  $('#outputTabs').innerHTML=['文案','视频','字幕'].map(k=>'<button class="'+(outputFilter===k?'primary':'line')+'" data-kind="'+k+'">'+k+' '+rows.filter(r=>r.kind===k&&matches(r)).length+'</button>').join('')
  if(outputFilter==='视频')$('#outputTabs').insertAdjacentHTML('beforeend',btn('从全库隐藏','offBatch','','line')+btn('恢复已隐藏','offList','','line'))
  else $('#outputTabs').insertAdjacentHTML('beforeend',btn('批量移出','textShelfBatch','','line')+btn('已移出的'+outputFilter+' '+(inventory.textShelf||[]).filter(x=>x.kind===outputFilter).length,'textShelfList','','line'))
  $('#outputTabs').insertAdjacentHTML('beforeend',orderSelect('outputSort',outputSort))
  if(webSource!=='outputs'){
   const count=tracks.filter(a=>a.root==='outputs'&&a.rel.startsWith('@downloads/')&&!hiddenSongs.has(a.v)).length
   if(count)$('#outputTabs').insertAdjacentHTML('beforeend',btn('网络收集音频 '+count,'downloadsMusic','','line'))
  }
  $('#outputSort').onchange=e=>{outputSort=e.target.value;list()}
  $('#outputRows').classList.toggle('outGrid',outputFilter==='视频')
  const name=x=>titles.get(x.v)||titles.get(pairs.get(x)?.v)||x.title||x.path.split('/').pop()
  const added=x=>inventory.outputAdded?.[x.path]||0
  $('#outputRows').innerHTML=rows.map((x,i)=>({x,i})).sort(({x:a},{x:b})=>shelfCompare(outputSort,added(a),added(b),name(a),name(b))).map(({x,i})=>{
   if(x.kind!==outputFilter||!matches(x))return ''
   if(x.v){
    const title=titles.get(x.v),subs=attached(x),v=find(x.v)
    const original=resourceMap.has(x.v)?'resourcePlay:'+x.v:'open:'+x.v+'-'+(500000+x.v)
    return '<article class="outCard"><button class="outPoster" data-do="outPreview:'+x.v+'" aria-label="预览 '+esc(title)+'"><img src="'+esc(outCover(x))+'" loading="lazy" alt="">'+icon('play')+'<small>'+tm(v?.dur||0)+'</small></button><div class="outInfo"><b>'+esc(title)+'</b><p title="'+esc(x.path)+'">'+esc(x.path.split('/').pop())+'</p><div class="actions">'+btn(subs.length?'字幕 '+subs.length:'关联字幕',(subs.length?'outPreview:':'outBind:')+x.v,'','line')+btn('播放',original,'play','line')+offButton(x.v)+'</div></div></article>'
   }
   if(x.kind==='字幕'){
    const v=pairs.get(x)
    return block(v?titles.get(v.v):'待关联 · '+outSubName(x,rows),x.path,(v?btn('字幕预览','outSubView:'+i,'play','line'):'')+btn('读全文','outputRead:'+i,'','line')+btn('移出库','textShelfDrop:'+i,'','line')+btn(v?'更改关联':'关联视频','outMatch:'+i,'','line'))
   }
   return block(x.title||x.path.split('/').pop(),outDir(x.path)+' · '+x.body.slice(0,65),btn('读全文','outputRead:'+i,'','line')+btn('移出库','textShelfDrop:'+i,'','line'))
  }).join('')||'<p>没有匹配的素材</p>'

 }
 panel.refresh=list
 $('#webSource').onchange=e=>{webSource=e.target.value;list()}
 $('#outputSearch').oninput=e=>{outputSearch=e.target.value;list()}
 $('#outputTabs').onclick=e=>{if(e.target.dataset.kind){shelfOrders[outputFilter]=outputSort;outputFilter=e.target.dataset.kind;outputSort=shelfOrders[outputFilter]||'最新添加';list()}}
 list()
}
let linkSort='最新添加'
function web(){
 draw(stepTitle('链接收件箱','先留网址与采集线索，再关联已有本地版本。',btn('目录与标签','go:organize','folder','line')+btn('采集扩展','captureHelp','web','line')+btn('批量收藏','link','plus','primary'))+
 (songs.length&&videoMap.has(65)? '<div class="feature">'+media(4003)+'<div><small>抖音　 /　 音乐参考</small><h2>你最喜欢哪首歌的前奏？</h2><p>已关联本地视频与歌单 · 5 个时间点 · '+rights(find(65))+'</p><div class="actions">'+btn('整理素材','oxEdit:v65','folder','line')+btn('看街访','open:65-4003','play','primary')+btn('查看来源','origin:65','','line')+offButton(65)+'</div></div></div>':'')+
 (S.links.length?'<div class="actions"><b>已收集链接</b>'+orderSelect('linkSort',linkSort)+btn('批量移出书签','offLinks','','line')+btn('恢复书签 ('+S.links.filter(x=>x.shelved).length+')','offLinksBack','','line')+'</div>':'')+
 S.links.map((l,i)=>({l,i})).filter(({l})=>inLibrary(l)).sort((a,b)=>shelfCompare(linkSort,-a.i,-b.i,a.l.title,b.l.title)).map(({l,i})=>block(l.title,l.url+' · '+(l.author||'作者未知')+' · '+(l.bound?'已关联 '+find(l.bound)?.title:'仅书签')+' · '+(l.memo||''),(l.checked?tag(l.checked):'')+btn('检查链接','extra:checkURL:'+i,'','line')+btn('生成溯源','extra:aiProvenance:'+i,'','line')+btn('整理','oxEdit:'+l.oid,'folder','line')+btn('编辑','editlink:'+i,'','line')+btn('绑定版本','bind:'+i,'link','line')+(l.bound?btn('查看','origin:'+l.bound,'right','plain'):''))).join('')+
 '<h3>收集工具</h3>'+block('本地文件与网络版本','在浏览器内选择文件，仅用于本次会话。',btn('选择文件','file','plus','line'))+block('管理网络来源','导出书签与来源备注，供项目成员核对。',btn('导出书签','linksOut','','line')))
 if($('#linkSort'))$('#linkSort').onchange=e=>{linkSort=e.target.value;web()}
 outputShelf()
}
function stack(){
 draw(stepTitle('专题与笔记','手工确认、查询条件与已选区间分别保存。',btn('专题关系','go:graph','stack','line')+btn('导出笔记','notesout','down','line'))+
 '<h3>收藏的搜索</h3>'+(S.queries.map((s,j)=>({s,j})).filter(({s})=>inLibrary(s)).reverse().map(({s,j})=>block(s.q,[s.scope,s.orient,s.duration,s.permit].join(' / '),btn('重查','again:'+j,'search','line')+btn('移除','unquery:'+j,'','plain'))).join('')||blank('在搜索结果里点击“保存”，就能重用当前条件。',btn('试试街头搜索','demoquery','','line')))+
 '<h3>片段笔记</h3>'+S.notes.map((m,i)=>({m,i})).filter(({m})=>inLibrary(m)).map(({m,i})=>block(m.text,(find(m.v)?.title||m.v)+' · '+tm(m.t),btn('定位','open:'+m.key,'time','line')+btn('移除','undonote:'+i,'','plain'))).join('')+
 (songs.length&&videoMap.has(65)? block('街访歌单 · 五个前奏','来自本地配套笔记，歌词、曲名和评分应分开核对。',btn('查看','open:65-4003','','line')):'')+
 '<h3>项目使用记录</h3>'+(S.used.map(c=>block(c.project+' · '+c.title,tm(c.a)+' — '+tm(c.b),btn('回看',trackMap.has(c.v)?'oxRecall:'+c.uid:'open:'+c.key,'','line'))).join('')||blank('在项目中确认使用后，这里才会记录。')))
}
const removedCuts=new Map()
function saveEditedCut(uid,a,x,y){
 const cut=project().find(c=>c.uid===uid&&c.v===a.v)
 if(!cut)return flash('片段或项目已改变，请回到选片项目核对')
 if(!validRange(a,x,y))return flash('请检查入点和出点的秒数')
 if(project().some(c=>c!==cut&&c.v===a.v&&c.a===x&&c.b===y))return flash('这个区间已加入选片')
 if(cut.a!==x||cut.b!==y){
  if(S.used.some(u=>u.uid===uid))cut.uid=Date.now()+Math.random()
  cut.a=x;cut.b=y
  save('调整区间 '+cut.title+' · '+editTime(x)+' — '+editTime(y))
 }
 if(typeof songEditUid!=='undefined')songEditUid=null
 go('basket');flash('已保存区间 · '+editTime(x)+' — '+editTime(y))
}
function removeCut(c){
 if(!c)return
 const index=S.cuts.indexOf(c),stack=removedCuts.get(S.project)||[]
 stack.push({c,index,next:S.cuts[index+1]})
 removedCuts.set(S.project,stack)
 S.cuts.splice(index,1);save('移出 '+c.title);render()
}
function undoCut(){
 const row=removedCuts.get(S.project)?.pop()
 if(!row)return
 const {c,index,next}=row,at=S.cuts.indexOf(next)
 if(project().some(item=>item.v===c.v&&item.a===c.a&&item.b===c.b)){render();return flash('这个区间已在项目中')}
 S.cuts.splice(at<0?index:at,0,c);save('撤销移出 '+c.title);render()
}
function newCut(a,x,y){return {project:S.project,key:key(a),title:cardTitle(a),file:a.file,drive:a.drive,v:a.v,a:x,b:y,uid:Date.now()+Math.random()}}
function addCut(a,x,y){
 if(a.local&&!(llDemo&&a.example))return flash('请先在目录中选择已入库视频')
 if(!(x>=0&&y>x&&y<=a.dur))return flash('请检查入点和出点的秒数')
 if(project().some(c=>c.v===a.v&&c.a===x&&c.b===y))return flash('这个区间已加入选片')
 S.cuts.push(newCut(a,x,y));save('加入选片 '+a.title);nav();flash('已加入「'+S.project+'」 · '+editTime(x)+' — '+editTime(y))
}
function eligible(c){let a=find(c.v);return !!a&&!offline(a)&&rights(a)==='已确认可用'&&c.a>=0&&c.b<=a.dur&&c.b>c.a}
const projectSwitch=()=>'<jx-choice aria-label="选片项目" id="project">'+opts(S.projects,S.project)+'</jx-choice>'+btn('新项目','project','plus','line')
function basket(){
 let cuts=project(),ok=cuts.filter(eligible),removed=removedCuts.get(S.project)?.at(-1)
 draw(stepTitle(S.project,cuts.length+' 段 · 共 '+cuts.reduce((n,c)=>n+c.b-c.a,0).toFixed(2)+' 秒 · '+ok.length+' 段已确认使用依据',projectSwitch())+
 (removed?'<div class="cutUndo"><span>已移出「'+esc(removed.c.title)+'」</span>'+btn('撤销移出','undoCut','','line')+'</div>':'')+
 '<div class="projectbar">'+btn('继续找镜头','go:all','search','line')+btn('研究清单','export:all','down','line')+btn('核验并导出可用清单','export:ok','down','primary')+btn('剪辑交接','checkProject','film','line')+'</div>'+reviewControls()+'<div id="avProject"></div>'+
 (cuts.length?'<div class="reel">'+cuts.map((c,i)=>'<button data-do="recut:'+i+'">'+(trackMap.has(c.v)?icon('music'):media(c.key.split('-')[1]))+'<span>'+esc((c.b-c.a).toFixed(2))+'s</span></button>').join('')+'</div>'+cuts.map((c,i)=>'<div class="cut"><button class="mini" data-do="recut:'+i+'">'+(trackMap.has(c.v)?icon('music'):media(c.key.split('-')[1]))+'</button><div><h3>'+esc(c.title)+'</h3><p>'+editTime(c.a)+' — '+editTime(c.b)+'　'+esc(c.file)+'</p>'+tag(offline(find(c.v))?'离线':rights(find(c.v)),eligible(c)?'good':'')+'</div><div class="actions">'+(i?btn('上移','up:'+i,'','plain'):'')+btn('调整区间','recut:'+i,'','line')+btn('核对依据','cright:'+i,'','line')+btn('确认已用','used:'+i,'','line')+btn('从项目移除','uncut:'+i,'close','plain','从当前项目移除')+'</div></div>').join(''):blank('还没有片段。可从素材详情标出入点和出点。',btn('选择素材','go:all','','primary')))+banner('使用依据与视听验收分别核对。正式清单、剪辑交接与确认已用都须逐段核验视频画面及声音。')+block('项目版本','保存当前清单快照，后续调整不影响快照。',btn('记录版本','archive','','line'))+S.archives.filter(a=>a.project===S.project).map((a,i)=>block(a.time,a.items.length+' 段',btn('查看','archiveview:'+i,'','text'))).join(''))
}
function script(){
 const draft=writingBuffer()
 recommend()
 draw(stepTitle('按原稿选片','逐行检索本机视频和已识别文字。请核对候选镜头的事实和出处。',projectSwitch()+btn('制作检查','checkProject','check','line')+btn('Codex 调用','cliHelp','spark','line'))+
 '<div class="script"><div><h3>原稿</h3><small id="writingState" role="status"></small><textarea aria-label="原稿" id="draft" placeholder="粘贴原稿，每行一段。独立括号行只作导演说明。">'+esc(draft.text)+'</textarea><label class="check"><input type="checkbox" id="noweb" '+(draft.noWeb?'checked':'')+'>排除已标记的网络素材</label><div class="actions">'+btn('填入示例','example','','line')+btn('匹配镜头','match','spark','primary')+'</div><p class="quiet">时长为选片建议，尚未关联实际配音。重配时保留未改动行的有效锁定。</p></div><div><h3>逐段建议</h3><div id="scriptProposals"></div></div></div>'+
 reviewControls()+'<div id="avProject"></div>')
 writingEditor()
}
function refreshSuggestions(saved=true){
 const state=$('#writingState')
 if(!state)return
 const data=writingBuffer(),dirty=draftChanged(data),revision=S.draftRevision||0
 state.textContent=S.project+' · '+(saved?'本机暂存':'存储不可用，请复制备份')+' · '+(dirty?'当前稿待匹配':revision?'已匹配第 '+revision+' 版':S.draft?'已匹配':'待输入')
 const button=$('[data-do="match"]')
 button.textContent=dirty&&S.draft&&data.noWeb===!!S.noWeb?'仅重配变动行':dirty||!S.draft?'匹配镜头':'重新匹配'
 button.setAttribute('aria-label',button.textContent);button.title=button.textContent
 button.disabled=!data.text.trim()
 const container=$('#scriptProposals'),original=S.draft.split('\n'),pendingLines=data.text.split('\n')
 const prior=dirty?mapDraftLines(pendingLines):[]
 container.inert=false
 container.innerHTML=!data.text.trim()?blank('输入原稿后，逐行检查镜头建议。'):dirty?
  '<div class="draftPending">'+banner('当前稿尚未匹配。'+(S.draft?'上版建议已暂停使用。':'')+'请先匹配镜头。')+
  (S.draft?btn('查看上版建议','priorDraft','time','line'):'')+
  pendingLines.map((line,i)=>line.trim()?'<p><b>'+(i+1)+'</b>'+esc(line)+'<span>'+(directorLine(line)?'导演说明':data.noWeb===!!S.noWeb&&prior[i]!=null?'沿用原行':'待匹配')+'</span></p>':'').join('')+'</div>':
  draftRows.map((list,i)=>{
   const line=original[i]
   if(!line.trim())return ''
   const k=suggestedKey(i),a=k&&getByKey(k)
   if(!a&&S.locked[i])return block(line,'锁定的镜头已隐藏或暂不可用，保留原锁定。',btn('解锁','lock:'+i,'','line')+btn('查看已隐藏','offList','','line'))
   return '<section class="para"><b>'+esc(line)+'</b>'+(a?'<div class="proposal">'+media(a.id)+'<div><strong>'+esc(a.title)+'</strong><p>'+editTime(a.t)+' · '+esc(a.origin)+' · '+rights(a)+'</p></div></div><div class="actions">'+btn(S.locked[i]?'解锁':'锁定','lock:'+i,'','line')+(!S.locked[i]?btn('换一个','next:'+i,'','plain')+btn('排除','exclude:'+i,'','plain'):'')+btn('预览','open:'+k,'play','line')+btn('加入选片','pick:'+i,'plus','soft')+'</div>':banner(directorLine(line)?'导演说明 · 不进入口播':'待补镜头 · 暂无可靠片段，保留原句'))+'</section>'
  }).join('')
}
function disk(){
 draw(localDashboard()+block('本机服务','模型、可用空间、失败任务与重试。',btn('任务与容量','sysStatus','','line'))+
 block('视频清理','对比完全重复文件及历史版本。',btn('查看对比','go:cleanup','','line'))+
 block('浏览器记录','仅包括当前浏览器中的项目、收藏、书签、原稿和笔记。未包含视频、服务端索引及个人说明。',btn('备份记录','backup','down','line')+btn('恢复记录','restore','','line')))
}
function download(name,data,type='text/plain'){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
function exportList(ok){
 let cuts=project().filter(c=>!ok||eligible(c));if(!cuts.length)return flash('暂无符合条件的区间，请先核对项目使用依据')
 const finish=()=>{
 let grid=[['项目','文件','入点秒','出点秒','来源','网址','使用依据状态','范围与依据','视听核验'],...cuts.map(c=>[S.project,c.file,c.a,c.b,find(c.v).origin,find(c.v).url||S.links.find(l=>l.bound==c.v)?.url||'',offline(find(c.v))?'离线':rights(find(c.v)),S.rights[S.project+'|'+c.v]?.basis||'',trackMap.has(c.v)?'音频素材':ok?'原片选段已核验，成片另审':'研究候选，未经核验'])]
 download(S.project+(ok?'-可用':'-研究')+'.csv','\ufeff'+grid.map(r=>r.map(s=>'"'+String(s).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8')
 save('导出清单 '+cuts.length+' 段');flash('已导出 '+cuts.length+' 段，未标记为已用')
 }
 return ok?reviewedCuts(cuts,finish):finish()
}
const routes={}
for(const [action,ids] of Object.entries({
 'import':'A01 A04 A12','networkHelp':'B13','link':'A02 A09','captureHelp':'A03','go:web':'A05 A06 A07 A08 A10 A11 A13','extra:quality':'F03','go:disk':'B01 B02 B03 B12 F02 F04 F05 F06','go:cleanup':'B08 B09 B10',
 'go:all':'B05 B06 C03 C07 C08 C09 C10 C11 C18 C19 D10','go:organize':'B11 D02 D04','go:classify':'C16 D03','go:graph':'D07 C17','go:stack':'D01 D05 D06 D09',
 'go:basket':'B14 D08 E05 E06 E07 E12','go:script':'E01 E02 E03 E04 E11','image':'C12','cliHelp':'E10','checkProject':'E09 E13','sysStatus':'F01',
 'chooseAnalysis':'B04 B07 C01 C02 C04 C05 C06 C13 C14 C15 E08'
}))for(const id of ids.split(' '))routes[id]=action
const partial=new Set('A04 A10 A11 A12 A13 B04 B07 B01 B05 B12 B13 B14 C02 C07 C08 C09 C13 C14 C15 C17 C19 D02 D05 E03 E04 E09 E10 E12 E13 F04 F06'.split(' '))
const mode=id=>!routes[id]?'未接入':partial.has(id)?'部分支持':req.find(r=>r[0]===id)[7]==='删除'&&id!=='D07'?'替代路径':'交互入口'
function settings(){
 draw(stepTitle('功能地图','75 项 · 来源为本地需求表与入口映射，2026-12-14 核对。状态仅说明入口范围，实际验收见研发记录。',btn('研发记录','go:note','note','line'))+
 '<div class="mapfilters">'+input('rf','搜索功能或编号，例如 A01…',rdSearch,'search')+'<jx-choice aria-label="模块" id="group">'+opts(['全部模块',...new Set(req.map(x=>x[1]))],rdFilter)+'</jx-choice><jx-choice aria-label="阶段" id="phase">'+opts(['全部阶段','准备','首版','增强','条件触发','删除'],flagFilter)+'</jx-choice>'+btn('重置','resetfilter','','plain')+'</div><div id="map"></div>');map()
}
function map(){
 let rows=req.filter(r=>(!rdFilter||rdFilter===r[1])&&(!flagFilter||flagFilter===r[7])&&r.join(' ').toLowerCase().includes(rdSearch.toLowerCase()))
 $('#map').innerHTML='<p class="quiet">'+rows.length+' / 75 项　·　按可操作范围标记</p>'+rows.map(r=>'<button class="maprow" data-do="lab:'+r[0]+'"><code>'+r[0]+'</code><div><b>'+esc(r[2])+'</b><p>'+esc(r[3])+'</p></div><small>'+r[7]+'</small>'+tag(mode(r[0]),mode(r[0])==='交互入口'?'good':'')+icon('right')+'</button>').join('')
}
function lab(id){
 const r=req.find(x=>x[0]===id),act=routes[id]
 taskPage(id+' · '+r[2],tag(mode(id))+block('需求',r[3]||r[2])+block('范围',r[4]||r[7])+block('验收要求',r[5]||r[2])+
 (act?btn('打开功能',act,'right','primary'):banner('未接入此能力，当前没有可执行的操作。'))+btn('记录反馈','feedback:'+id,'note','line')+btn('下一项','lab:'+req[(req.indexOf(r)+1)%req.length][0],'right','plain'))
}
function note(){
 draw(stepTitle('研发记录','2.1 · 本机运行记录与人工验收。',btn('新增反馈','feedback:整体','plus','line')+btn('导出记录','outlog','down','primary'))+
 block('2026.12.13　D07　自动入库与视频清理','硬盘接入、新增视频和文件夹变化自动检测，按时间对比历史版本。',btn('视频清理','go:cleanup','cleanup','line')+btn('入库规则','aiRules','folder','line'))+
 block('2026.12.13　D06　内容图谱与入库规则','人物归组、场景和事件、自动目录、标签核对、代理预览和重复文件对比。',btn('打开图谱','go:graph','graph','line')+btn('入库规则','aiRules','folder','line'))+
 block('2026.12.13　D05　本机视频与知识图谱','硬盘编目、个人说明、跨目录关系与五模块实测。',btn('打开图谱','go:graph','graph','line')+btn('完成度','vxReport','list','line'))+
 block('2026.12.13　D04　音乐与音效选段','本地曲库与音效分类、波形试听、最近试听和选段加入项目。',btn('试听','go:music','music','line'))+
 block('2026.12.13　D03　目录与标签','虚拟目录、批量标签、同义词、智能筛选与时间段标注。分类建议为本地规则演示。',btn('体验整理','go:organize','folder','line'))+
 block('2026.12.13　D02　登录后后台常驻','本机登录项在所需硬盘就绪后启动演示服务。')+
 block('2026.12.13　D01　完整功能原型','已映射 75 条需求，包含 6 条替代路径。使用独立样本快照，不改变正式库。',btn('功能地图','go:settings','right','line'))+
 block('2026.12.13　产品拆解与审查','52 条推荐路径，17 条条件触发，6 条删除。首轮目标是找到并保存一段能复用的素材。')+
 '<h3>本机评审反馈</h3>'+(S.feedback.map((f,i)=>block(f.id+' · '+f.kind,f.text+' · '+f.time,btn(f.done?'重新打开':'标记已处理','resolve:'+i,'','line'))).join('')||blank('在这里或功能地图里记录反馈，导出 Markdown 后可留档。'))+
 '<h3>正式验收计划</h3><p class="quiet">以下为人工评审标记，默认待验收。</p>'+tests.map(t=>block(t[0]+'　'+t[2],t[3]+'　预期 '+t[4],btn(S.review[t[0]]||'待验收','review:'+t[0],'','line'))).join('')+
 '<h3>最近操作</h3>'+S.log.slice(0,12).map(l=>block(l[0],l[1])).join(''))
}
function linkForm(i=-1){
 let l=S.links[i]||{}
 taskPage(i<0?'收藏网络链接':'编辑网络来源',field('网页地址'+(i<0?'，每行一条':''),'<textarea id="urls" placeholder="https://…">'+esc(l.url)+'</textarea>')+
 field('标题',input('lt','默认使用站点名称',l.title))+field('作者',input('la','可留空',l.author))+field('时间点或采集备注',input('lm','例如 00:56 的街访镜头',l.memo))+
 orgLinkFields(i)+banner('保存书签，不请求网页或下载视频。同一原始链接会保留不同时间备注。')+btn('保存链接','savelink:'+i,'check','primary'))
}
function rightsForm(a){
 chosen=a;const old=S.rights[S.project+'|'+a.v]||{}
 taskPage('核对来源与使用范围',block(S.project,a.file)+field('当前项目使用状态','<jx-choice id="rr">'+opts(['待核实','仅参考','已确认可用','受限'],old.status)+'</jx-choice>')+field('适用平台、授权凭据或确认备注','<textarea id="basis">'+esc(old.basis)+'</textarea>')+field('有效期至，可留空',input('until','YYYY-MM-DD',old.until))+banner('这里只记录你的判断，切换项目后需独立确认。')+btn('保存','saveright','','primary'))
}
async function similar(id,file){
 if(!live&&!id)return flash('以图搜视频需要启动本机服务')
 go('all');sort='推荐顺序';searchInput=query='相似画面';notice='正在检索…';library();const seq=++pending
 try{
 if(!live)throw Error()
 const res=await fetch('/similar?id='+id,file?{method:'POST',body:file}:{})
 if(!res.ok)throw Error()
 const r=await res.json();if(seq!==pending)return
 hits=r.items.filter(x=>videoMap.has(x.vid)).map(x=>frame(find(x.vid),x.id,x.t,{title:find(x.vid).file,why:'以图搜镜头 · 本地模型'}));notice='已在已分析的本地画面内检索，参考图不保存。'
 }catch{if(seq!==pending)return;hits=[];notice='检索未完成，请确认原片在线、模型已加载，参考图不超过 8 MB。'}
 library()
}
const trail=[]
let cursor=0,restoring=false
function rememberView(){
 const video=$('#stage video:not([hidden])')
 return {ux:captureUX(),rdSearch,rdFilter,flagFilter,aiDup,aiDupQ,aiDupPage,outputFilter,outputSearch,webSource,outputSort,resourceSort,orgSort,linkSort,resourceQuery,resourceType,resourceLimit,oxScope,oq,orgLimit,musicQuery,musicDir,musicType,musicFmt,songLength,songFilter,songOrder,tab,layout,hits,query,scope,orient,duration,permit,page,sel,view,range:[...range],proxy,notice,moreFilters,sort,assetDir,
  aiFolder,aiFilter,aiKind,aiQuery,aiPage,localDrive,orgFilter:{...orgFilter},vxPick,vxMode,vxSearch,vxFilter,vxLocal,vxOffset,vxSimilar,
  dirs:[...dirOpen],y:scrollY,left:$('#links .navs')?.scrollTop,rail:$('#vxRail')?.scrollTop,
  play:video?video.currentTime+Number(video.dataset.offset||0):null,clean:tab==='cleanup'?cleanReview.capture():null}
}
function checkpoint(){
 if(restoring)return
 trail[cursor]=rememberView();saveEntry(trail[cursor])
 trail.length=++cursor
 routeKey=crypto.randomUUID();history.pushState({jx:cursor,ux:routeKey},'')
 if(!$('.jxBack'))$('#head h1')?.insertAdjacentHTML('beforebegin',btn('返回','jxBack','','line jxBack'))
}
function previous(){
 if(cursor)return history.back()
 if(sel){sel=null;render()}
}
function restoreView(s){
 if(confirmFinish)confirmFinish(false)
 $('#jxChoicePage .jxChoiceBack')?.click()
 restoring=true
 try{
  graphObserver?.disconnect();pending++;vxRequest++;close()

  ;({rdSearch,rdFilter,flagFilter,aiDup,aiDupQ,aiDupPage,outputFilter,outputSearch,webSource,outputSort,resourceSort,orgSort,linkSort,resourceQuery,resourceType,resourceLimit,oxScope,oq,orgLimit,musicQuery,musicDir,musicType,musicFmt,songLength,songFilter,songOrder,tab,layout,hits,query,scope,orient,duration,permit,page,sel,view,proxy,notice,moreFilters,sort,assetDir,
   aiFolder,aiFilter,aiKind,aiQuery,aiPage,localDrive,vxPick,vxMode,vxSearch,vxFilter,vxLocal,vxOffset,vxSimilar}=s)
  restoreUX(s);range=[...s.range];orgFilter={...s.orgFilter}
  hits=hits.filter(a=>find(a.v));if(sel&&(!find(sel.v)||resourceMap.has(sel.v)))sel=null
  dirOpen.clear();s.dirs.forEach(k=>dirOpen.add(k))
  if(s.clean)cleanReview.restore(s.clean)
  render()
  if(sel&&s.play!=null)startVideo(false,false,s.play)
  if($('#vxRail'))$('#vxRail').scrollTop=s.rail||0
  $('#links .navs').scrollTop=s.left||0
  scrollTo(0,s.y)
 }finally{restoring=false}
}
// Public hash contains only the module. Keep paths, search text and frame IDs local.
let routing=false,routeKey='',skipHash=''
function updateAddress(){
 if(!routing)return
 const hash='#'+tab
 if(location.hash!==hash||!history.state?.ux)
  history.replaceState({jx:cursor,ux:routeKey},'',hash)
}
function saveEntry(view){
 if(!routing||!routeKey)return
 try{
  const compactHit=a=>a&&!a.local?{v:a.v,id:a.id,t:a.t,title:a.title,why:a.why,editUid:a.editUid,markEnd:a.markEnd,evidenceTime:a.evidenceTime,confirmedTerms:a.confirmedTerms}:null
  const state={...view,sel:compactHit(view.sel),hits:view.hits.map(compactHit).filter(Boolean),vxSimilar:null}
  sessionStorage.setItem('jx-view-'+routeKey,JSON.stringify(state))
 }catch{}
}
function readEntry(key){
 if(!key)return null
 try{
  const v=JSON.parse(sessionStorage.getItem('jx-view-'+key))
  if(!v||!Object.hasOwn(views,v.tab))return null
  const revive=h=>h&&videoMap.has(h.v)?{...find(h.v),...h}:null
  v.hits=v.hits.map(revive).filter(Boolean);v.sel=revive(v.sel)
  return {rdSearch:'',rdFilter:'',flagFilter:'',...v}
 }catch{return null}
}
function applyEntry(s){
 restoreView(s)
 if(s.tab==='graph'&&s.vxPick)$('#vxRail button')?.focus({preventScroll:true})
 if(s.query&&s.notice?.startsWith('正在本地分析')&&!s.sel)lookup(s.query)
}
window.addEventListener('pagehide',()=>saveEntry(rememberView()))
history.scrollRestoration='manual'
addEventListener('popstate',e=>{
 const n=e.state?.jx
 if(!Number.isInteger(n)||!e.state?.ux)return
 const prev=rememberView()
 trail[cursor]=prev;saveEntry(prev)
 const entry=trail[n]||readEntry(e.state.ux)
 cursor=n;routeKey=e.state.ux
 skipHash=location.hash
 if(entry)applyEntry(entry)
 else route()
})
function startRoute(){
 const old=history.state
 const view=readEntry(old?.ux)
 routing=true
 routeKey=old?.ux||crypto.randomUUID()
 cursor=old?.jx||0
 history.replaceState({jx:cursor,ux:routeKey},'')
 if(view&&location.hash==='#'+view.tab)applyEntry(view)
 else route()
 updateAddress()
}
addEventListener('hashchange',()=>{
 if(skipHash===location.hash){skipHash='';return}
 skipHash='';routeKey=crypto.randomUUID();cursor=0;trail.length=0
 history.replaceState({jx:cursor,ux:routeKey},'')
 route();updateAddress()
})
function locateButtons(a){
 if(!live||!a||a.local||!videoMap.has(a.v))return ''
 return '<div class="jxLocate">'+offButton(a.v)+btn('定位素材目录','jxFolder:'+a.v,'folder','text')+btn('在文件管理器中显示','jxReveal:'+a.v,'','text')+(a.v>100000?btn('移入应用与工程资源','resourceSet:'+a.v,'','text'):'')+'</div>'
}
async function locateSource(cmd,v){
 const a=find(v)
 if(!a)return flash('这条素材已不在库中')
 if(cmd==='jxReveal'){
  try{await postLocal('/reveal',{v});flash('已在文件管理器中显示原片')}catch(e){flash(e.data?.error||'无法打开文件管理器，请检查原盘')}
  return
 }
 const abs=parentOf(a),parts=abs.split('/').filter(Boolean)
 const folder='/'+[a.drive,...(abs.startsWith('/Volumes/')?parts.slice(2):parts[0]===a.drive?parts.slice(1):parts)].join('/')
 const node=dirLookup.get(folder)
 if(!node?.ids.has(v))return flash('未找到原始目录')
 checkpoint()
 go('all');aiFolder=folder
 for(let p=node.parent;p?.path;p=p.parent)dirOpen.add(p.path)
 const list=homeItems(),index=list.findIndex(x=>x.v===v)
 page=Math.max(18,index+1);render()
 const tile=$('.shot[data-do="open:'+key(a)+'"]')?.closest('.tile')
 if(tile){tile.classList.add('jxLocated');tile.scrollIntoView({block:'center'})}
 $('#aiTree .on')?.scrollIntoView({block:'nearest'})
}

async function handle(action){
 const op=action.split(':')[0]
 if(op.startsWith('ux'))return uxAction(action)
 if(['workOpen','workPick','workSave'].includes(op))return audioWork(op,+action.split(':')[1])
 if(op==='downloadsMusic'){songClear();removedView=batchSongs=false;chosenSongs.clear();musicType='网络收集音频';return go('music')}
 if(op.startsWith('textShelf'))return textPicker(op,+action.split(':')[1])
 if(/^off[A-Z]/.test(op))return videoActionOff(op,+action.split(':')[1])
 if(op.startsWith('rule')){

  const path=decodeURIComponent(action.split(':')[1]||'')
  if(op==='ruleList')return ruleList()
  if(op==='ruleExclude'||op==='ruleRestore')return ruleConfirm(path,op==='ruleRestore')
  if(op==='ruleYesRestore'||op==='ruleYesExclude')return ruleChange(path,op==='ruleYesExclude')
 }
 if(op==='extra')return extraTools(...action.split(':').slice(1))
 if(op==='teach')return teachAction(action.split(':')[1])
 if(op==='jxBack')return previous()
 if(['cleanMode','cleanGroup','aiDup','aiDP','vxMode'].includes(op))checkpoint()
 if(op==='jxReveal'||op==='jxFolder')return locateSource(op,+action.split(':')[1])
 if(['go','dir','open','origin','recut','sim','vxOpen','vxFocus','vxGlobal','vxSimilar','vxDrive','aiShow','aiMap','aiSeek','aiClear','again','clear','unfilter','relax','suggest','demoquery','saved'].includes(op))checkpoint()
 if(op==='aiDir'||op==='aiBrowse')checkpoint()

 if(action.startsWith('clean'))return cleanAction(action)
 if(action.startsWith('ai'))return aiAction(action)
 if(action.startsWith('vx'))return videoAction(action)
 if(action.startsWith('ox'))return orgAction(action)
 let [cmd,x]=action.split(':'),i=Number(x),c=project()[i],a=sel
 if(dialog.open&&!['close','feedback','lab'].includes(cmd))dialog.close()
 switch(cmd){
 case 'outPreview':return outPreview(i)
 case 'outSubView':{
  const {rows,pairs}=outCatalog(),s=rows[i]
  return outPreview(pairs.get(s).v,s)
 }
 case 'outMatch':return outBind(0,i)
 case 'outBind':return outBind(i)
 case 'outSave':case 'outAuto':return outSave(cmd==='outAuto')
 case 'outputRead':{
  const r=inventory.outputShelf[i]
  if(r.kind==='文案')return showWorkDoc(r)
  return taskPage(r.kind==='字幕'?outSubName(r,inventory.outputShelf):r.title||r.path.split('/').pop(),'<p>'+esc(r.path)+'</p><div style="white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8;user-select:text">'+esc(r.body)+'</div>',true)
 }
 case 'resourceMore':resourceLimit+=40;return resourceRows()
 case 'resourcePlay':{
  const item=resourceMap.get(i)
  if(item&&!item.lockedPath)taskPage(item.file,'<video controls autoplay playsinline style="width:100%;max-height:60vh" src="/media?id='+i+'&proxy=1"></video><p style="overflow-wrap:anywhere">'+esc(item.path)+'</p>',true)
  return
 }
 case 'resourceSet':return resourceSet(i)
 case 'undoResource':return resourceSet(i,true)
 case 'dismissResource':return $('#resourceNotice')?.remove()
 case 'destination':checkpoint();if(resourceMap.has(i)){const item=resourceMap.get(i);resourceType='';resourceLimit=40;resourceQuery=parentOf(item)+'/'+item.file;return go('resources')}return openAsset(find(i))
 case 'issues':return showIssues()
 case 'go':return go(x)

 case 'layout':layout=x;return library()
 case 'filter':return filtersPage()
 case 'unfilter':close();assetDir='';mediaKind='all';listMode='时间';page=18;aiFilter=aiFolder='';localDrive='';orgResetFilters();scope='全部来源';orient='全部画幅';duration='全部时长';permit='全部状态';nav();return library()
 case 'clear':return lookup('')
 case 'loosen':{const term=clausesFor(query)[i];if(!term)return;checkpoint();return lookup(query.replaceAll(term.word,'').trim())}
 case 'relax':return lookup(query.replace(/晚上|夜晚/g,''))
 case 'more':page+=18;return library()
 case 'keep':S.queries.push({mediaKind,listMode,aiFolder,aiFilter,drive:localDrive,org:{...orgFilter},q:query,scope,orient,duration,permit});save('保存搜索 '+query);flash('已存入专题与笔记');return
 case 'saved':return go('stack')
 case 'again':{let s=S.queries[i];go('all');mediaKind=s.mediaKind||'all';listMode=s.listMode||'时间';aiFolder=s.aiFolder||'';aiFilter=s.aiFilter||'';localDrive=s.drive||'';orgFilter={...s.org};scope=s.scope;duration=s.duration;orient=s.orient;permit=s.permit;moreFilters=true;return lookup(s.q)}
 case 'unquery':S.queries.splice(i,1);save();return stack()
 case 'open':return openAsset(hits.find(h=>key(h)===x)||getByKey(x))
 case 'origin':openAsset(find(i));view='来源';return inspect()
 case 'back':return sel?leaveInspector():previous()
 case 'star':{let item=getByKey(x);if(!item||item.local&&!(llDemo&&item.example))return flash('临时预览仅供本次查看')
 if(S.stars[x])delete S.stars[x];else S.stars[x]=true;save('切换收藏 '+stamp(item));nav()
 if(tab==='star'&&!S.stars[x]){sel=null;library()}else $$('[data-do="star:'+x+'"]').forEach(b=>{b.classList.toggle('gold',!!S.stars[x]);b.title=S.stars[x]?'取消收藏':'收藏此帧';b.setAttribute('aria-label',b.title)})
 return flash(S.stars[x]?'已收藏 '+tm(item.t):'已取消收藏')}
 case 'detail':view=x;$$('.tabs button').forEach(b=>b.classList.toggle('on',b.textContent===x));return detail()
 case 'play':return startVideo()
 case 'proxy':{const current=$('#stage video:not([hidden])');const keep=range[0]
 if(current)range[0]=current.currentTime+Number(current.dataset.offset||0)
 proxy=!proxy;flash(proxy?'相机代理':'原片');startVideo();range[0]=keep;return}
 case 'jump':{let f=a.frames.find(z=>z[0]===i);sel={...getByKey(a.v+'-'+i),editUid:a.editUid};range=[f[1],Math.min(a.dur,f[1]+4)];inspect();if(live&&!offline(a))startVideo();return}
 case 'in':case 'out':{let v=$('#stage video:not([hidden]), #stage audio');$(cmd==='in'?'#tin':'#tout').value=(v?v.currentTime+Number(v.dataset.offset||0):a.t).toFixed(2);return drawRange()}
 case 'loop':loop=!loop;$('[data-do="loop"]').classList.toggle('soft',loop);if(loop)startVideo();return
 case 'saveCut':return saveEditedCut(a.editUid,a,...range)
 case 'trimNudge':return nudgeTrim(i,Number(action.split(':')[2]))
 case 'addcut':return addCut(a,...range)
 case 'urlcopy':case 'copy':{const text=cmd==='copy'?(a.path||a.drive+' / '+a.dir)+' / '+a.file+'  '+range.join(' – ')+' 秒':a.url;return navigator.clipboard.writeText(text).then(()=>flash('已复制定位信息')).catch(()=>taskPage('定位信息',esc(text)))}
 case 'right':return rightsForm(a)
 case 'cright':return rightsForm(find(c.v))
 case 'saveright':{
 const status=$('#rr').value,basis=$('#basis').value.trim(),until=$('#until').value
 if(until&&(!/^\d{4}-\d{2}-\d{2}$/.test(until)||!Number.isFinite(Date.parse(until))||new Date(until).toISOString().slice(0,10)!==until)){showTask();return flash('请填写有效日期，格式为 YYYY-MM-DD')}
 if(status==='已确认可用'&&!basis){showTask();return flash('请补充确认依据')}
 S.rights[S.project+'|'+chosen.v]={status,basis,until};audioCache=null;save('更新使用范围 '+chosen.file);close();return render()}
 case 'memo':{const text=$('#memo').value.trim();if(!text)return flash('请输入备注');S.notes.unshift({key:key(a),t:a.t,v:a.v,text});save('保存笔记');saveMemoDraft('');nav();return detail()}
 case 'undonote':S.notes.splice(i,1);save();nav();return stack()
 case 'label':return taskPage('更正素材标签',block(a.title,'补充词可在搜索框查询，留空撤销。')+field('人工标签',input('lbl','例如 贵阳 小吃',S.labels[a.v]))+btn('保存','savelabel','','primary'))
 case 'savelabel':S.labels[a.v]=$('#lbl').value.trim();save('更新标签');close();return detail()
 case 'image':return $('#image').click()
 case 'sim':return similar(i)
 case 'filters':go('all');return filtersPage()
 case 'writenote':return go('all')
 case 'demoquery':go('all');return lookup('晚上在贵阳街头吃东西的画面')
 case 'project':return taskPage('新建选片项目',field('项目名称',input('pn','例如 贵阳街头'))+btn('建立项目','makeproject','','primary'))
 case 'makeproject':{let name=$('#pn').value.trim().slice(0,30);if(!name||S.projects.includes(name)){showTask();return flash('请填写不同的项目名')}S.projects.push(name);switchProject(name);save('建立项目 '+name);close();return render()}
 case 'recut':{
  if(!c)return
  if(c.uid==null)c.uid=Date.now()+Math.random()
  if(trackMap.has(c.v))return musicOpen(c.v,c.a,c.b,c.uid)
  const item=getByKey(c.key)
  if(!item)return flash('此记录需重新关联本地文件')
  return openAsset({...item,editUid:c.uid},c.a,c.b)
 }
 case 'uncut':return removeCut(c)
 case 'undoCut':return undoCut()
 case 'up':{let ix=S.cuts.indexOf(c),iy=S.cuts.indexOf(project()[i-1]);[S.cuts[ix],S.cuts[iy]]=[S.cuts[iy],S.cuts[ix]];save();return basket()}
 case 'used':if(!eligible(c))return flash('请先核对依据与在线状态');return reviewedCuts([c],()=>{if(!S.used.some(u=>u.uid===c.uid))S.used.push({...c});audioCache=null;save('确认已用 '+c.title);flash('已写入专题使用记录')})
 case 'export':return exportList(x==='ok')
 case 'archive':if(!project().length)return flash('请先选片');S.archives.push({time:new Date().toLocaleString('zh-CN'),project:S.project,items:project().map(c=>({...c}))});save('保存版本');return basket()
 case 'archiveview':return taskPage('选片版本',S.archives.filter(a=>a.project===S.project)[i].items.map(j=>block(j.title,j.file+' · '+editTime(j.a)+' — '+editTime(j.b))).join(''))
 case 'import':return taskPage('添加素材',(live?block('自动入库','接入本地硬盘或加入视频后，自动更新目录、AI 标签和图谱。',btn('入库规则与同步','aiRules','folder','primary')):'')+block('临时预览','视频、图片和音频在当前浏览器会话内读取。',btn('选择文件','file','plus','line'))+block('添加目录','核对目录下视频数量及读取权限。',btn('预检','extra:preflight','folder','line'))+block('网络来源','保存网址并绑定库内视频。',btn('存链接','link','link','line')))
 case 'file':return $('#files').click()
 case 'link':return linkForm()
 case 'editlink':return linkForm(i)
 case 'savelink':{
 let urls=$('#urls').value.trim().split(/\n/).map(t=>t.trim())
 if(!urls.every(u=>{try{return /^https?:$/.test(new URL(u).protocol)}catch{return false}})){showTask();return flash('请每行填写一个完整的 HTTP 或 HTTPS 网址')}
 for(const url of urls){
 let info={url,title:$('#lt').value.trim()||new URL(url).hostname,author:$('#la').value,memo:$('#lm').value}
 if(i>=0){S.links[i]={...S.links[i],...info};orgLinkSave(S.links[i]);break}
 let old=S.links.find(l=>l.url===url)
 if(old)old.shelved=false
 if(old)old.memo=[old.memo,info.memo].filter(Boolean).join(' / ');else S.links.unshift(info)
 orgLinkSave(old||info)
 }
 save('保存网络来源');return go('web')}
 case 'bind':return bindPicker(i)
 case 'savebind':S.links[i].bound=Number($('#bv').value);save('更新关联');close();return web()
 case 'editDraft':return $('#draft')?.focus()
 case 'example':return fillExample()
 case 'match':return matchDraft()
 case 'priorDraft':return taskPage('上版建议 · 仅供回看',banner('第 '+(S.draftRevision||1)+' 版。当前输入的文稿不受影响。')+S.draft.split('\n').map((line,i)=>{
  if(!line.trim())return ''
  const k=suggestedKey(i),item=k&&getByKey(k)
  return block(line,item?cardTitle(item)+' · '+editTime(item.t)+(S.locked[i]?' · 已锁定':''):directorLine(line)?'导演说明':'没有可用建议',item?media(item.id,'previousFrame'):'')
 }).join(''),true)
 case 'lock':case 'next':case 'pick':case 'exclude':{
 if(tab!=='script'||draftChanged()||$('[data-do="match"]')?.ariaBusy==='true')return flash('请先匹配当前原稿和筛选条件')
 let l=draftRows[i],k=suggestedKey(i)
 if(!k&&cmd==='lock'&&S.locked[i]){delete S.locked[i];save('解除不可用镜头的锁定');return script()}
 if(!k)return flash('镜头已不可用，请重新匹配')
 if(cmd==='lock'){if(S.locked[i])delete S.locked[i];else S.locked[i]=k}
 if(cmd==='next'){if(l.length<2)return flash('没有更多候选');S.picks[i]=l[(l.indexOf(k)+1)%l.length]}
 if(cmd==='exclude'){(S.avoid[i]??=[]).push(k)}
 if(cmd==='pick'){let item=getByKey(k);addCut(item,item.t,Math.min(item.t+2,item.dur))}
 save();return script()}
 case 'lab':return lab(x)
 case 'runTool':return runTool(x)
 case 'cueAt':return openAsset(textHit({v:a.v,t:i,kind:'定位',body:tm(i)}),i,Math.min(i+4,a.dur),true)
 case 'checkProject':recommend();return checkProject()
 case 'networkHelp':return taskPage('共享素材',block('只读挂载','在文件管理器中挂载网络卷，在服务目录 nas.json 写入卷路径数组并保持挂载。例如 [“/Volumes/Studio”]，请用英文双引号。本地保存说明，暂不支持多机合并。'))
 case 'handoff':return handoff()
 case 'sysStatus':return systemStatus()
 case 'retryJobs':return opRequest('retry').then(s=>flash('已重新排队 '+s.count+' 条')).catch(()=>flash('重试失败，请检查服务'))
 case 'chooseAnalysis':if(a){close();return handle('detail:分析')}go('all');return flash('选择视频，再打开「分析」')
 case 'linksOut':return download('镜寻-书签.json',JSON.stringify(S.links.filter(inLibrary),null,2),'application/json')
 case 'cliHelp':return taskPage('本地命令行检索',block('只读搜索','在工程目录用 python3.12 jx.py "关键词" 查询，返回 JSON 视频编号、时间点和文字证据。'))
 case 'captureHelp':return taskPage('浏览器收藏',block('Chrome 或 Edge','在扩展管理页开启开发者模式，加载安装包内的 extension 目录。点击扩展图标后在工作台核对并保存。'))
 case 'feedback':return taskPage('评审反馈 · '+x,field('类型','<jx-choice id="kind">'+opts(['改进建议','交互问题','数据问题','范围调整'])+'</jx-choice>')+field('具体内容','<textarea id="fb" placeholder="记录看到的现象、期望和复现步骤"></textarea>')+btn('写入研发记录','writefb:'+x,'note','primary'))
 case 'writefb':{let text=$('#fb').value.trim();if(!text){showTask();return flash('请输入反馈内容')}S.feedback.unshift({kind:$('#kind').value,text,id:x,time:new Date().toLocaleString('zh-CN')});save('评审反馈 '+x);return go('note')}
 case 'resolve':S.feedback[i].done=!S.feedback[i].done;save('反馈状态变更');return note()
 case 'review':return taskPage('登记人工评审 · '+x,banner('这里只登记评审者判断。正式验收需附实测证据。')+['待验收','需修复','已复核'].map(s=>btn(s,'teststatus:'+x+'|'+s,'','line')).join(' '))
 case 'teststatus':{let [id,s]=x.split('|');S.review[id]=s;save(id+' '+s);close();return note()}
 case 'resetfilter':rdSearch=flagFilter=rdFilter='';return settings()
 case 'backup':return download('镜寻-本机记录.json',JSON.stringify(S,null,2),'application/json')
 case 'restore':return restoreRecords()
 case 'outlog':return download('镜寻-评审记录.md',['# 刘量 · AI 视频素材管理工作台 2.1 评审记录','## 评审反馈',...S.feedback.map(f=>'- '+[f.time,f.id,f.kind,f.text,f.done?'已处理':'待处理'].join('　')),'## 验收计划',...tests.map(t=>'- '+t[0]+' '+t[2]+'　'+(S.review[t[0]]||'待验收')),'## 本机操作',...S.log.map(l=>'- '+l.join('　'))].join('\n'))
 case 'notesout':return download('镜寻-片段笔记.md',S.notes.filter(inLibrary).map(m=>'- '+stamp(getByKey(m.key))+'　'+m.text).join('\n'))
 case 'close':return endTask()
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-do]');if(!b)return
 const act=b.dataset.do
 if(act.startsWith('suggest:')){checkpoint();return lookup(b.textContent)}
 handle(act)
})
document.addEventListener('input',e=>{
 if(['tin','tout'].includes(e.target.id))drawRange()
 if(e.target.id==='rf'){rdSearch=e.target.value;map()}
})
document.addEventListener('change',e=>{
 let t=e.target,v=t.value
 if(t.id==='origin')scope=v
 if(t.id==='orient')orient=v
 if(t.id==='duration')duration=v
 if(t.id==='permit')permit=v
 if(t.id==='sort'){sort=S.sort=v;save()}
 if(['origin','orient','duration','permit','sort'].includes(t.id))library()
 if(t.id==='project'){switchProject(v);save();render()}
 if(t.id==='group'){rdFilter=t.selectedIndex?v:'';map()}
 if(t.id==='phase'){flagFilter=t.selectedIndex?v:'';map()}
})
$('#image').onchange=e=>{let f=e.target.files[0];if(f)similar(0,f);e.target.value=''}
$('#files').onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value='';if(!files.length)return
 for(const f of files.slice(0,12)){
 let v=10000+temp.length,url=URL.createObjectURL(f),still=f.type.startsWith('image/'),audio=f.type.startsWith('audio/'),tag=document.createElement(still?'img':audio?'audio':'video')
 try{await new Promise((res,rej)=>{tag.onerror=rej;tag.onload=res;tag.onloadeddata=res;tag.src=url;setTimeout(rej,9000)})}catch{URL.revokeObjectURL(url);continue}
 if(still)images[v]=url
 else if(!audio){const cv=document.createElement('canvas');cv.width=360;cv.height=Math.max(1,Math.round(360*tag.videoHeight/tag.videoWidth));cv.getContext('2d').drawImage(tag,0,0,cv.width,cv.height);images[v]=cv.toDataURL()}
 temp.unshift({v,id:v,t:0,frames:[[v,0]],w:tag.videoWidth||tag.width||1,h:tag.videoHeight||tag.height||1,file:f.name,title:f.name,dur:tag.duration||0,local:url,origin:'未知',dir:'临时预览',drive:'本地',audio,still})
 }
 go('all');if(!llDemo)flash('临时文件仅用于预览，刷新后释放')
}
document.addEventListener('keydown',uxHotkeys)
document.addEventListener('input',e=>{
 if(e.target.id==='teachName')for(const node of $$('#teachNames button'))node.hidden=!node.dataset.teachName.includes(e.target.value.trim())
})
/*ORGANIZE*/
render()
if(live&&!['cleanup','duplicates'].includes(location.hash.slice(1)))syncComparisonTotal(inventory.scan?.reviewed)
function route(){
 const name=location.hash.slice(1)
 if(name==='downloads'){webSource='downloads';outputFilter='视频';outputSearch='';return go('web')}
 if(name.startsWith('capture?')){
  const q=new URLSearchParams(name.slice(8))
  history.replaceState({jx:cursor},'',location.pathname)
  if(/^https?:\/\//.test(q.get('url')||'')){go('web');linkForm();$('#urls').value=q.get('url');$('#lt').value=q.get('title')||''}
  return
 }
 if(name&&Object.hasOwn(views,name))go(name)
 else if(req.some(r=>r[0]===name)){go('settings');lab(name)}
 else if(/^\d+-\d+$/.test(name))openAsset(getByKey(name))
}
startRoute()
setupSpaces()
