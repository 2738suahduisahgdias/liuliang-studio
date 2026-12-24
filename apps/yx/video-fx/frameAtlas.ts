import type {LibraryItem} from '@/pages/materialLibraryData'
import {clock} from '@/pages/videoEffects'

export const frameAtlasSource={
  title:'一键拥有32种小众又高级的动画画风！',
  author:'Cooper说',
  url:'https://www.douyin.com/video/7721345941537639714',
  fps:30,
  license:'仅供本机分析动作与节奏，原片画面与品牌归原作者，商用授权未核实',
}

export type FrameAtlasRow={
  id:string; code:string; name:string; group:string
  startFrame:number; endFrame:number; keyFrame:number
  method:string; observation:string; usage:string; steps:string[]
}

const at=(seconds:number)=>Math.round(seconds*30)

const definitions=[
  {
    code:'01', name:'环形卡片转盘计数', start:1.0, end:1.85, key:1.4,
    method:'径向阵列 + 中心大数字 + 缓慢旋转',
    observation:'32 张圆角卡片沿圆心径向排满一圈，白色卡背为主，右下半圈换成红色卡背形成视觉重心；中央放超大白色数字 32 和双短线副标，圆环缓慢转动而中心文字保持不动。',
    usage:'合集开场 / 数量盘点 / 章节封面',
    steps:[
      '把卡片数量对应的缩略图均匀排成圆环，卡背用纸白，右下四分之一换成信号红。',
      '圆环以匀速缓慢旋转，中心放超大数字与一句话副标，中心元素不跟随旋转。',
      '结尾用一条红色斜向帘幕从左上扫到右下，带出下一屏缩略图矩阵。',
    ],
  },
  {
    code:'02', name:'红帘斜切转场', start:1.8, end:2.2, key:2.0,
    method:'斜向红色帘幕擦除',
    observation:'一条高亮红色斜带从左上快速扫到右下盖住旧画面，斜带后缘露出新的缩略图矩阵，新画面里的卡片先缩小散开再落位成网格。',
    usage:'章节切换 / 前后段落过渡 / 画风合集换屏',
    steps:[
      '做一条占画幅约六分之一宽度的红色斜带，从左上角扫入，边缘保留细白高光。',
      '斜带完全盖住旧画面后继续向右下退场，后缘露出新画面。',
      '新画面的缩略图从较小尺寸散开并落位到网格，整个转场控制在半秒内。',
    ],
  },
  {
    code:'03', name:'画风矩阵墙', start:2.05, end:3.2, key:2.6,
    method:'等距网格阵列 + 顶部计数标题',
    observation:'32 张风格参考图按 8 列 4 行等距铺满画面，顶部居中显示“32 种动画画风”，两侧细线延伸并以红色小方点收尾；底部固定刻度字幕条，网格整体轻微缩放。',
    usage:'合集总览 / 资源数量展示 / 目录页',
    steps:[
      '把全部参考图按 8 列 4 行等距排满画幅，卡片保持统一圆角和细白边。',
      '顶部居中放数量标题，左右各接一条细横线，线端放红色小方点。',
      '底部保留带刻度线的字幕条，网格整体做极轻微的缩放让画面保持呼吸。',
    ],
  },
  {
    code:'04', name:'三卡扇形轮播', start:3.25, end:5.2, key:4.0,
    method:'中心卡放大 + 左右邻卡倾斜堆叠 + 编号标题切换',
    observation:'当前画风卡放大居中并加白色圆角描边，左右邻卡缩小并向外倾斜，形成扇形画廊；顶部编号和画风名同步切换，卡片从右侧滑入顶替中心，底部圆点指示当前序号。',
    usage:'案例轮播 / 风格展示 / 作品集切换',
    steps:[
      '把当前画风卡放大居中并加白色圆角描边，左右邻卡缩小、外倾并压在中心卡后面。',
      '顶部显示两位数编号加画风名，两侧细线配红点；编号和标题随切换同步更新。',
      '下一张卡从右侧推入并顶替中心卡，底部圆点与刻度字幕条同步切换。',
    ],
  },
  {
    code:'05', name:'全屏卡片放大切换', start:8.8, end:10.45, key:9.6,
    method:'高亮卡片满幅展开 + 下一张接替中心',
    observation:'高亮画风卡放大到接近画幅宽度，左右邻卡退到边缘只露一部分；停留片刻后下一张卡从右侧滑入并继续放大，保持白边与底部刻度字幕条。',
    usage:'重点作品展示 / 单品大图 / 画廊转场',
    steps:[
      '把高亮卡片放大到接近画幅宽度，左右邻卡只留窄边并在两侧轻微错位。',
      '在卡片上停留约 1 秒让观众看清画风细节，保持圆角和白色描边。',
      '下一张卡片从右侧滑入并继续放大，底部字幕条随内容更新。',
    ],
  },
  {
    code:'06', name:'巨型描边字左右夹击', start:10.45, end:12.1, key:11.2,
    method:'左右分列巨型描边字 + 逐词弹入 + 红色横条强调',
    observation:'左侧“很难”用空心描边大字，右侧“找到”用实心大字，字号接近画幅高度的三分之一；两个词依次弹入，重点词底部加一条红色手绘横条，口播结束后一起退场。',
    usage:'口播重点词 / 观点强调 / 反常识标题',
    steps:[
      '左侧放白色空心描边大字，右侧放实心大字，字号压到画幅高度的三分之一。',
      '两个词按口播节奏依次弹入，右侧重点词底部叠一条红色手绘横条并略微倾斜。',
      '人像保持在两词之间，不遮挡眼睛与嘴部；口播结束后文字同步淡出。',
    ],
  },
  {
    code:'07', name:'浏览器叠卡滑入轮播', start:12.05, end:14.15, key:13.0,
    method:'三层浏览器窗口错位叠放 + 页内自动滚动',
    observation:'三个白色浏览器窗口卡片前后错位叠放，最前窗口略微倾斜；窗口内页按顺序自动滚动展示画风列表与筛选栏，左侧固定大数字“32 种画风”和红色短横线，顶部居中标题“画风志”。',
    usage:'网页/工具演示 / 界面展示 / 作品集',
    steps:[
      '做三层浏览器窗口卡片，按前大后小错位叠放，最前一层略微倾斜并带柔和投影。',
      '窗口内页按顺序自动滚动，露出筛选栏与多张画风卡片，营造真实浏览感。',
      '左侧固定超大数字与双行副标，顶部居中放栏目标题，底部保持刻度字幕条。',
    ],
  },
  {
    code:'08', name:'提示词详情卡点击复制', start:14.12, end:15.08, key:14.6,
    method:'列表卡翻转放大为详情文档 + 手型光标点击按钮',
    observation:'画风列表卡切换成提示词详情文档卡，左右露出色板与长文说明；白色手型光标移到“复制提示词”按钮并点击，按钮短暂变深；左侧固定大数字“103 组提示词”，随后进入红色斜帘转场。',
    usage:'提示词展示 / 知识付费 / 工具操作演示',
    steps:[
      '把列表卡翻转放大成文档详情卡，卡片内展示参考图、色板、正文和底部按钮。',
      '白色手型光标从右侧移入，停在“复制提示词”按钮上并点击一次，按钮颜色加深回应。',
      '左侧大数字与短红线保持固定，顶部栏目标题和底部刻度字幕条不变。',
    ],
  },
  {
    code:'09', name:'仓库卡与双扇卡片环绕', start:15.35, end:16.6, key:16.0,
    method:'中心信息卡 + 左右扇形卡片环 + 光标指引',
    observation:'中央显示 GitHub 图标、仓库类型说明和仓库名，左右两侧各有一个由卡片组成的扇形环缓慢开合旋转，形成对称动态相框；白色手型光标指向仓库名，底部保留刻度字幕条。',
    usage:'资源出处 / 仓库或链接页 / 片尾信息',
    steps:[
      '中央放图标、说明文字和加粗仓库名，四周留出足够黑色负空间。',
      '左右各做一个卡片扇形环，白卡背为主并点缀红色卡背，两环缓慢开合旋转。',
      '白色手型光标从右下移入指向仓库名，顶部品牌栏和底部字幕条保持固定。',
    ],
  },
  {
    code:'10', name:'取景框大字与箭头标注', start:16.62, end:19.85, key:17.8,
    method:'红色直角取景框 + 白色斜体大字 + 指针箭头 + 补充词弹出',
    observation:'左侧放白色斜体大字“Agent”，四角用红色直角括号围成取景框，底部红线向右延伸并以白色指针箭头收尾；右侧补充词“视频 AI”随口令弹出、停留再变暗，关键词最后缩小淡出。',
    usage:'口播关键词 / 概念解释 / 产品名称',
    steps:[
      '左侧放白色斜体大字，四角加红色直角括号形成取景框，字底部接一条向右延伸的红线。',
      '白色指针箭头停在词尾指向关键词，箭头保持轻微的上下浮动。',
      '右侧补充词按口播节奏弹出再变暗，人像保持在画面中右不遮挡关键词。',
    ],
  },
]

