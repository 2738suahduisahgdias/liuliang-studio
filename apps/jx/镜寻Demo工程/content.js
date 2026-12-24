// D06 · model evidence, corrections, virtual views and original-location tree
let AI=inventory.ai||{tags:{},names:{},seen:{},totals:[0,0,0],near:{},proxies:[]}
const aiKinds=['人物','地点','事件','画面']
const aiModes=['内容','人物','地点','事件']
const useContent=()=>aiModes.includes(vxMode)
const aiColors=['#bc91ee','#6eb6ff','#ffbb76','#c2a2ff','#96a3b9']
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
let aiFilter='',aiFolder='',aiKind='全部',aiQuery='',aiPage=0,aiAudit=null,aiDup='',aiDupQ='',aiDupPage=0
let aiIndex,aiBins,aiProxy,aiInverse,dirRoot,dirLookup,aiFocusTag=''
const aiTags=a=>aiIndex.get(a?.v)||[]
const aiTitle=t=>t[0]==='人物'&&(AI.names[t[1]]||AI.anonymous?.[t[1]])||t[1]
const aiKey=t=>t[0]+' · '+aiTitle(t)
const aiLabel=a=>aiTags(a).map(aiTitle)
const aiPending=a=>AI.seen[a.v]?'待核对':'待识别'
const aiPrimary=a=>aiTags(a).find(t=>t[0]!=='人物')||aiTags(a)[0]
const aiTopic=a=>{let t=aiPrimary(a);return t?topicNames[t[1]]||'人物与访谈':aiPending(a)}
function aiUpdate(data){
 data={...data,tags:{...data.tags},seen:{...data.seen},near:{...data.near}}
 for(const [v,tags] of Object.entries(data.tags))if(tags.some(t=>['manual','auto'].includes(t[5])))data.tags[v]=tags.filter(t=>!['manual','auto'].includes(t[5]))
 for(const x of data.identity?.items||[])if(x.mode==='auto'&&videoMap.has(x.v)){
  data.tags[x.v]=[...(data.tags[x.v]||[]),['人物',x.label,x.t,x.fid,'yes','auto']]
 }
 for(const r of data.examples||[])if(r.answer&&videoMap.has(r.v)){
  const rows=data.tags[r.v]||[]
  data.tags[r.v]=[...rows,[r.k,r.label,r.t,r.fid,'yes','manual'],...r.traits.split(/[,，、]/).map(x=>x.trim()).filter(Boolean).map(x=>['画面',x,r.t,r.fid,'yes','manual'])]
 }
 for(const id of resourceMap.keys()){delete data.tags[id];delete data.seen[id];delete data.near[id]}
 for(const id in data.near)if(!videoMap.has(+data.near[id][0]))delete data.near[id]
 AI=data;aiBins=new Map();aiIndex=new Map();aiProxy=new Set(AI.proxies.map(Number));aiInverse=new Map()
 for(const [id,rows] of Object.entries(AI.tags)){
  const v=+id,ts=rows.filter(t=>t[4]!=='no').sort((a,b)=>Number(b[4]==='yes')-Number(a[4]==='yes'))
  if(!videoMap.has(v))continue;aiIndex.set(v,ts)
  for(const t of ts){
   const key=aiKey(t)
   if(!aiBins.has(key))aiBins.set(key,new Map())
   const bin=aiBins.get(key);if(!bin.has(v)||coverScore(t,v)>coverScore(bin.get(v),v))bin.set(v,t)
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
  const a=find(v);if(a&&t[5]!=='manual')out.push(frame(a,t[3],t[2],{why:(t[5]==='auto'?'自动识别 · ':'AI 候选 · ')+key+' · '+tm(t[2])}))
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
 taskPage('AI 标签 · '+a.title,banner('点击时间回看依据。人物编号为相似面孔候选，地点表示画面场景，事件表示可见活动。命名影响同组人物，确认和忽略只影响这条视频。')+
 rows.map((t,i)=>t[5]==='auto'?block(aiKey(t),'自动识别',btn('核对','aiPeopleAuto','','line')):t[5]==='manual'?block(aiKey(t),'人工标注',btn(tm(t[2]),'aiSeek:'+v+':'+i,'play','soft')):block(aiKey(t),t[4]==='no'?'已忽略':t[4]==='yes'?'已确认':'AI 候选',btn(tm(t[2]),'aiSeek:'+v+':'+i,'play','soft')+(t[0]==='人物'?btn('命名','aiName:'+v+':'+i,'','line'):'')+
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
function identityRows(){
 return (AI.identity?.items||[]).filter(x=>videoMap.has(x.v))
}
function identityButton(){
 const n=identityRows().filter(x=>x.mode==='review').length
 return btn((tab==='people'?'按视频待确认 · ':'人物待确认 · ')+n,'aiPeople','','line')
}
function identityReview(mode='review'){
 const s=AI.identity?.status||{},all=identityRows()
 const rows=all.filter(x=>x.mode===mode)
 const stamp=s.ran?new Date(s.ran*1000).toLocaleString('zh-CN'):'等待首次识别'
 taskPage('人物识别','<p>新入库自动比对 · 每天 03:00 复核 · 上次处理 '+esc(stamp)+'</p><p>'+ (s.error?'本次识别失败，后台将自动重试。':'')+(s.usable||0)+' 个可用人物'+(s.unclear?' · '+s.unclear+' 个样本未取得单张清晰人脸，可在播放器重新框选。':'')+'</p><div class="actions">'+btn('待确认 '+all.filter(x=>x.mode==='review').length,'aiPeople','',''+(mode==='review'?'primary':'line'))+btn('自动识别 '+all.filter(x=>x.mode==='auto').length,'aiPeopleAuto','',''+(mode==='auto'?'primary':'line'))+'</div><p>每个人物每条视频展示最匹配的一帧。选「不是」后，这条视频将不再自动关联该人物。</p><div id="identityList"></div>',true)
 const list=$('#identityList')
 let limit=40
 function drawRows(){
 list.innerHTML=rows.slice(0,limit).map((x,i)=>'<div class="teachRow" data-index="'+i+'">'+media(x.fid)+'<div><b>'+esc(x.label)+' · '+tm(x.t)+'</b><small>'+esc(find(x.v).file)+'</small></div><button data-check="play">回看</button><button class="soft" data-check="1">是</button><button data-check="0">不是</button></div>').join('')||'<p>当前没有相关镜头。</p>'
 if(rows.length>limit)list.insertAdjacentHTML('beforeend','<button data-check="more">显示更多</button>')
 }
 drawRows()
 list.onclick=e=>{
 const op=e.target.dataset.check
 if(!op)return
 if(op==='more'){limit+=40;drawRows();return}
 const x=rows[+e.target.closest('.teachRow').dataset.index]
 if(op==='play'){
  teachJump(x)
  const bar=$('.teachBar')
  if(!bar)return
  const line=document.createElement('div')
  line.className='teachBar'
  line.innerHTML='<b>是「'+esc(x.label)+'」吗？</b><button>是</button><button>不是</button><button>返回核对</button>'
  bar.after(line)
  ;[...line.querySelectorAll('button')].forEach((b,i)=>b.onclick=()=>{ $('#stage video:not([hidden])')?.pause();if(i===2)identityReview(mode);else decide(x,1-i,line)})
 }else decide(x,+op,list)
 }
 async function decide(x,answer,root){
 root.inert=true
 try{
 const reply=await postLocal('/teach',{cmd:'identity',v:x.v,label:x.label,fid:x.fid,answer})
 AI.identity.items=AI.identity.items.filter(y=>y.v!==x.v||y.label!==x.label)
 teachingIndex(reply.rows)
 if(tab==='classify')classify()
 if(root.isConnected){if(root!==list)root.remove();identityReview(mode)}
 }catch{flash('状态已变化，请刷新后重试')}finally{root.inert=false}
 }
}

let portraitData=null,portraitMode='all',portraitQ='',portraitLimit=48
const portraitName=g=>'人物 '+String(g).padStart(3,'0')
const portraitImg=r=>'<img loading="lazy" alt="" src="/portraits?id='+r[1]+'&g='+r[0]+'">'
function groupedFaces(){
 const present=new Set(portraitData.items.filter(r=>videoMap.has(r[2])).map(r=>r[0]))
 const merged=new Map((portraitData.anonymous||[]).filter(([g,a,m])=>m!=='review'&&present.has(a)).map(([g,a])=>[g,a]))
 const groups=new Map()
 for(const r of portraitData.items){
  if(!videoMap.has(r[2]))continue
  const name=portraitData.names[portraitName(r[0])]||'',key=name?'n'+name:'g'+(merged.get(r[0])||r[0])
  if(!groups.has(key))groups.set(key,{name,ids:new Set(),shots:[],videos:new Set()})
  const group=groups.get(key)
  group.ids.add(r[0]);group.videos.add(r[2]);group.shots.push(r)
 }
 return [...groups.values()].sort((a,b)=>b.videos.size-a.videos.size||b.shots.length-a.shots.length||b.shots[0][4]-a.shots[0][4])
}
async function people(){
 draw(stepTitle('人物相册','按相似面孔分组，可能有误。无需命名即可自动归组。相似但拿不准的头像可按行批量核对。',identityButton()+btn('刷新头像','aiPortraits','','line'))+
 '<div class="aiBar">'+input('portraitQ','查找姓名或人物编号',portraitQ,'search')+'<jx-choice id="portraitMode" aria-label="命名状态"><jx-item value="all">全部人物</jx-item><jx-item value="new">未命名</jx-item><jx-item value="named">已命名</jx-item></jx-choice></div><p id="portraitStats" role="status">正在读取本机头像…</p><div id="anonEntry"></div><div id="portraitGrid"></div>')
 const grid=$('#portraitGrid'),q=$('#portraitQ'),mode=$('#portraitMode')
 mode.value=portraitMode
 q.oninput=()=>{portraitQ=q.value;portraitLimit=48;paint()}
 mode.onchange=()=>{portraitMode=mode.value;portraitLimit=48;paint()}
 function anonLinks(){
  const ids=new Set(portraitData.items.filter(r=>videoMap.has(r[2])).map(r=>r[0]))
  return (portraitData.anonymous||[]).filter(([g,a])=>ids.has(g)&&ids.has(a))
 }
 function anonPanel(mode='review'){
  const links=anonLinks(),buckets=new Map(),samples=new Map()
  for(const r of portraitData.items)if(videoMap.has(r[2])){
   if(!samples.has(r[0]))samples.set(r[0],[])
   samples.get(r[0]).push(r)
  }
  const modes=[['review','待确认'],['auto','自动归入'],['verified','手动归入']]
  for(const [g,a,m] of links)if(mode===m){
   if(!buckets.has(a))buckets.set(a,[])
   buckets.get(a).push(g)
  }
  const pending=mode==='review',sets=[...buckets].sort((x,y)=>y[1].length-x[1].length)
  taskPage('未命名人物 · 批量核对','<div id="anonModes" class="actions">'+modes.map(([m,t])=>'<button class="'+(mode===m?'primary':'line')+'" data-am="'+m+'">'+t+' '+links.filter(r=>r[2]===m).length+'</button>').join('')+'</div><p>'+(pending?'每行左边是参考人物。只勾选和左边同一个人的头像，可跨行提交。':'每行左边是参考人物。选中误合并的组即可移出。')+'</p><div id="anonTools"><strong id="anonCount" role="status"></strong>'+(pending?'<button class="primary" data-av="anonAccept">合并所选</button><button class="line" data-av="anonReject">排除所选</button>':'<button class="line" data-av="anonRemove">移出所选</button>')+'<button class="plain" data-av="clear">清空选择</button></div><div id="anonList"></div><p role="status" id="anonMessage"></p>',true)
  const list=$('#anonList'),tools=$('#anonTools'),msg=$('#anonMessage'),rev=portraitData.rev
  const cards=g=>{
   const r=samples.get(g)
   return '<span class="anonPhotos">'+[...new Set([r[0],r[Math.floor(r.length/2)],r.at(-1)])].map(portraitImg).join('')+'</span><small>'+portraitName(g)+' · '+r.length+' 帧</small>'
  }
  let limit=0
  function more(){
   list.querySelector('.moreSets')?.remove()
   list.insertAdjacentHTML('beforeend',sets.slice(limit,limit+15).map(([a,ids])=>'<section class="anonRow"><div class="anonBase"><b>参考人物</b>'+cards(a)+'<button class="line" data-row="'+a+'">选本行 '+ids.length+' 组</button></div><div class="anonOptions">'+ids.map(g=>'<label><input type="checkbox" value="'+g+'" data-root="'+a+'">'+cards(g)+'</label>').join('')+'</div></section>').join(''))
   limit+=15
   if(limit<sets.length)list.insertAdjacentHTML('beforeend','<button class="line moreSets">继续显示 · 余 '+(sets.length-limit)+' 行</button>')
   if(!sets.length)list.innerHTML='<p>当前没有需要处理的分组。</p>'
  }
  const selected=()=>[...list.querySelectorAll('input:checked')]
  function count(){
   const n=selected().length
   $('#anonCount').textContent='已选 '+n+' 组'
   tools.querySelectorAll('button').forEach(b=>b.disabled=!n)
   list.querySelectorAll('[data-row]').forEach(b=>{
    const boxes=b.closest('section').querySelectorAll('input')
    b.textContent=Array.from(boxes).every(x=>x.checked)?'取消本行':'选本行 '+boxes.length+' 组'
   })
  }
  list.onchange=count
  list.onclick=e=>{
   if(e.target.classList.contains('moreSets'))return more()
   if(e.target.dataset.row){
    const boxes=[...e.target.closest('section').querySelectorAll('input')],on=!boxes.every(x=>x.checked)
    boxes.forEach(x=>x.checked=on);count()
   }
  }
  $('#anonModes').onclick=e=>{if(e.target.dataset.am)anonPanel(e.target.dataset.am)}
  tools.onclick=async e=>{
   const cmd=e.target.dataset.av,boxes=selected()
   if(!cmd||!boxes.length)return
   if(cmd==='clear'){boxes.forEach(b=>b.checked=false);return count()}
   const pairs=boxes.map(b=>[+b.value,+b.dataset.root])
   if(boxes.length>1&&!await askInPage('将 '+boxes.length+' 组分别'+({anonAccept:'合并到',anonReject:'排除于',anonRemove:'移出'})[cmd]+'对应的参考人物，继续吗？'))return
   const body=list.closest('.dialogbody')
   body.inert=true
   try{
    await postLocal('/portraits',{cmd,groups:pairs.map(r=>r[0]),pairs,rev})
    await reloadGroups()
    if(list.isConnected&&dialog.open){anonPanel(mode);flash('已处理 '+pairs.length+' 组')}
   }catch(error){
    msg.textContent=error.code===422?'所选头像有同框冲突，未修改任何分组。请分开核对。':'分组已更新或服务不可用，请关闭并刷新头像后重试。'
    $('#anonCount').textContent=msg.textContent
   }finally{body.inert=false}
  }
  more();count()
 }


 function matched(name,mode){
  return (portraitData.matches||[]).filter(x=>x[1]===name&&x[2]===mode&&portraitData.items.some(r=>r[0]===x[0]&&videoMap.has(r[2])))
 }
 function reviewGroups(name,mode='review'){
  const buckets=[['review','待确认'],['auto','自动归入'],['confirmed','手动归入']]
  const cards=matched(name,mode),base=groupedFaces().find(x=>x.name===name)
  if(!base)return
  const anchor=base.shots.find(r=>!portraitData.matches.some(x=>x[0]===r[0]))||base.shots[0]
  const pending=mode==='review'
  taskPage('核对同一人 · '+name,'<div class="rgAnchor">'+portraitImg(anchor)+'<div><strong>'+esc(name)+'</strong><p>每张卡片代表一组。只提交勾选的组，确认后 AI 会重新比对。</p></div></div><div class="actions" id="rgModes">'+buckets.map(([key,title])=>'<button class="'+(mode===key?'primary':'line')+'" data-mode="'+key+'">'+title+' '+matched(name,key).length+'</button>').join('')+'</div><div id="rgTools"><label><input type="checkbox" id="rgAll"> 全选本栏</label><span id="rgCount" role="status"></span>'+(pending?'<button class="primary" data-vote="accept">确认是同一人</button><button class="line" data-vote="reject">排除所选</button>':'<button class="line" data-vote="detach">移出所选</button>')+'</div><div id="rgCards"></div><p id="rgMsg" role="status"></p>',true)
  const root=$('#rgCards'),all=$('#rgAll'),msg=$('#rgMsg')
  root.innerHTML=cards.map(([id])=>{
   const rows=portraitData.items.filter(r=>r[0]===id&&videoMap.has(r[2]))
   const samples=[rows[0],rows.at(-1),rows[Math.floor(rows.length/2)]]
   return '<label class="rgCard"><input type="checkbox" value="'+id+'"><span>'+[...new Set(samples)].map(portraitImg).join('')+'</span><small>'+portraitName(id)+' · '+new Set(rows.map(r=>r[2])).size+' 条视频</small></label>'
  }).join('')||'<p>本栏暂无分组。</p>'
  const boxes=[...root.querySelectorAll('input')]
  const chosen=()=>boxes.filter(b=>b.checked).map(b=>+b.value)
  function count(){
   const n=chosen().length
   $('#rgCount').textContent='已选 '+n+' / '+cards.length+' 组'
   all.checked=n>0&&n===cards.length;all.indeterminate=n>0&&n<cards.length
   all.disabled=!cards.length
   for(const b of $$('#rgTools button'))b.disabled=!n
  }
  all.onchange=()=>{for(const b of boxes)b.checked=all.checked;count()}
  root.onchange=count;count()
  $('#rgModes').onclick=e=>{if(e.target.dataset.mode)reviewGroups(name,e.target.dataset.mode)}
  $('#rgTools').onclick=async e=>{
   const cmd=e.target.dataset.vote,ids=chosen()
   if(!cmd||!ids.length)return
   if(ids.length>1&&!await askInPage('将 '+ids.length+' 组'+(cmd==='accept'?'归入':'从核对中排除或移出')+'「'+name+'」？'))return
   const area=root.closest('.dialogbody');area.inert=true
   msg.textContent='正在更新分组…'
   try{
    await postLocal('/portraits',{cmd,groups:ids,label:name,rev:portraitData.rev})
    await reloadGroups()
    if(root.isConnected&&dialog.open){
     reviewGroups(name,mode)
     flash('已处理 '+ids.length+' 组')
    }
   }catch{msg.textContent='分组已变化或服务不可用，请关闭后刷新头像再试。'}finally{area.inert=false}
  }
 }
 async function reloadGroups(){
  await load()
  if(grid.isConnected){
   AI.names=portraitData.names
   AI.anonymous=Object.fromEntries(anonLinks().filter(x=>x[2]!=='review').map(([g,a])=>[portraitName(g),portraitName(a)]))
   AI.identity??={}
   aiUpdate(AI)
   fetch('/ai',{cache:'no-store'}).then(r=>r.json()).then(data=>{if(grid.isConnected&&data.clusterRev===portraitData.rev)aiUpdate(data)}).catch(()=>{})
  }
 }


 let groups=[]
 function paint(){
 if(!portraitData||!grid.isConnected)return
 const all=groupedFaces().sort((a,b)=>Math.max(...b.videos)-Math.max(...a.videos)),named=all.filter(g=>g.name).length,needle=portraitQ.trim().toLowerCase()
 groups=all.filter(g=>(portraitMode==='all'||(portraitMode==='named')===!!g.name)&&[g.name,...[...g.ids].map(portraitName)].some(n=>n.toLowerCase().includes(needle)))
 grid.bulkIds=groups.flatMap(g=>[...g.videos])
 $('#portraitStats').textContent=all.length+' 组 · '+named+' 组已命名 · '+new Set(portraitData.items.map(r=>r[2])).size+' 条视频检出人脸 · 已检查 '+portraitData.checked+' / '+portraitData.total+' 条视频的索引画面'
 const entry=$('#anonEntry'),links=anonLinks()
 entry.innerHTML=[['review','批量核对'],['auto','自动合并'],['verified','已确认合并']].map(([mode,t])=>'<button class="'+(mode==='review'?'primary':'line')+'" data-am="'+mode+'">'+t+' · '+links.filter(r=>r[2]===mode).length+' 组</button>').join('')
 entry.onclick=e=>{if(e.target.dataset.am)anonPanel(e.target.dataset.am)}

 grid.innerHTML=groups.slice(0,portraitLimit).map((g,i)=>'<article class="personCard" data-person="'+i+'"><button type="button" class="portraitView" aria-label="查看分组 '+esc(g.name||portraitName(g.shots[0][0]))+'">'+portraitImg(g.shots[0])+'<span>'+g.videos.size+' 条视频 · '+g.shots.length+' 帧</span></button><form><input aria-label="人物姓名" maxlength="48" autocomplete="off" placeholder="'+portraitName(g.shots[0][0])+'" value="'+esc(g.name)+'"><button type="submit">保存</button></form>'+(g.name?'<button class="rgOpen" type="button">核对 '+matched(g.name,'review').length+' 组 · 自动归入 '+matched(g.name,'auto').length+'</button>':'')+'</article>').join('')||'<p>没有符合条件的人物分组。</p>'
 grid.querySelectorAll('input').forEach((el,i)=>{const g=groups[i].shots[0][0];if(drafts.has(g))el.value=drafts.get(g)})
 if(groups.length>portraitLimit)grid.insertAdjacentHTML('beforeend','<button class="line" id="portraitMore">显示更多 · 余 '+(groups.length-portraitLimit)+' 组</button>')
 }
 async function load(){
 const res=await fetch('/portraits',{cache:'no-store'})
 if(!res.ok)throw Error()
 const data=await res.json()
 if(!grid.isConnected)return
 portraitData=data;paint()
 }
 const drafts=new Map()
 grid.oninput=e=>{const g=groups[e.target.closest('article').dataset.person];drafts.set(g.shots[0][0],e.target.value)}
 grid.onsubmit=async e=>{
 e.preventDefault()
 const f=e.target,g=groups[f.closest('article').dataset.person],label=f.querySelector('input').value.trim()
 if(label===g.name||f.inert)return
 if((!label||groupedFaces().some(x=>x.name===label))&&!await askInPage(label?'将这组头像与「'+label+'」合并展示？':'清除该组姓名并恢复原分组？'))return
 f.inert=true
 try{
 await postLocal('/portraits',{cmd:'name',groups:[...g.ids],previous:g.name,label,rev:portraitData.rev})
 drafts.delete(g.shots[0][0]);await reloadGroups()
 if(!grid.isConnected)return
 if(label&&matched(label,'review').length)reviewGroups(label)
 else flash(label?'已保存 · '+label+' · 自动归入 '+matched(label,'auto').length+' 组':'已清除姓名')
 }catch{flash('保存失败，请刷新头像后重试')}finally{f.inert=false}
 }
 grid.onclick=e=>{
 if(e.target.id==='portraitMore'){portraitLimit+=48;paint();return}
 if(e.target.closest('.rgOpen')){
  const name=groups[e.target.closest('article').dataset.person].name
  return reviewGroups(name,matched(name,'review').length?'review':matched(name,'auto').length?'auto':'confirmed')
 }
 const b=e.target.closest('.portraitView')
 if(!b)return
 const g=groups[b.closest('article').dataset.person]
 taskPage(g.name||portraitName(g.shots[0][0]),'<p>核对同组头像。点「回看」定位原视频，误归的人脸可单独拆出。</p><div id="faceShots"></div>',true)
 const shots=$('#faceShots')
 let count=0
 function more(){
 shots.querySelector('.faceMore')?.remove()
 shots.insertAdjacentHTML('beforeend',g.shots.slice(count,count+30).map((r,i)=>'<div class="teachRow" data-shot="'+(i+count)+'">'+portraitImg(r)+'<div>'+esc(find(r[2]).file)+'<small>'+tm(r[3])+' · '+portraitName(r[0])+'</small></div><button class="soft">回看</button>'+(g.shots.length>1?'<button class="splitFace">单独拆出</button>':'')+'</div>').join(''))
 count+=30
 if(count<g.shots.length)shots.insertAdjacentHTML('beforeend','<button class="faceMore">显示更多</button>')
 }
 more()
 shots.onclick=async e=>{
 const b=e.target.closest('button')
 if(!b)return
 if(b.classList.contains('faceMore'))return more()
 const [id,fid,v,t]=g.shots[+b.closest('.teachRow').dataset.shot]
 if(!b.classList.contains('splitFace'))return teachJump({v,t,fid:!t&&v>=100000?500000+v:fid})
 if(!await askInPage('将这一帧的人脸拆为独立的未命名分组？'))return
 b.disabled=true
 try{
 await postLocal('/portraits',{cmd:'split',groups:[id],fid})
 close();await load();aiUpdate(await (await fetch('/ai')).json());flash('已拆为独立分组')
 }catch{b.disabled=false;flash('请刷新头像核对拆分结果')}
 }
 }
 try{await load()}catch{if(grid.isConnected)$('#portraitStats').textContent='读取失败，请点刷新头像重试'}
}


function classify(){
 const seen=base.filter(a=>AI.seen[a.v]).length
 draw(stepTitle('按画面找素材','普通素材 '+compact(base.length)+' 条 · '+compact(base.filter(a=>aiIndex.get(a.v)?.length).length)+' 条有候选 · '+compact(base.length-seen)+' 条待识别 · '+compact((AI.face_ids||[]).filter(v=>videoMap.has(v)).length)+' 条已检查人物',btn('人物相册','go:people','people','line')+identityButton()+btn('刷新识别','aiRefresh','time','line')+btn('知识图谱','go:graph','graph','primary'))+
 '<div class="aiBar">'+input('aiQ','查找标签或人物名称',aiQuery,'search')+['全部',...aiKinds,'待识别','待核对'].map(s=>btn(s,['待识别','待核对'].includes(s)?'aiShow:'+s:'aiKind:'+s,'',s===aiKind?'soft':'line')).join('')+'</div><div id="aiResults"></div>'+banner('按画面自动归类，同一视频可以属于多类。进入分类并打开视频后，点「核对标签」核对候选、命名人物或跳到对应秒数。'))
 $('#aiQ').oninput=e=>{aiQuery=e.target.value;aiPage=0;aiResults()}
 aiResults()
}
function coverScore(t,v){
 const a=videoMap.get(v)
 if(!t?.[3]||!a)return -100
 const label=String(t[1]),source=[a.title,a.file,a.dir].join(' ')
 const clues={'机场':/机场|航班|候机|登机/,'航空旅行':/机场|飞机|航班|候机|登机/,'火车站':/车站|高铁|动车|站台|候车|列车/,'舞台表演':/演出|舞台|剧场|演唱会/,'卡通动画':/卡通|动漫|动画|插画/}
 const tags=aiIndex.get(v)||[],same=tags.filter(s=>s[3]===t[3]&&s!==t)
 const evidence=[source,...same.map(s=>s[1])].join(' ')
 const blank=/黑屏|空白画面/.test(label)
 return (t[5]==='manual'?90:t[4]==='yes'?60:0)+(source.includes(label)?30:clues[label]?.test(evidence)?12:0)+
  (t[2]>0&&t[2]<a.dur*.96?3:0)+(a.origin==='自摄'?2:0)+(tags[0]===t?2:0)-
  (!blank&&(/黑屏|片头|片尾|空白|字幕|预览|preview|screen.?record/i.test(source)||same.some(s=>/黑屏|空白画面/.test(s[1])))?15:0)-(AI.near[v]?1:0)
}
function rankCovers(bin){
 return [...bin].filter(([,t])=>t[3]).map(([v,t])=>[v,t,coverScore(t,v)]).sort((a,b)=>b[2]-a[2]||b[0]-a[0])
}
function coverPicker(key,offset=0){
 const items=rankCovers(aiBins.get(key)),code=encodeURIComponent(key)
 taskPage('选择封面 · '+key,'<p>只展示该分类的证据帧。选择保存在本浏览器。同一视频仅可手选为一类的封面，重选时其他分类恢复自动选择。</p>'+
 btn('恢复自动选择','aiSetCover:'+code+':0','','line')+
 '<div class="manageCovers">'+items.slice(offset,offset+18).map(([v,t])=>'<section>'+media(t[3])+'<b>'+esc(find(v).file)+'</b><small>'+tm(t[2])+' · '+(t[4]==='yes'?'已确认':'待核对')+'</small><div class="actions">'+btn('设为封面','aiSetCover:'+code+':'+v,'','soft')+btn('核对标签','aiManage:'+v,'','text')+'</div></section>').join('')+'</div>'+
 pagesAI(offset,18,items.length,'aiPickCover:'+code),true)
}
function aiResults(){
 const bins=[...aiBins].filter(([k])=>(aiKind==='全部'||k.startsWith(aiKind))&&k.toLowerCase().includes(aiQuery.toLowerCase())).sort((a,b)=>Math.max(...b[1].keys())-Math.max(...a[1].keys()))
 $('#aiResults').bulkIds=bins.flatMap(([,bin])=>[...bin.keys()])
 const pageBins=bins.slice(aiPage,aiPage+20),covers=new Map(),used=new Set(),frames=new Set()
 // Reserve manual covers first, then assign scarce categories before broad ones.
 for(const [k,bin] of [...pageBins].sort(([a,x],[b,y])=>Number(y.has(S.aiCovers?.[b]))-Number(x.has(S.aiCovers?.[a]))||x.size-y.size)){
  const saved=S.aiCovers?.[k]
  const pair=bin.has(saved)&&!used.has(saved)&&!frames.has(bin.get(saved)[3])?[saved,bin.get(saved)]:rankCovers(bin).find(([v,t])=>!used.has(v)&&!frames.has(t[3]))
  if(pair){covers.set(k,pair);used.add(pair[0]);frames.add(pair[1][3])}
 }
 $('#aiResults').innerHTML='<div class="aiCards">'+pageBins.map(([k,bin])=>{
 const [v,t]=covers.get(k)||[],code=encodeURIComponent(k)
 const n=[...bin.values()].filter(t=>t[4]!=='yes').length
 return '<section><button class="aiPreview" data-do="aiShow:'+esc(code)+'" aria-label="'+esc(k)+'">'+(t?media(t[3]):'<b>'+esc(k)+'</b>')+'<span>'+compact(bin.size)+' 条</span></button>'+
 '<div>'+btn(k,'aiShow:'+code,'','text')+btn('图谱','aiMap:'+code,'graph','plain')+'</div><div class="coverInfo"><small>'+(t?(v===S.aiCovers?.[k]?'手选':'证据帧')+' '+tm(t[2]):'暂无独立封面')+' · 待核对 '+n+'</small>'+btn('换封面','aiPickCover:'+code,'','text')+'</div></section>'
 }).join('')+'</div>'+(!bins.length?blank('暂无匹配的识别结果'):'')+pagesAI(aiPage,20,bins.length,'aiPage')
}
const pagesAI=(n,inc,total,act)=>'<div class="actions">'+(n?btn('上一页',act+':'+(n-inc),'','line'):'')+(n+inc<total?btn('下一页',act+':'+(n+inc),'','line'):'')+'</div>'
function buildDirs(){
 dirLookup=new Map()
 dirRoot={children:new Map(),ids:new Set()}
 for(const a of base){
  let p=dirRoot
  const abs=parentOf(a),parts=abs.split('/').filter(Boolean)
  const suffix=abs.startsWith('/Volumes/')?parts.slice(2):parts[0]===a.drive?parts.slice(1):parts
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
function actualDir(node){
 const sample=find(node.ids.values().next().value)
 if(!sample)return ''
 const root=node.path.split('/')[1],suffix=node.path.slice(root.length+1)
 if(/^[a-z]:$/i.test(root))return root+(suffix||'/')
 return (parentOf(sample).startsWith('/Volumes/')?'/Volumes/'+root:'')+suffix
}
function ruleList(){
 const rules=inventory.folderRules||[]
 taskPage('已排除文件夹','<p>恢复收录后，系统会重新检查该目录。已单独排除的子目录仍保持排除。</p>'+
 (rules.map(r=>block(r.path.split('/').pop()+' · '+r.count+' 条视频',r.path+(r.parent?'　上级目录仍被排除 · '+r.parent:''),btn('恢复收录','ruleRestore:'+encodeURIComponent(r.path),'','line'))).join('')||'<p>暂无已排除文件夹</p>'),true)
}
function ruleConfirm(path,restore){
 const node=[...dirLookup.values()].find(n=>actualDir(n)===path)
 const entry=inventory.folderRules?.find(r=>r.path===path)
 const label=restore?'恢复收录':'排除此文件夹'
 taskPage(label,'<p style="overflow-wrap:anywhere">'+esc(path)+'</p><p>'+
 (restore?(entry?.parent?'上级目录仍被排除。恢复上级后才会重新收录此目录。':'将恢复之前的索引，并在硬盘在线时扫描新增视频。'):
 '此目录和全部子目录将停止收录。目录树中现有 '+(node?.ids.size||0)+' 条视频，相关工程资源也将隐藏。硬盘文件不会移动或删除，可在「已排除文件夹」恢复。')+
 '</p><div class="actions">'+btn('取消','close','','line')+btn(restore?'确认恢复':'确认排除',(restore?'ruleYesRestore:':'ruleYesExclude:')+encodeURIComponent(path),'','primary')+'</div>')
}
async function ruleChange(path,exclude){
 taskPage('正在更新目录','<p style="overflow-wrap:anywhere">'+esc(path)+'</p>')
 try{
  await postLocal('/folder-rule',{path,exclude})
  close()
  await ingest.poll()
  flash(exclude?'已排除文件夹，原文件已保留':'已解除该目录的排除规则')
 }catch{close();flash('更新失败，请重新查看排除列表')}
}
icons.folders=icons.folder
function foldersView(){
 const current=dirLookup.get([...dirOpen].at(-1))||dirRoot
 const path=[]
 for(let d=current;d&&d!==dirRoot;d=d.parent)path.unshift(d)
 const crumbs='<nav class="manageCrumbs" aria-label="目录位置">'+btn('全部硬盘','aiBrowse:','folder','text')+
  path.map(n=>'<span>/</span>'+btn(n.label,'aiBrowse:'+encodeURIComponent(n.path),'','text')).join('')+'</nav>'
 const rows=[...current.children.values()].sort((a,b)=>Math.max(...b.ids)-Math.max(...a.ids))
 const actions=node=>btn('查看 '+compact(node.ids.size)+' 条视频','aiDir:'+encodeURIComponent(node.path),'','line')+
   (node.parent===dirRoot?'':btn('排除文件夹','ruleExclude:'+encodeURIComponent(actualDir(node)),'','text'))
 draw(stepTitle('素材目录','按硬盘逐级查看。视频数量包含子目录，排除目录会隐藏库内记录并保留原件。',
   btn('入库规则','aiRules','','line')+btn('已排除文件夹 ('+(inventory.folderRules?.length||0)+')','ruleList','','line'))+
  '<section id="manageDirectory">'+crumbs+(current===dirRoot?'':block(current.label,actualDir(current)||current.path,btn('返回上级','aiBrowse:'+encodeURIComponent(current.parent.path||''),'','text')+actions(current)))+
  (rows.map(n=>'<div class="row"><div>'+btn(n.label,(n.children.size?'aiBrowse:':'aiDir:')+encodeURIComponent(n.path),'folder','manageDirName')+'<p>'+(n.children.size?n.children.size+' 个子目录':'当前目录')+'</p></div><div class="actions">'+actions(n)+'</div></div>').join('')||blank('暂无子目录'))+'</section>')
}
function redrawDirs(){if(tab==='folders')foldersView()}

function aiRules(){
 taskPage('视频入库规则','<p class="autoSyncInfo alert">'+esc(ingest.message())+'</p>'+block('1　检查原文件','服务启动、接入本地硬盘或有新视频时自动检测，写入稳定后校验视频轨。排除系统缓存、隐藏文件和仅云端文件。同名相机代理随原片关联。')+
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
 aiAudit=await (await fetch('/compare')).json();setComparisonTotal(aiAudit)
 if(tab!=='duplicates')return
 if(!aiDup)aiDup=!aiAudit.groups.length&&aiAudit.versions.length?'versions':'groups'
 draw(stepTitle('重复与版本',comparisonSummary(aiAudit)+' · 只读核对 · '+compact(aiAudit.checked)+' / '+compact(aiAudit.todo)+' 个同大小文件已校验 · '+compact(aiAudit.extra)+' 份额外副本 · 合计 '+aiSize(aiAudit.bytes),btn('刷新','go:duplicates','time','line')+btn('前往视频清理','go:cleanup','cleanup','line'))+
 banner('完全重复按整个文件的 SHA-256 确认。每组第一条为建议保留项，先核对工程引用和备份用途。疑似历史版本按同目录、版本后缀和相近时长筛选。此页仅供核查。需要处理硬盘文件时，请前往视频清理，按重复组重新选择，历史版本只能逐份核对。')+
 '<div class="aiBar">'+btn('完全重复 · '+compact(aiAudit.groups.length),'aiDup:groups','','line')+btn('同目录副本','aiDup:same','','line')+btn('疑似历史版本 · '+aiAudit.versions.length,'aiDup:versions','','line')+orderSelect('dupSort',dupSort)+input('dupQ','搜索完整路径或文件名',aiDupQ,'search')+'</div><div id="dupRows"></div>')
 $('#dupSort').onchange=e=>{dupSort=e.target.value;aiDupPage=0;dupRows()}
 $('#dupQ').oninput=e=>{aiDupQ=e.target.value;aiDupPage=0;dupRows()};dupRows()
 }catch{if(tab==='duplicates')draw(blank('暂时无法读取本机对比结果'))}
}
let dupSort='最新添加'
function dupRows(){
 const ver=aiDup==='versions'
 $$('[data-do^="aiDup:"]').forEach(el=>el.className=el.dataset.do==='aiDup:'+aiDup?'soft':'line')
 const filtered=(ver?aiAudit.versions.map(g=>[0,g,'']):aiAudit.groups).filter(([,g])=>g.every(v=>videoMap.has(v))&&(aiDup!=='same'||g.slice(1).some(v=>parentOf(find(v))===parentOf(find(g[0]))&&!parentOf(find(v)).includes('/Library/')))&&g.some(v=>(parentOf(find(v))+'/'+find(v).file).toLowerCase().includes(aiDupQ.toLowerCase())))
 filtered.sort(([,a],[,b])=>shelfCompare(dupSort,Math.max(...a),Math.max(...b),find(a[0]).file,find(b[0]).file))
 const reason=videoReferences()
 $('#dupRows').innerHTML='<p>'+filtered.length+' 组 · 按'+dupSort.replace('排序','')+'排序</p>'+(!filtered.length?blank('暂无匹配的分组',aiDupQ?btn('清空搜索','aiResetDup','','line'):''):'')+filtered.slice(aiDupPage,aiDupPage+6).map(([size,g,h])=>'<section class="aiDup"><h3>'+g.length+' 份 · '+(ver?'按修改时间从新到旧':'额外占用 '+aiSize(size)+' · SHA-256 '+h.slice(0,12)+'…')+'</h3>'+g.map((v,i)=>{
 const a=find(v),p=parentOf(a),used=reason(v)
 const status=used?'受保护 · '+used:p.includes('/Library/')?'应用目录，保留':ver?(i?'旧版候选，需对看':'修改时间最新'):!i?'建议保留':p===parentOf(find(g[0]))?'同目录副本':'核对备份用途'
 return '<div class="aiFile">'+media(a.id)+block(a.file,p+' · '+tm(a.dur)+' · '+a.w+'×'+a.h+' · '+aiSize(a.size)+(aiAudit.times?.[v]?' · '+new Date(aiAudit.times[v]).toLocaleString('zh-CN'):''),tag(status)+btn('查看','vxOpen:'+v,'play','text'))+'</div>'
 }).join('')+'</section>').join('')+pagesAI(aiDupPage,6,filtered.length,'aiDP')
}
async function aiAction(act){
 const [cmd,x,y,z]=act.split(':'),v=+x,t=AI.tags[v]?.[+y]
 const key=decodeURIComponent(x||'')
 switch(cmd){
 case 'aiBrowse':dirOpen.clear();if(key)dirOpen.add(key);foldersView();scrollTo(0,0);return
 case 'aiDir':return openDirectory(key)
 case 'aiPickCover':return coverPicker(key,+y||0)
 case 'aiSetCover':{
  if(+y&&!aiBins.get(key)?.has(+y))return flash('证据帧已变化，请重新选择')
  S.aiCovers??={}
  if(+y){
   for(const other in S.aiCovers)if(S.aiCovers[other]===+y)delete S.aiCovers[other]
   S.aiCovers[key]=+y
  }
  else delete S.aiCovers[key]
  close();save('更新分类封面');return aiResults()}

 case 'aiShow':case 'aiClear':
  go('all')
  if(cmd==='aiShow')aiFilter=key
  return render()
 case 'aiMap':vxMode=key.split(' · ')[0];if(!aiModes.includes(vxMode))vxMode='内容';vxPick=vxOffset=vxLocal=0;vxSimilar=null;vxSearch=key;vxFilter='';return go('graph')
 case 'aiKind':aiKind=x;aiPage=0;return classify()
 case 'aiPage':aiPage=v;aiResults();return scrollTo(0,0)
 case 'aiResetDup':aiDupQ='';aiDupPage=0;$('#dupQ').value='';return dupRows()
 case 'aiDup':aiDup=x;aiDupPage=0;return dupRows()
 case 'aiDP':aiDupPage=v;dupRows();return scrollTo(0,0)
 case 'aiRules':return aiRules()

 case 'aiPortraits':return people()
 case 'aiPeople':return identityReview()
 case 'aiPeopleAuto':return identityReview('auto')
 case 'aiManage':return aiPanel(v)
 case 'aiName':return taskPage('命名 '+t[1],field('确认同组人物后填写名称，留空可恢复原编号',input('aiName','人物名称',AI.names[t[1]]||''))+btn('保存名称','aiRename:'+v+':'+y,'check','primary')+btn('取消','aiManage:'+v,'','plain'))
 case 'aiSeek':return openAsset(frame(find(v),t[3],t[2]),t[2],undefined,true)
 case 'aiScan':{
  try{
   await postLocal('/ai-edit',{cmd:'scan'})
   if($('#aiScan'))$('#aiScan').textContent='补扫已提交。可返回列表，新增视频会自动出现。'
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

icons.people='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4a4 4 0 0 1 0 7M22 21v-2a4 4 0 0 0-3-3.87';icons.classify=icons.organize;icons.duplicates=icons.copy
