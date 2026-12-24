(function(root){
'use strict';
const stamp=x=>Number.isFinite(Date.parse(x||''))?Date.parse(x):0;
function locations(s){
 const all=new Map((s.authors||[]).map(a=>[a.id,[]]));
 const add=(uid,r)=>{
  if(!all.has(uid))return;const source=r.source==='评论'?'评论区':r.source;
  if(!['作品','评论区','主页'].includes(source))return;
  const item={...r,source,at:r.observed_at||r.at||'',status:r.status||(r.region?'已采集':'未采集')};
  const records=all.get(uid);if(!records.some(x=>x.source===item.source&&x.record_id===item.record_id&&x.region===item.region&&x.status===item.status&&x.at===item.at))records.push(item);
 };
 for(const a of s.authors||[]){for(const r of a.locations||[])add(a.id,r);
  if(a.region||a.profile_status)add(a.id,{source:'主页',record_id:a.id,region:a.region||'',status:a.region?'已采集':a.profile_status==='undisclosed'?'未公开':'未采集',at:a.checked_at||''});
 }
 for(const c of s.comments||[])add(c.user_id,{source:'评论区',record_id:c.id,region:c.comment_region||'',status:c.comment_region_status||'未采集',at:c.collected_at||''});
 for(const n of s.notes||[]){
  if(n.post_region||n.post_region_status)add(n.author_id,{source:'作品',record_id:n.id,region:n.post_region||'',status:n.post_region_status||'已采集',at:n.detail_at||n.collected_at||''});
 }
 const result=new Map();
 for(const [id,records] of all){records.sort((a,b)=>stamp(b.at)-stamp(a.at));const good=records.filter(r=>r.region&&r.status==='已采集');const best=good[0];
  const attempts=records.filter(r=>['采集失败','采集不到','未公开'].includes(r.status));
  result.set(id,{region:best?.region||'',source:best?.source||attempts[0]?.source||'',at:best?.at||'',status:best?'已采集':attempts[0]?.status||'未采集',records,unknownTime:good.some(r=>!stamp(r.at))});
 }
 return result;
}
function filterComments(rows,f,ctx){
 const q=(f.q||'').toLowerCase();
 return rows.filter(c=>{
  const n=ctx.note(c.note_id)||{};const kind=c.kind==='回复'||c.parent_source_id?'回复评论':'一级评论';
  const region=ctx.region(c);const hasImage=!!c.image_urls?.length;
  const follow=ctx.follow(c);const due=follow?.due&&Date.parse(follow.due)<=ctx.now&&!['已结束','停止联系'].includes(follow.status);
  return (!q||[c.user,c.text,n.title,n.author,c.user_id].join(' ').toLowerCase().includes(q))&&
   (!f.source||c.note_id===f.source)&&(!f.region||region===f.region)&&(!f.kind||kind===f.kind)&&
   (!f.images||(f.images==='有图片')===hasImage)&&(!f.category||(c.category||'待判断')===f.category)&&
   (!f.reply||ctx.channel(c,'reply')===f.reply)&&(!f.dm||ctx.channel(c,'dm')===f.dm)&&
   (!f.follow||(f.follow==='到期跟进'?due:(follow?.status||'待跟进')===f.follow));
 });
}
function analyze(rows,ctx){
 const unique=new Set(),notes=new Map(),category=new Map(),regions=new Map();
 for(const c of rows){unique.add(c.user_id||c.id);category.set(c.category||'待判断',(category.get(c.category||'待判断')||0)+1);const r=ctx.region(c);regions.set(r,(regions.get(r)||0)+1);
  if(!notes.has(c.note_id))notes.set(c.note_id,{id:c.note_id,total:0,demand:new Set()});const n=notes.get(c.note_id);n.total++;if(['明确需求','待核实需求'].includes(c.category))n.demand.add(c.user_id||c.id);
 }
 const demand=rows.filter(c=>['明确需求','待核实需求'].includes(c.category));
 const usersFor=pred=>new Set(rows.filter(pred).map(c=>c.user_id||c.id)).size;
 return {comments:rows.length,users:unique.size,posts:notes.size,categories:[...category],regions:[...regions],notes:[...notes.values()].map(n=>({...n,demand:n.demand.size})).sort((a,b)=>b.demand-a.demand||b.total-a.total),
  actions:[['有需求且未拟评论',usersFor(c=>demand.includes(c)&&ctx.channel(c,'reply')==='未拟稿'),'demand-undrafted'],['已有文案',usersFor(c=>['reply','dm'].some(k=>ctx.channel(c,k)==='文案已保存')),'saved'],['待我回复',usersFor(c=>ctx.follow(c)?.status==='待我回复'),'waiting'],['到期跟进',usersFor(c=>{const f=ctx.follow(c);return f?.due&&Date.parse(f.due)<=ctx.now&&!['已结束','停止联系'].includes(f.status); }),'due']]};
}
function actionMatch(c,action,ctx){
 if(action==='demand-undrafted')return ['明确需求','待核实需求'].includes(c.category)&&ctx.channel(c,'reply')==='未拟稿';
 if(action==='saved')return ['reply','dm'].some(k=>ctx.channel(c,k)==='文案已保存');
 if(action==='waiting')return ctx.follow(c)?.status==='待我回复';
 if(action==='due'){const f=ctx.follow(c);return f?.due&&Date.parse(f.due)<=ctx.now&&!['已结束','停止联系'].includes(f.status);}
 return true;
}
function pageFor(rows,id,size=50){const index=rows.findIndex(c=>c.id===id);return index<0?1:Math.floor(index/size)+1;}
function followupPeople(s,now=Date.now()){
 const people=new Map();
 const add=(key,c,a)=>{if(!people.has(key))people.set(key,{id:key,user_id:a?.id||c?.user_id||'',name:a?.name||c?.user||'用户未记录',legacy:false});return people.get(key);};
 for(const a of s.authors||[])add('user:'+a.id,null,a);
 for(const c of s.comments||[]){if(!c.user_id)continue;const x=add(c.user_id?'user:'+c.user_id:'comment:'+c.id,c);if(['待确认','待后续'].includes(c.stage))x.legacy=true;}
 return [...people.values()].filter(x=>{const m=s.user_maintenance?.[x.user_id],f=s.contact_followups?.[x.id];
  if(['停止联系','已转化','不适合'].includes(m?.stage)||['停止联系','已结束'].includes(f?.status))return false;
  x.follow=f;x.due=Boolean(f?.due&&Date.parse(f.due)<=now);x.waiting=f?.status==='待我回复';
  return Boolean(f||['待核实','有需求','跟进中'].includes(m?.stage)||x.legacy);
 }).sort((a,b)=>Number(b.waiting)-Number(a.waiting)||Number(b.due)-Number(a.due)||String(a.follow?.due||'9999').localeCompare(String(b.follow?.due||'9999')));
}
const api={locations,filterComments,analyze,actionMatch,pageFor,followupPeople};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.XhsLocal=api;
})(typeof window!=='undefined'?window:globalThis);
