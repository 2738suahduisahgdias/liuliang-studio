'use strict';
// One readable merchant dossier. Only the presentation and goal-specific
// intercept records change; existing merchant, note and comment data stay put.
let interceptData=null,interceptMerchant='',interceptLoading=false,interceptRun='',interceptFilter='全部',interceptComment='',interceptBusy=false;
const interceptLabels={product:'项目或产品',price_per_person:'人均价格',promotion:'团购或优惠',action:'近期动作',rating:'评分',category:'门店分类',name:'名称',address:'地址',hours:'营业时间',shop_status:'营业状态',review_count:'评价数',note_count:'地点笔记数',latitude:'纬度',longitude:'经度'};
function interceptLinked(m){
 const ids=new Set((marketData?.comment_links||[]).filter(x=>x.merchant_id===m.id).map(x=>x.comment_id));
 return (state.comments||[]).filter(c=>ids.has(c.id));
}
function interceptState(c){
 const item=interceptData?.items?.find(x=>x.comment_id===c.id);
 return {item,verdict:item?.override?.verdict||item?.result?.verdict||'待判断'};
}
function dossierNotes(m){
 const links=(marketData.note_links||[]).filter(x=>x.merchant_id===m.id),seen=new Set();
 const cards=links.map(link=>{
  if(seen.has(link.note_id))return '';seen.add(link.note_id);
  const n=note(link.note_id);if(!n)return '';
  const count=interceptLinked(m).filter(c=>c.note_id===n.id).length;
  return `<article class="dossier-note"><div class="dossier-note-cover">${n.cover_url?`<img src="${esc(n.cover_url)}" alt="${esc(n.title||'作品')}封面" loading="lazy">`:'<span>未保存封面</span>'}</div><div><small>${esc(link.relation)} · ${count} 条已关联评论</small><h4>${esc(n.title||'标题未记录')}</h4><p>${esc(n.author||'作者未记录')}</p>${n.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a>`:''}</div></article>`;
 }).join('');
 const historical=merchantSourceRows(m).filter(s=>s.kind==='作品'&&!seen.has(marketUrlNote(s.url)?.id)).map(s=>`<article class="dossier-note dossier-note-history"><div><small>仅有历史来源链接 · ${esc(marketShortTime(s.observed_at))}</small><h4>${esc(s.label||'标题未记录')}</h4><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a></div></article>`).join('');
 return `<section class="panel dossier-section" aria-label="小红书作品"><div class="dossier-section-head"><div><p class="dossier-kicker">小红书</p><h3>地点关联作品</h3></div><span>${seen.size} 篇已收录</span></div><div class="dossier-note-grid">${cards+historical||'<p class="muted">尚无已关联作品。</p>'}</div><form id="market-note-form" class="market-inline-form dossier-inline"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>关联已收录原帖<input name="url" type="url" required placeholder="粘贴已收录的原帖链接"></label><label>关联依据<select name="relation"><option>地点关联</option><option>账号发布</option><option>提及门店</option></select></label><button type="submit">关联作品</button></form></section>`;
}
function dossierCommentCard(c,m){
 const n=note(c.note_id),{verdict}=interceptState(c);
 return `<button type="button" class="dossier-comment-card" data-action="intercept-comment" data-id="${esc(c.id)}" aria-pressed="${interceptComment===c.id}"><span class="dossier-comment-top"><strong>${esc(c.user||'昵称未记录')}</strong><small class="dossier-verdict" data-verdict="${esc(verdict)}">${esc(verdict)}</small></span><span class="dossier-comment-quote">${esc(c.text||'图片评论，原文未记录')}</span><span class="dossier-comment-meta">${esc(n?.title||'原帖未记录')} · ${esc(c.displayed_time||'时间未记录')}</span></button>`;
}
function dossierCommentDetail(m,comments){
 const c=comments.find(x=>x.id===interceptComment)||comments[0];if(!c)return '<p class="muted">还没有关联评论。</p>';
 const n=note(c.note_id),{item,verdict}=interceptState(c),result=item?.result,override=item?.override;
 const linked=(marketData.comment_links||[]).some(x=>x.merchant_id===m.id&&x.comment_id===c.id&&x.relation==='竞争对象评论');
 const owner=c.user_id?'user:'+c.user_id:'comment:'+c.id;
 const records=(state.contact_records||[]).filter(x=>x.owner===owner).length,followup=state.contact_followups?.[owner];
 const quote=result?.quote?`<blockquote>“${esc(result.quote)}”</blockquote>`:'<p class="muted">尚无可核对的原话证据。</p>';
 return `<aside class="dossier-comment-detail" aria-label="评论判断详情"><div class="dossier-section-head"><div><p class="dossier-kicker">原评论与判断</p><h4>${esc(c.user||'昵称未记录')}</h4></div><button type="button" class="dossier-detail-close" data-action="intercept-close">返回评论</button></div><p class="dossier-full-comment">${esc(c.text||'图片评论，原文未记录')}</p><p class="dossier-meta">${esc(c.displayed_time||'时间未记录')} · ${esc(c.comment_region||'属地未记录')} · ${c.user_id?'稳定用户 ID 已记录':'用户 ID 待核实'}</p><div class="dossier-links">${n?.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a>`:''}${c.profile_url?`<a href="${esc(c.profile_url)}" target="_blank" rel="noopener noreferrer">查看用户主页 ↗</a>`:''}</div><div class="dossier-evidence"><strong class="dossier-verdict" data-verdict="${esc(verdict)}">${esc(verdict)}</strong>${result?`${quote}<dl><dt>需求信号</dt><dd>${esc(result.need_signal)}</dd><dt>目标匹配</dt><dd>${esc(result.goal_fit)}</dd><dt>截客理由</dt><dd>${esc(result.reason)}</dd><dt>联系前核对</dt><dd>${result.checks.length?result.checks.map(esc).join('；'):'模型判断仍需人工确认服务与沟通时机'}</dd></dl><p class="dossier-meta">判断于 ${esc(marketShortTime(item.evaluated_at))} · ${esc(interceptData.selected?.model_name||'模型未记录')} · ${esc(interceptData.selected?.model_version||'模型版本未提供')} · ${esc(interceptData.selected?.prompt_version||'判断规则未记录')}</p>`:'<p class="muted">尚未按本次目标完成判断。原评论可先查看，不据此联系。</p>'}${override?`<p class="dossier-override">人工改为「${esc(override.verdict)}」：${esc(override.reason)} · ${esc(marketShortTime(override.at))}</p>`:''}</div><p class="dossier-meta">${records?`已有 ${records} 条沟通记录`:'暂无沟通记录'}${followup?' · 已有下次跟进安排':''}</p>${result?`<form id="market-intercept-override" class="dossier-override-form"><input type="hidden" name="run_id" value="${esc(interceptData.selected.id)}"><input type="hidden" name="comment_id" value="${esc(c.id)}"><label>人工修正<select name="verdict">${['可联系','先核对','仅作情报','不适合'].map(v=>`<option ${verdict===v?'selected':''}>${v}</option>`).join('')}</select></label><label>修改依据<input name="reason" required maxlength="500" placeholder="写明核实到的新证据"></label><label class="dossier-check"><input type="checkbox" name="confirmed_checks" value="1">如改为「可联系」，我已逐项核实上面的待核项</label><button type="submit">保存人工判断</button><p role="status"></p></form>`:''}<div class="dossier-actions">${linked?'<span class="dossier-linked">已加入截客候选</span>':`<button type="button" data-action="intercept-candidate" data-id="${esc(c.id)}" ${verdict==='可联系'&&c.user_id?'':'disabled'}>加入截客候选</button>`}${c.user_id?button('进入同一份客户档案','market-open-lead',c.id):'<span class="muted">稳定用户 ID 待核实，暂不能进入客户档案</span>'}</div></aside>`;
}
function dossierIntercept(m){
 const comments=interceptLinked(m),run=interceptData?.selected;
 const shown=comments.filter(c=>interceptFilter==='全部'||interceptState(c).verdict===interceptFilter);
 const current=shown.find(c=>c.id===interceptComment)||shown[0];
 const progress=run?`<div class="dossier-progress" role="status"><div><strong>${esc(run.status)}</strong><span>${interceptData.done} / ${interceptData.total} 条</span></div><progress value="${interceptData.done}" max="${Math.max(1,interceptData.total)}"></progress>${run.error?`<p class="dossier-error">${esc(run.error)}</p>`:''}${interceptData.done<interceptData.total?`<button type="button" data-action="intercept-step" ${interceptBusy?'disabled':''}>${interceptBusy?'正在判断…':'继续判断本批'}</button>`:''}</div>`:'<p class="muted">先填本次目标，再判断评论。旧判断不会被新目标覆盖。</p>';
 return `<section class="panel dossier-section" id="dossier-comments" aria-label="商机评论与截客判断"><div class="dossier-section-head"><div><p class="dossier-kicker">小红书</p><h3>顾客原话与截客判断</h3></div><span>${comments.length} 条不同评论</span></div><form id="market-intercept-create" class="dossier-goal-form"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>我能提供的服务<input name="service" required maxlength="160" value="${esc(run?.service||'')}" placeholder="如针灸调理"></label><label>目标地区<input name="region" required maxlength="80" value="${esc(run?.region||m.city||'')}" placeholder="如成都市锦江区"></label><label>想找的需求<input name="need" required maxlength="240" value="${esc(run?.need||'')}" placeholder="如近期寻找可预约的门店"></label><label>评论起始日期<input name="since_date" type="date" required value="${esc(run?.since_date||'')}"></label><label class="dossier-check"><input type="checkbox" name="service_ready" value="1" ${run?.service_ready?'checked':''}>我已确认可以承接这项服务</label><button class="primary" type="submit" ${interceptBusy?'disabled':''}>按这个目标判断 ${comments.length} 条评论</button><p class="dossier-goal-help">每次目标单独保存；日期、属地和身份不明的评论会标为「先核对」，不会自动联系。</p></form>${interceptData?.runs?.length?`<div class="dossier-run-history"><strong>判断批次</strong>${interceptData.runs.map(r=>`<button type="button" data-action="intercept-run" data-id="${esc(r.id)}" aria-pressed="${run?.id===r.id}">${esc(r.service)} · ${esc(r.need)} · ${esc(marketShortTime(r.created_at))}</button>`).join('')}</div>`:''}${progress}<div class="dossier-filters" role="group" aria-label="截客判断筛选">${['全部','可联系','先核对','仅作情报','不适合','待判断'].map(v=>`<button type="button" data-action="intercept-filter" data-id="${v}" aria-pressed="${interceptFilter===v}">${v} <small>${comments.filter(c=>v==='全部'||interceptState(c).verdict===v).length}</small></button>`).join('')}</div><div class="dossier-comment-layout ${interceptComment?'detail-open':''}"><div class="dossier-comment-list">${shown.map(c=>dossierCommentCard(c,m)).join('')||'<p class="muted">当前筛选没有评论。</p>'}</div>${current?dossierCommentDetail(m,shown):''}</div></section>`;
}
function dossierFacts(m){
 const observations=(marketData.observations||[]).filter(o=>o.merchant_id===m.id).sort((a,b)=>String(b.observed_at).localeCompare(String(a.observed_at)));
 const verified=observations.filter(o=>marketObservationUsable(o)&&/已核实|已核对/.test(o.status||''));
 const current=new Map();for(const o of verified)if(!current.has(o.field))current.set(o.field,o);
 const fact=o=>{const source=marketData.sources.find(s=>s.id===o.source_id);return `<div class="dossier-fact"><strong>${esc(interceptLabels[o.field]||o.field)}</strong><span>${esc(o.value)}</span><small>${esc(source?.platform||'来源未记录')} · ${esc(marketShortTime(o.observed_at))}${source?.url?` · <a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">依据 ↗</a>`:''}</small></div>`};
 const isolated=observations.filter(o=>!marketObservationUsable(o)).length;
 return `<section class="panel dossier-section" aria-label="门店核实资料"><div class="dossier-section-head"><div><p class="dossier-kicker">当前资料</p><h3>已核实信息</h3></div><span>每个字段显示最近一次记录</span></div>${isolated?`<p class="dossier-warning">${isolated} 条归属待核或错配记录未计入当前资料。</p>`:''}<div class="dossier-facts">${[...current.values()].map(fact).join('')||'<p class="muted">还没有已核实资料。</p>'}</div>${observations.length>current.size?`<details class="dossier-history"><summary>查看历史观察 · ${observations.length-current.size} 条</summary>${observations.filter(o=>current.get(o.field)!==o).map(o=>fact(o)+`<small>记录状态：${esc(o.status||'未记录')}</small>`).join('')}</details>`:''}</section>`;
}
function dossierSources(m){
 const sources=merchantSourceRows(m),verified=sources.filter(s=>marketSourceUsable(s)&&/已核对|已核实/.test(s.status||'')),pending=sources.filter(s=>!verified.includes(s));
 const extensionReady=(state?.executor?.version||'0').split('.').concat('0','0').slice(0,3).reduce((n,x)=>n*1000+(Number(x)||0),0)>=5015;
 const rows=arr=>arr.map(s=>{const job=[...(state?.jobs||[])].reverse().find(j=>j.kind==='merchant-read'&&j.merchant_source_id===s.id);const status=job?({queued:'等待插件',running:'正在读取',done:'已保存',failed:'读取失败',verification:'需要平台验证',paused:'已暂停'})[job.status]||job.status:extensionReady?'插件尚未读取':'需更新插件至 0.5.19';return `<div class="dossier-source"><div>${marketSourceLink(s)}<small>${esc(s.status||'状态未记录')} · ${esc(marketShortTime(s.observed_at))}</small>${s.kind==='门店地点'&&verified.includes(s)?`<small>读取状态：${esc(status)}${job?.result?' · '+esc(job.result):''}</small>`:''}</div>${s.kind==='门店地点'&&verified.includes(s)?`<button type="button" data-action="market-read-source" data-id="${esc(s.id)}" data-merchant="${esc(m.id)}" ${extensionReady?'':'disabled'}>${job&&['queued','running'].includes(job.status)?'查看读取状态':'读取门店资料'}</button>`:''}</div>`}).join('');
 const options=verified.map(s=>`<option value="${esc(s.id)}">${esc(s.platform+' · '+s.kind+' · '+s.url)}</option>`).join('');
 return `<section class="panel dossier-section" aria-label="来源与维护"><div class="dossier-section-head"><div><p class="dossier-kicker">证据与维护</p><h3>来源链接</h3></div><span>${verified.length} 条可用 · ${pending.length} 条待核</span></div><div class="dossier-source-groups"><div><h4>已关联来源</h4>${rows(verified)||'<p class="muted">暂无可用来源。</p>'}</div><div><h4>归属待核或不符</h4>${rows(pending)||'<p class="muted">暂无待核来源。</p>'}</div></div><form id="market-source-form" class="market-inline-form dossier-inline"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>补充门店链接<input name="url" type="url" required placeholder="粘贴小红书或大众点评链接"></label><label>来源类型<select name="kind"><option>门店地点</option><option>门店账号</option><option>作品</option><option>评价</option><option>团购</option><option>其他</option></select></label><button type="submit">保存链接</button></form><div class="dossier-maintenance"><div class="split"><h4>门店维护</h4><button data-action="market-rival" data-id="${esc(m.id)}" data-value="${m.is_rival?'false':'true'}" aria-pressed="${!!m.is_rival}">${m.is_rival?'取消竞争关注':'关注为竞争门店'}</button></div>${verified.length?`<form id="market-observe-form" class="market-inline-form"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>记录内容<select name="field"><option value="product">项目或产品</option><option value="price_per_person">人均价格</option><option value="promotion">团购或优惠</option><option value="action">近期动作</option><option value="rating">评分</option><option value="category">门店分类</option></select></label><label>页面显示的内容<input name="value" required maxlength="500" placeholder="按页面原文记录"></label><label>证据来源<select name="source_id" required>${options}</select></label><button type="submit">保存观察</button><p role="status"></p></form><form id="market-location-form" class="market-inline-form"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>已核实纬度<input name="latitude" type="number" step="any" required value="${esc(m.latitude??'')}"></label><label>已核实经度<input name="longitude" type="number" step="any" required value="${esc(m.longitude??'')}"></label><label>坐标来源<select name="source_id" required>${options}</select></label><button type="submit">更新地图位置</button><p role="status"></p></form>`:'<p class="muted">先添加平台链接，再记录观察或地图位置。</p>'}</div></section>`;
}
marketDetail=function(m){
 return `<div class="dossier-flow" id="market-dossier"><section class="panel dossier-identity"><div><p class="dossier-kicker">门店档案 · ${esc(m.city||'城市待核')}${m.district?' / '+esc(m.district):''}</p><h2 id="market-detail-title" tabindex="-1">${esc(m.name)}</h2><p>${esc(m.address||'地址待核对')}</p></div><span class="badge">${m.latitude!=null&&m.longitude!=null?esc(m.location_precision||'位置有记录'):'位置待核实'}</span>${marketCoverage(m)}</section>${dossierNotes(m)}${dossierIntercept(m)}${marketReviewPanel(m)}${dossierFacts(m)}${dossierSources(m)}</div>`;
};
async function interceptFetch(m,run=''){
 if(!m||interceptLoading)return;
 interceptLoading=true;
 try{const q=new URLSearchParams({merchant_id:m,run_id:run});const response=await fetch('/api/market-intercept?'+q);const data=await response.json();if(!response.ok)throw Error(data.error||'读取判断记录失败');if(interceptMerchant!==m)return;interceptData=data;interceptRun=data.selected?.id||'';if(tab==='market')render();}
 catch(error){if(tab==='market')notice(error.message);}finally{interceptLoading=false;}
}
async function interceptRunSteps(run){
 if(interceptBusy)return;interceptBusy=true;render();
 try{
  while(interceptMerchant&&interceptData?.selected?.id===run&&interceptData.done<interceptData.total){
   const result=await api('market-intercept-step',{run_id:run});
   interceptData=result;render();
  }
  if(interceptData?.done===interceptData?.total)notice('本次评论判断已完成，逐条查看原话和核对项。');
 }catch(error){notice(error.message);await interceptFetch(interceptMerchant,run);}
 finally{interceptBusy=false;render();}
}
const renderBeforeDossier=render;
render=function(){
 renderBeforeDossier();if(tab!=='market'||!marketData)return;
 const m=marketData.merchants.find(x=>x.id===marketSelected)||marketData.merchants.find(x=>marketCityLabel(x.city)===marketCity);
 if(!m)return;
 if(interceptMerchant!==m.id){interceptMerchant=m.id;interceptData=null;interceptComment='';interceptFilter='全部';interceptRun='';interceptFetch(m.id);}
};
document.addEventListener('click',async event=>{
 const b=event.target.closest('[data-action]');if(!b||tab!=='market')return;
 const action=b.dataset.action;if(!['intercept-comment','intercept-close','intercept-filter','intercept-run','intercept-step','intercept-candidate'].includes(action))return;
 event.preventDefault();event.stopImmediatePropagation();
 if(action==='intercept-comment'){interceptComment=b.dataset.id;render();document.querySelector('.dossier-comment-detail')?.scrollIntoView({block:'nearest'});return;}
 if(action==='intercept-close'){interceptComment='';document.querySelector('#dossier-comments')?.classList.remove('detail-open');render();return;}
 if(action==='intercept-filter'){interceptFilter=b.dataset.id;interceptComment='';render();return;}
 if(action==='intercept-run'){interceptFetch(interceptMerchant,b.dataset.id);return;}
 if(action==='intercept-step'){if(interceptData?.selected)await interceptRunSteps(interceptData.selected.id);return;}
 if(action==='intercept-candidate'){
  b.disabled=true;try{await api('market-intercept-candidate',{run_id:interceptData.selected.id,comment_id:b.dataset.id});marketData=null;await marketRefresh();notice('已关联到截客候选，可进入同一份客户档案。');}
  catch(error){notice(error.message);b.disabled=false;}return;
 }
},true);
document.addEventListener('submit',async event=>{
 const form=event.target;if(!['market-intercept-create','market-intercept-override'].includes(form.id))return;
 event.preventDefault();event.stopImmediatePropagation();const button=form.querySelector('[type=submit]');button.disabled=true;
 try{
  const payload=Object.fromEntries(new FormData(form));
  if(form.id==='market-intercept-create'){
   const result=await api('market-intercept-create',payload);interceptRun=result.run_id;
   await interceptFetch(interceptMerchant,result.run_id);notice(`已建立本次目标，开始判断 ${result.total} 条评论。`);
   await interceptRunSteps(result.run_id);
  }else{
   await api('market-intercept-override',payload);interceptFilter=payload.verdict;interceptComment=payload.comment_id;await interceptFetch(interceptMerchant,payload.run_id);notice('人工判断和依据已保存。');
  }
 }catch(error){form.querySelector('[role=status]')?.replaceChildren(document.createTextNode(error.message));notice(error.message);}finally{button.disabled=false;}
},true);
if(state)render();
