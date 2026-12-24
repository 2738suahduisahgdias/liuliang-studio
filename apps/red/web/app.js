'use strict';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={queued:'等待执行',running:'正在读取',partial:'部分完成',done:'已完成',failed:'读取失败',verification:'需要验证',cancelled:'已取消'};
const features=[
 ['按目标找作品','说清想找谁，先看关键词和搜索条件，再开始搜。','例如输入「找杭州想做肩颈放松的人」，先核对关键词、篇数、排序和发布时间。','在作品页看本轮结果。点击网页给出的推荐词可以继续搜，之后还能从搜索历史找回这一批作品。'],
 ['选作品、分批读评论','勾选值得看的帖子，同一批评论可以一起回查。','浏览作品卡时可单独补全点赞、评论和收藏数，再决定哪些值得读评论。','把选中的作品加入待采集队列，设置每篇评论上限。采完点「查看本批线索」，可按批次或单篇看读到的评论。'],
 ['筛线索、记跟进','找出问过价格、地址或预约方式的人，接着上一次沟通往下聊。','先选批次和作品，再按地区、客户分类、评论回复进度或私信进度筛选；点评论可回看原话和原帖。','在同一用户的沟通时间线记录对方的回应、下次跟进时间。预约或到店后，由经办人更新跟进记录。'],
 ['拟评论回复和私信','AI 结合原帖、对方的评论和本次沟通目的拟稿。','选「首次回应」或后续跟进目的，可以单条拟稿，也可以批量生成，再逐条编辑、保存或复制。','公开回复对应原评论，私信对应用户。要发送时先核对账号、对象和正文，确认后在任务回执里看结果。'],
 ['参考热门作品做内容','一键克隆保存原始素材，再编辑自己的标题、正文和配图。','图文作品保留原文和图片；视频作品走视频下载流程。已克隆的作品可以在克隆列表中再次打开。','按配置使用 AI 改写文案或生成图片。准备好后可将内容填入小红书创作页，由本人检查并发布。'],
 ['按目标分析评论','同一批评论，既能找潜在客户，也能分析用户对产品的顾虑。','为分析批次填写「这次想找谁、解决什么需求」。评论原意和是否符合本次目标分开记录。','例如把想预约的提问和普通感想分开，或查看某个产品的购买顾虑。可回查判断依据、评论原话和来源作品。'],
 ['查看同一用户的历史','把一个人在不同帖子里的发帖和评论放在同一份本地档案里。','按平台用户 ID 关联记录。点开档案可查发过哪些作品、在哪些作品下评论过，以及属地的来源和观察时间。','用标签、阶段和内部备注保存你的判断，下次跟进时仍可回到原帖核对。'],
 ['核对账号和任务结果','查看哪个账号在执行、任务停在哪一步，以及是否有发送回执。','账号页可看浏览器插件连接状态，配置拟稿模型和图像服务。','任务记录区分排队、执行、失败和结果待核实；可查看失败原因，并对支持恢复或重试的任务继续处理。'],
 ['手机查看和安排任务','同一 Wi-Fi 下配对电脑，用手机看进度、查结果。','扫描工作台二维码完成配对，手机可查看已有作品、评论、客户资料和任务记录。','手机发起支持的任务，由电脑上的工作台和插件执行，结果同步回手机。']
];
let tasks=[], paired=false,online=false,activeId='',signature='',page=1;
const filters='<label>查找任务<input id="query" placeholder="输入关键词或作品标题"></label><label>状态<select id="filter"><option value="">全部状态</option>'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><span id="total"></span>';
const panel=document.querySelector('.panel');
panel.innerHTML='<div class="tools">'+filters+'</div><div id="list"></div><div id="pages" class="actions"></div>';
const time=t=>new Date(t*1000).toLocaleString('zh-CN',{hour12:false});
const kind=t=>t.kind==='search'?'作品搜索':'原帖评论';
const stateBadge=t=>'<span class="status" data-state="'+esc(t.state)+'">'+esc(labels[t.state]||t.state)+'</span>';
function list(){
 const text=$('#query').value.trim().toLowerCase(), state=$('#filter').value;
 const rows=tasks.filter(t=>(!state||t.state===state)&&t.query.toLowerCase().includes(text));
 $('#total').textContent=rows.length+' 个任务';
 const pages=Math.max(1,Math.ceil(rows.length/20));page=Math.min(page,pages);
 const empty=tasks.length?'<h2>没有匹配的任务</h2><p>换一个关键词或状态试试。</p>':'<h2>还没有 Agent 任务</h2><p>把下面这句话发给已安装研究 Skill 的 Agent。</p><p class="sample">帮我搜「滨江周末放松」，列出 10 篇作品。</p><p>任务提交后会自动出现在这里。</p>';
 $('#list').innerHTML=rows.length?rows.slice((page-1)*20,page*20).map(t=>'<div class="row"><div><b>'+esc(t.query)+'</b><small>'+kind(t)+' · '+time(t.created)+'</small></div>'+stateBadge(t)+'<span>已读 '+t.count+' / '+t.target+'</span><button data-task="'+t.id+'">查看任务</button></div>').join(''):'<div class="empty">'+empty+'</div>';
 $('#pages').innerHTML=pages>1?'<button data-page="-1" '+(page===1?'disabled':'')+'>上一页</button><span>'+page+' / '+pages+'</span><button data-page="1" '+(page===pages?'disabled':'')+'>下一页</button>':'';
}
function route(){
 const pro=location.hash==='#pro';$('#pro').hidden=!pro;$('#tasks').hidden=pro;
 document.querySelectorAll('nav a').forEach(a=>a.setAttribute('aria-current',a.hash===(pro?'#pro':'#tasks')?'page':'false'));
}
function modal(title,content){
 $('#dialog-title').textContent=title;$('#detail').innerHTML=content;
 if(!$('#dialog').open)$('#dialog').showModal();
}
async function connect(){
 activeId='';modal('连接社区插件','<p>正在读取本机安装位置…</p>');
 try{
  const setup=await read('/api/setup');
  if(!$('#dialog').open||$('#dialog-title').textContent!=='连接社区插件')return;
  modal('连接社区插件','<p>'+ (online?'插件在线':paired?'已配对，等待 Chrome 上线':'尚未配对') +'</p><ol><li>把下面的提示交给本机 Agent。</li><li>在 Chrome 扩展管理页开启开发者模式，点「加载已解压的扩展程序」，选择下面的目录。</li><li>将 Agent 给出的一次性配对码粘贴到插件弹窗，并在同一浏览器资料中登录小红书。</li></ol><p>插件目录<br><code>'+esc(setup.extension)+'</code></p><p>给 Agent 的提示</p><p id="agent-prompt" class="sample">请读取 '+esc(setup.skill)+'，首次使用时运行配对命令。我提出小红书调研任务时，用这个 Skill 执行并返回任务链接和结果。</p><button id="copy-prompt">复制 Agent 提示</button><span role="status" id="copied"></span>');
 }catch(e){modal('连接社区插件','<p>'+esc(e.message)+'</p>')}
}

