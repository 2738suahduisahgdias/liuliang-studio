'use strict';
let clawKind='全部',clawQuery='',clawPage=0,clawPairToken=0;
const originals=()=>D.library.filter(p=>p.source!=='微信 Claw');
const messages=()=>D.library.filter(p=>p.source==='微信 Claw');
const shortDate=s=>esc(s.slice(0,16).replace('T',' '));
const working=p=>['整理中','等待整理','下载中'].includes(p.state);
let clawCheckedAt='',clawFailures=0,clawChecking=false;
const clawNow=()=>new Date().toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'});
function clawSource(){
 return `<a class="plain" id="clawSource" href="#claw">从微信 Claw 选题 ${icon('arrow',14)}</a>`;
}
function clawPageView(actions){
 return title('微信 Claw','新收到的图文和视频链接由 Kimi Code 自动下载，按标题保存到 Kimi 下载目录。',actions)+clawSection();
}
function clawSection(){
 const data=messages(),status=D.claw||{},live=status.status==='connected';
 if(!clawCheckedAt)clawCheckedAt=loadedAt||'暂未核对';
 const kinds=['全部','图文','视频','随手记',...(data.some(x=>x.kind==='附件')?['附件']:[])];
 if(!kinds.includes(clawKind))clawKind='全部';
 return `<section class="box claw" id="inbox">
 <div class="row"><div><h2>${logo('wx')}收件箱 <span class="clawCount">${data.length} 条</span></h2>
 <small class="clawline"><span id="clawLive" ${clawFailures>=2?'hidden':''}>${live?'已连接 · 正在接收本人私聊':status.status==='expired'?'连接已过期，请重新扫码':'实时收件未连接'}　</span>已存原件 ${data.filter(p=>p.files.length).length} 条 · 有摘要或备注 ${data.filter(p=>p.body).length} 条 · 最近核对 <span id="clawCheckedAt">${clawCheckedAt}</span></small></div>
 <div class="actions">${btn('clawSync',icon('sync')+'同步历史','button')}${btn('clawPair',live?'管理连接':'连接微信 Claw',live?'button':'button primary')}</div></div>
 <div id="clawStale" class="clawWarn" role="status" ${clawFailures>=2?'':'hidden'}>收件状态更新失败，列表可能已过期。${btn('clawRefresh','重新检查','plain')}</div>
 ${status.error?`<p class="clawWarn">${esc(status.error)}</p>`:''}
 <div class="row clawFilters">${seg('clawKind',Object.fromEntries(kinds.map(k=>[k,k+(k==='全部'?'':' '+data.filter(x=>x.kind===k).length)])),clawKind)}${input('clawQuery','搜微信消息、摘要或标签',clawQuery)}</div>
 <div id="clawRows">${clawRows()}</div></section>`;
}
const videoOf=p=>p.files.find(n=>/\.(mp4|webm|mov|m4v|mkv|avi)$/i.test(n));
const bundleBusy=p=>['queued','copy','speech','music','checking'].includes(p.material?.state);
const canFetch=p=>p.url&&['视频','图文'].includes(p.kind);
const clawFolderIcon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 19V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v3M3 19l3-9h16l-3 9z"/></svg>';
const douyinGallery=p=>p.platform==='抖音'&&p.kind==='图文'&&!videoOf(p);
const isArticle=p=>p.kind==='图文'&&!videoOf(p);
function galleryStatus(p){
 const files=p.material?.kind==='图文'?p.material.ready||[]:p.files;
 const images=files.filter(n=>/\.(jpe?g|png|webp|gif|heic|avif)$/i.test(n)).length;
 const text=files.find(n=>/\.txt$/i.test(n));
 const busy=working(p)||bundleBusy(p);
 const mark=done=>done?'✓ ':busy?'◷ ':'○ ';
 const item=(ok,label)=>`<span class="${ok?'stored':busy?'processing':''}">${mark(ok)}${label}</span>`;
 const showText=text||!p.files.length||p.files.some(n=>/\.txt$/i.test(n));
 const showImages=images||!p.files.length||p.files.some(n=>/\.(jpe?g|png|webp|gif|heic|avif)$/i.test(n));
 return `<div class="cFileLine">${showText?item(text,text==='识别文本.txt'?'识别文本':'正文'):''}${showImages?item(images,'配图'+(images?' '+images+' 张':'')):''}</div>`;
}
function clawMeter(p){
 const m=p.material;
 if(m)return {tone:m.state==='done'?'ok':bundleBusy(p)?'busy':'warn',label:m.label,pc:m.percent,problem:m.error};
 if(isArticle(p)&&p.files.length)return working(p)?{tone:'busy',label:'整理图文',pc:90}:{tone:'warn',label:'等待保存到文件夹',pc:90};
 if(p.files.length&&!videoOf(p))return {tone:'ok',label:'下载完成',pc:100};
 if(videoOf(p))return {tone:'warn',label:'原片已保存',pc:33};
 if(!canFetch(p)&&!working(p))return null;
 if(working(p)){
  const t=p.transfer||{},kb=t.received?(' · '+(t.received/1048576).toFixed(1)+' MB'):'';
  const queued=p.kimiStatus==='queued';
  const limit=p.kind==='视频'?40:isArticle(p)?90:100;
  return {tone:'busy',label:queued?'排队中':t.received?'正在下载'+kb:p.kimiStatus==='running'?'Kimi 获取原件':'正在获取原件',
   pc:queued?0:t.total?Math.min(limit-1,Math.floor(t.received*limit/t.total)):null};
 }
 return p.kimiStatus==='failed'?{tone:'warn',label:'下载失败',pc:0,problem:p.error}:{tone:'idle',label:'未下载',pc:0,problem:p.error};
}
function clawElapsed(start){
 const elapsed=Math.max(0,Math.floor((Date.now()-start)/1000));
 return [Math.floor(elapsed/60),elapsed%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function clawMeterHTML(p){
 const m=clawMeter(p);if(!m)return '';
 const pc=Number.isFinite(m.pc)?Math.min(100,Math.max(0,Math.round(m.pc))):null;
 const start=Date.parse(p.kimiAt),timer=m.tone==='busy'&&pc==null&&p.kimiStatus==='running'&&Number.isFinite(start);
 const value=timer?`<time aria-label="已用时间" data-claw-start="${start}">${clawElapsed(start)}</time>`:pc==null?(m.tone==='busy'?'…':'—'):pc+'%';
 return `<div class="cMeter c-${m.tone}"><div class="cMeterLine"><span>${m.tone==='ok'?'✓ ':''}${esc(m.label)}</span><b>${value}</b></div>
 <div class="cRail" role="progressbar" aria-label="素材总进度" aria-valuemin="0" aria-valuemax="100" ${pc==null?'':'aria-valuenow="'+pc+'"'}><i class="${pc==null&&m.tone==='busy'?'cPending':''}" style="width:${pc??(m.tone==='busy'?34:0)}%"></i></div></div>`;
}
function clawDownload(p,detail=false){
 const m=p.material,hasVideo=videoOf(p),cls='button clawDownload'+(detail?' primary':'');
 const open=btn('clawFolder',clawFolderIcon+'打开文件夹',cls,p.id);
 if(m?.state==='done')return open;
 if(bundleBusy(p))return detail&&m.name?btn('clawFolder',clawFolderIcon+'打开文件夹','button',p.id):'';
 if(working(p)&&!p.files.length)return '';
 if(isArticle(p)&&p.files.length){
   if(working(p))return '';
   return btn('clawCollect',icon('sync',15)+(m?.state==='offline'?'重新检查':m?.state==='partial'?'补齐素材':'保存到文件夹'),cls,p.id);
 }
 if(hasVideo){
   const again=btn('clawCollect',icon('sync',15)+(m?.state==='offline'?'重新检查':m?.state==='failed'?'重新保存':'补齐素材'),cls,p.id);
   return (detail&&m?.name&&m.state!=='offline'?btn('clawFolder','打开文件夹','plain',p.id):'')+again;
 }
 if(p.files.length||!canFetch(p))return detail?'':`<a class="button clawDownload" download href="/claw/${esc(p.id.slice(5))}.zip">${icon('down',15)}${p.files.length?'导出原件':'导出记录'}</a>`;
 return btn('clawKimi',icon('down',15)+(p.kimiStatus==='failed'?'重试下载':'下载素材'),cls,p.id);
}
function clawProgress(p){
 if(p.material?.error)return p.material.error;
 if(p.body&&p.body!==p.title)return p.body;
 if(p.kimiStatus==='failed'||!p.files.length&&p.error)return p.error;
 if(p.material?.state==='done')return isArticle(p)?'图文已保存': '视频、文案和 BGM 已保存';
 if(working(p))return p.kimiStatus==='running'&&!p.transfer?.total?'暂未取得文件总大小，进度条旁显示已用时间':'正在处理，可离开此页';
 return p.files.length?p.media||'原件已保存':'';
}
const pendingAV=new Set();
function clawAVPanel(p,detail=false){
 if(p.kind!=='视频'&&!videoOf(p))return '';
 if(p.avStage==='source'&&p.avEvidence)return detail?`<div class="cSummary"><b>原片拆解 · 画面与随片声音</b><p style="white-space:pre-wrap">${esc(p.avEvidence)}</p></div>`:'<small>已观察原片，点标题查看画面、随片声音和待核对区间</small>';
 if(!Object.hasOwn(p,'avEvidence'))return '<small>视频未核验。请等待本机服务加载视听组件。</small>';
 if(pendingAV.has(p.id))return '<small role="status">正在核验画面与声音，请稍候…</small>';
 if(!videoOf(p)||working(p))return '<small>视频未核验，需先取得原件</small>';
 return `<div><small>视频未核验。仅限获准外传的素材。本次将原片画面和随片声音代理交给 AI 模型拆解，可能消耗额度。这里只分析原片，不能替代独立分轨和成片验收。</small>${btn('clawAV','允许本次发送并拆解视频','button',p.id)}</div>`;
}
function clawRows(){
 const arr=messages().filter(p=>(clawKind==='全部'||p.kind===clawKind)&&[p.title,p.author,p.raw,p.url,p.body,...p.tags,p.state,p.material?.label].join(' ').toLowerCase().includes(clawQuery.trim().toLowerCase()));
 if(!arr.length)return `<div class="empty">${messages().length?'没有匹配的微信选题':'把链接、图片或视频原件发给微信 Claw，后台会保存原消息并整理可读内容。'}</div>`;
 const pages=Math.ceil(arr.length/8);
 clawPage=Math.min(Math.max(clawPage,0),pages-1);
 return arr.slice(clawPage*8,clawPage*8+8).map(p=>`<article class="clawitem" data-claw-id="${esc(p.id)}">
 <div class="clawText"><small>${esc([p.platform,p.kind,p.author,shortDate(p.received),...p.tags.slice(2),p.body?p.state:null].filter(Boolean).join(' · '))}</small>
 ${btn('clawOpen',esc(p.title),'em',p.id)}${D.settings.pick===p.id?'<span class="clawPinned">下次优先</span>':''}
 <p>${esc(clawProgress(p))}</p>${clawAVPanel(p)}
 <div class="clawEnd">${(D.clawSelected||[]).includes(p.id)?'<a href="#library" class="plain">已加入选题</a>':btn('selectClaw','加入选题','plain',p.id)}${flowEntry(p.id)}${flowLinked(p.id)}${deleteButton(p.id)}</div></div>
 <div class="clawType">${clawMeterHTML(p)}${clawFileLine(p)}${clawDownload(p)}</div></article>`).join('')+
 (pages>1?`<div class="actions clawPages">${clawPage?btn('clawPage','上一页','plain',clawPage-1):''}${clawPage+1} / ${pages}${clawPage+1<pages?btn('clawPage','下一页','plain',clawPage+1):''}</div>`:'');
}
function assetPanel(p){
 const meter=clawMeter(p);if(!meter)return '';
 const m=p.material||{},ready=m.ready||(videoOf(p)?['video']:[]);
 const video=p.kind==='视频'||videoOf(p);
 const items=video?[['video','视频'],['copy','文案'],['music','BGM']]:[];
 const busy=bundleBusy(p)||working(p);
 const status=items.map(([key,label])=>{
  const via=m.files?.[key]?.via;
  const done=ready.includes(key),active=!done&&busy&&(key==='video'&&!ready.length||key==='copy'&&m.state==='speech'||key==='music'&&m.state==='music');
  const value=done?via||'已保存':active?'处理中':meter.tone==='warn'?'未取得':'待下载';
  return `<li class="${done?'stored':''}"><b>${done?'✓ ':''}${label}</b><span>${esc(value)}</span></li>`;
 }).join('');
 const msg=meter.problem&&!busy?`<div class="assetIssue">${esc(meter.problem)}</div>`:'';
 const stamp=p.kimiStatus==='saved'&&p.kimiAt?'Kimi 已保存原件 · '+shortDate(p.kimiAt):'';
 const gallery=isArticle(p)?galleryStatus(p):'';
 const files=!gallery&&!m.name&&p.files.length?p.files.map(esc).join('、'):'';
 const info=stamp||files?`<small class="cPath">${[stamp,files].filter(Boolean).join('　')}</small>`:'';
 const path=m.name?`<small class="cPath">Kimi 下载目录 / ${esc(m.name)}</small>`:'';
 return `<section class="clawAssets" aria-label="素材下载"><div class="assetHead">${clawMeterHTML(p)}<div class="cAction">${clawDownload(p,true)}</div></div>
 ${status?'<ul>'+status+'</ul>':''}${gallery}${path}${info}${msg}</section>`;
}
function clawFileLine(p){
 if(isArticle(p))return galleryStatus(p);
 if(!videoOf(p)&&p.kind!=='视频')return '';
 const m=p.material||{},ready=m.ready||(videoOf(p)?['video']:[]);
 return '<div class="cFileLine">'+[['video','视频'],['copy','文案'],['music','BGM']].map(([key,name])=>{
  const done=ready.includes(key),busy=!done&&(key==='music'&&m.state==='music'||key==='copy'&&m.state==='speech'||key==='video'&&working(p)&&!ready.length);
  return `<span class="${done?'stored':busy?'processing':''}" aria-label="${name}${done?'已保存':busy?'处理中':'未保存'}">${done?'✓ ':busy?'◷ ':'○ '}${name}</span>`;
 }).join('')+'</div>';
}
function clawDetail(p){
 const url=/^https?:\/\/[^<>\s"']+$/i.test(p.url)?p.url:'';
 const href='/claw/'+esc(p.id.slice(5));
 const rawVideo=videoOf(p)?`<a download href="${href}/video">导出原片</a>`:'';
 const zip=`<a download href="${href}.zip">${isArticle(p)&&p.files.length?'导出图文 ZIP':'导出记录 ZIP'}</a>`;
 const retry=p.error&&!working(p)&&flowTopic(p.id)&&!(douyinGallery(p)&&!p.files.length)?btn('clawRetry',p.files.length?'重新提取摘要':'本机重试','plain',p.id):'';
 const go=location.hash==='#studio-draft-'+p.id?btn('close','返回草稿','button'):flowEntry(p.id);
 const source=url?link(esc(url),'原链接'):'';
 const raw=(p.raw||'').replace(url,'').trim();
 const showRaw=raw&&raw!==p.body&&raw!==p.title;
 const pin=btn('choose',flowChooseLabel(p.id,'下次创作优先'),'plain',p.id);
 const inLibrary=(D.clawSelected||[]).includes(p.id);
 const active=flowTopic(p.id);
 return `<h3>${esc(p.title)}</h3>
 <small>${esc([p.platform,p.author,shortDate(p.received),p.media].filter(Boolean).join('　'))}</small>
 ${active?assetPanel(p):''}${clawAVPanel(p,true)}
 ${p.body&&p.body!==p.title?`<div class="cSummary"><b>${p.kind==='随手记'?'本人备注':p.kind==='视频'||videoOf(p)?'文字摘要':'内容摘要'}</b><p class="prose">${esc(p.body)}</p><small>${esc([p.basis,...p.tags.slice(2)].filter(Boolean).join(' · '))}</small></div>`:''}
 ${showRaw?`<div class="cRaw"><b>原消息</b><p class="prose">${esc(raw)}</p></div>`:''}
 ${p.error&&p.files.length&&!working(p)&&!p.material?.error?`<small>${esc(p.error)}</small>`:''}
 <div class="cTools">${source}${active?rawVideo:''}${zip}${retry}</div>
 <div class="cFooter">${active?pin+`<div class="cCreate">${inLibrary?'<span>已加入选题</span>':btn('selectClaw','加入选题','plain',p.id)}${go}</div>`:btn('restoreTopic','恢复选题','button',p.id)}</div>`;
}

function showClaw(p){
 modal('微信 Claw · '+p.kind,`<div class="clawView" data-claw-id="${esc(p.id)}">${clawDetail(p)}</div>`,true);
}
// Preserve focus, selection and the progress transition between ticks.
function patchClawMeter(node,old,p){
 if(!node||!old||!p||!bundleBusy(p))return false;
 const stable=item=>JSON.stringify({...item,material:{...item.material,percent:null,at:null}});
 if(stable(old)!==stable(p))return false;
 const rail=node.querySelector('.cRail'),pc=clawMeter(p).pc;
 if(!rail||!Number.isFinite(pc))return false;
 rail.setAttribute('aria-valuenow',pc);
 rail.querySelector('i').style.width=pc+'%';
 node.querySelector('.cMeterLine b').textContent=pc+'%';
 return true;
}
function patchClaw(p,old){
 const view=dlg.querySelector('.clawView');if(!view||view.dataset.clawId!==p.id)return;
 if(patchClawMeter(view,old,p))return;
 const top=dlg.scrollTop;
 const focused=view.contains(document.activeElement)?document.activeElement.dataset.a:null;
 view.innerHTML=clawDetail(p);
 if(focused)[...view.querySelectorAll('button')].find(b=>b.dataset.a===focused)?.focus({preventScroll:true});
 dlg.scrollTop=top;
}

async function clawRequest(path,data={}){
 const r=await fetch('/api/claw/'+path,{method:'POST',headers:{'X-Local-Key':D.token,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const obj=await r.json();if(!r.ok)throw Error(obj.error);return obj.result;
}
function showConnection(){
 modal('微信 Claw 已连接',`<p>后台运行时，只接收配对账号发给这个 Claw 的私聊。图片和视频原件会在本机保存，单个附件上限 100 MB，文字识别、语音转写结果需要校对。链接受限时会保留原消息和原因。</p><p>当前连接已收 ${Number(D.claw.received)||0} 条。关闭窗口后仍会继续接收。</p><div class="actions">${btn('close','知道了','button primary')}${btn('clawAskDisconnect','断开本机连接','plain')}</div>`);
}
async function pairClaw(code){
 if(D.claw.status==='connected')return showConnection();
 const flow=++clawPairToken;
 modal('连接微信 Claw','<div id="clawQR">正在向微信获取配对状态…</div>');
 const root=$('#clawQR'),active=()=>flow===clawPairToken&&dlg.open&&root.isConnected;
 try{
  let info=code?await clawRequest('poll',{code}):await clawRequest('login');
  while(active()){
   if(info.status==='connected'){
    await load();if(active()){draw();showConnection()}return;
   }
   if(info.status==='need_verifycode'){
    root.innerHTML=`<p>请在此处输入微信显示的配对数字。</p><div class="actions"><input type="password" id="pairCode" maxlength="12" inputmode="numeric" autocomplete="off" aria-label="微信配对数字">${btn('clawCode','确认配对','button primary')}</div><p>${esc(info.error)}</p>`;
    $('#pairCode').focus();return;
   }
   if(!['wait','scaned'].includes(info.status)||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(info.qr))throw Error(info.error||'未获取二维码，请重试');
   root.innerHTML=`<p>${info.status==='scaned'?'已扫码，请在手机上确认连接。':'请用自己的微信扫一扫，在手机上确认。'}</p><img width="248" height="248" src="${info.qr}" alt="微信 Claw 配对二维码"><p>${esc(info.error||'配对后，把图文链接、图片或视频原件发给此 Claw，单个附件上限 100 MB。')}</p><small>只接收本人私聊。后台运行时自动整理，不会自动回复。原有选题和其他应用保留。</small>`;
   await new Promise(resolve=>setTimeout(resolve,1400));if(!active())return;
   info=await clawRequest('poll');
  }
 }catch(e){if(active())root.innerHTML=`<p class="clawWarn">${esc(e.message)}</p>${btn('clawPair','重新获取','button primary')}`}
}
async function clawAction(a,v){
 switch(a){
 case 'clawKind':clawKind=v;clawPage=0;draw();break;
 case 'clawPage':clawPage=Number(v);$('#clawRows').innerHTML=clawRows();$('#inbox').scrollIntoView();break;
 case 'clawOpen':showClaw(messages().find(p=>p.id===v));break;
 case 'clawRefresh':await refreshClaw(true);break;
 case 'clawFolder':{const r=await clawRequest('folder',{id:v.slice(5)});toast(r.detail);break}
 case 'clawAV':{
  const p=messages().find(item=>item.id===v);
  if(!p||pendingAV.has(v)||!videoOf(p))return;
  const paint=()=>{
   const rows=$('#clawRows');
   if(rows)rows.innerHTML=clawRows();
   const active=messages().find(item=>item.id===v);
   if(active)patchClaw(active);
  };
  pendingAV.add(v);paint();
  try{
   const result=await clawRequest('av',{id:v.slice(5),consent:true});
   if(result?.reviewed!==true||result.avStage!=='source'||!result.avEvidence)throw Error('未取得有效视听核验记录。');
   const current=messages().find(item=>item.id===v);
   if(current&&current.updated===p.updated){
    Object.assign(current,result,{state:'已观察原片画面与声音'});
    toast('已观察原片，点击标题查看声画时码。');
   }else toast('选题已更新，请刷新查看核验状态。');
  }catch(e){toast('视频未核验。'+e.message)}
  finally{pendingAV.delete(v);paint()}
  break
 }
 case 'clawCollect':
 case 'clawKimi':{
  const item=messages().find(p=>p.id===v);
  if(!item||bundleBusy(item)||working(item)&&!item.files.length)return;
  const buttons=$$('[data-a="'+a+'"]').filter(b=>b.dataset.v===v);
  buttons.forEach(b=>b.disabled=true);
  try{
   const r=await clawRequest(a==='clawCollect'?'material':'kimi-download',{id:v.slice(5)});

   toast(r.detail);
   await refreshClaw();
  }finally{buttons.forEach(b=>b.disabled=false)}
  break
 }
 case 'clawSync':{const items=await send('claw/sync',{});toast(items.join('　')||'已同步本机收件箱');break}
 case 'clawPair':await pairClaw();break;
 case 'clawCode':{const code=$('#pairCode').value.trim();if(!/^\d{1,12}$/.test(code))throw Error('请输入微信显示的数字');await pairClaw(code);break}
 case 'clawAskDisconnect':modal('断开微信 Claw',`<p>断开后本机将停止接收新消息，已存的选题和原件保留。重新连接需要扫码。</p><div class="actions">${btn('close','取消','button')}${btn('clawDisconnect','确认断开','button')}</div>`);break;
 case 'clawDisconnect':await send('claw/disconnect',{},'已断开本机连接');break;
 case 'clawRetry':await send('claw/retry',{id:v.slice(5)},'已安排本机重试');break;
 }
}
document.addEventListener('input',e=>{
 if(e.target.id==='clawQuery'){clawPage=0;clawQuery=e.target.value;$('#clawRows').innerHTML=clawRows()}
});
function clawStatus(){
 if(!$('#clawCheckedAt'))return;
 $('#clawCheckedAt').textContent=clawCheckedAt;
 $('#clawLive').hidden=clawFailures>=2;
 $('#clawStale').hidden=clawFailures<2;
}
async function refreshClaw(manual=false){
 const root=$('#inbox')||$('#clawSource');
 const inDetail=()=>dlg.open&&dlg.querySelector('.clawView[data-claw-id]');
 const visible=()=>root?.isConnected&&!document.hidden&&route()==='library'&&(!dlg.open||inDetail())&&document.activeElement.tagName!=='INPUT';
 if(!D||clawChecking||!visible())return;
 const start=D;
 clawChecking=true;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetch('/api/claw/list',{cache:'no-store',signal:controller.signal});
  if(!r.ok)throw Error('收件状态更新失败');
  const data=await r.json();
  if(start!==D||!visible())return;
  const active=document.activeElement,focused=root.contains(active)?active.dataset:null;
  const refreshAll=JSON.stringify(data.deleted||[])!==JSON.stringify((D.trash||[]).map(x=>x.id).reverse());
  const changed=JSON.stringify(data.items)!==JSON.stringify(messages())||JSON.stringify(data.claw)!==JSON.stringify(D.claw);
  if(refreshAll){await load();if(!visible())return}
  clawCheckedAt=clawNow();clawFailures=0;
  if(refreshAll)draw();
  else if(changed){
   const openId=inDetail()?.dataset?.clawId,previous=messages(),old=previous.find(m=>m.id===openId);
   const rows=[...root.querySelectorAll('.clawitem')];
   const metersOnly=data.items.length===previous.length&&JSON.stringify(data.claw)===JSON.stringify(D.claw)
     &&data.items.every((p,i)=>JSON.stringify(previous[i])===JSON.stringify(p)||
       patchClawMeter(rows.find(r=>r.dataset.clawId===p.id),previous[i],p));
   D.library=originals().concat(data.items);D.claw=data.claw;
   const cur=data.items.find(m=>m.id===openId);
   if(cur&&JSON.stringify(old)!==JSON.stringify(cur))patchClaw(cur,old);
   if(!metersOnly)root.outerHTML=root.id==='inbox'?clawSection():clawSource();
  }
  clawStatus();
  if(focused&&(!active.isConnected||active.closest('[hidden]'))){
   if($('#clawSource')){$('#clawSource').focus({preventScroll:true});return}
   const next=$$('#inbox button').find(({dataset:b})=>b.a===focused.a&&b.v===focused.v&&b.flow===focused.flow&&b.id===focused.id);
   (next&&!next.closest('[hidden]')?next:$('#inbox [data-a=clawSync]'))?.focus({preventScroll:true});
  }
  if(manual)toast('收件状态已更新');
 }catch{
  if(D!==start||!visible())return;
  clawFailures++;clawStatus();
  if(manual)toast('仍无法更新，请检查本机服务');
 }finally{
  clearTimeout(timer);clawChecking=false;
 }
}
setInterval(()=>{
 if(!document.hidden)document.querySelectorAll('time[data-claw-start]').forEach(n=>{n.textContent=clawElapsed(Number(n.dataset.clawStart))});
 if(D&&route()==='library'&&(Date.now()-clawLastTick>4500||messages().some(p=>bundleBusy(p)||working(p)))){
 clawLastTick=Date.now();refreshClaw()
}},1200);
let clawLastTick=0;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshClaw()});

function deleteButton(id){
 return btn('deleteTopic','删除','deleteTopic',id)
}
function askDelete(id){
 const item=D.library.find(p=>p.id===id);
 if(!item)throw Error('选题已更新，请刷新选题库');
 const used=D.packs.filter(x=>x.sourceId===id);
 modal('删除选题？',`<h3>${esc(item.title)}</h3>
 <p>这条选题将移入回收站，后续日更不再选用。${D.settings.pick===id?'同时会取消「下次优先」。':''}原始素材保留，可在回收站恢复。${id.startsWith('claw-')?'同步历史不会重新加入这条消息。':''}</p>
 ${used.length?`<p class="clawWarn">关联的 ${used.length} 组已排版稿会保留。删除选题不会暂停这些稿件的发布。</p>
 <div class="actions">${used.map(p=>btn('pack','查看关联稿件'+(used.length>1?' · '+esc(p.date):''),'plain',p.date)).join('')}${btn('connect','发布设置','plain')}</div>`:''}
 <div class="endactions">${btn('close','取消','button')}${btn('confirmDelete','确认删除','button deleteConfirm',id)}</div>`);
}
function showTrash(){
 const items=D.trash||[];
 modal('选题回收站',items.length?`<small>恢复后，选题将回到原来的列表。</small>${items.map(t=>`<div class="trashRow"><div><strong>${esc(t.title)}</strong><small>${esc(t.origin)}　${shortDate(t.deletedAt)} 删除</small></div>${btn('restoreTopic','恢复','button',t.id)}</div>`).join('')}`:'<p class="empty">回收站为空</p>',true);
}
function sourceActions(id,chooseText){
 return D.library.some(t=>t.id===id)?`<div class="actions">${location.hash==='#studio-draft-'+id?btn('close','返回草稿','button primary'):flowEntry(id,true)}${flowLinked(id)}${btn('choose',flowChooseLabel(id,chooseText),'button',id)}${deleteButton(id)}</div>`:`<div class="actions"><small>选题已移入回收站</small>${btn('restoreTopic','恢复选题','button',id)}</div>`;
}

