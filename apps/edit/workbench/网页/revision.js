/* Save each new cut separately. Only numbered intervals and local evidence
   categories enter the model request. Apply validated instructions to files here. */
(()=>{
 'use strict';
 const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(2).padStart(5,'0');
 const fmt=x=>+x.toFixed(3);
 const len=rows=>rows.reduce((s,x)=>s+x.seconds,0);
 const issue=t=>{throw Error(t)};
 const tags=['笑声','鸟叫','流水','海浪','对白','风声','掌声','音乐','脚步','环境声'];
 function payload(clips,files){
  return clips.map((c,i)=>{
   const b=c.binding||{},audio=tags.filter(k=>String(b.audioEvidence||'').includes(k));
   return {source:files.indexOf(c.file)+1,id:i+1,start:fmt(c.a),seconds:fmt(c.b-c.a),
    label:'成片起点 '+fmt(clips.slice(0,i).reduce((s,p)=>s+p.b-p.a,0))+' 秒，原片总长 '+fmt(c.v.duration)+' 秒，原音量 '+Math.round(c.v.volume*100)+'% '+audio.join('、')}
  })
 }
 async function apply(clips,ops,files){
  const changes=[],removed=new Set(),rows=clips.map((c,i)=>({...c.binding,id:i+1,file:c.file,start:c.a,seconds:c.b-c.a,volume:c.v.volume,note:c.note,narration:c.narrator?.file}));
  const order=rows.slice();
  for(const o of ops){
   const r=rows[o.id-1],c=clips[o.id-1],msg=[];
   if(!r)issue('找不到指定片段。');
   const at=len(rows.slice(0,o.id-1).map(x=>({seconds:clips[x.id-1].b-clips[x.id-1].a})));
   let offset=0;
   if(o.drop){removed.add(r);msg.push('已删除')}
   else{
    let limit=c.v.duration;
    if(o.sound){
     const hits=await window.llFindSound(files,o.sound),use=hits[0];
     if(!use)issue('当前素材中没有可定位的「'+o.sound+'」，保留了原版。');
     if(use.file!==r.file||Math.abs(use.start-r.start)>.01||Math.abs(use.seconds-r.seconds)>.01){
      Object.assign(r,{file:use.file,start:use.start,seconds:use.seconds,voice:'现场原声',visual:'',audioEvidence:o.sound,audioState:'yes'});
      limit=clips.find(x=>x.file===r.file).v.duration;
      msg.push('换成含「'+o.sound+'」的片段')
     }
    }
    if(o.left||o.right){
     const a=r.start+o.left,b=r.start+r.seconds+o.right;
     if(a<-.002||b>limit+.002||b-a<.06)issue('这个改法超出原片可用范围，保留了原版。');
     if(o.left)msg.push('开头'+(o.left>0?'剪掉':'多留')+fmt(Math.abs(o.left))+' 秒');
     if(o.right){msg.push('结尾'+(o.right<0?'剪掉':'多留')+fmt(Math.abs(o.right))+' 秒');if(!o.left)offset=Math.min(r.seconds,b-a)}
     r.start=Math.max(0,a);r.seconds=Math.min(limit,b)-r.start
    }
    if(o.volume>=0&&Math.abs(r.volume-o.volume)>.001){
     r.volume=o.volume;msg.push(o.volume?'原声调至 '+Math.round(o.volume*100)+'%':'静音')
    }
    if(o.position&&o.position!==o.id){order.splice(order.indexOf(r),1);order.splice(o.position-1,0,r);msg.push('移到第 '+o.position+' 段')}
    if(o.cutTo>o.cutFrom){
     const a=o.cutFrom-at,b=o.cutTo-at;
     if(o.sound||o.left||o.right||a<.05||b>r.seconds-.05)issue('删除区间需要落在同一段内，请说明要删的起止秒数。');
     const tail={...r,start:r.start+b,seconds:r.seconds-b};
     r.seconds=a;order.splice(order.indexOf(r)+1,0,tail);offset=a;msg.push('剪掉 '+stamp(o.cutFrom)+' 至 '+stamp(o.cutTo))
    }
   }
   if(msg.length)changes.push({r,at:at+offset,offset,label:'第 '+o.id+' 段'+msg.join('，')})
  }
  const keep=order.filter(r=>!removed.has(r));
  if(!keep.length)issue('无法删除整条成片，已保留原版。');
  if(!changes.length)issue('当前版本已经符合这些剪点或音量要求，没有另存重复版本。');
  const diff=changes.map(({r,at,offset,label})=>({before:at,after:Math.min(len(keep),len(order.slice(0,order.indexOf(r)).filter(x=>!removed.has(x)))+offset),label}));
  return {bound:keep.map(({id,...r},i)=>({...r,shot:i+1})),diff}
 }
 window.llReviseReview=(file,t,note,duration)=>launch(0,'none',{review:true,firstCut:true,focusAt:t,autoRequest:note,bound:[{file,start:0,seconds:duration,shot:1}]});
 window.llMountRevision=({box,role,clips,state,projectId,stop,seek,cursor,submit,switchTo,autoRequest,locked})=>{
  const el=document.createElement('div');el.className='answerCut';
  el.innerHTML='<div class="versionLinks"></div><div class="changes"></div><p class="why"></p><div class="points"></div><form class="askBox"><textarea aria-label="告诉 AI 怎么改" maxlength="480" rows="2" placeholder="这里想怎么改？比如，这段结尾多留半秒。"></textarea><div class="askFoot"><output></output><button class="btn orange compact">让 AI 修改</button></div></form><div class="revisionState" role="status"></div>';
  box.querySelector('.settings h3').after(el);
  const q=s=>el.querySelector(s),txt=q('textarea'),form=q('form'),status=q('.revisionState'),send=q('form button');
  const files=Array.from(new Set(clips.map(c=>c.file)));
  const btn=(parent,text,fn)=>{const b=document.createElement('button');b.type='button';b.className='link';b.textContent=text;b.onclick=()=>{if(!locked()&&!pending)fn()};q(parent).append(b);return b};
  let pending=false;
  const update=()=>{
   if(pending)return;
   const {t,i}=cursor();
   q('output').textContent=stamp(t)+' · 第 '+(i+1)+' 段';
   for(const b of q('.points').children)b.setAttribute('aria-current',+b.dataset.i===i?'true':'false')
  };
  const diffs=state.diff||[];
  const jump=t=>{stop();seek(t);update()};
  const go=(id,at)=>{stop();switchTo(id,Math.max(0,at-.65),files)};
  const related=window.llRelatedCuts(projectId,state.previousId);
  let focus=0;
  if(related.before)btn('.versionLinks','回看上一版',()=>go(related.before.id,diffs[focus]?.before??cursor().t));
  if(related.after)btn('.versionLinks','查看第 '+related.after.version+' 版',()=>go(related.after.id,related.after.diff?.[0]?.after??cursor().t));
  for(const [k,d] of diffs.entries())btn('.changes',stamp(d.after)+'  '+d.label,()=>{focus=k;jump(d.after)});
  q('.why').textContent=String(state.summary||'').replace(/\s*·\s*\d+ tokens$/,'');
  if(!diffs.length&&clips.length>1){
   let at=0;
   clips.forEach((c,i)=>{const t=at;btn('.points','第 '+(i+1)+' 段  '+stamp(t),()=>jump(t)).dataset.i=i;at+=c.b-c.a})
  }
  for(const c of clips){c.v.addEventListener('timeupdate',update);c.v.addEventListener('seeked',update)}
  txt.onfocus=()=>{if(!locked()){stop();update()}};
  txt.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}};
  update();
  form.onsubmit=async e=>{
   e.preventDefault();if(pending||locked())return;
   const request=txt.value.trim();
   if(!request){txt.focus();return}
   if(clips.length>180){status.textContent='当前版本超过 180 段，暂不支持整片返修。';return}
   stop();update();pending=send.disabled=txt.disabled=true;
   status.textContent='AI 正在对照这一秒和前后剪点…';
   const {i,t}=cursor();
   const originalLock=box.querySelector('#record');originalLock.disabled=true;
   try{
    const result=await window.llReviseCut(role,request,payload(clips,files),i+1,t);
    if(!el.isConnected)return;
    if(!result.ops?.length){status.textContent='本版未改动。'+result.summary;return}
    status.textContent=result.ops.some(o=>o.sound)?'正在原片里找对应的声音…':'正在核对原片范围，生成新版…';
    const {bound,diff}=await apply(clips,result.ops,files);
    if(!el.isConnected||locked())return;
    await submit({bound,diff,focusAt:Math.max(0,diff[0].after-.65),summary:'你的要求 · '+request,version:state.version+1,previousId:projectId})
   }catch(e){status.textContent=e.message||'这次修改没有完成，原版已保留。'}
   finally{pending=send.disabled=txt.disabled=false;originalLock.disabled=false;update()}
  };
  if(autoRequest){txt.value=autoRequest;form.requestSubmit()}
 };
})();

