'use strict';
const $=s=>document.querySelector(s);
const workspaceTitles={overview:'工作台',notes:'作品',authorsPage:'作者库',library:'评论库',leads:'评论原文与跟进',drafts:'草稿',jobs:'执行队列',settings:'账号与执行器'};
let workspace='';
function showWorkspace(key,fromChild=false){
 if(!workspaceTitles[key])key='overview';workspace=key;
 document.body.classList.add('collection-mode');
 $('#research-demo').hidden=true;$('#research-demo-nav').setAttribute('aria-current','false');
 $('#collection-panel').hidden=false;$('#workspace-tools').hidden=false;
 $('#page-title').textContent=workspaceTitles[key];
 for(const b of document.querySelectorAll('[data-workspace]'))b.setAttribute('aria-current',b.dataset.workspace===key?'page':'false');
 const frame=$('#collection-frame');
 if(!frame.getAttribute('src'))frame.src='/workbench?embedded=1&tab='+encodeURIComponent(key);
 else if(!fromChild)frame.contentWindow.postMessage({type:'brand-workspace-open',tab:key},location.origin);
 history.replaceState(null,'','/?workspace='+encodeURIComponent(key));
}
document.querySelector('nav').addEventListener('click',e=>{const b=e.target.closest('[data-workspace]');if(b)showWorkspace(b.dataset.workspace);});
window.addEventListener('message',e=>{
 const frame=$('#collection-frame');if(e.origin!==location.origin||e.source!==frame.contentWindow)return;
 if(e.data?.type==='brand-workspace-nav'&&$('#research-demo').hidden)showWorkspace(e.data.tab,true);
 if(e.data?.type==='brand-workspace-height')frame.style.height=Math.max(600,Math.min(24000,Number(e.data.height)||600))+'px';
 if(e.data?.type==='brand-workspace-wake')window.postMessage({type:'xhs-search-wake'},location.origin);
});
$('#new-collection').onclick=()=>$('#collection-frame').contentWindow.postMessage({type:'brand-workspace-new'},location.origin);
$('#refresh-workspace').onclick=()=>$('#collection-frame').contentWindow.postMessage({type:'brand-workspace-refresh'},location.origin);
if(!location.pathname.startsWith('/research')&&new URLSearchParams(location.search).get('demo')!=='research')showWorkspace(new URLSearchParams(location.search).get('workspace')||'overview');
