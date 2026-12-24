/* 旅行选镜。原 File 在浏览器抽帧、试听和试剪。本机节奏编排只接收编号和时间范围。 */
(() => {
'use strict';
const make = tag => document.createElement(tag);
const ms = n => Math.round(n * 1000) / 1000;
const clock = t => {
  const n = Math.round(t * 100);
  return String(Math.floor(n / 6000)).padStart(2, '0') + ':' + ((n % 6000) / 100).toFixed(2).padStart(5, '0');
};
const range = c => clock(c.start) + ' – ' + clock(c.start + c.seconds);
function release(v) {
  v.pause();
  v.removeAttribute('src');
  v.load();
}
function wait(v, event, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(fail, 10000);
    function finish(ok) {
      clearTimeout(timer);
      signal.removeEventListener('abort', fail);
      v.removeEventListener('error', fail);
      v.removeEventListener(event, ready);
      if (ok) resolve();
      else reject(Error('无法读取画面，请检查文件，或使用 H.264 编码的 MP4。'));
    }
    function fail() { finish(false) }
    function ready() { finish(true) }
    if (signal.aborted || v.error) return fail();
    v.addEventListener(event, ready);
    v.addEventListener('error', fail);
    signal.addEventListener('abort', fail, {once: true});
  });
}

// Inspect just the ISO-BMFF box headers, never buffer the video. Unknown/malformed
// containers remain unconfirmed, an empty webkitAudioDecodedByteCount isn't proof.
async function audioTrack(file, v={}, signal=new AbortController().signal) {
  if(v.audioTracks?.length || v.webkitAudioDecodedByteCount>0 || v.mozHasAudio===true)return 'yes';
  try {
    let count=0;
    const tag=(view,at)=>String.fromCharCode(...new Uint8Array(view.buffer,at,4));
    async function inspect(start,end,level){
      let visited=false;
      for(let p=start;p+8<=end;){
        if(signal.aborted||++count>300)return 'unknown';
        const h=new DataView(await file.slice(p,p+32).arrayBuffer());
        const kind=tag(h,4), short=h.getUint32(0), header=short===1?16:8;
        const size=short===1?h.getUint32(8)*4294967296+h.getUint32(12):short||end-p;
        if(size<header||p+size>end)return 'unknown';
        if(kind===['moov','trak','mdia'][level]){
          const sub=await inspect(p+header,p+size,level+1);
          if(level===0||sub!=='no')return sub;
          visited=true;
        }
        if(level===3&&kind==='hdlr'&&size>=header+12)return tag(h,header+8)==='soun'?'yes':'no';
        p+=size;
      }
      return visited?'no':'unknown';
    }
    return await inspect(0,file.size,0)
  }catch{return 'unknown'}
}

window.llInspectAudioTrack=audioTrack;

const audioLabels={yes:'有音轨 · 保留原声',no:'无音轨 · 仅画面',unknown:'音轨未确认 · 请试听'};
const keyOf=name=>name.normalize('NFC').toLowerCase();
const soundKey=text=>keyOf(text).replace(/[\s\p{P}]+/gu,'').replaceAll('鸟鸣','鸟叫').replaceAll('大笑','笑声').replaceAll('入水声','水花声');
const byTime=(a,b)=>a.start-b.start||a.end-b.end;
function within(promise,timeout,signal){
  return new Promise((resolve,reject)=>{
    function done(cb,value){clearTimeout(timer);signal.removeEventListener('abort',cancel);cb(value)}
    function cancel(){done(reject,Error('镜寻未响应'))}
    const timer=setTimeout(cancel,timeout);
    signal.addEventListener('abort',cancel,{once:true});
    promise.then(x=>done(resolve,x),e=>done(reject,e));
    if(signal.aborted)cancel();
  })
}

