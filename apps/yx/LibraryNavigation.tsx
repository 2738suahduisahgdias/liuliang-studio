import { Link } from 'react-router-dom'
import { ArrowUpRight,AudioLines,BookOpen,Check,ChevronRight,Clapperboard,Clock3,Film,Focus,FolderCheck,Grid2x2,Layers,LibraryBig,MapPin,Orbit,Palette,PanelsTopLeft,Star,UserRound,Video } from 'lucide-react'
import type { LibraryItem } from '@/pages/materialLibraryData'
import { type Craft } from './directorCraft'
import {CaseStudy} from './MethodIndex'
import { pad,toRef } from './directorPlan'
import type { useDesk } from './DirectorDesk'
import { libraryTabs,personal,personalTabs,titleOf,urlOf,type Placement,type Section } from './LibraryCatalog'

type Desk=ReturnType<typeof useDesk>
const icons={all:Grid2x2,methods:BookOpen,'camera-light':Focus,motion:Orbit,effects:Film,sounds:AudioLines,styles:Palette,engineering:PanelsTopLeft,
  shot:Clapperboard,mine:FolderCheck,favorites:Star,recent:Clock3}

export function LibraryHeader({category,mixCount,projectCount}:{category:Section;mixCount:number;projectCount:number}){
  return <header className="ll-mast">
    <div className="ll-wrap ll-mast-in ll-nav-primary">
      <Link to="/library/director" className="ll-logo" aria-label="刘量 · AI 导演工作台与视频特效动效素材库">
        <span><Clapperboard size={22} strokeWidth={2.1}/></span>视频与图文创作
      </Link>
      <nav aria-label="创作导航">
        <Link to="/library/director" aria-current={category==='director'?'page':undefined}><Clapperboard size={17}/>导演台</Link>
        <Link to="/library/all" aria-current={libraryTabs.some(k=>k===category)||category==='mix'?'page':undefined}><LibraryBig size={17}/>素材库</Link>
        <Link to="/library/mine" aria-current={personal(category)?'page':undefined}><UserRound size={17}/>我的选材{projectCount>0&&<small>{projectCount}</small>}</Link>
      </nav>
      <div className="ll-util">
        <Link to="/library/favorites" aria-label="我的收藏"><Star size={17}/><span>收藏</span></Link>
        <Link className="ll-mix" to="/library/mix" aria-label="动效混搭"><Layers size={17}/>混搭{mixCount>0&&<small>{mixCount}</small>}</Link>
      </div>
    </div>
  </header>
}

export function LibrarySidebar({category,counts,link}:{category:Section;counts:Partial<Record<Section,number>>;link:(key:Section)=>string}){
  const list=(keys:readonly (keyof typeof icons)[])=>keys.map(key=>{
    const Icon=icons[key]
    return <Link key={key} to={link(key)} aria-current={category===key?'page':undefined}>
      <Icon size={16}/><span>{titleOf[key]}</span><small>{counts[key]??0}</small>
    </Link>
  })
  return <aside className="lb-side">
    {personal(category)?<nav aria-label="我的选材"><h2>我的选材</h2>{list(personalTabs)}</nav>:<>
      <nav aria-label="素材类型"><h2>素材类型</h2>{list(libraryTabs)}</nav>
      <nav aria-label="创作工具"><h2>创作工具</h2>
        <Link to={urlOf('effects')+'&tool=travel'}><MapPin size={16}/>旅行自动选镜<ArrowUpRight size={14}/></Link>
      </nav>
    </>}
  </aside>
}

export function CardPlacement({position,d}:{position:Placement;d:Desk}){
  return <div className="lb-locations" aria-label="已用位置">
    {position.all&&<Link to="/library/director?view=desk">全片</Link>}
    {position.shots.map(i=><Link to="/library/director?view=desk" key={i} onClick={()=>d.select(i)} title={d.shots[i]?.title}>镜 {pad(i+1)}</Link>)}
  </div>
}

export function MethodPanel({method,d,close}:{method:Craft;d:Desk;close:()=>void}){
  return <div className="lb-method">
    <CaseStudy craft={method}/>
    <p>{method.summary}</p>
    <dl>{[['什么时候用',method.when],['镜头指令',method.do],['注意避开',method.avoid],['参考例子',method.example],['验收问题',method.check]].map(([k,v])=>
      <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <a href={method.url} target="_blank" rel="noreferrer">{method.source} <ArrowUpRight size={14}/></a>
    <div className="button-row">
      <button className="button" onClick={()=>{d.direct({lead:d.p.lead===method.id?undefined:method.id});close()}}>{d.p.lead===method.id?'取消全片手法':'设为全片手法'}</button>
      <button className="button button-primary" disabled={d.s.method.id===method.id} onClick={()=>{setMethod(d,method);close()}}>
        {d.s.method.id===method.id?'已设为本镜手法':'设为镜 '+pad(d.s.number)+' 主导手法'}</button>
      <Link className="button" to="/library/director?view=desk" onClick={close}>回到分镜<ChevronRight size={15}/></Link>
    </div>
  </div>
}

function setMethod(d:Desk,method:Craft){
  d.update({method:method.id})
  d.say('镜 '+pad(d.s.number)+' 已采用「'+method.name+'」')
}

export function CardActions({d,item,method,selected,onMix}:{d:Desk;item:LibraryItem;method?:Craft;selected:boolean;onMix:()=>void}){
  const n=pad(d.s.number)
  const ref=d.s.refs.find(r=>r.id===item.id.replace(/^eng-riemann-/, 'fx-riemann-'))
  const active=method?method.id===d.s.method.id:!!ref
  const warning=ref?.members?.length||d.s.refs.some(r=>r.id==='mix-note'&&r.members?.includes(item.id))
  function choose(){
    if(method){setMethod(d,method);return}
    if(!ref){d.add([item]);return}
    d.remove(ref.id)
    if(!warning)d.say('已从镜 '+n+' 移除「'+item.name+'」')
  }
  const style=item.category==='styles'&&item.sourceCategory!=='视频特效'
  const global=item.id===d.p.look?.id
  return <div className="lb-card-actions">
    <button type="button" className="lb-use" aria-pressed={active} disabled={!!method&&active} onClick={choose}
      title={method?'替换本镜主导手法':ref?'从本镜移除这张参考':'将参考与指令写入当前分镜'}>
      {active?<Check size={14}/>:<Video size={14}/>}
      {method?active?'本镜主导手法':'设为镜 '+n+' 主导':(active?'移出镜 ':'用于镜 ')+n}
    </button>
    {method?<button type="button" aria-pressed={d.p.lead===method.id} onClick={()=>d.direct({lead:d.p.lead===method.id?undefined:method.id})}>{d.p.lead===method.id?'取消全片':'贯穿全片'}</button>
      :<button type="button" onClick={onMix} aria-pressed={selected} aria-label={(selected?'移出混搭':'加入混搭')+item.name}><Layers size={13}/>{selected?'移出混搭':'加入混搭'}</button>}
    {style&&<button type="button" className="lb-look" aria-pressed={global}
      onClick={()=>d.direct({look:global?undefined:toRef(item)})}>{global?'取消全片风格':'设为全片风格'}</button>}
  </div>
}
