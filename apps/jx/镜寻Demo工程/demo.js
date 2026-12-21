'use strict'
const {base,images,req,tests,songs,sings}=DATA, $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], live=!false/*LL_EXAMPLE*/&&location.protocol==='http:'&&location.hostname==='127.0.0.1'
const icons={all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',star:'M12 3l3 6 6.6 1-4.8 4.5 1.2 6.4-6-3-6 3 1.2-6.4L2.4 10 9 9Z',web:'M21 12a9 9 0 11-18 0 9 9 0 1118 0M3 12h18M12 3Q4 12 12 21Q20 12 12 3',stack:'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',basket:'M3 8h18l-2 12H5zM8 8l3-5M16 8l-3-5M10 12v4M14 12v4',disk:'M3 15l3-11h12l3 11v5H3zM3 14h18M16 17h1',script:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h4',settings:'M3 6h4m4 0h10M3 18h10m4 0h4M3 12h11m4 0h3M7 6a2 2 0 104 0 2 2 0 10-4 0M14 12a2 2 0 104 0 2 2 0 10-4 0M13 18a2 2 0 104 0 2 2 0 10-4 0',plus:'M12 4v16M4 12h16',close:'M5 5l14 14M19 5L5 19',menu:'M3 5h18M3 12h18M3 19h18',search:'M17 10a7 7 0 11-14 0 7 7 0 1114 0M15 15l6 6',spark:'M10 4q1 9 8 9-7 1-8 9-1-8-8-9 7 0 8-9ZM19 2q.4 4 4 4-3.6.5-4 4-.5-3.5-4-4 3.5 0 4-4Z',list:'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',play:'M7 4l13 8-13 8z',copy:'M9 8h11v13H9zM15 5V3H4v13h2',folder:'M3 6a2 2 0 012-2h5l2 3h7a2 2 0 012 2v9a2 2 0 01-2 2H5z',image:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h.1',add:'M5 4h14v16l-7-4-7 4zM9 10h6M12 7v6',link:'M9 8l3-3a5 5 0 017 7l-3 3M8 9l-3 3a5 5 0 107 7l3-3M8 16l8-8',right:'M9 5l7 7-7 7',check:'M4 12l5 5L20 6',down:'M12 3v12M6 10l6 6 6-6M4 17v4h16v-4',time:'M21 12a9 9 0 11-18 0 9 9 0 1118 0M12 7v5l3 2',film:'M3 5h18v14H3zM7 5v14M17 5v14M3 10h4M17 10h4M3 14h4M17 14h4',expand:'M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5',note:'M4 4h16v13l-4 4H4zM8 9h8M8 13h5',people:'M16 20v-2a6 5 0 00-13 0v2M13 7a3.5 3.5 0 11-7 0 3.5 3.5 0 117 0M16 4q6 3 0 6M18 14q4 1 3 6'}
const icon=k=>k?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>':''
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>'&#'+m.charCodeAt(0)+';'),btn=(name,act,ic='',cl='',tip='')=>'<button type="button" data-do="'+esc(act)+'" class="'+cl+'" title="'+esc(tip||name)+'" aria-label="'+esc(tip||name)+'">'+icon(ic)+esc(name)+'</button>',tag=(t,c='')=>'<span class="tag '+c+'">'+esc(t)+'</span>',opts=(l,v)=>l.map(t=>'<option '+(t===v?'selected':'')+'>'+esc(t)+'</option>').join('')
const tm=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].slice(t>=3600?0:1).map(n=>String(n).padStart(2,'0')).join(':'),key=a=>a.v+'-'+a.id+(a.evidenceTime!=null?'-at'+a.evidenceTime:a.markId?'-'+a.markId:''), img=id=>images[id]||(live?'/thumb?id='+Number(id):''),media=(i,cl='')=>'<img class="'+cl+'" src="'+img(i)+'" loading="lazy" alt="">'

const llKey='ll.sandbox.jx',llDemo=false/*LL_EXAMPLE*/
function llBar(reset,extra=''){
 const b=document.getElementById('ll-seed')||document.body.insertBefore(document.createElement('div'),document.body.firstChild)
 b.style.cssText='padding:10px;display:flex;gap:9px;flex-wrap:wrap;align-items:center;font:14px system-ui;position:relative;z-index:5;flex:none;grid-column:1/-1'
 b.innerHTML=(llDemo?'脱敏演示 · 修改仅保存在本机 <button type="button" id="ll-reset">恢复演示数据</button>':'个人空间')+'<button type="button" id="ll-mode">'+(llDemo?'使用我的数据':'体验演示数据')+'</button>'+(llDemo?extra:'')
 b.querySelector('#ll-mode').onclick=()=>{location.href='http://127.0.0.1:'+(Number(location.port)+(llDemo?-10000:10000))+'/'}
 if(llDemo)b.querySelector('#ll-reset').onclick=async e=>{try{await reset();location.reload()}catch(err){e.target.textContent='恢复失败 · 重试'}}
}

async function llClips(){
 return Promise.all([["fx0.mp4", "AI 响应汇入", "shotcraft-ai-stream-response"], ["fx1.mp4", "骨架装配落字", "shotcraft-assemble-then-type-flyin"], ["fx2.mp4", "对焦框轮换", "shotcraft-avatar-bracket-carousel"], ["fx3.mp4", "分环生长染色", "shotcraft-avatar-grid-radial-build-colorize"], ["fx4.mp4", "空间步进演示", "shotcraft-basic-3d-scene"], ["fx5.mp4", "递进硬切串", "shotcraft-beat-cut-accelerando"], ["fx6.mp4", "逐词模糊入场", "shotcraft-blur-slide"], ["fx7.mp4", "底推换章", "shotcraft-bottom-push-stack-wipe"]].map(async ([file,title,id])=>{
  const r=await fetch('/media/'+file)
  if(!r.ok)throw Error('读取素材失败')
  return new File([await r.blob()],'动效 · '+title+' · '+id+'.mp4',{type:'video/mp4'})
 }))
}

