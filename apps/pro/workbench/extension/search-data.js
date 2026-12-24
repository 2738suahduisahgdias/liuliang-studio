'use strict';
// Only rendered DOM. No private APIs, hidden state, or comment scraping.
const RadarSearch = (()=>{
 const text=e=>e?.innerText?.trim()||'';
 const on=e=>!!e?.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 function buttons(){return [...document.querySelectorAll('.content-container button.tab[aria-details]')].filter(on);}
 function suggestions(){return [...new Set(buttons().map(text).filter(t=>t&&t.length<=80))].slice(0,60);}
 function selected(){return text(buttons().find(e=>e.classList.contains('active')))||'综合';}
 function count(root,selector){const raw=text(root.querySelector(selector));if(!/^\d[\d,]*$/.test(raw))return null;return Number(raw.replaceAll(',',''));}
 function cards(includeShares=true){return [...document.querySelectorAll('section.note-item')].filter(on).map(e=>{
  const a=e.querySelector('a.cover[href*="/search_result/"],a.cover[href*="/search_result_ai/"],a.cover[href*="/explore/"]'),author=e.querySelector('a.author'),id=a?.href.match(/(?:search_result(?:_ai)?|explore)\/([a-f0-9]{24})/)?.[1];
  const title=text(e.querySelector('a.title'));
  return {id,title:title||'搜索页未展示标题',title_missing:!title,author:text(author?.querySelector('.name'))||text(author),author_id:author?.getAttribute('href')?.match(/\/user\/profile\/([a-f0-9]{24})/)?.[1]||'',author_url:author?.href,author_avatar_url:author?.querySelector('img')?.src||'',url:a?.href,cover_url:e.querySelector('a.cover img')?.src||'',likes:text(e.querySelector('.like-wrapper .count')),published_at:text(author?.querySelector('.time')),published_time_raw:text(author?.querySelector('.time')),note_type:e.querySelector('a.cover .play-icon,a.cover [class*="video"]')?'视频':'',platform_comment_count:count(e,'.comment-wrapper .count'),saves:count(e,'.collect-wrapper .count'),...(includeShares?{shares:count(e,'.share-wrapper .count')}:{})};
 }).filter(n=>n.id&&n.url);}
 function matchesQuery(href, keyword){
  const u=new URL(href);
  if(!/^\/search_result(?:_ai)?\/?$/.test(u.pathname))return false;
  const q=u.searchParams.get('keyword');
  if(q===keyword)return true;
  if(!q||!u.pathname.startsWith('/search_result_ai'))return false;
  try{return decodeURIComponent(q)===keyword;}catch{return false;}
 }
 return {buttons,suggestions,selected,cards,matchesQuery};
})();
