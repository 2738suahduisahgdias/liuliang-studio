import {useId} from "react";

const ink="#10272c", paper="#fff2d5", red="#ec502a", gold="#f3bb68";
const repeat=(n:number, draw:(i:number)=>React.ReactNode)=>Array.from({length:n},(_,i)=><g key={i}>{draw(i)}</g>);
const rand=(i:number)=>{const n=Math.sin((i+13)*42.614)*21650; return n-Math.floor(n)};
const focus="M0 18V0H22 M128 0H150V18 M150 68V86H128 M22 86H0V68";

export function DirectorCover({id}:{id:string}){
 const uid="dc"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const url=(label:string)=>"url(#"+uid+label+")";
 const stops=(colors:string[])=>colors.map((c,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={c}/>);
 const grad=(name:string,colors:string[],x=0,y=1)=><linearGradient id={uid+name} x1="0" y1="0" x2={x} y2={y}>{stops(colors)}</linearGradient>;
 const radial=(name:string,colors:string[],x=.5,y=.5)=><radialGradient id={uid+name} cx={x} cy={y} r=".68">{stops(colors)}</radialGradient>;
 const bg=(color:string)=><rect width="640" height="360" fill={color}/>;
 function scene(){
 switch(id){
 case "director-core-highlight":
 return <>
  <defs>
   {grad("sky",["#e6c693","#fff0cd","#f4dab0"])}
   {grad("sun",["#e84420","#f45b2c","#ffa45a"])}
   {grad("lake",["#ffe0ac","#91b0a3","#325f64","#11363c"])}
  </defs>
  {bg(url("sky"))}
  <circle cx="316" cy="156" r="123" fill={url("sun")}/>
  <path fill="#efcf9e" opacity=".75" d="M0 76Q85 94 286 84L161 94L221 98L0 106ZM640 129L356 136L486 141L405 145L640 151Z"/>
  <path fill="#789893" d="M0 118L36 106L74 122L95 116L142 146L185 151L219 174L241 171L266 184L295 186L342 205L401 174L438 165L456 154L477 154L498 125L518 122L558 102L587 112L640 95V229H0Z"/>
  <path fill="#467478" d="M0 66L24 87L41 89L84 133L121 138L143 171L196 182L228 206L274 216H0ZM640 117L584 141L546 144L504 177L462 184L415 208L388 216H640Z"/>
  <path fill="#254d54" d="M0 147L30 173L52 174L109 201L147 204L185 220H0ZM640 69L593 112L580 152L561 156L552 177L513 195L487 201L455 221H640Z"/>
  <path d="M0 201L173 210L265 205L421 206L640 197V360H0Z" fill={url("lake")}/>
  {repeat(74,i=><path d={`M${rand(i)*670-60} ${212+rand(i+135)*144}h${rand(i+32)*122}`} stroke={i%4?paper:ink} opacity={.11+rand(i+43)*.4} strokeWidth={.5+rand(i+4)}/>)}
  {repeat(48,i=><path d={`M${233+rand(i+45)*142} ${208+i*2.8}h${rand(i+121)*74}`} stroke={i%3?paper:gold} opacity={.88-i*.014} strokeWidth={1+rand(i)*2.3}/>)}
  <g fill={ink}>
   <path d="M267 244Q321 249 373 241L358 254H285Z"/>
   <path d="M316 184Q303 211 285 235Q303 230 316 234ZM321 196Q328 217 345 232L321 234Z"/>
   <path d="M317 178V248M317 186L278 246M319 194L354 244" fill="none" stroke={ink} strokeWidth="1.6"/>
   <path d="M316 178L336 183L316 186Z" fill={red}/>
   <path d="M287 259L348 258L335 263L306 261ZM294 269L333 268L329 271Z" opacity=".55"/>
   <path d="M0 252L53 262L109 291L171 301L251 360H0ZM640 255L576 294L511 300L455 329L413 360H640Z"/>
   <path d="M0 298L91 326L130 319L227 360H0ZM640 300L550 340L503 344L480 360H640Z" fill="#091d22"/>
  </g>
  <path d={focus} transform="translate(240 159) scale(1 1.32)" fill="none" stroke={paper} strokeWidth="2.7"/>
  <path d="M382 93q9 0 15 7q5-10 18-13M419 86q6 0 10 4q3-6 10-7M369 115q7 0 11 4q4-6 12-7" fill="none" strokeWidth="2.4" stroke={ink}/>
 </>;
 case "director-hero-subject":
 return <>
  <defs>
   {radial("night",["#ad9663","#34565a","#112932","#06151e"],.46,.65)}
   {grad("shaft",["#fff9cb","#ffda89","#c39151"],.33,1)}
   {radial("pool",["#ffedab","#f9c87b","#bf8c48","#93633d"])}
   {grad("floor",["#121d22","#293838","#09171b"])}
   {grad("coat",["#d39647","#503529","#101923","#060d16"],1,.24)}
  </defs>
  {bg(url("night"))}
  <path d="M82 -48L169 -48L539 291L180 307Z" fill={url("shaft")} opacity=".58" filter={url("soft")}/>
  <path d="M100 -30H138L431 277H291Z" fill={paper} opacity=".26" filter={url("soft")}/>
  {repeat(114,i=><circle cx={rand(i)*340+79} cy={rand(i+8)*290} r={.35+rand(i+50)*1.15} fill="#ffeca8" opacity={rand(i+101)*.67}/>)}
  <path d="M0 264H640V360H0Z" fill={url("floor")}/>
  <ellipse cx="341" cy="295" rx="205" ry="30" fill="#e1ac62" opacity=".7" filter={url("soft")}/>
  <ellipse cx="338" cy="294" rx="186" ry="23" fill={url("pool")}/>
  {repeat(28,i=><path d={`M${i*25-80} 264L${i*68-642} 366`} stroke="#141817" opacity=".27"/>)}
  <path d="M319 293L345 292L532 360H390Z" fill="#141818" opacity=".68"/>
  <g fill="#0b1219">
   <path d="M305 231L336 233L341 282L348 291L346 295H332L321 246L315 280L316 295H296L296 291L305 284Z"/>
   <path d="M315 154L314 139L308 137L307 129L303 128L308 117Q311 103 327 106Q347 112 334 137L334 152Z"/>
   <path fill={url("coat")} d="M311 144L334 142L348 154L347 199L361 243Q334 251 292 244L306 197L302 161Z"/>
   <path d="M303 170L301 208L297 216L302 222L311 209L316 161L312 147Z" fill="#553728"/>
   <path d="M339 157L349 158L359 205L353 216L349 215Z"/>
   <path d="M311 143L334 141L337 150L312 156Q278 164 264 146Q284 156 311 143Z" fill={red}/>
   <path d="M304 158Q274 180 246 162Q276 167 294 156Z" fill="#b43921"/>
   <path d="M309 118Q311 101 330 107M304 128L307 129L309 137L314 139M301 167L306 155M292 244L302 216M304 283L306 249" stroke="#ffe8a0" strokeWidth="2.6" fill="none"/>
  </g>
 </>;
 case "director-control-closeup":
 return <>
  <defs>
   {grad("case",["#516264","#15252c","#354649","#0d1a21"],.27,1)}
   {grad("metal",["#f3e2b8","#708181","#1a282b","#4d595a","#121e24","#adb4a8"],.83,.77)}
   {radial("glass",["#051119","#204448","#38757a","#101e30","#31545a","#08111c"],.39,.37)}
   {grad("edge",["#faf9ce","#938c63","#15393c"],.95,.56)}
  </defs>
  {bg(url("case"))}
  <g transform="rotate(-16 338 190)">
   <rect x="-93" y="-140" width="910" height="208" fill={url("metal")}/>
   <rect x="-100" y="66" width="880" height="9" fill="#040d10"/>
   <rect x="-40" y="80" width="738" height="320" fill="#162026"/>
   {repeat(32,i=><path d={`M-90 ${84+i*9}H740`} stroke="#5b6565" strokeWidth="4" strokeDasharray="2 5" opacity=".27"/>)}
   <circle cx="556" cy="103" r="30" fill="#070e13"/>
   <circle cx="556" cy="103" r="25" fill={url("metal")}/>
   <circle cx="556" cy="103" r="21" fill="#1c282f"/>
   <circle cx="550" cy="97" r="3.8" fill="#b49566"/>
   <g transform="translate(277 202)">
    <circle r="258" fill="#091116"/>
    <circle r="250" stroke={url("metal")} strokeWidth="9" fill="#11191d"/>
    <circle r="235" fill="none" stroke={url("metal")} strokeWidth="20" strokeDasharray="2 4.5"/>
    <circle r="220" fill="#0b1116" stroke="#8f3728" strokeWidth="5"/>
    <circle r="216" fill="none" stroke={red} strokeWidth="3"/>
    {repeat(108,i=><path d={i%9?"M0 -207v8":"M0 -207v17"} transform={`rotate(${i*360/108})`} stroke={i%9?"#93a2a2":paper} strokeWidth={i%9?1.4:3}/>)}
    <path fill={red} d="M-9-190H9L0-178Z"/>
    <circle r="178" stroke={url("metal")} strokeWidth="7" fill="#0b1319"/>
    {repeat(6,i=><circle r={172-i*4} stroke="#8b9999" opacity=".3" fill="none"/>)}
    <circle r="145" fill={url("glass")} stroke={url("edge")} strokeWidth="3"/>
    <circle r="116" fill="#071323" stroke="#538d8e" strokeWidth="3"/>
    {repeat(9,i=><path d="M-39 -106A113 113 0 0 1 40 -106L64 12L24 -52Z" fill={url("metal")} opacity=".43" transform={`rotate(${40*i})`}/>)}
    <circle r="56" fill="#020a10"/>
    <path d="M-129-38A137 137 0 0 1 26-133L-23-91Q-77-85-97-24Z" fill="#dcfff1" opacity=".27"/>
    <path d="M48 95Q114 67 115 9L128 31Q109 101 65 110Z" fill="#7ac6c1" opacity=".44"/>
    <ellipse cx="-49" cy="-55" rx="49" ry="16" fill="#a4f5e8" transform="rotate(-31 -49 -55)" opacity=".35"/>
    <circle cx="-35" cy="-47" r="11" fill="#fffdeb" opacity=".86"/>
    <circle cx="51" cy="23" r="10" fill="#dc9139" opacity=".58"/>
   </g>
  </g>
 </>;
 case "director-text-as-subject":
 return <>
  {bg("#efe6cc")}
  <g stroke="#968f80" strokeWidth="1" opacity=".67">
   {repeat(8,i=><path d={`M${64+73*i} 17V343`}/>)}
   {[50,126,189,278,312].map(y=><path key={y} d={`M21 ${y}H617`}/>)}
   <path d="M66 310L416 50M66 50L416 310" opacity=".5"/>
  </g>
  <circle cx="441" cy="197" r="109" fill={red}/>
  <g fontFamily="Didot, 'Bodoni 72', 'Times New Roman', serif" fontWeight="bold">
   <text x="79" y="279" fill={ink} fontSize="347">A</text>
   <text x="380" y="251" fill={paper} fontSize="196" fontStyle="italic">a</text>
  </g>
  <path d="M301 44V311M50 278H596" stroke={red} strokeWidth="1.6"/>
  <circle cx="301" cy="278" r="5" fill={ink}/>
  <path d="M56 42v16M48 50h16M575 304v16M567 312h16" stroke={ink} strokeWidth="2.5"/>
 </>;
 case "director-depth-light":
 return <>
  <defs>
   {grad("wall",["#11232b","#18444b","#52908f"],1,.3)}
   {grad("walk",["#fad39b","#b3764e","#603b31"],0,1)}
   {radial("orb",["#ffb257","#ef5622","#ad2711","#411d22"],.33,.24)}
  </defs>
  {bg("#fff1ce")}
  <path d="M0 201H640V360H0Z" fill={url("walk")}/>
  {[.31,.47,.71,1].map((s,i)=><g key={s} transform={`translate(393 201) scale(${s}) translate(-393 -201)`}>
   <path d="M-16-5H655V305H516V190A186 186 0 0 0 144 190V305H-16Z" fill={["#eec998","#dfa16a","#7b8872",url("wall")][i]}/>
   <path d="M144 305V190A186 186 0 0 1 516 190V305L492 284V187A158 158 0 0 0 176 187V284Z" fill={["#ffdfa2","#fbbe74","#eba55b","#ae7847"][i]}/>
   <path d="M176 284L144 305H-16L-36 350H229L492 284Z" fill={ink} opacity=".43"/>
  </g>)}
  <path d="M0 360V311L203 277L313 245Z" fill="#102329" opacity=".72"/>
  <ellipse cx="254" cy="288" rx="68" ry="10" fill={ink} opacity=".7"/>
  <circle cx="298" cy="249" r="43" fill={url("orb")}/>
  <path d="M280 211Q308 197 330 221" fill="none" stroke="#ffcf92" strokeWidth="2.2"/>
 </>;
 case "director-shared-element-handoff":
 return <>
  <defs>
   {grad("dusk",["#de7a4b","#f8c786","#f7e8be"])}
   {grad("midnight",["#0b202c","#245269","#739791"])}
   <clipPath id={uid+"half"}><rect x="320" width="320" height="360"/></clipPath>
  </defs>
  {bg(url("dusk"))}
  <circle cx="320" cy="160" r="105" fill="#df3f20"/>
  <path d="M0 130L79 180L120 162L206 229L267 186L320 236V360H0Z" fill="#af6749"/>
  <path d="M0 184L108 225L165 220L235 250L320 244V360H0Z" fill="#6f4742"/>
  <path d="M0 267L75 243L135 279L223 271L248 291L320 305V360H0Z" fill={ink}/>
  <g clipPath={url("half")}>
   {bg(url("midnight"))}
   {repeat(64,i=><circle cx={321+310*rand(i)} cy={rand(i+41)*205} r={rand(i+70)*1.5} fill={paper}/>)}
   <circle cx="320" cy="160" r="105" fill={paper}/>
   {repeat(14,i=><rect x={317+i*27} y={157+rand(i+53)*71} width="29" height="230" fill="#34616a"/>)}
   {repeat(10,i=><g transform={`translate(${319+i*35} ${185+rand(i+12)*82})`}>
    <rect width="37" height="188" fill="#162e3b"/>
    <path d="M12 0V-20M5-1H21" stroke="#162e3b" strokeWidth="3"/>
    {repeat(12,j=><rect x={j%3*9+6} y={Math.floor(j/3)*14+8} width="4" height="7" fill={gold} opacity={rand(j+i*12)}/>)}
   </g>)}
   <path d="M320 295H390V270H426V317H475V252H528V286H580V263H640V360H320Z" fill="#081d26"/>
  </g>
  <path stroke={paper} strokeWidth="2" d="M320 0V360"/>
 </>;
 case "director-variable-rhythm":
 return <>
  {bg("#0f242a")}
  <path d="M0 58H640M0 303H640" stroke="#617b7b"/>
  {repeat(66,i=><path stroke="#97a6a1" d={`M${i*10} 58v${i%5?5:11}M${i*10} 303v${i%5?-5:-11}`}/>)}
  <g transform="translate(0 90)">
   {[[-8,55],[54,26],[87,26],[120,26],[153,114],[274,42],[323,26],[356,223],[586,70]].map(([x,w],i)=>
    <g key={x} transform={`translate(${x} 0)`}>
     <rect width={w} height="178" fill={["#467877",gold,"#e99b57",red,paper,"#5d908c","#42837d",red,paper][i]}/>
     <svg width={w} height="178" overflow="hidden">
      <circle cx={w*.5} cy={128-Math.cos(i*.9)*54} r={i===7?59:35} fill={i===7?paper:ink}/>
      <path d={`M-5 168L${w+5} 105V178H-5Z`} fill={ink} opacity=".24"/>
     </svg>
    </g>)}
  </g>
  <path stroke="#ffefcb" strokeWidth="2" d="M352 45V318"/>
  <path fill={paper} d="M340 37H364V50L352 61L340 50Z"/>
 </>;
 case "director-motion-serves-information":
 return <>
  <defs>{grad("blue",["#0c424f","#3d9099","#a9cabc"])}</defs>
  {bg(url("blue"))}
  <path d="M-45 266Q211 366 371 167M-48 273Q190 385 365 172M-38 259Q209 343 362 168" stroke={paper} fill="none" opacity=".6" strokeWidth="2"/>
  {repeat(4,i=><g opacity={.12+i*.17} transform={`translate(${64+i*65} ${288-i*i*4}) rotate(${33-i*9}) scale(${.125+i*.065})`}>
   <path fill={paper} d="M-108 -45L164-115L-50 42L-41 0Z"/>
  </g>)}
  <g transform="translate(370 202) rotate(-8)">
   <path fill="#193b40" d="M-64-26L198-120L-55 50Z"/>
   <path fill="#d7532b" d="M-55 50L198-120L-40-8Z"/>
   <path fill={paper} d="M-156-69L198-120L-64-26Z"/>
   <path fill="#eef1e2" d="M-40-8L198-120L61 54Z"/>
   <path fill="#c7d3bd" d="M61 54L198-120L4 19Z"/>
  </g>
  <path d="M0 318L190 360H0ZM299 360L524 289L559 292L640 244V360Z" fill="#d9e1ce" opacity=".5"/>
 </>;
 case "director-sound-reading":
 return <>
  <defs>
   {grad("vinyl",["#152426","#3d4a49","#101419","#0f2327","#233333","#06151b"],1,.43)}
  </defs>
  {bg("#e7d9b7")}
  <circle cx="70" cy="180" r="227" fill={url("vinyl")}/>
  {repeat(40,i=><circle cx="70" cy="180" r={89+i*3.3} stroke={paper} strokeWidth={i%9?.64:1.9} fill="none" opacity=".25"/>)}
  <circle cx="70" cy="180" r="82" fill={red}/>
  <circle cx="70" cy="180" r="59" fill="none" stroke="#a72f20" strokeWidth="2"/>
  <circle cx="70" cy="180" r="10" fill={ink}/>
  <path d="M80 180H602" stroke={red} strokeWidth="2"/>
  {repeat(79,i=>{
    const h=(i>42&&i<61?1:8+Math.pow(Math.sin(i*.13),2)*(19+rand(i)*68));
    return <path d={`M${160+i*5.6} ${180-h}v${h*2}`} stroke={i<25?paper:ink} strokeWidth="3.3" strokeLinecap="round"/>;
  })}
  <path d="M403 88V267M494 88V267" stroke={red} strokeWidth="2"/>
  {repeat(4,i=><path d={`M414 ${144+i*9}h${i===3?39:68}`} stroke={ink} strokeWidth="3.6"/>)}
 </>;
 case "director-join-review":
 return <>
  <defs>{grad("frame",["#eaae65","#f8e5b9","#709796"])}</defs>
  {bg("#29555a")}
  <g transform="rotate(-8 320 180)">
   <rect x="-50" y="46" width="740" height="267" fill="#0d1b20"/>
   {repeat(29,i=><g fill="#9db3a4"><rect x={i*25-25} y="56" width="15" height="14" rx="2"/><rect x={i*25-25} y="289" width="15" height="14" rx="2"/></g>)}
   {[0,1].map(i=><svg key={i} x={i*288+38} y="81" width="276" height="197" overflow="hidden">
    <rect width="276" height="197" fill={url("frame")}/>
    <circle cx={i?76:178} cy="82" r="49" fill={red}/>
    <path d="M-10 96L44 121L88 116L154 156L275 103L296 113V217H-20Z" fill="#337576" opacity=".83"/>
    <path d="M-10 132L83 154L127 150L189 172L283 149V217H-10Z" fill={ink}/>
    <g transform={`translate(${i?72:200} 84)`}>
     <path fill="#182326" d={i?"M-54-8Q-25-13 0 1Q16 49 58 41Q33 53 3 20L-22 16L-35 20L-21 10Z":"M-48 6L-12 1Q-8-45 45-50Q18-38 13-6L44-15L60-8L40-8L12 13L-10 12Z"}/>
    </g>
   </svg>)}
   <path d="M45 165H600" stroke={paper} strokeDasharray="6 7" opacity=".8"/>
   <path d="M320 31V328" stroke={red} strokeWidth="4"/>
  </g>
 </>;
 case "director-anti-full-webpage":
 return <>
  {bg("#e2d6ba")}
  <g transform="rotate(-7 320 180)">
   <rect x="121" y="61" width="422" height="276" fill="#b9aa8d"/>
   <rect x="109" y="47" width="422" height="276" fill="#fffbe9" stroke={ink} strokeWidth="3"/>
   <rect x="109" y="47" width="422" height="37" fill={ink}/>
   {repeat(3,i=><circle cx={131+i*17} cy="66" r="4.4" fill={paper}/>)}
   <path d="M138 126h144M138 146h95" stroke={ink} strokeWidth="11"/>
   <path d="M138 170h146M138 179h134M138 188h111" stroke="#6e8887" strokeWidth="4"/>
   <rect x="138" y="201" width="74" height="22" rx="3" fill="#175265"/>
   <rect x="318" y="105" width="186" height="118" fill="#a7c9bb"/>
   <circle cx="455" cy="147" r="23" fill={paper}/>
   <path d="M318 223L383 143L431 193L469 176L504 223Z" fill="#37707a"/>
   {repeat(3,i=><rect x={138+i*126} y="244" width="114" height="55" fill="#ccd3c8"/>)}
  </g>
  <path d="M93 332L534 18L548 34L109 350Z" fill={red}/>
  <path d="M83 333L493 38" stroke={red} strokeWidth="3"/>
 </>;
 case "director-anti-ppt-fade":
 return <>
  <defs>{grad("poster",["#127078","#459597","#e9b972"])}</defs>
  {bg("#faf0d9")}
  <g transform="translate(52 54) skewY(-6)">
   {repeat(5,i=><g opacity={1-i*.18} transform={`translate(${i*92} ${i*26})`}>
    <rect x="-2" y="-2" width="184" height="210" fill="#fffae9" stroke={ink} strokeWidth="2"/>
    <rect x="9" y="9" width="162" height="160" fill={url("poster")}/>
    <circle cx="62" cy="81" r="28" fill={paper}/>
    <path d="M9 137L53 104L93 125L146 88L171 106V169H9Z" fill={ink}/>
    <path d="M16 185H65M16 193H45" stroke={ink} strokeWidth="4"/>
   </g>)}
  </g>
  <path d="M103 345L528 13L546 24L120 353Z" fill={red}/>
  <path d="M102 335L512 14" stroke={red} strokeWidth="3"/>
 </>;
 default: return bg(ink);
 }
 }
 return <svg className="library-art director-cover" viewBox="0 0 640 360" role="img" aria-label="导演原则图解" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs>
   <filter id={uid+"soft"} x="-50%" y="-100%" width="200%" height="300%"><feGaussianBlur stdDeviation="10"/></filter>
   <filter id={uid+"grain"} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".67" numOctaves="2" seed="23" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
  </defs>
  {scene()}
  <rect width="640" height="360" opacity=".15" filter={url("grain")} style={{mixBlendMode:"soft-light",pointerEvents:"none"}}/>
 </svg>
}