// Collect only timestamped evidence for the actual selection. A keyword lookup
// below verifies the current catalog ID before we use a historical scan.
function collectIndex(jobs,names){
  const byId=new Map();
  for(const job of jobs){
    for(const s of job.sources||[]){
      const name=keyOf(s.name);
      if(!names.has(name))continue;
      const rec=byId.get(s.id)||{name,scanId:job.id,hits:new Map(),picks:[],regions:[]};
      const picks=(job.candidates||[]).filter(c=>c.id===s.id);
      for(const field of ['speech','events']){
        const entries=s.audio?.[field]||picks.flatMap(c=>c[field]||[]);
        for(const e of entries){
          const text=(e.text||e.label||'').trim();
          if(!text||!Number.isFinite(e.start+e.end)||e.start<0||e.end<=e.start)continue;
          const hit={start:e.start,end:e.end,text,speech:field==='speech',peak:e.peak,confidence:e.confidence};
          rec.hits.set([hit.start,hit.end,hit.text].join('|'),hit);
        }
      }
      rec.regions.push([s.start,s.end]);
      for(const pick of picks){
        if(!rec.picks.some(c=>Math.abs(pick.start-c.start)<.18))rec.picks.push(pick)
      }
      byId.set(s.id,rec);
    }
  }
  return byId
}
async function readIndex(files,signal){
  const names=new Set(files.map(f=>keyOf(f.name)));
  const {items}=await window.llTripIndex('jx-history');
  const scans=items.filter(s=>s.state==='done'&&s.kind==='scan').slice(0,8);
  const jobs=[];
  for(let i=0;i<scans.length&&!signal.aborted;i+=3){
    const part=await Promise.all(scans.slice(i,i+3).map(s=>window.llTripIndex('jx-status',{id:s.id}).catch(()=>null)));
    jobs.push(...part.filter(Boolean));
  }
  if(scans.length&&!jobs.length)throw Error('镜寻任务不可用');
  // A cold 镜寻 catalog takes several seconds to rebuild. Prime it while
  // sampling frames. Reuse one lookup for each unique name in this batch.
  const index=collectIndex(jobs,names);
  const pending=new Map();
  let previous=Promise.resolve();
  for(const file of files){
    const name=keyOf(file.name);
    if(![...index.values()].some(x=>x.name===name)||files.filter(f=>keyOf(f.name)===name).length!==1)continue;
    const lookup=previous.then(async()=>{
      if(signal.aborted)return null;
      try{return await window.llTripIndex('jx-search',{mode:'keyword',query:file.name,limit:60})}
      catch{return null}
    });
    pending.set(name,lookup);
    previous=lookup;
  }
  for(const row of index.values())row.lookup=pending.get(row.name);
  return index
}
async function matchIndex(index,file,v,signal,files){
  const name=keyOf(file.name);
  if(!index)return {note:'镜寻未连接，按画面初选'};
  const rowForName=[...index.values()].find(x=>x.name===name);
  if(!rowForName)return {note:'近期没有声音分析，按画面初选'};
  if(files.filter(f=>keyOf(f.name)===name).length>1)return {note:'本批有同名原片，按画面初选'};
  try{
    const data=await within(rowForName.lookup,45000,signal);
    if(!data)return {note:'镜寻读取失败，按画面初选'};
    const matches=data.items.filter(x=>keyOf(x.name)===name&&Math.abs(x.duration-v.duration)<.1&&
      Math.min(x.width,x.height)===Math.min(v.videoWidth,v.videoHeight)&&Math.max(x.width,x.height)===Math.max(v.videoWidth,v.videoHeight));
    if(matches.length!==1||data.total>60)return {note:'镜寻无法唯一匹配，按画面初选'};
    const row=index.get(matches[0].id);
    if(!row)return {note:'镜寻素材已变更，按画面初选'};
    const hits=[...row.hits.values()].filter(e=>e.start<v.duration&&e.end<=v.duration+.12).sort(byTime);
    if(!hits.length)return {note:'无可用声音标记，按画面初选'};
    const regions=row.regions.map(([a,b])=>clock(a)+'–'+clock(b)).join('、');
    return {hits,picks:row.picks,note:'镜寻 · 同名、时长和尺寸匹配 · 已分析 '+regions};
  }catch{return {note:'镜寻匹配超时，按画面初选'}}
}
// Only these fixed labels, never local captions, file names or recognizer text,
// may be used when sending the candidate sheet to a decision function.
const events=new Set('人声 笑声 欢呼 喊声 掌声 人群声 歌声 脚步声 狗叫 猫叫 鸟叫 虫鸣 蛙鸣 音乐 鼓声 钟声 风声 风噪 雷声 雨声 水声 瀑布声 海浪声 水花声 发动机声 车流声 汽车鸣笛 餐具声 烹饪声 烟花声 火焰声'.split(' '));
const distinct=new Set('笑声 鸟叫 掌声 欢呼 猫叫 狗叫 瀑布声 海浪声 水花声 钟声 烟花声'.split(' '));
const overlap=(a,b)=>Math.max(0,Math.min(a.start+a.seconds,b.start+b.seconds)-Math.max(a.start,b.start));
const strength=h=>(distinct.has(h.text)?4:0)+(Number.isFinite(h.confidence)?h.confidence:0);
function soundWindows(index,d){
  const picks=[],labels=new Set();
  // Keep the event itself, not a neighbouring visual highlight that only
  // touches its leading edge. Very long ambiences stay with a visual cut.
  for(const hit of [...(index.hits||[])].sort((a,b)=>strength(b)-strength(a))){
    if(hit.speech||!distinct.has(hit.text)||labels.has(hit.text)||hit.end-hit.start>8)continue;
    picks.push(around(hit,d));labels.add(hit.text);
    if(picks.length>=3)break;
  }
  for(const c of index.picks||[]){
    if(!Number.isFinite(c.start+c.end)||c.start<0||c.end>d+.1||c.end-c.start<.05)continue;
    const end=Math.min(d,c.end);
    const hits=index.hits.filter(h=>{
      if(h.speech)return h.start>=c.start&&h.end<=end;
      const overlap=Math.min(end,h.end)-Math.max(c.start,h.start);
      return h.text!=='人声'&&overlap>=Math.min(.5,(h.end-h.start)*.6);
    });
    if(!hits.length)continue;
    const evidence=[...new Set(hits.map(h=>h.speech?'“'+h.text.replace(/[,，]$/,'')+'”':h.text))].join('、');
    picks.push({start:c.start,seconds:ms(end-c.start),evidence,why:(c.why||[]).join(' · '),cutCheck:c.cutCheck});
    if(picks.length>=6)break;
  }
  if(!picks.length&&index.hits?.length){
    const focus=index.hits.find(h=>h.speech||h.text!=='人声');
    if(focus)picks.push(around(focus,d))
  }
  return picks
}
function around(hit,d){
  const seconds=ms(Math.min(d,Math.max(3.5,hit.end-hit.start+.8)));
  const start=ms(Math.min(d-seconds,Math.max(0,(hit.start+hit.end-seconds)/2)));
  return {start,seconds,why:'按声音时间点选取 · 前后留出试听余量',
    evidence:(hit.speech?'“'+hit.text+'”':hit.text)+'　'+clock(hit.start)+'–'+clock(hit.end)};
}

