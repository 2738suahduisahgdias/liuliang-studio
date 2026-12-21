// D04 · Music browser. The player stays mounted while the result list changes.
Object.assign(icons,{
 pause:'M7 4h3v16H7zM14 4h3v16h-3z',previous:'M5 5v14M19 5L8 12l11 7z',next:'M19 5v14M5 5l11 7-11 7z',
 repeat:'M4 11V9a4 4 0 0 1 4-4h12l-3-3M20 5l-3 3M20 13v2a4 4 0 0 1-4 4H4l3 3M4 19l3-3',
 sound:'M3 10v4M7 6v12M12 3v18M17 8v8M21 10v4',volume:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14'
})
const genreList={
 '抖音热门音频':[['背景音乐',/背景音乐|music|time\.|piano|violin/i],['配音与原声',/原声|克隆|姜文|周润发|验收|context/],['音效',/sfx|heartbeat|riser|hit|braam|thunder|hard-stop/],['混音',/混音/]],
 '音乐':[['旅拍',/旅拍/],['浪漫',/浪漫/],['史诗',/史诗/],['喜剧',/喜剧/],['悬念',/悬念|神秘/],['动作',/动作|追逐/],['开场',/开场|预告/],['戏剧',/戏剧/],['氛围',/氛围|烘托/],['奇幻',/想象|Fantasy/],['情感',/催泪|悲剧|家庭/],['惊悚',/恐怖/]],
 '音效':[['转场',/转场|Swishes/],['环境',/环境|雷雨|水声|风声/],['氛围',/氛围/],['按钮',/按钮/],['动物',/动物/],['电影感',/电影感/],['上升',/上升/],['重音',/重音/],['电子',/电子/],['交通',/车|飞机/],['日常',/常用/],['清脆',/清脆|飞铃/]]
}
const songStyles=a=>((genreList[a.category]||[]).filter(([n,re])=>re.test(a.category==='抖音热门音频'?a.file:a.dir)).map(([n])=>n))
const musicFolders=()=>distinct(tracks.flatMap(t=>{const parts=t.dir.split(' / ');return parts.map((_,i)=>parts.slice(0,i+1).join(' / '))}))
let songFolders=musicFolders()
let songFilter='',songHistory=false,songLength='',songOrder='',songList=[],songRepeat=false,songLevel=.78,songEditUid=null,songTrim=[0,0],songDrag=null
S.auditions??=[]
const songEl=()=>$('#musicPlayer'),songActive=()=>trackMap.get(musicNow)
const songTime=t=>t>0&&t<1?Number(t.toFixed(3))+'s':tm(t)+(t<10?'.'+String(Math.floor(t*10)%10):'')
const songView=(d)=>'<span class="jxCover hueCover'+(Array.from(d.title).reduce((s,x)=>s*17%311+x.charCodeAt(0),0)%8)+'">'+icon(d.fmt==='MID'?'music':'play')+'</span>'
function songWave(a){
 const peaks=DATA.waves?.[a.v]
 if(!peaks)return ''
 const values=atob(peaks)
 let d=''
 for(let i=0;i<values.length;i++){
  const h=Math.max(1,Math.round(values.charCodeAt(i)/255*22))
  d+='M'+(1+i*3)+' '+(24-h)+'v'+(2*h)
 }
 return '<svg class="jxWave" viewBox="0 0 576 48" preserveAspectRatio="none" aria-hidden="true"><path stroke="currentColor" stroke-width="2" d="'+d+'"/></svg>'
}
let hiddenSongs=new Set(inventory.hiddenMusic||[]),removedView=false,batchSongs=false,songBusy=false,songUndo=null,songPending=null,songEpoch=0
const chosenSongs=new Set()
function musicTotal(){return tracks.reduce((n,t)=>n+Number(!hiddenSongs.has(t.v)),0)}
function songCountUpdate(){
 const label=$('#links [data-do="go:music"] small')
 if(label)label.textContent=musicTotal()
}
function applySongs(ids){
 hiddenSongs=new Set(ids)
 if(hiddenSongs.has(musicNow)&&!removedView){
  songEl()?.pause();musicNow=0
  if($('#musicDock'))$('#musicDock').replaceChildren()
 }
 songCountUpdate()
 if(tab==='music'&&$('#musicRows'))musicList()
}
function songTools(){
 const count=tracks.length-musicTotal()
 const text=removedView?'恢复':'隐藏'
 const loaded=songList.slice(0,musicLimit),unseen=chosenSongs.size-loaded.filter(r=>chosenSongs.has(r.a.v)).length
 const area=$('#songTools')
 area.innerHTML=btn(removedView?'返回曲库':'已隐藏 ('+count+')','oxRemoved','','line')+
 (batchSongs?btn('取消批量','oxSongBatch','','line')+btn('选已加载 '+loaded.length+' 项','oxLoadedSongs','','line')+btn('选全部匹配 '+songList.length+' 项','oxSelectSongs','','line')+(chosenSongs.size?'<small>当前未显示 '+unseen+' 项</small>'+btn('清空选择','oxClearSongs','','text'):'')+btn(text+'所选 ('+chosenSongs.size+')','oxDropSongs','','primary'):btn('批量'+text,'oxSongBatch','','line'))+
 (songUndo?btn('撤销上次'+(songUndo.hide?'恢复':'隐藏'),'oxUndoSongs','','line'):'')
 for(const b of area.querySelectorAll('button'))b.disabled=songBusy||b.dataset.do==='oxDropSongs'&&!chosenSongs.size
}
function confirmSongs(ids){
 if(!ids.length||songBusy)return
 songPending={ids,hide:!removedView}
 const action=removedView?'恢复':'从曲库隐藏'
 taskPage(action+' · '+ids.length+' 项','<div class="offReview">'+ids.map(v=>'<p>'+esc(trackMap.get(v)?.file)+'</p>').join('')+'</div><p>'+(removedView?'恢复后将重新显示在原分类中。':'保留硬盘原文件、收藏、标签及项目引用。自动扫描不会重新加入，可在「已隐藏」中恢复。')+'</p><div class="actions">'+btn('取消','close','','line')+btn('确认'+action,'oxCommitSongs','','primary')+'</div>')
}
async function changeSongs(change,undo=false){
 if(!change||songBusy)return
 close();songBusy=true;songEpoch++;if($('#songTools'))songTools()
 try{
  const res=await fetch('/music-hide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)})
  if(!res.ok)throw Error()
  const data=await res.json()
  songUndo=undo||!data.changed.length?null:{ids:data.changed,hide:!change.hide}
  chosenSongs.clear();batchSongs=false
  applySongs(data.hiddenMusic)
  for(const v of data.changed)picked.delete('v'+v)
  if(['organize','star','disk'].includes(tab))render()
  flash((undo?'已撤销操作':change.hide?'已从曲库隐藏':'已恢复')+' · '+data.changed.length+' 项')
 }catch{flash('保存失败，请检查本机服务连接')}
 finally{songEpoch++;songBusy=false;if($('#songTools'))songTools()}
}

function music(){
 draw('<div class="jxAudio"><div class="jxTop"><div class="oxFind">'+icon('search')+input('musicQ','搜索音乐、音效、文件夹或片段标签',musicQuery,'search')+'</div>'+btn('目录与标签','go:organize','organize','line')+
 '<div id="jxDrop">'+btn('项目选片 · '+project().length,'go:basket','basket','soft','查看「'+S.project+'」或拖放音频加入项目')+'</div></div>'+
 '<div class="jxNav"><button data-do="oxMusicClear">全部</button><div class="oxShort">'+[['音乐','音乐库'],['音效','音效库'],['口播伴奏','口播伴奏'],['抖音热门音频','抖音热门音频'],['网络收集音频','网络收集音频'],['MIDI','MIDI']].map(([type,title])=>btn(title,'oxCategory:'+type)).join('')+'</div>'+btn('我的收藏','oxFavMusic','star')+btn('最近试听','oxRecent','time')+'</div><div id="jxStyle"></div>'+
 '<div id="jxFilters">'+pickList('musicDir','全部原目录',songFolders,musicDir)+pickList('musicFmt','全部格式',['MP3','WAV','M4A','MID'],musicFmt)+pickList('jxLength','全部时长',['10 秒内','10 至 60 秒','1 至 3 分钟','3 分钟以上'],songLength)+'</div>'+
 '<div class="jxBar"><span id="jxCount"></span><span class="jxHelp">点击波形试听 · 拖到项目选片添加</span><div id="songTools"></div>'+pickList('jxOrder','最新添加',['最早添加','时长从短到长','时长从长到短','名称排序'],songOrder)+'</div><div id="musicRows"></div><div id="musicDock"></div></div>')
 musicList()
 if(musicNow)musicDock(musicNow,songTrim[0],false)
}
function musicControls(){
 $('#musicQ').value=musicQuery;$('#musicDir').value=musicDir;$('#musicFmt').value=musicFmt
 $('#jxLength').value=songLength;$('#jxOrder').value=songOrder
 musicList()
}
function musicList(){
 const order=$('#jxOrder')
 if(order)order.options[0].textContent=songHistory?'最近试听':'最新添加'
 const selected=musicType?'oxCategory:'+musicType:'oxMusicClear'
 for(const b of $$('.jxNav button')){
  let on=b.dataset.do===selected&&!(selected==='oxMusicClear'&&(onlyFav||songHistory))||b.dataset.do==='oxFavMusic'&&onlyFav||b.dataset.do==='oxRecent'&&songHistory
  b.classList.toggle('chosen',on);b.setAttribute('aria-pressed',String(!!on))
 }
 const subs=musicType?(genreList[musicType]||[]).map(t=>t[0]):['旅拍','浪漫','史诗','喜剧','悬念','开场','转场','环境','按钮','氛围','电影感']
 if(!subs.includes(songFilter))songFilter=''
 $('#jxStyle').innerHTML=subs.length?['',...subs].map(t=>btn(t||'全部风格','oxStyle:'+t,'',t===songFilter?'accent':'')).join(''):''
 const q=musicQuery.toLowerCase()
 const ranges={'10 秒内':[0,10],'10 至 60 秒':[10,60],'1 至 3 分钟':[60,180],'3 分钟以上':[180,Infinity]}
 let list=musicRows(removedView).filter(r=>{
 const a=r.a,styles=songStyles(a)
 return (!musicDir||a.dir===musicDir||a.dir.startsWith(musicDir+' / '))&&(!musicFmt||musicFmt===a.fmt)&&(!musicType||musicType===a.category)&&(!onlyFav||r.e.star)&&(!songHistory||S.auditions.includes(a.v))&&(!songFilter||styles.includes(songFilter))&&(!songLength||a.dur&&a.dur>=ranges[songLength][0]&&a.dur<ranges[songLength][1])&&q.split(/\s+/).every(w=>r.text.includes(w)||styles.includes(w))
 })
 if(songOrder==='名称排序')list.sort((a,b)=>a.title.localeCompare(b.title,'zh'))
 else if(songOrder==='最早添加')list.sort((a,b)=>a.a.added-b.a.added)
 else if(songOrder)list.sort((a,b)=>(a.a.dur-b.a.dur)*(songOrder==='时长从短到长'?1:-1))
 else if(songHistory)list.sort((a,b)=>S.auditions.indexOf(a.a.v)-S.auditions.indexOf(b.a.v))
 else list.sort((a,b)=>b.a.added-a.a.added)
 songList=list
 for(const v of chosenSongs)if(!trackMap.has(v)||hiddenSongs.has(v)!==removedView)chosenSongs.delete(v)
 songTools()
 $('#jxCount').innerHTML='<strong>'+list.length.toLocaleString()+'</strong> 项'+(musicType==='MIDI'?' · MIDI 仅编目':'')+((musicDir||musicType||musicFmt||songLength||musicQuery||songFilter||onlyFav||songHistory)?btn('清除条件','oxMusicClear','','text'):'')
 $('#musicRows').innerHTML=list.slice(0,musicLimit).map(({a,e,id})=>{
  const midi=a.fmt==='MID',m=marksFor(a.v).find(m=>q&&withAliases(m.tags).join(' ').toLowerCase().includes(q))
  const listen=midi?'oxEdit:'+id:'oxListen:'+a.v+':'+(m?.start||0)
  const detail=distinct([...songStyles(a),...e.tags,m?timecode(m.start):'',a.dir.split(' / ').pop()]).join(' · ')
  const wave=songWave(a)
  return '<div class="oxTrack jxItem '+(musicNow===a.v?'playing':'')+(chosenSongs.has(a.v)?' songSelected':'')+'" data-track="'+a.v+'" draggable="'+!midi+'"><button class="jxListen" data-do="'+listen+'" aria-label="'+esc(midi?'整理 MIDI':'试听 '+a.title)+'">'+songView(a)+'</button><div class="jxTitle"><button class="oxName" data-do="'+listen+'" title="'+esc(a.title+' · '+a.file)+'">'+esc(a.title)+'</button><p title="'+esc(a.dir)+'"><span class="jxMobileFmt">'+a.fmt+' · </span>'+esc(detail)+'</p></div><small class="jxFmt">'+a.fmt+'</small>'+
  (wave?'<button class="jxPlot" data-wave="'+a.v+'" title="点击波形从该处试听" aria-label="选择试听位置">'+wave+'</button>':'<span class="jxPlot">'+(midi?'仅编目':'')+'</span>')+
  '<small class="jxTime">'+(a.dur?songTime(a.dur):'—')+'</small>'+btn('','oxStar:'+id,'star','plain '+(e.star?'gold':''),e.star?'取消收藏':'收藏素材')+btn('整理','oxEdit:'+id,'organize','plain jxManage')+
  (midi?'<i></i>':btn('','oxAddSong:'+a.v,'plus','soft jxPlus','整首加入「'+S.project+'」'))+btn(batchSongs?(chosenSongs.has(a.v)?'已选':'选择'):(removedView?'恢复':'隐藏'),'oxDropSong:'+a.v,'','songRemove '+(chosenSongs.has(a.v)?'soft':'plain'))+'</div>'
 }).join('')+(list.length>musicLimit?btn('显示更多','oxMusicMore','','line'):list.length?'':blank(removedView?'已隐藏列表中没有匹配项':songHistory?'暂无匹配的试听记录':onlyFav?'还没有匹配的收藏':'未找到匹配的音乐',btn('查看全部','oxMusicClear','','line')))
 songSync()
}
function songSync(){
 const p=songEl(),playing=p&&!p.paused
 const row=$('[data-track="'+musicNow+'"] .jxCover')
 if(row)row.innerHTML=icon(playing?'pause':'play')
 const toggle=$('[data-do="oxTogglePlay"]')
 if(toggle){toggle.innerHTML=icon(playing?'pause':'play');toggle.title=playing?'暂停':'播放';toggle.setAttribute('aria-label',toggle.title)}
}
function musicOpen(v,at=0,end=null,editUid=null){
 if(tab!=='music'){musicNow=0;go('music')}
 const a=trackMap.get(v)
 if(!a)return flash('未找到音频')
 if(a.fmt==='MID')return orgForm(['v'+v])
 if(offline(a))return flash('请先连接素材硬盘')
 songEditUid=editUid
 songTrim=end===null?[0,a.dur]:[at,end]
 musicNow=v;musicDock(v,at,true)
}
function songTick(){
 const p=songEl(),a=songActive()
 if(!p||!a)return
 const t=p.currentTime
 if(!p.paused&&t>=songTrim[1]-.005&&songTrim[1]<a.dur){
  if(songRepeat)p.currentTime=songTrim[0]
  else {p.pause();p.currentTime=songTrim[1]}
 }
 const ratio=Math.min(100,100*t/a.dur)+'%'
 $('#jxPos').textContent=songTime(t)
 $('#jxTimeline').style.setProperty('--progress',ratio)
 $('#jxTimeline').setAttribute('aria-valuenow',String(Math.min(a.dur,t)))
 const row=$('.jxItem.playing .jxPlot')
 if(row)row.style.setProperty('--progress',ratio)
}
function songDrawTrim(){
 const tl=$('#jxTimeline'),a=songActive()
 if(!tl||!a)return
 tl.style.setProperty('--from',songTrim[0]*100/a.dur+'%')
 tl.style.setProperty('--to',songTrim[1]*100/a.dur+'%')
 $('#jxStart').value=songTrim[0];$('#jxEnd').value=songTrim[1]
 $('#jxAdd').textContent=(songEditUid!=null?'另存为新片段 · ':'加入选片 · ')+Number((songTrim[1]-songTrim[0]).toFixed(3))+' 秒'
}
function songSeek(t){
 const p=songEl()
 if(p)p.currentTime=Math.min(songActive().dur,Math.max(0,t))
}
function songToggle(){
 const p=songEl()
 if(!p)return flash('请在本机服务版试听')
 if(!p.paused)return p.pause()
 if(p.currentTime<songTrim[0]||p.currentTime>=songTrim[1]-.005)songSeek(songTrim[0])
 p.play().catch(()=>flash('无法试听该版本，请检查原文件'))
}
function songMove(delta){
 let ids=songList.filter(r=>r.a.fmt!=='MID').map(r=>r.a.v)
 if(!ids.length)return flash('当前列表中没有可试听的音频')
 let index=ids.indexOf(musicNow)
 musicOpen(ids[index<0?0:(index+ids.length+delta)%ids.length])
}
function musicDock(v,at,play){
 const a=trackMap.get(v),dock=$('#musicDock')
 const src=live?'/audio?id='+v:''
 const old=songEl()
 if(old)old.pause()
 dock.innerHTML='<div class="jxPlayer"><div class="jxDeck"><div class="jxNow"><b title="'+esc(a.title+' · '+a.file)+'">'+esc(a.title)+'</b><small>'+esc(a.fmt+' · '+rights(a))+'</small></div><div class="jxTransport">'+btn('','oxPrev','previous','plain','上一首')+btn('','oxTogglePlay','play','primary','播放')+btn('','oxNext','next','plain','下一首')+'</div>'+
 '<div class="jxScrub"><span class="jxClock" id="jxPos">'+songTime(at)+'</span><div tabindex="0" id="jxTimeline" role="slider" aria-label="试听进度" aria-valuemin="0" aria-valuemax="'+a.dur+'" aria-valuenow="'+at+'">'+songWave(a)+'<i></i></div><span class="jxClock">'+songTime(a.dur)+'</span></div>'+
 btn('','oxRepeat','repeat',songRepeat?'soft':'plain','循环选段')+'<label class="jxVol">'+icon('volume')+'<input aria-label="试听音量" type="range" min="0" max="1" step="0.01" value="'+songLevel+'" id="jxVolume"></label>'+btn('','oxMusicClose','close','plain','关闭试听')+'</div>'+
 (live?'<audio id="musicPlayer" preload="metadata" src="'+src+'"></audio>':banner('请在本机服务版试听。'))+
 '<div id="audioWorks" class="actions">'+workButtons(a)+'</div><div class="jxTrim">'+btn('入点','oxSetIn','','plain','将播放位置设为入点')+'<input id="jxStart" aria-label="入点秒数" type="number" min="0" step="0.001"> — '+btn('出点','oxSetOut','','plain','将播放位置设为出点')+'<input id="jxEnd" type="number" aria-label="出点秒数" step="0.001" min="0">'+btn('重置','oxFull','','plain')+btn('标记片段','oxMark:'+v,'add','line')+btn('整理','oxEdit:v'+v,'organize','plain')+btn('核对来源','oxRights:'+v,'link','plain')+btn('复制路径','oxPath:'+v,'copy','plain')+(songEditUid!=null?btn('保存本段','oxSaveTrim','','primary'):'')+'<button id="jxAdd" class="'+(songEditUid!=null?'line':'primary')+'" data-do="oxAddTrim"></button></div>'+
 '<div id="jxMarks">'+orgMarks(a)+'</div></div>'
 songDrawTrim()
 $$('.oxTrack.playing').forEach(t=>{t.classList.remove('playing');t.querySelector('.jxCover').innerHTML=icon('play');t.querySelector('.jxPlot').style.removeProperty('--progress')})
 $('[data-track="'+v+'"]')?.classList.add('playing')
 const p=songEl()
 if(!p)return
 p.volume=songLevel
 p.onloadedmetadata=()=>{if(at)songSeek(at)}
 p.onerror=()=>flash('无法试听，请检查文件版本或浏览器解码支持')
 p.ontimeupdate=songTick
 let timer
 function stopAtCut(){
  clearTimeout(timer)
  if(p!==songEl()||p.paused||songTrim[1]>=a.dur)return
  const remaining=songTrim[1]-p.currentTime
  if(remaining<.005)songTick()
  if(!p.paused)timer=setTimeout(stopAtCut,Math.max(16,Math.min(1000,remaining*1000)))
 }
 p.onplaying=stopAtCut
 p.onseeked=stopAtCut
 p.onplay=()=>{songSync();S.auditions=[v,...S.auditions.filter(id=>id!==v)].slice(0,80);save()}
 p.onpause=()=>{clearTimeout(timer);songSync()}
 p.onended=()=>{if(songRepeat){songSeek(songTrim[0]);p.play().catch(()=>{})}}
 if(play)p.play().catch(()=>{if(p===songEl())flash('点击播放键开始试听')})
}
function songAdd(v,trim=false){
 const a=trackMap.get(v)
 if(!a||a.fmt==='MID'||offline(a))return flash('该音频当前不可用')
 addCut(a,...(trim?songTrim:[0,a.dur]))
 $('#jxDrop button').innerHTML=icon('basket')+'项目选片 · '+project().length
}
function songChangeRange(x,y){
 if(!(x>=0&&y>x&&y<=songActive().dur)){flash('请检查入点、出点和时长');songDrawTrim();return}
 songTrim=[x,y];songDrawTrim();songSeek(x)
}
function songClear(){
 musicDir=musicFmt=musicType=musicQuery=songLength=songFilter=songOrder=''
 onlyFav=songHistory=false;musicLimit=50
}

function musicAction(cmd,x,z){
 const p=songEl(),a=songActive()
 switch(cmd){
 case 'oxRemoved':removedView=!removedView;chosenSongs.clear();batchSongs=false;songClear();return musicControls()
 case 'oxSongBatch':batchSongs=!batchSongs;chosenSongs.clear();return musicList()
 case 'oxLoadedSongs':for(const r of songList.slice(0,musicLimit))chosenSongs.add(r.a.v);return musicList()
 case 'oxClearSongs':chosenSongs.clear();return musicList()
 case 'oxSelectSongs':for(const r of songList)chosenSongs.add(r.a.v);return musicList()
 case 'oxDropSong':
  if(!batchSongs)return confirmSongs([+x])
  if(chosenSongs.has(+x))chosenSongs.delete(+x);else chosenSongs.add(+x)
  return musicList()
 case 'oxDropSongs':return confirmSongs([...chosenSongs])
 case 'oxCommitSongs':return changeSongs(songPending)
 case 'oxUndoSongs':return changeSongs(songUndo,true)
 case 'oxCategory':musicType=musicType===x?'':x;songFilter='';musicLimit=50;return musicControls()
 case 'oxStyle':songFilter=songFilter===x?'':x;musicLimit=50;return musicList()
 case 'oxRecall':{const c=S.used.find(c=>String(c.uid)===x);if(c)return musicOpen(c.v,c.a,c.b);return}
 case 'oxListen':if(+x===musicNow&&p&&(!+z||songTrim[0]===+z))return songToggle()
 return musicOpen(+x,+z,marksFor(+x).find(m=>+z&&m.start===+z)?.end??null)
 case 'oxTogglePlay':return songToggle()
 case 'oxPrev':return songMove(-1)
 case 'oxNext':return songMove(1)
 case 'oxRepeat':songRepeat=!songRepeat;$('[data-do=oxRepeat]').className=songRepeat?'soft':'plain';return
 case 'oxSetIn':if(p)songChangeRange(+p.currentTime.toFixed(3),songTrim[1]);return
 case 'oxSetOut':if(p)songChangeRange(songTrim[0],+p.currentTime.toFixed(3));return
 case 'oxFull':return songChangeRange(0,a.dur)
 case 'oxSaveTrim':if(songEditUid!=null&&a)return saveEditedCut(songEditUid,a,...songTrim);return
 case 'oxAddTrim':return songAdd(musicNow,true)
 case 'oxAddSong':return songAdd(+x)
 case 'oxRecent':songHistory=!songHistory;onlyFav=false;musicLimit=50;return musicControls()
 case 'oxMusicSearch':songClear();musicQuery=query;musicNow=0;return go('music')
 case 'oxMusicClear':songClear();return musicControls()
 case 'oxFavMusic':onlyFav=!onlyFav;songHistory=false;musicLimit=50;return musicControls()
 case 'oxMusicMore':musicLimit+=50;return musicList()
 case 'oxMusicClose':p?.pause();musicNow=0;songEditUid=null;$('#musicDock').innerHTML='';return musicList()
 case 'oxRights':return rightsForm(find(+x))
 case 'oxPath':{
 const a=find(+x)
 const path=a&&musicPath(a.root,a.rel)
 if(!path)return flash('请先配置音频所在目录')
 if(!navigator.clipboard)return taskPage('原文件路径',esc(path))
 return navigator.clipboard.writeText(path).then(()=>flash('已复制原文件路径')).catch(()=>taskPage('原文件路径',esc(path)))}
 }
}
document.addEventListener('input',e=>{
 if(e.target.id==='jxVolume'){songLevel=+e.target.value;if(songEl())songEl().volume=songLevel}
})
document.addEventListener('change',e=>{
 if(['jxStart','jxEnd'].includes(e.target.id))songChangeRange($('#jxStart').valueAsNumber,$('#jxEnd').valueAsNumber)
 if(['jxLength','jxOrder'].includes(e.target.id)){
 songOrder=$('#jxOrder').value;songLength=$('#jxLength').value;musicLimit=50;musicList()
 }
})
function songMouse(e,b,a){
 const r=b.getBoundingClientRect()
 return e.detail===0&&e.type==='click'?0:Math.min(a.dur,Math.max(0,(e.clientX-r.left)/r.width*a.dur))
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-wave]')
 if(!b)return
 const a=trackMap.get(+b.dataset.wave)
 const at=songMouse(e,b,a)
 if(a.v!==musicNow||!songEl())musicOpen(a.v,at)
 else{songTrim=[0,a.dur];songDrawTrim();songSeek(at);if(songEl().paused)songEl().play().catch(()=>{})}
})
document.addEventListener('pointerdown',e=>{
 const b=e.target.closest('#jxTimeline')
 if(!b||!songEl())return
 b.setPointerCapture(e.pointerId)
 const seek=ev=>{const at=songMouse(ev,b,songActive());songSeek(Math.max(songTrim[0],Math.min(songTrim[1],at)));songTick()}
 b.onpointermove=seek;b.onlostpointercapture=()=>{b.onpointermove=null}
 seek(e)
})
document.addEventListener('keydown',e=>{
 if(tab!=='music'||dialog.open||!songEl()||e.target.closest('input,textarea,jx-choice,button'))return
 if(e.key===' '){e.preventDefault();songToggle()}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();songSeek(songEl().currentTime+(e.key==='ArrowLeft'?-3:3))}
})
document.addEventListener('dragstart',e=>{
 const row=e.target.closest('.jxItem')
 if(row&&row.draggable){songDrag=+row.dataset.track;e.dataTransfer.setData('text/plain',String(songDrag));$('#jxDrop').classList.add('dropping')}
})
document.addEventListener('dragover',e=>{if(songDrag&&e.target.closest('#jxDrop'))e.preventDefault()})
document.addEventListener('drop',e=>{if(songDrag&&e.target.closest('#jxDrop')){e.preventDefault();songAdd(songDrag)}})
document.addEventListener('dragend',()=>{songDrag=null;$('#jxDrop')?.classList.remove('dropping')})
