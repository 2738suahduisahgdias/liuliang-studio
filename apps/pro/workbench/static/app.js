const workspaceClock = new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'numeric',day:'numeric',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function readableTime(value){
  if (!value) return '时间未记录';
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '时间未记录';
  const parts = Object.fromEntries(workspaceClock.formatToParts(date).map(({type,value})=>[type,value]));
  return parts.year+'年'+parts.month+'月'+parts.day+'日 '+parts.hour+':'+parts.minute;
}

'use strict';
let state, tab='overview', filter={q:'',category:'全部',stage:'全部'};
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title={overview:'工作概览',notes:'笔记与采集',leads:'客户线索',drafts:'回复审核',jobs:'执行队列',settings:'账号设置'};
const status={waiting:'待开始采集',partial:'部分完成',queued:'等待执行器',paused:'已暂停',uncertain:'发送结果待核实',running:'执行中',verification:'等待扫码验证',done:'已完成',failed:'未完成',cancelled:'已撤回',draft:'待审核',approved:'已入队，待执行',sent:'发送成功'};
const note=id=>state.notes.find(n=>n.id===id);
const comment=id=>state.comments.find(c=>c.id===id);
const button=(text,action,id='',cls='')=>`<button class="${cls}" data-action="${action}" data-id="${esc(id)}">${text}</button>`;
const opts=(items,value)=>items.map(x=>`<option ${x===value?'selected':''}>${esc(x)}</option>`).join('');
let noticePage='',noticeTimer;
function clearNotice(){const box=$('#notice');if(box){box.replaceChildren();box.className='notice';}clearTimeout(noticeTimer);noticePage='';}
const notice=text=>{if(!text){clearNotice();return;}const box=$('#notice');if(!box)return;clearTimeout(noticeTimer);noticePage=tab;box.className='notice';box.replaceChildren();const message=document.createElement('span');message.textContent=text;const close=document.createElement('button');close.type='button';close.textContent='关闭提示';close.setAttribute('aria-label','关闭提示');close.addEventListener('click',clearNotice);box.append(message,close);noticeTimer=setTimeout(clearNotice,45000);};
async function api(action,data){const r=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1'},body:JSON.stringify(data)});const v=await r.json();if(!r.ok)throw Error(v.error||'操作失败');return v;}
async function load(){const r=await fetch('/api/state');if(!r.ok)throw Error('读取本地数据失败');state=await r.json();render();}
function metric(label,value,sub){return `<section class="panel"><div class="muted">${label}</div><div class="metric">${value}</div><div class="tiny">${sub}</div></section>`;}
function draftDelivery(d, kind) {
  const job = [...state.jobs].reverse().find(item => item.kind === kind && item.draft_id === d.id);
  const channel = kind === 'reply' ? '评论' : '私信';
  const receipt = [...state.receipts].reverse().find(item =>
    item.comment_id === d.comment_id && item.status === 'sent' &&
    (item.channel === channel || (kind === 'reply' && !item.channel)));
  if (receipt) return `<details class="delivery-receipt"><summary>已发送 · 查看回执</summary>
    <p>${esc(receipt.account)} · ${esc(readableTime(receipt.at))} · ${esc(receipt.evidence)}</p>
    ${job ? button('查看执行记录','view-job',job.id) : ''}</details>`;
  if (!job) return '';
  return `<div class="row"><span class="badge">${esc((job.status==='queued'?'已入队 · 等待执行器':status[job.status]) || job.status)}</span>
    <span>${esc(job.result || '')}</span>${button('查看执行记录','view-job',job.id)}</div>`;
}
const reviewedDraft = {reply:'',dm:''};
function draftReview(drafts, kind, editor) {
  if (!drafts.length) return '<p class="panel empty">暂无草稿，可从客户页选择线索生成。</p>';
  const selected = drafts.find(d => d.id === reviewedDraft[kind]) || drafts.find(d => d.status === 'draft') || drafts[0];
  const items = drafts.map(d => {
    const name = comment(d.comment_id)?.user || '未记录用户';
    const label = esc(status[d.status] || d.status);
    return `<button data-action="review-draft" data-kind="${kind}" data-id="${esc(d.id)}" aria-pressed="${d.id === selected.id}">${esc(name)} <span class="tiny">${label}</span></button>`;
  }).join('');
  return `<div class="draft-review"><section class="panel draft-review-list" aria-label="待审核与历史草稿">${items}</section>${editor(selected)}</div>`;
}
function replyDraftList(){return `<div class="stack">${draftReview(state.drafts,'reply',d=>{const c=comment(d.comment_id);return `<article class="panel stack"><div class="split"><h2>回复 ${esc(c.user)}</h2><span class="badge">${status[d.status]||esc(d.status)}</span></div><p>原评论：${esc(c.text)}</p><p class="tiny">${esc(note(c.note_id)?.title)} · ${esc(d.method)}</p><label>公开回复正文<textarea id="draft-${d.id}" maxlength="500" ${d.status!=='draft'?'disabled':''}>${esc(d.body)}</textarea></label>${d.status==='draft'?`<div class="row">${button('保存修改','save-draft',d.id)}${button('确认此内容并加入发送队列','approve',d.id,'primary')}</div>`:draftDelivery(d,'reply')}</article>`;})}<section class="panel stack"><h2>真实发送记录</h2>${state.receipts.map(r=>`<article><div class="split"><strong>${esc(comment(r.comment_id)?.user||r.comment_id)}</strong><span class="badge good">${status[r.status]}</span></div><p class="receipt">${esc(r.body)}</p><p class="tiny">${esc(r.account)} · ${esc(readableTime(r.at))} · ${esc(r.evidence)}</p></article>`).join('')}</section></div>`;}
function instruction(){const ids=state.jobs.filter(j=>j.status==='queued').map(j=>j.id);return `请执行本地小红书MVP队列：${ids.join('、')||'（暂无待执行任务）'}。项目路径：${state.local_paths?.root||'当前安装目录'}。先读取 WORKFLOW.txt 和 worker.py，再用 CUA 操作真实浏览器。搜索/采集可直接执行；仅发送状态为approved且内容与队列一致的回复，发送前核对账号、目标和重复记录；遇到扫码验证暂停并回写verification。每项结果回写本地数据库，不把提交视为成功。私信不测试。`;}
let jobView='all';
let jobPage=1,jobDetailId='';
const jobPageSize=20;
const jobFilters={
  all:()=>true,
  active:j=>['queued','running','waiting'].includes(j.status),
  attention:j=>['paused','verification','uncertain','failed','partial'].includes(j.status),
  finished:j=>['done','cancelled'].includes(j.status)
};
function jobSubject(job) {
  if(job.kind==='merchant-read')return job.merchant_name||job.platform+'门店页';
  if(job.kind==='note-count')return job.title||note(job.note_id)?.title||'作品互动数';
  if (job.kind==='collect') return note(job.value?.match(/\/([a-f0-9]{24})(?:[/?#]|$)/)?.[1])?.title || '单篇作品';
  if (['prepare-creator','publish'].includes(job.kind)) return state.contents?.find(c=>c.id===(job.content_id||job.value))?.title || '图文草稿';
  if (['reply','dm'].includes(job.kind)) return comment(job.target?.comment_id || job.value)?.user || job.target?.user || '已确认的回复对象';
  if (job.kind==='author') return state.authors?.find(a=>a.id===job.value)?.name || '作者资料';
  return job.value;
}
function jobNext(job) {
  if (job.status==='verification') return '在执行浏览器完成验证后，回到这里恢复。';
  if (job.status==='uncertain'||job.send_attempted && job.status==='failed') return '恢复只核对回执，避免重复发送。';
  if (job.status==='partial') return '已有部分评论，可查看结果或恢复采集。';
  if (job.status==='failed') return '打开详情核对错误后，再决定是否恢复。';
  if (job.status==='waiting') return '到作品页打开待采集，点击开始本轮。';
  if (job.status==='queued') {
    if(!state.executor?.connected)return '执行器未连接，请查看配对说明。';
    if(!state.executor.enabled)return '自动执行已暂停，可在账号页开启。';
    if(state.executor?.verification_job_id)return '等待账号验证完成。';
    const active=state.jobs.filter(j=>j.status==='running');
    if(active.some(j=>j.kind==='note-count')&&(job.detail_only||job.kind==='search'))return '等当前这篇互动数读完，优先执行'+taskName(job)+'。';
    if(job.kind==='collect'&&!job.detail_only&&state.collection_next_at>Date.now()/1000)return '下一篇最早可在 '+new Date(state.collection_next_at*1000).toLocaleTimeString()+' 开始。';
    if(active.length&&['reply','dm','publish','account'].includes(job.kind))return '等待浏览器任务结束，再单独执行'+taskName(job)+'。';
    return '等待执行器领取任务。';
  }
  return '';
}
function taskName(job){
  if(job.detail_only)return '读取克隆图文';
  return ({search:job.search_only?'搜索作品':'历史搜索采集',collect:'采评论','note-count':job.metric_keys?'补全互动数':'补全评论数','merchant-read':'读取门店资料',reply:'回复评论',dm:'发送私信',publish:'发布图文','prepare-creator':'填写小红书创作页',account:'同步账号',author:'读取作者资料'})[job.kind]||'执行任务';
}
function taskQueueSummary(){
  const running=state.jobs.filter(j=>j.status==='running');
  const verify=state.executor?.verification_job_id;
  const next=state.jobs.filter(j=>j.status==='queued');
  const details=running.map(j=>{
    let progress=j.result||'浏览器正在执行';
    if(j.collection_batch_id&&j.kind==='collect'&&!j.detail_only){
      const batch=state.jobs.filter(x=>x.collection_batch_id===j.collection_batch_id&&x.kind==='collect'&&!x.detail_only);
      progress='第 '+(batch.indexOf(j)+1)+' / '+batch.length+' 篇 · '+progress;
    }
    return '<li><strong>'+esc(taskName(j))+'</strong> · '+esc(jobSubject(j)||'')+'<div class="tiny">'+esc(progress)+'</div></li>';
  }).join('');
  return '<section class="panel stack" aria-label="浏览器执行进度"><div class="split"><h2>正在执行 '+running.length+' 项</h2><span>'+next.length+' 项排队</span></div>'+
    (details?'<ul>'+details+'</ul>':'')+
    (state.executor?.connected&&!state.executor.parallel_ready?'<p class="tiny">当前插件按单任务执行。重载 0.5.12 或更高版本后，采评论时可同时搜索或读取克隆图文。</p>':'')+
    (verify?'<div class="row">账号需要验证，新网页任务已暂停。'+button('查看验证任务','view-job',verify)+'</div>':'')+
    '<div class="row"><span>'+ (state.executor?.connected?'执行器已连接':'执行器未连接')+' · '+executorModeText(state.executor)+'</span>'+button('连接设置','tab','settings')+'</div></section>';
}
function jobs(){
const matching=state.jobs.filter(jobFilters[jobView]).reverse();
const filters=Object.entries({all:'全部',active:'执行与排队',attention:'待处理',finished:'已结束'}).map(([key,label])=>`<button data-action="filter-jobs" data-id="${key}" aria-pressed="${key===jobView}">${label}</button>`).join('');
const totalPages=Math.max(1,Math.ceil(matching.length/jobPageSize));jobPage=Math.min(Math.max(1,jobPage),totalPages);
const selected=matching.find(j=>j.id===jobDetailId);
if(selected)return `<div class="stack job-history">${taskQueueSummary()}<div class="row"><button data-action="job-detail-back">← 返回任务列表</button><span class="tiny">${esc(taskName(selected))} · ${esc(jobSubject(selected))}</span></div><article class="panel stack job-detail" id="job-${esc(selected.id)}" tabindex="-1"><div class="split"><h2>${esc(taskName(selected))}</h2><span class="badge">${status[selected.status]||esc(selected.status)}</span></div><p><strong>${esc(jobSubject(selected))}</strong></p>${selected.kind==='collect'&&!selected.detail_only&&selected.status==='running'
    ? `<progress aria-label="采集进度" value="${selected.comment_ids?.length||0}" max="${selected.comment_limit||50}"></progress>` : ''}${selected.body?`<p class="receipt">${esc(selected.body)}</p>`:''}<p>${esc(selected.result)}</p>${jobNext(selected)?`<p class="tiny">${esc(jobNext(selected))}</p>`:''}
    ${selected.status==='queued'&&!state.executor?.connected?'<a href="/help#connection">查看配对说明</a>':''}
    ${selected.kind==='collect'&&selected.comment_ids?.length?button('查看本批线索','workspace-batch-lead',collectionBatchKey(selected)):''}${selected.analysis_status?`<p class="tiny">客户分析：${esc(selected.analysis_result||selected.analysis_status)}</p>`:""}<p class="tiny">${selected.kind==='collect'&&selected.collection_batch_id?esc(collectionBatchName(collectionGroups().find(g=>g.id===selected.collection_batch_id)))+' · ':''}更新于 ${esc(readableTime(selected.updated_at||selected.at))}</p><div class="row">${['queued','running'].includes(selected.status)?button('暂停','pause-job',selected.id):''}${['paused','verification','failed','uncertain','partial'].includes(selected.status)?button(selected.send_attempted?'核对发送结果（不重发）':'恢复','resume-job',selected.id):''}${!['done','cancelled'].includes(selected.status)?button('停止','stop-job',selected.id):''}</div></article></div>`;
return `<div class="stack job-history">${taskQueueSummary()}<div class="row" aria-label="按任务状态筛选">${filters}</div><p class="tiny">共 ${matching.length} 项 · 每页 ${jobPageSize} 项</p>${matching.length?matching.slice((jobPage-1)*jobPageSize,jobPage*jobPageSize).map(j=>`<article class="panel job-summary" id="job-${esc(j.id)}"><div><h3>${esc(taskName(j))}</h3><p>${esc(jobSubject(j))}</p><small>${esc(readableTime(j.updated_at||j.at))}</small></div><div><span class="badge">${status[j.status]||esc(j.status)}</span>${['failed','partial','verification','paused','uncertain'].includes(j.status)&&j.result?`<small class="job-summary-result">${esc(j.result)}</small>`:''}${jobNext(j)?`<small>${esc(jobNext(j))}</small>`:''}</div>${button('查看详情','view-job',j.id)}</article>`).join(''):'<p class="panel empty">没有符合此状态的任务。</p>'}${totalPages>1?`<nav class="job-pagination" aria-label="任务分页"><span>第 ${jobPage} / ${totalPages} 页</span><button data-action="job-page" data-id="-1" ${jobPage===1?'disabled':''}>上一页</button><button data-action="job-page" data-id="1" ${jobPage===totalPages?'disabled':''}>下一页</button></nav>`:''}</div>`;}
function closeMobileMenu(){document.body.classList.remove('mobile-menu-open');$('#mobile-menu-toggle')?.setAttribute('aria-expanded','false');}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='mobile-menu-toggle'){const open=document.body.classList.toggle('mobile-menu-open');b.setAttribute('aria-expanded',String(open));return;}if(b.dataset.tab){tab=b.dataset.tab;closeMobileMenu();render();return;}if(b.id==='refresh'){const scroll=window.scrollY;try{await load();window.scrollTo(0,scroll);notice('已读取本地最新结果。');}catch(err){notice(err.message);}return;}const {action,id}=b.dataset;if(!action||['probe-cli','save-model','test-model'].includes(action))return;
if(action==='open-lead-draft'){
  const kind=b.classList.contains('dm')?'dm':'reply';
  reviewedDraft[kind]=id;ui.draftType=kind==='dm'?'messages':'replies';tab='drafts';render();return;
}
if(action==='lead-detail'||action==='lead-back'){
  const pane=$('#lead-table');
  if(action==='lead-detail'){
    leadReturn={id,scroll:window.scrollY};
    leadDetailId=id;
  }else leadDetailId='';
  pane.innerHTML=leadTable();
  if(action==='lead-detail')$('#lead-detail-heading')?.focus();
  else if(leadReturn){
    window.scrollTo(0,leadReturn.scroll);
    [...pane.querySelectorAll('[data-action="lead-detail"]')].find(x=>x.dataset.id===leadReturn.id)?.focus({preventScroll:true});
  }
  return;
}
if(action==='home-select'){
  homeSelection=id;ui.instruction=$('#instruction')?.value ?? ui.instruction;render();
  $('[data-action="home-select"][aria-pressed="true"]')?.focus();return;
}
if(action==='home-search-result'){
  const job=state.jobs.find(j=>j.id===id && j.kind==='search');
  if(!job)return;
  rememberSearchId(id);
  setSearchResultsHidden(false);
  Object.assign(ui,{searchId:id,worksScope:'search',searchRestored:false,noteQuery:'',logs:false,workQueueOpen:false});
  ui.selected.clear();tab='notes';render();$('#search-result-heading')?.focus();return;
}
if(action==='home-queue'){ui.workQueueOpen=true;tab='notes';render();return;}
if(action==='home-drafts'){ui.draftType='local';tab='drafts';render();return;}
if(action==='follow-up'){
  Object.assign(filter,{q:'',category:'全部',stage:'待跟进',region:'全部地区',time:'全部时间',source:'全部笔记',collectionBatch:'',collectionJob:'',dedupe:false});
  tab='leads';render();return;
}
if(action==='review-draft'){
  reviewedDraft[b.dataset.kind]=id;
  render();
  const item=[...document.querySelectorAll('[data-action="review-draft"]')].find(x=>x.dataset.id===id);
  item?.focus();
  return;
}
if(action==='filter-jobs'){
  jobView=id;
  jobPage=1;jobDetailId='';
  render();
  document.querySelector('[data-action="filter-jobs"][aria-pressed="true"]')?.focus();
  return;
}
if(action==='view-job'){
  if(!jobFilters[jobView](state.jobs.find(j=>j.id===id)||{}))jobView='all';
  const matching=state.jobs.filter(jobFilters[jobView]).reverse();
  jobPage=Math.floor(Math.max(0,matching.findIndex(j=>j.id===id))/jobPageSize)+1;
  jobDetailId=id;
  tab='jobs';
  render();
  const target=document.getElementById('job-'+id);
  target?.focus();
  return;
}
if(action==='job-detail-back'){
  const previous=jobDetailId;jobDetailId='';render();
  document.getElementById('job-'+previous)?.querySelector('[data-action="view-job"]')?.focus({preventScroll:true});
  return;
}
if(action==='job-page'){
  jobPage+=Number(id);render();
  document.querySelector('.job-pagination [data-action="job-page"]:not(:disabled)')?.focus({preventScroll:true});
  return;
}
if(action==='export-lead-filter'){
  const rows=[['昵称','评论','地区','时间','来源','分类','跟进状态','评论回复','私信'],
    ...leadRows().map(c=>[c.user,c.text,regionOf(c),c.displayed_time,note(c.note_id)?.title,c.category,c.stage,channelLabel(c,'reply'),channelLabel(c,'dm')])];
  const csvCell=value=>{
    let text=String(value??'');
    if (/^\s*[=+@-]/.test(text)) text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  };
  const csv='\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='客户-当前筛选.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  return;
}
if(action==='lead-page'){
  leadPage+=Number(id);
  $('#lead-table').innerHTML=leadTable();
  const nextButton=$('#lead-table [data-id="'+id+'"]:enabled')||$('#lead-table [data-action="lead-page"]:enabled');
  nextButton?.focus();
  return;
}try{if(action==='tab'){tab=id;render();return;}if(action==='note-leads'){Object.assign(filter,{q:'',category:'全部',stage:'全部',region:'全部地区',time:'全部时间',source:id,dedupe:false,collectionBatch:'',collectionJob:''});leadDetailId='';ui.reply=null;tab='leads';render();return;}if(action==='copy-jobs'){await navigator.clipboard.writeText(instruction());notice('已复制，请粘贴到当前 Codex 对话执行。');return;}b.disabled=true;let payload={id};if(action==='search'){await api('job',{kind:'search',value:$('#search-query').value,limit:Number($('#search-limit').value)});tab='notes';}else if(action==='collect'){await api('job',{kind:'collect',value:$('#collect-url').value,limit:1});ui.task=false;tab='notes';}else if(action==='draft'){await api('draft',{comment_id:id});tab='drafts';}else if(['save-draft','approve'].includes(action)){payload.body=$('#draft-'+id).value;const selectedDraft=state.drafts.find(d=>d.id===id),targetComment=comment(selectedDraft.comment_id);if(action==='approve'&&!confirm(`渠道：公开评论\n账号：${state.account.name} (${state.account.id})\n渠道：公开评论\n回复对象：${targetComment.user}\n原评论：${targetComment.text}\n\n回复正文：${payload.body}\n\n确认当前完整内容并加入发送队列？`))return;await api(action,payload);}else if(action==='cancel'){await api('cancel',payload);}await load();notice(action==='approve'?'确认内容已锁定并加入队列，尚未发送。':'已保存到本地。');}catch(err){notice(err.message);}finally{b.disabled=false;}});
document.addEventListener('input',e=>{if(e.target.id==='lead-search'){filter.q=e.target.value;clearTimeout(leadSearchTimer);leadSearchTimer=setTimeout(()=>{if($('#lead-table'))$('#lead-table').innerHTML=leadTable();},130);}});
document.addEventListener('change',async e=>{if(e.target.id==='lead-category'||e.target.id==='lead-stage'){filter[e.target.id==='lead-category'?'category':'stage']=e.target.value;$('#lead-table').innerHTML=leadTable();}else if(e.target.dataset.stage){try{await api('lead',{id:e.target.dataset.stage,stage:e.target.value});state=await (await fetch('/api/state')).json();notice('跟进状态已保存。');}catch(err){notice(err.message);}}});
load().catch(e=>{ $('#content').textContent='暂时无法显示工作台。'; notice(e.message+'。请点击刷新结果重试。'); });

// Approved Demo layout, backed by the existing local API.
const ui={query:'',searchRestored:true,limit:3,selected:new Set(),noteQuery:'',logs:false,task:false,reply:null,plan:false,instruction:'',draftType:'replies'};
Object.assign(title,{overview:'工作台',notes:'作品',leads:'客户',drafts:'草稿',settings:'账号',jobs:'任务记录'});
const subtitles={overview:'开始一次搜索，或继续处理手上的任务',notes:'搜索作品、采集客户并回查原文',leads:'评论用户与来源，筛选后逐条沟通',drafts:'回复审核、内容草稿与发送记录',settings:'浏览器账号与模型配置',jobs:'查看真实执行状态'};
const originalDrafts= replyDraftList;
function executorModeText(e){return !e?.enabled?'自动执行已暂停':e.connected?'自动执行已开启':'自动执行已开启，等待扩展连接';}
function taskHandoff(){const e=state.executor||{},pending=state.jobs.filter(j=>j.status==='queued'),running=state.jobs.filter(j=>j.status==='running'),attention=state.jobs.filter(j=>['paused','verification','uncertain'].includes(j.status));return `<div class="taskbar split"><span>执行器${e.connected?'已连接':'未连接'} · ${executorModeText(e)} · ${running.length} 项执行中 · ${pending.length} 项排队${attention.length?` · ${attention.length} 项待处理`:""}</span><div class="row">${button('查看进度','tab','jobs')}${button('连接设置','tab','settings')}${e.connected?'':'<a href="/help#connection">配对说明</a>'}</div></div>`;}
function taskForm(){return ui.task?`<section class="inline-reply stack"><div class="split"><h3>新建任务</h3>${button('关闭','close-new-task')}</div><label>单篇笔记链接<input id="collect-url" placeholder="粘贴完整小红书笔记链接"></label><div>${button('采集笔记评论','collect','','primary')}</div></section>`:'';}
let homeSelection = 'follow';
function overview() {
  const follow = typeof XhsLocal==='undefined'?[]:XhsLocal.followupPeople(state);
  const localDrafts = Object.values(state.workspace_drafts || {}).filter(d=>d.mode===workspaceMode);
  const replyCount = localDrafts.filter(d=>d.channel==='comment').length;
  const dmCount = localDrafts.filter(d=>d.channel==='dm').length;
  const waiting = state.jobs.filter(j=>j.kind==='collect'&&!j.detail_only&&j.status==='waiting');
  const uncertain = state.jobs.filter(j=>j.status==='uncertain').slice().reverse();
  const latest = [...state.jobs].reverse().filter(j=>j.status!=='cancelled').slice(0,4);
  const sections = [
    ['follow','客户待跟进',follow.length,'目前没有待跟进的线索。',follow[0] ? '最近线索 · '+follow[0].name : '',button('打开待跟进客户','follow-up')],
    ['draft','已保存文案',replyCount+dmCount,'目前没有已保存的回复或私信文案。',replyCount+' 条评论回复 · '+dmCount+' 条私信',button('查看文案','home-drafts',replyCount?'replies':'messages')],
    ['collect','作品待采集',waiting.length,'从作品搜索结果选择要采集评论的作品。',waiting[0] ? '队首作品 · '+jobSubject(waiting[0]) : '',button('查看待采集队列','home-queue')],
    ['verify','结果待核实',uncertain.length,'目前没有待核实的执行结果。',uncertain[0] ? (jobSubject(uncertain[0])||'执行任务')+' · '+(uncertain[0].result||'等待回执') : '',uncertain[0]?button('查看对应任务','view-job',uncertain[0].id):button('查看任务记录','tab','jobs')]
  ];
  const selected = sections.find(item=>item[0]===homeSelection) || sections[0];
  const e=state.executor || {};
  const search = state.jobs.find(j=>j.id===ui.searchId) || [...state.jobs].reverse().find(j=>j.kind==='search');
  return `<div class="home-workspace stack">
    <div class="home-connection row"><strong>${e.connected?'执行器已连接':'执行器未连接'}</strong>
    <span class="tiny">${executorModeText(e)}</span>
    ${button('连接设置','tab','settings')}${e.connected?'':'<a href="/help#connection">配对与排查</a>'}</div>
    <section class="panel stack"><div class="split"><h3>搜索作品</h3>
      ${search ? button('继续查看上次搜索','home-search-result',search.id) : ''}</div>
      ${searchInputs()}<div>${button('搜索小红书','search','','primary')}</div></section>
    <section class="panel stack"><h3>待处理</h3><div class="home-inbox">
      <div class="home-inbox-list" aria-label="待办分类">${sections.map(([id,label,count])=>`<button data-action="home-select" data-id="${id}" aria-pressed="${id===selected[0]}"><span>${label}</span><strong>${count}</strong></button>`).join('')}</div>
      <div class="home-plan stack" aria-live="polite"><h3>${selected[1]}</h3><p>${esc(selected[2]?selected[4]:selected[3])}</p><div>${selected[5]}</div></div>
    </div></section>
    <section class="panel stack"><div class="split"><h3>最近进度</h3>${button('查看任务记录','tab','jobs')}</div>
      ${latest.map(j=>`<div class="home-recent split"><div><strong>${esc(jobSubject(j)||'执行任务')}</strong><p class="tiny">${esc(j.result||'等待执行')}</p></div><div class="row"><span class="badge">${esc(status[j.status]||j.status)}</span>${button('详情','view-job',j.id)}</div></div>`).join('')||'<p class="muted">还没有执行记录。</p>'}
    </section></div>`;
}
function searchInputs(){return `<div class="tools"><label>搜索关键词<input id="search-query" value="${esc(ui.query)}" maxlength="120"></label><label class="short">结果上限<input id="search-limit" type="number" min="1" max="10" value="${ui.limit}"></label></div>`;}
function visibleCards(){return state.notes.filter(n=>(n.title+n.author+n.id).includes(ui.noteQuery));}
function cards(){return visibleCards().map(n=>`<article class="note-card"><div class="note-cover"><small>笔记摘要 · 封面尚未采集</small><b>${esc(n.title)}</b><small>${esc(n.author)}</small></div><div class="note-info"><label class="check"><input type="checkbox" data-note-check="${esc(n.id)}" ${ui.selected.has(n.id)?'checked':''}><h3>${esc(n.title)}</h3></label><div class="split tiny"><span>${esc(n.author)}</span><span>采集于 ${esc(readableTime(n.collected_at))}</span></div><div class="split tiny"><span>已读取 ${n.collected_count} 条</span><span>页面评论 ${n.displayed_count??'未知'}</span></div><a class="button" target="_blank" rel="noopener noreferrer" href="${esc(n.url)}">打开原作品</a><button disabled title="图文克隆尚未接入">一键克隆 · 待接入</button><div class="row">${button('加入待采集','collect-card',n.id,'primary')}${button('查看客户','note-leads',n.id)}</div><details><summary>采集范围</summary><p class="tiny">${esc(n.coverage)}</p></details></div></article>`).join('')||'<p class="muted">没有匹配的作品</p>';}
function notes(){return `<div class="stack"><section class="panel stack">${searchInputs()}<div class="row">${button('搜索小红书','search','','primary')}<span id="work-queue-entry"></span>${button('查看进度 / 暂停','tab','jobs')}</div><details><summary>高级搜索</summary><div class="tools"><label>搜索排序<select disabled><option>综合</option></select></label><label>笔记类型<select disabled><option>全部</option></select></label><label>请求间隔<input disabled value="由浏览器交互控制"></label></div><p class="tiny">排序与类型筛选尚未接入；当前每次处理 1–10 篇。</p></details><div class="split"><p class="tiny">真实浏览器会话 · 通过本地扩展执行</p>${button('管理账号','tab','settings')}</div></section>${taskHandoff()}<div class="row"><input class="card-filter" id="note-filter" value="${esc(ui.noteQuery)}" aria-label="筛选本次结果" placeholder="筛选本次结果：标题、作者或笔记 ID"><div class="tabs">${button('卡片','cards','',''+(!ui.logs?'active':''))}${button('日志','logs','',ui.logs?'active':'')}</div></div><div class="row"><label class="check"><input id="all-notes" type="checkbox" ${visibleCards().length&&visibleCards().every(n=>ui.selected.has(n.id))?'checked':''}>全选当前结果</label><span class="tiny">已选 <span id="selected-count">${ui.selected.size}</span> 篇</span><button disabled>下载图片包 · 待接入</button>${button('所选加入待采集','collect-selected')}</div>${ui.logs?`<div class="console">${esc(state.events.slice(-15).map(e=>readableTime(e.at)+' '+e.text).join('\n'))}</div>`:`<div class="note-cards" id="note-cards">${cards()}</div>`}</div>`;}
function replyEditor(){if(!ui.reply)return '';const d=state.drafts.find(d=>d.id===ui.reply);if(!d)return '';const c=comment(d.comment_id);return `<section class="inline-reply stack"><div class="split"><h3>回复评论 · ${esc(c.user)}</h3>${button('关闭','close-reply')}</div><p>原评论：${esc(c.text)}</p><p class="tiny">${esc(note(c.note_id).title)}</p><label>回复正文<textarea id="draft-${d.id}" ${d.status!=='draft'?'disabled':''}>${esc(d.body)}</textarea></label>${d.status==='draft'?`<div class="row">${button('保存草稿','save-draft',d.id)}${button('确认内容并加入发送队列','approve',d.id,'primary')}</div>`:`<p class="muted">${status[d.status]}</p>`}<p class="tiny">确认后保存到执行任务，浏览器核验成功才标记已发送。</p></section>`;}
const regionOf=c=>c.comment_region||c.comment_region_status||(String(c.displayed_time||'').match(/(?:北京|天津|上海|重庆|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|台湾|内蒙古|广西|西藏|宁夏|新疆|香港|澳门)$/)||['未显示'])[0];
Object.assign(filter,{region:'全部地区',time:'全部时间',source:'全部笔记',dedupe:false,collectionJob:null,collectionBatch:null});
const collectionBatchKey = j => j.collection_batch_id || j.id;
function commentInCollection(c) {
  const ids = c.collection_job_ids || [];
  if (filter.collectionJob) return ids.includes(filter.collectionJob);
  if (!filter.collectionBatch) return true;
  return ids.some(id => activeCollectionIds.has(id));
}
let activeCollectionIds = new Set();
const leadProgressLabels = ['未拟稿','待审核','文案已保存','已入队','执行中','已发送','失败','待核实','已暂停','需验证'];
let leadProgressIndex;
function buildLeadProgress() {
  const comments = new Map(state.comments.map(c=>[c.id,c]));
  const index = {reply:new Map(),dm:new Map()};
  const targets = new Map();
  const jobStatus = {queued:'已入队',running:'执行中',failed:'失败',uncertain:'待核实',paused:'已暂停',verification:'需验证'};
  const orders = {'待审核':1,'文案已保存':2,'已入队':3,'执行中':4,'已暂停':5,'需验证':5,'失败':5,'待核实':5,'已发送':6};
  const add = (kind, commentId, userId, event) => {
    const source = comments.get(commentId);
    const key = kind==='dm' ? userId || source?.user_id || commentId : commentId;
    if (!key) return;
    const items = index[kind].get(key) || [];
    items.push({...event,kind,commentId});
    index[kind].set(key,items);
  };
  for (const [kind, drafts] of [['reply',state.drafts],['dm',state.message_drafts]]) {
    for (const draft of drafts || []) {
      targets.set(kind+':'+draft.id,draft.comment_id);
      if (draft.status==='draft') add(kind,draft.comment_id,draft.user_id,{label:'待审核',at:draft.at,body:draft.body});
      if (draft.status==='approved') add(kind,draft.comment_id,draft.user_id,{label:'已入队',at:draft.approved_at||draft.at,body:draft.body});
    }
  }
  for (const draft of Object.values(state.workspace_drafts || {})) {
    if(draft.mode==='lead') add(draft.channel==='dm'?'dm':'reply',draft.comment_id,draft.user_id,
      {label:'文案已保存',at:draft.at,body:draft.body});
  }
  for (const job of state.jobs) {
    const label=jobStatus[job.status];
    if (!['reply','dm'].includes(job.kind) || !label) continue;
    const id=targets.get(job.kind+':'+job.draft_id)||job.target?.comment_id||(job.kind==='reply'?job.value:null);
    add(job.kind,id,job.target?.user_id || (job.kind==='dm'?job.value:null),
      {label,at:job.updated_at||job.at,jobId:job.id,body:job.body,detail:job.result});
  }
  for (const receipt of state.receipts || []) {
    if(receipt.status==='sent' && (!receipt.channel || ['评论','私信'].includes(receipt.channel))) {
      add(receipt.channel==='私信'?'dm':'reply',receipt.comment_id,receipt.user_id,
        {label:'已发送',at:receipt.at,body:receipt.body,detail:receipt.evidence});
    }
  }
  for (const map of Object.values(index)) {
    for (const items of map.values()) items.sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0) ||
      (orders[b.label]||0)-(orders[a.label]||0) || Number(!!b.jobId)-Number(!!a.jobId));
  }
  return index;
}
function channelEvents(c,kind){
  return leadProgressIndex[kind].get(kind==='dm'?(c.user_id||c.id):c.id) || [];
}
function channelLabel(c,kind){return channelEvents(c,kind)[0]?.label || '未拟稿';}
function leadProgressOptions(value){return opts(['全部',...leadProgressLabels],value||'全部');}
function leadRows(){leadProgressIndex=buildLeadProgress();let list=state.comments.filter(c=>commentInCollection(c)&&(filter.category==='全部'||c.category===filter.category)&&(!filter.replyProgress||filter.replyProgress==='全部'||channelLabel(c,'reply')===filter.replyProgress)&&(!filter.dmProgress||filter.dmProgress==='全部'||channelLabel(c,'dm')===filter.dmProgress)&&(filter.stage==='全部'||c.stage===filter.stage||(filter.stage==='待跟进'&&['待确认','待后续'].includes(c.stage)))&&(filter.region==='全部地区'||regionOf(c)===filter.region)&&(filter.source==='全部笔记'||c.note_id===filter.source)&&(filter.time==='全部时间'||commentInTime(c,filter.time))&&[c.user,c.text,note(c.note_id)?.title,c.displayed_time,regionOf(c)].join(' ').includes(filter.q));if(filter.dedupe){const seen=new Set();list=list.filter(c=>{const key=c.user_id||c.id;if(seen.has(key))return false;seen.add(key);return true;});}return list;}
const leadPageSize = 50;
let leadPage = 1;
let leadFilterKey = '';
let leadSearchTimer;
let leadDetailId = '';
let leadReturn = null;
function leadDetail(c) {
  leadProgressIndex=buildLeadProgress();
  const work = note(c.note_id);
  const followUp = opts(['未跟进','待确认','已联系','不适合','待后续'],c.stage);
  const other = c.user_id ? state.comments.filter(item=>item.user_id===c.user_id && item.id!==c.id) : [];
  const related=[c,...other];
  const history=[...related.flatMap(item=>channelEvents(item,'reply')),...channelEvents(c,'dm')]
    .sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
  const historyRows = history.map(entry=>{
    const origin=comment(entry.commentId);
    const post=origin && note(origin.note_id);
    return `<section class="lead-history-item"><strong>${entry.kind==='dm'?'私信':'评论回复'} · ${esc(entry.label)}</strong>
      <small>${esc(readableTime(entry.at||'时间未记录'))}${post?' · '+esc(post.title):''}</small>
      ${origin?`<p>来源评论：${esc(origin.text||'图片评论')}</p>`:''}
      ${post?.url?`<a href="${esc(post.url)}" target="_blank" rel="noopener noreferrer">打开原帖</a>`:''}
      ${entry.body?`<p class="lead-full-text">${esc(entry.body)}</p>`:''}
      ${entry.detail?`<p class="tiny">${esc(entry.detail)}</p>`:''}
      ${entry.jobId?button('查看执行记录','view-job',entry.jobId):''}</section>`;
  }).join('');
  return `<article class="lead-detail stack"><div class="split"><h3 tabindex="-1" id="lead-detail-heading">${esc(c.user)}</h3>
    ${button('返回列表','lead-back')}</div>
    <p class="tiny">${esc(regionOf(c))} · ${esc(c.displayed_time)} · ${esc(c.kind)}</p>
    <p class="lead-full-text">${esc(c.text) || '图片评论'}</p>
    <details open><summary>判断依据与附件</summary><p>${esc(c.reason || '暂无判断依据')}</p>${commentImages(c)}</details>
    <p>来源 ${work ? `<a href="${esc(work.url)}" target="_blank" rel="noopener noreferrer">${esc(work.title)}</a>` : '未记录'}</p>
    <label>跟进状态<select data-stage="${esc(c.id)}">${followUp}</select></label>
    <div class="row">${button('拟评论回复','workspace-comment',c.id,'primary')}${button('拟私信','workspace-dm',c.id)}</div>
    <p class="tiny">评论回复：${esc(channelLabel(c,'reply'))} · 私信：${esc(channelLabel(c,'dm'))}</p>
    <details><summary>该用户的其他评论（${other.length}）</summary>
      ${!c.user_id?'<p>没有稳定用户 ID，无法确认其他评论是否属于同一人。</p>':''}
      ${other.map(item=>`<section class="lead-history-item"><p>${esc(item.text||'图片评论')}</p>
        <small>${esc(note(item.note_id)?.title||'来源未记录')} · ${esc(item.displayed_time)}</small>
        <div class="row">${note(item.note_id)?.url?`<a href="${esc(note(item.note_id).url)}" target="_blank" rel="noopener noreferrer">打开原帖</a>`:''}
        ${button('拟这条评论的回复','workspace-comment',item.id)}</div></section>`).join('')||'<p>暂无其他本地评论。</p>'}
    </details>
    <details><summary>该用户的沟通记录（${history.length}）</summary>${historyRows||'<p>暂无本地沟通记录。</p>'}</details>
    </article>`;
}
customElements.define('lead-waterfall',class extends HTMLElement{
  connectedCallback(){
    this.observer=new ResizeObserver(entries=>{
      for(const {target,contentRect} of entries){
        const height=target.getBoundingClientRect().height;
        if(height&&contentRect.width)target.style.gridRowEnd='span '+Math.ceil((height+12)/4);
      }
    });
    const cards=Array.from(this.children);
    const heights=cards.map(card=>card.getBoundingClientRect().height);
    cards.forEach((card,i)=>{
      if(heights[i])card.style.gridRowEnd='span '+Math.ceil((heights[i]+12)/4);
      this.observer.observe(card);
    });
  }
  disconnectedCallback(){this.observer?.disconnect();}
});
function leadCard(c){
  const work=note(c.note_id),reply=channelLabel(c,'reply'),dm=channelLabel(c,'dm');
  const saved=state.workspace_drafts?.[draftKey(c,'comment')]?.body;
  const source=work?.url?`<a href="${esc(work.url)}" target="_blank" rel="noopener noreferrer">${esc(work.title||'打开原帖')}</a>`:esc(work?.title||'未记录');
  const action=(label,channel,progress)=>button(progress==='未拟稿'?'拟'+label:label+' · '+progress,channel,c.id);
  return `<article class="customer-card" data-comment-id="${esc(c.id)}"><div class="customer-card-body">
    <div class="split"><span class="customer-intent" data-intent="${esc(c.category||'待判断')}">${esc(c.category||'待判断')}</span>${button('详情 ↗','lead-detail',c.id,'customer-detail lead-name')}</div>
    <p class="customer-quote">${esc(c.text||(c.image_urls?.length?'图片评论':'未记录评论文字'))}</p>
    <div class="customer-person"><strong>${esc(c.user||'昵称未记录')}</strong><small>IP 属地 · ${esc(regionOf(c))}</small></div>
    <small>${esc(c.displayed_time||'时间未记录')} · ${esc(c.stage||'未跟进')}</small>
    ${typeof contactListSummary==='function'?contactListSummary(c):''}
    <div class="customer-origin"><small>来自作品</small> ${source}</div>
    ${saved?`<div class="customer-saved"><small>已存评论草稿</small><p>${esc(saved)}</p></div>`:''}
    ${(c.image_urls?.length||c.reason)?`<details class="customer-evidence"><summary>判断依据${c.image_urls?.length?' · '+c.image_urls.length+' 张图片':''}</summary><p>${esc(c.reason||'暂无判断依据')}</p>${commentImages(c)}</details>`:''}
    </div><div class="customer-actions">${action('评论回复','workspace-comment',reply)}${action('私信','workspace-dm',dm)}</div></article>`;
}
function leadScopeName(){
  return filter.collectionJob?'本篇':filter.collectionBatch?'本批':'全部历史';
}
function leadScopeStats(rows,matchedCount){
  const users=new Set(), regions=new Map();
  let roots=0,replies=0,missing=0;
  for(const c of rows){
    const region=regionOf(c);
    if(!regions.has(region))regions.set(region,{users:new Set(),missing:0});
    const group=regions.get(region);
    if(c.user_id){users.add(c.user_id);group.users.add(c.user_id);}
    else{missing++;group.missing++;}
    if(c.kind==='主评论')roots++;
    if(c.kind==='回复')replies++;
  }
  const other=rows.length-roots-replies;
  const summary=`<section id="customer-scope-summary" tabindex="-1" aria-label="选定范围的统计"><strong>${leadScopeName()} ${rows.length} 条评论 · ${users.size} 位用户</strong><span>一级评论 ${roots} · 回复 ${replies}${other?' · 层级未记录 '+other:''}${missing?' · 另有 '+missing+' 条缺少用户 ID':''}</span><button type="button" data-scroll-comments>查看匹配评论（${matchedCount}）↓</button></section>`;
  if(filter.region!=='全部地区'&&!regions.has(filter.region))regions.set(filter.region,{users:new Set(),missing:0});
  const ordered=[...regions].sort((a,b)=>b[1].users.size-a[1].users.size||a[0].localeCompare(b[0],'zh-CN'));
  const chips=ordered.map(([name,group])=>`<button type="button" data-region-pick="${esc(name)}" aria-pressed="${filter.region===name}">${esc(name)} <b>${group.users.size} 人</b>${group.missing?' · '+group.missing+' 条身份未知':''}</button>`).join('');
  return {summary,regions:`<div class="lead-region-picks" role="group" aria-label="按地区筛选，人数按当前范围内的用户 ID 去重">${chips||'<small>当前范围暂无地区记录</small>'}</div>`,names:ordered.map(([name])=>name)};
}
function leadActiveChips(){
  const fields=[
    ['lead-search',filter.q,'','关键词 '],['lead-region',filter.region,'全部地区',''],
    ['lead-reply-progress',filter.replyProgress,'全部','评论回复'],['lead-dm-progress',filter.dmProgress,'全部','私信'],
    ['contact-filter',typeof contactFilter==='undefined'?'全部':contactFilter,'全部','沟通：'],
    ['lead-category',filter.category,'全部','分类：'],['lead-stage',filter.stage,'全部','跟进：'],
    ['lead-time',filter.time,'全部时间',''],['lead-source',filter.source,'全部笔记','来源：'],
    ['lead-dedupe',filter.dedupe,false,'']
  ];
  return fields.filter(([,v,initial])=>v&&v!==initial).map(([id,v,initial,prefix])=>{
    const label=prefix+(id==='lead-dedupe'?'每人一条':id==='lead-source'?(note(v)?.title||v):v);
    return `<button type="button" data-unset-lead="${id}" data-reset="${esc(initial)}" aria-label="移除筛选：${esc(label)}">${esc(label)} <span aria-hidden="true">×</span></button>`;
  }).join('');
}
document.addEventListener('click',event=>{
  if(event.target.closest('[data-scroll-comments]')){const h=document.getElementById('customer-comment-heading');h?.focus({preventScroll:true});h?.scrollIntoView({block:'start'});return;}
  const b=event.target.closest('[data-region-pick],[data-unset-lead]');
  if(!b)return;
  const region=b.dataset.regionPick;
  const control=document.getElementById(region!==undefined?'lead-region':b.dataset.unsetLead);
  if(!control)return;
  if(control.type==='checkbox')control.checked=false;
  else control.value=region!==undefined?(control.value===region?'全部地区':region):b.dataset.reset;
  control.dispatchEvent(new Event(control.id==='lead-search'?'input':'change',{bubbles:true}));
  if(region===undefined)control.focus({preventScroll:true});
});
function leadTable(matches=leadRows()){
  const key = JSON.stringify(filter);
  if (key !== leadFilterKey) { leadPage = 1; leadDetailId = ''; }
  leadFilterKey = key;
  const jump=document.querySelector('[data-scroll-comments]');
  if(jump)jump.textContent='查看匹配评论（'+matches.length+'）↓';
  const pageCount = Math.max(1, Math.ceil(matches.length / leadPageSize));
  leadPage = Math.min(leadPage, pageCount);
  const start = (leadPage - 1) * leadPageSize;
  const rows = matches.slice(start, start + leadPageSize);
  const pager = pageCount > 1 ? `<nav class="lead-pagination" aria-label="客户分页"><span>第 ${leadPage} / ${pageCount} 页</span><button data-action="lead-page" data-id="-1" ${leadPage === 1 ? 'disabled' : ''}>上一页</button><button data-action="lead-page" data-id="1" ${leadPage === pageCount ? 'disabled' : ''}>下一页</button></nav>` : '';
  const selected = rows.find(c=>c.id===leadDetailId);
  return `<div class="lead-workspace ${selected?'has-detail':''}"><div class="lead-list stack">
    <div class="split"><div class="lead-match-bar"><strong role="status">匹配 ${matches.length} 条 / ${leadScopeName()} ${state.comments.filter(commentInCollection).length} 条</strong>${leadActiveChips()}</div>${button('导出当前筛选 CSV','export-lead-filter')}</div>
    ${rows.length?`<lead-waterfall aria-label="评论线索">${rows.map(leadCard).join('')}</lead-waterfall>`:'<p class="empty">暂无匹配线索，可清除筛选或切换采集批次。</p>'}
    ${pager}</div>${selected?leadDetail(selected):''}</div>`;
}
function leads(){
  const scopeRows=state.comments.filter(commentInCollection);
  const scopedNotes=new Set(scopeRows.map(c=>c.note_id));
  const matches=leadRows();
  const scopeStats=leadScopeStats(scopeRows,matches.length);
  return `<div class="stack customer-workbench">${replyEditor()}
  <label class="customer-search">搜索线索<input id="lead-search" value="${esc(filter.q)}" placeholder="搜索昵称、评论、作品或属地"></label>
  <div id="lead-collection-slot"></div>
  ${scopeStats.summary}
  <div class="customer-results-layout"><section class="panel stack" id="lead-filters"><div class="lead-region-line"><label>地区（IP 属地）<select id="lead-region">${opts(['全部地区',...scopeStats.names],filter.region)}</select></label>${scopeStats.regions}</div><div class="customer-filter-grid"><label>评论回复进度<select id="lead-reply-progress">${leadProgressOptions(filter.replyProgress)}</select></label><label>私信进度<select id="lead-dm-progress">${leadProgressOptions(filter.dmProgress)}</select></label><span id="lead-contact-slot"></span><label>客户分类<select id="lead-category">${opts(['全部','明确需求','待核实需求','服务提供方','待判断','非目标行业','患者咨询'],filter.category)}</select></label><label>跟进状态<select id="lead-stage">${opts(['全部','待跟进','未跟进','待确认','已联系','不适合','待后续'],filter.stage)}</select></label><label>评论时间<select id="lead-time">${opts(['全部时间','今天','最近两天'],filter.time)}</select></label><label>来源笔记<select id="lead-source"><option value="全部笔记">全部笔记</option>${state.notes.filter(n=>scopedNotes.has(n.id)).map(n=>`<option value="${n.id}" ${filter.source===n.id?'selected':''}>${esc(n.title)}</option>`).join('')}</select></label></div><div class="split"><label class="check"><input id="lead-dedupe" type="checkbox" ${filter.dedupe?'checked':''}>每位用户只显示一条（按已采集用户ID）</label> ${button('清除筛选','clear-leads')}</div></section>
  <h3 id="customer-comment-heading" tabindex="-1">评论线索</h3><div id="lead-table" class="panel stack">${leadTable(matches)}</div></div>${taskHandoff()}</div>`;
}
function drafts(){return `<div class="stack"><div class="tabs">${button('回复草稿','reply-drafts','',ui.draftType==='replies'?'active':'')}${button('图文草稿','content-drafts','',ui.draftType==='content'?'active':'')}</div>${ui.draftType==='replies'?originalDrafts():`<section class="panel stack"><h3>图文草稿</h3><p class="muted">原 Demo 的克隆、AI改写、图片处理和发布流程保留在此。当前尚未接入真实图文处理。</p><div>${button('去作品库选素材','tab','notes')}<button disabled>创建图文草稿 · 待接入</button></div></section>`}${taskHandoff()}</div>`;}
function settings(){return `<div class="two-cols">${executorSettings()}<section class="panel stack"><div class="split"><h3>2. 登录并同步账号</h3><span class="pill">浏览器会话</span></div><h2>${esc(state.account?.name||'未同步账号')}</h2><p class="muted">上次验证账号 · ID ${esc(state.account?.id||'未同步')}</p><p class="tiny">登录状态由真实浏览器管理，发送前再次核对。本工作台不读取或保存 Cookie。</p><div class="row"><a class="button" href="https://www.xiaohongshu.com/explore" target="_blank" rel="noopener noreferrer">打开小红书 / 扫码登录</a>${button('同步网页登录账号','account-sync','',state.executor?.connected?'primary':'')}</div><label>任务使用账号<select id="account-select">${(state.accounts||[]).map(a=>`<option value="${esc(a.id)}" ${a.id===state.account.id?'selected':''}>${esc(a.name)} · ${esc(a.id)}</option>`).join('')}</select></label><p class="muted">先确认扩展已连接，再用同一个 Chrome 个人资料登录并同步。已登录可直接点击同步。</p><details><summary>连接方式</summary><p class="muted">浏览器保持你的登录会话。安装并配对浏览器执行器后，可处理本地队列。</p></details><p class="tiny">成功回复记录 ${state.receipts.length} 条 · 私信本轮不测试</p></section></div>${modelSettings()}`;}
function render(){if(noticePage&&noticePage!==tab)clearNotice();document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false');});$('#title').textContent=title[tab];let subtitle=$('#page-subtitle');if(!subtitle){subtitle=document.createElement('p');subtitle.id='page-subtitle';subtitle.className='subtitle';$('#title').after(subtitle);}subtitle.textContent=subtitles[tab];$('#content').innerHTML=taskForm()+({overview,notes,leads,drafts,jobs,settings,authorsPage:()=>authorsPage(),library:()=>libraryPage(),userProfile:()=>userProfilePage()}[tab])();}
const extraActions=new Set(['new-task','close-new-task','example-tcm','example-wellness','understand','cards','logs','collect-card','collect-selected','reply-inline','close-reply','clear-leads','reply-drafts','content-drafts']);
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!extraActions.has(b.dataset.action))return;e.stopImmediatePropagation();const a=b.dataset.action,id=b.dataset.id;try{if(a==='new-task'){ui.task=false;tab='notes';render();requestAnimationFrame(()=>$('#search-query')?.focus());return;}if(a==='close-new-task')ui.task=false;if(a==='example-tcm'||a==='example-wellness'){ui.instruction=a==='example-tcm'?'帮我找 3 篇中医馆获客相关笔记':'帮我找 3 篇养生门店运营相关笔记';ui.plan=false;}if(a==='understand'){ui.instruction=$('#instruction').value.trim();ui.limit=Math.min(10,Math.max(1,Number(ui.instruction.match(/(\d+)\s*篇/)?.[1]||3)));ui.query=/养生/.test(ui.instruction)?'养生门店 运营':'中医馆 获客';ui.plan=true;}if(a==='cards'||a==='logs')ui.logs=a==='logs';if(a==='collect-card'||a==='collect-selected'){const ids=a==='collect-card'?[id]:[...ui.selected];if(!ids.length){notice('请先勾选作品。');return;}let count=0,errors=[];for(const nid of ids){try{await api('job',{kind:'collect',value:note(nid).url,limit:1,comment_limit:Number($('#collect-comment-limit')?.value||300),search_job_id:ui.worksScope==='saved'?'':ui.searchId||'',task_instruction:ui.instruction||''});count++;}catch(err){errors.push(err.message);}}window.postMessage({type:'xhs-search-wake'},location.origin);await load();notice(`已加入 ${count} 篇到待采集列表。${errors.join(' ')} 已加入的作品可在「待采集」核对；点击「开始本轮」后进入执行队列。`);return;}if(a==='reply-inline'){const r=await api('draft',{comment_id:id});state=await(await fetch('/api/state')).json();ui.reply=r.draft_id;tab='leads';}if(a==='close-reply')ui.reply=null;if(a==='clear-leads')Object.assign(filter,{replyProgress:'全部',dmProgress:'全部',q:'',category:'全部',stage:'全部',region:'全部地区',time:'全部时间',source:'全部笔记',dedupe:false});if(a==='reply-drafts'||a==='content-drafts')ui.draftType=a==='reply-drafts'?'replies':'content';render();}catch(err){notice(err.message);}},true);
document.addEventListener('input',e=>{if(e.target.id==='note-filter'){ui.noteQuery=e.target.value;if($('#note-cards'))$('#note-cards').innerHTML=cards();}if(e.target.id==='search-query')ui.query=e.target.value;if(e.target.id==='search-limit')ui.limit=Number(e.target.value);});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.noteCheck){t.checked?ui.selected.add(t.dataset.noteCheck):ui.selected.delete(t.dataset.noteCheck);$('#selected-count').textContent=ui.selected.size;}if(t.id==='all-notes'){visibleCards().forEach(n=>t.checked?ui.selected.add(n.id):ui.selected.delete(n.id));render();}const fields={'lead-reply-progress':'replyProgress','lead-dm-progress':'dmProgress','lead-region':'region','lead-time':'time','lead-source':'source','lead-dedupe':'dedupe'};if(fields[t.id]){if(t.id==='lead-region')document.querySelectorAll('[data-region-pick]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.regionPick===t.value)));filter[fields[t.id]]=t.type==='checkbox'?t.checked:t.value;$('#lead-table').innerHTML=leadTable();}});

function modelSettings(){const c=state.model_config||{};return `<section class="panel stack"><h3>文本 AI 引擎</h3><label>调用方式<select id="model-mode">${['cli','api'].map(v=>`<option value="${v}" ${c.mode===v?'selected':''}>${v==='cli'?'本机 CLI':'模型 API（兼容 OpenAI 接口）'}</option>`).join('')}</select></label><div id="cli-settings" ${c.mode==='api'?'hidden':''}><label>默认文本引擎<select id="cli-provider">${Object.entries(c.cli_choices||{codex:'Codex CLI',kimi:'Kimi CLI',codebuddy:'腾讯 CodeBuddy CLI',doubao:'豆包 CLI'}).map(([id,name])=>`<option value="${esc(id)}" ${id===c.cli_provider?'selected':''}>${esc(name)}</option>`).join('')}</select></label><label>CLI 可执行文件<input id="cli-path" value="${esc(c.cli_path)}"></label><p class="tiny">用于任务理解、评论分析、拟稿和克隆文案。网页数据由浏览器扩展读取。</p>${button('用虚构评论测试','probe-cli')}<p id="cli-probe-result" role="status" aria-live="polite"></p></div><div id="api-settings" ${c.mode!=='api'?'hidden':''}><label>API Base URL<input id="model-url" value="${esc(c.base_url)}" placeholder="https://服务地址/v1"></label><label>API Key<input id="model-key" type="password" autocomplete="new-password" placeholder="${c.has_api_key?'已保存，留空保持不变':'仅保存在本机，界面不回显'}"></label></div><label>模型名称<input id="model-name" value="${esc(c.model)}" placeholder="CLI 可留空使用默认模型；API 必填"></label><p class="tiny">在评论库选择分析范围并填写本次目标。</p><div class="row">${button('保存模型配置','save-model','','primary')}${button('测试真实分析（最新一篇）','test-model')}</div><p id="model-result" class="tiny"></p></section>`;}
document.addEventListener('change',e=>{
 if(e.target.id!=='cli-provider')return;
 const provider=e.target.value,c=state.model_config||{};
 $('#cli-path').value=provider===c.cli_provider?c.cli_path:provider;
 $('#model-name').value=provider===c.cli_provider?c.model||'':'';
 $('#cli-probe-result').textContent='';
});
document.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-action="probe-cli"]');if(!btn)return;
 const selector=$('#cli-provider'),status=$('#cli-probe-result'),provider=selector.value;
 const cfg=state.model_config||{},saved=cfg.mode==='cli'&&provider===cfg.cli_provider;
 if($('#cli-path').value!==(saved?cfg.cli_path:provider)||$('#model-name').value!==(saved?cfg.model||'':'')){
  status.textContent='请先保存自定义路径或模型名称，再测试这组配置。';return;
 }
 btn.disabled=true;status.textContent='正在用虚构评论测试生成…';
 try{const r=await api('model-cli-probe',{provider});if(selector.value===provider)status.textContent='生成成功 · '+r.sample;}
 catch(err){if(selector.value===provider)status.textContent=err.message;}
 finally{btn.disabled=false;}
});
document.addEventListener('change',e=>{if(e.target.id==='model-mode'){$('#cli-settings').hidden=e.target.value!=='cli';$('#api-settings').hidden=e.target.value!=='api';}});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!['save-model','test-model'].includes(b.dataset.action))return;e.stopImmediatePropagation();b.disabled=true;try{if(b.dataset.action==='save-model'){await api('model-config',{mode:$('#model-mode').value,cli_provider:$('#cli-provider').value,cli_path:$('#cli-path').value,base_url:$('#model-url').value,api_key:$('#model-key').value,model:$('#model-name').value,auto_analyze:state.model_config?.auto_analyze===true});await load();notice('模型配置已保存。');}else{const source=[...state.notes].reverse().find(n=>state.comments.some(c=>c.note_id===n.id));if(!source)throw Error('尚无本地评论可分析');openPurposeDialog(state.comments.filter(c=>c.note_id===source.id),source.title);}}catch(err){notice(err.message);}finally{b.disabled=false;}},true);

