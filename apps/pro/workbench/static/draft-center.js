'use strict';
// Draft center reuses the existing records, AI configuration, executor and receipts.
const center={channel:'comment',commentId:null,cloneId:null,cloneReturn:null,taskId:null,cloneView:'saved',cloneSubmitting:false,q:'',status:'全部',page:1,selected:{comment:new Set(),dm:new Set()},image:0,zoom:false,baseline:'',recordAt:'',returnTo:null,busy:false,batchId:null,generation:null,generationError:null,bodyRevision:0,scopeIds:null,scopeLabel:''};
for(const action of ['clone','content-open','content-create','dm-draft'])featureActions.delete(action);
function centerChannel(){return center.channel==='dm'?'dm':'comment';}
function centerKey(c){return draftKey(c,centerChannel());}
function centerSaved(c){return state.workspace_drafts?.[centerKey(c)];}
function centerLegacy(c){const list=centerChannel()==='dm'?state.message_drafts:state.drafts;return [...(list||[])].reverse().find(d=>d.comment_id===c.id);}
function centerText(c){return centerSaved(c)?.body||centerLegacy(c)?.body||'';}
function centerStatus(c){const kind=centerChannel()==='dm'?'dm':'reply';return typeof channelLabel==='function'?channelLabel(c,kind):'未拟稿';}
const selectedDmSources=new Map();
const replyViewLabels={quote:'原话优先',work:'按作品聚合',board:'跟进看板'};
const replyViewPrefs={comment:'quote',dm:'board'};
for(const channel of Object.keys(replyViewPrefs)){
 try{
  const saved=localStorage.getItem('xhs.reply-view.'+channel);
  if(Object.hasOwn(replyViewLabels,saved))replyViewPrefs[channel]=saved;
 }catch{}
}
function centerRows(){
 const scope=center.scopeIds&&new Set(center.scopeIds);
 const rows=[...state.comments].reverse().filter(c=>(!scope||scope.has(c.id))&&
  [c.user,c.text,note(c.note_id)?.title].join(' ').includes(center.q)&&
  (center.status==='全部'||centerStatus(c)===center.status));
 if(centerChannel()!=='dm')return rows;
 const byUser=new Map();
 for(const c of rows){
  const key=c.user_id||c.id,prior=byUser.get(key);
  if(!prior||Date.parse(c.published_at)>Date.parse(prior.published_at))byUser.set(key,c);
 }
 return [...byUser.values()];
}
function replyViewRows(rows,selected,mode,unit){
 const cards=list=>list.map(c=>replyCard(c,selected,mode)).join('');
 if(mode==='quote')return '<div class="reply-grid">'+cards(rows)+'</div>';
 const works=mode==='work', groups=new Map();
 if(!works)for(const label of ['未拟稿','文案已保存','已发送'])groups.set(label,[]);
 for(const c of rows){
  const key=works?c.note_id:centerStatus(c);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(c);
 }
 const jumps=works?'':'<div class="reply-lane-jumps" role="group" aria-label="定位到本页跟进状态">'+Array.from(groups,([key,list],index)=>button(key+' '+list.length,'dc-lane','reply-lane-'+index)).join('')+'</div>';
 return jumps+'<div class="'+(works?'reply-groups':'reply-lanes')+'">'+Array.from(groups,([key,list],index)=>{
  const title=works?(note(key)?.title||'来源作品未记录'):key;
  return '<section class="reply-group"><header><h3'+(works?'':' id="reply-lane-'+index+'" tabindex="-1"')+'>'+esc(title)+'</h3><small>本页 '+list.length+' '+unit+'</small></header><div class="reply-group-cards">'+
   (list.length?cards(list):'<span class="tiny">本页暂无记录</span>')+'</div></section>';
 }).join('')+'</div>';
}
function centerBatch(){return (state.draft_batches||[]).find(b=>b.id===center.batchId&&b.channel===centerChannel())||[...(state.draft_batches||[])].reverse().find(b=>b.channel===centerChannel());}
function centerProgress(){
 const batch=centerBatch();
 if(!batch||batch.status==='cancelled')return '';
 const items=batch.items||[];
 const failed=items.filter(item=>item.status==='failed').length;
 const candidates=items.filter(item=>item.status==='candidate').length;
 const saved=items.filter(item=>item.status==='done').length;
 if(['done','partial','failed'].includes(batch.status)){
  const parts=[saved?'已生成 '+saved+' 条':'',candidates?candidates+' 条备选文案':'',failed?failed+' 条失败':''].filter(Boolean);
  const single=items.length===1&&!failed&&comment(items[0].comment_id);
  const open=single?button('查看文案','dc-person',single.id):items.length?button(failed?'查看结果':'查看文案','dc-batch-result',batch.id):'';
  return '<div class="draft-batch-result"><span>'+esc(parts.join(' · ')||'本次拟稿已结束')+'</span>'+open+'</div>';
 }
 const running=['queued','running'].includes(batch.status);
 return `<section class="draft-batch-progress" aria-label="批量拟稿进度"><div class="split"><strong>${batch.channel==='dm'?'私信':'评论'}拟稿 · ${batch.done}/${batch.total}</strong><span>${esc({queued:'排队中',running:'生成中',paused:'已暂停'}[batch.status]||batch.status)}</span></div><progress aria-label="拟稿进度" value="${batch.done}" max="${batch.total}"></progress>${running?button(batch.total>1?'停止本批拟稿':'停止生成','dc-batch-stop',batch.id):''}</section>`;
}
function showBatchResult(id){
 const batch=state.draft_batches.find(b=>b.id===id&&b.channel===centerChannel());
 if(!batch)return;
 const dialog=document.createElement('dialog');
 dialog.className='customer-batch-picker';dialog.setAttribute('aria-label','本次拟稿结果');
 dialog.innerHTML='<div class="split"><h3>本次拟稿结果</h3><button autofocus>关闭</button></div>'+batch.items.map(item=>{
  const c=comment(item.comment_id);
  const label={done:'文案已保存',candidate:'有备选文案',failed:'生成失败'}[item.status]||'未完成';
  return '<article class="batch-result-row"><div><strong>'+esc(c?.user||'原评论未找到')+'</strong><small>'+esc(label)+'</small></div>'+
   (item.status==='failed'?'<p>'+esc(item.error||item.reason||'未记录原因')+'</p>':'')+
   (c?button('打开文案','dc-person',c.id):'')+'</article>';
 }).join('');
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);dialog.showModal();
}
function centerDirty(){const form=$('#draft-center-form');return !!form&&EditorState.snapshot(form)!==center.baseline;}
function centerSnapshot(){const form=$('#draft-center-form');center.baseline=form?EditorState.snapshot(form):'';const c=comment(center.commentId);center.recordAt=c?centerSaved(c)?.at||'':'';}
async function centerLeave(){if(!centerDirty())return true;return EditorState.leave({save:()=>center.channel==='clone'?saveCenterClone():saveCenterReply(),focus:$('#draft-center-form textarea')});}
function centerGo(channel,id,{preserveList=false}={}){if(channel==='clone'&&id&&center.channel==='clone'&&!center.cloneId&&tab==='drafts')center.cloneReturn={id,scroll:window.scrollY};center.channel=channel;if(!preserveList){center.q='';center.status='全部';center.page=1;center.cloneView='saved';center.taskId=null;}center.zoom=false;if(channel==='clone'){center.cloneId=id||null;ui.contentId=id||null;ui.draftType='content';}else{center.commentId=id||null;replyScroll=preserveList?window.scrollY:0;ui.draftType=channel==='dm'?'messages':'replies'}tab='drafts';history.replaceState(null,'','#drafts/'+channel+(id?'/'+encodeURIComponent(id):''));render();if(channel==='clone'&&id)requestAnimationFrame(()=>{window.scrollTo(0,0);$('#dc-clone-detail-heading')?.focus({preventScroll:true});});}
function draftSeconds(ms){
 return ms<1000?(ms/1000).toLocaleString('zh-CN',{maximumFractionDigits:3})+' 秒':(ms/1000).toFixed(1)+' 秒';
}
function draftTiming(item){
 return [['queue_ms','排队'],['model_ms','模型调用'],['save_ms','保存']].filter(([k])=>Number.isFinite(item[k]))
  .map(([k,label])=>label+' '+draftSeconds(item[k])).join(' · ');
}
function centerGeneration(c){
 const channel=centerChannel(),key=centerKey(c);
 const attempts=[...(state.draft_batches||[])].reverse().filter(b=>b.channel===channel)
  .map(batch=>({batch,item:batch.items.find(i=>i.key===key)})).filter(x=>x.item);
 const active=attempts.find(({batch,item})=>['running','queued'].includes(batch.status)&&item.status==='queued');
 const request=center.generation;
 if(request?.channel===channel&&request.keys.has(key)&&!attempts.some(({batch})=>batch.id===request.batchId)){
  return {tone:'pending',button:request.batchId?'排队中…':'正在提交…',text:request.batchId?'已排队，等待生成文案。':'正在提交文案生成请求…',busy:true,attempts};
 }
 if(active){
  const running=!!active.item.started_ms||(legacyDraftService&&active.batch.status==='running'&&active.batch.items.find(i=>i.status==='queued')===active.item);
  const elapsed=running?Math.max(0,Math.floor((Date.now()-active.item.started_ms)/1000)):0;
  const ahead=active.item.ahead;
  const text=running?(active.item.started_ms?'正在生成 · 已用 '+elapsed+' 秒':'正在生成文案…'):Number.isInteger(ahead)?'排队中 · 前面还有 '+ahead+' 条':'排队中 · 正在核对队列位置';
  return {tone:'pending',button:running?'正在生成…':'排队中…',text,busy:true,batch:active.batch,attempts};
 }
 if(center.generationError?.key===key)return {tone:'error',text:center.generationError.message,attempts};
 const outcome=attempts[0],item=outcome?.item;
 if(item?.status==='cancelled')return {tone:'',text:'已停止生成，可以重新开始。',attempts};
 if(item?.status==='failed')return {tone:'error',text:'生成失败：'+(item.error||'请重试。')+' '+draftTiming(item),attempts};
 if(item?.status==='queued'&&outcome.batch.status==='paused')return {tone:'',text:'本条生成已暂停，可以重新生成。',attempts};
 if(item?.status==='candidate')return {tone:'success',text:'新文案已存为候选。 '+draftTiming(item),attempts};
 if(item?.status==='done')return {tone:'success',text:'文案已存为草稿。 '+draftTiming(item),attempts};
 return {attempts};
}

