import {Choices} from './DeskControls'
import {useState} from 'react'
import {products,names} from './directorProducts'
import {pad} from './directorPlan'
import './productAtlas.css'

const labels=['导演手法','分镜','摄影','材质','动效','声音']
export function ProductAtlas({mode,current,seconds}:{mode:string;current?:string;seconds:number}){
  const [left,setLeft]=useState('')
  const [right,setRight]=useState('')
  const [focus,setFocus]=useState('')
  const demo=mode==='product'
  const first=products.find(p=>p.id===(left||current))||products[0]
  const others=products.filter(p=>p!==first)
  const second=others.find(p=>p.id===right)
  const list=[first,...(second?[second]:others)]
  const options=(items:typeof products)=>items.map(p=><option key={p.id} value={p.id}>{names[p.id]}</option>)
  return <section className="pa" aria-label="十类产品导演技能对照">
    <header><div><small>产品导演技能　/　{demo?'产品演示':'品牌广告'}　·　{seconds} 秒</small>
      <h2>换个产品，怎么拍？</h2></div>
      <div className="pa-tools">
        <Choices aria-label="对照基准产品" value={first.id} onPick={next=>{setLeft(next);setRight('')}}>{options(products)}</Choices>
        <span>对照</span>
        <Choices aria-label="对照另一类产品" value={second?.id||''} onPick={next=>setRight(next)}><option value="">其余九类</option>{options(others)}</Choices>
        <button type="button" onClick={()=>{setLeft('');setRight('');setFocus('')}}>显示全部</button>
      </div>
    </header>
    <p>在需求里写明品牌广告或产品演示，即可查看对应分镜。这里的对照只供查阅，不改动方案。镜头秒数按模板权重估算。</p>
    <div className="pa-tabs">{['',...labels].map(k=><button type="button" key={k} aria-pressed={focus===k} onClick={()=>setFocus(k)}>{k||'全部六项'}</button>)}</div>
    <div className="pa-grid">{list.map(p=>{
      const shots=demo?p.demoBeats:p.beats
      const sum=shots.reduce((a,s)=>a+s.weight,0)
      const fields=[demo?p.demoIntent:p.intent,'',p.camera,p.material,p.action+p.motion,p.sound]
      return <article key={p.id+(demo?'demo':'brand')}>
        <h3>{names[p.id]}<small>{shots.length} 步</small></h3>
        {labels.map((k,i)=>focus&&focus!==k?null:<div className="pa-field" key={k}><b>{k}</b>
          {i!==1?<span>{fields[i]}</span>:<div>{shots.map((s,j)=><section key={j}>
            <strong>{pad(j+1)}　{s.task}<small>{(seconds*s.weight/sum).toFixed(1)}s</small></strong>
            {[['调度',s.director],['摄影',s.camera],['动效',s.motion],['声音',s.sound],['接续',s.cut]].map(([a,b])=><p key={a}><b>{a}</b>　{b}</p>)}
          </section>)}</div>}</div>)}
        {!focus&&<section className="pa-proof"><strong>识别要点、素材依据与限制</strong><p>{p.identify}</p><p>{p.evidence}</p><p>{p.avoid}</p></section>}
      </article>
    })}</div>
  </section>
}
