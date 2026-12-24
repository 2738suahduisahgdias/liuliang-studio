(()=>{
const root=document.getElementById('ll-stage'),page=document.getElementById('ll-page'),live=document.getElementById('ll-live');
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(n,z=15)=>'<span aria-hidden="true" style="font-size:'+z+'px;line-height:1">'+({'arrow-right':'→','chevron-right':'›','arrow-left':'←',check:'✓','arrow-up-right':'↗',play:'▶',layers:'◫',sparkles:'✧',aperture:'◉',clapperboard:'▤','rotate-ccw':'↻','circle-check':'✓','chevron-down':'⌄','chevron-up':'⌃',image:'▧','wand-sparkles':'✧'}[n]||'')+'</span>';
const btn=(a,t,c='btt',x='')=>'<button type="button" class="'+c+'" data-a="'+a+'" '+x+'>'+t+'</button>';
const line=t=>'<div class="line">'+t+'</div>',sub=t=>'<div class="sub">'+t+'</div>',hr='<div class="hr"></div>',note=(t,w=false)=>'<div class="note'+(w?' warm':'')+'">'+t+'</div>';
const tag=t=>'<span class="chip">'+t+'</span>',go=icon('arrow-right'),more=icon('chevron-right'),back=icon('arrow-left'),tick=icon('check');
const palette=[['#ffe9d9','#ffc095'],['#e1efff','#aecdf7'],['#eeebff','#c8c0f6'],['#ffedc4','#f3cd79'],['#fbe0df','#eea6a2']];
const tint=i=>'--a:'+palette[i][0]+';--b:'+palette[i][1];
let sn=0;
function draw(i){
const u='lla'+(++sn),ref=k=>'url(#'+u+k+')',grad=(k,list,v=false)=>'<linearGradient id="'+u+k+'" x2="'+(v?'0':'1')+'" y2="'+(v?'1':'0')+'">'+list.map((c,n)=>'<stop offset="'+(100*n/(list.length-1))+'%" stop-color="'+c+'"/>').join('')+'</linearGradient>';
const p=(d,c,more='')=>'<path d="'+d+'" fill="'+c+'" '+more+'/>',r=(x,y,w,h,rx,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+c+'"/>',o=(x,y,w,h,c)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+c+'"/>';
let art='',defs=grad('metal',['#807970','#fcfbf3','#ece5dc','#aba195','#fffdfa','#bcb1a4'])+grad('dark',['#141312','#47433f','#211e1c','#060606','#302923'])+grad('light',['#fff','#dfdbd5'],true)+grad('red',['#660d0f','#b91216','#e8332a','#a10a13','#4a0907'])+grad('gold',['#a46916','#fff7c2','#f5c473','#ac5a1e','#f6d49e']);
const m=ref('metal'),d=ref('dark'),g=ref('gold'),rd=ref('red');
const repeat=(n,fn)=>Array.from({length:n},(_,j)=>fn(j)).join('');
if(i===0){
art=repeat(33,j=>{let h=6+Math.round(Math.abs(Math.cos(j*1.25)*Math.sin(j*.36))*41);return r(3+j*6,60-h/2,2.5,h,1.25,'#fff7eea0')})+o(102,106,52,5,'#80320017')+'<g transform="rotate(12 100 55)">'+r(97,84,7,32,2,d)+r(94,85,13,9,3,m)+p('M66 52V64A34 34 0 0 0 134 64V52','none','stroke="#322823" stroke-width="6"')+r(73,7,54,77,26,d)+r(75,6,50,76,24,m)+r(77,8,46,72,23,d)+repeat(10,j=>{let w=j==0||j==9?23:j==1||j==8?37:44;return r(100-w/2,12+j*6.8,w,3.9,1.8,m)})+r(96,8,8,72,3,m)+r(72,46,56,15,4,d)+r(88,48,24,10,4,'#ff762a')+o(67,55,5,6,m)+o(133,55,5,6,m)+'</g>';
}else if(i===1){
defs+=grad('sky',['#2a79d3','#a8d9f5','#ffdeae'],true);
art='<g transform="rotate(-11 91 67)">'+r(33,15,117,94,3,'#fff9ee')+r(38,20,107,76,1,'#f5ad70')+o(71,46,13,13,'#fff5ce')+p('M38 78L69 58L85 67L121 38L145 55V96H38Z','#91576c')+'</g><g transform="rotate(9 110 70)">'+r(57,21,119,94,3,'#4149952e')+r(54,17,119,96,3,'#fffdf7')+r(59,22,109,77,1,ref('sky'))+o(136,47,12,12,'#fff6d2')+p('M59 70L88 37L109 63L124 50L158 79L59 90Z','#5974a0')+p('M73 54L88 37L101 54L92 49L88 53L83 48Z','#fff4e3')+p('M59 61L80 65L95 74L118 69L142 61L168 64V87H59Z','#1d4378')+r(59,78,109,21,0,'#4988c2')+p('M126 57V85L108 85Z','#fff')+p('M128 68V85H137Z','#ff733e')+p('M106 86H139L133 90H111Z','#251f38')+r(111,92,23,1,1,'#ffdfbc')+r(114,95,14,1,1,'#ffdfbc')+'</g>';
}else if(i===2){
art='<g transform="rotate(-14 100 60)">'+r(52,14,85,105,7,'#8176c5')+r(55,11,85,105,6,'#aba2eb')+'</g><g transform="rotate(6 100 60)">'+r(59,10,87,112,7,'#41346e22')+r(56,8,87,112,6,ref('light'))+r(68,21,32,5,2,'#262034')+r(68,32,54,5,2,'#726699')+r(68,46,56,22,2,'#9186de')+p('M89 50V64L102 57Z','#fff')+repeat(4,j=>r(68,76+j*7,54-j*3,2.4,1,'#9a93ab'))+'</g><g transform="rotate(39 138 63)">'+r(131,5,14,75,3,d)+r(131,11,14,6,0,g)+r(131,24,14,2,0,g)+p('M131 79H145L138 99Z',g)+p('M136 93H140L138 100Z','#352343')+r(133,26,2,49,1,'#ffffff60')+'</g>';
}else if(i===3){
art=o(99,105,67,6,'#92501421')+o(95,103,31,3,'#92501418')+'<g transform="rotate(-13 100 64)">'+r(74,27,52,77,12,m)+r(74,38,52,57,1,'#ffffff1a')+r(71,14,58,20,6,d)+o(100,15,28,5,d)+r(73,32,54,4,1,g)+r(92,18,16,12,4,m)+r(94,19,12,9,2,'#302b26')+r(96,21,8,5,2,'#ff7b32')+p('M90 61H95L89 75H84ZM97 61H102L96 75H91ZM104 64L109 68L99 75Z','#2b2926')+p('M126 20C154 16 149 45 131 49','none','stroke="#282424" stroke-width="4"')+'</g>'+p('M48 31L51 42L60 45L51 48L48 58L45 48L35 45L45 42ZM151 66L153 73L161 76L153 78L151 86L149 78L141 76L149 73Z','#fff8df');
}else{
art=o(104,105,73,7,'#83170d20')+r(101,17,56,83,1,rd)+p('M157 17L168 23V98L157 100Z','#6c0e14')+p('M100 17L113 14L167 23L155 18Z','#ffb99a')+r(106,22,46,73,1,'none')+'<rect x="106" y="22" width="46" height="73" fill="none" stroke="#ffd491" opacity=".65"/><text x="132" y="47" fill="#ffe1a6" font-size="21" font-family="serif" text-anchor="middle">喜</text><text x="132" y="70" fill="#ffe1a6" font-size="21" font-family="serif" text-anchor="middle">纯</text>'+r(46,50,67,54,9,d)+r(43,40,73,17,4,rd)+o(79.5,40,35,3,rd)+r(44,55,71,2,1,g)+r(46,62,67,35,2,rd)+o(79,79,11.5,12,'#f6d093')+'<text x="79" y="84" fill="#711718" font-size="14" font-family="serif" text-anchor="middle">喜</text>'+r(51,65,3,27,1,'#fff5dd2b')+o(149,99,14,6,'#a45b1c')+o(148,98,12,5,'#f1bc82')+o(146,97,8,3,'#803720');
}
return '<svg class="illustr" viewBox="0 0 200 113" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs>'+defs+'</defs>'+art+'</svg>';
}
const scenes=[
{n:'口播剪辑',desc:'我录好了讲话视频',question:'哪段口播要剪？',input:'原片里的哪句话一定要留？',example:'“用法拉利拉大粪”这句话保留，后面的笑声也别剪掉。',hint:'可以写一句原话，或交代一个别剪掉的表情',modes:['自然聊天','紧凑有力','只去错句'],choice:'说话的节奏',sounds:['保留原声','原声配轻音乐'],styles:[0,5],jobs:['看净剪对照','预览初剪','查看交付检查'],ai:'先检测停顿，再由 Codex 选剪口。保留原声，口误与重说可在初剪中复听。',src:['法拉利拉大粪 · 主机位','观点口播 · 两遍录音','口播试录 · 现场原声'],act:'选择原片'},
{n:'旅行 Vlog',desc:'我拍了一堆旅途素材',question:'这次去了哪里？',input:'最想留下的瞬间',example:'冲绳，第一次把头埋进海里的那一刻，留住入水声。',hint:'例，听到鸟叫，大家一起笑了',modes:['跟着行程走','精彩瞬间先看','只听现场'],choice:'想怎么讲这段旅程？',sounds:['现场声优先','音乐带节奏','只有现场声'],styles:[1,6],jobs:['看精彩镜头','预览旅行短片','查看交付检查'],ai:'按画面和现场声找候选，挑选开场、转场和结尾，保留每段原片的位置。',src:['冲绳 · 海上半日 / 18 段','九华山 · 山路 / 3 段','冲绳 · 船上相机 / 9 段'],act:'选择素材文件夹'},
{n:'文案成片',desc:'我手里有一篇稿子',question:'把文案贴在这里',input:'你想让观众听到什么？',example:'团队里每个人都能用上 AI。打开 Goodpace，给不同的任务选模型，再看看今天的团队支出。',hint:'粘贴文案。可以带上产品名、官网和需要演示的操作。',modes:['我来录口播','AI 配音','已有录音','只用字幕'],choice:'由谁来讲？',sounds:['按内容建议配乐','只留人声','节奏配乐'],styles:[2,5],jobs:['看配画面和补录清单','预览文案样片','查看交付检查'],ai:'按句拆镜，先从已有素材找画面，再列出还缺哪些口播、录屏和授权。',src:['Goodpace · 官网资料','已有旁白 · 一轨','功能演示 · 录屏'],act:'添加参考文件'},
{n:'电商视频',desc:'我想展示商品怎么用',question:'这次卖什么？',input:'商品名称或商品链接',example:'一键开盖随行杯',hint:'填商品名，或粘贴商品页链接',modes:['实测演示','解决痛点','细节展示'],choice:'怎么让买家看明白？',sounds:['放大操作声','轻快节奏','仅现场声'],styles:[3,7],jobs:['看卖点和实拍证据','预览商品短片','查看交付检查'],ai:'把卖点拆成能拍出来的操作，列出需要实拍的证据和补拍机位。',src:['随行杯 · 主图及开盖实拍','随行杯 · 单张白底图','随行杯 · 手持使用实拍'],act:'添加商品图或实拍'},
{n:'品牌广告',desc:'我想拍出品牌的气质',question:'想让人记住什么？',input:'品牌或产品名称',example:'喜纯 · 玉灵膏',hint:'例，喜纯 · 玉灵膏',modes:['温暖东方','简洁克制','强烈反差'],choice:'希望观众感受到什么？',sounds:['留白与器物声','音乐带节奏','静谧环境声'],styles:[4,8,6],jobs:['看导演提案','预览关键镜头','查看交付检查'],ai:'把一句品牌印象拆成镜头，给出光线、运镜和声音方案，列出还缺的素材。',src:['喜纯 · 包装与冲调素材','喜纯 · 品牌标识和规范','喜纯 · 原料与产品实拍'],act:'添加品牌资料'}
];
const plans=[
['先抛反差','先听最意外的一句，再解释原因。',[0],['0','3','12'],['原声钩子','反差补画面','回到本人'],['保留说话者的表情，第一句直接入题。','解释比喻时切到画面，原声连续。','镜头回到本人，留住停顿与笑声。'],['ferrariposter','ferrariposter','ferrariposter'],0],
['跟着声音入场','先听见海，再看见海。',[1],['0','4','11'],['环境先入','跟拍入水','远景收尾'],['让下一段的现场声提前进来。','顺运动方向切镜，保留入水的闷响。','用一段稳定的宽景和呼吸声收尾。'],['fx59','dive','fx58'],1],
['一步一证据','把每句说明对应到一次实际操作。',[2,0,3],['0','4','10'],['一句问题','操作近景','结果对照'],['先交代观众遇到的具体麻烦。','放大操作区域，突出动作发生的位置。','结果停留到读完，和开头的问题对上。'],['tools1','tools2','tools3'],2],
['一镜看懂','同一个物件，动作和反馈都看得见。',[3,2],['0','3','8'],['展示原状','完整操作','同机位结果'],['固定镜头，交代操作前的状态。','连续展示手的动作，保留真实反馈声。','回到同一角度，结果能直接比较。'],['3','3','3'],2],
['由微见全','从一处质地，引到完整的品牌形象。',[4,3],['0','4','9'],['质地特写','一个标志动作','产品定帧'],['侧逆光扫过局部，先让人看到材质。','沿一次真实动作推进，让声音落在动作上。','拉开画幅，商标清晰，留一拍安静。'],['xichun2','xichun3','xichuncover'],3],
['先看结果','把答案提前，再把过程说清楚。',[2,0,3],['0','3','9'],['先给答案','回看过程','一句总结'],['首帧让人看到结果，用短句交代收益。','倒回关键一步，用原声说明过程。','留出阅读时间，把结论说完整。'],['toolscover','2','0'],0],
['第一视角穿行','从全景入画，跟着主体走，最后再拉开。',[1,4],['0','5','13'],['全景入境','主观跟随','环绕停留'],['给出地标，视线快速靠近主体。','贴着动作前进，维持运动方向与声音连续。','镜头离开主体，绕到侧面，光影仍在动。'],['rise','citycover','rise'],5],
['痛点到解法','先让买家认出日常麻烦。',[3,2,0],['0','3','10'],['遇到麻烦','操作解围','真实反馈'],['让使用场景先出现，不先报参数。','一个动作解决一个问题，不跳过过程。','拍清真实反馈，不添加未经验证的效果。'],['3','3','3'],0],
['一束光的主角','让光线带着观众认出产品。',[4,1],['0','3','8'],['轮廓亮起','沿光移动','拉开揭晓'],['暗处先露轮廓，环境声先入。','侧移经过标志细节，声音从远到近。','拉开空间，让主体完整出现，再落名字。'],['xichun1','xichun2','xichuncover'],3]
].map(([n,desc,s,time,beats,why,imgs,fx])=>({n,desc,s,time,beats,why,imgs,fx}));
const cases=[
['喜纯 · 玉灵膏','品牌广告','xichuncover',4,4,3,['一颗龙眼','一勺入水','一罐喜纯'],['xichun2','xichun3','xichuncover'],'用原料、冲调和包装讲清同一个产品。'],
['千里江山图','电影制作','rise',4,6,5,['长卷入画','破水升空','环山定格'],['rise1','rise2','rise3'],'借第一视角和环绕运镜，让观众记住一个世界。'],
['冲绳 · 潜入海里','旅行 Vlog','dive',1,1,1,['船头风声','跟随入水','潜入深蓝'],['fx59','fx58','dive'],'先用声音交代地点，在入水时切进第一视角。'],
['喵游汴京','电影制作','citycover',1,6,4,['入城','跟随白马','回看街市'],['city1','city2','city3'],'跟着一个角色穿过地标，把碎片串成一次旅行。'],
['法拉利拉大粪','口播剪辑','ferrariposter',0,0,0,['听见比喻','看懂反差','本人收尾'],['ferrariposter','ferrariposter','ferrariposter'],'用原话里的冲突开场，补画面时一直保留说话声。'],
['Goodpace · 团队 AI','文案成片','toolscover',2,2,2,['提出问题','操作局部','结果页面'],['tools1','tools2','tools3'],'把一篇稿子拆成口播、产品录屏和结果画面。'],
['随行杯 · 单手开盖','电商示例','3',3,3,2,['杯盖闭合','拇指按下','杯盖打开'],['3','3','3'],'同一个角度看完一次操作，真实反馈就是卖点。']
].map(([n,type,img,s,plan,fx,beats,imgs,desc])=>({n,type,img,s,plan,fx,beats,imgs,desc}));
const effects=[
['重音大字','neon','强调句出现时，关键词跟着重音弹出。','字幕动效',0,[0,2,3],'关键词出现'],
['胶片漏光','fx58','在两个地点的交界，让暖光掠过画面。','转场',1,[1,4],'场景切换'],
['局部聚焦','toolscover','压暗四周，轻推到要看的操作位置。','操作引导',1,[2,3,0],'动作发生'],
['掠光显形','xichun1','一道窄光扫过轮廓，最后留给标识。','产品光效',2,[4,3],'主体亮相'],
['拍立得落版','fx60','让旅途片段成为一张落在桌上的相纸。','画面包装',2,[1,2,4],'段落收尾'],
['虚实转场','rise','从近处的虚焦过渡到清晰远景。','镜头衔接',1,[4,1,2,0],'视角转换']
].map(([n,img,desc,type,at,s,trigger])=>({n,img,desc,type,at,s,trigger}));
const libs=[cases,plans,effects],titles=['制作案例','导演方案','动效素材库'],clips=['案例拆解','镜头示意','动效预览'],icons=['clapperboard','aperture','sparkles'];
const defaultRefs=[4,2,5,6,0],defaultFx=[0,1,2,2,3],impact=['去掉这句前的停顿','这里多留一秒原声','操作区域再放大一点','开盖动作完整保留','镜头慢一点，留住光线'];
const logo='<svg class="logo" viewBox="0 0 48 40" aria-hidden="true"><path fill="#ff802f" d="M11 4H22L11 36H0ZM26 4H37L26 36H15ZM38 12L48 21L30 34Z"/></svg>';
const blank=()=>({text:'',extra:'',assets:{},src:-1,mode:0,sound:0,format:0,plan:-1,ref:-1,fx:[],stage:-1,edit:'',notes:[],paused:false,more:false,drop:[],orig:true,alt:false});
const initial=()=>({v:6,view:'home',s:0,lib:0,id:0,filter:-1,step:0,at:-1,from:'home',origView:'home',opened:[],drafts:scenes.map(blank),recent:-1,tab:0,suggest:-1,showPrev:false,flag:'',demo:false});
let state=initial(),q=state;
const look={radius:15,spacing:14,first:'制作案例'};
const draft=()=>q.drafts[q.s],sc=()=>scenes[q.s],getplan=d=>plans[d.plan<0?sc().styles[0]:d.plan],two=n=>String(n).padStart(2,'0'),stamp=n=>'00:'+two(n);
function art(k){
if(!/^[0-4]$/.test(k))return '<img alt="" src="media/'+k+'.jpg">';
const n=Number(k)||0;
return '<span class="art" style="'+tint(n)+'">'+draw(n)+'</span>';
}
function thumb(k,tagtext=''){return '<span class="thumb">'+art(k)+(tagtext?'<span class="mark">'+tagtext+'</span>':'')+'</span>'}
function frame(k,t,fx=-1,num='',word=''){
const motion=fx>=0?'fx fx'+fx:'fx push';
return '<div class="screen"><div class="'+motion+'">'+art(k)+(fx===0?'<div class="words">把<strong>'+esc(word||'重点')+'</strong>说清楚</div>':'')+'</div><div class="cap"><span>'+esc(t)+'</span><em>'+num+'</em></div></div>';
}
function top(){
const navon=q.view==='materials'?5:q.view==='projects'||q.view==='project'||q.view==='flow'?1:['library','detail'].includes(q.view)?2:0;
return '<div class="nav">'+btn('home',logo+'刘量 · AI 视频剪辑工作台','brand')+'<nav class="navlinks" aria-label="工作室">'+['创作首页','我的项目','制作案例','导演方案','动效素材库','素材管理'].map((n,j)=>btn(['home','projects','lib:0','lib:1','lib:2','media:1'][j],n,(navon===j&&j<2||navon===2&&j===2+q.lib||navon===5&&j===5)?'on':'navbtn')).join('')+'</nav><span class="sim">本机工作台</span></div>';
}
const bread=(label,returnto='返回')=>'<div class="between bread">'+line(btn('back',back+returnto,'link')+'<span>/</span><b>'+label+'</b>')+'<span class="muted">本机保存</span></div>';
function heading(t,text,b=''){return '<div class="between" style="margin:2px 0 17px"><div class="down tight"><h1>'+esc(t)+'</h1>'+sub(text)+'</div>'+b+'</div>'}
function tile(l,id,mini=false){
const x=libs[l][id],k=l===1?x.imgs[1]:x.img,label=l===0?x.type:l===1?x.beats.length+' 组镜头':x.type;
return btn('open:'+l+':'+id,thumb(k,l===0?icon('layers',12)+label:l===2&&!mini?icon('play',12)+'看效果':'')+'<span class="tilefoot"><b>'+x.n+'</b>'+(!mini&&l===0?icon('arrow-up-right',14):'')+'</span>'+(!mini&&l!==0?'<small>'+x.desc+'</small>':''),'tile');
}
function section(l,ids,mini=false){
return '<section><div class="between sec">'+line('<h2>'+titles[l]+'</h2>')+btn('lib:'+l,'查看全部'+more,'link')+'</div><div class="'+(mini?'trio compact':'shelf')+'">'+ids.map(i=>tile(l,i,mini)).join('')+'</div></section>'
}
function home(){
const i=q.recent,stage=i>=0?q.drafts[i].stage:-1;
const resume=btn(i<0?'projects':'scene:'+i,'<span class="ring">'+icon('play',12)+'</span><span class="fill"><b>'+(i<0?'我的项目':scenes[i].n+' · 继续草稿')+'</b><small>'+(i<0?'查看进度与修改记录':'在本机继续填写')+'</small></span>'+more,'resume','id="latest"');
const casesBlock=section(0,[0,1,2,3]),ideas='<div class="duo">'+section(1,[0,1,4],true)+section(2,[1,0,4],true)+'</div>';
return '<div class="between hero"><div><h1>今天想做什么视频？</h1><p>选一个场景，告诉 Codex 你手里有什么。</p></div>'+resume+'</div><div class="scenes">'+scenes.map((x,i)=>btn('scene:'+i,'<span class="caption"><span class="between"><strong>'+x.n+'</strong><span class="arr">'+icon('arrow-up-right',14)+'</span></span><small>'+x.desc+'</small></span>'+draw(i),'scene','style="'+tint(i)+'"')).join('')+'</div>'+strip()+'<div class="between sec"><h2>看 AI 怎么剪</h2><small>选中片段说怎么改，跟进试剪和对比结果</small></div>'+reviewMenu(false)+(look.first==='制作案例'?casesBlock+ideas:ideas+casesBlock);
}
function suggest(l,i){const d=q.drafts[i];return l===0?(d.ref<0?defaultRefs[i]:d.ref):l===1?(d.plan<0?scenes[i].styles[0]:d.plan):(d.fx[0]?.id??defaultFx[i])}
function related(l,id){return l===0?[...new Set([cases[id].s,...plans[cases[id].plan].s])]:libs[l][id].s}
const linked=()=>['form','project'].includes(q.from);
function gallery(){
const l=q.lib,filter=q.filter,ids=libs[l].map((x,i)=>i).filter(i=>filter<0||related(l,i).includes(filter));
return bread(titles[l],linked()?'回到'+sc().n:'创作首页')+heading(titles[l],(linked()&&q.s===0?'加入风格参考后，保留原片和剪辑要求。': ['选一部作品，看看它怎么拍，再把拍法带进自己的项目。','选择镜头顺序、运镜与声音节奏。','点开看动效，再指定用在哪个镜头。'][l]),linked()?tag('正在为「'+sc().n+'」挑选'):'')+line(['全部',...scenes.map(x=>x.n)].map((n,j)=>btn('filter:'+(j-1),n,'seg'+(filter===j-1?' on':''))).join(''))+(l===2?yxSearch():'')+'<div class="gallery" style="margin-top:18px;row-gap:22px">'+ids.map(i=>tile(l,i)).join('')+'</div>';
}
const switcher=(a,arr,sel)=>line(arr.map((n,j)=>btn(a+':'+j,(sel===j?tick:'')+esc(n),'seg'+(sel===j?' on':''),'aria-pressed="'+(sel===j)+'"')).join(''));
function sideitem(a,img,t,desc=''){return btn(a,thumb(img)+'<span class="fill"><b>'+t+'</b><small>'+desc+'</small></span>'+more,'sideitem')}
const shotbtn=(a,k,t,subt,on)=>btn(a,thumb(k)+'<span class="fill"><b>'+t+'</b><small>'+subt+'</small></span>'+(on?icon('circle-check',16):more),'shot'+(on?' picked':''),'aria-pressed="'+on+'"');
function detail(){
let l=q.lib,id=q.id,x=libs[l][id],i=q.suggest,d=q.drafts[i],j=q.step,p=l===0?plans[x.plan]:l===1?x:plans[d.plan>=0?d.plan:scenes[i].styles[0]],f=l===0?x.fx:l===1?x.fx:id,where=q.at<0?effects[f].at:q.at;
const opts=linked()?[q.s]:[...new Set([...(q.filter>=0?[q.filter]:[]),...related(l,id),...q.opened])];
let picks=linked()?line(tag('带回 '+scenes[i].n)+((!related(l,id).includes(i))?'<small>借用节奏，保留原场景素材</small>':'')):'<div><span class="lab">用在哪个场景？</span>'+line(opts.map(si=>btn('target:'+si,(si===i?tick:'')+scenes[si].n+(q.opened.includes(si)?' · 已有草稿':''),'seg'+(i===si?' on':''))).join(''))+'</div>';
let left='',right='',c=cases.findIndex(v=>v.plan===(l===1?id:d.plan));
if(l<2){
const b=x.beats,imgs=x.imgs;
left=(l===0?caseVideo(id):'')+frame(imgs[j],b[j],effects[f].at===j?f:-1,stamp(p.time[j]))+'<div class="between">'+btn('play',icon('rotate-ccw')+'重播示意','link')+'<small>分镜示意 · '+(j+1)+' / 3</small>'+btn('beat:'+((j+1)%3),'下一镜'+go,'link')+'</div>'+note('<b>'+p.beats[j]+'</b>　'+p.why[j])+sideitem('jump:2:'+f,effects[f].img,'关联动效 · '+effects[f].n,'建议在「'+b[effects[f].at]+'」使用');
right='<h3>'+(l===0?'拆解拍法':'看镜头怎么衔接')+'</h3>'+b.map((n,a)=>shotbtn('beat:'+a,imgs[a],'<span class="num">'+stamp(p.time[a])+'</span>　'+n,p.why[a],j===a)).join('')+(l===0?btn('jump:1:'+x.plan,icon('aperture')+'查看导演方案 · '+p.n+more,'link orange'):c>=0?btn('jump:0:'+c,icon('clapperboard')+'看案例 · '+cases[c].n+more,'link orange'):'')+picks+(l===0?'<label class="row sub"><input type="checkbox" data-toggle="match" style="width:auto" '+(q.tab?'checked':'')+'>同时带入「'+effects[f].n+'」</label>':'')+sub(l===0?'沿用镜头思路和节奏，原作品的商标、声音与素材留在原项目。':'只更新拍法，已填内容和选好的动效保留。');
}else{
const testImg=q.tab?sceneImgs(i,d)[where]:x.img;
left=frame(testImg,x.n,id,'FX / '+two(id+1))+'<div class="between">'+btn('play',icon('rotate-ccw')+'重播效果','link')+btn('testimg',icon('image')+(q.tab?'看原效果示意':'换成场景示例'),'link orange')+'</div>'+note('<b>触发时机</b>　'+x.trigger+'。'+x.desc)+(c>=0?sideitem('jump:0:'+c,cases[c].img,'对应案例 · '+cases[c].n,'打开案例看拍法'):sideitem('jump:1:'+plans.indexOf(p),p.imgs[0],'当前方案 · '+p.n,'看看三组镜头的顺序'));
right=picks+'<h3>动效落在哪一镜？</h3>'+p.beats.map((n,a)=>shotbtn('at:'+a,sceneImgs(i,d)[a],'0'+(a+1)+'　'+n,a===x.at?'推荐 · '+x.trigger:p.why[a],a===where)).join('')+sub('同一镜头只预览一个主效果，换效果时会替换这一镜的旧选择。');
}
if(i===0&&l===2)right=picks+sub('口播会按原话与时码安排包装。重音大字和局部聚焦可对应字幕样式，其他动效只作为风格参考。');
return bread(clips[l],q.history?.length?'返回上一个参考':q.origView==='library'?titles[l]:linked()?'回到'+sc().n:'创作首页')+heading(x.n,x.desc,l===0&&LL.archive.some(t=>t.index===id)?btn('case:'+LL.archive.find(t=>t.index===id).id,'让 Codex 试剪这部片'+go,'btt dark'):tag(l===0?x.type:l===1?'导演方案':x.type))+'<div class="desk"><section class="panel down">'+left+'</section><section class="panel down">'+right+btn('apply',(i===0?'加入风格参考':[ '用这个拍法','采用这组镜头','应用到第 '+(where+1)+' 镜'][l])+' · '+scenes[i].n+go,'btt prime wide')+'</section></div>';
}
function sceneImgs(i,d){

if(i===1&&d.src===1)return ['1','1','1'];
if(i===4&&d.text&&!d.text.includes('喜纯'))return ['4','4','4'];
if(i===2)return ['2','toolscover','2'];
return cases[defaultRefs[i]].imgs;
}
const field=(id,label,val,placeholder='',rows=0)=>'<label><span class="lab">'+label+'</span>'+(rows?'<textarea data-k="'+id+'" rows="'+rows+'" maxlength="1800" placeholder="'+esc(placeholder)+'">'+esc(val)+'</textarea>':'<input data-k="'+id+'" maxlength="120" value="'+esc(val)+'" placeholder="'+esc(placeholder)+'">')+'</label>';
const choices=(label,key,values,sel)=>'<div><span class="lab">'+label+'</span>'+switcher(key,values,sel)+'</div>';
function side(){
const d=draft(),s=q.s,c=suggest(0,s),p=getplan(d),fx=suggest(2,s);
return '<section class="panel down"><div class="between"><h2>这个场景怎么拍</h2>'+tag(d.plan<0?'场景推荐':'已选拍法')+'</div><div class="between"><b>制作案例</b>'+btn('lib:0','换个案例'+more,'link')+'</div>'+sideitem('open:0:'+c,cases[c].img,cases[c].n,d.ref>=0?'已借用拍法 · 不带原片':'看看这个片子怎么做的')+(d.ref>=0?line(btn('clearref','移除案例拍法','link')):'')+hr+'<div class="between"><b>导演方案</b>'+btn('lib:1','更多方案'+more,'link')+'</div>'+line(sc().styles.concat(d.plan>=0&&!sc().styles.includes(d.plan)?[d.plan]:[]).map(j=>btn('plan:'+j,(p===plans[j]?tick:'')+plans[j].n,'seg'+(p===plans[j]?' on':''))).join(''))+p.beats.map((n,j)=>{const f=d.fx.find(z=>z.at===j);return '<div class="cue"><span class="num">0'+(j+1)+'</span><span class="fill"><b>'+n+'</b><small>'+p.why[j]+'</small>'+(f?btn('open:2:'+f.id,icon('sparkles',13)+effects[f.id].n,'chip')+btn('removefx:'+j,'移除','link'):'')+'</span>'+btn('addfx:'+j,f?'换动效':'+ 动效','link orange')+'</div>'}).join('')+hr+'<div class="between"><b>动效素材库</b>'+btn('lib:2','全部动效'+more,'link')+'</div><div class="trio compact">'+[...new Set([fx,p.fx,...effects.map((x,j)=>x.s.includes(s)?j:-1).filter(n=>n>=0),3,1,4])].slice(0,3).map(j=>tile(2,j,true)).join('')+'</div>'+btn('open:1:'+plans.indexOf(p),'查看「'+p.n+'」的镜头示意'+more,'link')+'</section>';
}
function form(){
const d=draft(),i=q.s,x=sc();
if(i===0)return bread(x.n,'创作首页')+'<div id="module"></div>';
let main=field('text',x.input+(i<2?' <span class="muted">选填</span>':''),d.text,x.hint,i===2?5:i<2?2:0);
if(i>=2)main+=field('extra',['','','参考网址或不能改的内容','想让买家看到什么？','看完只记住一句话，会是什么？'][i],d.extra,['','','例，官网链接、原句必须保留','例，一只手也能开盖','例，回家后，一杯温热的甜'][i],i===4?2:0);
let items=i<2?picker()+(i===1?batchPanel():'')+main:main+picker();items+=miniAssets(d.lastShot??1);
let prefs=choices(x.choice,'mode',x.modes,d.mode);
if(i===2)prefs+=switcher('orig',['保持原稿','允许精简'],d.orig?0:1);
return bread(x.n,'创作首页')+heading(x.question,x.ai,btn('sample',icon('wand-sparkles')+'填入示例','btt'))+(q.msg?'<div style="margin-bottom:14px" aria-live="polite">'+note(esc(q.msg),true)+'</div>':'')+'<div class="desk"><section class="panel down">'+items+prefs+hr+'<div class="between"><b>成片偏好</b>'+btn('more',(d.more?'收起':'改声音和画幅')+icon(d.more?'chevron-up':'chevron-down'),'link')+'</div>'+(d.more?choices('声音','sound',x.sounds,d.sound)+choices('画幅','format',['AI 建议','竖屏 9∶16','横屏 16∶9'],d.format):sub(x.sounds[d.sound]+'　·　'+['AI 建议画幅','竖屏 9∶16','横屏 16∶9'][d.format]))+(q.error?'<div role="alert" class="orange">'+q.error+'</div>':'')+btn('start',(['准备口播净剪','准备旅行选镜','拆稿配画','准备商品演示','准备导演提案'][i])+go,'btt prime wide')+'<small>下一步可核对指令。确认后才调用 Codex 或启动制作。</small></section>'+side()+'</div>';
}
function fillSample(i){
let d=q.drafts[i];d.text=scenes[i].example;d.extra=['','','https://www.goodpace.cn/ · 暂不录收费承诺','通勤时单手开盖，倒置防漏要有实拍','回家后，一杯温热的甜'][i];

}
function choose(i,where='form'){
q.s=i;q.view=where;q.recent=i;q.opened=[i,...q.opened.filter(n=>n!==i)];q.pick=-1;q.step=0;q.at=-1;q.history=[];q.from=where;
}
function library(l,at=-1){
let from=q.view==='detail'||q.view==='library'?q.from:q.view;
q.from=['form','project'].includes(from)?from:'home';q.lib=l;q.view='library';q.at=at;q.filter=linked()?q.s:-1;q.history=[];
}
function open(l,id,jump=false){
const before=q.view;
if(jump){
q.history=q.history||[];
q.history.push({lib:q.lib,id:q.id,step:q.step,tab:q.tab,at:q.at,suggest:q.suggest});
if(q.history.length>7)q.history.shift();
}else{
q.origView=before;q.history=[];
if(before!=='library'){q.from=before;q.filter=-1;q.at=-1}
q.suggest=linked()?q.s:q.filter>=0?q.filter:related(l,id)[0];
}
q.lib=l;q.id=id;q.step=0;q.view='detail';q.tab=l===0?1:0;
const bound=q.drafts[q.suggest].fx.find(f=>f.id===id);
if(l===2&&bound&&q.at<0)q.at=bound.at;
}
function apply(){
const i=q.suggest,d=q.drafts[i],x=libs[q.lib][q.id],l=q.lib;
const place=(id,at)=>{d.fx=d.fx.filter(v=>v.at!==at&&v.id!==id);d.fx.push({id,at})};
if(i===0){
 const ref=l===0?x.n+' · '+plans[x.plan].n:l===1?x.n:x.n;
 const fx=l===2?q.id:l===0&&q.tab?x.fx:-1;
 LLVoice.applyRef(d,ref,fx===0?'keywords':fx===2?'focus':'');
 choose(0);q.msg='已添加风格参考「'+ref+'」。'+(fx>=0&&![0,2].includes(fx)?'此动效仅作参考，不会直接套用。':'');
 return
}
let msg='',to=linked()?q.from:'form',target=0;
if(l===0){
d.ref=q.id;d.plan=x.plan;target=effects[x.fx].at;
if(q.tab)place(x.fx,target);
msg='已借用「'+x.n+'」的拍法，采用「'+plans[x.plan].n+'」'+(q.tab?'，第 '+(target+1)+' 镜加上「'+effects[x.fx].n+'」。':'。');
}else if(l===1){
d.plan=q.id;
if(d.ref>=0&&cases[d.ref].plan!==q.id)d.ref=-1;
msg='已采用「'+x.n+'」，三组镜头已更新。';
}else{
target=q.at<0?x.at:q.at;place(q.id,target);
msg='「'+x.n+'」已放到第 '+(target+1)+' 镜「'+plans[d.plan<0?scenes[i].styles[0]:d.plan].beats[target]+'」。';
}
choose(i,to);q.step=target;q.msg=msg;
if(to==='project'&&d.stage>0)d.stage=1;
}

const bank='ll.creative.drafts.v1',files=scenes.map(()=>[]),saved=LL.read(bank,{}),prior={};
if(Array.isArray(saved.drafts)&&saved.drafts.length===5){q.drafts=saved.drafts;q.opened=saved.opened||[];q.recent=q.opened[0]??-1}
let clearPage,serial=0,rows=[],yxPage=0,yxText='',notice;
const save=()=>{if(!LL.write(bank,{drafts:q.drafts,opened:q.opened}))live.textContent='浏览器存储已满，本次草稿尚未保存。'};
function alertUser(msg){live.textContent=msg;clearTimeout(notice);notice=setTimeout(()=>live.textContent='',4200)}
function strip(){return '<div class="media-strip">'+line('<b>素材管理</b><small>找原片，挑音乐，管理网络出处</small>')+line(['镜寻','音乐库','网络素材','我的收藏'].map((x,j)=>btn('media:'+(j+1),x+more,'medhome')).join(''))+'</div>'}
function reviewMenu(sel){return '<div class="reviewMenu">'+LL.archive.map(x=>btn('case:'+x.id,thumb(x.img)+'<span class="fill"><b>'+x.title+'</b><small>'+x.summary+'</small></span>'+more,x.id===sel?'sel':'')).join('')+'</div>'}
function caseVideo(id){
 const key=['xichun','rise','dive','city',null,'tools',null][id];
 return key?'<video class="refmovie" preload="none" controls playsinline poster="media/'+cases[id].img+'.jpg" src="media/'+key+'.mp4"></video><small>作品片段　·　下方为拍法示意</small>':id===4?btn('case:ferrari','播放两版口播，查看补画面'+go,'btt'):sub('拍法示例 · 以你的实拍为准')
}
function picker(){
 const i=q.s;
 return '<div class="pick down">'+line('<b>'+['口播原片','旅途原片','参考视频','商品实拍','品牌视频'][i]+'</b>'+ (i>1?'<small>选填</small>':''))+
 '<input hidden type="file" id="ll-files" accept="video/*,.mov,.mp4,.m4v,.webm" multiple><input hidden type="file" id="ll-dir" webkitdirectory multiple>'+
 line(btn('file','＋ 选择视频')+(i===0?btn('record','录口播'):'')+(i===1?btn('dir','选择文件夹'):'')+btn('media:1','从镜寻挑选'+more,'link orange'))+
 (files[i].length?line(tag(files[i].length+' 条视频')+esc(files[i].slice(0,2).map(x=>x.name).join('、'))+btn('unsetfiles','清空选择','link'))+sub('已选原片只在当前标签页有效，刷新后请重新选择。'):sub('可先填写需求。使用实拍剪辑时再选择原片。'))+'</div>'
}
let batchPending=false,batchSeconds='10';
function batchPanel(){
 if(!files[1].length)return '';
 const disabled=batchPending?'disabled':'';
 return '<section class="pick down" aria-label="整批自动剪辑">'+
 '<b>从这批原片直接出片</b>'+
 sub('本机按拍摄时间、场景和动作选镜，自动安排节奏、设计转场。审片发现问题后，会自动尝试换镜、重新排片并复查。')+
 '<div id="ll-batch-review"></div>'+
 line('<label class="fill"><span class="lab">目标时长（秒）</span><input id="ll-batch-seconds" type="number" min="3" max="60" step="0.1" required value="'+esc(batchSeconds)+'" '+disabled+'></label>'+btn('batch-auto','整批自动剪辑','btt prime',disabled))+
 sub('支持 3 至 60 秒。仅使用本批已在本机素材库建立索引的原片，不沿用历史选段或下方设置。')+
 '<small role="status" id="ll-batch-status">'+(batchPending?'正在提交，离开本页后可在「我的项目」查看。':'')+'</small></section>';
}
async function startBatch(){
 if(batchPending||q.s!==1||q.view!=='form'||!files[1].length)return;
 const input=page.querySelector('#ll-batch-seconds'),status=page.querySelector('#ll-batch-status');
 if(!input||!status)return;
 if(!LLVideoRead.ready(page.querySelector('#ll-batch-review .llvr-choice')))return;
 if(!input.validity.valid){
  status.textContent='请输入 3 至 60 秒，最多一位小数。';input.focus();return;
 }
 const seconds=input.valueAsNumber,source=files[1],version=serial;
 batchPending=true;
 input.disabled=page.querySelector('[data-a="batch-auto"]').disabled=true;
 status.textContent='正在提交，离开本页后可在「我的项目」查看。';
 let message='';
 try{
  const result=await LL.api('jx-auto',{files:source.map(({name,size})=>({name,size})),seconds});
  if(!result||typeof result.id!=='string'||!/^[a-zA-Z0-9_-]{4,85}$/.test(result.id))throw Error('未收到有效任务编号。');
  if(serial===version&&status.isConnected){act('jx:'+result.id);return}
  message='整批剪辑任务已创建，请到「我的项目」查看。';
 }catch(e){
  message=(e.message||'未能提交整批剪辑。')+' 请先查看「我的项目」，避免重复提交。';
 }finally{
  batchPending=false;
  const current=page.querySelector('#ll-batch-status');
  if(current){
   page.querySelector('#ll-batch-seconds').disabled=page.querySelector('[data-a="batch-auto"]').disabled=false;
   current.textContent=source===files[1]?message:'';
  }
  if(message&&!status.isConnected)alertUser(message);
 }
}
function miniAssets(){
 const d=draft(),p=getplan(d),a=d.assets;
 const selected=[0,1,2,'music'].map((key)=>{
 const item=a[key],idx=key==='music'?2:item?.kind==='link'?3:1;
 if(!item)return '';
 return '<div class="cutnotes">'+line(tag(key==='music'?'配乐':'第 '+(key+1)+' 镜 · '+p.beats[key])+'<b>'+esc(item.title)+'</b>')+sub(esc([item.src,item.kind==='link'?item.sourceUrl:item.start+'–'+item.end+' 秒',item.reason,item.rights,item.kind==='video'?(item.keepAudio?'只换画面，保留原声':'连同现场声换'):''].filter(Boolean).join(' · ')))+line(btn('media:'+idx+':'+(idx===2?0:key),'对照 / 更换','link orange')+btn('unasset:'+key,'移除','link'))+'</div>';
 }).join('');
 return '<div class="down tight"><div class="between"><b>本片选材</b>'+line(btn('smart','按需求找画面','link orange')+btn('media:4','从收藏中选'+more,'link'))+'</div>'+selected+
 line([0,1,2].map(j=>btn('media:1:'+j,(a[j]?'换':'＋')+' 第 '+(j+1)+' 镜','seg')).join('')+btn('media:2',a.music?'换音乐':'＋ 音乐','seg')+btn('media:3','＋ 网络来源','seg'))+
 (Object.values(a).some(x=>x.kind==='video')?btn('mix','用已选原片和声音试剪'+go,'btt dark'):'')+
 (prior[q.s]?btn('undoasset','撤销上次选材调整','link'):'')+
 (d.mapping?line(tag('映序 · 第 '+(d.mapping.at+1)+' 镜')+esc(d.mapping.name)+btn('unmap','移除参考','link')):'')+
 '</div>';
}
function imageQuery(i,j){
 const d=q.drafts[i],main=d.text.trim().replace(/https?:\/\/\S+/g,' ').trim();
 const part=main.split(/[。！？；\n]/).filter(x=>x.trim());
 const visual=['说话的人物近景','旅途风光','电脑屏幕与操作','手部使用商品','产品特写'][i];
 const words=(i===2?(part[j]||part.at(-1)):main)||visual;
 return words.slice(0,70);
}
function materials(){
 return '<div class="flowTop between"><h2>素材管理</h2>'+btn('back','返回'+(q.from==='form'?sc().n:'首页'),'link')+'</div><section class="panel down">'+
 line('<b>用在</b>'+scenes.map((s,j)=>btn('bind:'+j,s.n,'seg'+(q.s===j?' on':''))).join(''))+
 (q.s===0?line('<b>视频用途</b>'+['口播原片 · 整条','补画面 · 选段'].map((n,j)=>btn('slot:'+j,n,'seg'+(Number(q.slot>0)===j?' on':''))).join('')+'<small>配乐单独选择，口播始终保留原声。</small>'):
 line('<b>画面</b>'+getplan(draft()).beats.map((n,j)=>btn('slot:'+j,(j+1)+' · '+n,'seg'+(q.slot===j?' on':''))).join('')+'<small>音乐关联全片</small>'))+
 '<div id="module"></div></section>'
}
function setAsset(k,item){
 const d=draft();prior[q.s]=d.assets;d.assets={...d.assets};
 if(!item)delete d.assets[k];else {const {url,...record}=item;d.assets[k]=record}
}
function mountAssets(box){
 const i=q.s,d=draft(),slot=i===0?Number(q.slot>0):q.slot;
 const target=i===0?(slot?'口播补画面':'整条口播原片'):'';
 const current=i===0?(slot&&d.voice?.broll?{...d.voice.broll,kind:'video'}:null):d.assets[slot];
 const music=i===0?(d.voice?.music?{...d.voice.music,kind:'audio',end:d.voice.music.start+15}:null):d.assets.music;
 return LLAssets.mount(box,{scene:i,shot:slot,targetLabel:target,tab:q.matTab,mode:q.smart?'semantic':'keyword',query:q.smart?imageQuery(i,slot):'',suggestion:imageQuery(i,slot),current,music,
 onUse:item=>{
 if(!box.isConnected)return false;
 if(i===0){
  const msg=LLVoice.linkAsset(d,files[i],slot,item);
  if(msg){choose(i);q.msg=msg;paint(true)}
  return false
 }
 setAsset(item.kind==='audio'?'music':slot,item);choose(i);q.msg=item.kind==='audio'?'配乐已关联本片。':'已关联第 '+(slot+1)+' 镜，保留来源和选取范围。';paint(true);return false},
 onClose:()=>act('back')})
}
function mountCreate(box){
 const d=draft(),i=q.s,p=getplan(d);
 const refs=[d.ref>=0?'拍法参考《'+cases[d.ref].n+'》':'',p.n+'，'+p.beats.map((b,j)=>b+'（'+p.why[j]+'）').join(' → '),...d.fx.map(f=>'第 '+(f.at+1)+' 镜用'+effects[f.id].n),d.mapping?'第 '+(d.mapping.at+1)+' 镜参考映序「'+d.mapping.name+'」':'',i===2?(d.orig?'保持原稿':'允许精简'):'',...Object.keys(d.assets).map(k=>k==='music'?'已自选配乐':'第 '+(+k+1)+' 镜有自选参考')].filter(Boolean).join('。');
 return LLCreate.mount(box,{scene:i,files:files[i],draft:{...d,mode:sc().modes[d.mode],sound:sc().sounds[d.sound],format:['自动','竖屏 9∶16','横屏 16∶9'][d.format]},refs,
 onOpen:j=>act('job:'+j.id),onClose:()=>act('back')})
}
function yxSearch(){
 return '<section class="panel down" style="margin-top:16px"><form class="row" id="yx"><input type="search" aria-label="检索映序" maxlength="85" placeholder="在映序里找更多动效，如粒子、转场、字幕" value="'+esc(yxText)+'"><button type="submit" class="btt dark" style="flex:none">搜索映序</button></form><div id="yx-list"></div></section>';
}
async function findYX(target,n){
 const query=target.querySelector('input').value.trim();yxText=query;yxPage=n;
 const box=page.querySelector('#yx-list');
 box.textContent='正在检索本机映序…';
 try{
 const res=await LL.api('search',{query,page:n});
 if(!box.isConnected||yxPage!==n||query!==yxText)return;
 rows=res.items;
 const ko=linked()?q.s===0:q.filter===0||(q.filter<0&&q.recent===0);
 box.innerHTML=line('<b>找到 '+Number(res.matches)+' 项</b>'+ (n?btn('yxprev','上一页','link'):'')+((n+1)*12<res.matches?btn('yxnext','下一页','link'):'')+sub('作为导演参考，具体使用请核对素材限制。'))+
 '<div class="gallery">'+rows.map((x,j)=>'<div class="down tight">'+(x.preview?'<video controls playsinline preload="none" class="refmovie" poster="'+esc(x.poster||'')+'" src="'+esc(x.preview)+'"></video>':x.poster?'<img alt="" class="refmovie" src="'+esc(x.poster)+'">':'')+'<b>'+esc(x.name)+'</b>'+sub(esc(x.restrictions||x.usage||'无授权说明'))+line(ko?btn('yxuse:'+j+':0','加入口播风格参考','seg'):[0,1,2].map(k=>btn('yxuse:'+j+':'+k,'第 '+(k+1)+' 镜','seg')).join(''))+'</div>').join('')+'</div>';
 }catch(e){box.textContent=e.message}
}
function projects(){
 let local=q.opened.map(i=>sideitem('scene:'+i,cases[defaultRefs[i]].img,scenes[i].n+' · 需求草稿',esc(q.drafts[i].text.slice(0,65)||'继续选择素材和拍法'))).join('');
 for(const [bank,part] of [['ll.storyboards.v3','layers'],['ll.quick.drafts.v1','quick']]){
 const data=LL.read(bank,[]);
 if(Array.isArray(data))local+=data.filter(x=>x?.id).map(x=>{
 const quick=part==='quick',list=(quick?x.clips:x.shots)||[],size=list.length,hold=list.filter(z=>z.hold).length;
 const durations=list.map(z=>Math.max(0,Number(z.seconds)||z.out-z.in||0));
 const dur=x.role==='双片对比'?Math.max(...durations,0):durations.reduce((a,b)=>a+b,0);
 const info=[quick?x.role:'',size+(quick?' 段':' 镜'),Math.round(dur*100)/100+' 秒',hold?hold+' 镜暂缓':'',x.diff?.length?'已改 '+x.diff.length+' 处':'',x.version?'第 '+x.version+' 版':'',quick&&x.assets?.length>(x._media||[]).length?'待关联原片':''].filter(Boolean);
 const title=x.title||x.name||x.clips?.[0]?.source||x.brief?.slice(0,32)||'未命名工程';
 return '<a class="jobline" href="legacy.html#'+part+'-'+encodeURIComponent(x.id)+'">'+tag(quick?'初剪':'分镜')+'<span class="fill"><b>'+esc(title)+'</b><small>'+esc(info.join(' · '))+'</small></span>'+more+'</a>'
 }).join('')
 }
 const annotations=Object.keys(localStorage).filter(k=>k.startsWith('ll.notes.')&&LL.read(k,[]).length).map(k=>{
 const source=k.slice(9),item=LL.archive.find(x=>x.id===source),written=LL.read(k,[]);
 if(!item&&!/^job:[0-9a-f-]{8,40}$/.test(source))return '';
 return btn(item?'case:'+source:source,tag(written.length+' 条意见')+'<span class="fill"><b>'+eTitle(item,source)+'</b><small>'+esc(written[0].note?.slice(0,55))+'</small></span>'+more,'jobline')
}).join('');
function eTitle(item,source){return esc(item?.title||'任务 '+source.slice(4))}
return '<div class="flowTop between"><h2>我的项目</h2>'+btn('home','＋ 新建视频','btt dark')+'</div><div class="desk"><section class="panel down"><div class="between"><h2>本机任务</h2>'+btn('projects','刷新','link')+'</div><div id="queue">读取任务中…</div>'+(annotations?hr+'<h3>已保存的修改意见</h3>'+annotations:'')+'</section><section class="panel down"><h2>继续创作</h2>'+sub('每个场景自动保存一份需求，已生成的分镜和制作任务单独留存。')+(local||'还没有草稿')+hr+'<a href="legacy.html">打开旧版工作区 ↗</a></section></div><div class="between sec"><h2>历史案例</h2><small>保留两版原片</small></div>'+reviewMenu(false)
}
async function loadQueue(box,homeOnly=false){
 if(!box?.isConnected)return;
 const data=await Promise.allSettled([LL.api('info'),LL.api('studio-list'),LL.api('jx-history'),...(window.LLBridge?[LL.api('bridge-list')]:[])]);
 if(!box.isConnected)return;
 const ops=['job','revision','jx','bridge'];
 const running=x=>['running','queued','thinking','waiting','rendering','reviewing','merging'].includes(x.state);
 const target=x=>x.route==='bridge'?(x.source.startsWith('job:')?x.source:'case:'+x.source):x.route+':'+x.id;
 const status=x=>esc(x.route==='bridge'?window.LLBridge.caption(x):LL.labels[x.state]||x.state);
 const jobs=data.flatMap((r,i)=>r.status==='fulfilled'?(r.value.jobs||r.value.items||[]).map(x=>({...x,route:ops[i]})):[])
  .filter(x=>x.route!=='bridge'||LL.archive.some(a=>a.id===x.source)||/^job:[\w-]{4,85}$/.test(x.source))
  .sort((a,b)=>Number(running(b))-Number(running(a))||Number(b.route==='bridge')-Number(a.route==='bridge')||(a.route==='bridge'?0:b.id.localeCompare(a.id)));
 const hot=jobs.find(running);
 const describe=x=>[x.route==='bridge'?(x.mode==='codex'?'Codex 试剪':'本机试剪'):x.route==='revision'?'局部修改':x.route==='jx'?(x.kind==='render'?'镜寻试剪':'镜寻选镜'):x.kind==='koubo'?'口播剪辑':'制作',x.name||x.title||x.query||x.id].join(' · ');
 if(homeOnly){
 if(hot){box.dataset.a=target(hot);box.innerHTML=tag(status(hot))+'<span class="fill"><b>'+esc(describe(hot).slice(0,23))+'</b><small>'+esc(hot.message)+'</small></span>'+more}
 else if(/^(revision|job|jx|case):/.test(box.dataset.a)){box.dataset.a='projects';box.innerHTML='任务已更新 · 查看项目 '+more}
 }else{
 const errors=data.map((x,i)=>x.status==='rejected'?note(['制作','局部修改','镜寻','试剪'][i]+'记录暂不可用 · '+esc(x.reason.message)):'').join('');
 const opened=box.querySelector('details')?.open;
 const cards=jobs.map(x=>btn(target(x),tag(status(x))+'<span class="fill"><b>'+esc(describe(x))+'</b><small>'+esc(x.message||'')+'</small></span>'+more,'jobline'));
 box.innerHTML=errors+(cards.slice(0,9).join('')||sub('暂无制作任务'))+(cards.length>9?'<details '+(opened?'open':'')+'><summary>其余 '+(cards.length-9)+' 项</summary>'+cards.slice(9).join('')+'</details>':'')
 }
 if(hot)setTimeout(()=>loadQueue(box,homeOnly),2200);
}


const route=()=>({home:'',projects:'projects',form:'scene/'+q.s,library:'library/'+q.lib,detail:'detail/'+q.lib+'/'+q.id,materials:'materials/'+q.matTab+'/'+q.s+'/'+q.slot,flow:q.type+'/'+q.key,create:'create/'+q.s,mix:'mix/'+q.s}[q.view]);
function paint(up=false,write=true){
 if(typeof clearPage==='function')clearPage();
 clearPage=null;serial++;
 page.querySelectorAll('video,audio').forEach(x=>x.pause());
 if(write){
 const url='#'+route();
 if(location.hash!==url&&!(url==='#'&&location.hash===''&&!location.search))history.pushState({},'',location.pathname+(url==='#'?'':url));
 }
 save();
 const v=q.view,doing=v==='flow',kind=q.type,key=q.key;
 page.innerHTML=top()+({home,form,library:gallery,detail,projects,materials}[v]?.()??(
 doing?(kind==='case'?'<div class="flowTop between"><h2>对照历史版本 · 让 Codex 试剪</h2>'+btn('projects','我的项目'+more,'link')+'</div>'+reviewMenu(key):bread(({job:'制作进度',revision:'局部修改',jx:'镜寻任务'})[kind],'我的项目'))+'<div id="module"></div>':
 bread(sc().n,'返回修改')+'<div class="panel" id="module"></div>'))+
 '<footer class="between"><span>刘量 · AI 视频剪辑工作台　/　本机版</span>'+line('<a href="http://127.0.0.1:17865/">内容营销中心 ↗</a><a href="pair.html">本机配对</a><a href="legacy.html">旧版工作区 ↗</a>')+'</footer>';
 const el=page.querySelector('#module'),id=serial;
 try{
 if(v==='home')loadQueue(page.querySelector('#latest'),true);
 if(v==='projects')loadQueue(page.querySelector('#queue'));
 if(v==='form'&&q.s===0)clearPage=LLVoice.form(el,{
  d:draft(),files:files[0],save,notify:alertUser,msg:q.msg,illustration:draw(0),
  ref:draft().ref>=0?cases[draft().ref]?.n:draft().plan>=0?plans[draft().plan]?.n:'',
  lib:l=>act('lib:'+l),media:m=>act('media:'+m),open:id=>act('job:'+id)
 });
 const batchReview=page.querySelector('#ll-batch-review');
 if(batchReview)batchReview.append(LLVideoRead.choice());
 if(v==='materials')clearPage=mountAssets(el);
 if(v==='create')clearPage=mountCreate(el);
 if(v==='mix')clearPage=LLMix.mount(el,{scene:q.s,assets:draft().assets,onClose:()=>act('back'),onOpen:id=>act('jx:'+id)});
 if(doing){
  if(kind==='jx')clearPage=LLMix.status(el,{id:key,onClose:()=>act('projects'),onOpen:id=>act('jx:'+id)});
  else clearPage=LLWatch.mount(el,{kind,key,open:act,notify:alertUser})
 }
 }catch(e){if(el)el.textContent='暂时无法打开 · '+e.message;else alertUser(e.message)}
 if(up)window.scrollTo({top:0,behavior:'instant'});
}
function loadHash(){
 const [type,key,n,o]=location.hash.slice(1).split('/');
 const starts={creator:0,voice:0,footage:1,travel:1,director:2,script:2,commerce:3,product:3,brand:4};
 const alias=type||new URLSearchParams(location.search).get('start');
 q.smart=false;
 q.view='home';q.from='home';q.msg='';q.error='';
 const index=(v,len)=>/^\d+$/.test(v)&&Number(v)<len;
 if(['scene','create','mix'].includes(type)&&index(key,5)){choose(+key);if(type!=='scene'&&+key!==0)q.view=type}
 if(Object.hasOwn(starts,alias))choose(starts[alias]);
 if(type==='projects'||alias==='review')q.view='projects';
 if(type==='library'&&index(key,3))library(+key);
 if(type==='detail'&&index(key,3)&&index(n,libs[+key].length))open(+key,+n);
 if(type==='materials')Object.assign(q,{view:'materials',matTab:index(key,5)?+key:1,s:index(n,5)?+n:0,slot:index(o,3)?+o:0});
 if(type==='case'&&LL.archive.some(x=>x.id===key)||['job','revision','jx'].includes(type)&&/^[\w-]{4,85}$/.test(key))Object.assign(q,{view:'flow',type,key});
 paint(true,false);
}
function act(a){
 const [name,u,v]=a.split(':'),k=Number(u),m=Number(v),d=draft(),i=q.s,before=q.view;
 q.error='';q.msg='';
 switch(name){
 case 'smart':case 'media':
 q.smart=name==='smart';
 Object.assign(q,{from:q.view==='form'?'form':'home',matTab:q.smart?1:k,view:'materials',slot:Number.isInteger(m)?m:0});
 if(before!=='form'&&q.recent>=0)q.s=q.recent;
 break;
 case 'bind':q.s=k;break;
 case 'slot':q.slot=k;break;
 case 'unasset':setAsset(u);break;
 case 'undoasset':d.assets=prior[i];delete prior[i];break;
 case 'unmap':delete d.mapping;break;
 case 'mix':q.view='mix';break;
 case 'home':q.view='home';q.from='home';break;
 case 'projects':q.view='projects';break;
 case 'scene':choose(k);break;
 case 'job':case 'revision':case 'case':case 'jx':q.view='flow';q.type=name;q.key=u;break;
 case 'lib':library(k);break;
 case 'addfx':library(2,k);break;
 case 'filter':q.filter=k;break;
 case 'open':open(k,m);break;
 case 'jump':open(k,m,true);break;
 case 'target':q.suggest=k;break;
 case 'at':q.at=k;q.tab=1;break;
 case 'testimg':q.tab=1-q.tab;break;
 case 'beat':q.step=k;break;
 case 'play':{const f=page.querySelector('.screen .fx');if(f){f.getAnimations({subtree:true}).forEach(anim=>{anim.cancel();anim.play()})}return}
 case 'apply':apply();break;
 case 'back':
 if(q.view==='detail'&&q.history?.length){Object.assign(q,q.history.pop());break}
 if(q.view==='detail')q.view=q.origView;
 else if(q.view==='library'||q.view==='materials')q.view=q.from;
 else if(q.view==='create'||q.view==='mix')choose(i);
 else if(q.view==='flow')q.view='projects';
 else q.view='home';
 q.step=0;break;
 case 'file':case 'dir':page.querySelector(name==='file'?'#ll-files':'#ll-dir').click();return;
 case 'record':
 window.llRecord({kind:'camera',onUse:f=>{files[i]=[f];paint();return true}});return;
 case 'batch-auto':startBatch();return;
 case 'unsetfiles':files[i]=[];break;
 case 'sample':if(d.text||d.extra){if(!confirm('用示例替换已填写的文字？已选素材会保留。'))return}fillSample(i);q.msg='已填入示例文字，可继续改写。';break;
 case 'plan':d.plan=k;if(d.ref>=0&&cases[d.ref].plan!==k)d.ref=-1;break;
 case 'clearref':if(d.ref>=0&&d.plan===cases[d.ref].plan)d.plan=-1;d.ref=-1;q.msg='已恢复场景推荐拍法。';break;
 case 'removefx':d.fx=d.fx.filter(z=>z.at!==k);break;
 case 'mode':case 'sound':case 'format':d[name]=k;if(i===1&&name==='mode'&&k===2)d.sound=2;break;
 case 'orig':d.orig=k===0;break;
 case 'more':d.more=!d.more;break;
 case 'yxnext':case 'yxprev':findYX(page.querySelector('#yx'),yxPage+(name==='yxnext'?1:-1));return;
 case 'yxuse':{
 const target=linked()?q.s:q.filter<0?(q.recent<0?2:q.recent):q.filter;
 const r=rows[k];
 if(!linked()&&!confirm(target===0?'将这项动效加入口播风格参考？':'关联到「'+scenes[target].n+'」第 '+(m+1)+' 镜？可在上方切换场景。'))return;
 if(target===0){choose(0);LLVoice.applyRef(draft(),r.name);q.msg='已加入映序风格参考，实际成片以选定的字幕样式为准。';break}
 choose(target);draft().mapping={at:m,id:r.id,name:r.name};q.msg='已加入映序参考。';break}
 case 'start':
 if(i===0){choose(0);break}
 if(i>=2&&!d.text.trim()){q.error=['','','请粘贴文案。','请填商品名或链接。','请填品牌或产品名。'][i];break}
 if(i<2&&!files[i].length&&Object.values(d.assets).some(x=>x.kind==='video'))q.view='mix';
 else q.view='create';
 break;
 default:return;
 }
 paint(q.view!==before||['jump','case','back'].includes(name));
}
page.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)act(b.dataset.a)});
page.addEventListener('input',e=>{if(e.target.id==='ll-batch-seconds')batchSeconds=e.target.value;if(['text','extra'].includes(e.target.dataset.k)){draft()[e.target.dataset.k]=e.target.value;save()}});
page.addEventListener('change',e=>{
 if(e.target.dataset.toggle==='match')q.tab=e.target.checked?1:0;
 if(e.target.type==='file'&&['ll-dir','ll-files'].includes(e.target.id)){
 const f=Array.from(e.target.files).filter(x=>x.size>0&&!x.name.startsWith('.')&&(/^video\//.test(x.type)||/\.(mp4|mov|webm|m4v)$/i.test(x.name)));
 if(!f.length){alertUser('没有选到可用视频。');return}
 files[q.s]=f;paint();
 }
});
page.addEventListener('submit',e=>{if(e.target.id==='yx'){e.preventDefault();findYX(e.target,0)}});
window.addEventListener('popstate',loadHash);
loadHash();
})();


