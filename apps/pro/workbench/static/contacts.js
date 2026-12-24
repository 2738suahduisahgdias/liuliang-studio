'use strict';
const contactOwner=c=>c.user_id?'user:'+c.user_id:'comment:'+c.id;
const contactPurposes=['首次回应','了解需求','回答问题','后续跟进','结束沟通'];
const contactTemplates={
  '首次回应':'看到你的留言了，方便具体说说你现在遇到的情况吗？',
  '了解需求':'你目前更想优先解决哪一个问题？之前试过哪些办法，效果怎么样？',
  '回答问题':'想先核实一下你提到的问题：具体卡在哪一步？方便补充一些情况吗？',
  '后续跟进':'想跟进一下你之前提到的情况，现在还有哪些问题需要解决？如果暂时不需要，也可以告诉我。',
  '结束沟通':'好的，了解了，谢谢你说明情况。祝你顺利。'
};
purposes['lead:comment']={...contactTemplates};purposes['lead:dm']={...contactTemplates};
const contactLatest=c=>state.contact_followups?.[contactOwner(c)];
function contactListSummary(c){const f=contactLatest(c);return f?`<small class="contact-list-summary">沟通：${esc(f.status)}${f.due?'<br>下次：'+esc(f.due.replace('T',' ')):''}</small>`:'';}
let contactFilter='全部';
const beforeContactRows=leadRows;
leadRows=function(){return beforeContactRows().filter(c=>{
  const f=contactLatest(c); if(contactFilter==='全部')return true;
  if(contactFilter==='到期跟进')return f?.due&&new Date(f.due)<=new Date()&&!['已结束','停止联系'].includes(f.status);
  return (f?.status||'待跟进')===contactFilter;
});};
function contactTimeline(c){
  const owned=(state.contact_records||[]).filter(x=>x.owner===contactOwner(c));
  const related=state.comments.filter(x=>x.id===c.id||(c.user_id&&x.user_id===c.user_id));
  const recorded=new Set(owned.filter(x=>x.type==='draft').map(x=>x.channel+'|'+x.at+'|'+x.body));
  const legacy=[...related.flatMap(x=>channelEvents(x,'reply')),...channelEvents(c,'dm')]
    .filter(x=>!recorded.has((x.kind==='dm'?'dm':'comment')+'|'+x.at+'|'+x.body))
    .map(x=>({...x,type:'legacy',channel:x.kind==='dm'?'dm':'comment',comment_id:x.commentId}));
  return [...owned,...legacy].sort((a,b)=>String(b.occurred_at||b.at).localeCompare(String(a.occurred_at||a.at)));
}
function contactSection(c){
  const f=contactLatest(c)||{}; const timeline=contactTimeline(c);
  return `<section class="contact-section stack" aria-label="客户持续跟进"><h3>客户沟通与跟进</h3>
    <p class="tiny">${c.user_id?'按稳定用户 ID 汇总，跨评论保留记录。':'没有稳定用户 ID，仅记录当前评论，避免合并错人。'} 回应由你手动记录。</p>
    <form id="contact-followup-form" class="stack" data-comment="${esc(c.id)}">
      <div class="contact-fields"><label>沟通状态<select name="status">${opts(['待跟进','等对方回应','待我回复','已结束','停止联系'],f.status||'待跟进')}</select></label>
      <label>下次跟进时间<input name="due" type="datetime-local" value="${esc(f.due||'')}"></label></div>
      <label>下次做什么<input name="next_step" maxlength="500" value="${esc(f.next_step||'')}" placeholder="例如：核实门店目前的获客方式"></label>
      <div><button class="primary" type="submit">保存跟进安排</button></div><p role="status"></p></form>
    <details class="contact-response"><summary>记录对方回应</summary><form id="contact-response-form" class="stack" data-comment="${esc(c.id)}">
      <div class="contact-fields"><label>回应渠道<select name="channel"><option value="comment">评论</option><option value="dm">私信</option></select></label>
      <label>实际回应时间<input name="occurred_at" type="datetime-local" required></label></div>
      <label>对方说了什么<textarea name="body" rows="3" maxlength="3000" required></textarea></label>
      <div><button type="submit">保存回应记录</button></div><p role="status"></p></form></details>
    <div class="split"><h3>沟通时间线</h3><span class="tiny">${timeline.length} 条 · 最近在前</span></div>
    <div class="contact-timeline">${timeline.map(x=>{
      const label=x.type==='incoming'?'对方回应 · 手动记录':x.type==='followup'?'跟进安排':x.type==='draft'?'我方文案 · 已保存，未发送':x.label;
      const origin=comment(x.comment_id);return `<article class="lead-history-item"><strong>${esc(label)}${x.channel?' · '+(x.channel==='dm'?'私信':'评论'):''}</strong><small>${esc(readableTime(x.occurred_at||x.at))}${x.purpose?' · '+esc(x.purpose):''}</small>
      ${x.type==='followup'?`<p>${esc(x.status)} · ${esc(x.next_step||'未安排后续事项')}</p><p class="tiny">下次跟进：${esc(x.due||'未设置')}</p>`:`<p class="lead-full-text">${esc(x.body||x.detail||'记录无正文')}</p>`}
      ${origin?originalLink(origin):''}${x.jobId?button('查看执行记录','view-job',x.jobId):''}</article>`;
    }).join('')||'<p class="tiny">还没有沟通记录，可先拟稿或记录对方回应。</p>'}</div></section>`;
}
const beforeContactDetail=leadDetail;
leadDetail=function(c){return beforeContactDetail(c).replace(/<details><summary>该用户的沟通记录[\s\S]*?<\/details>/,'').replace('</article>',contactSection(c)+'</article>');};
const beforeContactLeads=leads;
leads=function(){return beforeContactLeads().replace('<span id="lead-contact-slot"></span>',`<label>沟通跟进<select id="contact-filter">${opts(['全部','到期跟进','待跟进','等对方回应','待我回复','已结束','停止联系'],contactFilter)}</select></label>`);};
window.addEventListener('click',e=>{if(e.target.closest('[data-action=clear-leads]'))contactFilter='全部';},true);
document.addEventListener('change',e=>{if(e.target.id==='contact-filter'){contactFilter=e.target.value;leadPage=1;leadDetailId='';$('#lead-table').innerHTML=leadTable();}});
async function refreshContact(){state=await(await fetch('/api/state')).json();leadProgressIndex=buildLeadProgress();if(tab==='leads')$('#lead-table').innerHTML=leadTable();}
document.addEventListener('submit',async e=>{
  const form=e.target;if(!['contact-followup-form','contact-response-form'].includes(form.id))return;
  e.preventDefault();const b=form.querySelector('button[type=submit]'),message=form.querySelector('[role=status]');b.disabled=true;
  try{const payload=Object.fromEntries(new FormData(form));payload.comment_id=form.dataset.comment;
    await api(form.id==='contact-followup-form'?'contact-followup':'contact-response',payload);await refreshContact();notice('已保存到本地沟通时间线。');
  }catch(err){message.textContent=err.message;b.disabled=false;}
});
// Draft editing is shared by the customer and saved-draft entry points.
if(state)render();
