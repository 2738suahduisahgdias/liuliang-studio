'use strict';
const $=id=>document.getElementById(id),base='http://127.0.0.1:8867',local=location.origin===base;
const put=(el,v)=>$(el).textContent=v,hide=(el,v=true)=>$(el).hidden=v;
const el=(tag,txt,cls)=>{const x=document.createElement(tag);x.textContent=txt;if(cls)x.className=cls;return x};
const err=e=>put('error',e?.message||String(e));
const guarded=fn=>async ev=>{put('error','');try{await fn(ev)}catch(e){err(e)}};
let token='',page=0,current='',details,timer,busy=false,file,clipUrl,chosen,cuts=[],query='',searchID=0;
async function call(action,data={},raw=false){
 const res=await fetch(base+'/api/'+action,{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',headers:{...LLVideoRead.headers(action,base),'Content-Type':raw?'application/octet-stream':'application/json','X-LL-Session':token||'open'},body:raw?data:JSON.stringify(data)});
 const o=await res.json();if(!res.ok)throw Error(o.error||'本机请求未完成。');return o
}
const labels=['原片导入','映序选材','口播净剪','电影制作','独立审片','导出成片'];
const voiceReview=LLVideoRead.choice();
$('sources').after(voiceReview);
const states={failed:'未完成',error:'出错',stopped:'已停止',queued:'排队中',running:'制作中',held:'需要复核',cancelled:'已取消',done:'已出片'};
function refreshButton(){$('start').disabled=busy||!file||!details?.skills.every(Boolean);put('start',busy?'已有任务运行中':'按选段制作口播')}
function mode(){put('chosen',chosen?.name||'自动检索口播参考');refreshButton()
}
async function info(){
 details=await call('info');busy=details.busy;const h=$('health');h.replaceChildren();
 const ok=[...details.skills,details.codex];
 ['刘量口播剪辑','刘量电影制作','刘量审片','Codex 本机调用'].forEach((name,i)=>{const p=el('div',name,'service');p.append(el('span',ok[i]?(i===3?'已安装':'就绪'):'未检测到',ok[i]?'good':'warn'));h.append(p)});
 put('space',details.storage+' GB 可用');
 const hist=$('history');hist.replaceChildren();
 const tasks=details.jobs.filter(x=>x.kind==='upload');
 for(const j of tasks){
  const b=el('button','','entry');b.append(el('b',j.name),el('small',j.created.slice(5,16).replace('T',' ')+'　'+states[j.state]));b.onclick=guarded(()=>openJob(j.id));hist.append(b)
 }
 if(!tasks.length)hist.append(el('small','第一条任务会显示在这里。'));
 refreshButton()
}
function selectNew(){
 mode();
 clearTimeout(timer);current='';history.replaceState(null,'',location.pathname);hide('progress');hide('create',false);$('master').pause();put('error','');info().catch(err);window.scrollTo({top:0,behavior:'smooth'})
}
function timestamp(n){const t=Math.round(n*1000);return String(Math.floor(t/60000)).padStart(2,'0')+':'+String(Math.floor(t/1000)%60).padStart(2,'0')+'.'+String(t%1000).padStart(3,'0')}
function finalView(job){
 const j=job.qc,v=$('master'),links=job.links;
 hide('result',false);
 put('facts',`${j.width} × ${j.height}　·　${job.fps} fps　·　${job.frames} 帧\n${job.seconds} 秒　·　技术审片通过\n${job.kind==='ferrari'&&j.audio_equal?'双语母版混音逐包一致':'完整解码与时间戳已检查'}`);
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
 const stop=!['running','queued'].includes(j.state),show=j.state==='done'&&!LLVideoRead.blocked(j.videoRead);
 hide('create');hide('progress',false);hide('result',!show);hide('watchNotes');
 LLVideoRead.display($('jobRead'),j.videoRead);
 put('jobTitle',j.name);put('state',states[j.state]||j.state);$('state').classList.toggle('ready',show);
 $('steps').replaceChildren();labels.forEach((name,i)=>{
  const passed=i+1<j.stage||j.state==='done',now=i+1===j.stage&&!passed;
  const row=el('li','',passed?'passed':now?'now':'');row.append(el('b',passed?'✓':String(i+1).padStart(2,'0')),el('span',name));
  const description=[j.source?j.source.frames+' 帧':'',j.reference?.name,j.clips?j.clips+' 段　'+j.frames+' 帧':'',j.kind!=='upload'?'双语合成':'原声合成',j.review?'技术审片通过':'全片复核',j.digest?'原尺寸输出':''][i]||'';
  row.append(el('small',passed?description:now?(stop?'暂停':j.written?'已写入 '+j.written+' MB':'进行中'):'等待'));$('steps').append(row)
 });
 put('live',j.message);
 hide('cancel',stop);hide('resume',j.kind!=='upload'||!['held','cancelled'].includes(j.state));
 const opinions=$('opinions');opinions.replaceChildren();
 for(let [name,data] of Object.entries(j.agents)){
  const c=el('section',''),count=data.tokens!=null?data.tokens.toLocaleString('zh-CN')+' tokens':'用量未核实';
  c.append(el('strong',name+'智能体'),el('small',count),el('p',data.reason||data.summary));opinions.append(c)
 }
 const log=$('log');log.replaceChildren();for(const a of j.events)log.append(el('p',a.time.slice(11)+'　'+a.message));
 if(show)finalView(j);return stop
}
async function openJob(id){
 clearTimeout(timer);current=id;history.replaceState(null,'','#'+id);$('master').pause();$('sourceView').pause();
 window.scrollTo({top:0,behavior:'smooth'});
 async function poll(){
  if(id!==current)return;
  try{const j=await call('job',{id});if(current!==id)return;put('error','');const stopped=render(j);if(stopped){await info();return}}
  catch(e){err(e);timer=setTimeout(poll,6000);return}
  timer=setTimeout(poll,2000)
 }
 await poll()
}
$('new').onclick=selectNew;$('reloadJobs').onclick=guarded(info);
$('original').onchange=e=>{
 file=e.target.files[0];cuts=[];paintCuts();refreshButton();if(clipUrl)URL.revokeObjectURL(clipUrl);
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
let technicalMode='agents';
const checkButtons=document.querySelectorAll('[data-check]');
for(const b of checkButtons)b.onclick=()=>{
 technicalMode=b.dataset.check;
 for(const other of checkButtons)other.setAttribute('aria-pressed',String(b===other));
 put('notice',technicalMode==='agents'?'将技术统计交给 Codex 复核，使用当前账号额度。声画审片单独选择。':'执行本机技能脚本与技术检测，跳过智能体复核。声画审片单独选择。');
};
$('start').onclick=guarded(async()=>{
 if(!LLVideoRead.ready(voiceReview))return;
 const opts={kind:'upload',mode:technicalMode};
 voiceReview.inert=true;
 $('start').disabled=true;
 try{
  {
   $('sourceView').pause();const input=file;
   Object.assign(opts,{title:$('headline').value,accent:$('accent').value,ref:chosen?.id||'',name:input.name,cuts:cuts.length?cuts.slice():[range()]});
   put('start','正在导入到本机项目…');const up=await call('upload',input,true);opts.id=up.id
  }
  const j=await call('start',opts);busy=true;await openJob(j.id);await info()
 }finally{voiceReview.inert=false;refreshButton()}
});
$('resume').onclick=guarded(async()=>{if(!LLVideoRead.ready(voiceReview))return;const r=await call('resume',{id:current});await openJob(r.id)});
$('cancel').onclick=guarded(async()=>{await call('cancel',{id:current});put('live','正在停止任务…')});
$('pick').onclick=()=>{$('library').scrollIntoView();};
const pop=$('detail');
function showRef(r){
 put('refTitle',r.name);put('refDesc',r.usage);put('refSource',r.source+'　·　'+r.restrictions);
 hide('demo',!r.preview);if(r.preview){$('demo').src=base+r.preview;$('demo').play().catch(()=>{})}
 $('apply').onclick=()=>{chosen=r;pop.close();selectNew();mode()};
 pop.showModal()
}
$('exit').onclick=()=>pop.close();pop.onclose=()=>{$('demo').pause();$('demo').removeAttribute('src')};
async function search(term,p=0){
 const id=++searchID;put('count','正在读取本机映序…');let data=await call('search',{query:term,page:p});if(searchID!==id)return;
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
for(const w of ['全部','口播','注意力弹跳','胶片','转台','粒子','字幕']){let b=el('button',w);b.onclick=guarded(()=>{const v=w==='全部'?'':w;$('term').value=v;return search(v)});$('suggest').append(b)}
for(const [key,n] of [['prev',-1],['next',1]])$(key).onclick=guarded(()=>{document.querySelector('#library').scrollIntoView();return search(query,page+n)});
$('pairBtn').onclick=()=>window.open('./pair.html#from=produce&theme='+document.documentElement.dataset.llTheme,'_blank','noopener');
$('revoke').onclick=guarded(async()=>{await call('revoke');hide('codes',false);put('codes','已断开网站配对。刷新页面后可重新预览。')});
function workspace(jx){
 hide('filePanel',jx);hide('library',jx);hide('jx',!jx);hide('new',jx);
 $('ownTab').setAttribute('aria-pressed',String(!jx));$('findTab').setAttribute('aria-pressed',String(jx));
 if(jx){$('master').pause();$('sourceView').pause()}
}
$('ownTab').onclick=()=>{workspace(false);if(!$('matches').children.length)search('').catch(err);history.replaceState(null,'',current?'#'+current:'#upload')};
$('findTab').onclick=()=>{workspace(true);history.replaceState(null,'','#jingxun')};
async function connect(){
 if(local)token=(await call('session')).token;
 if(!token)throw Error('');await info();hide('connect');hide('app',false);hide('pairBtn',!local);hide('revoke',!local);
 put('connection',local?'本机运行中':'本机已配对');$('connection').classList.add('ready');
 const hash=location.hash.slice(1);workspace(hash==='jingxun');window.initJx();
 if(hash==='receive'){
  mode();
  const loadCuts=e=>{
   if(e.origin!==location.origin||e.source!==window.opener||e.data?.kind!=='ll.cuts'||!(e.data.media instanceof File))return;
   window.removeEventListener('message',loadCuts);file=e.data.media;cuts=e.data.cuts;paintCuts();
   put('filename',file.name);clipUrl=URL.createObjectURL(file);$('sourceView').src=clipUrl;hide('sourceView',false);
   $('headline').value=e.data.title;$('accent').value=e.data.accent;refreshButton()
  };
  if(window.opener){window.addEventListener('message',loadCuts);window.opener.postMessage('ll.ready',location.origin)}
 }else if(hash==='case'){
  const j=details.jobs.find(x=>x.kind!=='upload'&&x.state==='done');
  if(j)await openJob(j.id);
  else{mode();put('error','未找到案例的历史成片。')}
 }else if(details.jobs.some(j=>j.id===hash))await openJob(hash);
 else mode();
 if(hash!=='jingxun')await search('').catch(err);
 if(hash==='library'){$('library').scrollIntoView();$('term').focus({preventScroll:true})}

}
function fail(e){hide('connect',false);hide('app');put('connection','尚未连接');put('connError',e.message?'本机连接未完成。请检查工作室是否运行及浏览器的本地网络权限。':'')}
const macPair=wireMacPair($('getMacCode'),$('pair'),()=>['#case','#library','#jingxun'].includes(location.hash)?location.hash.slice(1):'produce',()=>!$('connect').hidden);
$('pair').onsubmit=async e=>{
 e.preventDefault();const field=e.target.querySelector('input'),btn=e.target.querySelector('button');
 if(btn.disabled)return;
 btn.disabled=true;btn.textContent='连接中';
 try{
  const k=await call('pair',{code:field.value.trim().toUpperCase()});
  token=k.token;field.value='';
  try{sessionStorage.setItem('ll.session',token)}catch{}
  await connect();macPair.complete(true)
 }catch(e){
  macPair.complete(false);fail(e);put('connError','配对未完成。请确认本机服务已启动，使用最新的配对码，并允许浏览器访问本地网络。')
 }finally{btn.disabled=false;btn.textContent='配对'}
};
if(!local)token=sessionStorage.getItem('ll.session')||'';
if(['#case','#library','#upload','#jingxun'].includes(location.hash)){
 const jump=$('goLocal');
 jump.href+=location.hash;
 if(location.hash==='#case')jump.textContent='在本机打开完整 A/B';
 if(location.hash==='#library')jump.textContent='在本机搜索映序';
}
connect().catch(fail);
