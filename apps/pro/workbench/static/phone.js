'use strict';
(() => {
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
  // Clipboard and randomUUID need fallbacks in a local HTTP browser.
  if (!crypto.randomUUID) crypto.randomUUID = () => uid().replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
  if (!navigator.clipboard) Object.defineProperty(navigator,'clipboard',{value:{async writeText(text){
    const focus=document.activeElement, field=document.createElement('textarea');
    field.value=text; (document.querySelector('dialog[open]')||document.body).append(field);field.select();
    const copied=document.execCommand('copy');field.remove();focus?.focus({preventScroll:true});
    if(!copied) throw Error('请长按正文并选择复制。');
  }}});
  const upload=api;
  const pending=new Map();
  api=function(action,data){
    const payload=JSON.stringify(data), key=action+' '+payload;
    if(pending.has(key))return pending.get(key);
    const retryKey='phone.retry.'+action;
    if(action==='asset-upload')return upload(action,data);
    let prior;
    try{prior=JSON.parse(sessionStorage.getItem(retryKey));}catch{}
    const marker=prior?.payload===payload?prior.id:uid();
    sessionStorage.setItem(retryKey,JSON.stringify({payload,id:marker}));
    const result=(async()=>{
      let response;
      try{response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Workbench':'1','X-Phone-Request':marker},body:payload});}
      catch{throw Error('与 Mac 的连接中断。重新连接后可重试同一操作。');}
      if(response.status===401)throw Error('手机配对已解除，请刷新并重新配对。');
      const value=await response.json();
      if(response.status<500&&JSON.parse(sessionStorage.getItem(retryKey))?.id===marker)sessionStorage.removeItem(retryKey);
      if(!response.ok)throw Error(value.error||'操作失败，请查看 Mac。');
      return value;
    })().finally(()=>pending.delete(key));
    pending.set(key,result);return result;
  };

  const recent=j=>'<button class="phone-job" data-action="view-job" data-id="'+esc(j.id)+'"><span><strong>'+esc(jobSubject(j)||taskName(j))+'</strong><small>'+esc(taskName(j))+'</small></span><b>'+esc(status[j.status]||j.status)+'</b></button>';
  overview=function(){
    const jobs=[...state.jobs].reverse(), active=jobs.filter(j=>['queued','running'].includes(j.status));
    const waiting=jobs.filter(j=>j.kind==='collect'&&j.status==='waiting').length;
    return '<div class="phone-home"><section class="phone-find"><h2>查找作品</h2><form id="phone-find"><label class="sr-only" for="phone-keyword">搜索关键词</label><input id="phone-keyword" required placeholder="输入品牌、产品或门店主题"><button>搜索</button></form></section>'+
      '<div class="phone-shortcuts"><button data-phone-queue><span>待采集作品</span><strong>'+waiting+' <small>篇</small></strong></button><button data-tab="jobs"><span>执行中与排队</span><strong>'+active.length+' <small>项</small></strong></button></div>'+
      '<section class="phone-recent"><div class="split"><h2>最近任务</h2><button data-tab="jobs">查看全部</button></div>'+ (jobs.slice(0,5).map(recent).join('')||'<p>还没有任务，从搜索一篇作品开始。</p>')+'</section></div>';
  };
  settings=function(){const e=state.executor||{};return '<section class="panel stack"><h2>Mac 执行状态</h2><p>浏览器扩展 · '+(e.connected?'已连接':'未连接')+'</p><p>自动执行 · '+(e.enabled?'已开启':'已暂停')+'</p><p>当前账号 · '+esc(state.account?.name||'尚未同步')+'</p><p class="tiny">扩展配对、模型配置和网页登录在 Mac 工作台的「账号」中管理。</p><button data-tab="jobs">查看任务记录</button></section>';};
  document.addEventListener('submit',event=>{
    if(event.target.id!=='phone-find')return;
    event.preventDefault();
    ui.query=$('#phone-keyword').value.trim();if(!ui.query)return;
    tab='notes';render();
    // Use the same keyword validation, selected options and queue as the works page.
    $('#search-query').value=ui.query;
    document.querySelector('[data-action="search"]')?.click();
  });
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-phone-queue]')){tab='notes';ui.workQueueOpen=true;render();}
    if(event.target.closest('.phone-dock button[data-tab],.phone-more-links button'))requestAnimationFrame(()=>window.scrollTo(0,0));
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&typeof pollWorkbench==='function')pollWorkbench();});
  if(state)render();
})();
