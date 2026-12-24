/* 单条口播。主原片、选用的辅助素材和场景参考分别交接，不使用通用时间线。 */
(()=>{
'use strict';
const {api,escape:e}=window.LL;
const uploads=new WeakMap();
const staleTicket=err=>/重新导入口播原片|原片已启动|找不到任务|任务号无效|(?:上传)?票据.{0,12}(?:无效|过期|失效|已用)|(?:无效|过期|失效)的(?:上传)?票据/.test(err.message||'');
const pace=[['natural','自然聊天'],['tight','紧凑有力'],['mistakes','只去错句']];
const effects=[['keywords','强调关键词'],['focus','字幕聚焦'],['none','不加动效']];
const stages=['接收','识别原片','理解与选句','原声净剪','字幕与包装','技术审片','交付'];
const rawClock=t=>{
 const n=Math.max(0,Math.round((Number(t)||0)*100));
 return String(Math.floor(n/6000)).padStart(2,'0')+':'+(n%6000/100).toFixed(2).padStart(5,'0')
};
const span=(a,b)=>rawClock(a)+' – '+rawClock(b);
const num=n=>Number(Number(n).toFixed(3));
const row=s=>'<div class="line">'+s+'</div>';
const small=s=>'<small>'+e(s)+'</small>';
const button=(op,name,cls='btt',attrs='')=>'<button type="button" data-ko="'+e(op)+'" class="'+cls+'" '+attrs+'>'+name+'</button>';
const radios=(key,values,v)=>row(values.map(([k,n])=>button(key+'-'+k,e(n),'seg'+(k===v?' on':''),'aria-pressed="'+(k===v)+'"')).join(''));
const link=(url,title)=>url?'<a class="btt" download href="'+e(url)+'?download=1">'+title+' ↓</a>':'';
const duration=n=>Number.isFinite(+n)&&+n>0?rawClock(n):'时长待读取';
const defaults=()=>({brief:'',protect:'',pace:'natural',target:0,style:'',captions:true,fresh:false,fx:'keywords',music:null,broll:null,ai:false});
const subset=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj?.[k]!=null).map(k=>[k,obj[k]]));
const clean=o=>({...defaults(),...subset(o,Object.keys(defaults())),
 music:o.music?subset(o.music,['id','title','volume','start']):null,
 broll:o.broll?subset(o.broll,['id','title','start','end','at']):null});