function executorSettings(){const e=state.executor||{};return `<section class="panel stack"><h3>1. 连接浏览器扩展</h3><p>${e.connected?'扩展已连接 · '+executorModeText(e):e.enabled?'扩展未连接 · 连接后开始执行':'扩展未连接 · 自动执行已暂停'}</p><p class="tiny">扩展目录：项目下 extension。只申请小红书网页、本地工作台、存储及任务唤醒权限，不读取 Cookie。安装后在刘量获客雷达执行器弹窗的刘量AI获客雷达框输入本工作台配对码，另一边配对不变。</p><div class="row">${button('生成配对码','pair-code','',e.connected?'':'primary')}${button(e.enabled?'暂停自动执行':'开启自动执行','toggle-executor')}</div><a href="/help#connection">安装、配对与连接排查</a><p id="pair-code" class="copy-text" aria-live="polite"></p></section>`;}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!['pair-code','toggle-executor','pause-job','resume-job','stop-job'].includes(b.dataset.action))return;e.stopImmediatePropagation();try{const a=b.dataset.action;if(a==='pair-code'){const r=await api(a,{});$('#pair-code').textContent=r.code+'（10 分钟有效）';return;}if(a==='toggle-executor')await api('executor-toggle',{enabled:!state.executor.enabled});else await api(a.replace('-job',''),{id:b.dataset.id});if(a==='resume-job'||a==='toggle-executor')window.postMessage({type:'xhs-search-wake'},location.origin);await load();}catch(err){notice(err.message);}},true);
let statePollBusy=false;
async function pollWorkbench(){
 if(statePollBusy||document.hidden||['settings','drafts'].includes(tab)||document.querySelector('dialog[open]')||document.activeElement?.matches('main input,main textarea,main select,[contenteditable=true]')||ui.reply)return;
 statePollBusy=true;
 try{
  const response=await fetch('/api/revision');
  if(response.ok){const summary=await response.json();
   if(summary.revision&&summary.revision===state?._revision){
    const previous=state.executor||{},connected=previous.connected!==summary.executor.connected||previous.enabled!==summary.executor.enabled;
    Object.assign(previous,summary.executor);if(connected)render();return;
   }
  }else if(response.status!==404)throw Error('读取进度失败');
  const result=await fetch('/api/state');if(!result.ok)throw Error('读取结果失败');const next=await result.json();
  if(next._revision!==state?._revision||JSON.stringify(next)!==JSON.stringify(state)){state=next;render();}
 }catch{}finally{statePollBusy=false;}
}
setInterval(pollWorkbench,4000);

