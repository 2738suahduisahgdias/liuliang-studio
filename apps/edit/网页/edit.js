'use strict';
// Spread the target duration between clips without stretching or repeating them.
// For large imports, choose evenly spaced files so a visible shot lasts ~1 s.
function llTimeDraft(input,seconds){
 const source=input.map(c=>({...c}));
 const budget=Math.max(1,Math.round(seconds));
 const length=c=>c.b-c.a;
 const byIndex=source.map((_,i)=>i);
 let selected=byIndex;
 if(source.length>budget){
  selected=Array.from({length:budget},(_,i)=>Math.round(i*(source.length-1)/Math.max(1,budget-1)));
  const have=new Set(selected);
  let sum=selected.reduce((s,i)=>s+length(source[i]),0);
  for(const i of byIndex){
   if(sum>=budget)break;
   if(!have.has(i)){selected.push(i);sum+=length(source[i])}
  }
 }
 const sorted=selected.slice().sort((a,b)=>length(source[a])-length(source[b]));
 let rest=budget;
 sorted.forEach((i,n)=>{
  const c=source[i],allowed=Math.min(length(c),rest/(sorted.length-n));
  if(allowed===length(c)){rest-=allowed;return}
  c.a+=Math.max(0,(length(c)-allowed)/2);
  c.b=Math.min(c.b,c.a+allowed);
  rest-=allowed
 });
 return selected.sort((a,b)=>a-b).map(i=>source[i]);
}
function openEditor(role,preset,options={}){
 if(desk.open)return;
 const box=document.querySelector('#workspace');
 const $=s=>box.querySelector(s),$$=s=>[...box.querySelectorAll(s)];
 const [name,,,intro,ar,style,title]=scenarios[role];
 document.querySelector('#mode').textContent='剪辑台　/　'+name;
 const labels=['镜头精剪','素材快剪','口播包装','品牌短片'];
 const extras=[
  `<div class="roleTools"><label>当前镜头的修改意见<input id="shotNote" maxlength="240" placeholder="例如，保留原声，片尾补一段产品特写"></label>
   <div class="roleActions"><button class="link" id="before" aria-pressed="false">对照原画</button><button class="link" id="join">回看剪口</button></div>
   <small>按 I 标入、O 标出、空格播放。意见随镜头一起写入交接单。</small></div>`,
  `<div class="roleTools"><div class="roleActions"><label>目标时长<select id="target"><option value="6">6 秒</option><option value="15" selected>15 秒</option><option value="30">30 秒</option><option value="60">60 秒</option></select></label><button class="btn border compact" id="draft">生成初剪</button><button class="link" id="undoDraft" hidden>撤回初剪</button></div>
   <small id="draftInfo" role="status">按顺序均分时长，每段取中间部分。文件多时等距抽取，素材短时不重复。不会自动判断精彩程度。</small></div>`,
  `<div class="roleTools"><label>重点字<input id="focusText" maxlength="22" placeholder="例如，这一步交给谁？"></label>
   <div class="roleActions"><label>停留时长<select id="focusLen"><option value="1">1 秒</option><option value="2" selected>2 秒</option><option value="3">3 秒</option><option value="5">5 秒</option></select></label><button id="focusAdd" class="btn border compact">从当前时刻添加</button></div>
   <small id="focusTip" role="status">重点字按成片时间显示。调整剪点后记得检查时机。</small><div id="cueList"></div></div>`,
  `<div class="roleTools"><label>产品卖点<input id="benefit" maxlength="26" placeholder="写一句让人记住产品的话"></label><label>结尾行动语<input id="cta" maxlength="18" placeholder="例如，预约到店体验"></label><div class="roleActions"><button class="link" id="lastShot">预览结尾</button><small>片尾最多显示 2 秒</small></div></div>`
 ];
 box.innerHTML=`<div class="intro"></div>
 <div class="cutgrid">
 <section class="view">
 <div class="monitor"><canvas id="screen" width="1280" height="720"></canvas><button class="btn border compact" id="try">选择本机视频</button></div>
 <div class="controls"><button id="playCut" title="播放或暂停" aria-label="播放或暂停">${ico('play')}</button><input type="range" aria-label="时间线" id="seek" value="0" min="0" max="1" step=".01"><code id="stamp">0.00 / 0.00 s</code></div>
 <div class="edbar"><label class="btn orange compact">${ico('plus')} 添加视频<input id="local" type="file" multiple accept="video/*,.mov,.m4v"></label>
 <button class="btn border compact" id="quick">每段取 3 秒</button><button class="link" id="chronology">按修改日期排序</button><button class="link" id="sort">按文件名排序</button><button class="link" id="clear">清空</button></div>
 <div id="clips"></div>
 <div class="trim" hidden><label>入点 / 秒<input type="number" id="start" min="0" step=".01"></label><button id="hereIn">标入</button>
 <label>出点 / 秒<input type="number" id="end" min="0" step=".01"></label><button id="hereOut">标出</button><button id="split">分割</button></div>
 <small id="stat" role="status"></small>
 </section>
 <aside class="settings">
 <h3>${labels[role]}</h3>
 ${role!==3?extras[role]:''}
 <div class="titleline"><label>${role===3?'品牌名':role===2?'开场标题':'画面标题'}<input id="title" maxlength="${role===3?24:40}" placeholder="可留空"></label><label>${role===3?'品牌色':'强调色'}<input type="color" id="color" value="#ff6031"></label></div>
 ${role===3?extras[role]:''}
 <div class="pair"><label>画幅<select id="ratio"><option>16:9</option><option>9:16</option><option>1:1</option></select></label>
 <label>画面适配<select id="fit"><option>完整显示</option><option>铺满裁切</option></select></label></div>
 <label>剪法<select id="style"><option value="none">原画直切</option><option value="fx58">动效 58 · 放映机漏光</option><option value="fx59">动效 59 · 撕纸显色</option><option value="fx60">动效 60 · 动态拍立得</option><option value="brand">品牌色条</option></select></label>
 <details id="handoff" ${role===0||options.brief?'open':''}><summary>剪辑交接单</summary>
 <label>制作要求<textarea id="brief" rows="2" placeholder="哪些镜头需要动效，哪些必须保留？"></textarea></label>
 <label class="check"><input type="checkbox" id="refs" checked>附上 ${saved.size} 个收藏的动效参考</label>
 <small>交接单记录来源、剪点、包装参数和要求。请另附原片。</small></details>
 <div class="edbar"><button class="btn orange compact" id="record">${ico('save')} 导出样片</button><button class="btn border compact" id="job">下载交接单</button><button class="btn border compact" id="bridge">交给本机制作</button></div>
 <small id="bridgeInfo"></small>
 <small id="hint">实时样片短边 720 像素，帧率和时长随设备略有浮动。精剪请用交接单。关闭会清空本次编辑。</small>
 <a class="btn orange compact" id="get" hidden>保存未审草稿</a>
 <div id="reviewDraft" hidden>
  <label><input id="allowReview" type="checkbox" autocomplete="off"> 允许本次向 Codex 视频理解服务发送本次选段与导出稿的压缩画面、声音、分轨和创作要求，使用当前账户额度。原文件只传到本机服务。</label>
  <button class="btn border compact" id="runReview">检查画面和声音</button><small role="status" id="reviewMessage"></small>
 </div>
 </aside></div>`;
 $('.intro').textContent=intro;
 desk.showModal();desk.scrollTop=0;
 if(options.llSeed){
  const restore=document.createElement('button')
  restore.textContent='恢复演示时间线';restore.type='button'
  restore.onclick=()=>{desk.close();setTimeout(llTimeline,0)}
  $('.intro').append(restore)
 }
 const canvas=$('#screen'), g=canvas.getContext('2d',{alpha:false}),status=$('#stat'), record=$('#record'),play=$('#playCut'),seek=$('#seek'),get=$('#get'),hint=$('#hint');
 box.dataset.role=String(role);$('#ratio').value=ar;$('#style').value=preset||style;if(!$('#style').value)$('#style').value='none';
 $('#title').value=String(options.title??'').slice(0,$('#title').maxLength);
 $('#brief').value=options.brief??'';
 if(role===1){
  $('#fit').value='铺满裁切';
  if([6,15,30,60].includes(+options.target))$('#target').value=String(options.target)
 }
 const val=id=>$('#'+id).value, opt=id=>$('#'+id).selectedOptions[0].text;
 let seq=[],idx=0,run=false,busy=false,done=false,raf,ctx,bus,rc,recording=false,abort=false,exportUrl,gen=0;
 let previous=null,cues=[],before=false,until=Infinity;
 const urls=new Set(), videos=new Set(),nodes=new Set();
 const current=()=>seq[idx],length=c=>c.b-c.a,total=(n=seq.length)=>seq.slice(0,n).reduce((s,c)=>s+length(c),0);
 const time=()=>current()?total(idx)+Math.max(0,Math.min(length(current()),current().v.currentTime-current().a)):0;
 const boards=options.shots||[];
 let undoShots=null;
 function shotTools(){
  if(!boards.length)return;
  let h=$('#suggested');
  if(!h){
   h=document.createElement('details');h.id='suggested';h.open=true;
   h.innerHTML='<summary>导演分镜 · 按时长排片</summary><div class="storyCues"></div><button class="btn border compact" id="applyDur">按分镜组接</button><small id="durInfo"></small>';
   $('.view').append(h);
   let offset=0;
   boards.forEach((b,i)=>{
    const t=offset;offset+=b.seconds;
    const line=document.createElement('button');line.className='cueRow';
    const n=document.createElement('b');n.textContent=t+'–'+offset+' 秒';
    const title=document.createElement('span');title.textContent=b.visual;const snd=document.createElement('small');snd.textContent=b.voice;
    line.append(n,title,snd);line.onclick=()=>{if(total()>t)jump(t);else $('#durInfo').textContent='这个时间还没有画面，请先补入素材。'};
    $('.storyCues').append(line)
   });
   $('#applyDur').onclick=()=>{
    if(!seq.length||busy||recording)return;
    if(undoShots){pause();invalidate();seq=undoShots;undoShots=null;select(0);return}
    if(![1,boards.length].includes(seq.length))return;
    const baseSeq=seq.slice(),next=[];
    let pos=0;
    for(const [i,b] of boards.entries()){
     const old=baseSeq.length===1?baseSeq[0]:baseSeq[i];
     const a=old.a+(baseSeq.length===1?pos:0);
     if(a+b.seconds>old.b+.0001){$('#durInfo').textContent='第 '+(i+1)+' 个镜头时长不够。请补足素材或放宽入出点。';return}
     next.push({...old,a,b:Math.min(old.b,a+b.seconds),note:[old.note,b.visual,b.voice].filter(Boolean).join('　')});
     pos+=b.seconds
    }
    changed();undoShots=baseSeq;seq=next;select(0)
   }
  }
  $('#applyDur').textContent=undoShots?'撤回分镜组接':'按分镜组接';
  $('#applyDur').disabled=busy||!undoShots&&![1,boards.length].includes(seq.length);
  $('#durInfo').textContent=undoShots?'已按建议时长排片，请复听剪口。手动修改剪点后无法撤回。':'添加一条连续长素材，或按分镜顺序放入 '+boards.length+' 段。按当前入点和建议时长切分，原声保留，请复听对白。';
  $$('.cueRow').forEach(b=>b.disabled=busy)
 }

 const controls=()=>{
  shotTools();
  const blocked=busy||!seq.length;
  [play,seek,record,...$$('#clear,#quick,#job,#bridge,#draft,#focusAdd,#before,#join,#lastShot,#shotNote')].forEach(x=>x.disabled=blocked);
  $('#try').hidden=!!seq.length||busy;$('.trim').hidden=!seq.length;$('#local').disabled=busy;$('#quick').hidden=role===2||role===1;
  $('#sort').hidden=role!==1||seq.length<2;$('#sort').disabled=busy;
  $('#chronology').hidden=role!==1||seq.length<2||!seq.some(c=>c.file);$('#chronology').disabled=busy;
  if(role===1){$('#undoDraft').hidden=!previous;$('#undoDraft').disabled=busy}
  if(role===0){$('#join').disabled=blocked||seq.length<2;$('#shotNote').value=current()?.note||''}
  if(role===2)renderCues();
  const single=seq.length>0&&seq.length<=60&&seq[0].file&&seq.every(c=>c.file===seq[0].file);
  $('#bridge').hidden=!single;
  $('#bridgeInfo').textContent=single?'本机仅接收单个有原声的文件、剪点、片名和颜色。按源画幅制作，重点字、品牌文案、试剪效果和备注请另附交接单。':seq.length?'多文件可导出样片或交接单。本机精剪支持一个原声文件，最多 60 段。':'';
 };
 const statusMsg=s=>status.textContent=s;
 function size(){[canvas.width,canvas.height]={'16:9':[1280,720],'9:16':[720,1280],'1:1':[720,720]}[val('ratio')];draw()}
 function draw(){
  if(done)return;const w=canvas.width,h=canvas.height,m=Math.min(w,h),c=current();if(c&&c.v.readyState<2)return;g.fillStyle='#080809';g.fillRect(0,0,w,h);
  if(!c)return;const v=c.v, t=Math.max(0,v.currentTime-c.a), left=c.b-v.currentTime, fx=before?'none':val('style'),ac=val('color');
  const r=($('#fit').selectedIndex?Math.max:Math.min)(w/v.videoWidth,h/v.videoHeight),dw=v.videoWidth*r,dh=v.videoHeight*r;
  function frame(){g.drawImage(v,-dw/2,-dh/2,dw,dh)}
  g.save();g.translate(w/2,h/2);
  if(fx==='fx60'){
   g.save();g.filter='blur(19px) brightness(0.39)';g.scale(1.14,1.14);frame();g.restore();
   const f=1-Math.pow(Math.max(0,1-t/.76),3);g.rotate((idx%2?1:-1)*.064*f);g.scale(1.07-.275*f,1.07-.275*f);
   const x=Math.min(dw,w),y=Math.min(dh,h);g.shadowBlur=32;g.shadowColor='#000a';g.fillStyle='#fff9ed';g.fillRect(-x/2-15,-y/2-15,x+30,y+62);g.shadowBlur=0;g.beginPath();g.rect(-x/2,-y/2,x,y);g.clip();frame()
  }else if(fx==='fx59'){
   g.save();g.filter='grayscale(1) contrast(1.15)';frame();g.restore();
   const x=-w*.68+w*1.36*(1-Math.pow(Math.max(0,1-t/1.27),2));g.beginPath();g.moveTo(-w*.65,-h/2);
   for(let j=0;j<=120;j++)g.lineTo(x+(.5-j/120)*w*.23+Math.sin(j*911)*6+Math.sin(j*.54)*3,(j/120-.5)*h);
   g.lineTo(-w*.65,h/2);g.closePath();g.strokeStyle='#fff9ed';g.lineWidth=15;g.stroke();g.clip();frame()
  }else{
   frame();
   if(fx==='fx58'){
    const power=Math.max(0,1-Math.max(0,Math.min(t,left))/.56);
    if(power){const x=(t<left?1:-1)*w*(.77-power*.63),grad=g.createRadialGradient(x,0,0,x,0,w*.96);grad.addColorStop(0,'#ffe481');grad.addColorStop(.32,'#ff682a');grad.addColorStop(1,'#ff231200');g.globalAlpha=Math.pow(power,.65);g.globalCompositeOperation='screen';g.fillStyle=grad;g.fillRect(-w/2,-h/2,w,h);g.globalAlpha=1;g.globalCompositeOperation='source-over'}
    for(let i of [-1,1]){g.fillStyle='#131111';const x=i*(w/2-15);g.fillRect(x-16,-h/2,32,h);g.fillStyle='#f7e5cc';for(let y=-h/2+(t*40)%46-46;y<h/2;y+=46)g.fillRect(x-7,y,14,21)}
   }
  }
  g.restore();
  const text=val('title').trim(),clock=time();
  if(role===3){
   // Hardcoded sample subtitles occupy the bottom margin. Keep callouts above it.
   const x=w*.069,y=h*.113,f=clock/total();
   const selling=val('benefit').trim(),cta=val('cta').trim(),end=total()-Math.min(2,total()*.42);
   const call=cta&&clock>=end;
   const sentence=call?cta:selling;
   g.save();
   if(text){
    const grad=g.createLinearGradient(0,0,0,h*.23);grad.addColorStop(0,'#050609c0');grad.addColorStop(1,'#05060900');
    g.fillStyle=grad;g.fillRect(0,0,w,h*.23);
    g.fillStyle=ac;g.fillRect(x,y-m*.043,m*.012,m*.047);
    g.font='bold '+Math.round(m*.051)+'px "PingFang SC", sans-serif';g.fillStyle='#fff';g.shadowBlur=7;g.shadowColor='#0009';
    g.fillText(text,x+m*.036,y,w*.79);g.shadowBlur=0;
   }
   if(sentence){
    const pos=h*.78,fs=Math.round(m*.055),sw=w*.78;
    const appear=call?Math.min(1,(clock-end)/.2):1;
    g.save();g.globalAlpha=appear;g.translate(0,(1-appear)*m*.025);
    g.font='bold '+fs+'px "PingFang SC", sans-serif';
    const bw=Math.min(g.measureText(sentence).width,sw)+m*.075;
    g.fillStyle='#0b0c10de';g.fillRect(x,pos-m*.077,bw,m*.111);
    g.fillStyle=ac;g.fillRect(x,pos-m*.077,m*.011,m*.111);
    g.fillStyle='#fff';g.fillText(sentence,x+m*.044,pos,sw);g.restore();
   }
   if(fx==='brand'){g.globalAlpha=1;g.fillStyle=ac;g.fillRect(x,h*.856,w*.86*(.14+.86*f),m*.009)}
   g.restore()
  }else if(!before&&(text||fx==='brand')&&(role!==2||clock<3)){
   const top=role===2, y=h*(top?.15:.84), x=w*.085,fs=Math.round(m*.068);
   let grd=g.createLinearGradient(0,top?0:h,0,h*(top?.29:.71));grd.addColorStop(0,'#000a');grd.addColorStop(1,'#0000');g.fillStyle=grd;g.fillRect(0,0,w,h);
   g.fillStyle=ac;g.fillRect(x,y+12,fx==='brand'?w*(.15+.65*Math.min(1,(total(idx)+t)/total())):m*.092,7);
   g.fillStyle='#fff';g.font='bold '+fs+'px "PingFang SC",sans-serif';g.shadowColor='#000d';g.shadowBlur=8;g.fillText(text,x,y,w*.83);g.shadowBlur=0
  }
  if(role===2){
   const cue=cues.find(q=>q.start<=clock&&clock<q.end);
   if(cue){
    const zoom=1-.055*Math.pow(1-Math.min(1,(clock-cue.start)*6),3),fs=Math.round(m*.067);
    g.save();g.translate(w*.5,h*.744);g.scale(zoom,zoom);g.font='bold '+fs+'px "PingFang SC", sans-serif';
    const pw=Math.min(w*.82,g.measureText(cue.text).width)+m*.09;
    g.fillStyle='#0c0d11eb';g.fillRect(-pw/2,-m*.09,pw,m*.14);
    g.fillStyle=ac;g.fillRect(-pw/2,m*.04,pw,m*.01);
    g.fillStyle='white';g.textAlign='center';g.fillText(cue.text,0,0,w*.82);g.restore()
   }
  }
  seek.max=total();seek.value=clock;if(!recording&&run)statusMsg('第 '+(idx+1)+' 段 · 源片 '+v.duration.toFixed(2)+' 秒 · 源片位置 '+v.currentTime.toFixed(2)+' 秒');$('#stamp').textContent= clock.toFixed(2)+' / '+total().toFixed(2)+' s';
 }
 // A split keeps the same source element for editing. During export only,
 // give non-contiguous cuts independent playheads. Three slots cover the
 // playing shot and two queued shots, even for hundreds of cuts on one file.
 let editClips=null;
 const tempPlayers=new Map();
 function makePlayheads(){
  editClips=seq;
  const pools=new Map();
  let prior;
  seq=seq.map(c=>{
   if(!pools.has(c.v))pools.set(c.v,{slots:[c.v],index:-1});
   const pool=pools.get(c.v);
   if(!prior||prior.v!==c.v||Math.abs(prior.b-c.a)>.000001){
    pool.index=(pool.index+1)%3;
    if(!pool.slots[pool.index]){
     const v=document.createElement('video');
     v.playsInline=true;v.preload='metadata';v.src=c.v.currentSrc||c.v.src;
     const source=ctx.createMediaElementSource(v);
     source.connect(ctx.destination);source.connect(bus);
     tempPlayers.set(v,source);pool.slots.push(v)
    }
   }
   prior=c;
   return {...c,v:pool.slots[pool.index]}
  })
 }
 function releasePlayheads(){
  if(!editClips)return;
  const last=current()?.v;
  seq=editClips;editClips=null;
  if(!done&&last&&last!==current()?.v&&last.readyState>0){
   current().v.currentTime=Math.min(current().b,Math.max(current().a,last.currentTime))
  }
  for(const [v,source] of tempPlayers){
   v.pause();source.disconnect();v.removeAttribute('src');v.load()
  }
  tempPlayers.clear()
 }
 let cutClock=0,cutTimer=0;
 function pause(){clearTimeout(cutTimer);cutClock=0;run=false;until=Infinity;gen++;cancelAnimationFrame(raf);videos.forEach(v=>v.pause());releasePlayheads();play.innerHTML=ico('play')}
 function release(){
  undoShots=null;
  pause();for(const v of videos){v.removeAttribute('src');v.load()}for(const u of urls)URL.revokeObjectURL(u);
  videos.clear();urls.clear();nodes.clear();seq=[];idx=0;previous=null;cues=[];before=false;
  if(!done){
   invalidate();
   if(role===0)showBefore(false);
   if(role===1)$('#draftInfo').textContent='从每段中间取材，文件多时等距抽取。';
   if(role===2)$('#focusTip').textContent='重点字按成片时间显示。调整剪点后记得检查时机。';
  }
 }
 function jump(t){
  if(!seq.length)return;
  let i=0;
  while(i<seq.length-1&&t>=length(seq[i]))t-=length(seq[i++]);
  select(i,seq[i].a+t)
 }
 function showBefore(yes){
  before=yes;
  $('#before').textContent=yes?'返回包装画面':'对照原画';
  $('#before').setAttribute('aria-pressed',String(yes));draw()
 }
 function renderCues(){
  const holder=$('#cueList');holder.replaceChildren();
  cues.forEach((q,j)=>{
   const line=document.createElement('div'),see=document.createElement('button'),remove=document.createElement('button');
   see.textContent=q.start.toFixed(2)+'–'+Math.min(q.end,total()).toFixed(2)+' 秒　'+q.text;
   see.title=q.text;see.disabled=busy||q.start>=total();
   if(q.start>=total())see.textContent='时长外　'+q.text;
   see.onclick=()=>jump(q.start+Math.min(.2,(Math.min(q.end,total())-q.start)/2));
   remove.textContent='移除';remove.disabled=busy;remove.setAttribute('aria-label','移除重点字 '+q.text);remove.onclick=()=>{cues.splice(j,1);renderCues();draw();invalidate()};
   line.append(see,remove);holder.append(line)
  })
 }
 function liveCues(){
  return cues.filter(q=>q.start<total()).map(q=>({...q,end:Math.min(q.end,total())}))
 }
 function changed(){
  undoShots=null;
  invalidate();
  if(previous){previous=null;$('#draftInfo').textContent='已修改时间线，下次初剪会按当前选段计算。'}
 }
 function refresh(){
  if(done)return;if(recording){statusMsg('正在录制第 '+(idx+1)+' 段，共 '+seq.length+' 段');return}const list=$('#clips');list.replaceChildren();
  seq.forEach((c,i)=>{const a=document.createElement('div');a.className='clip'+(i===idx?' chosen':'');a.innerHTML=`<button class="pick"><code>${two(i+1)}</code><span></span><small>${length(c).toFixed(2)}s</small></button><button title="前移" aria-label="前移">${ico('up')}</button><button title="后移" aria-label="后移">${ico('down')}</button><button title="移除" aria-label="移除">${ico('close')}</button>`;
   a.querySelector('span').textContent=c.name;const [pick,u,d,x]=a.children;pick.onclick=()=>select(i);
   function move(j){pause();changed();seq.splice(i,1);seq.splice(j,0,c);select(j)}
   u.disabled=i===0;d.disabled=i===seq.length-1;u.onclick=()=>move(i-1);d.onclick=()=>move(i+1);
   x.onclick=()=>{pause();changed();if(seq.length===1){release();refresh();draw()}else{seq.splice(i,1);select(Math.min(i,seq.length-1))}};
   if(role===0&&c.note)a.classList.add('withNote');
   list.append(a)
  });
  controls();
  if(current()){const c=current();$('#start').value=+c.a.toFixed(3);$('#end').value=+c.b.toFixed(3);$('#end').max=$('#start').max=c.v.duration;statusMsg(`第 ${idx+1} 段 · 源片 ${c.v.duration.toFixed(2)} 秒 · 源片位置 ${c.v.currentTime.toFixed(2)} 秒`)}
  else{seek.value=0;$('#stamp').textContent='0.00 / 0.00 s';statusMsg('支持浏览器能播放的视频。请选择本机视频。')}
 }
 function position(i,t){idx=i;const c=current();c.v.preload='auto';const dest=Math.min(c.b,Math.max(c.a,t??c.a));if(Math.abs(c.v.currentTime-dest)>.0001)c.v.currentTime=dest;refresh();if(!cutClock)draw()}
 function select(i,t){pause();position(i,t)}
 function wait(v,event){return new Promise((resolve,reject)=>{
  const ok=()=>finish(true),fail=()=>finish(false),tm=setTimeout(fail,15000);
  function finish(y){clearTimeout(tm);v.removeEventListener(event,ok);v.removeEventListener('error',fail);y?resolve():reject(Error('媒体读取失败'))}
  v.addEventListener(event,ok);v.addEventListener('error',fail)
 })}
 async function add(files){
  if(!files.length||busy||recording)return;
  pause();busy=true;controls();let skipped=0;let n=0;const initial=seq.length;
  $('#clips').inert=true;$('.trim').inert=true;
  for(const file of files){
   if(done)break;
   const v=document.createElement('video');videos.add(v);v.playsInline=true;v.preload='metadata';let url=URL.createObjectURL(file);
   if(done)break;if(url.startsWith('blob:'))urls.add(url);v.src=url;
   statusMsg(`正在读取 ${++n} / ${files.length}`);
   try{await wait(v,'loadedmetadata');if(!v.videoWidth||!Number.isFinite(v.duration)||v.duration<=.05)throw Error();
    let c={v,file,name:file.name,a:0,b:v.duration,demo:false,sound:true};seq.push(c);
    v.onloadeddata=v.onseeked=()=>{if(!done&&current()?.v===v){draw();if(!run)statusMsg(`第 ${idx+1} 段 · 源片 ${v.duration.toFixed(2)} 秒 · 源片位置 ${v.currentTime.toFixed(2)} 秒`)}}
   }catch{skipped++;videos.delete(v);if(url.startsWith('blob:'))URL.revokeObjectURL(url)}
  }
  if(done)return;busy=false;$('#clips').inert=false;$('.trim').inert=false;
  if(seq.length>initial){changed();seq[initial].v.preload='auto';select(initial)}else refresh();
  if(skipped)hint.textContent=`有 ${skipped} 个文件无法读取，请换用 H.264 MP4。`
 }
 $('#try').onclick=()=>$('#local').click();
 $('#local').onchange=e=>{add([...e.target.files]);e.target.value=''};
 $('#quick').onclick=()=>{if(current()){changed();seq.forEach(c=>c.b=Math.min(c.b,c.a+3));select(0)}};
 function sortClips(compare){
  undoShots=null;
  pause();invalidate();seq.sort(compare);if(previous)previous.sort(compare);select(0);
 }
 $('#sort').onclick=()=>sortClips((a,b)=>a.name.localeCompare(b.name,'zh',{numeric:true}));
 $('#chronology').onclick=()=>{
  sortClips((a,b)=>(a.file?.lastModified??Infinity)-(b.file?.lastModified??Infinity));
  $('#draftInfo').textContent='已按文件修改时间从早到晚排序。复制过的文件日期可能偏离拍摄时间。'
 };
 function draft(){
  undoShots=null;
  if(!seq.length||busy||recording)return;
  pause();invalidate();
  if(!previous)previous=seq.map(c=>({...c}));
  const secs=+val('target');
  seq=llTimeDraft(previous,secs);select(0);
  $('#draftInfo').textContent=`从 ${previous.length} 段中选取 ${seq.length} 段，共 ${total().toFixed(2)} 秒。${total()<secs-.005?'素材短于目标，已全部保留。':'按时间取中段，未识别内容。'}可撤回后手动调整。`
 }
 if(role===1){
  $('#draft').onclick=draft;
  $('#undoDraft').onclick=()=>{
   if(!previous)return;
   pause();invalidate();seq=previous;previous=null;select(0);
   $('#draftInfo').textContent='已撤回自动选段，保留当前排序。'
  }
 }
 if(role===0){
  $('#shotNote').oninput=()=>{
   if(!current())return;
   current().note=val('shotNote');$('.clip.chosen')?.classList.toggle('withNote',!!current().note.trim())
  };
  $('#before').onclick=()=>showBefore(!before);
  $('#join').onclick=()=>{
   const at=total(Math.min(idx+1,seq.length-1));
   jump(Math.max(0,at-1.2));until=Math.min(at+1.2,total());go()
  }
 }
 if(role===2){
  $('#focusAdd').onclick=()=>{
   const start=time(),end=Math.min(total(),start+Number(val('focusLen'))),text=val('focusText').trim(),tip=$('#focusTip');
   if(!text){tip.textContent='请先填写重点字。';$('#focusText').focus();return}
   pause();
   if(end-start<.1){tip.textContent='请将播放头移到片尾之前。';return}
   if(cues.some(q=>q.start<end&&q.end>start)){tip.textContent='时间范围和已有重点字重叠，请调整位置或移除原有条目。';return}
   cues.push({text,start,end});cues.sort((a,b)=>a.start-b.start);
   $('#focusText').value='';tip.textContent='已加到样片。点下方条目可回看。';invalidate();renderCues();draw()
  }
 }
 if(role===3)$('#lastShot').onclick=()=>{jump(Math.max(0,total()-2.5));go()};
 $('#clear').onclick=()=>{release();refresh();draw()};
 function trim(a,b,tail=false){
  const c=current();if(!c)return;pause();
  if(!Number.isFinite(a+b)||a<0||b-a<.05||b>c.v.duration+.001){refresh();statusMsg('剪点须在素材内，入点应早于出点至少 0.05 秒。');return}
  changed();c.a=a;c.b=Math.min(c.v.duration,b);select(idx,tail?c.b-.04:c.a)
 }
 $('#start').onchange=e=>trim(e.target.valueAsNumber,current().b);$('#end').onchange=e=>trim(current().a,e.target.valueAsNumber,true);
 $('#hereIn').onclick=()=>trim(current().v.currentTime,current().b);$('#hereOut').onclick=()=>trim(current().a,current().v.currentTime,true);
 $('#split').onclick=()=>{const c=current(),t=c.v.currentTime;if(t-c.a<.05||c.b-t<.05){statusMsg('把播放头移动到镜头中间再分割。');return}changed();seq.splice(idx+1,0,{...c,a:t});c.b=t;select(idx+1)};
 seek.oninput=()=>jump(+seek.value);
 $('#ratio').onchange=()=>{invalidate();size()};
 for(let field of $$('#fit,#style,#title,#color,#benefit,#cta'))field.oninput=()=>{if(before)showBefore(false);invalidate();draw()};
 function shortcuts(e){
  if(!desk.open||role!==0||busy||done||recording||!current()||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
  if(e.target.closest('input,textarea,select,[contenteditable]'))return;
  const btn=e.code==='KeyI'?'#hereIn':e.code==='KeyO'?'#hereOut':e.code==='Space'&&!e.target.closest('button,summary,a')?'#playCut':null;
  if(btn){e.preventDefault();$(btn).click()}
 }
 desk.addEventListener('keydown',shortcuts);
 function startAudio(){
  if(!ctx){ctx=new AudioContext();bus=ctx.createMediaStreamDestination()}
  for(let {v} of seq)if(!nodes.has(v)){const node=ctx.createMediaElementSource(v);node.connect(ctx.destination);node.connect(bus);nodes.add(v)}
  return ctx.resume()
 }
 function stop(recCancel){pause();if(recording){abort=recCancel;if(rc?.state==='recording')rc.stop();else{unlock();hint.textContent='未保存本次录制。'}}}
 function unlock(){recording=false;box.classList.remove('writing');for(const x of $$('input,select,textarea,button'))x.disabled=false;record.innerHTML=ico('save')+' 导出样片';refresh()}
 // Batch exports use one time origin. Do not seek a shared element away
 // from a playing segment. Only stage a small window of distinct decoders.
 function stage(i){
  const c=seq[i],v=c.v;
  if(v===seq[i-1]?.v)return;
  v.preload='auto';
  if(Math.abs(v.currentTime-c.a)>.0001)v.currentTime=c.a
 }
 async function primeCuts(){
  const ready=seq.slice(0,3);
  await Promise.all(ready.map(async(c,i)=>{
   if(c.v===seq[i-1]?.v)return;
   stage(i);
   if(c.v.seeking)await wait(c.v,'seeked');
   if(c.v.readyState<3)await wait(c.v,'canplay')
  }))
 }
 function advanceCut(stamp){
  if(!cutClock||!recording||done||stamp!==gen)return;
  cancelAnimationFrame(raf);
  const c=current();
  if(c.v===seq[idx+1]?.v){
   idx++;refresh();go();return
  }
  c.v.pause();
  if(idx+1===seq.length){
   stop(false);seek.value=total();$('#stamp').textContent=total().toFixed(2)+' / '+total().toFixed(2)+' s'
  }else{
   position(idx+1);go()
  }
 }
 function tick(){
  if(!run||done)return;
  const c=current();
  if(cutClock){
   if(c.v.currentTime>=c.b-.005||c.v.ended){clearTimeout(cutTimer);advanceCut(gen);return}
   draw();raf=requestAnimationFrame(tick);return
  }
  draw();
  if(time()>=until){pause();return}
  if(c.v.currentTime>=c.b-.009||c.v.ended){c.v.pause();if(idx+1<seq.length){position(idx+1);go()}else{stop(false);seek.value=total();$('#stamp').textContent=total().toFixed(2)+' / '+total().toFixed(2)+' s'}return}
  raf=requestAnimationFrame(tick)
 }
 async function go(){
  const stamp=++gen;run=true;play.innerHTML=ico('pause');
  try{
   const v=current().v;await v.play();if(done||stamp!==gen)return;
   if(cutClock){
    const remaining=(current().b-v.currentTime)*1000;
    const target=cutClock+total(idx+1)*1000-performance.now();
    // Avoid accumulating scheduler latency at each seam. Never hide a
    // stalled decoder by silently dropping a substantial part of a shot.
    const lag=Math.min(80,length(current())*50);
    cutTimer=setTimeout(()=>advanceCut(stamp),Math.min(remaining,Math.max(remaining-lag,target)));
    if(idx>0&&idx+2<seq.length)stage(idx+2)
   }
   tick()
  }
  catch{if(stamp===gen){stop(true);statusMsg('该片段无法播放，请更换素材或检查浏览器支持。')}}
 }
 play.onclick=()=>{if(run)return pause();if(current().v.currentTime>=current().b-.02)select(idx+1<seq.length?idx+1:0);go()};
 // Repeated cuts use explicit timestamps where WebCodecs is available.
 // This writes an ISO BMFF movie with one AVC track and optional stereo AAC.
 // Each sample has one chunk. Keeping the index first permits progressive play.
 function cutMovie(v,a,width,height,seconds){
  const join=(...parts)=>{
   const data=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
   let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length}return data
  };
  const zero=n=>new Uint8Array(n),str=s=>new TextEncoder().encode(s);
  const u16=n=>[n>>>8,n&255],u32=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255];
  const box=(name,...parts)=>join(u32(8+parts.reduce((n,p)=>n+p.length,0)),str(name),...parts);
  const full=(name,...parts)=>box(name,zero(4),...parts);
  const unity=join(u32(65536),zero(12),u32(65536),zero(12),u32(0x40000000));
  const ftyp=box('ftyp',str('isom'),u32(512),str('isomiso2avc1mp41'));
  const base=90000,duration=Math.round(seconds*base);
  const head=full('mvhd',zero(8),u32(base),u32(duration),u32(65536),u16(256),zero(10),unity,zero(24),u32(3));
  const dinf=box('dinf',full('dref',u32(1),box('url ',u32(1))));
  const descriptor=(id,bytes)=>join([id,bytes.length],bytes);
  function sampleEntry(track,audio){
   if(!track.config?.length)throw Error('缺少编码信息');
   const prefix=join(zero(6),u16(1));
   if(!audio)return box('avc1',prefix,zero(16),u16(width),u16(height),u32(72<<16),u32(72<<16),
     zero(4),u16(1),zero(32),u16(24),u16(65535),box('avcC',track.config));
   const dec=descriptor(4,join([64,21],zero(3),u32(160000),u32(160000),descriptor(5,track.config)));
   const es=descriptor(3,join(u16(2),[0],dec,descriptor(6,[2])));
   return box('mp4a',prefix,zero(8),u16(2),u16(16),zero(4),u32(48000*65536),full('esds',es))
  }
  function track(t,audio,start){
   const id=audio?2:1,rate=audio?48000:base,unit=audio?1024:3000,n=t.data.length;
   const tk=box('tkhd',u32(7),zero(8),u32(id),zero(4),u32(duration),zero(12),
     u16(audio?256:0),zero(2),unity,u32(audio?0:width<<16),u32(audio?0:height<<16));
   const skip=audio?t.priming:0;
   const edit=box('edts',full('elst',u32(1),u32(duration),u32(skip),u16(1),u16(0)));
   const mdhd=full('mdhd',zero(8),u32(rate),u32(n*unit),u16(0x55c4),zero(2));
   const hdlr=full('hdlr',zero(4),str(audio?'soun':'vide'),zero(12),str(audio?'Sound':'Video'),[0]);
   const media=audio?full('smhd',zero(4)):box('vmhd',u32(1),zero(8));
   const stsd=full('stsd',u32(1),sampleEntry(t,audio));
   const stts=full('stts',u32(1),u32(n),u32(unit));
   const stss=audio?[]:full('stss',u32(t.keys.length),t.keys.flatMap(u32));
   const stsc=full('stsc',u32(1),u32(1),u32(1),u32(1));
   const stsz=full('stsz',u32(0),u32(n),t.data.flatMap(p=>u32(p.length)));
   const stco=full('stco',u32(n),t.data.flatMap(p=>{const offset=start;start+=p.length;return u32(offset)}));
   const stbl=box('stbl',stsd,stts,stss,stsc,stsz,stco);
   return box('trak',tk,edit,box('mdia',mdhd,hdlr,box('minf',media,dinf,stbl)))
  }
  const build=start=>box('moov',head,track(v,false,start),a?track(a,true,start+v.bytes):[]);
  const moov=build(ftyp.length+build(0).length+8);
  return new Blob([ftyp,moov,new Uint8Array(u32(8+v.bytes+(a?.bytes||0))),str('mdat'),...v.data,...(a?.data||[])],{type:'video/mp4'})
 }
 // AAC encoders may output leading padding without a negative timestamp.
 // Measure that latency separately so no calibration samples enter the export.
 async function encoderDelay(config,track,inputFrames){
  const estimate=Math.max(0,Math.round(-track.first*48000/1e6));
  if(!window.AudioDecoder)return estimate;
  let read,write,failed=null,peak=0,offset=0,position=0;
  try{
   read=new AudioDecoder({error:e=>{failed=e},output(frame){
    const samples=new Float32Array(frame.numberOfFrames);
    frame.copyTo(samples,{planeIndex:0,format:'f32-planar'});frame.close();
    for(const sample of samples){
     if(Math.abs(sample)>peak){peak=Math.abs(sample);offset=position}
     position++
    }
   }});
   read.configure({codec:config.codec,sampleRate:48000,numberOfChannels:2,description:track.config});
   write=new AudioEncoder({error:e=>{failed=e},output:chunk=>read.decode(chunk)});
   write.configure(config);
   for(let i=0;i<8;i++){
    const data=new Float32Array(2048);
    if(!i)data[512]=data[1536]=.75;
    const frame=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:1024,numberOfChannels:2,timestamp:Math.round(i*1024e6/48000),data});
    try{write.encode(frame)}finally{frame.close()}
   }
   await write.flush();await read.flush();
   if(!failed&&peak>.03&&offset>=512&&offset-512<=track.data.length*1024-inputFrames)return offset-512
  }catch{}finally{
   if(write&&write.state!=='closed')write.close();
   if(read&&read.state!=='closed')read.close()
  }
  return estimate
 }
 // Limit offline decoding by input size and duration; longer projects stay
 // on the bounded, preloaded streaming path. No media leaves this browser.
 async function frameExport(valid){
  if(!window.VideoEncoder||!window.AudioEncoder||!window.AudioData||!window.OfflineAudioContext)return;
  const clips=seq.slice(),seconds=total(),files=new Map();
  for(const c of clips){
   if(!c.file||c.demo)return;
   files.set(c.file,c.v.duration)
  }
  if(seconds>120||[...files].reduce((n,[f])=>n+f.size,0)>96*1024*1024||
     [...files.values()].reduce((n,d)=>n+d,0)>240)return;
  const width=canvas.width,height=canvas.height;
  const vc={codec:'avc1.42E01F',width,height,bitrate:6000000,framerate:30,avc:{format:'avc'}};
  const ac={codec:'mp4a.40.2',numberOfChannels:2,sampleRate:48000,bitrate:160000};
  if(!(await VideoEncoder.isConfigSupported(vc)).supported||!(await AudioEncoder.isConfigSupported(ac)).supported)return;
  if(!valid())return;
  const decoded=new Map(),decoder=new OfflineAudioContext(2,1,48000);
  hint.textContent='正在准备分段原声，可随时取消。';
  for(const file of files.keys()){
   if(!valid())return;
   const bytes=await file.arrayBuffer();
   try{decoded.set(file,await decoder.decodeAudioData(bytes))}
   catch{
    // A video-only MP4 can be exported silently. Never discard an unknown audio track.
    const data=new Uint8Array(await file.arrayBuffer());
    let video=false,sound=false;
    for(let i=0;i+16<data.length;i++){
     if(data[i]!==104||data[i+1]!==100||data[i+2]!==108||data[i+3]!==114)continue;
     const kind=String.fromCharCode(...data.subarray(i+12,i+16));
     if(kind==='soun')sound=true;if(kind==='vide')video=true
    }
    if(sound||!video)return
   }
  }
  if(!valid())return;
  const retain=()=>({data:[],keys:[],bytes:0,first:null,last:-Infinity});
  const picture=retain(),music=decoded.size||clips.some(c=>c.narrator)?retain():null;
  let failed=null,encoder,audio;
  const callbacks=t=>({
   output(chunk,metadata){
    if(chunk.timestamp<=t.last){failed=Error('编码顺序异常');return}
    if(metadata.decoderConfig?.description)t.config=new Uint8Array(metadata.decoderConfig.description);
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
    t.data.push(data);t.bytes+=data.length;t.first??=chunk.timestamp;t.last=chunk.timestamp;
    if(chunk.type==='key')t.keys.push(t.data.length)
   },error:e=>{failed=e}
  });
  try{
   if(music){
    const n=Math.round(seconds*48000),channels=[new Float32Array(n),new Float32Array(n)];
    let at=0;
    const joins=(a,b)=>a&&b&&a.file===b.file&&Math.abs(a.b-b.a)<.000001;
    for(const [i,c] of clips.entries()){
     const buffer=decoded.get(c.file),voice=c.narrator?.buffer,begin=Math.round(at*48000);
     at+=length(c);const end=Math.min(n,Math.round(at*48000));
     const start=Math.round(c.a*48000),offset=Math.round((c.a-(c.binding?.start||0))*48000);
     for(let channel=0;channel<2;channel++){
      const raw=buffer?.getChannelData(Math.min(channel,buffer.numberOfChannels-1));
      const spoken=voice?.getChannelData(Math.min(channel,voice.numberOfChannels-1));
      const dst=channels[channel],fadeIn=i>0&&!joins(clips[i-1],c),fadeOut=i+1<clips.length&&!joins(c,clips[i+1]);
      for(let j=begin;j<end;j++){
       const k=j-begin,voiceIndex=offset+k;
       const mix=spoken&&voiceIndex>=0&&voiceIndex<spoken.length ? .75*Math.min(1,voiceIndex/1056,(spoken.length-voiceIndex)/1056):0;
       const value=(raw?.[start+k]||0)*(1-mix)+(spoken?.[voiceIndex]||0)*mix;
       dst[j]=value*Math.min(1,fadeIn?k/96:1,fadeOut?(end-j)/96:1)
      }
     }
    }
    audio=new AudioEncoder(callbacks(music));audio.configure(ac);
    for(let j=0;j<n;j+=1024){
     if(!valid())return;
     const block=new Float32Array(2048);
     for(let k=0;k<2;k++)block.set(channels[k].subarray(j,j+1024),k*1024);
     const frame=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:1024,numberOfChannels:2,timestamp:Math.round(j*1e6/48000),data:block});
     try{audio.encode(frame)}finally{frame.close()}
     if(audio.encodeQueueSize>=64)await new Promise(resolve=>setTimeout(resolve,1))
    }
    await audio.flush();if(failed)throw failed;
    music.priming=await encoderDelay(ac,music,n)
   }
   encoder=new VideoEncoder(callbacks(picture));encoder.configure(vc);
   const frames=Math.ceil(seconds*30-.000001);
   let base=0;
   for(let i=0;i<frames;i++){
    if(!valid())return;
    const t=i/30;
    while(idx+1<clips.length&&t>=base+length(clips[idx])-.000001){base+=length(clips[idx]);idx++}
    const c=clips[idx],v=c.v,dest=Math.min(c.b-.0001,c.a+t-base+.0001);
    v.preload='auto';
    if(Math.abs(v.currentTime-dest)>.00005)v.currentTime=dest;
    if(v.seeking)await wait(v,'seeked');
    if(!valid())return;
    if(v.readyState<2)await wait(v,'loadeddata');
    if(!valid())return;
    draw();
    if(i%6===0)hint.textContent='正在逐帧导出 '+Math.floor(i/frames*100)+'% · 第 '+(idx+1)+' 段';
    const frame=new VideoFrame(canvas,{timestamp:Math.round(t*1e6),duration:33333});
    try{encoder.encode(frame,{keyFrame:i%60===0})}finally{frame.close()}
    while(encoder.encodeQueueSize>5&&valid())await new Promise(resolve=>setTimeout(resolve,4));
    if(failed)throw failed
   }
   await encoder.flush();
   if(failed||picture.data.length!==frames||!picture.keys.length||music&&!music.data.length)throw failed||Error('编码不完整');
   return cutMovie(picture,music,width,height,seconds)
  }finally{
   if(encoder&&encoder.state!=='closed')encoder.close();
   if(audio&&audio.state!=='closed')audio.close()
  }
 }
 function showExportDraft(blob,ext){
  const url=exportUrl=URL.createObjectURL(blob),cuts=seq.slice(1).map((_,i)=>Number(total(i+1).toFixed(5)));
  get.href=url;get.download='未审草稿-不可发布.'+ext;get.textContent='保存未审草稿 · 不可发布';get.hidden=false;
  const allow=$('#allowReview'),button=$('#runReview'),message=$('#reviewMessage');
  $('#reviewDraft').hidden=false;allow.checked=false;button.disabled=false;message.textContent='';
  button.onclick=async()=>{
   if(!allow.checked){message.textContent='请先授权本次检查。';return}
   allow.checked=false;button.disabled=true;message.textContent='正在核对本次导出稿的画面与声音…';
   try{
    const session=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json','X-LL-Session':'open'},body:'{}'});
    const {token}=await session.json();
    if(!token||url!==exportUrl)throw Error();
    const response=await fetch('/api/av-file',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-LL-Session':token,'X-LL-AV-Consent':'upload-six-v2','X-LL-Cuts':JSON.stringify(cuts)},body:llReviewPackage(blob,seq.map((clip,i)=>({file:clip.file,start:clip.a,seconds:clip.b-clip.a,at:total(i),kind:'video',gain:clip.demo&&clip.sound===false?0:1,intent:clip.note||''})),val('title'),[val('brief'),val('title')].filter(Boolean).join(' '))});
    const r=await response.json();
    if(!response.ok||r.passed!==true||!r.sha256)throw Error();
    const checked=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    if(r.sha256!==Array.from(new Uint8Array(checked),v=>v.toString(16).padStart(2,'0')).join(''))throw Error();
    if(exportUrl!==url||done)return;
    get.download='刘量试剪.'+ext;get.textContent='保存已验收样片';
    message.textContent='本次导出稿通过视听验收。文件指纹 '+r.sha256.slice(0,12);
   }catch{
    if(url===exportUrl&&!done){button.disabled=false;message.textContent='缺少原片或分轨、视听未通过或服务不可用。请另存重混版本重新核验，当前仅可保留未审草稿。'}
   }
  }
 }
 function invalidate(){$('#reviewDraft').hidden=true;$('#runReview').onclick=null;if(exportUrl){URL.revokeObjectURL(exportUrl);exportUrl=null}get.hidden=true}
 record.onclick=async()=>{
  if(recording){stop(true);return}
  const types=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  const mime=window.MediaRecorder&&types.find(k=>MediaRecorder.isTypeSupported(k));
  if(!mime||!canvas.captureStream||(!window.AudioContext&&seq.some(c=>!c.demo||c.sound))){hint.textContent='此浏览器不支持录制。请使用新版 Chrome 或下载交接单。';return}
  if(before)showBefore(false);
  invalidate();select(0);recording=true;abort=false;rc=null;box.classList.add('writing');for(const x of $$('input,select,textarea,button'))if(x!==record)x.disabled=true;
  record.textContent='取消录制';hint.textContent='正在按原速录制，请保持窗口在前台。';
  const generation=gen;
  const split=seq.length>1&&new Set(seq.map(c=>c.v)).size<seq.length&&seq.every(c=>!c.demo);
  const batch=split||(role===1&&seq.length>1&&new Set(seq.map(c=>c.v)).size===seq.length);
  try{
   if(batch){
    const valid=()=>!done&&!abort&&recording&&generation===gen;
    let movie;
    try{movie=await frameExport(valid)}catch(err){if(valid())console.warn('逐帧导出不可用，切换实时导出',err)}
    if(!valid())return;
    if(movie){
     pause();unlock();showExportDraft(movie,'mp4');
     seek.value=total();$('#stamp').textContent=total().toFixed(2)+' / '+total().toFixed(2)+' s';
     hint.textContent='样片已逐帧导出，点击保存到本机。';get.focus();return
    }
    position(0);
    hint.textContent='正在按原速录制，请保持窗口在前台。'
   }
   const sound=seq.some(c=>!c.demo||c.sound);if(sound)await startAudio();
   if(done||abort||!recording||generation!==gen)return;
   const v=current().v;
   if(split)makePlayheads();
   if(batch)await primeCuts();
   else if(v.readyState<2||v.seeking){v.preload='auto';if(v.readyState<2&&!v.seeking)await wait(v,'loadeddata');if(v.seeking)await wait(v,'seeked')}
   if(done||abort||!recording||generation!==gen)return;draw();
   const out=canvas.captureStream(30);if(sound)out.addTrack(bus.stream.getAudioTracks()[0].clone());
   const chunks=[];rc=new MediaRecorder(out,{mimeType:mime,videoBitsPerSecond:6000000,audioBitsPerSecond:160000});
   rc.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   rc.onerror=()=>{abort=true;pause();hint.textContent='录制中断，请重试或下载交接单。'};
   rc.onstop=()=>{
    out.getTracks().forEach(t=>t.stop());if(done)return;unlock();
    if(abort||!chunks.length){hint.textContent='未保存本次录制。';return}
    const blob=new Blob(chunks,{type:mime});showExportDraft(blob,mime.includes('mp4')?'mp4':'webm');
    hint.textContent='样片已录好，点击保存到本机。修改后请重新导出。';get.focus()
   };
   rc.start(800);if(batch)cutClock=performance.now();go()
  }catch(e){if(done||abort||generation!==gen)return;stop(true);hint.textContent='录制未完成（'+e.message+'）。请尝试 Chrome 或下载交接单。'}
 };
 $('#bridge').onclick=()=>{
  const original=seq[0]?.file;
  if(!original||seq.some(c=>c.file!==original)||seq.length>60){statusMsg('本机精剪目前接收一条有原声的本地素材，最多可选 60 段。多机素材可下载交接单。');return}
  pause();
  const data={kind:'ll.cuts',media:original,cuts:seq.map(c=>[c.a,c.b]),title:val('title'),accent:val('color')};
  const w=window.open('produce.html#receive','_blank');
  if(!w){statusMsg('请允许本网站打开制作台。');return}
  const send=e=>{
   if(e.origin!==location.origin||e.source!==w||e.data!=='ll.ready')return;
   window.removeEventListener('message',send);w.postMessage(data,location.origin)
  };
  window.addEventListener('message',send);setTimeout(()=>window.removeEventListener('message',send),300000)
 };
 $('#job').onclick=()=>{
  const spec={schema:'liuliang.brief.v1',role:role===2?'自媒体创作者':name,request:val('brief'),ratio:val('ratio'),fit:opt('fit'),effect:opt('style'),title:val('title'),accent:val('color'),references:$('#refs').checked?fxList.filter(f=>saved.has(f[0])).map(f=>({title:f[1],source:f[5],direction:f[4]})):[],owner:role===2?'liuliang-koubo-edit':'liuliang-film',review:'liuliang-review',clock:'seconds, out exclusive',clips:seq.map(({v,name,a,b,demo,note},i)=>({source:name,example:demo,duration:v.duration,in:a,out:b,at:+total(i).toFixed(6),note}))};
  if(boards.length)spec.storyboard=boards;
  if(role===2){spec.highlights=liveCues();spec.titleDuration=Math.min(3,total())}
  if(role===3)spec.brand={name:val('title'),benefit:val('benefit'),cta:val('cta'),ctaStart:total()-Math.min(2,total()*.42),color:val('color')};
  if(role===1&&previous)spec.assembly={method:'equal center excerpts',count:previous.length,duration:total()};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(spec,null,2)],{type:'application/json'}));a.download='刘量剪辑交接单.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 };
 function visibility(){if(document.hidden&&recording)stop(true)}
 document.addEventListener('visibilitychange',visibility);
 desk.addEventListener('close',()=>{done=true;stop(true);release();invalidate();ctx?.close();document.removeEventListener('visibilitychange',visibility);desk.removeEventListener('keydown',shortcuts);delete box.dataset.role;box.replaceChildren()},{once:true});
 refresh();size();
 const imported=Array.from(options.files||[]).filter(x=>x instanceof File);
 const startup=imported.length?add(imported):null;
 if(startup)startup.then(()=>{if(!done&&role===1&&[6,15,30,60].includes(+options.target))draft()})
}

