'use strict';
// One search controller for both the homepage and works; collection remains separate.
featureActions.delete('search');
ui.previousResultIds=[];
if(ui.searchId)ui.searchRestored=false;
function currentSearch(){return state.jobs.find(j=>j.id===ui.searchId&&j.kind==='search');}
function searchBusy(){const j=currentSearch();return !!ui.searchSubmitting||!!j&&['queued','running'].includes(j.status);}
ui.worksScope ||= 'search';
const hiddenSearchKey='xhs-hidden-search-id';
try{ui.hiddenSearchId=localStorage.getItem(hiddenSearchKey);}catch{}
function rememberSearchId(id){
 sessionStorage.setItem('xhs-search-id',id);
 localStorage.setItem('xhs-search-id',id);
}
function searchResultsHidden(){
 return ui.worksScope==='search' && !!ui.searchId && ui.searchId===ui.hiddenSearchId;
}
function setSearchResultsHidden(hide){
 ui.hiddenSearchId=hide?ui.searchId:null;
 try{
  if(hide)localStorage.setItem(hiddenSearchKey,ui.searchId);
  else localStorage.removeItem(hiddenSearchKey);
 }catch{}
}
function savedSearches(){
 return state.jobs.filter(j=>j.kind==='search'&&j.search_only).slice().reverse();
}
function savedSearchMenu(){
 const jobs=savedSearches();
 if(!jobs.length)return '<p class="tiny">完成搜索后，可在这里按次回看。</p>';
 return `<label>搜索快照<select id="saved-search-snapshot">
 <option value="">全部搜索作品</option>
 ${jobs.map(j=>`<option value="${esc(j.id)}" ${ui.savedSearchId===j.id?'selected':''}>${esc([j.value,j.recommendation&&j.recommendation!=='综合'?j.recommendation:'',readableTime(j.at),(j.note_ids?.length||0)+' 篇',status[j.status]].filter(Boolean).join(' · '))}</option>`).join('')}
 </select></label>`;
}

