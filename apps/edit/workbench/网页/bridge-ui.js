/* 选段试剪。只有本机任务回执能推进状态，比较窗口独立于主片时钟。 */
(()=>{
'use strict';
const {api,escape:e}=window.LL;
const labels={
 queued:'排队中',thinking:'分析要求',waiting:'等你答复',rendering:'试剪中',
 reviewing:'检查选段',done:'可对比',cancelled:'已停止',failed:'未完成',merging:'合成整片',merged:'已合成'
};
const caption=t=>labels[t.state]||t.state;
const button=(id,text,style='btt sm')=>'<button type="button" class="'+style+'" data-bridge="'+id+'">'+text+'</button>';
const media=url=>typeof url==='string'&&/^\/(?![\/\\])/.test(url)?e(url):'';
const download=(url,name)=>media(url)?'<a href="'+media(url)+(url.includes('?')?'&amp;':'?')+'download=1" download class="link orange">'+name+' ↓</a>':'';
const account='提交修改文字、时码、点位和剪辑参数，使用当前 Codex 账号额度。';
const clamp=(x,max)=>Math.max(0,Math.min(x,max));
function playback(box,{pause,clock},t,compare,previous){
 pause();
 const baseTime=previous?0:+t.start;
 const title=previous?'两次试剪对比':compare?'同步对比选段':'完整影片';
 const el=document.createElement('dialog');
 el.className='bridge-player';
 const $=s=>el.querySelector(s),by=k=>$('[data-bridge="'+k+'"]');
 el.setAttribute('aria-label',title);
 el.innerHTML='<div class="between"><h2>'+title+'</h2>'+button('close','关闭 ×')+'</div>'+
 '<small>'+clock(t.start)+' – '+clock(t.end)+'  ·  '+e(t.note)+'</small>'+
 (compare?'<div class="bridge-pair">'+[previous?.preview||t.original,t.preview].map((url,i)=>
   '<section><b>'+(previous?(i?'本次试剪':'上次试剪'):(i?'试剪后':'修改前'))+'</b><video playsinline preload="auto" src="'+media(url)+'"></video></section>'
  ).join('')+'</div><input type="range" aria-label="对比播放位置" min="0" max="'+(+t.end-t.start)+'" step=".01" value="0">'+
  '<div class="between"><div class="line">'+button('play','▶ 同步播放','btt dark sm')+button('a',previous?'听上次':'听修改前','seg')+button('b',previous?'听本次':'听试剪后','seg on')+'</div><small class="bridge-clock"></small></div>':
  '<video playsinline controls preload="metadata" src="'+media(t.film)+'"></video>')+
 '<small class="bridge-player-error" role="status"></small>';
 box.append(el);
 const clips=[...el.querySelectorAll('video')];
 let frame=0,run=0,closed=false;
 function stop(){
  cancelAnimationFrame(frame);run++;
  clips.forEach(v=>v.pause());
  if(compare)by('play').textContent='▶ 同步播放'
 }
 function close(){
  if(closed)return;
  closed=true;stop();el.remove()
 }
 el.onclose=close;
 by('close').onclick=()=>{el.close();close()};
 const failure=()=>{stop();$('.bridge-player-error').textContent='播放中断，请关闭后刷新任务重试。'};
 clips.forEach(v=>v.onerror=failure);
 if(compare){
  const [a,b]=clips,bar=$('input'),readout=$('.bridge-clock');
  let pos=0,span=t.end-t.start;
  function hear(i){
   clips.forEach((v,j)=>{
    v.muted=i!==j;
    const control=by(j?'b':'a');
    control.classList.toggle('on',i===j);control.setAttribute('aria-pressed',String(i===j))
   })
  }
  function display(){
   bar.value=pos;readout.textContent=clock(+t.start+pos)+' / '+clock(+t.start+span)
  }
  function seek(s){
   pos=clamp(s,span);
   a.currentTime=baseTime+pos;b.currentTime=pos;display()
  }
  function sync(){
   if(closed)return;
   pos=clamp(b.currentTime,span);
   if(pos>=span-.008||b.ended||a.ended){stop();seek(0);return}
   if(!b.seeking&&!a.seeking&&Math.abs(a.currentTime-baseTime-pos)>.08)a.currentTime=baseTime+pos;
   display();frame=requestAnimationFrame(sync)
  }
  by('a').onclick=()=>hear(0);by('b').onclick=()=>hear(1);
  bar.oninput=()=>{stop();seek(+bar.value)};
  by('play').onclick=async()=>{
   if(!b.paused||!a.paused){stop();return}
   if(pos>=span-.02)seek(0);
   const turn=++run;
   by('play').textContent='Ⅱ 暂停';
   try{
    await Promise.all([a.play(),b.play()]);
    if(turn===run&&!closed)frame=requestAnimationFrame(sync)
   }catch{if(turn===run&&!closed)failure()}
  };
  by('play').disabled=bar.disabled=true;
  function ready(){
   if(!clips.every(v=>v.readyState>=1))return;
   span=Math.min(span,b.duration,a.duration-baseTime);
   if(!(span>0))return failure();
   bar.max=span;seek(0);by('play').disabled=bar.disabled=false
  }
  hear(1);display();clips.forEach(v=>v.onloadedmetadata=ready);ready()
 }
 el.showModal();
 return close
}

const operations={zoom:'柔和推近',dim:'压暗画面',freeze:'中段定格',quiet:'压低整段声音',warm:'调暖色调',ink:'青绿白描水花'};
const speaker=t=>t.mode==='codex'?'Codex':'本机';
function mount(box,ctx){
 const {m,valid,clock,selection,setFilm,locate,pause}=ctx;
 const source=m.source,$=sel=>box.querySelector(sel),area=$('#bridge-tasks'),form=$('#bridge-compose'),input=$('#comment');
 const by=k=>$('[data-bridge="'+k+'"]'),part=k=>$('.bridge-'+k);
 let project,mode='',chosen='',draftTarget='',adopted='',timer=0,seq=0,sending=false,disposed=false,closeVideo;
 const live=()=>!disposed&&valid();
 const taskBy=id=>project?.tasks.find(x=>x.id===id);
 const task=()=>taskBy(chosen);
 const previousTrial=t=>{
  const row=t.fromTask&&taskBy(t.fromTask);
  return row&&media(row.preview)&&row.start===t.start&&row.end===t.end?row:null
 };
 const sameBase=t=>t.id===project.adopted||(t.parent||'')===(project.adopted||'');
 const span=t=>String(t.version).toUpperCase()+' · '+clock(t.start)+' – '+clock(t.end);
 const same=(el,html)=>{if(el._bridgeHTML!==html){el.innerHTML=html;el._bridgeHTML=html}};
 if(source==='mountain')input.placeholder='破水时加一层轻微的青绿白描水花，保留原声。';
 if(source==='okinawa')input.placeholder='把这几秒的画面调暖一点，保留现场声。';
 form.className='down tight';
 form.innerHTML='<div class="between"><div class="line" role="group" aria-label="试剪方式">'+
  button('codex','Codex 账号','seg')+button('local','按规则试剪','seg')+'</div><small class="bridge-connection">正在读取任务…</small></div>'+
  '<small class="bridge-privacy"></small>'+button('start','正在连接本机…','btt prime wide')+
  '<div class="bridge-error notice" hidden role="alert"></div><div class="between"><small>0.25–30 秒 · 先试剪，采用后再合成</small>'+button('refresh','刷新任务','link')+'</div>'+
  '<details class="bridge-guide"><summary>可以怎么改</summary><small>一次选一项。画面能推近、压暗、中段定格、调暖或加青绿白描水花。可写轻微、适中或强烈。声音能整段降低 3、6 或 9 dB，暂不支持只改配乐。</small></details>';
 area.className='bridge-area down tight';
 area.innerHTML=button('return','','btt dark sm')+'<div class="between"><b class="bridge-task-title"></b>'+button('locate','','link')+'</div>'+
  '<div class="bridge-note"></div><div class="between"><span class="chip bridge-state"></span><small class="bridge-meter"></small>'+button('stop','停止','link')+'</div>'+
  '<div class="bridge-phases" aria-label="制作阶段"></div><progress max="1" aria-label="任务进度"></progress><div class="bridge-message" role="status"></div>'+
  '<div class="bridge-plan"></div><div class="bridge-read llvr-slot"></div><small class="bridge-check"></small><small class="bridge-stale"></small><div class="bridge-actions line"></div>'+
  '<div class="bridge-answer down tight"><b class="bridge-question"></b><div class="bridge-choices line"></div>'+
  '<textarea rows="2" maxlength="500" aria-label="补充修改要求" placeholder="补充对这一段的要求…"></textarea>'+
  '<div class="between"><small class="bridge-cost fill"></small>'+button('send','补充要求','btt dark sm')+'</div></div>'+
  '<div class="bridge-error-task notice" hidden role="alert"></div>'+
  '<details class="bridge-records"><summary>查看执行记录</summary><ol></ol><div class="bridge-assets"></div></details>'+
  '<details class="bridge-history"><summary>其他试剪</summary><div class="down tight"></div></details>';
 const answer=area.querySelector('textarea'),drafts=new Map();
 function error(text,target='start'){
  const inTask=target!=='start'&&!area.hidden;
  for(const [el,flag] of [[part('error-task'),inTask],[part('error'),!inTask]]){
   el.hidden=!text||!flag;el.textContent=flag?text:''
  }
 }
 function options(){
  const accountMode=mode==='codex',has=!!project?.available,busy=!!project?.active;
  for(const key of ['codex','local']){
   const el=by(key);
   el.classList.toggle('on',key===mode);el.setAttribute('aria-pressed',String(key===mode));
   el.disabled=sending||!project||(key==='codex'&&!has)
  }
  if(!project){
   by('start').disabled=true;return
  }
  part('connection').textContent=!has?'未检测到 Codex':project.connected?'本项目已连接 Codex':'可连接 Codex';
  part('privacy').textContent=accountMode?account:'按本机规则解读修改要求，声画审片可单独选择。';
  by('start').textContent=busy?'当前任务完成后可另开试剪':accountMode?'交给 Codex 试剪 →':'在本机试剪 →';
  by('start').disabled=sending||busy||!mode||accountMode&&!has
 }
 function details(t){
  const records=part('records'),assets=t.assets||[];
  const progressLine=ev=>/· [0-9]+\/[0-9]+ 帧$/.test(ev?.message||'');
  const events=(t.events||[]).filter((ev,i,all)=>!progressLine(ev)||!progressLine(all[i+1]));
  records.querySelector('summary').textContent='执行记录 · '+events.length+' 条'+(assets.length?' · 素材 '+assets.length+' 项':'');
  same(records.querySelector('ol'),events.map(ev=>'<li><small>'+e(String(ev.time||'').replace('T',' '))+'</small>'+e(ev.message)+'</li>').join(''));
  same(part('assets'),assets.map(a=>'<div class="row">'+(media(a.poster)?'<img width="54" alt="" src="'+media(a.poster)+'">':'')+
   '<div class="fill"><b>'+e(a.name)+'</b><small>'+e(a.usage)+'</small></div>'+(media(a.preview)?'<a class="link" target="_blank" rel="noopener" href="'+media(a.preview)+'">查看 ↗</a>':'')+'</div>').join(''));
  const rest=project.tasks.filter(x=>x.id!==t.id);
  const history=part('history');
  history.hidden=!rest.length;
  history.querySelector('summary').textContent='其他试剪 · '+rest.length+' 次';
  same(history.querySelector('div'),rest.map((h,i)=>button('history-'+i,'<span class="fill"><small>'+e(span(h))+' · '+e(h.id===project.adopted?'已采用':caption(h))+'</small>'+e(h.note)+'</span>›','jobline')).join(''));
  rest.forEach((h,i)=>by('history-'+i).onclick=()=>{
   if(sending)return;
   chosen=h.id;history.open=false;error('');draw();locate(h);area.scrollIntoView({block:'nearest'})
  })
 }
 function draw(){
  options();
  const t=task();
  area.hidden=!t;
  if(!t)return;
  const active=project.active===t.id,isAdopted=project.adopted===t.id,waiting=t.state==='waiting';
  const resume=taskBy(project.active)||taskBy(project.adopted);
  const back=by('return');
  back.hidden=!resume||resume.id===t.id;
  if(!back.hidden){
   back.textContent=project.active?'返回进行中的试剪 →':'查看已采用的整片 →';
   back.onclick=()=>{if(!sending){chosen=resume.id;error('');draw()}}
  }
  const ready=['done','merged'].includes(t.state)&&media(t.preview);
  const rate=!['thinking','queued','waiting'].includes(t.state)&&Number.isFinite(t.progress)?clamp(t.progress,1):null;
  part('task-title').textContent=speaker(t)+' 试剪';
  by('locate').textContent=span(t)+' ↗';
  part('note').textContent=t.brief&&t.brief!==t.note?t.brief+'\n追加 · '+t.note:t.note;
  const phases=[t.mode==='codex'?'Codex 读要求':'核对要求','试剪','技术检查','对比','整片'];
  const phase={queued:0,thinking:0,waiting:0,rendering:1,reviewing:2,done:t.film?5:3,merging:4,merged:5}[t.state];
  same(part('phases'),phase==null?'':phases.map((label,i)=>'<span class="'+(i<phase?'past':i===phase?'now':'')+'">'+(i<phase?'✓ ':'')+label+'</span>').join(''));
  part('state').textContent=isAdopted?'已采用 · B 版':caption(t);
  part('meter').textContent=[active&&rate!=null?Math.floor(100*rate)+'%':'',t.mode==='codex'?(Number.isFinite(t.tokens)?t.tokens+' tokens':'用量待核实'):'',project.skill].filter(Boolean).join(' · ');
  const bar=area.querySelector('progress');
  bar.hidden=!active||waiting;
  if(rate==null)bar.removeAttribute('value');else bar.value=rate;
  by('stop').hidden=!active;by('stop').disabled=sending;
  if(part('message').textContent!==t.message)part('message').textContent=t.message||'';
  LLVideoRead.display(part('read'),t.videoRead);
  const plan=t.plan,check=t.qc;
  const strength=plan?.op==='quiet'?'−'+(3*plan.strength)+' dB':['','轻微','适中','强烈'][plan?.strength];
  part('plan').textContent=plan&&(!plan.revision||plan.revision===t.revision)?
   [operations[plan.op]||plan.op,plan.strength?strength:'',plan.reason!==t.message?plan.reason:''].filter(Boolean).join(' · '):'';
  part('check').textContent=check?[
   check.passed===true?'选段技术检查通过':check.passed===false?'选段技术检查未通过':'',
   Number.isFinite(check.frames)?check.frames+' 帧':'',check.audio_equal===true?'原声一致':check.audio_equal===false?'音轨有变化':'',t.filmQc?.passed?'整片 '+t.filmQc.frames+' 帧通过':''
  ].filter(Boolean).join(' · '):'';
  part('stale').textContent=sameBase(t)?'':'当前底版已更换。你可以回看这次试剪，或在新版上重新选段。';
  const canChange=!LLVideoRead.blocked(t.videoRead)&&!project.active&&ready&&check?.passed===true&&sameBase(t)&&t.state==='done';
  const actions=part('actions');
  same(actions,(media(t.original)&&ready?button('compare','对比试剪前后','btt dark sm'):'')+
   (ready&&previousTrial(t)?button('prior','和上次试剪对比','btt sm'):'')+
   (isAdopted&&!project.active?button('undo','回退上一版'):canChange?button('adopt',t.film?'重新采用整片':'采用并合成整片','btt prime sm'):'')+
   (media(t.film)?button('film','播放整片')+download(t.film,'下载整片'):'')+download(t.preview,'下载选段'));
  for(const name of ['adopt','undo'])if(by(name))by(name).disabled=sending;
  const canSteer=active&&t.state!=='merging'||!project.active&&sameBase(t)&&['done','failed','cancelled'].includes(t.state);
  part('answer').hidden=!canSteer;
  if(t.id!==draftTarget){
   if(draftTarget)drafts.set(draftTarget,answer.value);
   draftTarget=t.id;answer.value=drafts.get(t.id)||''
  }
  part('question').textContent=waiting?t.question||'需要你确认下一步':'';
  const choices=waiting?t.choices||[]:[];
  same(part('choices'),choices.map((s,i)=>button('choice-'+i,e(s))).join(''));
  choices.forEach((s,i)=>{
   const el=by('choice-'+i);el.disabled=sending;
   el.onclick=()=>{answer.value=s;answer.focus()}
  });
  by('send').disabled=sending;
  by('send').textContent=waiting?'答复并继续':active?'补充要求':t.state==='done'?'再试一版':'继续试剪';
  answer.placeholder=waiting?'选择上面的建议，或写下你的答复':active?'补充对这一段的要求…':'沿用同一选段，再试什么效果？';
  part('cost').textContent=t.mode==='codex'?account:'按规则试剪 · 沿用选段和点位';
  details(t)
 }


 async function request(cmd='state',payload={},field){
  if(!live()||sending)return;
  if(['start','steer','adopt'].includes(cmd)&&!LLVideoRead.ready(ctx.review))return;
  const mutate=cmd!=='state',turn=++seq,initial=!project;
  clearTimeout(timer);
  if(mutate){
   sending=true;error('');draw();
   if(cmd==='start')by('start').textContent='提交中…';
   else if(cmd==='steer')by('send').textContent='提交中…'
  }
  try{
   const data=await api('bridge-'+cmd,{source,...payload});
   if(!live()||turn!==seq)return;
   if(!Array.isArray(data.tasks)||data.source!==source)throw Error('未收到本片任务，请刷新重试。');
   project=data;
   if(field&&field.value.trim()===payload.note){
    field.value='';
    if(field===input)input.oninput?.()
   }
   if(!mode||!project.available)mode=project.available?'codex':'local';
   const recent=project.tasks.reduce((last,row)=>!last||row.updated>last.updated?row:last,null);
   const first=recent?.id||'';
   if(cmd==='start'||cmd==='steer')chosen=project.active||project.tasks[0]?.id;
   else if(cmd==='undo')chosen=project.adopted||payload.id;
   else if(!task()||initial)chosen=project.active||first;
   if(adopted!==(project.adopted||'')){
    adopted=project.adopted||'';
    setFilm(adopted?project.currentFilm:null)
   }
   if(initial&&task()){
    ctx.showRevision?.();
    if(m.item&&sameBase(task())&&!input.value)locate(task(),true)
   }
   if(mutate||wasOffline)error('');
   wasOffline=false;
   if(mutate){draw();area.scrollIntoView({block:'nearest'})}
  }catch(err){
   if(!live()||turn!==seq)return;
   wasOffline=!mutate;
   error((mutate?'操作未确认，请先刷新任务。':'任务同步失败，正在重连。')+err.message,cmd);
   if(!project){
    part('connection').textContent='本机连接中断';by('start').textContent='等待重新连接'
   }
  }finally{
   if(live()&&turn===seq){
    sending=false;draw();
    if(wasOffline||project?.active)timer=setTimeout(()=>request(),wasOffline?5000:1800)
   }
  }
 }
 let wasOffline=false;
 by('refresh').onclick=()=>{error('');request()};
 for(const key of ['local','codex'])by(key).onclick=()=>{mode=key;options()};
 by('start').onclick=()=>{
  if(sending||!project||project.active)return;
  const {version,start,end,x,y,marked,note}=selection();
  if(!note){error('写一句希望怎么改，再提交试剪。');input.focus();return}
  if(!Number.isFinite(start)||!Number.isFinite(end)||end-start<.249999||end-start>30.00001){
   error('请选择 0.25–30 秒的片段。');return
  }
  pause();request('start',{version,start,end,x,y,marked,note,mode},input)
 };
 by('send').onclick=()=>{
  const t=task(),note=answer.value.trim();
  if(!t||sending)return;
  if(!note){error('请先填写补充要求或选择建议。','steer');answer.focus();return}
  request('steer',{id:t.id,note},answer)
 };
 by('locate').onclick=()=>locate(task());
 by('stop').onclick=()=>{
  if(!sending&&task()&&confirm('停止当前任务？已经保存的版本会保留。'))request('stop',{id:task().id})
 };
 part('actions').addEventListener('click',ev=>{
  const t=task(),cmd=ev.target.closest('[data-bridge]')?.dataset.bridge;
  if(!t||!cmd)return;
  if(cmd==='compare'||cmd==='film'||cmd==='prior'){
   closeVideo?.();closeVideo=playback(box,ctx,t,cmd!=='film',cmd==='prior'?previousTrial(t):null);return
  }
  if(cmd==='adopt'&&!LLVideoRead.ready(ctx.review))return;
  if(cmd==='adopt'&&t.version==='a'&&project.adopted&&!confirm('本次选用的是 A 版。采用后，整片会以 A 为基础，之前采用的 B 版可通过回退恢复。继续吗？'))return;
  if(cmd==='adopt'||cmd==='undo')request(cmd,{id:t.id})
 });
 const resume=()=>{if(!document.hidden&&live())request()};
 document.addEventListener('visibilitychange',resume);
 options();request();
 return {destroy(){
  disposed=true;seq++;clearTimeout(timer);document.removeEventListener('visibilitychange',resume);closeVideo?.()
 }}
}
window.LLBridge={mount,caption};
})();
