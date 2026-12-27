'use strict'
const $=q=>document.querySelector(q)
const tasks={
 'liuliang-product-ad':['刘量 · AI 品牌产品广告片制作技能','品牌 · 产品','让包装和动作讲清卖点','把正标放上三维罐身，按分镜控制角度，让开盖声落在动作发生的那一帧。',['核对正标、实物比例和使用方式，列出需要实拍的动作。','用正标渲染圆罐或纸盒的转台镜头，检查反光和字标。','把实拍动作与包装镜头接起来，按帧加物声，再核验成片。'],'请用我提供的包装正标和实拍镜头制作产品广告。先核对商标与实物比例，列出镜头帧数、运动和声音落点。用三维渲染制作转台镜头，合成后逐帧核验并列明待人工复听的接缝。'],
 'liuliang-koubo-edit':['刘量 · AI 真人口播视频精剪技能','剪辑 · 对白','把停顿剪短，把原声留下','用原话定位剪口，先把话听顺，再决定哪里补画面。',['在转写里圈出要保留的原句，标好入点与出点。','删掉口误和重说，给吸气与语气转折留出时间。','锁定对白，再补产品画面。回听剪口，检查口型和字幕。'],'保留原声，标出重说、口误和过长停顿，先给出带时间码的净剪清单。不要改写原话。'],
 'liuliang-vlog':['刘量 · AI 旅行 Vlog 剪辑技能','实拍 · 叙事','让一天的行程有起伏','把出发、途中发现和人物反应串在一起，用现场声衔接地点。',['先按地点分组，选一个最能代表旅程的动作开场。','用全景交代位置，用近景接住人物反应，保留环境声。','沿动作方向接镜头，在目的地留下结尾和回望。'],'按地点和人物反应整理原片。列出开场、转场和结尾的镜头，标明哪些地方保留现场声。'],
 'liuliang-film':['刘量 · AI 电影感短片制作技能','导演 · 分镜','先把故事变成镜头','从情绪转折出发，确定景别、运动和声音，再安排镜头顺序。',['写清人物此刻要什么，找出改变局面的动作。','用远景、人物和细节分镜，保持视线和运动方向连贯。','把场景声和音乐转折放进分镜，核对每一镜的时长。'],'请拆成可拍摄的分镜，列出景别、动作、运动方向、时长和声音提示。说明相邻镜头怎样衔接。'],
 'liuliang-review':['刘量 · AI 视频独立审片与返修复审技能','交付 · 复核','按时间码定位返修点','对照原片和交付要求，从声音、画面和字幕三个方向检查。',['先记录锁定轨、目标画幅和本次要求修改的范围。','沿时间线对照新版和旧版，回听每处剪口，确认没有改动其他段落。','按严重程度列出时间码、证据与建议，标明尚未核实的部分。'],'请独立审片，按时间码列出对白、剪口、字幕和画面问题，给出证据与复核结论。不要修改文件。'],
 'liuliang-koubo':['刘量 · AI 真人口播脚本创作技能','前期 · 脚本','把观点写成能说出口的话','先找观众在意的问题，再把观点写成短句和能拍的动作。',['从观众的问题切入，开头先安排一个可见的动作。','按呼吸拆短句，把抽象判断换成例子。','逐句朗读，检查用词、数字、字幕和停顿位置。'],'为这段内容写一份可录制的真人口播稿。先给开场，再按短句标注停顿和可拍画面。'],
 'video-edit-review':['刘量 · AI 视频剪辑交付预检技能（旧版）','交付 · 预检','交片前先查漏项','按交付清单核对文件、时长和音画规格，疑问留给人工复核。',['对照约定，列出需要交付的版本和素材。','核对轨道、画幅、字幕和时长，定位待检查片段。','区分可直接验证的结果与需要人工回看的判断。'],'请先预检交付规格和声画轨道，再整理需要逐帧检查的时间段。保留原片。'],
 'project-vlog-editor':['刘量 · AI 项目纪实视频剪辑技能','叙事 · 纪实','用现场镜头讲清项目过程','保留现场证据和关键进度，让观众看清发生了什么。',['按阶段梳理素材和真实发生顺序。','优先保留关键变化和参与者的现场反应。','复核事实、时间顺序与说明文字。'],'按项目推进过程编排一版纪实剪辑，列出素材缺口和时间码。'],
 'liuliang-video-direction':['刘量 · AI 视频导演与视听审片技能','选镜 · 视听验收','找出动作没落稳、声音突然变响的那一秒','对照本次文件的画面和原声，按时码列出要重剪的片段。文件变化后重新验收。',['检查选段中主体动作、环境声和台词。','在剪口前后加密复看，核对动作与声音的落点。','核验整片的画面和声音是否有遗漏，保留本版审片记录。'],'请按原速审片，逐项指出具体时码、实际所见所听和修正建议。只审片，不发布。'],
 'bb-video':['BB Video · 纯代码视频画风技能（第三方 · MIT）','画风 · 纯代码成片','用代码画出讲解片和宣传片','上游开源技能，49 种画风；每帧由代码绘制，在 Chrome 里逐帧出图，音效与配乐由代码合成，ffmpeg 合成 MP4。',['先选一个画风，读对应的 STYLE.md，再写画面和分镜。','讲解片先写 brief.md，再按配音逐词时间轴排画面；宣传片按拍点排画面与配乐。','用 --check 检查越界、阅读时间和画面文字来源，再渲染并核对成片。'],'请用 BB Video 技能，选一个适合的画风，把这个主题做成一条纯代码视频。先给出画风选择理由和分镜，再生成工程、画面和声音。渲染后检查，并说明配音、配乐和音效的来源。'],
 'liuliang-3d-modeler':['AI 三维建模师','数字员工 · 三维产品资产','用一张产品图制作三维模型','将照片交给腾讯混元生成白模，或提供已有 GLB 在本机渲染。交付三维模型、静帧和 Blender 工程。',['准备单张产品照，有白模时同时提供 GLB。','安装 Blender 和栗子老师的材质 Skill。云端建模还需要 TokenHub 账号和积分。','核对模型轮廓、比例与材质。工作台可复用已有白模换材质。'],'请根据这张产品图制作三维模型，按原图还原材质，交付 GLB、渲染图和 Blender 工程。'],
}
const roleInputs={
  "liuliang-copy-review": "原稿文件或待审文字",
  "liuliang-product-director": "产品图、品牌和型号",
  "liuliang-reel": "参考片与新主题",
  "liuliang-text-to-video": "定稿、本人原声和素材目录"
}
Object.assign(tasks,{
  "liuliang-copy-review": [
    "文案审核",
    "数字员工 · 文案审核员",
    "逐句解释这段文案哪里值得改",
    "把待审稿、目标受众和发布场景放在一起，分开判断类型与实际表现。",
    [
      "保留原稿，指出开头吸引观众的具体句子。",
      "找出故事里出乎意料的变化，核对事实依据。",
      "检查结尾的行动指令，按原句列出建议。"
    ],
    "请分开评估情绪钩子、反常识故事和具体指令，逐项引用原句，给出类型优先级、原稿等级和修改建议，保留原稿。"
  ],
  "liuliang-product-director": [
    "产品导演",
    "数字员工 · 产品导演",
    "把卖点设计成能拍出来的动作",
    "依据实物图和产品资料，安排场景、灯光和机位。离线模板支持 10 个品类，联网调研另需授权。",
    [
      "准备品牌、型号与可核对的官方资料。",
      "为每项卖点确定动作、观察角度和镜头落点。",
      "列出拍摄顺序和还需确认的结构细节。"
    ],
    "依据这款茶壶的实物图和我提供的规格，设计 30 秒产品分镜。写出每镜的动作、机位、光线与卖点依据，把看不清的结构列为待核实项。"
  ],
  "liuliang-reel": [
    "样片拍法分析",
    "数字员工 · 视频导演",
    "为新主题重排样片的镜头节奏",
    "在品牌、产品、剧情、旅行、口播五类规则中选择适合的拍法，为新素材设计分镜。",
    [
      "确定新主题、片长和可用素材。",
      "分析样片的镜头运动、动作和声音衔接。",
      "根据原片内容重排每段时长，列出需要补拍的镜头。"
    ],
    "用产品演示的拍法，为这把茶壶编排 30 秒横版分镜，依次展示握持、开盖和出水。按镜头列动作、景别、声音和剪点。"
  ],
  "liuliang-text-to-video": [
    "锁稿配画面",
    "数字员工 · 动效设计师",
    "按定稿和本人原声逐句选镜",
    "保留原文和自然停顿，先整理录音单，再依照实际配音时长编排画面。",
    [
      "准备定稿、原声和本次有权使用的在册素材。",
      "逐句标出画面动作、素材编号、入出点与声音落点。",
      "输出导演表与缺口清单，交给统一视频制作入口。"
    ],
    "保持定稿原文和自然停顿，逐句匹配在册画面。输出横版导演表，列出镜头动作、素材编号、声音落点与缺失素材。"
  ]
})
let current='',counts={},version=0
const compact=matchMedia('(max-width:560px)')
compact.addEventListener('change',()=>{if(current)draw()})
function drawProduct(g,dark,stacked){
 const round=(x,y,w,h,r,color)=>{
  g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()
 }
 const oval=(x,y,w,h,color)=>{
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill()
 }
 const ink='#32243f',plum='#59416e',paper='#fff1d6',copper='#dc813e'
 const label=(x,y,w,h)=>{
  round(x,y,w,h,5,paper)
  oval(x+w/2,y+h*.36,h*.19,h*.19,copper)
  oval(x+w/2+h*.07,y+h*.31,h*.13,h*.13,paper)
  round(x+w*.23,y+h*.68,w*.54,h*.06,3,ink)
  round(x+w*.34,y+h*.81,w*.32,h*.035,2,plum)
 }
 const jar=(x,y,turn,lift)=>{
  oval(x+9,y+142,100,14,'#3b23452b')
  const tint=g.createLinearGradient(x-85,y,x+85,y)
  ;[ink,plum,'#9274a4',plum,ink].forEach((color,i)=>tint.addColorStop(i/4,color))
  round(x-85,y,170,141,26,tint)
  oval(x,y,70,9,ink)
  label(x-58+turn,y+24,116-Math.abs(turn),97)
  round(x-78,y-32-lift,156,34,10,copper)
  oval(x,y-31-lift,78,10,'#ffca82')
 }
 g.save()
 const stages=['包装正标','转台镜头','开盖拟音','片尾定格']
 stages.forEach((text,i)=>{
  g.save();g.translate(23+(stacked?i%2:i)*352,20+(stacked&&i>=2?320:0))
  round(0,0,338,233,16,['#f4d8b2','#ded0f0','#f3c9bb','#f8dbaf'][i])
  g.fillStyle=ink;g.font='600 25px sans-serif';g.fillText('0'+(i+1),18,37)
  if(!i)label(72,36,194,162)
  if(i===1)jar(169,69,-18,0)
  if(i===2){
   g.save();g.translate(57,48);g.scale(.82,.82);jar(125,66,0,69);g.restore()
   for(let j=0;j<8;j++){
    const h=[9,17,30,53,28,18,11,6][j]
    round(246+j*9,75-h/2,5,h,3,ink)
   }
  }
  if(i===3){
   oval(168,124,105,105,'#fff0d2')
   g.save();g.translate(42,41);g.scale(.82,.82);jar(150,61,0,0);g.restore()
  }
  g.fillStyle=dark?'#eee9e4':'#413c37';g.font='600 38px sans-serif';g.textAlign='center'
  g.fillText(text,169,292);g.restore()
 })
 g.restore()
}
function draw(){
 const c=$('canvas')
 c.hidden=current==='liuliang-3d-modeler'||!!roleInputs[current]
 if(c.hidden)return
 const product=current==='liuliang-product-ad'
 const stacked=product&&compact.matches
 c.width=stacked?736:1440
 c.height=stacked?660:340
 const g=c.getContext('2d')
 c.setAttribute('aria-label',product?'镜头示意，包装正标、转台镜头、开盖拟音与片尾定格':'剪辑节奏示意图')
 const dark=document.documentElement.dataset.llTheme==='dark'
 g.fillStyle=dark?'#292727':'#f4f1ed';g.fillRect(0,0,c.width,c.height)
 if(product)return drawProduct(g,dark,stacked)
 const mode=Object.keys(tasks).filter(k=>k!=='liuliang-product-ad').indexOf(current)
 const labels=['原声净剪','旅行叙事','分镜节奏','版本对照','口播短句','交片预检','纪实段落','视听复查','画风成片']
 g.fillStyle=dark?'#eee9e4':'#413c37';g.font='600 28px sans-serif';g.fillText(labels[mode]+'  /  节奏示意',34,48)
 const blocks=[['原声','停顿','保留对白','口误','下一句'],['出发','环境','人物反应','细节','到达'],['远景','推进','特写','反应','空镜'],['原片','剪口','保留','补画面','复核'],['开头','停顿','例子','解释','收尾'],['画幅','音轨','字幕','时长','片尾'],['开始','过程','变化','结果','回看'],['原片','动作','剪口','原声','复查'],['选画风','写画面','配音','核验','交付']][mode]
 let x=36
 const lengths=[[340,150,410,142,296],[182,246,390,284,236],[328,272,151,251,336],[317,150,386,265,220],[328,272,151,251,336]][mode===8?4:mode%4]
 for(let i=0;i<5;i++){
  let w=lengths[i]
  const mark=mode===0&&[1,3].includes(i)
  g.fillStyle=mark?'#e1deda':['#f8bf82','#ffdaac','#becfee','#ecd2ec','#cfc6f2'][i]
  g.beginPath();g.roundRect(x,78,w,97,10);g.fill()
  g.fillStyle='#373336';g.fillText(blocks[i],x+17,139)
  if(mark){g.strokeStyle='#a54013';g.lineWidth=3;g.beginPath();g.moveTo(x+12,127);g.lineTo(x+w-12,127);g.stroke()}
  for(let j=0;j<w/7;j++){
   const h=mark?5:14+Math.abs(Math.sin(j*.8)*Math.sin(.21*j+mode)*81)
   g.fillStyle=mark?'#a49993':dark?'#c9acd9':'#77628e';g.fillRect(x+j*7,248-h/2,4,h)
  }
  x+=w+8
 }
 g.fillStyle=dark?'#ffb46a':'#bf5216';g.fillRect(38+lengths[0],62,4,250)
}
function tab(t){
 document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===t);b.setAttribute('aria-pressed',b.dataset.tab===t);$('#'+b.dataset.tab).hidden=b.dataset.tab!==t})
}
async function select(k){
 const req=++version
 current=k
 const [label,type,title,intro,points,brief]=tasks[k]
 $('#detail').hidden=false
 $('#type').textContent=type
 $('h2').textContent=title
 $('#intro').textContent=intro
 $('#count').textContent=counts[k]+' 个文件 · MIT'
 $('ol').replaceChildren(...points.map(t=>{const li=document.createElement('li');li.textContent=t;return li}))
 $('#sixModel').textContent=JSON.stringify({
  genre:label,goal:'',script:'',cuts:[],events:[],regions:[[0,0,1,1]],
  sources:[{path:'',start:null,seconds:null,at:null,intent:''}],
  tracks:{voice:'',music:'',ambience:'',sfx:''}
 },null,2)
 const projectLink=$('#sixBlank')
 if(projectLink.href.startsWith('blob:'))URL.revokeObjectURL(projectLink.href)
 projectLink.href=URL.createObjectURL(new Blob([$('#sixModel').textContent],{type:'application/json'}))
 const modeling=k==='liuliang-3d-modeler'
 const planned=!!roleInputs[k]
 const taskName=planned?'任务':modeling?'建模':'剪辑'
 $('[data-tab=six]').hidden=modeling||planned
 $('[data-tab=guide]').textContent=planned?'使用方法':modeling?'建模方法':'剪辑方法'
 $('#clip').parentElement.firstChild.textContent=planned?'任务资料':'素材名称或项目目录'
 $('#clip').placeholder=planned?roleInputs[k]:modeling?'产品照片或白模所在目录':'例如  周末旅行原片'
 $('#brief').parentElement.firstChild.textContent=taskName+'要求'
 $('#copy').textContent=planned?'复制调用指令':'复制'+taskName+'任务'
 $('#brief').value=(modeling||planned)?brief:brief+'\n先核实本次授权。选段查原片画面和声音，正式交片提交项目清单和实际分轨，执行独立盲审、目标复核、局部复看、跨段检查。返修后对照并复审。证据不完整时仅留未审稿，不发布。'
 if(llDemo){
  const kind=k==='liuliang-vlog'?'旅行':k==='liuliang-koubo-edit'?'真人口播':''
  const saved=JSON.parse(localStorage.getItem(llKey+'.tasks')||'{}')[k]
  const goal=kind==='旅行'?'对照原件复核积水农田的描述。':'检查 4.53–5.24 秒手势超出画面的问题。'
  if(kind)$('#brief').value=goal+'\n历史复审 · '+JSON.stringify(llCases[kind])+'\n'+$('#brief').value
  if(saved!==undefined)$('#brief').value=saved
 }
 $('#get').href='/download/'+k
 $('#where').textContent='~/.agents/skills/'+k+'/SKILL.md'
 $('#source').textContent='正在读取…'

 $('#package').textContent=''
 $('#manualCopy').hidden=true
 $('#msg').textContent=''
 $('#source').scrollTop=0
 for(const b of document.querySelectorAll('nav button')){b.classList.toggle('active',b.dataset.key===k);b.setAttribute('aria-pressed',b.dataset.key===k)}
 const active=$('nav button.active'),nav=active.parentElement
 if(nav.scrollHeight>nav.clientHeight){
  const rect=active.getBoundingClientRect(),bounds=nav.getBoundingClientRect()
  if(rect.top<bounds.top||rect.bottom>bounds.bottom)nav.scrollTop+=rect.top-bounds.top-(bounds.height-rect.height)/2
 }
 if(nav.scrollWidth>nav.clientWidth){
  const rect=active.getBoundingClientRect(),bounds=nav.getBoundingClientRect()
  if(rect.left<bounds.left||rect.right>bounds.right)nav.scrollLeft+=rect.left-bounds.left-(bounds.width-rect.width)/2
 }
 tab('guide');draw()
 const r=await fetch('/source/'+k)
 const text=r.ok?await r.text():'文件校验失败，请用原始技能包修复。'
 if(req===version)$('#source').textContent=text
}
$('#copy').onclick=async()=>{
 const prompt='$'+current+' '+($('#clip').value.trim()||'当前项目')+'\n'+$('#brief').value
 try{await navigator.clipboard.writeText(prompt);$('#msg').textContent='已复制'}catch{const box=$('#manualCopy');box.hidden=false;box.value=prompt;box.select();$('#msg').textContent='请复制下方已选中的完整任务'}
}
$('#help').onclick=()=>$('#install').scrollIntoView({block:'nearest'})
$('#get').onclick=()=>{$('#package').textContent='已请求下载 '+current+'.zip'}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
document.addEventListener('llstudio:theme',()=>{if(current)draw()})

