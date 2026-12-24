'use strict';
// Topic drafts have their own version and never address a dated publication pack.
const flowDrafts=new Map(),flowTabs=new Map();
const flowChannels={xhs:'小红书',wx:'公众号长文',wxpic:'公众号贴图'};
const flowId=()=>decodeURIComponent(location.hash.slice('#studio-draft-'.length));
const flowTopic=id=>D.library.find(p=>p.id===id);
const flowRecord=id=>Object.hasOwn(D.workbench||{},id)?D.workbench[id]:null;
const flowHref=id=>'#studio-draft-'+encodeURIComponent(id);
function flowButton(action,label,cls='button',value=''){
 return `<button type="button" class="${cls}" data-flow="${action}" data-id="${esc(value)}">${label}</button>`;
}
function flowEntry(id,primary=false){
 const text=flowDrafts.has(id)?'继续编辑':flowRecord(id)?'打开草稿':'送到图文工坊';
 return flowButton('open',text+icon('arrow',15),primary?'button primary':'button flowEntry',id);
}
function flowLinked(id){
 const p=D.packs.find(p=>p.sourceId===id);
 if(p&&location.hash==='#studio'&&p===current())return '';
 return p?btn('pack','查看稿件','plain flowLinked',p.date):'';
}
function flowShelfButton(studio=true){
 const count=astraRows().length;
 if(count)return flowButton('shelf','选题草稿 · '+count);
 return studio?flowButton('shelf','选题草稿'):'';
}
function flowShelf(){
 const items=astraRows();
 const rows=items.map(p=>`<div class="flowShelfRow"><div><strong>${esc(p.title)}</strong>
 <small>${p.source==='自主运营'?'自主运营':p.news?'热点选题':p.source==='微信 Claw'?'微信 Claw':'原稿库'}　${shortDate(flowRecord(p.id).updated)} 保存${p.id===D.settings.pick?'　下次优先':''}${flowDrafts.has(p.id)?'　有未保存的修改':''}</small></div>
 ${flowEntry(p.id)}</div>`).join('');
 modal('选题草稿',(rows||'<p>还没有选题草稿。在选题库找到微信消息或原稿，点「送到图文工坊」即可创建。</p>')+
 '<div class="endactions"><a class="button" data-flow="library" href="#library">从选题库选题</a></div>',true);
}
const pitchChannel=p=>(p.directionWhy||p.hotId)?({长文:'wx',贴图:'wxpic'}[p.topic]||'xhs'):'xhs';
function flowSourceLabel(p){
 if(p?.source!=='微信 Claw')return '';
 if(p.kind==='随手记'&&!p.url)return '本人备注原文';
 if(p.kind==='视频')return '字幕或本机口播转写及已有发布文案';
 return p.platform==='微信公众号'?'下载的原文':'下载的原文和本机识别的图中文字';
}
function flowInitial(p){
 // Even reviewed Claw content can contain private text. Its source stays in the reference pane.
 const text=p.news||p.source==='微信 Claw'?{title:'',body:''}:{title:p.title,body:p.body};
 const fields={xhs:{title:'',body:''},wx:{title:'',body:''},wxpic:{title:'',body:''}};
 fields[pitchChannel(p)]=text;
 return fields;
}
async function flowOpen(id){
 const p=flowTopic(id);
 if(!p)throw Error('选题已移动，请重新打开选题库');
 const start=location.hash;
 if((p.directionWhy||p.hotId)&&!flowTabs.has(id)&&!astraData(id).pack)flowTabs.set(id,pitchChannel(p));
 if(!flowRecord(id)){
  if(D.autoGenerate&&p.source==='微信 Claw'&&!confirm('将这条素材的标题和'+flowSourceLabel(p)+'交给 Codex CLI，按原主题生成三版预览，不会发布。继续吗？'))return;
  await send('workbench/deliver',{id,version:'',fields:flowInitial(p)});
  if(start!==location.hash)return;
  if(!flowRecord(id))throw Error('未找到新草稿，请刷新后重试');
 }
 hideModal();
 if(location.hash===flowHref(id))draw();
 else location.hash=flowHref(id);
}
function flowLength(tab,item){
 const limit=tab==='xhs'?20:32,n=[...item.title].length;
 return `标题 ${n} 字${n>limit?'，发布前需精简至 '+limit+' 字内':''}　${tab==='wxpic'?'说明':'正文'} ${[...item.body].length} 字`;
}
function flowForm(id){
 const current=flowTabs.get(id)||'xhs';
 const stored=flowRecord(id),edit=flowDrafts.get(id),item=(edit||stored).fields[current];
 const pic=current==='wxpic';
 const tabs=Object.entries(flowChannels).map(([k,label])=>`<button type="button" data-flow="channel" data-id="${k}" aria-pressed="${k===current}" class="${current===k?'active':''}">${logo(k==='xhs'?'xhs':'wx')}${label}</button>`).join('');
 return `<div class="seg flowTabs" role="group" aria-label="编辑平台">${tabs}</div>
 <label>标题<input id="flowTitle" name="flowTitle" data-flow-field="title" value="${esc(item.title)}" placeholder="填写${flowChannels[current]}标题"></label>
 <label>${pic?'贴图说明':'正文'}<textarea id="flowBody" name="flowBody" data-flow-field="body" rows="11" placeholder="${pic?'写下首图要点、图片顺序和贴图说明':'根据选题素材写下正文'}">${esc(item.body)}</textarea></label>
 <div class="row flowStatus"><small id="flowSaved" role="status">${edit?'有未保存的修改':'已保存于 '+shortDate(stored.updated)}</small>
 <small id="flowLength">${flowLength(current,item)}</small></div>
 <div class="actions flowSave">${flowButton('save','保存草稿','button primary',id)}${D.settings.pick===id?btn('choose','取消优先','button',id):flowButton('prioritize','保存并设为下次优先','button',id)}</div>
 <small>${D.settings.pick===id?'已设为下次优先，日更会读取最新保存的草稿。':'下次优先会将这条选题交给下一次日更。'}保存草稿不会发布，也不会改动已排版稿。</small>`;
}
function flowStudio(){
 const id=flowId(),p=flowTopic(id);
 const back='<a href="#library" class="plain" data-flow="library">'+icon('left',14)+'返回选题库</a>';
 if(!p||!flowRecord(id))return title('图文工坊','选题草稿暂不可用，可返回选题库核对。',back);
 const generated=astraData(id);
 if(!flowTabs.has(id)&&generated.records?.xhs?.state==='published')flowTabs.set(id,'wxpic');
 if(generated.pack&&!astraOriginal.has(id)&&!flowDrafts.has(id))return astraPreview(id,p,generated);
 const claw=p.source==='微信 Claw';
 const name=p.source==='自主运营'?'自主运营':p.news?'热点选题':claw?'微信 Claw · '+esc(p.kind):'原稿库 · '+esc(p.id);
 const reference=(claw&&p.body?'摘要 · ':'')+(p.body||'尚无可核实的摘要。可查看原选题，补齐素材后再撰写。');
 const extra=p.news?newsLink(p.news):claw?`<small>${esc('生成素材 · '+flowSourceLabel(p))}　${shortDate(p.received)}</small>`:
 p.cards.map((s,i)=>`<details><summary>第 ${i+1} 页脚本</summary><p class="prose">${esc(s)}</p></details>`).join('');
 const returnLink=claw?'<a href="#claw" class="plain" data-flow="claw">'+icon('left',14)+'返回微信 Claw</a>':back;
 return title('图文工坊',returnLink+'<span>／　选题草稿</span>',(claw?back:'')+flowShelfButton()+(D.packs.length?'<a class="button" href="#studio">查看已排版稿</a>':''))+
 astraBar(id)+`<div class="box flowStudio" data-topic="${esc(id)}">
 <section class="flowReference"><div class="row"><h2>选题素材</h2>${btn('script','查看原选题 '+icon('arrow',15),'plain',id)}</div>
 <small>${name}${flowLinked(id)}</small><h3>${esc(p.title)}</h3>
 <button type="button" class="plain flowReveal" data-flow="reveal" aria-expanded="false" aria-controls="flowMaterial">展开选题素材</button>
 <div id="flowMaterial"><p class="prose">${esc(reference)}</p>${extra}</div></section>
 <section class="flowForm">${flowForm(id)}</section></div>`;
}
document.addEventListener('input',e=>{
 const key=e.target.dataset.flowField;
 if(!key||!e.target.closest('.flowForm'))return;
 const id=flowId(),tab=flowTabs.get(id)||'xhs',record=flowRecord(id);
 const draft=flowDrafts.get(id)||{version:record.version,fields:structuredClone(record.fields)};
 draft.fields[tab][key]=e.target.value;
 if(JSON.stringify(draft.fields)===JSON.stringify(record.fields))flowDrafts.delete(id);
 else flowDrafts.set(id,draft);
 $('#flowSaved').textContent=flowDrafts.has(id)?'有未保存的修改':'已保存于 '+shortDate(record.updated);
 $('#flowLength').textContent=flowLength(tab,draft.fields[tab]);
});
addEventListener('beforeunload',e=>{
 if(flowDrafts.size){e.preventDefault();e.returnValue=true}
});
const flowPending=new Set();
function flowChooseLabel(id,label){
 return D.settings.pick===id?'取消优先':flowDrafts.has(id)?'保存并设为下次优先':label;
}
async function flowChoose(id){
 if(flowPending.has(id))return;
 if(D.settings.pick!==id&&flowDrafts.has(id))return flowSave(id,true);
 const pick=D.settings.pick===id?'':id;
 await send('settings',{pick},pick?'已列为下次优先选题':'已取消优先');
}
async function flowSave(id,priority){
 if(flowPending.has(id))return;
 flowPending.add(id);
 const form=flowId()===id?$('.flowForm'):null;
 if(form){form.inert=true;$('#flowSaved').textContent='正在保存…'}
 try{
  const draft=flowDrafts.get(id);
  if(draft){
   const payload={id,version:draft.version,fields:structuredClone(draft.fields)};
   await send('workbench',payload);
   if(flowDrafts.get(id)===draft&&JSON.stringify(payload.fields)===JSON.stringify(draft.fields))flowDrafts.delete(id);
   else draft.version=flowRecord(id)?.version;
   if(location.hash===flowHref(id)||route()==='library')draw();
   if(flowDrafts.has(id))throw Error('有新的输入尚未保存，请重新保存再设为优先');
  }
  if(priority&&D.settings.pick!==id)await send('settings',{pick:id},'已保存草稿并设为下次优先');
  else toast('草稿已保存到图文工坊');
 }finally{
  flowPending.delete(id);
  if(form?.isConnected){
   form.inert=false;
   $('#flowSaved').textContent=flowDrafts.has(id)?'有未保存的修改':'已保存于 '+shortDate(flowRecord(id).updated);
  }
 }
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-flow]');if(!b||b.disabled)return;
 const {flow,id}=b.dataset;
 if(flow==='library'||flow==='claw'){
  hideModal();
  const prev=flowId();
  if(location.hash.startsWith('#studio-draft-')){
   addEventListener('hashchange',()=>{
    if(location.hash!=='#'+flow)return;
    const button=$$('[data-flow="open"]').find(x=>x.dataset.id===prev)||$('#clawSource')||$('#clawQuery');
    button?.scrollIntoView({block:'center'});button?.focus({preventScroll:true});
   },{once:true});
  }
  return;
 }
 if(flow==='shelf')return flowShelf();
 if(flow==='reveal'){
  const open=b.getAttribute('aria-expanded')==='false';
  b.setAttribute('aria-expanded',String(open));b.textContent=open?'收起选题素材':'展开选题素材';
  return;
 }
 if(flow==='channel'){
  flowTabs.set(flowId(),id);
  rememberWorkspace();
  $('.flowForm').innerHTML=flowForm(flowId());
  $('.flowTabs .active').focus({preventScroll:true});
  return;
 }
 b.disabled=true;
 try{
  if(flow.startsWith('astra'))await astraAction(flow,id,b);
  if(flow==='open'){astraOriginal.delete(id);await flowOpen(id)}
  if(flow==='save'||flow==='prioritize')await flowSave(id,flow==='prioritize');
 }catch(error){
  if(dlg.open){
   let notice=dlg.querySelector('.flowError');
   if(!notice){notice=document.createElement('p');notice.className='error flowError';notice.setAttribute('role','alert');dlg.querySelector('.dialogbody').appendChild(notice)}
   notice.textContent=error.message;notice.scrollIntoView({block:'nearest'});
  }else toast(error.message);
 }finally{b.disabled=false}
});

