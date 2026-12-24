(() => {
'use strict';

const examples=[
 '《千里江山图》里，一条蛟龙破水而出。先交代全卷，穿过长桥，再冲出瀑布。水声接到下一个镜头。',
 '我有很多出海、潜水和返程的视频。先从潜入水中的画面开始，最后回到船上，保留现场声。',
 '三个 AI 工具怎么配合？我在镜头前讲各自的工作，希望图标跟着重音出现，不要挡住我的手。',
 '玻璃杯品牌广告。清晨逆光，跟随水流穿过杯壁，以桌上的光斑结束。先试倒水的关键镜头。',
 '给随行杯拍商品演示。拍清杯盖怎么锁紧，再用同一镜头拍倒置的真实效果。',
 '我想讲一次海边徒步，开头录一句自己的感受，中间补海浪和鞋踩过沙滩的画面。'
];
const add=(p,tag,t,cls='')=>{const x=document.createElement(tag);x.textContent=t;x.className=cls;p.append(x);return x};
function chooseRaw(i){const brief=board.open?source.value.trim():'';const f=document.createElement('input');f.type='file';f.multiple=true;f.accept='video/*,.mov,.mp4';f.onchange=()=>{if(f.files.length){board.close();launch(i,null,{commerce:i===3,files:Array.from(f.files),brief})}};f.click()}
function recordRaw(){window.llRecord({kind:'camera',text:source.value||$('#premise').value,onUse:file=>{board.close();launch(2,null,{files:[file],brief:source.value||$('#premise').value})}})}
$('#oldProjects').onclick=()=>$('#openCut').click();
$('#goodsEdit').onclick=()=>chooseRaw(3);
$('#openCut').onclick=()=>{
 if(busy){board.showModal();return}
 pauseMedia();board.classList.remove('wide');board.classList.add('projectsOnly');
 for(const id of ['planfields','planActions','planHint','pairbox','shotPlan'])$('#'+id).hidden=true;
 text('#boardtitle','打开工程');text('#planStatus','');$('#oldWork').hidden=false;
 sheet.drafts();board.showModal();board.scrollTop=0;
};
$('#fine').onclick=()=>launch(0);$('#batch').onclick=()=>chooseRaw(1);
const base='http://127.0.0.1:8867', local=location.origin===base;
let token='', connected=false, busy=false, plan=null, lastInput='', board=$('#board'), source=$('#scriptText'),role=$('#projectKind'),goal=$('#goal');
const text=(q,v)=>$(q).textContent=v;
try{if(!local)token=sessionStorage.getItem('ll.session')||''}catch{}
async function send(name,obj={}){
 const r=await fetch(base+'/api/'+name,{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',headers:{'Content-Type':'application/json','X-LL-Session':token||'open'},body:JSON.stringify(obj)});
 const a=await r.json();if(!r.ok){const e=Error(a.error||'暂时无法连接本机。');e.code=r.status;throw e}return a
}
function enabled(value){
 connected=value;
 $('#pairbox').hidden=value||!!plan||board.classList.contains('projectsOnly');
 $('#direct').disabled=busy||!value;
 document.body.dataset.engine=connected?'on':'off';
 text('#machine span',connected?'本机制作台':'本机连接与任务');
 const status=$('#matchLocal');
 if(status)status.textContent=value?'镜寻已连接 · 本机按句查找':'未连接镜寻，先列补录单';
 if(!value)$('#queue').hidden=true
}
async function connect(){
 try{
  if(local)token=(await send('session')).token;
  if(!token){enabled(false);return}
  const data=await send('info');enabled(true);sheet.onConnected?.();
  data.jobs=data.jobs.filter(x=>x.kind==='upload'&&['running','held','queued','failed'].includes(x.state));
  const list=$('#recent');list.replaceChildren();$('#queue').hidden=!data.jobs.some(x=>x.state!=='cancelled');
  for(const j of data.jobs.filter(x=>x.state!=='cancelled').slice(0,3)){
   const link=add(list,'a','','jobline');link.href='produce.html#'+j.id;
   const cover=add(link,'span','','fileLogo');cover.innerHTML=ico('film');
   const d=add(link,'span','','jobname');add(d,'strong',j.name);add(d,'small',j.created.slice(5,16).replace('T',' ')+'　'+j.message);
   add(link,'span',({held:'继续复核',running:'查看进度',done:'查看成片',queued:'查看排队',cancelled:'接续制作'})[j.state]||'查看任务','jobAction')
  }
 }catch{enabled(false)}
}
const pairKinds=['editor','footage','creator','brand','commerce','director'];
const pairTitles=['镜头精剪','外拍剪辑','口播剪辑','广告大片','电商视频','文案成片'];
const macPair=wireMacPair($('#fetchCode'),$('#planJoin'),()=>pairKinds[+role.value],()=>board.open&&!$('#pairbox').hidden&&!connected);
board.addEventListener('close',macPair.cleanup);
const connectedOnce=connect();
let homeUpdate;
const pollHome=async()=>{
 clearTimeout(homeUpdate);
 if(!document.hidden&&!$('#queue').hidden&&!document.querySelector('dialog[open]'))await connect();
 homeUpdate=setTimeout(pollHome,8000)
};
connectedOnce.then(()=>{homeUpdate=setTimeout(pollHome,8000)});

window.llModelCall=async payload=>{
 await connectedOnce;
 if(!connected)throw Error('本机 Codex 未连接，请检查本机制作台。');
 try{return await send('plan',payload)}
 catch(e){if(e.code!==403||!local)throw e;await connect();return send('plan',payload)}
};
window.llTripIndex=async(name,obj)=>{
 await connectedOnce;
 if(!connected||!['jx-search','jx-history','jx-status','jx-rhythm'].includes(name))throw Error('镜寻未连接');
 return send(name,obj)
};
window.addEventListener('pageshow',e=>{if(e.persisted)connect()});
function count(){text('#wordcount',source.value.length+' / 1800')}
function showFields(){board.classList.remove('projectsOnly');text('#boardtitle','AI 导演 · 分镜策划');board.classList.remove("wide");$("#oldWork").hidden=false;guide();
 text('#rewrite','回到文稿');plan=null;$('#planfields').hidden=false;$('#shotPlan').hidden=true;$('#planActions').hidden=false;$('#planHint').hidden=false;enabled(connected);
 text('#planStatus','');count()
}
function openPlan(kind){
 const t=$('#premise').value.trim();
 if(!busy && (kind!=null||t!==lastInput||!plan)){
   if(t!==lastInput||+role.value!==kind){source.value=+role.value===kind?t:'';lastInput=t}
   role.value=String(kind??5);const m=t.match(/(\d+)\s*(秒|分钟)/);if(m){const n=Number(m[1])*(m[2]==='分钟'?60:1);if(Array.from(goal.options).some(o=>+o.value===n))goal.value=String(n)}
   showFields()
 }
 count();pauseMedia();board.showModal();if(!source.value&&role.value!=='2')source.focus()
}
source.oninput=count;
$('#exampleBrief').onclick=()=>{source.value=examples[+role.value];count();source.focus()};
$('#planJoin').onsubmit=async e=>{
 e.preventDefault();
 const submit=$('#planJoin button'),code=$('#planJoin input');
 if(submit.disabled)return;
 submit.disabled=true;submit.textContent='连接中';text('#pairMessage','');
 try{
  if(!local){
   const pin=code.value.trim().toUpperCase();
   if(!/^[0-9A-F]{10}$/.test(pin))throw Object.assign(Error('请粘贴取码页上的 10 位配对码。'),{code:400});
   token=(await send('pair',{code:pin})).token;code.value='';
   try{sessionStorage.setItem('ll.session',token)}catch{}
  }
  await connect();
  macPair.complete(connected);
  if(!connected){text('#pairMessage','连接中断。请确认本机服务已启动后重试。');return}
  text('#planStatus','已连接本机，可以继续'+pairTitles[+role.value]+'。');
  if(pendingCuts){const k=pendingCuts;pendingCuts=null;sheet.fromCuts(k)}
  else if(board.open)source.focus({preventScroll:true})
 }catch(e){
  macPair.complete(false);
  text('#pairMessage',e.code===403?'码已过期、已使用或不匹配。请在取码页点「重新生成」。':e.code?e.message:'请先启动「启动刘量剪辑室.command」，并允许浏览器访问本地网络。')
 }finally{submit.disabled=false;submit.textContent='配对'}
};
const sheet=window.createSheet({send,base,board,role,source,goal,add,showFields,setPlan:a=>{plan=a},connected:()=>connected});
function display(a){sheet.generated(a)}
function guide(){
 const i=+role.value,info=$('#routeHelp');info.replaceChildren();const [name,hint,link]=[
 ['手上有原片','按镜头确定入点、出点、转场和声音。也可以直接用现有影片精剪。','选择视频'],
 ['从一批外拍里找好镜头','先按画面或文件夹找原片，再听对白和现场声，挑出精彩片段。','去镜寻选镜'],
 ['先准备一条口播原片','有稿子还没拍？打开提词器，录完再听原声、剪停顿、补画面。已经拍好了就直接导入。','导入已录口播'],
 ['先确定最重要的一镜','写下品牌、要传达的感受、视觉参考和必须出现的产品。先做一镜样片，再展开实拍、动画和特效。',''],
 ['用实拍证明卖点','每个卖点至少准备一个能看清操作和结果的镜头。价格、承诺和对比要有依据。','已有商品实拍，直接剪'],
 ['给每句话找画面','直接按句找素材与补录，或交给 AI 重排画面和对白。出镜与真实操作仍由你确认。','']
 ][i];
 macPair.cleanup();macPair.prepare();
 text('#boardtitle',i===4?'电商视频 · 商品拍摄清单':i===3?'广告大片 · 样镜策划':i===2?'口播剪辑 · 录制与补镜':i===5?'文案配片 · 稿件和素材':'分镜策划');
 text('#pairHeading',pairTitles[i]+' · 连接本机');
 text('#pairMessage','');$('#planJoin input').value='';
 $('#openLocalPlan').href=base+'/#'+(i===0?'editor-plan':i===1?'footage-plan':pairKinds[i]);
 text('#openLocalPlan','本机新建'+pairTitles[i]+'，无需配对');
 $('#demoPlan').hidden=i===5||i===3;
 $('#exampleBrief').hidden=i===3;
 $('#planfields .pickline label').hidden=i===3||i===5;
 source.placeholder=i===4?'填写商品、想展示的卖点和已有的实拍素材':'写下你的想法，或粘贴一段文稿';
 add(info,'b',name);add(info,'p',hint);const row=add(info,'div','','sheetBtns');
 if(i===2)add(row,'button','打开提词器录口播','btn compact orange').onclick=recordRaw;
 if(link)add(row,'button',link,'link').onclick=()=>i===1?location.href='produce.html#jingxun':chooseRaw(i===4?3:i);
 $('#direct').textContent=i===2?'先拆提词稿与补镜':i===4?'生成实拍清单':i===3?'让 AI 导演设计分镜':i===5?'用 AI 改编文案':'生成可编辑分镜';
 $('#manual').textContent=['自己写分镜','自己写分镜','手写提词与补镜','规划一镜样片','规划商品实拍','按原稿查素材与补录'][i];
 sheet.drafts()
}
role.onchange=guide;
const samplePlan={"title": "清晨第一杯", "hook": "晨光穿过玻璃门，一只手把木牌翻到「营业中」，木牌轻轻磕在玻璃上。", "shots": [{"seconds": 3, "visual": "近景，沿玻璃门缓慢推近。店主翻转木牌，晨光扫过「营业中」三个字，木牌回摆时切到吧台。", "voice": "保留木牌轻碰玻璃的脆响，磨豆声提前半拍进入。"}, {"seconds": 2, "visual": "俯拍特写，咖啡粉从磨豆杯落进滤纸。店主轻晃滤杯铺平粉面，趁手腕抬起切到细口壶。", "voice": "磨豆声收住，留一声轻磕滤杯的声音，接壶里晃动的水声。"}, {"seconds": 4, "visual": "侧逆光大特写，镜头跟着壶嘴略微下移。细水柱从粉床中央向外绕圈，咖啡粉鼓起，切在第一滴咖啡落下时。", "voice": "让连续的注水声占满前景，滴落声渐渐清晰。全片不铺音乐。"}, {"seconds": 3, "visual": "平视近景，顺着水滴下移到玻璃分享壶，借壶身抬起切到咖啡注入白瓷杯。杯子沿木台向画面右侧滑出。", "voice": "注水声跨过剪口，转为咖啡倒进瓷杯的低响，接杯底擦过木台的声音。"}, {"seconds": 3, "visual": "中近景，镜头向右跟杯，晨光里第一位客人伸手接住杯子。店主松手，焦点移到客人身后仍在轻摆的门口风铃，停住收尾。", "voice": "客人接稳杯子时收掉吧台声，最后只留门口风铃的余响。"}], "review": "检查递杯剪口两侧的杯柄朝向和滑动方向，客人握稳后店主再松手，让风铃独响落在交接完成的瞬间。", "brief": "做一条清晨开店的手冲咖啡短片。从翻门牌拍到把杯子递给第一个客人，保留水声，结尾只听风铃，不要旁白。"};
$('#demoPlan').onclick=()=>{role.value='0';goal.value='15';sheet.show(structuredClone(samplePlan),true)};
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
$('#manual').onclick=sheet.manual;
sheet.drafts();
function bringUp(key){home.set(key,true);$('#startRoom').scrollIntoView({block:'start'})}
function project(i,brief,duration,manual=false){
 if(busy)return;
 $('#premise').value=source.value=lastInput=brief;
 role.value=String(i);goal.value=String(duration||30);
 showFields();pauseMedia();board.showModal();board.scrollTop=0;
 if(manual)sheet.manual()
}
async function sampleAd(stillHere){
 const response=await fetch('media/xichun.mp4');
 if(!response.ok)throw Error();
 const file=new File([await response.blob()],'xichun.mp4',{type:'video/mp4'});
 if(!stillHere()||busy)return;
 const shots=structuredClone(window.xichunShots);
 for(const s of shots)s.layers=[{kind:'broll',_file:file,name:file.name,at:0,in:s.at,duration:s.seconds,length:24,mute:false,volume:1}];
 const brief='喜纯玉灵膏 · 让观众记住龙眼肉、西洋参和喜纯红罐。金红色逆光，开盖声和注水声接在动作上。';
 project(3,brief,24);
 sheet.show({title:'喜纯玉灵膏 · 一盏喜悦',shots,brief,hook:shots[0].visual,review:'原片分章示例，使用喜纯 24 秒展示片，含三维与 AI 冲饮示意。核对罐身字标、光线、动作和水声。'},true);
 text('#planStatus','喜纯原片按 10 镜拆开，可逐镜试听。含三维及 AI 示意画面，示例修改请另存副本。')
}
function newRecording(){
 pauseMedia();
 window.llRecord({kind:'camera',text:'',onUse:file=>home.take('voice',[file])})
}
function design(i,brief,duration,result){
 if(busy||board.open)return;
 project(i,brief,duration,false);
 if(result)sheet.generated({...result,aiDesk:true,version:1,brief});
 else sheet.manual(false,true);
}
const home=window.mountScenes({project,sampleAd,record:newRecording,busy:()=>busy,design});
enabled(connected);
function openSkills(){
 popup('<article class="editSkills"><h3>AI 怎样分工</h3><p>说出目标，工作室会把对应的剪辑指令和你的要求一起交给 AI。可以直接在要求里补充例外。</p></article>');
 const wrap=$('.editSkills');
 for(const item of Object.values(window.llPlaybooks)){
  const row=add(wrap,'section','');add(row,'strong',item.name);add(row,'small',item.skill);
  add(row,'p',item.rule)
 }
 add(wrap,'small','初选可依据检测摘要。本机导出时可选择用 Video Read 检查声音和画面。带标记的文案优先按原稿在本机处理。')
}
$('#skillsBtn').onclick=openSkills;
window.addEventListener('hashchange',()=>{if(location.hash==='#skills'&&!pop.open)openSkills()});
pop.addEventListener('close',()=>{if(location.hash==='#skills')history.replaceState(null,'',location.pathname)});
let pendingCuts=null;const deeplink=location.hash.slice(1);
if(deeplink.startsWith('cut-')||deeplink==='picks'){connectedOnce.then(()=>{if(!connected)pendingCuts=deeplink;sheet.fromCuts(deeplink)})}
else if(deeplink==='skills')openSkills();
else if(deeplink==='commerce')openPlan(4);
else if(deeplink==='product-edit')launch(3,null,{commerce:true});
else if(deeplink==='editor-plan')openPlan(0);
else if(deeplink==='footage-plan')openPlan(1);
else if(deeplink==='record')newRecording();
else if(deeplink==='editor')launch(0);
else if(deeplink==='compare')window.openCompare();
else if(deeplink==='continue'&&!$('#recentDraft').hidden)$('#recentDraft').click();
else if(deeplink==='storyboard'||deeplink==='continue')openPlan(5);
})();
