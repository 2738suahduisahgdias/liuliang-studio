/* 镜寻工作台。只向已配对的本机请求素材 ID 和时间范围。 */
(() => {
'use strict';
window.initJx=function(){
 const root=$('jx');
 if(!root||root.dataset.ready)return;
 root.dataset.ready='1';
 root.innerHTML='<div class="jx-line jx-top"><div><h2>镜寻选镜</h2><small id="jxStats">从硬盘找画面，听原声，再挑出值得剪的几秒。</small></div><div class="jx-line"><button id="jxSelected" class="btn border compact" hidden></button><button id="jxHome" class="btn border compact" hidden>找原片</button><button id="jxLast" class="btn border compact" hidden>返回选镜</button><button id="jxJobs" class="btn border compact">最近任务</button></div></div>'+
 '<div id="jxError" role="alert" hidden></div>'+
 '<div class="jx-grid"><div class="jx-box"><div id="jxLibrary"><form id="jxForm"><select id="jxMode" aria-label="检索范围"><option value="keyword">文件与标签</option><option value="semantic">按画面找</option><option value="sound">对白与现场声</option><option value="music">音乐与音效</option></select><input id="jxQ" type="search" maxlength="80" aria-label="搜索镜寻"><button class="btn orange compact" type="submit">搜索</button></form><div id="jxHelp"></div><small id="jxCount" role="status"></small><div id="jxRows"></div><div id="jxPages" class="jx-line"></div></div>'+
 '<div id="jxTask" hidden></div></div><div class="jx-box jx-side"><div id="jxActions"></div><div id="jxHistory"></div></div></div>'+
 '<dialog id="jxMedia"><div class="jx-line"><strong id="jxMediaTitle"></strong><button class="jx-link" id="jxClose">关闭</button></div><div id="jxPlayback"></div></dialog>';
 const q=id=>$('jx'+id), add=(p,tag,text='',cls='')=>{const n=el(tag,text,cls);p.append(n);return n};
 const row=(p,cls='')=>add(p,'div','','jx-line '+cls), hint=(p,text)=>add(p,'small',text);
 const round=n=>Math.round(n*1000)/1000;
 const fmt=n=>{const x=Math.round(Math.max(0,n||0)*1000);return String(Math.floor(x/60000)).padStart(2,'0')+':'+String(Math.floor(x/1000)%60).padStart(2,'0')+(x%1000?'.'+String(x%1000).padStart(3,'0').replace(/0+$/,''):'')};
 const clock=(a,b)=>fmt(a)+' – '+fmt(b);
 const safe=path=>{const url=new URL(path,base);if(url.origin!==base)throw Error('本机媒体链接无效。');return url.href};
 function error(e){
  q('Error').textContent=e?.message||e||'';q('Error').hidden=!e;
  if(e&&q('Error').getBoundingClientRect().top<0)q('Error').scrollIntoView({block:'center'})
 }
 function btn(p,text,run,cls='jx-link'){
  const n=add(p,'button',text,cls);n.type='button';
  n.onclick=async()=>{error('');try{await run()}catch(e){error(e)}};
  return n
 }
 function control(p,title,values,value,change){
  const label=add(p,'label',title),x=add(label,'select');
  for(const [v,s] of Object.entries(values))add(x,'option',s).value=v;
  x.value=value;x.onchange=()=>change(x.value);return x
 }
 function field(p,title,value,min,max,onChange){
  const label=add(p,'label',title),x=add(label,'input');
  Object.assign(x,{type:'number',min,max,step:'0.001',value:round(value),required:true});
  x.oninput=()=>onChange(x.valueAsNumber);
  return x
 }
 const labels={running:'进行中',done:'已完成',stopped:'已停止',failed:'未完成'};
 const prefs={balanced:'画面与声音',voice:'完整对白',nature:'自然声',action:'动作与现场反应'};
 const mixes={live:'保留现场声',voice:'突出人声',ambient:'突出环境声'};
 const types={
  keyword:['文件名、拍摄地或画面标签','查文件、目录和已有标签。','山林','海边'],
  semantic:['例如，海边的落日','按画面相似度排序，点预览核对。','海边日落','手拿饮料杯'],
  sound:['例如，鸟叫、掌声或一句对白','只检索已经分析过的原声和对白。','鸟叫','笑声'],
  music:['搜索配乐、歌名或音效','按音频文件名与分类查找，使用前请核实授权。','鼓点','海浪']
 };
 const selected=[],drafts=new Map();
 let pref='balanced',asr=true,focus='',music=null,job=null,lastScan='',view='search',data=null;
 let request=0,pollID=0,timer,mediaID=0,historyID=0,submitting=false,started=false,stopping='';
 const taskView=()=>view==='job'&&job?.state==='done'&&job.kind==='scan';
 const selecting=()=>taskView()||(view==='search'&&q('Mode').value==='music'&&job?.kind==='scan'&&job.state==='done');
 const current=()=>drafts.get(job?.id);
 const scroll=()=>root.scrollIntoView({block:'start'});
 function nav(){
  q('Task').hidden=view!=='job';q('Library').hidden=view!=='search';q('Home').hidden=view==='search'&&q('Mode').value!=='music';
  q('Last').hidden=!lastScan||taskView();
  q('Selected').hidden=view!=='search'||selecting()||!selected.length;
  q('Selected').textContent='已选 '+selected.length+' · 去分析';
  q('Selected').onclick=()=>q('Actions').scrollIntoView({block:'start'});
  q('Jobs').onclick=()=>{q('History').scrollIntoView({block:'center'});historyList()};
  q('Last').onclick=()=>openJob(lastScan);
  q('Home').onclick=()=>library('keyword','')
 }
 function library(mode,word){
  pause();view='search';q('Mode').value=mode;q('Q').value=word;help();nav();actions();search(0);scroll()
 }
 function help(){
  const h=q('Help'),[placeholder,txt,...samples]=types[q('Mode').value];h.replaceChildren();
  q('Q').placeholder=placeholder;hint(h,txt);
  for(const word of samples)btn(h,word,()=>{q('Q').value=word;return search(0)},'jx-chip')
 }
 q('Form').onsubmit=e=>{e.preventDefault();search(0)};
 q('Mode').onchange=()=>{q('Q').value='';help();nav();actions();search(0);q('Q').focus()};
 async function search(offset){
  const mode=q('Mode').value,query=q('Q').value.trim(),serial=++request;
  data=null;q('Rows').replaceChildren();q('Pages').replaceChildren();error('');
  if(!query&&mode==='semantic'){q('Count').textContent='写下想看到的画面，或点上面的例子。';return}
  q('Count').textContent='正在读取本机镜寻…';
  try{
   const result=await call('jx-search',{mode,query,limit:12,offset});
   if(request!==serial)return;
   data={...result,mode,query,offset};
   const s=result.summary;
   if(s&&Number.isFinite(s.total))q('Stats').textContent=[s.total.toLocaleString('zh-CN')+' 条视频',s.hours!=null?s.hours+' 小时':'',s.vectors!=null?s.vectors.toLocaleString('zh-CN')+' 个画面向量':''].filter(Boolean).join('　·　');
   drawRows()
  }catch(e){if(serial===request){q('Count').textContent='';error(e)}}
 }
 const sourceKey=item=>item.id+'@'+Number(item.t||0);
 const chosen=item=>selected.find(f=>f.key===sourceKey(item));
 function choose(item){
  const existing=chosen(item);
  if(existing)selected.splice(selected.indexOf(existing),1);
  else{
   if(selected.length>=12)throw Error('一次最多分析 12 段，请先移除一段。');
   const seconds=round(Math.min(90,item.duration)),start=round(Math.max(0,Math.min(item.duration-seconds,(item.t||0)-seconds/2)));
   if(seconds<1)throw Error('这条素材不足一秒。');
   selected.push({...item,key:sourceKey(item),start,seconds});
   if(!focus&&['semantic','sound'].includes(data.mode))focus=data.query
  }
  drawRows();actions()
 }
 function drawRows(){
  if(!data)return;
  const p=q('Rows'),pages=q('Pages'),{mode,items,total,offset,query}=data;p.replaceChildren();pages.replaceChildren();
  const sound=mode==='music';
  q('Count').textContent=items.length?'共 '+total.toLocaleString('zh-CN')+' 条'+(query?'　·　'+query:''):mode==='sound'?'暂无匹配。先在文件与标签中选片，分析原声后再来找。':'没有匹配结果，请换个关键词。';
  items.forEach(item=>{
   const line=add(p,'article','','jx-hit'),left=add(line,'div','','jx-main'),tools=row(line);
   add(left,'strong',item.name).title=item.name;
   hint(left,[item.group,item.kind,fmt(item.duration),mode==='sound'?'音轨命中':item.match,item.used?'已用 '+item.used+' 次':'',item.t?'定位 '+fmt(item.t):''].filter(Boolean).join(' · '));
   if(item.tags?.length)hint(left,item.tags.slice(0,3).join('、'));
   if(sound){
    btn(tools,'试听',()=>preview(item,0,0,true));
    const used=music?.id===item.id;
    btn(tools,used?'已选配乐':'用作配乐',()=>pickMusic(used?null:item),'jx-chip').setAttribute('aria-pressed',String(used))
   }else{
    const used=!!chosen(item);
    btn(tools,'预览',()=>preview(item,Math.max(0,(item.t||0)-3),12));
    btn(tools,used?'已选':'＋ 选取',()=>choose(item),'jx-chip').setAttribute('aria-pressed',String(used))
   }
  });
  if(offset||offset+12<total){
   const go=n=>{search(n);q('Form').scrollIntoView({block:'start'})};
   btn(pages,'上一页',()=>go(offset-12)).disabled=!offset;
   hint(pages,(1+offset/12)+' / '+Math.ceil(total/12));
   btn(pages,'下一页',()=>go(offset+12)).disabled=offset+12>=total
  }
 }
 const pause=()=>root.querySelectorAll('audio,video').forEach(m=>m.pause());
 q('Close').onclick=()=>q('Media').close();
 q('Media').onclose=()=>{mediaID++;pause();q('Playback').replaceChildren()};
 async function preview(item,start,seconds,audio=false){
  if(!(start>=0)||!audio&&!(seconds>0))throw Error('请先检查时间范围。');
  const p=q('Playback'),modal=q('Media'),serial=++mediaID;
  pause();p.replaceChildren();q('MediaTitle').textContent=item.name;
  if(!modal.open)modal.showModal();
  hint(p,audio?'正在读取音频…':'正在准备带原声的预览…');
  try{
   const res=await call(audio?'jx-listen':'jx-preview',{id:item.id,start:round(start),...(audio?{}:{seconds:round(Math.min(90,Math.max(1,seconds)))})});
   if(serial!==mediaID||!modal.open)return;
   p.replaceChildren();const player=add(p,audio?'audio':'video');
   player.controls=true;player.playsInline=true;
   player.onerror=()=>hint(p,'浏览器无法播放该预览，请检查本机连接。');
   player.src=safe(res.url);
   hint(p,'原文件 '+clock(res.start,res.end??res.start+res.duration)+(seconds>90?' · 仅预览前 90 秒':seconds>0&&seconds<1?' · 不足 1 秒的片段会连同相邻画面预览':''));
   if(!audio&&item.t>res.start&&item.t<res.end)hint(p,'命中原片 '+fmt(item.t)+'，位于预览中的 '+fmt(item.t-res.start)+'。');
   const line=row(p);
   if(audio)btn(line,'从当前时刻用作配乐',()=>{pickMusic(item,round(res.start+player.currentTime));modal.close()},'btn orange compact');
   else if(view==='search'&&!chosen(item))btn(line,'选取这条素材',()=>{modal.close();choose(item)},'btn orange compact');
   player.play().catch(()=>{})
  }catch(e){if(serial===mediaID){p.replaceChildren();hint(p,e.message)}}
 }
 function pickMusic(item,offset=0){
  music=item?{...item,offset}:null;drawRows();actions();
  if(music&&selecting()&&view==='search'){view='job';nav();actions();scroll()}
 }
 function track(p){
  const top=row(p);add(top,'strong',music?'配乐':'可选配乐');
  btn(top,music?'更换':'选择音乐',()=>library('music',''));
  if(!music)return;
  const m=music;hint(p,m.name+' · '+fmt(m.duration));
  const r=row(p);
  field(r,'音乐起点 / 秒',m.offset,0,m.duration-.001,v=>{m.offset=v});
  btn(r,'试听',()=>preview(m,m.offset,0,true));btn(r,'移除',()=>pickMusic(null));
  hint(p,'配乐随现场声压低。时长不足会淡出，不循环。')
 }
 const validSource=c=>Number.isFinite(c.start+c.seconds)&&c.start>=0&&c.seconds>=1&&c.seconds<=180&&c.start+c.seconds<=c.duration+.001;
 function sources(p){
  const top=row(p);add(top,'h3','待分析 · '+selected.length);
  if(!selected.length){
   hint(p,'在原片旁点「选取」，从命中位置附近分析最多 90 秒。可以自行改起点和时长。');
   if(music)track(p);
   return
  }
  const tally=hint(top,''),items=add(p,'div','','jx-stack');
  selected.forEach((item,i)=>{
   const part=add(items,'div','','jx-part'),r=row(part);add(r,'b',(i+1)+' · '+item.name);
   btn(r,'移除',()=>{selected.splice(i,1);drawRows();actions()});
   const edits=row(part,'jx-fields');
   field(edits,'起点 / 秒',item.start,0,item.duration-1,v=>{item.start=v;update()});
   field(edits,'时长 / 秒',item.seconds,1,Math.min(item.duration,180),v=>{item.seconds=v;update()});
   btn(edits,'预览',()=>preview({...item,t:item.t},item.start,item.seconds));
   hint(part,'原片 '+fmt(item.duration))
  });
  control(p,'优先寻找',prefs,pref,v=>pref=v);
  const label=add(p,'label','想找到什么（选填）'),kw=add(label,'input');kw.maxLength=80;kw.placeholder='例如，水花、转头或笑声';kw.value=focus;kw.oninput=()=>focus=kw.value;
  const cb=add(p,'label','','jx-check'),check=add(cb,'input');check.type='checkbox';check.checked=asr;check.onchange=()=>asr=check.checked;cb.append('同时转写对白');
  const note=hint(p,''),start=btn(p,'分析画面和原声',()=>submit('jx-start',{files:selected.map(({id,start,seconds})=>({id,start,seconds})),query:focus.trim(),asr,pref}),'btn orange jx-primary');
  function update(){
   const sum=round(selected.reduce((n,r)=>n+r.seconds,0));tally.textContent=fmt(sum)+' / 15:00';
   const bad=selected.findIndex(r=>!validSource(r));
   const msg=bad>=0?'第 '+(bad+1)+' 段请选原片内的 1–180 秒。':sum>900?'总时长超过 15 分钟，请缩短选段。':'';
   note.textContent=msg||'仅分析选定区间，保留原片。';note.className=msg?'jx-warn':'';
   start.disabled=!!msg||submitting
  }
  update();
  if(music)track(p)
 }
 async function submit(route,payload){
  if(submitting||!LLVideoRead.ready(voiceReview))return;
  submitting=true;actions();
  try{const res=await call(route,payload);await openJob(res.id);historyList()}
  finally{submitting=false;actions()}
 }
 async function historyList(){
  const p=q('History'),id=++historyID;
  try{
   const {items}=await call('jx-history');
   if(id!==historyID)return;
   p.replaceChildren();const h=row(p);add(h,'h3','最近任务');btn(h,'刷新',historyList);
   if(!items.length)hint(p,'完成分析和出片后，可以从这里回看。');
   const list=add(p,'div','','jx-history-list');
   for(const it of items){
    const b=btn(list,'',()=>openJob(it.id),'jx-history-item');
    add(b,'strong',it.name);
    hint(b,[it.kind==='render'?'成片':'选镜',labels[it.state]||it.state,it.created?.slice(5,16).replace('T',' ')].join(' · '))
   }
  }catch(e){if(id===historyID){p.replaceChildren();btn(p,'重新读取任务',historyList);hint(p,e.message)}}
 }
 function toggleClip(c){
  const {clips}=current(),i=clips.findIndex(x=>x.key===c.key);
  if(i>=0)clips.splice(i,1);
  else{
   if(clips.length>=12)throw Error('一次出片最多 12 镜。请先移除一个镜头。');
   clips.push({...c})
  }
  renderTask();actions()
 }
 function candidates(p){
  const {candidates:list,sources:files,notes=[],methods=[]}=job;
  const {clips}=current(),intro=row(p);
  add(intro,'h3','推荐镜头 · '+list.length);
  btn(intro,'调整顺序和声音',()=>q('Actions').scrollIntoView({block:'start'}));
  hint(p,[prefs[job.pref],job.query,files.length+' 段原片','标签和转写供参考，出片前请复听。'].filter(Boolean).join(' · '));
  const details=add(p,'details');
  add(details,'summary','分析依据'+(notes.length?' · '+notes.length+' 条提示':''));
  for(const r of files)hint(details,r.name+'　'+clock(r.start,r.end)+'　'+r.frames+' 帧 · '+r.events+' 个声音事件 · '+r.speech+' 段对白');
  for(const m of methods)hint(details,m);
  for(const n of notes)add(details,'small',n,'jx-warn');
  list.forEach(c=>{
   const idx=clips.findIndex(x=>x.key===c.key),item=clips[idx]||c;
   const card=add(p,'article','','jx-candidate'+(idx>=0?' jx-on':'')),top=row(card);
   add(top,'b',clock(c.start,c.end));
   const buttons=row(top);
   btn(buttons,'看片段',()=>preview(c,c.start,c.end-c.start));
   btn(buttons,idx>=0?'已选 · '+(idx+1):'＋ 采用',()=>toggleClip(c),'jx-chip').setAttribute('aria-pressed',String(idx>=0));
   hint(card,c.name+(c.labels?.length?'　·　'+c.labels.join('、'):''));
   const why=(c.why||[]).join(' · ');
   if(why)add(card,'p',why);
   if(c.wave?.length){
    const wave=add(card,'div','','jx-wave');wave.setAttribute('aria-hidden','true');
    for(const z of c.wave)add(wave,'i').style.height=Math.max(4,Math.min(100,Math.round(z*100)))+'%'
   }
   const sounds=[...new Set((c.events||[]).map(e=>e.label))].join('、');
   if(sounds)hint(card,'原声候选　'+sounds);
   const script=(c.speech||[]).map(s=>s.text).join(' ');
   if(script)add(card,'p','“'+script+'”','jx-speech');
   if(c.events?.length||c.speech?.length){
    const stamps=add(card,'details');add(stamps,'summary','声音时间点');
    const entries=[...(c.speech||[]),...(c.events||[])].sort((a,b)=>a.start-b.start);
    for(const e of entries){
     if(!Number.isFinite(e.start)||!Number.isFinite(e.end))continue;
     const a=Math.max(c.low,e.start-.5),b=Math.min(c.high,e.end+.5);
     btn(stamps,clock(e.start,e.end)+'　'+(e.text||e.label),()=>preview(c,a,b-a),'jx-link jx-stamp')
    }
   }
   if(c.cutCheck)add(card,'small','剪口可能截断对白，请复听。','jx-warn');
   if(item.start!==c.start||item.end!==c.end)hint(card,'已调整成 '+clock(item.start,item.end)+'，在出片顺序中试听。')
  })
 }
 function timeline(p){
  const draft=current(),{clips}=draft;
  const top=row(p);add(top,'h3','出片顺序 · '+clips.length);
  const tally=hint(top,'');
  hint(p,'首次打开先选前 3 镜。按原片秒数修改剪点。');
  const stack=add(p,'div','','jx-stack');
  clips.forEach((c,i)=>{
   const part=add(stack,'div','','jx-part'),top=row(part);
   add(top,'b',(i+1)+' · '+c.name);
   const tools=row(part);
   function move(to){
    clips.splice(i,1);clips.splice(to,0,c);
    if(view==='job')renderTask();
    actions()
   }
   btn(tools,'前移',()=>move(i-1)).disabled=i===0;
   btn(tools,'后移',()=>move(i+1)).disabled=i===clips.length-1;
   btn(tools,'移除',()=>toggleClip(c));
   const r=row(part,'jx-fields');
   field(r,'入点 / 秒',c.start,c.low,c.high,v=>{c.start=v;update()});
   field(r,'出点 / 秒',c.end,c.low,c.high,v=>{c.end=v;update()});
   btn(r,'预览',()=>preview(c,c.start,c.end-c.start));
   const note=row(part);hint(note,'可用 '+clock(c.low,c.high));
   btn(note,'还原',()=>{
    const raw=job.candidates.find(r=>r.key===c.key);Object.assign(c,raw);
    if(view==='job')renderTask();actions()
   })
  });
  if(!clips.length)hint(p,'在推荐镜头中点击「采用」。');
  control(p,'声音处理',mixes,draft.mode,v=>draft.mode=v);
  track(p);
  const note=hint(p,'');
  const picks=()=>clips.map(({key,start,end})=>({key,start,end}));
  const submitBtn=btn(p,'合成并审片',()=>{
   if(music&&(!Number.isFinite(music.offset)||music.offset<0||music.offset>=music.duration))throw Error('请选择音频文件内的音乐起点。');
   const body={id:job.id,clips:picks(),mode:draft.mode};
   if(music){body.music=music.id;body.offset=music.offset}
   return submit('jx-render',body)
  },'btn orange jx-primary');
  const sendBoard=btn(p,'选段进分镜',()=>{
   try{sessionStorage.setItem('ll.picks',JSON.stringify({id:job.id,clips:picks()}))}
   catch{throw Error('浏览器无法保存剪点，请允许本站使用会话存储后重试。')}
   location.href='./#picks'
  },'btn border compact');
  function update(){
   const sum=round(clips.reduce((s,c)=>s+c.end-c.start,0));
   tally.textContent=fmt(sum)+' / 05:00';
   const bad=clips.findIndex(c=>!(c.start>=c.low&&c.end<=c.high&&round(c.end-c.start)>=.3&&round(c.end-c.start)<=90));
   const msg=bad>=0?'第 '+(bad+1)+' 镜请在可用范围内选 0.3–90 秒。':sum>300?'总长超过 5 分钟，请缩短镜头。':'';
   note.textContent=msg||'按上方顺序合成，完成后检查画面与音轨。';note.className=msg?'jx-warn':'';
   sendBoard.disabled=submitBtn.disabled=!!msg||!clips.length||submitting
  }
  update()
 }
 function actions(){
  nav();
  const p=q('Actions');p.replaceChildren();
  if(selecting())timeline(p);
  else if(view==='search')sources(p);
  else if(job?.parent){
   add(p,'h3','继续调整');
   btn(p,'返回原选镜任务',()=>openJob(job.parent),'btn border compact')
  }
 }
 function result(p){
  const player=add(p,'video','','jx-film');player.controls=true;player.playsInline=true;player.preload='metadata';player.src=safe(job.url);
  player.onerror=()=>hint(p,'成片链接可能已过期，请从最近任务重新打开。');
  const links=row(p);
  for(const [key,title] of [['url','保存成片'],['edl','下载剪辑表'],['report','下载交付记录']]){
   if(!job[key])continue;
   const link=add(links,'a',title,key==='url'?'btn orange compact':'jx-link');
   const url=new URL(safe(job[key]));url.searchParams.set('download','1');link.href=url.href;link.download=''
  }
  const edit=add(links,'a','按剪点编辑分镜','btn border compact');edit.href='./#cut-'+encodeURIComponent(job.id);
  add(p,'h3','声音与技术审片');
  hint(p,[mixes[job.mode],Number.isFinite(job.lufs)?job.lufs+' LUFS':'',Number.isFinite(job.peak)?job.peak+' dBTP':''].filter(Boolean).join(' · '));
  add(p,'p',job.qc?.summary||job.message);
  for(const t of new Set([...(job.qc?.warnings||[]),...(job.notes||[])]))add(p,'small',t,'jx-warn')
 }
 function renderTask(){
  const p=q('Task');p.replaceChildren();
  if(!job){hint(p,'正在读取任务…');return}
  const sources=job.sources?.filter(x=>x.videoRead)||[];
  if(sources.length){
   for(const source of sources){
    add(p,'b',source.name+' · '+clock(source.start,source.end));
    p.append(LLVideoRead.report(source.videoRead))
   }
  }else p.append(LLVideoRead.report(job.videoRead??(job.videoReadEnabled===false?{status:'local'}:null)));
  if(job.kind==='scan'&&job.state==='done'){candidates(p);return}
  const top=row(p);add(top,'h3',job.kind==='scan'?'分析画面和原声':'合成与审片');
  add(top,'span',labels[job.state]||job.state,'pill'+(job.state==='done'?' ready':''));
  hint(p,job.name);
  if(job.state==='done'&&!LLVideoRead.blocked(job.videoRead))result(p);
  else{
   const m=add(p,'p',job.message);m.setAttribute('role','status');
   if(job.state==='running'){
    const bar=add(p,'progress');bar.setAttribute('aria-label','本机任务运行中');
    if(job.kind==='scan'||job.kind==='render'){
     const title=job.kind==='scan'?'停止分析':'停止合成与审片';
     const stop=btn(p,title,async()=>{
      stopping=job.id;stop.disabled=true;stop.textContent='正在停止…';
      try{await call('jx-stop',{id:job.id})}catch(e){stopping='';stop.disabled=false;stop.textContent=title;throw e}
     },'btn border compact');
     if(stopping===job.id){stop.disabled=true;stop.textContent='正在停止…'}
    }
   }
  }
 }
 async function openJob(id){
  pause();clearTimeout(timer);const serial=++pollID;
  view='job';job=null;error('');renderTask();actions();scroll();
  async function poll(){
   try{
    const value=await call('jx-status',{id});
    if(serial!==pollID)return;
    job=value;
    if(job.kind==='scan'&&job.state==='done'){
     lastScan=job.id;
     if(!drafts.has(job.id))drafts.set(job.id,{clips:job.candidates.slice(0,3).map(c=>({...c})),mode:job.pref==='voice'?'voice':job.pref==='nature'?'ambient':'live'})
    }
    renderTask();actions();
    if(job.state==='running')timer=setTimeout(poll,2500);
    else historyList()
   }catch(e){
    if(serial!==pollID)return;
    const p=q('Task');p.replaceChildren();hint(p,e.message);btn(p,'重试',()=>openJob(id))
   }
  }
  await poll()
 }
 function activate(){
  if(root.hidden||root.closest('[hidden]')){
   pause();
   if(q('Media').open)q('Media').close();
   return
  }
  if(!started){
   started=true;
   const trip=location.hash==='#jingxun'?new URLSearchParams(location.search).get('trip'):null;
   if(trip==='sound')q('Mode').value='sound';
   help();actions();
   if(/^\d{8}-\d{6}-[a-f0-9]{8}$/.test(trip))openJob(trip);
   else search(0)
  }
  historyList()
 }
 const observer=new MutationObserver(activate);
 for(let n=root;n;n=n.parentElement)observer.observe(n,{attributes:true,attributeFilter:['hidden']});
 activate()
};
})();
