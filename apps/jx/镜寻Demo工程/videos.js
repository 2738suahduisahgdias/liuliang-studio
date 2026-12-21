// D05 · Catalog integration, versioned descriptions and relationship view
icons.graph='M8 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0M22 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0M14 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 7l8 1M6 9l4 7m3 0 4-5'
let vxSimilar=null,vxRequest=0
let localDrive='',vxHistory=[],vxPick=0,vxGraph=null,vxFilter='',vxMode='内容',vxSearch='',vxLocal=0,vxOffset=0,graphObserver
const drives=distinct(base.map(a=>a.drive))
const noteOf=a=>inventory.notes[a.v]||{rev:0,body:''}
const driveBar=()=>tab==='all'?'<div class="vxBar">'+aiControl()+pickList('vxDrive','全部硬盘',drives.map(d=>[d,d+' · '+base.filter(a=>a.drive===d).length]),localDrive)+btn('知识图谱','go:graph','graph','text')+(live?btn('索引进度','go:disk','disk','plain'):'')+'</div>':''
const compact=n=>Number(n||0).toLocaleString('zh-CN')
function localDashboard(){
 if(!live)return banner('本地全库与后台说明请从本机服务打开。')
 const st=inventory.status,paused=st.paused==='1'
 return '<p class="autoSyncInfo alert">'+esc(ingest.message())+'</p>'+stepTitle('本机视频库','普通素材 '+compact(base.length)+' 条（含基础素材 '+compact(base.filter(a=>a.v<=100000).length)+' 条） · 应用与工程资源 '+compact(resourceMap.size)+' 条。',btn('刷新进度','vxProgress','time','line')+btn(paused?'继续分析':'暂停分析','vxPause:'+(paused?0:1),'settings','line')+btn('知识图谱','go:graph','graph','primary'))+
 '<div class="vxProgress">'+btn('查看扫描异常','issues','','line')+block('后台分析 · 含工程资源，不含基础素材',compact(st.ready)+' 条编目记录 · '+compact(st.covers)+' 张封面 · '+compact(st.analyzed)+' 条已提取画面向量')+'<progress max="'+(st.ready||1)+'" value="'+(st.analyzed||0)+'"></progress><p>'+esc(paused?'已请求暂停':st.phase||'等待处理')+' · 新增索引点 '+compact(st.frames)+' 个。首帧完成后按 12 秒间隔继续分析。</p></div>'+
 drives.map(d=>{let list=base.filter(a=>a.drive===d);return block(d,compact(list.length)+' 条视频 · '+compact(new Set(list.map(a=>a.path||a.dir)).size)+' 个目录',btn('查看素材','vxDrive:'+encodeURIComponent(d),'right','text'))}).join('')+
 banner('接盘或新增视频后，目录与 AI 分类自动更新。仅云端、受保护和无法确认视频轨的文件未入库。实际断盘后仍可查看已生成的封面和说明。')
}
function descriptionHits(q){
 return Object.values(inventory.notes).filter(n=>n.body.toLowerCase().includes(q)&&videoMap.has(n.v)).map(n=>({...find(n.v),why:'个人说明 · '+n.body.slice(0,45)}))
}
function descriptionBlock(a){
 if(a.local)return ''
 const n=noteOf(a)
 return '<div id="vxPersonal">'+block('个人说明'+(n.rev?' · v'+n.rev:''),n.body||'记录拍摄背景、用途或关联视频。',btn('编辑','vxEdit:'+a.v,'note','text')+btn('图谱','vxFocus:'+a.v,'graph','text'))+'</div>'
}
const draftKey=v=>'jx-personal-draft-'+v
function editPersonal(v){
 const a=find(v),n=noteOf(a)
 if(!live)return taskPage('个人说明',banner('请从本机服务打开该视频，提交说明到本机数据库。'))
 const draft=sessionStorage.getItem(draftKey(v))
 taskPage('编辑个人说明','<div class="vxIdentity">'+media(a.id)+'<div><b>'+esc(a.title)+'</b><p>'+esc(a.drive+' / '+a.dir)+'</p></div></div>'+
 field('说明 · 可输入 #标签，或关联其他视频','<textarea maxlength="5000" id="vxBody" rows="5" placeholder="例如 贵阳街头的铁板小吃，适合用作转场。">'+esc(draft??n.body)+'</textarea>')+
 field('关联视频 · 输入关键词选择',input('vxRelated','搜索文件名或个人说明'))+'<div id="vxChoices"></div><p id="vxMsg">'+esc((draft!==null?'已恢复本页草稿。':'')+(n.rev?'已提交版本 v'+n.rev+' · '+new Date(n.updated*1000).toLocaleString('zh-CN'):'仅保存到本机后台，不修改原片。'))+'</p><div id="vxHistory"></div><div class="actions">'+btn('提交到后台','vxSubmit:'+v,'check','primary')+btn('历史版本','vxHistory:'+v,'time','line')+btn('取消','close','','plain')+'</div>',true)
 $('#vxBody').dataset.rev=n.rev
 $('#vxBody').oninput=()=>sessionStorage.setItem(draftKey(v),$('#vxBody').value)
 $('#vxRelated').oninput=e=>{
  let q=e.target.value.toLowerCase().trim()
  $('#vxChoices').innerHTML=q?base.filter(x=>x.v!==v&&[x.file,x.title,noteOf(x).body].join(' ').toLowerCase().includes(q)).slice(0,5).map(x=>block(x.file,x.drive+' / '+x.dir,btn('关联','vxLink:'+x.v,'link','text'))).join('')||'<p>未找到相关视频</p>':''
 }
}
async function postLocal(path,payload){
 const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
 const data=await res.json()
 if(!res.ok)throw Object.assign(new Error('提交失败'),{code:res.status,data})
 return data
}
async function submitPersonal(v){
 const el=$('#vxBody'),b=$('[data-do="vxSubmit:'+v+'"]'),body=el.value,rev=Number(el.dataset.rev)
 el.readOnly=true;b.disabled=true
 try{
 const saved=await postLocal('/description?id='+v,{body,rev})
 inventory.notes[v]=saved;sessionStorage.removeItem(draftKey(v))
 if(el!==$('#vxBody'))return
 close()
 if(tab==='graph')graph()
 else if(sel&&view==='证据')detail()
 flash('个人说明已提交到本机后台 · v'+saved.rev)
 }catch(e){
 if(el!==$('#vxBody'))return
 el.readOnly=false;b.disabled=false
 if(e.code===409){
 inventory.notes[v]=e.data
 $('#vxMsg').textContent='后台有更新，已保留你的输入。请先查看历史版本，合并后再次提交。'
 el.dataset.rev=e.data.rev
 await videoAction('vxHistory:'+v)
 }else $('#vxMsg').textContent='未能保存，输入已保留，请检查本机服务。'
 }
}
async function videoAction(act){
 const [,cmd,x]=act.match(/^([^:]+):?(.*)$/),v=+x
 switch(cmd){
 case 'vxDrive':go('all');localDrive=decodeURIComponent(x);return library()
 case 'vxProgress':case 'vxPause':
 try{inventory.status=cmd==='vxPause'?await postLocal('/index-control',{pause:!!v}):(await (await fetch('/index-status')).json()).status;if(tab==='disk')disk()}catch{flash('无法读取本机索引状态')}return
 case 'vxEdit':return editPersonal(v)
 case 'vxSubmit':return submitPersonal(v)
 case 'vxHistory':{
 try{
 const r=await (await fetch('/history?id='+v)).json()
 if(!$('#vxHistory'))return
 vxHistory=r.items
 $('#vxHistory').innerHTML=vxHistory.map((h,i)=>block('v'+h.rev+' · '+new Date(h.updated*1000).toLocaleString('zh-CN'),h.body||'（空说明）',btn('填回编辑框','vxRestore:'+i,'','text'))).join('')||'<p>尚无历史记录</p>'
 }catch{flash('无法读取历史版本')}return}
 case 'vxRestore':$('#vxBody').value=vxHistory[v].body;$('#vxBody').oninput();return
 case 'vxLink':{
 let el=$('#vxBody'),ref='[[视频:'+v+'|'+find(v).file.replaceAll(']','）')+']]'
 if((el.value+ref).length>=5000)return flash('说明超出字数限制')
 if(!el.value.includes(ref))el.value+=(el.value?' ':'')+ref
 el.oninput();$('#vxChoices').innerHTML='';$('#vxRelated').value='';return}
 case 'vxSimilar':{
 const seq=++vxRequest
 const a=find(v)
 flash('正在本机查找相似画面…')
 try{
  const r=await fetch('/similar?id='+a.id)
  if(!r.ok)throw Error()
  const data=await r.json()
  if(seq!==vxRequest||tab!=='graph'||vxPick!==v)return
  const matches=new Map()
  for(const x of data.items)if(x.vid!==v&&videoMap.has(x.vid)&&!matches.has(x.vid))matches.set(x.vid,x)
  if(!matches.size)return flash('暂时没有可比较的画面')
  vxSimilar={v,matches};vxLocal=vxOffset=0;vxSearch=vxFilter='';graph()
  flash('找到 '+matches.size+' 条视频，点选节点查看对应时间')
 }catch{flash('暂时无法读取相似画面，请确认原盘已连接')}
 return}
 case 'vxFocus':vxMode='内容';vxRequest++;vxSimilar=null;vxSearch=vxFilter='';vxPick=vxLocal=v;vxOffset=0;return go('graph')
 case 'vxNode':return selectNode(v)
 case 'vxOpen':{
 const hit=tab==='graph'?aiTarget(v):null
 return openAsset(hit?frame(find(v),hit.id,hit.t):find(v))}
 case 'vxGlobal':vxMode='内容';vxRequest++;vxSimilar=null;vxPick=vxLocal=vxOffset=0;vxSearch=vxFilter='';return graph()
 case 'vxMode':vxRequest++;vxSimilar=null;vxMode=x;return graph()
 case 'vxFit':return vxGraph?.fit()
 case 'vxZoom':return vxGraph?.zoom(v)
 case 'vxPage':vxOffset=Math.max(0,vxOffset+v);return renderRail()
 case 'vxList':vxRequest++;vxOffset=vxPick=0;vxGraph.draw();return renderRail()
 case 'vxReport':return vxReport()
 }
}
document.addEventListener('change',e=>{
 if(e.target.id==='vxDrive'){localDrive=e.target.value;page=18;library()}
 if(e.target.id==='vxFilter'){vxFilter=e.target.value;vxOffset=vxPick=0;graph()}
})
const palette=['#69baff','#58dbc9','#ffb361','#b59aff','#ff829c','#becc80']
const tint=d=>palette[drives.indexOf(d)%palette.length]||'#9fc4ff'
const parentOf=a=>a.path||inventory.folders?.[a.v]||a.dir
const groupOf=a=>{
 const seg=parentOf(a).split('/')
 return seg[3]||a.dir
}
function network(){
 const buckets=new Map(),links=new Map(),nodes=new Map(),edges=[]
 for(const a of base){
 if(vxSimilar&&a.v!==vxSimilar.v&&!vxSimilar.matches.has(a.v))continue
 const e=O.entries['v'+a.v]||{},n=noteOf(a)
 const tags=distinct([...(e.tags||[]),...(S.labels[a.v]||'').split(/[，,、\s]+/),...Array.from(n.body.matchAll(/#([^\s，。！？、#\[\]]+)/g),m=>m[1]),...marksFor(a.v).flatMap(m=>m.tags)])
 const projects=distinct(S.cuts.filter(c=>c.v===a.v).map(c=>c.project))
 const keys=[...(useContent()?aiTags(a).map(aiKey):['目录 · '+a.drive+' / '+parentOf(a)]),...tags.map(t=>'标签 · '+t),...projects.map(t=>'项目 · '+t),...(e.dirs||[]).map(d=>'归档 · '+folderPath(d))]
 const item={a,id:a.v,keys,tags,projects,group:useContent()?aiGroup(a):vxMode==='标签'?tags[0]||'未标注':vxMode==='项目'?projects[0]||'未加入项目':a.drive+' / '+groupOf(a),color:aiColor(a)}
 item.index=[a.title,a.file,a.drive,n.body,...keys,...aiLabel(a),aiTopic(a),aiGroup(a)].join(' ').toLowerCase()
 nodes.set(a.v,item)
 for(const k of keys){if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(item)}
 for(const m of n.body.matchAll(/\[\[视频:(\d+)\|[^\]]+\]\]/g)){
 const to=+m[1];if(vxSimilar||!videoMap.has(to)||to===a.v)continue
 edges.push([a.v,to])
 for(const [u,w] of [[a.v,to],[to,a.v]]){
 if(!links.has(u))links.set(u,new Set());links.get(u).add(w)
 }
 }
 }
 function neighbors(v){
 const item=nodes.get(v),map=new Map()
 if(!item)return map
 if(vxSimilar){
  if(v===vxSimilar.v)for(const [id,x] of vxSimilar.matches)map.set(id,'相似画面 · '+tm(x.t))
  else map.set(vxSimilar.v,'参考视频')
  return map
 }
 for(const id of links.get(v)||[])map.set(id,'说明关联')
 if(useContent())aiRelations(item,map,nodes)
 for(const k of item.keys.filter(k=>!useContent()||!aiBins.has(k)))for(const n of buckets.get(k))if(n.id!==v&&!map.has(n.id))map.set(n.id,k)
 return map
 }
 if(vxSimilar)for(const [id] of vxSimilar.matches)edges.push([vxSimilar.v,id])
 const allowed=vxLocal?neighbors(vxLocal):null
 const list=[...nodes.values()].filter(n=>(!allowed||n.id===vxLocal||allowed.has(n.id))&&(!vxFilter||n.a.drive===vxFilter)&&n.index.includes(vxSearch.trim().toLowerCase()))
 return {list,nodes,buckets,edges,neighbors}
}
function graph(){
 graphObserver?.disconnect()
 $('#body').classList.add('vxBody')
 draw('<div class="vxBar vxGraphBar"><div class="oxFind">'+icon('search')+input('vxSearch','搜索视频、说明、标签或目录',vxSearch,'search')+'</div><jx-choice id="vxGroupChoice" aria-label="跳到图谱分组"></jx-choice>'+pickList('vxFilter','所有硬盘',drives,vxFilter)+'<div class="pair aiModes">'+[...aiModes,'目录','标签','项目'].map(m=>btn(m,'vxMode:'+m,'',vxMode===m?'on':'')).join('')+'</div>'+btn('全库','vxGlobal','expand','line')+(live?btn('刷新','aiRefresh','time','line'):'')+'</div>'+
 '<div id="vxReadout"><span id="vxTip" hidden></span></div><div class="vxGrid"><section id="vxStage"><canvas tabindex="0" aria-describedby="vxKeyboardHelp" id="vxCanvas" aria-label="全部视频的关系图，可拖动和缩放"></canvas><div id="vxScale">'+btn('＋','vxZoom:1.35','','plain','放大')+btn('−','vxZoom:0.74','','plain','缩小')+btn('','vxFit','expand','plain','适应窗口')+'</div><div class="vxLegend">'+aiLegend()+'</div></section><section id="vxRail"></section></div><p class="vxCaption" id="vxKeyboardHelp">方向键平移，＋／－缩放，PageUp / PageDown 选视频，回车打开。<span id="vxKeyboardState" role="status"></span> 每个点是一条视频。滚轮缩放，拖动画布，点分组名筛选，点视频查看关联。'+(vxSimilar?'亮线连接参考视频与模型返回的候选画面，请回看确认。':useContent()?'细线连接相似画面，亮线代表手动引用。地点是可见场景，人物分组与事件需核对。':'亮线为说明引用，目录间的细线表示同一硬盘。')+''+(!live?' 离线文件仅含样例，请打开本机服务查看全库。':'')+'</p>')
 const el=$('#vxSearch')
 el.oninput=()=>{vxSearch=el.value;vxPick=vxOffset=0;drawGraph()}
 drawGraph()
}
function selectNode(v){
 if(!vxGraph.list.some(n=>n.id===v)){vxLocal=0;vxSearch=vxFilter='';vxPick=v;vxOffset=0;return graph()}
 vxRequest++;vxPick=v;vxOffset=0;vxGraph.draw();renderRail()
 if(innerWidth<900)$('#vxRail').scrollIntoView({block:'nearest'})
}
function renderRail(){
 const {list,nodes,neighbors}=vxGraph
 let item=nodes.get(vxPick),a=item?.a,hit=aiTarget(vxPick)
 const link=(b,s)=>'<button class="vxLink" data-do="vxNode:'+b.v+'"><i style="background:'+aiColor(b)+'"></i><span><b>'+esc(b.title)+'</b><small>'+esc(s)+'</small></span>'+icon('right')+'</button>'
 const counter='<div class="vxHead"><b>'+compact(list.length)+' 条视频</b><small>'+(vxSimilar?'相似画面':vxLocal?'局部关联':'全库 '+compact(base.length))+'</small></div>'
 let html=counter
 if(!a){
 const set=list.slice(vxOffset,vxOffset+9)
 html+='<p>'+(useContent()?'画面已分析 '+compact(base.filter(a=>AI.seen[a.v]).length)+' 条 · '+compact(base.length-base.filter(a=>AI.seen[a.v]).length)+' 条待识别':'选择一个节点或下方视频')+'</p>'+set.map(n=>link(n.a,useContent()?distinct([aiPrimary(n.a)?.[1],...aiLabel(n.a)]).slice(0,3).join(' · ')||aiPending(n.a):n.a.dir)).join('')+
 '<div class="actions">'+(vxOffset?btn('上一页','vxPage:-9','','line'):'')+(vxOffset+9<list.length?btn('下一页','vxPage:9','','line'):'')+'</div>'
 }else{
 let related=[...neighbors(a.v)]
 html+=btn('返回列表','vxList','list','plain')+'<button aria-label="打开视频 '+esc(a.title)+'" class="vxPoster" data-do="vxOpen:'+a.v+'">'+media(hit?.id||a.id)+icon('play')+'</button><h3>'+esc(a.title)+'</h3><p>'+esc(a.drive+' / '+a.dir+' · '+(hit?'命中 '+tm(hit.t)+' / ':'')+tm(a.dur))+'</p>'+aiBits(a)+'<p class="vxText">'+esc(noteOf(a).body||'尚未填写个人说明')+'</p><div class="actions">'+btn('编辑说明','vxEdit:'+a.v,'note','line')+btn('局部图谱','vxFocus:'+a.v,'graph','soft')+(live?btn('相似图谱','vxSimilar:'+a.v,'image','line'):'')+'</div><h4>关联视频 · '+related.length+'</h4>'+
 related.slice(vxOffset,vxOffset+24).map(([id,reason])=>link(nodes.get(id).a,reason)).join('')+
 '<div class="actions">'+(vxOffset?btn('上一页','vxPage:-24','','line'):'')+(vxOffset+24<related.length?btn('下一页','vxPage:24','','line'):'')+'</div>'
 }
 $('#vxRail').innerHTML=html;$('#vxRail').scrollTop=0
}


function drawGraph(preserve=false){
 const previous=preserve?vxGraph?.camera?.():null
 graphObserver?.disconnect()
 const cv=$('#vxCanvas'),tip=$('#vxTip'),ctx=cv.getContext('2d'),g=vxGraph=network(),visible=new Map(g.list.map(n=>[n.id,n]))
 cv.dataset.nodes=g.list.length
 const groups=new Map(),focus=useContent()&&!vxSimilar&&visible.get(vxLocal)
 const reasons=focus?g.neighbors(vxLocal):null
 let hot=[]
 for(const n of g.list){
  if(focus&&n===focus)continue
  let name=n.group
  if(focus){
   const why=reasons.get(n.id)||'关联镜头'
   name=why.startsWith('相似镜头')?'相似镜头':why.split(' / ')[0].replace(/ · \d+(:\d+)+$/,'')
  }
  if(!groups.has(name))groups.set(name,[])
  groups.get(name).push(n)
 }
 const clusters=[],rest=new Map()
 const priority=key=>focus&&/^(人物 · |相似镜头|说明关联)/.test(key)?1:0
 for(const [name,items] of [...groups].sort((a,b)=>priority(b[0])-priority(a[0])||b[1].length-a[1].length)){
  if(clusters.length<(focus?13:14))clusters.push({name,items})
  else{
   const k=vxMode==='目录'?items[0].a.drive+' / 其他目录':'其他'+vxMode
   if(!rest.has(k))rest.set(k,[])
   rest.get(k).push(...items)
  }
 }
 for(const [name,items] of rest)clusters.push({name,items})
 clusters.sort((a,b)=>Number(a.name.startsWith('待识别')||a.name.startsWith('未检出'))-Number(b.name.startsWith('待识别')||b.name.startsWith('未检出'))||b.items.length-a.items.length)
 let W,H,ox,oy,k,unit,drag,hover,raf
 // Pack non-overlapping groups. Each leaf retains its own ID and position.
 function fit(){
  W=cv.clientWidth;H=cv.clientHeight
  if(!W||!H)return
  const ratio=Math.min(2,devicePixelRatio||1)
  cv.width=W*ratio;cv.height=H*ratio;ctx.setTransform(ratio,0,0,ratio,0,0)
  let left=0,right=0,top=0,bottom=0
  const placed=[]
  for(const group of clusters){
   const {items}=group,r=group.r=Math.sqrt(items.length+8)+1.5
   let best=Infinity,x=0,y=0
   for(const p of placed)for(let j=0;j<64;j++){
    const a=j*Math.PI/32,u=p.x+Math.cos(a)*(p.r+r+2),v=p.y+Math.sin(a)*(p.r+r+2)
    if(placed.some(t=>(t.x-u)**2+(t.y-v)**2<(t.r+r+1.99)**2))continue
    const score=Math.max((Math.max(right,u+r)-Math.min(left,u-r))/W,(Math.max(bottom,v+r)-Math.min(top,v-r))/(H-52))+.001*Math.hypot(u,v)
    if(score<best){best=score;x=u;y=v}
   }
   group.x=x;group.y=y;placed.push(group)
   left=Math.min(left,x-r);right=Math.max(right,x+r);top=Math.min(top,y-r);bottom=Math.max(bottom,y+r)
   items.sort((a,b)=>useContent()?a.id-b.id:parentOf(a.a).localeCompare(parentOf(b.a))||a.id-b.id)
   items.forEach((n,i)=>{
    const l=items.length===1?0:(r-1.5)*Math.sqrt((i+.5)/items.length),a=i*2.39996323
    n.x=x+l*Math.cos(a);n.y=y+l*Math.sin(a)
   })
  }
  if(focus){
   focus.x=focus.y=0
   const count=clusters.length,R=Math.max(38,count*8)
   clusters.forEach((g,i)=>{
    const angle=2*Math.PI*i/count-Math.PI/2
    g.x=R*Math.cos(angle)*1.27;g.y=R*Math.sin(angle)
    g.r=Math.min(21,6+Math.sqrt(g.items.length))
    g.items.forEach((n,j)=>{
     const r=g.r*Math.sqrt((j+1)/g.items.length)
     n.x=g.x+r*Math.cos(j*2.399963);n.y=g.y+r*Math.sin(j*2.399963)
    })
   })
   left=-R*1.27-24;right=-left;top=-R-23;bottom=-top
  }
  if(vxSimilar){
   const root=visible.get(vxSimilar.v),outer=g.list.filter(n=>n!==root)
   if(root)root.x=root.y=0
   outer.forEach((n,i)=>{const a=i*2*Math.PI/outer.length;n.x=10*Math.cos(a);n.y=10*Math.sin(a)})
   left=top=-12;right=bottom=12
  }
  k=unit=Math.min((W-36)/Math.max(1,right-left),(H-78)/Math.max(1,bottom-top))
  ox=(W-(left+right)*k)/2;oy=(H-26-(top+bottom)*k)/2;paint()
 }
 function paint(){
  if(!cv.isConnected)return
  ctx.clearRect(0,0,W,H)
  const active=visible.get(vxPick)||visible.get(hover),near=active===focus&&focus?reasons:active?g.neighbors(active.id):null
  const X=n=>ox+n.x*k,Y=n=>oy+n.y*k
  const radius=Math.max(1,Math.min(5,k*.285))
  ctx.font='500 12px system-ui';ctx.textBaseline='middle';ctx.textAlign='center'
  if(!g.list.length){ctx.fillStyle='#cedaf1';ctx.fillText('没有匹配的视频，试试其他关键词或返回全库',W/2,H/2);return}
  function line(a,b){ctx.moveTo(X(a),Y(a));ctx.lineTo(X(b),Y(b))}
  if(focus){
   for(const c of clusters){
    const ix=aiKinds.findIndex(k=>c.name.startsWith(k))
    ctx.beginPath();line(focus,c);ctx.strokeStyle=ix<0?'#ffeaa2':aiColors[ix];ctx.lineWidth=1.6;ctx.globalAlpha=.78;ctx.stroke()
   }
  }
  if(!vxSimilar&&useContent()&&!active){
   ctx.beginPath()
   for(const n of g.list){
    const r=AI.near[n.id]
    if(r&&visible.has(r[0])&&r[3]>.92)line(n,visible.get(r[0]))
   }
   ctx.globalAlpha=.16;ctx.strokeStyle='#9ebeea';ctx.lineWidth=.6;ctx.stroke()
  }
  if(!vxSimilar&&vxMode==='目录'){
   const hubs=new Map()
   for(const c of clusters){
    const drive=c.items[0].a.drive,others=hubs.get(drive)||[]
    if(others.length){
     const distance=t=>Math.hypot(c.x-t.x,c.y-t.y)-t.r
     const prior=others.reduce((a,b)=>distance(a)<distance(b)?a:b)
     const dx=X(c)-X(prior),dy=Y(c)-Y(prior)
     ctx.beginPath();ctx.moveTo(X(prior),Y(prior));ctx.quadraticCurveTo(X(prior)+dx*.5-dy*.22,Y(prior)+dy*.5+dx*.22,X(c),Y(c))
     ctx.strokeStyle=c.items[0].color;ctx.lineWidth=1.2;ctx.globalAlpha=active?.12:.65;ctx.stroke()
    }
    others.push(c);hubs.set(drive,others)
   }
  }
  if(!vxSimilar)for(const c of clusters){
   ctx.beginPath()
   for(const n of c.items)line(c,n)
   ctx.strokeStyle=c.items[0].color;ctx.globalAlpha=active?.025:.11;ctx.lineWidth=.45;ctx.stroke()
  }
  if(active&&active!==focus){
   ctx.beginPath()
   for(const id of near.keys())if(visible.has(id))line(active,visible.get(id))
   ctx.strokeStyle=active.color;ctx.globalAlpha=near.size>100?.22:.52;ctx.lineWidth=.8;ctx.stroke()
  }
  ctx.globalAlpha=1;ctx.beginPath()
  for(const [u,v] of g.edges)if(visible.has(u)&&visible.has(v))line(visible.get(u),visible.get(v))
  ctx.strokeStyle=vxSimilar?'#ffe8a492':'#fff3a6';ctx.lineWidth=vxSimilar?1.25:2;ctx.stroke()
  for(const n of g.list){
   const x=X(n),y=Y(n)
   if(x<0||x>W||y<0||y>H)continue
   ctx.fillStyle=n.color;ctx.globalAlpha=!active?.9:near.has(n.id)||n===active?1:.22
   ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill()
  }
  ctx.globalAlpha=1
  const labels=[];hot=[]
  for(const c of clusters){
   if(vxSimilar||(!focus&&(vxPick||c.r*k<24||c.items.length<2)))continue
   let name=c.name.split(' / ').pop()
   if(name.length>13)name=name.slice(0,12)+'…'
   let title=name+'  '+compact(c.items.length)
   const w=ctx.measureText(title).width+20,x=Math.max(w/2+4,Math.min(W-w/2-4,X(c))),y=Y(c)
   if(y<15||y>H-47||Math.abs(X(c)-x)>w/2||labels.some(l=>Math.abs(l.y-y)<28&&Math.abs(l.x-x)<(l.w+w)/2+4))continue
   labels.push({x,y,w})
   if(useContent()&&!c.name.startsWith('其他')&&!c.name.startsWith('未检出'))hot.push({x,y,w,c})
   ctx.fillStyle='#101b32ec';ctx.strokeStyle=c.items[0].color+'8a';ctx.lineWidth=.8
   ctx.beginPath();ctx.roundRect(x-w/2,y-12,w,24,6);ctx.fill();ctx.stroke();ctx.fillStyle='#f6f8ff';ctx.fillText(title,x,y)
  }
  if(vxSimilar){
   ctx.font='12px system-ui'
   for(const n of g.list){
    const hit=vxSimilar.matches.get(n.id)
    ctx.fillStyle='#e1ebff';ctx.fillText(hit?tm(hit.t):'参考画面',X(n),Y(n)+(n.y<0?-16:17))
   }
  }
  if(focus){
   ctx.fillStyle='#ffffff';ctx.fillText('当前视频',X(focus),Y(focus)+20)
  }
  if(active){
   ctx.beginPath();ctx.arc(X(active),Y(active),radius+4,0,Math.PI*2);ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()
  }
 }
 function redraw(){cancelAnimationFrame(raf);raf=requestAnimationFrame(paint)}
 function zoom(f,x=W/2,y=H/2){
  const next=Math.min(unit*45,Math.max(unit*.5,k*f));ox=x+(ox-x)*next/k;oy=y+(oy-y)*next/k;k=next;redraw()
 }
 const hub=(x,y)=>hot.find(h=>Math.abs(h.x-x)<h.w/2&&Math.abs(h.y-y)<12)
 function closest(x,y){
  let best=121,id=0
  for(const n of g.list){
   const d=(ox+n.x*k-x)**2+(oy+n.y*k-y)**2
   if(d<best){best=d;id=n.id}
  }
  return id
 }
 function hide(){tip.hidden=true;hover=0;redraw()}
 const groupBox=$('#vxGroupChoice')
 const prevName=groupBox.value
 groupBox.innerHTML='<jx-item value="">跳到分组…</jx-item>'+[...groups].sort((a,b)=>b[1].length-a[1].length).map(([name,ns])=>'<jx-item value="'+esc(name)+'">'+esc(name)+' · '+ns.length+'</jx-item>').join('')
 if(groups.has(prevName))groupBox.value=prevName
 let keyboardGroup=groups.get(groupBox.value)||g.list
 let position=Math.max(0,keyboardGroup.findIndex(n=>n.id===vxPick))
 function revealNode(){
  const node=keyboardGroup[position]
  if(!node)return
  ox=W/2-node.x*k;oy=H/2-node.y*k
  selectNode(node.id)
  $('#vxKeyboardState').textContent=(position+1)+' / '+keyboardGroup.length+' · '+node.a.file
  cv.focus({preventScroll:true})
 }
 groupBox.onchange=()=>{
  keyboardGroup=groups.get(groupBox.value)||g.list
  position=0
  if(groupBox.value)revealNode()
  else{vxPick=vxOffset=0;fit();renderRail()}
 }
 cv.onkeydown=e=>{
  const step=48
  if(e.key==='ArrowRight')ox-=step
  else if(e.key==='ArrowLeft')ox+=step
  else if(e.key==='ArrowUp')oy+=step
  else if(e.key==='ArrowDown')oy-=step
  else if(e.key==='+'||e.key==='=')zoom(1.35)
  else if(e.key==='-')zoom(.74)
  else if(e.key==='Home')fit()
  else if(['[',']','PageUp','PageDown'].includes(e.key)){
   position=Math.max(0,Math.min(keyboardGroup.length-1,position+(['[','PageUp'].includes(e.key)?-1:1)));revealNode()
  }else if(e.key==='Enter'){
   if(vxPick&&visible.has(vxPick))handle('vxOpen:'+vxPick)
   else revealNode()
  }else return
  e.preventDefault();redraw()
 }
 cv.onwheel=e=>{e.preventDefault();hide();zoom(Math.exp(Math.max(-.5,Math.min(.5,-e.deltaY*.002))),e.offsetX,e.offsetY)}
 cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);drag={x:e.offsetX,y:e.offsetY,ox,oy};hide()}
 cv.onpointermove=e=>{
  const x=e.offsetX,y=e.offsetY
  if(drag){ox=drag.ox+x-drag.x;oy=drag.oy+y-drag.y;redraw();return}
  const id=closest(x,y),label=hub(x,y)
  cv.style.cursor=id||label?'pointer':'grab'
  if(id!==hover){hover=id;redraw()}
  tip.hidden=!id&&!label
  if(id||label){
   tip.textContent=label?'查看 '+label.c.name+' · '+label.c.items.length+' 条':visible.get(id).a.file+' · '+aiLabel(visible.get(id).a).slice(0,3).join(' / ')
  }
 }
 cv.onpointerup=e=>{
  if(drag&&Math.hypot(e.offsetX-drag.x,e.offsetY-drag.y)<5){
   const label=hub(e.offsetX,e.offsetY)
   if(label){
    const name=label.c.name
    if(focus&&['相似镜头','说明关联'].includes(name))selectNode(label.c.items[0].id)
    else{vxSearch=name;vxPick=vxOffset=0;graph()}
   }else{const v=closest(e.offsetX,e.offsetY);if(v)selectNode(v)}
  }
  drag=null
 }
 cv.onpointerleave=hide;cv.onpointercancel=()=>{drag=null;hide()}
 Object.assign(g,{draw:paint,zoom,fit,camera:()=>({x:(ox-W/2)/unit,y:(oy-H/2)/unit,z:k/unit})})
 graphObserver=new ResizeObserver(()=>{if(W!==cv.clientWidth||H!==cv.clientHeight)fit()});graphObserver.observe(cv);fit()
 if(previous&&Math.abs(previous.z-1)>.001){ox=W/2+previous.x*unit;oy=H/2+previous.y*unit;k=unit*previous.z;paint()}
 renderRail()
}
function vxReport(){
 taskPage('历史评审 · D05 五模块完成度',banner('本次 25 个工作流共 15.5 分（62%）。每个模块抽测 5 项。可用计 1 分，部分可用计 0.5 分，缺失或仅有演示计 0 分。')+
 block('Eagle · 素材收集与整理　4 / 5','批量收集链接、目录、标签与规则，缺少浏览器扩展。')+
 block('Peakto · 海量素材与硬盘管理　3.5 / 5','多盘编目、只读引用和按盘筛选可用，断盘恢复与增量扫描仍有限。')+
 block('Jumper · 视频内容深度检索　2.5 / 5','支持文字与相似画面查找，新增素材的画面索引仍在生成，未接入全库语音和剪辑软件。')+
 block('Obsidian · 素材知识关联　4 / 5','全库与局部图谱、说明双向引用可用，暂不支持自定义关系深度。')+
 block('Codex · AI 创作与任务执行　1.5 / 5','能管理分析任务，文案选片仍需人工确认。尚无通用任务执行器。'),true)
}
