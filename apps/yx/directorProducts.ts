import vehicle from './技能/liuliang-product-director/references/vehicle.json'
import electronics from './技能/liuliang-product-director/references/electronics.json'
import software from './技能/liuliang-product-director/references/software.json'
import appliance from './技能/liuliang-product-director/references/appliance.json'
import food from './技能/liuliang-product-director/references/food.json'
import beauty from './技能/liuliang-product-director/references/beauty.json'
import fashion from './技能/liuliang-product-director/references/fashion.json'
import furniture from './技能/liuliang-product-director/references/furniture.json'
import industrial from './技能/liuliang-product-director/references/industrial.json'
import jewelry from './技能/liuliang-product-director/references/jewelry.json'

export const products=[vehicle,electronics,software,appliance,food,beauty,fashion,furniture,industrial,jewelry]
export const names:Record<string,string>={vehicle:'汽车',electronics:'数码硬件',software:'软件应用',appliance:'智能家电',food:'食品饮品',beauty:'美妆护肤',fashion:'鞋服箱包',furniture:'家居家具',industrial:'工业设备',jewelry:'珠宝腕表'}
export function detectProduct(idea:string){
  const text=idea.toLowerCase().replace(/(不要|不拍|不包含|禁止|避免|排除|不用|不出现)[^，。；！？,;\n]*/g,'')
  const hits=products.flatMap(p=>p.match.map(name=>{
    const term=name.toLowerCase()
    const pos=/^[\x00-\x7F]+$/.test(term)?text.search(new RegExp('(?<![a-z])'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![a-z])')):text.indexOf(term)
    return {p,name,pos}
  })).filter(x=>x.pos>=0)
  return hits.sort((a,b)=>b.name.length-a.name.length||a.pos-b.pos||a.p.id.localeCompare(b.p.id))[0]
}
export function productRule(p:typeof vehicle,genre:string){
  const ad=genre==='brand'
  const beats=ad?p.beats:p.demoBeats
  return {id:'product/'+genre+'/'+p.id,genre,title:p.name,name:p.name+' · '+(ad?'品牌广告':'产品演示'),seconds:30,unit:'步',evidence:p.evidence,
    method:(ad?'先建立辨识点，用材质和光线形成记忆，收回整件产品。':'先给任务起点，在同一个对象上完成操作并复查结果。')+(ad?p.intent:p.demoIntent),
    camera:p.camera,motion:p.action+p.motion,sound:p.sound,adapt:p.identify+p.material+p.evidence+p.avoid,
    beats:beats.map(b=>({...b,title:b.task,at:0,seen:''}))}
}
