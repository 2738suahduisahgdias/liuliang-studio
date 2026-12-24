/* One brief, one submit. Navigation, examples, typing and attaching are inert. */
window.mountScenes=function({record,busy,design}){
 const form=$('#commission'),wish=$('#wish'),attach=$('#includeMedia'),input=$('#inputMedia'),recordBtn=$('#speakToCamera');
 const response=$('#response'),filesBar=$('#attached'),rules=$('#rulesNote'),inspect=$('#autoRule'),send=$('#sendWish');
 const plans=window.llPlaybooks, sampleBox=$('#trySaying');
 const examples={
  voice:['剪掉口播里的长停顿','剪掉口播里的长停顿，保留我的原声，结尾的停顿别动。'],
  travel:['把旅行素材剪成短片','把这几天拍的素材剪成旅行短片，保留沿途的鸟叫和笑声。'],
  script:['按文案找画面','按文案找画面，把需要我补录的部分列出来。\n\n'],
  review:['找出两版的差异','对比这两版成片，标出改动的位置，优先看开头和结尾。'],
  brand:['设计一条产品广告','给一款随行杯设计 20 秒品牌广告，清晨的自然光，开盖声落在第一拍。']
 };
 const messages={
  survey:'添加想分析的原片，我会先给剪辑思路，不会剪片。',
  voice:'还需要一条口播原片。你可以添加视频，或者直接在这里录。',
  travel:'把旅行原片加进来，我会从中挑画面和现场声。',
  review:'加一条成片就能检查。要看差异，可以一次加两版。',
  script:'把原稿粘在这里，或添加 TXT、Markdown 文稿。',brand:'写下产品和想传达的感觉。'
 };
 const setText=(el,str)=>{el.textContent=str;el.hidden=!str};
 let files=[],hint='',pending=false,reading=false;
 const anchors={creator:'voice',footage:'travel',director:'script',review:'review',brand:'brand'};
 const legacy=anchors[location.hash.slice(1)]||new URLSearchParams(location.search).get('start');
 // An old bookmark changes only the example shown in the empty brief.
 if(Object.hasOwn(examples,legacy))wish.placeholder='比如，'+examples[legacy][1].trim();
 const keyOf=()=>window.llIntent(wish.value,files.length,hint);
 function say(line='',kind=''){
  setText(response,line);response.dataset.kind=kind;
 }
 function link(label,fn,parent=response){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;parent.append(b);return b
 }
 function renderRules(key){
  const p=plans[key];
  inspect.querySelector('span').textContent=p?p.name:'自动匹配技能';
  rules.replaceChildren();
  const summary=document.createElement('strong');
  summary.textContent=p?p.skill:'AI 会按任务选择技能';
  rules.append(summary);
  const detail=document.createElement('p');
  detail.textContent=p?p.rule+' '+p.result:'说出想要的效果就行。工作室会根据你的描述和素材数量，选择剪口播、挑镜头、按文案配画、检查成片或做广告方案。';
  rules.append(detail);
  if(!p)link('查看技能分工',()=>$('#skillsBtn').click(),rules)
 }
 function refresh(){
  const key=keyOf(),p=plans[key],brief=wish.value.trim();
  renderRules(key);
  if(!pending)send.firstChild.textContent=key==='survey'?'只分析素材 ':'交给 AI ';
  recordBtn.hidden=key!=='voice'||files.length>0;
  filesBar.replaceChildren();filesBar.hidden=!files.length;
  files.forEach((f,i)=>{
   const chip=document.createElement('span'),name=document.createElement('span');
   name.textContent=f.name;chip.append(name);
   const pop=link('×',()=>{if(!pending){files.splice(i,1);refresh()}},chip);
   pop.setAttribute('aria-label','移除 '+f.name);filesBar.append(chip)
  });
  const showExamples=!brief&&!files.length;
  $('#entryNote').hidden=!showExamples;
  wish.style.height='auto';wish.style.height=Math.min(260,Math.max(94,wish.scrollHeight))+'px';
  if(pending||reading)return;
  say();
  if(p){
   const needs=['voice','travel','review','survey'].includes(key)&&!files.length;
   const preview=needs?messages[key]:key==='script'&&brief===examples.script[1].trim()?messages.script:p.result;
   say(brief||files.length?preview:'','matched');
  }
 }
 function set(key,insert=false){
  if(!Object.hasOwn(examples,key)||pending)return;
  hint=key;
  if(insert&&!wish.value.trim()){
   wish.value=examples[key][1];wish.focus();wish.setSelectionRange(wish.value.length,wish.value.length)
  }
  refresh()
 }
 for(const [key,[description]] of Object.entries(examples)){
  link(description,()=>set(key,true),sampleBox)
 }
 async function include(items){
  if(!items.length||pending||reading)return;
  const docs=items.filter(f=>/\.(md|txt)$/i.test(f.name));
  const videos=items.filter(f=>/^video\//.test(f.type)||/\.(mov|mp4|webm|m4v)$/i.test(f.name));
  if(docs.length+videos.length!==items.length||items.some(f=>!f.size)){say('可以添加视频、TXT 或 Markdown 文稿，请检查文件格式和大小。','error');return}
  if(docs.length>1||docs.some(f=>f.size>20000)){say('请一次放入一份不超过 1800 字的文稿。','error');return}
  if(docs.length){
   reading=true;
   try{
    const copy=(await docs[0].text()).trim(),draft=[wish.value.trim(),copy].filter(Boolean).join('\n\n');
    if(!copy||draft.length>1800){say('文稿和要求合计最多 1800 字，请保留本次要处理的段落。','error');return}
    wish.value=draft;hint='script'
   }catch{say('文稿读取失败，可以直接粘贴正文。','error');return}
   finally{reading=false}
  }
  for(const f of videos)if(!files.some(v=>v.name===f.name&&v.size===f.size&&v.lastModified===f.lastModified))files.push(f);
  refresh()
 }
 function lock(on){
  pending=on;
  for(const el of form.querySelectorAll('textarea,input,button:not(#autoRule)'))el.disabled=on;
  form.setAttribute('aria-busy',String(on));
  send.firstChild.textContent=on?'处理中 ':keyOf()==='survey'?'只分析素材 ':'交给 AI '
 }
 async function submit(){
  if(pending||reading)return;
  const key=keyOf(),brief=wish.value.trim();
  if(!key){wish.focus();say(brief?'你更想改已有的视频，还是根据这段话做新片？补一句目标就行。':'先告诉我想做什么视频，或者添加素材。','ask');return}
  const raw=['voice','travel','review','survey'].includes(key);
  if(raw&&!files.length){
   say(messages[key],'ask');
   link('添加素材',()=>input.click());return
  }
  if(key==='voice'&&files.length>1){say('口播净剪目前一次处理一条。请留下一条原片，其他素材不会被删除。','ask');return}
  if(key==='review'&&files.length>2){say('成片审查一次可看一条或对比两版，请保留要检查的视频。','ask');return}
  if(!raw&&files.length){
   say('当前方案根据文字生成，暂时不能读取这里附带的视频。','ask');
   link('仅按文字做方案',()=>run(key,brief,[]));return
  }
  if(!raw&&(!brief||key==='script'&&(brief===examples.script[1].trim()||/^(?:我)?(?:只有|有)?(?:一篇|一段|一份)?(?:稿子|文案|脚本)[。！!]?$/u.test(brief)))){
   wish.focus();say(messages[key],'ask');return
  }
  if(raw&&brief.length>480){say('视频的剪辑要求最多 480 字，长文稿可以用「按文案找画面」。','ask');return}
  await run(key,brief,files.slice())
 }
 async function run(key,brief,selected){
  if(pending||busy()){say('当前任务正在处理，请稍后再提交。');return}
  lock(true);pauseMedia();rules.hidden=true;inspect.setAttribute('aria-expanded','false');
  say('正在准备'+plans[key].name+'…','busy');
  try{
   const r=await window.llAssign({key,brief,files:selected,design,report:line=>say(line,'busy')});
   if(r?.open){
    say(r.label+'已就绪。','ready');link('查看'+r.label,r.open);
    if(!document.querySelector('dialog[open]'))r.open()
   }else say()
  }catch(e){
   say((e.message||'任务暂时没有完成。')+' 要求和素材仍在这里。','error');
   if(key==='script')link('按原文在本机配画',()=>design(5,brief,Math.min(300,Math.max(15,Math.ceil(brief.length/4))),null));
  }finally{lock(false)}
 }
 inspect.onclick=()=>{rules.hidden=!rules.hidden;inspect.setAttribute('aria-expanded',String(!rules.hidden))};
 attach.onclick=()=>input.click();recordBtn.onclick=()=>record();
 input.onchange=()=>{const added=[...input.files];input.value='';include(added)};
 wish.oninput=()=>{if(!wish.value.trim())hint='';refresh()};
 wish.onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.isComposing){e.preventDefault();form.requestSubmit()}};
 form.onsubmit=e=>{e.preventDefault();submit()};
 for(const action of ['dragover','dragleave','drop'])form.addEventListener(action,e=>{
  if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();
  form.classList.toggle('over',action==='dragover');if(action==='drop')include([...e.dataTransfer.files])
 });
 refresh();
 return {set,take:(key,items)=>{hint=key;include(Array.from(items))}}
};

