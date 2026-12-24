// Convert the workbench's live merchant records to the map's read-only view.
// Keep platform evidence separate; never promote an unverified source.
const bad = value => /错配门店|门店不匹配|归属待核/.test(String(value || ''));
const cityLabel = value => {
  const raw = String(value || '').trim();
  if (!raw) return '城市待核';
  return raw.match(/^(北京|上海|天津|重庆|成都|杭州|广州|深圳|武汉|西安|南京|苏州|厦门|宁波|青岛|长沙|郑州|福州|合肥|济南|舟山|昆明|南宁|贵阳|海口|沈阳|大连)/)?.[1]
    || raw.match(/^(.{2,6}?)市(?:$|区|县|[\s·])/)?.[1] || raw.replace(/市$/, '');
};

export function buildMarketCities(payload) {
  const market = payload.market || {};
  const notesById = new Map((payload.notes || []).map(n => [String(n.id), n]));
  const commentsById = new Map((payload.comments || []).map(c => [String(c.id), c]));
  const sourcesById = new Map((market.sources || []).map(s => [s.id, s]));
  const cities = {};
  for (const merchant of market.merchants || []) {
    const id = merchant.id;
    const city = cityLabel(merchant.city);
    const district = merchant.district || '区域待核';
    const allSources = (market.sources || []).filter(s => s.merchant_id === id);
    const usable = allSources.filter(s => !bad(s.status) && /已核对|已核实/.test(String(s.status || '')));
    const sourceIds = new Set(usable.map(s => s.id));
    const excluded = allSources.filter(s => !usable.includes(s)).map(s => ({platform:s.platform,kind:s.kind,status:s.status}));
    const facts = {}, actions = [];
    const observations = (market.observations || []).filter(o => o.merchant_id === id && !bad(o.status) && /已核对|已核实/.test(String(o.status || ''))
      && (!o.source_id || sourceIds.has(o.source_id))).sort((a,b) => String(b.observed_at || '').localeCompare(String(a.observed_at || '')));
    for (const o of observations) {
      const value = String(o.value || '').trim();
      if (!value) continue;
      const source = sourcesById.get(o.source_id) || {};
      const item = {value,at:o.observed_at,status:o.status,platform:source.platform || '',url:source.url || ''};
      if (['product','promotion','action'].includes(o.field)) {
        if (!actions.some(a => a.value === value && a.platform === item.platform)) actions.push({...item,field:o.field});
      } else if (!facts[o.field]) facts[o.field] = item;
    }
    const noteRecords = [], seenNotes = new Set();
    for (const link of market.note_links || []) {
      if (link.merchant_id !== id || seenNotes.has(link.note_id)) continue;
      const note = notesById.get(String(link.note_id));
      if (!note) continue;
      seenNotes.add(link.note_id);
      const resource = market.cover_resources?.[note.id];
      noteRecords.push({id:note.id,title:note.title || '标题未记录',author:note.author || '作者未记录',
        url:note.url || '',cover:note.cover_url || '',local_cover:resource ? `/covers/${note.id}/${resource}` : '',
        relation:link.relation || '',at:link.observed_at || '',collected_at:note.collected_at || ''});
    }
    noteRecords.sort((a,b) => String(b.at).localeCompare(String(a.at)));
    const commentRecords = [];
    const seenComments = new Set();
    for (const link of market.comment_links || []) {
      if (link.merchant_id !== id || seenComments.has(link.comment_id)) continue;
      const c = commentsById.get(String(link.comment_id));
      if (!c || !seenNotes.has(c.note_id)) continue;
      seenComments.add(link.comment_id);
      const note = notesById.get(String(c.note_id));
      const region=c.comment_region || '';
      const displayed=String(c.displayed_time || c.published_at || '');
      const time=region && displayed.endsWith(region) ? displayed.slice(0,-region.length).trim() : displayed;
      commentRecords.push({id:c.id,user:c.user || '昵称未记录',text:c.text || '图片评论',
        region,time,
        note_id:c.note_id,note_title:note?.title || '原帖标题未记录',url:note?.url || ''});
    }
    const reviewRows = (market.reviews || []).filter(r => r.merchant_id === id
      && sourcesById.get(r.source_id)?.platform === '大众点评' && sourceIds.has(r.source_id));
    const reviewRecords = reviewRows.filter(r => !reviewRows.some(other => other.id !== r.id
      && other.source_id === r.source_id && other.published_at === r.published_at
      && other.author && !r.author && String(other.body || '').includes(String(r.body || ''))))
      .map(r => ({author:r.author || '昵称未展示',text:r.body || '',rating:r.rating || '',
        time:r.published_at || '',at:r.observed_at || '',url:sourcesById.get(r.source_id)?.url || ''}));
    const sourceRecords = usable.map(s => ({platform:s.platform,kind:s.kind,url:s.url,status:s.status,
      at:s.observed_at,label:s.label || ''}));
    const evidence = [
      ...noteRecords.filter(n=>n.url).map(n=>({type:'post',label:`小红书作品 · ${n.author}`,text:n.title,url:n.url,at:n.at})),
      ...commentRecords.filter(c=>c.url).map(c=>({type:'comment',label:`原帖评论 · ${c.user}`,text:c.text,url:c.url,at:c.time})),
      ...reviewRecords.filter(r=>r.url).map(r=>({type:'review',label:`点评评价 · ${r.author}`,text:r.text,url:r.url,at:r.time})),
    ];
    const store = {id,name:merchant.name,city,district,industry:merchant.industry || '',address:merchant.address || '',
      lat:merchant.latitude,lng:merchant.longitude,precision:merchant.location_precision || '位置待核',
      facts,actions,sourceRecords,excluded,noteRecords,commentRecords,reviewRecords,evidence,
      sources:sourceRecords.length,notes:noteRecords.length,comments:commentRecords.length,
      reviews:reviewRecords.length,placeNotes:facts.note_count?.value || '未记录'};
    (cities[city] ||= {stores:[],districts:[]}).stores.push(store);
  }
  for (const city of Object.values(cities)) {
    const groups = new Map();
    for (const store of city.stores) (groups.get(store.district) || (groups.set(store.district,[]),groups.get(store.district))).push(store);
    city.districts = [...groups].map(([name,stores]) => {
      const located = stores.filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng));
      return {name,count:stores.length,lat:located.length?located.reduce((n,s)=>n+s.lat,0)/located.length:null,
        lng:located.length?located.reduce((n,s)=>n+s.lng,0)/located.length:null};
    }).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
  }
  return cities;
}
