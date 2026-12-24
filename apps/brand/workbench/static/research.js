(()=>{'use strict';
const root=document.querySelector('#research-demo'),nav=document.querySelector('#research-demo-nav');
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let brands=[],cfg=null,detail=null,catalog=null,selected=new Set(),jobs=new Set(),groupA=new Set(),groupB=new Set(),poll=null,sourceMode='notes';
const api=async(path,body)=>{const r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1'},body:JSON.stringify(body)});const v=await r.json();if(!r.ok)throw Error(v.error||'操作未完成');return v;};
const url=(id,section='data')=>'/research/'+encodeURIComponent(id)+'/'+section;
const time=s=>s?String(s).replace('T',' ').slice(0,16):'尚未分析';
function shell(){document.querySelector('#collection-panel').hidden=true;document.querySelector('#workspace-tools').hidden=true;document.querySelector('#notice').textContent='';document.querySelector('#page-title').textContent='品牌研究';document.querySelectorAll('[data-workspace]').forEach(b=>b.setAttribute('aria-current','false'));nav.setAttribute('aria-current','page');root.hidden=false;}
function error(e){root.innerHTML=`<section class="rs-empty"><h2>暂时无法打开研究</h2><p role="alert">${E(e.message)}</p><a href="/research">返回品牌列表</a><button data-rs="retry">重试</button></section>`;}
async function list(){const [v,c]=await Promise.all([api('research-brands'),api('research-sources')]);catalog=c;root.innerHTML=`<div class="rs-heading"><div><h2>我的品牌研究</h2><p>保存品牌和采集范围，随时打开上次的数据与分析。</p></div><a class="button primary" href="/research/new">新建品牌研究</a></div><label class="rs-search">查找已保存品牌<input id="rs-brand-filter" placeholder="输入品牌名称"></label><div class="rs-brand-list">${v.brands.map(b=>`<a class="rs-brand" data-brand-name="${E(b.brand)}" href="${url(b.id)}"><div><h3>${E(b.brand)}</h3><p>${b.note_ids.length} 篇作品 · ${b.comments} 条已采评论</p><small>${b.has_report?'上次分析 '+time(b.analysis_at):'已保存，尚未分析'}</small></div><span>${b.run?.status==='running'?'分析中':'打开 →'}</span></a>`).join('')||'<section class="rs-empty"><h3>还没有保存的品牌</h3><p>新建品牌后选择已采帖子或搜索任务，也可以先保存品牌，再去作品采集。</p></section>'}</div><section class="rs-recent"><h3>从已有搜索任务建立研究</h3><p>这里只引用原系统的采集数据，不会改动原任务。</p>${c.search_tasks.slice(0,8).map(j=>`<a class="rs-search-task" href="/research/new?search=${E(j.id)}"><strong>${E(j.keyword)}</strong><span>${j.note_ids.length} 篇作品 · ${j.comments} 条评论</span><small>${time(j.at)} · 选择此范围 →</small></a>`).join('')||'<p>尚无搜索结果，可先到<a href="/?workspace=notes">作品</a>采集。</p>'}</section>`;}
function renderNotePicker(){const query=(document.querySelector('#rs-source-query')?.value||'').trim().toLowerCase();const wrap=document.querySelector('#rs-source-list');if(!wrap)return;const rows=catalog.notes.filter(n=>!query||(n.title+' '+n.author+' '+n.search_keywords.join(' ')).toLowerCase().includes(query));wrap.innerHTML=sourceMode==='tasks'?catalog.search_tasks.filter(j=>!query||j.keyword.toLowerCase().includes(query)).map(j=>`<article class="rs-task"><div><strong>${E(j.keyword)}</strong><p>${j.note_ids.length} 篇作品 · ${j.comments} 条评论 · ${time(j.at)}</p></div><button type="button" data-rs="add-task" data-id="${E(j.id)}">加入这些作品</button></article>`).join('')||'<p>没有匹配的搜索任务。</p>':`<div class="rs-select-actions"><button type="button" data-rs="select-visible">选择当前匹配作品</button><button type="button" data-rs="clear-notes">清空选择</button></div>${rows.map(n=>`<label class="rs-note"><input type="checkbox" data-note="${n.id}" ${selected.has(n.id)?'checked':''}><span><strong>${E(n.title)}</strong><small>${E(n.author)} · ${n.comments} 条已采评论</small></span></label>`).join('')||'<p>没有匹配的作品。</p>'}`;updateSelection();}
function updateSelection(){const ns=catalog.notes.filter(n=>selected.has(n.id));document.querySelector('#rs-selected-count').textContent=`已选择 ${ns.length} 篇作品 / ${ns.reduce((n,x)=>n+x.comments,0)} 条评论`;const g=document.querySelector('#rs-group-list');if(g)g.innerHTML=ns.map(n=>`<label>${E(n.title)}<select data-comparison="${n.id}"><option value="none">不参与对比</option><option value="a" ${groupA.has(n.id)?'selected':''}>A组</option><option value="b" ${groupB.has(n.id)?'selected':''}>B组</option></select></label>`).join('')||'<p>先选择作品。</p>';}
async function setup(id){const [c,d]=await Promise.all([api('research-sources'),id?api('research-detail?id='+id):Promise.resolve(null)]);catalog=c;cfg=d?.study||null;selected=new Set(cfg?.note_ids||[]);jobs=new Set(cfg?.search_job_ids||[]);groupA=new Set(cfg?.comparison_groups?.a||[]);groupB=new Set(cfg?.comparison_groups?.b||[]);const pre=new URLSearchParams(location.search).get('search'),task=c.search_tasks.find(j=>j.id===pre);if(task&&!cfg){task.note_ids.forEach(n=>selected.add(n));jobs.add(task.id);}
 root.innerHTML=`<a class="rs-back" href="${cfg?url(cfg.id):'/research'}">← ${cfg?'返回品牌':'品牌列表'}</a><div class="rs-heading"><div><h2>${cfg?'调整品牌研究范围':'新建品牌研究'}</h2><p>使用已采数据建立研究，不影响作品、草稿、作者库和评论库。</p></div></div><form id="rs-setup"><section class="rs-panel"><label>品牌名称<input id="rs-brand" required maxlength="80" placeholder="例如：品牌或产品名称" value="${E(cfg?.brand||task?.keyword||'')}"></label><label>这次主要想了解什么（选填）<textarea id="rs-question" rows="2" maxlength="2000" placeholder="例如：哪些体验需要回应，哪些用户值得进一步交流">${E(cfg?.question||'')}</textarea></label></section><section class="rs-panel"><div class="rs-row"><div><h3>选择采集范围</h3><p id="rs-selected-count"></p></div><a href="/?workspace=notes">去作品采集 →</a></div><label>来源<select id="rs-source-mode"><option value="notes">已采作品</option><option value="tasks">搜索任务</option></select></label><label class="rs-source-filter">查找作品或搜索词<input id="rs-source-query" placeholder="标题、作者或搜索词"></label><div id="rs-source-list" class="rs-source-list"></div></section><details class="rs-panel"><summary>两组帖子对比（选填）</summary><p>将所选作品分入A/B两组，可各选一篇或多篇。未分组的作品仍参与品牌整体分析。</p><div id="rs-group-list"></div></details><div class="rs-save"><button class="primary" type="submit">保存品牌与范围</button><span id="rs-save-status" role="status"></span></div></form>`;sourceMode='notes';renderNotePicker();document.querySelector('#rs-setup').addEventListener('submit',save);}
async function save(e){e.preventDefault();const b=e.submitter;b.disabled=true;const status=document.querySelector('#rs-save-status');status.textContent='正在保存…';try{const p={brand:document.querySelector('#rs-brand').value.trim(),question:document.querySelector('#rs-question').value.trim(),note_ids:[...selected],search_job_ids:[...jobs],comparison_groups:groupA.size||groupB.size?{a:[...groupA].filter(n=>selected.has(n)),b:[...groupB].filter(n=>selected.has(n))}:{}};if(cfg)p.study_id=cfg.id;const v=await api('research-save',p);location.assign(url(v.study.id));}catch(e){status.textContent=e.message;b.disabled=false;}}
function brandMenu(activeId){
 const menu=document.querySelector('#rs-brand-menu');
 menu.innerHTML=brands.map(b=>`<a href="${url(b.id)}" ${b.id===activeId?'aria-current="page"':''}>${E(b.brand)}</a>`).join('')
  +'<a class="rs-brand-create" href="/research/new">新建品牌</a>';
}
let brandRequest;
function loadBrands(){
 return brandRequest ||= api('research-brands').then(result=>{
  brands=result.brands;
  brandMenu(location.pathname.split('/')[2]);
 });
}
function studyHeader(){
 const b=detail.study;
 return `<div class="rs-command"><a href="${url(b.id,'setup')}">调整范围</a></div>
 <div class="rs-masthead"><h2>${E(b.brand)}<span>品牌与公关研究</span></h2>
 <p>${b.note_ids.length} 篇作品 · ${detail.source.comments.length} 条评论${detail.report?' · 分析更新于 '+time(detail.report.created_at):''}</p></div>`;
}
function runBlock(){const run=detail.run;return `<section class="rs-analysis-control"><div><h3>${run?.status==='running'?'AI CLI 正在分析':detail.report?'更新本品牌分析':'开始本品牌分析'}</h3><p>${run?.status==='running'?`${E(run.stage)} · ${run.done}/${run.total} 条`:detail.report?'保留已有结果；重新分析会新增历史版本。':'按当前所选作品和评论生成发现、名单及具体沟通建议。'}</p>${run&&['failed','interrupted'].includes(run.status)?`<p role="alert">${E(run.message)}</p>`:''}</div><button data-rs="start" ${run?.status==='running'?'disabled':''}>${run?.status==='running'?'分析中…':detail.report?'重新分析':'通过 AI CLI 分析'}</button><div id="rs-run-message" role="status"></div></section>`;}
async function openStudy(id,section){localStorage.setItem('research-brand',id);brandMenu(id);detail=await api('research-detail?id='+id+(new URLSearchParams(location.search).has('history')?'&history='+encodeURIComponent(new URLSearchParams(location.search).get('history')):''));const report=detail.report;let payload,views,initial;
 const savedComments = new Map((report?.comments || []).map(c => [c.id,c]));
 const populationItems = (report?.items || []).filter(item => {
  const old = savedComments.get(item.id);
  return old && detail.source.comments.some(c=>c.id===item.id && c.note_id===old.note_id && c.text===old.text);
 });
 const allCurrent = detail.source_current;
 const verified = new Set(populationItems.map(item => item.id));
 const supported = entries => (entries || []).filter(entry =>
  entry.evidence_ids?.length && entry.evidence_ids.every(id=>verified.has(id)));
 payload = {...detail.source, raw_data_mode:true, populationItems, items:populationItems,
  findings:allCurrent?report.findings:[], comparisons:allCurrent?report.comparisons:[],
  people:supported(report?.people), priority_posts:supported(report?.priority_posts)};
 window.ResearchView.mount(payload,detail.foundation,{
  views:['foundation'],view:'foundation',sourceCurrent:allCurrent,header:studyHeader,
  reportTools:runBlock(),hasCurrentReport:allCurrent
 });
 watch(id);
}

function historyControl(id){if(!detail.history.length)return '';return `<label class="rs-history">分析记录<select id="rs-history"><option value="">当前最新分析</option>${detail.history.map(h=>`<option value="${h.id}" ${new URLSearchParams(location.search).get('history')===h.id?'selected':''}>${time(h.created_at)} · ${h.comments} 条评论</option>`).join('')}</select></label>`;}
function watch(id){if(poll)clearTimeout(poll);if(detail.run?.status==='running')poll=setTimeout(()=>openStudy(id,location.pathname.split('/')[3]||'data').catch(error),3500);}
async function boot(){shell();root.innerHTML='<p role="status">正在读取品牌研究…</p>';try{let parts=location.pathname.split('/').filter(Boolean);if(new URLSearchParams(location.search).get('demo')==='research'){await list();history.replaceState(null,'','/research');return;}await loadBrands();if(parts.length<2){const active=brands.find(b=>b.id===localStorage.getItem('research-brand'))||brands[0];if(!active)return await list();history.replaceState(null,'',url(active.id));return await openStudy(active.id,'data');}if(parts[1]==='new')return await setup();if(parts[2]==='setup')return await setup(parts[1]);await openStudy(parts[1],parts[2]||'data');}catch(e){error(e);}}
root.addEventListener('input',e=>{if(e.target.id==='rs-source-query')renderNotePicker();if(e.target.id==='rs-brand-filter'){const q=e.target.value.trim().toLowerCase();root.querySelectorAll('[data-brand-name]').forEach(el=>el.hidden=!el.dataset.brandName.toLowerCase().includes(q));}});
root.addEventListener('change',e=>{if(e.target.id==='rs-source-mode'){sourceMode=e.target.value;renderNotePicker();return;}if(e.target.dataset.note){e.target.checked?selected.add(e.target.dataset.note):selected.delete(e.target.dataset.note);updateSelection();}if(e.target.dataset.comparison){const id=e.target.dataset.comparison;groupA.delete(id);groupB.delete(id);if(e.target.value==='a')groupA.add(id);if(e.target.value==='b')groupB.add(id);}if(e.target.id==='rs-history')location.assign(url(detail.study.id,'analysis')+(e.target.value?'?history='+encodeURIComponent(e.target.value):''));});
root.addEventListener('click',async e=>{const b=e.target.closest('[data-rs]');if(!b)return;const a=b.dataset.rs;if(a==='retry')return boot();if(a==='source-mode'){sourceMode=b.dataset.id;root.querySelectorAll('[data-rs="source-mode"]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderNotePicker();}if(a==='add-task'){const j=catalog.search_tasks.find(j=>j.id===b.dataset.id);j.note_ids.forEach(id=>selected.add(id));jobs.add(j.id);b.textContent='已加入，可在作品中调整';updateSelection();}if(a==='clear-notes'){selected.clear();groupA.clear();groupB.clear();jobs.clear();renderNotePicker();}if(a==='select-visible'){root.querySelectorAll('input[data-note]').forEach(x=>{selected.add(x.dataset.note);x.checked=true;});updateSelection();}if(a==='start'){b.disabled=true;try{await api('research-start',{study_id:detail.study.id});await openStudy(detail.study.id,'data');}catch(e){const status=root.querySelector('#rs-run-message');if(status)status.textContent=e.message;b.disabled=false;}}});
nav.addEventListener('click',()=>location.assign('/research'));
window.BrandResearch={studyHeader};
if(location.pathname.startsWith('/research')||new URLSearchParams(location.search).get('demo')==='research')document.addEventListener('DOMContentLoaded',boot);
else document.addEventListener('DOMContentLoaded',()=>loadBrands().catch(()=>brandMenu('')));
})();
