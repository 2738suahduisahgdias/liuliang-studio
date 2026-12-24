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
// Keep source selection independent of presentation, including the initial demo load.
function llDemoClips(role,key,commerce){
 const film=[['rise','蛟龙破水'],['dragon','青绿长卷'],['city','喵游汴京']];
 if(role===0)return key==='rise'?film.slice(0,2):key==='city'?film.slice(2):film;
 if(role===1)return [['sail','启航'],['ocean','海底'],['dive','潜泳']];
 if(role===2)return [['tools','软件分工 · 静音动态图层']];
 return commerce?[['fx54','示例 · 布光'],['fx14','示例 · 产品拆解'],['fx55','示例 · 转台特写']]:[['xichun','喜纯玉灵膏 · 一盏喜悦']];
}
// Local production runs a single-source talking-head pipeline. The Mac still
// probes the actual streams, frame rate and colour properties on import.
function llBridgeBlock(role,clips){
 if(role===3)return '商品实拍和品牌广告可导出样片或下载交接单。本机直送仅做口播剪辑。';
 if(!clips.length)return '本机直送需一条有原声的 MP4 或 MOV。';
 if(clips.some(c=>c.narrator))return '样片保留原声与旁白。本机直送暂不接收旁白，下载交接单时请另附音频文件。';
 const file=clips[0].file;
 if(!file||clips.length>60||clips.some(c=>c.file!==file))return '可导出样片或下载交接单。本机直送仅接收一条有原声的 MP4 或 MOV，最多 60 段。';
 if(file.size>12*1024**3)return '文件超过本机直送的 12 GB 上限，可先在此导出样片。';
 if(/\.webm$/i.test(file.name)||/webm/i.test(file.type))return 'WebM 可在这里试剪和导出。本机直送需要转码为有原声的 MP4 或 MOV 后重新导入。';
 if(!/\.(mp4|mov)$/i.test(file.name))return '当前文件可在这里试剪。本机直送需导入有原声的 MP4 或 MOV。';
 return '';
}
// A quick project contains edit decisions, never the original media.
// Use the same portable source identity as multi-track project relinking.
async function llQuickFingerprint(file){
 return window.LLTracks?.fingerprint?.(file)||''
}
async function llMatchesQuickSignature(f,sig){
 if(!/^[a-f\d]{64}$/i.test(sig))return await llQuickFingerprint(f)===sig;
 // Earlier local drafts used only the first, middle and last 64 KiB.
 if(!crypto.subtle)return false;
 const n=65536,mid=Math.floor((f.size-n)/2);
 const bytes=f.size<=3*n?f:new Blob([f.slice(0,n),f.slice(mid,mid+n),f.slice(-n)]);
 const digest=await crypto.subtle.digest('SHA-256',await bytes.arrayBuffer());
 return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')===sig
}
function llQuickPlan(data){
 const quick=data?.schema==='liuliang.quick.v1',brief=data?.schema==='liuliang.brief.v1';
 if(!quick&&!brief||!Array.isArray(data.clips)||!data.clips.length||data.clips.length>1000)throw Error('请选择有效的快捷剪辑工程或剪辑交接单。');
 const modes=['剪辑师','外拍素材','自媒体创作者','品牌内容团队'];
 let role=quick?data.editor:modes.indexOf(data.role);
 if(!quick&&role<0)role=({'成片修改与审片':0,'旅行选镜':1,'口播净剪':2,'品牌广告':3,'电商商品实拍':3})[data.role];
 if(![0,1,2,3].includes(role))throw Error('无法确定原来的剪辑类型。');
 const review=role===0&&(data.role==='成片修改与审片'||Array.isArray(data.reviewNotes));
 const trip=role===1&&data.role==='旅行选镜';
 const cleanSpeech=role===2&&(data.role==='口播净剪'||data.clips.some(c=>c?.voice==='口播原声'));
 const assets=new Map(),clips=[];
 function asset(key,source,duration){
  if(typeof source!=='string'||!source||source.length>512||!Number.isFinite(duration)||duration<=0)throw Error('素材名称或原片时长无效。');
  if(quick){
   const item=Array.isArray(data.assets)&&Number.isInteger(key)&&key>=0&&data.assets[key];
   if(item?.name!==source||!Number.isSafeInteger(item.size)||item.size<=0)throw Error('工程素材清单不完整。');
   assets.set(key,item);
  }else{
   key=source.normalize();
   if(assets.has(key)&&Math.abs(assets.get(key).duration-duration)>.001)throw Error('旧交接单有多条不同长度的同名素材，无法安全恢复。');
   assets.set(key,{name:source,duration})
  }
  return key
 }
 for(const c of data.clips){
  if(c?.example)throw Error('示例素材需要从对应示例重新打开。');
  if(!Number.isFinite(c?.in)||!Number.isFinite(c.out)||c.in<0||c.out-c.in<.05-1e-6||c.out>c.duration+.001)throw Error('工程中有剪点超出原片，请检查导入的文件。');
  const video=asset(c.asset,c.source,c.duration);
  const audio=c.narration?asset(c.voiceAsset,c.narration.source,c.narration.duration):null;
  clips.push({c,video,audio});
 }
 return {role,review,trip,cleanSpeech,assets,clips,quick}
}
async function llMatchQuickAssets(assets,files){
 const matched=new Map(),missing=[];
 for(const [key,item] of assets){
  let results=files.filter(f=>f.name.normalize()===item.name.normalize()&&(!item.size||item.size===f.size));
  if(item.signature){
   const valid=[];
   for(const f of results)if(await llMatchesQuickSignature(f,item.signature))valid.push(f);
   results=valid
  }else if(item.modified)results=results.filter(f=>f.lastModified===item.modified);
  if(results.length===1)matched.set(key,results[0]);
  else missing.push(item.name+(results.length>1?'（重名，请单独选原片）':''))
 }
 return {matched,missing}
}
window.llOpenQuickProject=async function(data,files=[]){
 const {role,review,trip,cleanSpeech,assets,clips,quick}=llQuickPlan(data);
 const media=[...files].filter(f=>f instanceof File&&!/\.json$/i.test(f.name));
 const attempt=async(selected,relink)=>{
  const {matched,missing}=await llMatchQuickAssets(assets,selected);
  if(relink&&!relink.open)return;
  if(missing.length){
   const modal=relink||document.createElement('dialog');
   if(!relink){
    modal.style.cssText='width:min(480px,94vw);padding:24px;color:var(--ll-ink);background:var(--ll-surface);border:1px solid var(--ll-border);border-radius:18px';
    modal.innerHTML='<h3>关联工程原片</h3><p></p><ul style="overflow-wrap:anywhere;max-height:32vh;overflow:auto"></ul><div class="edbar"><button class="btn orange compact">选择原片和旁白</button><button class="btn border compact">取消</button></div>';
    const [choose,cancel]=modal.querySelectorAll('button');
    cancel.onclick=()=>modal.close();
    choose.onclick=()=>window.LLStudioTracks.pick('video/*,audio/*,.mp4,.mov,.webm,.m4v,.wav,.m4a',true,chosen=>{
     choose.disabled=true;
     attempt([...new Set([...matched.values(),...chosen])],modal)
      .catch(e=>{modal.querySelector('p').textContent=e.message}).finally(()=>{choose.disabled=false})
    });
    modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal()
   }
   modal.querySelector('p').textContent=(selected.length?'部分素材不匹配或缺失。':'工程只保存剪点和设置。')+'还需选择以下 '+missing.length+' 份原文件。'+(quick?'':'旧交接单缺少文件指纹，请核对同名素材。');
   modal.querySelector('ul').replaceChildren(...missing.map(name=>{const el=document.createElement('li');el.textContent=name;return el}));
   return
  }
  if(desk.open)throw Error('请先关闭正在编辑的工程。');
  if(quick&&data.role==='双片对比'){
   if(clips.length!==2)throw Error('对比工程需要原来的 A、B 两版视频。');
   relink?.close();document.querySelector('#board[open]')?.close();
   window.openCompare(clips.map(c=>matched.get(c.video)),data);return
  }
  const bound=clips.map(({c,video,audio},i)=>({
   file:matched.get(video),shot:Number.isInteger(c.shot)&&c.shot>0?c.shot:i+1,
   start:c.in,seconds:c.out-c.in,expectedDuration:c.duration,narration:matched.get(audio),
   plannedIn:c.plannedIn,plannedSeconds:c.plannedSeconds,note:c.note,visual:c.visual,
   volume:c.volume,voice:c.voice,dialogue:c.dialogue,origin:c.origin,need:c.need,audioState:c.audioState,audioEvidence:c.audioEvidence
  }));
  const notes=[];
  if(review&&Array.isArray(data.reviewNotes))for(const n of data.reviewNotes){
   const file=matched.get(quick?n?.asset:String(n?.source).normalize());
   if(file&&typeof n?.source==='string'&&file.name.normalize()===n.source.normalize()&&Number.isFinite(n.sourceTime)&&n.sourceTime>=0&&typeof n.text==='string')notes.push({file,sourceTime:n.sourceTime,text:n.text.slice(0,240)})
  }
  relink?.close();
  document.querySelector('#board[open]')?.close();
  launch(role,'none',{review,trip,cleanSpeech,bound,firstCut:!!(trip||cleanSpeech||review&&data.version),commerce:data.projectType==='电商商品实拍',
   title:String(data.title||''),brief:String(data.request||''),restored:{data,notes,quick}})
 };
 return attempt(media)
};
// Compute the missing portions in original time, not in the compacted cut.
// Adjacent split halves remain adjacent after reopening a project.
function llQuickGaps(seq){
 const files=new Map(),gaps=[];
 seq.forEach((c,i)=>{
  if(!c.file)return;
  if(!files.has(c.file))files.set(c.file,[]);
  files.get(c.file).push({c,i})
 });
 for(const parts of files.values()){
  parts.sort((x,y)=>x.c.a-y.c.a);
  let end=0,last;
  for(const row of parts){
   if(row.c.a-end>=.05-1e-6)gaps.push({a:end,b:row.c.a,anchor:row.c,pos:row.i});
   if(row.c.b>end){end=row.c.b;last=row}
  }
  if(last&&last.c.v.duration-end>=.05-1e-6)gaps.push({a:end,b:last.c.v.duration,anchor:last.c,pos:last.i+1})
 }
 return gaps
}
function openEditor(role,preset,options={}){
 if(desk.open)return;
 const box=document.querySelector('#workspace');
 const $=s=>box.querySelector(s),$$=s=>[...box.querySelectorAll(s)];
 const [persona,,,description,ar,style,title]=scenarios[role];
 const commerce=role===3&&options.commerce===true;
 const quickMode=options.cleanSpeech||options.trip;
 if(options.cleanSpeech&&options.autoCuts?.length&&options.files?.[0]){
  options.bound=options.autoCuts.map(([start,end],i)=>({file:options.files[0],shot:i+1,start,seconds:end-start,voice:'口播原声'}))
 }
 const name=options.review?'成片修改与审片':options.cleanSpeech?'口播净剪':options.trip?'旅行选镜':commerce?'电商商品实拍':persona;
 const intro=options.review?'空格播放或暂停。停在要修改的地方写意见，点时间码回看。用 I 和 O 调整剪口，交接单仅含保留片段的意见。':options.cleanSpeech?'试听剪口后调整入点和出点。需要保留某次停顿，可以在「已剪出」里恢复这一段。':options.trip?'已带入选中的旅行片段。可调整顺序和剪点，逐段核对现场声。':commerce?'依次放入商品全貌、细节和使用演示。让每条卖点都能在实拍里看到，片尾可加购买提示。':description;
 const restored=options.restored,initialData=restored?.data;
 let projectId=restored?.quick&&/^[0-9a-f-]{36}$/i.test(initialData.id)?initialData.id:crypto.randomUUID();
 const versionInfo=initialData||options;
 const cutState={
  version:Number.isSafeInteger(versionInfo.version)&&versionInfo.version>0?versionInfo.version:1,
  previousId:typeof versionInfo.previousId==='string'?versionInfo.previousId:null,
  summary:String(versionInfo.summary||'').slice(0,540),
  diff:Array.isArray(versionInfo.diff)?versionInfo.diff.filter(d=>d&&Number.isFinite(d.before)&&Number.isFinite(d.after)&&typeof d.label==='string').slice(0,30):[]
 };
 const boundMode=Array.isArray(options.bound);
 const bindings=boundMode?options.bound.map(b=>({...b})):[];
 const canReturn=typeof options.backToBoard==='function';
 document.querySelector('#mode').textContent='剪辑台　/　'+name;
 const labels=[options.review?'时间点与修改意见':'镜头精剪',options.trip?'旅行片段':'素材快剪',options.cleanSpeech?'口播净剪':'口播包装',commerce?'商品实拍':'品牌短片'];
 const extras=[
  `<div class="roleTools"><label>当前镜头的修改意见<input id="shotNote" maxlength="240" placeholder="例如，保留原声，片尾补一段产品特写"></label>
   <div class="roleActions"><button class="link" id="before" aria-pressed="false">对照原画</button><button class="link" id="join">回看剪口</button></div>
   <small>按 I 标入、O 标出、空格播放。意见随镜头一起写入交接单。</small></div>`,
  `<div class="roleTools"><div class="roleActions"><label>目标时长<select id="target"><option value="6">6 秒</option><option value="15" selected>15 秒</option><option value="30">30 秒</option><option value="60">60 秒</option></select></label><button class="btn border compact" id="draft">生成初剪</button><button class="link" id="undoDraft" hidden>撤回初剪</button></div>
   <small id="draftInfo" role="status">按顺序均分时长，每段取中间部分。文件多时等距抽取，素材短时不重复。不会自动判断精彩程度。</small></div>`,
  `<div class="roleTools"><label>重点字<input id="focusText" maxlength="22" placeholder="例如，这一步交给谁？"></label>
   <div class="roleActions"><label>停留时长<select id="focusLen"><option value="1">1 秒</option><option value="2" selected>2 秒</option><option value="3">3 秒</option><option value="5">5 秒</option></select></label><button id="focusAdd" class="btn border compact">从当前时刻添加</button></div>
   <small id="focusTip" role="status">重点字按成片时间显示。调整剪点后记得检查时机。</small><div id="cueList"></div></div>`,
  `<div class="roleTools"><label>${commerce?'卖点字幕':'产品卖点'}<input id="benefit" maxlength="26" placeholder="${commerce?'填写画面中看得见的特点':'写一句让人记住产品的话'}"></label><label>${commerce?'片尾购买提示':'结尾行动语'}<input id="cta" maxlength="18" placeholder="${commerce?'例如，查看商品详情':'例如，预约到店体验'}"></label><div class="roleActions"><button class="link" id="lastShot">预览结尾</button><small>片尾最多显示 2 秒</small></div></div>`
 ];
 box.innerHTML=`<div class="intro"></div>
 <div class="cutgrid">
 <section class="view">
 <div class="monitor"><canvas id="screen" width="1280" height="720"></canvas><button class="btn border compact" id="try">载入示例素材</button></div>
 <div class="controls"><button id="playCut" title="播放或暂停" aria-label="播放或暂停">${ico('play')}</button><input type="range" aria-label="时间线" id="seek" value="0" min="0" max="1" step=".01"><code id="stamp">0.00 / 0.00 s</code></div>
 <div class="edbar"><label class="btn orange compact">${ico('plus')} 添加视频<input id="local" type="file" multiple accept="video/*,.mov,.mp4,.m4v,.webm"></label>
 <button class="btn border compact" id="quick">每段取 3 秒</button><button class="link" id="chronology">按修改日期排序</button><button class="link" id="sort">按文件名排序</button><button class="link" id="clear">清空</button></div>
 <div id="clips"></div>
 <div class="trim" hidden><label>入点 / 秒<input type="number" id="start" min="0" step=".01"></label><button id="hereIn">标入</button>
 <label>出点 / 秒<input type="number" id="end" min="0" step=".01"></label><button id="hereOut">标出</button><button id="split">分割</button></div>
 <small id="stat" role="status"></small>
 <details id="omitted" hidden><summary></summary><div class="roleTools"></div></details>
 </section>
 <aside class="settings">
 <h3>${labels[role]}</h3>
 ${role!==3?extras[role]:''}
 <div class="titleline"><label>${commerce?'商品名':role===3?'品牌名':role===2?'开场标题':'画面标题'}<input id="title" maxlength="${role===3?24:40}" placeholder="可留空"></label><label>${role===3&&!commerce?'品牌色':'强调色'}<input type="color" id="color" value="#ff6031"></label></div>
 ${role===3?extras[role]:''}
 <div class="pair"><label>画幅<select id="ratio"><option>16:9</option><option>9:16</option><option>1:1</option></select></label>
 <label>画面适配<select id="fit"><option>完整显示</option><option>铺满裁切</option></select></label></div>
 <label>剪法<select id="style"><option value="none">原画直切</option><option value="fx58">映序 58 · 放映机漏光</option><option value="fx59">映序 59 · 撕纸显色</option><option value="fx60">映序 60 · 动态拍立得</option><option value="brand">品牌色条</option></select></label>
 <details id="handoff" ${role===0||options.brief?'open':''}><summary>剪辑交接单</summary>
 <label>制作要求<textarea id="brief" rows="2" placeholder="哪些镜头需要动效，哪些必须保留？"></textarea></label>
 <label class="check"><input type="checkbox" id="refs" checked>附上 ${saved.size} 个收藏的动效参考</label>
 <small>交接单记录来源、剪点、包装参数和要求。请另附原片。</small></details>
 <div class="edbar"><button class="btn orange compact" id="record">${ico('save')} 导出样片</button><button class="btn border compact" id="saveQuick">保存可编辑工程</button><button class="btn border compact" id="job">下载交接单</button><button class="btn border compact" id="bridge">交给本机制作</button></div>
 <small id="quickNotice" role="status">工程保存剪点和设置。重开时请保留原片和旁白文件。</small>
 <small id="bridgeInfo" role="status"></small>
 <small id="hint" role="status">样片短边 720 像素。优先按 30 帧逐帧导出。</small>
 <a class="btn orange compact" id="get" hidden>保存样片</a>
 </aside></div>`;
 const introLine=$('.intro');
 introLine.textContent=boundMode&&!quickMode&&!restored?'按分镜顺序保留所选片段和原声。点击镜头核对内容，返回分镜可更换素材。剪辑台内的调整请先保存可编辑工程。':intro;
 if(canReturn){
  const back=document.createElement('button');back.id='backToBoard';back.className='btn border compact';back.type='button';back.textContent='返回分镜';
  back.onclick=()=>{
   if(recording||done)return;
   pause();
   desk.addEventListener('close',()=>options.backToBoard(),{once:true});
   desk.close()
  };
  introLine.prepend(back,'　')
 }
 const showBinding=boundMode&&(!restored||quickMode||initialData.clips.some(c=>c.shot));
 if(boundMode){
  const alert=document.createElement('div');alert.id='boundAlert';alert.setAttribute('role','alert');alert.hidden=true;
  alert.style.overflowWrap='anywhere';introLine.append(alert);
 }
 if(showBinding){
  const context=document.createElement('section');context.id='boundShot';context.className='roleTools';
  context.setAttribute('aria-label',quickMode?'当前片段':'当前分镜');context.setAttribute('aria-live','polite');context.style.overflowWrap='anywhere';
  $('.settings h3').after(context);
  if(role===1)$('#target').closest('.roleTools').hidden=true;
  $('#local').closest('label').title=quickMode?'追加完整片段': '追加的片段不绑定分镜。如需替换某一镜，请返回分镜选择。'
 }
 desk.showModal();desk.scrollTop=0;
 const canvas=$('#screen'), g=canvas.getContext('2d',{alpha:false}),status=$('#stat'), record=$('#record'),play=$('#playCut'),seek=$('#seek'),get=$('#get'),hint=$('#hint');
 const reviewChoice=LLVideoRead.choice(),reviewOutput=document.createElement('div');
 reviewOutput.className='llvr-slot';reviewOutput.setAttribute('role','status');
 record.parentElement.before(reviewChoice);hint.after(reviewOutput);
 let checking=null;
 box.dataset.role=String(role);$('#ratio').value=ar;$('#style').value=preset||style;if(!$('#style').value)$('#style').value='none';
 $('#title').value=String(options.title??'').slice(0,$('#title').maxLength);
 $('#brief').value=options.brief??'';
 if(role===1){
  if(!quickMode)$('#fit').value='铺满裁切';
  if([6,15,30,60].includes(+options.target))$('#target').value=String(options.target)
 }
 const val=id=>$('#'+id).value, opt=id=>$('#'+id).selectedOptions[0].text;
 let seq=[],idx=0,run=false,busy=false,done=false,raf,ctx,bus,rc,recording=false,abort=false,exportUrl,gen=0;
 let previous=null,cues=[],before=false,until=Infinity;
 if(restored){
  const d=initialData;
  if(['9:16','16:9','1:1'].includes(d.ratio))$('#ratio').value=d.ratio;
  if(['完整显示','铺满裁切'].includes(d.fit))$('#fit').value=d.fit;
  if(/^#[\da-f]{6}$/i.test(d.accent))$('#color').value=d.accent;
  $('#style').value=Array.from($('#style').options).find(o=>o.value===d.style||o.textContent===d.effect)?.value||'none';
  $('#refs').checked=!!d.references?.length;
  if(role===3){$('#benefit').value=String(d.brand?.benefit||'').slice(0,26);$('#cta').value=String(d.brand?.cta||'').slice(0,18)}
  if(role===2&&Array.isArray(d.highlights))cues=d.highlights.filter(x=>typeof x?.text==='string'&&Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.start>=0&&x.end>x.start);
  if(options.review)$('#shotNote').value=String(d.pendingNote||'').slice(0,240);
 }
 const urls=new Set(), videos=new Set(),nodes=new Map();
 let reading=null;
 const hasNarration=()=>seq.some(c=>c.narrator);
 const voiceGain=.75,originalUnderVoice=.25;
 const current=()=>seq[idx],length=c=>c.b-c.a,total=(n=seq.length)=>seq.slice(0,n).reduce((s,c)=>s+length(c),0);
 const time=()=>current()?total(idx)+Math.max(0,Math.min(length(current()),current().v.currentTime-current().a)):0;
 const boards=boundMode?[]:(options.shots||[]);
 const sec=n=>String(+n.toFixed(3));
 const range=(a,b)=>sec(a)+'–'+sec(b)+' 秒';
 // The immutable source in-point is the narration's zero. Split halves,
 // reordered shots, trims and timeline seeks all keep that same reference.
 function voiceInfo(c,i){
  const n=c.narrator;
  if(!n)return null;
  const offset=c.a-c.binding.start,span=length(c),duration=n.buffer.duration;
  const first=Math.min(duration,Math.max(0,offset)),last=Math.min(duration,Math.max(0,offset+span));
  const delay=Math.min(span,Math.max(0,-offset)),at=total(i)+delay;
  const next=seq[i+1],continues=next?.narrator===n&&Math.abs(c.b-next.a)<.001;
  const round=x=>+x.toFixed(6);
  return {source:n.name,duration:round(duration),in:round(first),out:round(last),at:round(at),
   end:round(at+last-first),delay:round(delay),active:last>first,
   truncated:last<duration-.001&&!continues,continues:continues&&last<duration-.001,
   gain:voiceGain,originalGainDuringNarration:originalUnderVoice}
 }
 function boundContext(){
  if(!showBinding)return;
  const pane=$('#boundShot'),c=current(),b=c?.binding;
  pane.replaceChildren();
  const line=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;pane.append(el)};
  if(quickMode){
   if(!c){line('small',busy?'正在载入原片…':'没有片段，可追加视频。');return}
   line('strong','第 '+(idx+1)+' 段　'+range(total(idx),total(idx+1)));
   line('small',c.name+'　原片 '+range(c.a,c.b));
   line('small','共 '+seq.length+' 段　合计 '+sec(total())+' 秒　'+(b?.voice||'音轨未确认 · 请试听'));
   if(options.trip&&b?.visual)line('small',b.visual);
   if(options.trip&&b?.audioEvidence)line('small',b.audioEvidence);
   return
  }
  if(!c){line('small',busy?'正在核对素材与分镜时间。':'请返回分镜检查素材与入出点。');return}
  line('strong',b?'分镜 '+two(b.shot)+'　·　成片 '+range(total(idx),total(idx+1)):'追加片段 · 未绑定分镜');
  line('small','文件　'+c.name+'　'+range(c.a,c.b));
  if(!b)return;
  if(b.origin&&b.origin!==c.name)line('small','原素材　'+b.origin);
  line('div','画面　'+(b.visual||'未填写'));
  if(b.need)line('small','所需素材　'+b.need);
  line('div','台词　'+(b.dialogue||'未填写'));
  line('div','声音　'+(b.voice||'保留素材原声'));
  const n=voiceInfo(c,idx);
  if(n){
   line('div','旁白　'+n.source+'　'+(n.active?range(n.in,n.out):'本段没有旁白'));
   line('small',n.truncated?'旁白共 '+sec(n.duration)+' 秒，超出镜头的部分会截断。':
    n.continues?'旁白将在下一段接着播放。':n.active?'旁白期间压低原声，结束后恢复。':'保留原声。')
  }
 }
 const pointNotes=restored?.notes?.slice()||[];
 const noteAt=n=>seq.findIndex(c=>c.file===n.file&&c.a<=n.sourceTime&&c.b>n.sourceTime);
 function renderNotes(){
  if(!options.review)return;
  const wrap=$('#sourceNotes');wrap.replaceChildren();
  for(const n of pointNotes){
   const line=document.createElement('div'),jumpTo=document.createElement('button'),erase=document.createElement('button');
   const pos=noteAt(n);
   const stamp=two(Math.floor(n.sourceTime/60))+':'+(n.sourceTime%60).toFixed(2).padStart(5,'0');
   jumpTo.disabled=pos<0;
   jumpTo.textContent=stamp+'  '+n.text+(pos<0?'（已剪出）':'');
   jumpTo.title=(n.file?.name||'示例')+' · 原片 '+stamp;jumpTo.onclick=()=>select(pos,n.sourceTime);
   erase.textContent='移除';erase.setAttribute('aria-label','移除 '+stamp+' 的意见');
   erase.onclick=()=>{pointNotes.splice(pointNotes.indexOf(n),1);renderNotes();scheduleSave()};
   line.append(jumpTo,erase);wrap.append(line)
  }
 }
 function renderOmissions(){
  const details=$('#omitted');
  if(!options.cleanSpeech&&!options.review)return;
  const gaps=llQuickGaps(seq);
  details.hidden=!gaps.length;
  if(!gaps.length)return;
  const list=details.querySelector('div');list.replaceChildren();
  details.querySelector('summary').textContent='已剪出 '+gaps.length+' 段 · 可单独恢复';
  for(const {a,b,anchor,pos} of gaps){
   const btn=document.createElement('button');btn.className='link';btn.disabled=busy;
   btn.textContent='恢复 '+range(a,b)+(seq.some(c=>c.file!==anchor.file)?'　'+anchor.name:'');
   btn.onclick=()=>{
    if(recording||busy)return;
    pause();changed();
    const c={...anchor,a,b,note:'',binding:{shot:pos+1,start:a,seconds:b-a,voice:'原片音轨'}};
    seq.splice(pos,0,c);select(pos);
   };
   list.append(btn)
  }
 }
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
    if(undoShots){pause();invalidate();seq=undoShots;undoShots=null;select(0);scheduleSave();return}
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
  shotTools();boundContext();renderOmissions();
  const blocked=busy||!seq.length;
  [play,seek,record,...$$('#clear,#quick,#job,#bridge,#draft,#focusAdd,#before,#join,#lastShot,#shotNote')].forEach(x=>x.disabled=blocked);
  $('#try').hidden=boundMode||!!seq.length||busy||!!options.review;$('.trim').hidden=!seq.length;$('#local').disabled=busy||boundMode&&!$('#boundAlert').hidden;$('#quick').hidden=!!options.review||showBinding||role===2||role===1;
  $('#saveQuick').disabled=blocked||seq.some(c=>!c.file||c.demo);
  if(seq.some(c=>c.demo))$('#quickNotice').textContent='示例只用于试剪。导入本机原片后可保存工程。';
  $('#sort').hidden=showBinding||role!==1||seq.length<2;$('#sort').disabled=busy;
  $('#chronology').hidden=showBinding||role!==1||seq.length<2||!seq.some(c=>c.file);$('#chronology').disabled=busy;
  if(role===1){$('#undoDraft').hidden=!previous;$('#undoDraft').disabled=busy}
  if(role===0){$('#join').disabled=blocked||seq.length<2;if(!options.review)$('#shotNote').value=current()?.note||'';else {$('#addStamp').disabled=blocked;renderNotes()}}
  if(role===2)renderCues();
  const reason=llBridgeBlock(role,seq);
  $('#bridge').hidden=!!reason||!!options.review||!!options.trip;$('#bridgeInfo').hidden=!!options.review||!!options.trip;
  $('#bridge').disabled=blocked||!!reason;
  const cutVoices=hasNarration()?seq.map((c,i)=>voiceInfo(c,i)?.truncated?i+1:null).filter(Boolean):[];
  const warning=cutVoices.length?'第 '+cutVoices.join('、')+' 段旁白超出镜头，会截断。':'';
  $('#bridgeInfo').textContent=warning+(reason||'本机直送接收单路画面和原声的 MP4 或 MOV，需整数恒帧率、8 位 SDR。按源画幅制作，保留剪点、片名和颜色。重点字、效果和备注请另附交接单。');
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
     const bed=ctx.createGain();source.connect(bed);bed.connect(ctx.destination);bed.connect(bus);
     nodes.set(v,{source,bed});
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
   v.pause();source.disconnect();nodes.get(v)?.bed.disconnect();nodes.delete(v);v.removeAttribute('src');v.load()
  }
  tempPlayers.clear()
 }
 let cutClock=0,cutTimer=0;
 function pause(){clearTimeout(cutTimer);cutClock=0;stopReading();run=false;until=Infinity;gen++;cancelAnimationFrame(raf);videos.forEach(v=>v.pause());releasePlayheads();play.innerHTML=ico('play')}
 function release(){
  undoShots=null;
  pause();for(const v of videos){v.removeAttribute('src');v.load()}for(const u of urls)URL.revokeObjectURL(u);
  const demoOnly=seq.length&&seq.every(c=>c.demo);
  for(const {source,bed} of nodes.values()){source.disconnect();bed.disconnect()}
  videos.clear();urls.clear();nodes.clear();seq=[];idx=0;previous=null;cues=[];before=false;
  pointNotes.length=0;
  clearTimeout(saveTimer);
  if(!done){
   projectId=crypto.randomUUID();
   if(options.review){$('#shotNote').value='';$('#brief').value='';$('#title').value=''}
   $('#quickNotice').textContent='工程保存剪点和设置。重开时请保留原片和旁白文件。';
   invalidate();
   if(role===0)showBefore(false);
   if(role===1)$('#draftInfo').textContent='从每段中间取材，文件多时等距抽取。';
   if(role===2)$('#focusTip').textContent='重点字按成片时间显示。调整剪点后记得检查时机。';
   if(demoOnly){
    if(options.title==null&&[title,'三个工具，怎么分工？'].includes(val('title')))$('#title').value='';
    if(role===3)$('#title').placeholder='可留空'
   }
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
   remove.textContent='移除';remove.disabled=busy;remove.setAttribute('aria-label','移除重点字 '+q.text);remove.onclick=()=>{cues.splice(j,1);renderCues();draw();invalidate();scheduleSave()};
   line.append(see,remove);holder.append(line)
  })
 }
 function liveCues(){
  return cues.filter(q=>q.start<total()).map(q=>({...q,end:Math.min(q.end,total())}))
 }
 function changed(){
  undoShots=null;
  invalidate();
  scheduleSave();
  if(previous){previous=null;$('#draftInfo').textContent='已修改时间线，下次初剪会按当前选段计算。'}
 }
 function refresh(){
  if(done)return;if(recording){statusMsg('正在录制第 '+(idx+1)+' 段，共 '+seq.length+' 段');return}const list=$('#clips');list.replaceChildren();
  seq.forEach((c,i)=>{const a=document.createElement('div');a.className='clip'+(i===idx?' chosen':'');a.innerHTML=`<button class="pick"><code>${two(i+1)}</code><span></span><small>${length(c).toFixed(2)}s</small></button><button title="前移" aria-label="前移">${ico('up')}</button><button title="后移" aria-label="后移">${ico('down')}</button><button title="移除" aria-label="移除">${ico('close')}</button>`;
   const [pick,u,d,x]=a.children;
   a.querySelector('span').textContent=quickMode&&c.binding?(options.cleanSpeech?range(c.a,c.b):c.name):c.binding?'镜 '+two(c.binding.shot)+' · '+(c.binding.visual||c.name):c.name;
   pick.title=c.name+' · '+range(c.a,c.b);pick.onclick=()=>select(i);
   function move(j){pause();changed();seq.splice(i,1);seq.splice(j,0,c);select(j)}
   u.disabled=i===0;d.disabled=i===seq.length-1;u.onclick=()=>move(i-1);d.onclick=()=>move(i+1);
   x.onclick=()=>{pause();changed();if(seq.length===1){release();refresh();draw()}else{seq.splice(i,1);select(Math.min(i,seq.length-1))}};
   if(role===0&&c.note)a.classList.add('withNote');
   list.append(a)
  });
  controls();
  if(current()){const c=current();$('#start').value=+c.a.toFixed(3);$('#end').value=+c.b.toFixed(3);$('#end').max=$('#start').max=c.v.duration;statusMsg(`第 ${idx+1} 段 · 源片 ${c.v.duration.toFixed(2)} 秒 · 源片位置 ${c.v.currentTime.toFixed(2)} 秒`)}
  else{seek.value=0;$('#stamp').textContent='0.00 / 0.00 s';statusMsg('支持浏览器能播放的视频。可先载入示例试剪。')}
 }
 function position(i,t){idx=i;const c=current();c.v.preload='auto';const dest=Math.min(c.b,Math.max(c.a,t??c.a));if(Math.abs(c.v.currentTime-dest)>.0001)c.v.currentTime=dest;refresh();if(!cutClock)draw()}
 function select(i,t){pause();position(i,t)}
 function wait(v,event){return new Promise((resolve,reject)=>{
  const ok=()=>finish(true),fail=()=>finish(false),tm=setTimeout(fail,15000);
  function finish(y){clearTimeout(tm);v.removeEventListener(event,ok);v.removeEventListener('error',fail);y?resolve():reject(Error('媒体读取失败'))}
  v.addEventListener(event,ok);v.addEventListener('error',fail)
 })}
 // Validate the whole ordered list before exposing any clip. A failed file must
 // never shift the remaining sources onto another shot's picture or dialogue.
 async function addBindings(){
  busy=true;controls();const staged=[],byFile=new Map(),spoken=new Map();
  let decoder;
  let failure='没有可用的分镜素材。';
  try{
   if(!bindings.length)throw Error();
   for(const [i,b] of bindings.entries()){
    if(done)return;
    const {file,shot,start,seconds}=b,tag=(quickMode?'片段 ':'分镜 ')+(Number.isInteger(shot)?shot:i+1)+' · '+(file?.name||'未选择文件');
    statusMsg('正在核对 '+(i+1)+' / '+bindings.length+'　'+tag);
    failure=tag+' 缺少可用的视频文件。';
    if(!(file instanceof File)||!file.size)throw Error();
    failure=tag+' 的序号或时间无效，请检查入点与时长。';
    if(!Number.isInteger(shot)||shot<1||!Number.isFinite(start)||start<0||!Number.isFinite(seconds)||seconds<.05-1e-6)throw Error();
    failure=tag+' 读取失败，请重新选择浏览器可播放的文件，例如 H.264 MP4。';
    if(!byFile.has(file)){
     const url=URL.createObjectURL(file);byFile.set(file,url);urls.add(url)
    }
    // Independent playheads for two shots from the same file. Reuse the URL
    // and original File identity so a single-source handoff remains possible.
    const v=document.createElement('video');videos.add(v);
    llQuickFingerprint(file);
    v.playsInline=true;v.preload='auto';v.muted=false;v.src=byFile.get(file);
    await wait(v,'loadedmetadata');if(done)return;
    if(!v.videoWidth||!Number.isFinite(v.duration)||v.duration<=0)throw Error();
    failure=tag+' 的时长与项目原片不符，请核对片源。';
    if(b.expectedDuration&&Math.abs(v.duration-b.expectedDuration)>.035)throw Error();
    failure=tag+' 需要 '+range(start,start+seconds)+'，文件只有 '+sec(v.duration)+' 秒。请缩短镜头或更换素材。';
    if(start>=v.duration||start+seconds>v.duration+.001)throw Error();
    failure=tag+' 无法定位到文件的 '+sec(start)+' 秒，请确认该处可播放。';
    if(start>0)v.currentTime=start;
    if(v.seeking)await wait(v,'seeked');
    if(done)return;
    if(v.readyState<2)await wait(v,'loadeddata');
    if(done)return;
    if(Math.abs(v.currentTime-start)>.05)throw Error();
    const binding={shot,start:Number.isFinite(b.plannedIn)?b.plannedIn:start,seconds:Number.isFinite(b.plannedSeconds)?b.plannedSeconds:seconds};
    for(const key of ['visual','voice','dialogue','need','origin','audioState','audioEvidence'])binding[key]=String(b[key]??'');
    if(Number.isFinite(b.volume)&&b.volume>=0&&b.volume<=1)v.volume=b.volume;
    const clip={v,file,name:file.name,a:start,b:Math.min(v.duration,start+seconds),demo:false,sound:binding.audioState!=='no',binding:showBinding?binding:null,note:String(b.note||'').slice(0,240)};
    if(b.narration){
     const f=b.narration;
     failure=tag+' 的旁白读取失败，请换用可播放的音频文件或移除旁白。';
     if(!(f instanceof File)||!f.size)throw Error();
     if(!spoken.has(f)){
      // Decoding offline leaves the live AudioContext for a user gesture.
      decoder??=new OfflineAudioContext(1,1,48000);
      const buffer=await decoder.decodeAudioData(await f.arrayBuffer());
      if(done)return;
      if(!buffer.duration||!Number.isFinite(buffer.duration))throw Error();
      spoken.set(f,buffer)
     }
     llQuickFingerprint(f);
     clip.binding=binding;clip.narrator={name:f.name,file:f,buffer:spoken.get(f)}
    }
    v.onloadeddata=v.onseeked=()=>{if(!done&&current()?.v===v)draw()};
    v.onerror=()=>{
     if(done||!seq.some(c=>c.v===v))return;
     stop(true);const out=$('#boundAlert');out.hidden=false;
     out.textContent=tag+' 播放中断，请更换素材。'
    };
    staged.push(clip)
   }
   if(done)return;
   busy=false;seq=staged;
   const first=seq[0].v;
   if(!restored)$('#ratio').value=first.videoHeight>first.videoWidth?'9:16':first.videoHeight===first.videoWidth?'1:1':'16:9';
   else $('#quickNotice').textContent=(restored.quick?'已恢复可编辑工程':'已从旧交接单恢复剪点，请核对同名原片')+' · '+seq.length+' 段'+(options.review?' · '+pointNotes.length+' 条批注':'');
   size();select(0);
   if(restored&&Number.isFinite(initialData.playhead))jump(Math.max(0,Math.min(total(),initialData.playhead)));
   if(!restored&&(quickMode||options.firstCut))scheduleSave();
   if(options.firstCut){
    const savedSecs=options.cleanSpeech?Math.max(0,first.duration-total()):0;
    const short=options.cleanSpeech?(seq.length>1?'缩短了 '+(seq.length-1)+' 处停顿，节省 '+savedSecs.toFixed(2)+' 秒。':'已保留整段原声。'):
     options.trip?'已选 '+seq.length+' 段，其中 '+seq.filter(c=>c.binding?.audioEvidence).length+' 段参考了声音标记。':'已定位到审片时的画面。';
    const label='第 '+cutState.version+' 版';
    box.classList.add('firstCut');
    introLine.firstChild.textContent=cutState.diff.length?'已改 '+cutState.diff.length+' 处。点修改记录，听改动前后的衔接。':short;
    document.querySelector('#mode').textContent=name+'　/　'+label;
    $('.settings h3').textContent=label+' · '+total().toFixed(2)+' 秒';
    if(Number.isFinite(options.focusAt))jump(Math.min(total(),options.focusAt));
    const leave=fn=>{desk.addEventListener('close',fn,{once:true});desk.close()};
    const valAtSave={title:val('title'),brief:val('brief')};
    window.llMountRevision({box,role,clips:seq,projectId,state:cutState,autoRequest:options.autoRequest,
     stop:pause,seek:jump,cursor:()=>({i:idx,t:time()}),locked:()=>done||busy||recording,
     switchTo:(id,t,files)=>leave(()=>window.llOpenSaved(id,t,files)),
     submit:async next=>{
      pause();
      if(await saveProject(false)===false)throw Error('本机空间不足，未能保存原版。');
      if(done||recording||!desk.open)return;
      leave(()=>launch(role,'none',{cleanSpeech:options.cleanSpeech,trip:options.trip,review:options.review,
       firstCut:true,title:valAtSave.title,brief:valAtSave.brief,...next}))
     }
    });
   }
  }catch{
   if(done)return;
   busy=false;release();const out=$('#boundAlert');out.hidden=false;
   out.textContent=failure+' 未载入选段。';refresh();statusMsg(quickMode||restored?'请关闭剪辑台后重新选择原片。':'请返回分镜检查后重试。')
  }
 }
 async function add(files,demo=false){
  if(!files.length||busy||recording)return;
  pause();busy=true;controls();let skipped=0;let n=0;const initial=seq.length;
  $('#clips').inert=true;$('.trim').inert=true;
  for(const file of files){
   if(done)break;
   const v=document.createElement('video');videos.add(v);v.playsInline=true;v.preload=demo?'auto':'metadata';let url=(demo?'media/'+file[0]+'.mp4':URL.createObjectURL(file));
   if(demo&&file[0]==='xichun'){url=await previewUrl('xichun')}else if(demo&&location.protocol!=='file:'){
    try{const resp=await fetch(url);if(resp.ok&&!done){const blob=await resp.blob();if(done)break;url=URL.createObjectURL(blob)}}catch{}
   }
   if(done)break;if(url.startsWith('blob:')&&!(demo&&file[0]==='xichun'))urls.add(url);v.src=url;
   statusMsg(`正在读取 ${++n} / ${files.length}`);
   try{await wait(v,'loadedmetadata');if(!v.videoWidth||!Number.isFinite(v.duration)||v.duration<=.05)throw Error();
    let c={v,file:demo?null:file,name:demo?file[1]:file.name,a:0,b:v.duration,demo,sound:false};
    if(!demo)llQuickFingerprint(file);
    // One media clock for the continuous 24 fps master.
    if(demo&&file[0]==='xichun'){
     const parts=[[0,'红罐与山林'],[90,'龙眼肉与西洋参'],[300,'舀膏与冲饮'],[411,'红罐转台'],[480,'品牌落版']];
     if(Math.abs(v.duration-24)>.04)throw Error('喜纯样片时长不符');
     parts.forEach(([frame,label],i)=>seq.push({...c,name:'喜纯 · '+label,a:frame/24,b:(parts[i+1]?.[0]??576)/24,sound:true,brandChapter:true}))
    }else seq.push(c);
    v.onloadeddata=v.onseeked=()=>{if(!done&&current()?.v===v){draw();if(!run)statusMsg(`第 ${idx+1} 段 · 源片 ${v.duration.toFixed(2)} 秒 · 源片位置 ${v.currentTime.toFixed(2)} 秒`)}}
   }catch{skipped++;videos.delete(v);if(url.startsWith('blob:')&&!(demo&&file[0]==='xichun'))URL.revokeObjectURL(url)}
  }
  if(done)return;busy=false;$('#clips').inert=false;$('.trim').inert=false;
  if(seq.length>initial){
   if(!initial&&(options.review||options.cleanSpeech)){
    const v=seq[0].v;$('#ratio').value=v.videoHeight>v.videoWidth?'9:16':v.videoHeight===v.videoWidth?'1:1':'16:9';size();
   }
   changed();seq[initial].v.preload='auto';select(initial)
  }else refresh();
  if(skipped)hint.textContent=`有 ${skipped} 个文件无法读取，请换用 H.264 MP4。`
 }
 async function demo(){
  if(!val('title')&&options.title==null)$('#title').value=role===2?'三个工具，怎么分工？':title||'';
  if(role===1&&!options.target)$('#target').value='6';
  if(role===2){
   $('#fit').value='完整显示';
   if(!cues.length)cues=[{text:'先定方向',start:0,end:3.7},{text:'再动手执行',start:3.9,end:5.5},{text:'最后搬运整理',start:5.8,end:7.5}];
   $('#focusTip').textContent='这是无声演示，重点字按图标切换添加。可点任一条定位。'
  }
  if(role===3&&!commerce){
   // The original spot already contains its own typography.
   $('#ratio').value='16:9';$('#fit').value='完整显示';$('#style').value='none';
   $('#title').placeholder='喜纯玉灵膏 · 原片已含字标';
   $('#color').value='#a51e22';size()
  }
  await add(llDemoClips(role,options.demoKey,commerce),true);if(role===2&&seq.length)select(0,1.55)
 }
 $('#try').onclick=demo;
 $('#local').onchange=e=>{add([...e.target.files]);e.target.value=''};
 $('#quick').onclick=()=>{if(current()){changed();seq.forEach(c=>c.b=Math.min(c.b,c.a+3));select(0)}};
 function sortClips(compare){
  undoShots=null;
  pause();invalidate();seq.sort(compare);if(previous)previous.sort(compare);select(0);scheduleSave();
 }
 $('#sort').onclick=()=>sortClips((a,b)=>a.name.localeCompare(b.name,'zh',{numeric:true}));
 $('#chronology').onclick=()=>{
  sortClips((a,b)=>(a.file?.lastModified??Infinity)-(b.file?.lastModified??Infinity));
  $('#draftInfo').textContent='已按文件修改时间从早到晚排序。复制过的文件日期可能偏离拍摄时间。'
 };
 function draft(){
  undoShots=null;
  if(showBinding||!seq.length||busy||recording)return;
  pause();invalidate();
  if(!previous)previous=seq.map(c=>({...c}));
  const secs=+val('target');
  seq=llTimeDraft(previous,secs);select(0);scheduleSave();
  $('#draftInfo').textContent=`从 ${previous.length} 段中选取 ${seq.length} 段，共 ${total().toFixed(2)} 秒。${total()<secs-.005?'素材短于目标，已全部保留。':'按时间取中段，未识别内容。'}可撤回后手动调整。`
 }
 if(role===1){
  $('#draft').onclick=draft;
  $('#undoDraft').onclick=()=>{
   if(!previous)return;
   pause();invalidate();seq=previous;previous=null;select(0);scheduleSave();
   $('#draftInfo').textContent='已撤回自动选段，保留当前排序。'
  }
 }
 if(role===0){
  if(options.review){
   const field=$('#shotNote'),bar=document.createElement('div');bar.className='noteStrip';
   field.parentElement.firstChild.textContent='在原片当前时刻标记';
   field.placeholder='例如，保留这句原声，把画面换成录屏。';
   bar.innerHTML='<button class="btn compact border" id="addStamp">标记这一秒</button><div id="sourceNotes"></div>';
   field.parentElement.after(bar);field.onfocus=()=>pause();
   $('#addStamp').onclick=()=>{
    if(!current()||recording)return;
    const text=field.value.trim(),c=current();pause();
    if(!text){field.focus();statusMsg('请写下本处要调整的内容。');return}
    pointNotes.push({file:c.file,sourceTime:Math.max(c.a,Math.min(c.b-.001,+c.v.currentTime.toFixed(3))),text});
    pointNotes.sort((a,b)=>a.sourceTime-b.sourceTime);field.value='';renderNotes();scheduleSave()
   };
   field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#addStamp').click()}};
   $('#job').textContent='下载意见与剪点';
   $('#handoff').open=false;$('#handoff summary').textContent='全片要求（选填）';
   $('#quick').hidden=true;
  }else $('#shotNote').oninput=()=>{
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
   $('#focusText').value='';tip.textContent='已加到样片。点下方条目可回看。';invalidate();renderCues();draw();scheduleSave()
  }
 }
 if(role===3)$('#lastShot').onclick=()=>{jump(Math.max(0,total()-2.5));go()};
 $('#clear').onclick=()=>{release();refresh();draw()};
 function trim(a,b,tail=false){
  const c=current();if(!c)return;pause();
  if(!Number.isFinite(a+b)||a<0||b-a<.05-1e-6||b>c.v.duration+.001){refresh();statusMsg('剪点须在素材内，入点应早于出点至少 0.05 秒。');return}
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
  if(options.firstCut&&e.code!=='Space')return;
  const btn=e.code==='KeyI'?'#hereIn':e.code==='KeyO'?'#hereOut':e.code==='Space'&&!e.target.closest('button,summary,a')?'#playCut':null;
  if(btn){e.preventDefault();$(btn).click()}
 }
 desk.addEventListener('keydown',shortcuts);
 function startAudio(){
  if(!ctx){ctx=new AudioContext();bus=ctx.createMediaStreamDestination()}
  for(const {v} of seq)if(!nodes.has(v)){
   const source=ctx.createMediaElementSource(v),bed=ctx.createGain();
   source.connect(bed);bed.connect(ctx.destination);bed.connect(bus);
   nodes.set(v,{source,bed})
  }
  return ctx.resume()
 }
 function stopReading(){
  if(!reading)return;
  const {source,voice,bed}=reading;
  reading=null;source.onended=null;
  try{source.stop()}catch{}
  source.disconnect();voice.disconnect();
  bed.gain.cancelScheduledValues(ctx.currentTime);bed.gain.setValueAtTime(1,ctx.currentTime)
 }
 function followReading(c){
  const n=c.narrator,v=c.v;
  if(!n||!ctx||ctx.state!=='running'||v.seeking||v.paused||v.readyState<2){stopReading();return}
  const now=ctx.currentTime,t=v.currentTime;
  // Re-anchor only on a seek or stall. Restarting on every display frame
  // would create clicks and make the recording depend on the refresh rate.
  if(reading?.clip===c&&Math.abs((now-reading.when)-(t-reading.time))<.10)return;
  stopReading();
  const zero=c.binding.start,offset=Math.max(0,t-zero),delay=Math.max(0,zero-t);
  const span=Math.min(n.buffer.duration-offset,c.b-t-delay,until-time()-delay);
  if(span<=.005)return;
  const {bed}=nodes.get(v),source=ctx.createBufferSource(),voice=ctx.createGain();
  const at=now+delay,end=at+span,fade=Math.min(.022,span/3);
  source.buffer=n.buffer;source.connect(voice);voice.connect(ctx.destination);voice.connect(bus);
  // Cross-ramp the two gains so the original track remains audible and
  // their sum stays at unity, including at a short narration's end.
  for(const [param,base,target] of [[bed.gain,1,originalUnderVoice],[voice.gain,0,voiceGain]]){
   param.cancelScheduledValues(now);param.setValueAtTime(base,at);
   param.linearRampToValueAtTime(target,at+fade);
   param.setValueAtTime(target,end-fade);param.linearRampToValueAtTime(base,end)
  }
  reading={clip:c,source,voice,bed,when:now,time:t};
  source.onended=()=>{if(reading?.source===source)stopReading()};
  source.start(at,offset,span)
 }
 function stop(recCancel){
  if(recCancel&&checking){
   checking.abort();checking=null;
   LLVideoRead.display(reviewOutput,null);
   if(!done){unlock();hint.textContent='已取消本次导出。'}
   return
  }
  pause();if(recording){abort=recCancel;if(rc?.state==='recording')rc.stop();else{unlock();hint.textContent='未保存本次录制。'}}}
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
  stopReading();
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
   draw();if(c.narrator)followReading(c);raf=requestAnimationFrame(tick);return
  }
  draw();
  if(time()>=until){pause();return}
  // Do not seek across adjacent chapters of the same master.
  const next=seq[idx+1];
  if(c.brandChapter&&next?.v===c.v&&Math.abs(next.a-c.b)<1e-6&&c.v.currentTime>=c.b){
   idx++;refresh();raf=requestAnimationFrame(tick);return
  }
  if(c.v.currentTime>=c.b-.009||c.v.ended){stopReading();c.v.pause();if(idx+1<seq.length){position(idx+1);go()}else{stop(false);seek.value=total();$('#stamp').textContent=total().toFixed(2)+' / '+total().toFixed(2)+' s'}return}
  if(c.narrator)followReading(c);
  raf=requestAnimationFrame(tick)
 }
 async function go(){
  const stamp=++gen;run=true;play.innerHTML=ico('pause');
  try{
   const v=current().v;
   // Resume synchronously from play/join/record, before any media awaits.
   if(!cutClock&&hasNarration())await Promise.all([startAudio(),v.play()]);
   else await v.play();
   if(done||stamp!==gen)return;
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
   // Close the last video sample on the same timeline as the audio edit.
   // e.g. 7.36 s is 220 full frames plus one 26.7 ms frame at 30 fps.
   const ticks=audio?n*unit:duration,tail=ticks-(n-1)*unit;
   if(tail<=0||tail>unit||audio&&ticks-skip<Math.round(seconds*rate))throw Error('轨道尾部不完整');
   const mdhd=full('mdhd',zero(8),u32(rate),u32(ticks),u16(0x55c4),zero(2));
   const hdlr=full('hdlr',zero(4),str(audio?'soun':'vide'),zero(12),str(audio?'Sound':'Video'),[0]);
   const media=audio?full('smhd',zero(4)):box('vmhd',u32(1),zero(8));
   const stsd=full('stsd',u32(1),sampleEntry(t,audio));
   const stts=tail===unit?full('stts',u32(1),u32(n),u32(unit)):full('stts',u32(2),u32(n-1),u32(unit),u32(1),u32(tail));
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
  if(seconds>120||[...files.values()].reduce((n,d)=>n+d,0)>600)return;
  const width=canvas.width,height=canvas.height;
  const vc={codec:'avc1.42E01F',width,height,bitrate:6000000,framerate:30,avc:{format:'avc'}};
  const ac={codec:'mp4a.40.2',numberOfChannels:2,sampleRate:48000,bitrate:160000};
  if(!(await VideoEncoder.isConfigSupported(vc)).supported||!(await AudioEncoder.isConfigSupported(ac)).supported)return;
  if(!valid())return;
  const decoded=new Map(),decoder=new OfflineAudioContext(2,1,48000);
  hint.textContent='正在准备分段原声，可随时取消。';
  for(const file of files.keys()){
   if(!valid())return;
   // For large MP4/MOVs keep compressed video on disk. Decoding a
   // 3-second cut must not require copying gigabytes into JS memory.
   const large=file.size>64*1024*1024;
   let sound=file;
   if(large){
    try{sound=await window.llExtractSoundTrack(file,()=>{if(!valid())throw Error('取消')})}
    catch{return}
   }
   if(!valid())return;
   try{
    const audioBuffer=await decoder.decodeAudioData(await sound.arrayBuffer());
    if(!audioBuffer.length||audioBuffer.numberOfChannels>2)return;
    decoded.set(file,audioBuffer)
   }catch{
    if(large)return;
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
       const value=(raw?.[start+k]||0)*c.v.volume*(1-mix)+(spoken?.[voiceIndex]||0)*mix;
       dst[j]=value*Math.min(1,fadeIn?k/96:1,fadeOut?(end-j)/96:1)
      }
     }
    }
    decoded.clear();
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
   const frames=Math.ceil(Math.round(seconds*90000)/3000);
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
 function invalidate(){
  if(exportUrl){URL.revokeObjectURL(exportUrl);exportUrl=null}
  get.hidden=true;LLVideoRead.display(reviewOutput,null)
 }
 async function finishExport(blob,message){
  const ctrl=checking=new AbortController();
  record.textContent='停止审片';hint.textContent='导出完成，正在核对声画。';
  const outcome=await LLVideoRead.checkExport(blob,reviewOutput,ctrl.signal,seq.slice(1).map((_,i)=>Number(total(i+1).toFixed(5))),()=>llReviewPackage(blob,seq.flatMap((clip,i)=>{const voice=voiceInfo(clip,i);const visual={file:clip.file,start:clip.a,seconds:clip.b-clip.a,at:total(i),kind:'video',gain:clip.demo&&clip.sound===false?0:1,intent:clip.note||''};return voice?.active?[visual,{file:clip.narrator.file,kind:'voice',start:voice.in,at:voice.at,seconds:voice.out-voice.in,gain:voice.gain}]:[visual]}),val('title'),[val('brief'),val('title')].filter(Boolean).join(' ')));
  if(done||ctrl.signal.aborted||checking!==ctrl)return;
  checking=null;unlock();
  exportUrl=URL.createObjectURL(blob);get.href=exportUrl;
  const draft=outcome.draft;
  get.download='刘量试剪'+(draft?'-未审草稿-不可发布':'')+(blob.type.includes('mp4')?'.mp4':'.webm');
  get.textContent=draft?'保存未审草稿-不可发布':'保存样片';
  hint.textContent=draft?'声画审片未通过或未完成。可保存草稿，核对后重新导出。':message;
  get.hidden=false;get.focus()
 }
 record.onclick=async()=>{
  if(recording){stop(true);return}
  if(!LLVideoRead.ready(reviewChoice))return;
  const types=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  const mime=window.MediaRecorder&&types.find(k=>MediaRecorder.isTypeSupported(k));
  const canRecord=!!mime&&!!canvas.captureStream&&(!!window.AudioContext||!seq.some(c=>!c.demo||c.sound));
  if(before)showBefore(false);
  invalidate();select(0);recording=true;abort=false;rc=null;box.classList.add('writing');for(const x of $$('input,select,textarea,button'))if(x!==record)x.disabled=true;
  record.textContent='取消导出';hint.textContent='正在检查逐帧导出支持情况。';
  const generation=gen;
  const split=seq.length>1&&new Set(seq.map(c=>c.v)).size<seq.length&&seq.every(c=>!c.demo);
  const localEdit=seq.every(c=>c.file&&!c.demo);
  // Distinct playheads for the same bound source are still one timeline.
  // Never choose the clock from a role, playhead count or project origin.
  const batch=seq.length>1&&localEdit;
  let reason='示例素材';
  try{
   if(localEdit){
    const inputs=new Map(seq.map(c=>[c.file,c.v.duration]));
    reason=total()>120?'样片超过 120 秒':
     [...inputs.values()].reduce((n,d)=>n+d,0)>600?'原片合计超过 10 分钟':'当前编码环境或素材不支持逐帧导出';
    const valid=()=>!done&&!abort&&recording&&generation===gen;
    let movie;
    try{movie=await frameExport(valid)}catch(err){if(valid())console.warn('逐帧导出不可用，切换实时导出',err)}
    if(!valid())return;
    if(movie){
     pause();
     seek.value=total();$('#stamp').textContent=total().toFixed(2)+' / '+total().toFixed(2)+' s';
     return finishExport(movie,'样片已逐帧导出 · 30 帧/秒 · '+sec(total())+' 秒。点击保存到本机。')
    }
    position(0);
   }
   if(!canRecord){unlock();hint.textContent='此浏览器不支持当前导出方式。请使用新版 Chrome 或下载交接单。';return}
   hint.textContent=reason+'，改用实时录制。时长与帧率可能波动，请保持窗口在前台。';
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
    out.getTracks().forEach(t=>t.stop());if(done)return;
    if(abort||!chunks.length){unlock();hint.textContent='未保存本次录制。';return}
    return finishExport(new Blob(chunks,{type:mime}),reason+'，本次采用实时录制。时长与帧率可能波动，请核对剪口和原声。')
   };
   rc.start(800);if(batch)cutClock=performance.now();go()
  }catch(e){if(done||abort||generation!==gen)return;stop(true);hint.textContent='录制未完成（'+e.message+'）。请尝试 Chrome 或下载交接单。'}
 };
 $('#bridge').onclick=()=>{
  const reason=llBridgeBlock(role,seq);
  if(reason){statusMsg(reason);return}
  const original=seq[0].file;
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
 function projectData(quick=false){
  const spec={schema:'liuliang.brief.v1',role:role===2?'自媒体创作者':name,request:val('brief'),ratio:val('ratio'),fit:opt('fit'),effect:opt('style'),title:val('title'),accent:val('color'),references:$('#refs').checked?fxList.filter(f=>saved.has(f[0])).map(f=>({title:f[1],source:f[5],direction:f[4]})):[],owner:role===2?'liuliang-koubo-edit':'liuliang-film',review:'liuliang-review',clock:'seconds, out exclusive',clips:seq.map(({v,name,a,b,demo,note},i)=>({source:name,example:demo,duration:v.duration,in:a,out:b,at:+total(i).toFixed(6),note}))};
  if(boards.length)spec.storyboard=boards;
  if(showBinding){
   spec.storyboard=[];
   seq.forEach((c,i)=>{
    const clip=spec.clips[i],b=c.binding;
    clip.audio=b?.audioState==='no'?'none':'preserve';clip.timelineEnd=+total(i+1).toFixed(6);
    if(!b){clip.shot=null;return}
    const {shot,visual,voice,dialogue,need,origin,start,seconds}=b;
    Object.assign(clip,{shot,visual,voice,dialogue,need,origin,plannedIn:start,plannedSeconds:seconds,audioState:b.audioState,audioEvidence:b.audioEvidence});
    const narration=voiceInfo(c,i);
    if(narration)clip.narration=narration;
    spec.storyboard.push({shot,visual,voice,dialogue,need,origin,source:c.name,start:c.a,seconds:+length(c).toFixed(6),at:clip.at,clip:i+1,...(narration?{narration}:{})})
   });
   if(hasNarration())spec.narration={embedded:false,preserveOriginal:true,
    truncatedClips:spec.clips.flatMap((c,i)=>c.narration?.truncated?[i+1]:[])}
  }
  if(options.review)spec.reviewNotes=pointNotes.filter(n=>noteAt(n)>=0).map(({file,sourceTime,text})=>({source:file.name,sourceTime,text}));
  if(options.trip)spec.assembly={method:'local frame sampling and available Jingxun sound index',count:seq.length,duration:total()};
  if(role===2){spec.highlights=quick?cues.slice():liveCues();spec.titleDuration=Math.min(3,total())}
  if(role===3){
   spec.projectType=commerce?'电商商品实拍':'品牌广告';
   spec.brand={name:val('title'),benefit:val('benefit'),cta:val('cta'),ctaStart:total()-Math.min(2,total()*.42),color:val('color')};
  }
  if(role===1&&previous)spec.assembly={method:'equal center excerpts',count:previous.length,duration:total()};
  if(!quick)return spec;
  const files=[],ids=new Map();
  function addFile(f){
   if(!ids.has(f)){ids.set(f,files.length);files.push(f)}
   return ids.get(f)
  }
  for(const [i,c] of seq.entries()){
   spec.clips[i].asset=addFile(c.file);spec.clips[i].volume=c.v.volume;
   if(c.narrator)spec.clips[i].voiceAsset=addFile(c.narrator.file)
  }
  if(options.review){
   spec.pendingNote=val('shotNote');
   spec.reviewNotes=pointNotes.filter(n=>ids.has(n.file)).map(n=>({
    source:n.file.name,sourceTime:n.sourceTime,text:n.text,asset:ids.get(n.file),inEdit:noteAt(n)>=0
   }))
  }
  Object.assign(spec,{schema:'liuliang.quick.v1',id:projectId,updated:Date.now(),editor:role,role:name,style:val('style'),playhead:time()});
  if(options.firstCut)Object.assign(spec,cutState);
  return {spec,files}
 }
 let saveTimer,saveNumber=0;
 function scheduleSave(){
  if(done||busy||recording||!seq.length||seq.some(c=>c.demo))return;
  $('#quickNotice').textContent='正在保存修改…';
  clearTimeout(saveTimer);
  saveTimer=setTimeout(remember,700)
 }
 for(const input of $$('.settings input,.settings textarea,.settings select'))input.addEventListener('input',scheduleSave);
 async function saveProject(download){
  clearTimeout(saveTimer);
  if(!seq.length||seq.some(c=>!c.file||c.demo))return;
  const number=++saveNumber;
  const {spec,files}=projectData(true);
  spec.assets=await Promise.all(files.map(async f=>({name:f.name,size:f.size,modified:f.lastModified,signature:await llQuickFingerprint(f)})));
  if(download){
   const file=new Blob([JSON.stringify(spec,null,2)],{type:'application/json'});
   window.LLStudioTracks.download(file,name+'-'+spec.clips[0].source.replace(/\.[^.]+$/,'')+'-剪辑工程.json');
  }
  if(number!==saveNumber||projectId!==spec.id)return;
  try{Promise.resolve(window.llCacheQuick?.(spec,files)).catch(()=>{})}catch{}
  const accepted=window.dispatchEvent(new CustomEvent('ll:quick-save',{detail:spec,cancelable:true}));
  if(!done){
   const message=download?'已下载可编辑工程':'已自动保存到本机';
   $('#quickNotice').textContent=accepted===false||!window.llCacheQuick?
    (download?'已下载工程。浏览器未能保存本次修改。':'无法自动保存，请下载可编辑工程。'):
    message+' · '+spec.clips.length+' 段'+(options.review?' · '+spec.reviewNotes.length+' 条批注':'')+'。请保留原片。'
  }
  return accepted
 }
 $('#saveQuick').onclick=()=>saveProject(true).catch(()=>{if(!done)$('#quickNotice').textContent='未能保存工程，请检查原片是否仍可读取。'});
 $('#job').onclick=()=>{
  const spec=projectData();
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(spec,null,2)],{type:'application/json'}));a.download='刘量剪辑交接单.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 };
 function remember(){if(!done&&seq.length)saveProject(false).catch(()=>{if(!done)$('#quickNotice').textContent='无法自动保存，请下载可编辑工程。'})}
 function visibility(){if(document.hidden){if(recording&&!checking)stop(true);remember()}}
 window.addEventListener('pagehide',remember);
 desk.addEventListener('close',()=>{remember();window.removeEventListener('pagehide',remember)},{once:true});
 document.addEventListener('visibilitychange',visibility);
 desk.addEventListener('close',()=>{done=true;stop(true);release();invalidate();bus?.stream.getTracks().forEach(t=>t.stop());ctx?.close();document.removeEventListener('visibilitychange',visibility);desk.removeEventListener('keydown',shortcuts);delete box.dataset.role;box.classList.remove('firstCut');box.replaceChildren()},{once:true});
 refresh();size();
 if(boundMode){addBindings();return}
 const imported=Array.from(options.files||[]).filter(x=>x instanceof File);
 const startup=imported.length?add(imported):options.demo?demo():null;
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
