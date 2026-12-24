import {matchScene,forShot} from './video-fx/match'
import {codeOf} from './video-fx/options'
import type {LibraryItem} from '@/pages/materialLibraryData'
import {makeShots,roles,toRef,libraries,presetFor,type Shot,type Project,type Ref} from './directorPlan'
import rain from './示例/雨夜月台-导演执行单.json'

// 素材库提供的是摄影、构图与剪辑的参考。自动匹配不把预览、模板工程或外部指令当成可用片源。
type Technique = {
  find: RegExp
  names: string[]
  instruction: string
  methods?: string[]
}
const techniques:Technique[]=[
  {find:/拉焦|移焦|浅景深|焦点转移|虚实|景深|焦点从/,names:['拉焦','虚焦接力'],instruction:'先让线索清晰，焦点移到信息主体后停住，避免把包装字样虚掉。'},
  {find:/特写|微距|细节|纹理|颗粒|质地|肌理|近景|局部|纤维/,names:['贴面游走','推近','拉焦'],instruction:'只靠近本镜需要辨认的细节，保留一条轮廓交代它的位置。',methods:['framing','objective']},
  {find:/背光|逆光|侧光|轮廓光|透亮|透光|剔透|反光|扫光|高光|一束光|光线|琥珀|光泽|明暗/,names:['单点扫光','光扫过','用纵深和光影分开前后景','暗场光斑呼吸'],instruction:'沿真实受光面走一道窄高光，亮面到主体边缘时收住，避免遮住文字。',methods:['light']},
  {find:/全景|远景|空镜|地平线|晨光|黎明|清晨|日出|日落|山谷|山林|薄雾|云雾|江面|远方|海岸|港湾|景深层次/,names:['横摇','摇臂上升','视差分层','多层视差滑轨','用纵深和光影分开前后景'],instruction:'留一个前景参照，保持远景方向不变，让观众先认出方位。',methods:['staging']},
  {find:/拉开|拉远|退开|退后|拉回|回到远景|回到开场/,names:['拉远','拉远孤立','摇臂上升'],instruction:'从局部退回全貌，退到能读出主体与周围关系的位置就停。'},
  {find:/推近|缓推|推进|逼近|推向|靠近|特写推|推入/,names:['推近','慢推压迫','贴面游走'],instruction:'沿原视线靠近主物，进入关键动作前减速，留住主体四周的空间。'},
  {find:/旋转|环绕|转台|绕行|转动|圆弧|弧线/,names:['环绕','转台旋转，浅景深推近','冻结环绕'],instruction:'围绕主物作小幅弧线移动，维持轴心、比例和真实朝向。'},
  {find:/俯拍|俯视|俯瞰|航拍|鸟瞰|顶拍/,names:['俯视桌面扎落','俯仰揭示','摇臂上升'],instruction:'从上方交代主体与边界，落到画面中心时放缓，保留前后层次。'},
  {find:/横移|横向|横扫|平移|横滑|滑过|从左到右|从右到左/,names:['多层视差滑轨','横摇','侧立透视滑行'],instruction:'顺着轮廓横向平移，近景略快于远景，主体保持清晰。'},
  {find:/跟随|跟拍|移动|驶|穿过|跑向|走向|流向|掠过|入画/,names:['跟拍','横摇','多层视差滑轨'],instruction:'顺着主体运动方向走，前方留白，运动结束前不要突然越轴。',methods:['blocking','pov']},
  {find:/慢动作|升格|落下|坠落|落入|滴|流淌|倾倒|注入|倒入|飞溅|水珠|晕开|冲泡|散开|飘落|漩涡|水面|涟漪|扩散|波纹/,names:['慢动作','速度渐变'],instruction:'动作起势保持正常速度，接触前减速，接触后保留真实的惯性。'},
  {find:/遮挡|遮住|挡住|前景掠过|从浪后|挡镜|蒸汽|热气|蒸气|烟雾|拂过镜头/,names:['前景遮挡隐形切','遮挡转场'],instruction:'让前景掠过切点，遮挡达到最大时衔接，保持运动方向。'},
  {find:/揭开|揭示|亮起|浮现|露出|显露|显现|显影|初现|揭晓/,names:['俯仰揭示','拉焦','遮挡转场','角落匀速显影'],instruction:'先保留一处线索，到动作落点再露出完整主体。',methods:['reveal']},
  {find:/匹配|同形|叠化|转场|呼应|接上|相同位置|对齐|同机位|首尾/,names:['匹配剪辑','同机位叠化，桌面从乱到整','让上一镜成为下一镜的起点'],instruction:'选一个可辨识的轮廓作为剪接点，在前后镜保持同一位置和相近方向。',methods:['match','setup']},
  {find:/硬切|快切|节拍|蒙太奇|节奏|交替|连续闪|卡点/,names:['卡拍硬切','递进硬切串','快切','三连特写','明暗快切 · 产品宣传'],instruction:'用动作完成点组织切换，最后一项多留一拍给观众看清。',methods:['montage','rhythm']},
  {find:/画外音|声桥|先听|听到|听见|铃声|声响|音乐|声音|配乐|原声/,names:['声音与阅读停顿一起设计','让上一镜成为下一镜的起点'],instruction:'把声画落点对齐，剪口保留自然尾音，不虚构未提供的原声。',methods:['sound','bridge']},
  {find:/屏幕|界面|光标|点按|点击|按钮|滑动|控件|网页/,names:['跟着光标走','分段控件特写','控件特写代替整页展示','光标表演点击','同一界面逐步改款'],instruction:'先看清操作位置，再跟随指示点，保留真实响应。'},
  {find:/图表|同比|增幅|数据|数值|柱状|占比|[%％]|百分之/,names:['环图收束标注','定格圈注','画面和标签自动排成表格','数字跳动溅火'],instruction:'用已核实的数据，突出一个数值，保留单位和统计口径。'},
  {find:/对比|前后变化|两种|两边|差异|区别/,names:['前后对比','前后对比拉杆','同机位叠化，桌面从乱到整'],instruction:'保留相同比例和测量条件，前后画面对齐，只标出一个变化。'},
  {find:/笔墨|东方|水墨|宣纸|书法|国风|中式|古法|墨迹/,names:['墨渗揭示','宣纸手卷 · 品牌叙事','水墨书法标题卡'],instruction:'借用纸面留白和由浅入深的层次，主物与字标之间保留呼吸空间。'},
  {find:/胶片|漏光|电影感|暖光|日光|怀旧/,names:['放映机漏光','琥珀漏光烧切','暗场光斑呼吸','视差分层'],instruction:'让暖光只在画面边缘经过，保持主物色彩与明暗可辨。'},
  {find:/片名|标题|主标|题字|字卡/,names:['字距呼吸','标题卡','水墨书法标题卡','让文字成为画面主角'],instruction:'在主物之外的净空处排字，缓慢拉开一点字距，读清后再离场。'},
  {find:/字幕|关键词|文字|大字|口播/,names:['关键词填色','填色随读','让文字成为画面主角'],instruction:'只强调正在说的字，按实际语速留出阅读时间。'},
  {find:/落版|定版|定格|收尾|片尾|品牌名|包装正面|标志|字标|logo|署名|口号|包装全貌/i,names:['结尾落版','减法收尾','定格','一个镜头只有一个主角'],instruction:'让主物先停稳，背景减弱，保留读完包装或片名的时间。'},
  {find:/主体|主物|主角|注视|凝视|表情|人物|距离|静止|固定|保持|静物/,names:['一个镜头只有一个主角','用纵深和光影分开前后景'],instruction:'稳住机位，主体与背景拉开明暗差，避免次要物件抢占注意力。',methods:['acting','axis']},
  {find:/包装|开箱|产品|瓶身|罐身|主视觉|转正|列阵/,names:['一个镜头只有一个主角','用纵深和光影分开前后景'],instruction:'以完整产品为视觉落点，保持朝向和包装比例，商标周围留出净空。'},
]
const grouped=[...libraries,'director'] as const
type Category=typeof grouped[number]
export type Choice={m:LibraryItem;score:number;why:string;instruction:string}
const excluded=/(?:只有|不要|无需|禁止|不能|不必|避免|别再|不需(?:要)?|请勿|不出现|没有|不可|不做|不用|不拍|无人物|无对白|无字幕)[^，。！？；,!?;]*/g
const positive=(text:string)=>text.replace(excluded,' ')
const fold=(str:string)=>str.trim().toLowerCase()
const unavailable=/素材缺失/
// 另建标题和用途索引，实时载入的新条目也能命中分镜，不依赖固定卡片列表。
const phrases=(str:string,n:number)=>{
  const parts=new Set<string>()
  for(const token of fold(str).match(/[\u3400-\u9fff]+|[a-z][a-z0-9]{3,}/g)||[]){
    if(/^[a-z]/.test(token))parts.add(token)
    else for(let i=0;i<=token.length-n;i++)parts.add(token.slice(i,i+n))
  }
  return parts
}
const generic=/^(?:.镜头|的画面|在画面|画面中|个画面|一个镜头|一个画面|让观众|的动作|的细节|短视频|的产品|产品的|的主体|的变化|的效果|的文字|的声音|的场景|的故事)$/
const lexicon=new WeakMap<LibraryItem,{title:Set<string>;usage:Set<string>}>()
const indexes=new WeakMap<LibraryItem[],Map<Category,LibraryItem[]>>()
function index(items:LibraryItem[]){
  const known=indexes.get(items)
  if(known)return known
  const map=new Map<Category,LibraryItem[]>()
  const seen=new Set<string>()
  for(const m of items){
    if(m.id.startsWith('eng-riemann-')||!m.id||seen.has(m.id)||m.category==='identity'||m.sourceCategory==='自定义动效'||m.sourceCategory==='反例与禁用'||m.lens?.implementation==='anti-example')continue
    if(!m.name?.trim()||unavailable.test(m.source))continue
    if(m.category!=='director'&&!m.preview?.previewUrl&&!m.preview?.posterUrl&&!m.imageUrl&&!m.engineering?.outputs?.length)continue
    lexicon.set(m,{title:phrases(m.name,3),usage:phrases([m.sourceSubcategory,m.usageGroup,m.fields?.usage,m.summary].join('，').slice(0,350),4)})
    seen.add(m.id)
    let group=map.get(m.category)
    if(!group){group=[];map.set(m.category,group)}
    group.push(m)
  }
  indexes.set(items,map);return map
}