let archiveCache={};
function worksArchiveKey(){
 if(ui.worksScope==='collected')return 'collected';
 if(ui.worksScope==='saved'&&ui.savedSearchId)return ui.savedSearchId;
 if(ui.worksScope==='search'&&!searchResultsHidden()&&ui.searchId)return ui.searchId;
 return '';
}
function syncWorksArchive(){
 const key=worksArchiveKey(),revision=state._revision;
 if(!key||archiveCache.key===key&&archiveCache.revision===revision)return;
 const previous=archiveCache.key===key?archiveCache.data:null;
 const cached={key,revision,data:previous};
 archiveCache=cached;
 const query=key==='collected'?'':'?run='+encodeURIComponent(key);
 fetch('/api/work-archive'+query).then(response=>{
  if(!response.ok)throw Error('本地归档读取失败');
  return response.json();
 }).then(data=>{cached.data=data;}).catch(()=>{cached.error=true;}).finally(()=>{
  if(archiveCache!==cached||tab!=='notes'||worksArchiveKey()!==key)return;
  const list=$('#note-cards'),summary=$('#works-archive-note');
  if(list){
   const rows=visibleCards();
   list.innerHTML=rows.length?cards():'<p class="muted">'+
    (ui.worksScope==='collected'?'暂无已采集作品。':ui.worksScope==='saved'?'该搜索批次暂无匹配作品。':'暂无作品。')+'</p>';
  }
  if(summary)summary.textContent=worksArchiveNote();
 });
}
function worksArchiveNote(){
 const key=worksArchiveKey();
 if(!key)return '';
 if(archiveCache.key===key&&archiveCache.error)return '本地归档暂时无法读取。';
 if(ui.worksScope==='collected')return '详情和评论覆盖来自本地采集记录。';
 if(ui.worksScope==='saved'&&archiveCache.key===key&&archiveCache.data?.run?.legacy_index&&
    !archiveCache.data.rows.some(row=>row.raw))return '历史批次仅保留结果索引。当时的原始卡片没有记录。';
 return '';
}
function buildArchivedCard(entry){
 const base=note(entry.id)||{};
 const card={...base,...entry.card,_archiveFields:entry.fields};
 if(ui.worksScope==='saved'){
  card._original=entry.raw;
  card._originalAt=entry.observed_at;
  card._originalRank=entry.rank;
 }
 return card;
}
visibleCards=function(){
 if(searchResultsHidden())return [];
 const j=currentSearch();
 const matches=n=>[n.title,n.author,n.id].join(' ').includes(ui.noteQuery||'');
 const key=worksArchiveKey(),data=archiveCache.key===key?archiveCache.data:null;
 if(ui.worksScope==='collected'){
  const rows=data?.rows||state.notes.filter(n=>n.detail_at||n.collected_at);
  return rows.map(row=>{
   const job=state.jobs.find(j=>j.id===row.collection_job_id);
   return {...note(row.id),...row,_collectedView:true,_collectionBatch:job?.collection_batch_id,_collectionJob:job?.id};
  }).filter(matches);
 }
 if(ui.worksScope==='saved'){
   const saved=savedSearches().find(job=>job.id===ui.savedSearchId);
   if(!saved){
     const ids=new Set(savedSearches().flatMap(run=>run.note_ids||[]));
     return state.notes.filter(n=>ids.has(n.id)&&matches(n));
   }
   const indexed=new Map((data?.rows||[]).map(row=>[row.id,row]));
   return (saved.note_ids||[]).map(id=>indexed.has(id)?buildArchivedCard(indexed.get(id)):note(id)).filter(Boolean).filter(matches);
 }
 if(j){
   const indexed=new Map((data?.rows||[]).map(row=>[row.id,row]));
   let ids=j.note_ids||[];
   if(!ids.length&&ui.previousResultIds?.length&&['queued','running','failed','paused','verification'].includes(j.status))ids=ui.previousResultIds;
   return ids.map(id=>indexed.has(id)?buildArchivedCard(indexed.get(id)):note(id)).filter(Boolean).filter(matches);
 }
 return [];
};
document.addEventListener('change',event=>{
 if(event.target.id!=='saved-search-snapshot')return;
 ui.savedSearchId=event.target.value;
 ui.selected.clear();
 render();
 document.getElementById('saved-search-snapshot')?.focus({preventScroll:true});
});
function recommendationPanel(j){
 if(!j)return '';
 const terms=j.search_suggestions||(searchBusy()?ui.pendingSuggestions:[])||[],busy=searchBusy();
 const text=j.search_suggestions_status==='empty'?'本次页面暂无推荐词':terms.length?'来自本次小红书搜索页':busy?'正在读取网页推荐词…':'尚未读取到推荐词';
 return `<section class="search-recommendations" aria-label="搜索推荐"><p class="tiny">搜索推荐 · ${esc(text)}</p><div class="search-recommendation-terms" role="group" aria-label="细分搜索方向">${terms.map(t=>`<button data-action="search-recommendation" data-id="${esc(t)}" aria-pressed="${t===(j.recommendation||'综合')}" ${busy?'disabled':''}>${esc(t)}</button>`).join('')}</div></section>`;
}
function worksSearchInputs(){return `<div class="works-native-search-row"><label>搜索关键词<input id="search-query" placeholder="输入主题、品牌或产品" value="${esc(ui.query)}" maxlength="120"></label>${button('搜索小红书','search','','primary')}</div><div class="works-native-filters"><label>排序<select id="search-sort">${opts(['综合','最新','最多点赞','最多评论','最多收藏'],ui.sort)}</select></label><label>类型<select id="search-type">${opts(['全部','图文','视频'],ui.noteType)}</select></label><label>发布时间<select id="search-publish-time">${opts(['不限','一天内','一周内','半年内'],ui.publishTime||'不限')}</select></label><label>结果上限<input id="search-limit" type="number" min="1" step="1" value="${ui.limit}"></label><label>作者IP属地<input id="search-author-region" maxlength="20" value="${esc(ui.authorRegion||'')}" placeholder="不限"></label></div><p class="tiny">作者IP属地可留空；平台未公开的数据保持未知。</p>`;}
notes=function(){
 syncWorksArchive();
 const j=currentSearch(),saved=ui.worksScope==='saved',busy=searchBusy(),rows=visibleCards(),jobs=workQueueJobs();
 const queue=jobs.filter(j=>j.status==='waiting').length;
 const active=jobs.filter(j=>['queued','running'].includes(j.status)).length;
 const old=!!j&&!(j.note_ids||[]).length&&ui.previousResultIds.length&&['queued','running','failed','paused','verification'].includes(j.status);
 const mismatch=j?.search_ui_version&& !executorVersionAtLeast(state.executor?.version,'0.5.4');
 const hidden=searchResultsHidden();
 const blockCards=busy||old;
 let resultLabel=ui.worksScope==='collected'?'已采集作品':saved?'搜索历史':j?'本次搜索结果':'搜索结果';
 const detail=j?`${j.value} · 方向：${j.recommendation||'综合'} · 排序：${j.sort||'综合'} · ${j.note_type||'全部'} · 发布时间：${j.publish_time||'不限'} · 最多 ${j.limit} 篇`:'';
 return `<div class="stack works-search-workspace"><section class="panel stack works-search-form" aria-label="查找作品"><div class="split"><h3>查找作品</h3></div>${worksSearchInputs()}<form id="works-link-form" class="works-link-form"><label>已有小红书原帖链接<input name="url" type="url" placeholder="粘贴完整的小红书笔记链接" required></label><button type="submit">加入待采集</button></form></section>
 <section class="panel works-queue-entry" aria-label="待采集">
   <div><h3>待采集 <span>${queue} 篇</span></h3><p>选好作品加入待采集，再打开队列开始采集。${active?` 本轮处理中 ${active} 篇。`:''}</p></div>
   <button class="primary" data-action="collection-toggle" aria-haspopup="dialog" aria-controls="work-queue" aria-expanded="${!!ui.workQueueOpen}">打开采集队列</button>
 </section>
 <section class="works-results" aria-label="作品结果"><div class="split"><div class="row"><h3 id="search-result-heading" tabindex="-1">${resultLabel}</h3><div class="row works-scope"><button data-action="workspace-works-scope" data-id="search" aria-pressed="${ui.worksScope==='search' }">本次搜索</button><button data-action="workspace-works-scope" data-id="saved" aria-pressed="${saved}">搜索历史</button><button data-action="workspace-works-scope" data-id="collected" aria-pressed="${ui.worksScope==='collected'}">已采集</button></div></div>${ui.worksScope==='search'&&j?`<div class="row">${button('查看搜索任务','view-job',j.id)}${hidden?'':button('清空本次结果','clear-search-view',j.id)}</div>`:''}</div>
 ${hidden?`<div class="panel stack"><p role="status">本次结果已从页面清空。${busy?'搜索仍在后台进行。':''}已保存的作品可在「搜索历史」查看。</p><div>${button('恢复显示','restore-search-view',j?.id)}</div></div>`:`
 ${ui.worksScope==='search'&&j?`<p class="tiny">${esc(detail)}</p><div class="works-search-status" role="status">${searchProgress(j)}${mismatch?'<p>需要将执行器重载至 0.5.4，搜索任务会等待更新，不会忽略筛选条件。</p>':''}${['failed','paused','verification'].includes(j.status)?`<p>${esc(j.result)}</p>`:''}${old?'<p>下方暂为上次结果，尚未作为本次搜索结果；待采集列表保持不变。</p>':''}</div>${recommendationPanel(j)}`:saved?savedSearchMenu():ui.worksScope==='collected'?'':'<p class="tiny">搜索后显示真实作品与平台推荐词；评论只在加入待采集后按需采集。</p>'}
 <p class="tiny works-archive-note" id="works-archive-note">${esc(worksArchiveNote())}</p>
 <div class="row works-result-tools"><input class="card-filter" id="note-filter" value="${esc(ui.noteQuery||'')}" aria-label="筛选当前结果" placeholder="在当前结果中查找标题或作者"><label class="check"><input id="all-notes" type="checkbox" ${rows.length&&rows.every(n=>ui.selected.has(n.id))?'checked':''} ${blockCards?'disabled':''}>全选</label><span id="selected-count">已选 ${ui.selected.size} 篇</span><button data-action="note-counts" ${blockCards||!ui.selected.size||countSubmitting?'disabled':''} title="从原帖补全点赞、评论和收藏">补全互动数</button><label class="collect-limit">每篇评论上限（1–2000）<input id="collect-comment-limit" type="number" min="1" max="2000" value="${ui.collectLimit||50}"></label><button data-action="collect-selected" ${blockCards||!ui.selected.size?'disabled':''}>所选加入待采集</button></div><p class="tiny" id="count-progress" role="status">${esc(countProgress())}</p>
 <fieldset class="works-card-fieldset ${old?'previous-search-results':''}" ${blockCards?'disabled inert':''}><legend class="sr-only">${old?'上次作品结果':'作品列表'}</legend><div class="note-cards" id="note-cards">${rows.length?cards():'<p class="muted">'+(busy?'正在等待本次作品结果…':saved?'暂无已收录作品':'暂无作品，可更换关键词或放宽发布时间范围。')+'</p>'}</div></fieldset>`}</section>${ui.workQueueOpen?collectionPanel(jobs):''}</div>`;
};
function executorVersionAtLeast(value,min){const a=String(value||'0.0.0').split('.').map(Number),b=min.split('.').map(Number);for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}return true;}
async function submitWorksSearch(term='综合',fromRecommendation=false){
 if(searchBusy())throw Error('当前搜索尚未结束，请等待结果或在任务记录暂停后再搜索');
 const parent=currentSearch(),refined=term!=='综合';
 const query=fromRecommendation?parent?.value:($('#search-query')?.value||ui.query).trim();
 if(!query)throw Error('请输入搜索关键词');
 if(refined&&!parent?.search_suggestions?.includes(term))throw Error('该推荐词不属于当前搜索，请刷新结果');
 const limit=Number($('#search-limit')?.value||ui.limit);
 const request={kind:'search',value:query,limit,sort:$('#search-sort')?.value||ui.sort,note_type:$('#search-type')?.value||ui.noteType,publish_time:$('#search-publish-time')?.value||ui.publishTime||'不限',author_region:$('#search-author-region')?.value.trim()||'',recommendation:term,search_parent_id:parent?.id,interval:ui.interval,search_only:true};
 if(fromRecommendation&&parent)Object.assign(request,{sort:parent.sort||'综合',note_type:parent.note_type||'全部',publish_time:parent.publish_time||'不限',author_region:parent.author_region||'',limit:parent.limit});
 if(!Number.isInteger(limit)||limit<1)throw Error('篇数需要填写大于0的整数');
 ui.pendingSuggestions=fromRecommendation?(parent?.search_suggestions||[]):[];ui.searchSubmitting=true;const oldIds=visibleCards().map(n=>n.id);ui.selected.clear();
 let submitted=false;
 try{const r=await api('job',request);Object.assign(ui,{previousResultIds:oldIds,searchId:r.job_id,query,limit:request.limit,sort:request.sort,noteType:request.note_type,publishTime:request.publish_time,authorRegion:request.author_region,worksScope:'search',searchRestored:true,noteQuery:'',logs:false});rememberSearchId(r.job_id);tab='notes';window.postMessage({type:'xhs-search-wake'},location.origin);await load();submitted=true;notice('已进入本次搜索结果，作品会在下方逐批出现；不采评论。');}
 finally{ui.searchSubmitting=false;render();if(submitted)requestAnimationFrame(()=>{const heading=$('#search-result-heading');heading?.scrollIntoView({block:'start'});heading?.focus({preventScroll:true});});}
}
window.addEventListener('click',async e=>{const b=e.target.closest('button'),a=b?.dataset.action;if(!['search','search-recommendation'].includes(a))return;e.preventDefault();e.stopImmediatePropagation();if(b.disabled)return;try{await submitWorksSearch(a==='search-recommendation'?b.dataset.id:'综合',a==='search-recommendation');}catch(err){notice(err.message)}},true);
window.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!['clear-search-view','restore-search-view'].includes(b?.dataset.action))return;
 e.preventDefault();e.stopImmediatePropagation();
 if(ui.worksScope!=='search'||b.dataset.id!==currentSearch()?.id)return;
 const hide=b.dataset.action==='clear-search-view';
 setSearchResultsHidden(hide);
 if(hide){ui.selected.clear();ui.noteQuery='';ui.previousResultIds=[];}
 render();
 $('#search-result-heading')?.focus({preventScroll:true});
},true);
document.addEventListener('keydown',e=>{if(e.target.id==='search-query'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();submitWorksSearch().catch(err=>notice(err.message));}});

