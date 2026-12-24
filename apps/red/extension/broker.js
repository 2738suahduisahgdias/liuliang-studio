const base='http://127.0.0.1:8795/bridge/';
async function post(action,data,token){
 const r=await fetch(base+action,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('服务返回 '+r.status);
 return r.json();
}
async function run(){
 const stored=await chrome.storage.local.get(['token','active']);
 if(!stored.token)return;
 let a=stored.active;
 if(!a){
  const claim=await post('claim',{},stored.token);
  if(!claim.task)return;
  const t=claim.task;
  const url=t.kind==='search'?'https://www.xiaohongshu.com/search_result?keyword='+encodeURIComponent(t.query):t.source;
  a={id:t.id,lease:claim.lease,url,kind:t.kind,count:0,stalls:0,tab:null};
  await chrome.storage.local.set({active:a});
 }
 const progress=(state,rows=[],reason='')=>post('progress',{task:a.id,lease:a.lease,state,rows,reason},stored.token);
 const clean=async()=>{if(a.tab!=null)await chrome.tabs.remove(a.tab).catch(()=>{});await chrome.storage.local.remove('active')};
 if((await progress('running')).state!=='running'){await clean();return}
 try{
  if(a.tab==null){const t=await chrome.tabs.create({url:a.url,active:false});a.tab=t.id;await chrome.storage.local.set({active:a})}
  for(let pass=0;pass<6;pass++){
   const t=await chrome.tabs.get(a.tab);
   if(t.status!=='complete'){await new Promise(r=>setTimeout(r,1200));continue}
   if(!t.url?.startsWith('https://www.xiaohongshu.com/')||/login|captcha|verify/i.test(new URL(t.url).pathname)){
    await progress('verification',[],'请在装有插件的 Chrome 中完成登录或验证，然后重新发起任务。');await chrome.storage.local.remove('active');return;
   }
   const [response]=await chrome.scripting.executeScript({target:{tabId:a.tab},files:['search-data.js','read.js']});
   if(response.result?.blocked){await progress('verification',[],'网页要求登录或验证，已保留已有结果。');await chrome.storage.local.remove('active');return}
   const r=await progress('running',response.result?.rows||[]);
   if(r.state!=='running'){await clean();return}
   a.stalls=r.count===a.count?a.stalls+1:0;a.count=r.count;await chrome.storage.local.set({active:a});
   if(a.stalls>=4){
    await progress(a.count?'partial':'failed',[],a.count?'页面未再出现新的可读条目，保留已读结果。':'未读到可识别的结果，请检查登录状态、关键词或原帖。');await clean();return;
   }
   await chrome.scripting.executeScript({target:{tabId:a.tab},func:(kind)=>{
    const el=kind==='comments'&&document.querySelector('.note-scroller,.comments-container');
    if(el&&el.scrollHeight>el.clientHeight)el.scrollBy(0,el.clientHeight*.8);else window.scrollBy(0,innerHeight*.8);
   },args:[a.kind]});
   await new Promise(r=>setTimeout(r,3200))
  }
 }catch(e){await progress(a.count?'partial':'failed',[],String(e.message).slice(0,220));await clean()}
}
let busy;
function tick(){if(!busy)busy=run().catch(()=>{}).finally(()=>busy=null);return busy}
function setup(){chrome.alarms.create('tasks',{periodInMinutes:0.5});tick()}
chrome.runtime.onInstalled.addListener(setup);chrome.runtime.onStartup.addListener(setup);
chrome.alarms.onAlarm.addListener(tick);
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(!m.pair||sender.url!==chrome.runtime.getURL('popup.html'))return;
 post('pair',{code:m.pair}).then(async r=>{await chrome.storage.local.set({token:r.token});reply({ok:true});setup()}).catch(e=>reply({error:e.message}));return true;
});
