import type { LibraryItem } from '@/pages/materialLibraryData'
import type { CatalogItem } from './motion-sfx/SoundCatalog'
import {codeOf} from "./video-fx/options"
import { fxLicense,effectIndex, referenceIndex, referenceSource } from './video-fx/catalog'
import { crafts } from './directorCraft'
import {caseWords} from './directorCases'
import type { Project, Ref, Shot } from './directorPlan'
import {kouboMap} from './motion-sfx/koubo/catalog'
import measurements from './LibraryPreviewMeta.json'

// 按预览路径关联《工程模板逐项验收.jsonl》中确实能播放的记录。未知画幅保留空值。
const measured:Record<string,number[]> = measurements
export function previewInfo(item:CatalogItem) {
  if(item.category==='sounds')return {aspect:'',seconds:item.sound.seconds}
  const ref=referenceIndex.get('fx-riemann-'+codeOf(item.id))
  if(ref)return {aspect:'竖屏',seconds:(ref.endFrame-ref.startFrame)/referenceSource.fps}
  const data=measured[item.preview?.previewUrl||'']
  if(!data) return {aspect:'',seconds:0}
  const [width,height,seconds]=data
  return {aspect:width===height?'方形':width>height?'横屏':'竖屏',seconds}
}

export const libraryTabs = ['all','methods','camera-light','motion','effects','sounds','styles','engineering'] as const
export const personalTabs = ['shot','mine','favorites','recent'] as const
export type Section = typeof libraryTabs[number] | typeof personalTabs[number] | 'director'|'mix'
export const titleOf:Record<Section,string>={
  all:'全部素材', director:'导演台', methods:'导演方法', 'camera-light':'运镜光影',
  motion:'动效设计', effects:'视频特效', sounds:'音效', styles:'视觉风格',engineering:'工程模板',
  shot:'本镜已选',mine:'本项目已选',favorites:'我的收藏',recent:'最近看过',mix:'动效混搭'
}
export const personal = (section:Section) => personalTabs.some(s=>s===section)

export function routeSection(segment:string|undefined,p:URLSearchParams):Section|null {
  const scope=p.get('scope')
  if(scope==='all' && ['motion','styles','camera-light','engineering'].includes(segment||''))return 'all'
  if(segment==='mine'||segment==='favorites'&&scope==='project'){
    return personalTabs.find(s=>s===scope)||'mine'
  }
  if(segment==='all'&&p.get('type')==='methods')return 'methods'
  if(segment==='all'&&p.get('type')==='sounds')return 'sounds'
  if(segment==='styles'&&p.get('collection')==='video-effects')return 'effects'
  if(['director','camera-light','motion','styles','engineering','favorites','mix','all'].includes(segment||''))return segment as Section
  return null
}
export function urlOf(section:Section){
  switch(section){
    case 'methods':return '/library/all?type=methods'
    case 'sounds':return '/library/all?type=sounds'
    case 'effects':return '/library/styles?collection=video-effects'
    case 'shot':case 'recent':return '/library/mine?scope='+section
    default:return '/library/'+section
  }
}
export const methodKey=(id:string)=>'craft:'+id
export const methodMap = new Map(crafts.map(c=>[methodKey(c.id),c]))
// 经典方法使用原始 craft ID 写回方案，仅在浏览时提供卡片表示，不进入素材生成管线。
export const methodCards:LibraryItem[] = crafts.map(c=>({
  id:methodKey(c.id),name:c.name,category:'director',sourceCategory:'经典方法',sourceSubcategory:c.group,
  source:c.source, sourceUrl:c.url, mediaKind:'image',pattern:'editorial',
  fields:{styleCategory:c.group,usage:c.when,visualFeatures:c.do,composition:c.example,palette:'',typography:'',texture:'',lighting:''},
  usageGroup:c.group,prompt:c.do,summary:c.summary,
}))

