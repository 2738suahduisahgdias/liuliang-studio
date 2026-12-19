// D03. References only. Bookmarks have stable IDs independent of list order.
icons.organize='M3 4h10l8 8-9 9-9-9zM8 8a1 1 0 100 2 1 1 0 100-2'
const uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36)
const distinct=x=>[...new Set(x.filter(Boolean))]
const splitWords=s=>distinct((s||'').split(/[,，、\n；;]+/).map(t=>t.trim()))
const categories={'内容主题':'美食 旅行 音乐 商业 科技 街访 人物访谈','人物':'路人 主持人 男生 女生','场景':'街头 餐厅 办公室 夜市 城市 夜晚','动作':'吃饭 采访 走路 做饭 听歌','情绪':'开心 惊讶 感动 紧张','镜头':'特写 远景 航拍 跟拍 空镜','视觉风格':'电影感 暖色调 复古','创作用途':'黄金开头 开场 转场 结尾 创意参考','内容结构':'提问 反转 悬念 金句 路人互动 歌曲推荐','素材来源':'抖音 小红书 B站 YouTube 自摄','使用状态':'未使用 已使用 待剪辑','授权状态':'待核实 仅参考 已确认可用 受限','自定义':''}
const hues=['靛蓝','松绿','琥珀','紫藤','玫红','石灰']
const treeDefaults={'内容素材':'美食 旅行 商业 科技 人物访谈 社会热点','创作参考':'黄金开头 运镜技巧 转场设计 文案创意 叙事结构 爆款案例','剪辑资源':'空镜 表情包 背景音乐 音效 特效 动画','对标账号':'MusicExample 其他博主','项目专题':'贵阳旅行 喜纯阿胶 AI数字员工'}
function orgInit(){
 let folders=[],tags=[]
 for(let [name,children] of Object.entries(treeDefaults)){
  let parent='f'+folders.length
  folders.push({id:parent,name,parent:''})
  for(let n of children.split(' '))folders.push({id:'f'+folders.length,name:n,parent})
 }
 for(let [group,tt] of Object.entries(categories))for(let name of splitWords(tt.replaceAll(' ',',')))tags.push({name,group,hue:Object.keys(categories).indexOf(group)%6,aliases:[]})
 const rules=[
  {name:'值得模仿的开头',tags:['黄金开头'],rate:4},{name:'夜间城市空镜',tags:['夜晚','城市','空镜']},
  {name:'项目已确认可用',permit:'已确认可用'},{name:'最近收藏的美食',tags:['美食'],days:30},
  {name:'未使用的优质素材',rate:4,use:'未使用'},{name:'待补充来源',extra:'缺少网址或作者',src:'网络'},
  {name:'疑似重复素材',extra:'重复线索'}].map((r,i)=>({...r,id:'r'+i}))
 const entries={v65:{dirs:[],tags:['音乐','街访','路人互动','歌曲推荐','创意参考'],added:Date.now()}}
 entries.v65.dirs=folders.filter(f=>['人物访谈','创作参考','MusicExample'].includes(f.name)).map(f=>f.id)
 return {folders,tags,rules,entries,marks:[]}
}
const O=S.organizer??=orgInit()
const oxEntry=id=>O.entries[id]??={dirs:[],tags:[]}
function linkId(l){if(!l.oid)l.oid='w'+uid();return l.oid}
S.links.forEach(l=>oxEntry(linkId(l)))
let orgFilter={},oxScope='net',oq='',picked=new Set(),expanded=new Set(['f0']),showTree=false,orgLimit=20,editIds=[],orgDrag='',orgFacets={},facetsOpen=false
function orgResetFilters(){orgFilter={}}
const folder=id=>O.folders.find(f=>f.id===id)
function lineage(id){
 const path=[]
 while(id&&folder(id)&&!path.includes(id)){path.unshift(id);id=folder(id).parent}
 return path
}
const folderPath=id=>lineage(id).map(x=>folder(x).name).join(' / ')
let dictIndex,dictLength=-1
function tagDef(t){
 if(!dictIndex||dictLength!==O.tags.length){
  dictIndex=new Map()
  for(const d of O.tags)for(const n of [d.name,...d.aliases])dictIndex.set(n.toLowerCase(),d)
  dictLength=O.tags.length
 }
 return dictIndex.get(t.toLowerCase())
}
const canon=t=>tagDef(t)?.name||t
function recordTags(list){
 for(let name of list)if(!tagDef(name))O.tags.push({name,group:'自定义',hue:0,aliases:[]})
 return distinct(list.map(canon))
}
const withAliases=ts=>distinct(ts.flatMap(t=>[t,canon(t),...(tagDef(t)?.aliases||[])]))
const scoreList=['8.5','10','9','10','8']
const cueTags=j=>[songs[j],sings[j],scoreList[j]+'分',scoreList[j]==='10'?'满分':''].filter(Boolean)
const marksFor=v=>O.marks.filter(m=>m.v===v).sort((a,b)=>a.start-b.start)
function markedFrame(k){
 const m=O.marks.find(m=>m.id===k.split('-')[2])
 if(!m)return
 return {...getByKey(m.v+'-'+m.fid),markId:m.id,t:m.start,markEnd:m.end,why:'片段标签 · '+m.tags.join('、')}
}
const markKey=m=>[m.v,m.fid,m.id].join('-')
function platform(url){
 if(!url)return ''
 try{const h=new URL(url).hostname;return [['douyin.com','抖音'],['xiaohongshu.com','小红书'],['xhslink.com','小红书'],['bilibili.com','B站'],['b23.tv','B站'],['youtube.com','YouTube'],['youtu.be','YouTube']].find(([d])=>h===d||h.endsWith('.'+d))?.[1]||h}catch{return ''}
}
function suggestTags(text){
 return distinct([/美食|小吃|食物|餐桌|吃饭|夜市/.test(text)&&'美食',/街访|采访/.test(text)&&'人物访谈',/街访|街边|街道/.test(text)&&'街头',/耳机|前奏|音乐|歌曲/.test(text)&&'音乐',/吃饭/.test(text)&&'吃饭',/听歌|前奏/.test(text)&&'听歌',/科技|AI/.test(text)&&'科技',/旅行|机场|展馆/.test(text)&&'旅行',/特写/.test(text)&&'特写',/开头/.test(text)&&'黄金开头',/航拍/.test(text)&&'航拍',/夜景|夜晚/.test(text)&&'夜晚',/城市/.test(text)&&'城市',/空镜/.test(text)&&'空镜',/贵阳/.test(text)&&'贵阳旅行'])
}
function orgRows(){
 const raw=[find(65),...base.filter(a=>a.v!==65)].filter(Boolean)
 return [...S.links.map((l,i)=>({id:linkId(l),l,i,a:find(l.bound)})),...raw.map(a=>({id:'v'+a.v,a}))].map(r=>{
  let {l,a,id}=r,e=O.entries[id]||{tags:[],dirs:[]},title=(l||a).title,src=l?'网络':a.origin,url=(l||a).url,author=(l||a).author,site=platform(url)||(src==='自摄'?'自摄':'未知')
  let used=a&&S.used.some(c=>c.v===a.v), permit=a?rights(a):'待核实'
  let txt=[title,author,site,l?.memo,a?.tags,a?.path,inventory.notes[a?.v]?.body].join(' ')
  let suggested=suggestTags(txt).map(canon).filter(t=>!e.tags.includes(t)&&!e.ignore?.includes(t))
  let labels=distinct([...e.tags,...(a?splitWords(S.labels[a.v]?.replace(/\s+/g,',')):[]),site,used?'已使用':'未使用',permit].map(canon))
  let segments=a?[...marksFor(a.v).flatMap(m=>m.tags),...(a.v===65?songs.flatMap((_,j)=>cueTags(j)):[])]:[]
  let names=distinct([...labels,...segments.map(canon)])
  return {...r,e,title,src,url,author,site,used,permit,labels,names,suggested,text:[txt,url,a?.file,l?.memo,...e.dirs.map(folderPath),...withAliases(names)].join(' ').toLowerCase()}
 })
}
function matches(r,rule={}){
 return (!rule.src||rule.src===r.src)&&(!rule.site||rule.site===r.site)&&(!rule.permit||rule.permit===r.permit)&&(!rule.use||rule.use===(r.used?'已使用':'未使用'))&&
 (!rule.rate||r.e.rate>=rule.rate)&&(!rule.days||r.e.added>=Date.now()-rule.days*86400000)&&(!rule.dir||r.e.dirs.some(d=>lineage(d).includes(rule.dir)))&&
 (!rule.tags?.length||rule.tags.every(t=>r.names.includes(canon(t))))&&
 (!rule.extra||(rule.extra==='缺少网址或作者'?(!r.url||!r.author):r.e.dup||S.links.some(l=>l!==r.l&&((r.url&&l.url===r.url)||(r.a&&l.bound===r.a.v)))))
}
const quickModes={net:'网络素材',all:'全部收录',inbox:'链接收件箱',recent:'最近添加',stars:'我的收藏',todo:'待整理'}
function inMode(r,id){
 if(id==='all')return true
 if(id==='net')return r.src==='网络'
 if(id==='recent')return r.e.added>=Date.now()-30*86400000
 if(id==='stars')return r.e.star||(r.a&&Object.keys(S.stars).some(k=>k.startsWith(r.a.v+'-')))
 if(id==='todo')return r.src==='网络'&&!r.e.dirs.length
 if(id==='inbox')return !!r.l&&!r.a
 return folder(id)?matches(r,{dir:id}):matches(r,O.rules.find(x=>x.id===id))
}
function orgHits(q){
 let results=[],s=q.toLowerCase(),from=(a,reason)=>({...a,why:reason})
 for(const m of O.marks)if(!trackMap.has(m.v)&&withAliases(m.tags).some(t=>t.toLowerCase().includes(s)||s.includes(t.toLowerCase())))results.push(markedFrame(markKey(m)))
 songs.forEach((_,j)=>{
 const tokens=withAliases(cueTags(j)).map(x=>x.toLowerCase())
 if(tokens.some(t=>t.includes(s)||s.includes(t))&&(!s.includes('满分')||scoreList[j]==='10')&&(!s.includes('周杰伦')||j===1))
 results.push(from(getByKey('65-'+(4000+j)),'歌单笔记 · '+sings[j]+' · '+scoreList[j]+'分'))
 })
 for(const r of orgRows())if(r.a&&r.text.includes(s))results.push(from(r.a,r.l?'已绑定的网络来源 · '+r.title:'目录、标签或来源'))
 return results
}
function orgPass(a){
 if(!Object.values(orgFilter).some(Boolean))return true
 return orgRows().some(r=>r.a?.v===a.v&&matches(r,orgFilter))
}
const option=(v,t,on)=>'<option value="'+esc(v)+'" '+(on?'selected':'')+'>'+esc(t)+'</option>'
const pickList=(id,caption,values,v)=>'<select id="'+id+'" aria-label="'+esc(caption)+'">'+option('',caption,!v)+values.map(item=>{let [key,label]=Array.isArray(item)?item:[item,item];return option(key,label,String(v)===String(key))}).join('')+'</select>'
const dirList=()=>O.folders.map(f=>[f.id,folderPath(f.id)])
function orgFilters(){
 const rows=orgRows()
 return pickList('oxSite','全部平台',distinct(rows.map(r=>r.site)),orgFilter.site)+pickList('oxDir','全部虚拟目录',dirList(),orgFilter.dir)+pickList('oxTag','全部标签',distinct(rows.flatMap(r=>r.names)),orgFilter.tags?.[0])+pickList('oxDays','收录时间',[[7,'近 7 天'],[30,'近 30 天']],orgFilter.days)
}
function orgResults(){
 if(tab!=='all'||!['网络','全部来源'].includes(scope)||orient!=='全部画幅'||duration!=='全部时长'||!['全部状态','待核实','未记录使用'].includes(permit))return ''
 let books=orgRows().filter(r=>r.l&&!r.a&&matches(r,orgFilter)&&r.text.includes(query.toLowerCase()))
 return books.length?'<div class="oxBooks">'+books.map(r=>block(r.title,'仅书签 · '+r.site,btn('整理','oxEdit:'+r.id,'organize','text')+btn('绑定版本','bind:'+r.i,'link','text'))).join('')+'</div>':''
}
function orgLinkFields(i){
 let e=i>=0?oxEntry(linkId(S.links[i])):null
 return field('补充标签 · 逗号分隔',input('oxLinkTags','街访，开场'))+field('同时加入虚拟目录',pickList('oxLinkDir','暂不添加',dirList(),''))+(e?'<p>已有标签和目录将保留，可在「整理」中修改。</p>':'')
}
function orgLinkSave(l){
 let e=oxEntry(linkId(l));e.added??=Date.now()
 e.tags=recordTags([...e.tags,...splitWords($('#oxLinkTags').value)])
 e.dirs=distinct([...e.dirs,$('#oxLinkDir').value])
}

