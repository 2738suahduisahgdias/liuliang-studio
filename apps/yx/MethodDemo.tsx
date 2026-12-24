import {useEffect, useRef, useState} from 'react'
import {Pause, Play, RotateCcw, Volume2, VolumeX} from 'lucide-react'
import './MethodDemo.css'

// Each scene is a deterministic function of its playhead. Thumbnails, seeking and replay
// use the same scene. No requests to any clip service and no writes to the director project.
type Chapter = [at:number,caption:string]
type Demo = {cover:number; cues:Chapter[]}
const d=(cover:number,first:string,...rest:Chapter[]):Demo=>({cover,cues:[[0,first],...rest]})
export const demos:Record<string,Demo>={
  objective:d(.4,'车要进站',[.24,'栏杆挡路，车停住了'],[.48,'道闸抬起'],[.7,'车辆通过']),
  pov:d(.62,'只看得见巷子',[.28,'跟镜头一起转过墙角'],[.72,'海面与帆船同时出现']),
  reveal:d(.35,'导出到一半，只剩 2% 电量',[.3,'切近看电量降到 1%'],[.57,'接上电源'],[.79,'回到导出结果']),
  setup:d(.27,'日落前，岸边有座灯塔',[.28,'天暗了，船找不到港口'],[.61,'灯塔亮起，照出归航的路']),
  blocking:d(.34,'两人隔桌对坐',[.22,'一人绕到桌子另一侧'],[.8,'并肩看向同一张图纸']),
  acting:d(.45,'递出信封，等对方反应',[.33,'对方后退，先把信放下'],[.64,'等对方自己靠近取信']),
  axis:d(.23,'同框建立甲左乙右',[.33,'正打，甲看向画右'],[.65,'反打，乙看向画左']),
  staging:d(.44,'近处的时钟先动',[.32,'秒针到点停住'],[.45,'远处列车驶离，两层都清晰']),
  framing:d(.2,'全景交代相机的位置',[.31,'特写保留机身与快门'],[.65,'录制灯亮，确认已经开机']),
  light:d(.69,'左侧台灯还没开',[.23,'灯亮，杯子左侧接光'],[.64,'切近后，投影仍然朝右']),
  move:d(.68,'纸飞机起飞，引出运动方向',[.2,'向右跟拍，背景反向移动'],[.75,'在目的地停稳']),
  sound:d(.57,'门关着，看不到室内',[.15,'画外传来电话铃声'],[.49,'推开门，才看见电话']),
  match:d(.52,'中景看球落下',[.38,'同一条轨迹上切近景'],[.55,'触地后弹起，不重复下落']),
  montage:d(.67,'夜晚，小店落闸',[.46,'剪接到清早的另一家店'],[.58,'开门接过新一天']),
  rhythm:d(.66,'消息到来，先看收信人的反应',[.28,'留在脸上，等一拍'],[.52,'嘴角扬起'],[.82,'等回应完成再切信件']),
  bridge:d(.4,'先看城市街道',[.18,'J 切，海浪声提前进入街景'],[.36,'切到海边，声音有了出处'],[.68,'L 切，画面回到室内，浪声还在']),
  'core-highlight':d(.72,'看原始录音中的噪点',[.3,'只演示一件事，打开降噪'],[.62,'回看同一段波形，底噪减少']),
  'hero-subject':d(.36,'三张照片分散注意力',[.24,'将配角移出取景范围'],[.64,'主角停在视线中心']),
  'control-closeup':d(.44,'看清开关控制哪一项',[.34,'切到控件，指针按下'],[.68,'保留变化后的状态']),
  'text-as-subject':d(.73,'先读动作',[.3,'接着读对象'],[.57,'最后让关键词占据主画面']),
  'depth-light':d(.62,'前后景亮度接近',[.24,'远处降亮，焦点向前移'],[.62,'杯沿亮起，背景退后']),
  'shared-element-handoff':d(.55,'记住落日的位置与大小',[.43,'同一轮廓接到唱片圆心'],[.67,'拉开看到整台唱机']),
  'variable-rhythm':d(.75,'短切，交代动作起点',[.15,'第二拍，球进入轨道'],[.42,'长镜停留，看清最终落点']),
  'motion-serves-information':d(.66,'点亮起始站',[.2,'沿线路跟拍，交代方向'],[.73,'停在终点，留时间读站名']),
  'sound-reading':d(.66,'输入文件名',[.38,'保存时响一声'],[.52,'留白，读完结果再切']),
  'join-review':d(.32,'看两镜接缝，球会不会跳位',[.18,'错误示范，出画位置向后跳'],[.5,'再看一次，按出点对齐'],[.68,'正确示范，轨迹连续']),
  'anti-full-webpage':d(.28,'反例，整页缩小后找不到重点',[.46,'裁掉与操作无关的区域'],[.7,'只看关键结果']),
  'anti-ppt-fade':d(.71,'反例，等长淡入淡出',[.46,'改用同一个圆形连接'],[.71,'落日变唱片，镜头有了联系'])
}

