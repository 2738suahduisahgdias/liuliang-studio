(() => {
'use strict';
const typed=['editor','footage','creator','brand'];
const entries=[
 ['剪辑师','cut','逐镜头调剪点，带时间码交接。','导入视频'],
 ['积压的外拍素材','camera','批量导入，按时长先剪一版。','批量导入'],
 ['自媒体创作者','voice','保留原声，跟着语气加重点字。','导入口播'],
 ['品牌内容团队','box','统一品牌色、卖点和片尾。','导入产品素材']
];
const examples=[
 '《千里江山图》里，一条蛟龙破水而出。先交代全卷，穿过长桥，再冲出瀑布。水声接到下一个镜头。',
 '我有很多出海、潜水和返程的视频。先从潜入水中的画面开始，最后回到船上，保留现场声。',
 '三个 AI 工具怎么配合？我在镜头前讲各自的工作，希望图标跟着重音出现，不要挡住我的手。',
 '给一款玻璃杯做产品短片。拍清杯壁的光、倒水的动作和桌上倒影。结尾邀请大家到店体验。'
];
const add=(p,tag,t,cls='')=>{const x=document.createElement(tag);x.textContent=t;x.className=cls;p.append(x);return x};
const home=$('#roles');
for(const [i,[who,icon,copy,action]] of entries.entries()){
 const [,task,img]=scenarios[i];
 const tile=document.createElement('article');tile.className='portal';
 tile.innerHTML=`<button type="button" class="enter" aria-label="进入${task}"><span class="roleGlyph">${ico(icon)}</span><span class="persona">${ico(icon)}${who}</span><strong>${task}</strong></button>
 <div class="underRole"><p>${copy}</p><div class="roleActionsHome"><button type="button" class="pickSource">${ico('plus')}${action}</button></div></div>`;
 const input=document.createElement('input');input.type='file';input.hidden=true;input.multiple=true;input.accept='video/*,.mov,.m4v';
 tile.append(input);home.append(tile);
 tile.querySelector('.enter').onclick=()=>launch(i);
 tile.querySelector('.pickSource').onclick=()=>input.click();
 function openFootage(files){const a=Array.from(files).filter(x=>x.type.startsWith('video/')||/\.(mp4|m4v|webm|mov|ogg|mkv)$/i.test(x.name));if(a.length)launch(i,null,{files:a,target:i===1?30:undefined});else{const p=tile.querySelector('p');p.textContent='请选用浏览器可播放的视频。';setTimeout(()=>p.textContent=copy,3600)}}
 input.onchange=()=>{if(input.files.length)openFootage(input.files);input.value=''};
 tile.ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();tile.classList.add('over')}};
 tile.ondragleave=e=>{if(!tile.contains(e.relatedTarget))tile.classList.remove('over')};
 tile.ondrop=e=>{e.preventDefault();tile.classList.remove('over');openFootage(e.dataTransfer.files)};
}

