'use strict';
// Merchant sources and note links live in market_store.py; legacy state stays intact.
let marketData=null, marketLoading=false, marketError='', marketSelected='', marketQuery='', marketCity='';
title.market='商机';
subtitles.market='门店来源、地点作品和顾客原话';
workspacePages.add('market');
try{if(location.hash==='#market'||sessionStorage.getItem(workspacePageKey)==='market')tab='market';}catch{}

function marketUrlNote(value){
  try{
    const id=new URL(value).pathname.match(/\/([a-f0-9]{24})(?:\/|$)/)?.[1];
    return id?state.notes.find(n=>n.id===id):null;
  }catch{return null;}
}
function marketShortTime(value){return value?readableTime(value):'时间未记录';}
function marketCityLabel(value){
  const raw=String(value||'').trim();if(!raw)return '城市待核';
  const known=raw.match(/^(北京|上海|天津|重庆|成都|杭州|广州|深圳|武汉|西安|南京|苏州|厦门|宁波|青岛|长沙|郑州|福州|合肥|济南|舟山|昆明|南宁|贵阳|海口|沈阳|大连)/);
  return known?.[1]||raw.match(/^(.{2,6}?)市(?:$|区|县|[\s·])/)?.[1]||raw.replace(/市$/,'');
}
function marketSourceLink(source){
  return `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.platform)} · ${esc(source.kind)} ↗</a>`;
}
function marketSourceUsable(source){return source&&!/门店不匹配|归属待核/.test(source.status||'');}
function marketObservationUsable(row){return !/错配门店|归属待核/.test(row.status||'')&&(!row.source_id||marketSourceUsable(marketData?.sources.find(s=>s.id===row.source_id)));}
function marketDistinctReviews(merchant){
  const all=marketData.reviews.filter(r=>{const source=marketData.sources.find(s=>s.id===r.source_id);return r.merchant_id===merchant.id&&marketSourceUsable(source)&&/已核对|已核实/.test(source.status||'');});
  return all.filter(r=>!all.some(other=>other.id!==r.id&&other.source_id===r.source_id&&other.published_at===r.published_at&&other.author&&!r.author&&other.body.length>=r.body.length&&other.body.includes(r.body)));
}
function marketCoverage(merchant){
  const sources=marketData.sources.filter(s=>s.merchant_id===merchant.id);
  const sourceState=(platform,kind)=>{
    const matching=sources.filter(s=>s.platform===platform&&s.kind===kind);
    if(!matching.length)return '未关联';
    if(matching.some(s=>marketSourceUsable(s)&&/已核对|已核实/.test(s.status)))return '已核实';
    if(matching.some(marketSourceUsable))return '待复核';
    return '归属不符／待核';
  };
  const notes=marketData.note_links.filter(x=>x.merchant_id===merchant.id).length;
  const comments=new Set(marketData.comment_links.filter(x=>x.merchant_id===merchant.id).map(x=>x.comment_id)).size;
  const reviews=marketDistinctReviews(merchant).length;
  return `<div class="market-data-coverage" aria-label="资料覆盖情况"><span>小红书地点 <strong>${sourceState('小红书','门店地点')}</strong></span><span>大众点评门店 <strong>${sourceState('大众点评','门店地点')}</strong></span><span>已关联作品 <strong>${notes} 篇</strong></span><span>已关联评论 <strong>${comments} 条</strong></span><span>点评评价 <strong>${reviews} 条记录</strong></span></div>`;
}
function marketProjected(latitude,longitude,zoom){
  const n=2**zoom,lat=Math.max(-85.0511,Math.min(85.0511,latitude))*Math.PI/180;
  return {x:(longitude+180)/360*n,y:(1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n};
}
function marketMapOffset(pixels){
  const amount=Math.round(pixels);
  return `calc(50% ${amount<0?'-':'+'} ${Math.abs(amount)}px)`;
}
function placeMarketBubbles(map){
  if(!map)return;
  const placed=[];
  map.querySelectorAll('.market-map-event').forEach((bubble,index)=>{
    if(bubble.hidden)return;
    const anchorX=map.clientWidth/2+Number(bubble.dataset.mapX),anchorY=map.clientHeight/2+Number(bubble.dataset.mapY);
    const width=bubble.offsetWidth,height=bubble.offsetHeight;
    const options=[[anchorX+24,anchorY-height-28],[anchorX-width-24,anchorY+24],[anchorX+24,anchorY+24],[anchorX-width-24,anchorY-height-28],[anchorX-width/2,anchorY-height-44]];
    const clamp=(v,max)=>Math.max(8,Math.min(max-8,v));
    let best=null;
    for(const [ox,oy] of options){
      const x=clamp(ox,map.clientWidth-width),y=clamp(oy,map.clientHeight-height);
      const overlap=placed.reduce((sum,r)=>sum+Math.max(0,Math.min(x+width,r.x+r.width)-Math.max(x,r.x))*Math.max(0,Math.min(y+height,r.y+r.height)-Math.max(y,r.y)),0);
      const score=overlap*10+Math.abs(x-ox)+Math.abs(y-oy);
      if(!best||score<best.score)best={x,y,width,height,score};
    }
    bubble.style.left=best.x+'px';bubble.style.top=best.y+'px';placed.push(best);
  });
}
function marketMapView(merchants){
  const points=merchants.filter(m=>Number.isFinite(m.latitude)&&Number.isFinite(m.longitude));
  if(!points.length)return null;
  let zoom=14;
  for(;zoom>3;zoom--){
    const projected=points.map(m=>marketProjected(m.latitude,m.longitude,zoom));
    if((Math.max(...projected.map(p=>p.x))-Math.min(...projected.map(p=>p.x)))*256<430&&
       (Math.max(...projected.map(p=>p.y))-Math.min(...projected.map(p=>p.y)))*256<175)break;
  }
  const projected=points.map(m=>marketProjected(m.latitude,m.longitude,zoom));
  return {zoom,x:(Math.max(...projected.map(p=>p.x))+Math.min(...projected.map(p=>p.x)))/2,
    y:(Math.max(...projected.map(p=>p.y))+Math.min(...projected.map(p=>p.y)))/2};
}
function marketMap(merchants){
  const located=merchants.filter(m=>Number.isFinite(m.latitude)&&Number.isFinite(m.longitude));
  if(!located.length)return `<div class="market-map-empty"><strong>暂无已核实位置</strong><p>门店先按列表管理；有可核对的经纬度后，才会显示位置关系。</p></div>`;
  const view=marketMapView(located),n=2**view.zoom,tiles=[];
  for(let dx=-2;dx<=2;dx++)for(let dy=-1;dy<=1;dy++){
    const tx=Math.floor(view.x)+dx,ty=Math.floor(view.y)+dy;
    if(tx<0||tx>=n||ty<0||ty>=n)continue;
    tiles.push(`<img alt="" loading="lazy" decoding="async" src="https://tile.openstreetmap.org/${view.zoom}/${tx}/${ty}.png" data-map-x="${Math.round((tx-view.x)*256)}" data-map-y="${Math.round((ty-view.y)*256)}">`);
  }
  return `<div class="market-map-points" role="group" aria-label="有位置记录的门店地图"><div class="market-tiles" aria-hidden="true">${tiles.join('')}</div><span class="market-map-fallback">街道底图未加载；门店位置仍可核对</span>${located.map((m,index)=>{
    const point=marketProjected(m.latitude,m.longitude,view.zoom);
    return `<button type="button" data-action="market-select" data-id="${esc(m.id)}" data-map-x="${Math.round((point.x-view.x)*256)}" data-map-y="${Math.round((point.y-view.y)*256)}" aria-label="查看${esc(m.name)}" title="${esc(m.name)} · ${esc(m.location_precision||'位置有记录')}" aria-pressed="${m.id===marketSelected}">${index+1}</button>`;
  }).join('')}<a class="market-map-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap 贡献者</a></div>`;
}
function marketRelatedNotes(merchant){
  const linked=marketData.note_links.filter(row=>row.merchant_id===merchant.id);
  if(!linked.length)return '<p class="market-empty">还没有关联已收录作品。可在下方粘贴原帖链接，核对后关联。</p>';
  return `<div class="market-note-flow">${linked.map(row=>{
    const n=state.notes.find(item=>item.id===row.note_id);
    if(!n)return `<article class="market-note"><p>作品记录暂未找到 · ${esc(row.note_id)}</p></article>`;
    const comments=state.comments.filter(c=>c.note_id===n.id);
    return `<article class="market-note"><div class="market-note-head">${n.cover_url?`<img src="${esc(n.cover_url)}" alt="${esc(n.title||'作品')}封面" loading="lazy">`:'<div class="market-note-no-cover">未保存封面</div>'}<div><span class="badge">${esc(row.relation)}</span><h3>${esc(n.title||'标题未记录')}</h3><p class="muted">${esc(n.author||'作者未记录')} · 本地已采 ${comments.length} 条评论</p><a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a></div></div>${comments.length?`<div class="market-comment-sample"><strong>已收录评论</strong>${comments.slice(0,3).map(c=>`<p><span>${esc(c.user||'用户未记录')}</span>　${esc(c.text||'原文未记录')}</p>`).join('')}${comments.length>3?`<small>还有 ${comments.length-3} 条，可从客户页按原帖继续查看。</small>`:''}</div>`:''}</article>`;
  }).join('')}</div>`;
}
function marketDetail(merchant){
  const sources=marketData.sources.filter(s=>s.merchant_id===merchant.id);
  const observations=marketData.observations.filter(o=>o.merchant_id===merchant.id&&marketObservationUsable(o));
  const isolated=marketData.observations.filter(o=>o.merchant_id===merchant.id&&!marketObservationUsable(o)).length;
  const noteCount=marketData.note_links.filter(x=>x.merchant_id===merchant.id).length;
  const sourceWorkCount=sources.filter(s=>s.kind==='作品').length;
  return `<section class="panel stack market-detail" aria-label="门店档案"><div class="split"><div><p class="tiny">门店档案 · ${esc(merchant.city||'城市待核')}${merchant.district?' / '+esc(merchant.district):''}</p><h2 id="market-detail-title" tabindex="-1">${esc(merchant.name)}</h2><p class="muted">${esc(merchant.address||'地址待核对')} · ${sourceWorkCount} 条原帖来源 · ${noteCount} 篇已关联作品</p></div><span class="badge">${merchant.latitude!=null&&merchant.longitude!=null?esc(merchant.location_precision||'位置有记录'):'位置待核实'}</span></div>${marketCoverage(merchant)}
  <div class="market-detail-sections"><section><h3>平台来源</h3>${sources.length?sources.map(s=>`<div class="market-source-row">${marketSourceLink(s)}<span class="tiny">${esc(s.status)} · 收录于 ${esc(marketShortTime(s.observed_at))}</span></div>`).join(''):'<p class="muted">还没有平台链接。</p>'}<form id="market-source-form" class="market-inline-form"><input type="hidden" name="merchant_id" value="${esc(merchant.id)}"><label>补充门店链接<input name="url" type="url" required placeholder="粘贴小红书或大众点评链接"></label><label>来源类型<select name="kind"><option>门店地点</option><option>门店账号</option><option>作品</option><option>评价</option><option>团购</option><option>其他</option></select></label><button type="submit">保存链接</button></form></section>
  <section><h3>门店资料</h3>${isolated?`<p class="market-data-warning">${isolated} 条历史资料因门店归属不符或待核实，已从当前资料中隔离；原记录仍保留在本地。</p>`:''}${observations.length?observations.map(o=>`<p class="market-observation"><strong>${esc(({name:'名称',address:'地址',category:'分类',price_per_person:'人均',rating:'评分',product:'项目',promotion:'团购优惠',action:'门店动作',hours:'营业时间',shop_status:'营业状态',review_count:'评价数',note_count:'地点笔记数',latitude:'纬度',longitude:'经度'})[o.field]||o.field)}</strong>　${esc(o.value)}<small>${esc(marketShortTime(o.observed_at))}${o.source_id?' · '+esc(sources.find(s=>s.id===o.source_id)?.platform||'来源记录'):''} · ${esc(o.status||'状态未记录')}</small></p>`).join(''):'<p class="muted">尚无逐次核实的信息；平台链接不会自动当作已读取资料。</p>'}</section></div>
  <section class="stack"><div class="split"><h3>关联作品与评论</h3><span class="tiny">历史来源与正式收录分别标注</span></div>${marketRelatedNotes(merchant)}<form id="market-note-form" class="market-inline-form"><input type="hidden" name="merchant_id" value="${esc(merchant.id)}"><label>关联已收录原帖<input name="url" type="url" required placeholder="粘贴已在作品页收录的小红书原帖链接"></label><label>关联依据<select name="relation"><option>地点关联</option><option>账号发布</option><option>提及门店</option></select></label><button type="submit">关联作品</button></form></section></section>`;
}
function marketPage(){
  if(marketError)return `<section class="panel stack" role="alert"><h2>门店资料读取失败</h2><p>${esc(marketError)}</p>${button('重新读取','market-refresh')}</section>`;
  if(!marketData)return '<section class="panel" role="status">正在读取本地门店资料…</section>';
  const all=marketData.merchants, q=marketQuery.trim().toLocaleLowerCase();
  const cities=[...new Set(all.map(m=>marketCityLabel(m.city)))].sort((a,b)=>a==='城市待核'?1:b==='城市待核'?-1:a.localeCompare(b,'zh-CN'));
  if(!cities.includes(marketCity))marketCity=cities[0]||'';
  const cityMerchants=all.filter(m=>!marketCity||marketCityLabel(m.city)===marketCity);
  const matches=q?cityMerchants.filter(m=>[m.name,m.city,m.district,m.industry,m.address].some(v=>String(v||'').toLocaleLowerCase().includes(q))):cityMerchants;
  const selected=matches.find(m=>m.id===marketSelected)||matches[0];
  return `<div class="stack market-workspace"><div class="split"><div><p class="muted">先建立门店，再核对来源作品与顾客原话。新增内容只保存在本地。</p></div>${button('用链接添加门店','market-add','','primary')}</div><div class="market-city" role="group" aria-label="商机城市"><strong>查看城市</strong>${cities.map(city=>`<button type="button" data-action="market-city" data-id="${esc(city)}" aria-pressed="${city===marketCity}">${esc(city)} <small>${all.filter(m=>marketCityLabel(m.city)===city).length} 家</small></button>`).join('')}<span>地图、门店和档案同步切换</span></div><section class="panel stack market-map-host"><div class="split"><div><h2>全城门店地图</h2><p class="tiny">选区域查看局部；地图点门店可看原帖、评论和点评。无坐标的门店仍在地图下方列表。</p></div><label>查找门店<input id="market-query" value="${esc(marketQuery)}" placeholder="名称、区域或行业"></label></div>${marketMap(matches)}</section>${selected?marketDetail(selected):'<section class="panel market-empty"><h2>还没有门店</h2><p>添加一家门店的小红书或大众点评链接后，就能在这里整理来源和已收录作品。</p></section>'}<dialog id="market-add-dialog" aria-labelledby="market-add-heading"><div class="stack"><div class="split"><h2 id="market-add-heading">用链接添加门店</h2><button type="button" data-action="market-close">关闭</button></div><form id="market-add-form" class="stack"><label>门店名称<input name="name" required maxlength="120" placeholder="填写核实过的门店名称"></label><div class="market-form-grid"><label>城市<input name="city" maxlength="60" placeholder="例如成都"></label><label>区域<input name="district" maxlength="60" placeholder="例如锦江区"></label><label>行业<input name="industry" maxlength="60" placeholder="例如中医养生"></label><label>地址<input name="address" maxlength="240" placeholder="来源未展示可留空"></label></div><label>小红书门店地点或账号链接<input name="xhs_url" type="url" placeholder="https://…"></label><label>大众点评门店链接<input name="dp_url" type="url" placeholder="https://…"></label><p class="tiny">两个链接可填其中一个；保存后标为待读取，不会把链接文字当成已采到的门店资料。</p><button class="primary" type="submit">保存门店</button></form></div></dialog></div>`;
}
async function marketRefresh(){
  if(marketLoading)return;
  marketLoading=true;marketError='';
  try{
    const response=await fetch('/api/market-store');
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'本地门店资料暂时无法读取');
    marketData=result;
  }catch(error){marketError=error.message;}finally{
    marketLoading=false;
    if(tab==='market')render();
  }
}
const renderBeforeMarket=render;
render=function(){
  if(tab!=='market'){
    if(location.hash==='#market')history.replaceState(history.state,'',location.pathname+location.search);
    return renderBeforeMarket();
  }
  if(!state)return;
  document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab==='market');b.setAttribute('aria-current',b.dataset.tab==='market'?'page':'false');});
  $('#title').textContent=title.market;
  let subtitle=$('#page-subtitle');
  if(!subtitle){subtitle=document.createElement('p');subtitle.id='page-subtitle';subtitle.className='subtitle';$('#title').after(subtitle);}
  subtitle.textContent=subtitles.market;
  $('#content').innerHTML=marketPage();
  $('#content').querySelectorAll('.market-map-points [data-map-x]').forEach(element=>{
    if(element.hasAttribute('data-map-event'))return;
    element.style.left=marketMapOffset(Number(element.dataset.mapX));
    element.style.top=marketMapOffset(Number(element.dataset.mapY));
  });
  const map=$('#content .market-map-points');if(map){
    placeMarketBubbles(map);
    const loaded=()=>map.classList.add('tiles-loaded');
    map.querySelectorAll('.market-tiles img').forEach(img=>{if(img.complete&&img.naturalWidth)loaded();else img.addEventListener('load',loaded,{once:true});});
  }
  try{sessionStorage.setItem(workspacePageKey,'market');if(location.hash!=='#market')history.replaceState(history.state,'','#market');}catch{}
  if(!marketData&&!marketLoading&&!marketError)marketRefresh();
};
window.addEventListener('resize',()=>placeMarketBubbles(document.querySelector('#content .market-map-points')));
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  if(!['market-select','market-city','market-add','market-close','market-refresh'].includes(button.dataset.action))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(button.dataset.action==='market-select'){
    marketSelected=button.dataset.id;marketBubbleIndex=0;render();$('#market-detail-title')?.focus({preventScroll:true});
  }
  if(button.dataset.action==='market-city'){
    marketCity=button.dataset.id;marketSelected='';marketBubbleIndex=0;marketQuery='';render();
  }
  if(button.dataset.action==='market-add')$('#market-add-dialog')?.showModal();
  if(button.dataset.action==='market-close')$('#market-add-dialog')?.close();
  if(button.dataset.action==='market-refresh'){marketError='';marketData=null;render();}
},true);
document.addEventListener('click',event=>{
  if(tab==='market'&&event.target.closest('#refresh'))marketData=null;
},true);
let marketQueryTimer;
document.addEventListener('input',event=>{
  if(event.target.id!=='market-query')return;
  marketQuery=event.target.value;
  const cursor=event.target.selectionStart;
  clearTimeout(marketQueryTimer);
  marketQueryTimer=setTimeout(()=>{
    if(tab!=='market')return;
    const position=window.scrollY;
    render();
    const field=$('#market-query');field?.focus({preventScroll:true});field?.setSelectionRange(cursor,cursor);
    requestAnimationFrame(()=>window.scrollTo(0,position));
  },250);
});
document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!['market-add-form','market-source-form','market-note-form'].includes(form.id))return;
  event.preventDefault();
  const submit=form.querySelector('[type=submit]');if(submit)submit.disabled=true;
  const input=Object.fromEntries(new FormData(form));
  try{
    if(form.id==='market-add-form'){
      const sources=[['xhs_url','门店地点'],['dp_url','门店地点']].filter(([key])=>input[key]).map(([key,kind])=>({url:input[key],kind}));
      if(!sources.length)throw Error('请至少填写一条门店平台链接。');
      const result=await api('market-merchant-add',{...input,sources});
      marketSelected=result.merchant_id;
      marketCity=marketCityLabel(input.city);
    }else if(form.id==='market-source-form')await api('market-source-add',input);
    else{
      const n=marketUrlNote(input.url);
      if(!n)throw Error('这篇作品还没有收录。请先到作品页搜索或添加原帖。');
      await api('market-note-link',{merchant_id:input.merchant_id,note_id:n.id,relation:input.relation});
    }
    marketData=null;await marketRefresh();notice('已保存到本地门店资料。');
  }catch(error){notice(error.message);if(submit)submit.disabled=false;}
});
if(state)render();