export const frameAtlasRows:FrameAtlasRow[]=definitions.map(d=>({
  id:`fx-frameatlas-${d.code}`, code:d.code, name:d.name, group:'暗场图鉴',
  startFrame:at(d.start), endFrame:at(d.end), keyFrame:at(d.key),
  method:d.method, observation:d.observation, usage:d.usage, steps:d.steps,
}))

export const frameAtlasReferenceIndex=new Map(frameAtlasRows.map(row=>[row.id,row]))

export const frameAtlasEffects=(frameAtlasRows.map((row):LibraryItem & {license:string}=>{
  const seconds=(row.endFrame-row.startFrame)/frameAtlasSource.fps
  const folder=`/library/fx/frame-atlas/${row.code}/`
  const rule='只借鉴动作和节奏，使用自己的画面、数据和文案。'
  return {
    id:row.id, name:row.name, category:'styles', mediaKind:'video', pattern:'paper',
    source:'抖音 · '+frameAtlasSource.author+'《'+frameAtlasSource.title+'》· '+clock(row.startFrame),
    sourceUrl:frameAtlasSource.url, sourceType:'frame-atlas', sourceCategory:'视频特效',
    sourcePack:frameAtlasSource.author+' · 画风志 Frame Atlas 特效拆解',
    sourceSubcategory:row.group, usageGroup:row.group,
    summary:row.observation, license:frameAtlasSource.license,
    preview:{posterUrl:folder+'poster.jpg', previewUrl:folder+'preview.mp4'},
    fields:{styleCategory:row.group, visualFeatures:row.method+' · '+row.observation, usage:row.usage,
      composition:row.steps[0], palette:'墨黑底 / 纸白卡片 / 信号红强调',
      typography:'超大白色无衬线数字与粗黑体标题', texture:'45° 细斜纹暗底与纸白卡片',
      lighting:'平面高对比，无真实光源'},
    prompt:[row.name+' · 参考时长 '+seconds.toFixed(2)+' 秒', rule, ...row.steps.map((s,i)=>(i+1)+'. '+s)].join('\n'),
    whiteModel:{skeleton:row.steps.join(' '), duration:Number(seconds.toFixed(2)), delay:0, distance:null, direction:row.method, easing:'按动作分段', skin:row.usage},
  }
}))
