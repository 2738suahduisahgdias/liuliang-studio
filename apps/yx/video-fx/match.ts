import {scenes,options,codeOf,type FxOptions} from './options'
import type {Shot} from '../directorPlan'

// 每条规则要求本镜的具体动作与对象同时出现，通用词“推进”“数据”不会单独触发。
const signals:RegExp[][]=[
 [/白球|小球|球体|球沿|球跳/,/格子|数轴|格跳|踩亮|命中|质数|计数/],
 [/拉远|退到|缩放|拉开|缩小|从单格|放大范围|退回/,/曲线|累积图|累计图|增长图/],
 [/阶梯|台阶/,/基准线|偏差|误差|差值|填色|差距|填充/],
 [/棱镜|分光镜/,/光束|折线|分光|波|分解|射线/],
 [/波形|波浪|正弦波|谐波|叠波|多个波|波叠|波的叠加|曲线/,/叠加|逼近|拟合|贴合|还原台阶|合成阶梯/],
 [/阶梯|台阶|楼梯/,/跟拍|掠过|后退|倒退|倒着|追随|跟着跳/],
 [/柱子|立柱|单柱|柱形|柱状|一根柱|柱体/,/突破|超出|冒头|冲高|越过|抬头|跳升|异常/],
 [/旧稿|旧纸|稿纸|手稿|纸页|历史档案|泛黄|文稿/,/年代|年份|年表|年数|年轮|\d{4}年/],
 [/柱阵|柱林|柱群|成排的柱|一排柱|密集的柱/,/穿行|穿梭|飞行|累加|计数|数字|掠过/],
 [/双列|左右两列|两列|左右对照|两组数据|两排/,/光点|横线|亮起|连线|点阵|对应|对比/],
 [/纸页|纸堆|论文|文件|纸张|一叠纸|稿纸|文稿|资料/,/堆高|叠高|摞|垒起|堆成|堆叠|叠成|堆积/],
 [/文档|资料页|论文|文件|书页|报告页|文章|页面/,/并排|转到侧面|退至|退到角落|侧转|并列|缩到角落|翻转/],
 [/代码|程序行|源码|编程/,/行数|累计|堆成|堆叠|计数|长高|塔|累加/],
 [/塔角|塔楼|塔身|楼角|高楼|墙面|墙角/,/绕过|绕行|贴墙|贴着墙|贴近墙|转过|绕角|参照物/],
 [/人群|人海|人堆|听众|观众席/,/红叉|红色叉|打叉|否决|叉号|否定/],
 [/横甩|甩镜|塔楼|塔身|高塔|塔面|横摇/,/扫描|扫过|亮线向上|扫光|上扫/],
 [/拼图|拼块|地砖|拼板|拼片/,/俯看|俯视|上升|升高|升起|鸟瞰|显形|全貌|高空/],
 [/光带|条纹|光条|发光线|光栅|发光条/,/冲入|冲进|穿过|冲向|推入|双标记|双符号|拉回|钻进/],
 [/天际线|楼群|塔群|高楼群|城市轮廓/,/单塔|一座|一栋|扩展|扩成|展开|引导线|拉开|铺开/],
 [/片尾|结尾|尾声|收尾|背景退远|背景后退|淡出/,/提问|问句|问题|逐行|发问|反问/]
]
export function matchScene(text:string){
 const direct=/\b(?:fx|eng)-riemann-(0[1-9]|1[0-9]|20)\b/i.exec(text)
 if(direct)return direct[1]
 for(const row of scenes)if(text.includes(row.name))return row.code
 const hit=signals.findIndex(group=>group.every(rule=>rule.test(text)))
 return scenes[hit]?.code||''
}
export function forShot(code:string,shot:Shot,ratio:string):FxOptions{
 const text=[shot.line,shot.action,shot.motion].join('，').replace(/(?:fx|eng)-riemann-\d\d/gi,'')
 const p=options(code,{ratio})
 if(code==='08'){
   const years=[...new Set(text.match(/(?<!\d)[12]\d{3}(?!\d)/g)||[])]
   if(years.length>=2)p.data=years.slice(0,2).join(',')
   else p.subtitle='年份演示'
 }
 if(code==='09'||code==='13'){
   const raw=text.replace(/\d{1,3}(?:[,，]\d{3})+(?!\d)/g,n=>n.replace(/[,，]/g,''))
   const value=(code==='13'?/(\d+(?:\.\d+)?)\s*([万亿]?)\s*行/:/(?:累加到|计数到|增至|终值|到|达|共|至)\s*(\d+(?:\.\d+)?)\s*([万亿]?)/).exec(raw)
   const number=value?Number(value[1])*(value[2]==='万'?1e4:value[2]==='亿'?1e8:1):0
   if(number>0&&Number.isSafeInteger(number))p.data=String(number)+(code==='13'?',行':'')
   else {p.data=code==='13'?'1000,行':'10000';p.subtitle='示例数据'}
 }
 if(code==='20'){
   const question=shot.line.match(/[“「]([^”」]{1,48}[?？])[”」]/)?.[1]||shot.line.match(/[^，。！？：,!?]{2,32}[?？]/)?.[0]
   if(question)p.title=question
 }
 return p
}
export const fxId=(id:string)=>codeOf(id)?'fx-riemann-'+codeOf(id):id