const tracks=DATA.audio.map(([v,root,rel,size,,dur])=>{
 const file=rel.split('/').pop(),fmt=file.split('.').pop().toUpperCase(),dir=[root,...rel.split('/').slice(0,-1)].join(' / '),category=fmt==='MID'?'MIDI':root==='口播伴奏'?'口播伴奏':/音效|氛围音|重音/.test(rel)?'音效':'音乐'
 return {v,id:v,root,dir,file,title:file.slice(0,file.lastIndexOf('.')),dur,fmt,category,drive:DATA.musicRoots?.[root]?.match(/^\/Volumes\/([^/]+)/)?.[1]||'Macintosh HD',origin:'音乐',audio:true,size,frames:[[v,0]],t:0}
})
const trackMap=new Map(tracks.map(a=>[a.v,a]))
icons.music='M9 17V5l11-2v13M9 9l11-2M9 17a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0M20 16a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0'
let audioCache
function musicRows(){return audioCache??=tracks.map(a=>{
 let id='v'+a.v,e=O.entries[id]||{tags:[],dirs:[]},permit=rights(a),used=S.used.some(c=>c.v===a.v)
 let labels=distinct([...e.tags,a.category,a.fmt].map(canon)),names=distinct([...labels,...marksFor(a.v).flatMap(m=>m.tags)])
 return {id,a,e,src:'音乐',site:a.root,title:a.title,labels,names,permit,used,suggested:[],text:[a.file,a.dir,...withAliases(names),...e.dirs.map(folderPath)].join(' ').toLowerCase()}
})}
function getRow(id){
 if(id.startsWith('v')&&trackMap.has(+id.slice(1)))return musicRows().find(r=>r.id===id)
 return orgRows().find(r=>r.id===id)
}
let musicQuery='',musicDir='',musicType='',musicFmt='',musicNow=0,musicLimit=50,onlyFav=false
const badge=(name,action='')=>btn(name,action||'oxTag:'+encodeURIComponent(name),'','oxTag hue'+(tagDef(name)?.hue??0))
const joinTags=list=>list.map(t=>badge(t)).join('')
const timecode=t=>tm(t)+(t%1?'.'+String(Math.floor(t%1*100)).padStart(2,'0'):'')
function orgDetail(a,t){
 const r=getRow('v'+a.v)
 if(!r)return
 t.innerHTML=aiBits(a)+'<div class="actions">'+btn('整理整条素材','oxEdit:'+r.id,'organize','line')+btn('标记当前选区','oxMark:'+a.v,'add','soft')+'</div><div class="oxTags">'+joinTags(r.labels)+'</div><p>'+esc(r.e.dirs.map(folderPath).join(' · ')||'尚未归档')+'</p>'+orgMarks(a)+(a.v===65?songs.map((s,j)=>block(tm(a.frames[j][1])+'　'+s,cueTags(j).slice(1).join(' · ')+' · 歌单笔记',btn('定位','jump:'+(4000+j),'','text'))).join(''):'')
}
function orgMarks(a){
 return marksFor(a.v).map(m=>block(m.tags.join(' · '),timecode(m.start)+' – '+timecode(m.end),btn('定位','oxSeek:'+m.id,'play','text')+btn('编辑','oxMarkEdit:'+m.id,'','text'))).join('')
}
function orgTree(rows){
 function node(id,name,ic,depth=0){
  let count=rows.filter(r=>inMode(r,id)).length,branch=O.folders.filter(f=>f.parent===id),on=expanded.has(id)
  return '<div class="oxNode '+(oxScope===id?'current':'')+'" '+(folder(id)?'data-drop="'+id+'"':'')+' style="padding-left:'+Math.min(depth,5)*13+'px">'+
   (branch.length?btn('','oxFold:'+id,'right',on?'unfold':'','展开或收起'+name):'<i></i>')+
   '<button data-do="oxMode:'+id+'" title="'+esc(folderPath(id)||name)+'">'+icon(ic)+'<span>'+esc(name)+'</span><small>'+count+'</small></button></div>'+
   (on?branch.map(f=>node(f.id,f.name,'folder',depth+1)).join(''):'')
 }
 return '<div class="oxTree '+(showTree?'shown':'')+'">'+Object.entries(quickModes).map(([k,t],i)=>node(k,t,['web','all','link','time','star','organize'][i])).join('')+
 '<div class="oxLegend">虚拟目录'+btn('','oxFolder','plus','plain','新建目录')+'</div>'+O.folders.filter(f=>!f.parent).map(f=>node(f.id,f.name,'folder')).join('')+
 '<div class="oxLegend">智能文件夹'+btn('','oxRule','plus','plain','新建智能文件夹')+'</div>'+O.rules.map(f=>node(f.id,f.name,'spark')).join('')+'</div>'
}
function orgCard(r){
 const {a,l,id,e,i}=r
 const voice=a?.v===65
 return '<article draggable="true" data-oid="'+id+'" class="oxCard '+(picked.has(id)?'checked':'')+'"><div class="oxLead"><input type="checkbox" aria-label="选择 '+esc(r.title)+'" data-pick="'+id+'" '+(picked.has(id)?'checked':'')+'>'+
 (a?'<button class="oxCover '+(voice?'tall':'')+'" data-do="oxPlay:'+a.v+'">'+(a.audio?icon('music'):media(a.id))+'<span>'+tm(a.dur)+'</span></button>':'<div class="oxLink">'+icon('link')+'</div>')+
 '<div class="oxInfo"><button class="oxName" data-do="'+(a?'oxPlay:'+a.v:'editlink:'+i)+'">'+esc(r.title)+'</button><p>'+esc([r.site,r.author,l&&!a?'仅书签':l?'已绑定版本':a.audio?a.fmt:'本地视频',r.permit,e.rate?'★ '+e.rate:''].filter(Boolean).join('   /   '))+'</p>'+
 '<div class="oxTags">'+joinTags(distinct([...e.tags,...(a?.audio?[a.category]:[])]))+(r.suggested.length?btn('建议 '+r.suggested.length,'oxEdit:'+id,'spark','text'):'')+'</div>'+
 '<div class="oxPaths">'+(e.dirs.map(d=>btn(folder(d).name,'oxMode:'+d,'folder','text',folderPath(d))).join('')||btn('加入目录','oxEdit:'+id,'folder','text'))+'</div></div>'+
 '<div class="actions">'+btn('','oxStar:'+id,'star','plain '+(e.star?'gold':''),'收藏素材')+btn('整理','oxEdit:'+id,'organize','line')+(l?btn('绑定版本','bind:'+i,'link','plain'):'')+'</div></div>'+
 (voice?'<div class="oxSequence"><div class="oxLegend">镜头标签　·　歌单笔记'+btn('查看来源','origin:65','link','text')+'</div><div class="oxCues">'+songs.map((t,j)=>'<button data-do="oxCue:'+j+'"><div>'+media(4000+j)+'<span>'+tm(a.frames[j][1])+'</span></div><b>'+esc(t)+'</b><small>'+esc(sings[j])+'</small><em>'+scoreList[j]+' 分</em></button>').join('')+'</div></div>':'')+(a?orgMarks(a):'')+'</article>'
}
const visibleRows=rows=>rows.filter(r=>inMode(r,oxScope)&&matches(r,orgFacets)&&r.text.includes(oq.toLowerCase()))
const describeRule=r=>[...(r.tags||[]),r.rate?'至少 '+r.rate+' 星':'',r.site,r.src,r.dir?folderPath(r.dir):'',r.permit,r.use,r.days?'近 '+r.days+' 天':'',r.extra].filter(Boolean).join(' + ')
function orgList(rows){
 const items=visibleRows(rows),rule=O.rules.find(x=>x.id===oxScope)
 const desc=rule?describeRule(rule)+(rule.extra==='重复线索'?' · 按相同网址、关联版本或人工标记筛选':''):oxScope==='recent'?'近 30 天内收录的素材':oxScope==='net'?'将素材拖入左侧目录，或点「整理」加入多个目录。':'虚拟目录仅保存引用，保留原文件位置。'
 return '<div class="oxLegend"><b>'+esc(quickModes[oxScope]||folderPath(oxScope)||rule?.name)+'　<small>'+items.length+' 项</small></b>'+(folder(oxScope)?btn('编辑目录','oxFolder:'+oxScope,'settings','plain'):rule?btn('编辑规则','oxRule:'+oxScope,'settings','plain'):'')+'</div><p>'+esc(desc)+'</p>'+
 '<div class="oxBatch actions"><label><input type="checkbox" id="oxAll" '+(items.length&&items.every(r=>picked.has(r.id))?'checked':'')+'> 全选</label>'+btn(picked.size?'整理已选 '+picked.size:'批量整理','oxBatch','organize',picked.size?'soft':'plain')+btn('标签管理','oxManage','settings','plain')+btn('新建智能文件夹','oxRule','spark','plain')+'</div>'+
 (items.slice(0,orgLimit).map(orgCard).join('')||blank('没有符合条件的素材',btn('查看全部','oxMode:all','','line')+btn('存链接','link','link','plain')))+(items.length>orgLimit?btn('显示更多','oxMore','','line'):'')
}
function orgSet(){
 let rows=orgRows()
 if(['all','stars'].includes(oxScope)||!quickModes[oxScope])rows.push(...musicRows())
 return rows
}
function organize(){
 let rows=orgSet(),treeRows=[...orgRows(),...musicRows()]
 let y=$('.oxTree')?.scrollTop||0
 draw('<div class="oxLayout">'+orgTree(treeRows)+'<div class="oxMain"><div class="oxBar">'+btn('目录','oxToggle','folder','line mobile')+'<div class="oxFind">'+icon('search')+input('oxQ','搜索标题、标签、作者或目录',oq,'search')+'</div>'+btn('筛选','oxFilter','settings',facetsOpen?'soft':'line')+btn('新建目录','oxFolder','plus','line')+'</div>'+
 (facetsOpen?'<div class="filters">'+pickList('ofSrc','全部来源',['网络','自摄','本机','音乐'],orgFacets.src)+pickList('ofSite','全部平台',distinct(rows.map(r=>r.site)),orgFacets.site)+pickList('ofTag','全部标签',O.tags.map(t=>t.name),orgFacets.tags?.[0])+pickList('ofPermit','使用范围',['待核实','已确认可用','仅参考','受限'],orgFacets.permit)+pickList('ofDays','收录时间',[[7,'近 7 天'],[30,'近 30 天']],orgFacets.days)+btn('清除','oxClear','','plain')+'</div>':'')+
 '<div id="oxList">'+orgList(rows)+'</div></div></div>')
 $('.oxTree').scrollTop=y
}
function orgForm(ids){
 editIds=ids
 const r=getRow(ids[0]),single=ids.length===1,e=single?r.e:{tags:[],dirs:[]}
 const suggestions=single?r.suggested:[]
 const suggestedDirs=single?O.folders.filter(f=>[...e.tags,...suggestions,r.author].includes(f.name)&&!e.dirs.includes(f.id)):[]
 popup(single?'整理素材':'批量整理 · '+ids.length+' 项',
 (single?'<h3>'+esc(r.title)+'</h3><p>'+esc(r.url||r.a?.dir)+'</p>':banner('仅追加勾选目录及标签，已有记录保留。'))+
 field(single?'整条素材标签 · 逗号分隔':'追加标签',input('oeTags','例如 美食，黄金开头',e.tags.join('，')))+
 '<div class="oxTags">'+O.tags.filter(d=>!['素材来源','使用状态','授权状态'].includes(d.group)).slice(0,12).map(t=>badge(t.name,'oxAppend:'+encodeURIComponent(t.name))).join('')+'</div>'+
 (suggestions.length?'<div class="oxSuggestion"><p>'+icon('spark')+' 根据标题、笔记和标签推荐</p><div class="oxTags">'+suggestions.map(t=>badge('+ '+t,'oxAppend:'+encodeURIComponent(t))).join('')+btn('全部采纳','oxAccept','','text')+'</div></div>':'')+
 '<div class="oxLegend">虚拟目录 · 可多选</div>'+
 '<div class="oxDirs">'+[...O.folders].sort((a,b)=>Number(e.dirs.includes(b.id))-Number(e.dirs.includes(a.id))||Number(suggestedDirs.includes(b))-Number(suggestedDirs.includes(a))).map(f=>'<label><input type="checkbox" name="od" value="'+f.id+'" '+(e.dirs.includes(f.id)?'checked':'')+'>'+esc(folderPath(f.id))+(suggestedDirs.includes(f)?' <small>推荐</small>':'')+'</label>').join('')+'</div>'+
 (single?'<div class="oxRating">'+pickList('oeRate','未评分',[1,2,3,4,5].map(i=>[i,'★'.repeat(i)]),e.rate)+'<label><input type="checkbox" id="oeDup" '+(e.dup?'checked':'')+'> 标记疑似重复</label></div>':'')+
 '<div class="actions">'+btn('保存整理','oxSave','check','primary')+btn('取消','close','','plain')+'</div>',true)
}

