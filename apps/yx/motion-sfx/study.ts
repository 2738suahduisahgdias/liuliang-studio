import envelope from './zoom-envelope.json'
import audio from './audio.json'

const {seconds, sync, duck} = audio['move-zoom-in']
const gold='#ffd350', purple='#ae9aff', orange='#ff914f', white='#fff9e8', muted='#bcb9ce', ink='#10111a'
const ratio=(x:number,a:number,b:number)=>Math.min(1,Math.max(0,(x-a)/(b-a)))
function ease(x:number,a:number,b:number){
  const u=ratio(x,a,b)
  return u*u*(3-2*u)
}

export function study(c:CanvasRenderingContext2D,id:string,t:number,label:string){
  function box(x:number,y:number,w:number,h:number,r:number,fill:string,stroke=''){
    c.beginPath()
    c.roundRect(x,y,w,h,r)
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.lineWidth=2;c.strokeStyle=stroke;c.stroke()}
  }
  function text(s:string,x:number,y:number,size:number,color:string,width=820,
                align:CanvasTextAlign='center',mono=false){
    c.font=mono?'600 '+size+'px Menlo, monospace':'900 '+size+'px "Arial Black", "PingFang SC", sans-serif'
    c.textAlign=align
    c.textBaseline='middle'
    c.fillStyle=color
    c.fillText(s,x,y,width)
  }
  // 音效包原始推进声每个采样段的峰值。播放线和提示数字共享同一时间。
  function wave(progress:number,color:string,y:number,height:number,scale=1){
    const w=790,step=w/envelope.length
    envelope.forEach((v,i)=>{
      const h=3+.01*v*height*scale
      c.fillStyle=i/envelope.length<progress?color:'#515266'
      c.fillRect(85+i*step,y-h/2,step*.73,h)
    })
  }
  if(id==='inspect'){
    const f=t*101
    c.save()
    c.translate(970*(1-ease(f,0,11)),0)
    text(label||'一个音效，一份使用说明',480,76,48,white)
    box(65,145,830,348,18,'#101119','#50505f')
    const rows=[
      ['id','move-zoom-in','镜头推进'],['use_for','Push in','适用场景'],
      ['duration',seconds+' s','文件时长'],['under_voiceover_db',duck+' dB','旁白避让'],['sync.at',sync+' s','同步点']
    ]
    const step=Math.max(0,(f-11)/17)
    const i=Math.min(4,Math.floor(step))
    const pos=i+(i<4?ease(step-i,.72,1):0)
    box(80,161+pos*65,800,56,9,'#322e48')
    rows.forEach(([key,value,hint],j)=>{
      const y=189+j*65
      text(key,104,y,20,purple,285,'left',true)
      text(value,417,y,23,white,214,'left',true)
      const active=Math.abs(j-pos)<.5
      if(active)box(711,y-22,148,44,22,gold)
      text(hint,785,y,23,active?ink:muted,134)
    })
    c.restore()
    return
  }
  if(id==='focus'){
    const p=ease(t*33,4,21)
    for(let i=0;i<8;i++){
      const w=864*(1+1.48*p)*.74**i
      if(w<380||w>1070)continue
      c.globalAlpha=Math.min(1,(1070-w)/170,(w-380)/140)
      box(480-w/2,239-w*.245,w,w*.49,35,'',i%2?purple:'#8d88a0')
    }
    c.globalAlpha=1
    const w=392+95*p
    box(480-w/2,239-w*.19,w,w*.38,17,ink,gold)
    text(label||'镜头推进',480,214,50+p*10,gold,w-54)
    text('PUSH  IN',480,287,20,white,320,'center',true)
    wave(ratio(33*t,6.33,23.31),purple,466,65)
    return
  }
  if(id==='stats'){
    const f=t*43
    text(label||'镜头推进',480,79,48,white)
    wave(ease(f,0,36),gold,219,153)
    const stats=[['文件时长',seconds+' s',gold],['旁白避让','−'+Math.abs(duck)+' dB',orange],['同步点',sync+' s',purple]]
    stats.forEach(([name,value,color],i)=>{
      const x=210+270*i,y=342+212*(1-ease(f,1+i*3,10+i*3))
      box(x-126,y,252,130,14,ink,color)
      text(name,x,y+38,23,white)
      text(value,x,y+86,38,color,227)
    })
    return
  }
  const gain=id==='gain', marker=id==='sync'
  const f=t*(gain?28:41)
  const start=gain?1:marker?12:1
  const playhead=ratio(f,start,start+(gain?18.6:seconds*30))
  const progress=marker?playhead:ease(playhead,0,1)
  const color=gain?orange:marker?purple:gold
  text(label||(gain?'和旁白重叠时':marker?'对准镜头落定的瞬间':'音效文件时长'),480,78,44,white)
  const value=gain?'−'+Math.abs(duck*progress).toFixed(1)+' dB':(marker?sync:seconds*progress).toFixed(3)+' s'
  text(value,480,197,96,color)
  box(56,290,848,182,15,ink,'#464751')
  for(let i=0;i<=40;i++){
    c.fillStyle='#878594'
    c.fillRect(85+i*19.75,301,1.5,i%5?6:13)
  }
  wave(progress,color,388,126,gain?10**(duck*progress/20):1)
  c.fillStyle=white
  c.fillRect(84+790*progress,299,2.7,162)
  if(marker){
    const x=85+790*sync/seconds
    c.fillStyle=gold
    c.fillRect(x-2,291,4,180)
    c.beginPath();c.moveTo(x-11,291);c.lineTo(x+11,291);c.lineTo(x,306);c.fill()
    if(playhead*seconds>=sync){
      box(x-145,309,131,43,22,gold)
      text('已对齐',x-79,330,23,ink)
    }
  }
}
