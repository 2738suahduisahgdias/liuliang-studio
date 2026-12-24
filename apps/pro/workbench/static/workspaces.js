'use strict';
const workspaceMode='lead';
let libraryBatch='', libraryQuery='', libraryPageNumber=1;
const purposes={
  'lead:comment':{'回答并了解需求':'方便说说你目前最想解决的具体问题吗？我可以根据情况给你建议。'},
  'lead:dm':{'核实具体需求':'你好，我看到你在这篇笔记下的留言。方便聊聊你目前最想解决的需求，以及已经试过哪些办法吗？'}
};
const scopedRows=batch=>{
  if(!batch)return state.comments;
  const group=collectionGroups().find(g=>g.id===batch);
  const ids=new Set((group?.jobs||[]).flatMap(j=>j.comment_ids||[]));
  const jobs=new Set((group?.jobs||[]).map(j=>j.id));
  return state.comments.filter(c=>ids.has(c.id)||(c.collection_job_ids||[]).some(id=>jobs.has(id)));
};
function batchSelect(id,value){
  return `<label>采集范围<select id="${id}"><option value="">全部本地评论</option>${collectionGroups().map(g=>`<option value="${esc(g.id)}" ${g.id===value?'selected':''}>${esc(collectionBatchName(g))}</option>`).join('')}</select></label>`;
}
function originalLink(c){
  const work=note(c.note_id);
  return work?.url ? `<a href="${esc(work.url)}" target="_blank" rel="noopener noreferrer">打开原帖</a>` : '原帖链接缺失';
}
function libraryPage(){
  const rows=scopedRows(libraryBatch).filter(c=>[c.user,c.text,note(c.note_id)?.title,note(c.note_id)?.author].join(' ').toLowerCase().includes(libraryQuery.toLowerCase()));
  const max=Math.max(1,Math.ceil(rows.length/30));libraryPageNumber=Math.min(max,libraryPageNumber);
  const page=rows.slice((libraryPageNumber-1)*30,libraryPageNumber*30);
  return `<div class="stack"><section class="panel stack">${batchSelect('library-batch',libraryBatch)}
    <label>筛选评论、作者、原帖<input id="library-query" value="${esc(libraryQuery)}"></label>
    <div class="row">${button('搜索本地评论','workspace-library-search')}<strong>${rows.length} 条</strong></div></section>
    <section class="panel stack">${page.map(c=>`<article class="workspace-comment">
      <div class="split"><strong>${esc(c.user)}</strong><span class="tiny">${esc(c.displayed_time)}</span></div>
      <p>${esc(c.text||'图片评论')}</p>${commentImages(c)}
      <p class="tiny">来源：${esc(note(c.note_id)?.title||'未记录')} · 发帖人：${esc(note(c.note_id)?.author||'未记录')}</p>
      <div class="row">${originalLink(c)}${button('拟评论回复','workspace-comment',c.id)}${button('拟私信','workspace-dm',c.id)}</div>
    </article>`).join('')||'<p>没有匹配评论。</p>'}
    <div class="row">${libraryPageNumber>1?button('上一页','workspace-library-page','-1'):''}<span>第 ${libraryPageNumber} / ${max} 页</span>${libraryPageNumber<max?button('下一页','workspace-library-page','1'):''}</div></section></div>`;
}

