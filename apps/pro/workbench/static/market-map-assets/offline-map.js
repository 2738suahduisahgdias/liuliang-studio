import {buildMarketCities} from './adapter.mjs';
let data={};
import * as maplibregl from './vendor/maplibre/maplibre-gl.mjs';
import {Protocol} from './vendor/pmtiles/index.js';
maplibregl.setWorkerUrl('/market-map-assets/vendor/maplibre/maplibre-gl-worker.mjs');
maplibregl.addProtocol('pmtiles', new Protocol().tile);
const cityViews={成都:{center:[104.09,30.637],zoom:12,file:'chengdu'},杭州:{center:[120.155,30.274],zoom:12,file:'hangzhou'},舟山:{center:[122.194165,29.980812],zoom:13,file:'zhoushan'}};
const state={city:'成都',district:null,store:null,menu:false,bubble:0,shown:6,noteId:null,query:''};
const $=s=>document.querySelector(s),escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cityData=()=>data[state.city]||{stores:[],districts:[]},selected=()=>cityData().stores.find(s=>s.id===state.store),inScope=()=>cityData().stores.filter(s=>(!state.district||s.district===state.district)&&(!state.query||[s.name,s.address,s.district,s.industry].some(v=>String(v||'').toLocaleLowerCase().includes(state.query))));
function styleFor(city){const file=cityViews[city]?.file;
 const osm={type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'};
 if(!file)return {version:8,sources:{osm},layers:[{id:'osm',type:'raster',source:'osm'}]};
 const layers=basemaps.layers('protomaps',basemaps.namedFlavor('light'),{lang:'zh'});
 // Local vector tiles remain the main map. OSM fills the area outside the
 // bundled city crop when the browser has network access.
 layers.splice(layers.findIndex(layer=>layer.type!=='background'),0,{id:'osm-fallback',type:'raster',source:'osm',paint:{'raster-opacity':0.7}});
 return {version:8,glyphs:location.origin+'/market-map-assets/vendor/basemaps-assets/fonts/{fontstack}/{range}.pbf',sprite:new URL('./vendor/basemaps-assets/sprites/v4/light',import.meta.url).href,sources:{osm,protomaps:{type:'vector',url:'pmtiles://'+new URL('./tiles/'+file+'.pmtiles',import.meta.url).href,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a>'}},layers}}

const map=new maplibregl.Map({container:'map',style:styleFor(state.city),center:cityViews[state.city].center,zoom:cityViews[state.city].zoom,minZoom:8,maxZoom:16,pitchWithRotate:false,dragRotate:false,attributionControl:true});
const markers=[];
const storeMarkerElements=new Map();
map.on('error',e=>{const m=e?.error?.message||'';if(m)console.warn('离线地图读取:',m)});
function clearMarkers(){while(markers.length)markers.pop().remove();storeMarkerElements.clear()}
// Nearby stores can have almost identical screen positions. Spread their labels
// around the true point so a click always opens the named store.
function layoutMarkers(){
 if(state.store||!markers.length)return;
 const placed=[],width=map.getContainer().clientWidth,height=map.getContainer().clientHeight;
 const choices=[[0,0],[215,0],[-215,0],[0,-75],[0,75],[215,-75],[-215,-75],[215,75],[-215,75],[0,-150]];
 const overlaps=(a,b)=>a.left<b.right+7&&a.right+7>b.left&&a.top<b.bottom+7&&a.bottom+7>b.top;
 for(const marker of markers){
  const point=map.project(marker.getLngLat()),el=marker.getElement(),w=el.offsetWidth,h=el.offsetHeight;
  for(const offset of choices){
   const rect={left:point.x+offset[0]-w/2,right:point.x+offset[0]+w/2,
    top:point.y+offset[1]-h,bottom:point.y+offset[1]};
   if(rect.left<8||rect.right>width-8||rect.top<10||rect.bottom>height-125)continue;
   if(placed.every(other=>!overlaps(rect,other))){marker.setOffset(offset);placed.push(rect);break}
  }
 }
}
map.on('moveend',layoutMarkers);
function evidenceFor(s){return (s.evidence||[]).filter(e=>e.url)}
function markerEvidence(s){return evidenceFor(s).filter(e=>['post','comment','review'].includes(e.type))}
function makeMarker(record,type){const el=document.createElement('button');el.type='button';el.setAttribute('aria-label',type==='district'?`查看${record.name}门店`:`查看${record.name}门店档案`);
 if(type==='district'){el.className='district-pin';el.innerHTML=`<b>${record.count}</b>${escapeHtml(record.name)}`;el.addEventListener('click',()=>setDistrict(record.name))}
 else{el.className='store-pin';el.innerHTML=`<i></i><span>${escapeHtml(record.name.length>14?record.name.slice(0,14)+'…':record.name)}<small>小红书 ${record.notes} 篇 · 点评 ${record.reviews} 条评价</small></span>`;storeMarkerElements.set(record.id,el);el.addEventListener('click',()=>setStore(record.id))}
 return new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat([record.lng,record.lat]).addTo(map)}
function bubbleEntries(){const groups=inScope().filter(s=>storeMarkerElements.has(s.id)).map(s=>markerEvidence(s).map(item=>({store:s,item})));const entries=[];const max=Math.max(0,...groups.map(g=>g.length));for(let i=0;i<max;i++)for(const group of groups)if(group[i])entries.push(group[i]);return entries}
function updateMapBubble(){for(const el of storeMarkerElements.values()){el.querySelector('.story')?.remove();el.style.zIndex=''}const entries=bubbleEntries();if(!entries.length)return;const {store,item}=entries[state.bubble%entries.length];const el=storeMarkerElements.get(store.id);if(!el)return;el.style.zIndex='2';const label=item.type==='review'?'大众点评评价':item.type==='comment'?'小红书评论':'小红书帖子';const bubble=document.createElement('span');bubble.className=`story ${item.type}`;bubble.innerHTML=`<b>${label}</b>${escapeHtml(short(item.text,42))}`;el.appendChild(bubble)}
function drawMarkers(){clearMarkers();if(state.store)return;inScope().filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng)).forEach(s=>markers.push(makeMarker(s,'store')));updateMapBubble();requestAnimationFrame(layoutMarkers)}
function focus(){if(state.store)return;const all=cityData().stores.filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng));let center=cityViews[state.city]?.center|| (all.length?[all.reduce((n,s)=>n+s.lng,0)/all.length,all.reduce((n,s)=>n+s.lat,0)/all.length]:[104,30]),zoom=cityViews[state.city]?.zoom||11;
 const locations=inScope().filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng));if(locations.length>1){const b=new maplibregl.LngLatBounds();locations.forEach(s=>b.extend([s.lng,s.lat]));map.fitBounds(b,{padding:{top:150,bottom:240,left:70,right:70},maxZoom:state.district?14:12.5,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:450});return}
 if(state.district){const d=cityData().districts.find(x=>x.name===state.district);if(d&&Number.isFinite(d.lat)){center=[d.lng,d.lat];zoom=13.5}}
 map.easeTo({center,zoom,padding:{top:120,bottom:210,left:20,right:20},duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:450})}
