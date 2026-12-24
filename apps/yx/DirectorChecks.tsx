import {DeskPanel} from './DeskControls'
import {useMemo, useRef} from 'react'
import {ArrowRight,  Download, ListChecks} from 'lucide-react'
import {makeShots, pad, presetFor, projectTitle, type Project, type Shot} from './directorPlan'
import {products} from './directorProducts'
import './directorChecks.css'

type Props = {project:Project; onSelect:(index:number)=>void}
type Note = {index:number; topic:string; text:string}

const seconds=(value:number)=>String(+value.toFixed(2))
const label=(i:number)=>'镜 '+pad(i+1)
const blank=(text?:string)=>!text?.trim() || /^(?:暂无|无|未知|待定|待补充|未填写|待确认|未提供|待核实|[-—…]+)[。！ ]*$/.test(text.trim())
const sizeNames=/大远景|大特写|中近景|中全景|近景|特写|全景|远景|中景|微距/g
const moveNames=/固定|锁定机位|静止机位|推近|推进|推镜|缓推|拉远|拉镜|后拉|横移|平移|跟拍|跟随|摇镜|环绕|环拍|升降|俯冲/g
const moveGroup:Record<string,string>={
  锁定机位:'固定',静止机位:'固定',推进:'推近',推镜:'推近',缓推:'推近',拉镜:'拉远',后拉:'拉远',跟随:'跟拍',环拍:'环绕'
}

// Only infer a repeated setup when the directions contain one explicit, unambiguous term.
function single(camera:string, pattern:RegExp, names:Record<string,string>={}){
  const positive=camera.replace(/(?:避开|避免|不要|不做|不用|禁止|不|无)[^。；，、,]{0,9}/g,'')
  const found=new Set((positive.match(pattern)||[]).map(v=>names[v]||v))
  return found.size===1?[...found][0]:''
}
function direction(text:string){
  const left=/从右到左|由右至左|向左|往左|朝左|右进左出/.test(text)
  const right=/从左到右|由左至右|向右|往右|朝右|左进右出/.test(text)
  return left===right||/不要|避免|禁止/.test(text)?'':left?'向左':'向右'
}

// Product demos may have no profile. An explicit source in an editable shot note
// is also a plan-level reference. Library examples never count as product evidence.
function evidenceFor(p:Project,shots:Shot[]){
  const missing=(text:string)=>blank(text)||/待补|待拍|待核|未提供|无依据|缺少|待确认|暂无/.test(text)
  const profile=p.productProfile?.evidence||''
  if(!missing(profile))return profile
  for(const s of shots){
    for(const text of [s.line,s.action,s.check]){
      const source=text.match(/(?:^|[。；\n])\s*(?:产品依据|依据|录屏来源|实测记录|来源|原片时间码)[：:\s]+([^。；\n]+)/)?.[1].trim()
      if(source&&!missing(source))return label(s.number-1)+' · '+source
    }
  }
  return ''
}

