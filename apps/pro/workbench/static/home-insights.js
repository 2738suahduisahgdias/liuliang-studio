'use strict';
// The homepage reads the existing local records. It does not create tasks or change their scope.
let homeInsightScope = 'all';
let homeReturn = null;

function homeInsightBatch() {
  return collectionGroups().find(group => group.jobs.some(job => job.comment_ids?.length));
}

function homeInsightRows(batch) {
  if (homeInsightScope !== 'batch' || !batch) return state.comments || [];
  const ids = new Set(batch.jobs.map(job => job.id));
  const comments = new Set(batch.jobs.flatMap(job => job.comment_ids || []));
  return (state.comments || []).filter(c => comments.has(c.id) || (c.collection_job_ids || []).some(id => ids.has(id)));
}

function homeInsightSources(rows) {
  const sources = new Map();
  for (const c of rows) {
    if (!c.note_id) continue;
    let item = sources.get(c.note_id);
    if (!item) { item = {id:c.note_id, comments:0, demand:0}; sources.set(c.note_id,item); }
    item.comments++;
    if (['明确需求','待核实需求'].includes(c.category)) item.demand++;
  }
  return [...sources.values()].sort((a,b) => b.demand-a.demand || b.comments-a.comments).slice(0,3);
}

function homeInsights() {
  const batch = homeInsightBatch();
  if (!batch) homeInsightScope = 'all';
  const rows = homeInsightRows(batch);
  const demand = rows.filter(c => ['明确需求','待核实需求'].includes(c.category));
  const knownUsers = new Set(rows.filter(c => c.user_id).map(c => c.user_id));
  const candidates = demand.filter(c => !['不适合','已联系'].includes(c.stage)).slice().reverse().slice(0,3);
  const scoped = homeInsightScope === 'batch';
  const scopeLabel = scoped ? '本批' : '全部本地记录';
  const scopedIds = new Set(rows.map(c => c.id));
  const follow = (typeof XhsLocal === 'undefined' ? [] : XhsLocal.followupPeople(state)).filter(p => !scoped || knownUsers.has(p.user_id));
  const due = follow.filter(p => p.due || p.waiting);
  const people = (due.length ? due : follow).slice(0,3);
  const e = state.executor || {};
  const receiptIds = new Set(rows.map(c => c.id));
  const sentCount = (state.receipts || []).filter(r => r.status === 'sent' && (!scoped || receiptIds.has(r.comment_id))).length;
  const latestSearch = [...state.jobs].reverse().find(j => j.kind === 'search');
  const batchJobIds = new Set(batch?.jobs.map(j => j.id) || []);
  const waiting = state.jobs.filter(j => j.kind === 'collect' && !j.detail_only && j.status === 'waiting' && (!scoped || batchJobIds.has(j.id)));
  const uncertain = [...state.jobs].reverse().filter(j => j.status === 'uncertain' && (!scoped || batchJobIds.has(j.id) || scopedIds.has(j.target?.comment_id)));
  const localDrafts = Object.values(state.workspace_drafts || {}).filter(d => d.mode === workspaceMode && (!scoped || scopedIds.has(d.comment_id)));
  const replyCount = localDrafts.filter(d => d.channel === 'comment').length;
  const dmCount = localDrafts.filter(d => d.channel === 'dm').length;
  const categories = ['明确需求','待核实需求','待判断'].map(name => ({name,count:rows.filter(c => (c.category || '待判断') === name).length}));
  const maxCategory = Math.max(1,...categories.map(c => c.count));
  const sources = homeInsightSources(rows).filter(item => item.demand > 0);
  const metrics = [
    [homeInsightScope === 'batch' ? '已有评论的作品' : '作品',homeInsightScope === 'batch' ? new Set(rows.map(c => c.note_id).filter(Boolean)).size : state.notes.length,homeInsightScope === 'batch' ? '本批有评论记录' : '本地记录'],
    ['评论',rows.length,'原文已保存'],
    ['历史需求标记',demand.length,'未按本次目标核对'],
    ['已核验建联',sentCount,'当前范围的发送回执']
  ];
  const sections = [
    ['follow','客户待跟进',follow.length,button('打开客户','follow-up')],
    ['draft','已保存文案',replyCount+dmCount,button('查看文案','home-drafts')],
    ['collect','作品待采集',waiting.length,button('打开待采集','home-queue')],
    ['verify','结果待核实',uncertain.length,uncertain[0] ? button('查看任务','view-job',uncertain[0].id) : button('查看任务记录','tab','jobs')]
  ];
  const recent = [...state.jobs].reverse().filter(j => j.status !== 'cancelled' && (!scoped || batchJobIds.has(j.id))).slice(0,3);
  const batchGoal = batch?.jobs.map(j => j.task_instruction).find(Boolean);
  return `<div class="home-dashboard">
    <section class="home-start" aria-labelledby="home-start-title">
      <div class="home-start-head"><div><p class="home-kicker">工作台 · ${homeInsightScope === 'batch' ? '最近采集批次' : '全部本地记录'}</p><h2 id="home-start-title">先找机会，再跟进客户</h2><p>搜索作品、查看评论线索，或继续上次的跟进。</p></div><span class="home-executor ${e.connected ? 'is-connected' : ''}">${e.connected ? '浏览器已连接' : '浏览器未连接'}</span></div>
      <div class="home-find"><div class="home-find-title"><h3>查找作品</h3>${latestSearch ? button('查看上次搜索结果','home-search-result',latestSearch.id) : ''}</div>${worksSearchInputs()}</div>
      ${!e.connected ? `<p class="home-connection-help">搜索需要浏览器执行器连接。${button('连接设置','tab','settings')}<a href="/help#connection">查看配对说明</a></p>` : ''}
    </section>

    <div class="home-scope" role="group" aria-label="首页数据范围"><span>本次查看范围</span><button data-action="home-insight-scope" data-id="all" aria-pressed="${homeInsightScope === 'all'}">全部本地记录</button>${batch ? `<button data-action="home-insight-scope" data-id="batch" aria-pressed="${homeInsightScope === 'batch'}">最近采集批次 · ${esc(collectionSubject(batch))}</button>` : ''}</div>
    ${scoped ? `<p class="home-scope-note">本批目标：${esc(batchGoal || '未记录')}。历史客户分类尚未按此目标重新判断，以下需求标记均待核对。</p>` : '<p class="home-scope-note">全部本地记录包含不同业务目标；历史需求分类不能直接当作当前目标的匹配结论。</p>'}
    <div class="home-action-grid">
      <section class="home-action-area" aria-labelledby="home-opportunity-heading"><div class="home-section-head"><div><p class="home-kicker">01 / 发现</p><h2 id="home-opportunity-heading">需要核对的需求评论</h2></div>${button('打开客户列表','tab','leads')}</div>
      <p class="home-section-note">${scopeLabel} · 历史需求标记，是否匹配本次目标待核对。点开原话后再决定跟进。</p>
      <div class="home-action-list">${candidates.map(c => {const n = note(c.note_id);return `<article class="home-opportunity"><div class="home-opportunity-top"><strong>${esc(c.user || '昵称未记录')}</strong><span>待按目标核对</span></div><p>${esc(c.text || '图片评论，正文未记录')}</p><small>${esc(n?.title || '来源作品未记录')} · 历史分类：${esc(c.category)}</small>${button('看原评论','home-open-lead',c.id)}</article>`;}).join('') || `<p class="home-empty">${rows.length ? '当前范围没有历史需求标记待处理。' : '当前范围还没有评论。'}</p>`}</div></section>
      <section class="home-action-area" aria-labelledby="home-follow-heading"><div class="home-section-head"><div><p class="home-kicker">02 / 跟进</p><h2 id="home-follow-heading">今天该跟进谁</h2></div>${button('查看所有跟进','follow-up')}</div>
      <p class="home-section-note">${due.length ? `${scopeLabel}中，${due.length} 位待我回复或已到跟进时间` : `${scopeLabel}中暂无今日到期；下面显示待处理客户`}</p>
      <div class="home-action-list">${people.map(p => {const c = [...state.comments].reverse().find(item => item.user_id === p.user_id);const detail = p.follow?.next_step || p.follow?.status || (p.legacy ? '历史跟进记录' : '待跟进');return `<article class="home-person"><div><strong>${esc(p.name)}</strong><small>${esc(detail)}${p.follow?.due ? ' · ' + esc(readableTime(p.follow.due)) : ''}</small></div>${c ? button('继续处理','home-open-lead',c.id) : button('查看客户','follow-up')}</article>`;}).join('') || '<p class="home-empty">还没有待跟进客户。采集评论后可在客户页记录下一步。</p>'}</div></section>
    </div>

    <section class="home-insights" aria-labelledby="home-insights-heading"><div class="home-section-head"><div><p class="home-kicker">03 / 回看</p><h2 id="home-insights-heading">数据洞察</h2><p class="home-section-note">只统计已存本地数据；保存文案不算已建联，未记录到店不推算转化。</p></div>${button('看战绩依据','market-nav','results')}</div>
      <div class="home-metrics">${metrics.map(([name,value,description]) => `<div><span>${name}</span><strong>${value}</strong><small>${description}</small></div>`).join('')}</div>
      <div class="home-insight-grid"><div><h3>历史需求分类 · ${scopeLabel}</h3><p class="home-section-note">${rows.length} 条评论中，${knownUsers.size} 位用户有稳定 ID；分类未按当前目标重新判断。</p>${categories.map(item => `<button class="home-insight-row" data-action="home-insight-category" data-id="${esc(item.name)}"><span>${esc(item.name)}</span><span class="home-insight-track"><i style="width:${Math.max(2, Math.round(item.count/maxCategory*100))}%"></i></span><strong>${item.count}</strong></button>`).join('')}${button('查看原始评论库','tab','library')}</div><div><h3>哪些作品有历史需求标记</h3>${sources.map(item => `<div class="home-source"><div><strong>${esc(note(item.id)?.title || '作品标题未记录')}</strong><small>${item.demand} 条历史标记待核对 · 共 ${item.comments} 条评论</small></div>${button('看评论','home-insight-source',item.id)}</div>`).join('') || '<p class="home-empty">当前范围还没有作品被标记为历史需求。</p>'}${batch ? button('查看最近批次线索','workspace-batch-lead',batch.id) : ''}</div></div>
    </section>

    <section class="home-workflow" aria-labelledby="home-next-heading"><div class="home-section-head"><div><p class="home-kicker">04 / 继续 · ${scopeLabel}</p><h2 id="home-next-heading">接着做</h2></div>${button('全部任务记录','tab','jobs')}</div><div class="home-workflow-grid">${sections.map(([id,label,count,action]) => `<div><span>${label}</span><strong>${count}</strong>${action}</div>`).join('')}</div><div class="home-route-links">${button('看商机门店','market-nav','market')}${button('看竞争评论','market-nav','capture')}${button('看战绩依据','market-nav','results')}</div><div class="home-recent-jobs">${recent.map(j => `<div><span><strong>${esc(jobSubject(j) || taskName(j))}</strong><small>${esc(status[j.status] || j.status)}</small></span>${button('详情','view-job',j.id)}</div>`).join('') || '<p class="home-empty">当前范围还没有执行记录。</p>'}</div></section>
  </div>`;
}

