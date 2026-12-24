'use strict';
// Opportunity, competitor and outcome views use the existing local state and
// market_store records. They never create browser jobs or send messages.
title.capture='截客';title.results='战绩';title.diagnosis='诊断';
subtitles.capture='从已关注竞争门店的原评论进入同一份客户档案';
subtitles.results='按已有记录回看发现、建联和回应';
subtitles.diagnosis='账号诊断 · 历史快照与最新概览';
for(const name of ['capture','results','diagnosis'])workspacePages.add(name);
try{
 const requested=location.hash.slice(1);
 if(['capture','results','diagnosis'].includes(requested))tab=requested;
 else if(['capture','results','diagnosis'].includes(sessionStorage.getItem(workspacePageKey)))tab=sessionStorage.getItem(workspacePageKey);
}catch{}
let captureMerchant='',captureStatus='全部',marketReturn=null,resultRange='全部',resultFocus='发现',marketBubbleIndex=0,marketBubblePauseUntil=0;

function merchantSourceRows(m){return marketData?.sources.filter(s=>s.merchant_id===m.id)||[];}
function merchantComments(m){
 const ids=new Set((marketData?.comment_links||[]).filter(x=>x.merchant_id===m.id&&x.relation==='竞争对象评论').map(x=>x.comment_id));
 return state.comments.filter(c=>ids.has(c.id));
}
function cityOptions(){
 const all=marketData?.merchants||[],cities=[...new Set(all.map(m=>marketCityLabel(m.city)))].sort((a,b)=>a==='城市待核'?1:b==='城市待核'?-1:a.localeCompare(b,'zh-CN'));
 if(!cities.includes(marketCity))marketCity=cities[0]||'';
 return `<div class="market-city" role="group" aria-label="查看城市"><strong>查看城市</strong>${cities.map(city=>`<button type="button" data-action="market-city" data-id="${esc(city)}" aria-pressed="${city===marketCity}">${esc(city)} <small>${all.filter(m=>marketCityLabel(m.city)===city).length} 家</small></button>`).join('')}</div>`;
}
const previousMarketRelatedNotes=marketRelatedNotes;
marketRelatedNotes=function(merchant){
 const linked=marketData?.note_links.filter(row=>row.merchant_id===merchant.id)||[];
 const sourceWorks=merchantSourceRows(merchant).filter(s=>s.kind==='作品'&&!linked.some(row=>note(row.note_id)?.url===s.url));
 if(!linked.length&&!sourceWorks.length)return previousMarketRelatedNotes(merchant);
 const marked=new Set((marketData?.comment_links||[]).filter(x=>x.merchant_id===merchant.id&&x.relation==='竞争对象评论').map(x=>x.comment_id));
 return `<div class="market-note-flow">${sourceWorks.map(s=>`<article class="market-note market-note-source"><div><span class="badge">历史原帖来源</span><h3>${esc(s.label||'原帖标题未记录')}</h3><p class="tiny">${esc(marketShortTime(s.observed_at))} 保存链接 · 正文和评论尚未进入正式作品库</p><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a></div></article>`).join('')}${linked.map(row=>{
   const n=note(row.note_id);if(!n)return `<article class="market-note"><p>作品记录暂未找到 · ${esc(row.note_id)}</p></article>`;
   const comments=state.comments.filter(c=>c.note_id===n.id);
   return `<article class="market-note"><div class="market-note-head">${n.cover_url?`<img src="${esc(n.cover_url)}" width="74" height="98" alt="${esc(n.title||'作品')}封面" loading="lazy">`:'<div class="market-note-no-cover">未保存封面</div>'}<div><span class="badge">${esc(row.relation)}</span><h3>${esc(n.title||'标题未记录')}</h3><p class="muted">${esc(n.author||'作者未记录')} · 已采 ${comments.length} 条评论</p>${n.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a>`:''}</div></div><div class="market-comment-sample"><strong>已收录评论</strong>${comments.slice(0,8).map(c=>`<div class="market-linked-comment"><p><strong>${esc(c.user||'昵称未记录')}</strong>　${esc(c.text||'图片评论')}</p>${merchant.is_rival?marked.has(c.id)?'<small>已关联截客候选</small>':button('加入截客候选','market-link-comment',JSON.stringify([merchant.id,c.id])):''}</div>`).join('')||'<p class="tiny">原帖暂无本地评论。采评论仍从作品页发起。</p>'}${comments.length>8?`<small>还有 ${comments.length-8} 条，可从客户页按原帖查看。</small>`:''}</div></article>`;
 }).join('')}</div>`;
};
const previousMarketDetail=marketDetail;
marketDetail=function(m){
 const sources=merchantSourceRows(m).filter(marketSourceUsable),options=sources.map(s=>`<option value="${esc(s.id)}">${esc(s.platform+' · '+s.kind+' · '+s.url)}</option>`).join('');
 return previousMarketDetail(m)+`<section class="panel stack market-maintain" aria-label="门店维护"><div class="split"><div><h2>门店维护</h2><p class="tiny">只记录有来源的公开资料；不会在这里自动采集。</p></div><button data-action="market-rival" data-id="${esc(m.id)}" data-value="${m.is_rival?'false':'true'}" aria-pressed="${!!m.is_rival}">${m.is_rival?'取消竞争关注':'关注为竞争门店'}</button></div>${sources.length?`<form id="market-observe-form" class="market-inline-form"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>记录内容<select name="field"><option value="product">项目或产品</option><option value="price_per_person">人均价格</option><option value="promotion">团购或优惠</option><option value="action">近期动作</option><option value="rating">评分</option><option value="category">门店分类</option></select></label><label>页面显示的内容<input name="value" required maxlength="500" placeholder="按页面原文记录"></label><label>证据来源<select name="source_id" required>${options}</select></label><button type="submit">保存观察</button><p role="status"></p></form><form id="market-location-form" class="market-inline-form"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>已核实纬度<input name="latitude" type="number" step="any" required value="${esc(m.latitude??'')}"></label><label>已核实经度<input name="longitude" type="number" step="any" required value="${esc(m.longitude??'')}"></label><label>坐标来源<select name="source_id" required>${options}</select></label><button type="submit">更新地图位置</button><p role="status"></p></form>`:'<p class="tiny">先在门店档案添加平台链接，再记录观察或地图位置。</p>'}</section>`;
};
const maintainedMarketDetail=marketDetail;
function marketReviewPanel(m){
 const reviews=marketDistinctReviews(m);
 const sources=merchantSourceRows(m).filter(s=>s.platform==='大众点评'&&marketSourceUsable(s)&&/已核对|已核实/.test(s.status||''));
 return `<section class="panel stack market-reviews" aria-label="大众点评评价"><div class="split"><h2>大众点评评价</h2><span class="tiny">${reviews.length} 条已核实原文</span></div><div class="market-review-flow">${reviews.map(r=>{const source=sources.find(s=>s.id===r.source_id);return `<article class="market-review-card"><div class="split"><strong>${esc(r.author||'昵称未记录')}</strong><small>${esc(r.rating||'评分未展示')}</small></div><p>${esc(r.body)}</p><small>${esc(r.published_at||'评价时间未展示')} · 记录于 ${esc(marketShortTime(r.observed_at))}</small>${source?`<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">查看评价来源 ↗</a>`:''}</article>`}).join('')||'<p class="tiny">尚无已核实评价。门店链接不会自动生成评价。</p>'}</div>${sources.length?`<form id="market-review-form" class="market-inline-form"><input type="hidden" name="merchant_id" value="${esc(m.id)}"><label>评价原文<input name="body" required maxlength="4000" placeholder="按大众点评页面原文记录"></label><label>评价昵称<input name="author" maxlength="120" placeholder="页面未展示可留空"></label><label>评分<input name="rating" maxlength="30" placeholder="页面未展示可留空"></label><label>评价时间<input name="published_at" maxlength="80" placeholder="按页面原文填写"></label><label>来源链接<select name="source_id" required>${sources.map(s=>`<option value="${esc(s.id)}">${esc(s.kind+' · '+s.url)}</option>`).join('')}</select></label><button type="submit">保存评价</button><p role="status"></p></form>`:'<p class="tiny">先添加这家门店的大众点评链接，再记录评价原文。</p>'}</section>`;
}
marketDetail=function(m){
 const sources=merchantSourceRows(m).filter(s=>s.kind==='门店地点'&&['小红书','大众点评'].includes(s.platform));
 const extensionReady=(state?.executor?.version||'0').split('.').concat('0','0').slice(0,3).reduce((n,x)=>n*1000+(Number(x)||0),0)>=5015;
 const reads=sources.map(s=>{
  const job=[...(state?.jobs||[])].reverse().find(j=>j.kind==='merchant-read'&&j.merchant_source_id===s.id);
  const usable=marketSourceUsable(s);
  const status=job?({queued:'等待插件',running:'正在读取',done:'已保存',failed:'读取失败',verification:'需要平台验证',paused:'已暂停'})[job.status]||job.status:extensionReady?'插件尚未读取':'需更新插件至 0.5.19';
  return `<div class="market-read-row"><div><strong>${esc(s.platform)}门店页</strong><small>${esc(status)}${job?.result?' · '+esc(job.result):''}</small></div><button type="button" data-action="market-read-source" data-id="${esc(s.id)}" data-merchant="${esc(m.id)}" ${usable&&extensionReady?'':'disabled'}>${job&&['queued','running'].includes(job.status)?'查看读取状态':'读取门店资料'}</button></div>`;
 }).join('');
 const panel=`<section class="panel stack market-read-panel"><div class="split"><h3>读取公开门店资料</h3><span class="tiny">后台读取，按来源和时间保存</span></div>${!extensionReady?'<p class="tiny">请在 Chrome 扩展管理页重载「刘量获客雷达执行器」0.5.21，并允许新增的大众点评门店页权限。</p>':''}${reads||'<p class="tiny">添加小红书地点页或大众点评门店链接后可读取。</p>'}</section>`;
 return maintainedMarketDetail(m)+panel+marketReviewPanel(m);
};
function opportunityActivity(merchants){
 const ids=new Set(merchants.map(m=>m.id)),rows=[];
 for(const o of marketData?.observations||[]){if(!ids.has(o.merchant_id)||!marketObservationUsable(o)||!['promotion','action','product','price_per_person'].includes(o.field))continue;
  const m=merchants.find(x=>x.id===o.merchant_id),source=marketData.sources.find(s=>s.id===o.source_id);
  rows.push({merchant:m,text:o.value,label:({product:'项目',price_per_person:'人均',promotion:'团购优惠',action:'门店动作',rating:'评分'})[o.field]||'公开资料',at:o.observed_at,url:source?.url||''});}
 const seenComments=new Set();for(const link of marketData?.comment_links||[]){if(!ids.has(link.merchant_id))continue;const key=link.merchant_id+':'+link.comment_id;if(seenComments.has(key))continue;seenComments.add(key);const c=comment(link.comment_id),n=c&&note(c.note_id),m=merchants.find(x=>x.id===link.merchant_id);if(c)rows.push({merchant:m,text:c.text||'图片评论',label:'顾客原话',at:link.observed_at,url:n?.url||''});}
 for(const m of merchants)for(const review of marketDistinctReviews(m)){const source=marketData.sources.find(s=>s.id===review.source_id);rows.push({merchant:m,text:review.body,label:'点评评价',at:review.observed_at,url:source?.url||''});}
 return rows.sort((a,b)=>String(b.at).localeCompare(String(a.at)));
}
function marketMapEvidence(merchants){
 const rows=[];
 const selectedFirst=[...merchants].sort((a,b)=>a.id===marketSelected?-1:b.id===marketSelected?1:0);
 for(const m of selectedFirst){
   const sources=merchantSourceRows(m).filter(marketSourceUsable);
   const seenPosts=new Set();
   for(const link of marketData?.note_links||[]){if(link.merchant_id!==m.id)continue;const n=note(link.note_id);if(!n?.url||seenPosts.has(n.url))continue;const source=sources.find(s=>s.id===link.source_id);seenPosts.add(n.url);rows.push({merchant:m,kind:'post',label:'小红书帖子',text:n.title||'原帖标题未记录',url:n.url,at:link.observed_at||source?.observed_at||''});}
   for(const work of sources.filter(s=>s.kind==='作品'&&/已核对|地点页可见/.test(s.status||''))){if(!work.url||seenPosts.has(work.url))continue;seenPosts.add(work.url);rows.push({merchant:m,kind:'post',label:'小红书帖子',text:work.label||'原帖标题未记录',url:work.url,at:work.observed_at});}
   const linked=(marketData?.comment_links||[]).filter(x=>x.merchant_id===m.id).map(x=>comment(x.comment_id)).filter(Boolean);
   for(const c of linked){const n=note(c.note_id);if(n?.url)rows.push({merchant:m,kind:'comment',label:'小红书评论',text:`${c.user||'用户'}：${c.text||'图片评论'}`,url:n.url,at:c.collected_at||''});}
   for(const review of marketDistinctReviews(m)){const source=sources.find(s=>s.id===review.source_id);if(source?.url)rows.push({merchant:m,kind:'comment',label:'大众点评评价',text:`${review.author||'用户'}：${review.body}`,url:source.url,at:review.observed_at});}
 }
 return rows;
}
function showMarketBubble(step=0){
 const map=document.querySelector('#content .market-map-points');if(!map||tab!=='market')return;
 const items=[...map.querySelectorAll('.market-map-event')];if(!items.length)return;
 marketBubbleIndex=(marketBubbleIndex+step+items.length)%items.length;
 items.forEach((item,index)=>item.hidden=index!==marketBubbleIndex);
 const counter=map.querySelector('.market-map-cycle-count');if(counter)counter.textContent=`${marketBubbleIndex+1} / ${items.length}`;
 placeMarketBubbles(map);
}
const previousMarketMap=marketMap;
marketMap=function(merchants){
 const html=previousMarketMap(merchants),located=merchants.filter(m=>Number.isFinite(m.latitude)&&Number.isFinite(m.longitude));
 if(!located.length)return html;
 const view=marketMapView(located),rows=marketMapEvidence(located);
 if(!rows.length)return html;
 marketBubbleIndex%=rows.length;
 const bubbles=rows.map((row,index)=>{
   const point=marketProjected(row.merchant.latitude,row.merchant.longitude,view.zoom);
   const text=esc(row.text.length>58?row.text.slice(0,58)+'…':row.text);
   const hidden=index!==marketBubbleIndex?' hidden':'';
   return `<a class="market-map-event" data-map-event="${row.kind}" data-map-x="${Math.round((point.x-view.x)*256)}" data-map-y="${Math.round((point.y-view.y)*256)}" href="${esc(row.url)}" target="_blank" rel="noopener noreferrer" aria-label="打开${esc(row.merchant.name)}的${esc(row.label)}：${text}"${hidden}><small>${esc(row.label)} · ${esc(row.merchant.name)}</small><strong>${text}</strong><span>查看来源 ↗</span></a>`;
 }).join('');
 const legend='<div class="market-map-legend" aria-label="地图气泡图例"><span>红色 · 帖子</span><span>青色 · 顾客反馈</span></div>';
 const controls=rows.length>1?`<div class="market-map-cycle" aria-label="切换地图门店动态"><button type="button" data-action="market-prev-event" aria-label="上一条门店动态">‹</button><span class="market-map-cycle-count">${marketBubbleIndex+1} / ${rows.length}</span><button type="button" data-action="market-next-event" aria-label="下一条门店动态">›</button></div>`:'';
 return html.replace(/<\/div>$/,legend+controls+bubbles+'</div>');
};
window.setInterval(()=>{
 if(tab!=='market'||document.hidden||Date.now()<marketBubblePauseUntil||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const map=document.querySelector('#content .market-map-points');
 if(!map||map.querySelector('.market-map-event:hover,.market-map-event:focus-visible,.market-map-cycle:hover,.market-map-cycle:focus-within'))return;
 showMarketBubble(1);
},5000);
const previousMarketPage=marketPage;
marketPage=function(){
 const html=previousMarketPage();if(!marketData?.merchants.length)return html;
 const merchants=marketData.merchants.filter(m=>!marketCity||marketCityLabel(m.city)===marketCity),rows=opportunityActivity(merchants);
 const activity=`<section class="panel stack market-activity-list"><div class="split"><h2>本城门店动态</h2><span class="tiny">${rows.length} 条有来源记录</span></div>${rows.slice(0,6).map(r=>`<article><strong>${esc(r.merchant.name)}</strong><span>${esc(r.label)} · ${esc(r.text)}</span><small>${esc(marketShortTime(r.at))} ${r.url?`<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">查看来源 ↗</a>`:'来源未关联'}</small></article>`).join('')||'<p class="tiny">暂无门店动作或顾客原话。先关联原帖和来源链接。</p>'}</section>`;
 return html.replace('<dialog id="market-add-dialog"',activity+'<dialog id="market-add-dialog"');
};

function competitorPage(){
 if(!marketData)return '<section class="panel" role="status">正在读取本地竞争门店记录…</section>';
 const rivals=marketData.merchants.filter(m=>m.is_rival&&(!marketCity||marketCityLabel(m.city)===marketCity));
 const selected=rivals.find(m=>m.id===captureMerchant)||rivals[0];
 if(selected)captureMerchant=selected.id;
 const comments=selected?merchantComments(selected):[];
 const shown=comments.filter(c=>captureStatus==='全部'||captureStatus==='身份已核实'&&c.user_id||captureStatus==='身份待核实'&&!c.user_id||captureStatus==='待跟进'&&state.contact_followups?.[c.user_id?'user:'+c.user_id:'comment:'+c.id]);
 return `<div class="stack capture-workspace"><div class="split"><div><p class="muted">只看已标为竞争对象、并核对过原帖归属的评论。</p></div>${button('去商机关注门店','market-go')}</div>${cityOptions()}<div class="market-primary-grid"><section class="panel stack"><h2>关注的竞争门店</h2>${rivals.map(m=>{const count=merchantComments(m).length;return `<button class="market-merchant-row" data-action="capture-select" data-id="${esc(m.id)}" aria-pressed="${m.id===selected?.id}"><strong>${esc(m.name)}</strong><small>${count?count+' 条已关联评论':'尚无关联评论 · 数据待补'} · ${esc(m.city||'城市待核')}</small></button>`;}).join('')||'<p class="market-empty">本城还没有竞争门店。在商机门店档案点「关注为竞争门店」。</p>'}</section><section class="panel stack"><div class="split"><div><h2>${esc(selected?.name||'竞争评论')}</h2><p class="tiny">${comments.length?comments.length+' 条已关联原评论':'尚无关联评论 · 数据待补，并非页面读取失败'}</p></div>${selected?button('查看门店资料','capture-merchant',selected.id):''}</div><div class="market-state-buttons" role="group" aria-label="候选状态">${['全部','身份已核实','身份待核实','待跟进'].map(v=>`<button data-action="capture-status" data-id="${esc(v)}" aria-pressed="${v===captureStatus}">${v}</button>`).join('')}</div><div class="capture-cards">${shown.map(c=>{const n=note(c.note_id),owner=c.user_id?'user:'+c.user_id:'comment:'+c.id,f=state.contact_followups?.[owner];return `<article class="market-candidate"><div class="split"><strong>${esc(c.user||'昵称未记录')}</strong><small>${c.user_id?'用户 ID 已核实':'用户 ID 待核实'}</small></div><p>${esc(c.text||'图片评论')}</p><p class="tiny">${esc(n?.title||'原帖未记录')} · ${esc(c.displayed_time||'时间未记录')}</p><div class="row">${n?.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">打开原帖</a>`:''}${c.user_id?button('进入客户档案','market-open-lead',c.id,'primary'):'<span class="tiny">先核对评论人的稳定 ID，再进入客户档案</span>'}</div>${f?`<small>跟进：${esc(f.status)}${f.due?' · '+esc(f.due):''}</small>`:''}</article>`}).join('')||'<p class="market-empty">当前筛选下没有已关联的竞争评论。若本店总数为 0，是资料待补；若总数不为 0，可切换候选状态。</p>'}</div></section></div></div>`;
}
function resultRecords(){
 const since=resultRange==='今天'?new Date().setHours(0,0,0,0):resultRange==='近7天'?Date.now()-7*86400000:resultRange==='近30天'?Date.now()-30*86400000:0;
 const inRange=v=>!since||Date.parse(v||'')>=since;
 const found=state.comments.filter(c=>['明确需求','待核实需求'].includes(c.category)&&inRange(c.collected_at||c.at||c.published_at));
 const sent=state.receipts.filter(r=>r.status==='sent'&&inRange(r.at));
 const incoming=(state.contact_records||[]).filter(r=>r.type==='incoming'&&inRange(r.occurred_at||r.at));
 return {found,sent,incoming};
}
function resultsPage(){
 const data=resultRecords(),counts=[['发现',data.found.length,'条有需求分类的评论'],['建联',data.sent.length,'条已核验发送回执'],['回应',data.incoming.length,'条手动记录的对方回应']];
 const rows=resultFocus==='发现'?data.found:resultFocus==='建联'?data.sent:data.incoming;
 return `<div class="stack results-workspace"><p class="muted">只统计本地有证据的记录。保存文案不算建联；未记录到店不推算业绩。</p><div class="market-state-buttons" role="group" aria-label="战绩时间范围">${['今天','近7天','近30天','全部'].map(v=>`<button data-action="results-range" data-id="${v}" aria-pressed="${v===resultRange}">${v}</button>`).join('')}</div><div class="market-results-grid">${counts.map(([name,count,label])=>`<button data-action="results-focus" data-id="${name}" aria-pressed="${name===resultFocus}"><span>${name}</span><strong>${count}</strong><small>${label} · 查看依据</small></button>`).join('')}<section><span>到店</span><strong>—</strong><small>暂无可核验到店记录</small></section></div><section class="panel stack"><div class="split"><h2>${esc(resultFocus)}的依据</h2><span class="tiny">${rows.length} 条 · ${esc(resultRange)}</span></div><div class="result-evidence">${rows.slice(0,60).map(r=>{const c=comment(r.comment_id||r.id),n=c&&note(c.note_id);return `<article><strong>${esc(c?.user||'用户未记录')}</strong><p>${esc(resultFocus==='发现'?c?.text:r.body||'记录无正文')}</p><small>${esc(n?.title||'来源作品未记录')} · ${esc(readableTime(r.at||r.occurred_at||c?.published_at))}</small><div class="row">${n?.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">原帖</a>`:''}${c?button('客户档案','market-open-lead',c.id):''}</div></article>`}).join('')||'<p class="market-empty">当前范围没有这类记录。扩大时间范围后再看。</p>'}</div>${rows.length>60?`<p class="tiny">先显示最近 60 条。可在评论库和客户页进一步筛选。</p>`:''}</section></div>`;
}
function diagnosisPage(){
 return window.diagnosisNative.page();
}
const leadsBeforeMarketOps=leads;
leads=function(){const base=leadsBeforeMarketOps();if(!marketReturn)return base;const label=marketReturn.from==='market'?'门店评论':marketReturn.from==='capture'?'截客':'战绩';return `<section class="panel market-return"><strong>来自${label} · ${esc(marketReturn.label)}</strong>${button('返回'+label,'market-return')}</section>`+base;};
const overviewBeforeMarketOps=overview;
overview=function(){const base=overviewBeforeMarketOps(),due=Object.values(state.contact_followups||{}).filter(x=>x.due&&Date.parse(x.due)<=Date.now()&&!['已结束','停止联系'].includes(x.status)).length;
 return base+`<section class="panel market-home-links"><h2>继续处理</h2><div class="row">${button('看商机门店','market-nav','market')}${button('看竞争评论','market-nav','capture')}${button('看战绩依据','market-nav','results')}<span class="tiny">${due} 位客户已到跟进时间</span></div></section>`;};
const renderBeforeMarketOps=render;
let lastMerchantReadSignature='';
let merchantReadSignatureReady=false;
render=function(){
 if(noticePage&&noticePage!==tab)clearNotice();
 if(!['capture','results','diagnosis'].includes(tab)){
  window.diagnosisNative?.dispose();
  if(tab==='market'){
   const signature=(state?.jobs||[]).filter(j=>j.kind==='merchant-read'&&['done','failed','verification','paused'].includes(j.status)).map(j=>j.id+':'+j.status+':'+(j.updated_at||'')).join('|');
   if(merchantReadSignatureReady&&signature!==lastMerchantReadSignature){
    marketData=null;marketRefresh().catch(()=>{});
   }
   lastMerchantReadSignature=signature;
   merchantReadSignatureReady=true;
  }
  if($('#refresh'))$('#refresh').hidden=false;
  try{if(['#capture','#results','#diagnosis'].includes(location.hash))history.replaceState(history.state,'',location.pathname+location.search)}catch{}
  return renderBeforeMarketOps();
 }
 if(!state)return;
 if($('#refresh'))$('#refresh').hidden=tab==='diagnosis';
 document.querySelectorAll('[data-tab]').forEach(b=>{const active=b.dataset.tab===tab||tab==='diagnosis'&&b.dataset.tab==='settings'&&b.closest('#account-subnav')===null;b.classList.toggle('active',active);b.setAttribute('aria-current',active?'page':'false');});
 $('#title').textContent=title[tab];let subtitle=$('#page-subtitle');if(!subtitle){subtitle=document.createElement('p');subtitle.id='page-subtitle';subtitle.className='subtitle';$('#title').after(subtitle)}subtitle.textContent=subtitles[tab];
 window.diagnosisNative?.dispose();
 $('#content').innerHTML=tab==='capture'?competitorPage():tab==='results'?resultsPage():diagnosisPage();
 if(tab==='diagnosis')window.diagnosisNative.mount();
 try{sessionStorage.setItem(workspacePageKey,tab);history.replaceState(history.state,'','#'+tab)}catch{}
 if(tab==='capture'&&!marketData&&!marketLoading&&!marketError)marketRefresh();
};
const refreshBeforeMarketOps=marketRefresh;
marketRefresh=async function(){await refreshBeforeMarketOps();if(tab==='capture')render();};
document.addEventListener('click',async event=>{
 const b=event.target.closest('[data-action]');if(!b)return;const action=b.dataset.action,id=b.dataset.id;
 if(!['market-next-event','market-prev-event','market-read-source','market-go','capture-select','capture-status','capture-merchant','results-range','results-focus','market-nav','market-open-lead','market-return','market-rival','market-link-comment'].includes(action))return;
 // The original workbench has a generic data-action listener. Handle these
 // page-local actions first so it cannot treat navigation as a write.
 event.preventDefault();event.stopImmediatePropagation();
 if(action==='market-next-event'||action==='market-prev-event'){marketBubblePauseUntil=Date.now()+10000;showMarketBubble(action==='market-next-event'?1:-1);return;}
 if(action==='market-read-source'){
  b.disabled=true;
  try{const result=await api('market-read-start',{merchant_id:b.dataset.merchant,source_id:id});window.postMessage({type:'xhs-search-wake'},location.origin);await load();notice(result.existing?'这家门店的读取任务已在队列中。':'已交给浏览器后台读取；结果会回到本门店档案。');}
  catch(error){notice(error.message);b.disabled=false;}
  return;
 }
 if(action==='market-go'){tab='market';render();return;}
 if(action==='capture-select'){captureMerchant=id;captureStatus='全部';render();return;}
 if(action==='capture-status'){captureStatus=id;render();return;}
 if(action==='capture-merchant'){marketSelected=id;tab='market';render();return;}
 if(action==='results-range'){resultRange=id;render();return;}
 if(action==='results-focus'){resultFocus=id;render();return;}
 if(action==='market-nav'){tab=id;render();return;}
 if(action==='market-open-lead'){
   const c=comment(id);if(!c)return;marketReturn={from:tab==='market'?'market':tab==='capture'?'capture':'results',label:tab==='market'?(marketData?.merchants.find(m=>m.id===marketSelected)?.name||'门店'):tab==='capture'?(marketData?.merchants.find(m=>m.id===captureMerchant)?.name||'竞争门店'):'战绩依据',scroll:window.scrollY,comment_id:id,merchant_id:marketSelected};
   Object.assign(filter,{q:'',category:'全部',stage:'全部',region:'全部地区',time:'全部时间',source:c.note_id||'全部笔记',collectionBatch:'',collectionJob:'',replyProgress:'全部',dmProgress:'全部',dedupe:false});
   contactFilter='全部';leadPage=1;leadDetailId=c.id;leadFilterKey=JSON.stringify(filter);tab='leads';
   try{history.replaceState(history.state,'','#leads')}catch{}
   render();$('#lead-detail-heading')?.focus();return;
 }
 if(action==='market-return'&&marketReturn){tab=marketReturn.from;const scroll=marketReturn.scroll;if(tab==='market'){marketSelected=marketReturn.merchant_id;interceptComment=marketReturn.comment_id;}marketReturn=null;render();requestAnimationFrame(()=>window.scrollTo(0,scroll));return;}
 if(!['market-rival','market-link-comment'].includes(action))return;
 b.disabled=true;
 try{
   if(action==='market-rival')await api('market-set-rival',{merchant_id:id,enabled:b.dataset.value==='true'});
   else{const [merchant_id,comment_id]=JSON.parse(id);await api('market-comment-link',{merchant_id,comment_id,relation:'竞争对象评论'});}
   marketData=null;await marketRefresh();notice(action==='market-rival'?'竞争门店已更新。':'原评论已加入截客候选。');
 }catch(error){notice(error.message);b.disabled=false;}
},true);
document.addEventListener('submit',async event=>{
 const form=event.target;if(!['market-observe-form','market-location-form','market-review-form'].includes(form.id))return;
 event.preventDefault();const button=form.querySelector('[type=submit]'),message=form.querySelector('[role=status]');button.disabled=true;
 try{const payload=Object.fromEntries(new FormData(form));const action=form.id==='market-observe-form'?'market-observe':form.id==='market-review-form'?'market-review-add':'market-set-location';await api(action,payload);marketData=null;await marketRefresh();notice('已保存，门店资料已更新。');}
 catch(error){message.textContent=error.message;button.disabled=false;}
});
if(state)render();
