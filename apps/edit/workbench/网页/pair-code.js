(() => {
  'use strict';
  const local = 'http://127.0.0.1:8867';
  const site = 'https://liuliang-edit-studio.liuyangfjnu.chatgpt.site';
  const at = id => document.getElementById(id);
  const params = new URLSearchParams(location.hash.slice(1));
  const names = new Map([['editor','镜头精剪'],['footage','外拍剪辑'],['creator','口播剪辑'],
    ['brand','广告大片'],['commerce','电商视频'],['director','文案成片'],['studio','剪辑室'],
    ['library','映序素材库'],['jingxun','镜寻'],['case','案例审片'],['produce','本机制作']]);
  const name = names.has(params.get('from')) ? params.get('from') : 'studio';
  const label = names.get(name);
  const nonce = params.get('request');
  const direct = ['library','jingxun','case','produce','footage'].includes(name);
  const target = direct ? 'produce.html#' + (name==='footage'?'jingxun':name)
    : './' + (name==='studio'?'':'#'+(name==='editor'?'editor-plan':name));
  const confirm = at('authorize'), copy = at('copyCode'), renew = at('renew');
  const status = text => at('next').textContent = text;
  const canTalk = () => window.opener && !window.opener.closed && /^[\da-f-]{36}$/.test(nonce || '');
  document.documentElement.dataset.llTheme = params.get('theme') === 'light' ? 'light' : 'dark';
  at('context').textContent = label;
  at('directLocal').href = local + '/' + target;
  if (location.origin !== local) {
    at('count').textContent = '只能在这台 Mac 上取码';
    copy.hidden = renew.hidden = true;
    status('请在运行剪辑室的 Mac 上打开本机配对页。');
    at('directLocal').textContent = '打开本机配对页';
    at('directLocal').href = local + '/pair.html#from=' + name;
    return;
  }
  let active='', expiry=0, timer, waiting=false, confirmed=false, linked=false, timeout;
  const help = () => '复制后回到刚才的「'+label+'」页面，粘贴到配对框并点「配对」。';
  function reset() {
    clearInterval(timer);clearTimeout(timeout);active='';waiting=false;
    at('digits').textContent='••••• •••••';
    copy.disabled=true;confirm.hidden=true;
    at('countBar').style.transform='scaleX(0)';
  }
  function update(){
    const left=Math.ceil((expiry-Date.now())/1000);
    if(left<=0){
      reset();at('count').textContent='配对码已过期';
      status('点「重新生成」即可，原项目仍在工作室里。');
      return;
    }
    at('count').textContent='仅限一次使用　'+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' 后失效';
    at('countBar').style.transform='scaleX('+left/180+')';
  }
  async function request(path,key) {
    const r=await fetch('/api/'+path,{method:'POST',credentials:'omit',cache:'no-store',
      headers:{'X-LL-Session':key,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error();
    return r.json();
  }
  function ready(){
    if(!active||waiting)return;
    const fast=linked && canTalk();
    confirm.hidden=!fast;confirm.disabled=false;
    confirm.textContent='确认配对并返回'+label;
    copy.classList.toggle('primary',!fast);
    status(fast?'确认后回到「'+label+'」，不用手输配对码。':help());
  }
  async function issue(){
    reset();renew.disabled=true;at('count').textContent='正在取码…';
    try {
      const session=await request('session','open');
      const result=await request('code',session.token);
      if(!/^[0-9A-F]{10}$/.test(result.code))throw Error();
      active=result.code;expiry=Date.now()+180000;
      at('digits').textContent=active.slice(0,5)+' '+active.slice(5);
      copy.disabled=false;copy.textContent='复制配对码';
      update();timer=setInterval(update,1000);ready();
    }catch{
      at('count').textContent='暂时无法取码';
      status('请先双击「启动刘量剪辑室.command」，再点「重新生成」。');
    }finally{renew.disabled=false}
  }
  function send(type) {
    if(canTalk()) window.opener.postMessage({type,nonce,...(type==='ll.code.approve'?{code:active}:{})},site);
  }
  function success() {
    confirmed=true;reset();copy.hidden=renew.hidden=true;
    at('codeTitle').textContent='配对成功';at('count').textContent=label+'已连接';
    at('digits').textContent='已连接';status('回到原工作室即可继续。');
    window.opener?.focus();window.close();
  }
  window.addEventListener('message',event=>{
    if(!canTalk() || event.origin!==site || event.source!==window.opener || event.data?.nonce!==nonce || confirmed)return;
    if(event.data.type==='ll.code.linked'){linked=true;ready()}
    if(event.data.type==='ll.code.done')success();
    if(event.data.type==='ll.code.failed'){
      clearTimeout(timeout);waiting=false;confirm.disabled=renew.disabled=false;
      status('连接未完成。请检查原页面的提示，或复制配对码手动配对。');
    }
  });
  confirm.onclick=()=>{
    if(!active||!linked||!canTalk()||Date.now()>=expiry){ready();return}
    waiting=true;confirm.disabled=renew.disabled=true;status('正在等待工作室确认…');send('ll.code.approve');
    timeout=setTimeout(()=>{waiting=false;confirm.disabled=renew.disabled=false;status(help())},12000);
  };
  copy.onclick=async()=>{
    if(!active||Date.now()>=expiry)return;
    try {
      await navigator.clipboard.writeText(active);
      copy.textContent='已复制';status('回到「'+label+'」，粘贴后点「配对」。');
    }catch{
      const selection=window.getSelection();selection.selectAllChildren(at('digits'));
      status('已选中配对码，按 ⌘C 复制，再回到原页面粘贴。');
    }
  };
  renew.onclick=issue;
  window.addEventListener('pagehide',reset);
  window.addEventListener('pageshow',e=>{if(e.persisted)issue()});
  send('ll.code.ready');
  issue();
})();

/*LLSWITCH3*/
;(()=>{
 if(window.top!==window||window.__llLocalNav)return
 const {products,snapshot,stamp}={"products": [{"id": "jx", "port": 17864, "name": "刘量 · AI 视频素材管理工作台", "url": "http://127.0.0.1:17864/"}, {"id": "yx", "port": 8765, "name": "刘量 · AI 导演与特效工作台", "url": "http://127.0.0.1:8765/library/director"}, {"id": "edit", "port": 8867, "name": "刘量 · AI 视频剪辑工作台", "url": "http://127.0.0.1:8867/"}, {"id": "tw", "port": 17638, "name": "刘量 · AI 图文运营工作台", "url": "http://127.0.0.1:17638/"}, {"id": "cutskills", "port": 17867, "name": "刘量 · AI 视频创作技能库", "url": "http://127.0.0.1:17867/"}, {"id": "red", "port": 8795, "name": "刘量 · AI 市场调研工作台（免费版）", "url": "http://127.0.0.1:8795/"}, {"id": "pro", "port": 8793, "name": "刘量 · AI 获客雷达工作台（专业版）", "url": "http://127.0.0.1:8793/"}, {"id": "brand", "port": 8794, "name": "刘量 · AI 品牌洞察工作台", "url": "http://127.0.0.1:8794/"}], "snapshot": {"yx": "busy", "tw": "online", "jx": "online", "brand": "online", "pro": "online", "red": "online", "edit": "online", "cutskills": "online"}, "stamp": "12-23 23:35"}
 const current=products.find(p=>p.port===Number(location.port))
 if(!current)return
 window.__llLocalNav=true
 const home='http://127.0.0.1:17865/'
 function mount(){
  const native=document.querySelector('ll-studio-bar')?.shadowRoot
  const edit=document.querySelector('.nav .brand')
  const target=native?.querySelector('.identity')||edit
  if(target?.querySelector('ll-workbench-switch'))return
  if(!target&&document.querySelector('ll-workbench-switch'))return
  const host=document.createElement('ll-workbench-switch')
  if(target){
   if(edit===target){edit.replaceWith(host);host.setAttribute('compact','')}
   else target.replaceChildren(host)
  }else{host.setAttribute('standalone','');document.body.prepend(host)}
  const ui=host.attachShadow({mode:'open'})
  const sheet=new CSSStyleSheet()
  sheet.replaceSync(`
   :host{display:block;min-width:0;max-width:100%;font:14px/1.4 system-ui,sans-serif;color:var(--ll-ink,#24232a);--bg:var(--ll-surface,#fff);--accent:#bd390f}
   :host([standalone]){position:sticky;top:0;z-index:500;background:var(--bg);padding:7px 16px}
   :host([compact]){max-width:min(40vw,390px)}
   *{box-sizing:border-box}a,button{font:inherit;text-align:left;color:inherit;text-decoration:none;border:0;background:none;cursor:pointer}
   .bar,button,a{display:flex;align-items:center;gap:9px}.bar>a{white-space:nowrap;font-weight:750}
   button{padding:4px 6px;min-width:0;font-weight:650;line-height:1.25;border-radius:6px}
   button span{overflow-wrap:anywhere}button b{font-size:15px}
   section{position:fixed;inset:auto;left:12px;top:var(--top,60px);width:min(550px,calc(100vw - 24px));max-height:calc(100dvh - var(--top,60px) - 12px);overflow:auto;overscroll-behavior:contain;margin:0;padding:9px;background:var(--bg);color:inherit;border:1px solid #8b879447;border-radius:14px;box-shadow:0 12px 42px #24203024;z-index:2147483646}
   section a{padding:11px 12px;justify-content:space-between;border-radius:8px;line-height:1.5}
   section small{white-space:nowrap;font-size:12px;opacity:.8}a:hover,button:hover,[aria-current]{background:#e55a2015;color:var(--accent)}
   a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
   footer{font-size:12px;padding:9px 12px;opacity:.75}
   @media(max-width:760px){.bar>a{display:none}.bar{gap:0}button{font-size:12px;padding:2px;gap:4px}:host([compact]){max-width:64vw}}
  `)
  ui.adoptedStyleSheets=[sheet]
  const dark=()=>{const isDark=document.documentElement.dataset.llTheme==='dark'||document.documentElement.dataset.theme==='dark';host.style.setProperty('--accent',isDark?'#ffad87':'#b6370d');host.style.setProperty('--bg',isDark?'#25252b':'#fff');host.style.color=isDark?'#f9f8f7':'#24232a'}
  dark();new MutationObserver(dark).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-ll-theme']})
  ui.innerHTML='<div class="bar"><a href="'+home+'">刘量 Studio</a><button type="button" aria-expanded="false" aria-controls="destinations"><span></span><b aria-hidden="true">⌄</b></button></div><section id="destinations" aria-label="切换工作台" popover="auto"><a href="'+home+'">首页 · 刘量 Studio</a></section>'
  const btn=ui.querySelector('button'),list=ui.querySelector('section')
  btn.querySelector('span').textContent=current.name
  btn.setAttribute('aria-label',current.name+'，切换工作台')
  btn.title='切换工作台'
  const states={}
  for(const p of products){
   const a=document.createElement('a');a.href=p.url;a.textContent=p.name
   if(p.id===current.id)a.setAttribute('aria-current','page')
   const lab=document.createElement('small');states[p.id]=lab;a.append(lab);list.append(a)
  }
  const note=document.createElement('footer');list.append(note)
  const show=(values,when)=>{
   for(const p of products)states[p.id].textContent=(p.id===current.id?'当前 · ':'')+({online:'运行中',offline:'未启动',busy:'检查中',missing:'未安装'})[values[p.id]]
   note.textContent=when
  }
  const nativePopover=!!list.showPopover
  if(!nativePopover)list.hidden=true
  const close=()=>{if(nativePopover)list.hidePopover();else list.hidden=true;btn.setAttribute('aria-expanded','false')}
  const place=()=>list.style.setProperty('--top',Math.max(8,Math.min(innerHeight*.5,btn.getBoundingClientRect().bottom+8))+'px')
  list.ontoggle=e=>btn.setAttribute('aria-expanded',String(e.newState==='open'))
  btn.onclick=async()=>{
   if(btn.getAttribute('aria-expanded')==='true')return close()
   place();btn.setAttribute('aria-expanded','true')
   if(nativePopover)list.showPopover();else list.hidden=false
   show(snapshot,'最近核对时间 '+stamp)
   try{const r=await fetch('/__ll_workbench_status',{cache:'no-store'});if(r.ok){const data=await r.json();if(data.states)show(data.states,'本机服务状态 · '+new Date().toLocaleTimeString())}}catch{}
  }
  ui.onkeydown=e=>{
   if(e.key==='Escape'){close();btn.focus()}
   if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();if(btn.getAttribute('aria-expanded')!=='true')btn.click()
    const links=[...list.querySelectorAll('a')],i=links.indexOf(ui.activeElement)
    links[(i+(e.key==='ArrowDown'?1:i<0?0:-1)+links.length)%links.length].focus()
   }
  }
  addEventListener('resize',place)
  if(!nativePopover)document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(host))close()})
 }
 function init(){
  document.title=current.name
  mount()
  if(current.id==='edit'){
   const root=document.querySelector('#ll-stage')
   if(root)new MutationObserver(()=>{if(root.querySelector('.nav .brand'))mount()}).observe(root,{childList:true,subtree:true})
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0));else setTimeout(init,0)
})()

/*ENDLLSWITCH3*/
