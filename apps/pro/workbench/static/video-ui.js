'use strict';
function originalWorkCard(n){
  if(!n._original)return '';
  const r=n._original, show=value=>esc(value??'未展示');
  return `<details class="work-original-card"><summary>查看本轮原始卡片</summary>
    <p class="tiny">第 ${n._originalRank} 篇 · ${esc(readableTime(n._originalAt))}</p>
    <p>标题 · ${show(r.title)}</p><p>作者 · ${show(r.author)}</p>
    <p>封面 · ${r.cover_url?`<a href="${esc(r.cover_url)}" target="_blank" rel="noopener noreferrer">查看当时记录的封面链接</a>`:'未展示'}</p>
    <p>类型 · ${show(r.note_type)} · 发布 · ${show(r.published_time_raw||r.published_at)}</p>
    <p>赞 ${show(r.likes)} · 评 ${show(r.platform_comment_count)} · 藏 ${show(r.saves)}</p></details>`;
}

function workCoverSources(note){
  if(!note)return [];
  const remote=note.cover_url, local=asset(note.asset_ids?.[0])?.url;
  let cached='';
  if(remote&&/^[a-f0-9]{24}$/.test(note.id)){
    try{
      const u=new URL(remote),key=u.pathname.split('/').pop().split('!')[0];
      if(u.protocol==='https:'&&u.hostname.endsWith('.xhscdn.com')&&/^[A-Za-z0-9_.-]{1,160}$/.test(key))
        cached='/covers/'+note.id+'/'+key;
    }catch{}
  }
  return [...new Set([cached,local,remote,note.image_urls?.[0]].filter(Boolean))];
}
function workCoverAttributes(sources){
  return `src="${esc(sources[0])}" data-work-cover-fallbacks="${esc(JSON.stringify(sources.slice(1)))}" loading="lazy" referrerpolicy="no-referrer"`;
}

