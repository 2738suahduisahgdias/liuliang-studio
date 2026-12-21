'use strict';
// 从品牌研究工作台分离的原始评论统计、筛选、明细、双组对照和导出。
const $=s=>document.querySelector(s);
const root=$('#report');
let context,data,items,TOPICS,EMOTIONS,EXPRESSIONS,scope,filters,page,compareBy='topic';
const colors={'认可':'#ffb45f','正负混合':'#c49a84','担忧':'#e98366','质疑':'#bcb2e7','不满':'#ff9c9c','中性':'#9fc8ff','不明确':'#a1a1aa','未标注':'#94949c'};
const im=()=>items;
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const note=id=>data.notes.find(n=>n.id===id);
const scoped=()=>data.comments.filter(c=>scope.has(c.note_id));
const consumers=()=>scoped().filter(c=>!c.is_author);
const analyzed=()=>consumers().map(c=>im().get(c.id)).filter(Boolean);
const rows=()=>scoped().filter(c=>{const x=im().get(c.id);return (!filters.q||(c.text+' '+c.user+' '+x.subject).includes(filters.q))&&(filters.note==='all'||c.note_id===filters.note)&&(filters.role==='all'||(filters.role==='author'?c.is_author:!c.is_author))&&(filters.topic==='all'||x.topics.includes(filters.topic))&&(filters.emotion==='all'||x.emotion===filters.emotion)&&(filters.expression==='all'||x.expression===filters.expression);});
const count=(xs,key,val)=>xs.filter(x=>x[key]===val).length;
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';
const label=(text,type='')=>`<span class="rx-tag ${type}">${E(text)}</span>`;
const option=(values,selected)=>values.map(v=>`<option value="${E(v)}" ${selected===v?'selected':''}>${E(v)}</option>`).join('');
function kpis(){const cs=scoped(),us=consumers(),ids=new Set(us.filter(c=>Boolean(c.user_id)).map(c=>c.user_id));const missing=us.filter(c=>!Boolean(c.user_id)).length;return `<div class="rx-kpis">${[['导入评论',cs.length,'含作者回复','all'],['消费者评论',us.length,'分析分布的分母','consumer'],['作者上下文',cs.length-us.length,'不计消费者情绪','author'],['去重用户标识',ids.size,missing?`${missing} 条无用户标识`:'按导入的用户列去重','consumer']].map(([t,n,s,k])=>`<button data-rx="role" data-id="${k}"><span>${t}</span><strong>${n}</strong><small>${s}</small></button>`).join('')}</div>`;}
function bars(values,type){const xs=analyzed(),den=xs.length;return `<div class="rx-bars">${values.map(v=>{const n=type==='topic'?xs.filter(x=>x.topics.includes(v)).length:count(xs,'emotion',v);return `<button class="rx-bar-row" data-rx="drill" data-kind="${type}" data-id="${E(v)}"><span>${E(v)}</span><div class="rx-bar-track"><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${den?100*n/den:0}" height="10" fill="${type==='emotion'?colors[v]:'#ffb45f'}"/></svg></div><b>${n}</b><small>${pct(n,den)}</small></button>`;}).join('')}</div>`;}
function filterBar(){return `<div class="rx-filters"><label class="rx-query">搜索评论或匿名编号<input id="rx-query" placeholder="输入评论关键词" value="${E(filters.q)}"></label><label>帖子<select data-filter="note"><option value="all">全部所选帖子</option>${data.notes.filter(n=>scope.has(n.id)).map(n=>`<option value="${n.id}" ${filters.note===n.id?'selected':''}>${E(n.title)}</option>`).join('')}</select></label><label>角色<select data-filter="role">${[['all','全部角色'],['consumer','消费者'],['author','作者回复']].map(([v,t])=>`<option value="${v}" ${filters.role===v?'selected':''}>${t}</option>`).join('')}</select></label><label>议题<select data-filter="topic"><option value="all">全部议题</option>${option(TOPICS,filters.topic)}</select></label><label>情绪<select data-filter="emotion"><option value="all">全部情绪</option>${option(EMOTIONS,filters.emotion)}</select></label><label>表达性质<select data-filter="expression"><option value="all">全部表达</option>${option(EXPRESSIONS,filters.expression)}</select></label><button data-rx="clear">清除筛选</button></div>`;}
function table(){const rs=rows(),pages=Math.max(1,Math.ceil(rs.length/10));page=Math.min(page,pages);return `<div class="rx-section-head"><p><strong>${rs.length}</strong> 条符合筛选 / 当前范围 ${scoped().length} 条</p><button data-rx="csv" ${rs.length?'':'disabled'}>导出当前明细 CSV</button></div><div class="rx-table-wrap"><table class="rx-comments-table"><thead><tr><th>用户 / 角色</th><th>原评论</th><th>所属帖子</th><th>议题 / 情绪</th><th>表达性质</th><th>沟通判断</th><th></th></tr></thead><tbody>${rs.slice((page-1)*10,page*10).map(c=>{const x=im().get(c.id);return `<tr><td><strong>${E(c.user||'身份待补')}</strong><small>${c.is_author?'作者回复':'消费者'}</small></td><td><span class="rx-clamp">${E(c.text)}</span></td><td><span class="rx-clamp">${E(note(c.note_id).title)}</span></td><td>${label(x.primary_topic)}${label(x.emotion)}</td><td>${E(x.expression)}</td><td>${E(x.route)}</td><td><button data-rx="comment" data-id="${E(c.id)}">查看并标注</button></td></tr>`;}).join('')||'<tr><td colspan="7" class="rx-empty">没有匹配评论。可清除筛选或调整范围。</td></tr>'}</tbody></table></div><div class="rx-pagination"><span>原始导入顺序 · 第 ${page}/${pages} 页</span><button data-rx="prev" ${page===1?'disabled':''}>上一页</button><button data-rx="next" ${page===pages?'disabled':''}>下一页</button></div>`;}
function dataView(){return `<section class="rx-panel"><div class="rx-section-head"><div><h3>评论数据明细</h3><p class="rx-caption">标注来自导入表或手动选择。作者回复可查看，但不进入消费者分布统计。</p></div></div>${filterBar()}<div id="rx-data-results">${table()}</div></section>`;}
function comparison(){const groups=data.comparison_groups|| (data.notes.length===2?{a:[data.notes[0].id],b:[data.notes[1].id]}:{});if(!groups.a?.length||!groups.b?.length)return '<section class="rx-panel rx-empty"><h3>尚未设置两组对比</h3><p>在“调整研究范围”中选择A/B两组作品，每组可以是一篇或多篇。</p></section>';const gs=[['A',groups.a],['B',groups.b]],values=compareBy==='topic'?TOPICS:compareBy==='emotion'?EMOTIONS:EXPRESSIONS.filter(x=>x!=='作者回应');const cs=ids=>data.comments.filter(c=>ids.includes(c.note_id)&&!c.is_author),get=(ids,val)=>cs(ids).map(c=>im().get(c.id)).filter(x=>compareBy==='topic'?x.topics.includes(val):x[compareBy]===val).length;return `<div class="rx-compare-intro">${gs.map(([name,ids])=>`<div><span class="rx-eyebrow">${name}组 · ${ids.length}篇</span>${ids.map(id=>`<p><button class="rx-text-button" data-rx="note" data-id="${id}">${E(note(id)?.title||id)}</button></p>`).join('')}<p>${cs(ids).length}条消费者评论</p></div>`).join('')}</div><section class="rx-panel"><div class="rx-section-head"><h3>相同维度，逐项对照</h3><div class="rx-segments">${[['topic','议题'],['emotion','情绪'],['expression','表达性质']].map(([v,t])=>`<button data-rx="metric" data-id="${v}" aria-pressed="${compareBy===v}">${t}</button>`).join('')}</div></div><div class="rx-table-wrap"><table><thead><tr><th>维度</th><th>A组 · 条数/分母</th><th>B组 · 条数/分母</th></tr></thead><tbody>${values.map(v=>`<tr><th>${E(v)}</th>${gs.map(([,ids])=>`<td>${get(ids,v)}/${cs(ids).length} · ${pct(get(ids,v),cs(ids).length)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="rx-caption">按各组导入的消费者评论统计，不代表全平台用户。</p></section>`;}
function exportCsv(){
 const qs=v=>{let s=String(v??'');if(/^\s*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const lines=[['用户','角色','原评论','帖子标题','评论ID','主议题','全部议题','情绪','表达性质','沟通判断'],...rows().map(c=>{const x=im().get(c.id);return [c.user,c.is_author?'作者回复':'消费者',c.text,note(c.note_id).title,c.id,x.primary_topic,x.topics.join('、'),x.emotion,x.expression,x.route];})];const blob=new Blob(['\ufeff'+lines.map(r=>r.map(qs).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=(data.brand||'品牌')+'-当前筛选评论.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function clearFilters(){filters={q:'',note:'all',role:'all',topic:'all',emotion:'all',expression:'all'};page=1}

const llKey='ll.sandbox.brand',llDemo=Number(location.port)===Number('__LL_PORT__')
function llBar(reset,extra=''){
 const b=document.getElementById('ll-seed')||document.body.insertBefore(document.createElement('div'),document.body.firstChild)
 b.style.cssText='padding:10px;display:flex;gap:9px;flex-wrap:wrap;align-items:center;font:14px system-ui;position:relative;z-index:5;flex:none;grid-column:1/-1'
 b.innerHTML=(llDemo?'脱敏演示 · 修改仅保存在本机 <button type="button" id="ll-reset">恢复演示数据</button>':'个人空间')+'<button type="button" id="ll-mode">'+(llDemo?'使用我的数据':'体验演示数据')+'</button>'+(llDemo?extra:'')
 b.querySelector('#ll-mode').onclick=()=>{location.href='http://127.0.0.1:'+(Number('__LL_PORT__')+(llDemo?10000:0))+'/'}
 if(llDemo)b.querySelector('#ll-reset').onclick=async e=>{try{await reset();location.reload()}catch(err){e.target.textContent='恢复失败 · 重试'}}
}

const llBase=llDemo?'/demo':''
llBar(()=>api('reset',{}))
async function api(path,body){
 const r=await fetch(llBase+'/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':context.key},body:JSON.stringify(body)}:{});
 const v=await r.json();if(!r.ok)throw Error(v.error);return v;
}
function fail(e){$('#status').textContent=e.message}
function bind(value){
 data=value;items=new Map(data.items.map(x=>[x.id,x]));scope=new Set(data.notes.map(n=>n.id));
 $('#status').textContent='已保存到本机 · '+data.brand;
}
function compare(){
 const a=$('#a').value,b=$('#b').value;
 if(a===b){$('#vs').textContent='请选择两篇不同的帖子。';return}
 data.comparison_groups={a:[a],b:[b]};$('#vs').innerHTML=comparison();
}
function render(){
 const opts=data.notes.map(n=>`<option value="${n.id}">${E(n.title)}</option>`).join('');
 root.innerHTML=`<h2>${E(data.brand)}</h2>${kpis()}<div class="charts"><section class="rx-panel"><h3>议题分布</h3>${bars(TOPICS,'topic')}</section><section class="rx-panel"><h3>情绪分布</h3>${bars(EMOTIONS,'emotion')}</section></div>
 ${data.notes.length>1?`<details class="rx-panel"><summary>对比两篇帖子</summary><div class="pair"><label>帖子 A<select id="a">${opts}</select></label><label>帖子 B<select id="b">${opts}</select></label></div><div id="vs"></div></details>`:''}
 ${dataView()}`;
 if($('#b')){$('#b').selectedIndex=1;compare()}
}
async function list(id){
 context=await api('index');TOPICS=context.topics;EMOTIONS=context.emotions;EXPRESSIONS=context.expressions;
 const menu=$('#studies');menu.replaceChildren(new Option('选择研究',''));
 for(const s of context.studies)menu.add(new Option(s.brand+' · '+s.updated_at.slice(0,16).replace('T',' '),s.study_id));
 if(!context.studies.length)return;
 menu.value=id||context.studies[0].study_id;
 const value=await api('study/'+menu.value);
 bind(value);clearFilters();render();$('#import-box').open=false;
}
$('#studies').onchange=e=>{if(e.target.value)list(e.target.value).catch(fail)};
$('#upload').onsubmit=async e=>{
 e.preventDefault();
 const file=$('#csv').files[0];
 try{
  if(file.size>8000000)throw Error('请选择 8 MB 以内的 CSV 文件');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  const v=await api('import',{brand:$('#brand').value,csv:text});
  await list(v.study_id);e.target.reset();
 }catch(error){fail(error)}
};
function rebuild(){
 page=1;
 $('.rx-filters').outerHTML=filterBar();
 $('#rx-data-results').innerHTML=table();
}
root.oninput=e=>{if(e.target.id==='rx-query'){filters.q=e.target.value.trim();page=1;$('#rx-data-results').innerHTML=table()}};
root.onchange=e=>{
 if(e.target.dataset.filter){filters[e.target.dataset.filter]=e.target.value;page=1;$('#rx-data-results').innerHTML=table()}
 if(e.target.id==='a'||e.target.id==='b')compare();
};
const dialog=$('#editor');
root.onclick=e=>{
 const b=e.target.closest('button[data-rx]');if(!b)return;
 const {rx:a,id,kind}=b.dataset;
 if(a==='comment'){
  const c=data.comments.find(r=>r.id===id),x=items.get(id);
  dialog.dataset.id=id;
  $('#quote').textContent=c.text;
  for(const [k,options] of Object.entries({primary_topic:TOPICS,emotion:EMOTIONS,expression:c.is_author?['作者回应']:EXPRESSIONS.filter(t=>t!=='作者回应'),route:context.routes})){
   $('#'+k).innerHTML=option(options,x[k]);
  }
  $('#editor-error').textContent='';dialog.showModal();return;
 }
 if(a==='csv'){exportCsv();return}
 if(a==='metric'){compareBy=id;compare();return}
 if(a==='prev'||a==='next'){page+=a==='next'?1:-1;$('#rx-data-results').innerHTML=table();return}
 clearFilters();
 if(a==='note')filters.note=id;
 if(a==='role')filters.role=id;
 if(a==='drill'){filters[kind]=id;filters.role='consumer'}
 rebuild();$('.rx-filters').scrollIntoView({block:'center'});
};
$('#cancel').onclick=()=>dialog.close();
$('#labels').onsubmit=async e=>{
 e.preventDefault();
 try{
  const payload={study_id:data.study_id,revision:data.revision,id:dialog.dataset.id};
  for(const k of ['primary_topic','emotion','expression','route'])payload[k]=$('#'+k).value;
  const current=$('#vs')?[$('#a').value,$('#b').value,$('#vs').closest('details').open]:null;
  bind(await api('annotate',payload));render();
  if(current){$('#a').value=current[0];$('#b').value=current[1];$('#vs').closest('details').open=current[2];compare()}
  dialog.close();$('#rx-data-results').scrollIntoView({block:'center'});
 }catch(error){$('#editor-error').textContent=error.message}
};
list().catch(fail);

/* 刘量 Studio · 公共工作台导航 */
;(function createBar(){
  'use strict'
  const config = {"id": "brand", "name": "刘量 · 品牌声量监测与竞争对手洞察系统", "home": "https://llmseeding.cn/", "localHome": "http://127.0.0.1:17866/", "localLinks": [["edit", "刘量 · AI 智能视频剪辑工作台", "http://127.0.0.1:8867/"], ["yx", "刘量 · AI 导演工作台与视频特效动效素材库", "http://127.0.0.1:8765/library/director"], ["jx", "刘量 · 镜寻 AI 视频素材管理与智能选片系统", "http://127.0.0.1:17864/"], ["tw", "刘量 · 图文运营工作台", "http://127.0.0.1:17638/"], ["brand", "刘量 · 品牌声量监测与竞争对手洞察系统", "http://127.0.0.1:8794/"], ["red", "刘量 · 获客雷达免费版｜小红书市场调研与客户需求分析工具", "http://127.0.0.1:8795/"], ["cutskills", "刘量 · AI 视频制作与场景化剪辑技能库", "http://127.0.0.1:17867/"]]}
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

;;(()=>{
const [id,steps,example]=["brand", ["准备 UTF-8 CSV，保留帖子标题、原评论两列。", "输入品牌，导入文件后选择两篇笔记对照。", "筛选议题、修订标注，导出当前结果。"], "打开喜纯历史研究，按议题标注或比较竞品。"]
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
 const entries=[{"brand": "喜纯", "notes": 41, "comments": 25, "median_likes": 53.0, "like_samples": 40, "co_mentions": 0, "status": "含两篇的评论"}, {"brand": "固本堂", "notes": 3, "comments": 0, "median_likes": 6, "like_samples": 3, "co_mentions": 0, "status": "未采集评论"}, {"brand": "老金磨方", "notes": 5, "comments": 0, "median_likes": 31, "like_samples": 5, "co_mentions": 0, "status": "未采集评论"}]
 add('p',"品牌库中各自搜索结果的可用样本，仅描述已采笔记。竞品未采评论，不能比较购买意向或推算市场份额。")
 const summary=add('p','')
 for(const v of entries)add('button','对照 '+v.brand,()=>{summary.textContent=[entries[0],v].filter((x,i,a)=>a.indexOf(x)===i).map(x=>x.brand+' · 笔记 '+x.notes+' · 评论 '+x.comments+' · 点赞中位数 '+(x.median_likes??'—')).join(' / ')})
}

})()


window.addEventListener('load',()=>{
;(()=>{
 const id='brand'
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
