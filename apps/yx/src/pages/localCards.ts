import type {Category,LibraryItem,PreviewPattern} from './materialLibraryData'
type Effect={code:string;name:string;group:string;method:string;observation:string;usage:string;steps:string[];startFrame:number;endFrame:number;keyFrame:number}
const selection = (window as any).__library || {}
export const lensItems:LibraryItem[] = selection.lens || []
export const shotcraftItems:LibraryItem[] = selection.shotcraft || []
export const videoEffects:Effect[] = selection.effects || []
// Each recipe uses one of the original interactive vector previews.
const recipes:[Category,PreviewPattern,string,string][] = [
  ['camera-light','rack','前后景拉焦','先让眼睛落在前景轮廓，停一拍，再把焦点移向人物。'],
  ['camera-light','dolly','向主体推近','保持主体在画面中的位置，沿光轴缓慢推进，在表情变化前停住。'],
  ['camera-light','rim','侧逆光描边','暗背景前让光源退到主体侧后方，控制亮边只勾出朝光的一侧。'],
  ['motion','overshoot','弹性落版','标题快速到位后越过目标少许，反向收回，停在基线上。'],
  ['motion','mask','分行揭示','把每行放进独立裁切框，按阅读顺序依次展开并对齐左缘。'],
  ['motion','parallax','三层视差','前景移动较快，主体次之，背景缓慢跟随。移动前给各层留出画外余量。'],
  ['styles','palette','单色层级','用同一色相的五级明度区分背景、图形与信息重点。'],
  ['styles','typography','大字构图','标题占画面左侧，说明文字沿基线排齐，用一条短线引导视线。'],
  ['styles','paper','纸面拼贴','用留白和纸张边界分隔近景与远景，工整排布文字，图形允许轻微错位。'],
  ['engineering','hud','数据图形编排','先确定数字和单位，再放入图表。按结论出现的顺序安排关键帧。'],
  ['engineering','editorial','标题和正文编排','先排标题、分隔线与注释三层，分别预留入场、阅读和退出时长。']
]
export const localCards:LibraryItem[]=recipes.map(([category,pattern,name,summary])=>({
 id:'recipe-'+pattern,name,category,pattern,summary,prompt:summary,source:'刘量 · 视觉手法',
 sourceCategory:'自定义原创',mediaKind:'image',status:'confirmed',
 fields:{styleCategory:name,visualFeatures:summary,usage:summary,composition:summary,
 palette:'按原画面配色',typography:'留出字幕安全区',texture:'延续主体材质',lighting:'保持光源方向'},
 ...(['camera-light','motion'].includes(category)?{whiteModel:{
   skeleton:summary,duration:1.2,delay:0,distance:null,direction:'沿画面主轴',easing:'缓入缓出',skin:name
 }}:{})
}))
localCards.push(...(selection.items || []))
