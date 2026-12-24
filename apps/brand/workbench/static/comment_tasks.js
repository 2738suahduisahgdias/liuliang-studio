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
    const cover = work?.cover_url || (work?.asset_ids?.length ? asset(work.asset_ids[0])?.url : '');
    const title = collectionTitle(job);
    const count = job.comment_ids?.length || 0;
    const progress = job.status === 'running' ? `<progress value="${count}" max="${job.comment_limit || 50}" aria-label="本次已采评论"></progress>` : '';
    return `<article class="work-queue-card">
      ${cover ? `<img class="work-queue-cover" src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` :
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
  const group = (name, rows) => rows.length ? `<section class="stack"><h4>${name} · ${rows.length}</h4>
    <div class="work-queue-grid">${rows.map(item).join('')}</div></section>` : '';
  return `<section id="work-queue" class="panel stack">
    <div class="split"><div><h3>待采集</h3><p class="tiny">${waiting.length} 篇待采集 · ${active.length} 篇本轮处理中</p></div>
    ${button('收起队列','collection-toggle')}</div>
    <div class="row">${waiting.length && !active.length ? button('开始本轮','collection-start','','primary') : ''}
      ${active.length ? button('暂停采集','collection-pause') : ''}</div>
    ${!waiting.length && !active.length && !review.length ? '<p class="muted">队列为空。从搜索结果选择作品加入待采集。</p>' : ''}
    ${group('本轮处理中',active)}${group('待采集',waiting)}${group('待处理',review)}
    ${recent.length ? `<details><summary>最近结果</summary>${group('最近结果',recent)}</details>` : ''}
    <details><summary>采集规则</summary><p class="tiny">每轮最多 5 篇，每篇最多 50 条。操作间隔至少 3 秒，篇间休息 60 秒。本轮结束后可立即手动开始下一轮。遇到异常会暂停本轮。</p></details>
  </section>`;
}

const notesBeforeCollection = notes;
notes = function () {
  const jobs = workQueueJobs();
  const count = jobs.filter(j => ['waiting','queued','running'].includes(j.status)).length;
  const issue = jobs.filter(j => ['failed','verification','paused'].includes(j.status)).length;
  const entry = `<button data-action="collection-toggle" aria-expanded="${!!ui.workQueueOpen}" aria-controls="work-queue">待采集${count ? ' · '+count : ''}${issue ? ' · '+issue+' 待处理' : ''}</button>`;
  const page = notesBeforeCollection().replace('<section class="panel stack">',`<section class="panel stack"><h3>查找作品</h3>${!state.executor?.connected||!state.executor?.enabled?'<div class="taskbar split" role="status"><span>'+(!state.executor?.connected?'执行器未连接，搜索不会执行。请在 Chrome 配对本工作台（8794）的执行器。':'自动执行已暂停，搜索不会执行。')+'</span>'+button('连接设置','tab','settings')+'</div>':''}`)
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
  const card = (action, id, title, detail, selected) => `<button class="collection-card"
    data-action="${action}" data-id="${esc(id)}" aria-pressed="${selected}"><strong>${esc(title)}</strong>
    <small>${esc(detail)}</small></button>`;
  const selectedJob = state.jobs.find(j=>j.id===filter.collectionJob);
  const source = note(filter.source);
  const scope = group ? (group.legacy ? '历史单篇' : '采集批次 '+group.at) : '全部历史评论';
  const scopedCount = state.comments.filter(commentInCollection).length;
  const panel = `<section class="panel stack" id="lead-collections"><h3>采集任务</h3>
    <p class="lead-scope"><strong>当前范围</strong> · ${esc(scope)}${selectedJob ? ' / '+esc(collectionTitle(selectedJob)) : ''} · 范围共 ${scopedCount} 条
    ${source ? `<span> · 来源筛选：${esc(source.title)}</span>` : ''}</p>
    <p class="tiny">每次开始本轮会为新采集的作品建立一个批次。恢复采集继续计入原批次。</p>
    <div class="collection-grid">${groups.map(g => {
      const count = new Set(g.jobs.flatMap(j => j.comment_ids || [])).size;
      return card('collection-batch',g.id,g.legacy ? '历史单篇 · '+collectionTitle(g.jobs[0]) : '采集批次 · '+(g.at || ''),
        g.legacy ? (g.jobs[0].comment_ids ? count+' 条' : '未记录评论归属') : g.jobs.length+' 篇 · '+count+' 条',filter.collectionBatch===g.id);
    }).join('')}
    ${card('collection-batch','','全部历史评论','查看所有来源',!filter.collectionBatch && !filter.collectionJob)}</div>
    ${group ? `<h4>批次内作品</h4><div class="collection-grid">
      ${card('collection-item','','本批全部作品',group.jobs.length+' 篇',!filter.collectionJob)}
      ${group.jobs.map(j => card('collection-item',j.id,collectionTitle(j),
        (j.comment_ids ? j.comment_ids.length+' 条' : j.manual_analysis ? '0 条' : '未记录评论归属')+' · '+(status[j.status] || j.status),filter.collectionJob===j.id)).join('')}
      </div>` : ''}
    ${filter.collectionJob ? button('分析本篇评论','collection-analyze',filter.collectionJob) : ''}
    <p class="tiny">评论图片保存在工作台安装目录下的 <code>data/assets/</code>。</p></section>`;
  const filterScope = `<p class="tiny">统计范围：${esc(scope)}${selectedJob?' / '+esc(collectionTitle(selectedJob)):''} · 地区人数按该范围的评论用户去重，独立于下方匹配数。</p>`;
  return leadsBeforeCollection().replace('<section class="panel stack" id="lead-filters">','<section class="panel stack" id="lead-filters">'+filterScope).replace('<div id="lead-collection-slot"></div>',panel);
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
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b||!['collection-toggle','collection-remove','collection-resume','collection-start','collection-pause','collection-view','collection-batch','collection-item','collection-analyze'].includes(b.dataset.action))return;e.stopImmediatePropagation();b.disabled=true;try{const a=b.dataset.action;
if(a==='collection-toggle'){
  const query = $('#search-query');
  if(query) Object.assign(ui,{query:query.value,limit:$('#search-limit').value,
    sort:$('#search-sort').value,noteType:$('#search-type').value,authorRegion:$('#search-author-region').value});
  ui.workQueueOpen=!ui.workQueueOpen;render();return;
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
  Object.assign(filter,{source:'全部笔记',region:'全部地区'});
  if(a==='collection-view')Object.assign(filter,{q:'',category:'全部',stage:'全部',time:'全部时间',dedupe:false});
  tab='leads';render();return;
}if(a==='collection-analyze'){await api('analyze',{job_id:b.dataset.id});notice('分析完成，请查看判断和待审核话术。');}else {await api(a,{});window.postMessage({type:'xhs-search-wake'},location.origin);}await load();}catch(err){notice(err.message);}finally{b.disabled=false;}},true);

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