overview = homeInsights;
const homeLeadsBeforeInsights = leads;
leads = function() {
  const base = homeLeadsBeforeInsights();
  return homeReturn && leadDetailId === homeReturn.id
    ? `<div class="home-return">${button('返回工作台','home-return')}<span>已打开原评论；返回后保持首页原来的位置。</span></div>` + base
    : base;
};

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target || !['home-insight-scope','home-insight-category','home-insight-source','home-open-lead','home-return'].includes(target.dataset.action)) return;
  event.preventDefault(); event.stopImmediatePropagation();
  const {action,id} = target.dataset;
  if (action === 'home-insight-scope') { homeInsightScope = id; render(); document.querySelector(`[data-action="home-insight-scope"][data-id="${id}"]`)?.focus({preventScroll:true}); return; }
  if (action === 'home-return') { const scroll=homeReturn?.scroll || 0; homeReturn=null; tab='overview'; render(); requestAnimationFrame(() => window.scrollTo(0,scroll)); return; }
  if (action === 'home-insight-category' || action === 'home-insight-source') {
    Object.assign(filter,{q:'',category:action === 'home-insight-category' ? id : '全部',stage:'全部',region:'全部地区',time:'全部时间',source:action === 'home-insight-source' ? id : '全部笔记',collectionBatch:homeInsightScope === 'batch' ? homeInsightBatch()?.id || '' : '',collectionJob:'',replyProgress:'全部',dmProgress:'全部',dedupe:false});
    homeReturn=null; leadDetailId=''; leadPage=1; tab='leads'; render(); return;
  }
  const c=comment(id); if (!c) {notice('这条评论已不在本地记录中，请刷新结果。');return;}
  homeReturn={id,scroll:window.scrollY}; marketReturn=null;
  Object.assign(filter,{q:'',category:'全部',stage:'全部',region:'全部地区',time:'全部时间',source:c.note_id || '全部笔记',collectionBatch:homeInsightScope === 'batch' ? homeInsightBatch()?.id || '' : '',collectionJob:'',replyProgress:'全部',dmProgress:'全部',dedupe:false});
  activeCollectionIds = new Set(((homeInsightScope === 'batch' ? homeInsightBatch()?.jobs : []) || []).map(job => job.id));
  contactFilter='全部'; leadPage=XhsLocal.pageFor(leadRows(),id,leadPageSize); leadDetailId=id; leadFilterKey=JSON.stringify(filter); tab='leads'; render();
  $('#lead-detail-heading')?.focus({preventScroll:true});
},true);

/* LL_STUDIO_V2_START */
;(function createBar(){
  'use strict'
  const config = {"id": "pro", "name": "雷达", "home": "https://llmseeding.cn/", "localLinks": [["hub", "内容营销中心", "http://127.0.0.1:17865/"], ["edit", "剪辑室", "http://127.0.0.1:8867/"], ["yx", "映序", "http://127.0.0.1:8765/library/director"], ["jx", "镜寻", "http://127.0.0.1:17864/"], ["tw", "图文", "http://127.0.0.1:17638/"], ["brand", "品牌洞察", "http://127.0.0.1:8794/"], ["pro", "雷达", "http://127.0.0.1:8793/"], ["red", "雷达 · 免费版", "http://127.0.0.1:8795/"], ["cutskills", "Skills", "http://127.0.0.1:17867/"]], "localHome": "http://127.0.0.1:17865/"}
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