function draftKey(c,channel){
  const quote=value=>encodeURIComponent(value).replace(/[!'()*]/g,x=>'%'+x.charCodeAt(0).toString(16).toUpperCase());
  return [workspaceMode,channel,channel==='dm'?(c.user_id||c.id):c.id].map(quote).join(':');
}
function openWorkspaceDraft(c,channel,saved){
 if(document.querySelector('#workspace-draft-dialog'))return;
 const mode=workspaceMode,previous=saved||state.workspace_drafts?.[draftKey(c,channel)],variants=purposes[mode+':'+channel];
 const dialog=document.createElement('dialog');dialog.id='workspace-draft-dialog';dialog.setAttribute('aria-labelledby','workspace-draft-title');
 dialog.innerHTML=`<form class="stack"><div class="split"><h3 id="workspace-draft-title">${channel==='dm'?'拟私信':'拟评论回复'}</h3><button type="button" data-edit="close">关闭</button></div>
 <p><strong>${esc(c.user)}</strong> · ${originalLink(c)}</p><p>${esc(c.text||'图片评论')}</p>
 <label>本次目的<select name="purpose">${opts(Object.keys(variants),previous?.purpose)}</select></label>
 <label>本次补充信息（可选）<textarea name="context" rows="2" maxlength="2000">${esc(previous?.context||'')}</textarea></label>
 <label>回复文案<textarea name="body" rows="5" maxlength="500">${esc(previous?.body||'')}</textarea></label>
 <p class="tiny">AI使用原评论、沟通历史和本次目的拟稿。保存、复制均不会发送。</p>
 <div class="row"><button type="button" data-edit="generate">按目的 AI 拟稿</button><button type="button" data-edit="template">使用通用模板</button><button type="button" class="primary" data-edit="save">保存文案</button><button type="button" data-edit="copy">复制文案</button></div>
 <div class="stack" data-candidate hidden><p>生成期间内容已修改，新稿已保留为候选，未覆盖编辑。</p><textarea aria-label="AI候选稿" readonly></textarea><button type="button" data-edit="adopt">采用候选稿</button></div><p role="status"></p></form>`;
 document.body.append(dialog);
 const form=dialog.querySelector('form'),field=form.elements.body,message=dialog.querySelector('[role=status]'),originFocus=document.activeElement;
 const snapshot=()=>JSON.stringify([form.elements.purpose.value,form.elements.context.value,field.value]);let baseline=snapshot();
 async function save(){const before=snapshot(),body=field.value.trim();if(!body)throw Error('请先填写文案');
  const result=await api('workspace-draft',{comment_id:c.id,mode,channel,purpose:form.elements.purpose.value,context:form.elements.context.value,body});
  (state.workspace_drafts??={})[result.key]=result.draft;baseline=before;
  message.textContent=snapshot()===baseline?'文案已保存。':'提交时的文案已保存，后续编辑尚未保存。';return snapshot()===baseline;
 }
 async function close(){if(snapshot()!==baseline&&!await EditorState.leave({save,focus:field}))return;dialog.close();}
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});form.addEventListener('submit',e=>e.preventDefault());
 dialog.addEventListener('close',()=>{dialog.remove();if(tab==='leads')$('#lead-table').innerHTML=leadTable();if(originFocus?.isConnected)originFocus.focus();},{once:true});
 dialog.addEventListener('click',async e=>{const b=e.target.closest('[data-edit]');if(!b)return;const action=b.dataset.edit;if(action==='close'){await close();return;}b.disabled=true;
  try{
   if(action==='save'){await save();return;}
   if(action==='copy'){if(!field.value.trim())throw Error('请先填写文案');await navigator.clipboard.writeText(field.value.trim());message.textContent='已复制文案，未发送。';return;}
   if(action==='template'){if(field.value.trim()&&!confirm('替换当前编辑内容？'))return;field.value=contactTemplates[form.elements.purpose.value]||'';message.textContent='已填入通用模板，尚未保存。';return;}
   if(action==='adopt'){if(field.value.trim()&&!confirm('使用候选稿替换当前正文？'))return;field.value=dialog.querySelector('[data-candidate] textarea').value;dialog.querySelector('[data-candidate]').hidden=true;return;}
   if(action==='generate'){
    const before=snapshot();message.textContent='正在根据本次目的拟稿…';
    const result=await api('contact-generate',{comment_id:c.id,channel,purpose:form.elements.purpose.value,context:form.elements.context.value});
    if(!dialog.isConnected)return;
    if(snapshot()!==before){const candidate=dialog.querySelector('[data-candidate]');candidate.hidden=false;candidate.querySelector('textarea').value=result.body;message.textContent='编辑内容已保留；新稿作为候选显示。';return;}
    field.value=result.body;message.textContent='AI初稿已生成，请核对后保存。';field.focus();
   }
  }catch(err){message.textContent=err.message+'；输入已保留。';}finally{b.disabled=false;}
 });
 dialog.addEventListener('input',()=>{message.textContent='有未保存修改。';});
 const unload=e=>{if(snapshot()!==baseline){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',unload);dialog.addEventListener('close',()=>window.removeEventListener('beforeunload',unload),{once:true});
 dialog.showModal();
}
const workspaceOverview=overview;
overview=function(){
  const group=collectionGroups().find(g=>g.jobs.some(j=>j.comment_ids?.length));
  return workspaceOverview()
    .replace('<h3>待处理</h3>',`<div class="split"><h3>待处理线索</h3>${group?button('查看最近批次线索','workspace-batch-lead',group.id):''}</div>`);
};
const legacyDraftsPage = drafts;
drafts=function(){
  const tabs = [
    ['replies','评论回复草稿'],['messages','私信草稿'],['content','图文草稿'],['local','已保存话术']
  ].map(([id,label])=>`<button data-action="workspace-draft-tab" data-id="${id}"
    aria-pressed="${ui.draftType===id}">${label}</button>`).join('');
  const shell = `<div class="tabs row" aria-label="草稿分类">${tabs}</div>`;
  if(ui.draftType!=='local'){
    // Reuse the original list/editor and keep this round's scope at drafting.
    const legacy = legacyDraftsPage()
      .replace(/^<section class="panel">[\s\S]*?<\/section>/,'')
      .replace(/<div class="tabs">[\s\S]*?<\/div>/,shell)
      .replace(/<button[^>]*data-action="(?:approve|message-approve|publish-approve)"[^>]*>[\s\S]*?<\/button>/g,'');
    return legacy;
  }
  return shell+`<section class="panel stack"><h3>已保存话术</h3><p class="tiny">从客户详情拟写并保存的话术，可在此继续编辑或复制。</p>
    ${Object.values(state.workspace_drafts||{}).filter(d=>d.mode===workspaceMode).sort((a,b)=>String(b.at).localeCompare(String(a.at))).map(d=>
      `<div class="split"><div><strong>${esc(comment(d.comment_id)?.user||state.authors?.find(a=>a.id===d.user_id)?.name||'来源用户未记录')} · ${d.channel==='dm'?'私信':'评论'}</strong><p>${esc(d.purpose)}</p></div>
      ${button('编辑文案',d.comment_id?(d.channel==='dm'?'workspace-dm':'workspace-comment'):'user-open',d.comment_id||d.user_id)}</div>`).join('')||'<p>尚未保存话术。可从客户详情或原始评论库拟稿。</p>'}</section>`;
};
Object.assign(title,{library:'原始评论库'});
Object.assign(subtitles,{library:'逐条回查评论与原帖'});
title.overview='工作台';
window.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');const action=b?.dataset.action,id=b?.dataset.id;
  if(!action?.startsWith('workspace-'))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(action==='workspace-comment'||action==='workspace-dm'){const c=comment(id);if(c)openWorkspaceDraft(c,action==='workspace-dm'?'dm':'comment',b);return;}
  if(action==='workspace-works-scope'){ui.worksScope=id;ui.noteQuery='';ui.logs=false;ui.selected.clear();notice('');}
  if(action==='workspace-draft-tab'){ui.draftType=id;}
  if(action==='workspace-batch-lead'){if(typeof customerUserMode!=='undefined')customerUserMode=false;Object.assign(filter,{collectionBatch:id,collectionJob:'',replyProgress:'全部',dmProgress:'全部',q:'',category:'全部',stage:'全部',region:'全部地区',time:'全部时间',source:'全部笔记',dedupe:false});tab='leads';}
  if(action==='workspace-library-search'){libraryQuery=$('#library-query').value.trim();libraryPageNumber=1;}
  if(action==='workspace-library-page')libraryPageNumber+=Number(id);
  render();
},true);
document.addEventListener('change',e=>{
  if(e.target.id==='library-batch'){libraryBatch=e.target.value;libraryPageNumber=1;render();}
});
if(state)render();
