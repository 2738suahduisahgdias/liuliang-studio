import {BufferTarget,CanvasSource,Mp4OutputFormat,Output,canEncodeVideo} from 'mediabunny'
import {draw} from './draw'
import {dimensions,options,palettes,spec,type FxOptions} from './options'

const colors=['accent','secondary','ink','bg'] as const
export function mountEditor(root:HTMLElement,code:string,start:Partial<FxOptions>,html:(p:FxOptions)=>string,apply?:(p:FxOptions)=>void,shot?:number){
 const {row,label,min,max,hint}=spec(code)
 const name=row.id+'-'+row.name
 let p=options(code,start),time=.63,anim=0,startAt=0,cancel=false,closed=false
 const btn=(key:string,text:string)=>'<button type="button" data-cmd="'+key+'">'+text+'</button>'
 root.innerHTML=`<div class="rfx" data-code="${code}"><div class="rf-stage"><div class="rf-canvas"><canvas aria-label="实时特效预览"></canvas></div>
 <div class="rf-bar">${btn('play','播放')}<input aria-label="定位帧" type="range" min="0" step="1" name="seek"><span></span></div>
 <div class="rf-line">${btn('first','回到开头')}${btn('still','当前帧 PNG')}<small>30 帧/秒 · 无声</small></div></div>
 <div><fieldset>
 <div class="rf-line"><strong>工程 ${code}　${row.group}</strong>${btn('reset','恢复默认')}</div>
 <label>主标题 · 用 | 换行<input name="title" maxlength="72" placeholder="可留空"></label>
 <label>字幕<input name="subtitle" maxlength="72" placeholder="可留空"></label>
 <label>场景数据<input name="data" maxlength="420" autocomplete="off"><small>${hint}</small></label>
 <div class="rf-grid"><label>${label}<input type="number" name="amount" min="${min}" max="${max}" step="1"></label>
 <label>时长（秒）<input type="number" min="0.5" max="30" step="0.01" name="seconds"></label>
 <label>强度<input type="number" min="0.3" max="2" step="0.1" name="intensity"></label>
 <label>随机种子<input type="number" min="1" max="99999" name="seed"></label></div>
 <div class="rf-line"><span>画幅</span>${['9:16','16:9','1:1'].map(v=>btn(v,v)).join('')}</div>
 <div class="rf-line"><span>短边</span>${btn('540','540 px')}${btn('1080','1080 px')}</div>
 <div class="rf-line"><span>配色</span>${btn('p0','星夜')}${btn('p1','晴空')}${btn('p2','晚霞')}${btn('alpha','透明底')}</div>
 <div class="rf-grid rf-colors">${colors.map((k,i)=>'<label>'+['主色','辅色','文字','背景'][i]+'<input name="'+k+'" maxlength="7"></label>').join('')}</div>
 <small>透明底用于 PNG 和分镜叠加。MP4 使用背景色。场景数字为示例，制作前请核对。</small>
 </fieldset>
 <div class="rf-line rf-export">${apply?btn('apply','用于第 '+String(shot).padStart(2,'0')+' 镜'):''}${btn('mp4','渲染 MP4')}${btn('save','保存独立工程')}${btn('json','参数 JSON')}${btn('load','导入参数')}<input type="file" name="load" accept=".json" hidden>${btn('cancel','停止渲染')}</div>
 <output aria-live="polite"></output></div></div>`
 const find=<T extends HTMLElement=HTMLElement>(selector:string)=>root.querySelector(selector) as T
 const input=(k:string)=>find<HTMLInputElement>('[name="'+k+'"]')
 const button=(k:string)=>find<HTMLButtonElement>('[data-cmd="'+k+'"]')
 const canvas=find<HTMLCanvasElement>('canvas'),c=canvas.getContext('2d')
 const seek=input('seek'),message=find('output'),fields=find<HTMLFieldSetElement>('fieldset')
 button('cancel').hidden=true
 button('mp4').className='rf-primary'
 if(apply)button('apply').className='rf-primary'
 const width=()=>dimensions(p).join(' × ')
 function paint(){
   const [w,h]=dimensions(p)
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   const i=Math.round(time*(p.frames-1))
   if(c)draw(c,code,i/(p.frames-1),w,h,p)
   seek.max=String(p.frames-1);seek.value=String(i)
   find('.rf-bar span').textContent=(i+1)+' / '+p.frames
 }
 function update(){
   for(const k of ['title','subtitle','data','amount','intensity','seed',...colors] as const)input(k).value=String(p[k])
   input('seconds').value=String(Number((p.frames/30).toFixed(2)))
   for(const key of ['9:16','16:9','1:1','540','1080','alpha','p0','p1','p2']){
     const on=key==='alpha'?p.transparent:key.startsWith('p')?colors.every(k=>p[k]===palettes[+key.slice(1)][k]):key===p.ratio||key===String(p.size)
     button(key).setAttribute('aria-pressed',String(on))
   }
   for(const k of colors){input(k).style.borderBottom='3px solid '+p[k];input(k).removeAttribute('aria-invalid')}
   message.textContent=width()+' · '+p.frames+' 帧　'+row.id
   paint()
 }
 function stop(){cancelAnimationFrame(anim);anim=0;button('play').textContent='播放'}
 function step(ts:number){
   time=Math.max(0,(ts-startAt)*.03/(p.frames-1))%1
   paint();anim=requestAnimationFrame(step)
 }
 function download(blob:Blob,suffix:string){
   const link=document.createElement('a')
   link.href=URL.createObjectURL(blob);link.download=name+suffix;link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }
 const events=new window.AbortController()
 fields.addEventListener('input',e=>{
   const el=e.target as HTMLInputElement
   const k=el.name
   if(!k)return
   if(colors.some(a=>a===k)){
     const ok=/^#[0-9a-f]{6}$/i.test(el.value)
     el.setAttribute('aria-invalid',String(!ok))
     if(!ok){message.textContent='请输入 # 加六位十六进制色值';return}
   }
   if(k==='seconds')stop()
   p=options(code,{...p,...(k==='seconds'?{frames:el.valueAsNumber*30}:{[k]:el.type==='number'?el.valueAsNumber:el.value})})
   paint()
 },{signal:events.signal})
 fields.addEventListener('change',update,{signal:events.signal})
 seek.oninput=()=>{stop();time=+seek.value/(p.frames-1);paint()}
 button('play').onclick=()=>{
   if(anim)stop()
   else {button('play').textContent='暂停';startAt=performance.now()-(time===1?0:time)*(p.frames-1)/.03;anim=requestAnimationFrame(step)}
 }
 button('first').onclick=()=>{stop();time=0;paint()}
 button('reset').onclick=()=>{stop();time=.63;p=options(code);update()}
 for(const v of ['9:16','16:9','1:1'])button(v).onclick=()=>{p.ratio=v;update()}
 for(const v of ['540','1080'])button(v).onclick=()=>{p.size=Number(v);update()}
 palettes.forEach((val,i)=>{button('p'+i).onclick=()=>{Object.assign(p,val);update()}})
 button('alpha').onclick=()=>{p.transparent=!p.transparent;update()}
 button('still').onclick=()=>canvas.toBlob(b=>{if(b)download(b,'-帧'+(+seek.value+1)+'.png')})
 button('save').onclick=()=>download(new Blob([html(p)],{type:'text/html;charset=utf-8'}),'.html')
 button('json').onclick=()=>download(new Blob([JSON.stringify({version:1,id:row.id,params:p},null,2)],{type:'application/json'}),'.json')
 button('load').onclick=()=>input('load').click()
 input('load').onchange=async()=>{
   const file=input('load').files?.[0]
   if(!file)return
   try{
     if(file.size>32000)throw Error()
     const saved=JSON.parse(await file.text())
     if(saved.id!==row.id||saved.version!==1||!saved.params||typeof saved.params!=='object')throw Error()
     if(!closed&&!fields.disabled){stop();p=options(code,saved.params);time=.63;update()}
   }catch{message.textContent='请选择本工程导出的参数 JSON'}
   input('load').value=''
 }
 if(apply)button('apply').onclick=()=>{apply({...p});message.textContent='参数已写入第 '+shot+' 镜，渲染时适配镜头时长与画幅。'}
 button('cancel').onclick=()=>{cancel=true}
 button('mp4').onclick=async()=>{
   stop();cancel=false
   const settings={...p,transparent:false}
   const {frames}=settings
   const work=document.createElement('canvas')
   const [w,h]=dimensions(settings)
   work.width=w;work.height=h
   const context=work.getContext('2d')!
   const bitrate=settings.size===540?5200000:14000000
   button('load').disabled=button('mp4').disabled=fields.disabled=true;button('cancel').hidden=false
   let output:Output|undefined
   try{
     if(typeof VideoEncoder==='undefined'||!await canEncodeVideo('avc',{width:w,height:h,bitrate,frameRate:30}))throw Error('请用支持 H.264 编码的桌面版 Chrome 打开独立工程。')
     const target=new BufferTarget()
     output=new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target})
     const source=new CanvasSource(work,{codec:'avc',bitrate,keyFrameInterval:1,latencyMode:'quality'})
     output.addVideoTrack(source,{frameRate:30})
     await output.start()
     for(let i=0;i<frames;i++){
       if(cancel||closed){await output.cancel();message.textContent='已停止渲染';return}
       draw(context,code,i/(frames-1),w,h,settings)
       await source.add(i/30,1/30)
       if(i%4===0)message.textContent='正在渲染 '+(i+1)+' / '+frames+' 帧'
     }
     source.close();await output.finalize()
     if(!target.buffer?.byteLength)throw Error('导出为空')
     if(!closed&&!cancel){download(new Blob([target.buffer],{type:'video/mp4'}),'.mp4');message.textContent='已渲染 '+frames+' 帧 · '+width()}
   }catch(err){
     await output?.cancel().catch(()=>{})
     message.textContent='渲染失败　'+String(err)
   }finally{button('load').disabled=button('mp4').disabled=fields.disabled=false;button('cancel').hidden=true}
 }
 update()
 return ()=>{closed=true;stop();events.abort();root.replaceChildren()}
}
