// Audio and cuts stay local. An optional decision hook receives timing labels only.
(() => {
'use strict';
const frame=.02, maxCuts=59, MiB=1024*1024;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const stamp=t=>{
 const cs=Math.round(t*100);
 return String(Math.floor(cs/6000)).padStart(2,'0')+':'+(cs%6000/100).toFixed(2).padStart(5,'0')
};

// Large camera files need only their sound track. Repack the audio chunks of
// a conventional MP4/MOV into a Blob of slices without reading the video data.
async function soundTrack(file,check){
 const str=(v,i)=>String.fromCharCode(...new Uint8Array(v.buffer,i,4));
 const wide=(v,i)=>v.getUint32(i)*4294967296+v.getUint32(i+4);
 const need=ok=>{if(!ok)throw Error('无法单独提取原声，请用含立体声 AAC 的 MP4 或 MOV，或保留整条剪辑。')};
 let head,view;
 for(let i=0,n=0;i+8<=file.size&&n++<128;){
  check();
  const h=new DataView(await file.slice(i,i+16).arrayBuffer()),kind=str(h,4);
  const size=h.getUint32(0)===1?wide(h,8):h.getUint32(0);
  need(size>=8&&i+size<=file.size&&kind!=='moof');
  if(kind==='ftyp'&&size<=4096)head=file.slice(i,i+size);
  if(kind==='moov'){
   need(size<32*MiB&&h.getUint32(0)!==1);
   view=new DataView(await file.slice(i,i+size).arrayBuffer());break
  }
  i+=size
 }
 need(view&&head);
 const u=i=>view.getUint32(i),kind=i=>str(view,i+4);
 function children(box){
  const result=[],end=box+u(box);
  for(let i=box+8;i+8<=end;i+=u(i)){
   need(u(i)>=8&&i+u(i)<=end&&end<=view.byteLength&&result.length<2048);
   result.push(i)
  }
  return result
 }
 const find=(box,name)=>children(box).find(i=>kind(i)===name);
 const sound=[];
 for(const track of children(0).filter(i=>kind(i)==='trak')){
  const media=find(track,'mdia'),handler=media&&find(media,'hdlr');
  if(handler&&str(view,handler+16)==='soun'){
   const minf=find(media,'minf'),table=minf&&find(minf,'stbl');
   const stsd=table&&find(table,'stsd');
   // In a QuickTime audio sample entry, the channel count follows the
   // version, revision and vendor fields. Prefer the ordinary stereo mix
   // when iPhone writes a second, spatial APAC rendering of the same take.
   const entry=stsd&&u(stsd)>=44&&u(stsd+12)===1?stsd+16:0;
   const stereo=entry&&u(entry)>=28&&u(entry)<=u(stsd)-16&&kind(entry)==='mp4a'&&view.getUint16(entry+24)===2;
   sound.push({track,table,stereo})
  }else view.setUint32(track+4,0x66726565) // free
 }
 const stereo=sound.filter(s=>s.stereo);
 const selected=sound.length===1?sound[0]:stereo.length===1?stereo[0]:null;
 need(selected?.table);
 const {table}=selected;
 for(const s of sound)if(s!==selected)view.setUint32(s.track+4,0x66726565);
 const offs=find(table,'stco')||find(table,'co64'),map=find(table,'stsc'),sizes=find(table,'stsz');
 need(offs&&map&&sizes);
 const width=kind(offs)==='co64'?8:4,count=u(offs+12),runs=u(map+12),unit=u(sizes+12),samples=u(sizes+16);
 need(count&&count<=100000&&runs&&u(map+16)===1&&count*width+16<=u(offs)&&runs*12+16<=u(map));
 need(samples&&samples<=6000000&&(unit||samples*4+20<=u(sizes)));
 const parts=[],mdat=new DataView(new ArrayBuffer(8));
 let pos=0,bytes=0,run=0;
 for(let j=0;j<count;j++){
  if(j%1024===0){await tick();check()}
  if(run+1<runs&&u(map+16+(run+1)*12)===j+1)run++;
  const n=u(map+20+12*run),at=offs+16+j*width,start=width===4?u(at):wide(view,at);
  need(n&&n<=samples-pos);
  let len=unit*n;
  if(!unit)for(let k=0;k<n;k++)len+=u(sizes+20+(pos+k)*4);
  need(len>0&&start+len<=file.size&&bytes+len<=160*MiB);
  if(width===8)view.setUint32(at,0);
  view.setUint32(at+width-4,head.size+view.byteLength+8+bytes);
  parts.push(file.slice(start,start+len));pos+=n;bytes+=len
 }
 need(pos===samples);
 mdat.setUint32(0,bytes+8);mdat.setUint32(4,0x6d646174);
 return new Blob([head,view,mdat,...parts],{type:'audio/mp4'})
}

// The timeline also needs sound-only decoding for large camera originals.
window.llExtractSoundTrack=soundTrack;

// Loudest-channel RMS in 20 ms frames. A quiet word on either side of a
// stereo interview must not disappear just because the other mic is silent.
async function scan(buffer,check,progress,pace){
 const [minimum,margin]=({short:[.68,.16],calm:[1.3,.32]})[pace]||[.9,.22];
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
 const step=Math.round(buffer.sampleRate*frame),levels=new Float32Array(Math.ceil(buffer.length/step));
 for(let k=0;k<levels.length;k++){
  if(k%1024===0){check();progress(k/levels.length);await tick()}
  const a=k*step,b=Math.min(buffer.length,a+step);
  let high=0;
  for(const ch of channels){
   let s=0;
   for(let j=a;j<b;j++)s+=ch[j]*ch[j];
   high=Math.max(high,s)
  }
  levels[k]=10*Math.log10(high/(b-a)+1e-12)
 }
 check();
 const sorted=levels.slice().sort(),loud=sorted[Math.floor(levels.length*.96)],floor=sorted[Math.floor(levels.length*.09)];
 const gate=Math.min(-42,loud-24,Math.max(floor+7,loud-34));
 const gaps=[];
 if(loud>-55)for(let i=0;i<levels.length;){
  if(levels[i]>gate){i++;continue}
  const a=i;
  while(i<levels.length&&levels[i]<=gate)i++;
  // Leave the opening, ending and ordinary breaths untouched.
  if(a===0||i===levels.length||i-a<Math.round(minimum/frame))continue;
  const audible=(l,r)=>levels.subarray(l,r).filter(x=>x>gate+5).length>=5;
  if(!audible(Math.max(0,a-50),a)||!audible(i,i+50))continue;
  gaps.push({a:+(a*frame+margin).toFixed(3),b:+(i*frame-margin).toFixed(3),use:true})
 }
 const total=gaps.length;
 if(total>maxCuts)gaps.sort((x,y)=>(y.b-y.a)-(x.b-x.a)).splice(maxCuts);
 return {levels,total,gaps:gaps.sort((x,y)=>x.a-y.a)}
}
function ranges(gaps,duration){
 const cuts=[];let pos=0;
 for(const g of gaps)if(g.use){cuts.push([pos,g.a]);pos=g.b}
 if(duration>pos)cuts.push([pos,duration]);
 return cuts
}

window.llVoiceClean=async function(file,{direct=false,pace="natural",decide}={}){
 if(!file||document.querySelector('#llVoiceClean[open]'))return;
 const box=document.createElement('dialog');
 box.id='llVoiceClean';box.setAttribute('aria-labelledby','vcTitle');
 box.innerHTML=`<div class="vc-head"><div><h3 id="vcTitle">口播净剪</h3><small></small></div><button class="close" aria-label="取消并关闭">×</button></div>
 <div class="vc-content">
 <strong role="status"></strong><progress aria-label="检查原声进度" max="1"></progress>
 <canvas width="1320" height="108" hidden aria-hidden="true"></canvas>
 <p></p><div class="vc-list" hidden></div>
 <small class="vc-listen" role="status"></small></div>
 <div class="vc-bar"><button class="vc-skip">取消分析</button><button class="btn border compact vc-full" hidden>保留整条</button><button class="btn orange compact vc-go" hidden>进入剪辑</button></div>`;
 const $=s=>box.querySelector(s),msg=$('strong'),tip=$('p'),list=$('.vc-list'),bar=$('progress'),go=$('.vc-go'),wave=$('canvas');
 const vid=document.createElement('video'),url=URL.createObjectURL(file),reader=new FileReader();
 const check=()=>{if(!box.open)throw Error('已取消')};
 let duration=0,buffer,ctx,playing,sources=[],gaps=[],levels,summary='';
 $('.vc-head small').textContent=file.name;
 tip.textContent='只在本机检查音量，原片不会上传或改写。';
 msg.textContent='正在读取原片';
 document.body.append(box);box.showModal();
 function stop(){
  if(playing){playing.textContent=playing.dataset.title;playing.removeAttribute('aria-pressed');playing=null}
  sources.forEach(s=>{s.onended=null;s.stop()});sources=[];
  $('.vc-listen').textContent=''
 }
 const close=()=>box.close();
 $('.close').onclick=$('.vc-skip').onclick=close;
 box.onclose=()=>{
  stop();reader.abort();ctx?.close().catch(()=>{});buffer=null;
  vid.removeAttribute('src');vid.load();URL.revokeObjectURL(url);box.remove()
 };
 function open(selected){
  const autoCuts=ranges(selected,duration);
  stop();close();launch(2,'none',{files:[file],autoCuts,cleanSpeech:true,firstCut:direct,pace,summary})
 }
 $('.vc-full').onclick=()=>open([]);
 go.onclick=()=>open(gaps);
 async function play(btn,g,trim){
  const current=playing===btn;stop();if(current)return;
  playing=btn;btn.textContent='停止';btn.setAttribute('aria-pressed','true');
  try{
   ctx??=new AudioContext();await ctx.resume();
   if(!box.open||playing!==btn)return;
   const start=Math.max(0,g.a-1.45),end=Math.min(buffer.duration,g.b+1.45);
   let at=ctx.currentTime+.03;
   for(const [a,b] of trim?[[start,g.a],[g.b,end]]:[[start,end]]){
    const s=ctx.createBufferSource(),f=ctx.createGain();s.buffer=buffer;
    // Ease only the audition edges. Source samples and editor trim points stay intact.
    f.gain.setValueAtTime(0,at).linearRampToValueAtTime(1,at+.003)
     .setValueAtTime(1,at+b-a-.003).linearRampToValueAtTime(0,at+b-a);
    s.connect(f);f.connect(ctx.destination);s.start(at,a,b-a);
    at+=b-a;sources.push(s)
   }
   sources.at(-1).onended=stop
  }catch{
   if(!box.open||playing!==btn)return;
   stop();$('.vc-listen').textContent='试听未能播放，可保留原片进入剪辑。'
  }
 }
 function update(){
  const keep=ranges(gaps,duration),seconds=keep.reduce((n,[a,b])=>n+b-a,0),count=keep.length-1;
  msg.textContent=`缩短 ${count} 处停顿 · 节省 ${(duration-seconds).toFixed(2)} 秒`;
  go.textContent=count?'采用净剪 · '+stamp(seconds):'整条进入剪辑';
  $('.vc-full').hidden=!count;
  const g=wave.getContext('2d'),w=wave.width,h=wave.height;
  g.clearRect(0,0,w,h);g.fillStyle=getComputedStyle(box).color;
  const stride=levels.length*4/w;
  for(let x=0;x<w;x+=4){
   let v=-100;
   for(let i=Math.floor(x*stride/4);i<(x+4)*stride/4&&i<levels.length;i++)v=Math.max(v,levels[i]);
   const size=Math.max(4,Math.min(h,(v+64)*h/64));
   g.fillRect(x,(h-size)/2,2,size)
  }
  g.fillStyle='#ef8733';
  for(const gap of gaps)if(gap.use)g.fillRect(gap.a*w/duration,0,Math.max(4,(gap.b-gap.a)*w/duration),h)
 }
 function show(){
  list.hidden=wave.hidden=false;
  for(const [i,g] of gaps.entries()){
   const row=document.createElement('div');
   row.innerHTML='<div><b></b><small></small></div><button>听原声</button><button>听剪口</button><button>恢复</button>';
   const [before,after,toggle]=row.querySelectorAll('button');
   row.querySelector('b').textContent=stamp(g.a)+' – '+stamp(g.b);
   for(const btn of [before,after]){
    btn.dataset.title=btn.textContent;btn.onclick=()=>play(btn,g,btn===after)
   }
   function sync(){
    row.dataset.keep=String(!g.use);
    row.querySelector('small').textContent=g.use?'删去 '+(g.b-g.a).toFixed(2)+' 秒':'已恢复原声';
    toggle.textContent=g.use?'恢复':'缩短';
    row.setAttribute('role','group');row.setAttribute('aria-label','第 '+(i+1)+' 处停顿')
   }
   toggle.onclick=()=>{stop();g.use=!g.use;sync();update()};
   sync();list.append(row)
  }
  update()
 }
 try{
  await new Promise((resolve,reject)=>{
   const fail=()=>reject(Error('无法读取视频，请检查浏览器是否支持该格式。'));
   const timeout=setTimeout(fail,15000);
   vid.onloadedmetadata=()=>{
    clearTimeout(timeout);
    if(!vid.videoWidth||!Number.isFinite(vid.duration)||vid.duration<=0)return fail();
    duration=vid.duration;resolve()
   };
   vid.onerror=()=>{clearTimeout(timeout);fail()};
   vid.preload='metadata';vid.src=url
  });
  check();
  if(duration>1800)throw Error('超过 30 分钟的原片可直接进入剪辑，手动调整剪点。');
  msg.textContent='正在提取原声';
  let audio=file;
  if(file.size>96*MiB)audio=await soundTrack(file,check);
  else if(/\.(mp4|mov|m4v)$/i.test(file.name)){
   try{audio=await soundTrack(file,check)}catch{check()} // Preserve small formats the browser decodes natively.
  }
  check();
  const bytes=await new Promise((resolve,reject)=>{
   reader.onprogress=e=>{if(e.lengthComputable)bar.value=.45*e.loaded/e.total};
   reader.onabort=reader.onerror=()=>reject(Error('无法读取文件，请重新选择。'));
   reader.onload=()=>resolve(reader.result);reader.readAsArrayBuffer(audio)
  });
  check();msg.textContent='正在解码原声';bar.removeAttribute('value');
  buffer=await new OfflineAudioContext(2,1,16000).decodeAudioData(bytes);
  check();
  if(Math.abs(buffer.duration-duration)>.15)throw Error('音画时长不一致，已保留整条。请先核对原声。');
  msg.textContent='正在检查停顿';
  const data=await scan(buffer,check,p=>{bar.value=.5+p*.5},pace);
  check();({levels,gaps}=data);
  if(direct){
   if(gaps.length&&typeof decide==='function'){
    msg.textContent='正在核对停顿和剪口';
    const candidates=gaps.map((g,i)=>({id:i+1,start:g.a,seconds:Math.round((g.b-g.a)*1000)/1000,source:1,label:'低音量停顿'}));
    const decision=await decide({candidates});
    check();
    if(!Array.isArray(decision?.picks)){
     gaps.forEach(g=>g.use=false);
     summary=(decision?.reason||'AI 选择未完成。')+'已保留整条原片。'
    }else{
     const selected=new Set(Array.isArray(decision.picks)?decision.picks.filter(i=>Number.isInteger(i)&&i>=1&&i<=gaps.length):[]);
     gaps.forEach((g,i)=>{g.use=selected.has(i+1)});
     if(typeof decision.summary==='string')summary=decision.summary.slice(0,500)
    }
   }
   open(gaps);return
  }
  if(gaps.length){
   tip.textContent=(data.total>maxCuts?'已选最长的 59 处。':'')+(pace==='short'?'缩短 0.68 秒以上的停顿，两侧各留 0.16 秒。':pace==='calm'?'缩短 1.3 秒以上的停顿，两侧各留 0.32 秒。':'缩短 0.9 秒以上的停顿，两侧各留 0.22 秒。')+'橙色为拟删范围。';
   show()
  }else{
   msg.textContent='未找到适合缩短的停顿';
   tip.textContent='保留整条原声。音量分析不会判断口误和重说，可进入剪辑手动分割。'
  }
 }catch(e){
  if(!box.open)return;
  gaps=[];list.hidden=wave.hidden=$('.vc-full').hidden=true;
  msg.textContent='未剪去任何内容';
  tip.textContent=/[\u4e00-\u9fff]/.test(e.message)?e.message:'没有可解码的原声，或浏览器不支持该音轨。可先打开原片检查。'
 }
 bar.hidden=true;go.hidden=false;
 if(!gaps.length)go.textContent='保留整条进入剪辑';
 $('.vc-skip').textContent='取消'
};
})();