// 由文字、摄影与动作出发为同一镜建立候选。只把可解释的命中用于自动选材。
export function rankForShot(items:LibraryItem[],s:Shot,p:Project){
  const library=index(items)
  const cues=s.reelBeat?[s.motion,s.sound]:[]
  const context=[p.subject,p.goal,p.tone,s.line,s.camera,s.action,s.purpose,...cues].join('，')
  const clean=positive(context)
  const brief=fold(positive([s.line,s.camera,s.action,...cues].join('，')))
  const forbidden=(context.match(excluded)||[]).join('，')
  const line=positive(s.line)
  const titleTerms=phrases(line,3), usageTerms=phrases(line,4)
  const noPeople=/(?:无人|不出现人|不拍人|不用人|无真人|避免人|不露面|没有人|无演员)/.test(context)
  const noText=/(?:无字幕|无文字|不加字|不要字幕|不出现文字|不用字幕)/.test(context)
  const stay=/(?:固定[^，。；！？]{0,5}(?:镜头|机位|[全近远中]景)|机位固定|全程固定|锁定机位|镜头不动|保持静止|不要运镜|无运镜|机位不动)/.test(context)
  const focus=/移焦|焦点|拉焦|景深|虚实|转焦/.test(brief)
  const pull=/拉开|拉远|退开|退后|拉回/.test(brief)
  const lateral=/横移|横向|横扫|平移|横滑|环绕/.test(brief)
  const push=/推近|缓推|推进|推向|推入/.test(brief)
  const move=positive([s.line,s.camera,...cues].join('，')).match(/推近|缓推|推进|推向|推入|拉开|拉远|退开|退后|拉回|横移|横滑|平移|横向|旋转|环绕|移焦|拉焦|焦点从|跟拍|摇臂|横摇/)?.[0]
  const software=/界面|屏幕|键盘|按钮|软件|页面|网页|点按|点击|数据|数值|图表|百分之|柱状|统计|[%％]/.test(clean)
  const sub=/字幕|文案|大字|文字|片名|字卡|标题|题字|主标|标志|logo|品牌名|字标/i.test(clean)||p.genre==='talk'
  const evidence:[string,number,string][]=[
    [line,140,'本句'],[positive(s.camera),107,'摄影'],[positive(s.action),96,'动作'],
    [positive(s.purpose),66,'目的'],[positive(s.cut),60,'接续'],[positive([p.subject,p.goal,p.tone].join('，')),47,'全片'],
  ]
  const anchors=new Map<string,{why:string;score:number;instruction:string}>()
  const anchor=(key:string,why:string,score:number,instruction:string)=>{
    if((anchors.get(key)?.score||0)<score)anchors.set(key,{score,why,instruction})
  }
  for(const cue of techniques){
    let why='',score=0
    for(const [line,points,source] of evidence){
      const found=line.match(cue.find)
      if(found){why=source+'「'+found[0]+'」';score=points;break}
    }
    if(cue.methods?.includes(s.method.id)){
      if(!why)why='本镜手法「'+s.method.name+'」'
      score=score?score+13:46
    }
    if(s.through&&cue.methods?.includes(s.through.id)){
      if(!why)why='全片手法「'+s.through.name+'」'
      score=score?score+6:37
    }
    if(!score)continue
    if(move&&cue.find.test(move))score+=29
    cue.names.forEach((name,j)=>anchor(name,why,score-5*j,cue.instruction))
  }
  const hint='借鉴构图与时间安排，按本镜动作重新设计，保留主体方向与视觉落点。'
  s.keywords.forEach((kw,i)=>anchor(kw,'分镜关键词「'+kw+'」',Math.max(8,31-i),hint))
  const ignored=new Set(p.scenes[s.number-1]?.skippedRefs||[])
  const selected=matchScene(positive([s.line,s.motion,s.action,s.camera,s.title].filter(Boolean).join('，')))
  const blocked=/不要特效|不加特效|禁止特效|不用特效|无特效|纯实拍|只用实拍/.test(context)
  return grouped.map(category=>{
    const matches:Choice[]=[]
    for(const m of library.get(category)||[]){
      const name=m.name
      if(ignored.has(m.id)||p.look?.id===m.id)continue
      const code=codeOf(m.id)
      if(code){
        if(code===selected&&!blocked&&!(noPeople&&code==='15')&&!(noText&&/^(01|02|05|06|08|09|10|11|12|13|20)$/.test(code))&&
           !(stay&&/^(02|06|09|12|14|15|16|17|18|19|20)$/.test(code)))
          matches.push({m,score:245,why:'动作匹配「'+name+'」',instruction:'调用本机工程 '+code})
        continue
      }
      if(forbidden.includes(name)&&!line.includes(name))continue
      if(noPeople&&/角色|人物|手部|手指|肖像|真人|人像|主讲|人脸|表情|面孔|先认人/.test(name))continue
      if(noText&&/文字|字卡|字幕|标题|大字|字标|词条|填色随读|打字|关键词/.test(name))continue
      if((stay||pull||lateral)&&!push&&/推近|推进|慢推|前推/.test(name))continue
      if((stay||push||lateral)&&!pull&&/拉远|拉开/.test(name))continue
      if(stay&&(category==='camera-light'&&!/拉焦|固定|锁定/.test(name)||/摇臂|环绕|滑轨|跟拍|横摇/.test(name)))continue
      if(stay&&!focus&&/拉焦|虚焦接力/.test(name))continue
      if(/桌面从乱到整/.test(name)&&!/桌面|桌上|收纳|从乱到整|同机位叠化/.test(clean))continue
      if(!software&&(/界面|控件|指针|网页|光标|键盘|按钮|手机|数字|代码|仪表|环图|文档/.test(name)||/^(?:交互与功能演示|界面展示|证明与数据|数据与指标)$/.test(m.sourceCategory)))continue
      if(!sub&&/标题|落字|字幕|大字|字卡|关键词|填色随读|文字成为/.test(name))continue
      if(/竖屏|竖版/.test(name)&&p.ratio!=='9:16'||/横屏|横版/.test(name)&&p.ratio!=='16:9')continue
      let {score=0,why='',instruction=hint}=anchors.get(name)??{}
      if(name.length>=2&&brief.includes(fold(name))){
        score=Math.max(178,score+26);why='分镜指定「'+name+'」'
      }
      const tokens=lexicon.get(m)!
      if(score<118)for(const token of tokens.title){
        if(!titleTerms.has(token)||generic.test(token))continue
        score=118;why='标题匹配「'+token+'」';instruction=hint;break
      }
      if(score<79)for(const token of usageTerms){
        if(!tokens.usage.has(token)||generic.test(token)||/镜头|画面|动作|产品/.test(token))continue
        score=79;why='用途匹配「'+token+'」';instruction=hint;break
      }
      for(const [needle,entry] of anchors){
        // 模糊命中可供浏览。避免因“推近”两字自动加入“跳切递进推近”等不同语义。
        const partial=Math.min(30,entry.score*.65)
        if(needle.length<2||partial<=score||!name.includes(needle))continue
        score=partial;why=entry.why;instruction=entry.instruction
      }
      if(!score)continue
      if(s.phase===3&&/落版|收尾|定格/.test(name))score+=15
      if(s.phase<3&&!/片尾|收尾|结尾|落版|定格/.test(brief)&&/结尾|收尾/.test(name))continue
      if(category==='director')score*=.82
      if(name===s.method.name)score+=5
      matches.push({m,score,why,instruction})
    }
    matches.sort((a,b)=>b.score-a.score||a.m.id.localeCompare(b.m.id))
    return {category,matches}
  })
}