const seconds=8
const TAU=Math.PI*2
const pale='#ffedcc', red='#ea5938', gold='#ffb458', ink='#151c30', blue='#5666a5', white='#fff8ee'
type Paint = string | CanvasGradient
const sat=(v:number)=>Math.max(0,Math.min(1,v))
const ease=(v:number)=>{v=sat(v);return v*v*(3-2*v)}
const random=(n:number)=>{const v=Math.sin(244*n+11)*9174;return v-Math.floor(v)}

export function drawDemo(c:CanvasRenderingContext2D,id:string,time:number) {
  const k=id.replace(/^director-/,'')
  const t=sat(time), s=(a:number,b:number)=>ease((t-a)/(b-a))
  c.save()
  c.scale(c.canvas.width/640,c.canvas.height/360)
  c.lineJoin='round';c.lineCap='round'
  const linear=(y:number,h:number,...colors:string[])=>{
    const g=c.createLinearGradient(0,y,0,y+h)
    colors.forEach((a,i)=>g.addColorStop(i/(colors.length-1),a));return g
  }
  function rect(x:number,y:number,w:number,h:number,f:Paint,r=0){
    c.fillStyle=f
    if(r){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}else c.fillRect(x,y,w,h)
  }
  function disc(x:number,y:number,r:number,f:Paint,h=r){
    c.fillStyle=f;c.beginPath();c.ellipse(x,y,r,h,0,0,TAU);c.fill()
  }
  function path(p:string,f:Paint){
    c.fillStyle=f;c.fill(new Path2D(p))
  }
  function line(f:Paint,size:number,...xy:number[]){
    c.strokeStyle=f;c.lineWidth=size;c.beginPath()
    for(let i=0;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);c.stroke()
  }
  function text(v:string,x:number,y:number,h:number,f:Paint=white,font='600'){
    c.fillStyle=f;c.font=font+' '+h+'px "PingFang SC", "Hiragino Sans GB", sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(v,x,y)
  }
  function glow(x:number,y:number,r:number,f:string){
    const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,f);g.addColorStop(1,f.slice(0,7)+'00')
    disc(x,y,r,g)
  }
  function place(x:number,y:number,scale:number,draw:()=>void,rot=0){
    c.save();c.translate(x,y);c.scale(scale,scale);c.rotate(rot);draw();c.restore()
  }
  function zoom(x:number,y:number,scale:number,draw:()=>void){place(x*(1-scale),y*(1-scale),scale,draw)}
  function fade(v:number,draw:()=>void){c.save();c.globalAlpha*=sat(v);draw();c.restore()}
  function repeat(n:number,fn:(i:number)=>void){for(let i=0;i<n;i++)fn(i)}
  function bg(...colors:string[]){rect(0,0,640,360,linear(0,360,...colors))}
  function city(){
    bg('#343c72','#e99b86','#ffc778')
    disc(480,113,51,pale);glow(480,113,148,'#ffe1aa66')
    for(const layer of [0,1])repeat(20,i=>{
      const y=91+layer*68+random(i+31*layer)*110,x=i*34
      rect(x,y,36,250,layer?'#232841':'#6e5870')
      rect(x+6,y-9,9,10,layer?'#232841':'#6e5870')
      repeat(6,j=>{if(random(i*10+j)>.62)rect(x+7+j%2*13,y+8+Math.floor(j/2)*14,6,8,gold)})
    })
    rect(0,272,640,88,ink);repeat(9,i=>rect(i*81,312,36,3,'#ffd9a789'))
  }
  function sea(x=375,r=77){
    bg('#525f9b','#f79c7b','#ffcb8b')
    disc(x,134,r,'#ffe198');glow(x,134,r*1.8,'#ffda7766')
    path('M0 94L44 112 94 96 204 173 277 158 331 173 421 141 480 173 640 115V223H0Z','#926b81')
    path('M0 125L52 160 91 158 215 201 307 186 400 207 540 155 602 168 640 129V232H0Z','#4c5076')
    rect(0,203,640,165,linear(205,145,'#8e7898','#303d69','#181d3a'))
    repeat(84,i=>{
      const b=random(i+44)*155,a=random(i+19)*705-67+9*Math.sin(t*11+i)
      rect(a,206+b,random(i)*67+7,1.7,i%2?'#ffdcaa55':'#131d3866')
    })
    repeat(29,i=>rect(x-43+Math.sin(i*4+t*7)*23,208+i*4.3,65*random(i)+4,2,'#ffe39b99'))
  }
  function boat(x:number,y:number,scale=1){
    place(x,y+2.3*Math.sin(19*t),scale,()=>{
      path('M-55 -13Q0 -5 58 -17L37 0H-36Z',ink)
      path('M-6 -90L-49 -20L-6 -16Z',pale);path('M0 -78L45 -21L0 -16Z',red)
      line(ink,2,-3,-99,-3,-9);path('M-2 -98L24 -91 -2 -86Z',gold)
      disc(0,6,43,'#12193280',4)
    },Math.sin(17*t)*.043)
  }
  function tower(){
    path('M368 317L413 275 469 267 529 225 640 246V360H304Z','#1a213e')
    path('M478 265L496 108H525L544 265Z',pale)
    path('M490 158H531L537 201H486Z',red)
    path('M509 111H526L544 267H512Z','#38234644')
    rect(500,225,18,40,ink,6);rect(482,103,57,12,ink);rect(490,75,40,28,ink)
    rect(497,80,26,22,gold);path('M478 75L510 49 543 75Z',ink)
    line(ink,2,510,40,510,69)
  }
  function lampScene(on:number,depth=0){
    bg('#17142a','#553650','#9e6045')
    fade(.68-.58*depth,()=>repeat(29,i=>disc(30+random(i+9)*599,34+random(i+30)*160,4+depth*10,i%2?'#ffd9b4':'#f5814f')))
    rect(0,253,640,116,linear(250,100,'#925044','#402037'))
    fade(on,()=>{path('M98 86L-60 310L550 287L205 67Z','#ffc77438');glow(220,193,219,'#ffc06e91')})
    line('#12192c',6,145,-20,145,40)
    path('M83 81L125 31H165L219 81Z',ink);disc(151,82,68,on>.42?gold:'#392f39',11)
    fade(on,()=>glow(151,87,112,'#ffbb5cab'))
    path('M361 249L604 275 640 292 428 311 297 285Z','#21142678')
    disc(364,285,102,'#1d122a77',19)
    line('#ba7d68',16,423,185,471,177,479,215,465,238,413,248)
    const g=c.createLinearGradient(276,210,454,239)
    g.addColorStop(0,on>.52?'#fff1cc':'#936153');g.addColorStop(.35,on>.52?'#f3b28b':'#77475a');g.addColorStop(1,'#482e47')
    path('M279 156Q280 277 330 285H398Q445 282 451 156Z',g)
    disc(365,157,86,'#ffcc9e',19);disc(365,158,78,'#5c302d',14)
    fade(on,()=>{line('#fff0d8',4,295,184,301,222);glow(306,190,69,'#fff3d072')})
  }
  function turntable(){
    bg('#452d46','#c67b59')
    rect(79,32,482,267,'#211832',18);rect(79,21,482,267,'#dd9957',18)
    rect(96,37,448,234,'#f1c58d',12)
    disc(275,155,110,ink)
    repeat(8,i=>disc(275,155,106-i*9,i%2?ink:'#2e3148'))
    disc(275,155,45,red)
    place(275,155,1,()=>{
      text('SIDE A',0,-19,13);disc(0,0,6,pale);line('#ffe3bd77',3,45,26,86,54)
    },t*13)
    disc(451,80,22,ink)
    line('#525669',11,451,80,425,194,360,218)
    rect(337,206,47,24,ink,6)
    disc(477,236,12,red)
  }
  function face(x:number,y:number,dir:number,color:string,smile=0){
    c.save();c.translate(x,y);c.scale(dir,1)
    disc(-8,114,81,color,90)
    rect(-22,11,36,52,'#ce7152',12)
    disc(-9,-17,45,ink,55);disc(2,-9,41,'#f2a077',44)
    path('M26 -19L49 2 34 5Z','#f2a077')
    path('M-49 -6Q-72 -89 21 -73Q55 -69 47 -37L-1 -25L-18 0Z',ink)
    disc(-16,-4,9,'#fec9a0');disc(24,-13,4,ink)
    line(ink,2,18,9-8*smile,26,10,33,10)
    c.restore()
  }
  function letter(x:number,y:number,scale=1){
    place(x,y,scale,()=>{
      rect(-45,-30,90,60,pale,4)
      path('M-44 -30L0 9 44 -30Z','#f9cd92')
      disc(0,6,8,red)
    })
  }
  function ball(x:number,y:number,r:number){
    const g=c.createRadialGradient(x-r*.38,y-r*.36,r*.13,x,y,r)
    g.addColorStop(0,'#ffda98');g.addColorStop(.4,'#ff773e');g.addColorStop(1,'#aa2441')
    disc(x,293,r*1.2,'#0b112255',9)
    disc(x,y,r,g)
  }
  function paperPlane(x:number,y:number,scale:number){
    place(x,y,scale,()=>{
      path('M-90 -24L100 0 -63 36 -34 5Z',ink)
      path('M-84 -21L91 0 -60 32 -30 4Z',white)
      path('M-30 4L91 0 -41 16 -60 32Z','#d5bbff')
    },-.1)
  }


  function toggle(x:number,y:number,a:number){
    rect(x-52,y-27,104,54,a>.46?red:'#989cb0',27)
    disc(x-25+50*a,y,21,white)
  }
  function camera(){
    bg('#67639a','#ffc480')
    rect(86,90,463,215,ink,26);rect(122,60,109,38,ink,8)
    rect(102,109,305,174,blue,9)
    c.save();c.translate(106,110);c.scale(.46,.46);sea();boat(263,262);c.restore()
    disc(477,188,47,'#444960');disc(477,188,35,red)
    const on=t>.65
    disc(475,120,9,on?'#ff4d18':'#5a6479')
    if(on){glow(475,120,35,'#ff3516aa');text('REC',477,259,19)}
  }
  switch(k){
    case 'objective': {
      city()
      const x=10+218*s(0,.27)+530*s(.64,1)
      rect(331,185,37,92,'#e6ae5c',5)
      disc(349,201,11,ink);disc(349,201,7,t<.48?red:white)
      place(350,225,1,()=>{
        rect(-130,-6,140,12,white,4)
        repeat(6,i=>rect(-120+i*20,-6,10,12,red))
      },s(.48,.68)*Math.PI/2)
      place(x,262,1,()=>{
        rect(-99,-61,153,66,red,12);rect(-70,-94,90,50,red,13)
        rect(-62,-86,40,30,ink,6);rect(-14,-86,28,30,pale,5)
        rect(43,-48,12,19,pale,6)
        for(const a of [-67,17]){disc(a,0,20,ink);disc(a,0,10,'#bbb3b4')}
      })
      break
    }
    case 'pov': {
      sea();boat(353+59*t,265,1.25)
      const a=s(.22,.84)
      place(-535*a,0,1,()=>{
        rect(-16,-20,546,410,linear(0,400,'#ffa569','#a7443c'))
        rect(489,0,41,400,'#512033');rect(0,19,455,20,ink)
        repeat(3,i=>{rect(32+i*147,89,96,164,ink,4);rect(42+i*147,101,72,142,'#463046');line('#d88e66',5,80+i*147,102,80+i*147,242)})
        rect(0,276,486,92,'#702639');rect(428,35,5,142,ink);disc(430,177,17,gold)
      })
      rect(596+77*a,0,61,360,ink)
      break
    }
    case 'reveal': {
      const level=t<.31?'2%':t<.57?'1%':'充电中'
      bg('#42476e','#1e1d3a')
      zoom(486,108,t>=.3&&t<.57?2.1:1,()=>{
        rect(83,49,475,265,'#111428',24)
        rect(445,84,59,27,pale,6);rect(503,92,7,11,pale,2)
        rect(448,87,53,21,ink,3);rect(450,89,t<.57?5:42,17,t<.57?red:gold)
        text(level,407,98,19,t<.57?'#ff9376':gold)
        const done=t>.79
        text(done?'保存成功':'正在导出',320,161,32)
        rect(146,211,348,11,'#414262',7)
        rect(146,211,348*(.52+.48*s(.05,.78)),11,'#b3a4fa',7)
        text(Math.round(52+48*s(.05,.78))+'%',320,263,24)
      })
      break
    }
    case 'setup': {
      sea(258,68);tower()
      fade(s(.22,.61),()=>{rect(0,0,640,360,'#121739cb');repeat(34,i=>disc(random(i)*613,random(i+68)*158,1.3,pale))})
      fade(s(.6,.69),()=>{
        path('M509 91L42 326 7 182Z','#ffe79740');glow(510,90,112,'#ffb731af');disc(510,90,13,'#fff6be')
      })
      boat(103+117*s(0,.32)+172*s(.66,1),267,1.18)
      break
    }
    case 'blocking': {
      bg('#864e42','#ebae78')
      repeat(14,i=>rect(i*49,0,1,360,'#3f213c55'))
      rect(172,93,296,167,'#4b2935ac',45);rect(174,84,295,167,ink,40)
      rect(257,126,127,96,pale,3)
      repeat(4,i=>line(blue,3,273,143+i*12,355,143+i*12))
      const chair=(x:number,y:number,col:string,angle:number)=>place(x,y,1,()=>{
        rect(-57,-25,114,47,col,21)
        disc(0,-6,33,'#2b2035');disc(0,-5,28,ink);disc(3,-2,17,'#483145')
        line('#ffb896',13,-41,-14,-36,-45);line('#ffb896',13,41,-14,35,-45)
      },angle)
      chair(257,293,red,0)
      const x=358+192*s(.19,.38)-163*s(.62,.85)
      chair(x,46+247*s(.37,.65),'#888edf',Math.PI+Math.PI*s(.21,.8))
      break
    }
    case 'acting': {
      bg('#6f679f','#ffafa5')
      face(127,158,1,ink);face(488+48*s(.3,.42)-96*s(.61,.78),158,-1,blue)
      rect(0,278,640,82,'#753745')
      const x=186+124*s(.05,.29)+102*s(.67,.83),y=202+42*s(.35,.5)-42*s(.74,.86)
      line(ink,25,126,217,158,255,Math.min(x-39,262)-70*s(.4,.53),213+34*s(.3,.48))
      line(blue,25,493,226,468,257,447-85*s(.54,.67)+35*s(.67,.82),238-26*s(.76,.88))
      letter(x,y)
      break
    }
    case 'axis': {
      const focus=t<.33?0:t<.65?1:2
      bg('#a86563','#ffd294')
      zoom(focus===1?230:414,164,focus?1.97:1,()=>{
        face(159,183,1,red);face(480,183,-1,blue)
        rect(0,300,640,60,ink)
        if(!focus){c.setLineDash([5,11]);line('#fff2da',2,208,170,429,170);c.setLineDash([])}
      })
      if(focus)text(focus===1?'甲   →':'←   乙',focus===1?460:183,164,34,ink)
      break
    }
    case 'staging': {
      city()
      place(118-757*s(.43,1),0,1,()=>{
        rect(-154,139,770,118,'#f7d4ae',19);rect(-152,207,768,16,red)
        repeat(13,i=>rect(i*58-147,157,43,37,ink,8))
        disc(593,225,9,red)
      })
      rect(0,261,640,100,ink);rect(63,0,13,265,ink);rect(585,0,13,267,ink)
      disc(161,189,113,ink);disc(161,189,103,pale)
      repeat(12,i=>place(161,189,1,()=>line(ink,4,0,-85,0,-94),i*Math.PI/6))
      line(ink,9,161,132,161,189,219,189)
      place(161,189,1,()=>line(red,4,0,14,0,-87),-1.1+1.1*s(.01,.33))
      disc(161,189,8,red)
      break
    }
    case 'framing':zoom(458,176,t<.31?1:2.03,camera);break
    case 'light':zoom(347,191,t<.64?1:1.64,()=>lampScene(s(.22,.43)));break
    case 'move': {
      sea(211+165*t)
      const pan=s(.19,.81)
      place(485*(1-pan),0,1,tower)
      repeat(4,i=>disc(466+i*252-pan*805,76+(i%3)*23,89,'#fff2db99',7))
      paperPlane(25+230*s(.01,.32)+115*s(.53,.84),209-93*Math.sin(Math.PI*Math.min(t,.83)),1.06-.64*s(.44,.85))
      break
    }
    case 'sound': {
      bg('#bb695b','#41274b')
      rect(0,254,640,106,'#643347')
      rect(231,181,179,82,ink,21)
      disc(320,218,39,'#f8be7f');disc(320,218,24,ink)
      const ring=Math.sin(t*118)*s(.14,.19)*(1-s(.85,.93))
      place(319,164,1,()=>{
        rect(-101,-16,202,26,red,13);rect(-105,-6,48,28,red,11);rect(57,-6,48,28,red,11)
      },ring*.057)
      const x=-605*s(.48,.78)
      place(x,0,1,()=>{
        rect(0,0,641,362,linear(0,360,'#9a4a3d','#4c2937'))
        for(const v of [0,1]){
          rect(76,30+v*158,462,134,'#64313a',8);rect(80,34+v*158,452,124,'#803c39',8)
        }
        disc(578,197,26,ink);disc(578,195,19,gold)
      })
      if(t>.14&&t<.92)repeat(3,i=>{
        c.beginPath();c.arc(x<-487?399:531,150,39+i*18+ring*5,-.58,.58)
        c.strokeStyle='#ffe2aa';c.lineWidth=4;c.stroke()
      })
      break
    }
    case 'match': {
      const x=111+t*373,y=t<.55?38+211*(t/.55)**2:249-114*Math.sin((t-.55)*Math.PI/.53)
      c.translate(0,-50*s(.38,.55))
      zoom(253,139,t<.38?1:1.6,()=>{
        bg('#695782','#f2b597');rect(0,290,640,70,ink)
        line(gold,3,78,292,536,292);ball(x,y,41)
      })
      break
    }
    case 'montage': {
      const dawn=t>=.46,close=dawn?1-s(.54,.96):s(.05,.43)
      bg(...dawn?['#f1ad71','#f6deb5']:['#3c4279','#a35356'])
      disc(528,dawn?254-120*s(.55,1):69,47,pale)
      rect(0,292,640,75,ink);rect(109,36,353,260,dawn?'#ffe0a4':'#c78958')
      rect(142,96,283,196,ink)
      repeat(5,i=>disc(174+i*53,220,18,gold,12))
      repeat(16,i=>{ const height=i*12-185+190*close;if(height>0)rect(142,96+height,283,10,dawn?'#ab6150':'#75668d')})
      rect(142,91+190*close,283,11,'#392d45')
      rect(113,42,344,53,dawn?red:'#50386e')
      text(dawn?'烘焙坊   06:00':'小酒馆   23:00',285,69,24)
      break
    }
    case 'rhythm': {
      bg('#29335a','#d58b68')
      if(t<.82)place(294,191,2.1,()=>{
        face(0,15+13*Math.sin(Math.PI*sat(t/.62)),1,blue,s(.52,.72))
        letter(82,128-62*s(.03,.28),.73)
      })
      else {letter(320,177,4.4);text('见字如面',319,236,28,ink)}
      break
    }
    case 'bridge': {
      if(t<.36)city()
      else if(t<.68){sea();boat(282+t*142,254,1.24)}
      else lampScene(1)
      rect(0,278,640,82,'#16162fec')
      rect(64,302,512,5,'#ffc06b');rect(248,295,3,20,white);rect(412,295,3,20,white)
      repeat(68,i=>{const h=5+random(3+i)*16;rect(158+i*5.3,331-h/2,3,h,'#b4b5ff')})
      rect(64+t*512,288,3,59,white)
      text('画',39,302,18,gold);text('声',39,331,18,'#b4b5ff')
      break
    }


    case 'core-highlight': {
      bg('#2c3360','#151b32')
      const a=s(.36,.63)
      text('录音降噪',160,82,32)
      toggle(477,81,a)
      rect(77,146,486,145,ink,16)
      repeat(91,i=>{
        const signal=Math.pow(Math.max(0,Math.sin(i*.147)),3)*(24+20*random(i+4))
        const h=2+signal+random(i)*19*(1-a)
        rect(94+5*i,218-h,3,h*2,signal>3?gold:blue)
      })
      rect(92+456*t,163,2,110,white)
      break
    }
    case 'hero-subject': {
      bg('#583e55',ink)
      const a=s(.24,.64)
      const photo=(x:number,y:number,roll:number,scale:number,draw:()=>void)=>place(x,y,scale,()=>{
        rect(-334,-196,668,426,white)
        c.beginPath();c.rect(-320,-180,640,360);c.clip();c.translate(-320,-180)
        draw()
      },roll)
      photo(118-a*290,151,-.2,.49,city)
      photo(534+a*290,164,.19,.49,()=>lampScene(1))
      photo(320,212-45*a,.14*(1-a),.5+.31*a,()=>{sea();boat(264,272,1.62)})
      break
    }
    case 'control-closeup': {
      bg('#493b61','#f4a16b')
      const a=s(.46,.61)
      zoom(435,183,t<.34?1:1.56,()=>{
        rect(76,98,484,172,ink,16);text('自动保存',257,186,32)
        toggle(461,184,a)
        place(562-118*s(.17,.47)+40*s(.63,.9),272-85*s(.17,.47)+60*s(.63,.9),1,()=>{
          path('M0 0L4 34 14 25 24 40 31 35 21 21 32 17Z',white)
        })
      })
      break
    }
    case 'text-as-subject': {
      bg('#241e39','#191728')
      if(t<.3)text('找出',320,212-32*s(0,.2),66)
      else if(t<.57)text('画面里',320,180,64+22*s(.3,.51),pale)
      else {
        const a=s(.57,.79)
        rect(320-191*a,243,382*a,9,red)
        text('重点',320,166,93+60*a,gold,'900')
      }
      break
    }
    case 'depth-light': {
      const a=s(.24,.69)
      zoom(364,188,1+.19*a,()=>{
        lampScene(1,a)
        fade(a,()=>line(pale,4,282,161,311,171,356,175))
      })
      break
    }
    case 'shared-element-handoff': {
      const z=1+1.64*(s(.07,.4)-s(.56,.84))
      zoom(275,155,z,()=>{if(t<.43){rect(0,0,640,22,'#525f9b');c.translate(0,21);sea(275,45)}else turntable()})
      break
    }
    case 'variable-rhythm': {
      bg('#696196','#29253c')
      const wide=t>=.42
      zoom(320,180,wide?1:t<.15?1.65:1.22,()=>{
        rect(0,265,640,110,ink)
        const x=wide?58+472*s(.42,.86):t<.15?212+127*t/.15:120+224*(t-.15)/.27
        ball(x,t<.15?104+109*(t/.15)**2:232,33)
        if(wide)rect(563,138,24,127,red,5)
      })
      rect(43,314,554,9,blue);rect(43,314,554*t,9,gold)
      for(const p of [.15,.42])rect(43+554*p,308,4,21,white)
      break
    }
    case 'motion-serves-information': {
      bg('#243054',ink)
      repeat(15,i=>line('#303e60',1,0,i*26,640,i*26))
      repeat(26,i=>line('#303e60',1,i*26,0,i*26,360))
      const a=s(.18,.75)
      const stops=[[96,244],[239,244],[376,107],[542,107]]
      stops.forEach(([x,y],i)=>{
        if(i)line(blue,9,...stops[i-1],x,y)
        text(['街角','中央站','南路','海湾'][i],x,y+51,24)
      })
      stops.forEach(([x,y],i)=>{
        if(i){
          const [u,v]=stops[i-1],z=sat(a*3-i+1)
          line(gold,9,u,v,u+(x-u)*z,v+(y-v)*z)
        }
        disc(x,y,13,a*3>=i?gold:blue)
        if(i===Math.round(a*3))glow(x,y,38,'#ffc27499')
      })
      break
    }
    case 'sound-reading': {
      bg('#191732','#39345b')
      rect(77,108,486,144,ink,19)
      const name='海边日落.mov'.slice(0,Math.min(8,Math.floor(t*25)+1))
      text(name+(t<.38?'|':''),281,180,35)
      if(t<.38)text('保存',483,180,28,gold)
      else place(483,180,s(.38,.45),()=>{
        disc(0,0,28,gold);line(ink,5,-13,0,-2,11,14,-10)
      })
      break
    }
    case 'join-review': {
      bg('#474268','#cc765a')
      const u=t%.5,bad=t<.5
      const x=93+Math.min(.4,u)*1260-(bad&&u>=.18?145:0)
      rect(0,293,640,80,ink)
      repeat(11,i=>rect(318,64+i*21,4,12,'#ffdfbf99'))
      text(bad?'接缝 A · 跳位':'接缝 B · 连续',158,68,24)
      ball(x,251,42)
      if(u>.18)rect(0,0,640,360,'#100e3425')
      break
    }
    case 'anti-full-webpage': {
      bg('#272340','#595780')
      const z=s(.41,.71)
      place(320,180,1+1.46*z,()=>{
        c.translate(-320-40*z,-180-2*z)
        rect(31,19,578,322,white,13)
        rect(31,19,113,322,ink,12)
        repeat(9,i=>rect(51,51+24*i,64-random(i)*24,8,blue,4))
        repeat(5,i=>rect(180+i*82,49,59,10,blue,5))
        repeat(9,i=>rect(187,83+i*27,369-random(i)*56,11,'#ced1e4',4))
        rect(251,118,218,128,ink,10)
        text('已完成导出',360,158,24)
        rect(286,185,148,37,red,6);text('查看成片',360,204,18)
      })
      break
    }
    case 'anti-ppt-fade': {
      if(t<.46){
        bg('#212138',ink)
        fade(Math.sin(t%.23/.23*Math.PI),()=>text(t<.23?'夕 阳':'唱 片',320,180,54))
      }else if(t<.71){
        sea(275,45)
      }else{c.translate(0,-21);turntable();rect(0,360,640,22,'#c67b59')}
      break
    }
  }
  c.restore()
}