/*LLSWITCH3*/
;(()=>{
 if(window.top!==window||window.__llLocalNav)return
 const {products,snapshot,stamp}={"products": [{"id": "jx", "port": 17864, "name": "刘量 · AI 视频素材管理工作台", "url": "http://127.0.0.1:17864/"}, {"id": "yx", "port": 8765, "name": "刘量 · AI 导演与特效工作台", "url": "http://127.0.0.1:8765/library/director"}, {"id": "edit", "port": 8867, "name": "刘量 · AI 视频剪辑工作台", "url": "http://127.0.0.1:8867/"}, {"id": "tw", "port": 17638, "name": "刘量 · AI 图文运营工作台", "url": "http://127.0.0.1:17638/"}, {"id": "cutskills", "port": 17867, "name": "刘量 · AI 视频创作技能库", "url": "http://127.0.0.1:17867/"}, {"id": "red", "port": 8795, "name": "刘量 · AI 市场调研工作台（免费版）", "url": "http://127.0.0.1:8795/"}, {"id": "pro", "port": 8793, "name": "刘量 · AI 获客雷达工作台（专业版）", "url": "http://127.0.0.1:8793/"}, {"id": "brand", "port": 8794, "name": "刘量 · AI 品牌洞察工作台", "url": "http://127.0.0.1:8794/"}], "snapshot": {"yx": "busy", "tw": "online", "jx": "online", "brand": "online", "pro": "online", "red": "online", "edit": "online", "cutskills": "online"}, "stamp": "12-23 23:35"}
 const current=products.find(p=>p.port===Number(location.port))
 if(!current)return
 window.__llLocalNav=true
 const home='http://127.0.0.1:17865/'
 function mount(){
  const native=document.querySelector('ll-studio-bar')?.shadowRoot
  const edit=document.querySelector('.nav .brand')
  const target=native?.querySelector('.identity')||edit
  if(target?.querySelector('ll-workbench-switch'))return
  if(!target&&document.querySelector('ll-workbench-switch'))return
  const host=document.createElement('ll-workbench-switch')
  if(target){
   if(edit===target){edit.replaceWith(host);host.setAttribute('compact','')}
   else target.replaceChildren(host)
  }else{host.setAttribute('standalone','');document.body.prepend(host)}
  const ui=host.attachShadow({mode:'open'})
  const sheet=new CSSStyleSheet()
  sheet.replaceSync(`
   :host{display:block;min-width:0;max-width:100%;font:14px/1.4 system-ui,sans-serif;color:var(--ll-ink,#24232a);--bg:var(--ll-surface,#fff);--accent:#bd390f}
   :host([standalone]){position:sticky;top:0;z-index:500;background:var(--bg);padding:7px 16px}
   :host([compact]){max-width:min(40vw,390px)}
   *{box-sizing:border-box}a,button{font:inherit;text-align:left;color:inherit;text-decoration:none;border:0;background:none;cursor:pointer}
   .bar,button,a{display:flex;align-items:center;gap:9px}.bar>a{white-space:nowrap;font-weight:750}
   button{padding:4px 6px;min-width:0;font-weight:650;line-height:1.25;border-radius:6px}
   button span{overflow-wrap:anywhere}button b{font-size:15px}
   section{position:fixed;inset:auto;left:12px;top:var(--top,60px);width:min(550px,calc(100vw - 24px));max-height:calc(100dvh - var(--top,60px) - 12px);overflow:auto;overscroll-behavior:contain;margin:0;padding:9px;background:var(--bg);color:inherit;border:1px solid #8b879447;border-radius:14px;box-shadow:0 12px 42px #24203024;z-index:2147483646}
   section a{padding:11px 12px;justify-content:space-between;border-radius:8px;line-height:1.5}
   section small{white-space:nowrap;font-size:12px;opacity:.8}a:hover,button:hover,[aria-current]{background:#e55a2015;color:var(--accent)}
   a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
   footer{font-size:12px;padding:9px 12px;opacity:.75}
   @media(max-width:760px){.bar>a{display:none}.bar{gap:0}button{font-size:12px;padding:2px;gap:4px}:host([compact]){max-width:64vw}}
  `)
  ui.adoptedStyleSheets=[sheet]
  const dark=()=>{const isDark=document.documentElement.dataset.llTheme==='dark'||document.documentElement.dataset.theme==='dark';host.style.setProperty('--accent',isDark?'#ffad87':'#b6370d');host.style.setProperty('--bg',isDark?'#25252b':'#fff');host.style.color=isDark?'#f9f8f7':'#24232a'}
  dark();new MutationObserver(dark).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-ll-theme']})
  ui.innerHTML='<div class="bar"><a href="'+home+'">刘量 Studio</a><button type="button" aria-expanded="false" aria-controls="destinations"><span></span><b aria-hidden="true">⌄</b></button></div><section id="destinations" aria-label="切换工作台" popover="auto"><a href="'+home+'">首页 · 刘量 Studio</a></section>'
  const btn=ui.querySelector('button'),list=ui.querySelector('section')
  btn.querySelector('span').textContent=current.name
  btn.setAttribute('aria-label',current.name+'，切换工作台')
  btn.title='切换工作台'
  const states={}
  for(const p of products){
   const a=document.createElement('a');a.href=p.url;a.textContent=p.name
   if(p.id===current.id)a.setAttribute('aria-current','page')
   const lab=document.createElement('small');states[p.id]=lab;a.append(lab);list.append(a)
  }
  const note=document.createElement('footer');list.append(note)
  const show=(values,when)=>{
   for(const p of products)states[p.id].textContent=(p.id===current.id?'当前 · ':'')+({online:'运行中',offline:'未启动',busy:'检查中',missing:'未安装'})[values[p.id]]
   note.textContent=when
  }
  const nativePopover=!!list.showPopover
  if(!nativePopover)list.hidden=true
  const close=()=>{if(nativePopover)list.hidePopover();else list.hidden=true;btn.setAttribute('aria-expanded','false')}
  const place=()=>list.style.setProperty('--top',Math.max(8,Math.min(innerHeight*.5,btn.getBoundingClientRect().bottom+8))+'px')
  list.ontoggle=e=>btn.setAttribute('aria-expanded',String(e.newState==='open'))
  btn.onclick=async()=>{
   if(btn.getAttribute('aria-expanded')==='true')return close()
   place();btn.setAttribute('aria-expanded','true')
   if(nativePopover)list.showPopover();else list.hidden=false
   show(snapshot,'最近核对时间 '+stamp)
   try{const r=await fetch('/__ll_workbench_status',{cache:'no-store'});if(r.ok){const data=await r.json();if(data.states)show(data.states,'本机服务状态 · '+new Date().toLocaleTimeString())}}catch{}
  }
  ui.onkeydown=e=>{
   if(e.key==='Escape'){close();btn.focus()}
   if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();if(btn.getAttribute('aria-expanded')!=='true')btn.click()
    const links=[...list.querySelectorAll('a')],i=links.indexOf(ui.activeElement)
    links[(i+(e.key==='ArrowDown'?1:i<0?0:-1)+links.length)%links.length].focus()
   }
  }
  addEventListener('resize',place)
  if(!nativePopover)document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(host))close()})
 }
 function init(){
  document.title=current.name
  mount()
  if(current.id==='edit'){
   const root=document.querySelector('#ll-stage')
   if(root)new MutationObserver(()=>{if(root.querySelector('.nav .brand'))mount()}).observe(root,{childList:true,subtree:true})
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0));else setTimeout(init,0)
})()

/*ENDLLSWITCH3*/