// 清晰度借助相邻像素的亮度梯度估算。曝光同时考虑极亮、极暗区域。
function metrics(ctx, v, previous) {
  const {width:w, height:h} = ctx.canvas;
  ctx.drawImage(v, 0, 0, w, h);
  const a = ctx.getImageData(0, 0, w, h).data, pixels = new Uint8Array(w * h);
  let light = 0, edges = 0, clipped = 0, diff = 0;
  for (let i=0; i<pixels.length; i++) {
    const j=i*4, y=pixels[i]=(54*a[j]+183*a[j+1]+19*a[j+2]) >> 8;
    light+=y;
    if (y<12 || y>244) clipped++;
    if (i%w) edges+=Math.abs(y-pixels[i-1]);
    if (i>=w) edges+=Math.abs(y-pixels[i-w]);
    if (previous) diff+=Math.abs(y-previous[i]);
  }
  const n=pixels.length;
  return {pixels, light:light/n, edges:edges/(2*n), clipped:clipped/n, diff:diff/n};
}
function grade(frames) {
  const mean = key => frames.reduce((sum,x)=>sum+x[key],0)/frames.length;
  const edge=mean('edges'), light=mean('light'), clip=mean('clipped');
  const motion=(frames[1].diff+frames[2].diff)/2;
  const stable=Math.max(0, 1-Math.max(0,Math.max(frames[1].diff,frames[2].diff)-32)/48);
  const score=0.36*Math.min(1,edge/15)+0.34*(1-clip)*(1-Math.abs(light-125)/140)
    +0.20*stable*Math.min(1,motion/10)+0.10*stable;
  const tone=light<48?'画面偏暗':light>208?'画面偏亮':clip>.35?'明暗反差大':'亮度适中';
  return {score, why:[edge>=8?'轮廓清晰':'',tone,motion<3?'变化小':motion<33?'变化适中':'变化快'].filter(Boolean).join(' · ')};
}
async function sample(file, signal, tick, index, files, onMatch) {
  const v=make('video'), src=URL.createObjectURL(file);
  v.preload='auto'; v.muted=true; v.playsInline=true;
  try {
    v.src=src;
    if (v.readyState<1) await wait(v,'loadedmetadata',signal);
    const d=Math.floor(v.duration*1000)/1000;
    if (!v.videoWidth || !v.videoHeight || !Number.isFinite(d) || d<.05) throw Error('未读到有效视频时长。');
    let audioState=await audioTrack(file,v,signal);
    const evidence=audioState==='no'?Promise.resolve({note:'按画面初选'}):
      index.then(data=>signal.aborted?{}:matchIndex(data,file,v,signal,files));
    const canvas=make('canvas'), scale=224/Math.max(v.videoWidth,v.videoHeight);
    canvas.width=Math.max(1,Math.round(v.videoWidth*scale));
    canvas.height=Math.max(1,Math.round(v.videoHeight*scale));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if (!ctx) throw Error('浏览器无法采样，可直接打开原片。');
    const seconds=ms(Math.min(d,Math.max(2.5,Math.min(5,d/3))));
    const n=d===seconds?1:Math.min(9,Math.max(3,Math.ceil(d/6)));
    const choices=[];
    for (let i=0; i<n; i++) {
      const start=n===1?0:ms(i*(d-seconds)/(n-1)), frames=[];
      let poster;
      for (const f of [.16,.5,.84]) {
        if (signal.aborted) throw Error('已停止');
        v.currentTime=Math.min(start+f*seconds,Math.max(0,d-.04));
        if (v.seeking) await wait(v,'seeked',signal);
        if (v.readyState<2) await wait(v,'loadeddata',signal);
        frames.push(metrics(ctx,v,frames.at(-1)?.pixels));
        if (f===.5) poster=canvas.toDataURL('image/jpeg',.78);
        tick(.82*(i+frames.length/3)/n);
      }
      const quality=grade(frames);
      choices.push({start,seconds,poster,frameLabel:quality.why,...quality});
    }
    choices.sort((a,b)=>b.score-a.score);
    if(audioState==='unknown'&&(v.audioTracks?.length||v.webkitAudioDecodedByteCount>0))audioState='yes';
    if(audioState!=='no')onMatch();
    const sound=await evidence;
    if(sound.hits?.length)indexedFiles.set(file,{sound,d});
    const extras=soundWindows(sound,d);
    for (const [i,pick] of extras.entries()) {
      if(signal.aborted)throw Error('已停止');
      v.currentTime=Math.min(d-.04,pick.start+pick.seconds/2);
      if(v.seeking)await wait(v,'seeked',signal);
      if(v.readyState<2)await wait(v,'loadeddata',signal);
      const m=metrics(ctx,v);
      pick.frameLabel=[m.edges>=8?'轮廓清晰':'',m.light<48?'画面偏暗':m.light>208?'画面偏亮':m.clipped>.35?'明暗反差大':'亮度适中'].filter(Boolean).join(' · ');
      pick.score=.5*Math.min(1,m.edges/15)+.5*(1-m.clipped)*(1-Math.abs(m.light-125)/140);
      pick.poster=canvas.toDataURL('image/jpeg',.78);
      tick(.82+.18*(i+1)/extras.length);
    }
    return {choices:[...extras,...choices],d,audioState,sound};
  } finally {
    release(v); URL.revokeObjectURL(src);
  }
}

