import {Children,isValidElement,useEffect,useState,type ReactNode} from 'react'
import './deskControls.css'
export function DeskPanel({title,label,children,className='',onVisible}:{title:ReactNode;label:string;children:ReactNode;className?:string;onVisible?:(v:boolean)=>void}){
 useEffect(()=>{onVisible?.(true)},[onVisible])
 return <section aria-label={label} className={'ds-inline '+className}><div className="ds-caption">{title}</div>{children}</section>
}
export function Choices({children,value,onPick,disabled=false,'aria-label':label='选择手法',panel=false,title}:{children:ReactNode;value:string|number;onPick:(v:string)=>void;disabled?:boolean;'aria-label'?:string;panel?:boolean;title?:string}){
 const [q,search]=useState('')
 const items=Children.toArray(children).flatMap(o=>{
   if(!isValidElement<{value?:string|number;children:ReactNode;disabled?:boolean}>(o))return []
   const text=Children.toArray(o.props.children).join('')
   return [{name:text,key:String(o.props.value??text),disabled:o.props.disabled}]
 })
 const current=items.find(x=>x.key===String(value))
 const many=panel||items.length>6
 const rows=items.filter(x=>!many||x.name.toLowerCase().includes(q.trim().toLowerCase()))
 const buttons=<span role="group" aria-label={label} className="ds-choices" title={title}>
  {rows.map(x=><button key={x.key} data-choice={x.key} type="button" disabled={disabled||x.disabled} aria-pressed={x===current}
    onClick={()=>{if(x!==current)onPick(x.key)}}>{x.name}</button>)}
  {!rows.length&&<span>没有匹配项</span>}
 </span>
 if(!many)return buttons
 return <div className="ds-search">
  <input type="search" placeholder={'搜索 · '+label} aria-label={'搜索 · '+label} value={q} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}} onChange={e=>search(e.target.value)}/>
  {buttons}
 </div>
}
