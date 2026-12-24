import type {LibraryItem} from '@/pages/materialLibraryData'
import index from './index.json'
import local from './local.json'

// 音效只在浏览目录中与视觉参考汇合。不同的类型和 ID 前缀防止音效被写入视觉分镜。
// 本地采集与上游索引分别维护，不写入自动选声的 SFX Kit 清单。
const sounds = [
  ...index.map(sound=>({...sound, sourceGroup:'sfx-kit' as const, license:'CC0 1.0'})),
  ...local.map(sound=>({...sound, sourceGroup:'local-sounds' as const})),
]
export type Sound = typeof sounds[number]
export const soundSources = [
  {value:'sfx-kit', label:'SFX Kit', count:index.length},
  {value:'local-sounds', label:'本地采集', count:local.length},
]
export type SoundItem = Omit<LibraryItem,'category'|'mediaKind'> & {
  category:'sounds'
  mediaKind:'audio'
  license:string
  sound:Sound
}
export type CatalogItem = LibraryItem | SoundItem

export const soundItems:SoundItem[] = sounds.map(sound=>({
  id:'sound:'+sound.id, name:sound.name, sound, category:'sounds', mediaKind:'audio',
  source:sound.sourceGroup==='local-sounds'?sound.sourceTitle:'Wyzowl',
  sourcePack:sound.sourceGroup==='local-sounds'?'本地采集 · 音效':'SFX Kit · 音效',
  sourceCategory:'音效', sourceSubcategory:sound.group, license:sound.license,
  summary:sound.tags, remoteId:sound.id+'.wav', usageGroup:'声音设计',
  fields:{usage:'声音设计',styleCategory:sound.group,
    visualFeatures:sound.sourceGroup==='local-sounds'?sound.sourceTitle+' '+sound.sourceName:'Wyzowl SFX-Kit SFXKit',
    palette:'',typography:'',texture:'',lighting:'',composition:''},
  prompt:'', pattern:'editorial',
}))

export const soundGroups = new Map<string,number>()
for(const {group} of sounds)soundGroups.set(group,(soundGroups.get(group)||0)+1)
export const soundDurations = ['0.3 秒以内','0.3–1 秒','1 秒以上']
export const soundDuration = (seconds:number)=>soundDurations[seconds<=.3?0:seconds<=1?1:2]
