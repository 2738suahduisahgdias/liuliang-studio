import React from 'react';

// The platform is drawn at 1280×720. Actors use the soles as their origins.
// All motion, including the weather, is sampled from the playhead.
type Shot = {phase:number; t:number; seconds:number; beat:number; light:number; push:number};
const {sin,cos,PI} = Math;
const repeat = <T,>(n:number, make:(i:number)=>T) => Array.from({length:n},(_,i)=>make(i));
const frac = (x:number)=>x-Math.floor(x);
const hash = (i:number)=>frac(sin(i*372.379+741.37)*8472.13);
const mix = (a:number,b:number,p:number)=>a+(b-a)*p;
const ease = (a:number,b:number,x:number)=>{
  const p=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return p*p*(3-2*p);
};
const trans = (x:number,y:number)=>'translate('+x.toFixed(2)+' '+y.toFixed(2)+')';
const fill = (id:string)=>'url(#'+id+')';
const ivory='#ffedbe', teal='#9bdae1', dark='#0b1b29', coal='#080f1c';

function Palette(){
  const gradients = {
    dusk:['#071834','#1a5069','#5c9baf','#e1b07c'],
    skyblue:['#31617c','#58899a','#bbdfdb'],
    rail:['#132739','#1a3c4c','#2f5a6c','#9e785d','#e4ad65'],
    varnish:['#5b4942','#bf7952','#75413c','#382b32','#182433'],
    glass:['#b66642','#ffc473','#ffe4a1','#dd7a43'],
    pavement:['#315367','#4c8192','#315368','#162637','#0b1626'],
    lightpool:['#ffda80','#e98948','#74474a','#202939'],
    beam:['#fcdda5','#f7ab58','#ee944f'],
    crimson:['#fb813e','#dc382a','#b61423','#75122c'],
    cherry:['#ffa34f','#ed482a','#cd1e24','#90112c'],
    wine:['#981835','#60152b','#390f22'],
    wool:['#9e2830','#741f31','#591c31','#2f1728'],
    coat:['#304351','#1b2c3e','#102032','#0a1524'],
    skin:['#f9bd77','#e99862','#a25249'],
    face:['#ffdf9e','#f4a86c','#b9664d'],
    hair:['#374052','#1a1d2b','#0c1220','#17111d'],
    shade:['#17415b','#173049','#131828'],
    paper:['#ffebba','#f9ca88','#d08451'],
    case:['#774133','#522c29','#291a22'],
    metal:['#385667','#203949','#0e2032','#10192a']
  };
  return <defs>
    {Object.entries(gradients).map(([id,colors])=><linearGradient id={id} key={id} x1="0%" y1="0%" x2={['coat','wool','hair','skin','case','metal'].includes(id)?'95%':'0%'} y2={id==='metal'?'0%':'100%'}>
      {colors.map((color,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={color} stopOpacity={id==='beam'?1-i*.5:1}/>)}
    </linearGradient>)}
    {Object.entries({lamp:'#ffc36d',bloom:'#f67d38',mist:'#adf1f9',flare:'#fff1a9',pool:'#ffcd77',shadow:'#060f1f'}).map(([id,color])=>
      <radialGradient id={id} key={id}>
        <stop stopColor={color}/><stop offset=".37" stopColor={color} stopOpacity={id==='shadow'?.8:.48}/>
        <stop offset="1" stopColor={color} stopOpacity="0"/>
      </radialGradient>)}
    <radialGradient id="corners" r="70%">
      <stop offset=".48" stopColor="#071024" stopOpacity="0"/>
      <stop offset=".84" stopColor="#030b20" stopOpacity=".27"/>
      <stop offset="1" stopColor="#020816" stopOpacity=".68"/>
    </radialGradient>
    <pattern id="bricks" width="124" height="21" patternUnits="userSpaceOnUse">
      <path d="M0 1H124M0 11H124M29 1V11M93 1V11M0 11V21M61 11V21" fill="none" stroke={ivory} opacity=".23" strokeWidth=".8"/>
    </pattern>
    <pattern id="dots" width="51" height="45" patternUnits="userSpaceOnUse">
      <path d={repeat(100,i=>'M'+(hash(i)*51).toFixed(1)+' '+(45*hash(2*i+5)).toFixed(1)+'l.8 .1').join('')} stroke="#f4dbab" strokeWidth=".6" opacity=".4"/>
      <path d={repeat(100,i=>'M'+(hash(i+121)*51).toFixed(1)+' '+(45*hash(2*i+237)).toFixed(1)+'l.7 .1').join('')} stroke={coal} strokeWidth=".8" opacity=".55"/>
    </pattern>
  </defs>;
}

function Rain({s,depth=1,x=-80,y=-40,w=1450,h=550,count=130}:{s:number;depth?:number;x?:number;y?:number;w?:number;h?:number;count?:number}){
  const wind = 9*sin(s*1.07)+3*cos(s*.5);
  return <g fill="none" strokeLinecap="round">
    {[0,1,2].map(k=><path key={k} stroke={k===0?ivory:'#dbf4f7'} strokeOpacity={.21+k*.065} strokeWidth={depth*(.45+k*.14)}
      d={repeat(Math.round(count/3),n=>{
        const i=n+1000*k+depth*467;
        const offset=(hash(i+7)*h+s*depth*(410+hash(i-2)*212));
        const yy=offset%h;
        const xx=x+frac(hash(i)+(Math.floor(offset/h)*.382))*w;
        const l=(hash(i*3+47)*20+12)*depth;
        return 'M'+(xx-.205*yy+wind).toFixed(1)+' '+(y+yy).toFixed(1)+'l'+(-l*.215).toFixed(1)+' '+l.toFixed(1);
      }).join('')}/>)}
  </g>;
}

function Sky({s}:{s:number}){
  return <>
    <rect width="1280" height="460" fill={fill('dusk')}/>
    <ellipse cx="645" cy="262" rx="630" ry="314" fill={fill('mist')} opacity=".48"/>
    <g fill="#15334a" opacity=".43">
      {repeat(22,i=>{
        const x=52*i+300, y=180+Math.floor(hash(i)*58);
        return <g key={i} transform={trans(x,y)}>
          <path d="M0 112V0H14V-10H20V-26H21V-10H36V0H58V112Z"/>
          <path d="M4 8h5m6 0h4m12 0h7M16 21h4m4 0h5m9 0h6" stroke={hash(i+12)>.5?ivory:teal} strokeWidth="4" opacity=".7"/>
        </g>;
      })}
    </g>
    <g stroke="#162f43" fill="none">
      <path d="M228 -43Q780 150 1164 91L1380 16M520 70Q915 179 1161 93L1300 46M520 46Q841 142 1162 84L1300 29" strokeWidth="2.3"/>
      <path d="M1164 66V306M1151 70V300M1090 95H1240M1140 84H1174M1150 145L1164 124L1150 104M1150 187L1164 166L1150 145M1150 229L1164 208L1150 187" strokeWidth="4"/>
      <path d="M1137 320Q1066 165 942 174M944 174v20" strokeWidth="3"/>
      <path d="M1108 89V55M1202 89V55M1114 60h-12m12 5h-12m106 0h-12m12-5h-12" strokeWidth="4"/>
    </g>
    <path d="M923 204l12-10v-4h16v4l15 10" fill="#132942"/>
    <ellipse cx="944" cy="205" rx="17" ry="4" fill={ivory}/>
    <circle cx="944" cy="206" r="108" fill={fill('lamp')} opacity=".7"/>
    <circle cx="944" cy="206" r="32" fill={fill('flare')}/>
    <Rain depth={.51} count={212} s={s} h={350}/>
  </>;
}

function Train({s}:{s:number}){
  // A local train coasts to a stop. Reflections share its deceleration.
  const offset= -148*(1-Math.exp(-s/4));
  return <>
    <rect y="275" width="1280" height="199" fill={fill('rail')}/>
    <path d="M0 275H1280M0 286H1280M0 291H1280" stroke="#122938" strokeWidth="3"/>
    <path d="M0 274H1280M0 288H1280M0 406H1280" stroke="#acd4d7" opacity=".6"/>
    <rect y="406" width="1280" height="52" fill={fill('varnish')}/>
    <path d="M0 410H1280M0 415H1280M0 443H1280" stroke="#ffbc64" opacity=".8" strokeWidth="2"/>
    <rect y="453" width="1280" height="22" fill="#132234"/>
    <g transform={trans(offset-16,0)}>
      {repeat(14,i=>{
        const door=i%6===2;
        return <g transform={trans(i*114,0)} key={i}>
          {door&&<path d="M5 451V298H103V451M54 298V451" fill={fill('metal')} stroke="#8299a1" strokeWidth="2"/>}
          <rect x="12" y="304" rx="9" width="85" height="88" fill={dark} stroke="#65828b" strokeWidth="3"/>
          <rect x="17" y="308" rx="6" width="75" height="78" fill={fill('glass')} opacity={.71+hash(i)*.27}/>
          <path d="M19 312H89V321H19Z" fill="#904336" opacity=".47"/>
          <path d="M23 327H85" stroke={ivory} strokeWidth="4"/>
          <path d="M17 341H93M22 340V386M88 340V386" stroke="#563534" strokeWidth="3"/>
          <path d="M17 386V368Q18 359 33 358H38Q48 359 48 386M65 386V356Q68 347 82 354L92 358V386" fill="#6f3d37" opacity=".72"/>
          {i%3===0&&<path d="M27 385Q32 361 52 364Q43 356 47 346Q56 336 64 346Q68 357 60 363Q75 366 82 385Z" fill="#3f3133" opacity=".84"/>}
          <path d="M25 382L58 310H68L39 382M51 382L82 310H89L58 382" fill={ivory} opacity=".21"/>
          {door&&<path d="M55 304V398" stroke="#16273a" strokeWidth="8"/>}
          <ellipse cx="55" cy="349" rx="88" ry="84" fill={fill('lamp')} opacity=".47"/>
        </g>;
      })}
    </g>
    <rect y="271" width="1280" height="200" fill="#204462" opacity=".22"/>
    <ellipse cx="634" cy="322" rx="347" ry="151" fill={fill('mist')} opacity=".29"/>
    <path d="M0 455H1280M0 465H1280" stroke="#b3a999" strokeWidth="2" opacity=".59"/>
    <Rain s={s} count={115} depth={.74} y={-27} h={500}/>
  </>;
}

function Pavement({s}:{s:number}){
  return <>
    <rect y="473" width="1280" height="247" fill={fill('pavement')}/>
    <g opacity=".62" transform={trans(-148*(1-Math.exp(-s/4))-16,0)}>
      {repeat(14,i=><path key={i} d={'M'+(114*i+15)+' 473h74l'+((i-7)*8)+' 247h-90Z'} fill={fill('lightpool')} opacity={.49+hash(i)*.32}/>)}
    </g>
    <ellipse cx="455" cy="512" rx="246" ry="198" fill={fill('pool')} opacity=".62"/>
    <path d="M0 473H1280V480H0M0 484H1280V491H0" fill="#273746"/>
    <path d="M0 473H1280M0 481H1280M0 503H1280" stroke="#c7ebde" strokeWidth="2"/>
    <path d="M0 495H1280" stroke="#f5b456" strokeWidth="8"/>
    <path d="M0 495H1280" stroke="#7e5e45" strokeWidth="4" strokeDasharray="2 6"/>
    <path d="M0 521H1280M0 549H1280M0 591H1280M0 656H1280" stroke="#a3b9b1" strokeWidth="2"/>
    <path d={'M0 520H1280M0 548H1280M0 590H1280M0 655H1280'+repeat(17,i=>'M'+(640+(i-8)*88)+' 473L'+(640+(i-8)*297)+' 732').join('')} stroke="#0b2135" fill="none" strokeWidth="2" opacity=".7"/>
    {['#091b30','#86c3d1','#ffcf8f'].map((color,k)=><path key={color} fill="none" stroke={color} strokeWidth={k===0?1.9:1} strokeOpacity=".51" d={repeat(135,n=>{
      const i=n+220*k;
      return 'M'+(hash(i)*1280-16).toFixed(1)+' '+(474+hash(i*2+7)*246+sin(i+s*3)*.9).toFixed(1)+'h'+(3+hash(i*3+1)*69).toFixed(1);
    }).join('')}/>)}
    {repeat(42,i=>{
      const q=frac(hash(i)+s*(.8+hash(i+400)));
      const x=524+hash(i+1100)*807, y=506+hash(i*3+77)*218;
      return <g key={i} transform={trans(x,y)} opacity={(1-q)*.7}>
        <ellipse rx={1+q*27} ry={.4+q*4} fill="none" stroke={i%2?ivory:teal} strokeWidth=".8"/>
        {q<.22&&<path d="M-5 -4L0 0L3 -6" stroke={ivory} fill="none" strokeWidth=".9"/>}
      </g>;
    })}
  </>;
}

function Station({s,light}:{s:number;light:number}){
  return <>
    <path d="M0 0H578L508 212H0Z" fill={fill('shade')}/>
    <path d="M0 85H547M0 118H541M0 149H526M0 172H517M0 194H508M454 48L495 220M285 48L435 220M50 48L356 220M-65 95L257 220" fill="none" stroke="#517681" strokeWidth="3"/>
    <path d="M0 216H503L579 42M437 210V474M440 331Q426 229 342 214" fill="none" stroke={dark} strokeWidth="15"/>
    <path d="M0 227H504L582 55M448 212V475" fill="none" stroke="#79a3ad" strokeWidth="3"/>
    <path d="M0 268L40 220V54H282Q170 87 120 220L108 283V530H0" fill={fill('metal')}/>
    <path d="M107 513V130Q110 66 266 65M100 225Q159 77 287 67" fill="none" stroke={dark} strokeWidth="14"/>
    <path d="M102 221Q157 83 287 76M109 528V211" fill="none" stroke="#d7ab70" strokeWidth="3"/>
    <circle cx="143" cy="103" r="24" fill="none" stroke={dark} strokeWidth="9"/>
    <path d="M0 164H123V189H0M0 454H124V543H0" fill={dark}/>
    <path d="M0 454H124V548H0" fill={fill('bricks')}/>
    <path d="M0 0H594V64H0M0 78H594V71H0" fill={fill('metal')}/>
    <path d="M0 16H596M0 58H596M588 21V70" stroke="#2d4b5f" strokeWidth="5"/>
    <path d="M0 73H594M0 81H577M104 166H122M108 457H121" stroke={ivory} strokeWidth="2" opacity=".78"/>
    <path d="M0 0H594V11H0M0 50H601V62H0" fill={coal}/>
    <path d="M20 500V379H262L265 500M16 408H270M6 438H288M3 445H286M9 471H272" fill="none" stroke={dark} strokeWidth="12"/>
    <path d="M4 386H269M4 399H269M4 413H269M4 423H269M0 449H300" fill="none" stroke="#5d3934" strokeWidth="10"/>
    <path d="M4 381H269M4 394H269M4 408H269M4 417H269M0 444H300" fill="none" stroke="#e39356" strokeWidth="2"/>
    <g transform="translate(240 167)">
      <path d="M-12 -91V-43H12V-91" fill="none" stroke={dark} strokeWidth="7"/>
      <circle r="61" fill={dark} stroke="#3d6070" strokeWidth="4"/>
      <circle r="50" fill={fill('glass')} stroke="#764533" strokeWidth="3"/>
      <circle r="41" fill="#ffdda0"/>
      <path d={repeat(60,i=>'M'+(45*sin(i*PI/30)).toFixed(1)+' '+(45*cos(i*PI/30)).toFixed(1)+'L'+((i%5?42:37)*sin(i*PI/30)).toFixed(1)+' '+((i%5?42:37)*cos(i*PI/30)).toFixed(1)).join('')} stroke={dark} strokeWidth="1.8"/>
      <path d="M-27 -21L0 0L22 -9" fill="none" stroke={dark} strokeWidth="4"/>
      <path d="M0 6V-35" transform={'rotate('+(s+26)*6+')'} stroke="#9b202a" strokeWidth="1.5"/>
      <circle r="4" fill={dark}/>
    </g>
    <path d="M374 75V137M388 74V138" stroke={dark} strokeWidth="5"/>
    <path d="M328 165L365 140V129H398V140L435 165Z" fill={fill('metal')}/>
    <path d="M325 165H438" stroke="#a85d39" strokeWidth="7"/>
    <ellipse cx="382" cy="168" rx="49" ry="5" fill="#ffedb1"/>
    <path d="M338 167L99 512H650L425 167Z" fill={fill('beam')} opacity={.44*light}/>
    <circle cx="382" cy="171" r="183" fill={fill('lamp')} opacity={.72*light}/>
    <ellipse cx="382" cy="172" rx="92" ry="44" fill={fill('flare')}/>
    <path d="M347 168H419" stroke="#fffadd" strokeWidth="6" strokeLinecap="round"/>
    <path d="M591 54V86M584 53V79M596 53V69" stroke="#708997" strokeWidth="4"/>
    <path stroke="#a2d4da" strokeWidth="1.2" opacity=".69" d={repeat(24,i=>{
      const y=frac(hash(i)+s*1.67)*452;
      return 'M'+(582+15*hash(i+30)-y*.055).toFixed(1)+' '+(72+y).toFixed(1)+'l-1.8 '+(8+hash(i+44)*22).toFixed(1);
    }).join('')}/>
    <ellipse cx="554" cy="534" rx="38" ry="5" fill={ivory} opacity=".34"/>
    <path d={repeat(17,i=>'M'+(534+hash(i+68)*39).toFixed(1)+' '+(532-hash(i+45)*12*frac(hash(i)+s*6)).toFixed(1)+'l1.5 2.1').join('')} stroke={ivory} strokeWidth="1.2"/>
    <g transform="translate(1234 516)">
      <path d="M-25 0V-30H-18V-322L-32 -351V-366H-18V-405H18V-366H32V-351L18 -322V-30H25V0Z" fill={fill('metal')}/>
      <path d="M-16 -36V-321L-30 -352V-366H-18" fill="none" stroke="#dfa56e" strokeWidth="3"/>
      <path d="M-39 -392L-58 -479H58L39 -392Z" fill={fill('glass')} stroke={dark} strokeWidth="8"/>
      <path d="M-68 -476L-16 -516H16L68 -476M-24 -387H24" stroke={dark} strokeWidth="12" fill={dark}/>
      <path d="M0 -482V-392" stroke={dark} strokeWidth="5"/>
      <circle cy="-437" r="179" fill={fill('lamp')} opacity=".75"/>
    </g>
  </>;
}

function Umbrella({s}:{s:number}){
  return <>
    <path d="M0 -206V35Q0 52 -10 52Q-23 52 -21 36" stroke="#422329" strokeWidth="5" fill="none" strokeLinecap="round"/>
    <path d="M-1 -190V26" stroke="#efaf64" strokeWidth="1.5"/>
    <path d="M0 -11V35Q0 52 -10 52Q-23 52 -21 36" stroke="#a75230" strokeWidth="5" fill="none" strokeLinecap="round"/>
    <path d="M-2 -11V35Q-2 53 -16 49M-23 36V43" stroke="#ffcb71" strokeWidth="1.4" fill="none"/>
    <path d="M-162 -138Q-151 -145 -122 -143Q-96 -152 -61 -148Q-40 -153 0 -148Q31 -154 62 -148Q108 -150 123 -142Q143 -144 162 -135L18 -201H-34Z" fill={fill('wine')}/>
    <path d="M-157 -140L0 -177L153 -139M-89 -158L0 -127L82 -155M0 -143L-48 -164M0 -143L44 -167" stroke="#67302d" strokeWidth="2" fill="none"/>
    <path d="M-3 -141H3M-3 -153H3M-3 -146H3" stroke="#fbaf58" strokeWidth="3"/>
    <path d="M-162 -138Q-120 -202 0 -202Q113 -201 162 -135Q138 -148 120 -134Q86 -145 54 -132Q2 -145 -54 -132Q-92 -145 -121 -133Q-142 -146 -162 -138Z" fill={fill('crimson')}/>
    <path d="M0 -202Q30 -199 54 -132Q2 -145 -54 -132Q-40 -190 0 -202M0 -202Q91 -196 120 -134Q138 -148 162 -135Q113 -201 0 -202" fill={fill('cherry')}/>
    <path d="M-162 -138Q-120 -202 0 -202Q-103 -197 -121 -133Q-142 -146 -162 -138Z" fill="#97192b"/>
    <path d="M-163 -136Q-142 -146 -121 -133Q-92 -145 -54 -132Q2 -145 54 -132Q86 -145 120 -134Q138 -148 162 -135" fill="none" stroke="#641c2d" strokeWidth="2.2"/>
    <path d="M-162 -138Q-120 -202 0 -202Q113 -201 162 -135M-121 -133Q-105 -187 -18 -201M-54 -132Q-40 -190 0 -202M0 -202Q30 -199 54 -132M0 -202Q91 -196 120 -134" fill="none" stroke="#ffb35c" strokeWidth="1.25"/>
    <path d="M-139 -158Q-98 -194 -34 -196Q-93 -185 -139 -158M-84 -178Q-60 -198 -12 -199Q-53 -191 -84 -178M2 -200Q45 -198 72 -178L52 -184Q36 -195 2 -200" fill="#ffe5a7" opacity=".61"/>
    <path d="M0 -202V-213M-162 -138L-164 -134M-121 -134L-123 -130M-54 -133L-55 -129M54 -132V-128M120 -134L122 -130M162 -135L164 -131" stroke="#49212a" strokeWidth="2.4" strokeLinecap="round"/>
    <path d={repeat(25,i=>{
      const x=hash(i)*296-148;
      return 'M'+x.toFixed(1)+' '+(-204+60*(x/150)**2-6*frac(i+s*3.8+hash(i))).toFixed(1)+'l1.1 1.3';
    }).join('')} stroke={ivory} opacity=".88" strokeWidth="1.4"/>
    {[-163,-121,-54,54,120,162].map((x,i)=><ellipse key={i} cx={x} cy={-130-(Math.abs(x)>150?4:0)} rx="1.2" ry={.6+2.8*frac(s*1.7+i*.45)} fill="#d1eff4"/>)}
  </>;
}

// Profile portraits share a line of sight. The rear hair follows, a beat after the face.
function Portrait({s,woman=false,pitch,look,turn=0}:{s:number;woman?:boolean;pitch:number;look:number;turn?:number}){
  const blink=1-ease(.014,.084, Math.abs(frac(s/(woman?4.37:3.91)+(woman?.29:.017))-.5)*4);
  const flutter=sin(s*2.8)*1.7+sin(s*4);
  const k=1+.22*turn;
  return <g transform={'rotate('+pitch+')'}>
    {woman&&<path d={'M-19 -17Q-30 -7 -27 20Q-29 37 '+(-38+flutter)+' 38Q-31 41 -25 36Q-24 45 -31 50Q-9 52 3 32L1 -20Z'} fill={fill('hair')}/>}
    <path d="M-10 4Q-7 22 -15 29L10 39L10 14Z" fill="#a55242"/>
    <path d="M-4 11L11 16L10 31L3 26" fill="#67303b"/>
    <g transform={'translate('+(-turn*7)+' 0)'}>
      <path d={woman?'M-17 -14Q-4 -32 17 -18Q21 -10 19 -4L23 3Q24 5 20 5L20 9L19 11L18 17Q17 22 11 21Q-1 18 -8 8L-14 5Z':'M-17 -14L5 -25L20 -17L20 -8L19 -4L24 4L20 6L20 10L19 12L18 18Q17 22 13 22L3 19L-8 10L-14 5Z'} fill={fill('face')}/>
      <path d="M-15 -13L16 -20L19 -10L14 -14L5 -10L1 -2L-2 7Q2 16 11 21L1 18L-10 8Z" fill="#b55a47" opacity=".57"/>
      <path d="M10 3L18 2L15 7L6 7Z" fill="#da6a50" opacity=".56"/>
      <path d="M19 -5L23.3 3L20 4M17 16L16 19L12 20" stroke="#ffefb9" strokeWidth="1" fill="none"/>
      <path d="M13 9Q16 8.7 20 8L18 10.4L15 10.2" fill={woman?'#982739':'#7b3738'}/>
      <path d="M18.8 5L16.4 4.4L18.5 4M14 12L18.5 11.3L17 12.8" fill="#9d5044"/>
      <path d={woman?'M6 -5Q10 -9 17 -6Q10 -7 6 -5':'M5 -7L10 -8.4L18 -6L17 -4L11 -6.4Z'} fill="#542433"/>
      <g transform={'translate('+(-turn*4)+' -1)'}>
        <g transform={'scale(1 '+(1-blink*.92)+')'}>
          <path d="M8 0Q12 -3.5 16 0L15 1.9L10 1.3Z" fill="#fff2c5"/>
          <ellipse cx={13.7+look} cy=".1" rx="1.48" ry="2" fill="#281c2b"/>
          <circle cx={14.2+look} cy="-.56" r=".42" fill="#faf0d5"/>
        </g>
        <path d={'M'+(woman?'6 -2L':'')+'8 '+blink+'Q12 '+(-4+blink*7)+' 16.4 '+blink+'Q12 '+(-1.8+blink*5)+' 8 '+(1+blink)} fill="#331925"/>
      </g>
      {turn>0&&<g opacity={turn} transform="translate(15 -1)">
        <path d="M-1 0Q2 -3 4 0L3 1H0" fill={ivory}/><circle r="1.4" cx="1" fill={coal}/>
        <path d="M-1 -4Q2 -6 4 -5" stroke="#542433" fill="none"/>
      </g>}
    </g>
    {woman?<g transform={'scale('+k+' 1)'}>
      <path d="M-24 21Q-36 -6 -18 -22Q-5 -34 10 -25Q19 -24 22 -15L20 -10Q14 -12 9 -20Q10 -12 15 -9Q7 -10 3 -17Q6 -8 2 5Q1 15 8 21Q2 21 0 18Q1 28 -7 33L-20 29Z" fill={fill('hair')}/>
      <path d="M-27 -1Q-21 -28 1 -27Q-10 -28 -19 -22Q-29 -16 -27 -1M-23 10Q-27 -14 -12 -18L-17 -12Q-9 -17 -7 -14Q-16 -12 -23 10" fill="#726162"/>
      <path d="M-25 5Q-27 -22 -6 -26Q15 -28 21 -15M-17 -6Q-18 4 -21 11M4 -17Q3 -1 13 4" fill="none" stroke="#f4ab6a" strokeWidth=".8"/>
      <path d="M-17 -3L-7 -7M-16 0L-9 -3" stroke="#ffcb70" strokeWidth="1.5" strokeLinecap="round"/>
      <path d={'M-25 9Q-25 31 '+(-34+flutter)+' 33M-22 22Q-19 39 '+(-26+flutter*1.4)+' 42'} stroke="#2c2130" strokeWidth="1.2" fill="none"/>
      <circle r="1.6" cy="10" cx="-3" fill={ivory}/>
    </g>:<>
      <path d="M-17 19Q-18 12 -22 10L-21 6L-25 7L-23 1L-27 -5L-23 -5L-25 -14L-18 -13Q-17 -24 -10 -24L-12 -28Q-6 -26 -1 -28Q8 -33 19 -24L25 -24L22 -20L25 -20Q23 -10 15 -11L18 -15Q12 -10 5 -10L1 2L-3 2L-6 7L-11 14Z" fill={fill('hair')}/>
      <path d="M-22 -12L-14 -14Q-10 -23 3 -22L-1 -19L11 -19Q-12 -15 -18 -6L-15 -10Z" fill="#515260"/>
      <path d="M-21 -14L-16 -16L-12 -21L-9 -22L-6 -27L-3 -26L3 -28Q10 -29 19 -24M15 -24L20 -21M-22 5L-25 -5" fill="none" stroke="#e4a460"/>
      <path d="M-1 0Q-9 -7 -9 2Q-8 10 -3 9L0 8" fill="#cb7552"/>
      <path d="M-6 1Q-2 0 -3 6M3 15L9 18L17 18" stroke="#813f3a" fill="none" strokeWidth=".85"/>
    </>}
  </g>;
}

// Wrist at the origin. Each fingertip uncurls independently below the ticket.
function TicketHand({relax}:{relax:number}){
  return <g>
    <path d="M-32 -41Q-2 -48 18 -69L58 -91Q79 -102 103 -100L123 -82L144 -57L134 -18L120 43Q100 62 61 62Q19 56 5 50L-38 52Z" fill={fill('skin')}/>
    <path d="M11 24Q46 49 88 13L119 33Q114 58 79 62L10 49Z" fill="#a65243"/>
    <g transform={'translate(76 -41) rotate('+(-13+relax*13)+')'}>
      <path d="M0 -88H224V-36Q212 -31 224 -25V38H0Z" fill={fill('paper')} stroke="#be7241" strokeWidth="2"/>
      <path d="M8 -80H216V-42M216 -19V30H8V-80M173 -80V30" fill="none" stroke="#975d46" strokeWidth="1.9"/>
      <path d="M179 -78V29" strokeDasharray="4 5" stroke="#975d46" strokeWidth="1.4"/>
      <path d="M15 -70H166V-58H15M15 13H166V21H15" fill="#633f35"/>
      <path d="M189 -65V16M196 -65V16M204 -65V16" stroke="#b27343" strokeWidth="3"/>
      <path d="M48 -22H66M121 -22H147M51 -18H65M122 -18H143M76 -12L70 -6M109 -12L114 -6" stroke="#705047" strokeWidth="3"/>
      <path d="M75 -16V-41Q75 -49 86 -49H101Q111 -49 111 -41V-16Q111 -11 105 -11H81Q75 -11 75 -16M80 -42V-29H106V-42ZM81 -22V-18H85V-22ZM101 -22V-18H105V-22Z" fillRule="evenodd" fill="#69504a"/>
      <circle cx="155" cy="-18" r="8" fill="#2e2630"/>
      <circle cx="149" cy="-51" r="24" stroke="#be4338" fill="none" strokeWidth="3" opacity=".72"/>
      <circle cx="149" cy="-51" r="19" stroke="#be4338" fill="none" strokeWidth="1" opacity=".72"/>
      <path d="M122 -37L171 -63M125 -31L175 -57" stroke="#be4338" strokeWidth="2"/>
      <path d="M73 37L54 -32L58 24L37 -6L65 37" opacity=".55" fill="#c46e46"/>
      <path d="M73 37L63 1L80 37M58 24L54 -32L64 22" fill="#fff4c6" opacity=".8"/>
    </g>
    {[2,1,0].map(i=><g key={i} transform={trans(86-i*9,16+i*17)+' rotate('+(-31+i*8+relax*(23+i*5))+') scale('+(1-i*.103)+')'}>
      <path d={'M-16 0Q3 12 32 -5L'+(52+relax*13)+' -9Q70 -8 68 -22Q66 -31 53 -30L27 -28Q0 -26 -16 -17Q-21 -12 -16 0'} fill={fill('skin')}/>
      <path d="M46 -26Q69 -34 68 -19Q61 -24 46 -20Z" fill="#ffc187"/>
      <path d="M-4 4Q21 8 31 -4L55 -8Q67 -9 68 -19M27 -17Q24 -15 26 -10" fill="none" stroke="#913e34" strokeWidth="2.2"/>
    </g>)}
    <g transform={'translate(13 -42) rotate('+(relax*9)+')'}>
      <path d="M-25 8Q0 -17 32 -21L63 -29L111 -47Q135 -54 135 -38Q136 -19 101 -11L85 -4Q75 14 65 24Q45 41 11 37L-26 27" fill={fill('face')}/>
      <path d="M-19 3Q11 -19 34 -19L63 -27L109 -44L82 -27L24 -9" fill="#ffedba"/>
      <path d="M100 -37Q119 -49 128 -44Q138 -28 107 -25Q100 -28 100 -37" fill="#f3b38a" stroke="#c5795c" strokeWidth="1.2"/>
      <path d="M110 -41Q120 -47 128 -44M103 -31L109 -28" stroke="#ffe2ad" strokeWidth="2" fill="none"/>
      <path d="M135 -37Q131 -19 102 -12L85 -4Q75 14 65 24Q51 37 38 36M78 -23Q82 -13 86 -13M73 -22L77 -16" stroke="#a05140" strokeWidth="2.5" fill="none"/>
      <path d="M9 -4L23 -10L17 4M40 16L54 12L49 17" fill="#e8865f"/>
    </g>
    <path d="M-48 -41L-10 -48L-3 53L-44 58" fill="#bfbdac"/>
    <path d="M-50 -48L-20 -59L-16 65L-67 71" fill={fill('coat')}/>
  </g>;
}

// Heel positions are world positions. A foot only travels during its swing.
// Bend the exposed shin, swing the toe, then roll the weight onto that heel.
function Gait({a,b,span=1,facing=1,female=false}:{a:number;b:number;span?:number;facing?:number;female?:boolean}){
  return <>{[a,b].map((q,i)=>{
    const rise=sin(PI*q);
    const x=span*(2*q-a-b)+(i?-1:1)*9;
    const y=-rise*13-i*3;
    const knee=x*.45+rise*11*facing;
    return <g key={i}>
      <path d={`M-21 -131L${knee-13} -75L${x-10} ${y-11}h20L${knee+12} -78L16 -131Z`} fill={female?'#432538':i?coal:'#17283a'}/>
      <path d={`M${knee-12} -74L${x-9} ${y-12}M${x+8} ${y-14}L${knee+10} -65`} fill="none" stroke={i?'#27384a':'#7a6157'} strokeWidth="1.6"/>
      <g transform={trans(x,y)+' rotate('+(rise*15*facing)+') scale('+facing+' 1)'}>
        <path d={female?'M-10 -43L8 -44L8 -15Q11 -9 22 -7Q26 -5 24 0H6L-4 -5L-5 0H-12L-10 -14Z':'M-10 -15L9 -17L17 -9Q32 -9 30 0H3L-3 -2V0H-12Z'} fill="#100f1c"/>
        <path d="M9 -13L15 -8L22 -6M-11 -6V-2" fill="none" stroke="#af7051" strokeWidth="1.4"/>
      </g>
    </g>;
  })}</>;
}

function Case({swing}:{swing:number}){
  return <g transform={'translate(-36 -121) rotate('+swing+')'}>
    <path d="M-11 12V2Q-10 -4 -4 -4H6Q11 -4 11 2V12" stroke="#38222b" strokeWidth="5" fill="none"/>
    <rect x="-41" width="82" y="9" height="58" rx="5" stroke="#160f21" strokeWidth="3" fill={fill('case')}/>
    <path d="M-38 10H37M-39 16H39M-29 11V64M28 11V64" stroke="#be7a46" strokeWidth="1.6" fill="none"/>
    <path d="M-22 12V66M22 12V66" stroke="#241723" strokeWidth="6"/>
    <path d="M-25 22H-19M19 22H25M-39 62H-34M34 62H40M-6 14H6" stroke="#e0994b" strokeWidth="5"/>
    <path d="M-8 -10L7 -11L10 -3L6 3L4 1L1 3L-3 1L-6 3L-10 -2Z" fill={fill('skin')}/>
  </g>;
}
function Man({s,a,b,span,lean,pitch,relax,lower}:{s:number;a:number;b:number;span:number;lean:number;pitch:number;relax:number;lower:number}){
  const motion=sin(PI*a)-sin(PI*b), bob=motion**2*4+.78*sin(2.23*s);
  const wrist=33-13*lower, top=-167+39*lower;
  return <>
    <Gait a={a} b={b} span={span}/>
    <g transform={trans(lean,-bob)}>
      <path d="M-30 -230Q-46 -182 -47 -131L-30 -125L-3 -222" fill={fill('coat')}/>
      <Case swing={-motion*12-1.8*sin(s*2)}/>
      <g transform="translate(4 -282)"><Portrait s={s} pitch={pitch} look={lower*.7}/></g>
      <path d="M-12 -260L14 -253L21 -235L13 -188L2 -185L-19 -241" fill="#c1b8a2"/>
      <path d="M5 -241L14 -245L12 -237L20 -191L8 -179L6 -229" fill="#97352e"/>
      <path d="M-18 -266L-10 -250L-31 -241Q-40 -225 -34 -201L-29 -166L-44 -85Q-13 -77 33 -86L24 -166L26 -223L16 -245L14 -227L-5 -252Z" fill={fill('coat')}/>
      <path d="M-17 -264L-12 -243L-30 -226L-40 -216L-35 -236L-12 -251Z" fill="#4d5c65"/>
      <path d="M-39 -222Q-40 -237 -29 -242L-15 -251L-17 -261M-42 -87L-36 -131M19 -241L26 -226L26 -211" fill="none" stroke="#ffcd87" strokeWidth="2"/>
      <path d="M-6 -251L5 -236L19 -206L10 -188L-13 -228L-3 -230L-13 -238L-14 -248" fill="#384958"/>
      <path d="M17 -242L27 -230L20 -226L26 -222L19 -205" fill="#51606a"/>
      <path d="M11 -196L15 -88M-34 -106L-29 -143M-28 -146L-14 -129M-29 -161H21" fill="none" stroke="#35485b" strokeWidth="2"/>
      <path d="M-29 -165H22" stroke="#0a1524" strokeWidth="6"/>
      <path d="M-1 -169H11V-161H-1Z" stroke="#ae8057" strokeWidth="1.5" fill="none"/>
      <path d="M7 -183V-185M19 -183V-185M8 -140V-142M21 -140V-142M8 -113V-115M21 -113V-115" stroke="#90775d" strokeWidth="3"/>
      <g transform={trans(wrist,top)+' rotate('+(-24+17*relax+lower*33)+') scale(.138)'}><TicketHand relax={relax}/></g>
      <path d={`M-31 -233Q-44 -224 -40 -198L-33 -166Q-31 -148 -20 -146L${wrist-2} ${top+12}L${wrist-7} ${top-13}L-9 -174L-10 -216Q-11 -232 -31 -233Z`} fill={fill('coat')}/>
      <path d={`M-38 -222L-36 -196L-32 -176L-23 -161L${wrist-13} ${top-8}L-20 -170L-18 -187L-24 -180L-24 -204L-32 -194Z`} fill="#344858"/>
      <path d={`M-38 -213L-33 -184L-28 -173M-20 -171L${wrist-10} ${top-13}`} fill="none" stroke="#b1835d" strokeWidth="1.7"/>
      <path d={`M${wrist-14} ${top-11}l5 22`} stroke="#4b5361" strokeWidth="2"/>
      <circle cx={wrist-17} cy={top-6} r="2" fill="#c39862"/>
    </g>
  </>;
}

function Woman({s,a,b,span,pitch,offer,center,turn}:{s:number;a:number;b:number;span:number;pitch:number;offer:number;center:number;turn:number}){
  const sway=sin(a*PI)-sin(b*PI);
  const bob=4*sway*sway+sin(s*2.1);
  const grip=-38-32*offer+16*center, gy=-183-30*offer+19*center;
  const bend=10-20*offer+8*center+sin(2*s)*.9+sway*2;
  const elbow=-4-34*offer, elbowY=-146-31*offer;
  const wind=sin(3*s)*3+sin(1.4*s)*4;
  return <>
    {/* She steps backwards to draw him into the shelter of the umbrella. */}
    <Gait a={a} b={b} span={span} facing={-1} female/>
    <g transform={trans(0,-bob)}>
      <g transform={trans(grip,gy)+' rotate('+bend+')'}><Umbrella s={s}/></g>
      <path d="M-21 -217L-32 -165L-32 -113L-18 -109L-1 -192Z" fill="#55132d"/>
      <path d="M-30 -111L-22 -109L-23 -99L-29 -97L-32 -104Z" fill={fill('skin')}/>
      <path d={`M-7 -234Q24 -228 36 -217Q62 ${-208+wind} 79 ${-209+wind}L72 ${-204+wind}L75 ${-198+wind}Q51 ${-193+wind} 19 -210Z`} fill="#b36044"/>
      <path d={`M2 -228Q46 ${-212+wind} 60 ${-220+wind}L88 ${-218+wind}L78 ${-213+wind}L83 ${-210+wind}Q38 ${-203+wind} 0 -220Z`} fill="#f7bc71"/>
      <g transform="translate(-6 -258) scale(-.945 .955)"><Portrait s={s} woman pitch={pitch} look={.35-offer*.6} turn={turn*.24}/></g>
      <path d={`M-11 -232Q15 -235 25 -215L18 -162L${48+wind+sway*4} -70Q18 -56 -42 -71L-21 -157L-26 -196L-22 -218Z`} fill={fill('wool')}/>
      <path d="M-15 -223L-26 -199L-20 -161L-38 -72L-15 -69L-9 -152L-8 -196L-2 -219" fill="#b52d2d"/>
      <path d={`M20 -217L17 -161L${41+wind} -70L24 -68L21 -123L12 -135L11 -159Z`} fill="#3c1828"/>
      <path d="M-25 -206L-20 -157L-40 -72M-9 -150L-13 -69M22 -161L34 -112" fill="none" stroke="#ec6d39" strokeWidth="2"/>
      <path d="M-23 -160H20" stroke="#4c1726" strokeWidth="7"/>
      <path d="M-22 -160H18M-4 -153L-12 -119" stroke="#ae432d" strokeWidth="1.6"/>
      <path d="M-17 -164H-6V-156H-17Z" stroke="#ffc268" fill="none" strokeWidth="1.5"/>
      <path d="M-21 -146V-144M-21 -125V-123M-23 -102V-100" stroke="#f8ae66" strokeWidth="3"/>
      <path d="M-20 -240Q-12 -233 14 -240L17 -225L-13 -211L-22 -229Z" fill="#ffd28f"/>
      <path d="M-22 -236Q-13 -227 8 -234L-13 -224L7 -225L-14 -217Z" fill="#ca7446"/>
      <path d={`M7 -218Q24 -221 24 -204L${elbow+12} ${elbowY+2}Q${elbow+9} ${elbowY+16} ${elbow-7} ${elbowY+9}L${grip-3} ${gy+12}L${grip+10} ${gy-5}L${elbow-4} ${elbowY-13}L-5 -203Q-5 -216 7 -218`} fill={fill('wool')}/>
      <path d={`M18 -216L13 -193L${elbow+5} ${elbowY-4}L${elbow+3} ${elbowY+7}L${elbow-2} ${elbowY-8}L1 -206L6 -217`} fill="#b43630"/>
      <path d={`M-4 -207L${elbow-4} ${elbowY-11}L${grip+9} ${gy-4}M12 -218Q24 -218 23 -203`} stroke="#fd9250" strokeWidth="2" fill="none"/>
      <path d={`M${grip+2} ${gy+16}l11 -14`} stroke="#f06c39" strokeWidth="2"/>
      <g transform={trans(grip,gy)}>
        <path d="M-4 -6L1 -7L3 -11Q7 -12 7 -3L9 2L2 12L-5 7L-8 4L-8 0L-9 -3Z" fill={fill('face')}/>
        <path d="M-8 -2L-2 -3M-8 1L-2 0M-7 4L-2 3M-4 -6L2 -7L3 -9" stroke="#9f4439" strokeWidth=".9" fill="none"/>
      </g>
    </g>
  </>;
}

function Insert({seconds:s,t,beat,push}:Shot){
  const relax=ease(beat-.11,beat+.045,t);
  const rack=ease(.09,Math.min(.39,beat-.09),t);
  const lens=2.07*(1+push*.72*ease(0,.73,t));
  return <>
    <defs>
      <filter id="handFocus" x="-12%" y="-12%" width="124%" height="124%"><feGaussianBlur stdDeviation={8*(1-rack)}/></filter>
      <filter id="edgeFocus" x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation={8*rack}/></filter>
    </defs>
    <rect width="1280" height="720" fill={fill('dusk')}/>
    {repeat(27,i=><circle key={i} cx={hash(i)*1280} cy={130+hash(i+812)*519} r={6+hash(i+114)*57} fill={i%4?ivory:teal} opacity={.13+hash(i+11)*.33}/>)}
    <ellipse cx="898" cy="383" rx="510" ry="440" fill={fill('lamp')} opacity=".68"/>
    <Rain count={84} s={s} depth={1.9} h={840} w={1510} y={-120}/>
    <path d="M0 0H360Q346 190 414 291L183 720H0" fill={fill('coat')}/>
    <path d="M212 0H378L344 93L210 520L137 719H0L195 94Z" fill="#101e30"/>
    <path d="M215 0L280 183L315 0L283 63" fill="#364d60"/>
    <g transform={trans(375+3*sin(s*1.7),530+3*sin(2*s)+relax*19)+' rotate('+(-5+relax*3)+') scale('+lens+')'} filter={rack<1?fill('handFocus'):undefined}>
      <path d="M-238 -13L-153 -37L-72 -55L-24 -56L-14 65L-133 91L-234 102Z" fill={fill('coat')}/>
      <path d="M-234 -12L-72 -55L-24 -56L-17 -44L-73 -48" fill="#98714d"/>
      <path d="M-54 -52L-42 67M-58 -47L-47 69" stroke="#576072" strokeWidth="2"/>
      <circle cx="-76" cy="-25" r="9" stroke="#af865d" strokeWidth="2" fill={coal}/>
      <TicketHand relax={relax}/>
    </g>
    <g transform={trans(0,6*sin(s*1.7)-28*rack)} filter={rack>0?fill('edgeFocus'):undefined}>
      <path d="M-80 -85H1380V261Q1167 154 960 178Q648 67 306 109Q73 65 -80 116Z" fill={fill('wine')}/>
      <path d="M-80 -85H1380V237Q1141 106 960 152Q692 54 306 94Q73 41 -80 77Z" fill={fill('crimson')}/>
      <path d="M87 -75L306 94Q653 54 960 152L548 -72" fill={fill('cherry')}/>
      <path d="M-80 89Q73 44 306 101Q651 61 960 163Q1141 113 1380 246" stroke="#ff9946" strokeWidth="5" fill="none"/>
      <path d="M962 158L983 198M303 87L319 131" stroke="#452231" strokeWidth="14" strokeLinecap="round"/>
      {[319,983].map((x,i)=><g key={i} transform={trans(x,139+i*65)}>
        <ellipse rx="7" ry={3+13*frac(s*1.4+i*.67)} fill="#ffeecc" opacity=".81"/>
        <ellipse rx="5" ry="12" cy={680*frac(s*1.4+i*.67)**2} fill="#ffefcc" opacity=".62"/>
      </g>)}
    </g>
  </>;
}

function Platform({phase,t,seconds:s,beat,light,push}:Shot){
  const intro=phase===0, mid=phase===2, last=phase===3;
  const offer=mid?ease(.2,.38,t):+last, center=last?ease(.09,beat,t):0;
  const crossing=mid?ease(beat-.145,beat,t):+last;
  const lower=mid?ease(.13,beat-.09,t):+last;
  const ending=last?(t-beat)/(1-beat):-1;
  const a=intro?ease(.03,beat*.48,t):ease(-.06,.15,ending);
  const b=intro?ease(beat*.48,beat,t):ease(.22,.45,ending);
  const c=mid?crossing:ease(.06,.29,ending);
  const d=mid?ease(beat-.071,beat+.04,t):ease(.36,.59,ending);
  const xw=intro?862-56*(a+b):750+44*(a+b);
  const xm=mid?530+50.5*(c+d):530+101*crossing+44*(c+d);
  const head= intro?14-12*ease(beat+.03,beat+.25,t)+8*ease(.83,.97,t):mid?10-9*ease(.04,.22,t)+3*ease(.53,.59,t)-6*crossing:-2+8*center;
  const nod=intro?13-6*ease(beat,.91,t):mid?7+7*ease(.08,.17,t)-9*ease(.29,.44,t)+6*ease(beat-.12,beat,t)-5*ease(beat+.05,.91,t):6-4*center;
  const zoom=mid?2.76+push:1;
  return <g transform={mid?'translate(640 360) scale('+zoom+') translate(-635 -290)':undefined}>
    <Sky s={s}/>
    <Train s={s}/>
    {!mid&&<Pavement s={s}/>}
    <Station s={s} light={light}/>
    {!mid&&<>
      <ellipse cx={xw} cy="553" rx="82" ry="11" fill={fill('shadow')}/>
      <ellipse cx={xm} cy="550" rx="99" ry="10" fill={fill('shadow')}/>
      {[xm,xw].map((x,i)=><g key={i} transform={trans(x,554)} opacity=".53">
        <path d="M-22 5L-21 35L-33 39L-49 116L-98 127L-146 159L-80 155L-100 189H112L95 158H144L112 127L32 109L26 44L10 28L16 5" fill={i?'#7a2030':dark}/>
        <path d={repeat(24,j=>'M'+(-84*hash(j+31)).toFixed(1)+' '+(4+j*7)+'h'+(54+hash(j)*93).toFixed(1)).join('')} stroke="#5f7881" strokeWidth="2.4"/>
      </g>)}
    </>}
    <g transform={trans(xm,548)}><Man s={s} span={mid?50.5:44} a={c} b={d} pitch={nod} relax={intro?0:1} lower={lower} lean={mid?7*sin(PI*crossing):2*sin(PI*c)}/></g>
    <g transform={trans(xw,548)}><Woman s={s} a={a} b={b} span={intro?-56:44} pitch={head} offer={offer} center={center} turn={ease(-.64,.39,ending)}/></g>
    <Rain s={s} x={640} y={-76} w={840} h={732} count={135} depth={1.1}/>
    <g opacity=".48"><Rain s={s} x={690} y={-100} w={907} h={935} count={41} depth={2.2}/></g>
    <ellipse cx={mid?953:1140} cy="319" rx="111" ry="194" fill={fill('bloom')} opacity=".23"/>
  </g>;
}

export function RainFilm(props:Shot){
  return <svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1280 720" strokeLinejoin="round">
    <Palette/>
    {props.phase===1?<Insert {...props}/>:<Platform {...props}/>}
    <rect width="1280" height="720" fill={fill('dots')} opacity=".25"/>
    <rect width="1280" height="720" fill={fill('corners')}/>
    <rect width="1280" height="720" fill={props.light<1?'#04162b':'#ffcf91'} opacity={Math.abs(props.light-1)*.38}/>
  </svg>;
}
