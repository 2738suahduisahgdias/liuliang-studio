import { useId, type ReactNode } from 'react'

/** One unit of progress always describes one shot. Every camera move is deterministic when scrubbing. */
type Frame = {genre:string; phase:number; progress?:number; method?:string}
type Camera = [number, number, number]
const noise=(i:number)=>{const h=Math.sin((i+413)*123.7)*43758.5453; return h-Math.floor(h)}
const limit=(t:number)=>Math.min(1,Math.max(0,t))
const ease=(t:number)=>limit(t)**2*(3-2*limit(t))
const draw=(n:number,f:(i:number)=>ReactNode)=>Array.from({length:n},(_,i)=><g key={i}>{f(i)}</g>)
const marks=(n:number,f:(i:number)=>string)=>Array.from({length:n},(_,i)=>f(i)).join('')
const N='#071720', ivory='#fff2ce', coral='#f4612e', ember='#ffb553', aqua='#79e9dd'
const stops=(colors:string[])=>colors.map((c,i)=><stop key={i} stopColor={c} offset={i/(colors.length-1)}/>)
const labels:Record<string,string>={product:'录音室与人声波形',travel:'海岸行旅与灯塔',talk:'演播室讲解',story:'雨夜车站重逢',brand:'旁轴相机'}
const texture=marks(175,i=>'M'+Math.round(noise(i)*57)+' '+Math.round(noise(i+33)*57)+'h'+(i%3?1:2))

