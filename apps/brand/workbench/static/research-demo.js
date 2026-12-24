(()=>{'use strict';
const root=document.querySelector('#research-demo'),nav=document.querySelector('#research-demo-nav');
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let TOPICS=['产品质量','食用体验','效果预期','广告信任','食用说明','产品选择与渠道','价格价值','口味与回购'];
const EMOTIONS=['认可','正负混合','担忧','质疑','不满','中性','不明确'];
const EXPRESSIONS=['本人经历','咨询提问','意图不明','作者回应','其他'];
const colors={'认可':'#567c65','正负混合':'#b29359','担忧':'#a87556','质疑':'#777183','不满':'#a66565','中性':'#889697','不明确':'#a1a1aa'};
let crossDimension='region',crossMetric='topic',crossRegion='all',crossGender='all',drawerSection='reply',replyJobs={},replyOptions={},replyPrefs={},previousEdits={};
let context=null;
let foundation=null,foundationError='',data=null,sourceCurrent=true,scope=new Set(),view='overview',filters={q:'',note:'all',topic:'all',emotion:'all',expression:'all',role:'all'},page=1,compareBy='topic',drawer='',drawerNote='',channel='公开回复',drafts={},draftState='',returnFocus=null;
const profile=id=>(data?.users||[]).find(u=>u.id===id)||{};
const demographics=c=>({region:c.comment_region||'未采到',gender:profile(c.user_id).gender||'页面未展示'});
const draftKey=()=>`${data.study_id||'legacy'}:${data.fingerprint}:${drawer}:${channel}`;
const draftOriginal=()=>{const x=im().get(drawer);return channel==='私信'?x?.dm_draft:x?.public_draft;};
const saveDraft=(key,value)=>{drafts[key]=value;try{sessionStorage.setItem('brand-reply:'+key,value);}catch{}};
const cm=()=>new Map(data.comments.map(c=>[c.id,c]));
const im=()=>new Map(data.comments.map(c=>[c.id,(data.items||[]).find(i=>i.id===c.id)||{id:c.id,primary_topic:'待分析',topics:[],emotion:'待分析',expression:'待分析',route:'待分析',subject:'',channel:'无需主动联系',purpose:'尚未生成分析',next_step:'请先运行本品牌分析',interpretation:'尚未分析',uncertainty:'',contact_reason:'',koc:'信息不足',koc_reason:'',public_draft:'',dm_draft:''}]));
const note=id=>data.notes.find(n=>n.id===id);
const prose=v=>E(String(v));
const scoped=()=>data.comments.filter(c=>scope.has(c.note_id));
const consumers=()=>scoped().filter(c=>!c.is_author);
const analyzed=()=>consumers().map(c=>im().get(c.id)).filter(Boolean);
const rows=()=>scoped().filter(c=>{const x=im().get(c.id);return (!filters.region||filters.region==='all'||demographics(c).region===filters.region)&&(!filters.gender||filters.gender==='all'||demographics(c).gender===filters.gender)&&(!filters.q||(c.text+' '+c.user+' '+x.subject).includes(filters.q))&&(filters.note==='all'||c.note_id===filters.note)&&(filters.role==='all'||(filters.role==='author'?c.is_author:!c.is_author))&&(filters.topic==='all'||x.topics.includes(filters.topic))&&(filters.emotion==='all'||x.emotion===filters.emotion)&&(filters.expression==='all'||x.expression===filters.expression);});
const count=(xs,key,val)=>xs.filter(x=>x[key]===val).length;
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';
const label=(text,type='')=>`<span class="rx-tag ${type}">${E(text)}</span>`;
const option=(values,selected)=>values.map(v=>`<option value="${E(v)}" ${selected===v?'selected':''}>${E(v)}</option>`).join('');
const link=u=>{try{const x=new URL(u);return x.protocol==='https:'&&x.hostname==='www.xiaohongshu.com'?x.href:'';}catch{return '';}};
function cite(ids){return `<div class="rx-citations">${ids.map(id=>{const c=cm().get(id);return c?`<button data-rx="comment" data-id="${E(id)}">${c.is_author?'作者':'原评'} · ${E(c.user||'身份待补')} ↗</button>`:'';}).join('')}</div>`;}
function show(){document.querySelector('#collection-panel').hidden=true;document.querySelector('#workspace-tools').hidden=true;document.querySelector('#notice').textContent='';root.hidden=false;document.querySelector('#page-title').textContent='品牌研究';document.querySelectorAll('[data-workspace]').forEach(b=>b.setAttribute('aria-current','false'));nav.setAttribute('aria-current','page');history.replaceState(null,'','/?demo=research');if(data)render();else load();}
async function load(){root.innerHTML='<div class="rx-loading" role="status">正在读取品牌分析与原始数据快照…</div>';try{const r=await fetch('/api/research-demo'),v=await r.json();if(!r.ok)throw Error(v.error||'数据读取失败');data=v.data;sourceCurrent=v.source_current;try{const f=await fetch('/api/research-foundation');if(!f.ok)throw Error('基础数据暂不可用');foundation=await f.json();foundationError='';}catch(e){foundation=null;foundationError=e.message;}scope=new Set(data.notes.map(n=>n.id));render();}catch(e){root.innerHTML=`<section class="rx-error" role="alert"><h2>分析数据暂不可用</h2><p>${E(e.message)}</p><button data-rx="reload">重新读取</button></section>`;}}
function scopeHeader(){if(context?.header)return context.header();const cs=scoped();return `<div class="rx-heading"><div><div class="rx-eyebrow">XIAOHONGSHU / BRAND RESEARCH</div><h2>${E(data.brand||'品牌研究')} · 从数据到沟通</h2><p>真实采集快照 · ${E(data.engine)} 分析 · ${E(data.created_at)}</p></div><div class="rx-header-actions"><button data-rx="method">数据说明</button><button data-rx="reload">重新读取快照</button></div></div><details class="rx-scope"><summary>分析范围 <strong>${scope.size} 篇帖子 / ${cs.length} 条评论</strong><span>调整帖子范围 ⌄</span></summary><div class="rx-scope-list">${data.notes.map((n,i)=>`<label><input type="checkbox" data-scope="${E(n.id)}" ${scope.has(n.id)?'checked':''}><span>${label(i===0?'A帖':'B帖')}${E(n.title)}<small>${data.comments.filter(c=>c.note_id===n.id).length} 条已采 · ${E(n.body_kind)} · ${E(n.coverage||'覆盖未知')}</small></span></label>`).join('')}</div></details><p class="rx-caption">消费者与作者分开统计；议题可多选。${sourceCurrent?'':'当前显示生成时的固定快照。'}</p>`;}
function kpis(){const cs=scoped(),us=consumers(),ids=new Set(us.filter(c=>/^[a-f0-9]{24}$/.test(c.user_id||'')).map(c=>c.user_id));const missing=us.filter(c=>!/^[a-f0-9]{24}$/.test(c.user_id||'')).length;return `<div class="rx-kpis">${[['已采评论',cs.length,'含作者回复','all'],['消费者评论',us.length,'分析分布的分母','consumer'],['作者上下文',cs.length-us.length,'不计消费者情绪','author'],['可识别消费者',ids.size,missing?`${missing} 条身份待补，不按昵称合并`:'按公开用户ID去重','consumer']].map(([t,n,s,k])=>`<button data-rx="role" data-id="${k}"><span>${t}</span><strong>${n}</strong><small>${s}</small></button>`).join('')}</div>`;}
function bars(values,type){const xs=analyzed(),den=xs.length;return `<div class="rx-bars">${values.map(v=>{const n=type==='topic'?xs.filter(x=>x.topics.includes(v)).length:count(xs,'emotion',v);return `<button class="rx-bar-row" data-rx="drill" data-kind="${type}" data-id="${E(v)}"><span>${E(v)}</span><div class="rx-bar-track"><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${den?100*n/den:0}" height="10" fill="${type==='emotion'?colors[v]:'#6d8e7c'}"/></svg></div><b>${n}</b><small>${pct(n,den)}</small></button>`;}).join('')}</div>`;}
function overview(){const cs=scoped(),us=consumers();const missing=k=>cs.filter(c=>c[k]===null||c[k]===undefined||c[k]==='').length;return `${kpis()}${data.users?`<p class="rx-caption">已结合 ${data.users.length} 份公开主页资料。<button class="rx-text-button" data-rx="view" data-id="audience">查看地区 / 性别与讨论交叉 →</button></p>`:''}<div class="rx-charts"><section class="rx-panel"><div class="rx-section-head"><h3>用户在讨论什么</h3>${label('议题提及')}</div><p class="rx-caption">分母 ${us.length} 条消费者评论；一条可涉及多个议题，比例不可相加。点击查看明细。</p>${bars(TOPICS,'topic')}</section><section class="rx-panel"><div class="rx-section-head"><h3>评论表达的情绪</h3>${label('每条一个主判断')}</div><p class="rx-caption">分母 ${us.length} 条消费者评论；正负混合单列，不强行算好评或差评。</p>${bars(EMOTIONS,'emotion')}</section></div><section class="rx-panel rx-source"><div class="rx-section-head"><h3>两篇样本，各采到了什么</h3><button data-rx="view" data-id="compare">查看两帖对比 →</button></div><div class="rx-table-wrap"><table><thead><tr><th>帖子与来源</th><th>全部评论</th><th>消费者</th><th>作者回复</th><th>平台点赞展示值</th><th>正文与覆盖</th></tr></thead><tbody>${data.notes.filter(n=>scope.has(n.id)).map((n,i)=>{const c=cs.filter(c=>c.note_id===n.id);return `<tr><td><button class="rx-text-button" data-rx="note" data-id="${n.id}">${E(n.title)}</button><small>${E(n.author)}</small></td><td>${c.length}</td><td>${c.filter(c=>!c.is_author).length}</td><td>${c.filter(c=>c.is_author).length}</td><td>${E(n.likes??'未采到')}</td><td>${label(n.body_kind)}<small>${E(n.coverage||'未知')}</small></td></tr>`;}).join('')}</tbody></table></div><p class="rx-caption">点赞是采集时的帖子展示值，不能当作曝光、购买或当前实时数据。评论覆盖以各帖本次采集记录为准。</p></section>`;}
function methodInfo(){const cs=scoped(),replies=cs.filter(c=>c.kind==='回复');return `<section class="rx-panel"><h3>样本与口径</h3><p>当前 ${cs.length} 条评论；消费者与作者分开。按用户ID去重，不按昵称合并。人口属性仅作样本分组，不用于推断购买力、健康、动机或个人优先级。</p><p>地区来自评论区显示属地，主页 IP 单独保留；均不代表常住地。性别只取公开主页，页面未展示独立统计；同一用户的多条评论会多次进入评论分布，所以同时展示去重人数。</p><p>回复 ${replies.length} 条，其中 ${replies.filter(c=>c.parent_source_id).length} 条关联顶层讨论；顶层讨论不等于直接回复对象。时间缺年份的只保留原文，不绘制伪造时间趋势。点赞占位符不当作0。</p>${data.notes.map(n=>`<p><strong>${E(n.title)}</strong>：${E(n.body_kind)}，${E(n.coverage)}。${n.current_displayed_count!=null?`本次页面显示 ${E(n.current_displayed_count)} 条；保存 ${data.comments.filter(c=>c.note_id===n.id).length} 条。`:''}</p>`).join('')}<p>保存网页可见正文，不包含图片OCR；公开主页笔记样本仅用于复核分享线索，不代表完整创作历史。</p>${(data.limitations||[]).map(t=>`<p>${E(t)}</p>`).join('')}</section>`;}
function filterBar(){return `<div class="rx-filters"><label class="rx-query">搜索评论、用户或分析对象<input id="rx-query" placeholder="例如：广告、口味、玉灵膏" value="${E(filters.q)}"></label><label>帖子<select data-filter="note"><option value="all">全部所选帖子</option>${data.notes.filter(n=>scope.has(n.id)).map(n=>`<option value="${n.id}" ${filters.note===n.id?'selected':''}>${E(n.title)}</option>`).join('')}</select></label><label>角色<select data-filter="role">${[['all','全部角色'],['consumer','消费者'],['author','作者回复']].map(([v,t])=>`<option value="${v}" ${filters.role===v?'selected':''}>${t}</option>`).join('')}</select></label><label>议题<select data-filter="topic"><option value="all">全部议题</option>${option(TOPICS,filters.topic)}</select></label><label>情绪<select data-filter="emotion"><option value="all">全部情绪</option>${option(EMOTIONS,filters.emotion)}</select></label><label>表达性质<select data-filter="expression"><option value="all">全部表达</option>${option(EXPRESSIONS,filters.expression)}</select></label><label>评论显示属地<select data-filter="region"><option value="all">全部属地</option>${option([...new Set(scoped().map(c=>demographics(c).region))].sort(),filters.region)}</select></label><label>公开性别<select data-filter="gender"><option value="all">全部性别</option>${option(['女','男','页面未展示'],filters.gender)}</select></label><button data-rx="clear">清除筛选</button></div>`;}
function table(){const rs=rows(),pages=Math.max(1,Math.ceil(rs.length/10));page=Math.min(page,pages);return `<div class="rx-section-head"><p><strong>${rs.length}</strong> 条符合筛选 / 当前范围 ${scoped().length} 条</p><button data-rx="csv" ${rs.length?'':'disabled'}>导出当前明细 CSV</button></div><div class="rx-table-wrap"><table class="rx-comments-table"><thead><tr><th>用户 / 角色</th><th>原评论</th><th>所属帖子</th><th>议题 / 情绪</th><th>表达性质</th><th>沟通判断</th><th></th></tr></thead><tbody>${rs.slice((page-1)*10,page*10).map(c=>{const x=im().get(c.id);return `<tr><td><strong>${E(c.user||'身份待补')}</strong><small>${c.is_author?'作者回复':'消费者'}</small><small>${E(demographics(c).region)} · ${E(demographics(c).gender)}</small></td><td><span class="rx-clamp">${E(c.text)}</span></td><td><span class="rx-clamp">${E(note(c.note_id).title)}</span></td><td>${label(x.primary_topic)}${label(x.emotion)}</td><td>${E(x.expression)}</td><td>${E(x.route)}</td><td><button data-rx="comment" data-id="${E(c.id)}">查看原文</button></td></tr>`;}).join('')||'<tr><td colspan="7" class="rx-empty">没有匹配评论。可清除筛选或调整范围。</td></tr>'}</tbody></table></div><div class="rx-pagination"><span>原始采集顺序 · 第 ${page}/${pages} 页</span><button data-rx="prev" ${page===1?'disabled':''}>上一页</button><button data-rx="next" ${page===pages?'disabled':''}>下一页</button></div>`;}
function dataView(){return `<section class="rx-panel"><div class="rx-section-head"><div><h3>评论数据明细</h3><p class="rx-caption">原文、来源和模型判断并列。作者回复可查看，但不进入消费者分布统计。</p></div></div>${filterBar()}<div id="rx-data-results">${table()}</div></section>`;}
const inScope=ids=>ids.every(id=>scope.has(cm().get(id)?.note_id));
function findings(){const fs=data.findings.filter(f=>inScope(f.evidence_ids)&&f.voices.every(x=>inScope(x.evidence_ids))&&f.body_comparisons.every(x=>scope.has(x.note_id)));return `<div class="rx-section-head"><div><h3>从证据中得出的核心发现</h3><p class="rx-caption">观察、解释与边界分开。点击任何引用，即可回查完整评论与沟通建议。</p></div>${label(data.engine)}</div>${fs.map((f,i)=>`<article class="rx-finding"><div class="rx-finding-heading"><span class="rx-number">${String(i+1).padStart(2,'0')}</span><h3>${E(f.title)}</h3></div><div class="rx-finding-body"><div class="rx-observation"><b>可见观察</b><p>${E(f.observation)}</p>${cite(f.evidence_ids)}</div><div class="rx-hypothesis"><b>解释假设</b><p>${E(f.hypothesis)}</p></div><h4>不同声音，放在一起看</h4><div class="rx-voices">${f.voices.map(x=>`<div><strong>${E(x.label)}</strong><p>${E(x.interpretation)}</p>${x.evidence_ids.map(id=>`<blockquote>${E(cm().get(id).text)}</blockquote>`).join('')}${cite(x.evidence_ids)}</div>`).join('')}</div><h4>帖子表达与评论反馈对照</h4>${f.body_comparisons.map(x=>{const n=note(x.note_id);return `<div class="rx-body-comparison"><div>${label(x.field==='title'?'帖子标题':n.body_kind)}<blockquote>${E(x.quote)}</blockquote><button class="rx-text-button" data-rx="note" data-id="${n.id}">${E(n.title)} ↗</button></div><div><p>${E(x.interpretation)}</p>${cite(x.evidence_ids)}</div></div>`;}).join('')}<div class="rx-action"><strong>具体沟通建议</strong><p>${E(f.communication)}</p></div><p class="rx-caution"><strong>判断边界：</strong>${E(f.boundary)}</p></div></article>`).join('')||'<div class="rx-empty">当前范围不足以完整展示这批跨帖发现。可勾选两篇帖子，或先查看当前范围的数据明细。</div>'}`;}
function comparison(){const groups=data.comparison_groups|| (data.notes.length===2?{a:[data.notes[0].id],b:[data.notes[1].id]}:{});if(!groups.a?.length||!groups.b?.length)return '<section class="rx-panel rx-empty"><h3>尚未设置两组对比</h3><p>在“调整研究范围”中选择A/B两组作品，每组可以是一篇或多篇。</p></section>';const gs=[['A',groups.a],['B',groups.b]],values=compareBy==='topic'?TOPICS:compareBy==='emotion'?EMOTIONS:EXPRESSIONS.filter(x=>x!=='作者回应');const cs=ids=>data.comments.filter(c=>ids.includes(c.note_id)&&!c.is_author),get=(ids,val)=>cs(ids).map(c=>im().get(c.id)).filter(x=>compareBy==='topic'?x.topics.includes(val):x[compareBy]===val).length;return `<div class="rx-compare-intro">${gs.map(([name,ids])=>`<div><span class="rx-eyebrow">${name}组 · ${ids.length}篇</span>${ids.map(id=>`<p><button class="rx-text-button" data-rx="note" data-id="${id}">${E(note(id)?.title||id)}</button></p>`).join('')}<p>${cs(ids).length}条消费者评论</p></div>`).join('')}</div><section class="rx-panel"><div class="rx-section-head"><h3>相同维度，逐项对照</h3><div class="rx-segments">${[['topic','议题'],['emotion','情绪'],['expression','表达性质']].map(([v,t])=>`<button data-rx="metric" data-id="${v}" aria-pressed="${compareBy===v}">${t}</button>`).join('')}</div></div><div class="rx-table-wrap"><table><thead><tr><th>维度</th><th>A组 · 条数/分母</th><th>B组 · 条数/分母</th></tr></thead><tbody>${values.map(v=>`<tr><th>${E(v)}</th>${gs.map(([,ids])=>`<td>${get(ids,v)}/${cs(ids).length} · ${pct(get(ids,v),cs(ids).length)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="rx-caption">按各组已采消费者评论统计，议题可多选，不代表全平台用户。</p></section>${(data.comparisons||[]).map(x=>`<article class="rx-panel rx-compare-finding"><h3>${E(x.title)}</h3><p>${E(x.observation)}</p><p>${E(x.interpretation)}</p>${cite(x.evidence_ids)}<p class="rx-followup">${E(x.action)}</p><p class="rx-caption">${E(x.boundary)}</p></article>`).join('')}`;}
function profileEvidence(refs){return (refs||[]).map(f=>`<div class="rx-profile-evidence"><small>公开资料 · ${E(f.field.startsWith('public_notes_sample.')?'笔记标题':f.field==='bio'?'简介':f.field.includes('followers')?'粉丝展示值':f.field.includes('likes_and_saves')?'获赞与收藏':'主页字段')}</small><p>“${E(f.quote)}”</p></div>`).join('');}
function contacts(){if(!data.people)return '<section class="rx-panel">新名单正在生成，完成后请重新读取。</section>';const people=data.people.filter(x=>inScope(x.evidence_ids));const group=(category,title)=>{const ps=people.filter(p=>p.category===category);return `<section class="rx-panel"><div class="rx-section-head"><div><h3>${title} · ${ps.length} 人</h3><p class="rx-caption">按用户ID去重，结合该用户全部已采评论。${category==='KOC'?'只是进一步交流的候选，不代表合作意愿已确认。':'普通购买咨询单独看评论明细，不混入安抚名单。'}</p></div></div>${ps.map(p=>{const u=profile(p.user_id);return `<article class="rx-person-row"><div><strong>${E(u.name||cm().get(p.evidence_ids[0]).user)}</strong> ${label(p.title.includes('｜')?p.title.split('｜').slice(1).join('｜'):p.title)}<p>${E(p.reason)}</p>${p.evidence_ids.map(id=>`<blockquote>${E(cm().get(id).text)}</blockquote>`).join('')}${cite(p.evidence_ids)}${profileEvidence(p.profile_evidence)}<p><strong>本次沟通：</strong>${E(p.channel)} · ${E(p.purpose)}</p><p class="rx-followup"><strong>具体跟进：</strong>${E(p.next_step)}</p></div><button data-rx="comment" data-id="${E(p.evidence_ids[0])}">准备${p.channel==='私信了解'?'私信':'回复'} →</button></article>`;}).join('')||'<p class="rx-empty">当前所选范围没有对应用户。</p>'}</section>`;};return group('安抚','安抚与了解名单')+group('KOC','KOC 候选');}
function priorityPosts(){return `<section class="rx-panel"><h3>重点关注帖子</h3>${(data.priority_posts||[]).filter(p=>scope.has(p.note_id)).map(p=>`<article class="rx-post-priority"><div>${label(p.priority)}<button class="rx-text-button" data-rx="note" data-id="${E(p.note_id)}">${E(note(p.note_id).title)} ↗</button></div><p>${E(p.reason)}</p>${cite(p.evidence_ids)}<p class="rx-followup"><strong>如何跟进：</strong>${E(p.next_step)}</p></article>`).join('')}</section>`;}
function crossRows(){const groups=new Map();for(const c of consumers().filter(c=>(crossRegion==='all'||demographics(c).region===crossRegion)&&(crossGender==='all'||demographics(c).gender===crossGender))){const g=demographics(c)[crossDimension];if(!groups.has(g))groups.set(g,[]);groups.get(g).push(c);}return [...groups].sort((a,b)=>b[1].length-a[1].length);}
function audience(){const values=crossMetric==='topic'?TOPICS:EMOTIONS;return `<section class="rx-panel"><div class="rx-section-head"><div><h3>谁在讨论什么，表达什么情绪</h3><p class="rx-caption">分母是当前范围消费者评论。性别来自公开主页；属地来自评论显示。同一用户可有多条评论，行内同时给出去重人数；议题可多选。</p></div></div><div class="rx-audience-filters"><label>限定评论属地<select data-audience-filter="region"><option value="all">全部属地</option>${option([...new Set(consumers().map(c=>demographics(c).region))].sort(),crossRegion)}</select></label><label>限定公开性别<select data-audience-filter="gender"><option value="all">全部性别</option>${option(['女','男','页面未展示'],crossGender)}</select></label><button data-rx="cross-reset">重置人群筛选</button></div><div class="rx-cross-controls"><div class="rx-segments">${[['region','评论属地'],['gender','公开性别']].map(([v,t])=>`<button data-rx="cross-dimension" data-id="${v}" aria-pressed="${crossDimension===v}">${t}</button>`).join('')}</div><div class="rx-segments">${[['topic','议题'],['emotion','情绪']].map(([v,t])=>`<button data-rx="cross-metric" data-id="${v}" aria-pressed="${crossMetric===v}">${t}</button>`).join('')}</div></div><div class="rx-table-wrap"><table class="rx-cross-table"><thead><tr><th>${crossDimension==='region'?'评论属地':'公开性别'}</th><th>评论 / 去重用户</th>${values.map(v=>`<th>${E(v)}</th>`).join('')}</tr></thead><tbody>${crossRows().map(([g,cs])=>`<tr><th>${E(g)}</th><td><button data-rx="cross-drill" data-group="${E(g)}">${cs.length} 条 / ${new Set(cs.map(c=>c.user_id)).size} 人 ↗</button></td>${values.map(v=>{const n=cs.filter(c=>crossMetric==='topic'?im().get(c.id).topics.includes(v):im().get(c.id).emotion===v).length;return `<td><button data-rx="cross-drill" data-group="${E(g)}" data-id="${E(v)}" ${n?'':'disabled'}><strong>${n}/${cs.length}</strong><small>${pct(n,cs.length)}</small></button></td>`;}).join('')}</tr>`).join('')||`<tr><td colspan="${values.length+2}" class="rx-empty">当前人群筛选没有消费者评论，请调整属地或性别。</td></tr>`}</tbody></table></div></section>${(data.cross_insights||[]).filter(x=>crossRegion==='all'&&crossGender==='all'&&x.dimension===crossDimension&&inScope(x.evidence_ids)).map(x=>`<article class="rx-panel"><h3>${E(x.title)}</h3><p><strong>样本观察：</strong>${E(x.observation)}</p><p>${E(x.interpretation)}</p>${cite(x.evidence_ids)}<p class="rx-followup"><strong>沟通启发：</strong>${E(x.action)}</p><p class="rx-caption">${E(x.boundary)}</p></article>`).join('')}`;}
function demographicUsers(userProfiles, comments) {
 const users = new Map();
 for (const comment of comments) {
  if (!comment.user_id) continue;
  if (!users.has(comment.user_id)) {
   const profile = userProfiles.get(comment.user_id);
   const age = Number(profile?.age_public);
   const decade = Math.floor(age / 10) * 10;
   users.set(comment.user_id, {
    gender: ['女', '男'].includes(profile?.gender) ? profile.gender : '未知',
    age: age > 0 && age <= 120 ? `${decade}–${decade + 9} 岁` : '未知',
    regions: new Set(), comments: []
   });
  }
  const user = users.get(comment.user_id);
  if (comment.comment_region?.trim()) user.regions.add(comment.comment_region.trim());
  user.comments.push(comment);
 }
 for (const user of users.values()) {
  user.region = user.regions.size > 1 ? '多属地' : [...user.regions][0] || '未知';
 }
 return [...users.values()];
}

let dashboardCompareOpen=false;
let dashboardEvidence = '', dashboardDrills = new Map();

function populationView(profiles, comments) {
 const notes = foundation.notes.filter(n => scope.has(n.id));
 const comparison = data.comparison_groups || {};
 const groups = [
  {label: '合计', users: demographicUsers(profiles, comments)},
  ...['a', 'b'].map((key, i) => {
   const ids = comparison.a?.length && comparison.b?.length
    ? comparison[key].filter(id => scope.has(id))
    : notes.length === 2 ? [notes[i].id] : [];
   return {label: key.toUpperCase() + ' 组', ids,
    users: demographicUsers(profiles, comments.filter(c => ids.includes(c.note_id)))};
  }).filter(g => g.ids.length)
 ];
 const saved = new Map((data.populationItems || []).map(item => [item.id, item]));
 const titles = new Map(notes.map(n => [n.id, n.title]));
 const unlinked = comments.filter(c => !c.user_id).length;
 dashboardDrills = new Map();
 const dimensions = [
  ['topic', '讨论议题'], ['emotion', '评论情绪'],
  ['gender', '性别'], ['age', '年龄'], ['region', '评论 IP 属地']
 ];
 function distributionTable(dashboardDimension, title, compare = false) {
 const isPeople = ['gender','age','region'].includes(dashboardDimension);

 const groupComments = group => group.ids ? comments.filter(c => group.ids.includes(c.note_id)) : comments;
 function labelsFor(c) {
  const item = saved.get(c.id);
  if (dashboardDimension === 'emotion') return [item?.emotion || '待分析'];
  return item?.topics?.length ? item.topics : [item ? '未标注议题' : '待分析'];
 }
 const distributions = groups.map(group => {
  const entries = new Map();
  function add(label, evidence) {
   if (!entries.has(label)) entries.set(label, {count: 0, evidence: []});
   const row = entries.get(label);
   row.count++;
   row.evidence.push(...evidence);
  }
  if (isPeople) {
   for (const user of group.users) add(user[dashboardDimension], user.comments);
  } else {
   for (const c of groupComments(group)) for (const label of new Set(labelsFor(c))) add(label, [c]);
  }
  return {entries, denominator: isPeople ? group.users.length : groupComments(group).length};
 });
 const labels = [...new Set(distributions.flatMap(g => [...g.entries.keys()]))].filter(x => x !== '未知');
 labels.sort((a,b) => dashboardDimension === 'age' ? parseInt(a)-parseInt(b) :
  (distributions[0].entries.get(b)?.count || 0) - (distributions[0].entries.get(a)?.count || 0));
 if (isPeople) labels.push('未知');
 function cells(dist, index, label) {
  const row = dist.entries.get(label);
  const n = row?.count || 0;
  const percent = dist.denominator ? 100*n/dist.denominator : 0;
  const key = JSON.stringify([dashboardDimension, index, label]);
  if (row) dashboardDrills.set(key, {label: groups[index].label + ' · ' + label, ...row});
  return `<td>${row ? `<button class="rx-pop-count" data-rx="dashboard-drill" data-id="${E(key)}" aria-controls="rx-dashboard-evidence" aria-expanded="${key===dashboardEvidence}">${n}</button>` : '0'}</td>
   <td><div class="rx-pop-share">${dist.denominator ? percent.toFixed(1)+'%' : '—'}<progress max="100" value="${percent}" aria-label="占比"></progress></div></td>`;
 }
 function drillButton(index, label, content, className, name) {
  const row = distributions[index].entries.get(label);
  const key = JSON.stringify([dashboardDimension,index,label]);
  if (row) dashboardDrills.set(key, {label: groups[index].label+' · '+label,...row});
  return `<button type="button" class="${className}" ${row ? `data-rx="dashboard-drill" data-id="${E(key)}" aria-controls="rx-dashboard-evidence"` : 'disabled'} aria-label="${E(name)}">${content}</button>`;
 }
 if (!isPeople) {
  const indices = compare && groups.length > 1 ? groups.slice(1).map((_,i)=>i+1) : [0];
  return `<section class="rx-dashboard-chart"><h4>${title}</h4>
   <p class="rx-caption">${indices.map(i=>groups[i].label+' '+distributions[i].denominator+' 条').join(' · ')} · 柱高为组内占比，满高为 100%</p>
   <div class="rx-column-scroll" tabindex="0" aria-label="${title}柱状图"><div class="rx-columns">
   ${labels.map(label=>`<div class="rx-column-group"><div class="rx-column-pair">
    ${indices.map((i,series)=>{
     const d=distributions[i], n=d.entries.get(label)?.count||0;
     const pct=d.denominator?100*n/d.denominator:0;
     const value=d.denominator?pct.toFixed(1)+'%':'—';
     return drillButton(i,label,`<span>${value}</span><svg viewBox="0 0 20 100" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="${100-pct}" width="20" height="${pct}" /></svg><small>${groups[i].label} · ${n}条</small>`,'rx-column series-'+series,groups[i].label+' '+label+' '+n+' 条 '+value);
    }).join('')}</div><strong>${E(label)}</strong></div>`).join('') || '暂无评论'}</div></div></section>`;
 }
 if (dashboardDimension==='region') {
  const provinces = [
   '· · · · · · 黑龙江','· 新疆 · 内蒙古 · 吉林 辽宁','· · 甘肃 宁夏 山西 河北 北京',
   '· 青海 · 陕西 河南 山东 天津','西藏 四川 重庆 湖北 安徽 江苏 上海',
   '· 云南 贵州 湖南 江西 浙江 ·','· · 广西 广东 福建 · ·','· · · 海南 香港 澳门 台湾'
  ].map(row=>row.split(' '));
  const mapped=new Set(provinces.flat().filter(x=>x!=='·'));
  const counts=distributions[0].entries;
  const max=Math.max(1,...[...mapped].map(name=>counts.get(name)?.count||0));
  const extra=labels.filter(label=>!mapped.has(label));
  return `<section class="rx-dashboard-chart"><h4>评论 IP 属地</h4>
   <p class="rx-caption">中国省级方格地图 · 合计 ${groups[0].users.length} 人 · 按用户去重。方格示意相对位置，颜色越深人数越多。</p>
   <div class="rx-map-scroll" tabindex="0" aria-label="滚动查看省级方格地图"><div class="rx-region-grid">
   ${provinces.flat().map(name=>{
    if(name==='·')return '<span aria-hidden="true"></span>';
    const n=counts.get(name)?.count||0;
    const level=n?Math.ceil(n/max*3):0;
    return drillButton(0,name,`<span>${name}</span><strong>${n}</strong>`,'rx-region-tile heat-'+level,name+' '+n+' 人');
   }).join('')}</div></div>
   <p class="rx-caption">色阶 0 → ${max} 人。IP 属地取评论显示。</p>
   <div class="rx-finding-links">${extra.map(label=>drillButton(0,label,E(label)+' '+(counts.get(label)?.count||0)+' 人','rx-pop-count',label+' '+(counts.get(label)?.count||0)+' 人')).join('')}</div>
   <details><summary>查看属地人数与占比</summary><div class="rx-table-wrap"><table><thead><tr><th scope="col">属地</th>${groups.map(g=>`<th colspan="2" scope="colgroup">${g.label} 人数 / 占比</th>`).join('')}</tr></thead><tbody>${labels.map(label=>`<tr><th scope="row">${E(label)}</th>${distributions.map((d,i)=>cells(d,i,label)).join('')}</tr>`).join('')}</tbody></table></div></details>
   </section>`;
 }
 const tableRows = labels.map(label => `<tr><th scope="row">${E(label)}</th>${cells(distributions[0],0,label)}</tr>`).join('');
 return `<section class="rx-dashboard-chart"><h4>${title}</h4>${isPeople ? '<p class="rx-caption">人数按用户 ID 去重，占比含未知。</p>' : '<p class="rx-caption">占比以各组已采评论为分母。议题可多选。</p>'}
  <div class="rx-table-wrap"><table><thead><tr><th rowspan="2" scope="col">${title}</th><th colspan="2" scope="colgroup">合计</th></tr>
  <tr><th scope="col">人数</th><th scope="col">占比</th></tr></thead><tbody>${tableRows || `<tr><td colspan="3">当前范围暂无评论</td></tr>`}</tbody></table></div>
 </section>`;
 }
 const charts = dimensions.map(([key,title]) => distributionTable(key,title));
 const comparisonCharts = groups.length>1 ? dimensions.slice(0,2).map(([key,title])=>distributionTable(key,title,true)).join('') : '';
 const groupComments = group => group.ids ? comments.filter(c => group.ids.includes(c.note_id)) : comments;
 const drill = dashboardDrills.get(dashboardEvidence);
 const analyzedCount = comments.filter(c=>saved.has(c.id)).length;
 function evidenceButton(c, label) {
  return `<button data-rx="comment" data-id="${E(c.id)}">${E(label)}</button>`;
 }
 function finding(title, description, quotes, priority = false) {
  const evidence = quotes.map(text=>comments.find(c=>String(c.text || '').includes(text)));
  if (evidence.some(c=>!c)) return '';
  return `<article class="${priority?'rx-urgent':''}"><h4>${title}</h4><p>${description}</p><div class="rx-finding-links">${evidence.map((c,i)=>evidenceButton(c,quotes[i])).join('')}</div></article>`;
 }
 const manual = data.study_id === 'brand_a73331e6275c' ? [
  finding('先跟进疑似异物，再回应不适','五黑粉两条留言来自同一用户，先公开关心并邀请私信核对产品批次。经量变化和上火是个人反馈，分别关怀，避免推断因果。', ['把我牙齿杠到了','月经量真多了','一吃就上火'], true),
  finding('购买前常见的问题是怎么买、怎么吃','用户询问规格、购买渠道和两款能否一起吃。适合在讨论下集中补充可核实的产品信息。', ['有条装的吗','在哪里能买到','可以一起吃吗']),
  finding('观望者问适用性，回购者讲体验','按购买阶段看，观望者问是否适合自己和在哪里买；长期使用者能讲出口味和吃法；回购者可以进一步了解复购原因。', ['我吃了会不会更多','有一点苦','我又回购了'])
 ].join('') : '';
 function audienceRow(label, users) {
  const rows = users.flatMap(u=>u.comments);
  const topics = new Map();
  for (const c of rows) for(const topic of new Set(saved.get(c.id)?.topics || [])) {
   if(!topics.has(topic)) topics.set(topic, []);
   topics.get(topic).push(c);
  }
  const top = [...topics].sort((a,b)=>b[1].length-a[1].length).slice(0,2);
  if(!rows.length) return '';
  return `<li><strong>${E(label)} · ${users.length} 人</strong> ${top.map(([topic,cs])=>evidenceButton(cs[0], topic+' '+cs.length+' 条')).join(' ') || '待分析'}</li>`;
 }
 const people = groups[0].users;
 const audienceRows = ['女','男','未知'].map(g=>audienceRow('性别'+(g==='未知'?'未知':' · '+g),people.filter(u=>u.gender===g))).join('');
 const postSummary = groups.filter(g=>g.ids).map(g => {
  const rows = groupComments(g);
  const replyCount = rows.filter(c=>c.kind==='回复').length;
  return `<article><h4>${E(g.ids.map(id=>titles.get(id)).join('、'))}</h4>
   <p>${rows.length} 条评论 · ${g.users.length} 人 · ${replyCount} 条楼中回复</p></article>`;
 }).join('');
 return `<section class="rx-population rx-research-sheet">
 <div class="rx-decision">
  <section><h3>公关研判</h3><div class="rx-finding-grid">${manual || '<p>查看当前样本的议题与情绪分布，点击条数回查证据。</p>'}</div></section>
  <aside class="rx-decision-context"><h3>样本与讨论</h3>
   <p class="rx-sample-line"><strong>${comments.length}</strong> 条评论 · <strong>${people.length}</strong> 位用户</p>
   <p class="rx-caption">${notes.length} 篇作品 · ${analyzedCount} 条评论有可匹配的分析</p>
   <details class="rx-post-briefs"><summary>查看样本来源</summary>${postSummary}</details>
   <h4>各人群讨论最多的话题</h4>
   <ul class="rx-dashboard-audience">${audienceRows || '<li>当前范围尚无可识别用户</li>'}</ul>
  </aside>
 </div>
 <h3 class="rx-sheet-heading">总体议题与情绪</h3><div class="rx-signal-grid">${charts.slice(0,2).join('')}</div>
 ${comparisonCharts ? `<details id="rx-optional-compare" ${dashboardCompareOpen?'open':''}><summary>对比两组帖子</summary><div class="rx-signal-grid">${comparisonCharts}</div></details>` : ''}
 <h3 class="rx-sheet-heading">受众分布</h3>
 <p class="rx-caption">主页公开性别、年龄与评论 IP 属地分别统计。无用户 ID 的 ${unlinked} 条评论未计入人数。</p>
  <section id="rx-dashboard-evidence" tabindex="-1" ${drill?'':'hidden'}>${drill ? `<h4>${E(drill.label)} · ${drill.evidence.length} 条评论</h4>
   <div class="rx-pop-drill">${drill.evidence.map(c => {
    const item = saved.get(c.id);
    return `<article><strong>${E(c.user || '未知用户')}</strong>
     <small>${E(titles.get(c.note_id))} · ${E(item?.topics?.join('、') || '议题待分析')} · ${E(item?.emotion || '情绪待分析')}</small>
     <p>${E(c.text || '无文字')}</p>
     <button data-rx="comment" data-id="${E(c.id)}">回查原评论</button></article>`;
   }).join('')}</div>` : ''}</section><div class="rx-demographic-grid">${charts.slice(2).join('')}</div></section>`;
}

function foundationView(){
 if(!foundation)return `<section class="rx-panel"><p role="alert">${E(foundationError||'基础数据读取失败')}</p><button data-rx="reload">重试</button></section>`;
 const cs=foundation.comments.filter(c=>scope.has(c.note_id));
 const um=new Map(foundation.users.map(u=>[u.id,u]));
 return `${populationView(um,cs)}${data.people?.length?contacts():''}${data.priority_posts?.length?priorityPosts():''}${context?.hasCurrentReport?findings():''}${context?.reportTools||''}<details class="rx-panel"><summary>采集记录与原始字段</summary><section class="rx-panel"><div class="rx-section-head"><div><h3>已入库基础数据</h3><p class="rx-caption">这里读取当前采集库；核心发现仍对应生成时的固定分析快照。</p></div><button data-rx="foundation-collect">补齐所选帖基础数据</button></div><p id="rx-foundation-status" role="status"></p></section><section class="rx-panel"><h3>帖子原始字段</h3><div class="rx-table-wrap"><table><thead><tr><th>帖子</th><th>页面时间</th><th>点赞 / 收藏 / 评论展示数</th><th>本次覆盖</th></tr></thead><tbody>${foundation.notes.filter(n=>scope.has(n.id)).map(n=>`<tr><td>${E(n.title)}<small>${E(n.body_kind||'正文来源待核实')}</small></td><td>${E(n.published_time_raw||'未采到')}</td><td>${E(n.likes_raw??n.likes??'未采到')} / ${E(n.saves_raw??n.saves??'未采到')} / ${E(n.platform_comment_count_raw??n.platform_comment_count??'未采到')}</td><td>${E(n.coverage||'未知')}<small>${E(n.last_observed_at||'')}</small></td></tr>`).join('')}</tbody></table></div></section><section class="rx-panel"><h3>评论原始字段 · ${cs.length} 条</h3><div class="rx-table-wrap"><table><thead><tr><th>用户 / 评论原文</th><th>评论属地</th><th>页面时间</th><th>点赞 / 展示回复数</th><th>线程关系</th><th>主页公开资料</th></tr></thead><tbody>${cs.map(c=>{const u=um.get(c.user_id)||{};return `<tr><td><strong>${E(c.user)}</strong><p>${E(c.text)}</p><small>${E(c.id)}</small>${link(foundation.notes.find(n=>n.id===c.note_id)?.url)?`<a href="${E(link(foundation.notes.find(n=>n.id===c.note_id).url))}" target="_blank" rel="noopener">打开原帖 ↗</a>`:''}</td><td>${E(c.comment_region||'未采到')}</td><td>${E(c.comment_time_raw||'未采到')}<small>${E(({year_not_shown:'页面未展示年份',day:'日期精确到天',relative:'根据页面相对时间换算',unresolved:'保留页面时间原文',not_shown:'页面未展示时间'})[c.time_precision]||'未读取')}</small></td><td>${E(c.likes!=null?(c.likes_raw||c.likes):'未展示数值')} / ${E(c.reply_count_displayed!=null?(c.reply_count_raw||c.reply_count_displayed):'未展示数值')}</td><td>${E(c.parent_relation_type==='top_level'?'一级评论':c.parent_source_id||'未关联')}<small>${c.parent_relation_type==='thread_root'?'关联顶层讨论，不等于直接回复对象':(c.parent_relation_type==='top_level'?'无需父评论':'未读取')}</small></td><td>${E(u.gender||(u.profile_observed_at?'页面未展示':'尚未采集'))} · ${u.age_public!=null?E(u.age_public)+'岁':(u.profile_observed_at?'年龄未展示':'年龄未采集')}<small>主页 IP：${E(u.region||'未采到')}</small><small>粉丝：${E(u.profile_metrics?.followers?.raw??'未采到')} · 获赞收藏：${E(u.profile_metrics?.likes_and_saves?.raw??'未采到')}</small><small>资料采集：${E(u.profile_observed_at||'未补充')}</small></td></tr>`;}).join('')||'<tr><td colspan="6">当前范围尚无评论。</td></tr>'}</tbody></table></div></section><section class="rx-panel"><h3>研究采集记录</h3>${foundation.jobs.slice(-8).map(j=>`<p>${E(({done:'已完成',partial:'部分采集',running:'采集中',queued:'排队中',paused:'已暂停',failed:'采集失败'})[j.status]||j.status)} · ${E((j.result||'').replace('客户页','作品与采集'))} · ${j.profile_job_ids?.length||0} 个关联主页任务</p>`).join('')||'<p>尚未启动新版研究采集。</p>'}</section></details>`;
}
function render(){if(!data)return;root.innerHTML=`${scopeHeader()}${context?.extra||''}<div class="rx-content">${!scope.size?'<section class="rx-panel rx-empty"><h3>请选择至少一篇帖子</h3><p>展开上方分析范围，勾选要查看的样本。</p></section>':(context?.views?.includes(view)?context.views:[view]).map(id=>({overview,audience,foundation:foundationView,data:dataView,findings,compare:comparison,contacts,posts:priorityPosts}[id])()).join('')}</div><footer class="rx-footer">${data.raw_data_mode?'当前采集库 · '+data.comments.length+' 条评论':'分析快照 '+E((data.fingerprint||'').slice(0,10))+' · 原评论引用已校验 · '+data.comments.length+' 条逐条分析'} · 未发送任何评论或私信</footer><div id="rx-drawer"></div>`;renderDrawer();}
function openComment(id){returnFocus=document.activeElement;drawer=id;drawerNote='';channel=im().get(id).channel==='私信了解'?'私信':'公开回复';drawerSection=cm().get(id)?.is_author?'context':'reply';draftState='';renderDrawer();root.querySelector('.rx-drawer-close')?.focus();}
function closeDrawer(){drawer='';drawerNote='';renderDrawer();if(returnFocus?.isConnected)returnFocus.focus();}
function profileBlock(c){const u=profile(c.user_id);if(!u.id)return '';return `<details class="rx-profile"><summary>查看公开主页资料与来源</summary><p>${E(u.name)} · ${E(u.gender||'性别未展示')}${u.age_public!=null?' · '+E(u.age_public)+'岁':''} · 主页 IP：${E(u.region||'未展示')}</p><p>${E(u.bio||'简介未展示')}</p><p>粉丝：${E(u.profile_metrics?.followers?.raw??'未读取')} · 获赞与收藏：${E(u.profile_metrics?.likes_and_saves?.raw??'未读取')}</p><small>主页采集时间：${E(u.profile_observed_at||'未补充')}</small><h4>本次可见公开笔记样本</h4>${(u.public_notes_sample||[]).map(n=>`<p>${link(n.url)?`<a href="${E(link(n.url))}" target="_blank" rel="noopener">${E(n.title||'无标题')} ↗</a>`:E(n.title)}</p>`).join('')||'<p>本次没有读到公开笔记样本，不推断没有创作能力。</p>'}<a href="https://www.xiaohongshu.com/user/profile/${E(u.id)}" target="_blank" rel="noopener">打开用户主页 ↗</a></details>`;}
function draftEditor(c,x,n){if(x.route==='待分析')return '<section class="rx-draft"><p>这条评论还未分析，请先在本品牌的分析报告页运行分析。</p></section>';const key=draftKey();if(!(key in drafts)){let saved=null;try{saved=sessionStorage.getItem('brand-reply:'+key);}catch{}drafts[key]=saved??draftOriginal()??'';}const pref=replyPrefs[key]||(replyPrefs[key]={tone:'自然克制',brief:''}),busy=replyJobs[key]?.busy,variants=replyOptions[key]||[];const target=channel==='公开回复'?link(n.url):(/^[a-f0-9]{24}$/.test(c.user_id||'')?'https://www.xiaohongshu.com/user/profile/'+c.user_id:'');return `<section class="rx-draft"><div class="rx-section-head"><h3>拟${channel==='私信'?'私信':'回复'}</h3>${label('草稿 · 尚未发送')}</div><p class="rx-caption">沟通目的：${E(x.purpose)}</p><div class="rx-segments">${['公开回复','私信'].map(t=>`<button data-rx="channel" data-id="${t}" aria-pressed="${channel===t}">${t}</button>`).join('')}</div><div class="rx-compose-settings"><label>表达语气<select id="rx-reply-tone" ${busy?'disabled':''}>${option(['自然克制','简短直接','温和共情'],pref.tone)}</select></label><label>补充品牌事实或本次沟通背景（选填）<textarea id="rx-reply-brief" ${busy?'disabled':''} rows="2" maxlength="1500" placeholder="例如：用户已经说明购买渠道；本次只想确认具体口味。">${E(pref.brief)}</textarea></label></div><button data-rx="generate-reply" ${busy?'disabled':''}>${busy?'AI CLI 正在准备候选…':'AI 生成 3 个候选'}</button><p class="rx-caption">重新生成只增加候选，不覆盖下方编辑内容。</p><div class="rx-reply-job" role="status">${E(replyJobs[key]?.message||'')}</div>${variants.length?`<div class="rx-reply-options" aria-label="AI候选文案">${variants.map((v,i)=>`<article><strong>${E(v.label)}</strong><p>${E(v.body)}</p><button data-rx="use-reply" data-index="${i}">采用此稿</button></article>`).join('')}</div>`:''}<label for="rx-draft-body">编辑拟发送内容</label><textarea id="rx-draft-body" rows="5" placeholder="可自行填写，也可先生成候选。">${E(drafts[key])}</textarea><div class="rx-editor-meta"><span id="rx-draft-count">${drafts[key].length} 字 · 本页自动保留编辑</span><div>${key in previousEdits?'<button data-rx="undo-draft">撤销替换</button>':''}<button data-rx="restore-draft">恢复分析原稿</button></div></div><div class="rx-compose-actions"><button class="primary" data-rx="copy-draft" ${!(drafts[key]||'').trim()?'disabled':''}>复制文案</button>${target?`<a class="button" href="${E(target)}" target="_blank" rel="noopener">打开${channel==='公开回复'?'原帖':'用户主页'} ↗</a>`:'<span>缺少可核验的目标链接，请从原帖定位。</span>'}</div><div class="rx-draft-status" role="status">${E(draftState)}</div><p class="rx-caption">复制与跳转分开操作；私信入口以小红书实际页面为准。发送前由你核对内容，不会自动发送或标记已联系。</p></section>`;}
function refreshReplyDrawer(){const box=root.querySelector('.rx-drawer'),scroll=box?.scrollTop||0,active=document.activeElement,id=['rx-draft-body','rx-reply-brief','rx-reply-tone'].includes(active?.id)?active.id:'',start=active?.selectionStart,end=active?.selectionEnd;renderDrawer();if(id){const next=root.querySelector('#'+id);next?.focus({preventScroll:true});if(typeof next?.setSelectionRange==='function'&&start!=null)next.setSelectionRange(start,end);}const nextBox=root.querySelector('.rx-drawer');if(nextBox)nextBox.scrollTop=scroll;}
function renderDrawer(){const host=root.querySelector('#rx-drawer');if(!host)return;if(!drawer&&!drawerNote){host.innerHTML='';document.body.style.overflow='';return;}document.body.style.overflow='hidden';
 if(drawerNote==='method'){host.innerHTML=`<div class="rx-overlay" data-rx="overlay"><section class="rx-drawer" role="dialog" aria-modal="true" aria-label="数据说明"><button class="rx-drawer-close" data-rx="close">关闭 ×</button><h2>数据说明</h2>${methodInfo()}</section></div>`;return;}
 if(drawerNote){const n=note(drawerNote);host.innerHTML=`<div class="rx-overlay" data-rx="overlay"><section class="rx-drawer" role="dialog" aria-modal="true" aria-label="帖子原始数据"><button class="rx-drawer-close" data-rx="close">关闭 ×</button><h2>${E(n.title)}</h2><p>${E(n.author)} · ${label(n.body_kind)}</p><p class="rx-caption">保存的网页内容；未进行图片OCR。</p><blockquote class="rx-full-quote">${E(n.text||'未采到正文')}</blockquote>${link(n.url)?`<a class="button" href="${E(link(n.url))}" target="_blank" rel="noopener">打开小红书原帖 ↗</a>`:''}<h3>已采评论</h3>${data.comments.filter(c=>c.note_id===n.id).map(c=>`<button class="rx-source-comment" data-rx="comment" data-id="${E(c.id)}"><strong>${E(c.user)}</strong>${label(c.is_author?'作者回复':'消费者')}<p>${E(c.text)}</p></button>`).join('')}</section></div>`;return;}
 const c=cm().get(drawer),x=im().get(drawer),n=note(c.note_id),rootId=c.parent_source_id||c.source_id||c.id.split(':').pop(),thread=data.comments.filter(z=>z.note_id===c.note_id&&z.id!==c.id&&(z.source_id===rootId||z.parent_source_id===rootId));
 host.innerHTML=`<div class="rx-overlay" data-rx="overlay"><section class="rx-drawer rx-reply-drawer" role="dialog" aria-modal="true" aria-label="评论证据与沟通"><button class="rx-drawer-close" data-rx="close">关闭 ×</button><div class="rx-eyebrow">原评论 / 沟通工作区</div><h2>${E(c.user||'身份待补')}</h2><p>${label(c.is_author?'作者上下文':x.route)}${label(x.emotion)}<small>${E(demographics(c).region)} · ${E(c.comment_time_raw||c.displayed_time||'时间未读取')}</small></p><blockquote class="rx-full-quote">${E(c.text)}</blockquote><button class="rx-text-button" data-rx="note" data-id="${n.id}">${E(n.title)} ↗</button><div class="rx-drawer-tabs rx-segments">${[['reply','拟回复'],['context','判断与上下文']].map(([v,t])=>`<button data-rx="drawer-section" data-id="${v}" ${c.is_author&&v==='reply'?'disabled':''} aria-pressed="${drawerSection===v}">${t}</button>`).join('')}</div>${drawerSection==='reply'&&!c.is_author?draftEditor(c,x,n):`<div class="rx-context"><h3>为什么这样判断</h3><p>${E(x.interpretation)}</p><p><strong>沟通理由：</strong>${E(x.contact_reason)}</p><p><strong>具体跟进：</strong>${E(x.next_step)}</p><p class="rx-caption">边界：${E(x.uncertainty)}</p><p><strong>KOC：</strong>${E(x.koc)}。${E(x.koc_reason)}</p><h3>同一讨论线程</h3><p class="rx-caption">下列属于同一顶层讨论，不自动认定为直接回复该用户；以原文及明确回复目标为准。</p>${thread.map(z=>`<div class="rx-thread-row"><strong>${E(z.user)}</strong>${label(z.is_author?'作者':'用户')}<p>${E(z.text)}</p><button class="rx-text-button" data-rx="comment" data-id="${E(z.id)}">查看这条评论 →</button></div>`).join('')||'<p>本次没有保存其他同线程评论。</p>'}${profileBlock(c)}<small class="rx-id">平台评论 ID：${E(c.source_id||c.id.split(':').pop())}</small></div>`}</section></div>`;
}
function toData(kind,val,nid){filters={q:'',note:nid||'all',topic:'all',emotion:'all',expression:'all',role:'consumer'};filters[kind]=val;view='data';page=1;render();}
root.addEventListener('change',e=>{if(e.target.dataset.audienceFilter){if(e.target.dataset.audienceFilter==='region')crossRegion=e.target.value;else crossGender=e.target.value;render();return;}if(e.target.id==='rx-reply-tone'){replyPrefs[draftKey()].tone=e.target.value;return;}if(e.target.dataset.scope){e.target.checked?scope.add(e.target.dataset.scope):scope.delete(e.target.dataset.scope);filters.note='all';page=1;render();}if(e.target.dataset.filter){filters[e.target.dataset.filter]=e.target.value;page=1;root.querySelector('#rx-data-results').innerHTML=table();}});
root.addEventListener('input',e=>{if(e.target.id==='rx-reply-brief'){replyPrefs[draftKey()].brief=e.target.value;return;}if(e.target.id==='rx-query'){filters.q=e.target.value;page=1;root.querySelector('#rx-data-results').innerHTML=table();}if(e.target.id==='rx-draft-body'){saveDraft(draftKey(),e.target.value);const b=root.querySelector('[data-rx="copy-draft"]');if(b)b.disabled=!e.target.value.trim();const count=root.querySelector('#rx-draft-count');if(count)count.textContent=e.target.value.length+' 字 · 本页自动保留编辑';}});
root.addEventListener('keydown',e=>{if(!drawer&&!drawerNote)return;if(e.key==='Escape'){e.preventDefault();closeDrawer();}if(e.key==='Tab'){const dialog=root.querySelector('.rx-drawer');const fs=[...dialog.querySelectorAll('button,a,textarea,input,select,summary')].filter(x=>!x.disabled&&x.getClientRects().length);if(!fs.length)return;if(e.shiftKey&&document.activeElement===fs[0]){e.preventDefault();fs.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===fs.at(-1)){e.preventDefault();fs[0].focus();}}});
root.addEventListener('click',async e=>{const b=e.target.closest('[data-rx]');if(!b||b.disabled)return;const a=b.dataset.rx,id=b.dataset.id;
 if(a==='dashboard-drill'){dashboardCompareOpen=!!root.querySelector('#rx-optional-compare')?.open;dashboardEvidence=id;render();root.querySelector('#rx-dashboard-evidence')?.focus();return;}

 if(a==='foundation-collect'){b.disabled=true;const status=root.querySelector('#rx-foundation-status');status.textContent='正在创建采集任务…';try{const r=await fetch('/api/collection-foundation',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1'},body:JSON.stringify({note_ids:[...scope],comment_limit:500,enrich_profiles:true})}),v=await r.json();if(!r.ok)throw Error(v.error||'创建失败');status.textContent='已加入现有执行队列，将采集帖子、展开评论并补充相关用户公开主页。完成后点击重新读取。';}catch(e){status.textContent=e.message;}finally{b.disabled=false;}return;}
 if(a==='cross-reset'){crossRegion='all';crossGender='all';render();}if(a==='cross-dimension'){crossDimension=id;render();}if(a==='cross-metric'){crossMetric=id;render();}if(a==='cross-drill'){filters={q:'',note:'all',topic:'all',emotion:'all',expression:'all',role:'consumer',region:crossRegion,gender:crossGender};filters[crossDimension]=b.dataset.group;if(id)filters[crossMetric]=id;view='data';page=1;render();}if(a==='drawer-section'){drawerSection=id;renderDrawer();}
 if(a==='method'){returnFocus=document.activeElement;drawer='';drawerNote='method';renderDrawer();root.querySelector('.rx-drawer-close')?.focus();}if(a==='reload')return load();if(a==='view'){view=id;page=1;render();}if(a==='both'){scope=new Set(data.notes.map(n=>n.id));render();}if(a==='role'){view='data';filters={q:'',note:'all',topic:'all',emotion:'all',expression:'all',role:id};page=1;render();}if(a==='drill')toData(b.dataset.kind,id);if(a==='compare-drill')toData(compareBy,id,b.dataset.note);if(a==='clear'){filters={q:'',note:'all',topic:'all',emotion:'all',expression:'all',role:'all'};page=1;render();}if(a==='prev'||a==='next'){page+=a==='next'?1:-1;root.querySelector('#rx-data-results').innerHTML=table();}if(a==='metric'){compareBy=id;render();}if(a==='comment')openComment(id);if(a==='note'){returnFocus=document.activeElement;drawer='';drawerNote=id;renderDrawer();root.querySelector('.rx-drawer-close')?.focus();}if(a==='close'||a==='overlay'&&e.target===b)closeDrawer();if(a==='channel'){channel=id;draftState='';renderDrawer();}
 if(a==='csv'){const qs=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const lines=[['用户','角色','评论属地','公开性别','原评论','帖子标题','原帖链接','评论ID','主议题','全部议题','情绪','表达性质','沟通判断','判断理由'],...rows().map(c=>{const x=im().get(c.id);return [c.user,c.is_author?'作者回复':'消费者',demographics(c).region,demographics(c).gender,c.text,note(c.note_id).title,note(c.note_id).url,c.id,x.primary_topic,x.topics.join('、'),x.emotion,x.expression,x.route,x.interpretation];})];const blob=new Blob(['\ufeff'+lines.map(r=>r.map(qs).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=(data.brand||'品牌')+'-当前筛选评论.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 if(a==='undo-draft'){const key=draftKey(),prior=previousEdits[key];if(prior!==undefined){previousEdits[key]=drafts[key];saveDraft(key,prior);draftState='已撤销上次替换。';refreshReplyDrawer();}}
 if(a==='restore-draft'){previousEdits[draftKey()]=drafts[draftKey()]||'';saveDraft(draftKey(),draftOriginal()||'');draftState='已恢复本轮分析原稿。';renderDrawer();}
 if(a==='use-reply'){const v=replyOptions[draftKey()]?.[Number(b.dataset.index)];if(v){previousEdits[draftKey()]=drafts[draftKey()]||'';saveDraft(draftKey(),v.body);draftState='已采用，可继续编辑。';renderDrawer();root.querySelector('#rx-draft-body')?.focus();}}
 if(a==='generate-reply'){const key=draftKey(),cid=drawer,chosen=channel,fp=data.fingerprint,pref=replyPrefs[key];replyJobs[key]={busy:true,message:'正在结合原评论、线程和补充背景生成，通常需要几十秒。可以关闭窗口，编辑内容会保留。'};refreshReplyDrawer();try{const r=await fetch('/api/research-reply',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1'},body:JSON.stringify({study_id:data.study_id,comment_id:cid,channel:chosen,tone:pref.tone,brief:pref.brief,fingerprint:fp})}),v=await r.json();if(!r.ok)throw Error(v.error||'生成失败');if(v.comment_id!==cid||v.channel!==chosen||v.fingerprint!==fp)throw Error('返回内容与当前评论不一致，请重试');replyOptions[key]=v.variants;replyJobs[key]={busy:false,message:'已准备3个候选。点击“采用此稿”后再编辑，原内容未覆盖。'};}catch(e){replyJobs[key]={busy:false,message:e.message+'；编辑内容已保留，可重试。'};}if(drawer&&draftKey()===key)refreshReplyDrawer();}
 if(a==='copy-draft'){const key=draftKey(),text=root.querySelector('#rx-draft-body').value;if(!text.trim())return;try{await navigator.clipboard.writeText(text);draftState='已复制当前编辑内容。请打开目标页面核对发送。';b.textContent='已复制 ✓';}catch{draftState='复制未成功，请选中正文手动复制。';}if(drawer&&draftKey()===key){const status=root.querySelector('.rx-draft-status');if(status)status.textContent=draftState;}}

});
window.ResearchView={mount(value,raw,options){data=value;foundation=raw;context=options;sourceCurrent=options.sourceCurrent;scope=new Set(data.notes.map(n=>n.id));view=options.view;drawer='';drawerNote='';page=1;filters={q:'',note:'all',topic:'all',emotion:'all',expression:'all',role:'all'};TOPICS=data.topic_catalog?.length?data.topic_catalog:[...new Set((data.items||[]).flatMap(x=>x.topics))];root.hidden=false;render();}};
if(!window.BrandResearch){nav.addEventListener('click',show);if(new URLSearchParams(location.search).get('demo')==='research')show();}
})();

/* LL_STUDIO_V2_START */
;(function createBar(){
  'use strict'
  const config = {"id": "brand", "name": "品牌洞察", "home": "https://llmseeding.cn/", "localLinks": [["hub", "内容营销中心", "http://127.0.0.1:17865/"], ["edit", "剪辑室", "http://127.0.0.1:8867/"], ["yx", "映序", "http://127.0.0.1:8765/library/director"], ["jx", "镜寻", "http://127.0.0.1:17864/"], ["tw", "图文", "http://127.0.0.1:17638/"], ["brand", "品牌洞察", "http://127.0.0.1:8794/"], ["pro", "雷达", "http://127.0.0.1:8793/"], ["red", "雷达 · 免费版", "http://127.0.0.1:8795/"], ["cutskills", "Skills", "http://127.0.0.1:17867/"]], "localHome": "http://127.0.0.1:17865/"}
  const doc=document,root=doc.documentElement
  const app=config?.id||root.dataset.llApp||({'8765':'yx','17865':'hub','17638':'tw','17864':'jx','8794':'brand','8793':'pro','8795':'red'})[location.port]||'hub'
  if(root.hasAttribute('data-ll-installed'))return
  root.setAttribute('data-ll-installed','3')
  root.dataset.llApp=app
  const local=location.hostname==='127.0.0.1'||location.hostname==='localhost'
  const shared=local&&location.protocol==='http:'
  const frame=window.top!==self && (app==='pro'||(app==='brand' && new URLSearchParams(location.search).get('embedded')==='1'))
  if(frame)root.setAttribute('data-ll-frame','')
  const settingsKey='llStudioAppearance', modes=['light','dark','auto']
  const media=matchMedia('(prefers-color-scheme: light)')
  function preference(){
    try {
      if(shared){
        const value=doc.cookie.split('; ').find(p=>p.startsWith(settingsKey+'='))?.split('=')[1]
        if(modes.includes(value))return value
      }
      const stored=localStorage.getItem(settingsKey)
      if(modes.includes(stored))return stored
    }catch{}
    return 'light'
  }
  let mode,controls=[]
  function paint(value){
    mode=modes.includes(value)?value:'light'
    const theme=mode==='auto'?media.matches?'light':'dark':mode
    if(root.dataset.llTheme!==theme)root.dataset.llTheme=theme
    root.dataset.llAppearance=mode
    const meta=doc.querySelector('meta[name="theme-color"]')
    if(meta)meta.content=theme==='dark'?'#0c0e10':'#faf9f7'
    for(const button of controls){
      const on=button.dataset.mode===mode
      button.setAttribute('aria-pressed',String(on))
      button.tabIndex=on?0:-1
    }
  }
  function setMode(value){
    try{localStorage.setItem(settingsKey,value)}catch{}
    if(shared)try{doc.cookie=settingsKey+'='+value+'; Path=/; Max-Age=31536000; SameSite=Strict'}catch{}
    paint(value)
    notify()
  }
  function notify(){
    const ev=new CustomEvent('llstudio:theme',{detail:{mode,theme:root.dataset.llTheme}})
    doc.dispatchEvent(ev)
  }
  paint(preference())
  function sync(){const value=preference();if(value!==mode){paint(value);notify()}}
  window.addEventListener('storage',e=>{if(e.key===settingsKey||!e.key)sync()})
  window.addEventListener('pageshow',sync)
  window.addEventListener('focus',sync)
  doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')sync()})
  media.addEventListener('change',()=>{if(mode==='auto'){paint(mode);notify()}})
  if(frame)return
  const mark='<svg class="mark" aria-hidden="true" viewBox="0 0 48 40"><path fill="currentColor" d="M11 4H22L11 36H0ZM26 4H37L26 36H15ZM38 12L48 21L30 34Z"/></svg>'
  const icon=d=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`
  function mount(){
    if(doc.querySelector('ll-studio-bar'))return
    const links=(local&&config?.localLinks)||config?.links||[]
    const tag=doc.createElement('ll-studio-bar')
    const ui=tag.attachShadow({mode:'open'})
    const style=`
      :host{font-family:var(--ll-font);font-size:14px;color:var(--ll-ink);text-align:left;letter-spacing:normal;line-height:1.25;font-weight:400}
      *{box-sizing:border-box}
      a,button{appearance:none;font:inherit;background:none;color:inherit;border:none;cursor:pointer;text-decoration:none;text-align:left;padding:0;margin:0;transition:color var(--ll-ease),background-color var(--ll-ease)}
      :is(a,button):focus-visible{outline:2px solid var(--ll-focus);outline-offset:2px}
      .row,.identity,.product,.switch,.brand,.theme,.jump{display:flex;align-items:center}
      .row{justify-content:space-between;border-bottom:1px solid var(--ll-border);background:var(--ll-surface);height:100%;padding:0 clamp(16px,1.75vw,32px);gap:10px;min-width:0}
      .identity{gap:16px;min-width:0}
      .brand{gap:7px;white-space:nowrap;font-weight:680;font-size:18px;letter-spacing:-.55px;flex:none;min-height:36px}
      .mark{width:31px;height:26px;display:block;flex:none;color:var(--ll-mark)}
      .brand:hover,.product:hover{color:var(--ll-brand)}
      .product{gap:7px;min-width:0;font-weight:610;font-size:14px;border-radius:9px;min-height:34px;padding:0 10px;margin-left:-7px}
      .identity:has(.product):before{content:"";width:1px;height:18px;flex:none;background:var(--ll-border);order:1}
      .product{order:2}.product:hover,.product[aria-expanded=true]{background:var(--ll-soft);color:var(--ll-brand)}.product[aria-expanded=true] .icon{transform:rotate(180deg)}
      .product span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .product .icon{width:16px;color:var(--ll-muted)}
      .icon{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
      .switch{border:1px solid var(--ll-border);border-radius:999px;background:var(--ll-canvas);padding:3px;gap:2px;flex:none}
      .theme{gap:5px;min-height:28px;min-width:32px;justify-content:center;padding:0 12px;font-size:13px;font-weight:530;border-radius:999px;color:var(--ll-muted)}
      .theme:hover{background:var(--ll-raised);color:var(--ll-ink)}
      .theme[aria-pressed=true]{color:var(--ll-action-ink);background:var(--ll-action);font-weight:650}
      .picker{position:absolute;left:clamp(12px,1.75vw,32px);top:calc(100% + 6px);background:var(--ll-surface);border:1px solid var(--ll-border);border-radius:15px;box-shadow:var(--ll-shadow);padding:8px;min-width:266px;max-width:calc(100vw - 24px);max-height:calc(100dvh - 72px);overflow:auto}
      .jump{min-height:41px;padding:10px 12px;border-radius:8px;gap:16px;justify-content:space-between;font-weight:520}
      .jump:hover,.jump:focus-visible{background:var(--ll-raised)}
      .jump[aria-current=page]{background:var(--ll-soft);color:var(--ll-brand)}
      .jump .icon{color:var(--ll-muted);width:15px}
      .picker small{display:block;color:var(--ll-muted);font-size:12px;padding:7px 12px}
      @media(max-width:740px){.row{padding:0 12px}.theme{padding:0 8px;min-width:35px;height:32px}.theme span{display:none}.brand{font-size:16px}.identity{gap:10px}.product{gap:3px;font-size:13px}.mark{width:26px;height:24px}}
      @media(max-width:495px){.identity .brand span{display:none}.product .icon{width:14px}.identity{gap:9px}.theme{padding:0 7px;min-width:32px}.switch{gap:1px}.picker{left:10px}}
      @media(pointer:coarse){.theme{min-height:35px}.product,.jump,.brand{min-height:42px}}
    `
    try{
      const sheet=new CSSStyleSheet()
      sheet.replaceSync(style)
      ui.adoptedStyleSheets=[sheet]
    }catch{
      const s=doc.createElement('style');s.textContent=style;ui.append(s)
    }
    const settings=[
      ['浅色','M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M16.5 12A4.5 4.5 0 1 1 7.5 12a4.5 4.5 0 0 1 9 0'],
      ['深色','M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z'],
      ['跟随系统','M4 4h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 17H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4M12 17v4m-5 0h10']]
    const hasMenu=true
    const home=(local&&config?.localHome)||config?.home
    const logo=`${mark}<span>刘量 Studio</span>`
    const brand=home?`<a href="${home}" class="brand" ${app==="capture"?'target="_blank" rel="noopener noreferrer"':""} aria-label="刘量 Studio 首页" referrerpolicy="no-referrer">${logo}</a>`:`<span class="brand" aria-label="刘量 Studio">${logo}</span>`
    const name=config?.name||app
    const el=doc.createElement('div')
    el.className='row'
    el.innerHTML=`<div class="identity">${brand}${hasMenu?`<button type="button" class="product" aria-controls="ll-picker" aria-expanded="false" aria-label="${name}，切换工作台"><span>${name}</span>${icon('M6 9l6 6 6-6')}</button>`:`<div class="product"><span>${name}</span></div>`}</div>
    <div class="switch" role="group" aria-label="界面主题">${settings.map(([caption,d],i)=>`<button type="button" class="theme" data-mode="${modes[i]}" title="${caption}" aria-label="${caption}">${icon(d)}<span>${caption}</span></button>`).join('')}</div>`
    ui.append(el)
    controls=Array.from(ui.querySelectorAll('.theme'))
    controls.forEach((b,i)=>{
      b.onclick=()=>setMode(b.dataset.mode)
      b.onkeydown=e=>{
        const next=({ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2})[e.key]
        if(next==null)return
        e.preventDefault();controls[next].focus();setMode(modes[next])
      }
    })
    const picker=doc.createElement('div')
    picker.className='picker';picker.id='ll-picker';picker.hidden=true
    const opener=ui.querySelector('button.product')
    if(opener){
      picker.innerHTML=(links.length?'<small>切换工作台</small>':'')+links.map(([id,title,href])=>`<a href="${href}" referrerpolicy="no-referrer" class="jump" ${id===app?'aria-current="page"':''}>${title}${icon(id===app?'M5 13l4 4L19 7':'M5 12h14m-5-5 5 5-5 5')}</a>`).join('')
      picker.innerHTML+='<small>刘量 Studio</small>'+[['tools','产品与演示'],['skills','AI 技能库'],['open','开源社区'],['custom','定制服务']].map(([id,title])=>`<a class="jump" href="https://llmseeding.cn/studio/${id}/" target="_blank" rel="noopener noreferrer">${title}${icon('M5 19 19 5M6 5h13v13')}</a>`).join('')
      ui.append(picker)
      const items=Array.from(picker.querySelectorAll('a'))
      function expand(open,focus=false){
        opener.setAttribute('aria-expanded',String(open));tag.toggleAttribute('open',open)
        picker.hidden=!open
        if(focus)(open?items[0]:opener).focus()
      }
      opener.onclick=()=>expand(picker.hidden,true)
      opener.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();expand(true,true)}}
      picker.onkeydown=e=>{
        const i=items.indexOf(ui.activeElement)
        const ix=({ArrowUp:(i+items.length-1)%items.length,ArrowDown:(i+1)%items.length,Home:0,End:items.length-1})[e.key]
        if(ix!=null){e.preventDefault();items[ix].focus()}
      }
      picker.onclick=()=>expand(false)
      doc.addEventListener('pointerdown',e=>{if(!picker.hidden&&!e.composedPath().includes(tag))expand(false)},true)
      // Close only after the destination has focus. A blur precedes the next link's click.
      doc.addEventListener('focusin',e=>{if(!picker.hidden&&!e.composedPath().includes(tag))expand(false)},true)
      ui.addEventListener('focusin',e=>{if(!picker.hidden&&e.target!==opener&&!picker.contains(e.target))expand(false)})
    }
    ui.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!picker.hidden){e.preventDefault();picker.hidden=true;tag.removeAttribute('open');opener.setAttribute('aria-expanded','false');opener.focus()}})
    ui.addEventListener('click',e=>e.stopPropagation())
    paint(mode)
    doc.body.prepend(tag)
  }
  if(doc.readyState==='loading'){
    if(doc.body&&doc.currentScript?.defer)mount()
    else doc.addEventListener('DOMContentLoaded',mount,{once:true})
  }else mount()
})();

/* LL_STUDIO_V2_END */

/*LLSWITCH3*/
;(()=>{
 if(window.top!==window||window.__llLocalNav)return
 const {products,snapshot,stamp}={"products": [{"id": "jx", "port": 17864, "name": "刘量 · AI 视频素材管理工作台", "url": "http://127.0.0.1:17864/"}, {"id": "yx", "port": 8765, "name": "刘量 · AI 导演与特效工作台", "url": "http://127.0.0.1:8765/library/director"}, {"id": "edit", "port": 8867, "name": "刘量 · AI 视频剪辑工作台", "url": "http://127.0.0.1:8867/"}, {"id": "tw", "port": 17638, "name": "刘量 · AI 图文运营工作台", "url": "http://127.0.0.1:17638/"}, {"id": "cutskills", "port": 17867, "name": "刘量 · AI 视频创作技能库", "url": "http://127.0.0.1:17867/"}, {"id": "red", "port": 8795, "name": "刘量 · AI 市场调研工作台（免费版）", "url": "http://127.0.0.1:8795/"}, {"id": "pro", "port": 8793, "name": "刘量 · AI 获客雷达工作台（专业版）", "url": "http://127.0.0.1:8793/"}, {"id": "brand", "port": 8794, "name": "刘量 · AI 品牌洞察工作台", "url": "http://127.0.0.1:8794/"}], "snapshot": {"yx": "busy", "tw": "online", "jx": "online", "brand": "online", "pro": "online", "red": "online", "edit": "online", "cutskills": "online"}, "stamp": "12-23 23:35"}
 const current=products.find(p=>p.port===Number(location.port))
 if(!current)return
 window.__llLocalNav=true
 const home='http://127.0.0.1:17865/'
 function mount(){
  const native=document.querySelector('ll-studio-bar')?.shadowRoot
  const edit=document.querySelector('.nav .brand')
  const target=native?.querySelector('.identity')||edit
  if(target?.querySelector('ll-workbench-switch'))return
  if(!target&&document.querySelector('ll-workbench-switch'))return
  const host=document.createElement('ll-workbench-switch')
  if(target){
   if(edit===target){edit.replaceWith(host);host.setAttribute('compact','')}
   else target.replaceChildren(host)
  }else{host.setAttribute('standalone','');document.body.prepend(host)}
  const ui=host.attachShadow({mode:'open'})
  const sheet=new CSSStyleSheet()
  sheet.replaceSync(`
   :host{display:block;min-width:0;max-width:100%;font:14px/1.4 system-ui,sans-serif;color:var(--ll-ink,#24232a);--bg:var(--ll-surface,#fff);--accent:#bd390f}
   :host([standalone]){position:sticky;top:0;z-index:500;background:var(--bg);padding:7px 16px}
   :host([compact]){max-width:min(40vw,390px)}
   *{box-sizing:border-box}a,button{font:inherit;text-align:left;color:inherit;text-decoration:none;border:0;background:none;cursor:pointer}
   .bar,button,a{display:flex;align-items:center;gap:9px}.bar>a{white-space:nowrap;font-weight:750}
   button{padding:4px 6px;min-width:0;font-weight:650;line-height:1.25;border-radius:6px}
   button span{overflow-wrap:anywhere}button b{font-size:15px}
   section{position:fixed;inset:auto;left:12px;top:var(--top,60px);width:min(550px,calc(100vw - 24px));max-height:calc(100dvh - var(--top,60px) - 12px);overflow:auto;overscroll-behavior:contain;margin:0;padding:9px;background:var(--bg);color:inherit;border:1px solid #8b879447;border-radius:14px;box-shadow:0 12px 42px #24203024;z-index:2147483646}
   section a{padding:11px 12px;justify-content:space-between;border-radius:8px;line-height:1.5}
   section small{white-space:nowrap;font-size:12px;opacity:.8}a:hover,button:hover,[aria-current]{background:#e55a2015;color:var(--accent)}
   a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
   footer{font-size:12px;padding:9px 12px;opacity:.75}
   @media(max-width:760px){.bar>a{display:none}.bar{gap:0}button{font-size:12px;padding:2px;gap:4px}:host([compact]){max-width:64vw}}
  `)
  ui.adoptedStyleSheets=[sheet]
  const dark=()=>{const isDark=document.documentElement.dataset.llTheme==='dark'||document.documentElement.dataset.theme==='dark';host.style.setProperty('--accent',isDark?'#ffad87':'#b6370d');host.style.setProperty('--bg',isDark?'#25252b':'#fff');host.style.color=isDark?'#f9f8f7':'#24232a'}
  dark();new MutationObserver(dark).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-ll-theme']})
  ui.innerHTML='<div class="bar"><a href="'+home+'">刘量 Studio</a><button type="button" aria-expanded="false" aria-controls="destinations"><span></span><b aria-hidden="true">⌄</b></button></div><section id="destinations" aria-label="切换工作台" popover="auto"><a href="'+home+'">首页 · 刘量 Studio</a></section>'
  const btn=ui.querySelector('button'),list=ui.querySelector('section')
  btn.querySelector('span').textContent=current.name
  btn.setAttribute('aria-label',current.name+'，切换工作台')
  btn.title='切换工作台'
  const states={}
  for(const p of products){
   const a=document.createElement('a');a.href=p.url;a.textContent=p.name
   if(p.id===current.id)a.setAttribute('aria-current','page')
   const lab=document.createElement('small');states[p.id]=lab;a.append(lab);list.append(a)
  }
  const note=document.createElement('footer');list.append(note)
  const show=(values,when)=>{
   for(const p of products)states[p.id].textContent=(p.id===current.id?'当前 · ':'')+({online:'运行中',offline:'未启动',busy:'检查中',missing:'未安装'})[values[p.id]]
   note.textContent=when
  }
  const nativePopover=!!list.showPopover
  if(!nativePopover)list.hidden=true
  const close=()=>{if(nativePopover)list.hidePopover();else list.hidden=true;btn.setAttribute('aria-expanded','false')}
  const place=()=>list.style.setProperty('--top',Math.max(8,Math.min(innerHeight*.5,btn.getBoundingClientRect().bottom+8))+'px')
  list.ontoggle=e=>btn.setAttribute('aria-expanded',String(e.newState==='open'))
  btn.onclick=async()=>{
   if(btn.getAttribute('aria-expanded')==='true')return close()
   place();btn.setAttribute('aria-expanded','true')
   if(nativePopover)list.showPopover();else list.hidden=false
   show(snapshot,'最近核对时间 '+stamp)
   try{const r=await fetch('/__ll_workbench_status',{cache:'no-store'});if(r.ok){const data=await r.json();if(data.states)show(data.states,'本机服务状态 · '+new Date().toLocaleTimeString())}}catch{}
  }
  ui.onkeydown=e=>{
   if(e.key==='Escape'){close();btn.focus()}
   if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();if(btn.getAttribute('aria-expanded')!=='true')btn.click()
    const links=[...list.querySelectorAll('a')],i=links.indexOf(ui.activeElement)
    links[(i+(e.key==='ArrowDown'?1:i<0?0:-1)+links.length)%links.length].focus()
   }
  }
  addEventListener('resize',place)
  if(!nativePopover)document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(host))close()})
 }
 function init(){
  document.title=current.name
  mount()
  if(current.id==='edit'){
   const root=document.querySelector('#ll-stage')
   if(root)new MutationObserver(()=>{if(root.querySelector('.nav .brand'))mount()}).observe(root,{childList:true,subtree:true})
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0));else setTimeout(init,0)
})()

/*ENDLLSWITCH3*/
