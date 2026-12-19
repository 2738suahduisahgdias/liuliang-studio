// D06 · model evidence, corrections, virtual views and original-location tree
let AI=inventory.ai||{tags:{},names:{},seen:{},totals:[0,0,0],near:{},proxies:[]}
const aiKinds=['人物','地点','事件','画面']
const aiModes=['内容','人物','地点','事件']
const useContent=()=>aiModes.includes(vxMode)
const aiColors=['#62daca','#6eb6ff','#ffbb76','#c2a2ff','#96a3b9']
const topics={
 '街头与出行':'城市街道 夜市摊位 商场 商铺 机场 火车站 车厢 车内 公路 隧道 行人逛街 商场购物 驾车行驶 航空旅行 城市夜景',
 '餐饮美食':'餐厅 厨房 吃饭用餐 做饭炒菜 食物特写 饮料 茶具',
 '建筑与展览':'展厅 博物馆 古建筑 寺庙 高楼',
 '人物与访谈':'街头采访 人物说话 人物特写 直播间 集体合影 人群 演播室',
 '活动现场':'会议室 会议讨论 讲台演讲 舞台 舞台表演 唱歌跳舞 观众鼓掌 运动场 体育运动',
 '自然风光':'公园 山林 河流 湖泊 海滩 田野 日落 蓝天白云 雪景 航拍全景 自然风景 花草 宠物',
 '工厂与产品':'工厂 机器生产 产品展示 手工制作 产品包装 生产设备',
 '屏幕与演示':'电脑操作 手机屏幕 网页界面 软件操作界面 文档表格 演示文稿',
 '字幕与图形':'字幕标题 图案背景 卡通动画 文字招牌',
 '空白与黑场':'空白画面 黑屏',
 '室内环境':'住宅室内 办公室 医院 教室'
}
const topicNames=Object.fromEntries(Object.entries(topics).flatMap(([k,s])=>s.split(' ').map(n=>[n,k])))
let aiFilter='',aiFolder='',aiKind='全部',aiQuery='',aiPage=0,aiAudit=null,aiDup='groups',aiDupQ='',aiDupPage=0
let aiIndex,aiBins,aiProxy,aiInverse,dirRoot,dirLookup,aiFocusTag=''
const aiTags=a=>aiIndex.get(a?.v)||[]
const aiTitle=t=>t[0]==='人物'&&AI.names[t[1]]||t[1]
const aiKey=t=>t[0]+' · '+aiTitle(t)
const aiLabel=a=>aiTags(a).map(aiTitle)
const aiPending=a=>AI.seen[a.v]?'待核对':'待识别'
const aiPrimary=a=>aiTags(a).find(t=>t[0]!=='人物')||aiTags(a)[0]
const aiTopic=a=>{let t=aiPrimary(a);return t?topicNames[t[1]]||'人物与访谈':aiPending(a)}
function aiUpdate(data){
 AI=data;aiBins=new Map();aiIndex=new Map();aiProxy=new Set(AI.proxies.map(Number));aiInverse=new Map()
 for(const [id,rows] of Object.entries(AI.tags)){
  const v=+id,ts=rows.filter(t=>t[4]!=='no').sort((a,b)=>Number(b[4]==='yes')-Number(a[4]==='yes'))
  aiIndex.set(v,ts)
  for(const t of ts){
   const key=aiKey(t)
   if(!aiBins.has(key))aiBins.set(key,new Map())
   aiBins.get(key).set(v,t)
  }
 }
 for(const [id,[w,f,t,s,src,st]] of Object.entries(AI.near)){
  if(!aiInverse.has(w))aiInverse.set(w,[])
  aiInverse.get(w).push([+id,src,st,s])
 }
}
aiUpdate(AI)
function aiGroup(a){
 if(vxMode==='内容')return aiTopic(a)
 const tag=aiTags(a).find(t=>t[0]===vxMode)
 return tag?aiTitle(tag):!AI.seen[a.v]?'待识别':'未检出'+vxMode
}
function aiColor(a){
 if(!useContent())return tint(a.drive)
 const t=vxMode==='内容'?aiPrimary(a):aiTags(a).find(t=>t[0]===vxMode)
 return aiColors[t?aiKinds.indexOf(t[0]):4]
}
const aiLegend=()=>useContent()?[...aiKinds,'待识别或未命中'].map((d,i)=>'<span><i style="background:'+aiColors[i]+'"></i>'+d+'</span>').join(''):drives.map(d=>'<span><i style="background:'+tint(d)+'"></i>'+esc(d)+'</span>').join('')
function aiRelations(item,map,nodes){
 const v=item.id
 for(const [u,f,t] of [AI.near[v],...aiInverse.get(v)||[]].filter(Boolean)){
  if(nodes.has(u)&&!map.has(u))map.set(u,'相似镜头 · '+tm(t))
 }
 const keys=aiTags(item.a).map(aiKey).sort((a,b)=>aiBins.get(a).size-aiBins.get(b).size)
 const related=new Map()
 for(const k of keys)for(const [u,tag] of aiBins.get(k)){
  if(!nodes.has(u)||u===v||map.has(u))continue
  if(!related.has(u))related.set(u,[])
  related.get(u).push([k,tag[2]])
 }
 for(const [u,ls] of [...related].sort((a,b)=>b[1].length-a[1].length))map.set(u,ls.map(x=>x[0]).join(' / ')+' · '+tm(ls[0][1]))
}
function aiTarget(v){
 const a=find(v)
 if(!a)return
 if(vxSimilar)return vxSimilar.matches.get(v)
 if(!useContent()||v===vxLocal)return
 const near=AI.near[vxLocal]
 if(near?.[0]===v)return {id:near[1],t:near[2]}
 const back=AI.near[v]
 if(back?.[0]===vxLocal)return {id:back[4],t:back[5]}
 let ts=aiTags(a)
 if(vxLocal&&vxGraph?.nodes.has(v)){
  const reason=vxGraph.neighbors(vxLocal).get(v)||''
  const match=ts.find(x=>reason.startsWith(aiKey(x)+' · ')||reason.startsWith(aiKey(x)+' / '))
  if(match)return {t:match[2],id:match[3]}
 }
 let tag=ts.find(x=>vxSearch&&aiKey(x).includes(vxSearch))||ts.find(x=>vxLocal&&aiBins.get(aiKey(x)).has(vxLocal))||ts.find(x=>x[0]===vxMode)
 if(tag)return {id:tag[3],t:tag[2]}
}
function aiHits(q){
 const out=[]
 for(const [key,bin] of aiBins)if(key.toLowerCase().includes(q))for(const [v,t] of bin){
  const a=find(v);if(a)out.push(frame(a,t[3],t[2],{why:'AI 候选 · '+key+' · '+tm(t[2])}))
 }
 return out
}
function aiBits(a,small=false){
 if(a.local||!live)return ''
 let tags=aiTags(a)
 tags=distinct([aiPrimary(a),...tags])
 return '<div class="aiBits">'+tags.slice(0,small?2:5).map(t=>btn(aiTitle(t),'aiShow:'+encodeURIComponent(aiKey(t)),'','aiPill k'+aiKinds.indexOf(t[0]),aiKey(t)+' · '+tm(t[2])+' · 筛选同类')).join('')+
 (!small?btn(tags.length?'核对标签':aiPending(a),'aiManage:'+a.v,'','text'):!tags.length?'<small>'+aiPending(a)+'</small>':'')+'</div>'
}
function aiPanel(v){
 const a=find(v),rows=AI.tags[v]||[]
 popup('AI 标签 · '+a.title,banner('点击时间回看依据。人物编号为相似面孔候选，地点表示画面场景，事件表示可见活动。命名影响同组人物，确认和忽略只影响这条视频。')+
 rows.map((t,i)=>block(aiKey(t),t[4]==='no'?'已忽略':t[4]==='yes'?'已确认':'AI 候选',btn(tm(t[2]),'aiSeek:'+v+':'+i,'play','soft')+(t[0]==='人物'?btn('命名','aiName:'+v+':'+i,'','line'):'')+
 btn(t[4]==='yes'?'撤销确认':'确认','aiVote:'+v+':'+i+':'+(t[4]==='yes'?'':'yes'),'','line')+btn(t[4]==='no'?'恢复':'忽略','aiVote:'+v+':'+i+':'+(t[4]==='no'?'':'no'),'','plain'))).join('')+
 (rows.length?'':blank(AI.seen[v]?'暂时没有可靠候选，后续抽帧会继续分析。':'等待本机分析，也可以先在个人说明里补充信息。'))+btn('编辑个人说明','vxEdit:'+v,'note','line'),true)
}
function aiControl(){
 if(!live||tab!=='all')return ''
 const text=aiFolder?dirLookup.get(aiFolder)?.label:aiFilter
 return btn(text||'AI 分类','go:classify','organize',text?'soft':'line')+(text?btn('清除','aiClear','close','plain'):'')
}
function aiResult(a){
 if(aiFolder&&!dirLookup.get(aiFolder)?.ids.has(a.v))return false
 if(!aiFilter)return true
 if(aiFilter==='待识别')return !AI.seen[a.v]
 if(aiFilter==='待核对')return !!AI.seen[a.v]&&!aiTags(a).length
 return !!aiBins.get(aiFilter)?.has(a.v)
}
function aiEvidence(a){
 const t=aiBins.get(aiFilter)?.get(a.v)
 return t?frame(a,t[3],t[2],{why:aiFilter+' · '+tm(t[2])}):a
}
function classify(){
 const seen=Object.keys(AI.seen).length
 draw(stepTitle('AI 分类',compact(aiIndex.size)+' 条有候选 · '+compact(base.length-seen)+' 条待识别 · '+compact(AI.totals[2])+' 条已检查人物',btn('刷新识别','aiRefresh','time','line')+btn('知识图谱','go:graph','graph','primary'))+
 '<div class="aiBar">'+input('aiQ','查找标签或人物名称',aiQuery,'search')+['全部',...aiKinds,'待识别','待核对'].map(s=>btn(s,['待识别','待核对'].includes(s)?'aiShow:'+s:'aiKind:'+s,'',s===aiKind?'soft':'line')).join('')+'</div><div id="aiResults"></div>'+banner('按画面自动归类，同一视频可以属于多类。进入分类并打开视频后，点「核对标签」核对候选、命名人物或跳到对应秒数。'))
 $('#aiQ').oninput=e=>{aiQuery=e.target.value;aiPage=0;aiResults()}
 aiResults()
}
function aiResults(){
 const bins=[...aiBins].filter(([k])=>(aiKind==='全部'||k.startsWith(aiKind))&&k.toLowerCase().includes(aiQuery.toLowerCase())).sort((a,b)=>b[1].size-a[1].size)
 $('#aiResults').innerHTML='<div class="aiCards">'+bins.slice(aiPage,aiPage+20).map(([k,bin])=>{
 const [v,t]=bin.entries().next().value,code=encodeURIComponent(k)
 return '<section><button class="aiPreview" data-do="aiShow:'+esc(code)+'">'+media(t[3])+'<span>'+compact(bin.size)+' 条</span></button><div>'+btn(k,'aiShow:'+code,'','text')+btn('图谱','aiMap:'+code,'graph','plain')+'</div></section>'
 }).join('')+'</div>'+(!bins.length?blank('暂无匹配的识别结果'):'')+pagesAI(aiPage,20,bins.length,'aiPage')
}
const pagesAI=(n,inc,total,act)=>'<div class="actions">'+(n?btn('上一页',act+':'+(n-inc),'','line'):'')+(n+inc<total?btn('下一页',act+':'+(n+inc),'','line'):'')+'</div>'
function buildDirs(){
 dirLookup=new Map()
 dirRoot={children:new Map(),ids:new Set()}
 for(const a of base){
  let p=dirRoot
  const abs=parentOf(a),parts=abs.split('/').filter(Boolean)
  const suffix=abs.startsWith('/Volumes/')?parts.slice(2):parts
  for(const name of [a.drive,...suffix]){
   if(!p.children.has(name)){
    const path=(p.path||'')+'/'+name
    const node={label:name,path,children:new Map(),ids:new Set(),parent:p}
    p.children.set(name,node);dirLookup.set(path,node)
   }
   p=p.children.get(name);p.ids.add(a.v)
  }
 }
}
buildDirs()
const dirOpen=new Set()
function aiTree(){
 const list=(p,depth=0)=>[...p.children.values()].sort((a,b)=>b.ids.size-a.ids.size).map(n=>{
 const code=encodeURIComponent(n.path),open=dirOpen.has(n.path)
 const arrow=n.children.size?'<button type="button" aria-expanded="'+open+'" aria-label="'+(open?'收起':'展开')+esc(n.label)+'" data-do="aiExpand:'+code+'" title="'+(open?'收起':'展开')+'">'+(open?'▾':'▸')+'</button>':'<i></i>'
 return '<div class="aiDir '+(n.path===aiFolder?'on':'')+'" style="padding-left:'+Math.min(depth*9,40)+'px">'+arrow+btn(n.label,'aiDir:'+code,'','',n.path)+'<small>'+compact(n.ids.size)+'</small></div>'+(open?list(n,depth+1):'')
 }).join('')
 return '<div id="aiDirectory"><div class="group">素材目录'+(dirOpen.size?btn('全部收起','aiFoldAll','','text'):'')+btn('入库规则','aiRules','','text')+'</div><div id="aiTree">'+list(dirRoot)+'</div></div>'
}
function redrawDirs(change){
 const box=$('#aiDirectory'),nav=$('#links .navs')
 if(!box)return
 const top=nav.scrollTop,action=box.contains(document.activeElement)&&document.activeElement.dataset.do
 if(change)change()
 else box.outerHTML=aiTree()
 const after=$('#links .navs')
 after.scrollTop=top
 if(action){
  const focus=$$('#aiDirectory button').find(b=>b.dataset.do===action)||$('#aiTree button')
  focus?.focus({preventScroll:true})
 }
}
function toggleDir(key){
 if(!dirLookup.get(key)?.children.size)return
 if(dirOpen.has(key))dirOpen.delete(key)
 else dirOpen.add(key)
 redrawDirs()
}
function aiRules(){
 popup('视频入库规则','<p class="autoSyncInfo alert">'+esc(ingest.message())+'</p>'+block('1　检查原文件','服务启动、接入本地硬盘或有新视频时自动检测，写入稳定后校验视频轨。排除系统缓存、隐藏文件和仅云端文件。同名相机代理随原片关联。')+
 block('2　按原路径入库','保留原片和现有说明，目录按硬盘和完整路径自动生成。不同位置的副本保留独立记录。')+
 block('3　进入内容分析','新增视频先显示为待识别，后台从封面和抽帧生成场景、活动与人物候选，自动加入分类和图谱。')+
 block('4　核对与补充','点击标签查看命中秒数、确认、忽略或命名。已有路径的文件发生变化时暂停自动替换，避免覆盖旧记录。')+
 block('5　检查重复与版本','按大小筛选，再用完整 SHA-256 核对。历史版本单独列出，不自动删除。')+
 banner('后台持续监听，定期补漏。无需打开网页或手动刷新。临时预览和纯网址不进入永久视频目录。')+'<p id="aiScan"></p>'+btn('立即补扫','aiScan','folder','line')+btn('视频清理','go:cleanup','cleanup','primary'),true)
}

