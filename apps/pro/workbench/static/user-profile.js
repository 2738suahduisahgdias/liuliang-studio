'use strict';
title.userProfile='用户档案';subtitles.userProfile='来源证据、历史记录与持续维护 · 仅使用本地数据';
let userProfileId='',userProfileTab='维护与沟通',userProfileReturn=null;
const userFormCache=new Map();
function cacheUserForm(form){userFormCache.set((form.dataset.userId||userProfileId)+':'+form.dataset.userForm,Object.fromEntries(new FormData(form)));}
function openUserProfile(id){
 if(!state.authors?.some(a=>a.id===id)){notice('没有这位用户的稳定ID本地档案。');return;}
 if(tab!=='userProfile')userProfileReturn={tab,scroll:window.scrollY,focus:document.activeElement?.dataset?{...document.activeElement.dataset}:null};
 userProfileId=id;userProfileTab='维护与沟通';tab='userProfile';render();$('#user-profile-title')?.focus();
}
function userComments(id){return state.comments.filter(c=>c.user_id===id);}
function userSources(a){
 const ids=new Set([...(state.notes.filter(n=>n.author_id===a.id).map(n=>'note:'+n.id)),...userComments(a.id).map(c=>'comment:'+c.id)]);
 return [...ids].flatMap(id=>(state.entity_sources?.[id]||[]).map(x=>({...x,entity:id})));
}
function sourceTitle(id){return note(id)?.title||'作品未记录';}
function userTimeline(a){
 const c=userComments(a.id)[0];return c?contactTimeline(c):(state.contact_records||[]).filter(r=>r.owner==='user:'+a.id).sort((a,b)=>String(b.occurred_at||b.at).localeCompare(String(a.occurred_at||a.at)));
}
function userMaintenance(a){
 const latest=state.workspace_drafts?.[draftKey({id:'',user_id:a.id},'dm')];
 const m=state.user_maintenance?.[a.id]||{},f=state.contact_followups?.['user:'+a.id]||{},cs=userComments(a.id);
 const originSelect=`<label>来源评论（公开回复必须选择）<select name="comment_id"><option value="">未关联评论</option>${cs.map(c=>`<option value="${esc(c.id)}">${esc(c.text?.slice(0,50)||'图片评论')}</option>`).join('')}</select></label>`;
 return `<div class="user-maintenance-grid"><section class="panel stack"><h3>维护用户</h3><form data-user-id="${esc(a.id)}" data-user-form="user-maintain" class="stack"><label>客户阶段<select name="stage">${opts(['未加入跟进','待核实','有需求','跟进中','已转化','不适合','停止联系'],m.stage||'未加入跟进')}</select></label><label>标签（英文逗号分隔）<input name="tags" value="${esc((m.tags||[]).join(','))}" maxlength="464"></label><label>内部备注<textarea name="note" rows="3" maxlength="3000">${esc(m.note||'')}</textarea></label><button class="primary" type="submit">保存用户资料</button><p role="status"></p></form>
 <h3>下次跟进</h3><form data-user-id="${esc(a.id)}" data-user-form="user-followup" class="stack"><label>沟通状态<select name="status">${opts(['待跟进','等对方回应','待我回复','已结束','停止联系'],f.status||'待跟进')}</select></label><label>下次跟进时间<input type="datetime-local" name="due" value="${esc(f.due||'')}"></label><label>下次做什么<input name="next_step" maxlength="500" value="${esc(f.next_step||'')}"></label><button type="submit">保存跟进安排</button><p role="status"></p></form></section>
 <section class="panel stack"><h3>拟稿与记录回应</h3><p class="tiny">没有评论的发帖人也可维护、拟私信和安排跟进。这里仅编辑、保存、复制，不发送。</p>
 <form data-user-id="${esc(a.id)}" data-user-form="user-draft" class="stack"><label>文案渠道<select name="channel"><option value="dm">私信</option><option value="comment">评论回复</option></select></label>${originSelect}<label>本次目的<select name="purpose">${opts(contactPurposes,latest?.purpose||'了解需求')}</select></label><label>本次补充信息<textarea name="context" rows="2" maxlength="2000">${esc(latest?.context||'')}</textarea></label><label>文案<textarea name="body" rows="4" maxlength="500">${esc(state.workspace_drafts?.[draftKey({id:'',user_id:a.id},'dm')]?.body||'')}</textarea></label><div class="row"><button type="button" data-action="user-ai">按目的 AI 拟稿</button><button type="button" data-action="user-template">使用通用模板</button><button type="submit" class="primary">保存文案</button><button type="button" data-action="user-copy">复制文案</button></div><p role="status"></p></form>
 <details><summary>记录对方回应</summary><form data-user-id="${esc(a.id)}" data-user-form="user-response" class="stack"><label>回应渠道<select name="channel"><option value="dm">私信</option><option value="comment">评论</option></select></label>${originSelect}<label>实际回应时间<input type="datetime-local" name="occurred_at" required></label><label>回应内容<textarea name="body" rows="3" required maxlength="3000"></textarea></label><button type="submit">保存回应记录</button><p role="status"></p></form></details></section></div>
 <section class="panel stack"><h3>沟通时间线</h3>${userTimeline(a).map(r=>`<article class="lead-history-item"><strong>${esc(r.type==='note'?'用户维护':r.type==='incoming'?'对方回应 · 手动记录':r.type==='followup'?'跟进安排':r.type==='draft'?'文案已保存，未发送':r.label||'沟通记录')}${r.channel?' · '+esc(r.channel==='dm'?'私信':'评论'):''}</strong><small>${esc(readableTime(r.occurred_at||r.at||'时间未知'))}</small><p class="lead-full-text">${esc(r.body||r.next_step||r.detail||'')}</p>${r.stage?`<p>客户阶段：${esc(r.stage)}</p>`:''}${r.due?`<p>下次：${esc(r.due)}</p>`:''}${r.comment_id?originalLink(comment(r.comment_id)||{}):''}</article>`).join('')||'<p class="tiny">还没有沟通记录。</p>'}</section>`;
}
function userProfilePage(){
 const a=state.authors.find(a=>a.id===userProfileId);if(!a)return '<p>用户档案不存在。</p>';
 const cs=userComments(a.id),posts=state.notes.filter(n=>n.author_id===a.id),joined=state.notes.filter(n=>cs.some(c=>c.note_id===n.id)),ip=authorIpLocations().get(a.id)||{},sources=userSources(a);
 const tabs=['维护与沟通','自己发布的作品','发表过的评论','参与评论的作品','来源轨迹','属地历史'];
 let body='';
 if(userProfileTab==='维护与沟通')body=userMaintenance(a);
 if(['自己发布的作品','参与评论的作品'].includes(userProfileTab)){const rows=userProfileTab==='自己发布的作品'?posts:joined;body=`<section class="panel stack"><h3>${userProfileTab}（${rows.length}）</h3>${rows.map(n=>`<article class="lead-history-item"><strong>${esc(n.title)}</strong><p class="tiny">作者：${esc(n.author||'未知')} · 平台发布时间：${esc(readableTime(n.published_time_raw||n.published_at||'未读取'))} · 本地观察：${esc(readableTime(n.last_observed_at||n.collected_at||n.search_at||'历史时间未知'))}</p><p class="lead-full-text">${esc(n.text||'正文未读取')}</p><a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">打开原帖</a>${button('查看来源任务','user-source', 'note:'+n.id)}</article>`).join('')||'<p>本系统尚未收录该类作品。</p>'}</section>`;}
 if(userProfileTab==='发表过的评论')body=`<section class="panel stack"><h3>发表过的评论（${cs.length}）</h3>${cs.map(c=>{const parent=state.comments.find(p=>p.note_id===c.note_id&&p.source_id===c.parent_source_id);return `<article class="lead-history-item"><p class="lead-full-text">${esc(c.text||'图片评论')}</p>${c.analysis_needs_review?'<p class="tiny">原评论已更新，原判断待复核。</p>':''}<p class="tiny">${esc(sourceTitle(c.note_id))} · 原帖作者：${esc(note(c.note_id)?.author||'未知')}<br>评论时间：${esc(c.comment_time_raw||c.displayed_time||'未读取')} · 观察时间：${esc(readableTime(c.last_observed_at||c.collected_at||'历史时间未知'))}</p>${c.kind==='回复'?`<p>父评论：${esc(parent?.text||c.parent_relation_status||'父评论关系缺失')}</p>`:''}${commentImages(c,true)}<div class="row">${originalLink(c)}${button('查看来源任务','user-source','comment:'+c.id)}${button('回复这条评论','user-comment',c.id)}</div></article>`;}).join('')||'<p>没有已收录评论；不影响维护这位用户。</p>'}</section>`;
 if(userProfileTab==='来源轨迹')body=`<section class="panel stack"><h3>来源轨迹</h3><p class="tiny">任务时间不等于观察时间；历史来源未记录的字段保持未知。</p>${sources.filter(x=>!userSourceFocus||x.entity===userSourceFocus).map(x=>`<article class="lead-history-item"><strong>${esc(sourceTitle(x.note_id))}</strong><p>${esc(x.kind)} · 任务 ${esc(x.job_id)} · 批次 ${esc(x.batch_id||'历史未分批')}</p><p>关键词：${esc(x.query||'未记录')} · 排序：${esc(x.sort||'未记录')} · 类型：${esc(x.note_type||'未记录')}</p><small>首次观察：${esc(readableTime(x.first_observed_at||'历史时间未知'))} · 最近观察：${esc(readableTime(x.last_observed_at||'历史时间未知'))}</small>${state.jobs.some(j=>j.id===x.job_id)?button('查看任务记录','view-job',x.job_id):''}${note(x.note_id)?.url?`<a href="${esc(note(x.note_id).url)}" target="_blank" rel="noopener noreferrer">打开原帖</a>`:''}</article>`).join('')||'<p>没有该范围的已记录来源。</p>'}${userSourceFocus?button('显示全部来源','user-all-sources'):''}</section>`;
 if(userProfileTab==='属地历史')body=`<section class="panel stack"><h3>属地历史</h3>${(ip.records||[]).map(x=>`<article><p>${esc(x.source)} · ${esc(x.region||x.status)} · ${esc(readableTime(x.at||'历史时间未知'))}</p></article>`).join('')||'<p>本地尚无属地记录。</p>'}</section>`;
 const m=state.user_maintenance?.[a.id];return `<div class="stack"><section class="panel stack"><div class="split"><div><h2 id="user-profile-title" tabindex="-1">${esc(a.name||a.id)}</h2><p class="tiny">${esc(a.id)} · ${esc((a.roles||[]).join(' / '))}</p></div><div class="row">${!m||m.stage==='未加入跟进'?button('加入跟进','user-join'):(button('按用户查看跟进','user-customer-list'))}${button('返回来源页面','user-back')}</div></div><p>历史昵称：${esc((a.aliases||[]).filter(n=>n!==a.name).join('、')||'无')} · 属地：${esc(ip.region||ip.status||'未采集')} · 客户阶段：${esc(m?.stage||'未加入跟进')}</p><p class="tiny">自己发布 ${posts.length} 篇 · 发表 ${cs.length} 条评论 · 参与 ${joined.length} 篇作品。仅为系统已收录记录，不是平台全部历史。</p></section><nav class="row" aria-label="用户档案分区">${tabs.map(t=>`<button data-action="user-tab" data-id="${t}" aria-pressed="${userProfileTab===t}">${t}</button>`).join('')}</nav>${body}</div>`;
}
let userSourceFocus='';
const beforeProfileLeadDetail=leadDetail;
leadDetail=function(c){const page=beforeProfileLeadDetail(c);return c.user_id?page.replace(button('返回列表','lead-back'),button('查看 / 维护用户','user-open',c.user_id)+button('返回列表','lead-back')):page;};
window.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]'),act=b?.dataset.action,id=b?.dataset.id;if(act==='authors-detail'){e.preventDefault();e.stopImmediatePropagation();openUserProfile(id);return;}
 if(act==='follow-up'){e.preventDefault();e.stopImmediatePropagation();customerUserMode=true;userCustomerBatch='';userCustomerFollow='待处理';userCustomerStage='';userCustomerQuery='';userCustomerPage=1;tab='leads';render();return;}
 if(act==='note-leads')customerUserMode=false;
 if(!act?.startsWith('user-'))return;e.preventDefault();e.stopImmediatePropagation();
 if(act==='user-open'){openUserProfile(id);return;}
 if(act==='user-join'){const form=document.querySelector('[data-user-form="user-maintain"]');const m=state.user_maintenance?.[userProfileId]||{};const p=form?Object.fromEntries(new FormData(form)):{note:m.note||'',tags:(m.tags||[]).join(',')};p.user_id=userProfileId;p.stage='待核实';b.disabled=true;try{await api('user-maintain',p);userFormCache.delete(userProfileId+':user-maintain');state=await(await fetch('/api/state')).json();render();notice('已加入用户跟进，不会发送。');}catch(err){notice(err.message);b.disabled=false;}return;}
 if(act==='user-customer-list'){userCustomerBatch=tab==='userProfile'?'':filter.collectionBatch||'';customerUserMode=true;userCustomerPage=1;tab='leads';render();return;}
 if(act==='user-comment-list'){customerUserMode=false;render();return;}
 if(act==='user-customer-filter'){userCustomerQuery=$('#user-customer-query').value.trim();userCustomerStage=$('#user-customer-stage').value;userCustomerFollow=$('#user-customer-follow').value;userCustomerBatch=$('#user-customer-batch').value;userCustomerPage=1;render();return;}
 if(act==='user-customer-page'){userCustomerPage+=Number(id);render();return;}
 if(act==='user-back'){tab=userProfileReturn?.tab||'authorsPage';render();requestAnimationFrame(()=>{const f=userProfileReturn?.focus;const b=[...document.querySelectorAll('[data-action]')].find(e=>f&&e.dataset.action===f.action&&e.dataset.id===f.id&&e.dataset.origin===f.origin);b?.focus({preventScroll:true});window.scrollTo(0,userProfileReturn?.scroll||0);});return;}
 if(act==='user-tab'){userProfileTab=id;userSourceFocus='';render();return;}
 if(act==='user-source'){userProfileTab='来源轨迹';userSourceFocus=id;render();return;}
 if(act==='user-all-sources'){userSourceFocus='';render();return;}
 if(act==='user-comment'){const c=comment(id);if(c)openWorkspaceDraft(c,'comment');return;}
 const form=b.closest('form');if(!form)return;const field=form.elements.body,msg=form.querySelector('[role=status]');
 try{
  if(act==='user-copy'){if(!field.value.trim())throw Error('先填写文案');await navigator.clipboard.writeText(field.value.trim());msg.textContent='已复制，不会发送。';return;}
  if(field.value.trim()&&!confirm('替换当前编辑文案？'))return;
  if(act==='user-template'){field.value=contactTemplates[form.elements.purpose.value];cacheUserForm(form);msg.textContent='已使用通用模板，尚未保存。';return;}
  if(act==='user-ai'){b.disabled=true;msg.textContent='正在拟稿…';const p=Object.fromEntries(new FormData(form));p.user_id=form.dataset.userId;const before=field.value;const result=await api('contact-generate',p);if(field.value!==before)throw Error('生成期间正文已修改，保留输入；需要时可重新生成');field.value=result.body;cacheUserForm(form);msg.textContent='AI初稿已生成，尚未保存。';}
 }catch(err){msg.textContent=err.message;}finally{b.disabled=false;}
},true);
document.addEventListener('submit',async e=>{
 const form=e.target;if(!form.dataset.userForm)return;e.preventDefault();const msg=form.querySelector('[role=status]'),b=form.querySelector('[type=submit]');b.disabled=true;
 try{const p=Object.fromEntries(new FormData(form)),snapshot=JSON.stringify(p);p.user_id=form.dataset.userId;await api(form.dataset.userForm,p);const changed=JSON.stringify(Object.fromEntries(new FormData(form)))!==snapshot;if(changed)cacheUserForm(form);else userFormCache.delete(p.user_id+':'+form.dataset.userForm);state=await(await fetch('/api/state')).json();if(tab==='userProfile'&&userProfileId===p.user_id)render();notice(changed?'提交时的资料已保存；后续输入仍未保存。':'用户资料已保存在本地；未发送。');}
 catch(err){msg.textContent=err.message;b.disabled=false;}
});
for(const name of ['input','change'])document.addEventListener(name,e=>{const form=e.target.closest('form[data-user-form]');if(form){cacheUserForm(form);form.querySelector('[role=status]').textContent='有未保存修改。';}});
const beforeUserProfileRender=render;
render=function(){beforeUserProfileRender();if(tab==='userProfile')for(const form of document.querySelectorAll('[data-user-form]')){form.dataset.baseline=EditorState.snapshot(form);const cached=userFormCache.get(userProfileId+':'+form.dataset.userForm);if(cached){for(const [k,v] of Object.entries(cached))if(form.elements[k])form.elements[k].value=v;form.querySelector('[role=status]').textContent='有未保存修改。';}}};
if(state)render();
let customerUserMode=false,userCustomerBatch='',userCustomerQuery='',userCustomerStage='',userCustomerFollow='',userCustomerPage=1;
const beforeUserCustomerLeads=leads;
function customerViewTabs(){
 return `<nav class="customer-view-tabs" aria-label="客户视图"><button data-action="user-comment-list" aria-pressed="${!customerUserMode}">评论线索</button><button data-action="user-customer-list" aria-pressed="${customerUserMode}">跟进中的客户</button></nav>`;
}
leads=function(){return customerViewTabs()+(customerUserMode?userCustomerList():beforeUserCustomerLeads());};
function userCustomerList(){
 leadProgressIndex=buildLeadProgress();
 const scopedComments=scopedRows(userCustomerBatch),group=collectionGroups().find(g=>g.id===userCustomerBatch);
 const scopedNotes=new Set((group?.jobs||[]).flatMap(j=>j.note_ids||[]));
 let rows=(state.authors||[]).filter(a=>{
  const m=state.user_maintenance?.[a.id],f=state.contact_followups?.['user:'+a.id];
  const legacy=userComments(a.id).some(c=>['已联系','待确认','待后续','不适合'].includes(c.stage)||['reply','dm'].some(k=>channelLabel(c,k)!=='未拟稿'));
  if(!(m&&m.stage!=='未加入跟进'||f||legacy||(state.contact_records||[]).some(r=>r.owner==='user:'+a.id)))return false;
  if(userCustomerBatch&&!scopedComments.some(c=>c.user_id===a.id)&&!state.notes.some(n=>scopedNotes.has(n.id)&&n.author_id===a.id))return false;
  const matches=[a.name,a.id,...(a.aliases||[]),m?.note,...(m?.tags||[])].join(' ').includes(userCustomerQuery);
  const active=new Set(XhsLocal.followupPeople(state).map(x=>x.id));
  const due=f?.due&&Date.parse(f.due)<=Date.now()&&!['停止联系','已结束'].includes(f.status)&&m?.stage!=='停止联系';
  return matches&&(!userCustomerStage||(m?.stage||'未加入跟进')===userCustomerStage)&&(!userCustomerFollow||(userCustomerFollow==='待处理'?active.has('user:'+a.id):userCustomerFollow==='到期跟进'?due:(f?.status||'待跟进')===userCustomerFollow));
 });
 const max=Math.max(1,Math.ceil(rows.length/50));userCustomerPage=Math.max(1,Math.min(max,userCustomerPage));
 return `<div class="stack"><div class="row"><p class="tiny">按稳定ID展示已维护或已有沟通记录的用户；不要求必须发表过评论。</p></div><section class="panel stack"><div class="tools"><label>搜索用户、备注或标签<input id="user-customer-query" value="${esc(userCustomerQuery)}"></label>${batchSelect('user-customer-batch',userCustomerBatch)}<label>客户阶段<select id="user-customer-stage"><option value="">不限</option>${opts(['未加入跟进','待核实','有需求','跟进中','已转化','不适合','停止联系'],userCustomerStage)}</select></label><label>沟通跟进<select id="user-customer-follow"><option value="">不限</option>${opts(['待处理','待跟进','等对方回应','待我回复','到期跟进','已结束','停止联系'],userCustomerFollow)}</select></label>${button('筛选用户','user-customer-filter')}</div><p>${rows.length} 位维护用户 · 第 ${userCustomerPage}/${max} 页</p></section><section class="panel"><div class="table-wrap"><table class="user-customer-table"><thead><tr><th>用户</th><th>客户阶段</th><th>下次跟进</th><th>本地来源</th><th>操作</th></tr></thead><tbody>${rows.slice((userCustomerPage-1)*50,userCustomerPage*50).map(a=>{const m=state.user_maintenance?.[a.id],f=state.contact_followups?.['user:'+a.id];return `<tr><td>${esc(a.name)}<small>${esc((m?.tags||[]).join(' · '))}</small></td><td>${esc(m?.stage||'未加入跟进')}</td><td>${esc(f?.due||'未安排')}<p class="tiny">${esc(f?.next_step||'')}</p></td><td>发布 ${state.notes.filter(n=>n.author_id===a.id).length} 篇 · 评论 ${userComments(a.id).length} 条</td><td>${button('查看 / 维护用户','user-open',a.id)}</td></tr>`;}).join('')||'<tr><td colspan="5">没有符合条件的维护用户，可从作者库加入跟进或调整筛选。</td></tr>'}</tbody></table></div><div class="row"><button data-action="user-customer-page" data-id="-1" ${userCustomerPage===1?'disabled':''}>上一页</button><span>第 ${userCustomerPage}/${max} 页</span><button data-action="user-customer-page" data-id="1" ${userCustomerPage===max?'disabled':''}>下一页</button></div></section></div>`;
}