// Files go to the authenticated loopback service. The manifest cannot name paths.
function llReviewPackage(movie,segments,title,script){
 const media=[],index=new Map();
 const clips=segments.map(({file,start,seconds,at,kind,gain,layout,intent})=>{
  if(!(file instanceof Blob)||!file.size)throw Error('缺少本次原片，只能保留未审草稿。');
  if(!index.has(file)){index.set(file,media.length);media.push(file)}
  return {index:index.get(file),start,seconds,at,kind,gain,layout,intent}
 });
 const files=[movie,...media];
 const meta=new TextEncoder().encode(JSON.stringify({version:2,title,script,clips,sizes:files.map(file=>file.size)}));
 const length=new ArrayBuffer(4);new DataView(length).setUint32(0,meta.byteLength);
 const pkg=new Blob([length,meta,...files],{type:'application/octet-stream'});
 if(pkg.size>2*1024**3)throw Error('本机核验文件合计超过 2 GB。请分段整理，当前仅可保存未审草稿。');
 return pkg
}

const llKey='ll.sandbox.edit',llDemo=false/*LL_EXAMPLE*/
function llBar(reset,extra=''){
 const b=document.getElementById('ll-seed')||document.body.insertBefore(document.createElement('div'),document.body.firstChild)
 b.style.cssText='padding:10px;display:flex;gap:9px;flex-wrap:wrap;align-items:center;font:14px system-ui;position:relative;z-index:5;flex:none;grid-column:1/-1'
 b.innerHTML=(llDemo?'脱敏演示 · 修改仅保存在本机 <button type="button" id="ll-reset">恢复演示数据</button>':'个人空间')+'<button type="button" id="ll-mode">'+(llDemo?'使用我的数据':'体验演示数据')+'</button>'+(llDemo?extra:'')
 b.querySelector('#ll-mode').onclick=()=>{location.href='http://127.0.0.1:'+(Number(location.port)+(llDemo?-10000:10000))+'/'}
 if(llDemo)b.querySelector('#ll-reset').onclick=async e=>{try{await reset();location.reload()}catch(err){e.target.textContent='恢复失败 · 重试'}}
}