const base=location.origin, local=true;
let token='', connected=false, busy=false, plan=null, lastInput='', board=$('#board'), source=$('#scriptText'),role=$('#projectKind'),goal=$('#goal');
const text=(q,v)=>$(q).textContent=v;
async function send(name,obj={}){
 const r=await fetch(base+'/api/'+name,{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',headers:{'Content-Type':'application/json','X-LL-Session':token||'open'},body:JSON.stringify(obj)});
 const a=await r.json();if(!r.ok){const e=Error(a.error||'暂时无法连接本机。');e.code=r.status;throw e}return a
}
function enabled(value){
 connected=value;
 $('#pairbox').hidden=value||!!plan;
 $('#direct').disabled=busy||!value;
 text('#machine span',connected?'本机制作台':'连接本机');
 if(!value)$('#queue').hidden=true
}
async function connect(){
 try{
  if(local)token=(await send('session')).token;
  if(!token){enabled(false);return}
  const data=await send('info');enabled(true);
  const list=$('#recent');list.replaceChildren();$('#queue').hidden=!data.jobs.some(x=>x.state!=='cancelled');
  for(const j of data.jobs.filter(x=>x.state!=='cancelled').slice(0,3)){
   const link=add(list,'a','','jobline');link.href='produce.html#'+j.id;
   const cover=add(link,'span','','fileLogo');cover.innerHTML=ico('film');
   const d=add(link,'span','','jobname');add(d,'strong',j.name);add(d,'small',j.created.slice(5,16).replace('T',' ')+'　'+j.message);
   add(link,'span',({held:'继续复核',running:'查看进度',done:'查看成片',queued:'查看排队',cancelled:'接续制作'})[j.state]||'查看任务','jobAction')
  }
 }catch{enabled(false)}
}
connect();
window.addEventListener('pageshow',e=>{if(e.persisted)connect()});
function count(){text('#wordcount',source.value.length+' / 1800')}
function showFields(){
 text('#rewrite','修改要求');plan=null;$('#planfields').hidden=false;$('#shotPlan').hidden=true;$('#planActions').hidden=false;$('#planHint').hidden=false;enabled(connected);
 text('#planStatus','');count()
}
function openPlan(){
 const t=$('#premise').value.trim();
 if(!busy&&t!==lastInput){
  lastInput=t;source.value=t;
  role.value=/产品|品牌|卖点|商品/.test(t)?'3':/口播|讲解|访谈|自媒体/.test(t)?'2':/旅行|库存|积压|没空剪|旅途|外拍|素材|vlog/i.test(t)?'1':'0';
  const m=t.match(/(\d+)\s*(秒|分钟)/);if(m){const n=Number(m[1])*(m[2]==='分钟'?60:1);if(Array.from(goal.options).some(o=>+o.value===n))goal.value=String(n)}
  showFields()
 }
 count();pauseMedia();board.showModal();if(!source.value)source.focus()
}
$('#pitch').onsubmit=e=>{e.preventDefault();openPlan()};
$('#premise').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();openPlan()}};
source.oninput=count;
$('#exampleBrief').onclick=()=>{source.value=examples[+role.value];count();source.focus()};
$('#planJoin').onsubmit=async e=>{
 e.preventDefault();
 try{if(local){await connect();if(!connected)throw Error('请重新打开本机服务。')}
  text('#planStatus',connected?'已连接，可以提交分镜要求。':'连接中断，请重试。')
 }catch(e){text('#planStatus',e.code?e.message:'请在同一台 Mac 启动本机服务，并允许浏览器访问本地网络。')}
};
const time=t=>two(Math.floor(t/60))+':'+two(t%60);
function display(a){
 plan=a;$('#planfields').hidden=true;$('#planActions').hidden=true;$('#planHint').hidden=true;$('#pairbox').hidden=true;
 $('#shotPlan').hidden=false;text('#shotTitle',a.title);text('#shotHook',a.hook);
 text('#planStatus','建议分镜 · '+a.shots.length+' 个镜头 · '+goal.value+' 秒 · '+(Number.isInteger(a.tokens)?a.tokens.toLocaleString()+' tokens':'用量未核实'));
 const shots=$('#shotList');shots.replaceChildren();
 let s=0;
 for(const shot of a.shots){
  const row=add(shots,'div','','shot');
  add(row,'code',time(s)+' – '+time(s+shot.seconds));s+=shot.seconds;
  const copy=add(row,'div','');add(copy,'p',shot.visual);add(copy,'p',shot.voice,'sound')
 }
 text('#reviewNote','复核重点　'+a.review);board.scrollTop=0
}
const samplePlan={"title": "清晨第一杯", "hook": "晨光穿过玻璃门，一只手把木牌翻到「营业中」，木牌轻轻磕在玻璃上。", "shots": [{"seconds": 3, "visual": "近景，沿玻璃门缓慢推近。店主翻转木牌，晨光扫过「营业中」三个字，木牌回摆时切到吧台。", "voice": "保留木牌轻碰玻璃的脆响，磨豆声提前半拍进入。"}, {"seconds": 2, "visual": "俯拍特写，咖啡粉从磨豆杯落进滤纸。店主轻晃滤杯铺平粉面，趁手腕抬起切到细口壶。", "voice": "磨豆声收住，留一声轻磕滤杯的声音，接壶里晃动的水声。"}, {"seconds": 4, "visual": "侧逆光大特写，镜头跟着壶嘴略微下移。细水柱从粉床中央向外绕圈，咖啡粉鼓起，切在第一滴咖啡落下时。", "voice": "让连续的注水声占满前景，滴落声渐渐清晰。全片不铺音乐。"}, {"seconds": 3, "visual": "平视近景，顺着水滴下移到玻璃分享壶，借壶身抬起切到咖啡注入白瓷杯。杯子沿木台向画面右侧滑出。", "voice": "注水声跨过剪口，转为咖啡倒进瓷杯的低响，接杯底擦过木台的声音。"}, {"seconds": 3, "visual": "中近景，镜头向右跟杯，晨光里第一位客人伸手接住杯子。店主松手，焦点移到客人身后仍在轻摆的门口风铃，停住收尾。", "voice": "客人接稳杯子时收掉吧台声，最后只留门口风铃的余响。"}], "review": "检查递杯剪口两侧的杯柄朝向和滑动方向，客人握稳后店主再松手，让风铃独响落在交接完成的瞬间。", "brief": "做一条清晨开店的手冲咖啡短片。从翻门牌拍到把杯子递给第一个客人，保留水声，结尾只听风铃，不要旁白。"};
$('#demoPlan').onclick=()=>{
 const prior=[source.value,role.value,goal.value];
 source.value=samplePlan.brief;role.value='0';goal.value='15';display(samplePlan);
 text('#planStatus','已生成的分镜示例 · 5 个镜头 · 15 秒 · 本次未调用模型');
 $('#rewrite').textContent='返回我的文稿';
 samplePlan.prior=prior;
};
$('#rewrite').onclick=()=>{
 if(plan===samplePlan&&samplePlan.prior)[source.value,role.value,goal.value]=samplePlan.prior;
 text('#rewrite','修改要求');showFields();source.focus()
};
$('#direct').onclick=async()=>{
 if(busy||!connected)return;
 const brief=source.value.trim();if(!brief){text('#planStatus','写几句想法，或先填入示例。');source.focus();return}
 busy=true;lastInput=brief;$('#premise').value=brief;
 const block=b=>$$('#planfields :is(input,button,select,textarea),#planActions button').forEach(x=>x.disabled=b);
 block(true);text('#planStatus','AI 导演正在安排画面、原声和切点…');
 try{const a=await send('plan',{role:+role.value,seconds:+goal.value,brief,confirm:true});
  if(!a.ok)text('#planStatus',a.reason+(Number.isInteger(a.tokens)?' · '+a.tokens+' tokens':''));else display(a)
 }catch(e){if(e.code===403)enabled(false);text('#planStatus',e.code?e.message:'请确认本机制作台正在运行。文稿已保留。')}
 finally{busy=false;block(false);enabled(connected)}
};
function lines(){
 let s=0;
 return [plan.title,plan.hook,...plan.shots.map(c=>{let str=time(s)+' – '+time(s+c.seconds)+'　'+c.visual+'\n声音　'+c.voice;s+=c.seconds;return str}),'复核重点　'+plan.review].join('\n\n')
}
$('#saveBoard').onclick=()=>{
 const bytes=new Blob([lines()],{type:'text/plain;charset=UTF-8'}),a=document.createElement('a');
 a.href=URL.createObjectURL(bytes);a.download='刘量 · AI 视频剪辑工作台-分镜表.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
};
function edit(withPlan){
 const i=+role.value,brief=source.value.trim(),opts={brief:withPlan?brief+'\n\n'+lines():brief};
 if(withPlan){opts.shots=plan.shots;if(i!==3)opts.title=plan.title}
 board.close();launch(i,null,opts)
}
$('#manual').onclick=()=>edit(false);$('#useBoard').onclick=()=>edit(true);
const deeplink=location.hash.slice(1);
if(typed.includes(deeplink))launch(typed.indexOf(deeplink));
else if(deeplink==='review')window.openCompare();
else if(deeplink==='director')openPlan();
})();