const titleOf=x=>String(x.title||x.name||'').slice(0,220);
const add=(parent,tag,cls='',text=null)=>{
 const node=document.createElement(tag);node.className=cls;
 if(text!==null)node.textContent=text;
 parent.append(node);return node
};
function action(root,op,fn){
 const b=root.querySelector('[data-ko="'+op+'"]');
 if(b)b.onclick=fn;
 return b
}
function status(el,text,error=false){
 el.textContent=text;el.hidden=!text;
 el.classList.toggle('ko-error',error)
}
function layer(host,title){
 const panel=add(host,'dialog','ko-pop');
 panel.setAttribute('aria-label',title);
 const bar=add(panel,'div','between ko-pophead');
 add(bar,'h2','',title);
 const close=add(bar,'button','btt','关闭');
 close.type='button';
 const hide=()=>{panel.querySelectorAll('video,audio').forEach(x=>x.pause());panel.remove()};
 panel.onclose=hide;
 close.onclick=()=>panel.close();
 const body=add(panel,'section','down');
 panel.showModal();
 return {body, close:()=>panel.close(), showing:()=>panel.open&&panel.isConnected};
}
function sourcePreview(host,url,a,z,text){
 const {body}=layer(host,'回听原片');
 add(body,'strong','ko-time',span(a,z));
 const video=add(body,'video','ko-review');
 video.controls=true;video.playsInline=true;
 video.onloadedmetadata=()=>{video.currentTime=Math.max(0,a-.45)};
 let first=true;
 video.ontimeupdate=()=>{if(first&&video.currentTime>=z+.5){first=false;video.pause()}};
 video.onerror=()=>add(body,'p','ko-error','原片暂不可用，请刷新预览或检查本机素材。');
 video.src=url;
 video.play().catch(()=>{});
 add(body,'p','',text||'');
 add(body,'small','','前后各带约半秒上下文。继续播放可以听相邻整句。')
}
// 使用素材时明确区分整条原片与独立选段。仅预览使用短时 URL。
function picker(host,kind,opts,select){
 host.querySelectorAll('video,audio').forEach(x=>x.pause());
 const audio=kind==='music',main=kind==='main';
 const layerUI=layer(host,main?'从镜寻选择口播原片':audio?'选择配乐':'从镜寻选补画面');
 const {body,showing}=layerUI;
 const search=add(body,'form','ko-search');
 const type=add(search,'select');
 type.setAttribute('aria-label','查找方式');
 type.innerHTML=audio?'<option value="music">音乐库</option>':'<option value="keyword">文件与标签</option><option value="sound">对白与现场声</option><option value="semantic">按画面找</option>';
 const query=add(search,'input');query.type='search';query.maxLength=100;
 query.setAttribute('aria-label',audio?'搜索音乐库':'搜索镜寻');
 query.placeholder=audio?'曲名或风格':'文件名、原话或画面描述';
 query.value=String(opts.query||'').slice(0,100);
 if(opts.query&&!audio)type.value='semantic';
 add(search,'button','btt dark','搜索').type='submit';
 const area=add(body,'div','ko-choice');
 const left=add(area,'div','down tight'),right=add(area,'div','down');
 const msg=add(left,'small');msg.setAttribute('role','status');
 const list=add(left,'div','ko-results'),pages=add(left,'div','line');
 let serial=0,preview=0;
 function reset(){
  preview++;right.querySelectorAll('video,audio').forEach(x=>x.pause());right.replaceChildren()
 }
 const choice=(node,text,fn,cls='btt')=>{
  const b=add(node,'button',cls,text);
  b.type='button';b.onclick=fn;return b
 };
 async function searchRows(offset){
  reset();list.replaceChildren();pages.replaceChildren();
  const token=++serial,q=query.value.trim();
  add(right,'strong','',main?'整条口播原片':audio?'试听配乐':'预览补画面');
  add(right,'small','',main?'可先试听命中位置，选择后会分析整条原片。':audio?'从选定入点开始混音，保留口播人声。':'仅覆盖画面，口播原声继续播放。');
  if(type.value==='semantic'&&!q){status(msg,'请先写下画面内容。');return}
  status(msg,'正在读取素材…');
  try{
   const data=await api('jx-search',{query:q,mode:type.value,limit:8,offset});
   if(!showing()||token!==serial)return;
   status(msg,data.items?.length?'共 '+data.total+' 条 · 第 '+(1+offset/8)+' 页':'未找到可用素材。');
   for(const x of data.items||[]){
    const b=choice(list,'',()=>{for(const el of list.children)el.classList.toggle('is-picked',el===b);inspect(x)},'ko-record');
    add(b,'b','',x.name);
    add(b,'small','',[duration(x.duration), x.group,x.t?'命中 '+rawClock(x.t):'',x.match].filter(Boolean).join(' · '));
   }
   if(offset)choice(pages,'上一页',()=>searchRows(offset-8));
   if(offset+8<data.total)choice(pages,'下一页',()=>searchRows(offset+8))
  }catch(err){if(showing()&&token===serial)status(msg,err.message,true)}
 }
 function inspect(x){
  reset();
  const length=+x.duration,initial=Math.max(0,Math.min(length-(audio?15:main?12:4),Number(x.t||0)-2));
  add(right,'b','',x.name);add(right,'small','',duration(length)+' · '+(x.group||'镜寻'));
  const screen=add(right,'div','ko-screen'),controls=add(right,'div','line');
  function number(label,n,max){
   const f=add(add(controls,'label','ko-number',label),'input');
   Object.assign(f,{type:'number',step:'.001',min:0,max,value:num(n)});return f
  }
  const from=number(main?'试听位置（秒）':'素材入点（秒）',initial,length);
  const end=audio||main?null:number('素材出点（秒）',Math.min(initial+4,length),length);
  const at=audio||main?null:number('加入净剪（秒）',opts.at||0,86400);
  const level=audio?number('配乐音量（%）',Math.round(100*(opts.volume??.12)),50):null;
  const note=add(right,'small');note.setAttribute('role','status');
  const footer=add(right,'div','line');
  let record=null;
  const refresh=choice(footer,audio?'试听':'预览',()=>play(true));
  const accept=choice(footer,main?'使用整条原片':audio?'选作配乐':'选用此段',()=>{
   if(!record)return;
   if(at&&(!at.value||at.valueAsNumber<0||at.valueAsNumber>86400||!Number.isFinite(at.valueAsNumber)))return status(note,'请检查补画面加入的位置。',true);
   if(level&&(!level.value||level.valueAsNumber<2||level.valueAsNumber>50||!Number.isFinite(level.valueAsNumber)))return status(note,'音量请填 2 至 50。',true);
   if(audio)record.volume=level.valueAsNumber/100;
   if(at)record.at=at.valueAsNumber;
   layerUI.close();select(record)
  },'btt prime');
  const invalidate=()=>{preview++;record=null;accept.disabled=true;refresh.disabled=false;screen.querySelector('video,audio')?.pause();status(note,'位置有变，重新预览后可采用。')};
  from.oninput=invalidate;if(end)end.oninput=invalidate;
  async function play(autoplay){
   const turn=++preview,a=from.valueAsNumber,z=end?end.valueAsNumber:Math.min(a+(audio?15:12),length);
   const delta=num(z-a);
   accept.disabled=true;record=null;
   if(!Number.isFinite(delta)||a<0||z>length+.001||delta<(audio?.01:main?1:.3)||delta>90){
    status(note,main?'请在原片范围内选取至少 1 秒的试听位置。':audio?'请检查试听入点。':'请在原片范围内选择 0.3–90 秒。',true);return
   }
   refresh.disabled=true;status(note,'正在取回本机预览…');
   try{
    const data=await api(audio?'jx-listen':'jx-preview',{id:x.id,start:a,seconds:audio?delta:Math.max(1,delta)});
    if(!showing()||turn!==preview)return;
    if(x.id!==data.id||!/^\/stream\/[\w-]+$/.test(data.url))throw Error('素材已变动，请重新搜索。');
    screen.querySelector('video,audio')?.pause();screen.replaceChildren();
    const media=add(screen,audio?'audio':'video');
    media.controls=true;media.playsInline=true;
    media.onerror=()=>{if(showing()&&turn===preview)status(note,'预览链接已失效，请重新取片。',true)};
    media.src=data.url;
    if(autoplay)media.play().catch(()=>{});
    record={id:x.id,title:titleOf(x),start:num(data.start),end:num(Math.min(z,data.end))};
    if(main)record={id:x.id,title:titleOf(x),duration:length,width:x.width,height:x.height,previewStart:a};
    status(note,main?'预览只显示片段，会用整条视频净剪。':audio?'试听最长 15 秒。使用前请核实音乐授权。':delta<1?'预览含相邻画面，实际仅用所选 '+delta+' 秒。':'将按所选净剪时间加入画面，保留口播原声。');
    accept.disabled=false
   }catch(err){if(showing()&&turn===preview)status(note,err.message,true)}
   finally{if(showing()&&turn===preview)refresh.disabled=false}
  }
  play(false)
 }
 search.onsubmit=ev=>{ev.preventDefault();searchRows(0)};
 type.onchange=()=>searchRows(0);searchRows(0)
}


