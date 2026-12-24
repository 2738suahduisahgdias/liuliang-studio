'use strict';
const goalPresets = {
  lead: {label:'中医门店获客', audience:'中医馆和养生门店的经营者', need:'找到正在寻求 AI 获客工具、希望增加新客咨询的门店'},
  brand: {label:'苏泊尔品牌信息与公关', audience:'讨论苏泊尔的消费者', need:'发现品牌口碑、公关风险及消费者转向其他品牌的原因'}
};

function coverageReport(rows){
  const group=libraryBatch && collectionGroups().find(g=>g.id===libraryBatch);
  const jobs=group?group.jobs:state.jobs.filter(j=>j.kind==='collect'&&!j.detail_only);
  const target=j=>j.note_ids?.length?j.note_ids:[String(j.value||'').match(/\/(?:explore|search_result|item)\/([a-f0-9]{24})/)?.[1]].filter(Boolean);
  const ids=new Set(jobs.flatMap(target));
  const attempts=new Set(jobs.filter(j=>['failed','partial','running','verification','done','uncertain'].includes(j.status)).flatMap(target));
  const notes=state.notes.filter(n=>(!group||ids.has(n.id))&&(!libraryView.source||libraryView.source===n.id));
  const withRows=new Set(state.comments.map(c=>c.note_id));
  const coverage={'未采评论':0,'已核验 0 条':0,'有本地评论':0,'已尝试，数量待核实':0};
  for(const n of notes){
    const zero=n.complete===true && n.end_reached===true && (n.current_displayed_count??n.displayed_count)===0;
    const status=withRows.has(n.id)?'有本地评论':zero?'已核验 0 条':attempts.has(n.id)||n.collected_at?'已尝试，数量待核实':'未采评论';
    coverage[status]++;
  }
  const model={'未跑模型':0,'模型已判断':0,'模型判断不出':0,'来源未记录':0};
  for(const c of rows){
    const method=c.classification_method||'';
    const known=c.analysis_fingerprint||/CLI|模型 API/i.test(method);
    const status=known?(c.category==='待判断'?'模型判断不出':'模型已判断'):/规则/.test(method)?'未跑模型':'来源未记录';
    model[status]++;
  }
  const authors=authorIpLocations(), users=new Set(rows.map(c=>c.user_id).filter(Boolean));
  const sources=new Map();
  for(const id of users){
    const ip=authors.get(id),source=ip?.region?ip.source:'暂无属地';
    if(!sources.has(source))sources.set(source,{count:0,latest:''});
    const entry=sources.get(source);entry.count++;
    if(ip?.region&&Date.parse(ip.at)>(Date.parse(entry.latest)||0))entry.latest=ip.at;
  }
  const counts=obj=>Object.entries(obj).map(([label,n])=>`<span>${esc(label)} <strong>${n}</strong></span>`).join(' · ');
  return `<section class="stack"><h4>采集和判断覆盖</h4><p>作品范围共 ${notes.length} 篇 · ${group?'所选批次':'本地作品'}${libraryView.source?' / 所选作品':''}，按作品累计记录统计</p><p>${counts(coverage)}</p>
    <p>历史分类 · 当前筛选 ${rows.length} 条评论</p><p>${counts(model)}</p>
    <h4>评论作者的 IP 属地来源</h4><p class="tiny">每个有稳定 ID 的账号计一次，采用最近有效的本地观察。下列时间是对应来源最近一次记录时间。</p>
    ${[...sources].map(([source,x])=>`<p>${esc(source)} · ${x.count} 人 · ${esc(x.latest?readableTime(x.latest):'无观察时间')}</p>`).join('')||'<p>当前范围没有可关联的作者。</p>'}</section>`;
}

function purposeDialog(title){
  const d=document.createElement('dialog'),origin=document.activeElement;
  d.className='purpose-dialog';d.setAttribute('aria-labelledby','purpose-title');
  d.innerHTML=`<div class="stack"><header class="split"><h2 id="purpose-title">${esc(title)}</h2><button type="button" data-close>关闭</button></header><div data-body class="stack"></div><p role="status" aria-live="polite"></p></div>`;
  d.querySelector('[data-close]').onclick=()=>d.close();
  d.addEventListener('close',()=>{d.remove();if(origin?.isConnected)origin.focus();},{once:true});
  document.body.append(d);d.showModal();return d;
}

