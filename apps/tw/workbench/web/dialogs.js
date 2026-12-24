'use strict';
const modalStack=[];
let requestCount=0,loadedAt='';
function settingsChanged(){
 return !!$('#mode')&&($('#mode').value!==D.settings.mode||$('#wxFormat').value!==(D.settings.wxFormat||'news')||$('#account').value.trim()!==D.settings.wxAccount);
}
function updateModeLabel(){
 if(!$('#modeLabel'))return;
 const changedAccount=$('#account').value.trim()!==D.settings.wxAccount;
 const changedPrefs=$('#mode').value!==D.settings.mode||$('#wxFormat').value!==(D.settings.wxFormat||'news');
 $('#modeLabel').textContent='当前生效 · '+modes[D.settings.mode]+(settingsChanged()?'　修改尚未保存':'');
 const combined=changedAccount&&changedPrefs;
 $('#separateSaves').hidden=!combined;
 $('[data-a=saveSettings]').textContent=combined?'保存全部设置':changedAccount?'保存公众号名称':changedPrefs?'保存发布偏好':'保存设置';
}
function dirtyDialog(){return settingsChanged()||comparisonChanged()||!!$('#newWxAccount')?.value.trim()}
function canExitModal(){
 if(!dlg.open)return true;
 if(!canLeavePackEditor()||dlg.getAttribute('aria-busy')==='true')return false;
 if(!dirtyDialog()&&!modalStack.some(x=>x.dirty))return true;
 return confirm('你有未保存的修改。确认放弃修改并离开吗？');
}
function hideModal(){
 modalStack.length=0;
 if(dlg.open)dlg.close();
 dlg.replaceChildren();
}
function backModal(){
 const last=modalStack.pop();
 if(!last){hideModal();return}
 dlg.className=last.style;dlg.replaceChildren(...last.nodes);
 if($('#compareKind'))filterComparison($('#compareKind').value);
 updateModeLabel();dlg.scrollTop=last.top;last.focus?.focus({preventScroll:true});
}
function requestClose(){
 if(dlg.getAttribute('aria-busy')==='true')return;
 if(modalStack.length&&!dirtyDialog()){backModal();return}
 if(canExitModal())backModal();
}
function preserveParent(){
 if(!dlg.open||!(dirtyDialog()||$('#compareKind')||modalStack.length))return;
 modalStack.push({nodes:[...dlg.childNodes],style:dlg.className,top:dlg.scrollTop,focus:document.activeElement,dirty:dirtyDialog()});
}
function modal(title,html,large=false){
 preserveParent();
 dlg.className=large?'wide':'';
 dlg.innerHTML=`<div class="dialoghead"><h2 id="dialogTitle">${esc(title)}</h2><button aria-label="${modalStack.length?'返回上一步':'关闭'}" class="small" data-a="close">${icon(modalStack.length?'left':'close',20)}</button></div><section class="dialogbody">${html}</section>`;
 if(!dlg.open)dlg.showModal();else $('.dialoghead button').focus({preventScroll:true});
 dlg.scrollTop=0;
}
function showError(err){
 if(!dlg.open){toast(err.message);return}
 const n=document.createElement('p');n.id='formProblem';n.className='error';n.setAttribute('role','alert');n.tabIndex=-1;n.textContent=err.message;
 const field=$('#files')?(!$('#owner').value.trim()?$('#owner'):$('#files')):$('#packEditor')?([...$$('#packEditor input,#packEditor textarea')].find(el=>!el.value.trim())||(/正文|说明/.test(err.message)?$('#body'):null)):$('#newWxAccount')||$('#account');
 if(field){
   field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby','formProblem');
   (field.closest('label')||field).after(n);
 }else $('.dialogbody').appendChild(n);
 (field||n).focus();n.scrollIntoView({block:'nearest'});
}
async function savePreferences(scope){
 const account=$('#account').value.trim(),old=D.settings.wxAccount;
 const data={};
 if(scope!=='saveMode'&&$('#studioXhs')&&$('#studioXhs').value.trim()!==D.settings.xhsAccount)data.xhsAccount=$('#studioXhs').value.trim();
 if(scope!=='saveAccount'){
   if($('#mode').value!==D.settings.mode)data.mode=$('#mode').value;
   if($('#wxFormat').value!==(D.settings.wxFormat||'news'))data.wxFormat=$('#wxFormat').value;
 }
 if(scope!=='saveMode'&&account!==old){
   if(old&&!confirm('确认更正未核验的公众号名称？已有报表将保留原账号归属。'))return;
   data.wxAccount=account;data.confirmWxAccount=old;
 }
 if(!Object.keys(data).length){backModal();return}
 const fields=$$('#dialog input,#dialog select,#dialog button').filter(e=>!e.disabled);
 fields.forEach(e=>e.disabled=true);
 try{
   const partial=scope!=='saveSettings';
   await send('settings',data,partial?(scope==='saveAccount'?'已保存账号，发布偏好尚未保存':'已保存发布偏好，账号尚未保存'):'已保存数据与发布设置',partial);
   if(partial){
     $('#account').readOnly=!!D.wxAccountLocked;
     updateModeLabel();$('#modeLabel').scrollIntoView({block:'nearest'});
   }
 }finally{fields.forEach(e=>e.disabled=false)}
}
function reviewBinding(){
 if(settingsChanged())throw Error('请先保存当前设置，再核对旧账号');
 const r=D.wxBindingReview;
 if(!r)return;
 const blocked=r.pending?'原公众号有待核对的回执，请先到发布记录核对。':D.wxSync?.running?'历史同步结束后可更换。':D.settings.mode!=='hold'?'请先将每日任务保存为「仅出稿」，再更换账号。':'';
 modal('核对并更换公众号',`<h3>${esc(D.settings.wxAccount)}</h3>
 <p>已关联 ${r.posts} 条作品、${r.receipts} 条发布回执，其中 ${r.pending} 条待核对。旧作品和回执继续归原账号，稿件需重新审核。</p>
 <p>在本机配置新公众号接口后，输入新名称。更换后仍为「仅出稿」。</p>
 ${blocked?`<p class="clawWarn">${blocked}</p>`:'<label>新公众号名称<input id="newWxAccount" name="newWxAccount" autocomplete="off" maxlength="80" placeholder="输入本机配置的公众号名称…"></label>'}
 <div class="actions">${btn('backToSettings','返回设置','button')}${blocked?'':btn('switchAccount','确认更换账号','button primary')}</div>`);
}
async function switchAccount(){
 const target=$('#newWxAccount').value.trim(),previous=D.settings.wxAccount;
 if(!target||target===previous)throw Error('请输入与原账号不同的新公众号名称');
 if(!confirm('确认从「'+previous+'」更换到「'+target+'」？旧报表和回执保留，已审核稿件需要重新审核。'))return;
 const input=$('#newWxAccount');input.disabled=true;
 try{await send('wx-binding',{target,previous,revision:D.wxBindingReview.revision,confirmed:true},'已更换公众号，当前仅出稿')}
 finally{input.disabled=false}
}
function installDialogs(){
 dlg.addEventListener('cancel',e=>{e.preventDefault();requestClose()});
 dlg.addEventListener('input',updateModeLabel);
 dlg.addEventListener('change',updateModeLabel);
 addEventListener('beforeunload',e=>{
  if(dlg.open&&(dirtyDialog()||modalStack.some(x=>x.dirty))){e.preventDefault();e.returnValue=true}
 });
}
async function load(){
 const id=++requestCount;
 const r=await fetch('/api/dashboard',{cache:'no-store'});const obj=await r.json();
 if(!r.ok)throw Error(obj.error);
 if(id!==requestCount)return false;
 applyQuality(obj);D=obj;loadedAt=new Date().toLocaleTimeString('zh-CN',{hour12:false});return true;
}
async function send(path,data,note,keepOpen=false){
 const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':D.token},body:JSON.stringify(data)});
 const ans=await res.json();if(!res.ok)throw Error(ans.error);
 await load();
 if(!keepOpen){if(modalStack.length)backModal();else hideModal()}
 draw();if(note)toast(note);return ans.result;
}
let refreshing=false;
async function refreshTodayQueue(){
 const root=$('#todayQueue'),initial=D;
 if(!root||!D||refreshing||document.hidden||dlg.open)return;
 refreshing=true;
 try{
  const r=await fetch('/api/dashboard',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error();
  const fresh=await r.json();
  if(!root.isConnected||initial!==D||dlg.open||document.hidden)return;
  const prior=todayQueue();
  // Refresh the dated drafts without interrupting Claw pagination, text fields or filters.
  for(const key of ['packs','today','wxReady','settings','wxBindingReview','wxAccountLocked','token'])D[key]=fresh[key];
  const next=todayQueue();
  if(next!==prior){
   const focused=root.contains(document.activeElement),tab=document.activeElement.dataset.v;
   root.outerHTML=next;
   if(focused)($('#todayQueue [data-v="'+tab+'"]')||$('#todayQueue a'))?.focus({preventScroll:true});
  }else $('.todayNotice').hidden=true;
 }catch{
  if(root.isConnected){
   const warning=root.querySelector('.todayNotice');
   warning.hidden=false;warning.textContent='更新失败，待发状态可能有变化，请查看发布记录。';
  }
 }finally{refreshing=false}
}
async function refreshReceipts(manual=false){
 if(refreshing||document.hidden||route()!=='publish'||dlg.open)return;
 refreshing=true;
 try{
  const before=JSON.stringify([D.packs,D.settings,D.wxReady]);
  if(!await load()||route()!=='publish'||dlg.open)return;
  if(before!==JSON.stringify([D.packs,D.settings,D.wxReady]))draw();
  if($('#receiptTime'))$('#receiptTime').textContent='本地回执更新于 '+loadedAt;
  if(manual)toast('已重新读取本地回执');
 }catch{if($('#receiptTime'))$('#receiptTime').textContent='上次读取 '+loadedAt+'，更新失败，请重试'}
 finally{refreshing=false}
}
function refreshVisibleRecords(){
 if(document.querySelector('#receiptTime'))refreshReceipts();
 else if(document.querySelector('#todayQueue'))refreshTodayQueue();
}
document.addEventListener('visibilitychange',refreshVisibleRecords);
setInterval(refreshVisibleRecords,15000);

