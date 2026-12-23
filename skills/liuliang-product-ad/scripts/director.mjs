#!/usr/bin/env node
// Keep a frozen brief intact. Build new briefs through the installed director's real matcher.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const fail = msg => { throw Error(msg) }
const str = (v, field) => typeof v==='string' && v.trim() ? v.trim() : fail('请填写 '+field)
const check = (test, msg) => { if (!test) fail(msg) }
const knownFps = [24,25,30,50,60]
const ratios = ['16:9','9:16','1:1']
const {values:a}=parseArgs({options:{in:{type:'string'},out:{type:'string'},gallery:{type:'string'},help:{type:'boolean'},standalone:{type:'boolean'}}})
const help = 'node director.mjs --in plan.json --out 新目录 [--gallery 素材库目录 | --standalone]。也可导入「刘量 · AI 导演与特效工作台」的 brief.json 或 project.json。'

function makePlan(data){
  const {fps=24,ratio='16:9',shots}=data
  check(knownFps.includes(fps)&&ratios.includes(ratio),'检查 fps 和 ratio')
  check(Array.isArray(shots)&&shots.length,'缺少 shots')
  const subject=str(data.title,'title'), goal=str(data.goal,'goal')
  let elapsed=0
  const prepared=shots.map((s,i)=>{
    const n=i+1,frames=s.frames
    check(Number.isSafeInteger(frames)&&frames>0,'第 '+n+' 镜的 frames 需要正整数')
    const line=str(s.line,'镜 '+n+' line')
    const scene={title:s.title||line.slice(0,18),line,action:s.action||line,purpose:s.purpose||line,
      camera:str(s.camera,'镜 '+n+' camera'),sound:s.sound??'',cut:s.cut??'按动作或构图接续。',
      check:s.check??'核对产品身份、材质、视线与声音落点。',method:s.method,refs:[]}
    for(const [k,v] of Object.entries(scene))if(k!=='refs'&&v!=null)check(typeof v==='string','字段类型错误 '+k)
    const startFrame=elapsed
    elapsed+=frames
    return {...scene,number:n,startFrame,endFrame:elapsed,foley:s.foley}
  })
  return {subject,goal,tone:data.tone??'',fps,ratio,shots:prepared,seconds:elapsed/fps}
}

async function run(){
  if(a.help){console.log(help);return}
  if(!a.in||!a.out)fail(help)
  check(!(a.standalone&&a.gallery),'--standalone 与 --gallery 只能选一项')
  const input=JSON.parse(readFileSync(resolve(a.in),'utf8'))
  const out=resolve(a.out)
  check(!existsSync(out),'请指定尚不存在的输出目录，不覆盖原方案')
  let brief,project,plan,size=0,mode='导入原执行单'
  if(input.schema==='liuliang.brief.v1'){
    check(input.direction&&['liuliang-product-ad','liuliang-film'].includes(input.owner)&&!input.clips?.length,'仅接收「刘量 · AI 导演与特效工作台」的原创片执行单。实录素材使用原剪辑流程。')
    brief=input
  }else{
    const saved=Array.isArray(input.scenes)
    if(!saved)plan=makePlan(input)
    if(a.standalone){
      check(!saved,'已有导演项目需通过本机素材库解释。可改用已导出的 brief.json。')
      mode='独立时间线，未调用素材库'
    }else{
      const root=a.gallery||process.env.LIULIANG_GALLERY
      check(root?.trim(),'请用 --gallery 指定受信任的完整版「刘量 · AI 导演与特效工作台」目录，或用 --standalone 编排独立时间线。')
      const mod=join(resolve(root),'tools','auto-brief.mjs')
      if(!existsSync(mod))fail('未找到「刘量 · AI 导演与特效工作台」。可用 --gallery 指定位置，或用 --standalone 仅生成时间线。')
      const desk=await import(pathToFileURL(mod).href)
      if(saved){
        check(input.genre!=='talk','实录口播不能改走广告自动配乐')
        desk.copyStoryboard(input,'validation')
        project=input
        mode='保留项目原选材'
      }else{
        check(plan.shots.length<=80 && plan.seconds>=1 && plan.seconds<=3600 && plan.shots.every(s=>s.endFrame-s.startFrame>=2),
          '超出「刘量 · AI 导演与特效工作台」可编辑的项目范围，可加 --standalone 独立编排。')
        const base=desk.createProject('brand',false)
        const scenes=plan.shots.map((s,i)=>{
          const {number,startFrame,endFrame,foley,...fields}=s
          const phase=plan.shots.length===1?3:Math.round(3*i/(plan.shots.length-1))
          return {...fields,phase,method:s.method||base.scenes[phase].method,weight:endFrame-startFrame-1}
        })
        const {shots,...spec}=plan
        const p={...base,...spec,scenes}
        desk.copyStoryboard(p,'validation')
        project=desk.autoCast(p,desk.items)
        size=desk.items.length
        mode='刘量 · AI 导演与特效工作台自动选材'
      }
      brief=desk.handoff(project)
    }
  }
  const source=brief?.direction||plan
  const {fps,shots}=source
  const ratio=brief?.ratio||plan?.ratio
  check(knownFps.includes(fps)&&ratios.includes(ratio)&&Array.isArray(shots)&&shots.length,'帧率、画幅或分镜无效')
  let frames=0
  const compact=shots.map((s,i)=>{
    check(s.number===i+1&&s.startFrame===frames&&Number.isSafeInteger(s.endFrame)&&s.endFrame>frames,'分镜时间不连续，镜 '+(i+1))
    if(plan)check(s.endFrame===plan.shots[i].endFrame,'选材改变了时间线，停止')
    frames=s.endFrame
    const refs=s.refs??[]
    check(Array.isArray(refs)&&refs.every(r=>r?.id&&r.title),'参考缺少编号或名称')
    return {...s,refs,frames:s.endFrame-s.startFrame,foley:plan?.shots[i].foley??s.foley}
  })
  if(brief)check(frames===Math.round(source.duration*fps),'总时长与帧号不一致')
  const timeline={title:brief?.title||plan.subject,goal:source.goal,tone:brief?.effect||plan?.tone,
    fps,ratio,frames,seconds:frames/fps,selection:mode,catalogSize:size||undefined,shots:compact}
  mkdirSync(out)
  function save(name,data){writeFileSync(join(out,name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})}
  save('timeline',timeline)
  if(brief)save('brief',brief)
  if(project)save('project',project)
  console.log(mode,frames+' 帧',shots.length+' 镜',compact.flatMap(s=>s.refs).length+' 条参考。未导入任何预览媒体。')
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
