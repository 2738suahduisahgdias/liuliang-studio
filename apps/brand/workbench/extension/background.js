'use strict';
importScripts('legacy-default.js');
const WORKSPACES={lead:{name:'获客雷达',base:'http://127.0.0.1:8793'},brand:{name:'品牌雷达',base:'http://127.0.0.1:8794'}};
let chain=Promise.resolve();
function enqueue(fn){const next=chain.then(fn);chain=next.catch(()=>{});return next;}
function workspace(id){const w=WORKSPACES[id];if(!w)throw Error('未知工作台');return w;}
function popupOnly(sender){if(sender.tab||!sender.url?.startsWith(chrome.runtime.getURL('')))throw Error('仅扩展弹窗可以操作配对');}
async function migrate(){
 const s=await chrome.storage.local.get(['connections','token','active']);
 if(s.token){const id=LEGACY_WORKSPACE;workspace(id);const connections=s.connections||{};if(!connections[id])connections[id]={token:s.token};await chrome.storage.local.set({connections});await chrome.storage.local.remove('token');}
 if(s.active&&!s.active.workspace){workspace(LEGACY_WORKSPACE);await chrome.storage.local.set({active:{...s.active,workspace:LEGACY_WORKSPACE}});}
}
async function connectionError(id,error){const {connectionHealth={}}=await chrome.storage.local.get('connectionHealth');connectionHealth[id]={...(connectionHealth[id]||{}),connected:false,error:String(error.message||error),checkedAt:Date.now()};await chrome.storage.local.set({connectionHealth});}
async function bridge(id,action,data={},pair=false){
 const w=workspace(id),{connections={}}=await chrome.storage.local.get('connections');
 const token=connections[id]?.token;if(!pair&&!token)throw Error(w.name+'尚未配对');
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),5000);
 try{const r=await fetch(w.base+'/bridge/'+action,{method:'POST',signal:ctrl.signal,headers:{'Content-Type':'application/json',...(!pair?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});const value=await r.json();if(!r.ok||value.error)throw Error(value.error||'工作台请求失败');return value;}
 finally{clearTimeout(timer);}
}
async function refreshConnections(){
 await migrate();const {connections={}}=await chrome.storage.local.get('connections');
 for(const id of Object.keys(WORKSPACES)){if(!connections[id]?.token)continue;try{const r=await bridge(id,'status',{version:chrome.runtime.getManifest().version});const {connectionHealth={}}=await chrome.storage.local.get('connectionHealth');connectionHealth[id]={connected:true,enabled:!!r.enabled,error:'',checkedAt:Date.now()};await chrome.storage.local.set({connectionHealth});}catch(e){await connectionError(id,e);}}
}
function jobUrl(job){return job.kind==='search'?((job.checkpoint?.author_region_scan?job.checkpoint.candidates[job.checkpoint.index]?.author_url:job.checkpoint?.urls?.[job.checkpoint.index||0])||'https://www.xiaohongshu.com/search_result?keyword='+encodeURIComponent(job.value)):job.kind==='author'?job.profile_url:job.kind==='reply'?job.note.url:job.kind==='dm'?'https://www.xiaohongshu.com/user/profile/'+job.value:job.kind==='publish'?'https://creator.xiaohongshu.com/new/home?source=official':job.value;}
function checkedUrl(value,kind){const u=new URL(value);if(u.origin!=='https://www.xiaohongshu.com'&&!(kind==='publish'&&u.origin==='https://creator.xiaohongshu.com'))throw Error('任务目标不属于允许的小红书页面');return u.href;}
async function tick(){
 await refreshConnections();let {active,connections={},lastWorkspace='brand',connectionHealth={}}=await chrome.storage.local.get(['active','connections','lastWorkspace','connectionHealth']);
 if(active){
  workspace(active.workspace);
  let health;try{health=await bridge(active.workspace,'heartbeat',{job_id:active.job.id,lease:active.job.lease});}catch(e){await connectionError(active.workspace,e);return;}
  if(health.status!=='running'||!health.enabled){await chrome.storage.local.remove('active');return;}
  let t;try{t=await chrome.tabs.get(active.tabId);}catch{}
  if(t){try{await chrome.tabs.sendMessage(t.id,{kind:'start',job:active.job});return;}catch{active.unreachable=(active.unreachable||0)+1;if(active.unreachable<3){await chrome.storage.local.set({active});return;}}}
  await bridge(active.workspace,'result',{job_id:active.job.id,lease:active.job.lease,status:active.job.send_attempted?'uncertain':'paused',evidence:t?'连续三次无法连接执行网页，检查点已保留':'执行标签页已关闭，检查点已保留'});
  await chrome.storage.local.remove('active');return;
 }
 const ids=Object.keys(WORKSPACES),start=(ids.indexOf(lastWorkspace)+1)%ids.length;
 for(let i=0;i<ids.length;i++){
  const id=ids[(start+i)%ids.length];if(!connections[id]?.token||!connectionHealth[id]?.connected||!connectionHealth[id]?.enabled)continue;
  let job;try{({job}=await bridge(id,'claim',{version:chrome.runtime.getManifest().version}));}catch(e){await connectionError(id,e);continue;}
  if(!job)continue;
  // Persist the owner before opening a tab. A crash can never route this lease elsewhere.
  const binding={workspace:id,tabId:null,job};await chrome.storage.local.set({active:binding,lastWorkspace:id});
  try{const t=await chrome.tabs.create({url:checkedUrl(jobUrl(job),job.kind),active:!['search','author','collect'].includes(job.kind)});await chrome.storage.local.set({active:{...binding,tabId:t.id}});}
  catch(e){await bridge(id,'result',{job_id:job.id,lease:job.lease,status:'paused',evidence:'创建执行页面失败：'+e.message});await chrome.storage.local.remove('active');}
  return;
 }
}
async function popupStatus(){await refreshConnections();const {connections={},connectionHealth={},active}=await chrome.storage.local.get(['connections','connectionHealth','active']);return {workspaces:Object.entries(WORKSPACES).map(([id,w])=>({id,name:w.name,base:w.base,paired:!!connections[id]?.token,...connectionHealth[id],active:active?.workspace===id?{kind:active.job.kind,id:active.job.id}:null}))};}
async function handle(m,sender){
 await migrate();
 if(m.kind==='wake'){const origin=new URL(sender.url||'about:blank').origin;if(!Object.values(WORKSPACES).some(w=>w.base===origin))throw Error('非法唤醒来源');await tick();return {};}
 if(['pair','run','status'].includes(m.kind)){
  popupOnly(sender);
  if(m.kind==='pair'){
   const id=m.workspace;workspace(id);const {active,connections={}}=await chrome.storage.local.get(['active','connections']);
   if(active?.workspace===id)throw Error('该工作台仍有执行任务，请暂停或结束后再重新配对');
   const r=await bridge(id,'pair',{code:String(m.code||'').trim()},true);if(!r.token)throw Error('配对未返回有效凭据');
   connections[id]={token:r.token};await chrome.storage.local.set({connections});
  }
  if(m.kind==='run')await tick();return popupStatus();
 }
 const {active}=await chrome.storage.local.get('active');
 if(!active||sender.tab?.id!==active.tabId||!['https://www.xiaohongshu.com','https://creator.xiaohongshu.com'].includes(new URL(sender.url||'about:blank').origin))throw Error('非当前执行标签页');
 const id=active.workspace;workspace(id);
 if(m.kind==='ready')return {job:active.job};
 if(m.kind==='navigate'){const url=checkedUrl(m.url,active.job.kind);await chrome.storage.local.set({active:{...active,job:{...active.job,checkpoint:m.checkpoint}}});await chrome.tabs.update(active.tabId,{url});return {};}
 if(m.kind==='bridge'){
  if(!['heartbeat','checkpoint','permit-send','result','assets','author-cache','author-profile'].includes(m.action))throw Error('非法操作');
  // Never accept owner, job ID or lease supplied by a webpage.
  const r=await bridge(id,m.action,{...m.data,job_id:active.job.id,lease:active.job.lease});
  if(m.action==='checkpoint'){active.job.checkpoint=m.data?.checkpoint||active.job.checkpoint;if(active.job.kind==='collect'&&m.data?.batch?.notes?.length===1)active.job.collected_comments=m.data.batch.notes[0].comments;await chrome.storage.local.set({active});}
  if(m.action==='permit-send'){active.job.send_attempted=true;await chrome.storage.local.set({active});}
  if(m.action==='result'){await chrome.storage.local.remove('active');enqueue(tick);}
  return r;
 }
 throw Error('未知消息');
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{enqueue(()=>handle(m,sender)).then(reply,e=>reply({error:e.message}));return true;});
chrome.alarms.onAlarm.addListener(()=>enqueue(tick));
chrome.runtime.onInstalled.addListener(()=>{chrome.alarms.create('queue',{periodInMinutes:0.5});enqueue(refreshConnections);});
chrome.runtime.onStartup.addListener(()=>{chrome.alarms.create('queue',{periodInMinutes:0.5});enqueue(tick);});
chrome.tabs.onUpdated.addListener((id,change)=>{if(change.status==='complete')enqueue(tick);});