function orgTagForm(t){
 const d=tagDef(t)||{group:'自定义',aliases:[],hue:0}
 popup(t?'编辑标签':'新建标签',field('标签名',input('otName','名称',t))+field('分组',pickList('otGroup','选择分组',Object.keys(categories),d.group))+field('颜色',pickList('otHue','默认',hues.map((n,i)=>[i,n]),d.hue))+field('同义词 · 逗号分隔',input('otAlias','例如 路采，街头采访',d.aliases.join('，')))+(t?field('合并到另一标签 · 保留原词作为别名',pickList('otMerge','不合并',O.tags.filter(x=>x!==d).map(x=>x.name))):'')+btn('保存标签','oxTagSave:'+encodeURIComponent(t),'check','primary'))
}
function orgRuleForm(id){
 const rule=O.rules.find(r=>r.id===id)||orgFacets
 popup('智能文件夹',field('名称',input('orName','例如 街头采访精选',rule.name))+field('同时包含这些标签 · 逗号分隔',input('orTags','街访，音乐',rule.tags?.join('，')))+
 '<div class="oxFields">'+field('来源',pickList('orSrc','不限',['网络','自摄','本机','音乐'],rule.src))+field('平台或音乐目录',pickList('orSite','不限',distinct([...orgRows().map(r=>r.site),'口播伴奏','音乐素材']),rule.site))+field('最低评分',pickList('orRate','不限',[1,2,3,4,5],rule.rate))+field('收录时间',pickList('orDays','不限',[7,30,90].map(n=>[n,n+' 天内']),rule.days))+field('使用状态',pickList('orUse','不限',['已使用','未使用'],rule.use))+field('项目授权',pickList('orPermit','不限',['已确认可用','待核实','仅参考','受限'],rule.permit))+field('补充条件',pickList('orExtra','不限',['缺少网址或作者','重复线索'],rule.extra))+field('所属目录',pickList('orDir','不限',dirList(),rule.dir))+'</div><p>符合全部条件的素材将自动显示。未记录收录日期的素材不参与时间筛选。</p><div class="actions">'+btn('保存规则','oxRuleSave:'+id,'check','primary')+(rule.id?btn('移除规则','oxRuleDel:'+id,'','plain'):'')+'</div>')
}
function orgRefresh(msg){
 audioCache=null
 save(msg);close();nav()
 if(tab==='organize')organize()
 else if(tab==='music'){musicList();if(musicNow&&$('#jxMarks'))$('#jxMarks').innerHTML=orgMarks(songActive())}
 else if(tab==='web')web()
 else if(sel){detail();if(query)library()}
 else if(['all','star'].includes(tab))library()
 flash(msg)
}
function orgSelect(id){
 oxScope=id;oq='';orgLimit=20;orgFacets={};showTree=false;picked.clear()
 for(let d of lineage(id).slice(0,-1))expanded.add(d)
 if(tab!=='organize')go('organize');else organize()
}
function orgMark(a,m){
 let player=$('#musicPlayer')
 let start=m?.start??(a.audio?player?.currentTime||0:range[0]),end=m?.end??(a.audio?Math.min(start+10,a.dur):range[1])
 if(!m&&a.audio&&musicNow===a.v&&(songTrim[0]>0||songTrim[1]<a.dur))[start,end]=songTrim
 popup('标记时间段',block(a.title,'时长 '+timecode(a.dur)+' · 按秒填写')+'<div class="oxFields">'+field('入点（秒）',input('omIn','',Number(start.toFixed(3)),'number'))+field('出点（秒）',input('omOut','',Number(end.toFixed(3)),'number'))+'</div>'+field('片段标签 · 逗号分隔',input('omTags','例如 前奏，满分',m?.tags.join('，')))+btn('保存片段标签','oxMarkSave:'+a.v+':'+(m?.id||''),'check','primary'))
}
function orgAction(action){
 const [cmd,x='',z='']=action.split(':'),value=decodeURIComponent(x),val=id=>$('#'+id).value.trim()
 switch(cmd){
 case 'oxToggle':showTree=!showTree;$('.oxTree').classList.toggle('shown',showTree);return
 case 'oxMode':return orgSelect(x)
 case 'oxMore':orgLimit+=20;return organize()
 case 'oxFold':if(expanded.has(x))expanded.delete(x);else expanded.add(x);return organize()
 case 'oxFilter':facetsOpen=!facetsOpen;return organize()
 case 'oxClear':orgFacets={};oq='';picked.clear();return organize()
 case 'oxStar':oxEntry(x).star=!oxEntry(x).star;return orgRefresh(oxEntry(x).star?'已收藏素材':'已取消收藏')
 case 'oxFolder':{
 const f=folder(x)
 popup(f?'编辑目录':'新建虚拟目录',field('目录名',input('odName','例如 音乐街访',f?.name))+field('上级目录',pickList('odParent','顶层',dirList().filter(([id])=>!lineage(id).includes(x)),f?.parent??folder(oxScope)?.id))+btn('保存目录','oxFolderSave:'+x,'check','primary'))
 return}
 case 'oxFolderSave':{
 let name=val('odName'),parent=val('odParent')
 if(!name||O.folders.some(f=>f.id!==x&&f.parent===parent&&f.name===name))return flash('请填写同级内唯一的目录名')
 let id=x||'f'+uid()
 if(x)Object.assign(folder(x),{name,parent});else O.folders.push({id,name,parent})
 expanded.add(parent);orgRefresh('已保存目录');return orgSelect(id)}
 case 'oxRule':return orgRuleForm(x)
 case 'oxRuleSave':{
 const name=val('orName')
 if(!name||O.rules.some(r=>r.name===name&&r.id!==x))return flash('请填写不同的规则名')
 const rule={name,id:x||'r'+uid(),tags:recordTags(splitWords(val('orTags')))}
 for(let f of ['Src','Site','Rate','Days','Use','Permit','Extra','Dir'])rule[f.toLowerCase()]=val('or'+f)
 if(!describeRule(rule))return flash('请至少选择一项条件')
 if(x)Object.assign(O.rules.find(r=>r.id===x),rule);else O.rules.push(rule)
 orgRefresh('规则已保存');return orgSelect(rule.id)}
 case 'oxRuleDel':if(confirm('仅移除此规则，所有素材保留。')){O.rules=O.rules.filter(r=>r.id!==x);orgSelect('net');orgRefresh('已移除规则')}return
 case 'oxEdit':return orgForm([x])
 case 'oxBatch':return picked.size?orgForm([...picked]):flash('请先勾选需要整理的素材')
 case 'oxAppend':case 'oxAccept':$('#oeTags').value=distinct([...splitWords(val('oeTags')),...(cmd==='oxAccept'?getRow(editIds[0]).suggested:[value])]).join('，');return
 case 'oxSave':{
 const dirs=$$('[name=od]:checked').map(t=>t.value),tags=recordTags(splitWords(val('oeTags')))
 for(let id of editIds){
 let e=oxEntry(id)
 if(editIds.length===1)Object.assign(e,{tags,dirs,rate:+val('oeRate'),dup:$('#oeDup').checked})
 else {e.tags=distinct([...e.tags,...tags]);e.dirs=distinct([...e.dirs,...dirs])}
 }
 picked.clear();return orgRefresh('已整理 '+editIds.length+' 项')}
 case 'oxTag':orgSelect('all');orgFacets.tags=[value];facetsOpen=true;return organize()
 case 'oxManage':return popup('标签管理','<div class="actions">'+btn('新建标签','oxTagEdit','plus','primary')+'<p>点击标签设置颜色、同义词或合并。使用与授权筛选以项目记录为准。</p></div>'+Object.keys(categories).map(g=>'<div class="oxLegend">'+g+'</div><div class="oxTags">'+O.tags.filter(t=>t.group===g).map(t=>badge(t.name,'oxTagEdit:'+encodeURIComponent(t.name))).join('')+'</div>').join(''),true)
 case 'oxTagEdit':return orgTagForm(value)
 case 'oxTagSave':{
 const name=val('otName'),from=tagDef(value),dest=tagDef($('#otMerge')?.value||''),aliases=splitWords(val('otAlias'))
 if(!name||splitWords(name).length!==1||[name,...aliases].some(t=>tagDef(t)&&![from,dest].includes(tagDef(t))))return flash('名称或同义词重复，请改名或指定合并目标')
 let d=dest||{name,group:val('otGroup')||'自定义',hue:+val('otHue'),aliases:[]}
 d.aliases=distinct([...d.aliases,...aliases,value,name]).filter(t=>t!==d.name)
 O.tags=O.tags.filter(t=>t!==from)
 if(!dest)O.tags.push(d)
 dictIndex=null
 for(const r of [...Object.values(O.entries),...O.rules,...O.marks,orgFacets,...S.queries.map(q=>q.org).filter(Boolean)])if(r.tags)r.tags=distinct(r.tags.map(canon))
 orgRefresh('标签已保存');return orgAction('oxManage')}
 case 'oxCue':openAsset(getByKey('65-'+(4000+Number(x))),undefined,undefined,live);return handle('detail:标签')
 case 'oxPlay':if(trackMap.has(+x))return musicOpen(+x);openAsset(find(+x));return handle('detail:标签')
 case 'oxMark':return orgMark(find(+x))
 case 'oxMarkEdit':{let m=O.marks.find(t=>t.id===x);return orgMark(find(m.v),m)}
 case 'oxMarkSave':{
 const start=+val('omIn'),end=+val('omOut'),a=find(+x),tags=splitWords(val('omTags'))
 if(!val('omIn')||!(start>=0&&end>start&&end<=a.dur&&tags.length))return flash('请检查起止秒数和标签')
 let fid=a.frames.reduce((p,n)=>Math.abs(n[1]-start)<Math.abs(p[1]-start)?n:p)[0]
 let m={id:z||uid(),start,end,v:a.v,fid,tags:recordTags(tags)}
 if(z)Object.assign(O.marks.find(t=>t.id===z),m);else O.marks.push(m)
 oxEntry('v'+a.v);return orgRefresh('已标记 '+timecode(start)+' – '+timecode(end))}
 case 'oxSeek':{
 const m=O.marks.find(t=>t.id===x)
 if(trackMap.has(m.v))return musicOpen(m.v,m.start,m.end)
 openAsset(markedFrame(markKey(m)),m.start,m.end,live);return handle('detail:标签')}
 default:return musicAction(cmd,x,z)
 }
}
document.addEventListener('dragstart',e=>{orgDrag=e.target.closest('[data-oid]')?.dataset.oid||'';if(orgDrag)e.dataTransfer.setData('text/plain',orgDrag)})
document.addEventListener('dragend',()=>{orgDrag='';$$('.dragOn').forEach(b=>b.classList.remove('dragOn'))})
document.addEventListener('dragover',e=>{const b=e.target.closest('[data-drop]');if(b&&orgDrag){e.preventDefault();b.classList.add('dragOn')}})
document.addEventListener('dragleave',e=>e.target.closest('[data-drop]')?.classList.remove('dragOn'))
document.addEventListener('drop',e=>{
 const dest=e.target.closest('[data-drop]')?.dataset.drop
 if(!dest||!orgDrag)return
 e.preventDefault()
 for(const id of picked.has(orgDrag)?picked:[orgDrag])oxEntry(id).dirs=distinct([...oxEntry(id).dirs,dest])
 picked.clear();orgDrag='';orgRefresh('已加入 '+folderPath(dest))
})
document.addEventListener('input',e=>{
 if(e.target.id==='oxQ'){oq=e.target.value.trim();picked.clear();$('#oxList').innerHTML=orgList(orgSet())}
 if(e.target.id==='musicQ'){musicQuery=e.target.value.trim();musicLimit=50;musicList()}
})
document.addEventListener('change',e=>{
 const t=e.target,v=t.value
 if(t.dataset.pick||t.id==='oxAll'){
 if(t.dataset.pick){if(t.checked)picked.add(t.dataset.pick);else picked.delete(t.dataset.pick)}
 else picked=t.checked?new Set(visibleRows(orgSet()).map(r=>r.id)):new Set()
 $('#oxList').innerHTML=orgList(orgSet())
 }
 if(['oxSite','oxDir','oxTag','oxDays','ofSrc','ofSite','ofTag','ofPermit','ofDays'].includes(t.id)){
 let home=t.id.startsWith('ox'),f=home?orgFilter:orgFacets
 if(t.id.endsWith('Tag'))f.tags=v?[v]:null;else f[t.id.slice(2).toLowerCase()]=v
 picked.clear();if(home)library();else organize()
 }
 if(['musicDir','musicType','musicFmt'].includes(t.id)){
 if(t.id==='musicType')songFilter='';musicDir=$('#musicDir').value;musicType=$('#musicType').value;musicFmt=$('#musicFmt').value;musicLimit=50;musicList()
 }
})

function musicResults(){
 if(tab!=='all'||!query||scope!=='全部来源'||orient!=='全部画幅'||duration!=='全部时长'||permit!=='全部状态')return ''
 let q=query.toLowerCase(),found=musicRows().filter(r=>r.text.includes(q)&&matches(r,orgFilter))
 if(!found.length)return ''
 return '<div class="oxBooks">'+block('音乐素材 · '+found.length+' 项',found.slice(0,2).map(r=>r.a.file).join(' / '),btn('查看音乐','oxMusicSearch','music','text'))+'</div>'
}