const checkbox=(field,checked,label)=>'<label class="ko-check"><input type="checkbox" data-flag="'+field+'" '+(checked?'checked':'')+'>'+label+'</label>';
function assetBadge(o,kind){
 const a=o[kind],music=kind==='music',label=music?'配乐':'补画面';
 if(!a)return button('pick-'+kind,(music?'＋ 挑音乐':'＋ 指定补画面'),'btt');
 const details=music?'从 '+rawClock(a.start)+' 起':'素材 '+span(a.start,a.end);
 const control=music?'音量 % <input type="number" min="2" max="50" step="1" id="ko-volume" value="'+Math.round((a.volume??.12)*100)+'">':
  '放在第几秒 <input type="number" min="0" max="86400" step=".001" id="ko-place" value="'+e(a.at||0)+'">';
 return '<div class="ko-used"><span class="fill"><b>'+label+' · '+e(a.title||'已指定')+'</b>'+small(details)+'</span><label>'+control+'</label>'+
 button('pick-'+kind,'更换','link orange')+button('remove-'+kind,'移除','link')+'</div>'
}
function inheriting(prev,o){
 if(!prev||o.fresh||(o.ai&&!prev.ai)||o.pace!==prev.pace||o.target!==prev.target||
    o.brief.trim()!==prev.brief||o.style.trim()!==prev.style)return false;
 const old=prev.protect||'',v=o.protect.trim();
 if(v===old)return true;
 if(old&&!v.startsWith(old+'\n'))return false;
 const time=/^\d{1,4}:[0-5]\d(?:\.\d{1,3})?\s*[–—~-]\s*\d{1,4}:[0-5]\d(?:\.\d{1,3})?$/;
 return v.slice(old.length).trim().split('\n').every(line=>time.test(line.trim()))
}
function settings(box,o,ctx){
 const {save,submit,source,editing,lib,retry}=ctx;
 let submitting=false;
 box.innerHTML='<div class="down ko-options">'+
 (editing&&!retry?'<div class="note warm">只改字幕、配乐、补画面或追加必留时段，默认沿用上一版剪点。修改剪辑要求、节奏、风格、目标时长、必留原话或新启用 Codex，会重新选剪。</div>':'')+
 '<div class="between"><label class="lab" for="ko-brief">'+(editing?'这一版想怎么剪？':'你希望怎么剪？')+'</label>'+small('选填')+'</div>'+
 '<textarea id="ko-brief" rows="3" maxlength="1800" placeholder="例如，保留聊天的语气，删掉重说的地方，结尾的笑声不要剪。">'+e(o.brief)+'</textarea>'+
 '<div class="ko-preferences"><span class="lab">剪辑节奏</span>'+radios('pace',pace,o.pace)+'<div id="ko-hint"></div></div>'+
 '<details id="ko-extra" '+(editing||o.protect||o.style||o.target||o.music||o.broll?'open':'')+'><summary>必留原话、时长、音乐与画面</summary>'+
 '<div class="down"><label><span class="lab">必留原话或原片时段</span><textarea rows="2" id="ko-protect" maxlength="500" placeholder="填一句原话，或标出原片时间，如 00:08–00:12。每行一条。">'+e(o.protect)+'</textarea></label>'+
 '<div class="ko-duo"><label><span class="lab">目标时长（秒）</span><input type="number" placeholder="不限" id="ko-target" min="0" max="3600" step="1" value="'+e(o.target||'')+'"></label>'+
 '<label><span class="lab">风格参考</span><input type="text" id="ko-style" maxlength="80" value="'+e(o.style)+'" placeholder="例如，知识讲解"></label></div>'+
 (lib?row(button('cases','参考作品 ›','link orange')+button('plans','导演方案 ›','link orange')+button('fxs','动效库 ›','link orange')):'')+
 '<div class="down tight">'+row(checkbox('captions',o.captions,'自动字幕'))+radios('fx',effects,o.fx)+'</div>'+
 '<div class="ko-assetlist" id="ko-assetlist"></div>'+
 (ctx.media?row(button('saved','从收藏选择 ›','link orange')+button('web','登记网络出处 ›','link orange')):'')+
 checkbox('fresh',o.fresh,'重新判断剪点，不复用已核对的剪辑表')+
 '</div></details>'+
 '<div class="down tight">'+checkbox('ai',o.ai,'请 Codex 结合转录与要求选句')+
 '<small id="ko-privacy"></small></div>'+
 '<div class="note" id="ko-feedback" role="status" hidden></div>'+
 button('submit',retry?'确认用原片重试 →':editing?'保留现版，重新生成 →':'开始 AI 剪辑 →','btt prime wide')+
 '<small id="ko-output"></small></div>';
 const $=s=>box.querySelector(s),op=(k,fn)=>action(box,k,fn),feedback=$('#ko-feedback');
 const review=LLVideoRead.choice();feedback.before(review);
 for(const [k,v] of [['cases',0],['plans',1],['fxs',2]])op(k,()=>lib(v));
 op('saved',()=>ctx.media('4:1'));op('web',()=>ctx.media('3:1'));
 const go=op('submit',async()=>{
  if(submitting)return;
  const media=source();
  if(!media){status(feedback,'请先选择或录制一条口播原片。',true);return}
  if(!Number.isInteger(o.target)||o.target<0||o.target>3600||!$('#ko-target').checkValidity()){
   $('#ko-extra').open=true;$('#ko-target').focus();return status(feedback,'目标时长请填 1 到 3600 之间的整数秒，留空则不限。',true)
  }
  for(const id of ['ko-place','ko-volume']){
   const f=$('#'+id);
   if(f&&(!f.value||!f.checkValidity())){
    $('#ko-extra').open=true;f.focus();
    return status(feedback,id==='ko-place'?'补画面的放置时间请填有效的非负秒数。':'音量请填 2 到 50 的整数。',true)
   }
  }
  if(!LLVideoRead.ready(review))return;
  const root=ctx.formRoot||box;
  const controls=[...root.querySelectorAll('input,button,select,textarea')].filter(n=>!n.disabled);
  for(const el of controls)el.disabled=true;
  root.setAttribute('aria-busy','true');submitting=true;
  try{
   status(feedback,'正在创建本机口播任务…');
   const data=clean(o);
   if(!data.captions)data.fx='none';
   const result=await submit(media,data,s=>status(feedback,s));
   if(!result?.id)throw Error('未收到任务号，请先到我的项目检查是否建立了任务。');
   if(box.isConnected)ctx.open(result.id);else ctx.notify('任务已建立，可在我的项目查看。')
  }catch(err){status(feedback,err.message||'请检查本机连接。',true)}
  finally{submitting=false;root.removeAttribute('aria-busy');for(const el of controls)el.disabled=false;refresh()}
 });
 function refresh(){
  go.disabled=submitting||!source();
  for(const [k] of effects)box.querySelector('[data-ko="fx-'+k+'"]').disabled=submitting||!o.captions;
  const hint={natural:'适当收短停顿，保留语气和呼吸。',tight:'更积极地收短停顿，保留原语速。',mistakes:'只处理能定位的重说或错句，保留正常停顿。'}[o.pace];
  $('#ko-hint').textContent=hint;
  $('#ko-privacy').textContent=inheriting(ctx.parentOptions,o)?'沿用上一版剪点，无需重新调用 Codex 选句。':o.ai?'会把转录文字与要求交给 Codex 选句，使用当前账号额度。':'本机转录与规则选剪。复杂的自由描述需用 Codex 选句。';
  $('#ko-output').textContent=go.disabled?'请先放入一条口播原片。':[
    '原速原声',o.captions?'自动字幕':'不加字幕',o.captions?effects.find(([k])=>k===o.fx)?.[1]:'',
    o.music?'已选配乐':'不配乐',o.broll?'已选补画面':'',o.target?'目标 '+o.target+' 秒':''
  ].filter(Boolean).join(' · ');
 }
 for(const key of ['brief','protect','style','target']){
  const field=$('#ko-'+key);
  field.oninput=()=>{
   o[key]=key==='target'?field.value===''?0:field.valueAsNumber:field.value;
   if(key==='brief'&&ctx.sync)ctx.sync(o.brief);
   refresh();save()
  }
 }
 for(const el of box.querySelectorAll('[data-flag]'))el.onchange=()=>{o[el.dataset.flag]=el.checked;refresh();save()};
 for(const [name,values] of [['pace',pace],['fx',effects]])for(const [k] of values){
  op(name+'-'+k,()=>{
   o[name]=k;
   for(const [v] of values){
    const el=$('[data-ko="'+name+'-'+v+'"]');
    el.classList.toggle('on',k===v);el.setAttribute('aria-pressed',String(k===v))
   }
   refresh();save()
  })
 }
 function choose(kind,opts={}){
  picker(ctx.formRoot||box,kind,{volume:o.music?.volume,at:o.broll?.at,...opts},item=>{
   o[kind]=item;save();assets();refresh()
  })
 }
 function assets(){
  $('#ko-assetlist').innerHTML=assetBadge(o,'music')+assetBadge(o,'broll');
  const volume=$('#ko-volume'),at=$('#ko-place');
  if(volume)volume.oninput=()=>{if(volume.value&&volume.checkValidity()){o.music.volume=volume.valueAsNumber/100;save()}};
  if(at)at.oninput=()=>{if(at.value&&at.checkValidity()){o.broll.at=at.valueAsNumber;save()}};
  for(const k of ['music','broll']){
   op('pick-'+k,()=>choose(k));
   op('remove-'+k,()=>{o[k]=null;save();assets();refresh()})
  }
 }
 assets();refresh();return {refresh,choose}
}
function draftOf(d,reference){
 if(!d.voice){
  const oldMusic=d.assets?.music;
  d.voice={...defaults(),protect:String(d.text||'').slice(0,500),pace:pace[d.mode]?.[0]||'natural',style:reference||''};
  if(oldMusic?.id)d.voice.music={id:oldMusic.id,start:oldMusic.start,volume:.12,title:titleOf(oldMusic)};
 }
 return d.voice
}
function linkAsset(d,files,slot,item){
 const o=draftOf(d,'');
 const title=titleOf(item),id=item.id;
 if(item.kind==='audio'){
  o.music={title,id,start:item.start,volume:o.music?.volume??.12};
  return '已从音乐库选用「'+title+'」，口播人声会保留。'
 }
 if(item.kind==='link'){
  d.voiceSource={title,author:item.author,rights:item.rights,sourceUrl:item.sourceUrl};
  return '已登记网络出处，制作时只用本机视频。'
 }
 if(slot===0){
  const old=files[0]||d.voiceMain;
  if(old&&!confirm('用「'+title+'」替换当前口播原片？'))return '';
  files.length=0;
  d.voiceMain={id,title,duration:item.duration,previewStart:item.start};
  return '已选用「'+title+'」的整条原片。'
 }
 if(num(item.end-item.start)<.3)throw Error('补画面请至少选择 0.3 秒。');
 o.broll={title,id,start:item.start,end:item.end,at:o.broll?.at||0};
 return '补画面将放在净剪 '+rawClock(o.broll.at)+'，可在下方更换或调整位置。'
}
function applyRef(d,reference,fx){
 const o=draftOf(d,'');
 o.style=String(reference).slice(0,80);
 if(fx)o.fx=fx;
}
function form(box,ctx){
 const {d,files,save,open,msg}=ctx;
 const o=draftOf(d,ctx.ref);
 const src=()=>files[0]||d.voiceMain;
 const old=[0,1,2].map(k=>d.assets?.[k]).filter(x=>x?.kind==='video');
 box.innerHTML='<div class="ko-form">'+
 '<div class="ko-title"><h1>口播剪辑</h1><p>放入一条讲话视频，保留你的原声。初剪后可逐句回听、查看删改理由。</p></div>'+
 (msg?'<div class="note warm">'+e(msg)+'</div>':'')+
 '<div class="ko-layout">'+
 '<section class="panel down ko-input"><div class="between"><h2>口播原片</h2><span class="chip">单条视频</span></div>'+
 '<input id="ko-file" type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" hidden>'+
 '<div class="ko-drop" id="ko-drop"><div id="ko-preview"></div><div class="ko-chooser">'+
 button('file','＋ 选择视频','btt dark')+button('record','录口播')+button('jx','从镜寻选原片 ›','link orange')+'</div></div>'+
 '<div id="ko-info"></div><div class="note" id="ko-pickstatus" hidden role="status"></div>'+
 (d.voiceSource?'<div id="ko-net" class="down tight"><b>网络出处 · '+e(d.voiceSource.title)+'</b>'+small([d.voiceSource.author,d.voiceSource.rights,d.voiceSource.sourceUrl].filter(Boolean).join(' · '))+button('clear-web','移除出处','link')+'</div>':'')+
 (old.length?'<details><summary>旧草稿选材 · '+old.length+' 条，尚未使用</summary><div id="ko-old" class="down tight"></div></details>':'')+
 '</section>'+
 '<section class="panel ko-settings"></section></div></div>';
 const $=s=>box.querySelector(s),op=(k,fn)=>action(box,k,fn);
 const file=$('#ko-file'),info=$('#ko-info'),preview=$('#ko-preview'),error=$('#ko-pickstatus'),drop=$('#ko-drop');
 let url,previewTurn=0,disposed=false;
 const active=()=>!disposed&&box.isConnected;
 const formState=settings($('.ko-settings'),o,{...ctx,source:src,formRoot:box,sync:v=>{d.text=v},
  submit:async(source,options,update)=>{
   const name=titleOf(source);
   if(source===d.voiceMain)return api('ko-start',{jx:source.id,name,options});
   let ticket=uploads.get(source);
   if(!ticket||Date.now()-ticket.time>3595000){
    if((await api('ko-ready')).busy)throw Error('已有任务正在制作。原片还未上传，请稍后再开始。');
    update('正在把原片导入本机任务目录，请保留此页…');
    ticket={...await api('ko-upload',source),time:Date.now()};
    uploads.set(source,ticket)
   }
   if(!active())return;
   update('正在启动刘量口播剪辑…');
   try{
    const job=await api('ko-start',{id:ticket.id,name,options});
    uploads.delete(source);return job
   }catch(err){
    if(staleTicket(err))uploads.delete(source);
    throw err
   }
  }});
 function release(){
  preview.querySelector('video')?.pause();
  if(url)URL.revokeObjectURL(url);url=null
 }
 async function show(){
  const serial=++previewTurn,source=src();
  release();formState.refresh();save();
  info.replaceChildren();preview.replaceChildren();status(error,'');
  if(!source){
   preview.innerHTML='<div class="ko-art">'+ctx.illustration+'</div><b>把视频拖到这里</b>'+small('MP4、MOV、M4V 或 WebM · 最高 4K');
   info.innerHTML=small('没有原片？直接录一段口播。已有素材也可以从镜寻按文件名或原话找到。')+small('iPhone 的 HLG 视频会转成 SDR，采用 AAC 原声，保留原件。');
   return
  }
  const fromDisk=source===d.voiceMain;
  info.innerHTML='<div class="between"><b class="fill">'+e(titleOf(source))+'</b>'+button('clear','移除','link')+'</div><small class="ko-meta"></small>'+
   small(fromDisk?'镜寻只预览片段，交给 AI 的是整条原片。':'原片仅在此标签页保持选中，刷新后需重新选择。');
  op('clear',()=>{files.length=0;delete d.voiceMain;show()});
  const meta=$('.ko-meta');
  if(fromDisk)meta.textContent=[duration(source.duration),source.width&&source.height?source.width+' × '+source.height:'','镜寻'].filter(Boolean).join(' · ');
  else meta.textContent=(source.size/1048576).toFixed(1)+' MB';
  const video=add(preview,'video','ko-raw');
  video.controls=true;video.playsInline=true;video.preload='metadata';
  video.onloadedmetadata=()=>{
   if(active()&&serial===previewTurn&&!fromDisk){
    meta.textContent=[duration(video.duration),video.videoWidth+' × '+video.videoHeight,(source.size/1048576).toFixed(1)+' MB'].join(' · ')
   }
  };
  video.onerror=()=>{if(active()&&serial===previewTurn)status(error,'浏览器未能预览这条原片，制作时会在本机检查格式。',true)};
  if(!fromDisk){video.src=url=URL.createObjectURL(source);return}
  try{
   const data=await api('jx-preview',{id:source.id,start:source.previewStart||0,seconds:12});
   if(!active()||serial!==previewTurn)return;
   if(data.id!==source.id||!/^\/stream\/[\w-]+$/.test(data.url))throw Error('请重新选择素材。');
   video.src=data.url
  }catch(err){if(active()&&serial===previewTurn)status(error,err.message,true)}
 }
 function useFile(list){
  if(!list.length)return false;
  const f=list[0];
  if(list.length!==1||!f.size||!/\.(mp4|mov|webm|m4v)$/i.test(f.name)){
   status(error,'请只选择一条非空的 MP4、MOV、M4V 或 WebM。'+(src()?'原来的选择已保留。':''),true);return false
  }
  files.splice(0,files.length,f);delete d.voiceMain;show();return true
 }
 op('clear-web',()=>{delete d.voiceSource;$('#ko-net').remove();save()});
 op('file',()=>{file.value='';file.click()});file.onchange=()=>useFile(file.files);
 op('record',()=>{preview.querySelector('video')?.pause();window.llRecord({kind:'camera',onUse:f=>active()&&useFile([f])})});
 op('jx',()=>picker(box,'main',{},item=>{files.length=0;d.voiceMain=item;show()}));
 for(const k of ['dragover','dragleave','drop'])drop.addEventListener(k,ev=>{
  ev.preventDefault();drop.classList.toggle('ko-over',k==='dragover');
  if(k==='drop'&&!box.hasAttribute('aria-busy'))useFile(ev.dataTransfer.files)
 });
 for(const item of old){
  const b=add($('#ko-old'),'button','btt','用「'+titleOf(item)+'」整条作原片');b.type='button';
  b.onclick=()=>{files.length=0;d.voiceMain={...subset(item,['id','title','duration']),previewStart:item.start};show()}
 }
 show();
 return ()=>{disposed=true;release();box.querySelectorAll('dialog').forEach(n=>n.close())}
}


