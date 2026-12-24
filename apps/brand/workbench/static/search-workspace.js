'use strict';
// One search controller for both the homepage and works; collection remains separate.
featureActions.delete('search');
ui.previousResultIds=[];
if(!ui.worksScope)ui.worksScope=ui.searchId?'search':'saved';
if(ui.searchId)ui.searchRestored=false;
function currentSearch(){return state.jobs.find(j=>j.id===ui.searchId&&j.kind==='search');}
function searchBusy(){const j=currentSearch();return !!ui.searchSubmitting||!!j&&['queued','running'].includes(j.status);}
const previousVisibleCards=visibleCards;
visibleCards=function(){const j=currentSearch();if(ui.worksScope==='saved')return state.notes.filter(n=>(n.title+n.author+n.id).includes(ui.noteQuery||''));if(j){let ids=j.note_ids||[];if(!ids.length&&ui.previousResultIds?.length&&['queued','running','failed','paused','verification'].includes(j.status))ids=ui.previousResultIds;return ids.map(note).filter(Boolean).filter(n=>(n.title+n.author+n.id).includes(ui.noteQuery||''));}return previousVisibleCards();};
function recommendationPanel(j){
 if(!j)return '';
 const terms=j.search_suggestions||(searchBusy()?ui.pendingSuggestions:[])||[],busy=searchBusy();
 const text=j.search_suggestions_status==='empty'?'本次页面暂无推荐词':terms.length?'来自本次小红书搜索页':busy?'正在读取网页推荐词…':'尚未读取到推荐词';
 return `<section class="search-recommendations" aria-label="搜索推荐"><p class="tiny">搜索推荐 · ${esc(text)}</p><div class="search-recommendation-terms" role="group" aria-label="细分搜索方向">${terms.map(t=>`<button data-action="search-recommendation" data-id="${esc(t)}" aria-pressed="${t===(j.recommendation||'综合')}" ${busy?'disabled':''}>${esc(t)}</button>`).join('')}</div></section>`;
}
function worksSearchInputs(){return `<div class="works-native-search-row"><label>搜索关键词<input id="search-query" placeholder="输入主题、品牌或产品" value="${esc(ui.query)}" maxlength="120"></label>${button('搜索小红书','search','','primary')}</div><div class="works-native-filters"><label>排序<select id="search-sort">${opts(['综合','最新','最多点赞','最多评论','最多收藏'],ui.sort)}</select></label><label>类型<select id="search-type">${opts(['全部','图文','视频'],ui.noteType)}</select></label><label>发布时间<select id="search-publish-time">${opts(['不限','一天内','一周内','半年内'],ui.publishTime||'不限')}</select></label><label>结果上限<input id="search-limit" type="number" min="1" step="1" value="${ui.limit}"></label><label>作者IP属地<input id="search-author-region" maxlength="20" value="${esc(ui.authorRegion||'')}" placeholder="不限"></label></div><p class="tiny">作者IP属地可留空；平台未公开的数据保持未知。</p>`;}
notes=function(){
 const j=currentSearch(),saved=ui.worksScope==='saved',busy=searchBusy(),rows=visibleCards(),jobs=workQueueJobs();
 const queue=jobs.filter(j=>['waiting','queued','running'].includes(j.status)).length;
 const old=!!j&&!(j.note_ids||[]).length&&ui.previousResultIds.length&&['queued','running','failed','paused','verification'].includes(j.status);
 const mismatch=j?.search_ui_version&& !executorVersionAtLeast(state.executor?.version,'0.5.4');
 const blockCards=busy||old;
 let resultLabel=saved?'已收录作品':j?'本次搜索结果':'搜索结果';
 const detail=j?`${j.value} · 方向：${j.recommendation||'综合'} · 排序：${j.sort||'综合'} · ${j.note_type||'全部'} · 发布时间：${j.publish_time||'不限'} · 最多 ${j.limit} 篇`:'';
 return `<div class="stack works-search-workspace"><section class="panel stack works-search-form" aria-label="查找作品"><div class="split"><h3>查找作品</h3><button data-action="collection-toggle" aria-controls="work-queue" aria-expanded="${!!ui.workQueueOpen}">待采集 · ${queue}</button></div>${worksSearchInputs()}<form id="works-link-form" class="works-link-form"><label>已有小红书原帖链接<input name="url" type="url" placeholder="粘贴完整的小红书笔记链接" required></label><button type="submit">加入待采集</button></form></section>
 ${ui.workQueueOpen?collectionPanel(jobs):''}
 <section class="works-results" aria-label="作品结果"><div class="split"><div class="row"><h3 id="search-result-heading" tabindex="-1">${resultLabel}</h3><div class="row works-scope"><button data-action="workspace-works-scope" data-id="search" aria-pressed="${!saved}">本次搜索</button><button data-action="workspace-works-scope" data-id="saved" aria-pressed="${saved}">已收录</button></div></div>${!saved&&j?button('查看搜索任务','view-job',j.id):''}</div>
 ${!saved&&j?`<p class="tiny">${esc(detail)}</p><div class="works-search-status" role="status">${searchProgress(j)}${mismatch?'<p>需要将执行器重载至 0.5.4，搜索任务会等待更新，不会忽略筛选条件。</p>':''}${['failed','paused','verification'].includes(j.status)?`<p>${esc(j.result)}</p>`:''}${old?'<p>下方暂为上次结果，尚未作为本次搜索结果；待采集列表保持不变。</p>':''}</div>${recommendationPanel(j)}`:saved?`<p class="tiny">本地已收录 ${state.notes.length} 篇，不启动采集。</p>`:'<p class="tiny">搜索后显示真实作品与平台推荐词；评论只在加入待采集后按需采集。</p>'}
 <div class="row works-result-tools"><input class="card-filter" id="note-filter" value="${esc(ui.noteQuery||'')}" aria-label="筛选当前结果" placeholder="在当前结果中查找标题或作者"><label class="check"><input id="all-notes" type="checkbox" ${rows.length&&rows.every(n=>ui.selected.has(n.id))?'checked':''} ${blockCards?'disabled':''}>全选</label><span id="selected-count">已选 ${ui.selected.size} 篇</span><label class="collect-limit">每篇采集上限<input id="collect-comment-limit" type="number" min="1" max="50" value="${Math.min(50,ui.collectLimit||50)}"></label><button data-action="collect-selected" ${blockCards||!ui.selected.size?'disabled':''}>所选加入待采集</button></div>
 <fieldset class="works-card-fieldset ${old?'previous-search-results':''}" ${blockCards?'disabled inert':''}><legend class="sr-only">${old?'上次作品结果':'作品列表'}</legend><div class="note-cards" id="note-cards">${rows.length?cards():'<p class="muted">'+(busy?'正在等待本次作品结果…':saved?'暂无已收录作品':'暂无作品，可更换关键词或放宽发布时间范围。')+'</p>'}</div></fieldset></section></div>`;
};
function executorVersionAtLeast(value,min){const a=String(value||'0.0.0').split('.').map(Number),b=min.split('.').map(Number);for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}return true;}
async function submitWorksSearch(term='综合',fromRecommendation=false){
 if(searchBusy())throw Error('当前搜索尚未结束，请等待结果或在任务记录暂停后再搜索');
 const parent=currentSearch(),refined=term!=='综合';
 const query=fromRecommendation?parent?.value:($('#search-query')?.value||ui.query).trim();
 if(!query)throw Error('请输入搜索关键词');
 if(refined&&!parent?.search_suggestions?.includes(term))throw Error('该推荐词不属于当前搜索，请刷新结果');
 const limit=Number($('#search-limit')?.value||ui.limit);
 const request={kind:'search',value:query,limit,sort:$('#search-sort')?.value||ui.sort,note_type:$('#search-type')?.value||ui.noteType,publish_time:$('#search-publish-time')?.value||ui.publishTime||'不限',author_region:$('#search-author-region')?.value.trim()||'',recommendation:term,search_parent_id:parent?.id,interval:ui.interval,workspace_mode:'brand',search_only:true};
 if(fromRecommendation&&parent)Object.assign(request,{sort:parent.sort||'综合',note_type:parent.note_type||'全部',publish_time:parent.publish_time||'不限',author_region:parent.author_region||'',limit:parent.limit});
 if(!Number.isInteger(limit)||limit<1)throw Error('篇数需要填写大于0的整数');
 ui.pendingSuggestions=fromRecommendation?(parent?.search_suggestions||[]):[];ui.searchSubmitting=true;const oldIds=visibleCards().map(n=>n.id);ui.selected.clear();
 try{const r=await api('job',request);Object.assign(ui,{previousResultIds:oldIds,searchId:r.job_id,query,limit:request.limit,sort:request.sort,noteType:request.note_type,publishTime:request.publish_time,authorRegion:request.author_region,worksScope:'search',searchRestored:true,noteQuery:'',logs:false});sessionStorage.setItem('xhs-search-id',r.job_id);localStorage.setItem('xhs-search-id',r.job_id);tab='notes';window.postMessage({type:'xhs-search-wake'},location.origin);await load();notice('搜索已提交，将在后台读取小红书结果；不采评论。');}
 finally{ui.searchSubmitting=false;render();}
}
window.addEventListener('click',async e=>{const b=e.target.closest('button'),a=b?.dataset.action;if(!['search','search-recommendation'].includes(a))return;e.preventDefault();e.stopImmediatePropagation();if(b.disabled)return;try{await submitWorksSearch(a==='search-recommendation'?b.dataset.id:'综合',a==='search-recommendation');}catch(err){notice(err.message)}},true);
document.addEventListener('keydown',e=>{if(e.target.id==='search-query'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();submitWorksSearch().catch(err=>notice(err.message));}});

document.addEventListener('change',e=>{if(!e.target.dataset.noteCheck)return;const add=$('[data-action="collect-selected"]');if(add)add.disabled=searchBusy()||!ui.selected.size;const all=$('#all-notes'),rows=visibleCards();if(all){all.checked=rows.length>0&&rows.every(n=>ui.selected.has(n.id));all.indeterminate=ui.selected.size>0&&!all.checked;}});
