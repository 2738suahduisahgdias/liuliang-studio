'use strict';
let running=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function message(m){const r=await chrome.runtime.sendMessage(m);if(r?.error)throw Error(r.error);return r;}
const call=(action,data={})=>message({kind:'bridge',action,data});
// Chrome throttles timers in background tabs. Ask the extension worker to
// time the short wait between comment-page steps so collection can progress.
const collectionDelay=ms=>message({kind:'collection-delay',ms});
const txt=e=>e?.innerText?.trim()||'';
const uid=e=>e?.getAttribute('href')?.match(/\/user\/profile\/([a-f0-9]{24})/)?.[1]||'';
function verification(){return /扫码验证|安全验证|薯队长遇到了点小麻烦|访问频繁|操作频繁|访问受限/.test(document.body.innerText)||[...document.querySelectorAll('.login-container')].some(e=>e.getClientRects().length);}
async function check(){if(verification())throw Object.assign(Error('需要用户完成登录或扫码验证，恢复前检查已有结果'),{status:'verification'});const r=await call('heartbeat');if(r.status!=='running'||!r.enabled)throw Object.assign(Error('执行已暂停或停止'),{status:'paused'});}
function expanders(root){return [...root.querySelectorAll('div,span,button')].filter(e=>/^展开(?:\s*\d+\s*条|更多)回复$/.test(txt(e))&&![...e.children].some(c=>txt(c)===txt(e)));}
function confirmedEmptyComments(root,nodes,total){return nodes.length===0&&(!total||Number(total[1])===0)&&[...root.querySelectorAll('.no-comments')].some(e=>e.getClientRects().length>0&&/^这是一片荒地\s*点击评论$/.test(txt(e)));}
function explicitLocation(text) {
  return String(text || '').match(/(?:^|\n)\s*(?:IP\s*属地|发布地点|发布于)[：:]\s*([^\n]{1,60})/i)?.[1]?.trim() || '';
}
function commentLocation(element) {
  try {
    const displayed_time = txt(element.querySelector('.date'));
    return {displayed_time, comment_region:txt(element.querySelector('.date .location'))||explicitLocation(displayed_time)};
  } catch {
    return {displayed_time:'', date_read_failed:true};
  }
}
function postLocation(root) {
  const metadata = root.querySelector('#detail-desc')?.parentElement;
  const zone = metadata?.querySelector('.date, .publish-date, .location');
  const text = txt(zone);
  const region = text.match(/(?:前|昨天|今天|\d|\s|·)(北京|天津|上海|重庆|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|台湾|内蒙古|广西|西藏|宁夏|新疆|香港|澳门)$/)?.[1];
  return explicitLocation(text) || region || explicitLocation(txt(root.querySelector('.author-container')));
}
function noteMetadata(root){
 const author=root.querySelector('.author-container a[href*="/user/profile/"]')||[...root.querySelectorAll('a[href*="/user/profile/"]')].find(e=>txt(e));
 const published=txt(root.querySelector('#detail-desc')?.parentElement?.querySelector('.date, .publish-date'));
 return {author:txt(author),author_id:uid(author),post_region:postLocation(root),published_at:published,published_time_raw:published,observed_at:new Date().toISOString()};
}
function noteSnapshot(){
 const root=document.querySelector('#noteContainer');if(!root)return null;
 const id=location.pathname.match(/(?:explore|search_result(?:_ai)?|item)\/([a-f0-9]{24})/)?.[1];if(!id)return null;
 const at=new Date().toISOString(),nodes=[...root.querySelectorAll('.comment-item')],author=root.querySelector('.author-container a[href*="/user/profile/"]')||[...root.querySelectorAll('a[href*="/user/profile/"]')].find(e=>txt(e));
 const zone=root.querySelector('.comments-container'),total=txt(zone).match(/共\s*(\d+)\s*条评论/),expand=expanders(root),empty=confirmedEmptyComments(root,nodes,total),meta=RadarFields.note(root,at);
 return {id,...meta,post_region:postLocation(root),image_urls:[...new Set([...root.querySelectorAll('.swiper-slide img')].map(e=>e.currentSrc||e.src).filter(u=>/^https:\/\//.test(u)))],title:txt(root.querySelector('#detail-title')),text:txt(root.querySelector('#detail-desc')),author:txt(author),author_id:uid(author),url:location.href,displayed_count:total?Number(total[1]):empty?0:meta.platform_comment_count,end_reached:empty||txt(zone).includes('- THE END -'),all_replies_expanded:expand.length===0,comments:nodes.map((e,i)=>{const sub=e.classList.contains('comment-item-sub'),parent=sub?e.closest('.parent-comment')?.querySelector('.comment-item:not(.comment-item-sub)'):null,name=e.querySelector('.author .name');return {source_id:e.id.replace(/^comment-/,''),seq:i+1,kind:sub?'回复':'主评论',parent_seq:parent?nodes.indexOf(parent)+1:'',user:txt(name),text:txt(e.querySelector('.content')),...RadarFields.comment(e,uid(author),at),image_urls:[...e.querySelectorAll('.comment-picture img,img.comment-picture')].map(img=>img.currentSrc||img.src).filter(u=>/^https:\/\//.test(u)),media_note:e.querySelector('.comment-picture')?'含图片':''};}).filter(c=>/^[a-f0-9]{24}$/.test(c.source_id))};
}
function advanceComments(root){
 const items=[...root.querySelectorAll('.comment-item')],last=items.at(-1);
 const start=last||root.querySelector('.comments-container');
 if(!start)return false; // The note body may mount before its comments.
 // Scroll the container that actually owns the visible comments. The note
 // modal has several nested panes, so its first .note-scroller is not always
 // the pane that receives a user's wheel gesture over the comment list.
 let scroller=null;
 for(let node=start.parentElement;node;node=node.parentElement){
  const style=getComputedStyle(node);
  if(/auto|scroll/.test(style.overflowY)&&node.scrollHeight>node.clientHeight+40){scroller=node;break;}
 }
 scroller ||= root.querySelector('.note-scroller')||document.scrollingElement;
 if(!scroller)throw Error('未找到评论滚动区域');
 last?.scrollIntoView({block:'end'});
 const before=scroller.scrollTop;
 scroller.scrollBy(0,Math.max(400,scroller.clientHeight*.8));
 return scroller.scrollTop>before+2;
}
async function collect(job,checkpoint){
 let idle=0,last='',steps=0,scrollStalls=0,unchanged=0;const accumulated=new Map(),attempts=new Map();
 for(const c of job.collected_comments||[])if(/^[a-f0-9]{24}$/.test(c.source_id||''))accumulated.set(c.source_id,c);
 while(steps++<250){
  await check();const raw=noteSnapshot();if(!raw){await sleep(1000);if(steps>15)throw Error('未找到笔记详情，请检查链接是否失效');continue;}
  const previousSize=accumulated.size;
  for(const c of raw.comments)accumulated.set(c.source_id,c);
  unchanged=accumulated.size===previousSize?unchanged+1:0;
  const limit=job.comment_limit||300;raw.comments=[...accumulated.values()].slice(0,limit);
  const signature=raw.comments.length+':'+raw.all_replies_expanded+':'+raw.end_reached;idle=signature===last?idle+1:0;last=signature;
  raw.coverage=raw.end_reached&&raw.all_replies_expanded?'已读到主评论底部并展开可见回复，完整性以本次页面数量核对':'尚未确认全部评论与回复';
  await call('checkpoint',{checkpoint:{...checkpoint,current_note:raw.id,count:raw.comments.length,seen_comment_ids:raw.comments.map(c=>c.source_id)},batch:{date:new Date().toISOString(),notes:[raw]},evidence:`${raw.title}：已读 ${raw.comments.length} / ${raw.displayed_count??'未知'} 条，包含正文、互动、属地与回复关系`});
  if(raw.displayed_count===0&&raw.end_reached&&raw.all_replies_expanded&&!raw.comments.length)return {raw,reason:"页面已确认暂无评论"};
  if((raw.end_reached&&raw.all_replies_expanded&&idle>=2)||raw.comments.length>=limit||scrollStalls>=12)return {raw,reason:raw.comments.length>=limit?'达到本次评论上限':scrollStalls>=12?'评论区已无法继续下滚，保留部分结果':raw.displayed_count===raw.comments.length?'已核对完整评论数量':'已读到底，数量差异待核实'};
  const root=document.querySelector('#noteContainer'),expand=expanders(root).find(e=>(attempts.get((e.closest('.parent-comment')?.querySelector('.comment-item')?.id||'')+txt(e))||0)<3);
  if(expand){const key=(expand.closest('.parent-comment')?.querySelector('.comment-item')?.id||'')+txt(expand);attempts.set(key,(attempts.get(key)||0)+1);expand.scrollIntoView({block:'center'});await check();expand.click();scrollStalls=0;}
  else if(unchanged>=12)return {raw,reason:'连续 12 次未读到新评论，保留已采集结果，可补采'};
  else{scrollStalls=advanceComments(root)?0:scrollStalls+1;}
  await collectionDelay(Math.max(1000,(job.interval||1.2)*1000));
 }
 throw Error('已达到滚动次数限制，保留检查点，可恢复');
}
function ownAccount(){return [...document.querySelectorAll('a[href*="/user/profile/"]')].find(e=>txt(e)==='我');}
async function locateReplyTarget(job){
 const id='comment-'+job.target.source_id;
 for(let step=0;step<100;step++){
  await check();const target=document.getElementById(id);
  if(target){
   if(uid(target.querySelector('.author .name'))!==job.target.user_id||txt(target.querySelector('.content'))!==job.target.text)throw Error('目标原文或用户ID已变化');
   const root=target.closest('.parent-comment')||target;
   // Expand only this target thread before checking for duplicates. Never import a batch.
   for(let round=0;round<60;round++){
    const expand=expanders(root)[0];if(!expand)return target;
    await check();expand.scrollIntoView({block:'center'});expand.click();await sleep(1000);
   }
   throw Object.assign(Error('目标回复尚未展开完整，禁止发送；可稍后继续核验'),{status:'paused'});
  }
  const root=document.querySelector('#noteContainer');const scroller=root?.querySelector('.note-scroller')||document.querySelector('.note-scroller');
  if(!scroller)throw Error('未找到原评论所在滚动区域');scroller.scrollBy(0,Math.max(400,scroller.clientHeight*.8));await sleep(1000);
 }
 throw Error('未定位到批准的原评论，未发送');
}
async function reply(job){await check();if(uid(ownAccount())!==job.account.id)throw Error('当前登录账号与批准账号不一致，停止发送');
// Load comments and expanded replies before selecting the stable target ID.
const target=await locateReplyTarget(job);await check();if(!target)throw Error('未找到批准的原评论，停止发送');if(uid(target.querySelector('.author .name'))!==job.target.user_id||txt(target.querySelector('.content'))!==job.target.text)throw Error('目标原文或用户ID已变化');
const root=target.closest('.parent-comment')||target;const existing=()=>[...root.querySelectorAll('.comment-item-sub')].find(e=>uid(e.querySelector('.author .name'))===job.account.id&&txt(e.querySelector('.content'))===job.body);
const found=existing();if(found){if(!job.send_attempted)throw Object.assign(Error('页面已有相同回复，请人工核对，禁止重复发送'),{status:'uncertain'});return call('result',{status:'done',source_id:found.id.replace('comment-',''),parent_id:job.target.source_id,account_id:job.account.id,body:job.body,evidence:'原评论回复区域出现账号及完整正文一致的新回复'});}
if(job.send_attempted)throw Object.assign(Error('此前已尝试发送，暂未找到结果；不会再次点击发送'),{status:'uncertain'});
// P0 deliberately requires an exact top-level parent, avoiding ambiguous nested target attribution.
if(target.classList.contains('comment-item-sub'))throw Error('嵌套评论的目标回执尚不能可靠核验，请选择主评论');
const action=target.querySelector('.reply');if(!action)throw Error('找不到目标评论的回复按钮');target.scrollIntoView({block:'center'});action.click();await sleep(400);
const input=document.querySelector('#content-textarea');if(!input||!input.isContentEditable)throw Error('回复编辑器未打开');
const composer=input.closest('.engage-bar')||input.closest('.interact-container');
const context=txt(composer).split('\n').map(s=>s.trim()).filter(Boolean);if(!composer||context[0]!==`回复 ${job.target.user}`)throw Error('编辑器未显示唯一批准的回复对象');
if(txt(input)&&txt(input)!==job.body)throw Error('编辑器已有不同正文，保留现有内容并停止');
if(txt(input)!==job.body){input.focus();document.execCommand('insertText',false,job.body);}if(txt(input)!==job.body)throw Error('编辑器正文不一致');
let send=[];for(let i=0;i<20;i++){await sleep(150);await check();send=[...composer.querySelectorAll('button')].filter(b=>visible(b)&&txt(b)==='发送'&&!b.disabled);if(send.length===1)break;if(send.length>1)throw Error('发送按钮不唯一');}if(send.length!==1)throw Error('等待网页更新后发送按钮仍不可用');if(txt(input)!==job.body||txt(composer).split('\n').map(s=>s.trim()).filter(Boolean)[0]!==`回复 ${job.target.user}`)throw Error('等待期间回复正文或对象发生变化');if(uid(ownAccount())!==job.account.id)throw Error('发送前账号发生变化');
await call('permit-send',{account_id:job.account.id,target_id:job.target.source_id,user_id:job.target.user_id,text:job.target.text,body:job.body,before_ids:[...document.querySelectorAll('.comment-item')].map(e=>e.id.replace('comment-',''))});
send[0].click();
for(let i=0;i<15;i++){await sleep(1000);if(verification())throw Object.assign(Error('发送后需要扫码验证；恢复时只核对结果，不重复发送'),{status:'verification'});const posted=existing();if(posted)return call('result',{status:'done',source_id:posted.id.replace('comment-',''),parent_id:job.target.source_id,account_id:job.account.id,body:job.body,evidence:'点击一次后，原评论下出现完整正文、账号和新评论ID'});}
throw Object.assign(Error('发送结果尚未确认，禁止自动重试'),{status:'uncertain'});}
// Read only aggregate controls inside the original note. Never expand the comments or share menu.
const metricControls={
 likes:['.interact-container .like-wrapper .count'],
 platform_comment_count:['.comments-container .total','.interact-container .chat-wrapper .count'],
 saves:['.interact-container .collect-wrapper .count'],
 shares:['.interact-container .share-wrapper .count','.interact-container .share-container .count','.interact-container .share-count','.interact-container .share-wrapper','.interact-container [aria-label^="分享"]']
};
function visibleMetric(root,key){
 let unreadable=false;
 for(const selector of metricControls[key]){
  for(const el of root.querySelectorAll(selector)){
   if(!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')continue;
   for(const label of [txt(el),el.getAttribute('aria-label')||'']){
    const raw=label.trim().replace(/^共\s*/,'').replace(/^(?:点赞|评论|收藏|分享)\s*[：:]?\s*/,'').replace(/\s*(?:条评论|次分享|人收藏|个赞|次)$/,'').trim();
    if(!/\d/.test(raw))continue;
    const metric=RadarFields.number(raw);
    if(Number.isSafeInteger(metric.value)&&metric.value>=0)return raw;
    unreadable=true;
   }
  }
 }
 if(unreadable)throw Error('原帖互动数字格式无法识别，请重试');
 return null;
}
async function readWorkMetrics(job){
 const keys=job.metric_keys;
 if(!Array.isArray(keys)||!keys.length||keys.some(k=>!Object.hasOwn(metricControls,k)))throw Error('互动指标无效');
 const end=Date.now()+18000;
 let ready=0;
 while(Date.now()<end){
  if(document.querySelector('.login-container, .captcha-container, #captcha')?.getClientRects().length||
     /\/(?:login|captcha|website-login)(?:\/|$)/.test(location.pathname))
   throw Object.assign(Error('请完成小红书登录或验证后重试'),{status:'verification'});
  if(!new RegExp('^/(?:explore|search_result(?:_ai)?|discovery/item)/'+job.note_id+'/?$').test(location.pathname))
   throw Error('原帖未打开或目标作品不一致');
  const root=document.querySelector('#noteContainer');
  const bar=root?.querySelector('.interact-container');
  if(bar?.getClientRects().length&&root.querySelector('.author-container, #detail-title, #detail-desc')&&
     bar.querySelector('.like-wrapper, .collect-wrapper, .chat-wrapper')&&!bar.querySelector('[aria-busy="true"], .skeleton')){
   ready ||= Date.now();
   const values=Object.fromEntries(keys.map(key=>[key,visibleMetric(root,key)]));
   if(Object.values(values).every(v=>v!==null)||Date.now()-ready>=4000){
    await call('result',{status:'done',note_id:job.note_id,metrics_raw:values,evidence:'已核对原帖互动栏，未展示的指标按 0 计'});
    return;
   }
  }else ready=0;
  await sleep(350);
 }
 throw Error('原帖互动栏未加载完成，请重试');
}
// Read only the two aggregate labels. Never open, scroll or enumerate comments.
async function readCommentTotal(job){
 const deadline=Date.now()+16000;
 let readySince=0;
 while(Date.now()<deadline){
  const blocked=document.querySelector('.login-container, .captcha-container, #captcha');
  if(blocked?.getClientRects().length||/\/(?:login|captcha|website-login)(?:\/|$)/.test(location.pathname))
   throw Object.assign(Error('请完成小红书登录或验证后重试'),{status:'verification'});
  if(!new RegExp('^/(?:explore|search_result(?:_ai)?|discovery/item)/'+job.note_id+'/?$').test(location.pathname))
   throw Error('原帖未打开或跳转到了其他页面');
  const root=document.querySelector('#noteContainer');
  if(root?.querySelector('.interact-container') && root.querySelector('.author-container, #detail-title, #detail-desc')){
   readySince ||= Date.now();
   for(const selector of ['.comments-container .total','.interact-container .chat-wrapper .count']){
    const label=root.querySelector(selector);
    if(!label?.getClientRects().length)continue;
    const raw=txt(label).replace(/^共\s*/,'').replace(/\s*条评论$/,'').trim();
    const number=RadarFields.number(raw);
    if(Number.isSafeInteger(number.value)&&number.value>=0){
     await call('result',{status:'done',note_id:job.note_id,count_raw:raw,evidence:'原帖显示 '+raw+' 条评论'});
     return;
    }
   }
   if(Date.now()-readySince>=4000){
    await call('result',{status:'done',note_id:job.note_id,count_raw:null,evidence:'原帖未展示评论总数'});
    return;
   }
  }else readySince=0;
  await sleep(350);
 }
 throw Error('未加载到原帖互动栏，可重新补全');
}
async function run(job){if(job.kind==='merchant-read')return;if(running)return;running=true;try{if(job.kind==='note-count'){if(job.metric_keys)await readWorkMetrics(job);else await readCommentTotal(job);return;}await check();let cp=job.checkpoint||{};
if(job.kind==='author'){await readAuthorProfile(job.value);await call('result',{status:'done',evidence:'作者公开资料已保存本地，未读取评论'});return;}
if(job.kind==='search'&&cp.author_region_scan){await scanAuthorRegion(job);return;}
if(job.video_clone_only){await collectVideoSource(job);return;}
if(job.detail_only){await collectDetail(job);return;}
if(job.kind==='account'){await syncAccount(job);return;}
if(job.kind==='dm'){await privateMessage(job);return;}
if(job.kind==='prepare-creator'){await prepareCreator(job);return;}
if(job.kind==='publish'){await publishContent(job);return;}
if(job.kind==='search'&&cp.urls&&cp.index>=cp.urls.length)throw Error('检查点索引无效');
if(job.kind==='reply'){await reply(job);return;}
if(job.kind==='search'&&!cp.urls){
const timing={adapter:'0.5.8',started_at:new Date().toISOString()};
document.documentElement.setAttribute('data-xhs-search-executing','');
if(!RadarSearch.matchesQuery(location.href,job.value)){let input;for(let wait=0;wait<20;wait++){input=document.querySelector('#search-input-in-feeds,#search-input-ai,#search-input');if(input)break;await sleep(500);await check();}if(!input)throw Error('搜索页未加载搜索框，请检查登录或网络');input.focus();const setter=Object.getOwnPropertyDescriptor(input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set;setter.call(input,job.value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));await sleep(1800);}await check();
await searchFilters(job);
timing.filters_verified_at=new Date().toISOString();
const recommendationChanged=await applySearchRecommendation(job);
if(recommendationChanged)await searchFilters(job);
timing.direction_verified_at=new Date().toISOString();
for(let wait=0;wait<15&&!searchCards(job).length&&!/没有筛选到相关内容|暂无搜索结果/.test(document.body.innerText);wait++){await sleep(600);await check();}const found=new Map();let lastGrowth=Date.now(),stopReason='',rounds=0;
while(found.size<job.limit){
  await check();
  const before=found.size;
  for(const n of searchCards(job))if(found.size<job.limit&&!found.has(n.id))found.set(n.id,{...n,observed_at:new Date().toISOString()});
  if(found.size>before)lastGrowth=Date.now();
  const cards=[...document.querySelectorAll('section.note-item')];
  const scroller=document.scrollingElement||document.documentElement;
  if(found.size&&!timing.first_cards_at)timing.first_cards_at=new Date().toISOString();
  const diagnostic={timing,round:++rounds,found:found.size,added:found.size-before,
    dom_cards:cards.length,scroll_top:Math.round(scroller.scrollTop),
    scroll_height:scroller.scrollHeight,viewport_height:scroller.clientHeight,page_visible:document.visibilityState,loader_top:document.querySelector('.feeds-loading')?.getBoundingClientRect().top};
  const empty=/没有筛选到相关内容|暂无搜索结果/.test(document.body.innerText);
  const ended=[...document.querySelectorAll('.end-container,.no-more,.no-more-text,.feeds-container+div')].some(e=>e.getClientRects().length&&/没有更多|到底了|THE END/i.test(txt(e)));
  if(found.size>=job.limit)stopReason='达到目标篇数';
  else if(empty&&!found.size)stopReason='网页明确显示暂无搜索结果';
  else if(ended)stopReason='网页明确显示没有更多作品';
  else if(Date.now()-lastGrowth>=30000)stopReason=document.hidden?'后台隐藏页面连续30秒未加载新作品，网页未确认到底；保留结果，可稍后恢复':'连续30秒未加载新作品，网页未确认到底';
  const candidates=[...found.values()];
  const added=candidates.slice(before);
  const capture=job.author_region?{archive_candidates:candidates}:{};
  await call('checkpoint',{checkpoint:{search_only:true,search_diagnostic:{...diagnostic,stop_reason:stopReason},...capture},
    ...(job.author_region?{}:{search_results:added}),
    ...searchSuggestionFields(job),
    evidence:`已找到 ${found.size}/${job.limit} 篇；本轮新增 ${diagnostic.added} 篇${stopReason?'；'+stopReason:''}`});
  if(stopReason)break;
  scroller.scrollTop=Math.min(scroller.scrollHeight,scroller.scrollTop+Math.max(500,Math.round(scroller.clientHeight*0.8)));
  document.dispatchEvent(new Event('scroll'));
  await sleep(4000);
}
if(!found.size&&!/没有筛选到相关内容|暂无搜索结果/.test(document.body.innerText))throw Error(stopReason||'搜索结果尚未加载');
if(job.author_region&&found.size){const cp={author_region_scan:true,candidates:[...found.values()],index:0,matches:[],unknown:0};await call('checkpoint',{checkpoint:cp,evidence:`正在核验 ${cp.candidates.length} 位候选作者的公开IP属地`});await navigateAuthor(cp,job);return;}await call('result',{status:found.size>=job.limit||/网页明确/.test(stopReason)?'done':'paused',evidence:`搜索读取 ${found.size}/${job.limit} 篇；${stopReason}；仅搜索作品`});return;}

const result=await collect(job,cp);if(job.kind==='search'&&cp.index+1<cp.urls.length){cp={...cp,index:cp.index+1};await call('checkpoint',{checkpoint:cp,evidence:result.reason});await message({kind:'navigate',url:cp.urls[cp.index],checkpoint:cp});return;}
await call('result',{status:'done',evidence:`本次采集完成：${result.reason}；真实评论已保存。可在客户页查看覆盖范围。`});
}catch(e){await call('result',{status:e.status||'failed',evidence:e.message}).catch(()=>{});}finally{document.documentElement.removeAttribute('data-xhs-search-executing');running=false;}}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(m.kind==='start'){run(m.job);reply({ok:true});}});
message({kind:'ready'}).then(r=>r?.job&&run(r.job)).catch(()=>{});

// v0.2: visible-page adapters. Ambiguous identity or result always stops before success.
function visible(el){if(!el||!el.getClientRects().length||el.closest('[aria-hidden="true"]'))return false;for(let p=el;p&&p!==document.body;p=p.parentElement){const style=getComputedStyle(p);if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)<0.1)return false;}const r=el.getBoundingClientRect();return r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight;}
function exactElements(text,root=document){return [...root.querySelectorAll('button,span,div,a')].filter(e=>visible(e)&&txt(e)===text&&![...e.children].some(c=>txt(c)===text));}
async function uniqueClick(text,root=document){const list=exactElements(text,root);if(list.length!==1)throw Error('无法唯一定位网页控件：'+text);await check();list[0].click();await sleep(700);}
async function applySearchRecommendation(job){
 const term=job.recommendation||'综合';
 if(term==='综合'&&RadarSearch.selected()==='综合')return false;
 for(let i=0;i<20&&!RadarSearch.buttons().length;i++){await sleep(400);await check();}
 const before=searchCards(job).map(n=>n.id);job._recommendation_before=before;
 if(RadarSearch.selected()===term)return false;
 const choice=RadarSearch.buttons().filter(e=>txt(e)===term);
 if(choice.length!==1)throw Error('当前小红书页面未找到唯一推荐词：'+term+'；未用本地筛选替代');
 await check();choice[0].click();
 let changed=false;
 for(let i=0;i<30;i++){
  await sleep(500);await check();
  const after=searchCards(job).map(n=>n.id);
  if(JSON.stringify(after)!==JSON.stringify(before))changed=true;
  if(i>=3&&RadarSearch.selected()===term&&changed&&after.length)return true;
  if(i>=3&&RadarSearch.selected()===term&&/没有筛选到相关内容|暂无搜索结果/.test(document.body.innerText))return true;
 }
 throw Error('推荐词已点击，但尚未确认网页返回新结果；未把旧作品算作新结果');
}
function searchSuggestionFields(job){
 const input=document.querySelector('#search-input-in-feeds,#search-input-ai,#search-input');
 if(input&&input.value.trim()!==job.value)throw Error('网页搜索主题与任务不符');
 const selected=RadarSearch.selected();
 if(selected!==(job.recommendation||'综合'))throw Error('搜索推荐已变化，请重新核对结果范围');
 return {search_suggestions:RadarSearch.suggestions(),search_context:{query:job.value,selected_term:selected,publish_time:job.publish_time||'不限',sort:job.sort||'综合',note_type:job.note_type||'全部',observed_at:new Date().toISOString(),previous_card_ids:job._recommendation_before||[]}};
}
async function searchFilters(job){
 await call('checkpoint',{checkpoint:job.checkpoint||{},evidence:'筛选适配r4开始：按可见菜单状态展开'});
 const requested=[job.sort||'综合',job.note_type==='全部'||!job.note_type?'不限':job.note_type,job.publish_time||'不限'];
 if(requested[0]==='综合'&&requested[1]==='不限'&&requested[2]==='不限')return;
 const menuOpen=()=>[...document.querySelectorAll('.tags')].some(visible);
 async function waitUnique(find){
  let previous;
  for(let attempt=0;attempt<12;attempt++){
   await check();
   const matches=find();
   const current=matches.length===1?matches[0]:undefined;
   if(current&&current===previous)return current;
   previous=current;
   await sleep(300);
  }
 }
 const findOption=choice=>[...document.querySelectorAll('.tags')].filter(e=>visible(e)&&txt(e)===choice);
 async function openMenu(){
  if(menuOpen())return;
  const filter=await waitUnique(()=>[...document.querySelectorAll('.filter')].filter(e=>visible(e)&&/筛选/.test(txt(e))));
  if(menuOpen())return;
  if(!filter)throw Error('无法唯一定位搜索筛选入口');
  filter.click();await sleep(700);
  if(!menuOpen()){filter.dispatchEvent(new MouseEvent('mouseenter',{bubbles:false}));filter.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));await sleep(700);}
  await check();
 }
 await openMenu();
 for(const choice of requested){
  if(choice==='不限')continue;
  await openMenu();
  const option=await waitUnique(()=>findOption(choice));
  if(!option)throw Error('等待后仍无法唯一定位筛选选项：'+choice+'，请重试搜索');
  if(!option.classList.contains('active')){option.click();await sleep(700);}
  await openMenu();
  const selected=await waitUnique(()=>{
   const options=findOption(choice);
   return options.length===1&&options[0].classList.contains('active')?options:[];
  });
  if(!selected)throw Error('等待后仍无法验证筛选生效：'+choice);
 }
 const close=exactElements('收起');if(close.length===1)close[0].click();
 await call('checkpoint',{checkpoint:job.checkpoint||{},evidence:'筛选适配r4：已核实网页筛选：'+requested.join(' / ')});
}
async function syncAccount(job){await check();const own=ownAccount();if(!own)throw Error('未找到当前账号入口');const id=uid(own);if(!id)throw Error('当前账号缺少稳定ID');if(!location.pathname.includes('/user/profile/'+id)){await message({kind:'navigate',url:own.href,checkpoint:{account_id:id}});return;}
 const name=txt(document.querySelector('.user-name'))||txt(document.querySelector('.user-nickname'));
 if(!name||name==='我')throw Error('个人页未显示可核实昵称');await call('result',{status:'done',account_id:id,account_name:name,public_number:(document.body.innerText.match(/小红书号[：:]\s*([A-Za-z0-9_-]+)/)||[])[1]||'',evidence:'可见个人页的稳定ID与当前账号入口一致，读取昵称完成'});}
