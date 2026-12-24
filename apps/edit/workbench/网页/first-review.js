/* Read-only first pass. Pixels, media URLs, filenames and the brief stay here.
   Only the bounded candidate records are passed to the caller. */
(() => {
'use strict';
const ms=x=>Math.round(x*1000)/1000, clock=t=>window.LLStudioTracks.time(t);
const difference=(a,b)=>{
 let total=0;
 for(let i=0;i<a.length;i+=4)total+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
 return total*4/(a.length*3)
};
function wait(v,event,signal){
 return new Promise((resolve,reject)=>{
  const ok=()=>end(true),bad=()=>end(false),timer=setTimeout(bad,8000);
  function end(success){
   clearTimeout(timer);v.removeEventListener(event,ok);v.removeEventListener('error',bad);signal.removeEventListener('abort',bad);
   if(success)resolve();else reject(Error('无法读取画面，请检查文件或换用 H.264 编码的 MP4。'))
  }
  if(signal.aborted||v.error)return bad();
  v.addEventListener(event,ok);v.addEventListener('error',bad);signal.addEventListener('abort',bad)
 })
}
function inspect(streams,limitedTime=false){
 const checkedEnd=r=>limitedTime?(r.samples.at(-1)?.t||0):r.duration;
 const all=[];
 function add(r,a,b,label){
  const start=Math.max(0,ms(a)),end=Math.min(ms(r.duration),ms(b));
  if(end>start)all.push({start,seconds:ms(end-start),label,source:r.source})
 }
 if(streams.length===2){
  const [a,b]=streams,longer=a.duration>b.duration?a:b,common=Math.min(a.duration,b.duration);
  if(longer.duration-common>.04)add(longer,common,longer.duration,'单版独有片尾');
  if(a.size!==b.size)add(b,0,Math.min(common,2),'两版分辨率不同')
 }
 for(const r of streams){
  if(r.audio==='no')add(r,0,r.duration,'未检出音轨');
  const samples=r.samples;
  for(let i=0;i<samples.length;){
   const start=i,s=samples[i++];
   if(s.dark){
    while(samples[i]?.dark)i++;
    add(r,s.t,samples[i]?.t??checkedEnd(r),'疑似黑场')
   }else{
    while(i<samples.length&&!samples[i].dark&&difference(samples[i-1].pixels,samples[i].pixels)<1.2)i++;
    const end=samples[i-1].t;
    if(i-start>=3&&end-s.t>=1.25)add(r,s.t,end,'多次抽帧画面近乎静止')
   }
  }
 }
 if(streams.length===2){
  const [a,b]=streams;
  const common=Math.min(checkedEnd(a),checkedEnd(b));
  const pairs=a.samples.flatMap((s,i)=>s.t<common&&s.t===b.samples[i]?.t?[{t:s.t,changed:difference(s.pixels,b.samples[i].pixels)>10}]:[]);
  for(let i=0;i<pairs.length;){
   const start=pairs[i++];if(!start.changed)continue;
   while(pairs[i]?.changed)i++;
   add(b,start.t,pairs[i]?.t??common,'两版同一时刻画面不同')
  }
 }
 const top=all.slice(0,60).sort((x,y)=>x.start-y.start||x.source-y.source);
 return {candidates:top.map((x,i)=>({id:i+1,...x})),limited:all.length>60}
}
window.llReviewFirst=async(input,{decide,brief=''}={})=>{
 const files=Array.from(input||[]);
 if(!files.length||files.length>2||document.querySelector('#llFirstReview'))return;
 window.pauseMedia?.();
 const dlg=document.createElement('dialog');dlg.id='llFirstReview';dlg.setAttribute('aria-label','成片初检');
 dlg.innerHTML=`<style>
 #llFirstReview{padding:clamp(15px,3vw,25px);width:min(760px,94vw);font-variant-numeric:tabular-nums;overflow:auto}
 #llFirstReview header,#llFirstReview footer{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
 #llFirstReview header{height:auto;position:static;background:transparent;padding:0;margin:0}
 #llFirstReview h2{font-size:1.25rem;margin:0}
 #llFirstReview .frView{display:flex;gap:8px;margin:13px 0}
 #llFirstReview figure{margin:0;flex:1;min-width:0}
 #llFirstReview video{width:100%;height:clamp(124px,28dvh,265px);display:block;background:#121216;object-fit:contain;border-radius:10px}
 #llFirstReview figcaption,#llFirstReview small,#llFirstReview p{display:block;font-size:.87rem;color:var(--ll-muted);line-height:1.6;margin:6px 0;overflow-wrap:anywhere}
 #llFirstReview figcaption{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 #llFirstReview progress{width:100%;height:8px;accent-color:var(--ll-brand)}
 #llFirstReview .frList{max-height:28dvh;overflow:auto}
 #llFirstReview .frList button{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;width:100%;padding:12px 8px;min-height:44px;text-align:left;border-top:1px solid var(--ll-border);font-size:.91rem}
 #llFirstReview .frList button:hover,#llFirstReview .frList button[aria-pressed=true]{background:var(--ll-raised)}
 #llFirstReview .frList b{font-weight:500;color:var(--ll-brand);margin-left:auto}
 #llFirstReview .frEdit{display:flex;gap:9px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--ll-border);padding:12px 0}
 #llFirstReview .frEdit input{flex:1 1 220px;min-width:0;padding:10px 12px;border-radius:9px;background:var(--ll-raised);color:var(--ll-ink);border:1px solid var(--ll-border)}
 #llFirstReview .frEdit select{width:auto;max-width:100%;color:var(--ll-ink);background:var(--ll-raised);border-radius:7px;padding:8px;border:1px solid var(--ll-border)}
 #llFirstReview .frEdit output{font-size:.85rem;color:var(--ll-muted)}
 #llFirstReview footer{width:100%;margin:12px 0 0;padding:10px 0 0;border-top:1px solid var(--ll-border)}
 </style><header><h2>成片初检</h2><button class="close" aria-label="关闭初检">×</button></header>
 <div class="frView"></div><progress value="0" max="1"></progress><strong role="status">正在读取本机成片…</strong>
 <p></p><form class="frEdit" hidden><select aria-label="要修改的版本"><option value="0">改 A 版</option><option value="1">改 B 版</option></select><output></output><input required maxlength="480" aria-label="此刻的修改意见" placeholder="在这里要怎么改？"><button class="btn compact orange" type="submit">按这里改一版</button></form><div class="frList"></div><small>本机抽帧与音轨检查，未完整看听。静止和黑场可能是创作设计。</small>
 <footer><button class="link" data-edit></button><button class="btn compact border" data-save disabled>导出初检报告</button></footer>`;
 document.body.append(dlg);const get=q=>dlg.querySelector(q),state=get('[role=status]'),bar=get('progress'),save=get('[data-save]');
 const ctrl=new AbortController(),signal=ctrl.signal,pair=files.length===2;
 const streams=files.map((file,i)=>{
  const figure=document.createElement('figure'),v=document.createElement('video'),cap=document.createElement('figcaption');
  figure.append(v,cap);get('.frView').append(figure);v.playsInline=true;v.preload='auto';v.muted=true;
  v.src=URL.createObjectURL(file);cap.textContent='AB'[i]+' · '+file.name;
  return {v,cap,file,source:i+1,samples:[]}
 });
 let current,reviewing=true,limit=false;
 const form=get('.frEdit'),version=get('.frEdit select'),request=get('.frEdit input'),at=get('.frEdit output');
 const selected=()=>streams[+version.value]||streams[0];
 const stop=()=>streams.forEach(r=>r.v.pause());
 const stamp=()=>{at.textContent='当前 '+clock(selected().v.currentTime||0)};
 function bindRevise(){
  if(typeof window.llReviseReview!=='function')return;
  form.hidden=false;version.hidden=!pair;
  version.onchange=()=>{stop();streams.forEach(r=>{r.v.muted=r!==selected()});stamp()};
  for(const r of streams){
   r.v.ontimeupdate=r.v.onseeked=stamp;
   r.v.addEventListener('pointerdown',()=>{if(pair&&r!==selected()){version.value=String(r.source-1);version.onchange()}})
  }
  request.onfocus=()=>{stop();stamp()};
  request.oninput=()=>request.setCustomValidity('');
  form.onsubmit=e=>{
   e.preventDefault();
   const note=request.value.trim();
   if(!note){request.setCustomValidity('请说明这一刻要改什么。');request.reportValidity();return}
   if(typeof window.llReviseReview!=='function')return;
   stop();const {file,v}=selected(),t=v.currentTime;
   dlg.close();window.llReviseReview(file,t,note,v.duration)
  };
  stamp()
 }
 const valid=()=>dlg.open&&!signal.aborted;
 get('.close').onclick=()=>dlg.close();
 dlg.onclose=()=>{
  ctrl.abort();for(const {v} of streams){v.pause();URL.revokeObjectURL(v.src);v.removeAttribute('src');v.load()}dlg.remove()
 };
 get('[data-edit]').textContent=pair?'打开双片对比':'进入精修';
 get('[data-edit]').onclick=()=>{
  const t=current?.start||0;
  dlg.close();
  if(pair)return window.openCompare(files,current?{playhead:t,listen:current.source===2?1:0}:null);
  launch(0,'none',{files,review:true,brief,reviewAt:t})
 };
 dlg.showModal();
 function jump(c,play){
  current=c;version.value=String(c.source-1);
  for(const r of streams){
   const {v}=r;v.pause();v.muted=r.source!==c.source;
   const at=Math.max(0,c.start-.4);v.currentTime=Math.min(at,Math.max(0,r.duration-.04));
   if(play&&c.start<r.duration)v.play().catch(()=>{})
  }
  stamp()
 }
 try{
  await Promise.all(streams.map(async r=>{
   const {v,file}=r;if(v.readyState<2)await wait(v,'loadeddata',signal);
   if(!v.videoWidth||!Number.isFinite(v.duration)||v.duration<.001)throw Error('无法确认成片时长，请改用可定位的 MP4。');
   r.duration=v.duration;r.size=v.videoWidth+'×'+v.videoHeight;
   r.audio=await window.llInspectAudioTrack?.(file,v,signal)||'unknown';
   r.cap.textContent='AB'[r.source-1]+' · '+clock(v.duration)+' · '+r.size+' · '+({yes:'有音轨',no:'未检出音轨',unknown:'音轨未确认'})[r.audio]+' · '+file.name;r.cap.title=r.cap.textContent;
   v.title=file.name;v.setAttribute('aria-label',v.title)
  }));
  const canvas=document.createElement('canvas');canvas.width=48;canvas.height=28;
  const g=canvas.getContext('2d',{willReadFrequently:true});
  const shared=Math.min(...streams.map(x=>x.duration)),longest=Math.max(...streams.map(x=>x.duration));
  const grid=(start,end,max)=>{
   const last=Math.max(start,end-.045),n=Math.min(max,Math.ceil((last-start)/.4));
   return Array.from({length:n+1},(_,i)=>start+(last-start)*i/(n||1))
  };
  const times=grid(0,shared,92);if(longest-shared>.045)times.push(...grid(shared,longest,22));
  const start=performance.now();
  for(const [i,t] of times.entries()){
   if(!valid())return;
   if(performance.now()-start>24000){limit=true;break}
   state.textContent='在本机抽查画面　'+(i+1)+' / '+times.length;
   await Promise.all(streams.filter(r=>t<r.duration).map(async r=>{
    const v=r.v;
    if(t){v.currentTime=t;if(v.seeking)await wait(v,'seeked',signal)}
    if(v.readyState<2)await wait(v,'loadeddata',signal);
    g.drawImage(v,0,0,48,28);const pixels=g.getImageData(0,0,48,28).data;
    let bright=0;for(let j=0;j<pixels.length;j+=4)if(pixels[j]+pixels[j+1]+pixels[j+2]>39)bright++;
    r.samples.push({t,pixels,dark:bright<14})
   }));
   bar.value=(i+1)/times.length
  }
  if(!valid())return;
  bar.hidden=true;reviewing=false;
  const {candidates,limited}=inspect(streams,limit);
  const info=streams.map(r=>({source:r.source,duration:ms(r.duration),resolution:r.size,audio:r.audio,sampled:r.samples.length}));
  const disclaimer='抽帧初检，未完整看听。'+(limit?'扫描提前结束，后段未抽查。':'')+(limited?'疑点仅列出 60 条。':'');
  get('small').textContent=info.map(x=>'AB'[x.source-1]+' 版 '+x.sampled+' 帧').join(' · ')+'。'+disclaimer+'黑场、定格或版本差异请结合创作意图判断。';
  for(const {v} of streams)v.controls=true;
  bindRevise();
  jump(candidates[0]||{source:1,start:0},false);
  let picks=[],summary='';
  const list=get('.frList');
  function draw(){
   list.replaceChildren();
   const ordered=[...picks.map(id=>candidates[id-1]),...candidates.filter(x=>!picks.includes(x.id))];
   for(const c of ordered){
    const b=document.createElement('button'),tag=document.createElement('b');b.type='button';
    b.textContent='AB'[c.source-1]+'　'+clock(c.start)+' – '+clock(c.start+c.seconds)+'　'+c.label;
    tag.textContent=picks.includes(c.id)?'AI 建议回看 ▶':'回看 ▶';b.append(tag);list.append(b);
    b.onclick=()=>{for(const x of list.children)x.setAttribute('aria-pressed',String(x===b));jump(c,true)}
   }
  }
  draw();save.disabled=false;
  save.onclick=()=>window.LLStudioTracks.download(new Blob([JSON.stringify({schema:'liuliang.sample-review.v1',disclaimer,media:info,candidates,picks,summary},null,2)],{type:'application/json'}),'成片抽帧初检.json');
  const result=candidates.length?'发现 '+candidates.length+' 处待复核':'本次抽帧未发现明显疑点';
  state.textContent=result;
  if(valid()&&candidates.length&&typeof decide==='function'){
   get('p').textContent='正在整理回看建议，可先点击时间段查看。';
   let decision;
   try{decision=await decide({candidates:candidates.map(c=>({...c}))})}catch{}
   if(!valid())return;
   state.textContent=result;
   if(Array.isArray(decision?.picks)){
    picks=[...new Set(decision.picks.filter(id=>Number.isInteger(id)&&id>=1&&id<=candidates.length))];
    summary=typeof decision.summary==='string'?decision.summary.slice(0,360):'';
    if(picks.length)draw()
   }
   get('p').textContent=summary?'AI 建议 · '+summary:!picks.length?(decision?.reason||'')+'当前显示本机抽查结果。':''
  }
 }catch(e){
  if(!valid())return;
  bar.hidden=true;state.textContent='未完成初检';get('p').textContent=e.message;
  if(reviewing)for(const {v} of streams)if(v.readyState>=2){v.currentTime=0;v.controls=true;v.muted=false}
 }
};
})();