async function llClips(){
 return Promise.all([["fx0.mp4", "AI 响应汇入", "shotcraft-ai-stream-response"], ["fx1.mp4", "骨架装配落字", "shotcraft-assemble-then-type-flyin"], ["fx2.mp4", "对焦框轮换", "shotcraft-avatar-bracket-carousel"], ["fx3.mp4", "分环生长染色", "shotcraft-avatar-grid-radial-build-colorize"], ["fx4.mp4", "空间步进演示", "shotcraft-basic-3d-scene"], ["fx5.mp4", "递进硬切串", "shotcraft-beat-cut-accelerando"], ["fx6.mp4", "逐词模糊入场", "shotcraft-blur-slide"], ["fx7.mp4", "底推换章", "shotcraft-bottom-push-stack-wipe"]].map(async ([file,title,id])=>{
  const r=await fetch('/media/'+file)
  if(!r.ok)throw Error('读取素材失败')
  return new File([await r.blob()],'动效 · '+title+' · '+id+'.mp4',{type:'video/mp4'})
 }))
}

async function llTimeline(){
 const files=await llClips()
 if(!desk.open)launch(1,'none',{files,target:6,llSeed:true})
}
window.addEventListener('load',()=>{
 llBar(()=>{},'<button id="ll-open">打开素材库动效时间线</button>')
 if(llDemo){document.getElementById('ll-open').onclick=llTimeline}
})

window.addEventListener('load',()=>{

;;(()=>{
const [id,steps,example]=["edit", ["选择口播、批量快剪或品牌短片，导入本机视频。", "确认声音和画幅，调整时间线入点、出点和顺序。", "先预览再导出，正式交付仍需要视听审片。"], "点击打开素材库动效时间线，可调整片段顺序和入出点。"]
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

if(!demo){
 const files=add('input','');files.type='file';files.accept='video/*';files.multiple=true
 files.onchange=()=>{if(files.files.length)launch(1,'none',{files:[...files.files]})}
}

})()


})

window.addEventListener('load',()=>{
;(()=>{
 const id='edit'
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