// The three sound lessons opt in to synthesised cues. Recompute from the
// playhead on resume/seek, and discard scheduled audio when leaving the panel.
function score(ac:AudioContext,id:string,t:number){
  const gain=ac.createGain()
  gain.connect(ac.destination)
  const tick=ac.currentTime
  const voice=(start:number,length:number,freq:number,volume:number)=>{
    const when=tick+(start-t)*seconds
    if(when+length<=tick)return
    const note=ac.createOscillator(),env=ac.createGain()
    note.frequency.value=freq;note.connect(env);env.connect(gain)
    env.gain.setValueAtTime(volume,Math.max(tick,when))
    env.gain.exponentialRampToValueAtTime(.00001,when+length)
    note.start(Math.max(tick,when));note.stop(when+length)
  }
  if(id==='sound'){
    for(let i=0;i<20;i++)if(i%5<3){
      voice(.15+i*.038,.31,740,.09);voice(.15+i*.038,.28,1060,.06)
    }
  }else if(id==='bridge'){
    const b=ac.createBuffer(1,ac.sampleRate*seconds,ac.sampleRate)
    const data=b.getChannelData(0)
    let low=0
    for(let i=0;i<data.length;i++){
      const pos=i/data.length
      low=low*.92+(Math.random()-.5)*.15
      data[i]=low*ease((pos-.18)*21)*ease((.88-pos)*11)*(.53+.4*Math.cos(pos*21))
    }
    const waves=ac.createBufferSource();waves.buffer=b;waves.connect(gain);waves.start(tick,t*seconds)
  }else{voice(.38,.2,650,.12);voice(.394,.58,975,.08)}
  return ()=>gain.disconnect()
}