export function rainPreset(p:Project){
  if(p.genre!=='story'||p.id!=='story'||p.subject!==presetFor('story').subject||p.goal!==rain.direction.goal||
    p.ratio!=='16:9'||p.seconds<12||p.scenes.length!==4||p.look||p.lead!==rain.direction.lead.id||p.tone!==rain.effect)return false
  const same=['action','camera','cut','sound','purpose','line','phase'] as const
  return makeShots(p).every((s,i)=>{
    const r=rain.direction.shots[i]
    return same.every(k=>s[k]===r[k])&&s.method.id===r.method.id&&JSON.stringify(s.refs)===JSON.stringify(r.refs)&&s.endFrame-s.startFrame>=p.fps*2
  })
}

const keep=(r:Ref)=>!r.auto||r.auto.locked
function reference(choice:Choice,s:Shot,p:Project):Ref{
  const m=choice.m
  const code=codeOf(m.id)
  if(code){
    const fx=forShot(code,s,p.ratio)
    fx.frames=Math.max(15,Math.min(900,Math.round(s.seconds*30)))
    if((p.genre==='brand'||p.genre==='travel'||p.productProfile?.generator==='scene-v1')&&!/全屏|满屏|独立画面/.test(s.line+' '+s.action))fx.transparent=true
    return {...toRef(m),fx,auto:{reason:choice.why}}
  }
  const {id,title,category,source,credit,rights}=toRef(m)
  const direction='借鉴「'+title+'」的手法。'+choice.instruction+'仅参考机制，不取用示例媒体。'
  return {id,title,category,source,credit,rights,direction,check:'核对「'+title+'」是否服务本镜目的，确认原画面与字标未被遮挡。',auto:{reason:choice.why}}
}
export function autoCast(p:Project,items:LibraryItem[],options:{only?:number;rotate?:boolean;excludeIds?:readonly string[]|ReadonlySet<string>}={}):Project{
  if((!items.length&&!options.rotate)||rainPreset(p))return p
  const shots=makeShots(p)
  // 先预留手选、锁定及其他未改镜头的 ID。历史排除只约束本次自动补选。
  const used=new Set(p.scenes.flatMap((s,i)=>s.refs.filter(r=>keep(r)||options.only!=null&&i!==options.only).map(r=>r.id)))
  for(const id of options.excludeIds??[])used.add(id)
  const scenes=p.scenes.map((scene,i)=>{
    if(options.only!=null&&i!==options.only)return scene
    const refs=scene.refs.filter(keep)
    const last=scene.refs.filter(r=>!keep(r))
    // 已经手选的素材和混搭优先，避免同一镜叠加互相冲突的指令。
    const count=p.scenes.length>10?1:2
    if(!scene.refs.some(r=>r.id==='mix-note')&&refs.length<count){
      const ranked=rankForShot(items,shots[i],p).flatMap(g=>g.matches)
      const choices=ranked.filter(c=>c.score>=32&&c.instruction!==''&&!used.has(c.m.id))
      choices.sort((a,b)=>b.score-a.score||a.m.id.localeCompare(b.m.id))
      for(const c of choices){
        if(refs.length>=count)break
        if(refs.length&&c.score<59)continue
        if(codeOf(c.m.id)&&refs.some(r=>codeOf(r.id)))continue
        if(refs.some(r=>r.category===roles[c.m.category]||r.id===c.m.id||r.direction.includes(c.instruction)))continue
        if(options.rotate&&last.some(r=>r.id===c.m.id))continue
        refs.push(reference(c,shots[i],p));used.add(c.m.id)
      }
    }
    // 换镜缺少新匹配时仅留手选和锁定项，撤下未锁定的旧自动参考。
    return JSON.stringify(refs)===JSON.stringify(scene.refs)?scene:{...scene,refs,passed:false}
  })
  return {...p,autoSelect:true,scenes}
}
export function withoutAuto(p:Project):Project{
  return {...p,autoSelect:false,scenes:p.scenes.map(s=>s.refs.every(keep)?s:{...s,refs:s.refs.filter(keep),passed:false})}
}
