type Layer = {path:string; color:string; dx:number; dy:number}
type Rig = {
  move:'locked'|'push'|'pull'|'left'|'right'|'up'|'down'
  timing:'land'|'glide'|'press'
  effect:'none'|'pointer'|'mark'|'light'|'gallery'
  x:number; y:number; responseLayers:number
  label?:{text:string;start:number;step:number}
}
type Cue = {
  beat:number; light:number; push:number
  sky:string; ground:string; layers:Layer[]; rig?:Rig
}
type Frame = {cue:Cue; t:number; width:number; height:number}
type Gallery = {stills:Cue[]; progress:number}

const clamp = (v:number, low:number, high:number) => Math.max(low,Math.min(v,high))
function ease(v:number){
  const p=clamp(v,0,1)
  return p*p*p*(10+p*(-15+6*p))
}
function rgb(hex:string){
  if(!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('插画颜色需要六位十六进制值')
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
}
const mix=(a:number[],b:number[],p:number)=>a.map((c,i)=>c+(b[i]-c)*p)

// Move the camera around the focus point. Lateral movement uses a matching
// overscan, so the view never crosses the edge of the illustrated scene.
function lens(rig:Rig|undefined,w:number,h:number,t:number,amount:number){
  const move=rig?.move??'push'
  const p=ease(t)
  if(move==='locked')return 'translate(0 0)'
  const lensMove=move==='push'||move==='pull'
  const scale=1+amount*(lensMove?(move==='pull'?1-p:p):1)
  const anchorX=lensMove?(rig?.x??.5):.5,anchorY=lensMove?(rig?.y??.5):.5
  const pan=(p-.5)*amount
  const x=w*(anchorX*(1-scale)+(move==='left'?pan:move==='right'?-pan:0))
  const y=h*(anchorY*(1-scale)+(move==='up'?pan:move==='down'?-pan:0))
  return `translate(${x} ${y}) scale(${scale})`
}

function Feedback({rig,w,h,t,beat,id}:{rig:Rig;w:number;h:number;t:number;beat:number;id:string}){
  const x=rig.x*w,y=rig.y*h
  const before=ease((t-beat+.24)/.23),after=ease((t-beat)/.17)
  if(rig.effect==='light'){
    const strength=.48*ease((t-beat+.20)/.20)*(1-.7*after)
    return <circle cx={x} cy={y} r={290} fill={`url(#${id}keylight)`} opacity={strength}/>
  }
  if(rig.effect==='mark')return <circle cx={x} cy={y} r={45}
    stroke="#ffbc73" strokeWidth={4} strokeLinecap="round" fill="none"
    opacity={1-.5*after} strokeDasharray={284} strokeDashoffset={284*(1-before)}/>
  if(rig.effect!=='pointer')return null
  const sx=x+(1-before)*(rig.x<.5?155:-155)
  const sy=y+(1-before)*(rig.y<.5?95:-95)
  const press=ease((t-beat+.045)/.045)*(1-ease((t-beat)/.055))
  return <g opacity={ease(t/.08)*(1-ease((t-beat-.09)/.12))}>
    {t>=beat&&<circle cx={x} cy={y} r={8+38*after} fill="none" stroke="#ffbb74" strokeWidth={4} opacity={1-after}/>}
    <path d="M0 0L2 29L10 20L17 34L23 31L16 17L28 16Z"
      transform={`translate(${sx} ${sy}) scale(${1-press*.19})`}
      fill="#fffcf6" stroke="#18131a" strokeWidth="1.8" strokeLinejoin="round"/>
  </g>
}

// One standalone SVG per frame. The shot's short edge always spans 720 drawing units.
function Scene({cue,t,width,height,id}:Frame & {id:string}){
  const unit=720/Math.min(width,height)
  const w=Math.round(width*unit),h=Math.round(height*unit)
  // The action lands on the sound cue. All parts with matching offsets stay registered.
  const {rig}=cue, beat=rig?cue.beat:clamp(cue.beat,.3,.8)
  const travel=rig?.timing==='glide'?t:
    rig?.timing==='press'?ease((t-beat+.11)/.11):beat>0?ease(t/beat):1
  const camera=lens(rig,w,h,t,clamp(cue.push,0,.15))
  const sky=rgb(cue.sky),ground=rgb(cue.ground)
  const horizon=mix(sky,ground,.55)
  const key=mix(sky,[255,248,230],.78)
  const dark=mix(ground,[5,12,26],.8)
  const light=clamp(cue.light,.8,1.2)
  const expose=(color:number[])=>'rgb('+color.map(c=>clamp(Math.round(c*light),0,255)).join(',')+')'
  const label=rig?.label
  const visible=label?ease((t-label.start)/.055)*(1-ease((t-.91)/.075)):0
  const baseline=label?.step?h*.88:h*.13

  return <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${w} ${h}`}>
    <defs>
      <linearGradient id={id+"air"} x1="0" x2="0" y1="0" y2="1">
        <stop stopColor={expose(sky)}/>
        <stop offset="1" stopColor={expose(ground)}/>
      </linearGradient>
      {cue.layers.map((layer,i)=>{
        // Atmospheric perspective keeps distant forms softer without raster blur.
        const depth=i/Math.max(1,cue.layers.length-1)
        const ink=mix(rgb(layer.color),horizon,.11*(1-depth)**2)
        return <linearGradient key={i} id={id+'ink'+i} x1=".22" y1="0" x2=".78" y2="1">
          <stop stopColor={expose(mix(ink,key,.095))}/>
          <stop offset=".46" stopColor={expose(ink)}/>
          <stop offset="1" stopColor={expose(mix(ink,dark,.06+.1*depth))}/>
        </linearGradient>
      })}
      <radialGradient id={id+"falloff"} cx=".36" cy=".27" r=".92">
        <stop stopColor={expose(key)} stopOpacity=".13"/>
        <stop offset=".43" stopColor={expose(key)} stopOpacity="0"/>
        <stop offset="1" stopColor={expose(dark)} stopOpacity=".24"/>
      </radialGradient>
      {rig?.effect==='light'&&<radialGradient id={id+"keylight"}>
        <stop stopColor="#fff2c8"/>
        <stop offset=".32" stopColor="#ffc690" stopOpacity=".56"/>
        <stop offset="1" stopColor="#ffbb79" stopOpacity="0"/>
      </radialGradient>}
    </defs>
    <g transform={camera}>
      <rect width={w} height={h} fill={`url(#${id}air)`}/>
      {cue.layers.map((layer,i)=><path key={i} d={layer.path} fill={`url(#${id}ink${i})`}
        opacity={rig&&i>=cue.layers.length-rig.responseLayers?ease((t-beat)/.075):undefined}
        transform={`translate(${layer.dx*travel} ${layer.dy*travel})`}/>)}
      {rig&&<Feedback rig={rig} w={w} h={h} t={t} beat={beat} id={id}/>}
    </g>
    <rect width={w} height={h} fill={`url(#${id}falloff)`}/>
    {label&&visible>0&&<g opacity={visible} transform={`translate(${w*.075} ${baseline+9*(1-visible)})`}
          fontFamily="PingFang SC, Heiti SC, sans-serif" fontWeight={600}>
      <rect x="-18" y="-41" width={label.text.length*36+(label.step?112:51)} height={62} rx={9}
          fill="#161421" opacity={.83}/>
      {label.step>0&&<text y={1} fontSize={27} fill="#ffbc73">{String(label.step).padStart(2,'0')}</text>}
      <path d={`M${label.step?48:0} -25v30`} stroke="#ffbc73" strokeWidth={3}/>
      <text x={label.step?67:17} y={1} fontSize={32} fill="#fffaf2">{label.text}</text>
    </g>}
  </svg>
}

// The only stills available to a transition are the preceding two shots of this cut.
export function Illustration({gallery,...frame}:Frame & {gallery?:Gallery}){
  const main=<Scene {...frame} id=""/>
  if(!gallery||gallery.progress>=1)return main
  const {width:w,height:h}=frame
  const offset=.5*w*(1-ease((gallery.progress-.35)/.65))
  return <svg xmlns="http://www.w3.org/2000/svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
    <g transform={`translate(${offset-.5*w} 0)`}>
      {gallery.stills.map((cue,i)=><g key={i} transform={`translate(0 ${i*h*.5}) scale(.5)`}>
        <Scene {...frame} id={'tile'+i} cue={cue} t={1}/>
      </g>)}
      <path d={`M0 ${h*.5}h${w*.5}`} stroke="#211e22" strokeWidth={4}/>
    </g>
    <svg x={offset} width={w-offset} height={h} overflow="hidden">
      <g transform={`translate(${-.5*offset} 0)`}>{main}</g>
    </svg>
    <path d={`M${offset} 0v${h}`} stroke="#211e22" strokeWidth={Math.min(4,offset)}/>
  </svg>
}
