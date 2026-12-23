'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const glyphs={play:'M7 4 20 12 7 20z',plus:'M12 4v16M4 12h16',cut:'M8 8 21 21M3 4a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 19a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8 17 21 3',menu:'M3 6h18M3 12h18M3 18h18',film:'M2 4h20v16H2zM7 4v16M17 4v16M2 9h5M2 15h5M17 9h5M17 15h5',close:'M5 5l14 14M5 19 19 5',compare:'M2 5h8v14H2zM14 5h8v14h-8z',heart:'M20 5C18 3 14 3 12 6 10 3 6 3 4 5-1 10 5 15 12 21 19 15 25 10 20 5Z',go:'M5 19 19 5M5 5h14v14',pause:'M8 5v14M16 5v14',up:'M5 15 12 8 19 15',down:'M5 9 12 16 19 9',save:'M12 2v13M6 10l6 6 6-6M3 15v6h18v-6'};
Object.assign(glyphs,{monitor:"M2 4h20v13H2zM8 21h8M12 17v4",spark:"M11 3 8.7 9.2 2 12l6.7 2.5L11 21l2.5-6.5L20 12l-6.5-2.8ZM19 2v5M16.5 4.5h5",camera:"M3 6h12v12H3zM15 10l6-4v12l-6-4",voice:"M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6",box:"M3 7 12 2 21 7v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10",upload:"M12 16V3M7 8l5-5 5 5M3 15v5h18v-5"});
const ico=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${k==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="icon ${k}"><path d="${glyphs[k]}"/></svg>`;
$$('[data-icon]').forEach(x=>x.innerHTML=ico(x.dataset.icon));
const nav=$('#nav'), menu=$('#menu'), pop=$('#popup'), desk=$('#desk');
function toggle(show){nav.classList.toggle('open',show);menu.setAttribute('aria-expanded',show)}
menu.onclick=()=>toggle(!nav.classList.contains('open'));nav.onclick=()=>toggle(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)});
$$('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
pop.onclose=()=>{$('#content').replaceChildren()};
pop.onclick=e=>{if(e.target===pop)pop.close()};
function pauseMedia(){$$('main video').forEach(v=>v.pause())}
function popup(body){pauseMedia();$('#content').innerHTML=body;pop.showModal();pop.scrollTop=0}
const scenarios=[
 ['剪辑师','镜头精剪','dragon','用 I 和 O 定剪点，回看前后衔接。选中镜头写下返修要求，随时间码一起交接。','16:9','none',''],
 ['外拍素材','批量快剪','dive','导入一批视频，按顺序抽取每段中间的画面。可更换顺序、调整剪点和时长，再导出短片。','16:9','fx58','海面之下'],
 ['自媒体创作者','口播剪辑','fx09','先听原声，再把重点字放到你强调的那一刻。单条有声原片可送到本机按剪点制作。','9:16','none',''],
 ['品牌内容团队','品牌短片','fx55','用产品全景、细节和使用场景组成短片。填入品牌名、卖点和片尾行动语，统一画面配色。','1:1','brand','']
];
function launch(i,fx,options){pauseMedia();if(pop.open)pop.close();openEditor(i,fx,options)}
$$('[data-review]').forEach(b=>b.onclick=()=>{pauseMedia();window.openCompare()});
const two=n=>String(n).padStart(2,'0');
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
 ['tools','口播三角色接力','图文包装',7.6,'依次突出三个软件名。原声决定图标弹起的时机，跨剪点保持同一个角色。','刘量 · AI 视频剪辑工作台 · 局部动画']
];
let saved=new Set();try{saved=new Set(JSON.parse(localStorage.getItem('ll.favs')||'[]'))}catch{}
let only=false,filter='全部',limit=8;
function saveAction(k){saved.has(k)?saved.delete(k):saved.add(k);try{localStorage.setItem('ll.favs',JSON.stringify([...saved]))}catch{}gallery()}
function detail(f){let [key,n,c,d,h,s,p]=f;
 popup(`<article><h3>${n}</h3><small>${s}　·　${d} 秒</small><p>${h}</p><div class="row">${p?'<button class="btn orange compact" id="use">试用同款剪法</button>':''}<button class="btn border compact" id="keep"></button></div><small>${p?'剪辑台用你的画面重做简版效果。':'供选型参考。可收藏后写进剪辑交接单。'}</small></article>`);
 const label=()=>$('#keep').textContent=saved.has(key)?'移出收藏':'收藏动效';label();$('#keep').onclick=()=>{saveAction(key);label()};
 if(p)$('#use').onclick=()=>launch(1,key)
}
function gallery(){
 $('#saved').textContent=saved.size;$('#fav').classList.toggle('active',only);$('#fav').setAttribute('aria-pressed',only);
 const list=fxList.filter(f=>(!only||saved.has(f[0]))&&(filter==='全部'||f[2]===filter||(filter==='可试剪'&&f[6])));
 $('#gallery').replaceChildren();
 list.slice(0,limit).forEach(f=>{
  const [k,n,c,d]=f;const a=document.createElement('div');a.className='tile';
  a.innerHTML=`<button aria-label="预览${n}" class="thumb"><span class="method">${ico(f[6]?"cut":"film")}<small>${c}</small></span></button><button class="save ${saved.has(k)?'active':''}" aria-label="收藏${n}" aria-pressed="${saved.has(k)}">${ico('heart')}</button><button class="caption">${n}<small>${f[6]?'可试剪':c}</small></button>`;
  a.firstElementChild.onclick=a.lastElementChild.onclick=()=>detail(f);
  a.querySelector('.save').onclick=()=>saveAction(k);$('#gallery').append(a)
 });
 if(!list.length)$('#gallery').innerHTML='<p class="empty">这里还没有动效。点右上角的爱心，把喜欢的案例留下来。</p>';
 $('#more').hidden=list.length<=8;$('#more').textContent=limit===8?'查看全部 '+list.length+' 个动效':'收起动效';
 $$('#filters button').forEach(b=>b.classList.toggle('active',b.textContent===filter))
}
for(const k of ['全部','镜头转场','图文包装','三维展示','可试剪']){let b=document.createElement('button');b.textContent=k;b.onclick=()=>{filter=k;limit=8;gallery()};$('#filters').append(b)}
$('#more').onclick=()=>{limit=limit===8?100:8;gallery();if(limit===8)$('#effects').scrollIntoView()};
$('#fav').onclick=()=>{only=!only;filter='全部';limit=8;gallery()};gallery();
$('#info').onclick=()=>popup('<article><h3>素材与本地工作流</h3><p>使用自己有权处理的素材。剪辑、对比与标注在浏览器内完成。按选段制作时会把所选文件复制到本机任务目录。动效手法仅提供选型说明，标有可试剪的项目可应用于自己的画面。</p><p>策划分镜或选择智能体复核会使用已配置的 Codex 账户和推理额度。</p></article>');
