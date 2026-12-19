'use strict'
const VideoReview=(()=>{
// Each step links a production check to the earliest preventive control.
const steps=[
['制作约束','核对样片时长和头像来源','把上一条的角色、时长或音色照搬过来，或用新指令覆盖整个项目。','按账号偏好、项目要求、单次改动分层。新指令只覆盖明确字段，列出原件和锁定项。','版本差异与锁定文件清单','开工单、原件指纹','人工确认有歧义的部分，短片不硬凑样片时长。'],
['拆稿与核查','导演说明不进入配音','把导演说明和资料备注写进配音，擅改观点或把估算当成交。','原文只读，口播、上屏、导演动作、核查意见分轨。为事实列出处、采样时点和口径。','稿件差异、导演词、疑似重复段检测','编号口播稿和独立证据表','只有作者决定改稿。资料不全的数值单列，不让 AI 补齐。'],
['声音母版','检查读音、语速和音色','按字数估时，借用别句音节，叠加后期变速，用转写代替听感。','用本片指定引擎和音色，按句意安排重音。先做完整可听母带。多音字按词标音，改音重做完整语句。','专名定位、语速与后期倍率记录','音频、发音表、实测字时标','核听每个专名及前中后声线。字幕密度只提示阅读压力。'],
['声画对齐','让字幕与语音锚点对齐','整段只有一个触发点，前面改时长后，后半段字幕整体漂移。','以第一个有效音节定触发点。并列短语各设锚点，图文、字幕和配音共用编号。','实测锚点与字幕、画面起点分别比对','按实声排列的镜头表','句子变长才移动后续时间，先复听相邻句。'],
['导演分镜','按叙事需要安排分镜','每句套同一张卡，镜头没有回答当前问题。','先分辨叙事任务。规模用分批累积，模板用同工序并排，人用主页与作品，观点回到对应证据。','按句生成可改的取景建议与镜头预算','分镜草案和缺料单','草案不替换原录屏，原始构图和操作顺序优先。'],
['素材定位','核实人物身份和产品实物','只按语义相似选画面，错配品牌、年份或人物，把静帧当视频。','用人名、品牌、年份、来源和原片区间检索。原图比对后锁定素材，同一片段不重复找。','候选排序、来源字段和区间核对','素材定位单、入出点、授权范围','人工确认身份、实物、使用权。不用示意包装证明销量。'],
['样片与风格','用实际素材测试样片层次','预览和正式版用了不同素材、随机参数或排版，先渲染全片才暴露偏差。','样片用实际母带、字幕、主画面、口型和特效。背景采用原素材虚化和视差，主体完整清楚。','样片指纹、审批记录与正式渲染参数对照','获准的风格与参数','新片先确认 10 秒，短于 10 秒按实际时长。已批准或明确直出按授权执行。'],
['剪辑与连续性','避免同一段画面反复跳切','按字幕重新打开文件，动作倒回。靠强切同一机位凑节奏。','记录每次使用的源入出点。用新证据或并排画面改变主体，回到采访从上次结束继续。','原片区间重叠与主画面间隔检测','可追溯剪辑表与转场','检查切点前中后。背景、进度条和换字不算主画面变化，原片必要连续段单记。'],
['文字与图表','核对文字动效与图表终值','把容器动画算成字效，切换年份时重建图表，拿动画中间值判错。','标题、标签、数字、字幕逐项绑定效果来源。图表按年度追加，共用数值、比例和时间进度。','文字效果字段缺漏、终值及引用核对','分层效果清单与统一数表','逐帧看字是否真的出现、数字是否停稳。特效来源只按项目指定。'],
['多语言与画幅','分别检查语言和画幅','字幕逐字闪动，数字和单位分开。只改外层却重做主片。','语言分轨，同一语义组共用时点。共享横向内容，独立标题、角色和安全区。','字幕重叠、阅读负担、语言缺行、锁定文件校验','各画幅文件及字幕','核对双向文字、数字换算、遮挡、原构图。只改竖版时核对横版指纹。'],
['审片与局部返修','回看切点并核验返修','导出成功就宣布完成。局部修正引发其他章节回退。','按时间码出单，注明症状、根因、允许修改的轨道和锁定项。先复查接缝再通看，保留回退版。','按修改类型路由，列受影响对象与回归检查','问题单、旧新差异、实看记录','分开标记机器发现、人工已看、已修、复验通过。无证据不报通过。'],
['交付与复用','确认标题、版本与交付包','封面引用旧标题，把已打包误认成已发布。一次风格偏好被自动永久化。','母版、各平台文案、封面、字幕分别编号。记录哪条规则阻止了返工，获准后再升级为账号偏好。','发布清单、标题差异与产物指纹','可恢复归档与下一期规则','检查解压、打开和播放。发到哪个账号必须另获明确授权。']]
const routes=[
['只调竖版布局','竖屏|竖版|刘量猫|章节位置|章节栏','竖版标题、角色或章节的指定图层','横版成片、共享内容、配音','比较横版指纹，复看竖版安全区'],
['配音重做','语速|发音|配音|口播太|声线|语调|读音|念错','问题语句、实测时标及受影响的切点和字幕','稿件、未涉及的声音和素材内容','连听前后句。时长改变则重排后续锚点'],
['字幕排版','字幕|翻译|阿拉伯语|双语','目标语言轨、字幕排版与时间码','原文、声音、主视觉','对照实声，逐条看入场、换行和单位'],
['取景与连续性','镜头|原片|素材|达人|跳切|跳来跳去|反复|主页|产品图','选中镜头的源区间和相邻转场','旁白、原文、其他镜头','比对源入出点、人物和前后动作'],
['文字和图表','图表|柱状|动效|特效|柱子|动画|转场','对应效果层及数据绑定','事实终值、原片与口播','看起始、中间、到位帧和读数停留'],
['发布包装','封面|发布标题|发布文案|打包','指定平台封面、文案和发布快照','成片、字幕、语音','核对标题与文件，受影响的发布单重新确认'],
['稿件或数字','原稿|改稿|口播稿|改数字|改数值|漏句','先给出文字差异，获准后重算引用该句的各层','无关段落和未修改的事实','逐句核对原稿、声音、字幕、图表和封面']]
const classify=s=>routes.filter(x=>new RegExp(x[1]).test(s))
function parse(srt){
 const raw=srt.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim()
 if(!raw)throw Error('请导入有内容的 SRT 字幕。')
 return raw.split(/\n[ \t]*\n+/).map((block,i)=>{
  const lines=block.trim().split('\n');if(/^\d+$/.test(lines[0].trim()))lines.shift()
  function sec(x){const m=x.trim().match(/^(\d+):([0-5]\d):([0-5]\d)[.,](\d{1,3})$/)
   if(!m)throw Error('第 '+(i+1)+' 组字幕时间格式错误')
   return 3600*+m[1]+60*+m[2]+ +m[3]+Number('0.'+m[4])}
  let times=lines.shift().split('-->');if(times.length!=2||!lines.length||lines.some(x=>x.includes('-->')))throw Error('检查第 '+(i+1)+' 组的内容与分隔空行')
  const a=lines.filter(x=>/[\u0620-\u064a]/.test(x))
  return {id:i+1,start:sec(times[0]),end:sec(times[1]),text:lines.filter(x=>!a.includes(x)).join(''),ar:a.join(' ')}
 })
}
const visuals=[
 [/第.{1,3}章|^\d+[、.]\D/,'章节','章节定位，衔接下一组真实镜头'],
 [/达人视频|几百条|不同年份|从\d+年到/,'规模','按年份和主题分批呈现，保留前组'],
 [/创始人|采访|主播|找[\u4e00-\u9fff]{2,4}做/,'人物','核对姓名与作品，原采访按时间续接'],
 [/财报|公告|招股书|报道|离职/,'证据','展示资料原页和对应行，分开事实与推断'],
 [/对比|相比|VS|分\d+秒|分别是/i,'比较','并排同口径材料，标出单位与差异'],
 [/赞|粉丝|营收|增长|下滑|[万亿%％]|同比/,'数据','核对指标与日期，同源数值驱动图表，累积年份'],
 [/直播间|在线|投流/,'现场','原始录屏或截图，保留账号、时间和单位'],
 [/制法|熬制|非遗|做法|教程|步骤|现熬/,'过程','对齐原片同一步骤，突出动作差异'],
 [/产品|包装|成本|单价|价格|规格|一盒|单品/,'实物','核对实物、规格、报价时点和包装'],
 [/关注|评论区|收藏|点赞支持/,'互动','按本片要求展示动作，不自动加口播'],
 [/[?？]/,'提问','保留问句停顿，带到下一组证据']]
function plan(x,p){
 let person=(p.people||[]).find(n=>n&&x.text.includes(n))
 let [,type,action]=person?[null,'人物',person+' · 核实本人主页、对应作品和使用区间']:visuals.find(v=>v[0].test(x.text))||[null,'承接','沿用本段叙事主体，回看片源后选择切点']
 const len=x.end-x.start,span=p.maxBeat||2
 return {...x,type,action,beats:Math.max(1,Math.ceil((len-0.001)/span)),pronounce:Object.entries(p.words||{}).filter(([k])=>x.text.includes(k)).map(k=>k.join(' ')).join('，')}
}
const number=n=>typeof n==='number'&&Number.isFinite(n)
const norm=s=>s.replace(/\s/g,'')
function audit(srt,opt={}){
 const rows=parse(srt),issues=[],missing=[],cfg={minSec:1,zhRate:9,arRate:21,sync:.12,maxBeat:2,...opt}
 for(let k of ['minSec','zhRate','arRate','sync','maxBeat'])if(!number(cfg[k])||cfg[k]<=0)throw Error('检查参数 '+k+' 应为正数')
 const hit=(code,level,id,msg,step,time)=>issues.push({code,level,id,time:time??rows[id-1]?.start??null,msg,step})
 let longest=null;const seen=new Map()
 for(let i=0;i<rows.length;i++){
  let r=rows[i],d=r.end-r.start,clean=r.text.replace(/[\p{P}\p{Z}\p{Cf}]/gu,'')
  if(d<=0)hit('range','错误',r.id,'结束时间不晚于开始',4)
  if(longest&&r.start<longest.end-.001)hit('overlap','错误',r.id,'与第 '+longest.id+' 组重叠或逆序',4)
  if(!longest||r.end>longest.end)longest=r
  if(d>0&&d<cfg.minSec-.0001)hit('short','复看',r.id,'仅显示 '+d.toFixed(2)+' 秒',10)
  let hz=[...clean].length/d,ar=[...r.ar.replace(/[\p{M}\p{Cf}\s]/gu,'')].length/d
  if(d>0&&(hz>cfg.zhRate||ar>cfg.arRate))hit('pace','复看',r.id,'字幕较密，每秒 '+(hz>cfg.zhRate?'主行 '+hz.toFixed(1):'阿文 '+ar.toFixed(1))+' 字符',10)
  if(cfg.bilingual&&(!r.ar||!/[\u3400-\u9fff]/.test(r.text)))hit('translation','复看',r.id,'未识别到同组的中文和阿文',10)
  if(/飞进来|自动播放|上屏说明|导演说明|镜头切到|画面切换|字幕显示|此处插入/.test(r.text))hit('direction','复看',r.id,'疑似导演指令混入正文，按上下文裁定',2)
  if(clean.length>=10&&seen.has(clean))hit('repeat','复看',r.id,'与第 '+seen.get(clean)+' 组相同，确认是否有意复现',2)
  if(clean)seen.set(clean,r.id)
 }
 if(cfg.script?.trim()){
  const a=norm(cfg.script),b=norm(rows.map(x=>x.text).join(''))
  if(a!==b){let i=0;while(i<Math.min(a.length,b.length)&&a[i]===b[i])i++
   let n=0,r=rows.find(x=>(n+=norm(x.text).length)>i)||rows.at(-1)
   hit('copy','复看',r.id,'首处差异在第 '+(i+1)+' 字。底稿「'+(a.slice(i,i+22)||'已结束')+'」，字幕「'+(b.slice(i,i+22)||'已结束')+'」。两边仅忽略空白',2)}
 }else missing.push('无独立口播底稿，未比对原稿')
 if(!cfg.anchors?.length)missing.push('无实测锚点，未判断语音同步')
 else for(const a of cfg.anchors){
  const r=rows[a.id-1];if(!r||!number(a.voice)||a.voice<0)throw Error('锚点组号或时间无效')
  for(const [key,t] of [['字幕',r.start],['画面',a.visual]])if(t!==undefined){
   if(!number(t))throw Error('画面锚点无效')
   if(Math.abs(t-a.voice)>cfg.sync+1e-6)hit('sync','复看',a.id,key+'起点比实声'+(t>a.voice?'晚':'早')+Math.round(Math.abs(t-a.voice)*1000)+' 毫秒',4)
  }
 }
 if(!cfg.clips?.length)missing.push('无原片入出点，未检查重播')
 else {let used=new Map()
  for(let c of [...cfg.clips].sort((a,b)=>a.at-b.at)){
   if(!c.source||![c.at,c.in,c.out].every(number)||c.in<0||c.out<=c.in||c.at<0)throw Error('原片区间无效')
   let old=used.get(c.source)||[],prev=old.find(o=>Math.min(o.out,c.out)-Math.max(o.in,c.in)>.04)
   if(prev&&!c.intentional)hit('reuse','复看',null,c.source+' 与 '+prev.at.toFixed(2)+' 秒处重复使用原片区间',8,c.at)
   else if(!c.intentional&&old.length&&c.in<old.at(-1).in-.04)hit('back','复看',null,c.source+' 的原片入点回退，检查连续性',8,c.at)
   old.push(c);used.set(c.source,old)
  }
 }
 if(!cfg.beats?.length)missing.push('无主画面变化记录，未判断两秒节奏')
 else{
  let last=0,stop=cfg.duration??Math.max(...rows.map(r=>r.end))
  if(!number(stop)||stop<=0||cfg.beats.some(t=>!number(t)||t<0||t>stop))throw Error('主画面变化时间超出范围')
  for(let t of [...cfg.beats,stop].sort((a,b)=>a-b)){if(t-last>cfg.maxBeat+.001)hit('beat','复看',null,'主画面变化间隔 '+(t-last).toFixed(2)+' 秒，核实是否需保留连续镜头',8,last);last=t}
 }
 if(!cfg.effects?.length)missing.push('无后期文字清单，未核效果字段')
 else for(let f of cfg.effects)if(!f.effect||!f.source||!number(f.start)||!number(f.end)||f.end<=f.start)hit('effect','复看',f.id,'文字效果缺名称、来源或有效的起止时间',9)
 if(!cfg.metrics?.length)missing.push('无同单位数表，未核图表终值')
 else for(let m of cfg.metrics){
  if(![m.expected,m.final].every(number))throw Error('指标必须按同一单位输入数字')
  if(m.expected!==m.final)hit('metric','错误',m.id,'图表终值 '+m.final+' 与指定值 '+m.expected+' 不同',9)
 }
 if(!cfg.locks?.length)missing.push('无锁定文件指纹对，未核未改范围')
 else for(let l of cfg.locks){
  if(![l.before,l.after].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/i.test(x)))throw Error('锁定文件需提供两个 SHA-256 指纹')
  if(l.before.toLowerCase()!==l.after.toLowerCase())hit('lock','错误',null,'锁定文件发生变化 · '+l.name,11)
 }
 return {plan:rows.map(x=>plan(x,cfg)),issues:issues.sort((a,b)=>(a.time??-1)-(b.time??-1)),missing,scope:{anchors:cfg.anchors?.length||0,clips:cfg.clips?.length||0,locks:cfg.locks?.length||0,script:!!cfg.script?.trim()},human:['发音、语调和声线需实际核听','素材身份、授权、动效呈现和构图需看片','数据依据与事实范围需逐项复核']}
}
return {steps,parse,plan,audit,routes,classify}
})()
if(typeof module!=='undefined')module.exports=VideoReview