const storage=(llDemo?'llsample.':'')+'jingxun-demo-20261213-v2', init={stars:{},notes:[],links:[],flags:{},rights:{},projects:['旅行项目'],project:'旅行项目',cuts:[],used:[],queries:[],feedback:[],review:{},draft:'',locked:{},picks:{},avoid:{},archives:[],offline:[],labels:{},tasks:{},sort:'推荐顺序',log:[]}
let S=JSON.parse(JSON.stringify(init))
try{Object.assign(S,JSON.parse(localStorage.getItem(storage)||'{}'))}catch(e){}
let tab='all',layout='all',hits=[],query='',scope='全部来源',orient='全部画幅',duration='全部时长',permit='全部状态',page=18,sel=null,view='证据',range=[0,0],project=()=>S.cuts.filter(c=>c.project===S.project),pending=0,notice='',moreFilters=false,loop=false,proxy=false,chosen=null,dialog=$('#modal'),temp=[],focusId='',draftRows=[],statusTimer,activeReq='',rdFilter='',rdSearch='',flagFilter='',sort=S.sort,assetDir='',basketMode=false,aiError=false
const inventory=(!llDemo&&window.JXC)||{notes:{},items:[],points:{},status:{}}
function fromCatalog([v,file,path,drive,size,dur,w,h,codec,proxy]){
 const id=500000+v,dir=path.split('/').pop()
 return {v,file,path,dir,drive,size,dur,w,h,codec,proxy,id,t:0,origin:'本机',title:file.replace(/\.[^.]+$/,''),tags:dir,frames:[[id,0],...(inventory.points[v]||[])]}
}
for(const row of inventory.items)base.push(fromCatalog(row))
const videoMap=new Map(base.map(a=>[a.v,a]))
const everyone=()=>[...temp,...base],find=v=>videoMap.get(+v)||temp.find(a=>a.v==v)||trackMap.get(Number(v)),offline=a=>!a||(!live&&S.offline.includes(a.drive)),stamp=a=>a.file+' @ '+tm(a.t),occupied=a=>S.used.some(c=>c.v===a.v&&a.t>=c.a&&a.t<c.b)
$('#jumpMain').onclick=()=>{document.body.classList.remove('showmenu');$('main').focus()}
function flash(msg){const el=$('#hint');(dialog.open?dialog:document.body).append(el);el.hidden=false;el.textContent=msg;clearTimeout(statusTimer);statusTimer=setTimeout(()=>el.hidden=true,2700)}
function save(note=''){if(note)S.log.unshift([new Date().toLocaleString('zh-CN'),note]);S.log=S.log.slice(0,100);try{localStorage.setItem(storage,JSON.stringify(S))}catch(e){flash('本次未能持久化，请导出备份')}}
function close(){if($('#hint'))document.body.append($('#hint'));dialog.close();dialog.innerHTML=''}
function popup(title,body,wide=false){close();dialog.className=wide?'wide':'';dialog.innerHTML='<div class="dialogtop"><h2 id="modalTitle">'+esc(title)+'</h2>'+btn('','close','close','plain','关闭')+'</div><div class="dialogbody">'+body+'</div>';dialog.showModal()}
function field(label,h){return '<label class="field"><span>'+esc(label)+'</span>'+h+'</label>'}
function input(id,pl='',val='',ty='text'){return '<input autocomplete="off" name="'+id+'" '+(ty==='search'&&pl?'aria-label="'+esc(pl)+'" ':'')+'id="'+id+'" type="'+ty+'" placeholder="'+esc(pl)+'" value="'+esc(val)+'">'}
function block(title,sub,actions=''){return '<div class="row"><div><b>'+esc(title)+'</b><p>'+esc(sub)+'</p></div><div class="actions">'+actions+'</div></div>'}
const banner=(str)=>'<p class="alert">'+esc(str)+'</p>',blank=(s,extra='')=>'<div class="blank">'+esc(s)+'<br>'+extra+'</div>'
const views={cleanup:'视频清理',classify:'AI 分类',duplicates:'重复与版本',graph:'知识图谱',all:'全部素材',star:'收藏镜头',web:'网络收集',organize:'目录与标签',music:'音乐素材',stack:'专题与笔记',basket:'项目选片',script:'文案配画面',disk:'硬盘与任务',settings:'功能地图',note:'研发记录'}
function nav(){
 const n=(id,count='')=>'<button class="nav '+(tab===id?'on':'')+'" data-do="go:'+id+'">'+icon(id)+views[id]+'<small>'+count+'</small></button>'
 $('#links').innerHTML='<div class="navs">'+n('all',everyone().length)+n('graph')+(live?n('classify')+n('cleanup')+n('duplicates'):'')+n('star',Object.keys(S.stars).length)+n('web',S.links.length+Number(videoMap.has(65)))+n('organize')+n('music',tracks.length)+n('stack',S.notes.length||'')+'<div class="group">创作</div>'+n('basket',project().length)+n('script')+(live?aiTree()+(videoMap.has(65)?'<div class="group">常用目录</div>':''):'<div class="group">素材目录</div>')+(videoMap.has(65)?['旅拍','旅拍补充','MusicExample']:[]).map((s,i)=>'<button data-do="dir:'+i+'" class="nav folder '+(assetDir===s?'on':'')+'">'+icon('folder')+s+'</button>').join('')+'</div><div class="navfoot">'+n('disk')+n('settings','75')+n('note')+'<div class="state"><i></i>'+(live?'<button id="autoSync" data-do="aiRules">'+ingest.stateText()+'</button>':'离线快照')+' · 独立数据</div></div>'
 $('#head').innerHTML=btn('','menu','menu','mobile plain','展开导航')+(cursor?btn('返回','jxBack','','line jxBack'):'')+'<h1>'+esc(assetDir||views[tab])+'</h1><div class="actions">'+btn('存链接','link','link','line')+btn('添加素材','import','plus','primary')+'</div>'
}
function go(t){graphObserver?.disconnect();aiFolder=aiFilter='';localDrive='';orgResetFilters();pending++;tab=t;assetDir='';sel=null;query='';hits=[];notice='';scope='全部来源';orient='全部画幅';duration='全部时长';permit='全部状态';view='证据';page=18;moreFilters=false;document.body.classList.remove('showmenu');close();render();scrollTo(0,0);if(t==='disk'&&live)videoAction('vxProgress')}
function render(){nav();const main=$('main');main.className='';main.innerHTML='';if(['all','star'].includes(tab))library();else{main.innerHTML='<div class="inner" id="body"></div>';({cleanup,classify,duplicates,graph,music,organize,web,stack,basket,script,disk,settings,note})[tab]()}}
function frame(a,id,t,extra={}){
 // A fresh search may see a time point indexed after this tab opened.
 if(a.path&&id>=1000000&&!a.frames.some(x=>x[0]===id)){
  a.frames.push([id,t]);a.frames.sort((x,y)=>x[1]-y[1])
 }
 return {...a,id,t,...extra}
}
function getByKey(k){if(!k)return;const cue=k.match(/^(\d+-\d+)-at([\d.]+)$/);if(cue){let a=getByKey(cue[1]);return a&&{...a,t:+cue[2],evidenceTime:+cue[2]}}if(k.split("-")[2])return markedFrame(k);let [v,id]=k.split('-').map(Number),a=find(v);if(!a)return;let f=a.frames.find(x=>x[0]===id);let special={237:'街边小桌与食物',64:'摊主在铁板上制作小吃',2103:'男子用筷子吃饭',2116:'室内进食',377:'老街与店面',318:'街边建筑',243:'桥边行人'}
 return f?frame(a,id,f[1],{title:special[id]||(v===65?songs[id-4000]:a.title)}):a}