window.addEventListener('beforeunload',e=>{if(userFormCache.size){e.preventDefault();e.returnValue='';}});

window.userProfileEditor={
 focus(){const form=this.dirtyForms()[0];if(!form)return;const baseline=JSON.parse(form.dataset.baseline||'[]');return [...form.querySelectorAll('input,textarea,select')].find(e=>baseline.some(([k,v])=>(e.name||e.id)===k&&e.value!==v))||form.querySelector('input,textarea,select');},
 dirtyForms(){return [...document.querySelectorAll('[data-user-form]')].filter(f=>f.dataset.baseline!==EditorState.snapshot(f));},
 async save(){const forms=this.dirtyForms();for(const form of forms){const snapshot=EditorState.snapshot(form),p=Object.fromEntries(new FormData(form));p.user_id=form.dataset.userId;await api(form.dataset.userForm,p);if(EditorState.snapshot(form)!==snapshot)return false;userFormCache.delete(p.user_id+':'+form.dataset.userForm);form.dataset.baseline=snapshot;}state=await(await fetch('/api/state')).json();return true;},
 discard(){for(const form of this.dirtyForms()){userFormCache.delete(form.dataset.userId+':'+form.dataset.userForm);for(const [key,value] of JSON.parse(form.dataset.baseline||'[]')){if(form.elements[key])form.elements[key].value=value;}}}
};
