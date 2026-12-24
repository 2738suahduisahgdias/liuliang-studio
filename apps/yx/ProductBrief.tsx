import {direct,fields,examples} from './productDirection'
import {pad} from './directorPlan'
export function ProductBrief({values,update,plan,seconds,busy}:{values:string[],update:(v:string[])=>void,plan?:ReturnType<typeof direct>,seconds:number,busy:boolean}){
 const total=plan?.shots.reduce((n,s)=>n+s.weight,0)||1
 return <section className="pb" aria-label="具体产品导演方案">
 <h3>按实物设计镜头</h3>
 <small>从上方需求提取线索，也可直接修改。下列假设仅供对照，实物信息以你填写的内容为准。</small>
 <div className="pb-presets">{examples.map(v=><button type="button" disabled={busy} key={v[0]} onClick={()=>update(v)}>{v[0]}</button>)}<button type="button" disabled={busy} onClick={()=>update([])}>恢复自动提取</button></div>
 <div className="pb-input">{fields.map((k,i)=><label key={k}>{k}<input disabled={busy} maxLength={70} value={values[i]} placeholder="待补充" onChange={e=>update(values.map((v,j)=>j===i?e.target.value:v))}/></label>)}</div>
 {plan&&<div aria-live="polite">
 <h3>{values[0]||'当前产品'}　·　{seconds} 秒 / {plan.shots.length} 镜</h3>
 <p><b>导演手法</b>　{plan.method}</p><p><b>材质与布光</b>　{plan.light}</p>
 <div className="pb-list">{plan.shots.map((s,i)=><article key={i}><strong>{pad(i+1)}　{s.task}　{(seconds*s.weight/total).toFixed(1)}s</strong>
 <p>{s.director}</p>{[['摄影',s.camera],['动效',s.motion],['声音',s.sound],['接续',s.cut]].map(([a,b])=><p key={a}><b>{a}</b>　{b}</p>)}</article>)}</div>
 <small>镜头按所填条件即时编排。实拍、录屏和性能证据需另行核实。</small></div>}
 </section>
}
