
(function(){if(document.body?.classList.contains('help-page'))return;
 const params=new URLSearchParams(location.search);
 if(params.get('embedded')!=='1'||window.parent===window){location.replace('/?workspace='+encodeURIComponent(params.get('tab')||'overview'));return;}
 document.body.classList.add('brand-embedded');
 const valid=new Set(['overview','notes','authorsPage','library','leads','drafts','jobs','settings']);
 const requested=params.get('tab');if(valid.has(requested))tab=requested;
 const originalRender=render;
 render=function(){originalRender();window.parent.postMessage({type:'brand-workspace-nav',tab,note_id:tab==='leads'?filter.source:''},location.origin);};
 const height=()=>window.parent.postMessage({type:'brand-workspace-height',height:document.querySelector('main').scrollHeight+24},location.origin);
 new ResizeObserver(height).observe(document.querySelector('main'));
 window.addEventListener('message',async e=>{
  if(e.origin!==location.origin)return;
  if(e.source===window&&e.data?.type==='xhs-search-wake'){window.parent.postMessage({type:'brand-workspace-wake'},location.origin);return;}
  if(e.source!==window.parent)return;
  if(e.data?.type==='brand-workspace-open'&&valid.has(e.data.tab)){tab=e.data.tab;if(state)render();}
  if(e.data?.type==='brand-workspace-new'){ui.task=true;if(state)render();}
  if(e.data?.type==='brand-workspace-refresh'){try{await load();notice('已读取最新本地数据');}catch(err){notice(err.message);}}
 });
 if(state)render();
})();

