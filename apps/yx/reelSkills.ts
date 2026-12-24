import {products,productRule} from './directorProducts'
import brand from './技能/liuliang-reel/references/brand.json'
import product from './技能/liuliang-reel/references/product.json'
import story from './技能/liuliang-reel/references/story.json'
import travel from './技能/liuliang-reel/references/travel.json'
import talk from './技能/liuliang-reel/references/talk.json'

export type ReelSkill={id:string;version:1}
export type ReelRule=typeof product
export const reelRules:Record<string,ReelRule>={brand,product,story,travel,talk}
const bySample:Record<string,ReelRule>=Object.fromEntries([...Object.values(reelRules),...products.flatMap(p=>['brand','product'].map(g=>productRule(p,g)))].map(rule=>[rule.id,rule]))
export function reelFor(ref?:ReelSkill){
  return ref?.version===1&&Object.prototype.hasOwnProperty.call(bySample,ref.id)?bySample[ref.id]:undefined
}
export function beatLabel(first?:number,last?:number){
  return first===last?String(first):first+'–'+last
}
export function checkReel(data:{reelSkill?:ReelSkill;genre:string;scenes:{reelBeat?:number;reelEnd?:number;motion?:string}[]}){
  if(!data.reelSkill)return
  const rule=reelFor(data.reelSkill)
  let next=1
  if(!rule||rule.genre!==data.genre||!data.scenes.every(s=>{
    if(s.reelBeat!==next||!Number.isInteger(s.reelEnd)||s.reelEnd!<next||!s.motion?.trim())return false
    next=s.reelEnd!+1
    return true
  })||next!==rule.beats.length+1)throw Error('当前模板与分镜步骤不匹配，请检查调度顺序。')
}