async function privateMessage(job){
 await check();if(uid(ownAccount())!==job.account.id)throw Error('私信账号与批准账号不符');
 if(location.pathname.startsWith('/user/profile/')){if(!location.pathname.endsWith(job.target.user_id))throw Error('不是批准的目标主页');const entry=[...document.querySelectorAll('button')].filter(e=>visible(e)&&(e.title==='发消息'||txt(e)==='私信'));if(entry.length!==1)throw Error('无法唯一定位私信入口');entry[0].click();await sleep(900);}
 // Only a conversation containing the exact target profile can be used; nicknames alone are insufficient.
 const links=[...document.querySelectorAll('a[href*="/user/profile/"]')].filter(e=>visible(e)&&uid(e)===job.target.user_id);
 const header=links.find(e=>e.closest('[class*="chat"],[class*="conversation"]'));
 if(!header)throw Error('未能从会话页核实目标稳定用户ID，请在浏览器打开对应会话后恢复');
 const zone=header.closest('[class*="chat-container"],[class*="conversation"]')||header.parentElement.parentElement;
 const messages=()=>[...zone.querySelectorAll('[data-message-id]')];
 const matching=()=>messages().find(e=>e.getAttribute('data-sender-id')===job.account.id&&txt(e)===job.body&&!job.before_ids?.includes(e.getAttribute('data-message-id')));
 const found=matching();
 if(job.send_attempted){if(found)return call('result',{status:'done',account_id:job.account.id,user_id:job.target.user_id,body:job.body,source_id:found.getAttribute('data-message-id'),evidence:'会话中出现发送账号、目标及完整正文一致的新增消息ID'});throw Object.assign(Error('只核对已有发送结果，未发现可验证的新消息；不会重发'),{status:'uncertain'});}
 // Do not send when the current page provides no stable message/sender evidence contract.
 if(!messages().some(e=>e.hasAttribute('data-sender-id')))throw Error('当前私信页面不提供可验证的稳定消息ID与发送者，已停止；需要适配当前网页回执结构');
 const inputs=[...zone.querySelectorAll('textarea,[contenteditable="true"]')].filter(visible);if(inputs.length!==1)throw Error('私信编辑器不唯一');const input=inputs[0];
 if(input.tagName==='TEXTAREA'){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,job.body);input.dispatchEvent(new Event('input',{bubbles:true}));}else{input.focus();document.execCommand('insertText',false,job.body);}
 if((input.value??txt(input))!==job.body)throw Error('私信编辑器内容不一致');const send=exactElements('发送',zone);if(send.length!==1)throw Error('私信发送按钮不唯一');await check();
 await call('permit-send',{account_id:uid(ownAccount()),user_id:uid(header),body:job.body,before_ids:messages().map(e=>e.getAttribute('data-message-id'))});send[0].click();
 for(let i=0;i<15;i++){await sleep(1000);if(verification())throw Object.assign(Error('私信后出现验证，恢复只核验结果'),{status:'verification'});const item=matching();if(item)return call('result',{status:'done',account_id:job.account.id,user_id:job.target.user_id,body:job.body,source_id:item.getAttribute('data-message-id'),evidence:'会话中核验了新增消息的ID、发送账号和完整正文'});}
 throw Object.assign(Error('私信结果无法确认，不重复发送'),{status:'uncertain'});
}
async function verifyCreator(job){
 if(location.origin!=='https://creator.xiaohongshu.com')throw Error('请在创作后台登录后重试');
 await check();
 const cp=job.checkpoint||{};
 if(location.pathname.startsWith('/new/home')){
  const number=(document.body.innerText.match(/小红书账号[：:]\s*([A-Za-z0-9_-]+)/)||[])[1];
  if(!job.account.public_number||number!==job.account.public_number)throw Error('创作后台公开账号编号与批准账号不符，停止发布');
  const verified={...cp,creator_account_id:job.account.id,creator_public_number:number,creator_verified_at:Date.now()};
  await call('checkpoint',{checkpoint:verified,evidence:'创作后台首页公开账号编号与已同步的本人主页账号编号一致'});
  await message({kind:'navigate',url:'https://creator.xiaohongshu.com/publish/publish?source=official',checkpoint:verified});return false;
 }
 if(cp.creator_account_id!==job.account.id||cp.creator_public_number!==job.account.public_number||Date.now()-cp.creator_verified_at>300000)throw Error('创作后台账号核验缺失或超时，请恢复任务重新核对');
 const accountNames=[...document.querySelectorAll('.user-info .name-box')].filter(visible);
 if(accountNames.length!==1||txt(accountNames[0])!==job.account.name)throw Error('发布页昵称与批准账号不符或不唯一，停止发布');
 return true;
}
async function prepareCreator(job){
 if(!await verifyCreator(job))return;
 const payload=job.payload;
 const uploadTab=exactElements('上传图文');
 if(uploadTab.length===1)uploadTab[0].click();
 const thumbs=()=>[...document.querySelectorAll('[class*="upload"] img')].filter(visible);
 const editor=()=>[...document.querySelectorAll('[contenteditable="true"]')].filter(visible);
 const titleField=()=>[...document.querySelectorAll('input')].find(e=>visible(e)&&/标题/.test(e.placeholder));
 const findInput=()=>[...document.querySelectorAll('input[type="file"]')].find(e=>/image|png|jpg|jpeg/.test(e.accept));
 for(let n=0;n<20&&!findInput();n++){await sleep(350);await check();}
 const input=findInput();
 if(!input)throw Error('未找到上传图文入口，请检查创作后台');
 if(thumbs().length||titleField()?.value||editor().some(e=>txt(e)))throw Error('创作页已有内容，请检查现有草稿');
 const {assets}=await call('assets');
 if(!assets.length||assets.length!==payload.asset_ids.length)throw Error('待上传图片不完整');
 const transfer=new DataTransfer();
 for(const a of assets)transfer.items.add(new File([Uint8Array.from(atob(a.data),c=>c.charCodeAt(0))],a.name,{type:a.mime}));
 await check();
 input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 for(let n=0;n<90;n++){
  await sleep(500);
  if(n%4===0)await check();
  if(/上传失败/.test(document.body.innerText))throw Error('部分图片上传失败，请检查创作页中的图片');
  if(thumbs().length===assets.length&&thumbs().every(e=>e.complete&&e.naturalWidth>0)&&titleField()&&editor().length===1&&!/上传中/.test(document.body.innerText))break;
  if(n===89)throw Error('图片或编辑区未就绪，创作页已保留');
 }
 const title=titleField(),body=editor()[0];
 if(title.value||txt(body))throw Error('编辑器已有内容，请在小红书检查');
 const text=[payload.body,...(payload.tags.length?[payload.tags.map(t=>'#'+t).join(' ')]:[])].join('\n');
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(title,payload.title);
 title.dispatchEvent(new Event('input',{bubbles:true}));
 body.focus();document.execCommand('insertText',false,text);
 await sleep(300);await check();
 if(title.value!==payload.title||txt(body)!==text||thumbs().length!==assets.length)throw Error('标题、正文或图片数量未能核对，请检查创作页');
 await call('result',{status:'done',account_id:job.account.id,revision:payload.revision,image_count:assets.length});
}
async function publishContent(job){
 if(!await verifyCreator(job))return;
 const cp=job.checkpoint||{};
 if(job.send_attempted){const resultLink=[...document.querySelectorAll('a[href*="/explore/"]')].find(e=>txt(e).includes(job.payload.title));if(resultLink)return call('result',{status:'done',account_id:job.account.id,title:job.payload.title,payload_hash:job.payload_hash,url:resultLink.href,evidence:'发布结果页出现完整标题对应的新作品链接'});throw Object.assign(Error('已有发布尝试，未发现可验证结果，不重复发布'),{status:'uncertain'});}
 const tabs=exactElements('上传图文');if(tabs.length===1){tabs[0].click();await sleep(600);}
 const fileInput=[...document.querySelectorAll('input[type="file"]')].find(e=>/image|png|jpg|jpeg/.test(e.accept));if(!fileInput)throw Error('未找到图文图片上传控件');
 const {assets}=await call('assets');const transfer=new DataTransfer();for(const a of assets){const raw=Uint8Array.from(atob(a.data),c=>c.charCodeAt(0));transfer.items.add(new File([raw],a.name,{type:a.mime}));}fileInput.files=transfer.files;fileInput.dispatchEvent(new Event('change',{bubbles:true}));await sleep(2000);await check();
 const title=[...document.querySelectorAll('input')].find(e=>visible(e)&&/标题/.test(e.placeholder));const body=[...document.querySelectorAll('[contenteditable="true"]')].filter(visible);if(!title||body.length!==1)throw Error('图文标题或正文编辑器不唯一');
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(title,job.payload.title);title.dispatchEvent(new Event('input',{bubbles:true}));const text=job.payload.body+(job.payload.tags.length?'\n'+job.payload.tags.map(t=>'#'+t).join(' '):'');body[0].focus();document.execCommand('insertText',false,text);
 if(title.value!==job.payload.title||txt(body[0])!==text)throw Error('发布页正文与批准内容不一致');
 if(job.payload.visibility!=='公开可见')await uniqueClick(job.payload.visibility);
 // Require explicit uploaded-image and visibility evidence before any publication attempt.
 const thumbs=[...document.querySelectorAll('[class*="upload"] img')].filter(visible);
 if(thumbs.length!==assets.length||!document.body.innerText.includes(job.payload.visibility))throw Error('图片数量或可见范围无法准确核验，停止发布');
 const submit=exactElements('发布');if(submit.length!==1)throw Error('发布按钮不唯一');await check();await call('permit-send',{account_id:cp.creator_account_id,public_number:cp.creator_public_number,payload_hash:job.payload_hash});submit[0].click();
 for(let i=0;i<20;i++){await sleep(1000);if(verification())throw Object.assign(Error('发布后出现验证，恢复只核验结果'),{status:'verification'});const link=[...document.querySelectorAll('a[href*="/explore/"]')].find(e=>txt(e).includes(job.payload.title));if(link)return call('result',{status:'done',account_id:job.account.id,title:job.payload.title,payload_hash:job.payload_hash,url:link.href,evidence:'发布结果页显示当前标题和新作品链接'});}
 throw Object.assign(Error('发布结果未核实，不再次提交'),{status:'uncertain'});
}