function notifyParent(type,detail={}){if(window.parent!==window)window.parent.postMessage({type,...detail},location.origin)}
function setCity(c){if(!data[c])return;window.disposeStoreModel?.();state.city=c;state.district=null;state.store=null;state.menu=false;state.bubble=0;map.setStyle(styleFor(c));render();focus();notifyParent('market-map-city',{city:c})}
function setDistrict(d){window.disposeStoreModel?.();state.district=d||null;state.store=null;state.bubble=0;render();focus();notifyParent('market-map-filter',{district:state.district})}
function setStore(id){const s=cityData().stores.find(x=>x.id===id);if(!s)return;state.store=id;state.bubble=0;state.shown=6;state.noteId=s.noteRecords?.[0]?.id||null;render();$('#store-sheet').scrollTop=0;$('#xhs-sheet').scrollTop=0;requestAnimationFrame(()=>window.mountStoreModel?.());notifyParent('market-map-select',{id})}
function back(){window.disposeStoreModel?.();state.store=null;render();map.resize();notifyParent('market-map-back')}
const short=(value,limit=85)=>{const s=String(value||'');return s.length>limit?s.slice(0,limit)+'…':s};
const date=value=>value?String(value).slice(0,10):'时间未记录';
const sourceLink=(url,label='打开原页面 ↗')=>url?`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`:'';
function modelBubble(s){const list=markerEvidence(s);if(!list.length)return '';const item=list[state.bubble%list.length];return `<article class="${escapeHtml(item.type)}"><small>${escapeHtml(item.label)}</small><strong>${escapeHtml(short(item.text,86))}</strong><span class="bubble-meta">${date(item.at)}</span></article>`}
function renderSheet(s){
 const notes=s.noteRecords||[], comments=s.commentRecords||[];
 const xhsSources=(s.sourceRecords||[]).filter(x=>x.platform==='小红书');
 const dpSources=(s.sourceRecords||[]).filter(x=>x.platform==='大众点评');
 const dpFacts=Object.entries(s.facts||{}).filter(([,x])=>x.platform==='大众点评');
 const otherFacts=Object.entries(s.facts||{}).filter(([,x])=>x.platform!=='大众点评'&&x.platform!=='小红书');
 const dpActions=(s.actions||[]).filter(x=>x.platform==='大众点评');
 const otherActions=(s.actions||[]).filter(x=>x.platform!=='大众点评'&&x.platform!=='小红书');
 const dpReviews=s.reviewRecords||[];
 const xhsAction=(s.actions||[]).filter(x=>x.platform==='小红书');
 const factLabel={category:'类别',shop_status:'营业状态',hours:'营业时间',rating:'评分',price_per_person:'人均',review_count:'评价数',name:'门店名称',address:'地址',note_count:'地点作品数'};
 const factRow=([key,o])=>`<div class="fact"><b>${factLabel[key]||escapeHtml(key)}</b><div>${escapeHtml(o.value)}<small>${date(o.at)} · ${escapeHtml(o.status)}</small></div></div>`;
 const actionRow=o=>`<article class="action"><p>${escapeHtml(o.value)}</p><small>${date(o.at)} · ${escapeHtml(o.status)}</small>${sourceLink(o.url,'查看原页面 ↗')}</article>`;
 const sourceRows=rows=>rows.map(r=>`<article class="source-row"><div><strong>${escapeHtml(r.kind)}</strong><small>${escapeHtml(short(r.status,58))} · ${date(r.at)}</small></div>${sourceLink(r.url,'来源 ↗')}</article>`).join('');
 $('#store-sheet').classList.toggle('is-empty',!dpSources.length&&!otherFacts.length&&!otherActions.length);
 const active=notes.find(n=>n.id===state.noteId)||notes[0];
 const activeComments=active?comments.filter(c=>c.note_id===active.id):[];
 const noteCards=notes.map(n=>{const own=comments.filter(c=>c.note_id===n.id);const image=n.local_cover?`<img src="${escapeHtml(n.local_cover)}" alt="${escapeHtml(n.title)}的原帖封面" loading="lazy">`:'<span class="note-cover">封面未存本地</span>';
  return `<button class="xhs-feed-card ${active?.id===n.id?'selected':''}" data-note="${escapeHtml(n.id)}" aria-pressed="${active?.id===n.id}">${image}<strong>${escapeHtml(n.title)}</strong><small>${escapeHtml(n.author)} · ${own.length} 条评论</small></button>`}).join('');
 $('#xhs-sheet').innerHTML=`<header><div><small class="platform-kicker">小红书</small><h3>地点笔记与评论</h3></div><strong>${notes.length} 篇 · ${comments.length} 条评论</strong></header><p class="platform-desc">点笔记看原帖与对应评论，封面来自实际原帖。</p>${notes.length?`<div class="xhs-feed">${noteCards}</div><section class="xhs-detail" id="xhs-detail"><h3>${escapeHtml(active.title)}</h3><p>${escapeHtml(active.author)} · ${activeComments.length} 条已关联评论</p>${sourceLink(active.url,'打开这篇原帖 ↗')}<div class="xhs-note-comments"><b>这篇的原帖评论</b>${activeComments.length?activeComments.slice(0,state.shown).map(c=>`<div class="xhs-comment"><strong>${escapeHtml(c.user)}</strong><p>${escapeHtml(c.text)}</p><small>${escapeHtml(c.region||'属地未记录')}${c.time?' · '+escapeHtml(c.time):''}</small>${sourceLink(c.url,'原评论所在帖 ↗')}</div>`).join(''):'<p class="empty">这篇笔记尚未关联评论</p>'}${activeComments.length>state.shown?`<button class="more" data-action="more">再看 ${Math.min(6,activeComments.length-state.shown)} 条评论</button>`:''}</div></section>`:'<p class="empty">尚无已关联的小红书笔记</p>'}${xhsAction.length?`<section><h3>小红书页面信息</h3>${xhsAction.map(actionRow).join('')}</section>`:''}${xhsSources.length?`<section><h3>小红书来源</h3>${sourceRows(xhsSources)}</section>`:''}`;
 $('#store-sheet').innerHTML=`<header><div><small class="platform-kicker dp">大众点评</small><h3>门店资料与顾客评价</h3></div><strong>${dpReviews.length} 条评价</strong></header><p class="platform-desc">只显示已核对为同一家店的点评资料。</p>${dpSources.length?`<section><h3>门店信息</h3>${dpFacts.length?dpFacts.map(factRow).join(''):'<p class="empty">页面尚未提供可核对字段</p>'}</section><section><h3>评价原话</h3>${dpReviews.length?dpReviews.map(r=>`<article class="quote review"><strong>${escapeHtml(r.author)}</strong><p>${escapeHtml(r.text)}</p><small>${escapeHtml(r.time||date(r.at))}</small>${sourceLink(r.url,'打开点评来源 ↗')}</article>`).join(''):'<p class="empty">尚无已关联评价</p>'}</section><section><h3>团购与商家动作</h3>${dpActions.length?dpActions.map(actionRow).join(''):'<p class="empty">尚无已核实的团购或动作</p>'}</section><section><h3>大众点评来源</h3>${sourceRows(dpSources)}</section>`:'<p class="platform-empty">暂无已核实归属的大众点评门店资料；这里不引用小红书的数据。</p>'}${s.excluded?.length?`<p class="excluded">${s.excluded.length} 条来源归属待核或错配，已隔离，未计入本店。</p>`:''}${otherFacts.length||otherActions.length?`<section class="other-section"><h3>其他公开来源</h3>${otherFacts.map(factRow).join('')}${otherActions.map(actionRow).join('')}</section>`:''}`;
}
function render(){const s=selected(),scope=inScope();$('#shell').classList.toggle('model',!!s);
 $('#path').innerHTML=`<button data-action="city-menu">${escapeHtml(state.city)} ▾</button>${state.district?`<span>›</span><button data-district="${escapeHtml(state.district)}">${escapeHtml(state.district)}</button>`:''}${s?`<span>›</span><strong>${escapeHtml(s.name)}</strong>`:''}`;
 $('#scope-title').textContent=s?s.name:state.district?state.district:`${state.city} · 商圈总览`;
 $('#scope-sub').textContent=s?`${s.precision} · ${s.address}`:state.district?`${scope.length} 家门店 · 可切回全城`:`全城 ${scope.length} 家门店 · 选择区域可缩小范围`;
 $('#city-menu').classList.toggle('show',state.menu);$('#city-menu').innerHTML=Object.keys(data).map(c=>`<button data-city="${escapeHtml(c)}" aria-current="${c===state.city}">${escapeHtml(c)}</button>`).join('');
 const located=scope.filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lng)).length;
 $('#map-meta').hidden=!!s;$('#map-meta').textContent=`地图显示 ${located} 家有定位门店${scope.length-located?` · ${scope.length-located} 家待定位见下方列表`:''}`;
 $('#dock-title').textContent=s?'门店资料':state.district?'当前区域门店':'全城门店';$('#dock-sub').textContent=s?`${s.notes} 篇作品 · ${s.comments} 条评论 · ${s.reviews} 条点评`:`${scope.length} 家门店 · 地图评论逐条轮动`;
 $('#district-filters').hidden=!!s;$('#district-filters').innerHTML=`<button data-action="all-districts" aria-pressed="${!state.district}">全城 ${cityData().stores.length}</button>${cityData().districts.map(d=>`<button data-district="${escapeHtml(d.name)}" aria-pressed="${state.district===d.name}">${escapeHtml(d.name)} ${d.count}</button>`).join('')}`;
 $('#store-sheet').hidden=!s;$('#xhs-sheet').hidden=!s;
 if(s){$('#dock-list').innerHTML='';$('#model-bubbles').innerHTML=modelBubble(s);renderSheet(s);}
 else{$('#dock-list').innerHTML=scope.map(x=>`<button class="dock-item" data-store="${escapeHtml(x.id)}"><strong>${escapeHtml(x.name)}</strong><small>${escapeHtml(x.district)} · ${escapeHtml(x.address)}</small><span class="counts"><span class="post">${x.notes} 篇作品</span><span class="comment">${x.comments} 条评论</span><span>${x.reviews} 条点评</span></span></button>`).join('')}
 drawMarkers()}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.city)setCity(b.dataset.city);else if(b.dataset.district)setDistrict(b.dataset.district);else if(b.dataset.store)setStore(b.dataset.store);else if(b.dataset.note){state.noteId=b.dataset.note;state.shown=6;const y=$('#xhs-sheet').scrollTop;renderSheet(selected());$('#xhs-sheet').scrollTop=y}else if(b.dataset.action==='city-menu'){state.menu=!state.menu;render()}else if(b.dataset.action==='all-districts')setDistrict(null);else if(b.dataset.action==='back')back();else if(b.dataset.action==='more'){state.shown+=6;const y=$('#xhs-sheet').scrollTop;renderSheet(selected());$('#xhs-sheet').scrollTop=y}else if(b.id==='zoom-in')map.zoomIn();else if(b.id==='zoom-out')map.zoomOut();else if(b.id==='reset-map')focus();else if(b.id==='rotate-left')window.turnStoreModel?.(-Math.PI/6);else if(b.id==='rotate-right')window.turnStoreModel?.(Math.PI/6);else if(b.id==='reset-model')window.resetStoreModel?.()});
setInterval(()=>{if(document.hidden||!data[state.city])return;state.bubble++;if(state.store)$('#model-bubbles').innerHTML=modelBubble(selected());else updateMapBubble()},1000);
window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='market-map-data')return;
 const payload=event.data.payload||{};data=buildMarketCities(payload);
 const nextCity=data[payload.city]?payload.city:Object.keys(data)[0]||'成都';
 if(state.city!==nextCity){state.city=nextCity;map.setStyle(styleFor(nextCity));}
 state.query=String(payload.query||'').trim().toLocaleLowerCase();
 state.district=payload.district||null;state.store=cityData().stores.some(s=>s.id===payload.selected)?payload.selected:null;
 state.bubble=0;state.noteId=selected()?.noteRecords?.[0]?.id||null;render();
 if(state.store)requestAnimationFrame(()=>window.mountStoreModel?.());else{window.disposeStoreModel?.();map.resize();focus()}
});
notifyParent('market-map-ready');
