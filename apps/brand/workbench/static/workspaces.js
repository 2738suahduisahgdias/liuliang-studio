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
  return `<label>采集范围<select id="${id}"><option value="">全部本地评论</option>${collectionGroups().map(g=>`<option value="${esc(g.id)}" ${g.id===value?'selected':''}>${esc(g.legacy?collectionTitle(g.jobs[0]):'采集批次 '+g.at)}</option>`).join('')}</select></label>`;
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
  const old=document.querySelector('#workspace-draft-dialog');if(old)return;
  const mode=workspaceMode;
  const variants=purposes[mode+':'+channel];
  const previous=saved||state.workspace_drafts?.[draftKey(c,channel)];
  const origin=previous?comment(previous.comment_id)||c:c;
  const dialog=document.createElement('dialog');dialog.id='workspace-draft-dialog';
  dialog.innerHTML=`<form method="dialog" class="stack"><div class="split"><h3>${channel==='dm'?'拟私信':'拟评论回复'}</h3><button>关闭</button></div>
    <p><strong>${esc(origin.user)}</strong> · ${originalLink(origin)}</p><p>${esc(origin.text||'图片评论')}</p>
    <label>本次目的<select>${opts(Object.keys(variants),previous?.purpose)}</select></label>
    <label>回复文案<textarea rows="5" maxlength="500">${esc(previous?.body||'')}</textarea></label>
    <p class="tiny">可先生成模板初稿，再结合原文修改。保存仅记入本地文案。</p>
    <div class="row"><button type="button" data-edit="generate">生成初稿</button><button type="button" class="primary" data-edit="save">保存文案</button><button type="button" data-edit="copy">复制文案</button></div><p role="status"></p></form>`;
  document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();if(tab==='leads')$('#lead-table').innerHTML=leadTable();},{once:true});
  const field=dialog.querySelector('textarea'), select=dialog.querySelector('select'), message=dialog.querySelector('[role=status]');
  dialog.addEventListener('click',async e=>{
    const b=e.target.closest('[data-edit]');if(!b)return;
    const action=b.dataset.edit;b.disabled=true;
    try{
      if(action==='generate'){if(field.value.trim()&&!confirm('用新的初稿替换当前编辑内容？'))return;
        field.value=variants[select.value];field.focus();message.textContent='初稿已填入，请核对后编辑。';return;}
      const body=field.value.trim();if(!body)throw Error('请先填写文案');
      if(action==='copy'){await navigator.clipboard.writeText(body);message.textContent='已复制文案。';return;}
      const result=await api('workspace-draft',{comment_id:origin.id,mode,channel,purpose:select.value,body});
      (state.workspace_drafts??={})[result.key]=result.draft;message.textContent='文案已保存。';
    }catch(err){message.textContent=err.message;}finally{b.disabled=false;}
  });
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
      `<div class="split"><div><strong>${esc(comment(d.comment_id)?.user||'原评论未记录')} · ${d.channel==='dm'?'私信':'评论'}</strong><p>${esc(d.purpose)}</p></div>
      ${button('编辑文案',d.channel==='dm'?'workspace-dm':'workspace-comment',d.comment_id)}</div>`).join('')||'<p>尚未保存话术。可从客户详情或原始评论库拟稿。</p>'}</section>`;
};
Object.assign(title,{library:'原始评论库'});
Object.assign(subtitles,{library:'逐条回查评论与原帖'});
title.overview='工作台';
window.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');const action=b?.dataset.action,id=b?.dataset.id;
  if(!action?.startsWith('workspace-'))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(action==='workspace-comment'||action==='workspace-dm'){const c=comment(id);if(c)openWorkspaceDraft(c,action==='workspace-dm'?'dm':'comment');return;}
  if(action==='workspace-works-scope'){ui.worksScope=id;ui.noteQuery='';ui.logs=false;ui.selected.clear();notice('');}
  if(action==='workspace-draft-tab'){ui.draftType=id;}
  if(action==='workspace-batch-lead'){Object.assign(filter,{collectionBatch:id,collectionJob:'',replyProgress:'全部',dmProgress:'全部',q:'',category:'全部',stage:'全部',region:'全部地区',time:'全部时间',source:'全部笔记',dedupe:false});tab='leads';}
  if(action==='workspace-library-search'){libraryQuery=$('#library-query').value.trim();libraryPageNumber=1;}
  if(action==='workspace-library-page')libraryPageNumber+=Number(id);
  render();
},true);
document.addEventListener('change',e=>{
  if(e.target.id==='library-batch'){libraryBatch=e.target.value;libraryPageNumber=1;render();}
});
if(state)render();