function Player({id,detail,label}:{id:string;detail:boolean;label?:string}){
  const {cover,cues}=demos[id]
  const [at,seek]=useState(detail?0:cover)
  const [play,setPlay]=useState(()=>detail&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [audible,setAudible]=useState(false)
  const sound=['sound','bridge','sound-reading'].includes(id)&&typeof AudioContext!=='undefined'
  const canvas=useRef<HTMLCanvasElement>(null)
  const audio=useRef<AudioContext|null>(null)
  const head=useRef(at)
  const go=(p:number)=>{head.current=p;seek(p)}
  useEffect(()=>()=>{void audio.current?.close()},[])
  useEffect(()=>{
    const button=canvas.current?.closest('button')
    if(!button||detail||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
    const start=()=>{go(0);setPlay(true)}
    const stop=()=>{go(cover);setPlay(false)}
    button.addEventListener('mouseenter',start);button.addEventListener('focus',start)
    button.addEventListener('mouseleave',stop);button.addEventListener('blur',stop)
    return ()=>{
      button.removeEventListener('mouseenter',start);button.removeEventListener('focus',start)
      button.removeEventListener('mouseleave',stop);button.removeEventListener('blur',stop)
    }
  },[cover,detail])
  useEffect(()=>{
    if(typeof CanvasRenderingContext2D==='undefined')return
    const ctx=canvas.current?.getContext('2d')
    if(ctx)drawDemo(ctx,id,at)
  },[id,at])
  const [restart,setRestart]=useState(0)
  useEffect(()=>{
    if(!play||typeof requestAnimationFrame==='undefined')return
    const cancel=audible&&audio.current?score(audio.current,id,head.current):null
    const begin=performance.now()-head.current*seconds*1000
    let frame=0,last=0
    const update=(now:number)=>{
      if(now-last>=32){
        last=now
        const v=sat((now-begin)/(seconds*1000))
        go(v)
        if(v===1){setPlay(false);return}
      }
      frame=requestAnimationFrame(update)
    }
    const hide=()=>{if(document.hidden)setPlay(false)}
    document.addEventListener('visibilitychange',hide)
    frame=requestAnimationFrame(update)
    return ()=>{cancelAnimationFrame(frame);cancel?.();document.removeEventListener('visibilitychange',hide)}
  },[audible,id,play,restart])
  const replay=()=>{go(0);setRestart(n=>n+1);setPlay(true)}
  const toggleSound=()=>{
    if(!audible){
      if(!audio.current)audio.current=new AudioContext()
      void audio.current.resume()
      replay()
    }
    setAudible(!audible)
  }
  if(!detail)return <span className="md-preview" aria-hidden="true">
    <canvas width="512" height="288" ref={canvas}>{label&&<strong>{label}</strong>}</canvas>
    <span className="md-badge">{play?<Pause size={12}/>:<Play size={12} fill="currentColor"/>}8s</span>
  </span>
  const cue=cues.filter(([p])=>p<=at).slice(-1)[0][1]
  return <section className="md-film" aria-label="手法动画示例">
    <canvas width="1024" height="576" ref={canvas} role="img" aria-label={cue}/>
    <div className="md-controls">
      <button type="button" aria-label={play?'暂停示例':'播放示例'} onClick={()=>at>=1?replay():setPlay(!play)}>{play?<Pause size={17}/>:<Play size={17}/>}</button>
      <button type="button" aria-label="重播示例" onClick={replay}><RotateCcw size={16}/></button>
      <input type="range" min="0" max={seconds} step=".01" aria-label="示例播放进度" value={at*seconds} onChange={e=>{setPlay(false);go(+e.target.value/seconds)}}/>
      <span>{Math.floor(at*seconds)} / {seconds}s</span>
      {sound&&<button type="button" aria-pressed={audible} title={audible?'静音':'开声重播'} aria-label={audible?'静音':'开声重播'} onClick={toggleSound}>{audible?<Volume2 size={17}/>:<VolumeX size={17}/>}</button>}
    </div>
    <div className="md-cue">{cue}</div>
  </section>
}

export function MethodDemo({id,detail=false,label}:{id:string;detail?:boolean;label?:string}){
  const key=id.replace(/^(director-|craft:)/,'')
  return Object.prototype.hasOwnProperty.call(demos,key)?<Player key={key} id={key} detail={detail} label={label}/>:null
}