function inspectPlan(p:Project,shots:Shot[]){
  const notes:Note[]=[]
  const add=(index:number,topic:string,text:string)=>notes.push({index,topic,text})
  const sizes=shots.map(s=>single(s.camera,sizeNames))
  const moves=shots.map(s=>single(s.camera,moveNames,moveGroup))
  const actions=shots.map(s=>[s.action,s.motion].filter(Boolean).join('。'))
  const hold=/^无[。 ]*$|留白|停顿|静音|无声|停半|休止|安静|退下|退掉|压低|留出|停一|停掉|只留|静默|让位|淡出|停[一二两三四五\d.]+秒/
  function repeated(values:string[],topic:string,hint:string){
    for(let i=0;i<values.length;){
      let j=i+1
      while(j<values.length&&values[j]===values[i])j++
      if(values[i]&&j-i>=3)add(i,topic,`${label(i)} 至 ${label(j-1)} 都写了「${values[i]}」。${hint}`)
      i=j
    }
  }
  repeated(sizes,'景别','如果要突出变化，可在关键动作处切换景别。')
  repeated(moves,'运镜','如有意重复，确认主体或构图能带出变化。')
  if(shots.length>=2&&shots.every(s=>!s.camera.match(sizeNames)))
    add(0,'景别','摄影栏未标出常用景别。可先写明首镜要交代的空间范围。')
  for(const [i,s] of shots.entries()){
    const last=shots[i-1]
    if(blank(s.camera))add(i,'摄影','摄影栏留空。补上取景范围、机位和运动方向。')
    if(blank(s.action)&&blank(s.line))add(i,'动作','未写主体动作。说明开镜时的状态和切出时的变化。')
    if(blank(s.sound)&&!hold.test(s.sound))add(i,'声音','未注明声音安排。如需安静，可直接写「静音」。')
    if(/^(全镜|本镜|全程)?(静音|无声)[。 ]*$/.test(s.sound)&&/听清|听到|听辨|听见|试听|声响判断/.test(actions[i]))
      add(i,'声画','动作需要听辨，声音栏写了静音。确认是否用可见反馈替代。')
    if(s.endFrame<=s.startFrame)add(i,'时长','本镜未分到有效帧。请调整时长或减少镜头数。')
    else if(s.seconds<.5)add(i,'时长',`仅 ${s.endFrame-s.startFrame} 帧。若要辨认细节，请确认是否需要多留几帧。`)
    else if(p.genre==='talk'&&s.line){
      const count=s.line.replace(/[\s\p{P}]/gu,'').length
      if(count>7*s.seconds)add(i,'口播时长',`${seconds(s.seconds)} 秒安排了 ${count} 个字。若要完整说完，请按原声复核入出点。`)
    }
    if(!last)continue
    const prev=direction(last.action),next=direction(s.action)
    const bridge=[last.cut,last.action,s.action,s.camera].join('。')
    if(prev&&next&&prev!==next&&!/回头|折返|转身|掉头|反打|越轴|反向|调头|换向|交代方位|中性镜头/.test(bridge))
      add(i,'越轴风险',`${label(i-1)} 写了「${prev}」，本镜写了「${next}」。若跟随同一主体，请核对转向或换位过程。`)
    const before=moves[i-1],after=moves[i]
    if(before&&after&&(before==='固定')!==(after==='固定')&&
       (blank(last.cut)||/^(硬切|切|转场|直接切|切到下镜|切下一镜)[。 ]*$/.test(last.cut)))
      add(i,'动静衔接',`${label(i-1)} 的${before}接本镜的${after}。前镜未标剪点，可补上切在运动中还是停稳后。`)
  }
  if(shots.length>1&&shots.every(s=>!blank(s.sound)&&!hold.test(s.sound)))
    add(shots.length-1,'声音留白','声音栏没有明确的停顿或退让提示。检查关键动作或最后一句之后要不要留一拍。')

  const pairs=[
    [/按下|点击|点按|拨动|按动|触发|启动/,/亮起|熄灭|变化|变为|切换|弹出|出现|显示|提示|启动完成|反馈|响应|结果|回执|确认|选中|复位|收起|停稳/],
    [/递出|递给|抛出|扔出/,/接住|接过|拿到|落下|落到|落地|落入|收回|拒绝|错过|掉落/],
  ]
  for(const [trigger,result] of pairs){
    const i=actions.reduce((last,text,k)=>trigger.test(text)?k:last,-1)
    if(i<0)continue
    const hit=actions[i].match(trigger)!
    const tail=[actions[i].slice((hit.index??0)+hit[0].length),...actions.slice(i+1)]
    if(!tail.some(text=>result.test(text)))
      add(i,'动作收尾',`「${hit[0]}」之后的动作和动效栏未找到明确的结果词。确认是否要交代最终状态。`)
  }
  if(p.genre==='brand'||p.genre==='product'){
    const profile=p.productProfile
    const material=profile?.material||''
    const object=shots.findIndex(s=>/表面|材质|质感|包装|反光|高光|轮廓光/.test(s.action+s.camera))
    const screen=/软件|网页|网站|界面|小程序|应用程序|工作台|录屏|\bapp\b/i.test(p.subject+' '+p.goal)
    if(!screen&&(object>=0||p.genre==='brand')&&(blank(material)||/待核|待确认|不详|未知/.test(material))
        &&!shots.some(s=>/木纹|木质|实木|玻璃|金属|铝合金|不锈钢|拉丝|陶瓷|磨砂|哑光|塑料|织物|橡胶|皮革|亚克力|材质[：:\s]/.test(s.line+s.action+s.camera+(s.motion||''))))
      add(Math.max(0,object),'材质','未找到明确的产品材质说明。先核对实物的表面纹理和反光，再决定怎么布光。')
    if(!evidenceFor(p,shots)){
      const i=shots.findIndex(s=>/实测|对比|效果|性能|提升|降低|速度|响应|结果|%|％/.test(s.action+s.line))
      add(Math.max(0,i),'产品依据',screen?'未标明录屏来源。可在镜头备注里用「依据」开头，空一格写明版本、录屏文件和时间码。':
        '未标明产品依据。可在镜头备注里用「依据」开头，空一格写明实物照片、规格来源或操作实测。')
    }
  }
  return notes.sort((a,b)=>a.index-b.index)
}

