'use strict';
const $=id=>document.getElementById(id),base=location.origin,local=true;
const put=(el,v)=>$(el).textContent=v,hide=(el,v=true)=>$(el).hidden=v;
const el=(tag,txt,cls)=>{const x=document.createElement(tag);x.textContent=txt;if(cls)x.className=cls;return x};
const err=e=>put('error',e?.message||String(e));
const guarded=fn=>async ev=>{put('error','');try{await fn(ev)}catch(e){err(e)}};
let token='',page=0,current='',details,timer,busy=false,file,clipUrl,chosen,cuts=[],query='',searchID=0,pendingAudio=false;
async function call(action,data={},raw=false){
 const res=await fetch(base+'/api/'+action,{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',headers:{'Content-Type':raw?'application/octet-stream':'application/json','X-LL-Session':token||'open',...(['start','resume'].includes(action)&&data?.avConsent===true?{'X-LL-AV-Consent':'upload-six-v2'}:{})},body:raw?data:JSON.stringify(data)});
 const o=await res.json();if(!res.ok)throw Error(o.error||'本机请求未完成。');return o
}
const labels=['原片导入','动效选材','口播净剪','电影制作','独立审片','导出成片'];
const states={queued:'排队中',running:'制作中',held:'需要复核',cancelled:'已取消',done:'已出片',draft:'未审草稿 · 不可发布'};
function refreshButton(){$('start').disabled=busy||!file||!details?.skills.every(Boolean);put('start',busy?'已有任务运行中':'按选段制作口播')}
function mode(){put('chosen',chosen?.name||'图文推入');refreshButton()}
async function info(){
 details=await call('info');busy=details.busy;const h=$('health');h.replaceChildren();
 const pv=details.provider||{ready:details.codex,label:'Codex',tier:'av'};
 const ok=[...details.skills,pv.ready];
 const pvName=pv.ready?('视频理解 · '+pv.label):'视频理解模型';
 const pvBadge=pv.ready?(pv.tier==='vision'?'画面+人工复听':'已就绪'):'未检测到';
 ['刘量口播剪辑','刘量电影制作','刘量审片',pvName].forEach((name,i)=>{const p=el('div',name,'service');p.append(el('span',ok[i]?(i===3?pvBadge:'就绪'):'未检测到',ok[i]?'good':'warn'));h.append(p)});
 put('space',details.storage+' GB 可用');
 const hist=$('history');hist.replaceChildren();
 for(const j of details.jobs){
  const b=el('button','','entry');b.append(el('b',j.name),el('small',j.created.slice(5,16).replace('T',' ')+'　'+states[j.state]));b.onclick=guarded(()=>openJob(j.id));hist.append(b)
 }
 if(!details.jobs.length)hist.append(el('small','第一条任务会显示在这里。'));
 refreshButton()
}
function selectNew(){
 mode(false);
 clearTimeout(timer);current='';history.replaceState(null,'',location.pathname);hide('progress');hide('create',false);$('master').pause();put('error','');info().catch(err);window.scrollTo({top:0,behavior:'smooth'})
}
function timestamp(n){const t=Math.round(n*1000);return String(Math.floor(t/60000)).padStart(2,'0')+':'+String(Math.floor(t/1000)%60).padStart(2,'0')+'.'+String(t%1000).padStart(3,'0')}
function finalView(job){
 const j=job.qc,v=$('master'),links=job.links;
 hide('result',false);
 put('facts',`${j.width} × ${j.height}　·　${job.fps} fps　·　${job.frames} 帧\n${job.seconds} 秒　·　技术检查与视听验收通过\n${'完整解码与时间戳已检查'}`);
 const link=(id,k)=>{$(id).href=base+links[k]+'?download=1';$(id).download='liuliang'};link('saveMovie','film');link('dlqc','data');link('dledl','edl');link('dlscan','scan');
 let version='film';v.src=base+links.film;put('compare','看 A · 基准版');
 $('compare').onclick=()=>{
  const t=v.currentTime,paused=v.paused;version=version==='film'?'base':'film';put('compare',version==='film'?'看 A · 基准版':'看 B · 新版');
  v.onloadedmetadata=()=>{v.onloadedmetadata=null;v.currentTime=t;if(!paused)v.play().catch(()=>{})};v.src=base+links[version]
 };
 $('segments').replaceChildren();
 put('watchNotes','');$('watchNotes').hidden=true;
 if(job.notes?.items?.length){
  const box=$('watchNotes');box.hidden=false;
  box.append(el('strong','独立抽检'),el('p',job.notes.opinion||''));
  for(const it of job.notes.items.slice(1)){
   const b=el('button',timestamp(it.start)+'　'+it.title,'link');
   b.onclick=()=>{v.currentTime=Math.max(0,it.start-.45);v.play().catch(()=>{})};
   box.append(b)
  }
  box.append(el('small',job.notes.coverage||''))
 }else if(j.warnings?.length){
  const box=$('watchNotes');box.hidden=false;box.append(el('strong','复核提示'));for(const tip of j.warnings)box.append(el('p',tip));
 }

 for(const c of j.changes||[]){
  const t=Number(c.start);if(!Number.isFinite(t))continue;const b=el('button',timestamp(t)+'　查看这处改动','link');
  b.onclick=()=>{v.currentTime=Math.max(0,t-.7);v.play().catch(()=>{})};$('segments').append(b)
 }
}
function render(j){
 const stop=!['running','queued'].includes(j.state);hide('create');hide('progress',false);hide('result',j.state!=='done');
 put('jobTitle',j.name);put('state',states[j.state]);$('state').classList.toggle('ready',j.state==='done');
 $('steps').replaceChildren();labels.forEach((name,i)=>{
  const passed=i+1<j.stage||j.state==='done',now=i+1===j.stage&&!passed;
  const row=el('li','',passed?'passed':now?'now':'');row.append(el('b',passed?'✓':String(i+1).padStart(2,'0')),el('span',name));
  const description=[j.source?j.source.frames+' 帧':'',j.reference?.name,j.clips?j.clips+' 段　'+j.frames+' 帧':'','原声合成',j.review?'技术检查与视听验收通过':'全片复核',j.digest?'原尺寸输出':''][i]||'';
  row.append(el('small',passed?description:now?(stop?'暂停':j.written?'已写入 '+j.written+' MB':'进行中'):'等待'));$('steps').append(row)
 });
 put('live',j.message);
 pendingAudio=Boolean(j.state==='held'&&j.pendingHumanAudio);
 put('resume',pendingAudio?'已人工复听原声 · 签收并导出成片':'继续制作');
 hide('cancel',stop);hide('avAgain',!['held','cancelled'].includes(j.state));hide('resume',!['held','cancelled'].includes(j.state));
 const opinions=$('opinions');opinions.replaceChildren();
 if(pendingAudio&&j.preview){
  const box=el('section',''),player=el('video','');
  player.controls=true;player.playsInline=true;player.preload='metadata';player.src=base+j.preview;player.style.maxWidth='100%';
  box.append(el('strong','待人工复听签收'),el('p','当前模型已完成全部画面审片与本地声学电平检查，但未直听原声。请播放复听无误后勾选下方授权并点击「已人工复听原声 · 签收并导出成片」。'),player);
  opinions.append(box)
 }
 for(let [name,data] of Object.entries(j.agents)){
  const c=el('section',''),count=data.tokens!=null?data.tokens.toLocaleString('zh-CN')+' tokens':'用量未核实';
  c.append(el('strong',name+'智能体'),el('small',count),el('p',data.reason||data.summary));opinions.append(c)
 }
 const log=$('log');log.replaceChildren();for(const a of j.events)log.append(el('p',a.time.slice(11)+'　'+a.message));
 if(j.state==='done')finalView(j);return stop
}
async function openJob(id){
 clearTimeout(timer);$('avResume').checked=false;current=id;history.replaceState(null,'','#'+id);$('master').pause();$('sourceView').pause();
 window.scrollTo({top:0,behavior:'smooth'});
 async function poll(){
  if(id!==current)return;
  try{const j=await call('job',{id});if(current!==id)return;put('error','');const stopped=render(j);if(stopped){await info();return}}
  catch(e){err(e);timer=setTimeout(poll,6000);return}
  timer=setTimeout(poll,2000)
 }
 await poll()
}
$('upload').onclick=()=>mode(false);$('new').onclick=selectNew;$('reloadJobs').onclick=guarded(info);
$('original').onchange=e=>{
 $('avStart').checked=false;file=e.target.files[0];cuts=[];paintCuts();refreshButton();if(clipUrl)URL.revokeObjectURL(clipUrl);
 if(!file)return;put('filename',file.name);clipUrl=URL.createObjectURL(file);$('sourceView').src=clipUrl;hide('sourceView',false);$('in').value=0;$('out').value=''
};
function range(){
 const end=Number($('out').value||$('sourceView').duration),start=+$('in').value;
 if(!(Number.isFinite(end)&&start>=0&&end>start&&end<=$('sourceView').duration+.001))throw Error('请检查片源、入点和出点。');
 return [start,end]
}
function paintCuts(){
 $('cutList').replaceChildren();cuts.forEach(([a,b],i)=>{let k=el('button',`${i+1}　${a.toFixed(3)} – ${b.toFixed(3)} 秒　×`);k.onclick=()=>{cuts.splice(i,1);paintCuts()};$('cutList').append(k)})
}
$('addCut').onclick=guarded(()=>{cuts.push(range());paintCuts()});
function consent(id){
 if(!$(id).checked)throw Error('需要本次视听验收授权。未授权可在剪辑页保存未审草稿。');
 $(id).checked=false;return true
}
$('modePick').onchange=()=>put('notice',($('modePick').value==='agents'?'另由三个智能体复核技术统计。':'')+'制作成片必须通过视频理解与音频理解。');
$('start').onclick=guarded(async()=>{
 const opts={avConsent:consent('avStart'),kind:'upload',mode:$('modePick').value};
 $('start').disabled=true;
 try{
  {
   $('sourceView').pause();const input=file;
   Object.assign(opts,{title:$('headline').value,accent:$('accent').value,ref:chosen?.id||'',name:input.name,cuts:cuts.length?cuts.slice():[range()]});
   put('start','正在导入到本机项目…');const up=await call('upload',input,true);opts.id=up.id
  }
  const j=await call('start',opts);busy=true;await openJob(j.id);await info()
 }finally{refreshButton()}
});
$('resume').onclick=guarded(async()=>{const r=await call('resume',{id:current,avConsent:consent('avResume'),humanAudioVerified:pendingAudio});await openJob(r.id)});
$('cancel').onclick=guarded(async()=>{await call('cancel',{id:current});put('live','正在停止任务…')});
$('pick').onclick=()=>{$('library').scrollIntoView();};
const pop=$('detail');
function showRef(r){
 put('refTitle',r.name);put('refDesc',r.usage);put('refSource',r.source+'　·　'+r.restrictions);
 hide('demo',!r.preview);if(r.preview){$('demo').src=base+r.preview;$('demo').play().catch(()=>{})}
 $('apply').onclick=()=>{chosen=r;pop.close();selectNew();mode(false)};
 pop.showModal()
}
$('exit').onclick=()=>pop.close();pop.onclose=()=>{$('demo').pause();$('demo').removeAttribute('src')};
async function search(term,p=0){
 const id=++searchID;put('count','正在读取本机的导演与动效素材库…');let data=await call('search',{query:term,page:p});if(searchID!==id)return;
 page=p;query=term;
 put('count',`共 ${data.total} 条　·　${data.previews} 条有本地预览　·　匹配 ${data.matches} 条${data.missing?' · 部分索引离线':''}`);
 const list=$('matches');list.replaceChildren();
 for(const x of data.items){
  const b=el('button','','pickCard'),frame=el('div','','refPhoto');
  if(x.poster){let image=el('img','');image.loading='lazy';image.src=base+x.poster;image.alt='';image.onerror=()=>image.remove();frame.append(image)}
  else if(x.preview){const v=el('video','');v.muted=true;v.playsInline=true;v.preload='metadata';v.src=base+x.preview+'#t=0.4';frame.append(v)}
  else frame.append(el('span',x.library));
  frame.append(el('em',x.preview?'▶ 预览':'仅参考'));b.append(frame,el('strong',x.name),el('small',x.library));b.onclick=()=>showRef(x);list.append(b)
 }
 if(!data.items.length)list.append(el('p','没有匹配项，换个关键词试试。'));
 $('prev').disabled=!page;$('next').disabled=(page+1)*12>=data.matches;put('page',(page+1)+' / '+Math.max(1,Math.ceil(data.matches/12)))
}
$('find').onsubmit=guarded(e=>{e.preventDefault();return search($('term').value.trim())});
for(const w of ['全部','口播','弹性','相纸','笔锋','科技','字幕']){let b=el('button',w);b.onclick=guarded(()=>{const v=w==='全部'?'':w;$('term').value=v;return search(v)});$('suggest').append(b)}
for(const [key,n] of [['prev',-1],['next',1]])$(key).onclick=guarded(()=>{document.querySelector('#library').scrollIntoView();return search(query,page+n)});
async function connect(){
 if(local)token=(await call('session')).token;
 if(!token)throw Error('');await info();hide('connect');hide('app',false);
 put('connection','本机运行中');$('connection').classList.add('ready');
 const hash=location.hash.slice(1);
 if(hash==='receive'){
  mode(false);
  const loadCuts=e=>{
   if(e.origin!==location.origin||e.source!==window.opener||e.data?.kind!=='ll.cuts'||!(e.data.media instanceof File))return;
   window.removeEventListener('message',loadCuts);$('avStart').checked=false;file=e.data.media;cuts=e.data.cuts;paintCuts();
   put('filename',file.name);clipUrl=URL.createObjectURL(file);$('sourceView').src=clipUrl;hide('sourceView',false);
   $('headline').value=e.data.title;$('accent').value=e.data.accent;refreshButton()
  };
  if(window.opener){window.addEventListener('message',loadCuts);window.opener.postMessage('ll.ready',location.origin)}
 }else if(details.jobs.some(j=>j.id===hash))await openJob(hash);
 else if(!hash&&details.jobs.some(x=>['running','queued','done'].includes(x.state)))await openJob(details.jobs.find(x=>['running','queued','done'].includes(x.state)).id);
 else mode(false);
 await search('').catch(err);
 if(hash==='library'){$('library').scrollIntoView();$('term').focus({preventScroll:true})}

}
function fail(e){hide('connect',false);hide('app');put('connection','尚未连接');put('connError',e.message?'本机连接未完成。请检查工作室是否运行及浏览器的本地网络权限。':'')}
connect().catch(fail);

;(()=>{

 const box=el('section','');$('result').append(box)
 box.append(el('h3','全自动多平台发布'),el('p','仅填写本次要发布的平台。请先核对当前成片、账号和文案。由本机发布代理逐个平台执行，使用片中画面作封面。'))
 const fields={}
 function field(placeholder){const n=el('input','');n.placeholder=placeholder;n.setAttribute('aria-label',placeholder);box.append(n);return n}
 for(const platform of ['抖音','视频号','小红书','哔哩哔哩']){
  box.append(el('h4',platform))
  fields[platform]={account:field(platform+'账号'),title:field('平台标题'),body:field('发布文案')}
 }
 const confirm=field('输入立即发布'),msg=el('p','')
 for(const action of ['publish','history']){
  const btn=el('button',action==='publish'?'发布当前已审成片':'读取发布记录');btn.type='button';box.append(btn)
  btn.onclick=guarded(async()=>{
   const targets={}
   for(const [p,v] of Object.entries(fields))if(v.account.value.trim())targets[p]={account:v.account.value,title:v.title.value,body:v.body.value}
   const request={id:current,targets,action,confirm:confirm.value};confirm.value=''
   const result=await call('video-publish',request)
   msg.textContent=result.items?result.items.map(x=>[x.platform,x.account,x.status,x.receipt].join(' ')).join(' / ')||'暂无记录':'已排队 '+result.queued+' 个任务，请核实后台结果。'
  })
 }
 box.append(msg)
})()
