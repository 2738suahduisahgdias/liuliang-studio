'use strict';
/* LL_THEME_START */
;(function createBar(){
  'use strict'
  const config = {"id": "tw", "name": "刘量 · 图文运营工作台", "home": "https://llmseeding.cn/", "localHome": "http://127.0.0.1:17866/", "localLinks": [["edit", "刘量 · AI 智能视频剪辑工作台", "http://127.0.0.1:8867/"], ["yx", "刘量 · AI 导演工作台与视频特效动效素材库", "http://127.0.0.1:8765/library/director"], ["jx", "刘量 · 镜寻 AI 视频素材管理与智能选片系统", "http://127.0.0.1:17864/"], ["tw", "刘量 · 图文运营工作台", "http://127.0.0.1:17638/"], ["brand", "刘量 · 品牌声量监测与竞争对手洞察系统", "http://127.0.0.1:8794/"], ["red", "刘量 · 获客雷达免费版｜小红书市场调研与客户需求分析工具", "http://127.0.0.1:8795/"], ["cutskills", "刘量 · AI 视频制作与场景化剪辑技能库", "http://127.0.0.1:17867/"]]}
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
      .product span,.jump{white-space:normal;overflow-wrap:anywhere;line-height:1.3}@media(max-width:620px){.identity .brand span{display:none}.identity .product{font-size:12px;padding:0 3px}}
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
      picker.innerHTML+='<small>刘量 Studio</small>'+[['tools','工作台'],['skills','内容创作技能库'],['open','开源下载'],['custom','联系定制']].map(([id,title])=>`<a class="jump" href="https://llmseeding.cn/studio/${id}/" target="_blank" rel="noopener noreferrer">${title}${icon('M5 19 19 5M6 5h13v13')}</a>`).join('')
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

/* LL_THEME_END */
const el=id=>document.getElementById(id);
let key='', version='', selected='', dirty=false;

const llKey='ll.sandbox.tw',llDemo=Number(location.port)===Number('__LL_PORT__')
function llBar(reset,extra=''){
 const b=document.getElementById('ll-seed')||document.body.insertBefore(document.createElement('div'),document.body.firstChild)
 b.style.cssText='padding:10px;display:flex;gap:9px;flex-wrap:wrap;align-items:center;font:14px system-ui;position:relative;z-index:5;flex:none;grid-column:1/-1'
 b.innerHTML=(llDemo?'脱敏演示 · 修改仅保存在本机 <button type="button" id="ll-reset">恢复演示数据</button>':'个人空间')+'<button type="button" id="ll-mode">'+(llDemo?'使用我的数据':'体验演示数据')+'</button>'+(llDemo?extra:'')
 b.querySelector('#ll-mode').onclick=()=>{location.href='http://127.0.0.1:'+(Number('__LL_PORT__')+(llDemo?10000:0))+'/'}
 if(llDemo)b.querySelector('#ll-reset').onclick=async e=>{try{await reset();location.reload()}catch(err){e.target.textContent='恢复失败 · 重试'}}
}

const llBase=llDemo?'/demo':''
llBar(async()=>{await api('/api/reset',{});dirty=false})
async function api(path,body){
  const res=await fetch(llBase+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':key},body:JSON.stringify(body)}:{});
  const data=await res.json();
  if(!res.ok)throw Error(data.error);
  return data;
}
function notice(message){el('message').textContent=message}
function updateCards(group){
  const pic=group.id==='picCards';
  Array.from(group.children).forEach((div,i)=>{
    div.querySelector('strong').textContent=pic?'贴图 '+(i+1):i?'图卡 '+(i+1):'首图';
    div.querySelector('button').disabled=group.children.length<=(pic?1:2);
    div.querySelector('input').maxLength=pic||i?30:36;
    div.querySelector('textarea').maxLength=pic?195:i?150:45;
  });
}
function add(group,c={}){
  if(group.children.length>=(group.id==='picCards'?20:9))return notice('图卡数量已达上限');
  const div=document.createElement('div');div.className='card';
  div.innerHTML='<div class="card-head"><strong></strong><button type="button">删除本页</button></div><label>图卡标题<input required></label><label>图卡文字<textarea required rows="3"></textarea></label>';
  div.querySelector('input').value=c.title||'';
  div.querySelector('textarea').value=c.text||'';
  div.querySelector('button').onclick=()=>{div.remove();updateCards(group);changed()};
  group.append(div);updateCards(group);
}
function toggle(){
  el('extra').hidden=!el('picture').checked;
  for(const e of el('extra').querySelectorAll('textarea,input')){e.required=el('picture').checked;e.disabled=!e.required}
}
function changed(){dirty=true;notice('修改尚未保存')}
function cards(id){return Array.from(el(id).children,e=>({title:e.querySelector('input').value,text:e.querySelector('textarea').value}))}
function draft(){
  const pack={date:el('date').value,topic:el('topic').value,wx:{title:el('wxTitle').value,cover:el('cover').value,body:el('wxBody').value},xhs:{title:el('redTitle').value,body:el('redBody').value,cards:cards('cards')}};
  if(el('picture').checked)pack.wxpic={title:el('picTitle').value,body:el('picBody').value,cards:cards('picCards')};
  return pack;
}
function preview(p){
  el('links').replaceChildren();el('preview').replaceChildren();
  el('hint').textContent=p?'最近保存的版本，可点开图片查看原图。':'保存后可在这里查看图片和下载文件。';
  if(!p)return;
  const path=p.date+'/'+version;
  for(const [name,suffix] of [['全部下载',''],['小红书','/xhs'],['公众号','/news'],['公众号贴图','/newspic']]){
    if(suffix==='/newspic'&&!p.wxpic)continue;
    const a=document.createElement('a');a.href=llBase+'/bundle/'+path+suffix+'.zip';a.textContent=name;el('links').append(a);
  }
  const images=['wx',...p.xhs.cards.map((_,i)=>'0'+(i+1)),...(p.wxpic?.cards||[]).map((_,i)=>'wxpic-'+(i+1))];
  for(const id of images){
    const a=document.createElement('a');a.href=llBase+'/images/'+path+'/'+id+'.png';a.target='_blank';a.rel='noopener';
    const img=new Image();img.src=a.href;img.alt=id==='wx'?'公众号封面':id.startsWith('wxpic')?'公众号贴图 '+id.slice(6):'小红书图卡 '+id;
    a.append(img);el('preview').append(a);
  }
}
async function openDraft(date){
  const data=date?await api('/api/draft/'+date):null;
  const p=data?.pack;
  selected=date;version=data?.version||'';
  el('saved').value=date;el('date').value=date||el('date').defaultValue;
  el('topic').value=p?.topic||'';
  for(const [prefix,part] of [['wx',p?.wx],['red',p?.xhs],['pic',p?.wxpic]]){
    el(prefix+'Title').value=part?.title||'';el(prefix+'Body').value=part?.body||'';
  }
  el('cover').value=p?.wx.cover||'';el('picture').checked=!!p?.wxpic;
  el('cards').replaceChildren();el('picCards').replaceChildren();
  for(const card of p?.xhs.cards||[{},{}])add(el('cards'),card);
  for(const card of p?.wxpic?.cards||[{}])add(el('picCards'),card);
  toggle();preview(p);dirty=false;notice('');
}
async function initialize(){
  const data=await api('/api/index');key=data.key;
  for(const date of data.dates)el('saved').add(new Option(date,date));
  el('date').defaultValue=data.today;
  await openDraft(llDemo?data.dates[0]:data.dates.includes(data.today)?data.today:'');
}
el('saved').onchange=async()=>{
  if(dirty&&!confirm('放弃尚未保存的改动？')){el('saved').value=selected;return}
  try{await openDraft(el('saved').value)}catch(e){notice(e.message)}
};
el('add').onclick=()=>{changed();add(el('cards'))};
el('addPic').onclick=()=>{changed();add(el('picCards'))};
el('picture').onchange=toggle;el('edit').oninput=changed;
el('edit').onsubmit=async event=>{
  event.preventDefault();const pack=draft();
  el('edit').inert=true;el('saved').disabled=true;notice('本机排版中…');
  try{
    const data=await api('/api/make',{pack,version:selected===pack.date?version:null});
    version=data.version;selected=pack.date;
    if(![...el('saved').options].some(o=>o.value===selected))el('saved').add(new Option(selected,selected));
    el('saved').value=selected;preview(pack);dirty=false;notice('已保存，可下载图片和文案。');
    if(matchMedia('(max-width:760px)').matches)el('preview').parentNode.scrollIntoView();
  }catch(e){notice(e.message)}finally{el('edit').inert=false;el('saved').disabled=false}
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
initialize().catch(e=>notice(e.message));

;;(()=>{
const [id,steps,example]=["tw", ["填写自己的选题或导入本机 TXT、Markdown 文稿。可在下方配对微信，配置发布所需的账号。", "填写公众号和小红书标题、正文及图卡，选择排期。", "保存排版并下载，发布前核对账号。点击下方导入插件 JSON 查看历史表现。"], "编辑美发店双平台稿件，或查看独立的历史账号复盘。"]
const demo=llDemo
const key='ll.guide.v3.'+id+(demo?'.example':'.own')
const root=document.getElementById('ll-seed')||document.body.prepend(document.createElement('section'))||document.body.firstChild
const box=document.createElement('section')
box.style.cssText='padding:12px;line-height:1.65;width:100%;box-sizing:border-box;flex-basis:100%;grid-column:1/-1;overflow-wrap:anywhere'
root.append(box)
function add(tag,text,click){
 const node=document.createElement(tag);node.textContent=text
 if(click){node.type='button';node.onclick=click;node.style.cssText='margin:5px;padding:6px 12px;cursor:pointer;border:1px solid #bbb;border-radius:6px;color:inherit;background:transparent'}
 box.append(node);return node
}
let step=Number(localStorage.getItem(key)||0)
function go(n){step=n;localStorage.setItem(key,String(n));draw()}
function draw(){
 box.replaceChildren()
 if(step>=steps.length){add('button','重新查看接入指南',()=>go(0));return}
 add('strong',demo?'演示空间 · '+example:'接入我的数据 · '+(step+1)+' / '+steps.length)
 if(demo)add('button','切换到个人空间',()=>document.getElementById('ll-mode')?.click())
 else{
 add('p',steps[step])
 if(step)add('button','上一步',()=>go(step-1))
 add('button',step===steps.length-1?'完成阅读':'下一步',()=>go(step+1))
 }
 add('button','收起指南',()=>go(steps.length))
 const a=add('a','联系刘量定制接入');a.href='https://llmseeding.cn/';a.target='_blank';a.rel='noopener noreferrer'
}
draw()

if(demo){
 const {report:r,separatePost:p,recommendation,scope}={"report": {"start": "2026-11-13", "end": "2026-12-12", "exposure": 5085, "views": 785, "ctr": 5.8, "avgSeconds": 23.2, "likes": 14, "comments": 3, "saves": 13, "shares": 11, "published": 11}, "separatePost": {"date": "2026-11-24", "asOf": "2026-12-09", "ctr": 7.9, "ctrMedian": 20.1, "interaction": 13.1, "interactionMedian": 5.1}, "recommendation": "这篇图文的互动率高于同类中位数，封面点击率偏低。下次保留正文结构，先测试更具体的封面问题。", "scope": "诊断是同一工作台的历史账号数据。图文工坊草稿晚于诊断周期，不能把历史表现归因给这篇草稿。"}
 add('button','复盘自有账号',e=>{
 e.target.disabled=true
 add('p',r.start+' 至 '+r.end+' · 曝光 '+r.exposure+' · 阅读 '+r.views+' · 封面点击率 '+r.ctr+'%')
 add('p',p.date+' 单篇 · 互动率 '+p.interaction+'%（同类 '+p.interactionMedian+'%） · 封面点击率 '+p.ctr+'%（同类 '+p.ctrMedian+'%）')
 add('p',recommendation+scope)
 add('button','用优化方向新建选题',async()=>{if(dirty){notice('请先保存正在编辑的稿件');return}await openDraft('');el('topic').value=recommendation;changed();el('topic').focus()})
 })
}

if(!demo){
 const file=add('input','');file.type='file';file.accept='.txt,.md,.json'
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return
  try{
   const txt=await f.text()
   if(f.name.endsWith('.json')){
    const data=JSON.parse(txt)
    for(const [k,v] of Object.entries(data.platforms||data)){
     const rows=Array.isArray(v)?v:v.items
     if(!Array.isArray(rows))continue
     add('p',k+' · '+rows.length+' 篇');add('p',diagnose(rows))
     add('button','将前 200 条匿名指标交给本机 Kimi Code 复盘（可能联网）',async e=>{
      e.target.disabled=true
      try{
       const data=rows.slice(0,200).map(r=>Object.fromEntries(['views','likes','comments','shares','collects'].filter(k=>Number.isFinite(r.metrics?.[k])).map(k=>[k,r.metrics[k]])))
       const result=await api('/api/personal/diagnose',{rows:data})
       add('p',result.report)
       add('button','作为新选题依据',()=>{if(el('topic').value)return notice('请先新建空白稿件');el('topic').value=result.report.slice(0,120);changed()})
      }catch(err){notice(err.message)}finally{e.target.disabled=false}
     })
     for(const x of [...rows].sort((a,b)=>(b.metrics?.views||0)-(a.metrics?.views||0)).slice(0,5))add('button',(x.title||'无标题')+' · 阅读或播放 '+(x.metrics?.views??'—'),()=>{el('topic').value=x.title||'';changed()})
    }
   }else if(!el('wxBody').value){el('wxBody').value=txt;el('topic').value=f.name;changed()}else notice('请先新建空白稿件')
  }catch{notice('请使用文本稿或采集插件导出的 JSON')}
 }
}

})()

;(()=>{
if(llDemo)return
const host=document.querySelector('#ll-seed'),pane=document.createElement('section')
host.after(pane)
const node=(type,text,parent=pane)=>{const e=document.createElement(type);e.textContent=text;parent.append(e);return e}
const status=node('p','正在读取本机配置…')
const call=(path,data={})=>api('/api/personal/'+path,data)
function button(text,task,parent){
 const b=node('button',text,parent);b.type='button'
 b.onclick=async()=>{b.disabled=true;try{await task()}catch(e){status.textContent=e.message}finally{b.disabled=false}}
 return b
}
function input(hint){const v=node('input','');v.placeholder=hint;v.setAttribute('aria-label',hint);return v}
async function check(){
 if(!key)return
 const state=await call('dependencies')
 status.textContent=Object.entries(state).map(([k,v])=>k+(v?' ✓':' 缺失')).join(' · ')
}
button('重新检测依赖',check)
node('h2','微信 Claw 选题收件箱')
const login=node('p','请配对自己的微信，勿与其他收件程序同时连接同一个机器人。')
const img=node('img','');img.hidden=true;img.width=200;img.alt='微信配对二维码'
const code=input('需要时输入微信验证码');code.hidden=true
const inbox=node('div','')
async function load(){
 const data=await call('claw/inbox')
 inbox.replaceChildren()
 if(!data.items.length)node('p','暂无来稿，配对后发送文字或链接。',inbox)
 for(const item of data.items){
  const text=item.text||item.url||''
  const row=node('div',item.received_at+' · '+(text.slice(0,120)||item.kind)+' '+item.error,inbox)
  if(text)button('用作选题',()=>{if(el('topic').value.trim())throw Error('请先新建空白稿件，保留已有选题');el('topic').value=text.slice(0,120);changed();el('topic').focus()},row)
 }
}
let timer
async function pair(action){
 clearTimeout(timer)
 const state=await call('claw/'+action,action==='poll'?{code:code.value}:{})
 code.value='';code.hidden=state.status!=='need_verifycode'
 login.textContent=state.error||({connected:'已连接',scaned:'请在微信确认',need_verifycode:'请输入验证码',wait:'请扫码',expired:'已过期',disconnected:'已断开'})[state.status]||state.status
 img.hidden=!state.qr;if(state.qr)img.src=state.qr;else img.removeAttribute('src')
 if(['wait','scaned'].includes(state.status))timer=setTimeout(()=>pair('poll').catch(e=>login.textContent=e.message),2000)
 if(state.status==='connected')await load()
}
button('扫码或恢复接收',()=>pair('login'))
button('提交验证码',()=>pair('poll'))
button('断开微信',()=>pair('disconnect'))
button('刷新收件箱',load)
node('h2','按已保存版本全自动发布')
node('p','只填写需要发布的平台账号。确认后由本机发布代理按顺序执行，需保持服务运行并在浏览器登录。未核实结果请回平台查验。')
const wx=input('公众号账号全名'),red=input('小红书账号全名'),confirmText=input('输入「立即发布」确认')
const records=node('div','')
async function history(){
 const d=await call('history');records.replaceChildren()
 for(const r of d.items)node('p',[r.date,r.platform,r.account,r.title,r.status,r.receipt].join(' · '),records)
}
button('提交所选平台',async()=>{
 if(dirty||!selected||!version)throw Error('请先保存并检查预览')
 const accounts={}
 if(wx.value.trim())accounts['公众号']=wx.value.trim()
 if(red.value.trim())accounts['小红书']=red.value.trim()
 const confirm=confirmText.value;confirmText.value=''
 const result=await call('publish',{date:selected,version,accounts,confirm})
 status.textContent='已排队 '+result.queued+' 个平台，尚未确认发布。';await history()
})
button('刷新发布记录',history)
const wait=setInterval(()=>{if(key){clearInterval(wait);Promise.all([check(),history(),load()]).catch(e=>status.textContent=e.message)}},400)
setTimeout(()=>clearInterval(wait),30000)
})()

function diagnose(rows){
 const metrics=rows.filter(r=>Number.isFinite(r.metrics?.views)&&r.metrics.views>0)
 const rates=metrics.filter(r=>Number.isFinite(r.metrics.likes))
 const median=xs=>{xs.sort((a,b)=>a-b);return (xs[Math.floor(xs.length/2)]+xs[Math.floor((xs.length-1)/2)])/2}
 if(metrics.length<3)return '有播放或阅读数据的作品不足 3 条，暂不作判断。'
 const m=median(metrics.map(r=>r.metrics.views))
 if(rates.length<3)return '播放或阅读中位数 '+m+'，点赞数据不足。'
 const rate=r=>100*r.metrics.likes/r.metrics.views
 const mid=median(rates.map(rate))
 const focus=rates.filter(r=>r.metrics.views<m&&rate(r)>mid).sort((a,b)=>b.metrics.views-a.metrics.views)[0]
 return '同平台样本 '+metrics.length+' 条 · 播放或阅读中位数 '+m+' · 点赞率中位数 '+mid.toFixed(2)+'%。'+(focus?'《'+focus.title+'》点赞率 '+rate(focus).toFixed(2)+'%，但触达低于中位数。下轮保留内容方向，对照测试标题和封面。':'暂未发现低触达且高点赞率的作品。')+' 仅比较本次样本，不代表因果。'
}

window.addEventListener('load',()=>{
;(()=>{
 const id='tw'
 const target=document.querySelector('#ll-seed')
 if(!target||llDemo)return
 const key='ll.personal.preferences.v1.'+id
 const labels={brand:'品牌或门店名称',audience:'目标客户',voice:'内容风格',region:'服务区域',topic:'重点选题',competitor:'竞争品牌'}
 const section=document.createElement('section')
 target.after(section)
 function add(type,title){const e=document.createElement(type);e.textContent=title;section.append(e);return e}
 function action(title,fn){const b=add('button',title);b.type='button';b.onclick=fn}
 const fields={}
 add('strong','跨工作台共享配置 · 仅个人空间')
 const status=add('p','只共享勾选字段。下载后在其他工作台导入同一份 JSON，请勿填写密码、密钥或客户联系方式。')
 for(const [k,v] of Object.entries(labels)){
  const check=add('input','');check.type='checkbox';check.setAttribute('aria-label','共享'+v)
  const input=add('input','');input.placeholder=v;input.maxLength=120;input.setAttribute('aria-label',v)
  fields[k]={check,input}
 }
 function apply(d){
  for(const [k,f] of Object.entries(fields))f.input.value=typeof d[k]==='string'?d[k].slice(0,120):''
 }
 function collect(share=false){return Object.fromEntries(Object.entries(fields).filter(([,f])=>!share||f.check.checked).map(([k,f])=>[k,f.input.value.trim()]))}
 apply(JSON.parse(localStorage.getItem(key)||'{}'))
 function save(){localStorage.setItem(key,JSON.stringify(collect()));status.textContent='已保存到当前工作台。'}
 action('保存本机配置',save)
 action('导出选中字段',()=>{
  const data=collect(true);if(!Object.keys(data).length){status.textContent='请先勾选允许共享的字段';return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'ll.preferences.1',data})],{type:'application/json'}));a.download='刘量-共享配置.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 })
 const file=add('input','');file.type='file';file.accept='.json';file.setAttribute('aria-label','导入共享配置')
 file.onchange=async()=>{try{
  const f=file.files[0];if(!f||f.size>8192)throw Error()
  const obj=JSON.parse(await f.text());if(obj.schema!=='ll.preferences.1')throw Error()
  apply({...collect(),...obj.data});status.textContent='已填入配置，请核对后保存。'
 }catch{status.textContent='请选择工作台导出的共享配置 JSON'}}
 action('用于当前任务',()=>{
  const d=collect(),desc=Object.keys(d).filter(k=>d[k]).map(k=>labels[k]+' · '+d[k]).join('\n')
  const el=document.querySelector(({tw:'#topic',brand:'#brand',cutskills:'#brief',red:'#query',jx:'#q',edit:'#source',yx:'textarea'})[id]||'#ll-unused')
  if(!el){status.textContent='进入对应编辑区后可手动复制以下内容。';const t=add('textarea',desc);t.select();return}
  const val=id==='brand'?d.brand: ['tw','red','jx'].includes(id)?d.topic||d.brand:desc
  if(!val)return
  if(el.value&&id!=='cutskills'){status.textContent='当前输入框有内容，已保留原文。';return}
  const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')?.set
  setter.call(el,(el.value?el.value+'\n':'')+val);el.dispatchEvent(new Event('input',{bubbles:true}));el.focus()
 })
 action('清除本机配置',()=>{localStorage.removeItem(key);apply({});status.textContent='已清除当前工作台配置。'})
})()

})