const aiSize=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':(n/1e6).toFixed(2)+' MB'
async function duplicates(){
 draw(stepTitle('重复与版本','正在读取文件校验结果…'))
 try{
 aiAudit=await (await fetch('/compare')).json()
 if(tab!=='duplicates')return
 draw(stepTitle('重复与版本',compact(aiAudit.checked)+' / '+compact(aiAudit.todo)+' 个同大小文件已校验 · '+compact(aiAudit.extra)+' 份额外副本 · 合计 '+aiSize(aiAudit.bytes),btn('刷新','go:duplicates','time','line'))+
 banner('完全重复按整个文件的 SHA-256 确认。每组第一条为建议保留项，先核对工程引用和备份用途。疑似历史版本按同目录、版本后缀和相近时长筛选。这里只做核查，不删除文件。')+
 '<div class="aiBar">'+btn('完全重复 · '+compact(aiAudit.groups.length),'aiDup:groups','','line')+btn('同目录副本','aiDup:same','','line')+btn('疑似历史版本 · '+aiAudit.versions.length,'aiDup:versions','','line')+input('dupQ','搜索完整路径或文件名',aiDupQ,'search')+'</div><div id="dupRows"></div>')
 $('#dupQ').oninput=e=>{aiDupQ=e.target.value;aiDupPage=0;dupRows()};dupRows()
 }catch{if(tab==='duplicates')draw(blank('暂时无法读取本机对比结果'))}
}
function dupRows(){
 const ver=aiDup==='versions'
 $$('[data-do^="aiDup:"]').forEach(el=>el.className=el.dataset.do==='aiDup:'+aiDup?'soft':'line')
 const filtered=(ver?aiAudit.versions.map(g=>[0,g,'']):aiAudit.groups).filter(([,g])=>g.every(v=>videoMap.has(v))&&(aiDup!=='same'||g.slice(1).some(v=>parentOf(find(v))===parentOf(find(g[0]))&&!parentOf(find(v)).includes('/Library/')))&&g.some(v=>(parentOf(find(v))+'/'+find(v).file).toLowerCase().includes(aiDupQ.toLowerCase())))
 $('#dupRows').innerHTML='<p>'+filtered.length+' 组 · 按'+(ver?'组内文件总大小':'额外副本大小')+'排序</p>'+filtered.slice(aiDupPage,aiDupPage+6).map(([size,g,h])=>'<section class="aiDup"><h3>'+g.length+' 份 · '+(ver?'按修改时间从新到旧':'额外占用 '+aiSize(size)+' · SHA-256 '+h.slice(0,12)+'…')+'</h3>'+g.map((v,i)=>{
 const a=find(v),p=parentOf(a),used=S.cuts.some(c=>c.v===v)||S.links.some(l=>+l.bound===v)||S.notes.some(n=>n.v===v)||noteOf(a).rev||Object.keys(S.stars).some(k=>k.startsWith(v+'-'))
 const status=used?'已有引用或记录':p.includes('/Library/')?'应用目录，保留':ver?(i?'旧版候选，需对看':'修改时间最新'):!i?'建议保留':p===parentOf(find(g[0]))?'同目录副本':'核对备份用途'
 return '<div class="aiFile">'+media(a.id)+block(a.file,p+' · '+tm(a.dur)+' · '+a.w+'×'+a.h+' · '+aiSize(a.size)+(aiAudit.times?.[v]?' · '+new Date(aiAudit.times[v]).toLocaleString('zh-CN'):''),tag(status)+btn('查看','vxOpen:'+v,'play','text'))+'</div>'
 }).join('')+'</section>').join('')+pagesAI(aiDupPage,6,filtered.length,'aiDP')
}
async function aiAction(act){
 const [cmd,x,y,z]=act.split(':'),v=+x,t=AI.tags[v]?.[+y]
 const key=decodeURIComponent(x||'')
 switch(cmd){
 case 'aiExpand':return toggleDir(key)
 case 'aiFoldAll':
  dirOpen.clear();redrawDirs()
  $('#aiDirectory .group').scrollIntoView({block:'nearest'})
  return
 case 'aiDir':
  if(dirOpen.has(key)||aiFolder===key&&dirLookup.get(key)?.children.size)return toggleDir(key)
  if(dirLookup.get(key)?.children.size)dirOpen.add(key)
  return redrawDirs(()=>{go('all');aiFolder=key;render()})
 case 'aiShow':case 'aiClear':
  go('all')
  if(cmd==='aiShow')aiFilter=key
  return render()
 case 'aiMap':vxMode=key.split(' · ')[0];if(!aiModes.includes(vxMode))vxMode='内容';vxPick=vxOffset=vxLocal=0;vxSimilar=null;vxSearch=key;vxFilter='';return go('graph')
 case 'aiKind':aiKind=x;aiPage=0;return classify()
 case 'aiPage':aiPage=v;aiResults();return scrollTo(0,0)
 case 'aiDup':aiDup=x;aiDupPage=0;return dupRows()
 case 'aiDP':aiDupPage=v;dupRows();return scrollTo(0,0)
 case 'aiRules':return aiRules()

 case 'aiManage':return aiPanel(v)
 case 'aiName':return popup('命名 '+t[1],field('确认同组人物后填写名称，留空可恢复原编号',input('aiName','人物名称',AI.names[t[1]]||''))+btn('保存名称','aiRename:'+v+':'+y,'check','primary')+btn('取消','aiManage:'+v,'','plain'))
 case 'aiSeek':return openAsset(frame(find(v),t[3],t[2]),t[2],undefined,true)
 case 'aiScan':{
  try{
   await postLocal('/ai-edit',{cmd:'scan'})
   if($('#aiScan'))$('#aiScan').textContent='补扫已提交。可以关闭窗口，新增视频会自动出现。'
   ingest.poll()
  }catch{flash('同步失败，请检查本机连接')}return}
 case 'aiVote':case 'aiRename':case 'aiRefresh':
  try{
   if(t)await postLocal('/ai-edit',{cmd:cmd==='aiRename'?'name':'vote',v,k:t[0],name:t[1],val:cmd==='aiRename'?$('#aiName').value.trim():z})
   aiUpdate(await (await fetch('/ai')).json())
   if(tab==='graph')graph()
   else if(tab==='classify')classify()
   else if(sel)detail()
   else if(tab==='all')library()
   if(t)aiPanel(v);else flash('识别进度已更新')
  }catch{flash('未能更新，请确认连接和名称长度')}return
 }
}

icons.classify=icons.organize;icons.duplicates=icons.copy
