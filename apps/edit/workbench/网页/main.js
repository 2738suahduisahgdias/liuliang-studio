'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const glyphs={page:'M15 3H5v18h14V7l-4-4v5h4M9 12h6M9 16h4',folder:'M3 19a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v2M2 18l2.8-7h17.5l-2.7 8H3z',chevron:'M9 5l7 7-7 7',play:'M7 4 20 12 7 20z',plus:'M12 4v16M4 12h16',cut:'M8 8 21 21M3 4a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 19a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8 17 21 3',menu:'M3 6h18M3 12h18M3 18h18',film:'M2 4h20v16H2zM7 4v16M17 4v16M2 9h5M2 15h5M17 9h5M17 15h5',close:'M5 5l14 14M5 19 19 5',compare:'M2 5h8v14H2zM14 5h8v14h-8z',heart:'M20 5C18 3 14 3 12 6 10 3 6 3 4 5-1 10 5 15 12 21 19 15 25 10 20 5Z',go:'M5 19 19 5M5 5h14v14',pause:'M8 5v14M16 5v14',up:'M5 15 12 8 19 15',down:'M5 9 12 16 19 9',save:'M12 2v13M6 10l6 6 6-6M3 15v6h18v-6'};
Object.assign(glyphs,{monitor:"M2 4h20v13H2zM8 21h8M12 17v4",spark:"M11 3 8.7 9.2 2 12l6.7 2.5L11 21l2.5-6.5L20 12l-6.5-2.8ZM19 2v5M16.5 4.5h5",camera:"M3 6h12v12H3zM15 10l6-4v12l-6-4",voice:"M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6",box:"M3 7 12 2 21 7v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10",upload:"M12 16V3M7 8l5-5 5 5M3 15v5h18v-5"});
const ico=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${k==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="icon ${k}"><path d="${glyphs[k]}"/></svg>`;
$$('[data-icon]').forEach(x=>x.innerHTML=ico(x.dataset.icon));
const pop=$('#popup'),desk=$('#desk');
$$('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
pop.onclose=()=>{$('#content').replaceChildren();mark(0)};
pop.onclick=e=>{if(e.target===pop)pop.close()};
function pauseMedia(){cardMotion.stop();$$('main video').forEach(v=>v.pause())}
function popup(body){pauseMedia();$('#content').innerHTML=body;pop.showModal();pop.scrollTop=0}
const scenarios=[
 ['剪辑师','镜头精剪','dragon','用 I 和 O 定剪点，回看前后衔接。选中镜头写下返修要求，随时间码一起交接。','16:9','none',''],
 ['外拍素材','批量快剪','dive','导入一批视频，按顺序抽取每段中间的画面。可更换顺序、调整剪点和时长，再导出短片。','16:9','fx58','海面之下'],
 ['自媒体创作者','口播剪辑','fx09','先听原声，再把重点字放到你强调的那一刻。单条有声原片可送到本机按剪点制作。','9:16','none',''],
 ['品牌内容团队','品牌短片','xichunjar','用产品全景、细节和使用场景组成短片。填入品牌名、卖点和片尾行动语，统一画面配色。','1:1','brand','']
];
function launch(i,fx,options){pauseMedia();if(pop.open)pop.close();openEditor(i,fx,options)}
$$('[data-review]').forEach(b=>b.onclick=()=>{pauseMedia();window.openCompare()});
const stills=['rise','dragon','city','sail','ocean','dive','fx59','particle','carousel','xichunjar'], points=[0,53,132,187,223,259,297,338,396,437,480],shots=['蛟龙破水','青绿长卷','汴京街巷','启航','海底','潜泳','撕纸','粒子','画廊','喜纯玉灵膏'];
const two=n=>String(n).padStart(2,'0');
function mark(f,x){f=Math.min(480,Math.floor(f));$('#marker').style.transform='translateX('+(x??f/480*$('#stills').clientWidth)+'px)';$('.filmmeta small').innerHTML=`00:${two(Math.floor(f/24))}:${two(f%24)} <em>/</em> 00:20:00`}
// Fetch each seekable demo once. Hosts without byte ranges can still jump accurately.
const previews=new Map();
function previewUrl(key){
 if(location.protocol==='file:')return Promise.resolve('media/'+key+'.mp4');
 if(!previews.has(key))previews.set(key,fetch('media/'+key+'.mp4').then(r=>{if(!r.ok)throw Error();return r.blob()}).then(b=>URL.createObjectURL(b)).catch(()=>'media/'+key+'.mp4'));
 return previews.get(key)
}
function watch(v,k,time=0,play=true){
 const task=Symbol();v.task=task;
 const resume=()=>{if(v.task!==task||!v.isConnected)return;
  if(k==='xichun'&&!play&&!time)return;
  v.currentTime=time;if(play&&!(v.closest('main')&&$('dialog[open]')))v.play().catch(()=>{})};
 if(v.dataset.preview===k&&v.readyState){
  if(k==='xichun'&&!play&&!time){v.pause();v.onloadedmetadata=resume;v.load()}else resume();
  return
 }
 v.pause();v.dataset.preview='';v.onloadedmetadata=null;
 previewUrl(k).then(url=>{if(v.task!==task||!v.isConnected)return;v.dataset.preview=k;v.onloadedmetadata=resume;v.src=url});
}
function reel(i=0,f=points[i]){
 popup(`<video controls playsinline muted poster="media/rise.jpg"></video><article><h3>工作室混剪</h3><small>20 秒 · 画面集锦 · 无声</small><p>从青绿山水到水下实拍，再到映序的粒子动效和喜纯玉灵膏的红罐。</p><div class="filters" id="jumps"></div></article>`);
 const v=$('#content video');watch(v,'reel',f/24);
 shots.forEach((s,j)=>{let b=document.createElement('button');b.textContent=s;b.onclick=()=>{watch(v,'reel',points[j]/24)};$('#jumps').append(b)});
 v.ontimeupdate=()=>{mark(24*v.currentTime);$$('#jumps button').forEach((b,j)=>b.classList.toggle('active',24*v.currentTime>=points[j]-.01&&24*v.currentTime<points[j+1]-.01))};
}
$('#stills').innerHTML=stills.map((s,i)=>`<button style="flex:${points[i+1]-points[i]}" aria-label="从${shots[i]}播放"><img src="media/${s}.jpg" alt=""></button>`).join('');
wireStrip();
const fxList=[
 ['particle','青色粒子塑形','三维展示',8,'让粒子先聚成球，再拉成螺旋。科技片开场留出产品轮廓的位置，等形状稳定后再切实物。','E026 · MotionGit'],
 ['fx59','撕纸显色','镜头转场',2.9,'用不规则白边分开黑白和彩色画面，沿动作方向揭开下一景。适合从一段旅行切到另一段。','59 · 旅行特效',1],
 ['fx55','转台推近','三维展示',3.2,'让产品绕底座中心转动。相机推近的同时，把焦点留在产品前表面。用侧逆光勾出边缘。','55 · 产品布光'],
 ['fx60','动态拍立得','镜头转场',3.6,'从照片内部向后拉，露出相纸白边。让画面在相框里继续播放，停稳后再落下一张。','60 · 旅行特效',1],
 ['fx58','放映机漏光','镜头转场',3.5,'把实拍放进带齿孔的暗框。橙红柔光从画外扫过，在亮度最高的一刻切换场景。','58 · 旅行特效',1],
 ['neon','霓虹三行字','图文包装',5,'只留三个最有辨识度的短语。让字的轮廓依次点亮，在鼓点最重的位置把最后一个词填实。','S099 · video-shotcraft'],
 ['fx14','透明图层拆解','三维展示',3.2,'将背景、主体与取景框分离，绕同一轴心侧转。文字留在屏幕平面，标注线跟随对应图层。','14 · 产品拆解'],
 ['fx09','胶片目录','图文包装',1.9,'先看三格大图，再退成四排目录。镜头定住后突出下一章，适合给长视频做导览。','09 · 胶片目录'],
 ['ink','笔墨片名','图文包装',3,'留出一块安静的底色。顺着笔锋显出片名，让最后一笔的余势接到画面里的山势。','E024 · MotionGit'],
 ['carousel','环形卡片画廊','三维展示',6,'把同系列的封面沿弧线排开，每次旋转只让一张卡片来到正面。','S023 · video-shotcraft'],
 ['dot','点阵涟漪','图文包装',4.3,'用点阵从中心向外展开，把节奏放在明暗交替里，主标题在波纹减弱时出现。','S127 · video-shotcraft'],
 ['bloom','几何万花筒','镜头转场',4.8,'用旋转的色块把画面铺满，沿同一方向转出下一场。选择和下一镜相同的主色。','M134 · 几何图形'],
 ['fx54','轨道相机就位','三维展示',2.7,'灯架先立起来，灯亮时同步改变阴影。相机沿轨道靠近，接到产品实拍。','54 · 产品布光'],
 ['tools','口播三角色接力','图文包装',7.6,'依次突出三个软件名。原声决定图标弹起的时机，跨剪点保持同一个角色。','刘量剪辑工作室 · 局部动画']
];
let saved=new Set();
try { saved=new Set(JSON.parse(localStorage.getItem('ll.favs')||'[]')) } catch {}
// Keep card identity and playback nodes when the filter changes. Saving an item
// updates only its own heart unless it leaves the current favourites view.
(function effectGallery(){
 const grid=$('#gallery'), filters=$('#filters'), fav=$('#fav'), count=$('#saved'), more=$('#more');
 const animations=new Map(), page=8;
 let only=false, filter='全部', expanded=false;
 filters.setAttribute('role','group');
 filters.setAttribute('aria-label','筛选动效');
 for(const b of [fav,more])b.setAttribute('aria-controls','gallery');
 const feedback=document.createElement('span');
 feedback.className='fxFeedback';
 feedback.setAttribute('role','status');
 filters.after(feedback);

 function animate(el,frames,ms,delay=0){
   animations.get(el)?.cancel();
   const a=cardMotion.animate(el,frames,ms,delay);
   if(!a)return;
   animations.set(el,a);
   a.onfinish=a.oncancel=()=>{if(animations.get(el)===a)animations.delete(el)};
 }
 cardMotion.reduce.addEventListener('change',()=>{
   if(cardMotion.reduce.matches)for(const a of animations.values())a.cancel();
 });
 function updateHeart(button,active){
   button.classList.toggle('active',active);
   button.setAttribute('aria-pressed',String(active));
 }
 function nearby(i,selector){
   const items=grid.querySelectorAll(selector);
   (items[Math.min(i,items.length-1)]||fav).focus();
 }
 function saveAction(tile){
   const k=tile.dataset.fx, active=!saved.has(k);
   if(active)saved.add(k);else saved.delete(k);
   let local=true;
   try{localStorage.setItem('ll.favs',JSON.stringify([...saved]))}catch{local=false}
   const button=tile.querySelector('.save');
   updateHeart(button,active);
   count.textContent=saved.size;
   feedback.textContent=local?'已收藏 '+saved.size+' 个动效。':'浏览器无法保存收藏，本次更改仅在当前页面有效。';
   animate(count,[{transform:'scale(.86)'},{transform:'scale(1.1)'},{transform:'scale(1)'}],260);
   if(only){
     const index=Array.from(grid.children).indexOf(tile);
     const keepFocus=tile.contains(document.activeElement);
     render();
     if(keepFocus&&!tile.isConnected)nearby(index,'.save');
   }
   if(tile.isConnected)animate(button.querySelector('svg'),
     [{transform:'scale(.78)'},{transform:'scale(1.16)'},{transform:'scale(1)'}],250);
 }
 function detail(f,tile){
   const [key,n,,d,h,s,p]=f, index=Array.from(grid.children).indexOf(tile);
   cardMotion.stop();
   popup(`<video muted autoplay loop controls playsinline aria-label="${n}" poster="media/${key}.jpg" src="media/${key}.mp4"></video><article><h3>${n}</h3><small>${s}　·　${d} 秒</small><p>${h}</p><div class="row">${p?'<button class="btn orange compact" id="use">试用同款剪法</button>':''}<button class="btn border compact" id="keep"></button></div><small>${p?'剪辑台用你的画面重做简版效果。':'供选型参考。可收藏后写进剪辑交接单。'}</small></article>`);
   const keep=$('#keep');
   const label=()=>{keep.textContent=saved.has(key)?'移出收藏':'收藏动效'};
   label();keep.onclick=()=>{saveAction(tile);label()};
   if(p)$('#use').onclick=()=>launch(1,key);
   // Closing a dialog normally restores its opener. A removed favourite
   // needs a new, visible focus target, except when going straight to edit.
   pop.addEventListener('close',()=>{
     if(only&&!document.querySelector('dialog[open]')&&!tile.isConnected)nearby(index,'.thumb');
   },{once:true});
 }
 function makeTile(f){
   const [k,n,c,d]=f, a=document.createElement('div');
   a.className='tile';a.dataset.fx=k;
   a.innerHTML=`<button type="button" aria-label="预览${n}" aria-haspopup="dialog" class="thumb">
     <img loading="lazy" decoding="async" src="media/${k}.jpg" alt="">
     <span class="time">${ico('play')}${d}s</span><span class="fxProgress" aria-hidden="true"></span>
   </button><button type="button" class="save" aria-label="收藏${n}">${ico('heart')}</button>
   <button type="button" class="caption" aria-haspopup="dialog"><span>${n}</span>
   <small${f[6]?' class="fxReady"':''}>${f[6]?'可试剪':c}</small></button>`;
   const b=a.querySelector('.thumb'), heart=a.querySelector('.save');
   cardMotion.attach(a,k,b);
   b.onclick=a.querySelector('.caption').onclick=()=>detail(f,a);
   heart.onclick=()=>saveAction(a);
   updateHeart(heart,saved.has(k));
   return a
 }
 function render(motion=false){
   cardMotion.stop();
   const list=fxList.filter(f=>(!only||saved.has(f[0]))&&(filter==='全部'||f[2]===filter||(filter==='可试剪'&&f[6])));
   const next=expanded?list:list.slice(0,page);
   const keys=new Set(next.map(f=>f[0]));
   const prev=new Map();
   for(const tile of Array.from(grid.children)){
     animations.get(tile)?.cancel();
     if(keys.has(tile.dataset.fx))prev.set(tile.dataset.fx,tile);
     else tile.remove();
   }
   next.forEach((f,i)=>{
     const tile=prev.get(f[0])||makeTile(f);
     if(grid.children[i]!==tile)grid.insertBefore(tile,grid.children[i]||null);
     if(motion&&(motion!=='expand'||!prev.has(f[0]))){
       const order=motion==='expand'?i-page:i;
       animate(tile,[{opacity:.42,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],280,Math.min(order,6)*22);
     }
   });
   if(!list.length){
     const empty=document.createElement('p');empty.className='empty';
     empty.textContent=saved.size?'这个类别还没有收藏。可以切换分类，或再次点击「我的收藏」查看全部动效。':'点动效右上角的爱心，喜欢的剪法就会留在这里。';
     grid.append(empty)
   }
   if(list.length<=page)expanded=false;
   more.hidden=list.length<=page;
   more.textContent=expanded?'收起动效':'查看全部 '+list.length+' 个动效';
   more.setAttribute('aria-expanded',String(expanded));
   fav.classList.toggle('active',only);fav.setAttribute('aria-pressed',String(only));
   for(const b of filters.children){
     const selected=b.textContent===filter;
     b.classList.toggle('active',selected);
     b.setAttribute('aria-pressed',String(selected));
   }
   if(motion)feedback.textContent=(only?'我的收藏，':'')+filter+'，显示 '+next.length+' 个动效。';
 }
 for(const k of ['全部','镜头转场','图文包装','三维展示','可试剪']){
   const b=document.createElement('button');b.type='button';b.textContent=k;
   b.setAttribute('aria-controls','gallery');
   b.onclick=()=>{if(filter===k)return;filter=k;expanded=false;render(true)};
   filters.append(b);
 }
 count.textContent=saved.size;
 more.onclick=()=>{
   const keyboard=more.matches(':focus-visible');
   expanded=!expanded;render(expanded?'expand':false);
   if(expanded&&keyboard)grid.children[page]?.querySelector('.thumb').focus();
   if(!expanded)$('#effects').scrollIntoView()
 };
 fav.onclick=()=>{only=!only;filter='全部';expanded=false;render(true)};
 render();
})();

const stories=[
 ['口播剪辑','tools','法拉利拉大粪 · 三个角色接力','图标随角色切换，跨过剪点时留在原位，给手势让出空间。这段仅展示 7.6 秒静音动效。',[[1.3,'Gemini · 动嘴总导演'],[4.1,'Codex · 全栈包工头'],[5.07,'穿过原剪点，图标保持不变'],[5.9,'Kimi Code · 赛博搬运工']]],
 ['电影制作','rise','千里江山图 · 蛟龙破水','先找到水下游影，再用一束向上的水线带出龙身。破水后保留一拍，让观众看清龙和江面的关系。',[[0,'看江面的线条'],[1.6,'看龙身和水线'],[3,'看起势后的构图']]],
 ['动画分镜','city','喵游汴京 · 从水岸走进汴京','用一个连续移动的视角看景物的远近变化。人物留在画里做尺度参照，让街巷和河岸先被看见。',[[0,'建立视线'],[2,'观察前后景的相对运动'],[4.4,'看下一个落点']]],
 ['品牌展示','xichun','喜纯玉灵膏 · 一盏喜悦','24 秒里，从红罐转到龙眼肉与西洋参，再看一勺玉灵膏入盏。打开声音，听水声落在哪一拍。',[[0,'红罐亮相'],[3.75,'龙眼肉与西洋参'],[12.5,'一勺膏，热水入盏'],[20,'罐盒与品牌落版']]]
];
const storyVideo=$('#storyVideo'),storyRail=$('#switch');
const storyCards=stories.map(([type,key,h],i)=>{
 const b=document.createElement('button');
 const image=['toolscover','rise','citycover','xichuncover'][i];
 b.setAttribute('aria-label',type);
 b.setAttribute('aria-controls','storyPlay storyWords');
 b.innerHTML='<img alt="" src="media/'+image+'.jpg"><span>'+type+'</span><b>'+h.split(' · ')[0]+'</b><i aria-hidden="true">'+ico('play')+'</i>';
 b.onclick=()=>story(i,true);storyRail.append(b);
 return b;
});
let caseIndex=-1,chapterButtons=[],currentCue=-1;
function cueAt(t){
 const cues=stories[caseIndex][4];
 const n=cues.findLastIndex(([start])=>start<=t+.001);
 if(n!==currentCue){
   if(currentCue>=0)chapterButtons[currentCue].removeAttribute('aria-current');
   if(n>=0)chapterButtons[n].setAttribute('aria-current','true');
   currentCue=n;
 }
 const length=storyVideo.duration;
 if(n>=0&&length>0){
   const a=cues[n][0],end=cues[n+1]?.[0]??length;
   chapterButtons[n].style.setProperty('--chapter-played', String(Math.max(0,Math.min(1,(t-a)/(end-a)))));
 }
 if(length>0)storyCards[caseIndex].style.setProperty('--progress',String(Math.min(1,t/length)));
}
function listenCase(){
 if(storyVideo.dataset.preview!==stories[caseIndex][1])return;
 cueAt(storyVideo.currentTime);
 storyRail.classList.toggle('running',!storyVideo.paused);
}
for(const evt of ['timeupdate','play','pause','seeked','loadeddata'])storyVideo.addEventListener(evt,listenCase);
function story(i,play){
 const [name,k,h,d,c]=stories[i],v=storyVideo,words=$('#storyWords');
 const from=i===0&&!play?1.55:0;
 if(caseIndex===i){watch(v,k,from,play);cueAt(from);return}
 const prev=caseIndex;
 caseIndex=i;currentCue=-1;
 storyRail.classList.remove('running');
 storyCards.forEach((b,j)=>{
   b.classList.toggle('active',i===j);
   b.setAttribute('aria-pressed',String(i===j));
   b.style.removeProperty('--progress');
 });
 v.setAttribute('aria-label',h);
 v.poster='media/'+k+'.jpg';
 if(prev>=0){
   v.pause();v.removeAttribute('src');v.dataset.preview='';v.load();
   cardMotion.animate(v,[{opacity:.42},{opacity:1}],240)
 }
 watch(v,k,from,play);
 words.innerHTML='<h3>'+h+'</h3><p>'+d+'</p><div class="cueGroup" role="group" aria-label="按镜头播放"></div>';
 const group=words.lastElementChild;
 chapterButtons=c.map(([t,label],j)=>{
   const b=document.createElement('button');
   b.className='chapter';
   b.innerHTML='<span class="cueImg"><img src="media/'+k+(j+1)+'.jpg" alt="" width="320" height="180">'+ico('play')+'</span><span class="cueText">'+label+'</span><code>'+t.toFixed(2).padStart(5,'0')+'s</code>';
   b.onclick=()=>{watch(v,k,t);cueAt(t)};
   group.append(b);return b
 });
 cueAt(from);
 const action=document.createElement('div');action.className='caseActions row';
 const b=document.createElement(i===0?'a':'button');
 if(i===0){b.href='produce.html#case';b.textContent='在本机看完整 A/B'}
 else{
   b.innerHTML=ico('cut')+(i===3?'试剪喜纯短片':'用片段试剪');
   b.onclick=()=>launch(i===3?3:0,null,{demo:true,demoKey:k})
 }
 b.className='btn orange compact';action.append(b);words.append(action);
 if(k==='xichun'){
   const note=document.createElement('small');
   note.textContent='内部审片版，含三维与 AI 画面。冲饮为效果演绎。';
   action.append(note)
 }
 if(prev>=0){
   [words.firstChild,words.children[1],...chapterButtons,action].forEach((el,j)=>{
     cardMotion.animate(el,[{opacity:.1,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],235,j*22);
   })
 }
}

function showXichun(){
 $('#stories').hidden=false;
 story(3,false);
 $('#stories').scrollIntoView({block:'start'})
}
$('#showCases').onclick=()=>{
 $('#effects').hidden=true;$('#stories').hidden=false;
 if(caseIndex<0)story(0,false);
 $('#stories').scrollIntoView({block:'start'})
};
$('#showEffects').onclick=()=>{
 pauseMedia();$('#stories').hidden=true;$('#effects').hidden=false;
 $('#effects').scrollIntoView({block:'start'})
};
if(location.hash==='#xichun'){$('#stories').hidden=false;story(3,false)}
if(location.hash==='#xichun')requestAnimationFrame(()=>$('#stories').scrollIntoView({block:'start'}));
window.addEventListener('hashchange',()=>{if(location.hash==='#xichun')showXichun()});
$('#info').onclick=()=>popup(`<article><h3>素材与本地工作流</h3><p>片段取自工作室的《千里江山图》《喵游汴京》及映序素材库。动效选自旅行特效、MotionGit、video-shotcraft 等本地案例。《喜纯玉灵膏·一盏喜悦》来自刘量导演台，保留原配乐与拟音，默认静音。其他作品和动效为静音节选。素材仅供内部选型，商用前请核实授权。</p><p>网页在浏览器里试剪、导出和对比。本机导出时，可选择 Video Read 声画审片。关闭精剪页会丢失未保存的改动，多轨工程支持本机草稿。收藏保存在本浏览器。</p><p>本机制作台支持导入自己的原声视频。刘量口播剪辑负责原声与剪点，刘量电影制作负责指定镜头，刘量审片负责独立复核。在本机页点击制作后，按所选模式运行。智能体模式通过本机 Codex 发送技术统计。启用 Video Read 后还可能上传带声代理视频至 Video Understanding。单独使用 AI 导演策划分镜时，你主动提交的文稿、类型和目标时长会发给 Codex。</p></article>`);