/* LL_STUDIO_V2_START */
;(function createBar(){
  'use strict'
  const config = {"id": "brand", "name": "品牌洞察", "home": "https://llmseeding.cn/", "localLinks": [["hub", "内容营销中心", "http://127.0.0.1:17865/"], ["edit", "剪辑室", "http://127.0.0.1:8867/"], ["yx", "映序", "http://127.0.0.1:8765/library/director"], ["jx", "镜寻", "http://127.0.0.1:17864/"], ["tw", "图文", "http://127.0.0.1:17638/"], ["brand", "品牌洞察", "http://127.0.0.1:8794/"], ["pro", "雷达", "http://127.0.0.1:8793/"], ["red", "雷达 · 免费版", "http://127.0.0.1:8795/"], ["cutskills", "Skills", "http://127.0.0.1:17867/"]], "localHome": "http://127.0.0.1:17865/"}
  const doc=document,root=doc.documentElement
  const app=config?.id||root.dataset.llApp||({'8765':'yx','17865':'hub','17638':'tw','17864':'jx','8794':'brand','8793':'pro','8795':'red'})[location.port]||'hub'
  if(root.hasAttribute('data-ll-installed'))return
  root.setAttribute('data-ll-installed','3')
  root.dataset.llApp=app
  const local=location.hostname==='127.0.0.1'||location.hostname==='localhost'
  const shared=local&&location.protocol==='http:'
  const frame=window.top!==self && (app==='pro'||(app==='brand' && new URLSearchParams(location.search).get('embedded')==='1'))
  if(frame)root.setAttribute('data-ll-frame','')
  const settingsKey='llStudioAppearance', modes=['light','dark','auto']
  const media=matchMedia('(prefers-color-scheme: light)')
  function preference(){
    try {
      if(shared){
        const value=doc.cookie.split('; ').find(p=>p.startsWith(settingsKey+'='))?.split('=')[1]
        if(modes.includes(value))return value
      }
      const stored=localStorage.getItem(settingsKey)
      if(modes.includes(stored))return stored
    }catch{}
    return 'light'
  }
  let mode,controls=[]
  function paint(value){
    mode=modes.includes(value)?value:'light'
    const theme=mode==='auto'?media.matches?'light':'dark':mode
    if(root.dataset.llTheme!==theme)root.dataset.llTheme=theme
    root.dataset.llAppearance=mode
    const meta=doc.querySelector('meta[name="theme-color"]')
    if(meta)meta.content=theme==='dark'?'#0c0e10':'#faf9f7'
    for(const button of controls){
      const on=button.dataset.mode===mode
      button.setAttribute('aria-pressed',String(on))
      button.tabIndex=on?0:-1
    }
  }
  function setMode(value){
    try{localStorage.setItem(settingsKey,value)}catch{}
    if(shared)try{doc.cookie=settingsKey+'='+value+'; Path=/; Max-Age=31536000; SameSite=Strict'}catch{}
    paint(value)
    notify()
  }
  function notify(){
    const ev=new CustomEvent('llstudio:theme',{detail:{mode,theme:root.dataset.llTheme}})
    doc.dispatchEvent(ev)
  }
  paint(preference())
  function sync(){const value=preference();if(value!==mode){paint(value);notify()}}
  window.addEventListener('storage',e=>{if(e.key===settingsKey||!e.key)sync()})
  window.addEventListener('pageshow',sync)
  window.addEventListener('focus',sync)
  doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')sync()})
  media.addEventListener('change',()=>{if(mode==='auto'){paint(mode);notify()}})
  if(frame)return
  const mark='<svg class="mark" aria-hidden="true" viewBox="0 0 48 40"><path fill="currentColor" d="M11 4H22L11 36H0ZM26 4H37L26 36H15ZM38 12L48 21L30 34Z"/></svg>'
  const icon=d=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`
  function mount(){
    if(doc.querySelector('ll-studio-bar'))return
    const links=(local&&config?.localLinks)||config?.links||[]
    const tag=doc.createElement('ll-studio-bar')
    const ui=tag.attachShadow({mode:'open'})
    const style=`
      :host{font-family:var(--ll-font);font-size:14px;color:var(--ll-ink);text-align:left;letter-spacing:normal;line-height:1.25;font-weight:400}
      *{box-sizing:border-box}
      a,button{appearance:none;font:inherit;background:none;color:inherit;border:none;cursor:pointer;text-decoration:none;text-align:left;padding:0;margin:0;transition:color var(--ll-ease),background-color var(--ll-ease)}
      :is(a,button):focus-visible{outline:2px solid var(--ll-focus);outline-offset:2px}
      .row,.identity,.product,.switch,.brand,.theme,.jump{display:flex;align-items:center}
      .row{justify-content:space-between;border-bottom:1px solid var(--ll-border);background:var(--ll-surface);height:100%;padding:0 clamp(16px,1.75vw,32px);gap:10px;min-width:0}
      .identity{gap:16px;min-width:0}
      .brand{gap:7px;white-space:nowrap;font-weight:680;font-size:18px;letter-spacing:-.55px;flex:none;min-height:36px}
      .mark{width:31px;height:26px;display:block;flex:none;color:var(--ll-mark)}
      .brand:hover,.product:hover{color:var(--ll-brand)}
      .product{gap:7px;min-width:0;font-weight:610;font-size:14px;border-radius:9px;min-height:34px;padding:0 10px;margin-left:-7px}
      .identity:has(.product):before{content:"";width:1px;height:18px;flex:none;background:var(--ll-border);order:1}
      .product{order:2}.product:hover,.product[aria-expanded=true]{background:var(--ll-soft);color:var(--ll-brand)}.product[aria-expanded=true] .icon{transform:rotate(180deg)}
      .product span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .product .icon{width:16px;color:var(--ll-muted)}
      .icon{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
      .switch{border:1px solid var(--ll-border);border-radius:999px;background:var(--ll-canvas);padding:3px;gap:2px;flex:none}
      .theme{gap:5px;min-height:28px;min-width:32px;justify-content:center;padding:0 12px;font-size:13px;font-weight:530;border-radius:999px;color:var(--ll-muted)}
      .theme:hover{background:var(--ll-raised);color:var(--ll-ink)}
      .theme[aria-pressed=true]{color:var(--ll-action-ink);background:var(--ll-action);font-weight:650}
      .picker{position:absolute;left:clamp(12px,1.75vw,32px);top:calc(100% + 6px);background:var(--ll-surface);border:1px solid var(--ll-border);border-radius:15px;box-shadow:var(--ll-shadow);padding:8px;min-width:266px;max-width:calc(100vw - 24px);max-height:calc(100dvh - 72px);overflow:auto}
      .jump{min-height:41px;padding:10px 12px;border-radius:8px;gap:16px;justify-content:space-between;font-weight:520}
      .jump:hover,.jump:focus-visible{background:var(--ll-raised)}
      .jump[aria-current=page]{background:var(--ll-soft);color:var(--ll-brand)}
      .jump .icon{color:var(--ll-muted);width:15px}
      .picker small{display:block;color:var(--ll-muted);font-size:12px;padding:7px 12px}
      @media(max-width:740px){.row{padding:0 12px}.theme{padding:0 8px;min-width:35px;height:32px}.theme span{display:none}.brand{font-size:16px}.identity{gap:10px}.product{gap:3px;font-size:13px}.mark{width:26px;height:24px}}
      @media(max-width:495px){.identity .brand span{display:none}.product .icon{width:14px}.identity{gap:9px}.theme{padding:0 7px;min-width:32px}.switch{gap:1px}.picker{left:10px}}
      @media(pointer:coarse){.theme{min-height:35px}.product,.jump,.brand{min-height:42px}}
    `
    try{
      const sheet=new CSSStyleSheet()
      sheet.replaceSync(style)
      ui.adoptedStyleSheets=[sheet]
    }catch{
      const s=doc.createElement('style');s.textContent=style;ui.append(s)
    }
    const settings=[
      ['浅色','M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M16.5 12A4.5 4.5 0 1 1 7.5 12a4.5 4.5 0 0 1 9 0'],
      ['深色','M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z'],
      ['跟随系统','M4 4h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 17H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4M12 17v4m-5 0h10']]
    const hasMenu=true
    const home=(local&&config?.localHome)||config?.home
    const logo=`${mark}<span>刘量 Studio</span>`
    const brand=home?`<a href="${home}" class="brand" ${app==="capture"?'target="_blank" rel="noopener noreferrer"':""} aria-label="刘量 Studio 首页" referrerpolicy="no-referrer">${logo}</a>`:`<span class="brand" aria-label="刘量 Studio">${logo}</span>`
    const name=config?.name||app
    const el=doc.createElement('div')
    el.className='row'
    el.innerHTML=`<div class="identity">${brand}${hasMenu?`<button type="button" class="product" aria-controls="ll-picker" aria-expanded="false" aria-label="${name}，切换工作台"><span>${name}</span>${icon('M6 9l6 6 6-6')}</button>`:`<div class="product"><span>${name}</span></div>`}</div>
    <div class="switch" role="group" aria-label="界面主题">${settings.map(([caption,d],i)=>`<button type="button" class="theme" data-mode="${modes[i]}" title="${caption}" aria-label="${caption}">${icon(d)}<span>${caption}</span></button>`).join('')}</div>`
    ui.append(el)
    controls=Array.from(ui.querySelectorAll('.theme'))
    controls.forEach((b,i)=>{
      b.onclick=()=>setMode(b.dataset.mode)
      b.onkeydown=e=>{
        const next=({ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2})[e.key]
        if(next==null)return
        e.preventDefault();controls[next].focus();setMode(modes[next])
      }
    })
    const picker=doc.createElement('div')
    picker.className='picker';picker.id='ll-picker';picker.hidden=true
    const opener=ui.querySelector('button.product')
    if(opener){
      picker.innerHTML=(links.length?'<small>切换工作台</small>':'')+links.map(([id,title,href])=>`<a href="${href}" referrerpolicy="no-referrer" class="jump" ${id===app?'aria-current="page"':''}>${title}${icon(id===app?'M5 13l4 4L19 7':'M5 12h14m-5-5 5 5-5 5')}</a>`).join('')
      picker.innerHTML+='<small>刘量 Studio</small>'+[['tools','产品与演示'],['skills','AI 技能库'],['open','开源社区'],['custom','定制服务']].map(([id,title])=>`<a class="jump" href="https://llmseeding.cn/studio/${id}/" target="_blank" rel="noopener noreferrer">${title}${icon('M5 19 19 5M6 5h13v13')}</a>`).join('')
      ui.append(picker)
      const items=Array.from(picker.querySelectorAll('a'))
      function expand(open,focus=false){
        opener.setAttribute('aria-expanded',String(open));tag.toggleAttribute('open',open)
        picker.hidden=!open
        if(focus)(open?items[0]:opener).focus()
      }
      opener.onclick=()=>expand(picker.hidden,true)
      opener.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();expand(true,true)}}
      picker.onkeydown=e=>{
        const i=items.indexOf(ui.activeElement)
        const ix=({ArrowUp:(i+items.length-1)%items.length,ArrowDown:(i+1)%items.length,Home:0,End:items.length-1})[e.key]
        if(ix!=null){e.preventDefault();items[ix].focus()}
      }
      picker.onclick=()=>expand(false)
      doc.addEventListener('pointerdown',e=>{if(!picker.hidden&&!e.composedPath().includes(tag))expand(false)},true)
      // Close only after the destination has focus. A blur precedes the next link's click.
      doc.addEventListener('focusin',e=>{if(!picker.hidden&&!e.composedPath().includes(tag))expand(false)},true)
      ui.addEventListener('focusin',e=>{if(!picker.hidden&&e.target!==opener&&!picker.contains(e.target))expand(false)})
    }
    ui.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!picker.hidden){e.preventDefault();picker.hidden=true;tag.removeAttribute('open');opener.setAttribute('aria-expanded','false');opener.focus()}})
    ui.addEventListener('click',e=>e.stopPropagation())
    paint(mode)
    doc.body.prepend(tag)
  }
  if(doc.readyState==='loading'){
    if(doc.body&&doc.currentScript?.defer)mount()
    else doc.addEventListener('DOMContentLoaded',mount,{once:true})
  }else mount()
})();

/* LL_STUDIO_V2_END */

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
