import source from './riemann/catalog.json'

export const product='刘量 · AI 导演工作台与视频特效动效素材库'
export const scenes=source.effects
export const codeOf=(id:string)=>/^(?:eng|fx)-riemann-(0[1-9]|1[0-9]|20)$/.exec(id)?.[1]||''
export const spec=(code:string)=>{
  const n=Number(code)-1,row=scenes[n]
  if(!row||row.code!==code)throw Error('未知特效编号')
  const [label,min,max,amount,hint,data='']=controls[n]
  return {label,min,max,amount,hint,data,row,frames:row.endFrame-row.startFrame}
}
const controls:[string,number,number,number,string,string?][]=[
 ['经过格数',6,28,12,'命中格号，如 2,3,5,7,11。留空按质数'],
 ['统计上限',100,10000,10000,'累计曲线的里程碑，如 10,100,1000,10000'],
 ['台阶格数',10,36,18,'抬升格号，如 2,3,5,7,11,13,17'],
 ['分光束数',3,9,6,'每束波的周期数，如 6,8,9,11,13,15'],
 ['叠加层数',8,10000,10000,'目标抬升格号，如 2,3,5,7,11,13,17,19'],
 ['跳跃次数',5,24,14,'格子编号，如 10,20,30,40。后续按末间距延伸'],
 ['柱子数量',8,24,14,'柱高百分比 10–90，如 56,66,52,67,49,60'],
 ['纸面行数',8,28,16,'起年,止年,节点年 短注，可加三个节点','1859,2026,1900,2000'],
 ['柱列密度',32,160,96,'计数终值，输入连续数字','12363153437138'],
 ['每列点数上限',6,42,23,'左列,右列，可追加成对高度，如 甲,乙,1,2,4,7。自定数据按实际对数显示，超出上限截取','序列 A,序列 B'],
 ['纸张批数',6,50,24,'底座文字','研究文稿'],
 ['资料页数',2,8,4,'用逗号分隔各页标题','摘要,方法,结果,附录'],
 ['代码层数',30,180,110,'计数终值,单位','17374215,行'],
 ['塔身纹理层数',40,180,120,'参照楼高度 15–135%','65'],
 ['人群人数',8,70,32,'红叉出现进度 28–89%','48'],
 ['扫描次数',1,4,2,'扫描起始进度 18–67%','27'],
 ['地面拼块数',12,96,64,'色号 1–4，如 1,3,4,2,2,1'],
 ['发光条纹层数',40,180,100,'左右标记尺寸 25–190%','100,100'],
 ['塔楼数量',3,42,9,'各塔高度 10–150%，如 60,80,40,90'],
 ['塔楼数量',3,42,26,'各塔高度 10–150%，如 60,80,40,90']
]
export const palettes=[
 {accent:'#ffce74',secondary:'#8bdcff',ink:'#f4f8ff',bg:'#101b32'},
 {accent:'#bf5417',secondary:'#285fc1',ink:'#15284d',bg:'#f0f6ff'},
 {accent:'#ff9985',secondary:'#d0bbff',ink:'#fff7f3',bg:'#32224e'}
]
export type FxOptions=typeof palettes[number]&{amount:number;seed:number;data:string;title:string;subtitle:string;intensity:number;transparent:boolean;ratio:string;frames:number;size:number}
export function options(code:string,input:Partial<FxOptions>={}):FxOptions{
 const cur=spec(code)
 const valid=(v:unknown,d:number,l:number,r:number)=>Number.isFinite(v)?Math.max(l,Math.min(r,Number(v))):d
 const str=(s:unknown,d:string,n=72)=>typeof s==='string'?Array.from(s).slice(0,n).join('').replace(/[\r\n]/g,'|'):d
 const colors={...palettes[0]}
 for(const k of Object.keys(colors) as (keyof typeof colors)[]){
   if(/^#[0-9a-f]{6}$/i.test(String(input[k])))colors[k]=String(input[k])
 }
 return {...colors,seed:Math.round(valid(input.seed,37,1,99999)),intensity:valid(input.intensity,1,.3,2),
  title:str(input.title,code==='20'?'下一步，|你会怎么做？':''),subtitle:str(input.subtitle,''),data:str(input.data,cur.data,420),
  transparent:input.transparent===true,amount:Math.round(valid(input.amount,cur.amount,cur.min,cur.max)),
  ratio:['9:16','16:9','1:1'].includes(String(input.ratio))?String(input.ratio):'9:16',
  frames:Math.round(valid(input.frames,cur.frames,15,900)),size:input.size===1080?1080:540}
}
export function dimensions(p:FxOptions){
 const a=p.size,b=Math.round(a*16/9)
 return p.ratio==='9:16'?[a,b]:p.ratio==='16:9'?[b,a]:[a,a]
}
