'use strict';
// Return from execution history without discarding the originating workspace.
let taskOrigin=null;
function rememberTaskOrigin(target){
  taskOrigin={tab,scroll:window.scrollY,filter:{...filter},leadPage,leadDetailId,leadFilterKey,
    focus:target?.dataset?{action:target.dataset.action,id:target.dataset.id}:null,
    fields:[...document.querySelectorAll('#content input[id],#content select[id]')].map(e=>({id:e.id,value:e.value,checked:e.checked}))};
  history.pushState({xhsTaskView:true},'');
  requestAnimationFrame(()=>{if(tab==='jobs')window.scrollTo(0,0);});
}
function returnFromTasks(){
  const source=taskOrigin;taskOrigin=null;
  if(!source){tab='overview';render();return;}
  tab=source.tab;Object.assign(filter,source.filter);leadPage=source.leadPage;leadDetailId=source.leadDetailId;leadFilterKey=source.leadFilterKey;
  render();for(const f of source.fields){const e=document.getElementById(f.id);if(e){e.value=f.value;if(e.type==='checkbox')e.checked=f.checked;}}
  requestAnimationFrame(()=>{
    const focus=[...document.querySelectorAll('[data-action]')].find(e=>source.focus&&e.dataset.action===source.focus.action&&e.dataset.id===source.focus.id);
    focus?.focus({preventScroll:true});window.scrollTo(0,source.scroll);
  });
}
const beforeTaskReturnJobs=jobs;
jobs=function(){const label=taskOrigin?(taskOrigin.tab==='leads'&&taskOrigin.leadDetailId?'客户详情':title[taskOrigin.tab]||'来源页面'):'工作台';return `<div class="task-return-bar">${button('返回'+label,'local-task-back')}<span>任务记录 · 查看执行结果后可返回原位置</span></div>`+beforeTaskReturnJobs();};
window.addEventListener('click',e=>{
 const b=e.target.closest('[data-action],button[data-tab]');if(!b)return;
 if(b.dataset.action==='local-task-back'){
  e.preventDefault();e.stopImmediatePropagation();
  // Restore immediately. A hash update while opening a task can replace the
  // pushed history entry, so waiting only for popstate can leave this button inert.
  if(history.state?.xhsTaskView)history.replaceState(null,'',location.pathname+location.search);
  returnFromTasks();return;
 }
 if(tab!=='jobs'&&(b.dataset.action==='view-job'||b.dataset.action==='tab'&&b.dataset.id==='jobs'||b.dataset.tab==='jobs'))rememberTaskOrigin(b);
},true);
window.addEventListener('popstate',()=>{if(taskOrigin)returnFromTasks();});

