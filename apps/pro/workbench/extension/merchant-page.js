'use strict';
let merchantRunning=false;
async function merchantMessage(data){const r=await chrome.runtime.sendMessage(data);if(r?.error)throw Error(r.error);return r;}
async function merchantCall(action,data={}){return merchantMessage({kind:'bridge',action,data});}
function merchantChallenge(text){return /安全验证|滑块验证|扫码验证|访问频繁|请先登录|登录后查看/.test(text);}
async function merchantRun(job){
 if(job.kind!=='merchant-read'||merchantRunning)return;
 merchantRunning=true;
 try{
  const platform=location.hostname==='www.dianping.com'?'大众点评':'小红书';
  if(platform!==job.platform)throw Error('页面平台和门店任务不一致');
  let page;
  for(let attempt=0;attempt<24;attempt++){
   const status=await merchantCall('heartbeat');
   if(status.status!=='running'||!status.enabled)throw Object.assign(Error('门店读取已停止'),{status:'paused'});
   const body=document.body?.innerText||'';
   if(merchantChallenge(body))throw Object.assign(Error('门店页面要求登录或安全验证'),{status:'verification'});
   page=RadarMerchant.parse(platform,body,location.href);
   const heading=[...document.querySelectorAll('h1')].find(el=>el.getClientRects().length&&el.innerText?.trim());
   if(heading)page.name=heading.innerText.trim().slice(0,120);
   if(page.name&&page.address)break;
   await new Promise(resolve=>setTimeout(resolve,500));
  }
  if(!page?.name||!page?.address)throw Error('页面未同时显示店名和地址，未写入门店资料');
  if(platform==='小红书'){
   const notes=new Map();
   for(const link of document.querySelectorAll('a[href*="/explore/"],a[href*="/discovery/item/"]')){
    if(!link.getClientRects().length)continue;
    const url=new URL(link.href,location.href);
    if(url.origin!=='https://www.xiaohongshu.com'||!/\/(explore|discovery\/item)\/[a-f0-9]{24}/i.test(url.pathname))continue;
    const title=(link.innerText||link.getAttribute('title')||link.querySelector('img')?.alt||'').trim().slice(0,120);
    notes.set(url.origin+url.pathname,{url:url.href,title});
    if(notes.size>=100)break;
   }
   page.note_links=[...notes.values()];
  }else{
   const reviews=[];
   for(const card of document.querySelectorAll('.review-list-item,.review-item,.comment-item,[class*="reviewItem"]')){
    if(!card.getClientRects().length)continue;
    const body=card.querySelector('.review-content-item-text,.review-words,.review-content,[class*="reviewContent"]')?.innerText?.trim()||'';
    if(body.length<8||body.length>4000)continue;
    const author=card.querySelector('.user-name,.name,[class*="userName"]')?.innerText?.trim()||'';
    const published_at=card.querySelector('.time-text,.time,.date,[class*="time"]')?.innerText?.trim()||'';
    const rating=card.querySelector('.emoji-text')?.innerText?.trim()||'';
    reviews.push({author:author.slice(0,120),body,published_at:published_at.slice(0,80),rating:rating.slice(0,30)});
    if(reviews.length>=5)break;
   }
   page.reviews=reviews;
  }
  const result=await merchantCall('checkpoint',{merchant_page:page,evidence:'读取门店公开页面'});
  if(!result.matched)throw Error(result.reason||'门店来源不匹配');
  const links=platform==='小红书'?`，可打开的原帖链接 ${result.note_links_saved} 条${page.fields.note_count?'（地点页显示 '+page.fields.note_count+' 篇）':''}`:'';
  await merchantCall('result',{status:'done',evidence:`已核对店名和地址，保存 ${result.saved} 项公开资料${links}`});
 }catch(error){
  await merchantCall('result',{status:error.status||'failed',evidence:String(error.message||error).slice(0,500)}).catch(()=>{});
 }finally{merchantRunning=false;}
}
chrome.runtime.onMessage.addListener((message,_sender,reply)=>{
 if(message.kind!=='start'||message.job?.kind!=='merchant-read')return;
 merchantRun(message.job);reply({ok:true});return true;
});
merchantMessage({kind:'ready'}).then(r=>{if(r?.job?.kind==='merchant-read')merchantRun(r.job);}).catch(()=>{});