const videoContentEditor=contentEditor,videoImageSettings=imageSettings;
cards = function () {
  return visibleCards().map(n => {
    const covers=workCoverSources(n);
    const collected=n.collected_count||0, author=n.author||'作者未记录';
    const metrics=[['点赞',n.likes==='赞'?null:n.likes,'likes'],['评论',n.platform_comment_count??n.displayed_count,'platform_comment_count'],['收藏',n.saves??n.favorites,'saves']];
    const pending=workQueueJobs().find(j=>['waiting','queued','running','paused','verification'].includes(j.status)&&j.value?.match(/\/([a-f0-9]{24})(?:[/?#]|$)/)?.[1]===n.id);
    return `<article class="note-card video-note">
      <div class="note-cover">
        <small class="cover-placeholder">${covers.length?'正在加载封面':'暂无封面'}</small>
        ${covers.length?`<img class="cover-image" ${workCoverAttributes(covers)} alt="封面">`:''}
        <label class="cover-select"><input type="checkbox" aria-label="选择 ${esc(n.title)}" data-note-check="${esc(n.id)}" ${ui.selected.has(n.id)?'checked':''}></label>
        ${n.note_type&&n.note_type!=='全部'?`<span class="media-kind">${esc(n.note_type)}</span>`:''}

        <div class="video-cover-actions">${button('一键克隆','clone',n.id,'primary')}
          ${pending?`<span>${esc(pending.status==='waiting'?'待采集':status[pending.status]||pending.status)}</span>`:button('加入待采集','collect-card',n.id)}</div>
      </div>
      <div class="note-info">
        <h3><a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer" title="${esc(n.title)}">${esc(n.title)}</a></h3>
        <div class="video-note-author">${n.author_avatar_url?`<img class="video-note-avatar" src="${esc(n.author_avatar_url)}" referrerpolicy="no-referrer" alt="" loading="lazy">`:`<span class="video-note-avatar" aria-hidden="true">${esc(author.slice(0,1))}</span>`}
          <span title="${esc(author)}">${esc(author)}</span><small>${esc(n.author_region||'未核验属地')}</small></div>
        <p class="video-note-published tiny">发布：${esc(readableTime(n.published_time_raw||n.published_at||'搜索页未展示'))}</p>
        <dl class="video-note-metrics" aria-label="平台互动数据">${metrics.map(([label,value,key])=>{
          const metric=metricDisplay(n,key,value);
          return `<div><dt>${label}</dt><dd data-work="${esc(n.id)}" data-work-metric="${key}" title="${esc(metric.title)}">${esc(metric.text)}</dd></div>`;
        }).join('')}</dl>
        <div class="video-note-local"><small>已采 ${collected} 条</small>${collected?button('看评论','note-leads',n.id):''}</div>
        ${n._original&&!n._original.author&&n.author?`<p class="tiny">作者由${esc(n._archiveFields?.author?.source||'本地记录')}补齐</p>`:''}
        ${n.author_conflict?'<p class="tiny">作者身份存在不同记录，待核对</p>':''}
        ${n._collectedView?`<p class="tiny">${n.collection_at||n.collected_at?'已采评论':'已读详情 · 评论未采集'}</p>
          ${n.text?`<details class="work-original-card"><summary>查看采集正文</summary><p>${esc(n.text)}</p></details>`:''}
          ${n._collectionBatch?button('查看采集批次','workspace-batch-lead',n._collectionBatch):n._collectionJob?button('查看采集任务','view-job',n._collectionJob):''}`:''}
        ${originalWorkCard(n)}

      </div></article>`;
  }).join('') || '<p>暂无作品</p>';
};

contentEditor=function(d){if(!d)return '<section class="panel empty">从作品一键克隆，或新建图文草稿。</section>';if(ui.editorClosed)return '<section class="panel"><h3>'+esc(d.title||'未命名草稿')+'</h3><p>'+d.asset_ids.length+'张图片 · '+esc(d.status==='draft'?'草稿':status[d.status]||d.status)+' · v'+d.revision+'</p>'+button('打开编辑面板','content-open',d.id,'primary')+'</section>';if(d.source_note&&d.status==='draft')return cloneEditor(d);let html=videoContentEditor(d).replace('<section class="panel stack">','<section class="panel stack video-editor" role="dialog" aria-modal="true" aria-label="图文编辑面板">');html=html.replace('<fieldset ','<div class="editor-close">'+button('关闭编辑','close-content')+'</div><fieldset ');return '<div class="editor-backdrop">'+html+'</div>';};
imageSettings=function(){const c=state.image_config||{};return videoImageSettings().replace('<h3>图像服务 · 图生图</h3>','<h3>图像引擎 · 图生图</h3><label>调用方式<select id="image-mode"><option value="cli" '+(c.mode!=='api'?'selected':'')+'>Codex CLI（原生图像生成）</option><option value="api" '+(c.mode==='api'?'selected':'')+'>图像 API</option></select></label><label>Codex CLI路径<input id="image-cli" value="'+esc(c.cli_path||'codex')+'"></label>').replace('使用兼容 /images/edits 的图像服务。未配置时明确提示，不用文本模型假装生成图片。','默认使用Codex CLI原生图像生成，校验真实输出图片；API模式才需要服务地址和密钥。');};
window.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.dataset.action!=='close-content')return;e.preventDefault();e.stopImmediatePropagation();if(featureBusy){notice('当前操作尚未完成，请稍后关闭。');return;}try{const d=content(ui.contentId)||state.contents?.at(-1);if(d?.status==='draft')await saveContent();ui.editorClosed=true;render();notice('已保存并关闭编辑面板。');}catch(err){notice(err.message);}},true);

function cloneVersions(d){
  const tasks=(state.clone_image_tasks||[]).filter(t=>t.content_id===d.id);
  return tasks.map(t=>{
    const original=note(d.source_note)?.asset_ids?.indexOf(t.asset_id)??-1;
    const index=original>=0?original:d.asset_ids.indexOf(t.asset_id);
    const result=asset(t.result_asset_id);
    const label={queued:'等待生成',running:'正在生成和保存',done:'已保存',failed:'生成失败'}[t.status];
    return `<article class="clone-version"><div><strong>${index<0?'原图 '+esc(t.asset_id):'原图 '+(index+1)} · 版本 V${t.version}</strong>
      <p>${esc(label)}</p>${t.error?`<p>${esc(t.error)}</p>`:''}${t.status==='failed'?button('重试','clone-image-retry',t.id):''}</div>
      ${result?`<a href="${esc(result.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(result.url)}" alt="已保存生成图"></a>`:''}</article>`;
  }).join('')||'<p class="tiny">还没有生成版本。</p>';
}
function cloneEditor(d){
  const n=note(d.source_note), selected=imageSelection(d), count=d.asset_ids.filter(id=>selected.has(id)).length;
  return `<div class="editor-backdrop"><section class="panel stack video-editor clone-editor" role="dialog" aria-modal="true" aria-labelledby="clone-editor-title">
    <div class="split"><h3 id="clone-editor-title">编辑图文草稿</h3>${button('关闭编辑','close-content')}</div>
    <div class="clone-read"><strong>${ui.editorEntry==='clone'?'原帖图文已读入':'已打开本地草稿'}</strong><p>${esc(d.title||'未命名草稿')} · ${d.asset_ids.length} 张图片 · v${d.revision}</p></div>
    <p class="tiny">来源作品 · ${esc(n?.title||d.title)}</p>
    <div class="clone-layout">
      <section class="stack"><h4>图片素材 <small>（${d.asset_ids.length}/18）</small></h4>
      <div class="clone-materials">${d.asset_ids.map((id,i)=>`<article class="clone-tile">
        <img src="${esc(asset(id)?.url)}" alt="素材 ${i+1}"><span>${i+1}</span>
        <div>${button('↑','asset-up',id)}${button('↓','asset-down',id)}${button('×','asset-remove',id)}</div></article>`).join('')}</div></section>
      <section class="stack">
        <label>标题<input id="content-title" maxlength="20" value="${esc(d.title)}"></label>
        <label>正文<textarea id="content-body" maxlength="1000" rows="9">${esc(d.body)}</textarea></label>
        <label>话题标签<input id="content-tags" placeholder="多个话题用逗号分隔" value="${esc(d.tags.join(','))}"></label>
        <label>可见范围<select id="content-visibility">${opts(['公开可见','仅自己可见'],d.visibility)}</select></label>
        <label>发布账号<input disabled value="${esc(state.account.name)}"></label>
      </section>
    </div>
    <section class="panel stack">
      <h4>AI 图生图</h4>
      <div class="image-picks clone-picks">${d.asset_ids.map((id,i)=>`<label><img src="${esc(asset(id)?.url)}" alt=""><span><input type="checkbox" data-image-pick="${esc(id)}" data-content="${esc(d.id)}" ${selected.has(id)?'checked':''}> 原图 ${i+1}</span></label>`).join('')}</div>
      <div class="row">${button('全选原图','clone-pick-all',d.id)}${button('清空选图','clone-pick-none',d.id)}<span id="clone-count" role="status">已选 ${count} 张</span></div>
      <label>图生图提示词 · 长边目标 768，保留原图比例<textarea id="batch-image-prompt" maxlength="3960" rows="4">${esc(ui.imagePrompt??'保留原图主体、构图和宽高比例，调整背景细节。')}</textarea></label>
      <p class="tiny">AI 接入 · 使用账号页配置的 Codex CLI 或图像 API，逐张生成并保存到本地。</p>
      <div>${button('生成选中图片（'+count+' 张）','clone-image-create',d.id,'primary')}</div>
      <div class="stack" id="clone-versions" data-content="${esc(d.id)}">${cloneVersions(d)}</div>
    </section>
    <div class="row">${button('保存草稿','content-save',d.id,'primary')}<a class="button" href="/clone.zip?id=${encodeURIComponent(d.source_note)}" download>下载原始图文</a></div>
  </section></div>`;
}

function updateCloneSelection(d){
  const count=d.asset_ids.filter(id=>imageSelection(d).has(id)).length;
  const message=$('#clone-count'), generate=$('[data-action="clone-image-create"]');
  if(!message||!generate)return;
  message.textContent='已选 '+count+' 张';
  generate.textContent='生成选中图片（'+count+' 张）';
  generate.disabled=!count;
}
document.addEventListener('change',e=>{
  if(e.target.dataset.imagePick&&$('#clone-versions'))updateCloneSelection(content(e.target.dataset.content));
});
window.addEventListener('click',async e=>{
  const b=e.target.closest('button'),a=b?.dataset.action;
  if(!['clone-pick-all','clone-pick-none','clone-image-create','clone-image-retry'].includes(a))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(featureBusy)return;
  const d=content(ui.contentId);
  if(a==='clone-pick-all'||a==='clone-pick-none'){
    ui.imageSelections[d.id]=new Set(a==='clone-pick-all'?d.asset_ids:[]);
    document.querySelectorAll('.clone-picks [data-image-pick]').forEach(input=>{input.checked=a==='clone-pick-all';});
    updateCloneSelection(d);return;
  }
  featureBusy=true;b.disabled=true;
  try{
    if(a==='clone-image-create'){
      const prompt=$('#batch-image-prompt').value.trim();
      if(!prompt)throw Error('请输入图生图提示词。');
      await saveContent();
      await api(a,{id:d.id,asset_ids:d.asset_ids.filter(id=>imageSelection(d).has(id)),prompt});
      notice('图片任务已排队。');
    }else await api(a,{id:b.dataset.id});
    await refreshCloneVersions();
  }catch(err){notice(err.message);}finally{featureBusy=false;b.disabled=false;updateCloneSelection(d);}
},true);
async function refreshCloneVersions(){
  const panel=$('#clone-versions');
  if(!panel)return;
  const response=await fetch('/api/state');
  if(!response.ok||!panel.isConnected)return;
  const fresh=await response.json();
  if(!panel.isConnected)return;
  state.clone_image_tasks=fresh.clone_image_tasks;
  state.assets=fresh.assets;
  const html=cloneVersions(content(panel.dataset.content));
  if(panel.dataset.last!==html){panel.dataset.last=html;panel.innerHTML=html;}
}
setInterval(()=>{if(!document.hidden&&!featureBusy)refreshCloneVersions().catch(()=>{});},1500);

document.addEventListener('load',event=>{
  const image=event.target;
  if(image.matches?.('.video-note .cover-image')){
    const label=image.parentElement.querySelector('.cover-placeholder');
    if(label)label.hidden=true;
  }
},true);
document.addEventListener('error',event=>{
  const image=event.target;
  if(!image.matches?.('[data-work-cover-fallbacks]'))return;
  const remaining=JSON.parse(image.dataset.workCoverFallbacks);
  if(remaining.length){
    const next=remaining.shift();
    image.dataset.workCoverFallbacks=JSON.stringify(remaining);
    image.src=next;
  }else{
    image.hidden=true;
    const label=image.parentElement.querySelector('.cover-placeholder');
    if(label){label.hidden=false;label.textContent='封面暂不可用';}
  }
},true);