// A hit belongs to a clip only when it is actually covered by its time range.
// Spoken lines must be complete. Only a controlled vocabulary leaves this page.
function rateCandidate(row,c,required=false){
  const labels=new Set(),ids=new Set();
  let best=0;
  for(const h of row.sound.hits||[]){
    const duration=h.end-h.start,covered=overlap(c,{start:h.start,seconds:duration});
    const coverage=Math.min(1,covered/duration),complete=covered>=duration-.002;
    if(!complete&&(h.speech||coverage<.55||covered<Math.min(duration,.35)))continue;
    const label=h.speech?'完整对白':events.has(h.text)?h.text:'现场声';
    labels.add((complete?'':'部分')+label);
    if(!['人声','风噪','人群声','音乐'].includes(label)){
      ids.add([h.start,h.end,label].join('/'));
      best=Math.max(best,(distinct.has(label)?4:h.speech?1.6:1.2)*coverage+(complete ? .8 : 0)+Math.min(1,h.confidence||0)*.35)
    }
  }
  const audio=[...labels].join('、')||({yes:'有原声，未命中标记',no:'无音轨',unknown:'音轨未确认'})[row.audioState];
  const frame=(c.frameLabel||'').split(' · ').filter(t=>['轮廓清晰','画面偏暗','画面偏亮','明暗反差大','亮度适中','变化小','变化适中','变化快'].includes(t)).join('、');
  const label=[required?'指定声音':'',audio,frame,c.cutCheck?'可能截断对白':''].filter(Boolean).join(' · ');
  const score=(required?100:0)+best+(c.score||0)-(c.cutCheck ? .6 : 0);
  const part={...c};
  if(labels.size&&!part.evidence)part.evidence=audio;
  return {row,part,label,score,required,ids,source:row.source}
}
function duplicate(a,b){
  if(a.source!==b.source)return false;
  const shared=overlap(a.part,b.part);
  if(shared<=0)return false;
  return shared>=.5*Math.min(a.part.seconds,b.part.seconds)||[...a.ids].some(id=>b.ids.has(id))
}
function requestedSounds(query,rows){
  const parts=String(query||'').split(/[，、,；;\s]+/).map(soundKey).filter(Boolean);
  return [...new Set(parts.flatMap(part=>{
    // Respect an exact quoted phrase before splitting a natural request like
    // “保留鸟叫和笑声” into its two known sound categories.
    if(rows.some(r=>r.sound.hits?.some(h=>soundKey(h.text).includes(part))))return [part];
    const labels=[...events].filter(t=>part.includes(t));
    return labels.length?labels:[part]
  }))]
}
function prepareCut(rows,terms){
  const required=new Map(),missed=[];
  for(const term of terms){
    const matches=rows.flatMap(row=>(row.sound.hits||[]).filter(h=>soundKey(h.text).includes(term))
      .map(h=>({row,h,exact:soundKey(h.text)===term})));
    const match=matches.sort((a,b)=>Number(b.exact)-Number(a.exact)||strength(b.h)-strength(a.h))[0];
    if(!match){missed.push(term);continue}
    if(!required.has(match.row))required.set(match.row,new Set());
    required.get(match.row).add(match.h)
  }
  const groups=rows.map(row=>{
    const mandatory=[];
    for(const h of [...(required.get(row)||[])].sort(byTime)){
      const part=around(h,row.d),last=mandatory.at(-1);
      if(last&&last.start+last.seconds>=part.start){
        last.seconds=ms(Math.max(last.seconds,part.start+part.seconds-last.start));
        last.evidence+='、'+part.evidence;
      }else mandatory.push(part)
    }
    const ranked=row.choices.map(c=>rateCandidate(row,c)).sort((a,b)=>b.score-a.score);
    const kept=mandatory.map(c=>rateCandidate(row,c,true));
    for(const candidate of ranked)if(!kept.some(x=>duplicate(x,candidate)))kept.push(candidate);
    return kept
  });
  const local=groups.flatMap(g=>g[0].required?g.filter(c=>c.required):g.slice(0,1));
  // First reserve one recommendation for each source and every requested hit.
  const priority=local.slice().sort((a,b)=>b.score-a.score);
  const extra=groups.flat().filter(c=>!local.includes(c)).sort((a,b)=>b.score-a.score);
  const offered=[...priority,...extra].slice(0,60);
  const candidates=offered.map(({part,label,source},i)=>({id:i+1,start:part.start,seconds:part.seconds,label,source}));
  return {offered,candidates,local,missed}
}
// Keep the original File and transcript local. A protected span can contain
// several overlapping events, or a full spoken line with the action after it.
function rhythmShot({row,part,required},terms){
  const start=part.start,end=ms(start+part.seconds);
  const shot={source:String(row.source),start,end};
  if(part.cutCheck)shot.locked=true;
  for(const hit of row.sound.hits||[]){
    if(hit.end<=start||hit.start>=end)continue;
    const requested=required&&terms.some(t=>soundKey(hit.text).includes(t));
    if(!hit.speech&&!requested&&!distinct.has(hit.text))continue;
    if(hit.start<start||hit.end>end){
      if(hit.speech||requested)shot.locked=true;
      continue
    }
    shot.keep=[Math.min(shot.keep?.[0]??end,hit.start),Math.max(shot.keep?.[1]??start,hit.end)]
  }
  if(required&&!shot.keep)shot.locked=true;
  return shot
}
async function arrangeCut(picks,terms,rhythm,signal){
  if(picks.length<3)throw Error('至少需要两段铺垫和一段收尾。');
  const shots=picks.map(c=>rhythmShot(c,terms));
  const style=rhythm.style;
  const seconds=rhythm.seconds??Math.round(10*picks.length*(style==='build'?1.16:1.3))/10;
  const result=await within(window.llTripIndex('jx-rhythm',{shots,style,seconds}),15000,signal);
  const {clips,fps,frames,summary,warnings}=result||{};
  if(fps!==30||!Array.isArray(clips)||clips.length!==picks.length||
    frames!==Math.round(seconds*fps)||clips.reduce((n,c)=>n+c.frames,0)!==frames)
    throw Error('返回的镜头数量或总时长与要求不符。');
  const arranged=clips.map((clip,i)=>{
    const {row,part}=picks[i],shot=shots[i],keep=shot.locked?[shot.start,shot.end]:shot.keep;
    const {index,start,end,frames,group,role}=clip,duration=frames/fps;
    if(index!==i||!Number.isInteger(frames)||frames<2||!Number.isFinite(start)||!Number.isFinite(end)||
      Math.abs(end-start-duration)>.001||start<shot.start-1e-6||start+duration>shot.end+1e-6||
      (keep&&(start>keep[0]+1e-6||start+duration<keep[1]-1e-6)))
      throw Error('第 '+(i+1)+' 镜的剪点超出原段或会截断必留声音。');
    const why=['第 '+group+' 组 · '+role,part.why].filter(Boolean).join(' · ');
    const next={...part,start,seconds:duration,why,evidence:''};
    if(shot.locked||picks[i].required)next.evidence=part.evidence;
    return rateCandidate(row,next,picks[i].required)
  });
  const note=[summary||'已按节奏排片。',...(Array.isArray(warnings)?warnings:[])].filter(Boolean).join(' ');
  return {arranged,note}
}
async function chooseCut(rows,terms,decide,signal,rhythm){
  const {offered,candidates,local,missed}=prepareCut(rows,terms);
  let picks=local,usedModel=false,summary='';
  if(typeof decide==='function'&&candidates.length&&!signal.aborted)try{
    const result=await within(Promise.resolve(decide({candidates})),120000,signal);
    if(result?.reason)summary=result.reason;
    if(Array.isArray(result?.picks)&&result.picks.length&&result.picks.length<=60&&
      result.picks.every(id=>Number.isInteger(id)&&id>=1&&id<=offered.length)){
      const chosen=[],must=local.filter(c=>c.required);
      for(const id of result.picks){
        const c=offered[id-1];
        if(chosen.some(x=>duplicate(x,c))||(!c.required&&must.some(x=>duplicate(x,c))))continue;
        chosen.push(c)
      }
      for(const c of must)if(!chosen.includes(c))chosen.push(c);
      for(const c of local)if(!offered.some(o=>o.source===c.source)&&!chosen.includes(c))chosen.push(c);
      if(chosen.length){
        picks=chosen;usedModel=true;
        if(typeof result.summary==='string')summary=result.summary.trim().slice(0,180)
      }
    }
  }catch{/* A cancelled, unavailable or malformed decision never drops local cuts. */}
  let rhythmNote='';
  if(rhythm&&rhythm.style!=='off'&&!signal.aborted){
    try{
      const {arranged,note}=await arrangeCut(picks,terms,rhythm,signal);
      picks=arranged;rhythmNote=note
    }catch(err){
      rhythmNote='未调整节奏，已保留初选剪点。'+(err.message||'请检查本机连接或改用更多素材。')
    }
  }
  const firstCutSummary=[rhythmNote,usedModel?'':'采用本机选镜。',summary,missed.length?'未找到「'+missed.join('、')+'」，已保留其他可用片段。':''].filter(Boolean).join(' ');
  const bound=picks.map(({row,part},i)=>({file:row.file,start:part.start,seconds:part.seconds,shot:i+1,
    voice:audioLabels[row.audioState],audioState:row.audioState,visual:part.why,audioEvidence:part.evidence||''}));
  return {bound,usedModel,firstCutSummary,summary:firstCutSummary}
}