document.addEventListener('change',e=>{if(!e.target.dataset.noteCheck)return;const add=$('[data-action="collect-selected"]');if(add)add.disabled=searchBusy()||!ui.selected.size;const count=$('[data-action="note-counts"]');if(count)count.disabled=countSubmitting||searchBusy()||!ui.selected.size;const all=$('#all-notes'),rows=visibleCards();if(all){all.checked=rows.length>0&&rows.every(n=>ui.selected.has(n.id));all.indeterminate=ui.selected.size>0&&!all.checked;}});


let countRun=null, countSubmitting=false;
try{countRun=JSON.parse(sessionStorage.getItem('works-metrics-run')||'null')}catch{}
const countRows=new Map();
function countContext(){return worksArchiveKey()||ui.worksScope||'search';}
function metricDisplay(n,key,value){
 const row=countRows.get(n.id);
 const observation=row?.metric_observations?.[key]||n.metric_observations?.[key]||
   (key==='platform_comment_count'?n.count_observation:null);
 const time=observation?.observed_at?' · '+readableTime(observation.observed_at):'';
 const missing=observation?.precision==='not_displayed';
 if(missing && (value==null || Number(value)===0))return {text:'0',title:'原帖未展示，按 0 计'+time};
 if(observation?.raw!=null && (value==null || Number(value)===observation.value))
  return {text:observation.raw,title:'原帖互动栏'+time};
 if(value!=null && /[0-9]/.test(value)){
  const field=n._archiveFields?.[key];
  return {text:typeof value==='number'?value.toLocaleString('zh-CN'):value,title:field?field.source+' · '+readableTime(field.observed_at):'本地记录'};
 }
 const statusText={queued:'等待读取',running:'正在读原帖',failed:'读取失败',verification:'需要验证',paused:'已暂停',cancelled:'已停止'};
 if(row && statusText[row.status])return {text:statusText[row.status],title:row.result||statusText[row.status]};
 return {text:'—',title:(n.search_at&&!n.detail_at?'搜索页未展示':'尚未核验')+'；勾选作品后可补全互动数'};
}
function countProgress(){
 if(!countRun || countRun.scope!==countContext())return '';
 const local=Object.keys(countRun.local).length, ids=Object.keys(countRun.jobs);
 const rows=ids.map(id=>countRows.get(id));
 const found=rows.filter(r=>r?.status==='done').length;
 const missing=rows.reduce((total,r)=>total+Object.entries(r?.metric_observations||{}).filter(([key,m])=>key!=='shares'&&m.precision==='not_displayed').length,0);
 const errors=rows.filter(r=>r && ['verification','failed','paused','cancelled'].includes(r.status));
 const pending=ids.length-found-errors.length;
 if(pending) scheduleCountPoll();
 let text='互动数 · 本地已齐 '+local+' 篇 · 原帖已核对 '+found+' 篇';
 if(missing)text+=' · '+missing+' 项原帖未展示，按 0 计';
 const verified=errors.filter(r=>r.status==='verification').length;
 const paused=errors.filter(r=>r.status==='paused').length;
 const failed=errors.filter(r=>r.status==='failed').length;
 const stopped=errors.filter(r=>r.status==='cancelled').length;
 if(verified)text+=' · 需平台验证 '+verified+' 篇';
 if(paused)text+=' · 已暂停 '+paused+' 篇';
 if(failed)text+=' · 读取失败 '+failed+' 篇';
 if(stopped)text+=' · 已停止 '+stopped+' 篇';
 if(verified)text+='。在小红书完成验证后，再点「补全互动数」继续';
 else if(failed||paused)text+='（'+errors[0].result+'）';
 if(pending){
  text+=' · 等待读取 '+pending+' 篇';
  const version=state.executor?.version||'';
  if(!state.executor?.connected || !state.executor?.enabled)text+='，请在账号页检查执行器连接';
  else if(version.localeCompare('0.5.10',undefined,{numeric:true})<0)text+='，请重载 0.5.10 或更新版本的执行器';
 }
 return text;
}
function paintCountProgress(){
 const info=$('#count-progress');if(info)info.textContent=countProgress();
 for(const dd of document.querySelectorAll('[data-work-metric]')){
  const id=dd.dataset.work,idKey=dd.dataset.workMetric,row=countRows.get(id);
  if(!row && !countRun?.local?.[id])continue;
  const n=note(id)||{},metric=row?.metric_observations?.[idKey];
  const value=metric?.value??countRun?.local?.[id]?.[idKey]??n[idKey]??
     (idKey==='platform_comment_count'?n.displayed_count:idKey==='saves'?n.favorites:null);
  if(value==null && !metric && /[0-9]/.test(dd.textContent))continue;
  const display=metricDisplay(n,idKey,value);
  dd.textContent=display.text;dd.title=display.title;
 }
}
let countPollActive=false;
async function pollCounts(){
 if(countPollActive||!countRun||!Object.keys(countRun.jobs).length||tab!=='notes'||countRun.scope!==countContext()||searchBusy())return;
 const run=countRun;
 if(Object.keys(run.jobs).every(id=>{const r=countRows.get(id);return r && r.id===run.jobs[id] && !['queued','running'].includes(r.status)}))return;
 countPollActive=true;
 try{
  const result=await api('note-count-progress',{jobs:Object.values(run.jobs),revision:run.seenRevision});
  if(countRun!==run)return;
  for(const row of result.rows||[]){
   countRows.set(row.note_id,row);
   const n=note(row.note_id);
   if(n && row.metric_observations){
    Object.assign(n.metric_observations ||= {},row.metric_observations);
    for(const [key,metric] of Object.entries(row.metric_observations))n[key]=metric.value;
   }
  }
  run.seenRevision=result.revision;paintCountProgress();
 }catch(err){const info=$('#count-progress');if(info)info.textContent='进度暂未连上，正在重连。';}
 finally{countPollActive=false;}
}
let countTimer=null;
function scheduleCountPoll(){
 if(countTimer || countPollActive)return;
 countTimer=window.setTimeout(async()=>{
  countTimer=null;
  await pollCounts();
  if(tab==='notes' && countRun?.scope===countContext() && !searchBusy() && Object.entries(countRun.jobs).some(([nid,jid])=>{
   const row=countRows.get(nid);return row?.id!==jid || ['queued','running'].includes(row.status);
  }))scheduleCountPoll();
 },900);
}
window.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action="note-counts"]');if(!b)return;
 e.preventDefault();e.stopImmediatePropagation();if(b.disabled||countSubmitting||!ui.selected.size)return;
 const ids=[...ui.selected],scope=countContext();countSubmitting=true;b.disabled=true;
 try{
  const {local,jobs}=await api('note-counts',{ids,all_metrics:true});
  countRun={scope,local,jobs};sessionStorage.setItem('works-metrics-run',JSON.stringify(countRun));
  for(const [nid,id] of Object.entries(jobs))countRows.set(nid,{id,status:'queued'});
  for(const nid of Object.keys(local))countRows.delete(nid);
  if(Object.keys(jobs).length)window.postMessage({type:'xhs-search-wake'},location.origin);
  paintCountProgress();await pollCounts();
 }catch(err){notice(err.message);}
 finally{countSubmitting=false;const button=$('[data-action="note-counts"]');if(button)button.disabled=searchBusy()||!ui.selected.size;}
},true);
