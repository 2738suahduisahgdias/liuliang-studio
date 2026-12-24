// A shot owns its own local time. No per-clip change moves another track.
(() => {
'use strict';
const T=window.LLTracks, lab={talk:'口播',screen:'录屏',broll:'补画面',voice:'声音'};
const tidy=x=>+x.toFixed(3), cap=(x,a,b)=>Math.min(b,Math.max(a,x)), uid=()=>crypto.randomUUID();
const time=x=>Math.floor(x/60).toString().padStart(2,'0')+':'+(x%60).toFixed(2).padStart(5,'0');
const el=(parent,tag,txt,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=txt||'';parent.append(n);return n};
const button=(p,t,click,cls='mtBtn')=>{const b=el(p,'button',t,cls);b.type='button';b.onclick=click;return b};
function options(p,title,items,value,change){
 const s=el(p,'select');s.setAttribute('aria-label',title);
 for(const [k,v] of Object.entries(items))s.add(new Option(v,k));
 s.value=value;s.onchange=()=>change(s.value);return s
}
function probe(file,audio=false){
 return new Promise((ok,no)=>{
  const v=document.createElement(audio?'audio':'video'),url=URL.createObjectURL(file);
  const bad=()=>finish(Error('无法读取 '+file.name+'。请改用浏览器可播放的 MP4、MOV、WAV 或 M4A。'));
  const timer=setTimeout(bad,16000);
  function finish(err,d){clearTimeout(timer);v.onloadedmetadata=v.onerror=v.ondurationchange=null;v.removeAttribute('src');v.load();URL.revokeObjectURL(url);err?no(err):ok(d)}
  v.preload='metadata';v.onerror=bad;
  v.onloadedmetadata=()=>{
   if(!audio&&!v.videoWidth)return bad();
   if(v.duration===Infinity){v.ondurationchange=()=>{if(Number.isFinite(v.duration)&&v.duration>=.05)finish(null,v.duration)};v.currentTime=1e9}
   else if(!Number.isFinite(v.duration)||v.duration<.05)bad();else finish(null,v.duration)
  };
  v.src=url
 })
}
function pick(accept,multi,cb){
 const inp=document.createElement('input');inp.type='file';inp.accept=accept;inp.multiple=multi;
 inp.hidden=true;document.body.append(inp);
 inp.onchange=()=>{const files=[...inp.files];inp.remove();if(files.length)cb(files)};
 inp.oncancel=()=>inp.remove();inp.click()
}
const vid='video/*,.mov,.mp4,.webm',aud='audio/*,.wav,.m4a,.mp3,video/*';
function download(data,name){
 const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(data);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function dial(p,title,min,max,val,set,step='0.01'){
 const wrap=el(p,'label',title);const n=el(wrap,'input');n.type='number';n.min=min;n.max=max;n.step=step;n.value=tidy(val);n.setAttribute('aria-label',title);
 n.onchange=()=>{if(n.value===''||!Number.isFinite(+n.value)){n.value=tidy(val);return}set(cap(+n.value,min,max))};
 n.onkeydown=e=>{if(e.key==='Enter')n.blur()};return n
}
function stage(parent,portrait){
 const box=el(parent,'div','','mtStage'),canvas=el(box,'canvas');
 canvas.width=portrait?720:1280;canvas.height=portrait?1280:720;
 const gap=el(box,'div','','mtGap');
 const control=el(parent,'div','','mtTransport'),toggle=button(control,'播放',()=>{}),clock=el(control,'output');
 const cursor=el(control,'input');cursor.type='range';cursor.min=0;cursor.step='0.001';cursor.value=0;cursor.setAttribute('aria-label','播放位置');
 return {box,canvas,gap,control,toggle,clock,cursor}
}
function editor({host,shot:c,index,plan,remember,refresh,fail,makeScript,makeSearch,restoreJX,moveShot,preview,cache}){
 let current=0,playing=false,dead=false,tab='调整',focus=c.layers.find(l=>l._file&&l.kind!=='voice')||c.layers[0],undo=[],redo=[];
 let cols=el(host,'div','','mtCols'),left=el(cols,'div','','mtLeft'),right=el(cols,'div','','mtRight');
 const view=stage(left,plan.portrait);
 const {canvas,gap,toggle,clock,cursor}=view;
 const layerBox=el(left,'div','','mtLanes'),tabs=el(right,'div','','mtTabs'),panel=el(right,'div','','mtFields');
 const header=el(left,'div','','mtTools');left.insertBefore(header,layerBox);
 const busy=el(left,'div','','mtTips');busy.setAttribute('role','status');
 const player=window.makeLayerPlayer({canvas,onError:fail,onState:state=>{playing=state;toggle.textContent=state?'暂停':'播放'},onTime:update});
 const prev=button(view.control,'从头',()=>player.seek(0),'mtText');
 button(view.control,'放大',()=>preview(true),'mtText');
 toggle.onclick=()=>playing?player.pause():player.play();
 cursor.oninput=()=>player.seek(+cursor.value);
 function update(t){
  current=t;cursor.value=t;clock.textContent=time(t)+' / '+time(c.seconds);
  layerBox.style.setProperty('--pct',t/c.seconds);
  const sample=Math.min(t,c.seconds-.001);
  const visible=c.layers.some(l=>l.kind!=='voice'&&l._file&&sample>=l.at&&sample<l.at+l.duration);
  gap.hidden=visible;
  if(!visible)gap.textContent=c.hold?'暂缓使用':c.layers.length?'此处待补画面':'添加口播、录屏或补画面';
  prev.disabled=t===0;
 }
 function reset(t=current){
  cursor.max=c.seconds;player.load(c.layers,c.seconds);player.seek(cap(t,0,c.seconds));refresh()
 }
 function snapshot(){
  return {layers:c.layers.map(l=>({...l})),seconds:c.seconds,at:current,focus:focus?.id}
 }
 function checkpoint(){undo.push(snapshot());if(undo.length>36)undo.shift();redo=[]}
 function restore(from,to){
  if(!from.length)return;to.push(snapshot());const s=from.pop();
  c.layers=s.layers;c.seconds=s.seconds;focus=c.layers.find(l=>l.id===s.focus);tab='调整';render(s.at)
 }
 const tools=el(left,'div','','mtAdd');left.insertBefore(tools,view.box);
 const isVoice=l=>l.kind==='voice';
 async function take(files,kind,replace,relink=false){
  try{
   const metas=[];for(const f of files)metas.push([f,await probe(f,kind==='voice')]);
   if(dead)return false;
   if(replace&&!c.layers.includes(replace))return false;
   if(relink){
    const [f,d]=metas[0];
    if(f.name.normalize()!==replace.name.normalize()||d+.002<replace.in+replace.duration||
      (replace.fingerprint?await T.fingerprint(f)!==replace.fingerprint:Math.abs(d-replace.length)>.08))
     throw Error('文件与原片不符。请找回原文件，或选「替换素材」从新素材开头使用。');
    if(dead||!c.layers.includes(replace))return false
   }
   const examples=new Set();
   if(!relink&&kind==='screen'&&plan.role===5){
    const noted=t=>/示意|后期模拟|未实际调用|非实际调用|效果演绎|模拟操作/.test(t||'');
    const known=plan.shots.flatMap(s=>s.layers.filter(l=>l.kind==='screen'&&(noted(l.rights)||noted(s.proof))));
    for(const [file,length] of metas){
     if(noted(c.proof)&&!c.captures?.includes('真实录屏')){examples.add(file);continue}
     for(const old of known){
      const hash=old.fingerprint||await T.fingerprint(old._file);
      if(hash?await T.fingerprint(file)===hash:file.name.normalize()===old.name.normalize()&&Math.abs(length-old.length)<.08){
       examples.add(file);break
      }
     }
    }
    if(dead||replace&&!c.layers.includes(replace))return false
   }
   checkpoint();let at=kind==='talk'||kind==='voice'?0:current;
   if(at>=c.seconds-.05)at=0;
   for(const [f,d] of metas){
    if(replace){
     if(relink){T.attach(replace,f,d);T.normalize(c,replace)}
     else T.replace(c,replace,f,d);
     focus=replace;
    }else{
     if(at>=c.seconds-.05)at=0;
     focus=T.create(c,kind,f,d,at);at=tidy(focus.at+focus.duration)
    }
    if(examples.has(f))focus.rights='演示用示意录屏';
    cache(focus)
   }
   tab='调整';fail('');render(focus.at);return true
  }catch(e){if(!dead)fail(e.message);return false}
 }
 function importItem(kind){player.pause();pick(kind==='voice'?aud:vid,true,files=>take(files,kind))}
 function capture(kind){
  if(dead||c.hold)return;
  if(kind==='screen'||kind==='broll')return importItem(kind);
  player.pause();window.llRecord({kind,text:c.dialogue||'',onUse:f=>take([f],kind==='camera'?'talk':'voice')})
 }
 for(const [kind,label] of Object.entries(lab))button(tools,'＋ '+label,()=>importItem(kind),'mtBtn mtKind '+kind);
 const more=el(tools,'details','','mtMore');el(more,'summary','录制 / 复用');
 const pop=el(more,'div','','mtPop');
 function action(name,go){button(pop,name,()=>{more.open=false;player.pause();go()},'mtText')}
 if(!c.hold)action('打开提词器拍摄',()=>capture('camera'));
 if(!c.hold)action('录这一镜旁白',()=>capture('audio'));
 action(plan.portrait?'切换为横屏':'切换为竖屏',()=>{plan.portrait=!plan.portrait;canvas.width=plan.portrait?720:1280;canvas.height=plan.portrait?1280:720;reset()});
 action('从其他镜复用',()=>switchTab('素材'));
 function select(l,go=true){
  focus=l;switchTab('调整');lanes();
  if(go&&(current<l.at||current>=l.at+l.duration))player.seek(l.at)
 }
 function change(l,fn,go){
  checkpoint();fn();T.normalize(c,l);render(go?l.at:cap(current,l.at,l.at+l.duration-.001))
 }
 function rearrange(l,step){
  const a=c.layers,i=a.indexOf(l);if(i+step<0||i+step>=a.length)return;
  change(l,()=>{a.splice(i,1);a.splice(i+step,0,l)})
 }
 function drawBar(b,l){
  b.style.left=100*l.at/c.seconds+'%';b.style.width=100*l.duration/c.seconds+'%';
  b.title=l.name+'  ·  '+tidy(l.at)+' – '+tidy(l.at+l.duration)+' 秒';
  b.setAttribute('aria-label',lab[l.kind]+'片段 '+b.title)
 }
 function lanes(){
  layerBox.replaceChildren();
  const rule=el(layerBox,'div','','mtLane');el(rule,'small','镜内时间');
  const ticks=button(rule,'',null,'mtTicks');ticks.setAttribute('aria-label','定位镜内时间');
  for(let i=0;i<=4;i++)el(ticks,'span',tidy(c.seconds*i/4)+'s');
  ticks.onclick=e=>{const r=ticks.getBoundingClientRect();player.seek(cap((e.clientX-r.x)/r.width,0,1)*c.seconds)};
  const ordered=c.layers.slice().reverse().sort((a,b)=>Number(isVoice(a))-Number(isVoice(b)));
  for(const l of ordered){
   const row=el(layerBox,'div','','mtLane '+l.kind);
   const title=button(row,lab[l.kind]+(l.mute||l.volume===0?' · 静音':''),()=>select(l),'mtLabel');
   title.title=l.name;title.setAttribute('aria-pressed',l===focus);
   const line=el(row,'div','','mtLine');
   line.onclick=e=>{if(e.target===line)player.seek((e.clientX-line.getBoundingClientRect().x)/line.clientWidth*c.seconds)};
   const b=button(line,'',e=>{if(e.detail===0)select(l)},'mtBar');
   b.setAttribute('aria-pressed',l===focus);drawBar(b,l);if(!l._file)b.classList.add('missing');
   el(b,'i','','mtStart');el(b,'span',(l._file?'':'待关联 · ')+l.name);el(b,'i','','mtEnd');
   b.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();focus=l;
    change(l,()=>l.at=cap(l.at+(e.shiftKey?1:.1)*(e.key==='ArrowRight'?1:-1),0,c.seconds-l.duration),true);
    layerBox.querySelector('.mtBar[aria-pressed=true]')?.focus()
   };
   b.onpointerdown=e=>{
    if(e.button!==0)return;e.preventDefault();player.pause();b.setPointerCapture(e.pointerId);
    const startX=e.clientX,w=line.clientWidth,old={...l},edge=e.target.className;let moving=false;
    b.onpointermove=ev=>{
     const delta=(ev.clientX-startX)*c.seconds/w;
     if(!moving&&Math.abs(ev.clientX-startX)<3)return;
     if(!moving){checkpoint();moving=true;focus=l}
     const min=Math.min(.05,old.duration);
     if(edge==='mtStart'){
      const x=cap(delta,-Math.min(old.at,old.in),old.duration-min);
      l.at=tidy(old.at+x);l.in=tidy(old.in+x);l.duration=tidy(old.duration-x)
     }else if(edge==='mtEnd')l.duration=tidy(cap(old.duration+delta,min,Math.min(c.seconds-l.at,l.length-l.in)));
     else l.at=tidy(cap(old.at+delta,0,c.seconds-old.duration));
     drawBar(b,l);busy.textContent='镜内 '+tidy(l.at)+' 至 '+tidy(l.at+l.duration)+' 秒　·　素材入点 '+tidy(l.in)+' 秒'
    };
    b.onpointerup=b.onpointercancel=ev=>{
     b.onpointermove=b.onpointerup=b.onpointercancel=null;
     if(moving){T.normalize(c,l);switchTab('调整');render(edge==='mtEnd'?l.at+l.duration-.025:l.at)}
     else select(l)
    }
   }
  }
  const cov=T.coverage(c);
  busy.textContent=c.hold?'暂缓中，全片连播与导出将跳过此镜。':cov.missing?'有 '+cov.missing+' 条待关联，选中片段即可补回。':
   cov.gaps.length?'待补画面　'+cov.gaps.map(([a,b])=>tidy(a)+'–'+tidy(b)+' 秒').join('、'):'全屏画面已覆盖本镜';
  layerBox.hidden=!c.layers.length;
  header.replaceChildren();el(header,'b','第 '+(index+1)+' 镜　·　'+tidy(c.seconds)+' 秒');
  button(header,'撤销',()=>restore(undo,redo),'mtText').disabled=!undo.length;
  button(header,'重做',()=>restore(redo,undo),'mtText').disabled=!redo.length;
  button(header,c.hold?'恢复本镜':'暂缓本镜',()=>{c.hold=!c.hold;render(current)},'mtText')
 }
 function panelEdit(){
  const l=focus;
  if(!l){
   if(plan.role===5&&c.dialogue)el(panel,'p',c.dialogue,'mtScript');
   el(panel,'h3','给这一镜配素材');el(panel,'p',c.need||'添加口播作底，再把录屏或补画面放到对应时间。');
   el(panel,'p','口播和声音默认保留原声。录屏与补画面默认静音，可单独打开。');
   button(panel,'编辑台词与拍摄要求',()=>switchTab('分镜'),'mtText');return
  }
  const head=el(panel,'div','','mtChosen');el(head,'b',l.name);el(head,'small',(l._file?'原长 '+tidy(l.length)+' 秒':'待关联')+(l.ref?' · 原片 '+tidy(l.ref.start+l.in)+' 秒起':''));
  if(T.clippedSpeech(l)){
   const note=el(panel,'div','','mtSpeechNote');
   el(note,'span',(isVoice(l)?'旁白':'口播')+'只用了 '+tidy(l.duration)+' / '+tidy(l.length)+' 秒，先听剪口。');
   button(note,'确认只用此段',()=>change(l,()=>l.checkedSpeech=T.speechRange(l)),'mtText');
   if(l.at+l.length>c.seconds||l.in)button(note,'用完整原声并延长本镜',()=>{
    checkpoint();l.in=0;l.duration=l.length;c.seconds=tidy(Math.max(c.seconds,l.at+l.length));render(l.at)
   },'mtText')
  }
  const fields=el(panel,'div','','mtNumbers');
  dial(fields,'镜内起点',0,c.seconds-.05,l.at,v=>change(l,()=>l.at=v,true));
  dial(fields,'素材入点',0,l.length-.05,l.in,v=>change(l,()=>l.in=v,true));
  dial(fields,'使用时长',.05,Math.min(l.length-l.in,c.seconds-l.at),l.duration,v=>change(l,()=>l.duration=v));
  const opts=el(panel,'div','','mtOptions');
  if(isVoice(l))options(opts,'声音用途',{speech:'口播旁白',foley:'音效音乐'},l.foley?'foley':'speech',v=>change(l,()=>l.foley=v==='foley'));
  if(!isVoice(l)){
   options(opts,'素材角色',{talk:'口播',screen:'录屏',broll:'补画面'},l.kind,v=>change(l,()=>l.kind=v));
   options(opts,'画面位置',{full:'全屏',tl:'左上角',tr:'右上角',bl:'左下角',br:'右下角'},l.layout,v=>change(l,()=>l.layout=v));
   options(opts,'画面适配',{contain:'完整显示',cover:'铺满裁切'},l.fit,v=>change(l,()=>l.fit=v))
  }
  const audio=el(panel,'div','','mtVolume'),vol=el(audio,'input'),gain=el(audio,'output');
  const sound=button(audio,l.mute?'开启声音':'静音',()=>change(l,()=>{l.mute=!l.mute;if(!l.mute&&!l.volume)l.volume=1}));
  audio.prepend(sound);vol.type='range';vol.min=0;vol.max=100;vol.value=Math.round(l.volume*100);vol.setAttribute('aria-label','片段音量');
  gain.textContent=l.mute?'静音':vol.value+'%';vol.oninput=()=>gain.textContent=vol.value+'%';
  vol.onchange=()=>change(l,()=>{l.volume=+vol.value/100;l.mute=!l.volume});
  const ops=el(panel,'div','','mtOps'),idx=c.layers.indexOf(l);
  const op=(t,cb)=>button(ops,t,cb,'mtText');
  if(!isVoice(l)){
   op('上移一层',()=>rearrange(l,1)).disabled=idx===c.layers.length-1;
   op('下移一层',()=>rearrange(l,-1)).disabled=idx===0
  }
  op('切开片段',()=>{
   const span=tidy(current-l.at);if(span<.05||l.duration-span<.05)return fail('先把播放头移到片段内部，左右至少保留 0.05 秒。');
   checkpoint();focus={...l,id:uid(),at:tidy(current),in:tidy(l.in+span),duration:tidy(l.duration-span)};
   l.duration=span;c.layers.splice(idx+1,0,focus);render(current)
  });
  op('复制片段',()=>{
   checkpoint();const after=l.at+l.duration;
   focus={...l,id:uid(),at:after+.05<=c.seconds?tidy(after):l.at};T.normalize(c,focus);c.layers.splice(idx+1,0,focus);render(focus.at)
  });
  op('移至播放头',()=>change(l,()=>l.at=cap(current,0,c.seconds-l.duration),true));
  op('用足余量',()=>change(l,()=>l.duration=Math.min(l.length-l.in,c.seconds-l.at)));
  if(!l._file)op('关联原片',()=>pick(isVoice(l)?aud:vid,false,f=>take(f,l.kind,l,true)));
  op('替换素材',()=>pick(isVoice(l)?aud:vid,false,f=>take(f,l.kind,l)));
  if(l.ref&&!l._file)op('恢复镜寻片段',async()=>{try{checkpoint();await restoreJX(l);render(l.at)}catch(e){fail(e.message)}});
  op('移除片段',()=>{checkpoint();c.layers.splice(idx,1);focus=c.layers[Math.min(idx,c.layers.length-1)];render()}).classList.add('mtDanger');
  el(panel,'small',(l._file?'':'关联原片保留入点。')+'替换素材从新文件开头使用，保留镜内位置。拖动调位置，拖两端裁剪。','mtGuide');
  if(c.dialogue&&!c.hold)el(panel,'p',c.dialogue,'mtScript');
  if(l.rights){const d=el(panel,'details');el(d,'summary','素材来源');el(d,'small',l.rights)}
 }
 function switchTab(name){
  panel.querySelectorAll('video,audio').forEach(v=>v.pause());
  tab=name;panel.replaceChildren();panel.scrollTop=0;for(const b of tabs.children)b.setAttribute('aria-pressed',b.textContent===name);
  if(name==='调整')panelEdit();
  if(name==='分镜')makeScript(panel,seconds=>{
   checkpoint();c.seconds=seconds;for(const l of c.layers)T.normalize(c,l);render()
  });
  if(name==='镜寻')makeSearch(panel,(file,len,ref,gap)=>{
   if(dead||c.hold)return;checkpoint();
   focus=T.create(c,'broll',file,len,gap?.[0]||0);focus.ref=ref;focus.mute=plan.role===5;
   if(gap){focus.duration=Math.min(focus.duration,gap[1]-gap[0]);T.normalize(c,focus)}
   cache(focus);tab='调整';render(focus.at)
  });
  if(name==='素材'){
   el(panel,'h3','复用项目素材');const seen=new Set();
   plan.shots.forEach((s,j)=>s.layers.forEach(l=>{
    if(!l._file||seen.has(l.assetId||l._file))return;seen.add(l.assetId||l._file);
    button(panel,'镜 '+(j+1)+' · '+l.name,()=>{
     checkpoint();const at=l.kind==='talk'||current>c.seconds-.05?0:current;
     focus=T.create(c,l.kind,l._file,l.length,at);
     const rights=l.rights||(l.kind==='screen'&&/示意|后期模拟|未实际调用|非实际调用|效果演绎|模拟操作/.test(s.proof||'')?'演示用示意录屏':'');
     Object.assign(focus,{assetId:l.assetId,ref:l.ref,rights,fingerprint:l.fingerprint,mute:l.mute,volume:l.volume,foley:l.foley});
     if(!focus.assetId)cache(focus);
     tab='调整';render(at)
    },'mtReuse')
   }));
   if(!seen.size)el(panel,'p','导入素材后，可在任意镜头复用并重新取段。')
  }
 }
 for(const name of ['调整','分镜','镜寻','素材'])button(tabs,name,()=>switchTab(name),'mtTab');
 function render(t=current){
  if(dead)return;fail('');lanes();switchTab(tab);reset(t)
 }
 render(focus?.at||0);
 function seekTo(t){
  const x=cap(t,0,c.seconds),sample=Math.min(x,c.seconds-.001);
  const here=c.layers.filter(l=>l.at<=sample&&l.at+l.duration>sample);
  const top=here.filter(l=>l.kind!=='voice'&&l._file).at(-1)||here.at(-1);
  if(top)select(top,false);
  player.seek(x)
 }
 return {pause:player.pause,destroy(){dead=true;player.destroy()},render,focusLayer:l=>select(l),switchTab,capture,seekTo}
}
window.LLStudioTracks={editor,lab,tidy,pick,probe,download,stage,time}
})();