function centerAICandidates(c,progress,body){
 const saved=centerSaved(c)?.body;
 const unique=new Set();
 const picks=progress.attempts.map(x=>x.item).filter(item=>{
  if(!item.body||item.body===body||unique.has(item.body))return false;
  if(item.status!=='candidate'&&!(item.status==='done'&&item.body===saved))return false;
  unique.add(item.body);
  return true;
 }).slice(0,3);
 return picks.map(item=>`<section class="draft-candidate">
  <p>${item.status==='done'?'已生成并保存的草稿，可载入编辑区。':'新生成文案，可以采用后继续编辑。'}</p>
  <textarea readonly aria-label="AI生成文案">${esc(item.body)}</textarea>
  <button data-action="dc-adopt">${item.status==='done'?'载入生成文案':'采用候选文案'}</button>
 </section>`).join('');
}

function centerAIStatus(progress){
 return progress.text?`<p data-tone="${progress.tone||''}">${esc(progress.text)}</p>`:'';
}

function refreshCenterAI(c){
 const form=$('#draft-center-form'),ai=$('[data-action="dc-generate-one"]');
 if(!form||!ai)return;
 const progress=centerGeneration(c),live=$('#dc-ai-status'),candidates=$('#dc-candidates');
 const request=center.generation, outcome=progress.attempts[0];
 if(request?.autoFill?.form===form&&request.autoFill.key===centerKey(c)&&
    request.autoFill.revision===center.bodyRevision&&request.batchId===outcome?.batch.id&&
    outcome?.item.status==='done'&&!form.elements.body.value&&outcome.item.body===centerSaved(c)?.body){
  form.elements.body.value=outcome.item.body;
  const baseline=JSON.parse(center.baseline||'[]');
  const body=baseline.find(([name])=>name==='body');
  if(body){body[1]=outcome.item.body;center.baseline=JSON.stringify(baseline);}
  request.autoFill=null;
 }

 ai.disabled=!!progress.busy;
 ai.textContent=progress.button||'AI 生成本条';
 const stop=$('#dc-ai-stop');
 stop.hidden=!progress.batch;
 stop.dataset.id=progress.batch?.id||'';
 stop.textContent=progress.batch?.total>1?'停止本批拟稿':'停止生成';
 const statusHTML=centerAIStatus(progress);
 if(live.dataset.message!==progress.text){
  live.dataset.message=progress.text||'';
  live.innerHTML=statusHTML;
 }
 const candidateHTML=centerAICandidates(c,progress,form.elements.body.value);
 if(!candidates.contains(document.activeElement)&&candidates.cachedHTML!==candidateHTML){
  candidates.cachedHTML=candidateHTML;
  candidates.innerHTML=candidateHTML;
 }
}
function dmCommentHistory(c){
 if(centerChannel()!=='dm'||!c.user_id)return '';
 const related=state.comments.filter(row=>row.user_id===c.user_id).reverse();
 if(related.length<2)return '';
 return '<details class="dm-sources"><summary>同用户来源评论（'+related.length+'）</summary>'+related.map(row=>
  '<article><strong>'+esc(note(row.note_id)?.title||'来源作品未记录')+'</strong><p>'+esc(row.text||'图片评论')+'</p></article>').join('')+'</details>';
}
function centerReplyDetail(c){
 const d=centerSaved(c),old=centerLegacy(c),n=note(c.note_id),channel=centerChannel(),progress=centerGeneration(c);
 return `<section class="draft-center-detail"><div class="reply-dialog-head"><div><span class="tiny">${channel==='dm'?'编辑私信':'回应评论'}</span><h2 id="dc-dialog-title">${esc(c.user)}</h2></div><span id="dc-detail-status">${esc(centerStatus(c))}</span><button data-action="dc-reply-close" autofocus>关闭</button></div><section class="draft-source"><strong>${esc(n?.title||'来源作品未记录')}</strong><p class="lead-full-text">${esc(c.text||'图片评论')}</p>${commentImages(c)}${n?.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">打开原帖</a>`:''}</section><form id="draft-center-form" class="stack"><label>本次目的<select name="purpose">${opts(Object.keys(contactTemplates),d?.purpose||'首次回应')}</select></label><label>补充要求<input name="context" maxlength="2000" value="${esc(d?.context||'')}" placeholder="可选，例如简短一点，先了解需求"></label><label>${channel==='dm'?'私信正文':'评论回复正文'}<textarea name="body" maxlength="500" rows="4" placeholder="写下回复，或点击 AI 生成本条">${esc(d?.body||old?.body||'')}</textarea></label><p id="dc-edit-status" class="tiny" role="status">${d?'已保存文案；保存不代表发送。':old?'已载入历史草稿，原记录保留。':'尚未拟稿。'}</p></form><div class="row"><button data-action="dc-generate-one" data-id="${esc(c.id)}" ${progress.busy?'disabled':''}>${progress.button||'AI 生成本条'}</button><div id="dc-ai-status" class="draft-ai-status" role="status" aria-atomic="true">${centerAIStatus(progress)}</div><button id="dc-ai-stop" class="draft-ai-stop" data-action="dc-batch-stop" data-id="${esc(progress.batch?.id||'')}" ${progress.batch?'':'hidden'}>${progress.batch?.total>1?'停止本批拟稿':'停止生成'}</button><button data-action="dc-reply-save">保存文案</button><button data-action="dc-copy">复制</button><button class="primary" data-action="dc-review-send">${channel==='dm'?'核对私信…':'核对评论回复…'}</button></div><div id="dc-candidates">${centerAICandidates(c,progress,centerText(c))}</div><div id="dc-send-review"></div><section class="contact-section"><h3>沟通记录与回执</h3><div id="dc-live-delivery">${centerDelivery(c)}</div>${dmCommentHistory(c)}</section></section>`;
}
function centerDelivery(c){const kind=centerChannel()==='dm'?'dm':'reply';const all=state.comments.filter(x=>x.id===c.id||c.user_id&&x.user_id===c.user_id);const ids=new Set(all.map(x=>x.id));const tasks=state.jobs.filter(j=>j.kind===kind&&(kind==='dm'?j.target?.user_id===c.user_id:ids.has(j.value))).slice(-8).reverse();return `${tasks.map(j=>`<article class="draft-delivery"><div class="split"><strong>${esc(j.kind==='dm'?'私信':'评论回复')} · ${esc(j.status==='done'?'已发送':status[j.status]||j.status)}</strong>${button('任务与回执','view-job',j.id)}</div><p class="lead-full-text">${esc(j.body)}</p><p class="tiny">${esc(j.result||'等待执行器')}</p>${j.status==='uncertain'?'<p>结果待核实，请先检查原帖或会话；不会自动重发。</p>':''}</article>`).join('')||'<p class="tiny">此渠道还没有发送任务。确认入队后，状态与真实回执会在这里显示。</p>'}${contactTimeline(c).slice(0,6).map(r=>`<article class="draft-delivery"><small>${esc(readableTime(r.occurred_at||r.at))} · ${esc(r.type==='incoming'?'对方回应':r.type==='draft'?'保存文案，未发送':r.type==='followup'?'跟进安排':r.label||'历史沟通记录')}</small><p class="lead-full-text">${esc(r.body||r.next_step||'')}</p></article>`).join('')}`;}
function replyPickKey(c){return centerChannel()==='dm'?(c.user_id||c.id):c.id;}
function replyCard(c,selected,mode){
 const statusText=centerStatus(c), body=centerText(c);
 const pictures=c.image_urls||[];
 const preview=pictures.map(url=>c.image_screenshots?.[url]?.url||c.image_results?.[url]?.url).find(url=>url?.startsWith('/assets/'));
 const tone=['失败','待核实','需验证'].includes(statusText)?'attention':statusText==='未拟稿'?'empty':'active';
 return `<article class="reply-tile">
  <button class="reply-tile-open" data-action="dc-person" data-id="${esc(c.id)}" aria-haspopup="dialog" aria-label="${esc((center.channel==='dm'?'编辑私信':'回应评论')+' · '+c.user)}">
   <span class="reply-identity"><span class="reply-initial" aria-hidden="true">${esc(Array.from(c.user||"客")[0])}</span><strong class="reply-user">${esc(c.user)}</strong></span>
   <span class="reply-excerpt">${esc(c.text||'图片评论')}</span>
   ${pictures.length?`<span class="reply-attachment">${preview?`<img src="${esc(preview)}" alt="" loading="lazy">`: ''}${pictures.length} 张评论图片</span>`:''}
   ${body?`<span class="reply-preview"><small>已存文案</small>${esc(body)}</span>`:''}
   ${mode==='work'?'':`<span class="reply-source">来自 · ${esc(note(c.note_id)?.title||'来源未记录')}</span>`}
   <span class="reply-foot"><span class="reply-status" data-tone="${tone}">${esc(statusText)}</span><span>${center.channel==='dm'?'编辑私信':'回应评论'} <span aria-hidden="true">→</span></span></span>
  </button>
  <label class="reply-pick"><input type="checkbox" data-dc-select="${esc(replyPickKey(c))}" data-source-comment="${esc(c.id)}" aria-label="选择${esc(c.user)}" ${selected.has(replyPickKey(c))?'checked':''}></label>
 </article>`;
}
function centerReplies(){
 const rows=centerRows(),max=Math.max(1,Math.ceil(rows.length/50));
 center.page=Math.max(1,Math.min(max,center.page));
 const visible=rows.slice((center.page-1)*50,center.page*50), selected=center.selected[centerChannel()],dm=center.channel==='dm';
 const unit=dm?'位用户':'条评论',mode=replyViewPrefs[centerChannel()];
 const pager=`<div class="reply-pages" aria-label="草稿分页"><button data-action="dc-page" data-id="-1" ${center.page===1?'disabled':''}>上一页</button><span>${center.page} / ${max}</span><button data-action="dc-page" data-id="1" ${center.page===max?'disabled':''}>下一页</button></div>`;
 return `<section class="reply-workspace" data-count="${rows.length} ${unit}">
  ${center.scopeLabel?`<p class="tiny">${esc(center.scopeLabel)} · ${center.scopeIds.length} 条来源评论</p>`:''}
  <form id="dc-filter-form" class="reply-filters"><label>搜索<input name="q" value="${esc(center.q)}" placeholder="搜索昵称、原评论或作品"></label><label>回复进度<select name="status">${opts(['全部',...leadProgressLabels.filter(x=>x!=='全部')],center.status)}</select></label><button type="submit">筛选</button><button type="button" data-action="dc-show-all">全部来源</button></form>
  <div class="reply-view-tools" role="group" aria-label="查看方式">${Object.entries(replyViewLabels).map(([key,label])=>`<button type="button" data-action="dc-view" data-id="${key}" aria-pressed="${mode===key}">${label}</button>`).join('')}</div>
  ${dm&&mode==='work'?'<p class="tiny">每位用户按当前筛选中最近一条评论的来源作品归组。</p>':''}
  <div class="reply-toolbar"><div class="reply-select-tools"><label><input type="checkbox" id="dc-all" ${!visible.length?'disabled':''}>全选本页</label><span id="dc-selected-count" aria-live="polite">已选 ${selected.size} ${unit}</span><button data-action="dc-batch-generate" ${!selected.size?'disabled':''}>批量 AI 拟稿</button></div>${pager}</div>
  <div class="reply-bulk-fields" ${selected.size?'':'hidden'}><label>批量拟稿目的<select id="dc-bulk-purpose">${opts(Object.keys(contactTemplates),replyBulk[centerChannel()].purpose)}</select></label><label>补充要求<input id="dc-bulk-context" maxlength="2000" placeholder="可选" value="${esc(replyBulk[centerChannel()].context)}"></label></div>
  <div id="dc-batch-progress">${centerProgress()}</div>
  <div id="dc-results">${visible.length?replyViewRows(visible,selected,mode,unit)+(max>1?pager:''):'<p class="reply-empty">没有匹配的评论，可调整搜索词或回复进度。</p>'}</div>
 </section>`;
}

const replyBulk={comment:{purpose:'首次回应',context:''},dm:{purpose:'首次回应',context:''}};
let replyObserver=null,replyScroll=0;
function layoutReplyCards(){
 replyObserver?.disconnect();
 const board=$('.reply-workspace');
 if(board){
  $('#title').textContent=centerChannel()==='dm'?'私信回复':'评论回复';
  $('#page-subtitle').textContent=board.dataset.count+(centerChannel()==='dm'?' · 按用户汇总':' · 按原评论排列');
 }
 const grid=$('.reply-grid');
 if(!grid){if(board)rootCenterRefreshSelection();return;}
 const place=el=>{el.style.gridRowEnd='span '+Math.ceil((el.getBoundingClientRect().height+12)/4);};
 grid.classList.add('packed');
 for(const el of grid.children)place(el);
 replyObserver=new ResizeObserver(entries=>{for(const {target} of entries)place(target);});
 for(const el of grid.children)replyObserver.observe(el);
 rootCenterRefreshSelection();
}

let customerReplyOrigin=null;
function customerReplyOpen(){return tab==='leads'&&!!customerReplyOrigin;}
function openCustomerReply(button,channel,id){
 customerReplyOrigin={button,id,channel,scroll:window.scrollY,previousChannel:center.channel,previousComment:center.commentId};
 center.channel=channel;center.commentId=id;
 syncReplyDialog();
 refreshDraftCenter();
}
function syncReplyDialog(){
 let dialog=$('#dc-reply-dialog');
 const c=(tab==='drafts'||customerReplyOpen())&&center.channel!=='clone'&&comment(center.commentId);
 if(dialog&&(!c||dialog.dataset.id!==c.id||dialog.dataset.channel!==center.channel)){
  dialog.close();dialog.remove();dialog=null;
 }
 if(!c)return;
 if(dialog){
  $('#dc-detail-status').textContent=centerStatus(c);
  if(!$('#dc-live-delivery').contains(document.activeElement))$('#dc-live-delivery').innerHTML=centerDelivery(c);
  refreshCenterAI(c);return;
 }
 dialog=document.createElement('dialog');
 dialog.id='dc-reply-dialog';dialog.dataset.id=c.id;dialog.dataset.channel=center.channel;
 dialog.setAttribute('aria-labelledby','dc-dialog-title');
 dialog.innerHTML=centerReplyDetail(c);document.body.append(dialog);
 dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.querySelector('[data-action="dc-reply-close"]').click();});
 dialog.showModal();centerSnapshot();
}
function closeReplyCard(){
 if(customerReplyOpen()){
  const origin=customerReplyOrigin;
  customerReplyOrigin=null;center.channel=origin.previousChannel;center.commentId=origin.previousComment;
  syncReplyDialog();
  const oldList=$('#lead-table .lead-list');
  if(oldList){
   const template=document.createElement('template');template.innerHTML=leadTable();
   const fresh=template.content.querySelector('.lead-list');
   if(fresh)oldList.replaceWith(fresh);
  }
  requestAnimationFrame(()=>{
   const target=origin.button.isConnected?origin.button:[...document.querySelectorAll('#lead-table button[data-id]')].find(el=>el.dataset.action===origin.button.dataset.action&&el.dataset.id===origin.id);
   window.scrollTo(0,origin.scroll);target?.focus({preventScroll:true});
   if(!target)notice('已返回原筛选范围，这条评论的进度已变化，不再匹配当前条件。');
  });
  return;
 }
 const id=center.commentId;
 center.commentId=null;
 history.replaceState(history.state,'','#drafts/'+centerChannel());
 render();
 const origin=[...document.querySelectorAll('.reply-tile-open')].find(b=>b.dataset.id===id)||$('#dc-filter-form input');
 origin?.focus({preventScroll:true});window.scrollTo(0,replyScroll);
}
const cloneViews = {saved:'已保存',active:'进行中',attention:'需处理',history:'历史记录'};
const cloneStatus = {queued:'排队中',running:'正在克隆',done:'已保存',cancelled:'已结束',failed:'克隆失败',paused:'已暂停',verification:'等待验证'};
const cloneActive = t=>['queued','running'].includes(t.status);
const cloneTaskKey = t=>t.note_id || t.id;

function centerCloneRows(){
 const history = [...(state.clone_tasks||[])].reverse();
 const active = history.filter(cloneActive);
 const latest = new Map();
 const video = new Map();
 for(const task of history){
  const key=cloneTaskKey(task);
  if(!latest.has(key))latest.set(key,task);
  if(task.status==='done'&&task.video_file&&task.original_path&&!video.has(key))video.set(key,task);
 }
 const activeNotes = new Set(active.map(cloneTaskKey));
 const attention = [...latest.values()].filter(t=>['failed','paused','verification'].includes(t.status)&&!activeNotes.has(cloneTaskKey(t)));
 const saved = [
  ...(state.contents||[]).filter(d=>d.media!=='video').map(d=>({document:d,at:d.updated_at||d.at})),
  ...[...video.values()].map(t=>({task:t,at:t.completed_at||t.at})),
 ].reverse().sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
 return {saved,active:active.map(task=>({task})),attention:attention.map(task=>({task})),history:history.map(task=>({task}))};
}

function centerCloneRow({document:d,task:t},view){
 if(d){
  const a=asset(d.asset_ids?.[0]),author=note(d.source_note)?.author;
  return `<article class="flow-card clone-library-row">
   ${a?`<img class="clone-library-thumbnail" src="${esc(a.url)}" alt="" loading="lazy">`:'<span class="clone-library-thumbnail">图文</span>'}
   <div><strong>${esc(d.title||'未命名图文')}</strong>
    <p class="tiny">${author?esc(author)+' · ':''}图文 · ${d.asset_ids?.length||0} 张图片 · ${esc(readableTime(d.updated_at||d.at))}</p></div>
   ${button('打开标题和文案','content-open',d.id)}
  </article>`;
 }
 const n=note(t.note_id),isVideo=t.media==='video',kind=isVideo?'视频':'图文';
 const time=t.completed_at||t.stopped_at||t.at;
 let action='', detail='';
 if(t.status==='done'){
  if(isVideo&&t.video_file&&t.original_path)action=button('打开标题和文案','dc-video-copy',t.id)+button('打开所在文件夹','dc-open-folder',t.id);
  else if(t.content_id&&content(t.content_id))action=button('打开文档','content-open',t.content_id);
 }else if(view==='attention'){
  if(isVideo&&t.needs_video_share){
   detail=`<label class="clone-share-field">作品分享链接
    <input data-video-share required autocomplete="off" placeholder="在原帖点「分享 → 复制链接」"></label>`;
  }
  action=button(isVideo?'重新下载视频':'重试克隆','dc-clone-retry',t.id)+button('结束处理','dc-clone-stop',t.id);
 }else if(view==='active'){
  action=button('停止克隆','dc-clone-stop',t.id);
  const progress=t.total>0?`<progress aria-label="${kind}保存进度" value="${Number(t.done)||0}" max="${Number(t.total)}"></progress>`:'';
  detail=`<p class="tiny">${esc(t.stage||'等待处理')}${t.total>0?` · ${Number(t.done)||0}/${Number(t.total)}`:''}</p>${progress}`;
 }
 const error=t.error&&!cloneActive(t)&&t.status!=='done'?`<p class="clone-row-error">${esc(t.error)}</p>`:'';
 return `<article class="flow-card clone-library-row" data-clone-task="${esc(t.id)}">
   <span class="clone-library-thumbnail">${kind}</span>
   <div><strong>${esc(t.title||n?.title||'未命名作品')}</strong>
    <p class="tiny">${kind} · ${esc(cloneStatus[t.status]||status[t.status]||t.status)} · ${esc(readableTime(time))}</p>
    ${error}${detail}
   </div>${action?`<div class="row clone-library-actions">${action}</div>`:''}
  </article>`;
}

function centerClonePanel(){
 const groups=centerCloneRows(), tracked=(state.clone_tasks||[]).find(t=>t.id===center.taskId);
 if(tracked){
  center.cloneView=cloneActive(tracked)?'active':tracked.status==='done'?'saved':tracked.status==='cancelled'?'history':'attention';
  if(!cloneActive(tracked))center.taskId=null;
 }
 const view=center.cloneView,query=center.q.toLowerCase(),pageSize=12;
 const rows=groups[view].filter(({document:d,task:t})=>{
  const n=note(d?.source_note||t?.note_id);
  return [d?.title||t?.title||n?.title,n?.author].some(value=>String(value||'').toLowerCase().includes(query));
 });
 const pages=Math.max(1,Math.ceil(rows.length/pageSize));
 center.page=Math.min(center.page,pages);
 const visible=rows.slice((center.page-1)*pageSize,center.page*pageSize);
 const empty={saved:'从作品点「一键克隆」，成功保存后会出现在这里。',active:center.cloneSubmitting?'正在创建克隆任务…':'目前没有正在克隆的作品。',attention:'目前没有需要处理的任务。',history:'目前没有克隆记录。'};
 return `<div class="split clone-library-header"><h3 tabindex="-1">克隆文档</h3>
   <div class="row">${center.returnTo?button('返回作品','dc-return-works'):''}${button('新建图文','content-create')}</div></div>
  <div class="row clone-library-filters" role="group" aria-label="克隆状态">
   ${Object.entries(cloneViews).map(([key,label])=>`<button data-action="dc-clone-view" data-id="${key}" aria-pressed="${key===view}">${label} ${groups[key].length}</button>`).join('')}
  </div>
  <form id="dc-filter-form" class="row clone-library-search">
   <label>搜索标题或来源作者<input name="q" value="${esc(center.q)}"></label><button type="submit">查找</button>
  </form>
  <div class="card-flow clone-library-list" aria-label="${cloneViews[view]}">
   ${visible.map(row=>centerCloneRow(row,view)).join('')||`<p class="clone-library-empty">${query?'没有匹配的作品。':empty[view]}</p>`}</div>
  ${pages>1?`<div class="row clone-library-pagination" aria-label="克隆分页">
   <button data-action="dc-clone-page" data-id="-1" ${center.page===1?'disabled':''}>上一页</button>
   <span>第 ${center.page} / ${pages} 页 · ${rows.length} 条</span>
   <button data-action="dc-clone-page" data-id="1" ${center.page===pages?'disabled':''}>下一页</button>
  </div>`:''}`;
}
function centerCloneList(){
 return `<section id="dc-clone-library" class="clone-library">${centerClonePanel()}</section>`;
}

function refreshCloneLibrary(panel,focused){
 panel.innerHTML=centerClonePanel();
 if(!panel.contains(focused)&&focused?.dataset.action){
  const buttons=[...panel.querySelectorAll('[data-action]:not(:disabled)')];
  const match=buttons.find(b=>b.dataset.action===focused.dataset.action&&b.dataset.id===focused.dataset.id);
  (match||panel.querySelector('[aria-pressed="true"]'))?.focus({preventScroll:true});
 }
}
function centerImageVersions(d){const aid=d.asset_ids[center.image];return (state.clone_image_tasks||[]).filter(t=>t.content_id===d.id&&t.asset_id===aid).map(t=>{const a=asset(t.result_asset_id);return `<article class="center-image-version"><strong>V${t.version} · ${esc({queued:'等待生成',running:'生成中',done:'已保存',failed:'生成失败'}[t.status])}</strong>${t.error?`<p>${esc(t.error)}</p>`:''}${a?`<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(a.url)}" alt="生成版本V${t.version}"></a>${button('采用此版本','dc-image-adopt',t.id)}`:''}${t.status==='failed'?button('重试生成','clone-image-retry',t.id):''}</article>`}).join('')||'<p class="tiny">当前图片暂无生成版本。原始下载文件始终保留。</p>';}
cloneVersions=centerImageVersions;
const cloneCopies=new Map();
function cloneCopyState(id){
 if(!cloneCopies.has(id))cloneCopies.set(id,{engine:'configured',instruction:'',pending:false});
 return cloneCopies.get(id);
}
function refreshCloneCopy(id){
 const panel=document.getElementById('clone-copy-panel');
 if(panel?.dataset.doc===id)panel.innerHTML=cloneCopyPanel(id);
}
function cloneCopyPanel(id){
 const copy=cloneCopyState(id), original=copy.original;
 if(!original&&!copy.loading&&!copy.sourceError){
  copy.loading=true;
  api('clone-text-source',{id}).then(r=>copy.original=r.original)
   .catch(e=>copy.sourceError=e.message).finally(()=>{copy.loading=false;refreshCloneCopy(id);});
 }
 const options=[['configured','账号页配置的模型'],['codex','Codex CLI'],['kimi','Kimi CLI'],['codebuddy','腾讯 CodeBuddy CLI'],['doubao','豆包 CLI']];
 const result=copy.result;
 return `<h4>AI 改写标题和正文</h4><details class="clone-reference"><summary>对照原帖</summary>
 <strong>原标题</strong><div>${esc(original?.title||(original?'未记录原标题':'读取原文中…'))}</div>
 <strong>原帖正文</strong><div class="clone-copy-text">${esc(original?.body||(original?'本地没有记录原帖正文':'读取原文中…'))}</div>
 </details>
 ${copy.sourceError?`<p role="alert">${esc(copy.sourceError)}</p>${button('重新读取原文','dc-copy-source',id)}`:''}
 ${content(id)?.status==='draft'?`<label>生成模型<select data-copy-engine ${copy.pending?'disabled':''}>${options.map(([v,t])=>`<option value="${v}" ${v===copy.engine?'selected':''}>${t}</option>`).join('')}</select></label>
 <label>改写要求（选填）<textarea data-copy-instruction maxlength="1000" rows="2" placeholder="例如：写给第一次参加活动的人" ${copy.pending?'disabled':''}>${esc(copy.instruction)}</textarea></label>
 <div><button type="button" data-action="dc-copy-generate" data-id="${esc(id)}" ${copy.pending||!(original?.title||original?.body)?'disabled':''}>${copy.pending?'正在生成标题和文案…':'AI 生成标题和文案'}</button></div>
 <p role="status" class="tiny">${esc(copy.status||'')}</p>
 ${result?`<div class="draft-candidate"><strong>${esc(result.title)}</strong><p class="clone-copy-text">${esc(result.body)}</p>${button('采用标题','dc-copy-title',id)} ${button('采用正文','dc-copy-body',id)}</div>`:''}`:''}`;
}
async function generateCloneCopy(id){
 const copy=cloneCopyState(id);
 if(copy.pending)return;
 copy.pending=true;copy.status='正在请求模型，完成后会在这里显示候选稿。';refreshCloneCopy(id);
 try{
  copy.result=await api('clone-text-preview',{id,engine:copy.engine,instruction:copy.instruction});
  copy.status='候选稿已生成，采用后可继续编辑。';
 }catch(e){copy.status='生成失败：'+e.message;}
 finally{copy.pending=false;refreshCloneCopy(id);}
}
document.addEventListener('input',e=>{
 const id=e.target.closest('#clone-copy-panel')?.dataset.doc;
 if(!id)return;
 const copy=cloneCopyState(id);
 if(e.target.matches('[data-copy-engine]'))copy.engine=e.target.value;
 if(e.target.matches('[data-copy-instruction]'))copy.instruction=e.target.value;
});
function creatorVersionHint(){
 const version=state.executor?.version;
 return version && version.localeCompare('0.5.13',undefined,{numeric:true})<0
  ? '当前执行器为 '+version+'。自动填稿需要 0.5.13 或更高版本，请在 Chrome 扩展管理页重新加载「刘量获客雷达执行器」。'
  : '';
}
function centerCloneEditor(d){
 const editable=d.status==='draft',video=d.media==='video';
 center.image=Math.max(0,Math.min(center.image,d.asset_ids.length-1));
 const a=asset(d.asset_ids[center.image]),n=note(d.source_note);
 if(center.zoom)return `<section class="stack">${button('返回图文编辑','dc-image-close')}<img class="center-zoom" src="${esc(a?.url||'')}" alt="原图预览"></section>`;
 const job=latestCreatorJob(d);
 return `<div class="clone-full-page clone-studio">
 <div class="clone-studio-head"><div class="split">${button('返回克隆列表','dc-clone-back')}<span id="dc-save-label">已保存 · v${d.revision}</span></div>
 <h3 id="dc-clone-detail-heading" tabindex="-1">${esc(d.title||'未命名图文')}</h3>
 <div class="row clone-source-links">${n?.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">查看原帖</a>`:''}
 ${d.original_path?button('打开原始文件夹','dc-open-folder',d.clone_task_id):d.source_note?button('保存完整原始图文','clone',d.source_note):''}</div></div>
 <form id="draft-center-form"><div class="${video?'clone-text-only':'center-clone-columns'}">
 <section class="clone-pane" ${video?'hidden':''}><div class="split"><h4>图片</h4><span>第 ${a?center.image+1:0} / ${d.asset_ids.length} 张</span></div>
 ${a?`<div class="center-image-preview"><img src="${esc(a.url)}" alt="第 ${center.image+1} 张图片">${button('放大查看','dc-image-zoom')}</div>`:'<p>暂无图片</p>'}
 <div class="center-thumbnails">${d.asset_ids.map((aid,i)=>`<button type="button" data-action="dc-image-select" data-id="${i}" aria-label="选择图片${i+1}" aria-pressed="${center.image===i}"><img src="${esc(asset(aid)?.url||'')}" alt="">${i+1}</button>`).join('')}</div>${editable?`<div class="row"><button type="button" data-action="dc-image-up" ${center.image<1?'disabled':''}>前移</button><button type="button" data-action="dc-image-down" ${center.image>=d.asset_ids.length-1?'disabled':''}>后移</button><button type="button" data-action="dc-image-remove" ${d.asset_ids.length<2?'disabled':''}>移除副本</button></div>`:''}
 <div class="clone-tools"><h4>AI 改这张图</h4>
 <label>图片处理要求<textarea id="batch-image-prompt" name="image_prompt" rows="2" maxlength="3960">${esc(d.image_prompt??'保留主体、构图和原图比例，调整背景细节。')}</textarea></label>
 <button type="button" data-action="dc-image-generate" ${!editable||!a?'disabled':''}>生成当前图片</button>
 <div id="clone-versions" data-content="${esc(d.id)}">${centerImageVersions(d)}</div></div></section>
 <section class="clone-pane"><h4>标题与正文</h4><label>标题<input id="content-title" name="title" maxlength="${d.source_note?200:20}" value="${esc(d.title)}" ${editable?'':'disabled'}></label><label>正文<textarea id="content-body" name="body" maxlength="${d.source_note?20000:1000}" rows="7" ${editable?'':'disabled'}>${esc(d.body)}</textarea></label><label>话题标签<input id="content-tags" name="tags" value="${esc(d.tags.join(','))}" ${editable?'':'disabled'}></label><input type="hidden" id="content-visibility" value="${esc(d.visibility)}">
 ${d.source_note?`<section class="clone-tools" id="clone-copy-panel" data-doc="${esc(d.id)}">${cloneCopyPanel(d.id)}</section>`:''}</section></div>
 <p role="status" id="dc-edit-status" class="tiny"></p></form>
 <div class="center-savebar clone-actions" role="group" aria-label="编辑稿操作"><span id="creator-progress" role="status">${esc(job?.creator_page_closed?'创作页已关闭，草稿仍在。可以重新打开并填入当前版本。':job?.result||(video?'视频文案保存在本地':creatorVersionHint()||'标题、正文和图片将填入小红书创作页，最后由你发布。'))}</span>
 <div class="row">${editable?button('保存修改','dc-clone-save',d.id):''}
 ${editable&&!video?`<a href="/help#upgrade" target="_blank" rel="noopener" id="creator-upgrade" ${creatorVersionHint()?'':'hidden'}>插件更新说明</a>${button(job?.creator_page_closed?'重新打开创作页':job?.status==='done'?'回到小红书发布页':'填入小红书创作页','dc-prepare',d.id,'primary')}`:''}</div></div></div>`;
}
function latestCreatorJob(d){
 return (state.jobs||[]).findLast(j=>j.kind==='prepare-creator'&&j.value===d.id&&j.account?.id===state.account?.id&&j.payload?.revision===d.revision);
}
function focusPrepared(jobId){
 return new Promise((resolve,reject)=>{
  function finish(error,value){clearTimeout(timer);window.removeEventListener('message',receive);if(error)reject(Error(error));else resolve(value);}
  function receive(e){if(e.source===window&&e.origin===location.origin&&e.data?.type==='xhs-prepared-focus-result'&&e.data.jobId===jobId)finish(e.data.error,e.data);}
  const timer=setTimeout(()=>finish('请在已安装执行器的 Chrome 中打开工作台，或直接切回小红书创作页'),2500);
  window.addEventListener('message',receive);window.postMessage({type:'xhs-focus-prepared',jobId},location.origin);
 });
}
async function prepareCenterClone(id,trigger){
 const status=$('#creator-progress');
 if(!status)return;
 trigger.disabled=true;
 status.textContent='正在检查草稿和执行器…';
 try{
  if(centerDirty()&&!await saveCenterClone())throw Error('编辑内容已变化，请保存修改后重试');
  const payload={id,revision:content(id).revision};
  let r=await api('prepare-creator',payload);
  if(r.status==='done'){
   const tab=await focusPrepared(r.job_id);
   if(!tab.closed){status.textContent='已切回小红书创作页，请核对后手动发布。';return;}
   r=await api('prepare-creator',{...payload,closed_job:r.job_id});
  }
  window.postMessage({type:'xhs-search-wake'},location.origin);
  status.textContent=r.reopened?'正在重新打开创作页，将重新核对账号并填入草稿。':({verification:'请在创作后台完成验证后恢复任务',paused:(r.result||'任务已暂停')+'。可在任务记录中恢复。',running:'正在填写小红书创作页'})[r.status]||'已排队，等待执行器打开创作页';
 }catch(error){
  status.textContent='暂时无法打开创作页。'+error.message;
 }finally{trigger.disabled=false;}
}
drafts=function(){leadProgressIndex=buildLeadProgress();return center.channel==='clone'?(center.cloneId&&content(center.cloneId)?centerCloneEditor(content(center.cloneId)):centerCloneList()):centerReplies();};
async function saveCenterReply(){const c=comment(center.commentId),form=$('#draft-center-form');if(!c||!form)return false;const before=EditorState.snapshot(form),p={comment_id:c.id,mode:'lead',channel:centerChannel(),purpose:form.elements.purpose.value,context:form.elements.context.value,body:form.elements.body.value};const r=await api('workspace-draft',p);(state.workspace_drafts??={})[r.key]=r.draft;if(EditorState.snapshot(form)!==before)return false;center.baseline=before;center.recordAt=r.draft.at;$('#dc-edit-status').textContent='文案已保存，未发送。';return true;}
async function saveCenterClone(){const d=content(center.cloneId),form=$('#draft-center-form');if(!d||!form)return false;const before=EditorState.snapshot(form);const p={id:d.id,revision:d.revision,title:$('#content-title').value,body:$('#content-body').value,tags:$('#content-tags').value.split(/[,，]/).map(x=>x.trim().replace(/^#/, '')).filter(Boolean),asset_ids:d.asset_ids,visibility:d.visibility,image_prompt:$('#batch-image-prompt').value};ui.imagePrompt=p.image_prompt;await api('content-save',p);Object.assign(d,p,{revision:d.revision+1});center.baseline=before;if($('#dc-save-label'))$('#dc-save-label').textContent='已保存 · v'+d.revision;$('#dc-edit-status').textContent='修改已保存，原始文件未变化。';return EditorState.snapshot(form)===before;}
saveContent=async function(){if(tab==='drafts'&&center.channel==='clone'&&center.cloneId){await saveCenterClone();return content(center.cloneId)}const p=editData();await api('content-save',p);return content(p.id);};
openWorkspaceDraft=function(c,channel,button){
 if(tab==='leads'&&button){openCustomerReply(button,channel,c.id);return;}
 center.scopeIds=null;center.scopeLabel='';centerGo(channel==='dm'?'dm':'comment',c.id);
};
function centerReview(){const c=comment(center.commentId),form=$('#draft-center-form'),body=form.elements.body.value.trim();if(!body||body.length>500)throw Error('请填写1至500字正文');if(!state.account.id)throw Error('请先在账号页同步并核对当前小红书账号');const locked={comment_id:c.id,channel:centerChannel(),account_id:state.account.id,user_id:c.user_id,source_id:c.source_id,original_text:c.text,body};const area=$('#dc-send-review');area.dataset.snapshot=JSON.stringify(locked);area.innerHTML=`<section class="send-review"><h3>核对后确认发送这一条</h3><p>账号：${esc(state.account.name)} · ${esc(state.account.id)}</p><p>对象：${esc(c.user)} · ${esc(c.user_id||'缺少用户ID')}</p><p>渠道：${centerChannel()==='dm'?'私信':'公开评论回复'}</p><p>来源：${esc(note(c.note_id)?.title||'未记录')}</p><blockquote>${esc(c.text)}</blockquote><p class="lead-full-text">${esc(body)}</p><div class="row">${button('返回修改','dc-review-cancel')}${button('确认发送','dc-confirm-send','','primary')}</div><p class="tiny">确认后进入发送队列。工作台会核对账号、对象和重复记录，收到平台回执后显示发送结果。</p></section>`;}
async function centerCloneStart(id){
 center.returnTo={tab,scroll:window.scrollY,searchId:ui.searchId};
 centerGo('clone');
 center.cloneSubmitting=true;
 center.cloneView='active';
 refreshCloneLibrary($('#dc-clone-library'));
 try{
  const r=await api('clone-start',{note_id:id});
  window.postMessage({type:'xhs-search-wake'},location.origin);
  center.taskId=r.task_id;
  center.cloneSubmitting=false;
  await load();
  notice('克隆任务已创建，进度在克隆文档页显示。');
 }finally{
  if(center.cloneSubmitting){
   center.cloneSubmitting=false;
   const panel=$('#dc-clone-library');
   if(panel)refreshCloneLibrary(panel,document.activeElement);
  }
 }
}
const centerReplay=new WeakSet();
window.addEventListener('click',async e=>{const b=e.target.closest('button,a[href]');if(!b||centerReplay.has(b))return;const action=b.dataset.action;const own=action?.startsWith('dc-')||['clone','content-open','content-create','dm-draft','draft','workspace-comment','workspace-dm'].includes(action);const navigation=b.dataset.tab||['tab','view-job','new-task','user-open','workspace-works-scope'].includes(action)||b.matches('a[href]:not([target="_blank"])');if(tab==='drafts'&&centerDirty()&&!own&&navigation){e.preventDefault();e.stopImmediatePropagation();if(await centerLeave()){centerReplay.add(b);b.click();centerReplay.delete(b)}return}if(!own)return;e.preventDefault();e.stopImmediatePropagation();if(center.busy)return;
 center.busy=true;
 try{
 if(['clone','content-open','content-create','dm-draft','draft','workspace-comment','workspace-dm','dc-channel','dc-clone-back','dc-person','dc-page','dc-show-all'].includes(action)&&!await centerLeave())return;
 const id=b.dataset.id;
 if(action==='clone'){await centerCloneStart(id);return}
 if(action==='dc-copy-generate'){void generateCloneCopy(id);return}
 if(action==='dc-copy-source'){delete cloneCopyState(id).sourceError;refreshCloneCopy(id);return}
 if(action==='dc-prepare'){await prepareCenterClone(id,b);return}
 if(action==='dc-copy-title'||action==='dc-copy-body'){
  const r=cloneCopyState(id).result;if(!r||center.cloneId!==id)return;
  const key=action==='dc-copy-title'?'title':'body',field=$('#content-'+key);
  field.value=r[key];field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();return;
 }
 if(action==='dc-video-copy'){
  const r=await api('clone-video-document',{id});await load();center.image=0;centerGo('clone',r.content_id,{preserveList:true});return;
 }
 if(action==='content-open'){ui.contentId=id;center.image=0;centerGo('clone',id,{preserveList:true});return}
 if(action==='content-create'){const r=await api('content-create',{});state=await(await fetch('/api/state')).json();centerGo('clone',r.content_id);return}
 if(['dm-draft','draft','workspace-comment','workspace-dm'].includes(action)){
  const channel=['dm-draft','workspace-dm'].includes(action)?'dm':'comment';
  if(tab==='leads'){openCustomerReply(b,channel,id);return;}
  center.scopeIds=null;center.scopeLabel='';centerGo(channel,id);return;
 }
 if(action==='dc-channel'){centerGo(id);return}
 if(action==='dc-clone-back'){const origin=center.cloneReturn;center.cloneReturn=null;centerGo('clone',null,{preserveList:true});requestAnimationFrame(()=>{const target=[...document.querySelectorAll('[data-action="content-open"]')].find(el=>el.dataset.id===origin?.id)||$('#dc-clone-library h3');window.scrollTo(0,origin?.scroll||0);target?.focus({preventScroll:true});});return}
 if(action==='dc-clone-view'||action==='dc-clone-page'){
  if(action==='dc-clone-view'){center.taskId=null;center.cloneView=id;center.page=1;}
  else center.page+=Number(id);
  refreshCloneLibrary($('#dc-clone-library'),b);return;
 }
 if(action==='dc-return-works'){if(!await centerLeave())return;tab='notes';render();requestAnimationFrame(()=>window.scrollTo(0,center.returnTo?.scroll||0));return}
 if(action==='dc-batch-result'){showBatchResult(id);return}
 if(action==='dc-lane'){const h=document.getElementById(id);if(h){h.focus({preventScroll:true});h.scrollIntoView({block:'start'});}return}
 if(action==='dc-person'){b.closest('.customer-batch-picker')?.close();replyScroll=window.scrollY;center.commentId=id;history.replaceState(history.state,'','#drafts/'+centerChannel()+'/'+encodeURIComponent(id));syncReplyDialog();return}
 if(action==='dc-reply-close'){if(await centerLeave())closeReplyCard();return}
 if(action==='dc-view'&&Object.hasOwn(replyViewLabels,id)){
  const channel=centerChannel();
  replyViewPrefs[channel]=id;
  try{localStorage.setItem('xhs.reply-view.'+channel,id);}catch{}
  render();
  document.querySelector('[data-action="dc-view"][aria-pressed="true"]')?.focus({preventScroll:true});return;
 }
 if(action==='dc-page'){center.page+=Number(id);render();return}
 if(action==='dc-show-all'){center.scopeIds=null;center.scopeLabel='';center.q='';center.status='全部';center.page=1;render();return}
 if(action==='dc-copy'){const body=$('#draft-center-form').elements.body.value;if(!body.trim())throw Error('请先填写文案');await navigator.clipboard.writeText(body);$('#dc-edit-status').textContent='已复制。';return}
 if(action==='dc-reply-save'){await saveCenterReply();return}
 if(action==='dc-clone-save'){await saveCenterClone();return}
 if(action==='dc-review-send'){centerReview();$('#dc-send-review').scrollIntoView({block:'nearest'});$('#dc-send-review [data-action="dc-review-cancel"]').focus({preventScroll:true});return}
 if(action==='dc-review-cancel'){$('#dc-send-review').replaceChildren();return}
 if(action==='dc-confirm-send'){const locked=JSON.parse($('#dc-send-review').dataset.snapshot),body=$('#draft-center-form').elements.body.value.trim();if(body!==locked.body||state.account.id!==locked.account_id)throw Error('正文或账号发生变化，请重新核对');if(!await saveCenterReply())throw Error('保存期间正文变化，请重新核对');const r=await api('draft-send',locked);$('#dc-send-review').replaceChildren();window.postMessage({type:'xhs-search-wake'},location.origin);await load();notice('已确认并入队：'+r.job_id+'。发送结果以回执为准。');return}
 if(action==='dc-batch-stop'){
  b.disabled=true;
  try{
   await api('draft-batch-stop',{id});
   if(center.generation?.batchId===id)center.generation=null;
   await refreshDraftCenter();
   notice('已停止拟稿，已保存的文案仍可使用。');
  }finally{b.disabled=false;}
  return;
 }
 if(action==='dc-generate-one'||action==='dc-batch-generate'){
  const c=comment(center.commentId),form=$('#draft-center-form'),channel=centerChannel();
  let ids=action==='dc-generate-one'?[id]:[...center.selected[channel]];
  if(action!=='dc-generate-one'&&channel==='dm'){
   const sources=new Map(state.comments.map(c=>[replyPickKey(c),c.id]));
   for(const [key,source] of selectedDmSources)sources.set(key,source);
   ids=ids.map(key=>sources.get(key)).filter(Boolean);
  }
  const keys=new Set(ids.map(comment).filter(Boolean).map(centerKey));
  const key=c?centerKey(c):null;
  const autoFill=form&&!form.elements.body.value&&keys.has(key)?{key,form,revision:center.bodyRevision}:null;
  center.generation={channel,keys,autoFill};center.generationError=null;
  const originalText=b.textContent;
  if(c)refreshCenterAI(c);
  b.textContent='正在提交…';b.disabled=true;
  try{
   const r=await api('draft-batch',{channel,request_kind:action==='dc-generate-one'?'single':'batch',comment_ids:ids,purpose:form?.elements.purpose.value||replyBulk[channel].purpose,context:form?.elements.context.value??replyBulk[channel].context});
   center.generation.batchId=r.batch_id;center.batchId=r.batch_id;
   if(c)refreshCenterAI(c);
   await refreshDraftCenter();
  }catch(error){
   center.generation=null;
   if(c&&keys.has(centerKey(c)))center.generationError={key:centerKey(c),message:error.message};
   notice(error.message);
  }finally{
   b.textContent=originalText;b.disabled=false;
   if(c)refreshCenterAI(c);
  }
  return;
 }
 if(action==='dc-adopt'){const block=b.closest('.draft-candidate'),body=block.querySelector('textarea').value;if($('#draft-center-form').elements.body.value.trim()&&!confirm('用候选稿替换当前编辑内容？'))return;$('#draft-center-form').elements.body.value=body;$('#dc-edit-status').textContent='已载入编辑区，可以继续修改。';refreshCenterAI(comment(center.commentId));return}
 if(action==='dc-clone-stop'){
  b.disabled=true;
  try{
   await api('clone-stop',{id});
   if(center.taskId===id)center.taskId=null;
   await refreshDraftCenter();
   notice('这条克隆已结束，可在历史记录查看。');
  }finally{b.disabled=false;}
  return;
 }
 if(action==='dc-clone-retry'){
  const field=b.closest('[data-clone-task]')?.querySelector('[data-video-share]');
  if(field?.required&&!field.value.trim()){field.focus();throw Error('请先粘贴原帖分享链接。')}
  b.disabled=true;
  try{
   await api('clone-retry',{id,share_link:field?.value.trim()});
  window.postMessage({type:'xhs-search-wake'},location.origin);
   center.taskId=id;center.cloneView='active';center.page=1;
   await load();
  }
  finally{b.disabled=false;}
  return;
 }
 if(action==='dc-open-folder'){const r=await api('clone-open-folder',{id});notice('文件保存位置：'+r.path);return}
 if(action==='dc-image-select'){if(!await centerLeave())return;center.image=Number(id);render();return}
 if(action==='dc-image-zoom'){if(!await centerLeave())return;center.zoom=true;render();return}
 if(action==='dc-image-close'){center.zoom=false;render();return}
 if(['dc-image-up','dc-image-down','dc-image-remove','dc-image-adopt','dc-image-generate'].includes(action)){const d=content(center.cloneId);if(!await saveCenterClone())return;if(action==='dc-image-generate'){ui.imagePrompt=$('#batch-image-prompt').value.trim();if(!ui.imagePrompt)throw Error('请输入图片处理要求');await api('clone-image-create',{id:d.id,asset_ids:[d.asset_ids[center.image]],prompt:ui.imagePrompt});notice('当前图片生成任务已排队；原图保持不变。');await refreshDraftCenter();return}const ids=[...d.asset_ids];if(action==='dc-image-remove'){if(ids.length<2)throw Error('至少保留一张图片');ids.splice(center.image,1)}else if(action==='dc-image-adopt'){const t=state.clone_image_tasks.find(t=>t.id===id&&t.content_id===d.id);if(!t?.result_asset_id)throw Error('生成版本未保存');ids[center.image]=t.result_asset_id}else{const next=center.image+(action==='dc-image-up'?-1:1);if(next<0||next>=ids.length)return;[ids[next],ids[center.image]]=[ids[center.image],ids[next]];center.image=next}await api('content-save',{id:d.id,revision:d.revision,asset_ids:ids});await load();return}
 }catch(err){notice(err.message);const message=$('#dc-edit-status');if(message)message.textContent=err.message+'；当前输入已保留。';}finally{center.busy=false;}
},true);
document.addEventListener('change',e=>{
 const set=center.selected[centerChannel()];
 function selectBox(box,checked){
  const key=box.dataset.dcSelect;
  if(checked)set.add(key);else set.delete(key);
  if(centerChannel()==='dm'){if(checked)selectedDmSources.set(key,box.dataset.sourceComment);else selectedDmSources.delete(key);}
 }
 if(e.target.dataset.dcSelect){
  selectBox(e.target,e.target.checked);
  rootCenterRefreshSelection();
 }
 if(e.target.id==='dc-all'){
  for(const box of document.querySelectorAll('[data-dc-select]'))selectBox(box,e.target.checked);
  rootCenterRefreshSelection();
 }
 if(e.target.id==='dc-bulk-purpose')replyBulk[centerChannel()].purpose=e.target.value;
});
document.addEventListener('input',e=>{if(e.target.id==='dc-bulk-context')replyBulk[centerChannel()].context=e.target.value;});
function rootCenterRefreshSelection(){
 const boxes=[...document.querySelectorAll('[data-dc-select]')], set=center.selected[centerChannel()];
 for(const box of boxes)box.checked=set.has(box.dataset.dcSelect);
 const count=boxes.filter(box=>box.checked).length,all=$('#dc-all');
 if(all){all.checked=!!count&&count===boxes.length;all.indeterminate=count>0&&count<boxes.length;}
 const b=$('[data-action="dc-batch-generate"]');
 if(b){b.disabled=!set.size;$('#dc-selected-count').textContent='已选 '+set.size+(centerChannel()==='dm'?' 位用户':' 条评论');$('.reply-bulk-fields').hidden=!set.size;}
}
document.addEventListener('input',e=>{if(e.target.closest('#draft-center-form')&&!e.target.closest('#clone-copy-panel')){if(e.target.name==='body')center.bodyRevision++;if($('#dc-save-label'))$('#dc-save-label').textContent='有未保存修改';if($('#dc-edit-status'))$('#dc-edit-status').textContent='有未保存修改。';}});
document.addEventListener('submit',async e=>{if(e.target.id!=='dc-filter-form')return;e.preventDefault();if(!await centerLeave())return;center.q=e.target.elements.q.value.trim();center.status=e.target.elements.status?.value||'全部';center.page=1;render();});
const beforeCenterRender=render;
render=function(){
 beforeCenterRender();
 syncReplyDialog();
 layoutReplyCards();
 const desktopGroup=document.querySelector('aside:not(.phone-dock) [data-tab="drafts"]');
 if(tab==='drafts'&&desktopGroup){
  desktopGroup.removeAttribute('aria-current');
  desktopGroup.classList.remove('active');
 }
 for(const button of document.querySelectorAll('aside [data-action="dc-channel"],#more-sheet [data-action="dc-channel"]')){
  if(tab==='drafts'&&button.dataset.id===center.channel)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 }
 if(tab==='drafts'&&center.channel==='clone')centerSnapshot();
};
let legacyDraftService=false;
let replyCursor='',replyCursorState=null,replyCursorChannel='';
async function refreshReplyProgress(){
 const channel=centerChannel(),snapshot=state;
 const cursor=replyCursorState===state&&replyCursorChannel===channel?replyCursor:'';
 const r=await fetch('/api/draft-progress?'+new URLSearchParams({channel,cursor}));
 if(r.status===404){legacyDraftService=true;return;}
 if(!r.ok)throw Error('读取拟稿进度失败');
 const data=await r.json();
 if((tab!=='drafts'&&!customerReplyOpen())||center.channel!==channel||state!==snapshot)return;
 replyCursor=data.cursor;replyCursorState=state;replyCursorChannel=channel;
 const fields=data.reply||{};
 if(fields.draft_batches){
  state.draft_batches=[...(state.draft_batches||[]).filter(b=>b.channel!==channel),...fields.draft_batches];
 }
 if(fields.jobs)state.jobs=[...state.jobs.filter(j=>!['reply','dm'].includes(j.kind)),...fields.jobs];
 const business=['workspace_drafts','contact_records','receipts','drafts','message_drafts'];
 for(const k of business)if(k in fields)state[k]=fields[k];
 const changed=business.some(k=>k in fields)||'jobs' in fields;
 if(changed)leadProgressIndex=buildLeadProgress();
 if(changed&&tab==='drafts'){
  const template=document.createElement('template');template.innerHTML=centerReplies();
  const results=$('#dc-results'),fresh=template.content.querySelector('#dc-results'),workspace=$('.reply-workspace');
  if(results&&fresh&&workspace){
   const focus=document.activeElement,cardFocus=results.contains(focus)?focus:null;
   results.replaceChildren(...fresh.childNodes);
   workspace.dataset.count=template.content.querySelector('.reply-workspace').dataset.count;
   const pager=workspace.querySelector('.reply-toolbar .reply-pages');
   if(pager)pager.replaceChildren(...template.content.querySelector('.reply-toolbar .reply-pages').childNodes);
   layoutReplyCards();
   if(cardFocus){const key=cardFocus.dataset.dcSelect||cardFocus.dataset.id;
    [...results.querySelectorAll('[data-dc-select],.reply-tile-open')].find(el=>el.tagName===cardFocus.tagName&&(el.dataset.dcSelect||el.dataset.id)===key)?.focus({preventScroll:true});}
  }
 }
 const batch=$('#dc-batch-progress');
 if(batch&&fields.draft_batches)batch.innerHTML=centerProgress();
 const c=comment(center.commentId);
 if(c&&$('#dc-reply-dialog')){
  if(changed){$('#dc-detail-status').textContent=centerStatus(c);const history=$('#dc-live-delivery');
   if(!history.contains(document.activeElement))history.innerHTML=centerDelivery(c);}
  refreshCenterAI(c);
 }
}
let centerPolling=false;
async function refreshDraftCenter(){
 if(centerPolling||(tab!=='drafts'&&!customerReplyOpen())||document.hidden)return;
 centerPolling=true;
 try{
  if(center.channel!=='clone'&&!legacyDraftService){await refreshReplyProgress();return;}
  const summary=await fetch('/api/revision');
  if(summary.ok&&(await summary.json()).revision===state._revision)return;
  const r=await fetch('/api/state');
  if(!r.ok||tab!=='drafts')return;
  const fresh=await r.json();
  if(fresh._revision===state._revision)return;
  const focused=document.activeElement;
  const library=$('#dc-clone-library');
  if(library&&focused?.matches('#dc-filter-form input,[data-video-share]'))return;
  const cloneChanged=library&&(
   JSON.stringify(fresh.clone_tasks||[])!==JSON.stringify(state.clone_tasks||[])||
   JSON.stringify(fresh.contents||[])!==JSON.stringify(state.contents||[])
  );
  state=fresh;leadProgressIndex=buildLeadProgress();
  if(library){
   if(cloneChanged||center.taskId)refreshCloneLibrary(library,focused);
   return;
  }
  const c=comment(center.commentId);
  const editing=$('#dc-reply-dialog')||centerDirty()||focused?.closest('.draft-center-detail,#dc-filter-form,.reply-bulk-fields')||$('#editor-leave-guard')||$('#dc-send-review')?.children.length;
  if(!editing){render();return;}
  if(center.channel==='clone')return;
  const batch=$('#dc-batch-progress');
  if(batch&&!batch.contains(focused))batch.innerHTML=centerProgress();
  if(!c)return;
  if($('#dc-live-delivery')&&!$('#dc-live-delivery').contains(focused))$('#dc-live-delivery').innerHTML=centerDelivery(c);
  if($('#dc-detail-status'))$('#dc-detail-status').textContent=centerStatus(c);
  refreshCenterAI(c);
 }catch{}finally{centerPolling=false}
}
setInterval(refreshDraftCenter,1500);
window.addEventListener('beforeunload',e=>{if((tab==='drafts'||customerReplyOpen())&&centerDirty()){e.preventDefault();e.returnValue=''}});
const workspacePages = new Set(['overview','notes','leads','drafts','jobs','settings','authorsPage','library']);
const workspacePageKey = 'xhs.workbench.activePage';
try {
  const previousPage = sessionStorage.getItem(workspacePageKey);
  if (workspacePages.has(previousPage)) tab = previousPage;
} catch {}
const customerRoute=location.hash.match(/^#leads(?:\/([a-zA-Z0-9_-]+)(?:\/([a-zA-Z0-9_-]+))?)?$/);
if(customerRoute){tab='leads';filter.collectionBatch=customerRoute[1]||'';filter.collectionJob=customerRoute[2]||'';}
const hashCenter=location.hash.match(/^#drafts\/(comment|dm|clone)(?:\/([^/]+))?$/);
if(hashCenter){
  center.channel=hashCenter[1];
  let id=null;
  try { id=decodeURIComponent(hashCenter[2]||'')||null; } catch {}
  if(center.channel==='clone')center.cloneId=id;
  else center.commentId=id;
  tab='drafts';
}

const renderWorkspaceChrome = render;
render = function(){
  if (!state) return;
  const previous = $('#work-queue');
  const scroll = previous?.querySelector('.queue-scroll')?.scrollTop || 0;
  const focused = previous?.contains(document.activeElement) ? document.activeElement : null;
  if (tab !== 'notes') ui.workQueueOpen = false;
  if(tab!=='leads')customerReplyOrigin=null;
  renderWorkspaceChrome();
  try {
    if (workspacePages.has(tab)) sessionStorage.setItem(workspacePageKey,tab);
    if(location.hash.startsWith('#leads')&&tab!=='leads')history.replaceState(history.state,'',location.pathname+location.search);
    if (tab !== 'drafts' && location.hash.startsWith('#drafts/')) {
      history.replaceState(history.state,'',location.pathname+location.search);
    }
  } catch {}
  const dialog = $('#work-queue');
  if (!dialog) return;
  dialog.addEventListener('cancel', event=>{
    event.preventDefault();
    dialog.querySelector('[data-action="collection-toggle"]').click();
  });
  dialog.showModal();
  dialog.querySelector('.queue-scroll').scrollTop = scroll;
  if(focused?.name === 'q'){
    const field=dialog.querySelector('[name="q"]');
    field.value=focused.value;
    field.focus({preventScroll:true});
    field.setSelectionRange(focused.selectionStart,focused.selectionEnd);
  } else if(focused?.dataset.action){
    const equivalent=[...dialog.querySelectorAll('[data-action]')].find(b=>b.dataset.action===focused.dataset.action&&b.dataset.id===focused.dataset.id);
    (equivalent||dialog.querySelector('.queue-scroll')).focus({preventScroll:true});
  }
};
if(state)render();


document.querySelector('#workspace-help')?.addEventListener('click', event => {
  event.currentTarget.href = '/help?from=' + encodeURIComponent(location.hash);
});