export function itemType(m:CatalogItem):Section{
  if(m.category==='director')return 'methods'
  if(effectIndex.has(m.id))return 'effects'
  return m.category==='identity'?'all':m.category
}
export function itemLabel(m:CatalogItem){
  return methodMap.has(m.id)?'经典方法':m.category==='director'?'实战手法':titleOf[itemType(m)]
}
export function permission(m:CatalogItem){
  if(m.category==='sounds')return m.license
  if(codeOf(m.id))return fxLicense
  if(kouboMap.has(m.id))return kouboMap.get(m.id)!.license
  return m.engineering?.license||m.lens?.license||m.shotcraft?.license||''
}
export function usageTerms(m:CatalogItem){
  return m.usageGroups?.length?m.usageGroups:[m.usageGroup||m.fields.usage]
}
export const useCases = ['全部用途','做转场','做开场','讲数据','打字幕','演示产品','剪旅行片','做收尾'] as const
export type UseCase=typeof useCases[number]
export function usesFor(m:CatalogItem){
  if(m.category==='sounds')return ['全部用途'] as UseCase[]
  const brief=[m.name,m.sourceCategory,m.sourceSubcategory,...usageTerms(m),methodMap.get(m.id)?.terms].filter(Boolean).join(' ')
  const result:UseCase[]=['全部用途']
  if(['转场','转场与递接'].includes(m.sourceCategory)||m.sourceSubcategory==='转场衔接'||
      (m.sourceType==='motion-prompt'&&/转场|衔接|擦除/.test(brief)))result.push('做转场')
  if(/开场|开头|片头|起手/.test(brief))result.push('做开场')
  if(/数据|图表|指标|统计/.test(brief)||(referenceIndex.has(m.id)&&m.sourceSubcategory==='原理讲解'))result.push('讲数据')
  if(/字卡|字幕|标题|大字|文字与主张|手写标注/.test(brief))result.push('打字幕')
  if(/产品|演示|界面|交互|商品/.test(brief))result.push('演示产品')
  if(/旅行|旅拍|地标|景点|游记|旅途|vlog/i.test(brief+' '+m.summary))result.push('剪旅行片')
  if(/尾声|收尾|结尾|片尾|落版/.test(brief))result.push('做收尾')
  return result
}
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().trim()
export function tokens(query:string){ return normalize(query).split(/\s+/).filter(Boolean) }
export function searchIndex(m:CatalogItem){
  const method=methodMap.get(m.id)
  const use=usesFor(m)
  const name=normalize(m.name)
  const group=normalize([itemLabel(m),m.sourceCategory,m.sourceSubcategory,m.sourcePack,
    ...usageTerms(m),m.fields.usage,method?.terms,method&&caseWords(method.id),method?.source,m.artistName,m.artistStyle,m.lens?.englishName,
    m.shotcraft?.cardName,...use.slice(1)].filter(Boolean).join(' '))
  // 不在 JSON、内部路径和通用生产提示词中搜索，避免“字幕”等词的误命中。
  const desc=normalize([m.summary,m.officialUse,m.fields.visualFeatures,m.shotcraft?.intention,m.shotcraft?.use,
    m.director?.objective,method?.example,m.official?.motionPrompt?.tags?.join(' '),m.remoteId,m.id].filter(Boolean).join(' '))
  return {item:m,kind:itemType(m),name,group,desc,use,...previewInfo(m)}
}
export type Entry=ReturnType<typeof searchIndex>
export function rankTerms(x:Entry,terms:string[]){
  let total=0
  for(const term of terms){
    if(x.name===term)total+=100
    else if(x.name.startsWith(term))total+=50
    else if(x.name.includes(term))total+=40
    else if(x.group.includes(term))total+=15
    else if(x.desc.includes(term))total+=1
    else return -1
  }
  return total
}

export type Placement={all:boolean;shots:number[];ref?:Ref}
export function placements(p:Project,shots:Shot[]){
  const index=new Map<string,Placement>()
  function remember(id:string,shot:number|null,ref?:Ref){
    const placement:Placement=index.get(id)||{all:false,shots:[]}
    if(shot===null)placement.all=true
    else if(!placement.shots.includes(shot))placement.shots.push(shot)
    if(ref)placement.ref=ref
    index.set(id,placement)
  }
  if(p.look)remember(p.look.id,null,p.look)
  if(p.lead)remember(methodKey(p.lead),null)
  shots.forEach((s,i)=>{
    remember(methodKey(s.method.id),i)
    s.refs.filter(r=>r.id!=='mix-note').forEach(r=>remember(r.id,i,r))
  })
  return index
}
export function inShot(placement:Placement|undefined,i:number){
  return !!(placement?.all||placement?.shots.includes(i))
}
const turnExamples=['甩镜转场','打印纸飞过镜头，藏住切点','匹配剪辑','琥珀漏光烧切','从平面胶片退到微缩桌景','遮挡转场','双门裂开','同机位叠化，桌面从乱到整','钻进按钮','立方体旋页','纸堆快速收回打印机','变形带过去']
export function turnRank(m:CatalogItem){const index=turnExamples.indexOf(m.name);return index===-1?turnExamples.length:index}
