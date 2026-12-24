'use strict';
window.createSheet=function({send,base,board,role,source,goal,add,showFields,setPlan,connected}){
 const T=window.LLTracks,M=window.LLStudioTracks;
 let editor,p,sel=0,deleted,epoch=0,urls=[],earlier=null,searchSession=null;
 const captureTypes=['真实录屏','本人旁白','本人出镜','实拍'];
 const types=['本人出镜','实拍','录屏','镜寻','网络素材','动画','特效'];
 const one=(q)=>document.querySelector(q), fail=t=>one('#sheetMsg').textContent=t,
   fmt=x=>(+x.toFixed(3))+'', stamp=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+(n%60<10?'0':'')+(n%60).toFixed(3).replace(/\.?0+$/,''),
   item=()=>p.shots[sel], btn=(box,title,f,cls='link')=>{const b=add(box,'button',title,cls);b.type='button';b.onclick=f;return b};
 const inMemory=new Map(),key='ll.storyboards.v3',removed=new Set();
 let revising=null,saveWarning='',noticeTimer;
 const resultMode=()=>p?.aiDesk===true&&(p.role===5||p.role===3);
 function savedBank(){
  const rows=JSON.parse(localStorage.getItem(key)||'[]');
  if(!Array.isArray(rows)||!rows.every(x=>x&&typeof x.id==='string'&&Array.isArray(x.shots)))throw Error('草稿目录格式异常');
  return rows
 }
 function read(){try{return savedBank()}catch{return []}}
 function store(rows){
  localStorage.setItem(key,JSON.stringify(rows,(k,v)=>k.startsWith('_')?undefined:v));
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>window.dispatchEvent(new Event('ll:drafts-changed')),80)
 }
 function remember(){
  if(!p||p.demo||removed.has(p.id))return;
  inMemory.set(p.id,p);
  try{
   const rows=savedBank(),prior=rows.find(x=>x.id===p.id);
   if((prior?.updatedAt||0)>(p.updatedAt||0))throw Error('另一页面已更新此工程');
   if(!prior&&p.updatedAt)throw Error('此工程已从列表移除');
   const saved={...p,updatedAt:Date.now()};
   store([saved,...rows.filter(x=>x.id!==p.id)]);
   p.updatedAt=saved.updatedAt;saveWarning=''
  }catch(e){saveWarning=(e?.name==='Error'?e.message:'浏览器存储空间不足')+'。当前修改未保存，请下载多轨工程。';fail(saveWarning)}
 }
 function popupPanel(title){
  const d=add(document.body,'dialog','','mtReviewPrompt');
  d.setAttribute('aria-label',title);d.onclose=()=>d.remove();
  add(d,'h3',title);return d
 }
 function downloadDraft(a){
  const live=inMemory.get(a.id);
  return exportDraft(live&&live.updatedAt===a.updatedAt?live:a)
 }
 function askRemove(a){
  const d=popupPanel('从本机草稿移除？');
  add(d,'p',(a.title||'未命名')+' · '+a.shots.length+' 镜');
  add(d,'p','移除后不能撤销。原片和已下载的工程不会删除，未被引用的浏览器缓存可能在 7 天后清理。');
  const actions=add(d,'div','','sheetBtns');
  btn(actions,'取消',()=>d.close(),'mtBtn');
  btn(actions,'下载工程',()=>downloadDraft(a),'mtBtn');
  btn(actions,'确认移除',()=>{
   try{
    const bank=savedBank(),now=bank.find(x=>x.id===a.id);
    if(!now||now.updatedAt!==a.updatedAt)throw Error('工程已更新，请重新打开列表。');
    store(bank.filter(x=>x.id!==a.id));removed.add(a.id);inMemory.delete(a.id);
    if(revising?.id===a.id)revising=null;
    drafts();d.close()
   }catch(e){add(d,'p',e.message||'暂时无法移除。')}
  },'mtBtn mtDanger');d.showModal()
 }
 window.openLayersDraft=(id,fromHome=false)=>{
  const saved=read().find(x=>x.id===id),live=inMemory.get(id);
  if(!saved)throw Error('未找到这个草稿。请刷新后重试。');
  const a=live&&live.updatedAt===saved.updatedAt?live:saved;
  source.value=a.brief||'';role.value=a.role;selectGoal(a.goal||a.shots.reduce((n,c)=>n+c.seconds,0));
  window.pauseMedia?.();show(fromHome&&[3,5].includes(+a.role)?{...a,aiDesk:true}:a);if(!board.open)board.showModal();return true
 };
 function selectGoal(value){
  const n=Math.round(Number(value));
  if(!Number.isFinite(n)||n<6||n>600){goal.value='30';return}
  if(!Array.from(goal.options).some(o=>+o.value===n))goal.add(new Option(n+' 秒',String(n)));
  goal.value=String(n)
 }
 function drafts(){
  const bank=read(), h=one('#recentDraft'),list=one('#draftList');
  list.replaceChildren();h.hidden=!bank.length;
  const back=a=>window.openLayersDraft(a.id);
  if(bank.length){
    h.textContent='继续编辑 · '+(bank[0].title||'未命名').split(' · ')[0].slice(0,19).replace(/[，。！？、“]$/,'');h.title=bank[0].title||'未命名';h.onclick=()=>back(bank[0]);
    const folder=add(list,'details','');add(folder,'summary','已保存的多轨工程（'+bank.length+'）');folder.open=board.classList.contains('projectsOnly');
    for(const a of bank){
     const r=add(folder,'div','','mtDraftRow');
     btn(r,(a.title||'未命名')+' · '+a.shots.length+' 镜',()=>back(a));
     btn(r,'下载工程',()=>downloadDraft(a),'mtText');
     btn(r,'移除',()=>askRemove(a),'mtText mtDanger')
    }
  }
 }
 let saving=0;
 const playable=c=>T.coverage(c).complete;
 function localState(){
  if(!p)return;
  const n=p.shots.flatMap(c=>c.layers).filter(l=>l._file&&!l.assetId).length;
  one('#mtLocal').textContent=p.demo?'示例未自动保存。请在「工程」里另存副本。':saveWarning||(
   saving?'正在缓存本机素材…':n?n+' 条素材仅本次可用，请保留原件以便重新关联。':'草稿保存在当前浏览器。单文件最多缓存 512 MB，合计 2 GB。下载工程不含原片，请保留原文件。')
 }
 async function cache(l){
  const project=p;if(project.demo||!l._file)return;
  saving++;localState();try{await T.cache(l)}finally{
   saving--;
   if(p===project)remember();
   else if(l.assetId&&!removed.has(project.id)){
    // Complete the original draft's in-flight media save without changing
    // its timestamp, order, edits in another tab or a deliberate removal.
    try{
     const rows=savedBank(),saved=rows.find(x=>x.id===project.id);
     if(saved&&saved.updatedAt===project.updatedAt){
      const target=saved.shots.flatMap(x=>x.layers||[]).find(x=>x.id===l.id&&x.name===l.name);
      if(target){target.assetId=l.assetId;target.fingerprint=l.fingerprint;store(rows)}
     }
    }catch{ /* The project remains recoverable by manual relink. */ }
   }
   localState()
  }
 }

 function refresh(){
  const rail=one('#shotList');rail.replaceChildren();let sec=0,n=0,total=0,used=0,held=0;
  p.shots.forEach((c,i)=>{
   const b=btn(rail,'',()=>select(i),'shotEntry');b.setAttribute('aria-pressed',i===sel?'true':'false');
   add(b,'b','镜 '+String(i+1).padStart(2,'0')+'　'+stamp(sec)+' – '+stamp(sec+c.seconds));sec+=c.seconds;
   add(b,'span',c.purpose||(p.role===5&&c.dialogue)||c.need||c.visual||'填写素材要求');
   const cov=T.coverage(c),count=c.layers.filter(l=>l._file).length;
   if(!c.hold){total+=c.seconds;used+=cov.covered;n+=cov.complete?1:0}else held+=c.seconds;
   const text=c.hold?'暂缓 · 跳过':cov.missing?cov.missing+' 条需关联':count?count+' 条 · '+fmt(cov.covered)+' / '+fmt(c.seconds)+' 秒':'待补 · '+c.source;
   add(b,'small',text,c.hold?'warn':cov.complete?'ok':'');
   if(speechChecks(c).length)add(b,'small','原声有裁剪 · 待复听','warn');
   const bar=add(b,'span','','mtMini');
   for(const l of c.layers)if(l._file&&l.kind!=='voice'&&l.layout==='full'){
    const segment=add(bar,'i','');segment.style.left=l.at/c.seconds*100+'%';segment.style.width=l.duration/c.seconds*100+'%'
   }
  });
  one('#sheetSummary').textContent=p.shots.length+' 镜 · 计划 '+fmt(sec)+' 秒'+(held?' · 暂缓 '+fmt(held)+' 秒':'')+' · 画面覆盖 '+fmt(used)+' / '+fmt(total)+' 秒 · 待补画面 '+fmt(total-used)+' 秒'+(p.demo?' · 示例':'');
  one('#useBoard').hidden=resultMode()&&!p.shots.some(s=>!s.hold&&s.layers.some(l=>l._file));
  if(!one('#mtWork').hidden)worklist();localState();

  one('#previousShot').disabled=!sel;one('#nextShot').disabled=sel===p.shots.length-1;
  one('#undoShot').hidden=!deleted;remember()
 }
 function input(box,label,obj,key,rows=0,placeholder='',onChange=refresh){
  const field=add(box,'label',label);let node=add(field,rows?'textarea':'input','');
  node.value=obj[key]??'';node.placeholder=placeholder;
  if(rows)node.rows=rows;
  node.oninput=()=>{obj[key]=node.value;onChange()};return node
 }
 function number(box,label,c,key,min,onChange=refresh){
  const el=input(box,label,c,key);el.type='number';el.step='.001';el.min=min;
  el.oninput=()=>{if(el.value!==''&&Number.isFinite(+el.value)&&+el.value>=min){c[key]=+el.value;onChange()}};
  el.onchange=()=>el.value=c[key];return el
 }
 function prepare(s){
  s.seconds=+s.seconds||3;s.in=+s.in||0;s.voice=s.voice||'';s.visual=s.visual||'';
  if(!s.dialogue){const line=s.voice.match(/“([^”]+)”/);if(line){s.dialogue=line[1];s.voice=s.voice.replace(line[0],'').trim()}}
  if(s.dialogue==='无')s.dialogue='';
  if(!types.includes(s.source))s.source=/录屏|操作界面|鼠标|切换模型|工作流|输入框/.test(s.visual)?'录屏':/口播|讲述|创始人|同框/.test(s.visual)||role.value==='2'?'本人出镜':'实拍';
  if(!s.need&&s.visual)s.need=(s.source==='录屏'?'录制实际操作，':'')+(s.visual.split(/。|，上屏/)[0]||'准备这一镜的画面');
  if(!s.keywords)s.keywords=(role.value==='5'&&s.source==='镜寻'?(s.visual||s.dialogue||s.need||''):s.source==='网络素材'?'':s.need||'').replace(/^(特写|近景|中景|全景)，?/,'').slice(0,23);
  return s
 }
 function show(a,demo=false){
  revising=null;saveWarning='';board.classList.remove('projectsOnly');p=a;setPlan(a);if(!p.ready){p.shots.forEach(prepare);p.ready=true}p.shots.forEach(T.ensure);p.role=+role.value;p.goal=+goal.value||30;
  p.brief=p.brief??source.value;p.id=p.id||crypto.randomUUID();p.demo=demo;deleted=null;
  if(!demo)earlier=null;
  board.classList.add('wide');for(const id of ['planfields','planActions','planHint','pairbox','oldWork'])one('#'+id).hidden=true;
  one('#shotPlan').hidden=false;one('#planStatus').textContent=demo?'分镜示例 · 未调用模型':Number.isFinite(p.tokens)?'本次策划用量 '+p.tokens+' tokens':'';
  for(const [id,k] of [['Title','title'],['Hook','hook'],['Review','review']]){
    const field=one('#sheet'+id);field.value=p[k]||'';field.oninput=()=>{p[k]=field.value;remember()}
  }
  searchSession=p.role===5||resultMode()?{results:new WeakMap(),slots:new WeakMap(),busy:false,restored:false}:null;
  board.classList.toggle('mtScriptMode',!!searchSession);
  toggleWork(!!searchSession);
  if(resultMode()){
   clean();sel=0;fail('');one('#shotFields').replaceChildren();refresh()
  }else select(0);
  board.scrollTop=0;
  if(!demo)for(const shot of p.shots)for(const l of shot.layers)if(l._file&&!l.assetId)cache(l);
  const draft=p,scope=searchSession;Promise.all(p.shots.map(c=>T.restore(c))).then(counts=>{
   if(p!==draft||scope!==searchSession)return;
   if(counts.some(Boolean)){if(editor&&counts[sel])editor.render();else refresh()}
   if(scope){scope.restored=true;findShots()}
  })
 }
 // A prefixed line is an explicit shot. Keep plain sentences intact, including quoted speech.
 function scriptShots(t){
  const shots=[];
  for(const raw of t.split(/\r?\n/)){
   const line=raw.trim();if(!line)continue;
   const mark=line.match(/^(?:【|\[)(本人出镜|出镜|口播|真实录屏|录屏|实拍|本人旁白|旁白|暂缓|镜寻|补画面)(?:】|\])\s*/);
   const tag=mark?.[1]||'';
   const rest=mark?line.slice(mark[0].length):line;
   const visual=rest.match(/^【画面[：:]([^】]{1,78})】\s*/);
   for(const phrase of visual?[rest.slice(visual[0].length)]:mark?[rest]:line.split(/(?<=[。！？!?])(?=[^”’）」】。！？!?])/u)){
    const v=phrase.trim();if(!v&&!mark)continue;
    const source=/出镜|口播/.test(tag)||!tag&&/本人出镜|我出镜|面对镜头|同框口播/.test(v)?'本人出镜':
     /录屏/.test(tag)||!tag&&/录屏|后台操作|后台演示|后台实录|演示.{0,10}(界面|后台|操作)|点击.{0,10}(按钮|菜单)/.test(v)?'录屏':
     tag==='实拍'||!tag&&/实拍|实物演示/.test(v)?'实拍':'镜寻';
    const need=({'本人出镜':'录一遍出镜口播，保留原声','录屏':'导入真实操作录屏，核对界面和隐私','实拍':'补充真实场景或产品镜头','镜寻':'按台词找补画面，保留旁白位置'})[source];
    const shot={dialogue:v,hold:tag==='暂缓',source,need,keywords:v.slice(0,78),seconds:Math.max(3,Math.ceil(v.length/4))};
    if(visual&&source==='镜寻'){shot.keywords=visual[1].trim();shot.visual=shot.keywords}
    if(source==='录屏'&&/(?:仅为|仅作|只作|用作)示意|模拟操作|后期模拟|非实际调用/.test(v)){
     shot.need='导入示意画面，保留演示标识';shot.captures=['本人旁白'];
     shot.proof='仅作示意，不能作为实际操作的证据。'
    }
    shots.push(shot)
   }
  }
  return shots
 }
 const norm=v=>String(v||'').normalize().replace(/\s+/g,'');
 function keepCurrent(){
  const original=revising;
  source.value=original.brief||'';show(original,original.demo);
  one('#planStatus').textContent='已保留 '+p.shots.length+' 镜的剪点、素材、暂缓和核实要求。'
 }
 function reconcile(original,proposed){
  const revision=original.aiDesk&&proposed.aiDesk;
  // An AI's suggested recording list often contains [] or just narration.
  // These are not user restrictions when revising an unrecorded first draft.
  const protectedShot=s=>s.hold||s.layers.length||exampleShot(s)||s.proof&&s.proof!=='无'||
   s.captures?.includes('真实录屏')||s.source==='录屏';
  const keyFor=s=>norm(s.dialogue&&s.dialogue!=='无'?s.dialogue:revision?s.visual:'');
  // An adapted script may have no one-to-one relation to the original article.
  // Match only unique lines. Never silently transfer decisions by row number.
  const byLine=new Map(),used=new Set(),count=new Map();
  for(const s of original.shots){
   const line=keyFor(s);if(line)byLine.set(line,byLine.has(line)?null:s)
  }
  for(const s of proposed.shots){const line=keyFor(s);count.set(line,(count.get(line)||0)+1)}
  const changes=proposed.shots.map(s=>{
   const line=keyFor(s),old=byLine.get(line);
   if(!old||count.get(line)!==1)return {shot:s,untied:true};
   if(revision&&!protectedShot(old))return {shot:s};
   const shot=T.cloneShot(old);
   if(revision)for(const k of ['purpose','voice','visual','human','auto','need','keywords'])if(s[k])shot[k]=s[k];
   if(s.hold)shot.hold=true;
   if(s.proof&&s.proof!==shot.proof)shot.proof=[shot.proof,s.proof].filter(Boolean).join(' · ');
   if(s.source&&s.source!==old.source||s.captures&&JSON.stringify(s.captures)!==JSON.stringify(old.captures)){
    shot.hold=true;
    shot.proof=[shot.proof,'录制建议有变化，恢复前核对原要求与新稿的「'+s.source+'」。'].filter(Boolean).join(' · ')
   }
   used.add(old);return {shot}
  });
  const lost=original.shots.map((s,i)=>({s,i})).filter(({s})=>!used.has(s)&&(revision?protectedShot(s):s.hold||s.proof||s.captures||exampleShot(s)));
  const reminders=lost.map(({s,i})=>'原镜 '+(i+1)+(s.hold?' · 暂缓':'')+(exampleShot(s)?' · 示意':'')+
    '　'+(s.proof||s.captures?.join('、')||s.dialogue||s.need||'核对采用范围'));
  const blocked=revision?lost.filter(({s})=>s.hold||exampleShot(s)||s.proof&&s.proof!=='无'||s.source==='录屏'||s.captures?.includes('真实录屏')):lost;
  if(blocked.length)for(const x of changes)if(x.untied){
   x.shot.hold=true;
   x.shot.proof=[x.shot.proof,revision?'请核对上版未匹配的限制，再恢复本镜。':'未匹配到原镜，请在「开场与审片要求」核对原限制后按镜恢复。'].filter(Boolean).join(' · ')
  }
  // Unmatched footage stays recoverable, never grafted onto a new claim.
  if(revision)for(const {s,i} of lost)if(s.layers.length){
   const old=T.cloneShot(s);old.hold=true;
   old.proof=['上版第 '+(i+1)+' 镜的原素材，尚未对应新稿。',old.proof].filter(Boolean).join(' ');
   changes.push({shot:old})
  }
  return {kept:used.size,reminders,shots:changes.map(x=>x.shot)}
 }
 function generated(a){
  if(!revising||+role.value!==5)return show(a);
  const original=revising,{kept,reminders,shots}=reconcile(original,a);
  const d=popupPanel('确认新稿变化'),held=shots.filter(s=>s.hold).length;
  add(d,'p',original.shots.length+' 镜 → '+shots.length+' 镜　沿用 '+kept+' 镜素材与剪点，暂缓 '+held+' 镜。');
  add(d,'p','原工程保留。新稿将另存为一份可单独修改的副本。');
  if(reminders.length){
   add(d,'b','以下限制无法自动对应。未匹配的镜头先暂缓，在新工程逐镜核实后恢复。');
   for(const note of reminders)add(d,'p',note,'mtOriginNote')
  }
  const lines=add(d,'details');add(lines,'summary','查看新稿逐镜内容');
  for(const [i,s] of shots.entries())add(lines,'p','镜 '+(i+1)+(s.hold?' · 暂缓':'')+'　'+(s.dialogue||s.need||s.visual||''));
  const actions=add(d,'div','','sheetBtns');
  btn(actions,'继续改稿',()=>d.close(),'mtBtn');
  btn(actions,'回到原工程',()=>{d.close();keepCurrent()},'mtBtn');
  btn(actions,'另存新稿',()=>{
   d.close();
   const review=[original.review,a.review,reminders.length?'原稿未匹配的限制\n'+reminders.join('\n'):''].filter(Boolean).join('\n');
   show({...a,id:crypto.randomUUID(),title:(original.title||a.title||'文案')+' · 改稿',brief:source.value.trim(),portrait:original.portrait,
    hook:a.hook||original.hook,review,shots});
   one('#planStatus').textContent='已另存新稿，原工程保留。'+(reminders.length?'请展开「开场与审片要求」核对原稿限制。':'')
  },'btn compact orange');d.showModal()
 }
 function manual(resplit=false,aiDesk=false){
  const t=source.value.trim(), i=+role.value;
  let shots;
  if(i===4)shots=['商品全貌和尺寸参照','近拍要展示的结构或细节','连续拍摄操作过程和实际结果','商品收尾与购买提示'].map(need=>({need,seconds:4,source:'实拍'}));
  else if(i===3)shots=[{seconds:4,need:'主视觉样镜，确定主体、用光和动作',visual:t,source:'实拍'}];
  else if(i===5){
   if(revising&&resplit!==true&&t===String(revising.brief||'').trim())return keepCurrent();
   shots=scriptShots(t);
   if(!shots.length||shots.length>500){
    one('#planStatus').textContent=shots.length?'分镜超过 500 条，请分段导入。原文已保留。':'请先粘贴一段文案，每行可用【出镜】【录屏】【实拍】【旁白】【暂缓】标明用途。';
    source.focus();return
   }
  }
  else if(i===2)shots=(t.split(/\n+|(?<=[。！？])/).filter(Boolean).slice(0,80)).map(v=>({seconds:Math.max(3,Math.ceil(v.length/4)),dialogue:v,need:'本人正面口播，保留一句完整原声',source:'本人出镜',keywords:v.slice(0,18)}));
  else shots=[{seconds:5,visual:t,source:i===1?'镜寻':'实拍'}];
  const line=(i===5&&shots[0]?.dialogue)||t.split('\n')[0]||'未命名分镜';
  const title=line.length>22?line.slice(0,21)+'…':line;
  generated({title,shots:shots.length?shots:[{seconds:5}],aiDesk:aiDesk===true})
 }
 function clean(){editor?.destroy();editor=null;epoch++;for(const x of urls)URL.revokeObjectURL(x);urls=[];board.querySelectorAll('video,audio').forEach(v=>v.pause())}
 function url(file){const u=URL.createObjectURL(file);urls.push(u);return u}

 async function resolveClip(c,r){
   const a=await send('jx-preview',{id:r.id,start:r.start,seconds:r.seconds});
   const resp=await fetch(base+a.url,{cache:'no-store',referrerPolicy:'no-referrer'});
   if(!resp.ok)throw Error('镜寻预览已过期，请重新选择。');
   const file=new File([await resp.blob()],a.name.replace(/\.[^.]+$/,'')+'-'+fmt(a.start)+'s.mp4',{type:'video/mp4'});
   const length=await M.probe(file);
   Object.assign(c,{_file:file,length,ref:{...r,name:a.name},filename:a.name});
   if(c.seconds>length&&c.seconds-length<.055)c.seconds=Math.floor(length*1000)/1000
 }
 // Only ordinary cutaways can be proposed from visual similarity. A returned
 // filename never counts as footage, a recording, or proof of an operation.
 // This warning relies on the filename only. It never overrides the user's choice.
 const possibleExport=r=>/已配素材|成片|母版|多轨版|全片|样片|审片|混剪|字幕版|[-_](?:master|export|final)\b/i.test(r.name||'');
 function matchesQuery(c){return String(c.keywords??c.visual??c.dialogue??'').trim().slice(0,78)}
 function needsOriginal(c){
  return ['本人出镜','录屏','实拍'].includes(c.source)||requirements(c).some(k=>k!=='本人旁白')
 }
 function canSuggest(c){
  if(c.hold||!['镜寻','网络素材'].includes(c.source)||needsOriginal(c)||!matchesQuery(c))return false;
  const cov=T.coverage(c);
  return !cov.missing&&cov.gaps.some(([a,b])=>b-a>=.05)
 }
 function currentRequest(scope,c,q){
  return scope===searchSession&&p.shots.includes(c)&&q===matchesQuery(c)&&canSuggest(c)
 }
 function updateSlot(scope,c){
  const slot=scope.slots.get(c);if(!slot||scope!==searchSession)return;
  const {state,first,open}=slot,row=scope.results.get(c);
  const data=row?.query===matchesQuery(c)?row:null;
  const count=data?.items?.length;
  const unavailable=!connected()||scope.expired;
  state.textContent=scope.expired?'配对已过期，请回到文稿连接本机。':unavailable?'尚未连接镜寻':data?.error?data.error:
   count===undefined?(data?'镜寻查找中…':p.demo?'示例，未检索':'等待检索'):
   count?count+' 条候选，待选择':'未找到相似片段';
  if(count&&data.items.some(possibleExport))state.textContent+=' · 含疑似已剪版本';
  first.hidden=unavailable||!count;first.textContent=first.hidden?'':data.items[0].name+' · '+stamp(data.items[0].t||0);
  first.title=first.textContent;
  open.textContent=unavailable?'手动配片':count?'预览候选':count===0||data?.error?'换词查找':'查看匹配';
  open.onclick=()=>workTarget(p.shots.indexOf(c),unavailable?'调整':'镜寻');
 }
 function getSuggestions(scope,c,force=false){
  const query=matchesQuery(c),old=scope.results.get(c);
  if(!force&&old?.query===query)return old.promise;
  const row={query};scope.results.set(c,row);updateSlot(scope,c);
  row.promise=send('jx-search',{mode:'semantic',query,limit:3}).then(list=>{
   row.items=list.items.slice(0,3);return row.items
  }).catch(e=>{
   if(e.code===403)scope.expired=true;
   row.error=scope.expired?'连接已失效':'镜寻检索失败';return []
  }).finally(()=>{
   if(currentRequest(scope,c,query)&&scope.results.get(c)===row)updateSlot(scope,c)
  });
  return row.promise
 }
 async function findShots(retry=false){
  const scope=searchSession;
  if(!scope||scope.busy||scope.expired||!scope.restored||!connected()||p.demo||one('#shotPlan').hidden)return;
  scope.busy=true;
  const pending=()=>{if(scope.retry){scope.retry.disabled=scope.busy;scope.retry.textContent=scope.busy?'查找中…':'重新查找'}};
  pending();
  try{
   // One local vision query at a time. The editor stays usable as results arrive.
   for(const c of [...p.shots]){
    if(scope!==searchSession||!connected())return;
    if(!p.shots.includes(c)||!canSuggest(c))continue;
    await getSuggestions(scope,c,retry);
    if(scope.expired){
     if(scope===searchSession&&!one('#mtWork').hidden)worklist();
     break
    }
   }
  }finally{scope.busy=false;pending()}
 }
 function lookup(box,c,apply){
   const panel=add(box,'div','','findpanel');
   if(p.role===5&&c.hold){add(panel,'p','这镜已暂缓。恢复后可继续选材。');return}
   if(p.role===5&&needsOriginal(c)){
    add(panel,'p','本镜需要本人出镜、真实操作或实拍。请用对应的轨道添加原片，镜寻相似画面无法证明真实过程。');
    btn(panel,'调整录制要求',()=>editor.switchTab('分镜'));return
   }
   const q=input(panel,'素材关键词',c,'keywords',0,'输入文件名、画面描述或一句原话',remember);
   const row=add(panel,'div','','sheetBtns'),hits=add(panel,'div','','jxHits');
   let request=0;
   const clear=()=>{request++;hits.querySelectorAll('video').forEach(v=>v.pause());hits.replaceChildren()};
   q.addEventListener('input',clear);
   async function seek(mode,force=true){
    clear();
    const id=epoch,n=request,scope=searchSession,query=matchesQuery(c);
    const valid=()=>id===epoch&&n===request&&panel.isConnected&&scope===searchSession&&item()===c;
    hits.textContent='正在查找本机镜寻…';
    try{
      if(!connected())throw Error('镜寻尚未连接。可直接导入文件，或回到文稿连接本机。');
      if(scope&&!query)throw Error('请先填写素材关键词。');
      const cached=scope&&mode==='semantic'&&canSuggest(c);
      const items=cached?await getSuggestions(scope,c,force):(await send('jx-search',{query,mode,limit:5})).items;
      if(!valid())return;
      if(cached&&scope.results.get(c)?.error)throw Error(scope.results.get(c).error+'。请检查本机连接或更换关键词。');
      hits.textContent=items.length?(mode==='semantic'?'相似画面，请先预览再选择。':'选择片段检查原声和画面'):'没有匹配项。可改用短词或补拍。';
      for(const r of items){
        const hit=add(hits,'div','','hit');add(hit,'strong',r.name);add(hit,'small',r.group+' · '+fmt(r.duration)+' 秒　'+(r.tags||[]).slice(0,2).join('、'));
        if(possibleExport(r))add(hit,'small','文件名像已剪版本，先核对画面里有没有字幕或示意标注。','warn');
        const gap=scope&&T.coverage(c).gaps.find(([a,b])=>b-a>=.05);
        const span=gap?gap[1]-gap[0]:c.seconds;
        const range={start:+Math.max(0,Math.min((r.t||0)-(mode==='sound'?.3:span/2),r.duration-span)).toFixed(3)};
        const controls=add(hit,'div','','sheetBtns'),out=add(hit,'div','','hitView');
        const start=number(controls,'原片起点（秒）',range,'start',0,()=>{out.querySelector('video')?.pause();out.replaceChildren()});
        const b=btn(controls,'预览原声',async()=>{
          b.disabled=start.disabled=true;out.querySelector('video')?.pause();out.textContent='本机生成预览中…';
          try{
           const copy={seconds:span};
           await resolveClip(copy,{id:r.id,start:range.start,seconds:Math.max(1,Math.min(90,span+.25))});
           if(!valid())return;
           out.replaceChildren();const v=add(out,'video','');v.controls=true;v.playsInline=true;v.src=url(copy._file);
           v.onplay=()=>{editor?.pause();hits.querySelectorAll('video').forEach(other=>{if(other!==v)other.pause()})};
           if(scope)add(out,'small',(gap?'补到镜内 '+fmt(gap[0])+' 秒起':'叠加在现有画面上')+'，默认静音。');
           btn(out,scope?'采用为补画面':'加入本镜',()=>{
            if(!valid())return;v.pause();apply(copy._file,copy.length,copy.ref,gap)
           },'btn compact orange')
          }catch(e){if(valid())out.textContent=e.message}finally{b.disabled=start.disabled=false}
        })
      }
    }catch(e){if(valid())hits.textContent=e.message}
   }
   for(const [n,m] of [['按画面查','semantic'],['按文件查','keyword'],['按已分析原声查','sound']])btn(row,n,()=>seek(m));
   if(searchSession&&connected()&&!p.demo&&canSuggest(c))seek('semantic',false);
   if(c.source==='网络素材'){
     add(panel,'small','仅搜索通用补画面。核对来源和授权后下载，点「补画面」关联。产品界面请录真实操作。');
     const link=add(panel,'a','在 Pexels 搜索视频 ↗','link');link.target='_blank';link.rel='noreferrer noopener';
     const update=()=>{link.href='https://www.pexels.com/search/videos/'+encodeURIComponent(q.value.trim())+'/'};q.addEventListener('input',update);update();
     input(panel,'素材来源与许可记录',c,'rights',0,'来源网址、作者、授权范围',remember)
   }
 }

 function select(i){
  clean();sel=i;fail('');refresh();
  const c=item(),host=one('#shotFields');host.replaceChildren();
  const move=d=>{p.shots.splice(i,1);p.shots.splice(i+d,0,c);select(i+d)};
  const makeScript=(box,resize)=>{
   const row=add(box,'div','','mtShotOps');
   btn(row,'前移',()=>move(-1)).disabled=!i;btn(row,'后移',()=>move(1)).disabled=i===p.shots.length-1;
   btn(row,'复制镜头',()=>{p.shots.splice(i+1,0,T.cloneShot(c));select(i+1)});
   btn(row,'删除镜头',()=>{deleted={i,c};p.shots.splice(i,1);select(Math.min(i,p.shots.length-1))}).disabled=p.shots.length===1;
   const pair=add(box,'div','','mtPair'),meta=add(pair,'label','主画面建议'),s=add(meta,'select');
   for(const t of types)s.add(new Option(t,t));s.value=c.source;s.onchange=()=>{c.source=s.value;drawCaptures();refresh()};
   const dur=add(add(pair,'label','镜头时长（秒）'),'input');dur.type='number';dur.value=c.seconds;dur.min=.3;dur.step=.1;
   dur.onchange=()=>{if(+dur.value>=.3&&+dur.value<=86400)resize(+dur.value);else dur.value=c.seconds};
   const captureBox=add(box,'div','','mtCaptureBox');
   function drawCaptures(){
    captureBox.replaceChildren();const row=add(captureBox,'div','','mtShotOps');
    add(row,'b','需要录制 · 可多选');
    if(c.captures)btn(row,'恢复建议',()=>{delete c.captures;drawCaptures();refresh()},'mtText');
    const choice=add(captureBox,'div','','mtChoices');
    for(const k of captureTypes){
     const opt=btn(choice,k,()=>{
       const set=new Set(requirements(c));if(set.has(k))set.delete(k);else set.add(k);
       c.captures=[...set];drawCaptures();refresh()
     },'mtBtn');
     opt.setAttribute('aria-pressed',String(requirements(c).includes(k)))
    }
   }
   drawCaptures();
   let prior=c.dialogue||'';
   input(box,'口播台词',c,'dialogue',3,'',()=>{
    if(p.role===5&&c.keywords===prior.slice(0,78))c.keywords=c.dialogue.slice(0,78);
    prior=c.dialogue;if(!c.captures)drawCaptures();refresh()
   });input(box,'这镜要说明什么',c,'purpose',1);
   input(box,'这一镜需要什么',c,'need',3);input(box,'画面与剪点',c,'visual',3,undefined,remember);
   input(box,'原声、音效与音乐',c,'voice',2,undefined,remember);
   input(box,'本人要确认或提供',c,'human',2);input(box,'AI 剪辑要求',c,'auto',2);
   input(box,'事实或操作证据',c,'proof',2,'需要核实什么，留空则不提示');
  };
  editor=M.editor({host,shot:c,index:i,plan:p,remember,refresh,fail,makeScript,makeSearch:(panel,apply)=>lookup(panel,c,apply),
   restoreJX:l=>restoreJX(c,l),preview,cache});
  const selected=one('#shotList [aria-pressed=true]'),rail=one('#shotList');
  if(selected&&selected.offsetTop<rail.scrollTop)rail.scrollTop=selected.offsetTop;if(selected&&selected.getBoundingClientRect().left<rail.getBoundingClientRect().left)rail.scrollLeft+=selected.getBoundingClientRect().left-rail.getBoundingClientRect().left;
  if(selected&&(selected.getBoundingClientRect().bottom>rail.getBoundingClientRect().bottom||selected.getBoundingClientRect().right>rail.getBoundingClientRect().right)){
   rail.scrollTop+=Math.max(0,selected.getBoundingClientRect().bottom-rail.getBoundingClientRect().bottom);
   rail.scrollLeft+=Math.max(0,selected.getBoundingClientRect().right-rail.getBoundingClientRect().right)
  }
 }
 async function restoreJX(c,l){
  const draft=p;
  const copy={seconds:c.seconds};await resolveClip(copy,l.ref);
  if(draft!==p||!p.shots.includes(c)||!c.layers.includes(l)||l._file)return;
  delete l.fingerprint;
  T.attach(l,copy._file,copy.length);T.normalize(c,l);cache(l)
 }
 function preview(single=false){
  editor?.pause();window.llMontage({plan:p,only:single?sel:null,select(i,t){
   workTarget(i,'调整');editor.seekTo(t)
  }})
 }
 function requirements(c){
  if(Array.isArray(c.captures))return c.captures;
  const list=[];
  if(c.source==='录屏'&&!isExample(c.proof))list.push('真实录屏');
  if(c.source==='本人出镜')list.push('本人出镜');
  else if(c.dialogue&&!c.embeddedSpeech)list.push('本人旁白');
  if(c.source==='实拍')list.push('实拍');
  return list
 }
 function needs(c){
  if(c.hold)return [];
  // An imported project can name a clip while its file is still offline. Request
  // relinking first, never a second recording of the same performance.
  const recorded=l=>l._file||p.role===5&&l.name;
  const has=kind=>c.layers.some(l=>l.kind===kind&&recorded(l)&&(!['voice','talk'].includes(kind)||(!l.mute&&l.volume>0))&&!l.foley);
  const found={'真实录屏':has('screen'),'本人出镜':has('talk'),'本人旁白':has('voice')||(!c.captures&&(has('talk')||c.embeddedSpeech)),'实拍':has('broll')};
  found['真实录屏']=c.layers.some(l=>l.kind==='screen'&&recorded(l)&&!l.ref&&!isExample(l.rights));
  if(p.role===5){
   found['实拍']=c.layers.some(l=>l.kind==='broll'&&recorded(l)&&!l.ref&&!isExample(l.rights))
  }
  const missing=requirements(c).filter(k=>!found[k]);
  if(c.layers.some(T.clippedSpeech))missing.push('核对截短的原声');
  return missing
 }
 function speechChecks(c){return c.hold?[]:c.layers.filter(T.clippedSpeech)}
 const speechNote=l=>(l.kind==='voice'?'旁白':'口播')+'使用 '+fmt(l.duration)+' / '+fmt(l.length)+' 秒';
 function isExample(t){return /示意|后期模拟|未实际调用|非实际调用|效果演绎|模拟操作/.test(t||'')}
 function exampleShot(c){return isExample(c.proof)||c.layers.some(l=>isExample(l.rights))}
 function toggleWork(open){
  const script=p.role===5;
  one('#mtWork').hidden=!open;
  board.classList.toggle('mtResult',open&&resultMode());
  one('#mtPlan').textContent=script?(open?'进入多轨剪辑':'素材与补录'):(open?'收起清单':'拍摄清单');
  one('#mtPlan').setAttribute('aria-expanded',String(open));
  one('#boardtitle').textContent=script?(open?'文案成片 · 素材与补录':'文案成片 · 多轨剪辑'):'分镜与多轨剪辑'
  if(resultMode()){
   one('#mtPlan').textContent=open?'手动剪辑':'返回方案';
   if(open)one('#boardtitle').textContent=script?'文案配片方案':'广告创意方案'
  }
 }
 function workTarget(i,tab,action){
  if(i<0||i>=p.shots.length)return;
  toggleWork(false);if(i!==sel||!editor)select(i);
  if(tab)editor.switchTab(tab);
  board.scrollTop=0;
  if(tab==='镜寻'||tab==='分镜')one('#shotFields .mtTabs')?.scrollIntoView({block:'nearest'});
  if(action)editor.capture(action)
 }
 function revisionBar(work){
  const original=p,scope=searchSession;
  const hero=add(work,'section','','mtIdea');
  if(p.hook)add(hero,'p',p.hook);
  const form=add(hero,'form','','mtRedo');
  const field=add(form,'input'),go=add(form,'button','生成修改版','btn orange compact');
  field.placeholder=p.role===3?'例如，改用逆光特写开场，结尾只留开盖声':'例如，开头直接讲结论，第二句配真实操作录屏';
  field.setAttribute('aria-label','用一句话修改方案');field.maxLength=480;field.required=true;
  field.value=p._request||'';field.oninput=()=>{original._request=field.value};
  const status=add(hero,'small','');status.setAttribute('role','status');
  const sync=()=>{
   go.disabled=field.disabled=!!original._replanning;
   go.textContent=go.disabled?'正在修改…':'生成修改版';
   status.textContent=go.disabled?'AI 正在按要求调整画面和声音。':original._error||'写下想改的地方。修改版单独保存，原方案保留。'
  };
  sync();
  if(p.previousId)btn(hero,'打开上一版',()=>{
   try{window.openLayersDraft(original.previousId,true)}catch(e){status.textContent=e.message}
  },'mtText');
  form.onsubmit=async e=>{
   e.preventDefault();const request=field.value.trim();
   if(!request||p!==original||original._replanning)return;
   remember();if(saveWarning){status.textContent=saveWarning;return}
   original._error='';original._replanning=true;sync();
   const valid=()=>p===original&&scope===searchSession&&board.open&&!one('#shotPlan').hidden;
   const snapshot=()=>JSON.stringify(p.shots,(k,v)=>k.startsWith('_')||k==='assetId'||k==='fingerprint'?undefined:v);
   const before=snapshot();
   try{
    if(typeof window.llReplan!=='function')throw Error('未连接到改稿服务。请保留原稿，稍后重试。');
    const next=await window.llReplan({role:p.role,brief:p.brief,seconds:p.goal,request,shots:p.shots});
    if(!valid())return;
    if(!Array.isArray(next?.shots)||!next.shots.length)throw Error('这次没有返回可用镜头，原方案已保留。');
    if(before!==snapshot())throw Error('镜头已在修改期间变化。为保留刚才的编辑，请重新提交。');
    const {shots,reminders}=reconcile(original,{...next,aiDesk:true});
    const version=(original.version||1)+1;
    const review=[next.review,reminders.length?'原稿未匹配的限制\n'+reminders.join('\n'):''].filter(Boolean).join('\n');
    original._request='';
    show({aiDesk:true,id:crypto.randomUUID(),previousId:original.id,version,brief:original.brief,portrait:original.portrait,
     title:(next.title||original.title||'修改稿').replace(/ · 第 \d+ 版$/,'')+' · 第 '+version+' 版',
     hook:next.hook||original.hook,review,tokens:next.tokens,shots});
   }catch(error){
    if(valid())original._error=error.message||'修改未成功，原方案已保留。'
   }finally{
    original._replanning=false;
    if(valid()&&form.isConnected)sync();
    else if(valid()&&!one('#mtWork').hidden)worklist()
   }
  }
 }
 function scriptList(work){
  const scope=searchSession;
  if(!scope)return;
  const result=resultMode(),ad=result&&p.role===3;
  if(result)revisionBar(work);
  const header=add(work,'div','','mtPlanHead');
  add(header,'strong',result?(ad?'创意分镜与拍摄清单':'逐句配画与补录清单'):'逐镜配画面，按需补录');
  const actions=add(header,'div','','sheetBtns');
  const available=p.shots.filter(canSuggest);
  if(available.length&&!p.demo&&connected()&&!scope.expired){
   scope.retry=btn(actions,scope.busy?'查找中…':'重新查找',()=>findShots(true),'mtText');
   scope.retry.disabled=scope.busy
  }
  btn(actions,ad?'下载拍摄清单':'下载补录清单',downloadList,'mtBtn');
  if(!result||available.length)add(work,'small',scope.expired?'配对已过期，请回到文稿连接本机。':!connected()?'未连接本机，尚未检索镜寻。可导入已有文件、录制或下载清单。':
   p.demo?'这是预存示例，未检索镜寻。':'镜寻只为通用画面提供候选。预览并采用后才加入工程，出镜和录屏单独准备。','mtInventoryNote');
  if(p.review?.includes('原稿未匹配的限制')){
   const review=add(work,'details','','mtOriginNote');add(review,'summary','查看原稿未匹配的限制');
   add(review,'p',p.review.slice(p.review.indexOf('原稿未匹配的限制')))
  }
  const groups=add(work,'div','','mtGroups');
  for(const name of [...captureTypes,'核对截短的原声']){
   const targets=p.shots.map((c,i)=>needs(c).includes(name)?i:-1).filter(i=>i>=0);
   if(!targets.length)continue;
   const row=add(groups,'div');add(row,'b',captureTypes.includes(name)?'待补'+name:name);
   for(const i of targets)btn(row,'镜 '+(i+1),()=>workTarget(i,'调整'),'mtBtn')
  }
  if(!groups.childElementCount)groups.hidden=true;
  const list=add(work,'div','','mtInventory');
  const labels=add(list,'div','','mtInventoryHead');
  for(const h of ['台词与画面','素材与出处','还需你做什么'])add(labels,'span',h);
  p.shots.forEach((s,i)=>{
   const cov=T.coverage(s),missing=needs(s);
   const row=add(list,'article','','mtInventoryRow'+(s.hold?' mtDeferred':''));
   const cue=add(row,'div','','mtCue'),media=add(row,'div','','mtFound'),human=add(row,'div','','mtNeeded');
   const title=add(cue,'div','','mtCueTitle');
   btn(title,'镜 '+String(i+1).padStart(2,'0')+' · '+fmt(s.seconds)+' 秒',()=>workTarget(i,'分镜'),'mtText');
   add(title,'small',s.hold?'本轮暂缓':s.source);
   if(result){
    const lead=ad?s.purpose||s.dialogue:s.dialogue||s.purpose;
    if(lead)add(cue,'p',lead,'mtLead');
    if(ad&&s.dialogue&&s.dialogue!==lead)add(cue,'p',s.dialogue);
    for(const [label,text] of [['画面',s.visual||s.need],['声音',s.voice||(!s.hold&&s.dialogue?'保留口播原声':'')]]){
     if(!text||text==='无'||text===lead)continue;
     const line=add(cue,'div','','mtSceneLine');add(line,'b',label);add(line,'span',text)
    }
    if(s.auto&&s.auto!=='无'){const detail=add(cue,'details','');add(detail,'summary','剪法');add(detail,'small',s.auto)}
   }else add(cue,'p',s.dialogue||s.purpose||s.need||s.visual||'待填写');
   if(s.hold){
    add(media,'p','保留原稿和已配素材，跳过预览和导出。');
    add(human,'p','暂不录制');
    btn(human,'查看暂缓镜头',()=>workTarget(i,'调整'),'mtText')
   }else{
    const state=add(media,'strong',cov.covered?'画面 '+fmt(cov.covered)+' / '+fmt(s.seconds)+' 秒':'待配画面');
    if(cov.complete)state.className='ok';
    if(exampleShot(s))add(media,'small',cov.covered?'含示意画面，需保留演示标识。':'计划使用示意画面，需标注。','warn');
    const files=[...new Set(s.layers.filter(l=>l._file&&l.kind!=='voice').map(l=>l.ref?.name||l.name))];
    if(files.length)add(media,'small',files.join('、'),'mtFileNames');
    if(cov.missing){
     add(media,'small',cov.missing+' 条素材待关联');
     btn(media,'批量关联素材',()=>one('#mtLink').click(),'mtText')
    }else if(canSuggest(s)){
     const queryLine=add(media,'form','','mtQuery');
     const term=add(queryLine,'input');
     term.value=matchesQuery(s);term.maxLength=78;term.required=true;
     term.setAttribute('aria-label','镜 '+(i+1)+' 画面搜索词');term.placeholder='想找的画面';
     const run=add(queryLine,'button','换词搜','mtBtn');run.type='submit';
     queryLine.hidden=!connected()||scope.expired;
     queryLine.onsubmit=e=>{
      e.preventDefault();
      if(!term.value.trim()||scope!==searchSession)return;
      s.keywords=term.value.trim();remember();getSuggestions(scope,s,true)
     };
     const note=add(media,'small','');note.setAttribute('role','status');
     const first=add(media,'small','','mtFirstMatch'),open=btn(media,'查看匹配',null,'mtBtn');
     scope.slots.set(s,{state:note,open,first});updateSlot(scope,s)
    }else if(!cov.complete){
     if(s.source==='录屏'&&exampleShot(s)&&!requirements(s).includes('真实录屏'))
      btn(media,'导入示意画面',()=>workTarget(i,'调整','screen'),'mtBtn');
     else add(media,'small',needsOriginal(s)?'需原始素材，跳过相似画面。':s.need||'请手动补画面。')
    }
    if(result&&missing.length)add(human,'strong','待补 · '+missing.join('、'));
    const ops=add(human,'div','','mtCueActions');
    const quick={'本人旁白':['录旁白','audio'],'本人出镜':['拍口播','camera'],'真实录屏':['导入录屏','screen'],'实拍':['导入实拍','broll']};
    for(const task of missing){
     const [label,kind]=quick[task]||[];if(label)btn(ops,label,()=>workTarget(i,'调整',kind),'mtBtn')
    }
    for(const l of speechChecks(s))btn(ops,speechNote(l)+' · 检查剪口',()=>{
     workTarget(i,'调整');editor.focusLayer(l)
    },'mtBtn');
    btn(ops,'配片与调整',()=>workTarget(i,'调整'),'mtText');
    const note=s.human&&s.human!=='无'?s.human:'';
    if(note)add(human,'small',note);
    if(!result&&(s.auto||s.visual)){
     const detail=add(cue,'details','');add(detail,'summary','画面与剪法');
     add(detail,'small',[s.visual,s.auto].filter(Boolean).join(' '))
    }
   }
   if(s.proof)add(human,'small','需核实 · '+s.proof,'warn')
  });
  if(result){if(p.review)add(work,'small',p.review.split('原稿未匹配的限制')[0],'mtReviewHint')}
  else add(work,'small','补录建议依据台词、素材类型和文件关联状态。请复听时长和内容，点镜号可改台词、画面与录制要求。')
 }
 function worklist(){
  const work=one('#mtWork');work.replaceChildren();
  if(p.role===5||resultMode())return scriptList(work);
  const header=add(work,'div','','mtPlanHead');add(header,'strong','开拍前先看这里');
  btn(header,'下载拍摄单',downloadList);
  const groups=add(work,'div','','mtGroups');
  const go=i=>{one('#mtWork').hidden=true;one('#mtPlan').textContent='拍摄清单';select(i);board.scrollTop=0};
  for(const name of captureTypes){
   const group=p.shots.map((s,i)=>needs(s).includes(name)?i:-1).filter(i=>i>=0);
   if(group.length){
    const row=add(groups,'div');add(row,'b',name);
    for(const i of group)btn(row,'镜 '+(i+1),()=>go(i),'mtBtn')
   }
  }
  const list=add(work,'div','','mtDecisions');
  for(const h of ['镜头','你来决定或提供','交给 AI 处理'])add(list,'b',h);
  p.shots.forEach((s,i)=>{
   const cov=T.coverage(s);
   btn(list,'镜 '+(i+1)+(s.hold?' · 暂缓':''),()=>go(i),'mtText');
   const human=add(list,'div');add(human,'span',s.hold?'暂缓，不排拍摄。':s.human||s.need||'决定是否采用');
   if(s.proof)add(human,'small',(s.hold?'保留原稿 · ':'需核实 · ')+s.proof,'warn');
   for(const l of speechChecks(s))add(human,'small',speechNote(l)+'，请核对剪口。','warn');
   const ai=add(list,'div');add(ai,'span',s.hold?'保留位置和备选素材，跳过预览与导出。':s.auto||s.visual||'按原声整理剪点，检查画面缺口。');
   if(!s.hold)add(ai,'small','当前全屏覆盖 '+fmt(cov.covered)+' / '+fmt(s.seconds)+' 秒'+(cov.missing?' · 待关联 '+cov.missing+' 条':''),'mtStat')
  });
  add(work,'small','在「分镜」中可多选需要录制的内容。待录分组仅检查对应素材是否已接入，时长、台词和事实仍需复核。AI 栏为剪辑要求。')
 }
 function downloadList(){
  const text=p.shots.map((s,i)=>['镜 '+(i+1)+'　'+(s.purpose||s.source)+(s.hold?' · 暂缓':''),
   ...(p.role===5&&!s.hold?['画面覆盖　'+fmt(T.coverage(s).covered)+' / '+fmt(s.seconds)+' 秒',
    exampleShot(s)?'示意画面须保留演示标识。':'',
    ...s.layers.map(l=>(l._file?'已关联　':'待关联　')+M.lab[l.kind]+'　'+(l.ref?.name||l.name)+'　入点 '+fmt((l.ref?.start||0)+l.in)+' 秒')]:[]),
   ...speechChecks(s).map(speechNote),
   ...(s.hold?['本轮跳过录制。']:[needs(s).join('、')||'核对已有素材',s.human||s.need,s.dialogue?'台词　'+s.dialogue:'', 'AI　'+(s.auto||s.visual)]),
   s.proof?'需核实　'+s.proof:''].filter(Boolean).join('\n')).join('\n\n');
  M.download(new Blob([text],{type:'text/plain;charset=utf-8'}),(p.title||'项目')+'-拍摄清单.txt')
 }
 one('#mtPlan').onclick=()=>{
  const open=one('#mtWork').hidden;toggleWork(open);
  if(open){editor?.pause();board.querySelectorAll('.jxHits video').forEach(v=>v.pause());worklist();findShots()}
  else if(!editor&&resultMode())select(sel);
  board.scrollTop=0
 };


 function lines(){
   let t=0;return [p.title||'未命名',p.hook||'开场见第一镜',...p.shots.map(c=>{
     const range=stamp(t)+' – '+stamp(t+c.seconds);t+=c.seconds;
     return [range+'　'+(c.visual||c.need||'待写画面'),'声音　'+(c.voice||'原声'),'台词　'+(c.dialogue||'无'),'备料　'+c.source+'　'+(c.need||''),c.hold?'暂缓　保留原时码，本轮跳过':'',
      c.purpose?'目的　'+c.purpose:'',c.human?'本人　'+c.human:'',c.auto?'剪法　'+c.auto:'',c.proof?'核实　'+c.proof:'',c.captures?'录制　'+(c.captures.join('、')||'无'):'',
      ...c.layers.map(l=>'素材　'+M.lab[l.kind]+'　'+l.name+'　镜内 '+fmt(l.at)+' 至 '+fmt(l.at+l.duration)+' 秒　原片入点 '+fmt(l.in+(l.ref?.start||0))+' 秒　'+l.layout+'　音量 '+(l.mute?0:Math.round(l.volume*100))+'%'+(l.rights?'　来源 '+l.rights:''))].filter(Boolean).join('\n')
   }),'复核重点　'+(p.review||'检查声画剪口')].join('\n\n')
 }
 function legacy(){
   if(p.portrait)return fail('竖屏多轨工程请用全片预览导出。');
   const active=p.shots.filter(c=>!c.hold),bound=[];
   if(!active.length)return fail('所有镜头已暂缓。');
   for(const c of active){
    const l=c.layers.find(l=>l.kind!=='voice'),a=c.layers.find(l=>l.kind==='voice');
    if(!playable(c)||!l||l.mute||l.volume!==1||l.fit!=='contain'||c.layers.length!==(a?2:1)||a&&(!a._file||a.mute||a.volume!==1||a.in||a.at||a.duration<a.length-.001)){
     return fail('单轨精剪仅接收铺满镜头的单个原声视频和原速整段旁白。请在分镜上调整多轨，用全片预览导出。')
    }
    bound.push({shot:p.shots.indexOf(c)+1,file:l._file,start:l.in,seconds:c.seconds,visual:c.visual,voice:c.voice,dialogue:c.dialogue,need:c.need,narration:a?._file,origin:(l.ref?l.ref.name+' 原片 '+fmt(l.ref.start+l.in)+' 秒':l.name)+(l.rights?' · '+l.rights:'')})
   }
   board.close();
   launch(({4:3,5:0})[p.role]??p.role,'none',{bound,commerce:p.role===4,brief:p.brief+'\n\n'+lines(),title:'',backToBoard:()=>{select(sel);board.showModal()}})
 }
 one('#useBoard').onclick=()=>preview(false);one('#onlyThis').onclick=()=>preview(true);
 one('#mtLegacy').onclick=legacy;
 one('#mtFiles').addEventListener('click',e=>{if(e.target.closest('button'))one('#mtFiles').open=false});
 one('#mtCopy').onclick=()=>{show({...p,updatedAt:undefined,id:crypto.randomUUID(),title:p.title+' · 副本',shots:p.shots.map(T.cloneShot)})};
 async function exportDraft(draft){
  const snapshot={...draft,shots:draft.shots.map(s=>({...s,layers:s.layers.map(l=>({...l}))}))};
  for(const s of snapshot.shots){
   if(s.layers.some(l=>l.assetId&&!l._file&&!l.fingerprint))await T.restore(s);
   for(const l of s.layers)await T.identify(l)
  }
  const text=JSON.stringify({schema:'liuliang.layers.v1',project:snapshot},(k,v)=>k.startsWith('_')||k==='assetId'?undefined:v,2);
  M.download(new Blob([text],{type:'application/json'}),(draft.title||'分镜')+'-多轨工程.json')
 }
 one('#mtSave').onclick=()=>exportDraft(p);
 function confirmLegacy(pending){
  // A legacy project has no portable signature. Require a positive match
  // for repeated camera filenames instead of silently relinking every cut.
  return new Promise(resolve=>{
   const d=popupPanel('核对同名原片'),urls=[],choices=[];
   add(d,'p','旧工程里有同名片段，无法自动确认来源。请先试听或查看画面，只勾选属于这条原片的剪点。');
   const files=new Map();
   for(const x of pending){
    let group=files.get(x.f);
    if(!group){
     group=add(d,'section');files.set(x.f,group);
     add(group,'b',x.f.name+' · '+fmt(x.duration)+' 秒');
     const v=add(group,x.l.kind==='voice'?'audio':'video');v.controls=true;v.preload='metadata';v.src=URL.createObjectURL(x.f);urls.push(v.src);
     v.onloadedmetadata=()=>{v.currentTime=x.l.in};
    }
    const row=add(group,'label'),box=add(row,'input');box.type='checkbox';
    add(row,'span','镜 '+(x.index+1)+' · '+M.lab[x.l.kind]+' · 原片 '+fmt(x.l.in)+' – '+fmt(x.l.in+x.l.duration)+' 秒');
    choices.push({box,x})
   }
   const actions=add(d,'div','','sheetBtns');
   btn(actions,'暂不关联',()=>d.close(),'mtBtn');
   btn(actions,'关联勾选的片段',()=>d.close('apply'),'btn compact orange');
   d.addEventListener('close',()=>{
    for(const u of urls)URL.revokeObjectURL(u);
    resolve(d.returnValue==='apply'?choices.filter(row=>row.box.checked).map(row=>row.x):[])
   });d.showModal()
  })
 }
 async function match(files,draft){
  const byName=new Map(),counts=new Map(),targets=[],pending=[],probes=new Map();
  for(const f of files){
   const name=f.name.normalize();
   if(!byName.has(name))byName.set(name,[]);
   byName.get(name).push(f)
  }
  for(const c of draft.shots)for(const l of c.layers){
   const name=l.name.normalize();counts.set(name,(counts.get(name)||0)+1)
  }
  for(const [index,c] of draft.shots.entries())for(const l of c.layers)if(!l._file){
   const name=l.name.normalize(),candidates=byName.get(name);if(!candidates)continue;
   let f;
   if(l.fingerprint){
    for(const file of candidates)if(await T.fingerprint(file)===l.fingerprint){f=file;break}
   }else if(candidates.length===1)f=candidates[0];
   if(!f)continue;
   if(!probes.has(f))probes.set(f,{});
   const read=probes.get(f),kind=l.kind==='voice'?'audio':'video';
   const duration=await (read[kind]??=M.probe(f,kind==='audio').catch(()=>null));
   if(!duration||duration+.002<l.in+l.duration||(!l.fingerprint&&Math.abs(duration-l.length)>.08))continue;
   const target={l,c,f,duration,index};
   if(!l.fingerprint&&counts.get(name)>1)pending.push(target);
   else targets.push(target)
  }
  if(p!==draft)return;
  if(pending.length)targets.push(...await confirmLegacy(pending));
  if(p!==draft)return;
  let count=0;
  for(const {l,c,f,duration} of targets){
   if(l._file||!draft.shots.includes(c)||!c.layers.includes(l))continue;
   T.attach(l,f,duration);T.normalize(c,l);cache(l);count++
  }
  const n=draft.shots.reduce((total,s)=>total+s.layers.filter(l=>!l._file).length,0);
  if(editor)select(sel);else refresh();
  const message=(count?'已关联 '+count+' 条片段。':'')+(n?n+' 条素材待关联。请在「工程」中批量关联原片，同名或信息不符的文件可逐条检查。':'');
  if(message)one('#planStatus').textContent=message
 }
 one('#mtLink').onclick=()=>M.pick('video/*,audio/*,.webm,.mov,.mp4,.wav,.m4a',true,files=>match(files,p).catch(e=>fail(e.message)));
 function parseProject(data){
  if(data?.schema!=='liuliang.layers.v1'||!Array.isArray(data.project?.shots)||!data.project.shots.length||data.project.shots.length>500)throw Error('请选择从剪辑工作室下载的多轨工程 JSON。');
  const src=data.project;
  const fields=(o,keys)=>Object.fromEntries(keys.map(k=>[k,typeof o[k]==='string'?o[k].slice(0,12000):'']));
  const draft={...fields(src,['title','hook','review','brief']),role:[0,1,2,3,4,5].includes(src.role)?src.role:5,portrait:!!src.portrait,id:crypto.randomUUID(),ready:true};
  if(Number.isInteger(src.goal)&&src.goal>=6&&src.goal<=600)draft.goal=src.goal;
  if(src.aiDesk===true&&[3,5].includes(draft.role))draft.aiDesk=true;
  draft.shots=src.shots.map(s=>{
   if(!(s.seconds>=.05&&s.seconds<=86400)||!Array.isArray(s.layers)||s.layers.length>500)throw Error('有镜头的时长或轨道格式无效。');
   const c={...fields(s,['purpose','need','dialogue','source','human','proof','auto','visual','voice','keywords','rights']),seconds:+s.seconds,hold:s.hold===true,embeddedSpeech:s.embeddedSpeech===true};
   if(Array.isArray(s.captures))c.captures=captureTypes.filter(k=>s.captures.includes(k));
   c.layers=s.layers.map(l=>{
    const obj={...fields(l,['name','kind','layout','fit','rights']),mute:l.mute===true,foley:l.foley===true};
    if(typeof l.fingerprint==='string'&&/^(?:full|sample)-\d{1,18}-[a-f\d]{64}$/.test(l.fingerprint))obj.fingerprint=l.fingerprint;
    if(typeof l.checkedSpeech==='string'&&l.checkedSpeech===T.speechRange(l))obj.checkedSpeech=l.checkedSpeech;
    for(const k of ['at','in','length','duration','volume'])if(Number.isFinite(l[k]))obj[k]=l[k];
    if(!obj.name||obj.length<.05||!(obj.duration>0))throw Error('片段缺少有效名称或时长。');
    if(l.ref&&typeof l.ref.id==='string'&&Number.isFinite(l.ref.start)&&Number.isFinite(l.ref.seconds))obj.ref={id:l.ref.id,start:l.ref.start,seconds:l.ref.seconds,name:String(l.ref.name||l.name)};
    return obj
   });
   return T.ensure(c)
  });return draft
 }
 window.openLayersFile=async(file,mediaFiles=[])=>{
  if(!file||file.size>6000000)throw Error('请选择小于 6 MB 的多轨工程 JSON。');
  const draft=parseProject(JSON.parse(await file.text()));
  role.value=draft.role;source.value=draft.brief;selectGoal(draft.goal||draft.shots.reduce((n,c)=>n+c.seconds,0));
  window.pauseMedia?.();show(draft);if(!board.open)board.showModal();await match(mediaFiles,draft);return true
 };
 one('#mtOpen').onclick=()=>M.pick('.json,video/*,audio/*,.mp4,.mov,.webm,.wav,.m4a',true,async files=>{
  try{
   const json=files.filter(f=>/\.json$/i.test(f.name));
   if(json.length!==1||json[0].size>6000000)throw Error('请选择一个工程 JSON，可同时选择配套视频和声音。');
   const data=JSON.parse(await json[0].text());
   if(['liuliang.quick.v1','liuliang.brief.v1'].includes(data?.schema)){
    board.close();
    await window.llOpenQuickProject(data,files)
   }else await window.openLayersFile(json[0],files.filter(f=>f!==json[0]));
  }catch(e){
   if(!board.open)one('#openCut').click();
   one('#planStatus').textContent='未完成导入。'+(e instanceof SyntaxError?'无法读取 JSON 文件。':e.message)
  }
 });

 one('#sheetTitle').onchange=refresh;
 one('#previousShot').onclick=()=>select(sel-1);one('#nextShot').onclick=()=>select(sel+1);
 one('#undoShot').onclick=()=>{const {i,c}=deleted;deleted=null;p.shots.splice(i,0,c);select(i)};
 one('#addShot').onclick=()=>{p.shots.splice(sel+1,0,prepare({seconds:4}));select(sel+1)};
 one('#rewrite').onclick=()=>{
  board.classList.remove('mtResult');
  revising=p.role===5?p:null;source.value=p.brief||'';
  searchSession=null;clean();drafts();showFields();source.focus();
  if(!revising)return;
  const help=one('#routeHelp');
  help.replaceChildren();add(help,'b','修改文稿 · '+p.shots.length+' 镜');
  add(help,'p','原文未改时沿用现有分镜。改稿后先对照变化，再决定是否另存。');
  const row=add(help,'div','','sheetBtns');
  btn(row,'回到原工程',keepCurrent);
  btn(row,'重新按句拆分',()=>manual(true))
 };
 one('#saveBoard').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines()],{type:'text/plain;charset=utf-8'}));a.download=(p.title||'分镜')+'-分镜表.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)};
 one('#readPlan').onclick=()=>{
  const text=one('#pastePlan').value.trim().replace(/\r/g,''),parts=text.split(/\n\s*\n/),shots=[];
  const sec=x=>Number(x.split(':')[0])*60+Number(x.split(':')[1]);let first=-1;
  parts.forEach((s,i)=>{
   const m=s.match(/^(\d+:\d+(?:\.\d+)?)\s*[–—-]\s*(\d+:\d+(?:\.\d+)?)\s+(.+)/);
   if(!m)return;if(first<0)first=i;
   const seconds=+(sec(m[2])-sec(m[1])).toFixed(3);
   const find=field=>(s.split('\n').find(x=>x.startsWith(field+'　'))||'').slice(field.length+1);
   const [kind,need]=find('备料').split('　');if(seconds>0)shots.push({seconds,visual:m[3],voice:find('声音'),dialogue:find('台词'),source:kind,need,purpose:find('目的'),human:find('本人'),auto:find('剪法'),proof:find('核实'),hold:!!find('暂缓'),captures:find('录制')?captureTypes.filter(k=>find('录制').includes(k)):undefined})
  });
  if(!shots.length){one('#planStatus').textContent='未识别镜头。请粘贴含有 00:00 – 00:05 这类时间码的分镜表，镜与镜之间空一行。';return}
  const brief=parts.slice(0,Math.max(0,first-2)).join('\n\n')||source.value;
  source.value=brief;selectGoal(shots.reduce((n,c)=>n+c.seconds,0));
  show({title:parts[first-2]||'导入分镜',hook:parts[first-1]||'',brief,shots,review:parts.at(-1).replace(/^复核重点\s*/,'')})
 };
 board.addEventListener('close',()=>{board.classList.remove('mtResult');revising=null;searchSession=null;clean();drafts()});
 async function fromCuts(hash){
   if(!board.open)board.showModal();
   const status=one('#planStatus');status.textContent='正在读取已选片段…';
   try{
    if(!connected())throw Error('连接后自动恢复选镜。');
    let o;
    if(hash==='picks')o=JSON.parse(sessionStorage.getItem('ll.picks'));
    else{
     const rec=await send('jx-status',{id:hash.slice(4)});
     if(!rec.report?.startsWith('/stream/'))throw Error('尚未完成试剪');
     const r=await fetch(base+rec.report,{cache:'no-store',referrerPolicy:'no-referrer'});o=await r.json();o.id=o.parent
    }
    const scan=await send('jx-status',{id:o.id});
    const shots=o.clips.map((z,j)=>{
     const x=scan.candidates[z.key],a=+z.start,b=+z.end;
     const audio=scan.sources?.find(r=>r.id===x.id)?.audio||x;const speech=audio.speech.filter(y=>y.end>a&&y.start<b).map(y=>y.text).join(' ');
     return {seconds:o.mix?.parts[j]?.frames?+(o.mix.parts[j].frames/o.mix.fps).toFixed(3):+(b-a).toFixed(3),source:'镜寻',visual:x.labels.join(' · '),need:x.name+'　'+fmt(a)+' – '+fmt(b)+' 秒',in:0,
       keywords:x.labels[0]||x.name,voice:[...new Set(audio.events.filter(y=>y.end>a&&y.start<b).map(y=>y.label))].join('、')||'保留原声',dialogue:speech,filename:x.name,
       ref:{id:x.id,name:x.name,start:a,seconds:Math.max(1,+(b-a).toFixed(3))}}
    });
    role.value='0';source.value='依原片顺序回看现场声。画面标签与对白是机器识别候选，请听原声确认。';
    show({title:'外拍选镜 · '+shots[0].filename,shots,hook:source.value,review:'复听每个剪口，避免切断原话。',id:hash==='picks'?crypto.randomUUID():hash+'-'+Date.now()});
    const now=p;
    for(const [j,c] of shots.entries()){
      if(now!==p)return;status.textContent='正在恢复第 '+(j+1)+' 镜…';try{const l=c.layers[0];await restoreJX(c,l)}catch{continue}
      if(now===p&&board.open){if(item()===c)select(sel);else refresh()}
    }
    status.textContent=shots.every(playable)?'画面和原声已按选段载入。对白转写仅供定位。':'部分片段需重新关联。';
   }catch(e){status.textContent='请先连接本机，再从选镜任务进入。'+e.message;showFields();status.textContent='请配对本机，再从选镜任务进入。'+e.message}
 }
 function onConnected(){
  if(searchSession&&!one('#shotPlan').hidden){
   if(searchSession.expired){searchSession.expired=false;searchSession.results=new WeakMap()}
   if(!one('#mtWork').hidden)worklist();findShots()
  }
 }
 T.gc(read());return {drafts,show,generated,manual,fromCuts,onConnected}
};
