'use strict'
const $=q=>document.querySelector(q)
const tasks={
 'liuliang-koubo-edit':['口播精剪','剪辑 · 对白','把停顿剪短，把原声留下','用原话定位剪口，先把话听顺，再决定哪里补画面。',['在转写里圈出要保留的原句，标好入点与出点。','删掉口误和重说，给吸气与语气转折留出时间。','锁定对白，再补产品画面。回听剪口，检查口型和字幕。'],'保留原声，标出重说、口误和过长停顿，先给出带时间码的净剪清单。不要改写原话。'],
 'liuliang-vlog':['旅行 Vlog','实拍 · 叙事','让一天的行程有起伏','把出发、途中发现和人物反应串在一起，用现场声衔接地点。',['先按地点分组，选一个最能代表旅程的动作开场。','用全景交代位置，用近景接住人物反应，保留环境声。','沿动作方向接镜头，在目的地留下结尾和回望。'],'按地点和人物反应整理原片。列出开场、转场和结尾的镜头，标明哪些地方保留现场声。'],
 'liuliang-film':['电影制作','导演 · 分镜','先把故事变成镜头','从情绪转折出发，确定景别、运动和声音，再安排镜头顺序。',['写清人物此刻要什么，找出改变局面的动作。','用远景、人物和细节分镜，保持视线和运动方向连贯。','把场景声和音乐转折放进分镜，核对每一镜的时长。'],'请拆成可拍摄的分镜，列出景别、动作、运动方向、时长和声音提示。说明相邻镜头怎样衔接。'],
 'liuliang-review':['独立审片','交付 · 复核','按时间码定位返修点','对照原片和交付要求，从声音、画面和字幕三个方向检查。',['先记录锁定轨、目标画幅和本次要求修改的范围。','沿时间线对照新版和旧版，回听每处剪口，确认没有改动其他段落。','按严重程度列出时间码、证据与建议，标明尚未核实的部分。'],'请独立审片，按时间码列出对白、剪口、字幕和画面问题，给出证据与复核结论。不要修改文件。'],
 'liuliang-koubo':['口播脚本','前期 · 脚本','把观点写成能说出口的话','先找观众在意的问题，再把观点写成短句和能拍的动作。',['从观众的问题切入，开头先安排一个可见的动作。','按呼吸拆短句，把抽象判断换成例子。','逐句朗读，检查用词、数字、字幕和停顿位置。'],'为这段内容写一份可录制的真人口播稿。先给开场，再按短句标注停顿和可拍画面。'],
 'video-edit-review':['剪辑预检','交付 · 预检','交片前先查漏项','按交付清单核对文件、时长和音画规格，疑问留给人工复核。',['对照约定，列出需要交付的版本和素材。','核对轨道、画幅、字幕和时长，定位待检查片段。','区分可直接验证的结果与需要人工回看的判断。'],'请先预检交付规格和声画轨道，再整理需要逐帧检查的时间段。保留原片。'],
 'project-vlog-editor':['项目纪实','叙事 · 纪实','用现场镜头讲清项目过程','保留现场证据和关键进度，让观众看清发生了什么。',['按阶段梳理素材和真实发生顺序。','优先保留关键变化和参与者的现场反应。','复核事实、时间顺序与说明文字。'],'按项目推进过程编排一版纪实剪辑，列出素材缺口和时间码。']
}
let current='',counts={},version=0
function draw(){
 const c=$('canvas'),g=c.getContext('2d')
 const mode=Object.keys(tasks).indexOf(current)
 const dark=document.documentElement.dataset.llTheme==='dark'
 g.fillStyle=dark?'#292727':'#f4f1ed';g.fillRect(0,0,1440,340)
 const labels=['原声净剪','旅行叙事','分镜节奏','版本对照','口播短句','交片预检','纪实段落']
 g.fillStyle=dark?'#eee9e4':'#413c37';g.font='600 28px sans-serif';g.fillText(labels[mode]+'  /  节奏示意',34,48)
 const blocks=[['原声','停顿','保留对白','口误','下一句'],['出发','环境','人物反应','细节','到达'],['远景','推进','特写','反应','空镜'],['原片','剪口','保留','补画面','复核'],['开头','停顿','例子','解释','收尾'],['画幅','音轨','字幕','时长','片尾'],['开始','过程','变化','结果','回看']][mode]
 let x=36
 const lengths=[[340,150,410,142,296],[182,246,390,284,236],[328,272,151,251,336],[317,150,386,265,220]][mode%4]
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
 $('#brief').value=brief
 $('#get').href='/download/'+k
 $('#where').textContent='~/.agents/skills/'+k+'/SKILL.md'
 $('#source').textContent='正在读取…'
 $('#install').hidden=true
 $('#help').setAttribute('aria-expanded','false')
 $('#package').textContent=''
 $('#legacy').open=k==='video-edit-review'
 $('#msg').textContent=''
 $('#source').scrollTop=0
 for(const b of document.querySelectorAll('nav button')){b.classList.toggle('active',b.dataset.key===k);b.setAttribute('aria-pressed',b.dataset.key===k)}
 tab('guide');draw()
 const r=await fetch('/source/'+k)
 const text=r.ok?await r.text():'文件校验失败，请用原始技能包修复。'
 if(req===version)$('#source').textContent=text
}
$('#copy').onclick=async()=>{
 const prompt='$'+current+' '+($('#clip').value.trim()||'当前项目')+'\n'+$('#brief').value
 try{await navigator.clipboard.writeText(prompt);$('#msg').textContent='已复制'}catch{window.prompt('请复制下方任务',prompt)}
}
$('#get').onclick=()=>{$('#package').textContent='已请求下载 '+current+'.zip'}
$('#help').onclick=()=>{$('#install').hidden=!$('#install').hidden;$('#help').setAttribute('aria-expanded',String(!$('#install').hidden));if(!$('#install').hidden)$('#install').scrollIntoView({block:'nearest'})}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
document.addEventListener('llstudio:theme',()=>{if(current)draw()})
async function boot(){
 counts=await (await fetch('/skills')).json()
 const ids=['liuliang-koubo','liuliang-koubo-edit','liuliang-vlog','project-vlog-editor','liuliang-film','liuliang-review','video-edit-review'].filter(id=>counts[id])
 $('#legacy').hidden=!ids.includes('video-edit-review')
 ids.forEach((id,i)=>{
  const b=document.createElement('button')
  b.dataset.key=id;b.innerHTML='<small>0'+(i+1)+'</small>'+tasks[id][0]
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
