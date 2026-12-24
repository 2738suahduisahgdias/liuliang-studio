
/* 本机成片与修改选段的时钟统一使用来源片秒数。 */
(()=>{
'use strict';
const {api,escape:e,archive,labels,read,write}=window.LL;
const ops={zoom:'向标记处推近 9%',freeze:'定格画面，保留声音',quiet:'整段声音降低 6 dB',dim:'降低画面亮度',baseline:'换成另一历史版本'};
const num=n=>Math.round(n*1000)/1000, clock=n=>{const ticks=Math.round((Number(n)||0)*100);return String(Math.floor(ticks/6000)).padStart(2,'0')+':'+(ticks%6000/100).toFixed(2).padStart(5,'0')};
const b=(key,label,c='btt sm',extra='')=>'<button type="button" data-w="'+key+'" class="'+c+'" '+extra+'>'+label+'</button>';
const row=s=>'<div class="line">'+s+'</div>', small=s=>'<small>'+s+'</small>',tag=s=>'<span class="chip">'+s+'</span>';
const link=(url,name)=>url?'<a href="'+e(url)+'?download=1" download class="btt sm">'+name+' ↓</a>':'';
const state=x=>e(labels[x.state]||x.state);
const busy=x=>['running','queued'].includes(x.state);
function reviewRanges(job,duration){
 const k=job.koubo||{},result=[[0,Math.min(5,duration||5),'开头']];
 let pos=0;
 const map=(k.cuts||[]).map(([a,z])=>{const p=pos;pos+=z-a;return {a,z,p}});
 const stops=[];
 for(const row of k.protected||[]){
  const desc=row.text||row.reason||'';
  if(!/笑|掌声|欢呼|停顿|语气/.test(desc))continue;
  const hit=map.find(c=>c.a<row.end&&c.z>row.start);
  if(!hit)continue;
  const t=hit.p+Math.max(0,row.start-hit.a);
  stops.push([t,/笑/.test(desc)?'保留笑声':'保留现场反应'])
 }
 for(const r of k.decisions||[]){
  if(r.action!=='remove'||!(/重说|口误|重录/.test(r.reason||'')))continue;
  const left=map.find(c=>Math.abs(c.z-r.start)<.03);
  if(!left)continue;
  const t=left.p+left.z-left.a;
  if(map.some(c=>Math.abs(c.a-r.end)<.03&&Math.abs(c.p-t)<.03))stops.push([t,r.end-r.start<1?'口误剪口':'跳过重录']);
 }
 for(const [t,label] of stops.sort((a,b)=>a[0]-b[0])){
  if(t<5||t>=duration-5||result.length>=5||result.some(([a,z])=>a<=t+1&&z>=t-1))continue;
  const next=[num(t-1.6),num(Math.min(duration,t+2.9)),label];
  if(label==='保留笑声'&&result.some(x=>x[2]===label))next[2]='再听笑声';
  result.push(next)
 }
 if(duration>10)result.push([num(duration-5),duration,'结尾']);
 return result
}
function mount(box,{key,kind,open,notify}){
 let active=true,timeout=0,frame=0,seq=0;
 const valid=()=>active&&box.isConnected;
 const $=sel=>box.querySelector(sel);
 const control=name=>$('[data-w="'+name+'"]');
 const goSource=source=>open(source.startsWith('job:')?source:'case:'+source);
 const treat=async (button,fn)=>{
 if(button.disabled)return;
 button.disabled=true;
 try{await fn()}catch(err){if(valid())notify(err.message)}
 finally{button.disabled=false}
 };
 const stages=['接收','读片','选材','净剪','合成','审片','交付'];
 function progress(x,rev){
 const step=Number(x.stage)||0;
 const progress=rev?'<progress max="1" value="'+Number(x.progress)+'"></progress>'+small('已处理 '+Number(x.seconds).toFixed(2)+' / '+Number(x.duration).toFixed(2)+' 秒'):
 '<div class="stageList">'+stages.map((s,i)=>'<span class="'+(x.state==='done'||i<step?'ok':i===step?'now':'')+'">'+s+'</span>').join('')+'</div>';
 const events=x.events||[];
 const details=rev?small(clock(x.start)+' – '+clock(x.end)+' · '+e(ops[x.op])+'　'+e(x.note)):
 '<details '+(busy(x)?'open':'')+'><summary>制作记录 · '+events.length+' 条</summary><div class="events">'+events.slice().reverse().map(z=>row(tag(e(stages[z.stage]||'记录'))+e(z.message)+small(e(z.time)))).join('')+'</div></details>';
 return '<div class="down panel"><div class="between"><h2>'+e(x.title||x.name||'本机项目')+'</h2>'+tag(state(x))+'</div>'+progress+'<b>'+e(x.message)+'</b>'+details+
 row((busy(x)?b('stop','停止任务'):!rev&&['held','cancelled'].includes(x.state)&&x.kind==='upload'?b('resume','继续任务'):'')+(rev?b('source','查看来源片'):'')+link(LLVideoRead.blocked(x.videoRead)?null:x.links?.film,rev?'下载选段':'下载成片')+link(x.links?.edl,'剪点表')+link(x.links?.data,'交付记录'))+
 (x.qc?small('技术检测 · '+e(x.qc.summary||x.qc.frames+' 帧')):'')+'</div>'
 }
 async function load(){
 const turn=++seq;
 try{
 if(kind==='case'){
 const item=archive.find(x=>x.id===key);
 const m=await api('studio-case',{id:key});
 const ranges=item.id==='mountain'?[[2,3.9,'破水升空'],[4,8,'贴水飞行'],...item.ranges.filter(r=>r[2]!=='破水升空')]:item.ranges;
 if(valid())player({item,source:key,a:m.a,b:m.b,duration:m.duration,title:m.title,labels:[item.a,item.b],tip:item.tip,ranges});
 return
 }
 const rev=kind==='revision',x=await api(rev?'studio-status':'job',{id:key});
 if(!valid()||turn!==seq)return;
 if(!rev&&x.kind==='koubo'&&(busy(x)||x.state!=='done'||!x.links?.film)){
  LLVoice.waiting(box,x,{open,cancel:ev=>treat(ev.currentTarget,async()=>{
   if(!confirm('停止这次口播制作？原片与已交付版本会保留。'))return;
   await api('cancel',{id:key});clearTimeout(timeout);load()
  })});
  if(busy(x))timeout=setTimeout(load,1800);
  return
 }
 if(busy(x)||x.state!=='done'||!x.links?.film||LLVideoRead.blocked(x.videoRead)){
 box.innerHTML=progress(x,rev);
 box.firstElementChild.append(LLVideoRead.report(x.videoRead));
 if(control('stop'))control('stop').onclick=ev=>treat(ev.currentTarget,async()=>{
 if(!confirm('停止当前制作任务？原片会保留。'))return;
 await api(rev?'studio-cancel':'cancel',{id:key});clearTimeout(timeout);load()
 });
 if(control('resume')){
 const review=LLVideoRead.choice();control('resume').parentElement.before(review);
 control('resume').onclick=ev=>treat(ev.currentTarget,async()=>{if(!LLVideoRead.ready(review))return;await api('resume',{id:key});load()});
 }
 if(control('source'))control('source').onclick=()=>goSource(x.source);
 if(busy(x))timeout=setTimeout(load,1200);
 return
 }
 if(rev){
 if(!x.original){box.innerHTML=progress(x,true)+'<video controls playsinline class="refmovie" src="'+e(x.url)+'"></video>'+small('来源片不可用，暂时无法对比。');box.firstElementChild.append(LLVideoRead.report(x.videoRead));control('source').onclick=()=>goSource(x.source);return}
 player({rev:x,source:x.source,a:x.original,b:x.url,origin:x.start,duration:x.duration,title:x.title,labels:['修改前','修改后'],tip:'B 是独立选段，时码沿用来源片。切换试听，或并排比较画面。',ranges:[[x.start,x.end,ops[x.op]]]});
 }else{
 const duration=Number(x.qc?.seconds||x.seconds)||0;
 player({job:x,source:'job:'+key,a:x.links.base,b:x.links.film,duration,title:x.name,labels:['净剪','成片'],tip:'显示真实任务记录。选中一段，点击画面指定要改的位置。',ranges:x.kind==='koubo'?reviewRanges(x,duration):[[0,Math.min(5,duration||5),'开头']]})
 }
 }catch(err){
 if(valid()){box.innerHTML='<section class="panel down">'+e(err.message)+row(b('retry','重新连接')+b('jobs','查看项目'))+'</section>';control('retry').onclick=load;control('jobs').onclick=()=>open('projects')}
 }
 }
 function player(m){
 const ko=m.job?.kind==='koubo';
 let showRevision,bridge,newFilm=false;
 const rev=m.rev,origin=m.origin||0,choiceKey='ll.decisions.'+m.source,notesKey='ll.notes.'+m.source;
 const notes=()=>read(notesKey,[]);
 let endTime=origin+m.duration,selected=1,pair=false,running=false,limit=null,loop=false,point=null,range=0,loading=0;
 let [start,end]=m.ranges[0],pos=start;
 const side=rev?
 '<h2>验收这一段</h2>'+tag('选段已生成')+'<div class="cutnotes"><b>'+e(ops[rev.op])+'</b>'+small(e(rev.note||'按所选参数生成'))+'</div>'+row(link(rev.url,'下载修订选段')+b('source','回到来源片'))+'<div id="decision" class="down"></div>'+small('采用和回退只更新本机选段记录，保留原来的完整影片。'):
 '<div id="bridge-tasks" hidden></div><div class="between"><h2>指出要改的地方</h2><span class="chip" id="bridge-version"></span></div><div class="timelabel"><label>起 <input aria-label="开始秒数" type="number" min="0" step=".001" id="markStart"></label><span>—</span><label>止 <input aria-label="结束秒数" type="number" min="0" step=".001" id="markEnd"> 秒</label></div>'+
 row(b('in','此处开始')+b('out','此处结束')+b('erase','清除标记','link'))+
 '<div id="point" class="sub"></div><textarea rows="3" maxlength="500" id="comment" aria-label="修改意见" placeholder="向我点的位置推近一点，保留原声。"></textarea><div id="bridge-compose"></div>'+
 '<details class="bridge-manual" '+(window.LLBridge?'':'open')+'><summary>保存意见与手动修改</summary><div class="down">'+
 row(b('save','保存意见')+b('suggest','让 Codex 解读','btt dark sm'))+
 small('仅解读上方文字，最多 300 字，使用当前账号额度。确认后才生成选段。')+
 '<div id="suggestion" class="notice" hidden role="status"></div><label><span class="lab">本机可执行的修改</span><select id="operation"><option value="">选一种操作，或让 Codex 建议</option>'+Object.entries(ops).filter(([k])=>k!=='baseline'||m.item).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'+
 b('revise','确认生成修改选段','btt prime wide','disabled')+small('每次 0.1–60 秒，另存一段用于对比。原片保留。')+'<div class="hr"></div><div id="records" class="down tight"></div></div></details>';
 box.querySelectorAll('video').forEach(v=>v.pause());
 box.innerHTML='<div class="flowBody'+(ko?' ko-done':'')+'"><div class="down"><div class="panel down">'+
 '<div class="between"><h2>'+e(m.title)+'</h2>'+tag(rev?'返修对照':m.job?'任务已完成':'历史对照')+'</div>'+
 row(b('a','A · '+e(m.labels[0]),'seg')+b('b','B · '+e(m.labels[1]),'seg on')+b('pair','并排对比','seg'))+
 '<div id="screens">'+[m.a,m.b].map((url,i)=>'<div class="videoreview" '+(i?'':'hidden')+'><video playsinline preload="metadata" disablepictureinpicture src="'+e(url)+'"></video><span class="labeltop">'+(i?'B':'A')+'</span><span class="annotationMark" hidden></span></div>').join('')+'</div>'+
 '<div class="scrubbar"><div><span class="chosenband"></span></div><input aria-label="播放位置" id="seek" type="range" step="0.01" min="'+origin+'" max="'+endTime+'" value="'+pos+'"></div>'+
 '<div class="between">'+row(b('play','▶ 播放','btt sm dark')+b('clip','播放选段')+b('loop','循环','seg')+b('full','全屏','link'))+'<span class="time" id="clock"></span></div>'+
 '<div id="wideMsg" role="status" class="sub"></div><div class="scut">'+m.ranges.map(([a,z,n],i)=>b('range'+i,small(clock(a)+' – '+clock(z))+'<b>'+e(n)+'</b>',i===0?'on':'')).join('')+'</div>'+small(e(m.tip))+
 (m.item?b('reference','拆解这部作品的拍法 →','link orange'):'')+
 '</div>'+(ko?LLVoice.summary(m.job):m.job?progress(m.job,false):'')+'</div>'+(ko?'<section class="panel down ko-sidebar"><div class="down ko-clip">'+side+'</div></section>':'<section class="panel down">'+side+'</section>')+'</div>';
 const review=LLVideoRead.choice();
 if(!rev)$('#bridge-tasks').before(review);
 $('.flowBody .panel').after(LLVideoRead.report((rev||m.job)?.videoRead));
 const videos=[...box.querySelectorAll('#screens video')],screens=$('#screens'),seek=$('#seek'),msg=$('#wideMsg'),comment=$('#comment'),op=$('#operation');
 const originalB=m.labels[1];
 const shift=i=>rev&&i?origin:0;
 const limitTime=t=>Math.max(origin,Math.min(t,endTime));
 function say(s){msg.textContent=s}
 function mark(){
 videos.forEach((v,i)=>{
 const marker=v.parentElement.querySelector('.annotationMark');
 marker.hidden=!point||i!==selected;
 if(!point)return;
 const r=v.getBoundingClientRect(),fac=Math.min(r.width/(v.videoWidth||1),r.height/(v.videoHeight||1));
 marker.style.left=(r.width/2+(point.x-.5)*v.videoWidth*fac)+'px';
 marker.style.top=(r.height/2+(point.y-.5)*v.videoHeight*fac)+'px';
 });
 if($('#point'))$('#point').textContent=point?'标记于 '+clock(point.t)+'　横向 '+Math.round(point.x*100)+'% · 纵向 '+Math.round(point.y*100)+'%':'点击画面可标记位置，并暂停播放。'
 }
 function buttons(){
 videos.forEach((v,i)=>{
 v.muted=selected!==i;
 v.parentElement.hidden=!pair&&selected!==i;
 const el=control(i?'b':'a');
 el.classList.toggle('on',selected===i);el.setAttribute('aria-pressed',String(i===selected))
 });
 screens.classList.toggle('pair',pair);
 control('pair').classList.toggle('on',pair);
 control('play').textContent=running?'Ⅱ 暂停':'▶ 播放';
 control('loop').classList.toggle('on',loop);
 if(!rev){
  control('revise').textContent='以 '+(selected?(newFilm?'最初的 B':'B'):'A')+' 为底版生成选段';
  $('#bridge-version').textContent='底版 '+(selected?'B':'A')+' · '+m.labels[selected]
 }
 mark()
 }
 function update(){
 seek.value=pos;$('#clock').textContent=clock(pos)+' / '+clock(endTime)
 }
 function band(){
 if(!rev){$('#markStart').value=num(start);$('#markEnd').value=num(end)}
 const bar=$('.chosenband');
 bar.style.left=(start-origin)/m.duration*100+'%';bar.style.width=(end-start)/m.duration*100+'%';
 m.ranges.forEach((_,i)=>control('range'+i).classList.toggle('on',range===i));
 mark()
 }
 function seekTo(t){
 pos=limitTime(t);
 videos.forEach((v,i)=>{if(v.readyState>=1)v.currentTime=Math.max(0,pos-shift(i))});update()
 }
 function pause(){
 running=false;loading++;cancelAnimationFrame(frame);videos.forEach(v=>v.pause());buttons()
 }
 function sync(){
 if(!valid()||!running)return;
 const lead=videos[selected],other=videos[1-selected];
 if(lead.readyState>=1&&!lead.seeking){pos=limitTime(lead.currentTime+shift(selected));update()}
 if(pos>=(limit??endTime)-.009||lead.ended){
 if(loop){seekTo(start);limit=end;if(lead.paused)play(true);else frame=requestAnimationFrame(sync)}
 else {pause();seekTo(limit??endTime);limit=null}
 return
 }
 if(pair&&!other.seeking&&other.readyState>=2&&Math.abs(other.currentTime+shift(1-selected)-pos)>.08)other.currentTime=Math.max(0,pos-shift(1-selected));
 frame=requestAnimationFrame(sync)
 }
 async function play(clip=false,resume=false){
 if(!resume)limit=clip||loop?end:null;
 if(clip||pos>=(limit??endTime)-.01||loop&&pos<start)seekTo(clip||loop?start:origin);
 const ticket=++loading;running=true;buttons();
 const tasks=videos.map((v,i)=>{if(i!==selected&&!pair){v.pause();return}
 if(v.readyState&&Math.abs(v.currentTime+shift(i)-pos)>.04)v.currentTime=Math.max(0,pos-shift(i));
 return v.play()});
 cancelAnimationFrame(frame);frame=requestAnimationFrame(sync);
 try{await Promise.all(tasks)}catch(err){if(valid()&&ticket===loading){pause();say('播放中断。请重新播放，预览过期时刷新页面。')}}
 }
 function switchVersion(i,toggle=false){
 const was=running;pause();selected=i;
 if(toggle)pair=!pair;
 seekTo(pos);buttons();if(was)play(false,true)
 }
 function selectRange(j){
 pause();range=j;[start,end]=m.ranges[j];end=Math.min(end,endTime);point=null;limit=null;band();seekTo(start);
 }
 videos.forEach((v,i)=>{
 v.onloadedmetadata=()=>{
 if(!m.duration&&i===1){m.duration=v.duration;endTime=v.duration;seek.max=endTime;end=Math.min(end,endTime);band()}
 if(pos!==shift(i))v.currentTime=pos-shift(i);
 mark()
 };
 v.onerror=()=>{if(valid())say('此版视频暂不可播放。请检查硬盘，或刷新以更新本机预览链接。')};
 v.onended=()=>{if(running&&selected===i){pause();if(loop)play(true);else seekTo(limit??endTime)}};
 v.onclick=ev=>{
 pause();if(rev){switchVersion(i);return}
 const r=v.getBoundingClientRect(),fac=Math.min(r.width/v.videoWidth,r.height/v.videoHeight);
 const x=.5+(ev.clientX-r.x-r.width/2)/(fac*v.videoWidth),y=.5+(ev.clientY-r.y-r.height/2)/(fac*v.videoHeight);
 if(!(x>=0&&x<=1&&y>=0&&y<=1))return;
 selected=i;point={x,y,t:pos};
 if(pos<start||pos>=end){start=Math.max(0,pos-1);end=Math.min(endTime,pos+2);range=-1;band()}
 buttons();showRevision?.();comment.focus({preventScroll:true})
 }
 });
 control('play').onclick=()=>running?pause():play();
 control('clip').onclick=()=>{pause();play(true)};
 control('loop').onclick=()=>{loop=!loop;if(loop){if(pos<start||pos>=end)seekTo(start);limit=end}else limit=null;buttons()};
 control('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('.flowBody .panel').requestFullscreen()}catch{notify('当前浏览器不支持工作区全屏。')}};
 control('a').onclick=()=>switchVersion(0);
 control('b').onclick=()=>switchVersion(1);
 control('pair').onclick=()=>switchVersion(selected,true);
 seek.oninput=()=>{pause();loop=false;limit=null;seekTo(+seek.value);buttons()};
 m.ranges.forEach((_,i)=>control('range'+i).onclick=()=>selectRange(i));
 const observer=new ResizeObserver(mark);observer.observe(screens);
 box._disconnect=()=>{bridge?.destroy();observer.disconnect();pause()};
 say(rev?'切换 A / B 试听对应版本。':'点击画面标位置，或直接修改这一段的起止秒数。');
 buttons();band();update();
 if(m.item)control('reference').onclick=()=>open('open:0:'+m.item.index);
 if(rev){
 control('source').onclick=()=>goSource(m.source);
 function decision(){
 const record=read(choiceKey,{}),k=[rev.version,num(rev.start),num(rev.end)].join(':');
 const accepted=record[k]===key;
 $('#decision').innerHTML=small(clock(rev.start)+' – '+clock(rev.end)+' · 来源 '+rev.version.toUpperCase())+b('approve',accepted?'回退到修改前':'采用 B 选段','btt prime')+(accepted?tag('已采用此段'):'');
 control('approve').onclick=()=>{
 if(accepted)delete record[k];else record[k]=key;
 if(write(choiceKey,record))decision();else notify('浏览器未能保存本次选择。')
 }
 }
 decision();return
 }


 function setRange(a,z){
 if(!Number.isFinite(a)||!Number.isFinite(z)||a<0||z>endTime+.001||z-a<.09999||z-a>60.001){notify('起止须在原片内，选段长 0.1–60 秒。');band();return false}
 start=a;end=Math.min(z,endTime);range=-1;limit=null;pause();band();return true
 }
 for(const id of ['markStart','markEnd'])$('#'+id).onchange=()=>{if(setRange($('#markStart').valueAsNumber,$('#markEnd').valueAsNumber))seekTo(id==='markStart'?start:end)};
 control('in').onclick=()=>setRange(pos,end>pos+.099&&end-pos<=60?end:Math.min(pos+3,endTime));
 control('out').onclick=()=>setRange(start<pos-.099&&pos-start<=60?start:Math.max(0,pos-3),pos);
 control('erase').onclick=()=>{point=null;mark()};
 const current=()=>({source:m.source,version:selected?'b':'a',start:num(start),end:num(end),x:point?.x??.5,y:point?.y??.5,note:comment.value.trim(),op:op.value});
 function proposal(text){
 $('#suggestion').textContent=text;$('#suggestion').hidden=!text;
 control('revise').disabled=!op.value
 }
 op.onchange=()=>proposal(op.value?'将使用「'+ops[op.value]+'」'+(op.value==='zoom'&&!point?'，未指定位置时向画面中心推近。':'。'):'');
 comment.oninput=()=>{op.value='';proposal('')};
 control('suggest').onclick=ev=>treat(ev.currentTarget,async()=>{
 const text=comment.value.trim();
 if(!text)return notify('请先写下希望怎么改。');
 if(text.length>300)return notify('手动解读最多接收 300 字，或使用上方试剪。');
 op.value='';proposal('Codex 正在解读文字…');
 let data;
 try{data=await api('studio-interpret',{note:text,confirm:true})}catch(err){proposal(err.message);return}
 if(!valid()||text!==comment.value.trim())return;
 const ok=data.ok&&Object.hasOwn(ops,data.op)&&(data.op!=='baseline'||m.item);
 op.value=ok?data.op:'';
 proposal(data.reason+(ok?' 确认后只执行下面这项修改。':' 可先保存意见。')+(data.tokens?' · '+data.tokens+' tokens':''))
 });
 let recordTurn=0;
 async function records(){
 const tick=++recordTurn,area=$('#records'),all=notes();
 area.innerHTML='<h3>本片记录</h3>'+all.map((s,j)=>row(b('memo'+j,small(s.version.toUpperCase()+' · '+clock(s.start)+' – '+clock(s.end)+' · 仅记录')+e(s.note),'intent fill')+b('forget'+j,'移除','link'))).join('')+'<div id="works"></div>';
 all.forEach((s,j)=>{
 control('memo'+j).onclick=()=>{pause();start=s.start;end=s.end;point=s.point;range=-1;selected=s.version==='a'?0:1;comment.value=s.note;op.value=s.op;op.onchange();seekTo(point?.t??start);band();buttons()};
 control('forget'+j).onclick=()=>{if(!write(notesKey,all.filter((_,k)=>j!==k)))notify('无法保存变动。');records()}
 });
 try{
 const work=(await api('studio-list')).items.filter(x=>x.source===m.source);
 if(tick!==recordTurn||!valid())return;
 const decisions=Object.values(read(choiceKey,{}));
 $('#works').innerHTML=work.map((x,j)=>b('work'+j,small(clock(x.start)+' – '+clock(x.end)+' · '+(decisions.includes(x.id)?'已采用':state(x)))+e(ops[x.op])+' ›','intent')).join('')+(!work.length&&!all.length?small('还没有新意见或返修。'):'');
 work.forEach((x,j)=>control('work'+j).onclick=()=>open('revision:'+x.id));
 if(work.some(busy))timeout=setTimeout(records,2200)
 }catch(err){if(valid())$('#works').textContent=err.message}
 }
 control('save').onclick=()=>{
 const data=current();
 if(!data.note)return notify('请写下这段的修改意见。');
 if(write(notesKey,[{...data,point},...notes()])){notify('已保存到本片记录，未提交制作。');records()}else notify('浏览器存储不足。')
 };
 control('revise').onclick=ev=>treat(ev.currentTarget,async()=>{
 const data=current();
 if(!data.op||!LLVideoRead.ready(review))return;
 pause();
 const x=await api('studio-revise',data);
 if(valid())open('revision:'+x.id)
 });
 records();
 if(ko)showRevision=LLVoice.attach(box,m.job,{
  open,notify,pause,
  jump:(a,z)=>{
   pause();point=null;loop=false;
   const from=limitTime(a),to=limitTime(z);
   if(to-from>.1)setRange(from,to);
   else setRange(Math.max(0,from-.25),Math.min(endTime,from+.25));
   seekTo(start);play(true)
  }
 });
 bridge=window.LLBridge?.mount(box,{
  m,clock,valid,notify,pause,showRevision,review,
  selection:()=>({...current(),marked:!!point}),
  setFilm:url=>{
   pause();point=null;limit=null;selected=1;
   newFilm=!!url;
   m.labels[1]=url?'已采用整片':originalB;
   control('b').textContent='B · '+m.labels[1];
   videos[1].src=url||m.b;buttons()
  },
  locate:(t,initial=false)=>{
   if(t.start<0||t.end>endTime+.001||t.start>=t.end)return notify('这段时码超出当前视频，请检查底版。');
   if(initial&&(running||point||range!==0))return;
   pause();loop=false;range=m.ranges.findIndex(r=>Math.abs(r[0]-t.start)<.001&&Math.abs(r[1]-t.end)<.001);limit=null;selected=t.version==='a'?0:1;
   start=t.start;end=t.end;point=t.marked?{x:t.x,y:t.y,t:start}:null;
   band();seekTo(start);buttons();if(!initial)screens.scrollIntoView({block:'nearest'})
  }
 })
 }
 box.innerHTML='<div class="panel">正在读取本机视频与记录…</div>';
 load();
 return ()=>{active=false;clearTimeout(timeout);cancelAnimationFrame(frame);box._disconnect?.()}
}
window.LLWatch={mount};
})();

