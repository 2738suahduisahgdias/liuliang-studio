'use strict';
importScripts('legacy-default.js');
const WORKSPACES={lead:{name:'刘量AI获客雷达',base:'http://127.0.0.1:8793'},brand:{name:'品牌雷达',base:'http://127.0.0.1:8794'}};
let chain=Promise.resolve();
function enqueue(fn){const next=chain.then(fn);chain=next.catch(()=>{});return next;}
function workspace(id){const w=WORKSPACES[id];if(!w)throw Error('未知工作台');return w;}
function popupOnly(sender){if(sender.tab||!sender.url?.startsWith(chrome.runtime.getURL('')))throw Error('仅扩展弹窗可以操作配对');}
async function migrate(){
 const s=await chrome.storage.local.get(['connections','token','active','bindings']);
 if(s.token){const id=LEGACY_WORKSPACE;workspace(id);const connections=s.connections||{};if(!connections[id])connections[id]={token:s.token};await chrome.storage.local.set({connections});await chrome.storage.local.remove('token');}
 if(s.active){
  if(!s.bindings)await chrome.storage.local.set({bindings:[{...s.active,workspace:s.active.workspace||LEGACY_WORKSPACE}]});
  await chrome.storage.local.remove('active');
 }
}
async function connectionError(id,error){const {connectionHealth={}}=await chrome.storage.local.get('connectionHealth');connectionHealth[id]={...(connectionHealth[id]||{}),connected:false,error:String(error.message||error),checkedAt:Date.now()};await chrome.storage.local.set({connectionHealth});}
async function bridge(id,action,data={},pair=false){
 const w=workspace(id),{connections={}}=await chrome.storage.local.get('connections');
 const token=connections[id]?.token;if(!pair&&!token)throw Error(w.name+'尚未配对');
 // Persisting a claim can outlast a short status poll. Wait for the
 // committed lease so that a job is not stranded without its browser tab.
 // A comment checkpoint can contain hundreds of comments and take longer to
 // merge into the local archive. Keep short timeouts for polling, but let a
 // checkpoint finish instead of aborting the in-flight write after 5 seconds.
 const timeout=action==='checkpoint'||action==='pair'?60000:['claim','result','heartbeat'].includes(action)?20000:5000;
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
 try{const r=await fetch(w.base+'/bridge/'+action,{method:'POST',signal:ctrl.signal,headers:{'Content-Type':'application/json',...(!pair?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});const value=await r.json();if(!r.ok||value.error)throw Error(value.error||'工作台请求失败');return value;}
 finally{clearTimeout(timer);}
}
async function refreshConnections(){
 await migrate();const {connections={}}=await chrome.storage.local.get('connections');
 for(const id of Object.keys(WORKSPACES)){if(!connections[id]?.token)continue;try{const r=await bridge(id,'status',{version:chrome.runtime.getManifest().version});const {connectionHealth={}}=await chrome.storage.local.get('connectionHealth');connectionHealth[id]={connected:true,enabled:!!r.enabled,parallel:r.parallel_reads===true,verification:r.verification===true,error:'',checkedAt:Date.now()};await chrome.storage.local.set({connectionHealth});}catch(e){await connectionError(id,e);}}
}
function jobUrl(job){return job.kind==='search'?((job.checkpoint?.author_region_scan?job.checkpoint.candidates[job.checkpoint.index]?.author_url:job.checkpoint?.urls?.[job.checkpoint.index||0])||'https://www.xiaohongshu.com/search_result?keyword='+encodeURIComponent(job.value)):job.kind==='author'?job.profile_url:job.kind==='reply'?job.note.url:job.kind==='dm'?'https://www.xiaohongshu.com/user/profile/'+job.value:['publish','prepare-creator'].includes(job.kind)?'https://creator.xiaohongshu.com/new/home?source=official':job.value;}
function checkedUrl(value,kind){const u=new URL(value);if(kind==='merchant-read'){
  const xhs=u.origin==='https://www.xiaohongshu.com'&&u.pathname.startsWith('/apps/sns-poi/detail/');
  const short=['https://xhslink.com','https://xhslink.cn'].includes(u.origin);
  const dp=u.origin==='https://www.dianping.com'&&u.pathname.startsWith('/shop/');
  if(!xhs&&!short&&!dp)throw Error('门店任务目标不是允许的地点或门店页');return u.href;
 }if(u.origin!=='https://www.xiaohongshu.com'&&!(['publish','prepare-creator'].includes(kind)&&u.origin==='https://creator.xiaohongshu.com'))throw Error('任务目标不属于允许的小红书页面');return u.href;}
async function bindings(){
 const stored=await chrome.storage.local.get('bindings');
 return stored.bindings||[];
}
// All message and alarm handlers run through enqueue. Persist each lease separately
// so a checkpoint, pause or service-worker restart cannot displace its neighbour.
async function saveBinding(binding,remove=false){
 const items=await bindings();
 const index=items.findIndex(x=>x.workspace===binding.workspace&&x.job.id===binding.job.id&&x.job.lease===binding.job.lease);
 if(index<0){if(!remove)items.push(binding);}
 else if(remove)items.splice(index,1);
 else items[index]=binding;
 await chrome.storage.local.set({bindings:items});
}
async function maintain(active){
 const id=active.workspace;
 const health=await bridge(id,'heartbeat',{job_id:active.job.id,lease:active.job.lease});
 if(health.status!=='running'||!health.enabled){await saveBinding(active,true);return;}
 let tab;
 try{tab=await chrome.tabs.get(active.tabId);}catch{}
 if(tab){
  if(tab.status==='loading')return;
  try{
   await chrome.tabs.sendMessage(tab.id,{kind:'start',job:active.job});
   if(active.unreachable){delete active.unreachable;await saveBinding(active);}
   return;
  }catch{
   active.unreachable=(active.unreachable||0)+1;
   if(active.unreachable<3){await saveBinding(active);return;}
  }
 }
 await bridge(id,'result',{job_id:active.job.id,lease:active.job.lease,status:active.job.send_attempted?'uncertain':'paused',evidence:tab?'连续三次无法连接执行网页，检查点已保留':'执行标签页已关闭，检查点已保留'});
 await saveBinding(active,true);
}
async function openBinding(id,job){
 const binding={workspace:id,tabId:null,job};
 await saveBinding(binding);
 await chrome.storage.local.set({lastWorkspace:id});
 try{
  const tab=await chrome.tabs.create({url:checkedUrl(jobUrl(job),job.kind),active:!['search','author','collect','note-count','merchant-read'].includes(job.kind)});
  binding.tabId=tab.id;
  await saveBinding(binding);
 }catch(error){
  await bridge(id,'result',{job_id:job.id,lease:job.lease,status:'paused',evidence:'创建执行页面失败：'+error.message});
  await saveBinding(binding,true);
 }
}
async function tick(){
 await refreshConnections();
 for(const active of await bindings()){
  try{await maintain(active);}catch(error){await connectionError(active.workspace,error);}
 }
 const {lastWorkspace='brand',connectionHealth={}}=await chrome.storage.local.get(['lastWorkspace','connectionHealth']);
 if(Object.values(connectionHealth).some(w=>w.verification))return;
 const active=await bindings();
 const ids=Object.keys(WORKSPACES),start=(ids.indexOf(lastWorkspace)+1)%ids.length;
 for(let i=0;i<ids.length;i++){
  const id=ids[(start+i)%ids.length],health=connectionHealth[id];
  if(!health?.connected||!health.enabled||active.some(b=>b.workspace!==id))continue;
  const capacity=health.parallel?2:1;
  let claimed=false;
  for(let used=active.length;used<capacity;used++){
   let job;
   try{({job}=await bridge(id,'claim',{version:chrome.runtime.getManifest().version,parallel_reads:health.parallel===true}));}
   catch(error){await connectionError(id,error);break;}
   if(!job)break;
   await openBinding(id,job);
   claimed=true;
  }
  if(claimed||active.length)return;
 }
}
async function popupStatus(){
 await refreshConnections();
 const {connections={},connectionHealth={}}=await chrome.storage.local.get(['connections','connectionHealth']);
 const current=await bindings();
 return {workspaces:Object.entries(WORKSPACES).map(([id,w])=>({id,name:w.name,base:w.base,paired:!!connections[id]?.token,...connectionHealth[id],
  tasks:current.filter(b=>b.workspace===id).map(b=>({id:b.job.id,kind:b.job.kind,detail_only:!!b.job.detail_only}))}))};
}
async function handle(m,sender){
 await migrate();
 if(m.kind==='focus-prepared'){
  const origin=new URL(sender.url||'about:blank').origin;
  if(!Object.values(WORKSPACES).some(w=>w.base===origin))throw Error('工作台地址无效');
  const key='prepared:'+origin+':'+m.jobId,stored=await chrome.storage.session.get(key);
  if(!stored[key])return {closed:true};
  let tab;try{tab=await chrome.tabs.get(stored[key]);}catch{return {closed:true};}
  if(!tab.url?.startsWith('https://creator.xiaohongshu.com/publish/'))return {closed:true};
  await chrome.tabs.update(tab.id,{active:true});await chrome.windows.update(tab.windowId,{focused:true});return {focused:true};
 }
 if(m.kind==='wake'){const origin=new URL(sender.url||'about:blank').origin;if(!Object.values(WORKSPACES).some(w=>w.base===origin))throw Error('非法唤醒来源');await tick();return {};}
 if(['pair','run','status'].includes(m.kind)){
  popupOnly(sender);
  if(m.kind==='pair'){
   const id=m.workspace;workspace(id);const {connections={}}=await chrome.storage.local.get('connections');
   if((await bindings()).some(b=>b.workspace===id))throw Error('该工作台仍有执行任务，请暂停或结束后再重新配对');
   const r=await bridge(id,'pair',{code:String(m.code||'').trim()},true);if(!r.token)throw Error('配对未返回有效凭据');
   connections[id]={token:r.token};await chrome.storage.local.set({connections});
  }
  if(m.kind==='run')await tick();return popupStatus();
 }
 const active=(await bindings()).find(b=>b.tabId!=null&&b.tabId===sender.tab?.id);
 const origin=new URL(sender.url||'about:blank').origin;
 if(!active||sender.tab?.id!==active.tabId||!(['https://www.xiaohongshu.com','https://creator.xiaohongshu.com'].includes(origin)||active.job.kind==='merchant-read'&&origin==='https://www.dianping.com'))throw Error('非当前执行标签页');
 const id=active.workspace;workspace(id);
 if(m.kind==='ready')return {job:active.job};
 if(m.kind==='navigate'){const url=checkedUrl(m.url,active.job.kind);await saveBinding({...active,job:{...active.job,checkpoint:m.checkpoint}});await chrome.tabs.update(active.tabId,{url});return {};}
 if(m.kind==='collection-delay'){
  if(active.job.kind!=='collect'||active.job.detail_only)throw Error('只有评论采集任务可以等待下一步');
  const ms=Number(m.ms);
  if(!Number.isInteger(ms)||ms<1000||ms>30000)throw Error('采集等待时间无效');
  await new Promise(resolve=>setTimeout(resolve,ms));
  return {};
 }
 if(m.kind==='bridge'){
  if(!['heartbeat','checkpoint','permit-send','result','assets','author-cache','author-profile'].includes(m.action))throw Error('非法操作');
  // Never accept owner, job ID or lease supplied by a webpage.
  if(active.job.kind==='prepare-creator'&&m.action==='result'&&m.data?.status==='done'){
   await chrome.storage.session.set({['prepared:'+workspace(id).base+':'+active.job.id]:active.tabId});
  }
  const r=await bridge(id,m.action,{...m.data,job_id:active.job.id,lease:active.job.lease});
  if(m.action==='checkpoint'){active.job.checkpoint=m.data?.checkpoint||active.job.checkpoint;if(active.job.kind==='collect'&&m.data?.batch?.notes?.length===1)active.job.collected_comments=m.data.batch.notes[0].comments;await saveBinding(active);}
  if(m.action==='permit-send'){active.job.send_attempted=true;await saveBinding(active);}
  if(m.action==='result'){await saveBinding(active,true);if(['note-count','merchant-read'].includes(active.job.kind)&&m.data.status!=='verification')await chrome.tabs.remove(active.tabId).catch(()=>{});enqueue(tick);}
  return r;
 }
 throw Error('未知消息');
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{enqueue(()=>handle(m,sender)).then(reply,e=>reply({error:e.message}));return true;});
chrome.alarms.onAlarm.addListener(()=>enqueue(tick));
chrome.runtime.onInstalled.addListener(()=>{chrome.alarms.create('queue',{periodInMinutes:0.5});enqueue(refreshConnections);});
chrome.runtime.onStartup.addListener(()=>{chrome.alarms.create('queue',{periodInMinutes:0.5});enqueue(tick);});
chrome.tabs.onUpdated.addListener((id,change)=>{if(change.status==='complete')enqueue(tick);});