function unsavedReply() {
  const inputs = document.querySelectorAll('textarea[id^="draft-"]:enabled,textarea[id^="message-"]:enabled');
  for (const field of inputs) {
    const dm = field.id.startsWith('message-');
    const id = field.id.slice(dm ? 8 : 6);
    const draft = (dm ? state?.message_drafts : state?.drafts)?.find(d=>d.id===id);
    if (draft && field.value !== draft.body) return {field,draft,dm};
  }
  return null;
}

window.addEventListener('beforeunload', event => {
  if (unsavedReply()) { event.preventDefault(); event.returnValue = ''; }
});

window.addEventListener('click', event => {
  const target = event.target.closest('button,a[href]');
  const change = unsavedReply();
  if (!target || !change) return;
  const action = target.dataset.action;
  const navigates = target.dataset.tab || target.id === 'refresh' ||
    (target.matches('a[href]') && target.target !== '_blank') ||
    ['tab','review-draft','view-job','reply-drafts','message-drafts','content-drafts','close-reply',
      'reply-inline','dm-draft','new-task','note-leads','open-lead-draft','workspace-draft-tab'].includes(action);
  if (!navigates) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if ($('#draft-guard')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'draft-guard';
  dialog.setAttribute('aria-labelledby','draft-guard-title');
  dialog.innerHTML = `<form method="dialog" class="stack"><h3 id="draft-guard-title">草稿还有未保存修改</h3>
    <p>先处理这些修改，再继续刚才的操作。</p><p role="alert" class="guard-error" hidden></p>
    <div class="row"><button type="button" class="primary" data-choice="save">保存并继续</button>
    <button type="button" data-choice="discard">放弃修改</button><button value="stay" autofocus>留在当前页</button></div></form>`;
  document.body.append(dialog);
  let proceed = false;
  dialog.addEventListener('close',()=>{
    dialog.remove();
    if (proceed) target.click();
    else change.field.focus();
  },{once:true});
  dialog.addEventListener('click',async e=>{
    const choice = e.target.closest('[data-choice]')?.dataset.choice;
    if (!choice || dialog.dataset.busy) return;
    if (choice === 'save') {
      dialog.dataset.busy = '1';
      const controls = [...dialog.querySelectorAll('button')];
      controls.forEach(b=>b.disabled=true);
      try {
        const body = change.field.value;
        await api(change.dm?'message-save':'save-draft',{id:change.draft.id,body});
        change.draft.body = body.trim();
      } catch (err) {
        const error=dialog.querySelector('.guard-error');
        error.hidden=false;error.textContent='保存失败：'+err.message;
        return;
      } finally {
        delete dialog.dataset.busy;
        controls.forEach(b=>b.disabled=false);
      }
    }
    change.field.value = change.draft.body;
    proceed = true;
    dialog.close();
  });
  dialog.addEventListener('cancel',e=>{if(dialog.dataset.busy)e.preventDefault();});
  dialog.showModal();
},true);

// Shared by the desktop and paired phone headers.
(() => {
  const trigger = document.querySelector('.pro-inquiry');
  const dialog = document.getElementById('pro-contact');
  if (!trigger || !dialog) return;
  const field = dialog.querySelector('#pro-wechat');
  const feedback = dialog.querySelector('[role="status"]');
  const initialMessage = feedback.textContent;
  trigger.addEventListener('click', () => {
    feedback.textContent = initialMessage;
    dialog.showModal();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
  dialog.querySelector('#pro-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(field.value);
    } catch {
      field.focus();
      field.select();
      if (!document.execCommand('copy')) {
        feedback.textContent = '微信号已选中，请使用系统复制菜单。';
        return;
      }
    }
    feedback.textContent = '微信号已复制，可打开微信添加刘量。';
  });
})();