// Keep audio evidence with the original File identity for first-cut revisions.
// Reopened projects go through the same live name/duration/dimensions checks.
const indexedFiles=new WeakMap();
window.llFindSound=async(input,keyword)=>{
  const files=[...new Set(Array.from(input||[]))];
  const key=soundKey(String(keyword||''));
  if(!files.length||!key)return [];
  const pending=files.filter(f=>!indexedFiles.has(f)),stop=new AbortController(),signal=stop.signal;
  const index=pending.length?await within(readIndex(files,signal),45000,signal).catch(()=>null):null;
  const results=[];
  for(const file of files){
    if(!indexedFiles.has(file)&&index){
      const v=make('video'),url=URL.createObjectURL(file);
      try{
        v.preload='metadata';v.muted=true;v.playsInline=true;v.src=url;
        if(v.readyState<1)await wait(v,'loadedmetadata',signal);
        if(!v.videoWidth||!v.videoHeight||!Number.isFinite(v.duration)||v.duration<.05)continue;
        if(await audioTrack(file,v,signal)==='no')continue;
        const sound=await matchIndex(index,file,v,signal,files);
        if(sound.hits?.length)indexedFiles.set(file,{sound,d:Math.floor(v.duration*1000)/1000});
      }catch{/* This original may have gone offline; keep results from other sources. */}
      finally{release(v);URL.revokeObjectURL(url)}
    }
    const info=indexedFiles.get(file);
    if(!info)continue;
    const hits=info.sound.hits.filter(h=>soundKey(h.text).includes(key));
    const parts=[];
    for(const hit of hits){
      const part=around(hit,info.d);
      if(!parts.some(c=>overlap(c,part)>=.5*Math.min(c.seconds,part.seconds)))parts.push(part)
    }
    for(const part of parts)results.push({file,...part})
  }
  stop.abort();
  return results
};