const llKey='ll.sandbox.red',llDemo=false/*LL_EXAMPLE*/
function llBar(reset,extra=''){
 const b=document.getElementById('ll-seed')||document.body.insertBefore(document.createElement('div'),document.body.firstChild)
 b.style.cssText='padding:10px;display:flex;gap:9px;flex-wrap:wrap;align-items:center;font:14px system-ui;position:relative;z-index:5;flex:none;grid-column:1/-1'
 b.innerHTML=(llDemo?'脱敏演示 · 修改仅保存在本机 <button type="button" id="ll-reset">恢复演示数据</button>':'个人空间')+'<button type="button" id="ll-mode">'+(llDemo?'使用我的数据':'体验演示数据')+'</button>'+(llDemo?extra:'')
 b.querySelector('#ll-mode').onclick=()=>{location.href='http://127.0.0.1:'+(Number(location.port)+(llDemo?-10000:10000))+'/'}
 if(llDemo)b.querySelector('#ll-reset').onclick=async e=>{try{await reset();location.reload()}catch(err){e.target.textContent='恢复失败 · 重试'}}
}

const llTasks=[{"task": {"id": "sample0", "kind": "comments", "query": "医 · 脱敏批次 1", "created": 1796195040, "state": "partial", "count": 7, "target": 8}, "rows": [{"title": "评论1 · 已隐藏原文"}, {"title": "评论2 · 怎么"}, {"title": "评论3 · 已隐藏原文"}, {"title": "评论4 · 医生"}, {"title": "评论5 · 预约 / 哪里"}, {"title": "评论6 · 医生"}, {"title": "评论7 · 挂号"}]}, {"task": {"id": "sample1", "kind": "search", "query": "医 · 脱敏批次 2", "created": 1796194440, "state": "done", "count": 3, "target": 3}, "rows": [{"title": "笔记1 · 中医馆 / 中医 / 医馆"}, {"title": "笔记2 · 已隐藏原文"}, {"title": "笔记3 · 已隐藏原文"}]}, {"task": {"id": "sample2", "kind": "search", "query": "医 · 脱敏批次 3", "created": 1796194440, "state": "done", "count": 5, "target": 5}, "rows": [{"title": "笔记1 · 中医馆 / 中医 / 医馆"}, {"title": "笔记2 · 中医馆 / 中医 / 医馆"}, {"title": "笔记3 · 中医馆 / 中医 / 医馆"}, {"title": "笔记4 · 义诊"}, {"title": "笔记5 · 中医馆 / 中医 / 医馆"}]}, {"task": {"id": "sample3", "kind": "search", "query": "医 · 脱敏批次 4", "created": 1796193900, "state": "done", "count": 8, "target": 8}, "rows": [{"title": "笔记1 · 已隐藏原文"}, {"title": "笔记2 · 已隐藏原文"}, {"title": "笔记3 · 已隐藏原文"}, {"title": "笔记4 · 已隐藏原文"}, {"title": "笔记5 · 中医馆 / 中医 / 医馆"}, {"title": "笔记6 · 已隐藏原文"}, {"title": "笔记7 · 中医馆 / 中医 / 医馆"}, {"title": "笔记8 · 已隐藏原文"}]}]
llBar(()=>localStorage.removeItem(llKey+'.picks'))
async function read(url){
 if(llDemo&&url==='/api/tasks')return {tasks:llTasks.map(t=>t.task),paired:false,online:false}
 if(llDemo&&url.startsWith('/api/tasks/'))return llTasks.find(t=>url.endsWith('/'+t.task.id))
const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('读取失败，请检查本地工作台是否运行。');return r.json()}
const exportMessages=new Map();
async function detail(id){
 activeId=id;const {task:t,rows,folder}=await read('/api/tasks/'+id);if(activeId!==id)return;

 if(llDemo){
  const box=document.getElementById('ll-results')||document.createElement('section')
  box.id='ll-results';panel.append(box)
  const selected=new Set(JSON.parse(localStorage.getItem(llKey+'.picks')||'[]'))
  box.innerHTML='<h3>'+esc(t.query)+' · 原文只保留命中词</h3><input placeholder="筛选关键词"><button>导出已选记录</button><div></div>'
  const q=box.querySelector('input')
  function drawRows(){
   const target=box.querySelector('div');target.replaceChildren()
   rows.forEach((r,i)=>{
    if(!r.title.includes(q.value.trim()))return
    const b=document.createElement('button'),key=id+'/'+i
    b.textContent=(selected.has(key)?'✓ ':'＋ ')+r.title
    b.onclick=()=>{selected.has(key)?selected.delete(key):selected.add(key);localStorage.setItem(llKey+'.picks',JSON.stringify([...selected]));drawRows()}
    target.append(b)
   })
  }
  q.oninput=drawRows;drawRows()
  box.querySelector('button').onclick=()=>{
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([JSON.stringify(llTasks.map(x=>({...x,rows:x.rows.filter((r,i)=>selected.has(x.task.id+'/'+i))}))) ]))
   a.download='调研选集.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
  }
  return
 }
 const old=$('#dialog').scrollTop;
 modal(t.query,'<p>'+kind(t)+' · '+time(t.created)+'　'+stateBadge(t)+'</p><p>已读 '+t.count+' 条，目标 '+t.target+' 条。'+esc(t.reason||((t.state==='queued'&&!online)?'等待插件连接并领取任务。':''))+'</p><p>任务编号 <code>'+esc(t.id)+'</code></p>'+(rows.length?'<p>保存位置<br><code style="overflow-wrap:anywhere">'+esc(folder)+'</code></p><div class="actions"><button data-export="'+esc(id)+'">保存 CSV 和 JSONL 到安装目录</button></div><p role="status" id="export-status">'+esc(exportMessages.get(id)||'')+'</p><h3>结果预览</h3>'+rows.slice(0,20).map((r,i)=>'<div class="hit"><strong>'+esc(i+1)+'. '+esc(r.title||r.text||'原帖')+'</strong><p>'+esc(r.author||'作者未展示')+' · <a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">打开原帖</a></p></div>').join('')+(rows.length>20?'<p>预览前 20 条，下载文件包含当前全部结果。</p>':''):'<p>有结果后即可预览和下载。</p>'));
 $('#dialog').scrollTop=old;
}
async function refresh(){
 try{const d=await read('/api/tasks'), sig=JSON.stringify(d);$('#error').hidden=true;
 if(sig!==signature){signature=sig;tasks=d.tasks;paired=d.paired;online=d.online;list();if(activeId&&$('#dialog').open)await detail(activeId)}
 }catch(e){$('#error').textContent=e.message;$('#error').hidden=false}
}
const acquisitionNeeds = [
  {
    question: '帮你找到客户常看的帖子',
    match: '告诉工作台你卖什么、想找谁，它帮你想搜索词、找相关帖子。挑中几篇，就能把评论一起收回来。',
    features: [0, 1]
  },
  {
    question: '帮你想下一篇发什么',
    match: '看看热门帖子下面大家反复问什么。挑一篇做参考，用一键克隆存下素材，让 AI 起草标题和正文，再换上你自己的产品和图片。',
    features: [4]
  },
  {
    question: '帮你挑出值得先聊的人',
    match: '让 AI 按你的目标挑出问价格、地址、预约的人。每个人为什么值得跟，都能点回去看他在哪篇帖子下说了什么。',
    features: [5]
  },
  {
    question: '帮你写好第一句回复',
    match: 'AI 看过原帖和对方的留言，再帮你写评论回复或私信。你可以改，确认后再发；发没发出去，看回执就知道。',
    features: [3, 7]
  }
];
const managementNeeds = [
  {
    question: '帮你记住每个客户聊过什么',
    match: '把值得跟的人加入「跟进中的客户」。同一账号在不同帖子下问过什么、你回过什么，都能在一份档案里看。你可以给客户打标签、写备注，把对方后来的回应记进去。',
    features: [6]
  },
  {
    question: '告诉你今天该跟谁、该聊什么',
    match: '聊完记下「下次什么时候联系、要做什么」。今天打开客户列表，选「到期跟进」就能逐个处理；选「待我回复」或「等对方回应」，就知道轮到谁开口。',
    features: [2, 8]
  },
  {
    question: '帮你记清谁加了微信、谁约了、谁到店了',
    match: '客户加了微信或约了时间，就在档案里记一笔；到店、成交后，由你更新实际结果。以后按客户阶段找人，也能查回这个客户最早来自哪篇帖子。',
    features: [6]
  }
];
function renderNeeds(needs) {
  return needs.map(need => `
  <article class="need-row">
    <h3>${esc(need.question)}</h3>
    <div class="need-answer">
      <p>${esc(need.match)}</p>
      <div class="need-links">${need.features.map(i =>
        `<button type="button" aria-haspopup="dialog" data-feature="${i}">${esc(features[i][0])}</button>`
      ).join('')}</div>
    </div>
  </article>`).join('');
}
$('#need-list').innerHTML = renderNeeds(acquisitionNeeds);
$('#manage-list').innerHTML = renderNeeds(managementNeeds);
$('#query').oninput=$('#filter').onchange=()=>{page=1;list()};
document.addEventListener('click',async e=>{
 const t=e.target.closest('button');if(!t)return;
 if(t.dataset.export){
  const id=t.dataset.export;
  t.disabled=true;
  const message=text=>{exportMessages.set(id,text);if(activeId===id&&$('#export-status'))$('#export-status').textContent=text};
  message('正在保存…');
  try{
   const response=await fetch('/api/tasks/'+id+'/export',{method:'POST'});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'保存失败，请重试。');
   message('已保存 results.csv 和 results.jsonl。');
  }catch(err){message(err.message)}finally{t.disabled=false}
 }
 if(t.dataset.task){try{await detail(t.dataset.task)}catch(err){modal('读取任务失败','<p>'+esc(err.message)+'</p>')}}
 if(t.dataset.page){page+=Number(t.dataset.page);list()}
 if(t.dataset.feature!==undefined){activeId='';const [name,summary,...items]=features[Number(t.dataset.feature)];modal(name+' · 专业版','<p>'+summary+'</p><ul>'+items.map(x=>'<li>'+x+'</li>').join('')+'</ul>')}
 if(t.id==='connect'&&!llDemo)connect();
 if(t.id==='close')$('#dialog').close();
 if(t.id==='copy-prompt'){try{await navigator.clipboard.writeText($('#agent-prompt').textContent);$('#copied').textContent=' 已复制'}catch{$('#copied').textContent=' 请选中上方提示复制'}}
 if(t.id==='copy-wechat'){
   const message=$('#wechat-status');
   try {
     await navigator.clipboard.writeText($('.wechat-id strong').textContent);
     message.textContent='已复制微信号';
   } catch {
     message.textContent='可长按或选中微信号复制';
   }
 }
});
$('#dialog').addEventListener('close',()=>{activeId=''});
$('#dialog').addEventListener('click',e=>{if(e.target===$('#dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}});
addEventListener('hashchange',route);route();list();
(async function poll(){await refresh();if(llDemo)await detail('sample0');else setTimeout(poll,3000)})();

const linkedTask=new URLSearchParams(location.search).get('task');
if(location.hash!=='#pro'&&/^[a-f0-9]{16}$/.test(linkedTask||'')){
 detail(linkedTask).catch(()=>modal('找不到这次任务','<p>请关闭详情，核对 Agent 返回的任务编号和本地工作台地址。</p>'));
}

/* 刘量 Studio · 仅新增公共工作台导航与主题选择 */
;(function createBar(){
  'use strict'
  const config = {"id": "red", "name": "雷达 · 免费版", "home": "https://llmseeding.cn/", "localHome": "http://127.0.0.1:17866/", "localLinks": [["edit", "剪辑室", "http://127.0.0.1:8867/"], ["yx", "映序", "http://127.0.0.1:8765/library/director"], ["jx", "镜寻", "http://127.0.0.1:17864/"], ["tw", "图文", "http://127.0.0.1:17638/"], ["brand", "品牌洞察", "http://127.0.0.1:8794/"], ["red", "雷达 · 免费版", "http://127.0.0.1:8795/"], ["cutskills", "Skills", "http://127.0.0.1:17867/"]]}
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

;;(()=>{
const [id,steps,example]=["red", ["在 Chrome 加载 extension，登录小红书。", "运行 python3 xhs.py pair，在扩展中输入一次性配对码。", "选择行业和关键词，先采集少量公开笔记，再选择需要研究的评论。"], "查看调研批次，按命中词筛选并导出选集。"]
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

})()


window.addEventListener('load',()=>{
;(()=>{
 const id='red'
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