function searchCards(job){return RadarSearch.cards(!job.skip_share_metric);}

async function collectVideoSource(job){
 const expected=new URL(job.value).pathname.match(/\/([a-f0-9]{24})(?:\/|$)/)?.[1];
 for(let i=0;i<36;i++){
  await check();
  const id=location.pathname.match(/\/([a-f0-9]{24})(?:\/|$)/)?.[1];
  if(id&&id!==expected)throw Error('视频原帖与任务不一致');
  const videos=[...document.querySelectorAll('#noteContainer video')].filter(v=>v.getClientRects().length);
  if(id===expected&&videos.length===1){
   const video=videos[0];
   if(video.paused&&!video.error){video.muted=true;void video.play().catch(()=>{});}
   const src=video.currentSrc;
   if(src&&video.readyState>=2&&video.currentTime>0&&video.videoWidth>0){
    const source=new URL(src);
    if(source.protocol!=='https:'||!source.hostname.endsWith('.xhscdn.com'))throw Error('播放器未提供可保存的 HTTPS 视频文件');
    await call('checkpoint',{video_source:source.href,checkpoint:{video_clone_only:true},evidence:'已确认已登录网页的视频可播放'});
    await call('result',{status:'done',evidence:'视频播放源已读取；未采集评论'});
    return;
   }
  }
  await sleep(500);
 }
 throw Error('未能确认原帖视频可以播放，请先在小红书网页检查播放状态');
}

