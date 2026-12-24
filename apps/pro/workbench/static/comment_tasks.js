function commentImages(comment, localOnly = false) {
  return (comment.image_urls || []).map((source, index) => {
    const original = comment.image_results?.[source];
    const screenshot = comment.image_screenshots?.[source];
    const result = screenshot || (original?.status === 'saved' ? original : null);
    if (localOnly && !result) return "";
    const url = result?.url || source;
    const label = screenshot && result === screenshot ? '打开本地截图' : result ? '打开本地图片' : '查看源图';
    const detail = result ? `本地文件（相对工作台安装目录）：data${url}` :
      original?.status === 'failed' ? '图片下载失败，可上传评论截图' : '等待本地保存';
    const upload = !localOnly && original?.status === 'failed' && !screenshot ?
      `<label>上传评论截图<input type="file" accept="image/*" data-comment-screenshot="${esc(comment.id)}" data-image-index="${index}"></label>` : '';
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}<img class="comment-image" src="${esc(url)}" alt="评论图片" loading="lazy"></a><small>${esc(detail)}</small>${screenshot && original?.status === 'saved' ? ` <a href="${esc(original.url)}" target="_blank" rel="noopener noreferrer">打开已保存原图</a>` : ''}${upload}`;
  }).join('');
}
function workQueueJobs() {
  return state.jobs.filter(j => j.kind === 'collect' && !j.detail_only && j.status !== 'cancelled');
}

function collectionPanel(jobs) {
  const waiting = jobs.filter(j => j.status === 'waiting');
  const active = jobs.filter(j => ['queued','running'].includes(j.status));
  const review = jobs.filter(j => ['verification','failed','paused'].includes(j.status));
  const recent = jobs.filter(j => ['done','partial'].includes(j.status)).reverse().slice(0,8);
  const item = job => {
    const id = job.value?.match(/\/([a-f0-9]{24})(?:[/?#]|$)/)?.[1];
    const work = note(id);
    const covers = workCoverSources(work);
    const title = collectionTitle(job);
    const count = job.comment_ids?.length || 0;
    const progress = job.status === 'running' ? `<progress value="${count}" max="${job.comment_limit || 50}" aria-label="本次已采评论"></progress>` : '';
    return `<article class="work-queue-card">
      ${covers.length ? `<img class="work-queue-cover" ${workCoverAttributes(covers)} alt="">` :
        '<div class="work-queue-cover work-queue-placeholder" aria-hidden="true">▣</div>'}
      <div class="work-queue-info"><strong>${esc(title)}</strong>
        <small>${esc(job.status === 'waiting' ? '待采集' : status[job.status] || job.status)} · ${count} 条评论</small>
        ${progress}
        ${['failed','verification','paused'].includes(job.status) ? `<small>${esc(job.result || '')}</small>` : ''}
        <div class="row">${button('任务记录','view-job',job.id)}${count ? button('查看本批线索','workspace-batch-lead',collectionBatchKey(job)) : ''}
        ${job.status === 'waiting' ? button('移出队列','collection-remove',job.id) : ''}
        ${['failed','verification','paused','partial'].includes(job.status) ? button('加入续采','collection-resume',job.id) : ''}</div>
      </div></article>`;
  };
  const groups = [['waiting','待采集',waiting],['active','执行中',active],['review','待处理',review],['recent','最近结果',recent]];
  const selected = groups.find(([id]) => id === ui.queueScope) || groups[0];
  const query = (ui.queueQuery || '').trim().toLowerCase();
  const rows = selected[2].filter(job => collectionTitle(job).toLowerCase().includes(query));
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = ui.queuePage = Math.min(pages, ui.queuePage || 1);
  const next = waiting;
  const nextAt = state.collection_next_at || 0;
  const coolingDown = active.some(job=>job.status==='queued') && !active.some(job=>job.status==='running') && nextAt*1000>Date.now();
  const nextTime = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  return `<dialog id="work-queue" aria-labelledby="work-queue-title">
    <div class="queue-layout">
      <header class="queue-head"><div><h2 id="work-queue-title">采集队列</h2><p class="tiny">${waiting.length} 篇待采集 · ${active.length} 篇本轮处理中</p></div>
      ${button('关闭队列','collection-toggle')}</header>
      <div class="row queue-scopes" role="group" aria-label="队列状态">${groups.map(([id,label,list])=>`<button data-action="collection-scope" data-id="${id}" aria-pressed="${selected[0]===id}">${label} · ${list.length}</button>`).join('')}</div>
      <form class="row" id="queue-filter"><label>查找作品<input name="q" value="${esc(ui.queueQuery || '')}" placeholder="输入标题"></label><button>查找</button></form>
      <div class="queue-scroll" tabindex="0" aria-label="队列作品">
        ${rows.length ? rows.slice((page-1)*pageSize,page*pageSize).map(item).join('') : '<p class="muted">当前没有匹配的作品。</p>'}
      </div>
      <div class="row queue-pagination">${page>1?button('上一页','collection-page',String(page-1)):''}<span>${rows.length} 篇 · 第 ${page} / ${pages} 页</span>${page<pages?button('下一页','collection-page',String(page+1)):''}</div>
      <footer class="queue-footer">
        ${!active.length && next.length ? `<section id="queue-preview"><strong>本轮安排全部 ${next.length} 篇</strong><ol>${next.map(job=>`<li>${esc(collectionTitle(job))} · 最多 ${job.comment_limit || 50} 条</li>`).join('')}</ol></section>
        ${button('开始采集全部 '+next.length+' 篇','collection-start','','primary')}` : ''}
        ${active.length ? button('暂停采集','collection-pause') : ''}
        ${coolingDown ? `<p role="status">篇间等待 · 下一篇最早 ${nextTime.format(nextAt*1000)} 开始</p>` : ''}
        <p class="tiny">逐篇采集，每篇结束后随机等 1–3 分钟。遇到异常暂停队列。</p>
      </footer>
    </div></dialog>`;

}

const notesBeforeCollection = notes;
notes = function () {
  const jobs = workQueueJobs();
  const count = jobs.filter(j => ['waiting','queued','running'].includes(j.status)).length;
  const issue = jobs.filter(j => ['failed','verification','paused'].includes(j.status)).length;
  const entry = `<button data-action="collection-toggle" aria-expanded="${!!ui.workQueueOpen}" aria-controls="work-queue">待采集${count ? ' · '+count : ''}${issue ? ' · '+issue+' 待处理' : ''}</button>`;
  const page = notesBeforeCollection().replace('<section class="panel stack">','<section class="panel stack"><h3>查找作品</h3>')
    .replace('<span id="work-queue-entry"></span>','')
    .replace('<div class="split"><p class="tiny">真实浏览器会话',`<form id="works-link-form" class="works-link-form"><label>小红书原帖链接<input name="url" type="url" placeholder="粘贴完整的小红书笔记链接" required></label><button type="submit">加入待采集</button></form><div class="split"><p class="tiny">真实浏览器会话`)
    .replace('<div class="row works-scope">','<div class="row works-scope">'+entry)
    .replace(button('下载图片包','download-images'),'');
  return page.replace('<div class="row"><input class="card-filter"', (ui.workQueueOpen ? collectionPanel(jobs) : '')+'<div class="row"><input class="card-filter"');
};
const leadsBeforeCollection = leads;
function collectionTitle(job) {
  const id = job.value?.match(/\/([a-f0-9]{24})(?:[/?#]|$)/)?.[1];
  return note(id)?.title || job.task_label || '单篇采集';
}
function collectionSubject(group){
  if (!group) return '采集批次';
  const searches = new Map(state.jobs.filter(job=>job.kind==='search').map(job=>[job.id,job.value]));
  const keywords = [...new Set(group.jobs.map(job=>{
    const keyword=searches.get(job.search_job_id) || job.task_label;
    return keyword && keyword !== '单篇采集' ? keyword : '';
  }).filter(Boolean))];
  const missingSource = group.jobs.some(job=>!searches.get(job.search_job_id) && (!job.task_label || job.task_label==='单篇采集'));
  let subject;
  if (keywords.length===1 && !missingSource) subject=keywords[0];
  else if (keywords.length) subject=keywords.slice(0,2).join('、')+(keywords.length>2 || missingSource?' 等':'');
  else subject=collectionTitle(group.jobs[0])+(group.jobs.length>1?' 等 '+group.jobs.length+' 篇':'');
  return subject;
}
function collectionBatchName(group){return group?collectionSubject(group)+' · '+readableTime(group.at):'全部历史评论';}
function batchButton(g,selected){
 const recorded=g.jobs.filter(j=>Array.isArray(j.comment_ids)).length;
 const count=new Set(g.jobs.flatMap(j=>j.comment_ids||[])).size;
 return `<button class="collection-card" data-action="collection-batch" data-id="${esc(g.id)}" aria-pressed="${selected}"><strong>${esc(collectionSubject(g))}</strong><small>${esc(readableTime(g.at))}</small><small>${g.jobs.length} 篇 · ${recorded===g.jobs.length?'本批采到 '+count+' 条':recorded?'已记录 '+count+' 条，另有 '+(g.jobs.length-recorded)+' 篇条数未知':'本批条数未记录'}</small></button>`;
}
function showBatchPicker(){
 const groups=collectionGroups(), opener=document.activeElement,dialog=document.createElement('dialog');
 dialog.className='customer-batch-picker';dialog.setAttribute('aria-label','查找采集批次');
 dialog.innerHTML='<div class="split"><h3>查找采集批次</h3><button data-dismiss>关闭</button></div><label>关键词或日期<input type="search"></label><div class="batch-options"></div>';
 const input=dialog.querySelector('input'),options=dialog.querySelector('.batch-options');
 const update=()=>{const list=groups.filter(g=>[collectionBatchName(g),g.at,g.id].join(' ').toLowerCase().includes(input.value.trim().toLowerCase()));options.innerHTML=list.map(g=>batchButton(g,g.id===filter.collectionBatch)).join('')||'<p>没有匹配的批次。</p>';};
 dialog.addEventListener('close',()=>{dialog.remove();if(opener.isConnected)opener.focus();},{once:true});
 input.addEventListener('input',update);dialog.querySelector('[data-dismiss]').onclick=()=>dialog.close();update();document.body.append(dialog);dialog.showModal();input.focus();
}
function collectionGroups() {
  const groups = new Map();
  const jobs = state.jobs.filter(j => j.kind === 'collect' && !j.detail_only &&
    (j.collection_batch_id || j.comment_ids?.length || ['done','partial'].includes(j.status)));
  for (const job of jobs.reverse()) {
    const id = collectionBatchKey(job);
    if (!groups.has(id)) groups.set(id, {id, at:job.collection_batch_at || job.at,
      legacy:!job.collection_batch_id, jobs:[]});
    groups.get(id).jobs.push(job);
  }
  return [...groups.values()].sort((a,b) => (Date.parse(b.at)||0)-(Date.parse(a.at)||0));
}

leads = function () {
  const groups = collectionGroups();
  if (filter.collectionBatch == null && filter.collectionJob == null) {
    filter.collectionBatch = groups.find(g => g.jobs.some(j => j.comment_ids?.length))?.id || '';
  }
  const group = groups.find(g => g.id === filter.collectionBatch);
  activeCollectionIds = new Set((group?.jobs || []).map(j => j.id));
  const recent=groups.slice(0,3);
  if(group&&!recent.includes(group))recent[recent.length-1]=group;
  const selectedJob=group?.jobs.find(j=>j.id===filter.collectionJob);
  const panel=`<section id="lead-collections" class="panel stack">
    <div class="split"><h3>采集批次</h3><div class="row"><button data-action="collection-batch" data-id="" aria-pressed="${!group}">全部历史</button>${button('查找批次','collection-find')}</div></div>
    <div class="customer-batches">${recent.map(g=>batchButton(g,g===group)).join('')||'<p>暂无采集批次。</p>'}</div>
    ${group?`<section class="customer-works"><div class="split"><h4>本批作品 <small>${group.jobs.length} 篇</small></h4><button data-action="collection-item" data-id="" aria-pressed="${!selectedJob}">全部作品</button></div>
    <div class="customer-work-grid">${group.jobs.map(j=>`<button data-action="collection-item" data-id="${esc(j.id)}" aria-pressed="${j===selectedJob}"><span aria-hidden="true">${j===selectedJob?'✓':'▤'}</span><strong>${esc(collectionTitle(j))}</strong><small>${esc(j.status==='done'?'采集任务已结束':status[j.status]||j.status)}</small><small>${Array.isArray(j.comment_ids)?'本次采到 '+j.comment_ids.length+' 条':'本次条数未记录'}</small></button>`).join('')}</div></section>`:''}
    ${selectedJob?button('分析本篇评论','collection-analyze',selectedJob.id):''}</section>`;
  return leadsBeforeCollection().replace('<div id="lead-collection-slot"></div>',panel);

};
document.addEventListener('change', async e => {
  const input = e.target;
  const id = input.dataset.commentScreenshot;
  const file = input.files?.[0];
  if (!id || !file) return;
  input.disabled = true;
  try {
    if (file.size > 12*1024*1024) throw Error('截图须小于 12 MB');
    const encoded = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const {asset} = await api('asset-upload',{data:encoded,name:file.name});
    await api('comment-screenshot',{id,index:Number(input.dataset.imageIndex),asset_id:asset.id});
    await load();
    notice('评论截图已保存。');
  } catch (err) { notice(err.message || '截图读取失败'); }
  finally { input.disabled = false; }
});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b||!['collection-find','collection-toggle','collection-scope','collection-page','collection-remove','collection-resume','collection-start','collection-pause','collection-view','collection-batch','collection-item','collection-analyze'].includes(b.dataset.action))return;e.stopImmediatePropagation();b.disabled=true;try{const a=b.dataset.action;
if(a==='collection-find'){b.disabled=false;showBatchPicker();return;}
if(a==='collection-scope'||a==='collection-page'){
  if(a==='collection-scope'){ui.queueScope=b.dataset.id;ui.queuePage=1;}
  else ui.queuePage=Number(b.dataset.id);
  render();return;
}
if(a==='collection-toggle'){
  const query = $('#search-query');
  if(query) Object.assign(ui,{query:query.value,limit:$('#search-limit').value,
    sort:$('#search-sort').value,noteType:$('#search-type').value,publishTime:$('#search-publish-time')?.value||ui.publishTime,authorRegion:$('#search-author-region').value});
  const closing=ui.workQueueOpen;
  if(!closing)ui.queueReturnScroll=window.scrollY;
  ui.workQueueOpen=!closing;render();
  if(closing){document.querySelector('[data-action="collection-toggle"]')?.focus({preventScroll:true});window.scrollTo(0,ui.queueReturnScroll||0);}
  return;
}
if(a==='collection-remove'||a==='collection-resume'){
  await api(a==='collection-remove'?'stop':'resume',{id:b.dataset.id});
  await load();return;
}
if(['collection-view','collection-batch','collection-item'].includes(a)){
  const id=b.dataset.id;
  const job=state.jobs.find(j=>j.id===id);
  if(a==='collection-batch'){filter.collectionBatch=id;filter.collectionJob='';}
  else {
    filter.collectionJob=id;
    if(a==='collection-view')filter.collectionBatch=job ? collectionBatchKey(job) : '';
  }
  b.closest('dialog.customer-batch-picker')?.close();
  activeCollectionIds=new Set((collectionGroups().find(g=>g.id===filter.collectionBatch)?.jobs||[]).map(j=>j.id));
  const scope=state.comments.filter(commentInCollection);
  const resetSource=filter.source!=='全部笔记'&&!scope.some(c=>c.note_id===filter.source);
  if(resetSource)filter.source='全部笔记';
  if(a==='collection-view')Object.assign(filter,{q:'',category:'全部',stage:'全部',time:'全部时间',dedupe:false});
  customerUserMode=false;tab='leads';history.replaceState(history.state,'','#leads'+(filter.collectionBatch?'/'+encodeURIComponent(filter.collectionBatch)+(filter.collectionJob?'/'+encodeURIComponent(filter.collectionJob):''):''));render();
  if(resetSource)notice('所选范围不包含原来源笔记，已清除来源筛选。');
  const current=[...document.querySelectorAll('#lead-collections [aria-pressed=true]')].find(el=>el.dataset.action===a&&el.dataset.id===id);
  current?.focus({preventScroll:true});
  if(a==='collection-item'){
    const heading=document.getElementById('customer-scope-summary');
    if(heading && heading.getBoundingClientRect().top>window.innerHeight*.8){
      heading.focus({preventScroll:true});heading.scrollIntoView({block:'start'});
    }
  }
  return;
}if(a==='collection-analyze'){const j=state.jobs.find(x=>x.id===b.dataset.id);const ids=new Set(j.comment_ids||[]);openPurposeDialog(state.comments.filter(c=>ids.has(c.id)||(c.collection_job_ids||[]).includes(j.id)),collectionTitle(j));return;}else {await api(a,{});window.postMessage({type:'xhs-search-wake'},location.origin);}await load();}catch(err){notice(err.message);}finally{b.disabled=false;}},true);

window.addEventListener('click',e=>{
  const button=e.target.closest('#works-link-form button[type=submit]');
  if(!button)return;
  e.preventDefault();
  button.form.requestSubmit(button);
},true);
document.addEventListener('submit',async e=>{
  if(e.target.id!=='works-link-form')return;
  e.preventDefault();
  const form=e.target, submit=form.querySelector('button');
  submit.disabled=true;
  try{
    await api('job',{kind:'collect',value:new FormData(form).get('url').trim(),limit:1,
      comment_limit:Number($('#collect-comment-limit')?.value||50)});
    await load();notice('已加入待采集。打开「待采集」核对后开始本轮。');
  }catch(err){notice(err.message);}finally{submit.disabled=false;}
});

document.addEventListener('submit',event=>{
  if(event.target.id!=='queue-filter')return;
  event.preventDefault();
  ui.queueQuery=new FormData(event.target).get('q');
  ui.queuePage=1;
  render();
});
