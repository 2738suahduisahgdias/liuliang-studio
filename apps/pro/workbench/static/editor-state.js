'use strict';
// Shared editing rules: compare submitted/generated snapshots, never the active user's state.
const EditorState={
 snapshot(form){return JSON.stringify([...form.querySelectorAll('input,textarea,select')].filter(e=>!e.closest?.('#clone-copy-panel')).map(e=>[e.name||e.id,e.type==='checkbox'?e.checked:e.value]));},
 async leave({save,discard=()=>{},focus}){
  if(document.querySelector('#editor-leave-guard'))return false;
  return new Promise(resolve=>{
   const d=document.createElement('dialog');d.id='editor-leave-guard';d.setAttribute('aria-labelledby','editor-leave-title');
   d.innerHTML='<form method="dialog" class="stack"><h3 id="editor-leave-title">还有未保存修改</h3><p>保存后继续，或放弃本次修改。</p><p role="alert" hidden></p><div class="row"><button type="button" class="primary" data-choice="save">保存并继续</button><button type="button" data-choice="discard">放弃修改</button><button type="button" data-choice="stay" autofocus>留在当前页</button></div></form>';
   let proceed=false,busy=false;
   d.addEventListener('click',async e=>{const choice=e.target.closest('[data-choice]')?.dataset.choice;if(!choice||busy)return;
    if(choice==='stay'){d.close();return;}
    busy=true;d.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{if(choice==='save'){if(await save()===false)throw Error('保存期间内容又有变化，请再次保存。');}else discard();proceed=true;d.close();}
    catch(err){const alert=d.querySelector('[role=alert]');alert.hidden=false;alert.textContent='保存失败：'+err.message;}
    finally{busy=false;d.querySelectorAll('button').forEach(b=>b.disabled=false);}
   });
   d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
   d.addEventListener('close',()=>{d.remove();if(!proceed)focus?.focus();resolve(proceed);},{once:true});
   document.body.append(d);d.showModal();
  });
 }
};
const replayingUserNavigation=new WeakSet();
window.addEventListener('click',async e=>{
 const target=e.target.closest('button,a[href]'),editor=window.userProfileEditor;
 if(!target||replayingUserNavigation.has(target)||!editor)return;
 const action=target.dataset.action;
 const navigate=target.dataset.tab||target.id==='refresh'||target.matches('a[href]:not([target="_blank"])')||['tab','view-job','new-task','user-back','user-open','user-customer-list','authors-detail'].includes(action);
 if(!navigate||!editor.dirtyForms().length)return;
 e.preventDefault();e.stopImmediatePropagation();const focus=editor.focus?.()||document.activeElement;
 if(await EditorState.leave({save:()=>editor.save(),discard:()=>editor.discard(),focus})){
  replayingUserNavigation.add(target);target.click();replayingUserNavigation.delete(target);
 }
},true);
