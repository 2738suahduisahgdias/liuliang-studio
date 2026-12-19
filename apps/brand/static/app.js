'use strict';
// 从品牌研究工作台分离的原始评论统计、筛选、明细、双组对照和导出。
const $=s=>document.querySelector(s);
const root=$('#report');
let context,data,items,TOPICS,EMOTIONS,EXPRESSIONS,scope,filters,page,compareBy='topic';
const colors={'认可':'#ffb45f','正负混合':'#c49a84','担忧':'#e98366','质疑':'#bcb2e7','不满':'#ff9c9c','中性':'#9fc8ff','不明确':'#a1a1aa','未标注':'#94949c'};
const im=()=>items;
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const note=id=>data.notes.find(n=>n.id===id);
const scoped=()=>data.comments.filter(c=>scope.has(c.note_id));
const consumers=()=>scoped().filter(c=>!c.is_author);
const analyzed=()=>consumers().map(c=>im().get(c.id)).filter(Boolean);
const rows=()=>scoped().filter(c=>{const x=im().get(c.id);return (!filters.q||(c.text+' '+c.user+' '+x.subject).includes(filters.q))&&(filters.note==='all'||c.note_id===filters.note)&&(filters.role==='all'||(filters.role==='author'?c.is_author:!c.is_author))&&(filters.topic==='all'||x.topics.includes(filters.topic))&&(filters.emotion==='all'||x.emotion===filters.emotion)&&(filters.expression==='all'||x.expression===filters.expression);});
const count=(xs,key,val)=>xs.filter(x=>x[key]===val).length;
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';
const label=(text,type='')=>`<span class="rx-tag ${type}">${E(text)}</span>`;
const option=(values,selected)=>values.map(v=>`<option value="${E(v)}" ${selected===v?'selected':''}>${E(v)}</option>`).join('');
function kpis(){const cs=scoped(),us=consumers(),ids=new Set(us.filter(c=>Boolean(c.user_id)).map(c=>c.user_id));const missing=us.filter(c=>!Boolean(c.user_id)).length;return `<div class="rx-kpis">${[['导入评论',cs.length,'含作者回复','all'],['消费者评论',us.length,'分析分布的分母','consumer'],['作者上下文',cs.length-us.length,'不计消费者情绪','author'],['去重用户标识',ids.size,missing?`${missing} 条无用户标识`:'按导入的用户列去重','consumer']].map(([t,n,s,k])=>`<button data-rx="role" data-id="${k}"><span>${t}</span><strong>${n}</strong><small>${s}</small></button>`).join('')}</div>`;}
function bars(values,type){const xs=analyzed(),den=xs.length;return `<div class="rx-bars">${values.map(v=>{const n=type==='topic'?xs.filter(x=>x.topics.includes(v)).length:count(xs,'emotion',v);return `<button class="rx-bar-row" data-rx="drill" data-kind="${type}" data-id="${E(v)}"><span>${E(v)}</span><div class="rx-bar-track"><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${den?100*n/den:0}" height="10" fill="${type==='emotion'?colors[v]:'#ffb45f'}"/></svg></div><b>${n}</b><small>${pct(n,den)}</small></button>`;}).join('')}</div>`;}
function filterBar(){return `<div class="rx-filters"><label class="rx-query">搜索评论或匿名编号<input id="rx-query" placeholder="输入评论关键词" value="${E(filters.q)}"></label><label>帖子<select data-filter="note"><option value="all">全部所选帖子</option>${data.notes.filter(n=>scope.has(n.id)).map(n=>`<option value="${n.id}" ${filters.note===n.id?'selected':''}>${E(n.title)}</option>`).join('')}</select></label><label>角色<select data-filter="role">${[['all','全部角色'],['consumer','消费者'],['author','作者回复']].map(([v,t])=>`<option value="${v}" ${filters.role===v?'selected':''}>${t}</option>`).join('')}</select></label><label>议题<select data-filter="topic"><option value="all">全部议题</option>${option(TOPICS,filters.topic)}</select></label><label>情绪<select data-filter="emotion"><option value="all">全部情绪</option>${option(EMOTIONS,filters.emotion)}</select></label><label>表达性质<select data-filter="expression"><option value="all">全部表达</option>${option(EXPRESSIONS,filters.expression)}</select></label><button data-rx="clear">清除筛选</button></div>`;}
function table(){const rs=rows(),pages=Math.max(1,Math.ceil(rs.length/10));page=Math.min(page,pages);return `<div class="rx-section-head"><p><strong>${rs.length}</strong> 条符合筛选 / 当前范围 ${scoped().length} 条</p><button data-rx="csv" ${rs.length?'':'disabled'}>导出当前明细 CSV</button></div><div class="rx-table-wrap"><table class="rx-comments-table"><thead><tr><th>用户 / 角色</th><th>原评论</th><th>所属帖子</th><th>议题 / 情绪</th><th>表达性质</th><th>沟通判断</th><th></th></tr></thead><tbody>${rs.slice((page-1)*10,page*10).map(c=>{const x=im().get(c.id);return `<tr><td><strong>${E(c.user||'身份待补')}</strong><small>${c.is_author?'作者回复':'消费者'}</small></td><td><span class="rx-clamp">${E(c.text)}</span></td><td><span class="rx-clamp">${E(note(c.note_id).title)}</span></td><td>${label(x.primary_topic)}${label(x.emotion)}</td><td>${E(x.expression)}</td><td>${E(x.route)}</td><td><button data-rx="comment" data-id="${E(c.id)}">查看并标注</button></td></tr>`;}).join('')||'<tr><td colspan="7" class="rx-empty">没有匹配评论。可清除筛选或调整范围。</td></tr>'}</tbody></table></div><div class="rx-pagination"><span>原始导入顺序 · 第 ${page}/${pages} 页</span><button data-rx="prev" ${page===1?'disabled':''}>上一页</button><button data-rx="next" ${page===pages?'disabled':''}>下一页</button></div>`;}
function dataView(){return `<section class="rx-panel"><div class="rx-section-head"><div><h3>评论数据明细</h3><p class="rx-caption">标注来自导入表或手动选择。作者回复可查看，但不进入消费者分布统计。</p></div></div>${filterBar()}<div id="rx-data-results">${table()}</div></section>`;}
function comparison(){const groups=data.comparison_groups|| (data.notes.length===2?{a:[data.notes[0].id],b:[data.notes[1].id]}:{});if(!groups.a?.length||!groups.b?.length)return '<section class="rx-panel rx-empty"><h3>尚未设置两组对比</h3><p>在“调整研究范围”中选择A/B两组作品，每组可以是一篇或多篇。</p></section>';const gs=[['A',groups.a],['B',groups.b]],values=compareBy==='topic'?TOPICS:compareBy==='emotion'?EMOTIONS:EXPRESSIONS.filter(x=>x!=='作者回应');const cs=ids=>data.comments.filter(c=>ids.includes(c.note_id)&&!c.is_author),get=(ids,val)=>cs(ids).map(c=>im().get(c.id)).filter(x=>compareBy==='topic'?x.topics.includes(val):x[compareBy]===val).length;return `<div class="rx-compare-intro">${gs.map(([name,ids])=>`<div><span class="rx-eyebrow">${name}组 · ${ids.length}篇</span>${ids.map(id=>`<p><button class="rx-text-button" data-rx="note" data-id="${id}">${E(note(id)?.title||id)}</button></p>`).join('')}<p>${cs(ids).length}条消费者评论</p></div>`).join('')}</div><section class="rx-panel"><div class="rx-section-head"><h3>相同维度，逐项对照</h3><div class="rx-segments">${[['topic','议题'],['emotion','情绪'],['expression','表达性质']].map(([v,t])=>`<button data-rx="metric" data-id="${v}" aria-pressed="${compareBy===v}">${t}</button>`).join('')}</div></div><div class="rx-table-wrap"><table><thead><tr><th>维度</th><th>A组 · 条数/分母</th><th>B组 · 条数/分母</th></tr></thead><tbody>${values.map(v=>`<tr><th>${E(v)}</th>${gs.map(([,ids])=>`<td>${get(ids,v)}/${cs(ids).length} · ${pct(get(ids,v),cs(ids).length)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="rx-caption">按各组导入的消费者评论统计，不代表全平台用户。</p></section>`;}
function exportCsv(){
 const qs=v=>{let s=String(v??'');if(/^\s*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const lines=[['用户','角色','原评论','帖子标题','评论ID','主议题','全部议题','情绪','表达性质','沟通判断'],...rows().map(c=>{const x=im().get(c.id);return [c.user,c.is_author?'作者回复':'消费者',c.text,note(c.note_id).title,c.id,x.primary_topic,x.topics.join('、'),x.emotion,x.expression,x.route];})];const blob=new Blob(['\ufeff'+lines.map(r=>r.map(qs).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=(data.brand||'品牌')+'-当前筛选评论.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function clearFilters(){filters={q:'',note:'all',role:'all',topic:'all',emotion:'all',expression:'all'};page=1}
async function api(path,body){
 const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':context.key},body:JSON.stringify(body)}:{});
 const v=await r.json();if(!r.ok)throw Error(v.error);return v;
}
function fail(e){$('#status').textContent=e.message}
function bind(value){
 data=value;items=new Map(data.items.map(x=>[x.id,x]));scope=new Set(data.notes.map(n=>n.id));
 $('#status').textContent='已保存到本机 · '+data.brand;
}
function compare(){
 const a=$('#a').value,b=$('#b').value;
 if(a===b){$('#vs').textContent='请选择两篇不同的帖子。';return}
 data.comparison_groups={a:[a],b:[b]};$('#vs').innerHTML=comparison();
}
function render(){
 const opts=data.notes.map(n=>`<option value="${n.id}">${E(n.title)}</option>`).join('');
 root.innerHTML=`<h2>${E(data.brand)}</h2>${kpis()}<div class="charts"><section class="rx-panel"><h3>议题分布</h3>${bars(TOPICS,'topic')}</section><section class="rx-panel"><h3>情绪分布</h3>${bars(EMOTIONS,'emotion')}</section></div>
 ${data.notes.length>1?`<details class="rx-panel"><summary>对比两篇帖子</summary><div class="pair"><label>帖子 A<select id="a">${opts}</select></label><label>帖子 B<select id="b">${opts}</select></label></div><div id="vs"></div></details>`:''}
 ${dataView()}`;
 if($('#b')){$('#b').selectedIndex=1;compare()}
}
async function list(id){
 context=await api('index');TOPICS=context.topics;EMOTIONS=context.emotions;EXPRESSIONS=context.expressions;
 const menu=$('#studies');menu.replaceChildren(new Option('选择研究',''));
 for(const s of context.studies)menu.add(new Option(s.brand+' · '+s.updated_at.slice(0,16).replace('T',' '),s.study_id));
 if(!context.studies.length)return;
 menu.value=id||context.studies[0].study_id;
 const value=await api('study/'+menu.value);
 bind(value);clearFilters();render();$('#import-box').open=false;
}
$('#studies').onchange=e=>{if(e.target.value)list(e.target.value).catch(fail)};
$('#upload').onsubmit=async e=>{
 e.preventDefault();
 const file=$('#csv').files[0];
 try{
  if(file.size>8000000)throw Error('请选择 8 MB 以内的 CSV 文件');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  const v=await api('import',{brand:$('#brand').value,csv:text});
  await list(v.study_id);e.target.reset();
 }catch(error){fail(error)}
};
function rebuild(){
 page=1;
 $('.rx-filters').outerHTML=filterBar();
 $('#rx-data-results').innerHTML=table();
}
root.oninput=e=>{if(e.target.id==='rx-query'){filters.q=e.target.value.trim();page=1;$('#rx-data-results').innerHTML=table()}};
root.onchange=e=>{
 if(e.target.dataset.filter){filters[e.target.dataset.filter]=e.target.value;page=1;$('#rx-data-results').innerHTML=table()}
 if(e.target.id==='a'||e.target.id==='b')compare();
};
const dialog=$('#editor');
root.onclick=e=>{
 const b=e.target.closest('button[data-rx]');if(!b)return;
 const {rx:a,id,kind}=b.dataset;
 if(a==='comment'){
  const c=data.comments.find(r=>r.id===id),x=items.get(id);
  dialog.dataset.id=id;
  $('#quote').textContent=c.text;
  for(const [k,options] of Object.entries({primary_topic:TOPICS,emotion:EMOTIONS,expression:c.is_author?['作者回应']:EXPRESSIONS.filter(t=>t!=='作者回应'),route:context.routes})){
   $('#'+k).innerHTML=option(options,x[k]);
  }
  $('#editor-error').textContent='';dialog.showModal();return;
 }
 if(a==='csv'){exportCsv();return}
 if(a==='metric'){compareBy=id;compare();return}
 if(a==='prev'||a==='next'){page+=a==='next'?1:-1;$('#rx-data-results').innerHTML=table();return}
 clearFilters();
 if(a==='note')filters.note=id;
 if(a==='role')filters.role=id;
 if(a==='drill'){filters[kind]=id;filters.role='consumer'}
 rebuild();$('.rx-filters').scrollIntoView({block:'center'});
};
$('#cancel').onclick=()=>dialog.close();
$('#labels').onsubmit=async e=>{
 e.preventDefault();
 try{
  const payload={study_id:data.study_id,revision:data.revision,id:dialog.dataset.id};
  for(const k of ['primary_topic','emotion','expression','route'])payload[k]=$('#'+k).value;
  const current=$('#vs')?[$('#a').value,$('#b').value,$('#vs').closest('details').open]:null;
  bind(await api('annotate',payload));render();
  if(current){$('#a').value=current[0];$('#b').value=current[1];$('#vs').closest('details').open=current[2];compare()}
  dialog.close();$('#rx-data-results').scrollIntoView({block:'center'});
 }catch(error){$('#editor-error').textContent=error.message}
};
list().catch(fail);