const llKey='ll.sandbox.cutskills',llDemo=localStorage.getItem(llKey)!=='personal'
function llBar(reset,extra=''){
 const b=document.getElementById('ll-seed')||document.body.insertBefore(document.createElement('div'),document.body.firstChild)
 b.style.cssText='padding:10px;display:flex;gap:9px;flex-wrap:wrap;align-items:center;font:14px system-ui;position:relative;z-index:5;flex:none;grid-column:1/-1'
 b.innerHTML=(llDemo?'脱敏演示 · 修改仅保存在本机 <button type="button" id="ll-reset">恢复演示数据</button>':'个人空间')+'<button type="button" id="ll-mode">'+(llDemo?'使用我的数据':'体验演示数据')+'</button>'+(llDemo?extra:'')
 b.querySelector('#ll-mode').onclick=()=>{localStorage.setItem(llKey,llDemo?'personal':'demo');location.reload()}
 if(llDemo)b.querySelector('#ll-reset').onclick=async e=>{try{await reset();location.reload()}catch(err){e.target.textContent='恢复失败 · 重试'}}
}

const llCases={"旅行": {"片段秒数": 6.8, "盲审读取窗": 5, "对照审片读取窗": 9, "结果": "通过"}, "真人口播": {"片段秒数": 9.4, "盲审读取窗": 8, "对照审片读取窗": 17, "结果": "退回"}}
llBar(()=>{localStorage.removeItem(llKey+'.tasks');history.replaceState(null,'',location.pathname)},'<button id="ll-talk">口播返修任务</button><button id="ll-travel">旅行复审任务</button>')
if(llDemo){
 document.getElementById('ll-talk').onclick=()=>select('liuliang-koubo-edit')
 document.getElementById('ll-travel').onclick=()=>select('liuliang-vlog')
 $('#brief').addEventListener('input',()=>{
  const stored=JSON.parse(localStorage.getItem(llKey+'.tasks')||'{}')
  stored[current]=$('#brief').value;localStorage.setItem(llKey+'.tasks',JSON.stringify(stored))
 })
}
async function boot(){
 counts=await (await fetch('/skills')).json()
 const ids=['liuliang-koubo',...Object.keys(roleInputs),'liuliang-koubo-edit','liuliang-vlog','project-vlog-editor','liuliang-film','liuliang-product-ad','liuliang-3d-modeler','liuliang-review','liuliang-video-direction','video-edit-review'].filter(id=>counts[id])
 $('#legacy').hidden=!ids.includes('video-edit-review')
 ids.forEach((id,i)=>{
  const b=document.createElement('button')
  b.dataset.key=id;b.innerHTML='<small>'+String(i+1).padStart(2,'0')+'</small>'+tasks[id][0]
  b.onclick=()=>{history.replaceState(null,'','#'+id);select(id)}
  if(id==='video-edit-review'){
   b.textContent='旧版剪辑预检'
   $('#legacy nav').append(b)
  }else $('nav').append(b)
 })
 if(!ids.length)throw Error()
 await select(ids.includes(location.hash.slice(1))?location.hash.slice(1):ids.includes('liuliang-koubo-edit')?'liuliang-koubo-edit':ids[0])
}
boot().catch(()=>$('#error').textContent='读取失败，请确认本机服务已运行并保留完整技能目录。')