function timecode(frame:number,fps:number){
  const s=Math.floor(frame/fps)
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60,frame%fps].map(pad).join(':')
}

// One physical line per shot. Quoting alone does not stop a spreadsheet evaluating a formula.
function csvCell(value:unknown){
  const text=String(value??'').replace(/\p{Cc}+/gu,' ')
  const unsafe=/^[\s\p{Cf}]*[=+@-]/u.test(text.normalize('NFKC'))
  return '"'+(unsafe?"'":'')+text.replace(/"/g,'""')+'"'
}
function exportSheet(p:Project,shots:Shot[],notes:Note[]){
  const evidence=evidenceFor(p,shots)||p.productProfile?.evidence
  const product=products.find(item=>p.reelSkill?.id==='product/'+p.genre+'/'+item.id)
  const header=['方案','片型','画幅','帧率','镜号','标题','方案入点时间码','方案出点时间码（不含）','入帧（从 0 起）','出帧（不含）','帧数','时长（秒）',
    '目的','导演手法','手法说明','文案或画面备注','动作','摄影','动效','声音','接续','拍法参考','产品材质','产品依据','模板材质建议','模板所需证据','验收要点','分镜核对','文字检查提示']
  const rows=shots.map((s,i)=>[projectTitle(p),presetFor(p.genre).name,p.ratio,p.fps,s.number,s.title,
    timecode(s.startFrame,p.fps),timecode(s.endFrame,p.fps),s.startFrame,s.endFrame,s.endFrame-s.startFrame,+s.seconds.toFixed(6),
    s.purpose,s.method.name,s.method.do,s.line,s.action,s.camera,s.motion,s.sound,s.cut,s.refs.map(r=>r.title).join(' / '),
    p.productProfile?.material,evidence,product?.material,product?.evidence,s.check,s.passed?'已核对':'待核对',
    notes.filter(n=>n.index===i).map(n=>n.text).join(' / ')])
  const csv=[header,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
  link.href=url
  link.download=projectTitle(p).replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu,'_').slice(0,60)+'-逐镜调度表.csv'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export function DirectorChecks({project:p,onSelect}:Props){
  const shots=useMemo(()=>makeShots(p),[p])
  const notes=useMemo(()=>inspectPlan(p,shots),[p,shots])
  const sheet=useRef<HTMLElement>(null)
  const active=shots[p.active]
  if(!active)return null
  const total=shots[shots.length-1].endFrame
  const durations=shots.map(s=>s.endFrame-s.startFrame)
  const shortest=Math.min(...durations)
  const valid=shortest>0&&total===Math.round(p.seconds*p.fps)
  function locate(i:number){
    onSelect(i)
    if(!sheet.current)return
    const button=sheet.current.querySelectorAll<HTMLButtonElement>('tbody button')[i]
    button?.focus({preventScroll:true})
    button?.scrollIntoView({block:'nearest'})
  }
  return <DeskPanel key={p.id} className="dd-checks" label="导演检查" title={<> <ListChecks size={19} aria-hidden/><strong>导演检查</strong>
      <span>{shots.length} 镜 · {seconds(total/p.fps)} 秒</span>
      <b>{notes.length} 条提示</b></>}>
    <section>
      <div className="dc-toolbar">
        <strong>全片节奏</strong>
        <span>{p.ratio}　{p.fps} fps</span>
        <button type="button" disabled={!valid} onClick={()=>exportSheet(p,shots,notes)}>
          <Download size={15} aria-hidden/>导出调度表 CSV</button>
      </div>
      {valid?<div className="dc-scroll">
        <div className="dc-ruler" style={{minWidth:Math.min(4800,Math.ceil(66*total/shortest))}}>
          <div className="dc-track" role="group" aria-label="按时长选择镜头"
            style={{gridTemplateColumns:durations.map(n=>'minmax(0,'+n+'fr)').join(' ')}}>
            {shots.map((s,i)=>{
              const title=`${label(i)} · ${s.title} · ${seconds(s.at)} 至 ${seconds(s.out)} 秒`
              return <button type="button" key={i} aria-pressed={i===p.active} title={title}
                aria-label={title} onClick={()=>onSelect(i)}>
                <b>{pad(i+1)}</b><span>{seconds(s.seconds)} 秒</span></button>
            })}
          </div>
          <div className="dc-time" aria-hidden>{[0,.25,.5,.75,1].map(f=>
            <span key={f}>{seconds(total*f/p.fps)}s</span>)}</div>
        </div>
      </div>:<p>当前片长无法给每镜分配有效帧。请延长片长或合并镜头，再导出调度表。</p>}
      <div className="dc-current" aria-live="polite" aria-atomic="true">
        <strong>{label(p.active)}　{active.title}</strong>
        <span>{seconds(active.at)}–{seconds(active.out)} 秒 · {durations[p.active]} 帧</span>
        <span>{active.camera||'摄影待补充'}</span>
      </div>
      <section className="dc-notes">
        <div className="dc-section-label"><strong>分镜提示</strong>
          <span>仅检查方案文字与时间码，画面和原声需另行核对。</span></div>
        {notes.length?<div className="dc-issues">
          {notes.map(({index,topic,text})=><button key={topic+index} type="button"
             aria-label={`定位到${label(index)}，${topic}。${text}`} onClick={()=>locate(index)}>
            <b>{label(index)}</b><strong>{topic}</strong><span>{text}</span><ArrowRight size={14} aria-hidden/>
          </button>)}
        </div>:<p>当前规则没有发现需要提示的内容。</p>}
      </section>
      <section className="dc-sheet" ref={sheet}>
        <div className="dc-section-label"><strong>逐镜调度表</strong><span>从第 0 帧算起，出点不计入本镜。</span></div>
        <div className="dc-grid">
          <table aria-label="逐镜调度表">
            <colgroup><col/><col/><col/><col/><col/></colgroup>
            <thead><tr><th>镜号与时间</th><th>手法与目的</th><th>画面与动效</th><th>摄影</th><th>声音与接续</th></tr></thead>
            <tbody>{shots.map((s,i)=><tr key={i} className={i===p.active?'is-current':''}>
              <th scope="row"><button type="button" aria-pressed={i===p.active} onClick={()=>onSelect(i)}>
                {label(i)}　{s.title||'未命名'}</button>
                <span>{seconds(s.at)}–{seconds(s.out)} 秒</span>
                <span>{seconds(s.seconds)} 秒 · {durations[i]} 帧</span>
              </th>
              <td data-label="导演"><strong>{s.method.name}</strong>{s.purpose}</td>
              <td data-label="画面">{s.action||s.line||'待补充'}{s.motion&&<span>动效　{s.motion}</span>}</td>
              <td data-label="摄影">{s.camera||'待补充'}</td>
              <td data-label="声音">{s.sound||'待补充'}<span>接续　{s.cut||'待补充'}</span></td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
    </section>
  </DeskPanel>
}