function openPurposeDialog(rows,scope){
  if(!rows.length){notice('当前范围没有评论，请调整筛选。');return;}
  const d=purposeDialog('按目标分析'), msg=d.querySelector('[role=status]'),body=d.querySelector('[data-body]');
  body.innerHTML=`<form class="stack"><p>${esc(scope)} · ${rows.length} 条评论</p>
    <label>分析用途<select name="mode" required><option value="">请选择用途</option><option value="lead">获客</option><option value="brand">品牌信息与公关</option></select></label>
    <div class="row"><span>常用目标</span>${Object.entries(goalPresets).map(([id,g])=>`<button type="button" data-preset="${id}">${g.label}</button>`).join('')}</div>
    <label>这次想找谁<input name="audience" required maxlength="1000" placeholder="例如，正在评价苏泊尔产品的消费者"></label>
    <label>要解决什么需求<textarea name="need" required maxlength="1000" rows="2" placeholder="例如，识别品牌争议和转向竞品的原因"></textarea></label>
    <button class="primary" type="submit">开始分析 ${rows.length} 条评论</button></form>`;
  const form=body.querySelector('form');
  form.onclick=e=>{const preset=e.target.closest('[data-preset]')?.dataset.preset;if(!preset)return;
    form.elements.mode.value=preset;form.elements.audience.value=goalPresets[preset].audience;form.elements.need.value=goalPresets[preset].need;};
  let requestId=crypto.randomUUID();
  form.oninput=()=>{requestId=crypto.randomUUID();};
  form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('[type=submit]');if(btn.disabled)return;
    btn.disabled=true;msg.textContent='正在保存本批范围和目标…';
    try{const r=await api('purpose-create',{id:requestId,mode:form.elements.mode.value,audience:form.elements.audience.value,need:form.elements.need.value,scope,comment_ids:rows.map(c=>c.id)});
      if(d.open)await runPurpose(d,r.id);
    }catch(err){msg.textContent=err.message;btn.disabled=false;}};
}

async function openPurposeHistory(){
  const d=purposeDialog('分析批次报告');
  try{await showPurpose(d,'',1);}catch(e){d.querySelector('[role=status]').textContent=e.message;}
}

async function showPurpose(d,id,page){
  const data=await api('purpose-report',{id,page});
  if(!d.open)return;
  const body=d.querySelector('[data-body]'), msg=d.querySelector('[role=status]');
  msg.textContent='';
  const batch=data.batches.find(b=>b.id===id);
  if(!batch){
    body.innerHTML=data.batches.length?data.batches.map(b=>`<article class="panel stack"><strong>${esc(b.need)}</strong><span>${b.mode==='lead'?'获客':'品牌信息与公关'} · ${esc(b.audience)}</span><span class="tiny">${esc(b.scope)} · ${esc(readableTime(b.at))} · 已分析 ${b.analyzed}/${b.total}</span><button data-open="${esc(b.id)}">查看报告</button></article>`).join(''):'<p>还没有分析批次。在评论库筛选评论后，点击「按目标分析当前结果」。</p>';
  }else{
    const locations=authorIpLocations();
    body.innerHTML=`<div class="row"><button data-overview>返回批次列表</button>${batch.analyzed<batch.total?'<button class="primary" data-resume>继续分析未完成项</button>':''}</div>
    <section class="panel stack"><h3>${esc(batch.need)}</h3><p>${batch.mode==='lead'?'获客':'品牌信息与公关'} · ${esc(batch.audience)}</p><p>${esc(batch.scope)} · ${esc(readableTime(batch.at))}</p>
    <p>本批共 ${batch.total} 条 · 未完成模型判断 ${batch.total-batch.analyzed} · 匹配 ${batch.matches||0} · 不匹配 ${batch.misses||0} · 模型判断不出 ${batch.uncertain||0}</p>
    ${batch.error?`<p role="alert">${esc(batch.error)}</p>`:''}</section>
    ${data.items.map(r=>{const ip=locations.get(comment(r.comment_id)?.user_id);return `<article class="panel stack"><strong>${esc(r.title)}</strong><p>原评论 · ${esc(r.text||'无文字')}</p>
    <p>评论原意 · ${esc(r.meaning||'等待提取')}</p>${r.evidence?`<p class="tiny">原文依据 · ${esc(r.evidence)}</p>`:''}
    <p><strong>本次目标 · ${esc(r.verdict||'等待模型判断')}</strong> ${esc(r.reason||'')}</p>
    <p class="tiny">作者当前本地 IP 属地 · ${ip?.region?`${esc(ip.region)} · ${esc(ip.source)} · ${esc(readableTime(ip.at))}`:'暂无有效观察'}</p></article>`;}).join('')}
    ${batch.total>50?`<nav class="row"><button data-page="${page-1}" ${page===1?'disabled':''}>上一页</button>第 ${page} / ${Math.ceil(batch.total/50)} 页<button data-page="${page+1}" ${page*50>=batch.total?'disabled':''}>下一页</button></nav>`:''}`;
  }
  body.onclick=async e=>{const b=e.target.closest('button');if(!b)return;b.disabled=true;
    try{if(b.hasAttribute('data-resume'))await runPurpose(d,id);
      else await showPurpose(d,b.dataset.open|| (b.hasAttribute('data-page')?id:''),Number(b.dataset.page||1));}
    catch(err){msg.textContent=err.message;b.disabled=false;}};
}

async function runPurpose(d,id){
  const body=d.querySelector('[data-body]'),msg=d.querySelector('[role=status]');
  body.onclick=null;body.innerHTML='<p>正在分析本批评论。关闭后会保存当前一组的结果，之后可在「分析批次报告」继续。</p>';
  msg.textContent='正在读取原意并判断目标匹配…';
  try{
    while(d.open){
      const r=await api('purpose-step',{id});if(!d.open)return;
      if(r.done)break;
      msg.textContent=`已完成 ${r.analyzed} / ${r.total} 条，正在处理下一组…`;
    }
    if(d.open)await showPurpose(d,id,1);
  }catch(err){if(d.open){await showPurpose(d,id,1);msg.textContent=err.message;}}
}