function rights(a){const u=S.rights[S.project+'|'+a.v];return u&&(!u.until||u.until>=new Date().toLocaleDateString('sv-SE'))?u.status:'待核实'}
function homeItems(){
 let items=query?hits:everyone()
 if(tab==='star')items=query?items.filter(a=>S.stars[key(a)]):Object.keys(S.stars).reverse().map(getByKey).filter(Boolean)
 items=items.filter(a=>(!assetDir||(assetDir==='MusicExample'?a.v===65:a.dir===assetDir))&&(scope==='全部来源'||scope===a.origin||scope==='网络'&&S.links.some(l=>l.bound===a.v))&&(orient==='全部画幅'||orient===(a.w>a.h?'横屏':'竖屏'))&&(duration==='全部时长'||(duration==='短于 1 分钟'?a.dur<60:a.dur>=60))&&(permit==='全部状态'||(permit==='已使用'?occupied(a):permit==='未记录使用'?!occupied(a):rights(a)===permit)))
 if(aiFolder||aiFilter)items=items.filter(aiResult).map(a=>aiFilter&&!query?aiEvidence(a):a)
 if(localDrive)items=items.filter(a=>a.drive===localDrive)
 if(Object.values(orgFilter).some(Boolean)){
 const pass=new Set(orgRows().filter(r=>r.a&&matches(r,orgFilter)).map(r=>r.a.v))
 items=items.filter(a=>pass.has(a.v))
 }
 if(sort==='时长优先')items=items.slice().sort((a,b)=>b.dur-a.dur)
 if(sort==='文件名')items=items.slice().sort((a,b)=>a.file.localeCompare(b.file))
 return items
}
function library(){
 const list=homeItems(),a=sel
 let chips=['晚上在贵阳街头吃东西的画面','铁板上做小吃','Billie Jean','戴眼镜的人吃饭']
 $('main').innerHTML='<div class="searchZone"><form id="finder">'+icon('spark')+'<input aria-label="查找镜头" id="q" name="q" autocomplete="off" maxlength="180" value="'+esc(query)+'" placeholder="描述一个画面、输入台词或文件名…" autocomplete="off">'+(query?btn('','clear','close','plain','清空搜索'):'')+btn('','image','image','plain','上传参考图，以图搜镜头')+'<button class="primary" type="submit">'+icon('search')+'搜索</button></form><div class="chips"><span>试试看</span>'+chips.map((s,i)=>btn(s,'suggest:'+i)).join('')+(S.queries.length?btn('保存的搜索','saved','time'):'')+'</div></div>'+
 '<div class="work '+(a?'selected':'')+'"><div class="results"><div class="tool"><b>'+(query?'镜头结果':'素材')+'</b><span>'+list.length+' '+(query?'个时间点':'项')+'</span><div class="actions">'+(query?btn('保存','keep','add','plain')+btn('评价','extra:quality','','plain'):'')+btn('筛选','filter','settings',moreFilters?'soft':'plain')+'<select aria-label="排序" id="sort">'+opts(['推荐顺序','时长优先','文件名'],sort)+'</select><div class="pair">'+['all','list'].map(i=>btn('','layout:'+i,i,layout===i?'on':'',i==='all'?'网格':'列表')).join('')+'</div></div></div>'+
 driveBar()+ (moreFilters?'<div class="filters">'+[['origin',['全部来源','自摄','网络','本机','AI 生成','未知'],scope],['orient',['全部画幅','横屏','竖屏'],orient],['duration',['全部时长','短于 1 分钟','1 分钟以上'],duration],['permit',['全部状态','已确认可用','待核实','仅参考','受限','已使用','未记录使用'],permit]].map(([id,l,v])=>'<select aria-label="'+l[0]+'" id="'+id+'">'+opts(l,v)+'</select>').join('')+orgFilters()+btn('清除','unfilter','','plain')+'</div>':'')+
 searchClauses(query)+musicResults()+orgResults()+ (notice?'<div class="notice">'+esc(notice)+(query.includes('晚上')?btn('放宽夜晚','relax','','text'):'')+'</div>':'')+
 '<div class="grid '+layout+'">'+(list.length?list.slice(0,page).map(card).join(''):blank(query?'当前条件无可显示结果，试试其他描述或放宽筛选。':'还没有符合条件的素材。',btn('查看全部素材','go:all','','line')))+'</div>'+(page<list.length?'<div class="center">'+btn('显示更多 · 还有 '+(list.length-page)+' 项','more','','line')+'</div>':'')+'</div>'+(a?'<section id="inspect"></section>':'')+'</div>'
 $('#finder').onsubmit=e=>{e.preventDefault();checkpoint();lookup($('#q').value)}
 if(a)inspect()
}
function card(a){
 let k=key(a),st=S.stars[k],isWeb=a.v===65,pc=a.h>a.w
 return '<article class="tile '+(key(sel||{})===k?'picked':'')+'"><button class="shot '+(pc?'portrait':'')+'" data-do="open:'+k+'" aria-label="'+esc(a.title)+'">'+(a.audio?icon('time'):media(a.id))+'<span class="time">'+icon('play')+tm(a.t)+'</span><span class="dur">'+tm(a.dur)+'</span>'+(offline(a)?'<span class="offline">离线</span>':'')+'</button>'+btn('','star:'+k,'star','heart '+(st?'gold':''),st?'取消收藏':'收藏镜头')+'<button class="desc" data-do="open:'+k+'"><b>'+esc(a.title)+'</b><small>'+esc(a.origin)+'<i></i>'+esc(isWeb?'MusicExample':a.file.replace(/DJI_\d+_/,'DJI ').replace('_D.MP4',''))+'<i></i>'+esc(a.h>a.w?'竖屏':a.dir)+'</small>'+(a.why?'<span class="why">'+esc(a.why)+'</span>':'')+'</button>'+(layout==='all'?aiBits(a,true):'')+'</article>'
}
function localSearch(q){
 const s=q.toLowerCase(),out=[]
 const add=(v,id,t,why,title)=>{const a=find(v);if(a)out.push(frame(a,id,t,{why,title:title||a.title}))}
 for(const [j,song] of songs.entries())if((song+' '+sings[j]+' 街访 歌曲 前奏').toLowerCase().includes(s)){
 const a=find(65);add(65,...a.frames[j],'歌单笔记 · '+sings[j],song)}
 for(const a of everyone())if([a.title,a.tags,a.file,a.dir,S.labels[a.v],a.url].join(' ').toLowerCase().includes(s))out.push({...a,why:'标题、文件或标签'})
 for(const m of S.notes)if(m.text.toLowerCase().includes(s)&&getByKey(m.key))out.push({...getByKey(m.key),why:'个人笔记'})
 return [...descriptionHits(s),...orgHits(q),...out,...aiHits(s)]
}
async function lookup(q){
 q=q.trim();const token=++pending;sel=null;query=q;page=18;hits=[];notice=''
 if(!q){library();return}
 let local=localSearch(q);hits=unique(local);notice=live?'正在本地分析画面…':'离线关键词检索 · 启动本机服务可用图文模型'
 library()
 if(live)try{
 const r=await (await fetch('/search?q='+encodeURIComponent(q))).json();if(token!==pending)return
 let remote=r.items.filter(x=>videoMap.has(x.vid)).map(x=>frame(find(x.vid),x.id,x.t,{title:x.labels.join(' · ')||find(x.vid).title,why:'相似画面 · 请回看确认'}))

 hits=annotate(unique([...(r.evidence||[]).map(textHit).filter(Boolean),...local,...remote]),q);notice='本地模型与库内文字 · 按相关度展示候选，需回看确认。'
 }catch{notice='模型暂不可用，已保留关键词匹配。'}
 if(token!==pending)return
 if(clausesFor(q).length&&notice.startsWith('本地模型'))notice='按同一帧的画面标签和目录线索排序。时间、地点与动作请回看核实。'
 if(sel){
  const old=$('#inspect')
  if(old){
   const marker=$('.notice')
   if(marker)marker.innerHTML=esc(notice)+(query.includes('晚上')?btn('放宽夜晚','relax','','text'):'')
   const list=homeItems();$('.grid').innerHTML=list.slice(0,page).map(card).join('')
   $('.tool>span').textContent=list.length+' 个时间点'
   if(page<list.length&&!$('[data-do="more"]'))$('.grid').insertAdjacentHTML('afterend','<div class="center">'+btn('显示更多','more','','line')+'</div>')
  }
  return
 }
 library()
}
function unique(list){const seen=new Set();return list.filter(a=>{if(seen.has(key(a)))return false;seen.add(key(a));return true})}
function openAsset(a,start,end,play=false){
 if(!a)return flash('此记录需重新关联本地文件')
 if(trackMap.has(a.v))return musicOpen(a.v,start??0,end??null)
 if(!['all','star'].includes(tab))go('all');close();sel=a;range=[start??a.t,end??a.markEnd??Math.min(a.t+4,a.dur)];view='证据';proxy=!!a.proxy&&aiProxy.has(a.v);loop=false;render()
 if(live&&!a.local&&!a.still&&!a.audio){
  const el=document.createElement('video');el.preload='metadata';el.playsInline=true;el.hidden=true
  el.src=playURL(a,false);$('#stage').append(el)
 }
 if(innerWidth<=900)scrollTo(0,0)
 if(play)startVideo()
}
function inspect(){
 const a=sel,root=$('#inspect'),k=key(a),f=a.frames.filter(x=>live||images[x[0]]),idx=Math.max(0,f.findIndex(x=>x[0]===a.id)),strip=f.slice(Math.max(0,idx-4),idx+5)
 root.innerHTML='<div class="inspectHead"><b>'+esc(a.title)+'</b>'+btn('','back','close','plain','关闭详情')+'</div><div class="stage" id="stage">'+(a.audio?icon('time'):media(a.id))+(a.still?'':btn('','play','play','big','从选中时间播放'))+'<span>'+tm(a.t)+' / '+tm(a.dur)+'</span></div><div class="mediaTools">'+btn('相似镜头','sim:'+a.id,'image','plain')+(a.proxy?btn(proxy?'切换原片':'切换代理','proxy','film','plain'):'')+btn('复制定位','copy','copy','plain')+(!a.local?btn('说明','vxEdit:'+a.v,'note','plain','个人说明'):'')+'</div>'+
 locateButtons(a)+'<div class="timeline">'+strip.map(([id,t])=>'<button class="'+(id===a.id?'now':'')+'" data-do="jump:'+id+'">'+media(id)+'<span>'+tm(t)+'</span></button>').join('')+'</div>'+
 (a.still?'':'<div class="trim"><div class="track"><div id="band"></div></div><div class="row"><div>'+btn('I','in','','key','设入点')+'<input id="tin" aria-label="入点秒数" type="number" min="0" step=".01" value="'+range[0]+'"></div>→<div>'+btn('O','out','','key','设出点')+'<input id="tout" aria-label="出点秒数" type="number" min=".01" step=".01" value="'+range[1]+'"></div><small id="span"></small>'+btn('循环','loop','','plain')+'</div></div>')+
 '<div class="insert">'+btn('加入选片 · '+S.project,'addcut','plus','primary')+btn('','star:'+k,'star','line '+(S.stars[k]?'gold':''),'收藏此帧')+'</div><div class="tabs">'+(a.local?['证据','来源','笔记','分析']:['证据','标签','来源','笔记','分析']).map(t=>btn(t,'detail:'+t,'',view===t?'on':'')).join('')+'</div><div id="detail"></div>'
 drawRange();detail()
 const active=$('.timeline .now');if(active)active.parentNode.scrollLeft=active.offsetLeft-active.parentNode.offsetLeft-active.parentNode.clientWidth/2+41
}
function drawRange(){
 if(!$('#tin'))return
 range=[$('#tin').valueAsNumber,$('#tout').valueAsNumber];let [a,b]=range
 const valid=a>=0&&a<b&&b<=sel.dur
 $('#span').textContent=valid?(b-a).toFixed(2)+' 秒':'超界'
 $('#band').style.cssText=valid?'left:'+100*a/sel.dur+'%;width:'+Math.max(1,100*(b-a)/sel.dur)+'%':'width:0'
}
function detail(){
 const a=sel,t=$('#detail'),notes=S.notes.filter(m=>m.v===a.v)
 if(view==='标签')return orgDetail(a,t)
 if(view==='证据'){
 let proof=a.id===237?'可见街边小桌和食物，画面为白天。不能从这一帧确定人物正在吃东西。':a.id===64?'锅铲与铁板上的食物清晰可见。制作与进食是两种动作。':a.id===2103?'室内，男子持筷进食。与街头条件冲突。':a.why||'代表帧 · '+a.title
 t.innerHTML=aiBits(a)+descriptionBlock(a)+(a.v===65?'<p class="quiet">以下时间和歌曲来自配套歌单，可在分析面板识别画面文字。</p>'+songs.map((s,j)=>block(tm(a.frames[j][1])+'　'+s,sings[j]+' · 笔记评分 '+[8.5,10,9,10,8][j],btn('定位','jump:'+(4000+j),'','text'))).join(''):block(tm(a.t)+'　画面依据',proof)+block('位置线索',(a.path||a.dir)+' · 目录名称无法独立确认拍摄地点'))+block('人工补充',S.labels[a.v]||'可补充或纠正画面标签',btn('编辑','label','','text'))
 }else if(view==='来源')t.innerHTML=block(a.origin+' · '+a.drive,(a.path?a.path+'/':'')+a.file)+block('当前项目使用状态',rights(a),btn('核对依据','right','','text'))+(a.url?block('原网页 · '+a.author,a.url,btn('复制','urlcopy','','text')):'')+S.links.filter(l=>l.bound==a.v).map(l=>block(l.title,l.url)).join('')+block('使用记录',S.used.filter(c=>c.v===a.v).map(c=>c.project+' '+tm(c.a)).join('、')||'未记录使用')
 else if(view==='笔记')t.innerHTML=field('给第 '+a.t+' 秒添加备注','<textarea id="memo" placeholder="写下用途或需要核实的细节"></textarea>')+btn('保存备注','memo','note','line')+notes.map(m=>block(tm(m.t),m.text,btn('定位','open:'+m.key,'','text'))).join('')
 else t.innerHTML=block('文件信息',a.w+' × '+a.h+' · '+a.frames.length+' 个定位点')+analysisPanel(a)
}
function playURL(a,compat){
 return a.local||(compat?'/compat?id='+a.v+'&t='+range[0]:'/media?id='+a.v+'&proxy='+Number(proxy))
}
function startVideo(compat=false,fallback=false,resume=null){
 const a=sel,st=$('#stage')
 if(offline(a))return flash('原片离线，请检查硬盘')
 if(!a.local&&!live){return popup('在本机播放',banner('在 apps/jx 目录运行 python3 -B start.py 后，从本机服务访问完整播放和 AI 搜索。离线文件可浏览原帧、选片及导出。')+btn('返回','close','','primary'))}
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
function web(){
 draw(stepTitle('链接收件箱','先留网址与采集线索，再关联已有本地版本。',btn('目录与标签','go:organize','folder','line')+btn('采集扩展','captureHelp','web','line')+btn('批量收藏','link','plus','primary'))+
 (videoMap.has(65)? '<div class="feature">'+media(4003)+'<div><small>抖音　 /　 MusicExample</small><h2>你最喜欢哪首歌的前奏？</h2><p>已关联本地视频与歌单 · 5 个时间点 · '+rights(find(65))+'</p><div class="actions">'+btn('整理素材','oxEdit:v65','folder','line')+btn('看街访','open:65-4003','play','primary')+btn('查看来源','origin:65','','line')+'</div></div></div>':'')+
 S.links.map((l,i)=>block(l.title,l.url+' · '+(l.author||'作者未知')+' · '+(l.bound?'已关联 '+find(l.bound)?.title:'仅书签')+' · '+(l.memo||''),(l.checked?tag(l.checked):'')+btn('检查链接','extra:checkURL:'+i,'','line')+btn('生成溯源','extra:aiProvenance:'+i,'','line')+btn('整理','oxEdit:'+l.oid,'folder','line')+btn('编辑','editlink:'+i,'','line')+btn('绑定版本','bind:'+i,'link','line')+(l.bound?btn('查看','origin:'+l.bound,'right','plain'):''))).join('')+
 '<h3>收集工具</h3>'+block('本地文件与网络版本','在浏览器内选择文件，仅用于本次会话。',btn('选择文件','file','plus','line'))+block('管理网络来源','导出书签与来源备注，供项目成员核对。',btn('导出书签','linksOut','','line')))
}
function stack(){
 draw(stepTitle('专题与笔记','手工确认、查询条件与已选区间分别保存。',btn('专题关系','go:graph','stack','line')+btn('导出笔记','notesout','down','line'))+
 '<h3>收藏的搜索</h3>'+(S.queries.map((s,j)=>block(s.q,[s.scope,s.orient,s.duration,s.permit].join(' / '),btn('重查','again:'+j,'search','line')+btn('移除','unquery:'+j,'','plain'))).join('')||blank('在搜索结果里点击“保存”，就能重用当前条件。',btn('试试街头搜索','demoquery','','line')))+
 '<h3>片段笔记</h3>'+S.notes.map((m,i)=>block(m.text,(find(m.v)?.title||m.v)+' · '+tm(m.t),btn('定位','open:'+m.key,'time','line')+btn('移除','undonote:'+i,'','plain'))).join('')+
 (videoMap.has(65)? block('街访歌单 · 五个前奏','来自本地配套笔记，歌词、曲名和评分应分开核对。',btn('查看','open:65-4003','','line')):'')+
 '<h3>项目使用记录</h3>'+(S.used.map(c=>block(c.project+' · '+c.title,tm(c.a)+' — '+tm(c.b),btn('回看',trackMap.has(c.v)?'oxRecall:'+c.uid:'open:'+c.key,'','line'))).join('')||blank('在项目中确认使用后，这里才会记录。')))
}
function newCut(a,x,y){return {project:S.project,key:key(a),title:a.title,file:a.file,drive:a.drive,v:a.v,a:x,b:y,uid:Date.now()+Math.random()}}
function addCut(a,x,y){
 if(a.local)return flash('请先在目录中选择已入库视频')
 if(!(x>=0&&y>x&&y<=a.dur))return flash('请检查入点和出点的秒数')
 if(project().some(c=>c.v===a.v&&c.a===x&&c.b===y))return flash('这个区间已加入选片')
 S.cuts.push(newCut(a,x,y));save('加入选片 '+a.title);nav();flash('已加入「'+S.project+'」 · '+tm(x)+' — '+tm(y))
}
function eligible(c){let a=find(c.v);return !offline(a)&&rights(a)==='已确认可用'&&c.a>=0&&c.b<=a.dur&&c.b>c.a}
const projectSwitch=()=>'<select aria-label="选片项目" id="project">'+opts(S.projects,S.project)+'</select>'+btn('新项目','project','plus','line')
function basket(){
 let cuts=project(),ok=cuts.filter(eligible)
 draw(stepTitle(S.project,cuts.length+' 段 · 共 '+cuts.reduce((n,c)=>n+c.b-c.a,0).toFixed(2)+' 秒 · '+ok.length+' 段已确认使用依据',projectSwitch())+
 '<div class="projectbar">'+btn('继续找镜头','go:all','search','line')+btn('研究清单','export:all','down','line')+btn('核验并导出可用清单','export:ok','down','primary')+btn('剪辑交接','checkProject','film','line')+'</div>'+reviewControls()+'<div id="avProject"></div>'+
 (cuts.length?'<div class="reel">'+cuts.map((c,i)=>'<button data-do="recut:'+i+'">'+(trackMap.has(c.v)?icon('music'):media(c.key.split('-')[1]))+'<span>'+esc((c.b-c.a).toFixed(1))+'s</span></button>').join('')+'</div>'+cuts.map((c,i)=>'<div class="cut"><button class="mini" data-do="recut:'+i+'">'+(trackMap.has(c.v)?icon('music'):media(c.key.split('-')[1]))+'</button><div><h3>'+esc(c.title)+'</h3><p>'+tm(c.a)+' — '+tm(c.b)+'　'+esc(c.file)+'</p>'+tag(offline(find(c.v))?'离线':rights(find(c.v)),eligible(c)?'good':'')+'</div><div class="actions">'+(i?btn('上移','up:'+i,'','plain'):'')+btn('核对依据','cright:'+i,'','line')+btn('确认已用','used:'+i,'','line')+btn('','uncut:'+i,'close','plain','移出项目')+'</div></div>').join(''):blank('还没有片段。可从素材详情标出入点和出点。',btn('选择素材','go:all','','primary')))+banner('使用依据与视听验收分别核对。正式清单、剪辑交接与确认已用都须逐段核验视频画面及声音。')+block('项目版本','保存当前清单快照，后续调整不影响快照。',btn('记录版本','archive','','line'))+S.archives.filter(a=>a.project===S.project).map((a,i)=>block(a.time,a.items.length+' 段',btn('查看','archiveview:'+i,'','text'))).join(''))
}
function script(){
 recommend()
 draw(stepTitle('按原稿选片','逐行检索本机视频和已识别文字。结果为候选，请核对事实和出处。',btn('制作检查','checkProject','check','line')+btn('Codex 调用','cliHelp','spark','line'))+
 reviewControls()+'<div id="avProject"></div><div class="script"><div><h3>原稿</h3><textarea aria-label="原稿" id="draft" placeholder="粘贴原稿，每行一段。独立括号行只作导演说明。">'+esc(S.draft)+'</textarea><label class="check"><input type="checkbox" id="noweb" '+(S.noWeb?'checked':'')+'>排除已标记的网络素材</label><div class="actions">'+btn('填入示例','example','','line')+btn('匹配镜头','match','spark','primary')+'</div><p class="quiet">尚未关联实际配音。片段时长为选片建议。锁定后保留该段，修改原文会要求确认。</p></div><div><h3>逐段建议</h3>'+
 (!S.draft?blank('填入示例，查看匹配、锁定与缺镜头的处理。'):draftRows.map((list,i)=>{
 const line=S.draft.split('\n')[i];if(!line.trim())return ''
 let k=S.locked[i]||list.includes(S.picks[i])&&S.picks[i]||list[0],a=k&&getByKey(k)
 return '<section class="para"><b>'+esc(line)+'</b>'+(a?'<div class="proposal">'+media(a.id)+'<div><strong>'+esc(a.title)+'</strong><p>'+tm(a.t)+' · '+esc(a.origin)+' · '+rights(a)+'</p></div></div><div class="actions">'+btn(S.locked[i]?'解锁':'锁定','lock:'+i,'','line')+(!S.locked[i]?btn('换一个','next:'+i,'','plain')+btn('排除','exclude:'+i,'','plain'):'')+btn('预览','open:'+k,'play','line')+btn('加入选片','pick:'+i,'plus','soft')+'</div>':banner(/^[（(]/.test(line.trim())?'导演说明 · 不进入口播':'待补镜头 · 暂无可靠片段，保留原句'))+'</section>'
 }).join(''))+'</div></div>')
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
 draw(stepTitle('功能地图','按方案追踪全部 75 条需求。点击查看入口、范围和待办。',btn('研发记录','go:note','note','line'))+
 '<div class="mapfilters">'+input('rf','输入功能或编号',rdSearch)+'<select aria-label="模块" id="group">'+opts(['全部模块',...new Set(req.map(x=>x[1]))],rdFilter)+'</select><select aria-label="阶段" id="phase">'+opts(['全部阶段','准备','首版','增强','条件触发','删除'],flagFilter)+'</select>'+btn('重置','resetfilter','','plain')+'</div><div id="map"></div>');map()
}
function map(){
 let rows=req.filter(r=>(!rdFilter||rdFilter===r[1])&&(!flagFilter||flagFilter===r[7])&&r.join(' ').toLowerCase().includes(rdSearch.toLowerCase()))
 $('#map').innerHTML='<p class="quiet">'+rows.length+' / 75 项　·　按可操作范围标记</p>'+rows.map(r=>'<button class="maprow" data-do="lab:'+r[0]+'"><code>'+r[0]+'</code><div><b>'+esc(r[2])+'</b><p>'+esc(r[3])+'</p></div><small>'+r[7]+'</small>'+tag(mode(r[0]),mode(r[0])==='交互入口'?'good':'')+icon('right')+'</button>').join('')
}
function lab(id){
 const r=req.find(x=>x[0]===id),act=routes[id]
 popup(id+' · '+r[2],tag(mode(id))+block('需求',r[3]||r[2])+block('范围',r[4]||r[7])+block('验收要求',r[5]||r[2])+
 (act?btn('打开功能',act,'right','primary'):banner('未接入此能力，当前没有可执行的操作。'))+btn('记录反馈','feedback:'+id,'note','line')+btn('下一项','lab:'+req[(req.indexOf(r)+1)%req.length][0],'right','plain'))
}
function note(){
 draw(stepTitle('研发记录','刘量 · 镜寻素材库 2.1 · 本机运行记录与人工验收。',btn('新增反馈','feedback:整体','plus','line')+btn('导出记录','outlog','down','primary'))+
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
 popup(i<0?'收藏网络链接':'编辑网络来源',field('网页地址'+(i<0?'，每行一条':''),'<textarea id="urls" placeholder="https://…">'+esc(l.url)+'</textarea>')+
 field('标题',input('lt','默认使用站点名称',l.title))+field('作者',input('la','可留空',l.author))+field('时间点或采集备注',input('lm','例如 00:56 的街访镜头',l.memo))+
 orgLinkFields(i)+banner('保存书签，不请求网页或下载视频。同一原始链接会保留不同时间备注。')+btn('保存链接','savelink:'+i,'check','primary'))
}
function rightsForm(a){
 chosen=a;const old=S.rights[S.project+'|'+a.v]||{}
 popup('核对来源与使用范围',block(S.project,a.file)+field('当前项目使用状态','<select id="rr">'+opts(['待核实','仅参考','已确认可用','受限'],old.status)+'</select>')+field('适用平台、授权凭据或确认备注','<textarea id="basis">'+esc(old.basis)+'</textarea>')+field('有效期至，可留空',input('until','',old.until,'date'))+banner('这里只记录你的判断，切换项目后需独立确认。')+btn('保存','saveright','','primary'))
}
async function similar(id,file){
 if(!live&&!id)return flash('上传图片检索需要启动镜寻素材库本机服务')
 go('all');query='相似画面';notice='正在检索…';library();const seq=++pending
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
 return {tab,layout,hits,query,scope,orient,duration,permit,page,sel,view,range:[...range],proxy,notice,moreFilters,sort,assetDir,
  aiFolder,aiFilter,aiKind,aiQuery,aiPage,localDrive,orgFilter:{...orgFilter},vxPick,vxMode,vxSearch,vxFilter,vxLocal,vxOffset,vxSimilar,
  dirs:[...dirOpen],y:scrollY,left:$('#links .navs')?.scrollTop,rail:$('#vxRail')?.scrollTop,
  play:video?video.currentTime+Number(video.dataset.offset||0):null,clean:tab==='cleanup'?cleanReview.capture():null}
}
function checkpoint(){
 if(restoring)return
 trail[cursor]=rememberView()
 trail.length=++cursor
 history.pushState({jx:cursor},'')
 if(!$('.jxBack'))$('#head h1')?.insertAdjacentHTML('beforebegin',btn('返回','jxBack','','line jxBack'))
}
function previous(){
 if(cursor)return history.back()
 if(sel){sel=null;render()}
}
function restoreView(s){
 restoring=true
 try{
  graphObserver?.disconnect();pending++;vxRequest++;close()
  document.body.classList.remove('showmenu')
  ;({tab,layout,hits,query,scope,orient,duration,permit,page,sel,view,proxy,notice,moreFilters,sort,assetDir,
   aiFolder,aiFilter,aiKind,aiQuery,aiPage,localDrive,vxPick,vxMode,vxSearch,vxFilter,vxLocal,vxOffset,vxSimilar}=s)
  range=[...s.range];orgFilter={...s.orgFilter}
  hits=hits.filter(a=>find(a.v));if(sel&&!find(sel.v))sel=null
  dirOpen.clear();s.dirs.forEach(k=>dirOpen.add(k))
  if(s.clean)cleanReview.restore(s.clean)
  render()
  if(sel&&s.play!=null)startVideo(false,false,s.play)
  if($('#vxRail'))$('#vxRail').scrollTop=s.rail||0
  $('#links .navs').scrollTop=s.left||0
  scrollTo(0,s.y)
 }finally{restoring=false}
}
history.scrollRestoration='manual'
history.replaceState({jx:0},'')
addEventListener('popstate',e=>{
 const n=e.state?.jx
 if(!Number.isInteger(n)||!trail[n])return
 trail[cursor]=rememberView();cursor=n;restoreView(trail[n])
})
function locateButtons(a){
 if(!live||!a||a.local||!videoMap.has(a.v))return ''
 return '<div class="jxLocate">'+btn('定位素材目录','jxFolder:'+a.v,'folder','text')+btn('在访达中显示','jxReveal:'+a.v,'','text')+'</div>'
}
async function locateSource(cmd,v){
 const a=find(v)
 if(!a)return flash('这条素材已不在库中')
 if(cmd==='jxReveal'){
  try{await postLocal('/reveal',{v});flash('已在访达中显示原片')}catch(e){flash(e.data?.error||'无法打开访达，请检查原盘')}
  return
 }
 const abs=parentOf(a),parts=abs.split('/').filter(Boolean)
 const folder='/'+[a.drive,...(abs.startsWith('/Volumes/')?parts.slice(2):parts)].join('/')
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

function handle(action){
 const op=action.split(':')[0]
 if(op==='extra')return extraTools(...action.split(':').slice(1))
 if(op==='jxBack')return previous()
 if(op==='jxReveal'||op==='jxFolder')return locateSource(op,+action.split(':')[1])
 if(['go','dir','open','origin','recut','sim','vxOpen','vxFocus','vxGlobal','vxSimilar','vxDrive','aiShow','aiMap','aiSeek','aiClear','again','clear','unfilter','relax','suggest','demoquery','saved'].includes(op))checkpoint()
 if(op==='aiDir'&&!dirOpen.has(decodeURIComponent(action.slice(6))))checkpoint()

 if(action.startsWith('clean'))return cleanAction(action)
 if(action.startsWith('ai'))return aiAction(action)
 if(action.startsWith('vx'))return videoAction(action)
 if(action.startsWith('ox'))return orgAction(action)
 let [cmd,x]=action.split(':'),i=Number(x),c=project()[i],a=sel
 if(dialog.open&&!['close','feedback','lab'].includes(cmd))dialog.close()
 switch(cmd){
 case 'go':return go(x)
 case 'menu':return document.body.classList.toggle('showmenu')
 case 'dir':go('all');assetDir=['旅拍','旅拍补充','MusicExample'][i];return render()
 case 'layout':layout=x;return library()
 case 'filter':moreFilters=!moreFilters;return library()
 case 'unfilter':aiFilter=aiFolder='';localDrive='';orgResetFilters();scope='全部来源';orient='全部画幅';duration='全部时长';permit='全部状态';return library()
 case 'clear':return lookup('')
 case 'loosen':{const term=clausesFor(query)[i];if(!term)return;checkpoint();return lookup(query.replaceAll(term.word,'').trim())}
 case 'relax':return lookup(query.replace(/晚上|夜晚/g,''))
 case 'more':page+=18;return library()
 case 'keep':S.queries.push({aiFolder,aiFilter,drive:localDrive,org:{...orgFilter},q:query,scope,orient,duration,permit});save('保存搜索 '+query);flash('已存入专题与笔记');return
 case 'saved':return go('stack')
 case 'again':{let s=S.queries[i];go('all');aiFolder=s.aiFolder||'';aiFilter=s.aiFilter||'';localDrive=s.drive||'';orgFilter={...s.org};scope=s.scope;duration=s.duration;orient=s.orient;permit=s.permit;moreFilters=true;return lookup(s.q)}
 case 'unquery':S.queries.splice(i,1);save();return stack()
 case 'open':return openAsset(hits.find(h=>key(h)===x)||getByKey(x))
 case 'origin':openAsset(find(i));view='来源';return inspect()
 case 'back':return previous()
 case 'star':{let item=getByKey(x);if(!item||item.local)return flash('临时预览仅供本次查看')
 if(S.stars[x])delete S.stars[x];else S.stars[x]=true;save('切换收藏 '+stamp(item));nav()
 if(tab==='star'&&!S.stars[x]){sel=null;library()}else $$('[data-do="star:'+x+'"]').forEach(b=>{b.classList.toggle('gold',!!S.stars[x]);b.title=S.stars[x]?'取消收藏':'收藏此帧'})
 return flash(S.stars[x]?'已收藏 '+tm(item.t):'已取消收藏')}
 case 'detail':view=x;$$('.tabs button').forEach(b=>b.classList.toggle('on',b.textContent===x));return detail()
 case 'play':return startVideo()
 case 'proxy':{const current=$('#stage video:not([hidden])');const keep=range[0]
 if(current)range[0]=current.currentTime+Number(current.dataset.offset||0)
 proxy=!proxy;flash(proxy?'相机代理':'原片');startVideo();range[0]=keep;return}
 case 'jump':{let f=a.frames.find(z=>z[0]===i);sel=getByKey(a.v+'-'+i);range=[f[1],Math.min(a.dur,f[1]+4)];inspect();if(live&&!offline(a))startVideo();return}
 case 'in':case 'out':{let v=$('#stage video:not([hidden]), #stage audio');$(cmd==='in'?'#tin':'#tout').value=(v?v.currentTime+Number(v.dataset.offset||0):a.t).toFixed(2);return drawRange()}
 case 'loop':loop=!loop;$('[data-do="loop"]').classList.toggle('soft',loop);if(loop)startVideo();return
 case 'addcut':return addCut(a,...range)
 case 'urlcopy':case 'copy':{const text=cmd==='copy'?(a.path||a.drive+' / '+a.dir)+' / '+a.file+'  '+range.join(' – ')+' 秒':a.url;return navigator.clipboard.writeText(text).then(()=>flash('已复制定位信息')).catch(()=>popup('定位信息',esc(text)))}
 case 'right':return rightsForm(a)
 case 'cright':return rightsForm(find(c.v))
 case 'saveright':{
 const status=$('#rr').value,basis=$('#basis').value.trim(),until=$('#until').value
 if(status==='已确认可用'&&!basis){dialog.showModal();return flash('请补充确认依据')}
 S.rights[S.project+'|'+chosen.v]={status,basis,until};audioCache=null;save('更新使用范围 '+chosen.file);close();return render()}
 case 'memo':{const text=$('#memo').value.trim();if(!text)return flash('请输入备注');S.notes.unshift({key:key(a),t:a.t,v:a.v,text});save('保存笔记');nav();return detail()}
 case 'undonote':S.notes.splice(i,1);save();nav();return stack()
 case 'label':return popup('更正素材标签',block(a.title,'补充词可在搜索框查询，留空撤销。')+field('人工标签',input('lbl','例如 贵阳 小吃',S.labels[a.v]))+btn('保存','savelabel','','primary'))
 case 'savelabel':S.labels[a.v]=$('#lbl').value.trim();save('更新标签');close();return detail()
 case 'image':return $('#image').click()
 case 'sim':return similar(i)
 case 'filters':go('all');moreFilters=true;return library()
 case 'writenote':return go('all')
 case 'demoquery':go('all');return lookup('晚上在贵阳街头吃东西的画面')
 case 'project':return popup('新建选片项目',field('项目名称',input('pn','例如 贵阳街头'))+btn('建立项目','makeproject','','primary'))
 case 'makeproject':{let name=$('#pn').value.trim().slice(0,30);if(!name||S.projects.includes(name)){dialog.showModal();return flash('请填写不同的项目名')}S.projects.push(name);S.project=name;save('建立项目 '+name);close();return render()}
 case 'recut':return openAsset(getByKey(c.key),c.a,c.b)
 case 'uncut':S.cuts.splice(S.cuts.indexOf(c),1);save('移出 '+c.title);return render()
 case 'up':{let ix=S.cuts.indexOf(c),iy=S.cuts.indexOf(project()[i-1]);[S.cuts[ix],S.cuts[iy]]=[S.cuts[iy],S.cuts[ix]];save();return basket()}
 case 'used':if(!eligible(c))return flash('请先核对依据与在线状态');return reviewedCuts([c],()=>{if(!S.used.some(u=>u.uid===c.uid))S.used.push({...c});audioCache=null;save('确认已用 '+c.title);flash('已写入专题使用记录')})
 case 'export':return exportList(x==='ok')
 case 'archive':if(!project().length)return flash('请先选片');S.archives.push({time:new Date().toLocaleString('zh-CN'),project:S.project,items:project().map(c=>({...c}))});save('保存版本');return basket()
 case 'archiveview':return popup('选片版本',S.archives.filter(a=>a.project===S.project)[i].items.map(j=>block(j.title,j.file+' · '+tm(j.a)+' — '+tm(j.b))).join(''))
 case 'import':return popup('添加素材',(live?block('自动入库','接入本地硬盘或加入视频后，自动更新目录、AI 标签和图谱。',btn('入库规则与同步','aiRules','folder','primary')):'')+block('临时预览','视频、图片和音频在当前浏览器会话内读取。',btn('选择文件','file','plus','line'))+block('添加目录','核对目录下视频数量及读取权限。',btn('预检','extra:preflight','folder','line'))+block('网络来源','保存网址并绑定库内视频。',btn('存链接','link','link','line')))
 case 'file':return $('#files').click()
 case 'link':return linkForm()
 case 'editlink':return linkForm(i)
 case 'savelink':{
 let urls=$('#urls').value.trim().split(/\n/).map(t=>t.trim())
 if(!urls.every(u=>{try{return /^https?:$/.test(new URL(u).protocol)}catch{return false}})){dialog.showModal();return flash('请每行填写一个完整的 HTTP 或 HTTPS 网址')}
 for(const url of urls){
 let info={url,title:$('#lt').value.trim()||new URL(url).hostname,author:$('#la').value,memo:$('#lm').value}
 if(i>=0){S.links[i]={...S.links[i],...info};orgLinkSave(S.links[i]);break}
 let old=S.links.find(l=>l.url===url)
 if(old)old.memo=[old.memo,info.memo].filter(Boolean).join(' / ');else S.links.unshift(info)
 orgLinkSave(old||info)
 }
 save('保存网络来源');return go('web')}
 case 'bind':return popup('关联已有版本',field('选择视频','<select id="bv"><option value="">仅书签</option>'+base.map(b=>'<option value="'+b.v+'" '+(S.links[i].bound===b.v?'selected':'')+'>'+esc(b.file)+'</option>').join('')+'</select>')+banner('关联保存在当前浏览器。剪辑版的网页时间码需要单独校准，不自动继承。')+btn('保存关联','savebind:'+i,'link','primary'))
 case 'savebind':S.links[i].bound=Number($('#bv').value);save('更新关联');close();return web()
 case 'example':if($('#draft').value&&!confirm('用示例替换当前输入框中的内容？'))return;$('#draft').value='贵阳的街头，总能闻到小吃的香气。\n（切至铁板特写）\n有人停下脚步，听一段熟悉的前奏。\n晚上在街头吃东西。';return
 case 'match':{let text=$('#draft').value
 if($('#noweb').checked&&Object.values(S.locked).some(k=>getByKey(k)&&webBound(getByKey(k)))){flash('有已锁定的网络镜头，请先解锁再切换');return}
 if(S.draft!==text&&Object.keys(S.locked).length&&!confirm('原稿改变会清空旧建议锁定，继续吗？'))return
 if(S.draft!==text){S.locked={};S.picks={};S.avoid={};S.matches=[]}
 S.draft=text;S.noWeb=$('#noweb').checked

 save('更新原稿');return matchDraft()}
 case 'lock':case 'next':case 'pick':case 'exclude':{let l=draftRows[i],k=S.locked[i]||l.includes(S.picks[i])&&S.picks[i]||l[0]
 if(cmd==='lock'){if(S.locked[i])delete S.locked[i];else S.locked[i]=k}
 if(cmd==='next'){if(l.length<2)return flash('没有更多候选');S.picks[i]=l[(l.indexOf(k)+1)%l.length]}
 if(cmd==='exclude'){(S.avoid[i]??=[]).push(k)}
 if(cmd==='pick'){let item=getByKey(k);addCut(item,item.t,Math.min(item.t+2,item.dur))}
 save();return script()}
 case 'lab':return lab(x)
 case 'runTool':return runTool(x)
 case 'cueAt':return openAsset(textHit({v:a.v,t:i,kind:'定位',body:tm(i)}),i,Math.min(i+4,a.dur),true)
 case 'checkProject':recommend();return checkProject()
 case 'networkHelp':return popup('共享素材',block('只读挂载','在访达中挂载网络卷，在服务目录 nas.json 写入卷路径数组并保持挂载。例如 [“/Volumes/Studio”]，请用英文双引号。本地保存说明，暂不支持多机合并。'))
 case 'handoff':return handoff()
 case 'sysStatus':return systemStatus()
 case 'retryJobs':return opRequest('retry').then(s=>flash('已重新排队 '+s.count+' 条')).catch(()=>flash('重试失败，请检查服务'))
 case 'chooseAnalysis':if(a){close();return handle('detail:分析')}go('all');return flash('选择视频，再打开「分析」')
 case 'linksOut':return download('刘量 · 镜寻素材库-书签.json',JSON.stringify(S.links,null,2),'application/json')
 case 'cliHelp':return popup('本地命令行检索',block('只读搜索','在工程目录用 python3.12 jx.py "关键词" 查询，返回 JSON 视频编号、时间点和文字证据。'))
 case 'captureHelp':return popup('浏览器收藏',block('Chrome 或 Edge','在扩展管理页开启开发者模式，加载安装包内的 extension 目录。点击扩展图标后在镜寻素材库中核对并保存。'))
 case 'feedback':return popup('评审反馈 · '+x,field('类型','<select id="kind">'+opts(['改进建议','交互问题','数据问题','范围调整'])+'</select>')+field('具体内容','<textarea id="fb" placeholder="记录看到的现象、期望和复现步骤"></textarea>')+btn('写入研发记录','writefb:'+x,'note','primary'))
 case 'writefb':{let text=$('#fb').value.trim();if(!text){dialog.showModal();return flash('请输入反馈内容')}S.feedback.unshift({kind:$('#kind').value,text,id:x,time:new Date().toLocaleString('zh-CN')});save('评审反馈 '+x);return go('note')}
 case 'resolve':S.feedback[i].done=!S.feedback[i].done;save('反馈状态变更');return note()
 case 'review':return popup('登记人工评审 · '+x,banner('这里只登记评审者判断。正式验收需附实测证据。')+['待验收','需修复','已复核'].map(s=>btn(s,'teststatus:'+x+'|'+s,'','line')).join(' '))
 case 'teststatus':{let [id,s]=x.split('|');S.review[id]=s;save(id+' '+s);close();return note()}
 case 'resetfilter':rdSearch=flagFilter=rdFilter='';return settings()
 case 'backup':return download('刘量 · 镜寻素材库-本机记录.json',JSON.stringify(S,null,2),'application/json')
 case 'restore':return restoreRecords()
 case 'outlog':return download('刘量 · 镜寻素材库-评审记录.md',['# 刘量 · 镜寻素材库 2.1 评审记录','## 评审反馈',...S.feedback.map(f=>'- '+[f.time,f.id,f.kind,f.text,f.done?'已处理':'待处理'].join('　')),'## 验收计划',...tests.map(t=>'- '+t[0]+' '+t[2]+'　'+(S.review[t[0]]||'待验收')),'## 本机操作',...S.log.map(l=>'- '+l.join('　'))].join('\n'))
 case 'notesout':return download('刘量 · 镜寻素材库-片段笔记.md',S.notes.map(m=>'- '+stamp(getByKey(m.key))+'　'+m.text).join('\n'))
 case 'close':return close()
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
 if(t.id==='project'){S.project=v;save();render()}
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
document.addEventListener('keydown',e=>{if(dialog.open||e.target.closest('input,textarea,select'))return
 if(e.key==='Escape'&&sel)handle('back')
 if(e.key==='/'&&$('#q')){e.preventDefault();$('#q').focus()}
 if(sel&&$('#tin')&&['i','o'].includes(e.key.toLowerCase()))handle(e.key.toLowerCase()==='i'?'in':'out')
})
dialog.addEventListener('cancel',()=>{if($('#hint'))document.body.append($('#hint'))})
/*ORGANIZE*/
render()
function route(){
 const name=location.hash.slice(1)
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
addEventListener('hashchange',route)
route()

;llBar(()=>localStorage.removeItem(storage),'<button id="ll-find">查找素材库动效</button>')
if(llDemo){
 document.getElementById('ll-find').onclick=()=>lookup('动效')
 llClips().then(files=>document.getElementById('files').onchange({target:{files}})).catch(()=>flash('素材无法载入，请在本地工作台中打开'))
}

;;(()=>{
const [id,steps,example]=["jx", ["选择下方本机目录临时导入预览。需要持续索引时，用 start.py --videos 指向自己的素材文件夹。", "首次索引请保持硬盘连接，完成后搜索人物动作或镜头。", "设置入点和出点，加入选片单后导出。"], "检索素材库动效，选择片段加入选片单。"]
const demo=llDemo
const key='ll.guide.v3.'+id+(demo?'.example':'.own')
const root=document.getElementById('ll-seed')||document.body.prepend(document.createElement('section'))||document.body.firstChild
const box=document.createElement('section')
box.style.cssText='padding:12px;line-height:1.65;width:100%;box-sizing:border-box;flex-basis:100%;grid-column:1/-1;overflow-wrap:anywhere'
root.append(box)
function add(tag,text,click){
 const node=document.createElement(tag);node.textContent=text
 if(click){node.type='button';node.onclick=click;node.style.cssText='margin:5px;padding:6px 12px;cursor:pointer;border:1px solid #bbb;border-radius:6px;color:inherit;background:transparent'}
 box.append(node);return node
}
let step=Number(localStorage.getItem(key)||0)
function go(n){step=n;localStorage.setItem(key,String(n));draw()}
function draw(){
 box.replaceChildren()
 if(step>=steps.length){add('button','重新查看接入指南',()=>go(0));return}
 add('strong',demo?'演示空间 · '+example:'接入我的数据 · '+(step+1)+' / '+steps.length)
 if(demo)add('button','切换到个人空间',()=>document.getElementById('ll-mode')?.click())
 else{
 add('p',steps[step])
 if(step)add('button','上一步',()=>go(step-1))
 add('button',step===steps.length-1?'完成阅读':'下一步',()=>go(step+1))
 }
 add('button','收起指南',()=>go(steps.length))
 const a=add('a','联系刘量定制接入');a.href='https://llmseeding.cn/';a.target='_blank';a.rel='noopener noreferrer'
}
draw()

if(!demo){
 const pick=add('input','');pick.type='file';pick.webkitdirectory=true;pick.multiple=true
 pick.onchange=()=>{const files=[...pick.files].filter(f=>f.type.startsWith('video/'));add('p','找到 '+files.length+' 个视频，临时预览前 12 个。');document.getElementById('files').onchange({target:{files}})}
}

})()


window.addEventListener('load',()=>{
;(()=>{
 const id='jx'
 const target=document.querySelector('#ll-seed')
 if(!target||llDemo)return
 const key='ll.personal.preferences.v1.'+id
 const labels={brand:'品牌或门店名称',audience:'目标客户',voice:'内容风格',region:'服务区域',topic:'重点选题',competitor:'竞争品牌'}
 const section=document.createElement('section')
 target.after(section)
 function add(type,title){const e=document.createElement(type);e.textContent=title;section.append(e);return e}
 function action(title,fn){const b=add('button',title);b.type='button';b.onclick=fn}
 const fields={}
 add('strong','跨工作台共享配置 · 仅个人空间')
 const status=add('p','只共享勾选字段。下载后在其他工作台导入同一份 JSON，请勿填写密码、密钥或客户联系方式。')
 for(const [k,v] of Object.entries(labels)){
  const check=add('input','');check.type='checkbox';check.setAttribute('aria-label','共享'+v)
  const input=add('input','');input.placeholder=v;input.maxLength=120;input.setAttribute('aria-label',v)
  fields[k]={check,input}
 }
 function apply(d){
  for(const [k,f] of Object.entries(fields))f.input.value=typeof d[k]==='string'?d[k].slice(0,120):''
 }
 function collect(share=false){return Object.fromEntries(Object.entries(fields).filter(([,f])=>!share||f.check.checked).map(([k,f])=>[k,f.input.value.trim()]))}
 apply(JSON.parse(localStorage.getItem(key)||'{}'))
 function save(){localStorage.setItem(key,JSON.stringify(collect()));status.textContent='已保存到当前工作台。'}
 action('保存本机配置',save)
 action('导出选中字段',()=>{
  const data=collect(true);if(!Object.keys(data).length){status.textContent='请先勾选允许共享的字段';return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'ll.preferences.1',data})],{type:'application/json'}));a.download='刘量-共享配置.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 })
 const file=add('input','');file.type='file';file.accept='.json';file.setAttribute('aria-label','导入共享配置')
 file.onchange=async()=>{try{
  const f=file.files[0];if(!f||f.size>8192)throw Error()
  const obj=JSON.parse(await f.text());if(obj.schema!=='ll.preferences.1')throw Error()
  apply({...collect(),...obj.data});status.textContent='已填入配置，请核对后保存。'
 }catch{status.textContent='请选择工作台导出的共享配置 JSON'}}
 action('用于当前任务',()=>{
  const d=collect(),desc=Object.keys(d).filter(k=>d[k]).map(k=>labels[k]+' · '+d[k]).join('\n')
  const el=document.querySelector(({tw:'#topic',brand:'#brand',cutskills:'#brief',red:'#query',jx:'#q',edit:'#source',yx:'textarea'})[id]||'#ll-unused')
  if(!el){status.textContent='进入对应编辑区后可手动复制以下内容。';const t=add('textarea',desc);t.select();return}
  const val=id==='brand'?d.brand: ['tw','red','jx'].includes(id)?d.topic||d.brand:desc
  if(!val)return
  if(el.value&&id!=='cutskills'){status.textContent='当前输入框有内容，已保留原文。';return}
  const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')?.set
  setter.call(el,(el.value?el.value+'\n':'')+val);el.dispatchEvent(new Event('input',{bubbles:true}));el.focus()
 })
 action('清除本机配置',()=>{localStorage.removeItem(key);apply({});status.textContent='已清除当前工作台配置。'})
})()

})
