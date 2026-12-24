import type {LibraryItem} from '@/pages/materialLibraryData'
import {clock, effectGroups as previousGroups, effectIndex as previousIndex,
  matchesLibrarySource as matchOriginal, videoEffectItems as existing} from '@/pages/videoEffects'
import source from './riemann/catalog.json'
import {frameAtlasEffects,frameAtlasReferenceIndex} from './frameAtlas'
import {bbVideoItems} from './bbVideo'

// 原片只用于动作对照，工程由本地绘制器独立出帧。
export const referenceIndex = new Map(source.effects.map(row=>[row.id,row]))
export const referenceSource = source
export const effectIndex = new Map([...previousIndex,...referenceIndex,...frameAtlasReferenceIndex])
export const fxLicense="本机程序绘制，参考原片的商业授权未核实"
const pack = source.author+' · '+source.title
const references = source.effects.map((row):LibraryItem & {license:string}=>{
  const {id,name,code,group,startFrame,endFrame,method,observation,steps,usage}=row
  const seconds=(endFrame-startFrame)/source.fps
  const folder='/library/engineering/motiongit/fx-riemann__'+code+'/'
  const rule='只借鉴动作和节奏，使用自己的画面、数据和文案。'
  return {
    id,name,category:'styles',mediaKind:'video',pattern:'paper',
    source:'抖音 · '+pack+' · '+clock(startFrame),sourceUrl:source.url,sourceCategory:'视频特效',
    sourcePack:pack,sourceSubcategory:group,usageGroup:group,summary:observation,license:fxLicense,
    preview:{posterUrl:folder+'poster.jpg',previewUrl:folder+'preview.mp4'},
    fields:{styleCategory:group,visualFeatures:method+' · '+observation,usage,composition:steps[0],
      palette:'沿用项目配色，突出关键动作',typography:'文字与镜头分层，给主体留出空间',
      texture:'沿用项目材质',lighting:'高光跟随动作，保留轮廓'},
    prompt:[name+' · 参考时长 '+seconds.toFixed(2)+' 秒',rule,...steps.map((s,i)=>(i+1)+'. '+s)].join('\n'),
    whiteModel:{skeleton:steps.join(' '),duration:seconds,delay:0,distance:null,direction:method,easing:'按动作分段',skin:usage}
  }
})
export const videoEffectItems=[...existing,...references,...frameAtlasEffects,...bbVideoItems]
export const effectGroups=Array.from(new Set([...previousGroups.map(g=>g.value),...source.effects.map(row=>row.group),'暗场图鉴']))
export function matchesLibrarySource(item:LibraryItem, group:string){
  return group==='video-effects'?effectIndex.has(item.id):matchOriginal(item,group)
}

// 工程与视频特效各有一个可定位的入口。分镜统一写入 fx-riemann 编号。
export const fxProjects=references.map((item,i):LibraryItem & {license:string}=>{
  const row=source.effects[i]
  return {...item,id:'eng-riemann-'+row.code,name:'独立工程 '+row.code+' · '+row.name,
    category:'engineering',sourceCategory:'完整模板',sourcePack:'黎曼猜想 · 可编辑特效工程',
    source:'本机绘制 · 独立 HTML 工程',sourceUrl:undefined,preview:undefined,whiteModel:undefined,
    engineering:{templateType:'独立 HTML 工程',purpose:row.usage,inputs:['文本','场景数据'],params:['配色','数量','强度','时长','画幅'],
      outputs:['MP4','PNG','HTML','JSON'],runtime:'支持 H.264 编码的桌面浏览器',version:'1',license:item.license,commercial:'check-required',
      boundary:'本地程序绘制，原片只供对照。',zone:'可编辑视频特效'}}
})
