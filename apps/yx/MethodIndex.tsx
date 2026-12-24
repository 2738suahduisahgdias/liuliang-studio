import {useState} from 'react'
import {ArrowUpRight, PlayCircle} from 'lucide-react'
import type {Craft} from './directorCraft'
import {studies} from './directorCases'
import files from './director-photos/sources.json'
import {MethodDemo} from './MethodDemo'

type Portrait={credit:string;license:string;url:string;licenseUrl?:string}
const photos:Record<string,Portrait>=files
function Portrait({slug,name}:{slug:string;name:string}){
  const [failed,fail]=useState(false)
  return !photos[slug]||failed?null:<img loading="lazy" data-director={slug} alt={name+(slug==='badham'?'片场背影':'照片')} src={'/library/engineering/motiongit/director__'+slug+'/poster.jpg'} onError={()=>fail(true)}/>
}
export function MethodCover({craft}:{craft:Craft}){
  const c=studies[craft.id]
  if(!c)return <span className="lb-cover"><strong>{craft.name}</strong></span>
  return <span className="case-cover">
    <Portrait slug={c.key} name={c.name}/>
    <span className="case-by"><strong>{c.name}</strong><small lang="en">{c.en}</small></span>
  </span>
}
export function CaseStudy({craft}:{craft:Craft}){
  const c=studies[craft.id]
  const pic=c&&photos[c.key]
  const [demo,show]=useState(false)
  return <>
    {c&&<section className="case-detail" aria-label="导演与作品">
      <div className="case-summary">
        <Portrait slug={c.key} name={c.name}/>
        <div><strong>{c.name}</strong> <small>{c.en}</small>
          <h3>《{c.film}》<small>{c.original}</small></h3>
          <span>{c.observe}</span>
          <a href={c.url||craft.url} target="_blank" rel="noreferrer">{craft.id==='acting'?'导演自述':'查阅片例'} <ArrowUpRight size={14}/></a>
        </div>
      </div>
      {pic&&<small className="case-credit">照片　<a target="_blank" href={pic.url} rel="noreferrer">{pic.credit}</a>{c.key==='badham'?' · 片场背影':''}</small>}
    </section>}
    <section className="case-teaching">
      <button className="button" type="button" aria-expanded={demo} onClick={()=>show(!demo)}><PlayCircle size={16}/>{demo?'收起教学演示':'播放原创教学演示 · 8 秒'}</button>
      {demo&&<><small>刘量原创示意动画，与上方影片资料分开展示。</small><MethodDemo id={craft.id} detail/></>}
    </section>
  </>
}