const mappings=cuts=>{
 let pos=0;
 return (cuts||[]).map(([a,z])=>{const start=pos;pos+=z-a;return {a,z,start,end:pos}})
};
function intersections(cuts,entry){
 const a=Number(entry.start),z=Number(entry.end);
 return cuts.flatMap(c=>{
  const left=Math.max(a,c.a),right=Math.min(z,c.z);
  return right-left>.02?[{a:c.start+left-c.a,z:c.start+right-c.a}]:[]
 })
}
function log(x){
 const completed=x.state==='done',step=Number(x.stage||0);
 const events=x.events||[];
 return '<div class="stageList">'+stages.map((s,i)=>'<span class="'+(completed||i<step?'ok':i===step?'now':'')+'">'+s+'</span>').join('')+'</div>'+
 '<details class="ko-log"><summary>制作记录 · '+events.length+' 条</summary><div class="events">'+events.slice().reverse().map(z=>'<div class="line"><span class="chip">'+e(stages[z.stage]||'记录')+'</span>'+e(z.message)+small(z.time||'')+'</div>').join('')+'</div></details>'
}
function summary(x){
 const k=x.koubo||{},o=k.options||{},len=x.qc?.seconds||x.seconds,raw=x.source?.seconds||x.source?.frames/x.source?.fps;
 const overview=[raw?'原片 '+duration(raw):'',len?'成片 '+duration(len):'',k.cuts?.length?k.cuts.length+' 段入选':'',k.protected?.length?k.protected.length+' 处保护':''].filter(Boolean);
 const settings=[k.mode,x.source?.normalized?(x.source.convertColor?'原件保留 · SDR 工作副本':'原件保留 · 标准化副本'):'',pace.find(([v])=>v===o.pace)?.[1],o.style||'',o.captions?'字幕':'',o.music?'配乐 · '+(o.music.title||'已指定'):'原声',o.broll?'补画面 · '+(o.broll.title||rawClock(o.broll.at)):''].filter(Boolean);
 const qc=x.qc?.summary||(x.qc?.frames?'技术检测 · '+x.qc.frames+' 帧':'');
 const cost=k.meter?.tokens!=null?'Codex 选句 · '+k.meter.tokens+' tokens':'';
 const checks=[x.minCorr!=null?'净剪与原片最低声音相关系数 '+Number(x.minCorr).toFixed(3):'',cost].filter(Boolean);
 return '<div class="panel down"><div class="between"><h3>刘量口播剪辑</h3><span class="chip">'+(x.qc?.passed?'技术检查通过':e(LL.labels[x.state]||x.state))+'</span></div>'+
 row(link(x.links?.film,'下载成片')+link(x.links?.base,'原声净剪')+link(x.links?.srt,'字幕')+link(x.links?.edl,'剪点表')+link(x.links?.scan,'技术检测')+link(x.links?.data,'交付记录'))+
 '<b>'+e(overview.join('　·　'))+'</b>'+small(settings.join(' · '))+
 (qc?small(qc):'')+(checks.length?small(checks.join('　·　')):'')+
 (k.parent?button('parent','查看上一版 →','link orange'):'')+log(x)+'</div>'
}
function childSettings(box,x,{open,notify},retry=false){
 const o=clean(x.koubo?.options||{});
 if(!retry)o.fresh=false;
 return settings(box,o,{source:()=>x.id,editing:true,retry,parentOptions:retry?null:x.koubo?.options,save:()=>{},notify:notify||(()=>{}),
  open:id=>open('job:'+id),
  submit:(parent,options)=>api('ko-start',{parent,options,name:titleOf(x)})})
}
function waiting(box,x,{cancel,open}){
 const k=x.koubo||{};
 if(!box.querySelector('.ko-progress')){
  box.innerHTML='<section class="panel down ko-progress"><div class="between"><h2></h2>'+button('cancel','停止任务')+'</div><div id="ko-msg" role="status"></div><div id="ko-video-read" class="llvr-slot"></div><div id="ko-retry" class="line" hidden></div><div id="ko-log"></div><div id="ko-files" class="ko-duo"></div><div id="ko-summary" class="down tight"></div></section>';
  action(box,'cancel',cancel)
 }
 box.querySelector('.ko-progress h2').textContent=x.name||'口播剪辑';
 box.querySelector('[data-ko="cancel"]').hidden=!['running','queued'].includes(x.state);
 box.querySelector('#ko-msg').textContent=[LL.labels[x.state]||x.state,x.message,x.written?'净剪已写入 '+x.written+' MB':x.packMB?'已合成 '+x.packMB+' MB':''].filter(Boolean).join(' · ');
 LLVideoRead.display(box.querySelector('#ko-video-read'),x.videoRead);
 const retry=box.querySelector('#ko-retry');
 retry.hidden=['running','queued','done'].includes(x.state)||!(x.links?.raw||x.canRetry||k.canRetry);
 if(!retry.hidden&&!retry.firstElementChild){
  retry.innerHTML=button('retry','用原片重试 →','btt prime')+small('可先修改设置，无需重新导入。');
  action(retry,'retry',()=>{
   box.querySelectorAll('video').forEach(v=>v.pause());
   const body=add(retry,'div','down');body.style.width='100%';
   const back=add(retry,'button','link','返回制作记录');
   const start=retry.querySelector('[data-ko="retry"]');
   start.hidden=true;
   back.onclick=()=>{body.remove();back.remove();start.hidden=false;start.focus()};
   childSettings(body,x,{open},true);
   body.querySelector('textarea')?.focus()
  })
 }
 const info=box.querySelector('#ko-log'),wasOpen=info.querySelector('details')?.open;
 info.innerHTML=log(x);
 if(wasOpen)info.querySelector('details').open=true;
 const files=box.querySelector('#ko-files');
 for(const key of ['raw','base']){
  if(!x.links?.[key]||files.querySelector('.ko-pending-'+key))continue;
  const el=add(files,'div','down tight ko-pending-'+key);
  add(el,'b','',key==='raw'?(x.source?.normalized?'原片 · 工作副本':'原片'):'已完成的原声净剪');
  const video=add(el,'video','ko-review');
  video.controls=true;video.preload='metadata';video.playsInline=true;video.src=x.links[key];
  video.onplay=()=>files.querySelectorAll('video').forEach(v=>{if(v!==video)v.pause()})
 }
 const target=box.querySelector('#ko-summary');
 target.replaceChildren();
 const infoText=[k.sentences?.length?'已识别 '+k.sentences.length+' 句':'',k.cuts?.length?'已选 '+k.cuts.length+' 段':'',k.protected?.length?'保护 '+k.protected.length+' 处':''].filter(Boolean).join(' · ');
 if(infoText)add(target,'b','',infoText);
 if(k.mode)add(target,'small','',k.mode);
 for(const warning of k.warnings||[])add(target,'small','ko-error',warning);
 if(!['running','queued'].includes(x.state)){
  const back=add(target,'button','btt','回到口播剪辑');back.onclick=()=>open('scene:0')
 }
}
// 校对字幕与 ASR 可能分句不同。只挂到原片中重叠最长的一句，不把字幕和原话列成两行搜索结果。
const searchText=s=>String(s||'').normalize('NFKC').replace(/[\s\p{P}]+/gu,'').toLowerCase();
function indexedSpeech(k){
 const rows=(k.sentences||[]).map(s=>({...s,aliases:[]})).sort((a,b)=>a.start-b.start);
 const captions=(k.captionIndex||[]).filter(c=>c.end>c.start&&c.text).slice().sort((a,b)=>a.start-b.start);
 const extra=[];
 let first=0;
 for(const c of captions){
  while(first<rows.length&&rows[first].end<=c.start)first++;
  let best,overlap=0;
  for(let i=first;i<rows.length&&rows[i].start<c.end;i++){
   const s=rows[i],seconds=Math.min(s.end,c.end)-Math.max(s.start,c.start);
   if(seconds>overlap){best=s;overlap=seconds}
  }
  if(!best){
   const prior=extra.at(-1);
   if(!prior||prior.start!==c.start||prior.end!==c.end||prior.text!==c.text)
    extra.push({...c,aliases:[],captionOnly:true});
  }else if(!best.aliases.includes(c.text))best.aliases.push(c.text)
 }
 return rows.concat(extra).sort((a,b)=>a.start-b.start)
}
function attach(box,x,ctx){
 const k=x.koubo||{},cuts=mappings(k.cuts);
 const side=box.querySelector('.ko-sidebar');
 const clip=box.querySelector('.ko-clip');
 const tabs=add(side,'div','line ko-tabs');
 side.prepend(tabs);
 const evidence=add(side,'div','down ko-evidence'),edit=add(side,'div','down');
 const panels=[evidence,edit,clip],names=['剪辑依据','改整版','改这一段'];
 const triggers=names.map((name,i)=>{
  const el=add(tabs,'button','seg',name);el.type='button';el.onclick=()=>tab(i);return el
 });
 function tab(i){
  panels.forEach((el,j)=>{
   el.hidden=i!==j;triggers[j].classList.toggle('on',i===j);triggers[j].setAttribute('aria-pressed',String(i===j))
  })
 }
 tab(0);
 action(box,'parent',()=>ctx.open('job:'+k.parent));
 function seek(a,z){ctx.jump(+a,Math.min(+z,+a+59.99))}
 const settingsUI=childSettings(edit,x,ctx);
 const warnings=[...new Set([...(k.warnings||[]),...(x.qc?.warnings||[])])];
 if(k.semanticSummary)add(evidence,'p','',k.semanticSummary);
 if(warnings.length){
  const notes=add(evidence,'details','ko-warnings');
  notes.open=warnings.length<4;
  add(notes,'summary','','需复核 · '+warnings.length+' 项');
  for(const s of warnings)add(notes,'small','',s);
  if(k.captionNotes?.length){
   const tags=add(notes,'div','down tight ko-rows');
   for(const item of k.captionNotes){
    const b=add(tags,'button','link','▶ '+rawClock(item.time)+'　'+item.msg);
    b.type='button';b.onclick=()=>{ctx.pause();seek(Math.max(0,item.time-.5),Math.min(item.time+2.2,x.seconds))}
   }
  }
 }
 if(x.links?.raw){
  const b=add(evidence,'button','link orange','播放完整原片');
  b.onclick=()=>{
   ctx.pause();
   const {body}=layer(box,x.source?.normalized?'口播原片 · 工作副本':'口播原片');
   const v=add(body,'video','ko-review');v.controls=true;v.playsInline=true;v.src=x.links.raw;v.play().catch(()=>{})
  }
 }
 function lock(entry){
  const field=edit.querySelector('#ko-protect');
  const time=span(entry.start,entry.end);
  const next=[field.value.trim(),time].filter(Boolean).join('\n');
  if(!field.value.includes(time)){
   if(next.length>500)return ctx.notify('必留原话已满 500 字，请先在「改整版」整理。');
   field.value=next;field.oninput()
  }
  tab(1);edit.querySelector('#ko-extra').open=true;
  ctx.notify('已将原片 '+time+' 加入必留时段。确认重新生成后生效。');
  field.focus()
 }
 const controls=add(evidence,'div','line');
 const contents=add(evidence,'div','down tight');
 const sections=[['按原话查',indexedSpeech(k)],['删改理由',k.decisions||[]],['保护段',k.protected||[]],['包装建议',k.recommendations||[]]];
 const selectors=sections.map(([name,items],i)=>{
  const el=add(controls,'button','link',name+' '+items.length);
  el.type='button';el.onclick=()=>section(i);return el
 });
 function section(n){
  selectors.forEach((b,i)=>{b.classList.toggle('ko-active',n===i);b.setAttribute('aria-pressed',String(i===n))});
  const items=sections[n][1];
  contents.replaceChildren();
  const search=n===0?add(contents,'input'):null;
  if(search){search.type='search';search.placeholder='搜索原话或校对字幕';search.setAttribute('aria-label','搜索原话或校对字幕')}
  const scroller=add(contents,'div','ko-rows'),indexed=[];
  if(!items.length){
   add(scroller,'small','',['没有已识别的对白。','没有额外删改记录。','未定位到明确的保护区间。','当前没有包装建议。'][n])
  }
  for(const entry of items){
   const block=add(scroller,'div','ko-item');
   const inCut=n===3?[{a:+entry.at,z:+entry.at+4}]:intersections(cuts,entry);
   const summary=[entry.text,entry.reason].filter(Boolean).join(' · ');
   const timing=n===3?'净剪 '+rawClock(entry.at):'原片 '+span(entry.start,entry.end);
   add(block,'small','ko-time',timing);
   const copy=add(block,'p','',summary||entry.action||'');
   if(search){
    const aliases=entry.aliases.join('');
    indexed.push({block,text:searchText(entry.text),key:searchText(aliases),aliases});
    if(entry.captionOnly)add(block,'small','','按校对字幕定位')
   }
   if(n===0&&entry.uncertain)add(block,'small','ko-uncertain','转录置信度较低，建议复听');
   if(n===1&&entry.action)add(block,'small','',({keep:'保留',remove:'删去',review:'待复听',protect:'保护'})[entry.action]||entry.action);
   const actions=add(block,'div','line');
   if(n!==3&&x.links?.raw){
    const b=add(actions,'button','link','听原片');
    b.onclick=()=>{ctx.pause();sourcePreview(box,x.links.raw,+entry.start,+entry.end,copy.textContent)}
   }
   if(inCut.length){
    for(const {a,z} of inCut){
     const b=add(actions,'button','link orange','▶ '+rawClock(a));
     b.onclick=()=>seek(a,z)
    }
   }else if(cuts.length)add(actions,'small','','未采用');
   if(n===0||n===1&&entry.action==='remove'){
    const keep=add(actions,'button','link',n===0?'这句要留':'补回这段');
    keep.onclick=()=>{ctx.pause();lock(entry)}
   }
   if(n===3){
    const pick=add(actions,'button','link orange','在这里补画面');
    pick.onclick=()=>{
     ctx.pause();tab(1);edit.querySelector('#ko-extra').open=true;
     settingsUI.choose('broll',{at:+entry.at,query:entry.query||entry.text||''})
    }
   }
  }
  if(search)search.oninput=()=>{
   const key=searchText(search.value);
   let found=false;
   scroller.scrollTop=0;
   for(const row of indexed){
    const {block,text,aliases}=row,original=text.includes(key),corrected=!original&&row.key.includes(key);
    block.hidden=!(original||corrected);
    block.querySelector('.ko-alias')?.remove();
    if(corrected){
     const alias=add(block,'small','ko-alias','校对字幕 · '+aliases);
     block.insertBefore(alias,block.querySelector('.line'))
    }
    if(!block.hidden)found=true
   }
   scroller.querySelector('.ko-empty')?.remove();
   if(!found)add(scroller,'small','ko-empty','这次转录里没有匹配内容。')
  };
  add(contents,'small','',n===0?'转录用于定位。点「听原片」核对原话，橙色时间跳到成片。':n===3?'采纳后会带入「改整版」，提交前可换素材。':'原片和成片分别按各自的时码回放。')
 }
 section(0);
 return ()=>tab(2)
}
window.LLVoice={form,applyRef,linkAsset,waiting,summary,attach};
})();

