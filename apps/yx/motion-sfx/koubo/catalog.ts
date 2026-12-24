import type {LibraryItem} from '@/pages/materialLibraryData'
import rows from './clips.json'
import sounds from '../local.json'

export const packName='口播字效'
export const kouboURL='/library/motion?q='+encodeURIComponent(packName)
export const motionKey=(key:string)=>'koubo9f5ad-'+key
export const kouboMap=new Map(rows.map(c=>[motionKey(c.id),c]))
export const cueSounds=new Map(sounds.map(s=>[s.id,s]))
export const pairedIds=new Set(rows.flatMap(c=>c.cues.map(hit=>String(hit[0]))))
export const clipPath=(key:string)=>'/library/engineering/motiongit/koubo9f5ad__'+key+'/'
export const frameTime=(f:number)=>Math.floor(f/30)+' 秒 '+String(f%30).padStart(2,'0')+' 帧'
export const kouboItems:(LibraryItem & {license:string})[]=rows.map((clip,i)=>{
  const root=clipPath(clip.id)
  const sound=cueSounds.get(String(clip.cues[0][0]))!
  const id=motionKey(clip.id)
  const usage='口播字幕'
  const duration=Number((clip.frames/30).toFixed(3))
  const skeleton=clip.action+'匹配「'+sound.name+'」，卡点为预览第 '+clip.cues.map(c=>Number(c[1]).toFixed(2)).join('、')+' 帧（首帧为 0）。'
  const skin='替换为本镜关键词，保留原始进场顺序和声音落点。'
  return {
    id,name:clip.name,category:'motion',mediaKind:'video',pattern:'hud',
    source:'《'+clip.sourceTitle+'》 · '+frameTime(clip.start),sourceCategory:packName,
    sourceSubcategory:'口播文字动画',sourcePack:'本地采集 · 口播字效',license:clip.license,
    remoteId:id,usageGroup:usage,
    preview:{posterUrl:root+'poster.jpg',previewUrl:root+'preview.mp4'},
    summary:'配音效「'+sound.name+'」 · '+clip.action,
    fields:{styleCategory:packName,usage,composition:skeleton,
      visualFeatures:[clip.sourceTitle,clip.label,clip.name,'口播文字动效 口播文字动画 口播提示音 口播音效 文字特效 字幕动画 带声 文字入场 剪映 可换字',i===0?'片头':i===rows.length-1?'片尾':'',sound.id,sound.sourceName,sound.name].join(' '),
      palette:'暖白、深蓝和橙色',typography:'粗体窄字、轻微斜切',texture:'浅色方格',lighting:'柔光'},
    prompt:'「'+clip.name+'」'+skeleton+skin+' 音效文件 '+sound.id+'.wav。',
    whiteModel:{duration,delay:0,distance:null,direction:clip.direction,easing:clip.easing,skeleton,skin}
  }
})