const astraOriginal=new Set(),astraSlides=new Map();
const astraData=id=>D.generated?.[id]||{};
const astraReq=id=>({id,version:flowRecord(id).version,previous:astraData(id).version||''});
function astraRows(){
 return D.library.filter(p=>{
  const r=astraData(p.id).records||{};
  return flowRecord(p.id)&&!(r.wx?.state==='published'&&r.xhs?.state==='published');
 }).sort((a,b)=>flowRecord(b.id).updated.localeCompare(flowRecord(a.id).updated));
}
function astraReceipt(g,kind){
 return kind==='xhs'?g.records?.xhs:g.pictureAvailable?null:g.records?.wx;
}
function astraState(id){
 const g=astraData(id);
 if(g.busy)return esc(g.stage||'正在生成');
 if(g.error?.startsWith('待补齐原文'))return '待补齐原文';
 if(g.error)return '生成未完成';
 if(!g.pack)return '待生成';
 if(g.base!==flowRecord(id).version)return '底稿已更新';
 const tracked=k=>{const j=kimiJobs.get(kimiKey({draft:id,kind:k}))?.job;return j?.state==='blocked'?null:j};
 const saved=D.wxGallery?.[g.version]==='reuse';
 if(!saved&&!Object.keys(g.records||{}).length&&!tracked('xhs')&&!tracked('wxpic'))return '可预览';
 return ['xhs','wxpic'].map(k=>{
  const r=astraReceipt(g,k),job=tracked(k);
  if(job&&r?.state!=='published')return flowChannels[k]+ ' · '+kimiStage(job)[1];
  if(k==='wxpic'&&!r&&saved)return '公众号贴图已存草稿';
  return (r?.format==='news'?'公众号长文':flowChannels[k])+(!r?'待发布':r.state==='published'?'已发布':'待核实');
 }).join(' · ');
}
function astraPublishButton(id,kind,primary=false,actionLabel=''){
 const g=astraData(id),rec=astraReceipt(g,kind);
 const label=rec?.format==='news'?'公众号长文':flowChannels[kind];
 if(rec?.state==='published'&&safeURL(rec.url))return link(safeURL(rec.url),'查看'+label+'作品','button');
 if(rec?.format==='news')return '<a class="button" href="#publish">查看长文记录</a>';
 if(!g.pack?.[kind]||g.busy||g.base!==flowRecord(id).version||flowDrafts.has(id))return '';
 const text=rec?label+'发布状态':actionLabel||'Kimi 发布'+label;
 return flowButton(kind==='wxpic'?'astraPublishPic':'astraPublishXhs',text,primary&&!rec?'button primary':'button',id);
}
function astraList(){
 const rows=astraRows();
 return `<section class="box astraList"><div class="row"><h2>未发布草稿 <small>${rows.length} 份</small></h2><a class="plain" href="#library">从选题库添加 ${icon('arrow',14)}</a></div>
 ${rows.map(t=>{
 const g=astraData(t.id),p=g.pack,locked=Object.keys(g.records||{}).length;
 return `<article class="astraRow"><div>${p?`<img alt="" src="${image({...p,version:g.version},0)}">`:''}<div><strong>${esc(p?.xhs.title||flowRecord(t.id).fields.xhs.title||t.title)}</strong>
 <small>${esc(t.source==='自主运营'?'自主运营':t.news?t.source:t.source==='微信 Claw'?'微信 Claw':'原稿库')} · ${shortDate(g.updated||flowRecord(t.id).updated)} · <span data-astra-state="${esc(t.id)}">${astraState(t.id)}</span>${flowDrafts.has(t.id)?' · 修改未保存':''}</small></div></div>
 <div class="actions">${!p&&!g.busy?flowButton('astraGenerate',g.error?'重试生成':'生成图文','button primary',t.id):''}
 ${flowButton('open',p?'预览':g.busy?'查看进度':'打开','button',t.id)}
 ${astraPublishButton(t.id,'wxpic')}${astraPublishButton(t.id,'xhs')}
 ${locked?'':flowButton('astraEditRow','编辑','plain',t.id)+flowButton('astraDelete','删除','plain astraDanger',t.id)}</div></article>`}).join('')||'<small>送入选题后会在这里生成小红书、公众号长文和贴图。</small>'}</section>`;
}
function astraBar(id){
 const g=astraData(id),gen=g.pack&&!astraOriginal.has(id)&&!flowDrafts.has(id),locked=Object.keys(g.records||{}).length;
 const info=g.sourceReading;
 const summary=info&&gen&&g.base===flowRecord(id).version?`已读 ${info.characters} 字 · ${info.parts} 段　写给${info.audience}　${info.claim}`:'';
 return `<div class="box astraBar"><div class="row"><div><b>GPT-6.3-Astra</b>　<span class="badge" data-astra-state="${esc(id)}">${astraState(id)}</span>
 <small>${esc(g.error||(g.busy?'离开页面后仍会继续，完成后保存在当前草稿。':summary|| (gen?'核对标题、正文和图片后，单独发布当前平台。':'生成稿和底稿分别保存，生成后可编辑、预览。')))}</small></div>
 <div class="actions">${gen?flowButton('astraBase','查看底稿','button',id):g.pack?flowButton('astraView','查看生成稿','button',id):''}
 ${g.busy||locked?'':flowButton('astraGenerate',g.pack?'重新生成':'生成图文',gen?'button':'button primary',id)}
 ${locked?'':flowButton('astraDelete','删除草稿','plain astraDanger',id)}</div></div></div>`
}
function astraPack(id){
 const g=astraData(id);
 return {...g.pack,records:g.records||{},version:g.version,approved:g.checked?.[flowTabs.get(id)||'xhs']===g.version};
}
function astraPreview(id,t,g){
 const p=astraPack(id),k=flowTabs.get(id)||'xhs',item=p[k],long=k==='wx';
 const cards=long?['wx']:item.cards.map((_,i)=>i),index=Math.min(astraSlides.get(id+k)||0,cards.length-1);
 const src=image(p,cards[index],k),fresh=g.base===flowRecord(id).version&&!g.busy;
 return title('图文工坊','<a href="#studio" class="plain">全部未发布草稿</a>　／　'+esc(t.title),flowShelfButton())+astraBar(id)+
 `<div class="box work astraWork" data-topic="${esc(id)}"><div class="row studio-tabs"><div class="seg flowTabs">${Object.entries(flowChannels).map(([key,name])=>`<button data-flow="astraChannel" data-id="${key}" aria-pressed="${key===k}" class="${key===k?'active':''}">${name}</button>`).join('')}</div>
 <div class="actions">${fresh&&canEdit(p)?flowButton('astraEdit','编辑生成稿','button',id):''}
 ${long?'<small>仅保留长文预览，不发布</small>':fresh?astraPublishButton(id,k,true):'<small>请重新生成后再发布</small>'}</div></div>
 <div class="split"><div class="preview"><button data-flow="astraZoom" data-id="${esc(src)}"><img class="hero ${long?'widepic':''}" src="${src}" alt="第 ${index+1} 张"></button>
 ${long?'':`<div class="thumbs">${cards.map(i=>`<button data-flow="astraSlide" data-id="${i}" class="${i===index?'active':''}" aria-pressed="${i===index}"><img src="${image(p,i,k)}" alt="第 ${i+1} 张"></button>`).join('')}</div>`}
 <div class="actions pic-downloads"><a class="quiet" href="${src}" download>下载当前图片</a><a class="quiet" href="/bundle/${p.date}/${g.version}/${k==='xhs'?'xhs':long?'news':'newspic'}.zip" download>下载${flowChannels[k]}包</a></div></div>
 <div class="copy"><small>${flowChannels[k]} · ${long?'封面及正文':cards.length+' 张图'} · ${item.body.length} 字</small><h2>${esc(item.title)}</h2><article class="prose">${esc(item.body)}</article></div></div></div>`
}
async function astraAction(a,id,b){
 const uid=flowId(),tab=flowTabs.get(uid)||'xhs';
 if(a==='astraChannel'){flowTabs.set(uid,id);draw();return}
 if(a==='astraSlide'){astraSlides.set(uid+tab,Number(id));draw();return}
 if(a==='astraZoom'){modal('查看原图',`<img style="width:100%" src="${esc(id)}" alt="稿件原图">`,true);return}
 const g=astraData(id),data=astraReq(id);
 if(a==='astraDelete'){
  modal('删除工坊草稿',`<p>删除「${esc(flowTopic(id).title)}」的底稿和生成稿？选题库原件、每日排版稿和历史记录会保留。未保存的修改会丢失。</p><div class="actions">${btn('close','取消','button')}${flowButton('astraConfirmDelete','删除草稿','button primary',id)}</div>`);
  b=dlg.querySelector('[data-flow=astraConfirmDelete]');b.targetInfo=data;return
 }
 if(a==='astraConfirmDelete'){
  await send('workbench/delete',b.targetInfo,'草稿已删除，选题库原件已保留');
  flowDrafts.delete(id);flowTabs.delete(id);astraOriginal.delete(id);
  if(location.hash===flowHref(id))location.hash='studio';else draw();return
 }
 if(a==='astraBase'){astraOriginal.add(id);draw();return}
 if(a==='astraView'){
  if(flowDrafts.has(id))throw Error('请先保存底稿');
  astraOriginal.delete(id);draw();return
 }
 if(a==='astraEditRow'){
  if(g.pack&&g.base===data.version&&!g.busy&&!flowDrafts.has(id)){
   astraOriginal.delete(id);await flowOpen(id);
   if(!document.querySelector('.astraWork'))await new Promise(r=>{addEventListener('hashchange',r,{once:true});setTimeout(r,150)});
   if(location.hash===flowHref(id))edit(astraPack(id),flowTabs.get(id)||'xhs',data);
  }else{astraOriginal.add(id);await flowOpen(id)}
  return
 }
 if(a==='astraEdit'){edit(astraPack(id),tab,data);return}
 if(a==='astraGenerate'){
  if(!g.pack&&flowTopic(id)?.source==='微信 Claw'&&!confirm('将这条素材的标题、'+flowSourceLabel(flowTopic(id))+'和底稿交给 Codex CLI，按原主题生成图文？'))return;
  if(g.pack&&!confirm((flowSourceLabel(flowTopic(id))?'将'+flowSourceLabel(flowTopic(id))+'和底稿交给 Codex CLI。':'')+'按原主题重新生成三版图文？成功后会替换当前生成稿，底稿保留。'))return;
  if(flowDrafts.has(id))await flowSave(id,false);
  if(flowDrafts.has(id))throw Error('请先保存底稿');
  astraOriginal.delete(id);
  const from=location.hash;
  await send('workbench/generate',astraReq(id),'已交给 Codex CLI 生成');
  if(from===location.hash&&flowId()!==id)location.hash=flowHref(id);
  return
 }
 if(a==='astraPublishPic'||a==='astraPublishXhs'){
  if(!g.pack||g.busy||g.base!==data.version||flowDrafts.has(id))throw Error('请先保存并预览最新生成稿');
  await openKimi(a==='astraPublishPic'?'wxpic':'xhs',astraPack(id),id);
 }
}
function astraReceipts(){
 return (D.draftReceipts||[]).map(r=>`<article class="box statuses"><div class="row"><h3>${esc(r.title)}</h3><span class="badge">${recState(r)}</span></div>
 <p>${esc(r.account)} · ${esc(r.at)} · ${esc(r.detail)}</p>${flowRecord(r.draft)?flowEntry(r.draft):''}${safeURL(r.url)?link(safeURL(r.url),'核实作品'):''}</article>`).join('')
}
let astraChecking=false;
setInterval(async()=>{
 if(!D||astraChecking||document.hidden||dlg.open||route()!=='studio')return;
 const busy=Object.keys(D.generated||{}).filter(id=>astraData(id).busy);
 if(!busy.length)return;
 astraChecking=true;
 try{
  for(const id of busy){
   const r=await fetch('/api/workbench/status',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':D.token},body:JSON.stringify({id})});
   if(!r.ok)throw Error();
   const result=(await r.json()).result;
   if(result.busy&&result.stage){
    astraData(id).stage=result.stage;
    document.querySelectorAll('[data-astra-state]').forEach(el=>{if(el.dataset.astraState===id)el.textContent=result.stage});
   }
   if(!result.busy){
    if(!dlg.open&&route()==='studio'&&await load()&&!dlg.open&&route()==='studio'){
     if(flowDrafts.has(flowId())){const bar=$('.astraBar');if(bar)bar.outerHTML=astraBar(flowId())}
     else draw();
    }
    break;
   }
  }
 }catch{toast('暂时无法更新进度，请刷新工坊查看')}finally{astraChecking=false}
},3000);