export function ShotFrame({genre,phase,progress=.55,method}: Frame){
  const prefix='sf'+useId().replace(/[^a-zA-Z0-9_-]/g,'')+'-'
  const name=(id:string)=>prefix+id
  const url=(id:string)=>'url(#'+name(id)+')'
  const grad=(id:string,c:string[],x=0,y=1)=><linearGradient id={name(id)} x1="0" y1="0" x2={x} y2={y}>{stops(c)}</linearGradient>
  const radial=(id:string,c:string[],x=.5,y=.5)=><radialGradient id={name(id)} cx={x} cy={y} r=".68">{stops(c)}</radialGradient>
  const glow=(x:number,y:number,r:number,o=1,c='warm')=><circle cx={x} cy={y} r={r} fill={url(c)} opacity={o}/>
  const p=Math.min(3,Math.max(0,Math.floor(phase)))||0
  const t=limit(progress), u=ease(t)
  const choose=(a:number,b:number,c:number,d:number)=>[a,b,c,d][p]
  const bring=method==='staging'?1.15:1
  const keyLight=method==='light'?0.35+u*1.1:1
  function camera(set:Camera[],slide=0){
    const [x,y,z]=set[p]
    const scale=z+(method==='move'?.18*u:0)+(method==='framing'?.13:0)
    const keep=(v:number,h:number)=>Math.min(h*2-h/scale,Math.max(h/scale,v))
    const focus=keep(x+slide*(u-.5)+(method==='framing'?20:0),320)
    return 'translate(320 180) scale('+scale+') translate('+(-focus)+' '+(-keep(y,180))+')'
  }
  const brass=url('brass'), steel=url('steel')
  const common=<defs>
    {grad('brass',['#9c5326','#ffce82','#ffedc3','#da9141','#683729','#2d2421','#e9aa54'],1,.04)}
    {grad('steel',['#52757e','#d9ede6','#82989a','#254855','#0c2027','#729898'],1,.12)}
    <radialGradient id={name('warm')}><stop stopColor="#ffefbc"/><stop offset=".22" stopColor="#ffa345" stopOpacity=".77"/><stop offset="1" stopColor="#f9671d" stopOpacity="0"/></radialGradient>
    <radialGradient id={name('cool')}><stop stopColor="#b5fff7"/><stop offset=".26" stopColor="#2bc7c9" stopOpacity=".8"/><stop offset="1" stopColor="#0aa8db" stopOpacity="0"/></radialGradient>
    <radialGradient id={name('shade')} r=".72"><stop offset=".49" stopColor="#020f1c" stopOpacity="0"/><stop offset="1" stopColor="#020f1c" stopOpacity=".66"/></radialGradient>
    <pattern id={name('tooth')} width="58" height="58" patternUnits="userSpaceOnUse"><path d={texture} strokeWidth=".9" stroke={ivory}/><path d={texture} stroke={N} transform="rotate(90 29 29)"/></pattern>
  </defs>

  function studio(){
    const clean=choose(0,0,ease((t-.36)/.21),1)
    const pulse=t*6.28+p*4, tilt=choose(-8,-6+4*u,-2,-4)
    const wave=marks(67,i=>{
      const voice=Math.pow(.5+.5*Math.sin(.30*i+.6*Math.cos(.18*i)+.47*pulse),3)
      const hiss=(1-clean)*(.21+.53*noise(i+10))*(.88+.12*Math.cos(pulse*3+i))
      const a=Math.round(2+40*Math.max(voice*(.36+.65*noise(i+71)),hiss))
      return 'M'+(348+i*3.6).toFixed(1)+' '+(149-a)+'v'+2*a
    })
    return <g transform={camera([[320,180,1],[344+42*u,179,1.27+.44*u],[464,183,2.08],[320,180,1]],p===1?9:0)}>
      <defs>
        {radial('booth',['#539093','#22616e','#0d3345','#071421'],.34,.32)}
        {grad('desk',['#7c7c67','#31454a','#10232d','#081726'])}
        {grad('rack',['#5b8e8e','#173947','#051923','#133948'],.2,1)}
        {grad('mic',['#754028','#fca643','#fff0bd','#e9963f','#a25021','#452122','#173746','#82dfd8'],1,.04)}
        {grad('rim',['#fff5c5','#ba6229','#6d3631','#4f776f','#92f2ed'],.87,.44)}
        {grad('rail',['#fdf3ca','#e49b44','#7f492d','#3a2b2c','#174254','#5fc2bf'],.92,.32)}
        {grad('screen',['#03151c','#103b42','#092330'])}
        <pattern id={name('mesh')} width="4.8" height="4.8" patternUnits="userSpaceOnUse"><circle r=".95" cx="1" cy="1" fill="#957454"/><circle r=".86" cx="3.4" cy="3.4" fill="#538088"/></pattern>
      </defs>
      <rect width="640" height="360" fill={url('booth')}/>
      <path d="M-60 0H133L30 273H-60ZM640 0H470L405 273H640Z" fill="#061421" opacity=".62"/>
      <path d={marks(38,i=>'M'+(i*19-61)+' 0l-90 270')} fill="none" stroke="#000a16" strokeOpacity=".33" strokeWidth="7"/>
      <path d="M180-10H300L128 253H26Z" fill="#85d4cf" opacity=".11"/>
      <path d="M305-10H331L158 253H112Z" fill={aqua} opacity=".1"/>
      <g opacity={keyLight}>
        {glow(86,64,160,.78)}
        <path d="M54 0H82V185H54Z" fill="#ff9d36" opacity=".64"/>
        <path d="M61 0V185" stroke={ivory} strokeWidth="6"/>
        {glow(530,75,193,.42,'cool')}
        <path d="M498 56H640" stroke={aqua} strokeWidth="4"/>
        <path d="M498 56H640" stroke={aqua} strokeWidth="17" opacity=".15"/>
      </g>
      <g fill={ivory}>{draw(24,i=><circle cx={noise(i)*550} cy={noise(i+16)*172} r={.5+noise(i+8)} opacity={noise(i+98)*.5}/>)}</g>
      <path d="M0 255H640V360H0Z" fill={url('desk')}/>
      <path d="M0 263L302 258L0 304Z" fill={ember} opacity=".46"/>
      <path d="M581 263L417 352H381L537 263Z" fill={aqua} opacity=".12"/>
      <path d="M0 309L192 292M312 356L580 290M214 337L589 266" stroke={N} opacity=".59"/>
      <g transform="rotate(-1 465 175)">
        <rect x="303" y="74" width="323" height="205" rx="14" fill={N}/>
        <rect x="310" y="76" width="305" height="190" rx="14" fill={url('rack')} stroke="#67979b" strokeWidth="2"/>
        <rect x="329" y="91" width="267" height="113" rx="9" fill={url('screen')} stroke="#020f19" strokeWidth="6"/>
        <path d={marks(11,i=>'M'+(344+23*i)+' 94v107')+marks(5,i=>'M334 '+(109+i*20)+'h257')} stroke="#61bcac" opacity=".19" strokeWidth=".8"/>
        <path d="M333 149H592" stroke={aqua} opacity=".38"/>
        <path d={wave} stroke={aqua} strokeWidth="2.1" strokeLinecap="round"/>
        <path d={wave} stroke={aqua} strokeOpacity=".17" strokeWidth="4.8"/>
        <path d="M337 100L349 100" stroke={clean>.5?aqua:ember} strokeWidth="3"/>
        <path d="M326 91H515L413 204H326Z" opacity=".045" fill={ivory}/>
        <g transform="translate(461 235)">
          <rect x="-41" y="-16" width="82" height="32" rx="16" fill={N} stroke={steel} strokeWidth="2"/>
          <rect x="-35" y="-10" width="70" height="20" rx="11" fill={clean>.5?'#1b8d84':'#c95d24'}/>
          {glow(clean>.5?-21:21,0,30,.64,clean>.5?'cool':'warm')}
          <circle cx={-22+44*clean} r="15" fill={brass} stroke="#0b141b" strokeWidth="2"/>
          <circle cx={-22+44*clean} r="11" fill="#fae0ae"/>
        </g>
        {draw(2,i=><g transform={'translate('+(i?560:366)+' 235)'}>
          <circle r="20" fill="#061219" stroke={steel} strokeWidth="2"/>
          <circle r="14" fill={url('rack')} stroke="#466470"/>
          <path d="M0-13V-4" stroke={ivory} strokeWidth="2" transform={'rotate('+(i?42:-28)+')'}/>
          <circle r="22" stroke={aqua} strokeWidth="3" strokeDasharray="1 5.3" fill="none" opacity=".55"/>
        </g>)}
      </g>
      <ellipse cx="227" cy="312" rx="155" ry="17" fill={N} opacity=".7"/>
      <path d="M198 273C112 264 78 279 98 308S226 363 92 368" fill="none" stroke="#020e14" strokeWidth="8"/>
      <g transform="translate(211 0)">
        <ellipse cy="308" rx="81" ry="16" fill="#08161b"/>
        <ellipse cy="302" rx="81" ry="16" fill={steel}/>
        <ellipse cy="300" rx="78" ry="15" fill="#0b222b"/>
        <ellipse cy="298" rx="65" ry="11" fill={url('rack')} stroke={brass} strokeWidth="2"/>
        <rect x="-14" y="246" width="28" height="53" fill={steel}/>
        <rect x="-22" y="282" width="44" height="16" rx="3" fill={brass}/>
        <rect x="-24" y="243" width="48" height="19" rx="4" fill={brass}/>
        <path d="M-81 165V195Q-81 248 0 248T81 195V165" stroke="#071820" strokeWidth="21" fill="none"/>
        <path d="M-81 165V195Q-81 248 0 248T81 195V165" stroke={steel} strokeWidth="14" fill="none"/>
        <path d="M-86 165V195Q-86 236-39 247M86 165V195Q86 236 44 246" fill="none" stroke={url('rim')} strokeWidth="3"/>
        <g transform={'rotate('+tilt+' 0 166)'}>
          <rect x="-65" y="31" width="130" height="192" rx="49" fill={url('mic')} stroke={url('rim')} strokeWidth="3"/>
          <rect x="-54" y="43" width="103" height="165" rx="38" fill="#0b1920"/>
          <rect x="-54" y="43" width="103" height="165" rx="38" fill={url('mesh')}/>
          {draw(10,i=><g transform={'translate(0 '+(58+i*15)+')'}>
            <path d={'M-58 2 Q3 -3 56 2'} stroke="#000" strokeOpacity=".53" strokeWidth="9"/>
            <path d="M-58 0Q3-5 56 0" stroke={url('mic')} strokeWidth="7"/>
            <path d="M-52-3Q-25-6 -6-5" stroke={ivory} opacity=".68" strokeWidth="1.4"/>
          </g>)}
          <rect x="-14" y="36" width="15" height="179" rx="7.5" fill={brass}/>
          <rect x="-23" y="116" width="33" height="35" rx="11" fill="#092633" stroke={brass} strokeWidth="3"/>
          <path d="M-16 136V131M-11 140V127M-6 143V124M-1 140V127M4 136V131" stroke={ember} strokeWidth="2.4"/>
          <path d="M-60 95V76Q-57 34-8 35" stroke={ivory} strokeWidth="3" fill="none"/>
          <path d="M62 111V180Q57 215 30 216" stroke={aqua} strokeWidth="2" fill="none"/>
        </g>
        {draw(2,i=><g transform={'translate('+(i?80:-80)+' 166)'}>
          <rect x="-13" y="-12" width="26" height="24" rx="6" fill={brass}/>
          <circle r="8" fill="#132835" stroke={ivory}/><path d="M-4 4L4-4" stroke={ivory} strokeWidth="2"/>
        </g>)}
        {glow(-37,46,45,.41*keyLight)}
      </g>
      <g transform={'translate(398 310) skewX(-30) scale('+bring+')'}>
        <rect width="306" height="85" rx="8" fill={url('rack')} stroke={steel} strokeWidth="3"/>
        {draw(9,i=><g transform={'translate('+ (23+i*32)+' 9)'}>
          <rect width="10" height="4" fill={i%3?aqua:coral}/>
          <rect x="2" y="10" width="5" height="39" fill={N}/>
          <rect x="-4" y={11+Math.round(noise(i)*28)} width="18" height="11" rx="2" fill={i%4?steel:brass}/>
        </g>)}
      </g>
    </g>
  }

  function coast(){
    const sweep=choose(-7+u*5,-2+u*4,16-u*30,-13+u*5)
    const walker=choose(165+u*15,180+u*11,191,191)
    const surf=marks(98,i=>'M'+Math.round(noise(i+15)*620-10+u*(i%3)*5)+' '+Math.round(193+noise(i+37)*116)+'h'+(6+Math.round(noise(i+79)*46)))
    const glints=marks(40,i=>'M'+Math.round(250+90*noise(i+42)+15*Math.cos(t*4+i))+' '+(193+i*3)+'h'+Math.round(7+14*noise(i+37)))
    return <g transform={camera([[320,180,1+.054*u],[239,201,1.64+.13*u],[432,133,2.08+.22*u],[340,174,1.33-.27*u]],14)}>
      <defs>
        {grad('sky',['#265366','#788677','#ee9963','#ffcf83','#ffdf9b'])}
        {grad('water',['#f6b665','#73a89a','#267580','#133646','#1b3341'])}
        {grad('sun',['#fffed1','#ffec94','#ffcf5e'])}
        {grad('tower',['#fff5c2','#f0b470','#675653','#2d464b'],1,0)}
        {grad('beam',['#fffcca','#fff0a6'],1,0)}
      </defs>
      <rect width="640" height="227" fill={url('sky')}/>
      {glow(310,143,201,.62)}
      <circle cx="310" cy="141" r="69" fill={url('sun')}/>
      <g fill="#ffda96" opacity=".61" transform={'translate('+(-u*12)+' 0)'}>
        <path d="M-7 65Q46 52 75 59Q111 47 161 55L201 67L297 75L186 74L217 79L75 72L112 80L0 81ZM416 53L511 45L538 34L556 37L591 22L658 16V48L558 51L626 57Z"/>
        <path d="M-9 123L187 115L265 121L226 125L290 128L128 132ZM332 103L441 94L521 98L659 90V108L468 101Z"/>
      </g>
      <path d="M0 119L75 133L120 165L204 170L248 192H0ZM358 193L389 176L425 170L470 141L493 145L532 126L545 128L595 104L640 96V193Z" fill="#ad6950"/>
      <path d="M0 139L40 150L69 147L130 179L158 180L188 191H0ZM485 191L557 163L595 150L640 112V191Z" fill="#645557"/>
      <rect y="190" width="640" height="170" fill={url('water')}/>
      <path d={surf} stroke="#ffd995" strokeWidth="1.4" opacity=".55" fill="none"/>
      <path d={glints} stroke="#ffec96" strokeWidth="2.3" opacity=".91" fill="none"/>
      <path d="M0 158L68 178L106 208L186 213L207 218L100 221L39 213L0 203ZM482 215L559 189L617 180L650 153V216Z" fill="#214854"/>
      <g transform="translate(455 89)">
        <path d="M-63 87V65L-31 54L-8 66V87Z" fill="#ffc676"/>
        <path d="M-70 66L-32 49L5 65L-12 68L-31 56L-61 68Z" fill="#a73726"/>
        <path d="M-55 88V69H-43V88M-37 66H-27V76H-37" fill={N}/>
        <path d="M-14 10H14L25 92H-25Z" fill={url('tower')}/>
        <path d="M-18 38Q-2 42 18 38L21 58Q0 62-21 58Z" fill="#bd4529"/>
        <path d="M1 10H14L25 92H4Z" fill="#243b46" opacity=".62"/>
        <path d="M-5 24H0V33H-5ZM-8 67H-2V77H-8Z" fill="#1f4049"/>
        <path d="M-16-1H16V9H-16ZM-25 7H25L17 15H-17ZM-20-14L-2-26L19-14Z" fill={N}/>
        <path d="M-13-14V6M0-34V-22M13-14V6M-23 7V-4H23V7M-9-14V7H9V-14" fill="none" stroke={N} strokeWidth="2"/>
        <path d="M-11-12H11V-2H-11Z" fill="#ffeca2"/>
        <path d="M0-6L-316-37V21Z" fill={url('beam')} transform={'rotate('+sweep+' 0 -6)'} opacity={choose(.1,.14,.38,.2)*keyLight}/>
        {glow(-7,-7,choose(26,32,48,37),.88*keyLight)}
        <circle cx="-7" cy="-7" r="4" fill={ivory}/>
      </g>
      <path d="M297 239L350 223L375 196L393 193L404 174L480 167L495 176L512 164L553 183L592 174L648 151V242L601 238L553 245L503 231L436 237L387 228Z" fill="#24464b"/>
      <path d="M310 239L356 218L384 201L420 173L459 172L440 182L415 185L400 202L411 200L392 219L398 210L372 218L353 230ZM493 193L514 167L530 173L505 177Z" fill="#cc783f"/>
      <path d="M420 230L452 206L446 223L473 201L495 191L479 219L499 204L527 202L532 212L641 187V252L562 246L533 239L494 244Z" fill="#112b37"/>
      <path d="M295 240L349 239L331 243L382 240M388 234L408 230L432 235L411 238L442 240M490 247L514 241L574 251L547 252" stroke="#ffe8b1" fill="none" strokeWidth="2.6"/>
      {draw(4,i=><path d="M-15-2Q-4-3 0 4Q7-3 15-2Q7 0 0 7Q-6 0-15-2" transform={'translate('+(245+36*i-25*u)+' '+(80-i*7+Math.sin(i*3+t*4)*8)+') rotate('+(-13+i*6)+') scale('+(1-i*.14)+')'} fill="#243e47"/>)}
      <path d="M0 225L68 254L113 260L121 274L181 282L205 275L239 285L262 302L217 308L305 360H0ZM640 278L539 301L524 325L472 332L440 360H640Z" fill="#112b34"/>
      <path d="M39 288L101 268L181 282L207 275L244 286L207 293L188 289L95 294Z" fill="#ba713f"/>
      <g transform={'translate('+walker+' 284)'} fill="#122433">
        <path d="M-8-40L6-43L14-6L22-1L20 1H8L-2-29L-8-7L-6-1H-20L-16-6Z"/>
        <path d="M-9-69Q-7-79 3-77L7-70L10-67L7-66L7-62L3-61L4-52H-8Z"/>
        <path d="M-14-71Q-7-88 7-76L13-72L7-71Z" fill="#ba4a2f"/>
        <path d="M-10-59L5-59L11-52L13-33L-12-31L-16-46Z" fill="#eb8337"/>
        <path d="M1-55L8-54L12-41L24-45L26-41L9-35Z" fill="#783c2e"/>
        <path d="M-12-55Q-23-57-23-46L-21-33L-9-34L-7-52Z" stroke="#c0804a"/>
        <path d="M-9-61L6-60L7-57L-9-55Q-27-64-46-53L-38-62Q-26-66-9-61" fill="#da4028" transform={'rotate('+(Math.sin(t*5)*6)+' 0 -58)'}/>
        <path d="M24-47L28-4" stroke="#122433" strokeWidth="1.7"/>
      </g>
      <path d="M-5 319L139 290L236 295L272 310L142 305L0 335Z" fill="#786052"/>
      <path d="M0 333L142 303L272 308V330L142 319L0 358Z" fill="#203741"/>
      <path d="M146 303L185 292M189 305L218 295M233 308L248 300M39 323L49 317" stroke={N} opacity=".55" fill="none"/>
      <g fill="#0b202c" transform={'scale('+bring+')'}>
        <path d="M-8 285Q75 190 10 19L40 2Q47 39 58 85L111 103L50 93L55 136Q117 119 143 81Q121 126 65 145Q78 191 46 265L108 297L38 281L178 360H0Z"/>
        <path d="M0 0H192L157 15L207 23L133 32L107 50L69 39L66 51L0 62ZM0 82L47 76L82 46L109 54L119 47L177 61L131 67L108 84ZM95 105L148 75L166 86L179 83L202 101Z"/>
      </g>
      {draw(18,i=><path d="M-16 25Q-17 3-32-5L-7 11Q-16-7-12-19L1 9L14-10L7 13L32-2L16 24Z" fill="#081e28" transform={'translate('+(i%2?noise(i)*130:535+noise(i)*110)+' '+(290+noise(i+70)*67)+') rotate('+(noise(i)*47-20)+')'}/>)}
    </g>
  }

  function station(){
    const reunion=choose(.14*u,.14+.44*u,.58+.42*u,1)
    const x=174+reunion*126, y=454-reunion*114
    const train=choose(-80+u*45,-35+25*u,-10+10*u,u*22)
    const rain=marks(130,i=>'M'+Math.round(noise(i)*690)+' '+Math.round((noise(i+246)*420+t*830)%420-50)+'l-6 23')
    return <g transform={camera([[320,180,1.04],[316,185,1.53+.24*u],[323,152,2.06+.37*u],[320,180,1.04]],0)}>
      <defs>
        {radial('rain',['#e8c28b','#6495a7','#246180','#11334b','#0c1f37'],.54,.69)}
        {grad('floor',['#1a3d54','#6e939f','#32647b','#091e3a'])}
        {grad('train',['#092337','#254857','#113349','#071723'])}
        {grad('window',['#b77445','#fbd89d','#ffa45c','#9d4930'])}
        {grad('umbrella',['#ff9a45','#fa4a23','#8e1826','#550f2c'],.76,.67)}
        {grad('coat',['#25182a','#702639','#cb4430','#ff9048'],1,.14)}
      </defs>
      <rect width="640" height="360" fill={url('rain')}/>
      <path d="M0 222H640V360H0Z" fill={url('floor')}/>
      <g transform={'translate('+train+' 0)'}>
        <rect x="-130" y="110" width="960" height="124" rx="15" fill={url('train')}/>
        <path d="M-130 119H770M-130 195H770" stroke="#f3b072" strokeWidth="2"/>
        {draw(12,i=><g transform={'translate('+(i*76-128)+' 131)'}>
          <rect width="64" height="53" rx="6" fill="#031421"/>
          <rect x="4" y="4" width="56" height="45" rx="5" fill={url('window')}/>
          <path d="M4 16H60M31 4V49" stroke="#5c4336" strokeWidth="2"/>
          <path d="M5 49L6 39Q13 30 18 41L23 49M39 49L43 38L48 35L48 30Q41 27 48 21Q57 21 54 29V35L60 39V49" fill="#302d36" opacity=".68"/>
          <path d="M4 105L52 104L115 226L40 214Z" fill="#f9a662" opacity=".27" transform={'skewX('+(i-6)*4+')'}/>
        </g>)}
        <path d="M-120 201H760" stroke="#ae5433" strokeWidth="4"/>
      </g>
      <path d="M0 0H640V36L361 91L-10 61Z" fill="#061a29"/>
      {draw(6,i=><path d={'M'+(i*133-12)+' -5L353 89'} stroke="#15415a" strokeWidth="5"/>)}
      <path d="M0 62L309 88L640 56M0 92L330 102L640 81" stroke="#152736" strokeWidth="6" fill="none"/>
      <path d="M0 70L225 88M640 61L473 75" stroke="#eead73" strokeWidth="3" fill="none"/>
      {draw(5,i=><g transform={'translate('+(40+i*146)+' 0)'}>
        <path d="M0 77V231M-42 74L0 130L31 86" stroke="#092537" strokeWidth="10" fill="none"/>
        <path d="M3 77V208" stroke="#e29661" strokeWidth="1"/>
      </g>)}
      {draw(4,i=><g transform={'translate('+(79+155*i)+' '+(i%3?87:61)+')'}>
        <path d="M0-83V0" stroke={N} strokeWidth="3"/>
        <path d="M-19 0H19L4-12H-4Z" fill={N}/>
        {glow(0,4,63,.78*keyLight)}
        <ellipse cy="3" rx="13" ry="4" fill={ivory}/>
      </g>)}
      <path d="M-10 234H649M0 241H640" stroke="#de944b" strokeWidth="3"/>
      <path d={marks(12,i=>'M'+i*56+' 244L'+Math.round((i-6)*157+333)+' 364')} stroke="#091e33" strokeWidth="1" opacity=".64"/>
      <path d={marks(84,i=>'M'+Math.round(noise(i)*641)+' '+Math.round(245+noise(i+90)*120)+'h'+Math.round(6+noise(i+65)*65))} stroke="#ffe6aa" strokeWidth="1.3" opacity=".42"/>
      <path d={rain} stroke="#baf3ff" strokeWidth="1.2" opacity=".37"/>
      {glow(321,168,129,.8*keyLight)}
      {draw(2,i=><g transform={'translate('+(i?y:x)+' 280)'} fill="#081423">
        <path d="M-10-1L11 0L40 80H-8Z" opacity=".72"/>
        <ellipse cy="2" rx="40" ry="4" opacity=".56"/>
        <path d="M-17-69H16L10-10L16-3L17 1H0L-2-12L-3-52L-15-4L-29-1L-29-7L-23-10Z" transform={i?'scale(-1 1)':''}/>
        <g transform={i?'scale(-1 1) translate(0 10)':''}>
          <path d="M-7-123L-12-135Q-14-155 3-154Q15-154 13-141L16-136L13-135L12-128L6-128L8-116L-8-113Z"/>
          <path d="M6-152Q15-150 13-141L16-136L13-135L12-128L6-128" stroke="#fbd58b" strokeWidth="1.6" fill="none"/>
          {i===1&&<path d="M4-154Q-15-159-18-139Q-16-122-25-114L-12-118L5-126Q-4-141 7-150Z"/>}
          <path d="M-9-123L3-123L14-115L17-90L14-73L23-49Q13-45-33-49L-21-81L-22-109Z" fill={i?url('coat'):'#091727'}/>
          <path d="M-6-120L-12-108L-14-74L-20-51L-5-51L-2-109Z" fill={i?'#952737':'#13405a'}/>
          <path d="M5-122L14-114L17-91L14-73L23-49" stroke="#ffad63" strokeWidth="1.8" fill="none"/>
          {i===0?<g transform={'rotate('+(-10+reunion*15)+' -15 -96)'}>
            <path d="M6-99L14-79L24-88" fill="none" stroke={N} strokeWidth="9"/>
            <path d="M23-88L33-91L31-100L21-97Z" fill={ivory}/>
            <rect x="-42" y="-56" width="39" height="30" rx="5" fill="#252434" stroke="#9f6540" strokeWidth="1.6"/>
            <path d="M-31-56V-63H-17V-56M-34-56V-26M-11-56V-26" stroke="#c07942" fill="none" strokeWidth="2"/>
            <path d="M-13-111L-19-61" stroke="#091827" strokeWidth="13"/>
          </g>:<path d="M-12-109L-5-91L-18-97" stroke="#802139" strokeWidth="14" fill="none"/>}
        </g>
      </g>)}
      <g transform={'translate('+(y+19-28*reunion-9*(p===3?u:0))+' '+(82+Math.sin(t*4)*2)+') rotate('+(12-14*reunion)+')'}>
        <path d="M0-7V102Q-5 106-7 102" fill="none" stroke={N} strokeWidth="2"/>
        <path d="M-81 37Q-14-6 83 37Q5-36-81 37" fill={N}/>
        <path d="M-83 39Q-76 7 0 0Q68 6 85 39Q69 30 46 37Q12 31-4 35Q-32 32-43 36Q-65 32-83 39" fill={url('umbrella')}/>
        <path d="M-82 37Q-75 8 0 0Q72 6 84 38M-43 36Q-39 13 0 0Q33 8 46 37M0 0Q-4 24-4 35" stroke="#ff9360" strokeWidth="1.6" opacity=".88" fill="none"/>
      </g>
      <path d={rain} transform="translate(-39 71)" stroke="#dcf8f6" opacity=".3" strokeWidth="1.2"/>
      <path d="M6 0V284L63 324V123L145 62H122L57 89L43 0Z" fill="#051825" transform={'scale('+bring+' 1)'}/>
      <g transform="translate(515 61)">
        <path d="M0-63V0" stroke={N} strokeWidth="9"/>
        <circle r="31" fill={ivory} stroke={N} strokeWidth="6"/>
        <circle r="24" fill="none" stroke="#5d4539" strokeDasharray="1.5 4.8" strokeWidth="4"/>
        <path d="M-11-11L0 0L15-9" stroke={N} strokeWidth="3" fill="none"/>
      </g>
    </g>
  }

  function lecture(){
    const reach=choose(.38*u,.38+.62*u,1,1)
    const lift=choose(0,0,62*u,62-62*u)
    const dx=choose(-120+45*u,-75+75*u,-25*u,-25+25*u)
    const handX=350+dx, handY=240-lift-20*(1-reach)
    return <g transform={camera([[320,180,1+.09*u],[340,224,1.86+.57*u],[348,219-.62*lift,2.3-.6*u],[306,191,1.33-.25*u]])}>
      <defs>
        {radial('study',['#ffa552','#b5652e','#643323','#281e25'],.71,.44)}
        {grad('wood',['#8b4a2f','#e48c45','#a54a29','#612424'],1,.18)}
        {grad('skin',['#823224','#d47739','#ffc075','#ffdb99'],.86,.27)}
        {grad('suit',['#111f2e','#1a404d','#2e5d65','#12293b'],1,.15)}
        {grad('mug',['#673625','#d89b5a','#f4d294','#ffedc6','#f7c776'],1,0)}
      </defs>
      <rect width="640" height="360" fill={url('study')}/>
      <rect x="432" width="230" height="272" fill="#ffda91"/>
      <path d="M431 203L465 173L475 176L475 117L507 117L507 158H543V137H580V196L640 148V249H431" fill="#ed9b51"/>
      <path d="M423 0V275M562 0V278M421 73H640" stroke="#6a362a" strokeWidth="9"/>
      <path d="M434 73L12 241L83 277L612 73Z" fill="#fdd887" opacity=".15"/>
      {glow(462,72,137,.74*keyLight)}
      <rect width="119" height="307" fill="#341e20"/>
      {draw(3,j=><g transform={'translate(0 '+(61+j*75)+')'}>
        {draw(9,i=><rect x={i*13} y={-59+noise(i+j)*26} width="11" height={59-noise(i+j)*26} fill={['#603730','#945638','#4e5554','#b16c38'][(i+j)%4]}/>)}
        <path d="M0 0H120" stroke="#8d4c2b" strokeWidth="6"/>
      </g>)}
      <path d="M171 274Q173 215 137 190Q131 165 152 159Q217 123 272 174L296 276Z" fill="#271d24"/>
      <g transform={'rotate('+(p===1?u*6:Math.sin(t*4)*1.3)+' 231 147)'}>
        <path d="M196 160L209 127L247 117L250 167L228 189Z" fill="#9d432e"/>
        <path d="M212 140Q189 112 199 77Q201 46 235 45Q268 44 270 83L277 99L288 112L277 115L276 124L272 130Q275 153 256 151L230 145Z" fill={url('skin')}/>
        <path d="M226 141L209 139Q167 123 173 83Q176 59 189 55Q198 29 231 33Q269 26 286 52L278 62L283 70Q264 70 251 61L259 73L231 67L234 77L223 90L226 119Z" fill="#151e29"/>
        <path d="M184 73Q195 44 253 47M193 57Q208 36 250 39M220 75Q200 99 209 122" stroke="#90502d" strokeWidth="3" opacity=".74" fill="none"/>
        <path d="M225 102C202 79 196 116 221 118" fill="#dc8349"/>
        <path d="M224 96L248 94M246 92Q260 89 273 92L270 106Q249 112 246 92M270 92L280 91" stroke="#29212b" strokeWidth="3.8" fill="none"/>
        <path d="M250 82Q262 78 268 83" stroke="#472733" strokeWidth="3" fill="none"/>
        <circle cx="264" cy="97" r="2.7" fill={N}/>
        <path d="M276 123L262 124Q270 130 276 125" fill="#882d1b"/>
      </g>
      <path d="M187 138L220 153L257 149L294 174L326 264H120Q117 197 153 163Z" fill={url('suit')}/>
      <path d="M198 144L235 169L251 153L271 263H241Z" fill={ivory}/>
      <path d="M177 144L193 186L179 186L235 239L202 146L188 132ZM256 145L278 169L270 177L284 183L272 230Z" fill="#30586a"/>
      <path d="M0 259H640V360H0Z" fill={url('wood')}/>
      <path d="M82 280L478 271L389 279L103 295L1 295L0 269M350 301L640 273V307L381 315L279 342H0Z" fill="#472124" opacity=".46"/>
      <g transform="translate(495 250)">
        <path d="M-7-13H41L49-2H-18Z" fill="#412328"/>
        <path d="M18-5L64-95L10-147" stroke="#3b2b2a" strokeWidth="10" fill="none"/>
        <circle cx="64" cy="-95" r="10" fill={brass}/>
        <path d="M-29-163L16-145L26-99L-85-131Z" fill="#134047"/>
        <path d="M-85-131L26-99L-45 0L-214 0Z" fill="#ffecaa" opacity=".21"/>
        <path d="M-82-130L24-100" stroke="#ffffcf" strokeWidth="5"/>
        {glow(-38,-113,62,.8*keyLight)}
      </g>
      <g transform="translate(481 253) skewX(-39) scale(1 .69)">
        <rect width="133" height="98" fill="#642f27"/>
        <rect width="133" height="91" fill="#ffe3a6"/>
        <path d="M15 17H105M15 29H115M15 41H86M15 51H45M15 63H108" stroke="#996441" strokeWidth="4"/>
        <path d="M17 78L74 49L97 64L123 37" stroke={coral} strokeWidth="5" fill="none"/>
      </g>
      <ellipse cx="394" cy="266" rx="56" ry="8" fill="#552322" opacity=".6"/>
      <g transform={'translate('+(393-25*lift/62)+' '+(218-lift)+')'}>
        <path d="M-29-6Q-60-20-56 9Q-54 31-28 29" stroke="#ffe6b1" strokeWidth="10" fill="none"/>
        <path d="M-34-18L-28 41Q2 55 28 41L34-18Z" fill={url('mug')}/>
        <ellipse cy="-18" rx="32" ry="6" fill="#693320" stroke={ivory} strokeWidth="4"/>
        <path d="M-31 18Q-5 28 31 19" stroke="#2a7a73" fill="none" strokeWidth="5"/>
      </g>
      <path d={'M174 188L189 248L'+(handX-28)+' '+(handY-5)} stroke="#142938" strokeLinecap="round" strokeLinejoin="round" strokeWidth="50" fill="none"/>
      <path d={'M140 213L165 247Q178 270 195 261L'+(handX-27)+' '+(handY-7)} stroke="#28505c" strokeWidth="17" fill="none"/>
      <g transform={'translate('+handX+' '+handY+') rotate('+(-7-.23*lift)+')'}>
        <rect x="-34" y="-24" width="19" height="34" fill={ivory}/>
        <path d="M-22-20L-5-30Q-2-40 8-37L8-29Q25-31 22-24L19-22Q25-18 19-13Q24-8 17-5L16 0Q9 8-22 8Z" fill={url('skin')}/>
        <path d="M-2-23L8-29L18-26M4-18L18-21M4-11L16-14M4-4L15-6" fill="none" stroke="#b8582e" strokeWidth="1.5"/>
      </g>
    </g>
  }

  function rangefinder(){
    const click=choose(0,0,ease((t-.26)/.18)*(1-ease((t-.62)/.22)),0)
    const holding=choose(0,ease(t*1.85),1,1-ease(t*2.6))
    const shift=holding*25
    return <g transform={camera([[449-33*u,190,3.25-.3*u],[281,118,1.78-.33*u],[312,139,1.67+.05*u],[320,172,1.19-.17*u]])}>
      <defs>
        {grad('room',['#103343','#416063','#d39252','#f7bd78'],.91,.35)}
        {grad('orange',['#86321e','#f17b25','#ffa143','#e86723','#792419'],1,.1)}
        {grad('plate',['#ffe8b3','#fff7d5','#c1c8bc','#6d8888','#a9b2a4','#32404d'],.84,.26)}
        {radial('glass',['#040a10','#061b2b','#1d676e','#071923','#31918c'],.63,.67)}
        {grad('hand',['#5d2d27','#b65830','#dd8350','#f7ba73'],.45,.55)}
        <pattern id={name('leather')} width="7" height="6" patternUnits="userSpaceOnUse">
          <path d="M1 1L3 0L5 1L6 4L3 6L1 4Z" stroke="#94390e" fill="none" strokeWidth=".7"/>
          <path d="M2 2L4 1" stroke="#ffe9ad"/>
        </pattern>
      </defs>
      <rect width="640" height="360" fill={url('room')}/>
      <path d="M437 0H640V231H349Z" fill="#ffce84"/>
      <path d="M482 0H546L450 260H395ZM165 0H333L193 260H0Z" fill={ivory} opacity=".31"/>
      <path d="M332 0H375L207 286H159ZM518 0H580L472 286H389ZM401 87L655 100V118L394 103Z" fill={N} opacity=".5"/>
      <path d="M0 265H640V360H0Z" fill={url('plate')}/>
      <path d="M127 273H485L368 347H0V299Z" fill="#152332" opacity=".78"/>
      {glow(503,63,153,.85*keyLight)}
      <g transform={'translate(0 '+(-shift)+') rotate('+(-5*holding)+' 320 180)'}>
        <path d="M131 151Q15 160 57 257Q67 272 17 309M512 163Q592 167 561 261Q535 297 620 310" stroke="#152126" strokeWidth="12" fill="none"/>
        {draw(2,i=><g transform={'translate('+(i?435:155)+' 77)'}>
          <rect width="51" height="19" rx="4" fill={steel}/>
          <path d={marks(15,j=>'M'+(j*3+4)+' 2v13')} stroke="#102434" opacity=".8"/>
        </g>)}
        <rect x="223" y={77+7*click} width="33" height="17" rx="7" fill={brass} stroke="#462723"/>
        <rect x="127" y="89" width="389" height="194" rx="20" fill={url('plate')} stroke="#302a27" strokeWidth="2.1"/>
        <path d="M130 157H510V259H130" stroke="#2a2a28" strokeWidth="11"/>
        <rect x="125" y="148" width="393" height="119" rx="8" fill={url('orange')} stroke="#9f3720" strokeWidth="1.4"/>
        <rect x="125" y="148" width="393" height="119" rx="8" fill={url('leather')} opacity=".66"/>
        <rect x="261" y="81" width="72" height="19" rx="4" fill={steel}/>
        <path d="M134 98L285 98L146 101" stroke={ivory} strokeWidth="1.5"/>
        <path d="M160 150V263M473 151V264" stroke="#57200d" strokeDasharray="3 3" strokeWidth="1.4"/>
        <path d="M142 139H489M132 275H505" stroke="#664832" strokeWidth="1.7"/>
        <rect x="405" y="100" width="82" height="40" rx="6" fill={N} stroke={steel} strokeWidth="3"/>
        <rect x="414" y="105" width="65" height="30" rx="5" fill={url('glass')}/>
        <path d="M415 107H471L431 133H415" fill={aqua} opacity=".57"/>
        <rect x="352" y="102" width="39" height="29" rx="3" fill={N}/>
        <circle cx="370" cy="116" r="8" fill={url('glass')}/>
        <circle cx="151" cy="118" r="8" fill={steel}/>
        <circle cx="457" cy="178" r="10" fill={brass}/>
        <circle cx="457" cy="178" r="7" fill="#bd2219"/>
        <g transform="translate(301 197)">
          <circle cx="11" cy="2" r="105" fill={N} opacity=".65"/>
          <circle r="101" fill={steel} stroke="#231614" strokeWidth="3"/>
          <circle r="93" stroke="#141f29" strokeWidth="5" fill="#202d32"/>
          <circle r="89" stroke={brass} strokeWidth="7" strokeDasharray="1.55 3.1" fill="none"/>
          <circle r="82" stroke="#64828b" strokeWidth="1.8" fill="#08141a"/>
          <circle r="77" stroke="#a6b4a8" strokeWidth="4" strokeDasharray="1 6" fill="none"/>
          <circle r="72" stroke={brass} strokeWidth="1.8"/>
          <circle r="67" stroke="#213947" strokeWidth="7" fill={url('glass')}/>
          <g transform={'rotate('+(-20+click*35)+')'}>
            {draw(8,i=><path d="M-22-51Q0-60 23-51L32 22L-12-7Z" fill={steel} opacity=".48" transform={'rotate('+(i*45)+')'}/>)}
          </g>
          <circle r={34-32*click} fill="#03121f"/>
          <path d="M-56-12Q-30-63 17-53L-5-34Q-26-32-40-9Z" fill="#9ce7de" opacity=".54"/>
          <path d="M48-8Q46 26 13 36L20 49Q58 34 57-8Z" fill="#4fb8be" opacity=".65"/>
          <ellipse cx="-26" cy="-28" rx="16" ry="5" transform="rotate(-36 -26 -28)" fill="#ebfffa" opacity=".78"/>
          <circle cx="20" cy="12" r="5" fill={ember} opacity=".65"/>
          <path d="M-5-78H5L0-70Z" fill={coral}/>
        </g>
        {holding>0&&<g transform={'translate('+(-260*(1-holding))+' '+(7*click)+')'}>
          <path d="M-58 304L88 125Q140 43 207 38L245 48Q262 58 247 75L227 77L190 72L146 125L117 200L136 286L-35 389Z" fill={url('hand')}/>
          <path d="M71 177Q121 132 177 144Q198 153 190 169L173 178Q203 194 179 205Q208 227 170 233L99 249Z" fill={url('hand')}/>
          <path d="M121 176L173 178M106 206L179 205" stroke="#813e25" strokeWidth="2" fill="none"/>
          <path d="M229 51L241 54Q250 57 247 64L230 62Z" fill="#facc9e"/>
        </g>}
        {glow(choose(370+160*u,423+36*u,456,560-163*u),choose(179,112,107,99),76,.49*keyLight)}
      </g>
    </g>
  }

  return <svg width="100%" height="100%" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label={(labels[genre]||labels.product)+'分镜示意'}>
    {common}
    {genre==='travel'?coast():genre==='story'?station():genre==='talk'?lecture():genre==='brand'?rangefinder():studio()}
    <rect width="640" height="360" fill={url('shade')} opacity=".65"/>
    <rect width="640" height="360" fill={url('tooth')} opacity=".17"/>
  </svg>
}