;;(()=>{
const [id,steps,example]=["cutskills", ["先选择片型，下载技能并放入页面列出的技能目录。", "指定获准使用的本机素材路径，编辑任务目标。", "复制任务给已配置的 Agent，核对视听依赖及审片结果。"], "选择真实初剪与返修参数，写入任务要求。"]
const demo=localStorage.getItem('ll.sandbox.'+id)!=='personal'
const key='ll.guide.v3.'+id+(demo?'.example':'.own')
const root=document.getElementById('ll-seed')||document.body.prepend(document.createElement('section'))||document.body.firstChild
const box=document.createElement('section')
box.style.cssText='padding:12px;line-height:1.65;width:100%;box-sizing:border-box;flex-basis:100%;grid-column:1/-1;overflow-wrap:anywhere'
root.append(box)
function add(tag,text,click){
 const node=document.createElement(tag);node.textContent=text
 if(click){node.type='button';node.onclick=click;node.style.cssText='margin:5px;padding:6px 12px;cursor:pointer;border:1px solid #bbb;border-radius:6px;color:inherit;background:transparent'}
 box.append(node);return node
}
let step=Number(localStorage.getItem(key)||0)
function go(n){step=n;localStorage.setItem(key,String(n));draw()}
function draw(){
 box.replaceChildren()
 if(step>=steps.length){add('button','重新查看接入指南',()=>go(0));return}
 add('strong',demo?'演示空间 · '+example:'接入我的数据 · '+(step+1)+' / '+steps.length)
 if(demo)add('button','切换到个人空间',()=>document.getElementById('ll-mode')?.click())
 else{
 add('p',steps[step])
 if(step)add('button','上一步',()=>go(step-1))
 add('button',step===steps.length-1?'完成阅读':'下一步',()=>go(step+1))
 }
 add('button','收起指南',()=>go(steps.length))
 const a=add('a','联系刘量定制接入');a.href='https://llmseeding.cn/';a.target='_blank';a.rel='noopener noreferrer'
}
draw()

if(demo)for(const [a,b] of [[{"genre": "真人口播", "goal": "从原始实录保留完整的一段论述，核实语意完整、嘴形与现场人声对齐。", "duration": 9.4, "cuts": []}, {"genre": "真人口播", "goal": "从原始实录保留完整的一段论述，核实语意完整、嘴形与现场人声对齐。", "duration": 9.4, "cuts": []}], [{"genre": "旅行", "goal": "用站台和车窗外的连续运动，交代旅途从出发到行进。", "duration": 6.8, "cuts": [3]}, {"genre": "旅行", "goal": "用站台和车窗外的连续运动，交代旅途从出发到行进。", "duration": 6.8, "cuts": [3]}], [{"genre": "项目纪实", "goal": "让观众先看见展厅空间，再看展出的制药工具。", "duration": 8.3, "cuts": [3.2]}, {"genre": "项目纪实", "goal": "让观众先看见展厅空间，再看展出的制药工具。", "duration": 8.3, "cuts": [3.2]}], [{"genre": "电影剧情", "goal": "用一个过门动作连接室内与雪地，制造走进冬天的联想。", "duration": 8.4, "cuts": [5.2]}, {"genre": "电影剧情", "goal": "用一个过门动作连接室内与雪地，制造走进冬天的联想。", "duration": 8.4, "cuts": [5.2]}], [{"genre": "品牌广告", "goal": "只用一次展馆实拍运镜，完成品牌形象片的开场。", "duration": 5.0, "cuts": []}, {"genre": "品牌广告", "goal": "只用一次展馆实拍运镜，完成品牌形象片的开场。", "duration": 5.0, "cuts": []}], [{"genre": "文生视频与动效", "goal": "同屏比较两种卡片出现方式，左边逐笔描画，右边横向展开。", "duration": 4.666667, "cuts": []}, {"genre": "文生视频与动效", "goal": "同屏比较两种卡片出现方式，左边逐笔描画，右边横向展开。", "duration": 4.666667, "cuts": []}], [{"genre": "软件教程", "goal": "展示如何填写检索条件并提交一次任务，停在等待执行状态。", "duration": 4.5, "cuts": []}, {"genre": "软件教程", "goal": "展示如何填写检索条件并提交一次任务，停在等待执行状态。", "duration": 4.5, "cuts": []}], [{"genre": "平台发布", "goal": "制作适合手机画幅的自然观察短片，检验从远处山林到近处枝头的视线切换。", "duration": 6.2, "cuts": [2.1]}, {"genre": "平台发布", "goal": "制作适合手机画幅的自然观察短片，检验从远处山林到近处枝头的视线切换。", "duration": 6.2, "cuts": [2.1]}], [{"genre": "口播解说与动效", "goal": "测试配音与图形动效在同一段解说中是否互相干扰。", "duration": 8.6, "cuts": [4]}, {"genre": "口播解说与动效", "goal": "测试配音与图形动效在同一段解说中是否互相干扰。", "duration": 8.6, "cuts": [4]}]])add('button',a.genre,()=>{
 const field=document.querySelector('#brief');field.value='历史工程参数 · 不代表审片放行\n初剪 '+JSON.stringify(a)+'\n返修 '+JSON.stringify(b)+'\n'+field.value
 field.dispatchEvent(new Event('input'));field.focus()
})

})()


