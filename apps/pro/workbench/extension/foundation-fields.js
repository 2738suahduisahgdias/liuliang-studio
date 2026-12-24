'use strict';
// Read only visible DOM. Missing values are null, never guessed from names/avatars.
var RadarFields=(()=>{
 const text=e=>e?.innerText?.trim()||'';
 const value=(root,selector)=>text(root?.querySelector(selector));
 function number(raw){const s=String(raw??'').trim().replace(/,/g,'');const m=s.match(/^(\d+(?:\.\d+)?)(万|亿|[kKwW])?(\+)?$/);if(!m)return {raw:String(raw??''),value:null,precision:'unavailable'};const unit=m[2]||'',n=Number(m[1])*(unit==='亿'?1e8:/万|w/i.test(unit)?1e4:/k/i.test(unit)?1e3:1);return {raw:String(raw),value:n,precision:m[3]?'lower_bound':unit?'rounded':'exact'};}
 function time(raw,observedAt){const s=String(raw||'').trim();const full=s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/);if(full){const [_,y,m,d]=full,dt=new Date(Date.UTC(+y,+m-1,+d));if(dt.getUTCFullYear()===+y&&dt.getUTCMonth()===+m-1&&dt.getUTCDate()===+d)return {raw:s,value:`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`,precision:'day'};}
 const relative=s.match(/^(\d+)\s*(分钟|小时)前/);if(relative&&observedAt){const t=new Date(observedAt).getTime()-Number(relative[1])*(relative[2]==='分钟'?60000:3600000);if(Number.isFinite(t))return {raw:s,value:new Date(t).toISOString(),precision:'relative'};}
 return {raw:s,value:null,precision:/^\d{1,2}[-/.]\d{1,2}/.test(s)?'year_not_shown':s?'unresolved':'not_shown'};}
 function profileUrl(a){try{const u=new URL(a?.getAttribute('href')||'',location.href);return u.origin==='https://www.xiaohongshu.com'&&/^\/user\/profile\/[a-f0-9]{24}$/.test(u.pathname)?u.href:'';}catch{return '';}}
 function userId(a){return a?.getAttribute('href')?.match(/\/user\/profile\/([a-f0-9]{24})/)?.[1]||'';}
 function comment(e,authorId,at){
  const name=e.querySelector('.author .name'),date=e.querySelector('.date'),dateRaw=text(date?.querySelector('span:not(.location)'))||text(date),region=text(date?.querySelector('.location'));
  const likes=number(value(e,'.interactions .like .count')),replies=number(value(e,'.interactions .reply .count')),t=time(dateRaw,at),uid=userId(name);
  const sub=e.classList.contains('comment-item-sub'),thread=sub?e.closest('.parent-comment')?.querySelector('.comment-item:not(.comment-item-sub)'):null;
  const content=e.querySelector('.content'),target=/^回复\s/.test(text(content))?content?.querySelector('a[href*="/user/profile/"]'):null;
  return {user_id:uid,profile_visit_url:profileUrl(name),avatar_url:e.querySelector('.avatar img')?.currentSrc||e.querySelector('.avatar img')?.src||'',is_author:!!uid&&uid===authorId,displayed_time:text(date),comment_time_raw:dateRaw,published_at:t.value,time_precision:t.precision,comment_region:region,comment_region_source:region?'评论区显示属地':'',likes:likes.value,likes_raw:likes.raw,likes_precision:likes.precision,reply_count_displayed:replies.value,reply_count_raw:replies.raw,thread_root_source_id:thread?.id?.replace(/^comment-/,'')||'',parent_source_id:thread?.id?.replace(/^comment-/,'')||'',parent_relation_type:sub?'thread_root':'top_level',reply_target_user_id:userId(target),reply_target_text:target?text(target):'',observed_at:at};
 }
 function note(root,at){
  const metadata=root.querySelector('#detail-desc')?.parentElement,raw=value(metadata,'.bottom-container .date')||value(metadata,'.date'),t=time(raw,at);
  const likes=number(value(root,'.interact-container .like-wrapper .count')),saves=number(value(root,'.interact-container .collect-wrapper .count')),comments=number(value(root,'.interact-container .chat-wrapper .count'));
  const a=root.querySelector('.author-container a[href*="/user/profile/"]');
  return {published_at:t.value,published_time_raw:raw,time_precision:t.precision,likes:likes.value,likes_raw:likes.raw,likes_precision:likes.precision,saves:saves.value,saves_raw:saves.raw,saves_precision:saves.precision,platform_comment_count:comments.value,platform_comment_count_raw:comments.raw,note_type:root.querySelector('video')?'视频':root.querySelector('.swiper-slide img')?'图文':'未识别',tags:[...root.querySelectorAll('#detail-desc a.tag')].map(text),text_source:'网页可见正文',author_profile_visit_url:profileUrl(a),observed_at:at,collection_schema_version:2};
 }
 function profile(at){
  const gender=document.querySelector('.user-tags .gender'),use=gender?.querySelector('use'),symbol=(use?.getAttribute('href')||use?.getAttribute('xlink:href')||'').split('#').pop();
  const g=symbol==='female'?'女':symbol==='male'?'男':null,ageRaw=value(gender,'.gender-text'),age=ageRaw.match(/^(\d{1,3})岁$/),metrics={};
  for(const e of document.querySelectorAll('.user-interactions>div')){const label=value(e,'.shows'),n=number(value(e,'.count'));if(label==='关注')metrics.following=n;if(label==='粉丝')metrics.followers=n;if(label==='获赞与收藏')metrics.likes_and_saves=n;}
  const notes=[...document.querySelectorAll('section.note-item')].slice(0,6).map(e=>{const a=e.querySelector('a[href*="/explore/"],a[href*="/discovery/item/"]');const id=a?.getAttribute('href')?.match(/\/(?:explore|discovery\/item)\/([a-f0-9]{24})/)?.[1];return id?{id,title:value(e,'.title'),url:new URL(a.getAttribute('href'),location.href).href,likes_raw:value(e,'.like-wrapper .count')}:null;}).filter(Boolean);
  return {gender:g,gender_raw:g?symbol:'',gender_source:g?'主页公开性别图标':'',gender_status:g?'已采集':'页面未展示',age_public:age&&+age[1]<=120?+age[1]:null,age_raw:ageRaw,age_source:age?'主页公开年龄':'',public_number:value(document,'.user-redId').replace(/^小红书号[：:]\s*/,''),public_tags:[...document.querySelectorAll('.user-tags .tag-item')].map(text).filter(Boolean),profile_metrics:metrics,public_notes_sample:notes,profile_schema_version:2,profile_observed_at:at};
 }
 return {number,time,comment,note,profile};
})();