let dismiss;
window.llTripSelect = (input,options={}) => {
  const files=Array.from(input||[]);
  if (!files.length) return;
  dismiss?.();
  pauseMedia();
  const box=make('dialog'), stop=new AbortController(), rows=[];
  box.id='tripSelect';
  box.setAttribute('aria-labelledby','tripTitle');
  box.innerHTML=`
    <div class="tsHead">
      <div><h2 id="tripTitle">旅行选镜</h2><small>本机抽帧，匹配镜寻最近 8 次分析。对白和声音标签请听原片确认。</small></div>
      <button class="tsClose" aria-label="关闭旅行选镜">×</button>
    </div>
    <div class="tsProgress">
      <span role="status"></span><progress aria-label="选镜进度"></progress><button>停止筛选</button>
    </div>
    <div class="tsBody">
      <div class="tsCheck">
        <div class="tsStage"><video controls playsinline hidden></video><span>正在读取原片…</span></div>
        <div class="tsInfo" hidden><strong></strong><small></small><p class="tsEvidence" hidden></p><small class="tsReason"></small><small class="tsBasis"></small></div>
        <div class="tsOptions" hidden><button>重播原段</button><button>换一段</button></div>
        <small class="tsWarning" role="alert"></small>
      </div>
      <div class="tsSide">
        <div class="tsFind" hidden>
          <input type="search" autocomplete="off" aria-label="搜索这批原片的声音" maxlength="80" placeholder="搜原话、鸟叫或笑声">
          <div class="tsWords"></div>
          <small role="status"></small>
        </div>
        <div class="tsResults" hidden></div>
        <div class="tsList" aria-label="候选镜头"></div>
        <div class="tsAnalyze">
          <a href="produce.html?trip=sound#jingxun" target="_blank" rel="noopener">搜全库声音 ↗</a>
          <a href="produce.html#jingxun" target="_blank" rel="noopener">分析新原片 ↗</a>
        </div>
      </div>
    </div>
    <div class="tsEnd">
      <button class="tsDirect">直接打开原片</button>
      <span role="status"></span>
      <button class="btn orange compact" disabled>去剪辑</button>
    </div>`;
  const get=q=>box.querySelector(q), progress=get('progress'), cancel=get('.tsProgress button');
  const state=get('.tsProgress span'), accept=get('.tsEnd .btn'), summary=get('.tsEnd span');
  const list=get('.tsList'), player=get('video'), message=get('.tsStage span'), warning=get('.tsWarning');
  const replay=get('.tsOptions button'), alternate=get('.tsOptions button:last-child');
  const find=get('.tsFind'), query=find.querySelector('input'), results=get('.tsResults'), words=get('.tsWords');
  let current, url, frame, done=0, scanning=true, disposed=false;
  const survey=options.analyzeOnly===true;
  if(survey){
   box.classList.add('surveyOnly');get('#tripTitle').textContent='素材分析';
   get('.tsClose').setAttribute('aria-label','关闭素材分析');
   get('.tsEnd').hidden=true;
   const note=make('p');note.className='recommendation';
   note.textContent='只查找可用画面和声音，不生成初剪。';
   get('.tsBody').before(note)
  }
  const index=within(readIndex(files,stop.signal),45000,stop.signal).catch(()=>null);
  progress.max=files.length; progress.value=0;
  function clear() {
    cancelAnimationFrame(frame);
    player.onloadedmetadata=player.onerror=player.onseeked=null;
    release(player);
    if (url) URL.revokeObjectURL(url);
    url=null;
  }
  const close=dismiss=()=>{
    if (disposed) return;
    disposed=true; stop.abort(); clear();
    if (box.open) box.close();
    box.remove();
    if (dismiss===close) dismiss=null;
  };
  box.addEventListener('close',close);
  get('.tsClose').onclick=close;
  const openRaw=selected=>{if(survey)return;close();launch(1,'none',{files:selected})};
  get('.tsDirect').onclick=()=>openRaw(files);
  const picked=()=>rows.filter(r=>r.check.checked).map(r=>({file:r.file,audioState:r.audioState,...r.choice}));
  function count() {
    const a=picked();
    summary.textContent='已选 '+a.length+' 段 · '+clock(a.reduce((s,c)=>s+c.seconds,0));
    accept.disabled=scanning || !a.length;
    accept.textContent=a.length&&a.every(c=>c.audioState==='yes')?'带原声去剪辑':'去剪辑';
  }
  accept.onclick=()=>{
    if(survey)return;
    const bound=picked().map(({file,start,seconds,why,evidence,audioState},i)=>({
      file,start,seconds,audioState,voice:audioLabels[audioState],visual:why,audioEvidence:evidence||'',shot:i+1
    }));
    if (!bound.length) return;
    close(); launch(1,'none',{bound,trip:true,firstCut:!!options.direct});
  };
  function play() {
    warning.textContent='';
    player.play().catch(e=>{
      if (e.name!=='AbortError' && box.open) warning.textContent='请点播放器内的播放键试听。';
    });
  }
  function show(r, autoplay) {
    const {choice:c,file}=r;
    if (current) current.preview.setAttribute('aria-pressed','false');
    const changed=current?.file!==file;
    current=r;
    r.preview.setAttribute('aria-pressed','true');
    get('.tsInfo').hidden=get('.tsOptions').hidden=player.hidden=false;
    message.hidden=true;
    warning.textContent='';
    get('.tsInfo strong').textContent=range(c);
    get('.tsInfo small').textContent=file.name+' · '+audioLabels[r.audioState];
    get('.tsEvidence').textContent=(c.evidence||'')+(c.cutCheck?' · 剪口可能截断对白，请复听':'');
    get('.tsEvidence').hidden=!c.evidence;
    get('.tsReason').textContent=(c.evidence?'入选依据':'画面初选')+'　'+c.why;
    get('.tsBasis').textContent=r.sound.note;
    replay.textContent=r.audioState==='no'?'重播画面':'试听原片';
    alternate.hidden=!r.custom&&r.choices.length<2;
    alternate.textContent=r.custom?'返回推荐片段':'换一段  '+(r.pos+1)+' / '+r.choices.length;
    player.pause();
    if (changed) {
      clear();
      url=URL.createObjectURL(file);
      player.onerror=()=>{warning.textContent='原片暂时无法播放。请尝试 H.264 编码的 MP4。'};
      player.src=url;
    }
    if(c.poster)player.poster=c.poster;
    else player.removeAttribute('poster');
    player.onseeked=()=>{
      if(current!==r||c!==r.choice||c.poster)return;
      player.onseeked=null;
      const thumb=make('canvas'), ctx=thumb.getContext('2d');
      const scale=224/Math.max(player.videoWidth,player.videoHeight);
      if(!ctx||!Number.isFinite(scale)||player.readyState<2)return;
      thumb.width=Math.max(1,Math.round(player.videoWidth*scale));
      thumb.height=Math.max(1,Math.round(player.videoHeight*scale));
      ctx.drawImage(player,0,0,thumb.width,thumb.height);
      c.poster=thumb.toDataURL('image/jpeg',.78);r.paint();
    };
    const seek=()=>{if (current===r) player.currentTime=c.start};
    if (player.readyState>=1) seek(); else player.onloadedmetadata=seek;
    if (autoplay) play();
  }
  function checkEnd() {
    if (!current || player.paused || player.seeking) return;
    const c=current.choice;
    if (player.currentTime>=c.start+c.seconds) player.pause();
  }
  player.ontimeupdate=checkEnd;
  player.onplaying=()=>{
    cancelAnimationFrame(frame);
    function step() {
      checkEnd();
      if (!player.paused && !disposed) frame=requestAnimationFrame(step);
    }
    step();
  };
  player.onplay=()=>{
    if (!current || player.readyState<1) return;
    const c=current.choice;
    if (player.currentTime<c.start || player.currentTime>=c.start+c.seconds) player.currentTime=c.start;
  };
  replay.onclick=()=>show(current,true);
  alternate.onclick=()=>{
    if(current.custom)current.custom=null;
    else current.pos=(current.pos+1)%current.choices.length;
    current.paint();
    show(current,true);count();
  };
  function search(){
    const key=soundKey(query.value);
    const indexed=rows.filter(r=>r.sound.hits?.length);
    find.hidden=!indexed.length;
    results.replaceChildren();results.hidden=!key;list.hidden=!!key;
    const hits=indexed.flatMap(r=>r.sound.hits.filter(e=>soundKey(e.text).includes(key)).map(e=>({r,e})));
    find.querySelector('small').textContent=key?(hits.length?'找到 '+hits.length+' 处 · 点击换到这段并试听':'本批已分析区间未命中，试试其他词'):
      indexed.length+' 条原片可按声音搜索 · '+hits.length+' 处标记';
    if(!key){
      words.replaceChildren();
      const labels=new Set(hits.filter(x=>!x.e.speech&&x.e.text!=='人声').map(x=>x.e.text));
      const common=['鸟叫','笑声',...labels];
      for(const text of [...new Set(common)].filter(s=>labels.has(s)).slice(0,4)){
        const btn=make('button');btn.textContent=text;
        btn.onclick=()=>{query.value=text;search()};
        words.append(btn);
      }
      return
    }
    words.replaceChildren();
    const back=make('button');back.textContent='返回全部候选';back.onclick=()=>{query.value='';search()};words.append(back);
    for(const {r,e} of hits){
      const button=make('button'),title=make('strong'),hint=make('small');
      title.textContent=(e.speech?'对白　':'现场声　')+e.text;
      hint.textContent=r.file.name+' · '+clock(e.start)+'–'+clock(e.end);
      button.append(title,hint);
      button.onclick=()=>{
        r.custom=around(e,r.d);r.paint();query.value='';search();show(r,true);count();
        r.preview.scrollIntoView({block:'nearest'});
      };
      results.append(button)
    }
  }
  query.oninput=search;
  function add(file,{choices,d,audioState,sound}) {
    const node=make('div');
    node.className='tsRow';
    node.innerHTML=`<button class="tsPreview" aria-pressed="false"><img alt=""><span><strong></strong><small></small><small class="tsLabel"></small></span></button>
      <label><input type="checkbox" checked></label>`;
    const check=node.querySelector('input'), preview=node.querySelector('button');
    const r={file,source:done+1,check,preview,choices,d,audioState,sound,pos:0,get choice(){return this.custom||this.choices[this.pos]}};
    check.setAttribute('aria-label','采用 '+file.name);
    check.onchange=count;
    preview.querySelector('strong').textContent=file.name;
    r.paint=()=>{
      const thumb=preview.querySelector('img');
      thumb.hidden=!r.choice.poster;
      if(r.choice.poster)thumb.src=r.choice.poster;
      preview.classList.toggle('tsNoPoster',!r.choice.poster);
      preview.querySelector('small').textContent=range(r.choice);
      const audio=audioLabels[audioState].split(' · ')[0];
      const label=audio+' · '+(r.choice.evidence||'画面初选');
      preview.querySelector('.tsLabel').textContent=label;
      preview.setAttribute('aria-label','预览 '+file.name+' '+range(r.choice)+' '+label);
    };
    r.paint();
    preview.onclick=()=>show(r,true);
    list.append(node); rows.push(r);search();
    if (!current) show(r,false);
    count();
  }
  function failed(file, reason) {
    const node=make('div'), title=make('small'), raw=make('button');
    node.className='tsFail';
    title.textContent=file.name+' · '+reason;
    raw.textContent='手动打开'; raw.onclick=()=>openRaw([file]);
    node.append(title,raw); list.append(node);
    // A browser may not decode a camera original (e.g. HEVC). Offer an explicit
    // jump to an existing local scan. Never auto-substitute a same-named clip.
    index.then(data=>{
      if(disposed||!data)return;
      const hits=[...data.values()].filter(x=>x.name===keyOf(file.name));
      if(hits.length!==1||!/^\d{8}-\d{6}-[a-f0-9]{8}$/.test(hits[0].scanId))return;
      const link=make('a');
      link.textContent='查看同名候选 ↗';link.target='_blank';link.rel='noopener';
      link.href='http://127.0.0.1:8867/produce.html?trip='+hits[0].scanId+'#jingxun';
      title.textContent=file.name+' · 浏览器无法采样。镜寻有同名原片，请核对后试听。';
      raw.replaceWith(link);
    });
  }
  async function finish() {
    scanning=false;
    count();
    cancel.hidden=true;
    progress.hidden=true;
    const errors=done-rows.length;
    state.textContent=(stop.signal.aborted?'已停止 · ':'')+'已检查 '+done+' / '+files.length+' 条 · '+rows.length+' 段候选'+(errors?' · '+errors+' 条未能筛选':'');
    if (!current) message.textContent='未能在浏览器内选镜。可以去镜寻用本机解码。';
    if(disposed||stop.signal.aborted||errors&&!survey||!rows.length)return;
    const terms=requestedSounds(options.query,rows);
    if(!options.direct){
      if(terms.length){query.value=terms[0];search()}
      return
    }
    scanning=true;count();
    cancel.hidden=false;cancel.textContent=survey?'停止分析':'停止筛选';
    state.textContent=typeof options.decide==='function'?'正在结合画面与现场声安排剪辑…':'正在按原声时间点组接画面…';
    const selected=rows.filter(r=>r.check.checked);
    try{
      const cut=await chooseCut(selected,terms,options.decide,stop.signal,survey?null:options.rhythm);
      if(disposed||stop.signal.aborted)return;
      if(survey){
        cancel.hidden=true;scanning=false;
        const matches=cut.bound;
        state.textContent='已检查 '+done+' 条原片 · '+matches.length+' 个建议位置'+(errors?' · '+errors+' 条无法读取':'');
        const note=get('.recommendation');
        note.textContent=(cut.usedModel?'AI 建议　':'本机分析　')+(cut.summary||'选出以下位置供你回看。').replace(/\s*·\s*\d+ tokens$/,'');
        matches.forEach((part,i)=>{
         const row=rows.find(r=>r.file===part.file);if(!row)return;
         const b=make('button');b.type='button';
         b.textContent=(i+1)+' · '+part.file.name+' '+range(part);
         b.onclick=()=>{row.custom={...part,why:part.visual||'建议回看的位置',evidence:part.audioEvidence||''};row.paint();show(row,false)};
         note.append(b)
        });
        return
      }
      if(cut.bound.length){
        close();launch(1,'none',{trip:true,firstCut:true,...cut});return
      }
    }catch{
      if(disposed||stop.signal.aborted)return;
      warning.textContent='已保留本地初选。';
    }
    scanning=false;cancel.hidden=true;count();
    if(!survey&&selected.length)accept.click()
  }
  cancel.onclick=()=>{if(scanning){stop.abort();finish()}};
  document.body.append(box);
  box.showModal();
  count();
  (async()=>{
    for (const file of files) {
      state.textContent='筛选中 '+(done+1)+' / '+files.length+' · '+file.name;
      let choices;
      try {
        choices=await sample(file,stop.signal,f=>{progress.value=done+f},index,files,()=>{
          if(!stop.signal.aborted)state.textContent='正在读取镜寻索引 '+(done+1)+' / '+files.length+' · '+file.name;
        });
      }catch(e) {
        if (stop.signal.aborted) return;
        failed(file,e.message||'无法采样。');
      }
      if (stop.signal.aborted) return;
      if (choices) add(file,choices);
      progress.value=++done;
    }
    await finish();
  })().catch(()=>{if(!disposed){finish();warning.textContent=survey?'素材分析中断，未创建剪辑。':'筛选中断，可以直接打开原片手动剪辑。'}});
};
})();