window.addEventListener('load',()=>{
;(()=>{
 const id='cutskills'
 const target=document.querySelector('#ll-seed')
 if(!target||llDemo)return
 const key='ll.personal.preferences.v1.'+id
 const labels={brand:'品牌或门店名称',audience:'目标客户',voice:'内容风格',region:'服务区域',topic:'重点选题',competitor:'竞争品牌'}
 const section=document.createElement('section')
 target.after(section)
 function add(type,title){const e=document.createElement(type);e.textContent=title;section.append(e);return e}
 function action(title,fn){const b=add('button',title);b.type='button';b.onclick=fn}
 const fields={}
 add('strong','跨工作台共享配置 · 仅个人空间')
 const status=add('p','只共享勾选字段。下载后在其他工作台导入同一份 JSON，请勿填写密码、密钥或客户联系方式。')
 for(const [k,v] of Object.entries(labels)){
  const check=add('input','');check.type='checkbox';check.setAttribute('aria-label','共享'+v)
  const input=add('input','');input.placeholder=v;input.maxLength=120;input.setAttribute('aria-label',v)
  fields[k]={check,input}
 }
 function apply(d){
  for(const [k,f] of Object.entries(fields))f.input.value=typeof d[k]==='string'?d[k].slice(0,120):''
 }
 function collect(share=false){return Object.fromEntries(Object.entries(fields).filter(([,f])=>!share||f.check.checked).map(([k,f])=>[k,f.input.value.trim()]))}
 apply(JSON.parse(localStorage.getItem(key)||'{}'))
 function save(){localStorage.setItem(key,JSON.stringify(collect()));status.textContent='已保存到当前工作台。'}
 action('保存本机配置',save)
 action('导出选中字段',()=>{
  const data=collect(true);if(!Object.keys(data).length){status.textContent='请先勾选允许共享的字段';return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'ll.preferences.1',data})],{type:'application/json'}));a.download='刘量-共享配置.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 })
 const file=add('input','');file.type='file';file.accept='.json';file.setAttribute('aria-label','导入共享配置')
 file.onchange=async()=>{try{
  const f=file.files[0];if(!f||f.size>8192)throw Error()
  const obj=JSON.parse(await f.text());if(obj.schema!=='ll.preferences.1')throw Error()
  apply({...collect(),...obj.data});status.textContent='已填入配置，请核对后保存。'
 }catch{status.textContent='请选择工作台导出的共享配置 JSON'}}
 action('用于当前任务',()=>{
  const d=collect(),desc=Object.keys(d).filter(k=>d[k]).map(k=>labels[k]+' · '+d[k]).join('\n')
  const el=document.querySelector(({tw:'#topic',brand:'#brand',cutskills:'#brief',red:'#query',jx:'#q',edit:'#source',yx:'textarea'})[id]||'#ll-unused')
  if(!el){status.textContent='进入对应编辑区后可手动复制以下内容。';const t=add('textarea',desc);t.select();return}
  const val=id==='brand'?d.brand: ['tw','red','jx'].includes(id)?d.topic||d.brand:desc
  if(!val)return
  if(el.value&&id!=='cutskills'){status.textContent='当前输入框有内容，已保留原文。';return}
  const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')?.set
  setter.call(el,(el.value?el.value+'\n':'')+val);el.dispatchEvent(new Event('input',{bubbles:true}));el.focus()
 })
 action('清除本机配置',()=>{localStorage.removeItem(key);apply({});status.textContent='已清除当前工作台配置。'})
})()

})
