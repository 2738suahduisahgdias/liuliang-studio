// Rebase every overlapping layer to each review range, including hidden audio.
(() => {
'use strict';
const {stage,time,tidy,download}=window.LLStudioTracks;
function sequence(shots,compact){
 let seconds=0,planned=0;const layers=[],cuts=[];
 shots.forEach(({shot:s,index})=>{
  const shifts=[];
  if(!s.hold){
   if(!compact)shifts.push([0,s.seconds]);
   else for(const l of s.layers.filter(x=>x._file&&(!x.mute&&x.volume>0||x.kind!=='voice')).sort((a,b)=>a.at-b.at)){
    const last=shifts.at(-1);
    if(last&&l.at<=last[1]+.0001)last[1]=Math.max(last[1],l.at+l.duration);
    else shifts.push([l.at,l.at+l.duration])
   }
   for(const [start,end] of shifts){
    for(const l of s.layers){
     const a=Math.max(start,l.at),b=Math.min(end,l.at+l.duration);
     if(!l._file||b-a<.0001)continue;
     layers.push({...l,id:index+'-'+l.id+'-'+seconds,at:tidy(seconds+a-start),in:tidy(l.in+a-l.at),duration:tidy(b-a)})
    }
    cuts.push({index,at:seconds,end:tidy(seconds+end-start),original:planned+start,local:start});
    seconds=tidy(seconds+end-start)
   }
  }
  planned+=s.seconds
 });
 return {layers,seconds,cuts}
}
window.llSequence=sequence;
window.llMontage=({plan,only,select})=>{
 const shots=plan.shots.map((shot,index)=>({shot,index})).filter(x=>only===null||x.index===only);
 const dlg=document.createElement('dialog');dlg.className='mtReview';dlg.setAttribute('aria-label','多轨预览');
 dlg.innerHTML='<div class="mtReviewTop"><strong></strong><button class="mtBtn" data-closemt>返回分镜</button></div><div class="mtModes"><button>只看已配素材</button><button>保留待补空档</button><span></span></div><div class="mtMonitor"></div><div class="mtStrip"></div><div class="mtFoot"><span role="status"></span><button class="mtText" data-editmt>编辑当前镜</button><button class="mtBtn" data-exportmt>导出预览</button></div>';
 document.body.append(dlg);const get=q=>dlg.querySelector(q);
 const modes=[...dlg.querySelectorAll('.mtModes button')],pos=get('.mtModes span'),msg=get('.mtFoot span');
 const reviewChoice=LLVideoRead.choice(),reviewOutput=document.createElement('div');
 reviewOutput.className='llvr-slot';reviewOutput.setAttribute('role','status');
 const draft=document.createElement('a');draft.hidden=true;draft.className='mtBtn';draft.textContent='保存未审草稿-不可发布';
 get('.mtFoot').before(reviewChoice,reviewOutput);get('.mtFoot').append(draft);
 let checking=null,draftUrl='';
 function resetExport(){
  if(draftUrl)URL.revokeObjectURL(draftUrl);
  draftUrl='';draft.hidden=true;draft.removeAttribute('href');LLVideoRead.display(reviewOutput,null)
 }
 const view=stage(get('.mtMonitor'),plan.portrait);
 const {canvas,toggle,clock,cursor,gap}=view;
 let player,active,seq,t=0,playing=false,exporting=false,compact=true;
 const strips=get('.mtStrip'),render=get('[data-exportmt]');
 const stamp=only===null?'全片':'第 '+(only+1)+' 镜';
 const held=shots.filter(x=>x.shot.hold).length;
 get('strong').textContent=stamp+' · 多轨预览'+(held?'　已跳过 '+held+' 镜暂缓内容':'');
 function update(x){
  t=x;cursor.value=t;clock.textContent=time(x)+' / '+time(seq.seconds);
  active=seq.cuts.find(v=>x>=v.at&&x<v.end)||seq.cuts.at(-1);
  pos.textContent=active?'镜 '+(active.index+1)+'　镜内 '+time(active.local+t-active.at):'';
  const m=Math.max(0,Math.min(x,seq.seconds-.001));
  const has=seq.layers.some(l=>l.kind!=='voice'&&l.at<=m&&l.at+l.duration>m);
  gap.hidden=has;gap.textContent=!seq.seconds?'暂无可预览片段':'此处待补画面';
  strips.style.setProperty('--at',100*x/(seq.seconds||1)+'%')
 }
 function load(skip){
  resetExport();compact=skip;seq=sequence(shots,compact);cursor.max=seq.seconds;
  modes.forEach((b,i)=>b.setAttribute('aria-pressed',!i===compact));strips.replaceChildren();
  for(const x of seq.cuts){
   const b=document.createElement('button');b.textContent='镜 '+(x.index+1);b.title='镜 '+(x.index+1)+' · '+time(x.at);
   b.style.flex=String(x.end-x.at);b.onclick=()=>player.seek(x.at);strips.append(b)
  }
  toggle.disabled=!seq.layers.length;render.disabled=!seq.layers.length;
  get('[data-editmt]').disabled=!seq.cuts.length;
  const speech=shots.filter(({shot})=>!shot.hold&&shot.layers.some(window.LLTracks.clippedSpeech));
  msg.textContent=(compact?'仅拼接有素材的区间，跳过未关联文件。':'空档在导出视频中显示为黑场。')+
    (speech.length?' 镜 '+speech.map(x=>x.index+1).join('、')+' 只采用部分原声，请复听。':'');
  player.load(seq.layers,seq.seconds)
 }
 player=window.makeLayerPlayer({canvas,onState:v=>{playing=v;toggle.textContent=v?'暂停':'播放'},onTime:update,onError:e=>{msg.textContent=e}});
 function lock(b){
  exporting=b;
  for(const el of dlg.querySelectorAll('button,input'))if(el!==render)el.disabled=b;
  render.textContent=b?'取消导出':'导出预览'
 }
 render.onclick=async()=>{
  if(exporting){if(checking)checking.abort();else player.cancelExport();return}
  if(!LLVideoRead.ready(reviewChoice))return;
  resetExport();lock(true);msg.textContent='正在准备，请保持前台…';
  try{
   const blob=await player.exportVideo({onProgress:v=>{msg.textContent='浏览器实时导出 '+Math.round(v*100)+'% · 请保持前台'}});
   if(!dlg.open)return;
   checking=new AbortController();render.textContent='停止审片';msg.textContent='导出完成，正在核对声画。';
   const result=await LLVideoRead.checkExport(blob,reviewOutput,checking.signal,seq.cuts.slice(1).map(c=>c.at),
     ()=>llReviewPackage(blob,seq.layers.map(x=>({file:x._file,start:x.in,at:x.at,seconds:x.duration,kind:x.kind==='voice'?'voice':'video',
     gain:x.mute?0:x.volume,layout:x.layout||'full'})),stamp,'逐层核对画中画、动作、配音和现场声。'));
   if(checking.signal.aborted||!dlg.open){resetExport();msg.textContent='已取消本次导出。';return}
   const name=((plan.title||'分镜')+'-'+stamp+(compact?'-已配素材':'-带空档')).replace(/[\\/:]/g,'-');
   const ext=blob.type.includes('mp4')?'.mp4':'.webm';
   if(result.draft){
    draftUrl=URL.createObjectURL(blob);draft.href=draftUrl;draft.download=name+'-未审草稿-不可发布'+ext;
    draft.hidden=false;draft.focus();msg.textContent='请核对声画审片结果，再导出新版。';return
   }
   download(blob,name+ext);
   msg.textContent='预览已导出，浏览器实时录制时长可能略有浮动。'
  }catch(e){msg.textContent=e.message}finally{checking=null;lock(false)}
 };
 modes[0].onclick=()=>load(true);modes[1].onclick=()=>load(false);toggle.onclick=()=>playing?player.pause():player.play();
 cursor.oninput=()=>player.seek(+cursor.value);
 get('[data-editmt]').onclick=()=>{if(active){const n=active.index,local=tidy(active.local+t-active.at);dlg.close();select(n,local)}};
 get('[data-closemt]').onclick=()=>dlg.close();
 dlg.oncancel=e=>{if(exporting){e.preventDefault();render.click()}};
 dlg.onclose=()=>{checking?.abort();resetExport();player.destroy();dlg.remove()};
 dlg.showModal();load(true)
}
})();