// Raw comment library: local evidence and analysis; communication stays in customer details.
const libraryView={q:'',source:'',region:'',kind:'',images:'',category:'',reply:'',dm:'',follow:'',analysis:false,drill:'',selected:'',scroll:0,focusId:''};
let libraryTimer;
const libraryContext=()=>({note,region:regionOf,channel:channelLabel,follow:contactLatest,now:Date.now()});
function libraryRows(){leadProgressIndex=buildLeadProgress();const ctx=libraryContext();return XhsLocal.filterComments(scopedRows(libraryBatch),libraryView,ctx).filter(c=>XhsLocal.actionMatch(c,libraryView.drill,ctx));}
function librarySelect(label,key,values){return `<label>${label}<select id="lib-${key}"><option value="">不限</option>${values.map(v=>`<option value="${esc(v)}" ${libraryView[key]===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;}
function libraryAnalysis(rows){
 const a=XhsLocal.analyze(rows,libraryContext());
 const groups=(label,key,entries)=>`<section><h4>${label}</h4><div class="library-breakdown">${entries.sort((a,b)=>b[1]-a[1]).map(([value,count])=>`<button data-action="lib-stat" data-key="${key}" data-id="${esc(value)}"><span>${esc(value)}</span><strong>${count}</strong></button>`).join('')||'<p class="tiny">当前范围无数据</p>'}</div></section>`;
 return `<section class="panel stack library-analysis" aria-label="当前筛选分析"><h3>当前结果统计</h3>
 <p class="tiny">仅统计本地当前筛选结果；分类沿用已保存判断，不新增AI情绪推断。用户按稳定ID去重，无ID按评论分别计数。</p>
 <p class="library-summary"><strong>${a.comments}</strong> 条评论 · <strong>${a.users}</strong> 位用户 · <strong>${a.posts}</strong> 篇作品</p>
 ${coverageReport(rows)}
 <div class="library-analysis-grid">${groups('历史分类（评论数）','category',a.categories)}${groups('评论区属地（评论数）','region',a.regions)}</div>
 <section><h4>下一步处理（去重用户数）</h4><div class="library-action-stats">${a.actions.map(([label,count,key])=>`<button data-action="lib-drill" data-id="${key}" aria-pressed="${libraryView.drill===key}">${label}<strong>${count}</strong></button>`).join('')}</div><p class="tiny">点击统计筛出对应评论；同一用户可能有多条匹配评论。</p></section>
 <section><h4>来源作品与历史需求标记</h4><div class="table-wrap"><table><thead><tr><th>作品</th><th>评论数</th><th>历史标为有需求的人数</th><th>操作</th></tr></thead><tbody>${a.notes.map(n=>`<tr><td>${esc(note(n.id)?.title||'来源未记录')}</td><td>${n.total}</td><td>${n.demand}</td><td>${button('查看评论','lib-source',n.id)}</td></tr>`).join('')||'<tr><td colspan="4">没有匹配数据</td></tr>'}</tbody></table></div></section></section>`;
}
function libraryThumbnail(c){
 const source=c.image_urls?.[0];if(!source)return '';
 const saved=c.image_screenshots?.[source]||(c.image_results?.[source]?.status==='saved'?c.image_results[source]:null);
 return `${saved?.url?.startsWith('/assets/')?`<img class="library-thumb" src="${esc(saved.url)}" alt="评论图片缩略图" loading="lazy">`:''}<span class="tiny">${c.image_urls.length} 张评论图片 · 详情中打开</span>`;
}
function libraryAuthorName(c,place){
 const name=esc(c.user||'昵称未记录');
 if(!c.user_id||!state.authors?.some(a=>a.id===c.user_id))return `<strong>${name}</strong>`;
 return `<button type="button" class="lead-name" data-action="user-open" data-id="${esc(c.user_id)}" data-origin="${place}-${esc(c.id)}" aria-label="查看${name}的作者档案" title="查看作者档案">${name}</button>`;
}
function libraryCard(c){
 const selected=c.id===libraryView.selected;
 return `<article class="flow-card comment-card ${selected?'selected':''}">
  <div class="flow-heading">
   ${libraryAuthorName(c,'card')}
   <span class="badge">${esc(c.category||'待判断')}</span>
  </div>
  <p class="tiny">IP 属地 · ${esc(regionOf(c))}</p>
  <p class="library-excerpt">${esc(c.text||'图片评论')}</p>
  ${libraryThumbnail(c)}
  <div class="flow-source"><p class="library-excerpt">${esc(note(c.note_id)?.title||'来源未记录')}</p>
   <p class="tiny">${esc(c.kind)} · ${esc(c.displayed_time||'时间未记录')}</p></div>
  <p class="tiny">评论：${esc(channelLabel(c,'reply'))} · 私信：${esc(channelLabel(c,'dm'))}</p>
  <div class="flow-actions">${button('评论详情','lib-detail',c.id)}${originalLink(c)}</div>
 </article>`;
}
function libraryDetail(c){
 const work=note(c.note_id);return `<article class="panel stack library-detail"><div class="split"><h3 tabindex="-1" id="library-detail-title">评论详情</h3>${button('返回评论列表','lib-back')}</div>
 <div>${libraryAuthorName(c,'detail')}</div><p class="tiny">${esc(regionOf(c))} · ${esc(c.kind)} · ${esc(c.displayed_time||'时间未记录')}</p><p class="lead-full-text">${esc(c.text||'图片评论')}</p>${commentImages(c)}
 <p>来源：${esc(work?.title||'未记录')} · ${originalLink(c)}</p><p>历史分类：${esc(c.category||'待判断')} · ${esc(c.reason||'尚无判断依据')}</p>
 <p>评论回复：${esc(channelLabel(c,'reply'))} · 私信：${esc(channelLabel(c,'dm'))}</p>
 <div class="row">${button('跟进这条评论','lib-customer',c.id,'primary')}</div></article>`;
}
libraryPage=function(){
 const rows=libraryRows();const max=Math.max(1,Math.ceil(rows.length/50));libraryPageNumber=Math.max(1,Math.min(max,libraryPageNumber));const page=rows.slice((libraryPageNumber-1)*50,libraryPageNumber*50);const selected=rows.find(c=>c.id===libraryView.selected);
 const filtered=!!libraryBatch||['q','source','region','kind','images','category','reply','dm','follow','drill'].some(k=>libraryView[k]);
 const scope=scopedRows(libraryBatch);const sources=[...new Set(scope.map(c=>c.note_id))];
 return `<div class="stack"><form id="lib-filter-form" class="panel stack"><div class="library-filter-grid"><label>搜索昵称、评论或作品<input id="lib-query" value="${esc(libraryView.q)}" placeholder="搜索本地原始评论"></label>${batchSelect('lib-batch',libraryBatch)}</div>
 <div class="library-filter-grid"><label>来源作品<select id="lib-source"><option value="">不限</option>${sources.map(id=>`<option value="${esc(id)}" ${libraryView.source===id?'selected':''}>${esc(note(id)?.title||'未记录')}</option>`).join('')}</select></label>
 ${librarySelect('IP属地','region',[...new Set(scope.map(regionOf))].sort())}${librarySelect('评论类型','kind',['一级评论','回复评论'])}${librarySelect('评论图片','images',['有图片','无图片'])}
 ${librarySelect('客户分类','category',[...new Set(scope.map(c=>c.category||'待判断'))])}${librarySelect('评论回复进度','reply',leadProgressLabels)}${librarySelect('私信进度','dm',leadProgressLabels)}${librarySelect('沟通跟进','follow',['待跟进','等对方回应','待我回复','到期跟进','已结束','停止联系'])}</div>
 ${filtered?'<div><button type="button" data-action="lib-clear">清除筛选</button></div>':''}</form>
 <div class="row" aria-label="评论结果操作"><button type="button" data-action="lib-analyze" aria-expanded="${libraryView.analysis}">${libraryView.analysis?'收起统计':'查看结果统计'}</button><button type="button" data-action="lib-purpose" ${rows.length?'':'disabled'}>按目标分析当前结果（${rows.length} 条）</button>${button('历史分析报告','lib-reports')}${button(filtered?'导出筛选结果':'导出全部评论','lib-export')}</div>
 ${libraryView.analysis?libraryAnalysis(rows):''}
 ${libraryView.drill?`<div class="library-drill">分析下钻：${esc({'demand-undrafted':'有需求且未拟评论',saved:'已有文案',waiting:'待我回复',due:'到期跟进'}[libraryView.drill])} ${button('取消下钻','lib-undrill')}</div>`:''}
 <div class="library-workspace ${selected?'has-detail':''}"><section class="panel stack library-list"><div class="split"><span role="status">当前匹配 ${rows.length} 条</span></div>
 <div class="card-flow comment-card-flow">${page.map(libraryCard).join('')||'<p class="flow-empty">暂无匹配评论，可清除筛选或切换批次。</p>'}</div>
 ${max>1?`<nav class="row" aria-label="评论库分页"><button data-action="lib-page" data-id="-1" ${libraryPageNumber===1?'disabled':''}>上一页</button><span>第 ${libraryPageNumber} / ${max} 页</span><button data-action="lib-page" data-id="1" ${libraryPageNumber===max?'disabled':''}>下一页</button></nav>`:''}</section>${selected?libraryDetail(selected):''}</div></div>`;
};
function applyLibraryFields(){
 libraryView.q=$('#lib-query').value.trim();for(const key of ['source','region','kind','images','category','reply','dm','follow'])libraryView[key]=$('#lib-'+key).value;
 libraryBatch=$('#lib-batch').value;libraryView.drill='';libraryView.selected='';libraryPageNumber=1;
}
function libraryExport(){
 const rows=[['用户','用户ID','评论','属地','来源作品','原帖','分类','评论回复','私信','本地ID','类型','所属主评论序号','时间地区原文','判断依据','跟进状态','图片备注'],...libraryRows().map(c=>[c.user,c.user_id,c.text,regionOf(c),note(c.note_id)?.title,note(c.note_id)?.url,c.category,channelLabel(c,'reply'),channelLabel(c,'dm'),c.id,c.kind,c.parent_seq,c.displayed_time,c.reason,c.stage,c.media_note])];
 const cell=v=>'"'+String(/^[\s]*[=+@-]/.test(String(v??''))?"'"+v:v??'').replaceAll('"','""')+'"';
 const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='评论库-当前筛选.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
let libraryCustomerReturn=null;
const beforeLibraryLeadDetail=leadDetail;
leadDetail=function(c){const page=beforeLibraryLeadDetail(c);return libraryCustomerReturn?page.replace(button('返回列表','lead-back'),button('返回评论库','lib-return-customer')+button('返回列表','lead-back')):page;};
window.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]'),a=b?.dataset.action,id=b?.dataset.id;if(!a?.startsWith('lib-'))return;e.preventDefault();e.stopImmediatePropagation();
 if(['lib-purpose','lib-analyze','lib-export'].includes(a)&&$('#lib-query').value.trim()!==libraryView.q){
  clearTimeout(libraryTimer);applyLibraryFields();render();
 }
 if(a==='lib-purpose'){const group=collectionGroups().find(g=>g.id===libraryBatch);openPurposeDialog(libraryRows(),[group?collectionBatchName(group):'评论库',libraryView.source?note(libraryView.source)?.title:'',libraryView.q].filter(Boolean).join(' · '));return;}
 if(a==='lib-reports'){openPurposeHistory();return;}
 if(a==='lib-analyze')libraryView.analysis=!libraryView.analysis;
 if(a==='lib-clear'){libraryBatch='';Object.assign(libraryView,{q:'',source:'',region:'',kind:'',images:'',category:'',reply:'',dm:'',follow:'',drill:'',selected:''});libraryPageNumber=1;}
 if(a==='lib-page'){libraryPageNumber+=Number(id);libraryView.selected='';}
 if(a==='lib-stat'){libraryView[b.dataset.key]=id;libraryView.selected='';libraryView.drill='';libraryPageNumber=1;}
 if(a==='lib-source'){libraryView.source=id;libraryView.selected='';libraryView.drill='';libraryPageNumber=1;}
 if(a==='lib-drill'){libraryView.drill=libraryView.drill===id?'':id;libraryView.selected='';libraryPageNumber=1;}
 if(a==='lib-undrill')libraryView.drill='';
 if(a==='lib-detail'){libraryView.selected=id;libraryView.focusId=id;libraryView.scroll=window.scrollY;}
 if(a==='lib-back')libraryView.selected='';
 if(a==='lib-export'){libraryExport();notice('已导出当前评论筛选。');return;}
 if(a==='lib-customer'){
  if(typeof customerUserMode!=='undefined')customerUserMode=false;
  const c=comment(id);libraryCustomerReturn={filter:{...filter},page:leadPage,key:leadFilterKey,detail:leadDetailId,contact:contactFilter};
  Object.assign(filter,{q:'',source:c.note_id,category:'全部',stage:'全部',region:'全部地区',time:'全部时间',collectionBatch:libraryBatch,collectionJob:'',dedupe:false,replyProgress:'全部',dmProgress:'全部'});
  contactFilter='全部';activeCollectionIds=new Set((collectionGroups().find(g=>g.id===libraryBatch)?.jobs||[]).map(j=>j.id));leadPage=XhsLocal.pageFor(leadRows(),id,leadPageSize);leadFilterKey=JSON.stringify(filter);leadDetailId=id;tab='leads';
 }
 if(a==='lib-return-customer'){if(libraryCustomerReturn){Object.assign(filter,libraryCustomerReturn.filter);leadPage=libraryCustomerReturn.page;leadFilterKey=libraryCustomerReturn.key;leadDetailId=libraryCustomerReturn.detail;contactFilter=libraryCustomerReturn.contact;}libraryCustomerReturn=null;tab='library';}
 render();
 if(a==='lib-detail')$('#library-detail-title')?.focus();
 if(a==='lib-customer')$('#lead-detail-heading')?.focus();
 if(['lib-back','lib-return-customer'].includes(a)){const target=[...document.querySelectorAll('[data-action="lib-detail"]')].find(x=>x.dataset.id===libraryView.focusId);target?.focus({preventScroll:true});window.scrollTo(0,libraryView.scroll);}
},true);
document.addEventListener('submit',e=>{if(e.target.id!=='lib-filter-form')return;e.preventDefault();clearTimeout(libraryTimer);applyLibraryFields();render();});
document.addEventListener('change',e=>{
 if(!e.target.id?.startsWith('lib-')||e.target.id==='lib-query')return;
 const batchChanged=e.target.id==='lib-batch';applyLibraryFields();if(batchChanged){libraryView.source='';libraryView.region='';}render();
});
document.addEventListener('input',e=>{if(e.target.id!=='lib-query')return;clearTimeout(libraryTimer);libraryTimer=setTimeout(()=>{if(tab!=='library'||!$('#lib-query'))return;const pos=$('#lib-query').selectionStart;applyLibraryFields();render();$('#lib-query')?.focus();$('#lib-query')?.setSelectionRange(pos,pos);},280);});
if(state)render();