async function collectDetail(job){
 for(let i=0;i<20;i++){await check();const root=document.querySelector('#noteContainer');if(root){const id=location.pathname.match(/(?:explore|search_result(?:_ai)?|item)\/([a-f0-9]{24})/)?.[1];if(!id||!job.value.includes('/'+id))throw Error('图文详情目标不一致');const slides=[...root.querySelectorAll('.swiper-slide:not(.swiper-slide-duplicate) .note-slider-img img')];const images=slides.map(e=>e.currentSrc||e.src);if(!images.length||images.some(u=>!/^https:\/\//.test(u))){await sleep(500);continue;}const detail={...noteMetadata(root),id,url:location.href,title:txt(root.querySelector('#detail-title')),text:txt(root.querySelector('#detail-desc')),image_urls:images};if(!detail.title&&!detail.text){await sleep(500);continue;}await call('checkpoint',{detail,checkpoint:{detail_only:true},evidence:`已读取正文与${images.length}张图片；未读取评论`});await call('result',{status:'done',evidence:`图文素材读取完成：${images.length}张图片；未采集评论`});return;}await sleep(500);}throw Error('等待图文详情超时');
}

function normalizeAuthorRegion(value){return String(value||'').trim().replace(/(?:壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/,'');}
function readAuthorIP(text){return String(text||'').match(/(?:^|\n)\s*IP属地[：:]\s*([^\n]+)/i)?.[1]?.trim()||'';}
async function finishAuthorScan(job,cp,region,cached=false){const n=cp.candidates[cp.index];if(!region)cp.unknown++;if(job.author_region==='未公开'?!region:normalizeAuthorRegion(region)===normalizeAuthorRegion(job.author_region))cp.matches.push({...n,author_region:region||'未公开'});cp.index++;cp.cache_hits=(cp.cache_hits||0)+(cached?1:0);await call('checkpoint',{checkpoint:cp,search_results:cp.matches,evidence:`作者核验 ${cp.index}/${cp.candidates.length}，本地命中 ${cp.cache_hits}，匹配 ${cp.matches.length} 篇；未采评论`});await navigateAuthor(cp,job);}
async function navigateAuthor(cp,job){if(cp.index>=cp.candidates.length){await call('result',{status:'done',evidence:`作者核验完成：匹配 ${cp.matches.length} 篇，本地命中 ${cp.cache_hits||0} 位，未公开 ${cp.unknown} 位；未采评论`});return;}const n=cp.candidates[cp.index];const cache=await call('author-cache',{id:n.author_id,name:n.author});if(cache.profile){await finishAuthorScan(job,cp,cache.profile.region,true);return;}const u=new URL(n.author_url);if(u.origin!=='https://www.xiaohongshu.com'||u.pathname!=='/user/profile/'+n.author_id)throw Error('作者主页链接或稳定ID无法核对');await message({kind:'navigate',url:u.href,checkpoint:cp});}
async function readAuthorProfile(id){await check();if(location.pathname!=='/user/profile/'+id)throw Error('作者身份不一致');let zone=null;for(let i=0;i<20;i++){await check();zone=document.querySelector('.user-content');if(zone&&txt(document.querySelector('.user-name')))break;await sleep(500);}if(!zone||!txt(document.querySelector('.user-name')))throw Error('作者主页未加载完成，不能标为未公开');await sleep(600);await check();const region=readAuthorIP(txt(document.querySelector('.user-content')));await call('author-profile',{id,name:txt(document.querySelector('.user-name')),region,avatar:document.querySelector('img.user-image')?.src||'',bio:txt(document.querySelector('.user-desc')),stats:txt(document.querySelector('.user-interactions')),...RadarFields.profile(new Date().toISOString())});return region;}
async function scanAuthorRegion(job){const cp=job.checkpoint;if(cp.index>=cp.candidates.length){await navigateAuthor(cp,job);return;}const region=await readAuthorProfile(cp.candidates[cp.index].author_id);await finishAuthorScan(job,cp,region);}
