(() => {
  'use strict';
  const clock = t => {
    const ms = Math.max(0,Math.round(t*1000));
    return [Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0');
  };
  window.openCompare = () => {
    const desk = document.querySelector('#desk'), box = document.querySelector('#workspace');
    if (desk.open) return;
    document.querySelector('#mode').textContent = '对比审片';
    box.innerHTML = `
<style>
#reviewAB{--edge:1px solid #ffffff21;color:#f5f4f3;font-size:.92rem}
#reviewAB *{min-width:0}
#reviewAB .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
#reviewAB .monitor{position:relative;isolation:isolate;background:#0b0b0c;border:var(--edge);border-radius:11px;overflow:hidden;display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;min-height:128px;max-height:42dvh;width:100%}
#reviewAB .pair.portrait .monitor{aspect-ratio:1/1;min-height:180px}
#reviewAB .monitor[data-heard]{border-color:#ff7144}
#reviewAB .badge{position:absolute;top:10px;left:10px;border-radius:5px;background:#1f2021e6;color:#eee;display:grid;place-items:center;width:25px;height:25px;font-weight:700;z-index:2;font-size:.82rem}
#reviewAB [data-heard] .badge{background:#ff6031;color:white}
#reviewAB .monitor video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:-1}
#reviewAB .pick{width:100%;height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;font-size:1rem;background:linear-gradient(155deg,#202125,#111113)}
#reviewAB .pick b{font-size:1.6rem;font-weight:350;line-height:1;color:#ff845e}
#reviewAB .pick:hover{background:#232325}
#reviewAB .under{gap:8px;display:flex;align-items:center;padding:8px 1px;font-size:.83rem;color:#b9b9bd}
#reviewAB .filename{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#reviewAB .under button,#reviewAB .light{color:#ff936e;flex:none}
#reviewAB button:not(:disabled):hover{color:#fff}
#reviewAB .hbar{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
#reviewAB .control{justify-content:space-between;gap:11px}
#reviewAB .smallbtn{font-weight:540;background:#ffffff08;border:var(--edge);border-radius:7px;padding:7px 12px;color:#c9c9cb;font-size:.88rem}
#reviewAB .smallbtn:not(:disabled):hover{background:#ffffff1f}
#reviewAB .smallbtn[aria-pressed=true]{color:#ff936e;background:#ff6a3521;border-color:#ff6a3555}
#reviewAB .btn{height:38px;padding:0 16px;font-size:.9rem;border-radius:7px}
#reviewAB .progress{position:relative;margin:6px 0 12px}
#reviewAB input[type=range]{display:block;appearance:auto;width:100%;padding:0;margin:0;height:20px;background:none;accent-color:var(--orange);cursor:pointer}
#reviewAB .marks{height:3px;position:relative;margin:0 8px}
#reviewAB .marks i{position:absolute;height:100%;min-width:1px;background:#ffc575}
#reviewAB .counter{font:500 .86rem ui-monospace,monospace;letter-spacing:-.02em;color:#eee}
#reviewAB .hint{margin:13px 0 14px;color:#b8b8bc;font-size:.85rem;min-height:1.5em}
#reviewAB .opinion{border-top:var(--edge);padding-top:15px;display:flex;flex-wrap:wrap;gap:10px;align-items:center}
#reviewAB input[type=text]{min-width:90px;flex:1 1 155px;background:#101012;border:var(--edge);border-radius:7px;color:#fff;font-size:.95rem;padding:8px 11px;line-height:1.4}
#reviewAB .notes{padding:5px 0 0}
#reviewAB .note{display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:var(--edge)}
#reviewAB .jump{text-align:left;flex:1;overflow-wrap:anywhere}
#reviewAB .jump code{color:#ff966f;display:inline-block;margin-right:12px}
#reviewAB .actions{justify-content:space-between;margin-top:10px}
#reviewAB .disclaimer{font-size:.8rem;color:#acaeb4}
#reviewAB .changes{display:flex;align-items:center;gap:8px;overflow:auto;max-height:120px;flex-wrap:wrap;margin-bottom:12px}
#reviewAB label:focus-within{outline:1px solid #ff6031}
@media(max-width:640px){
#reviewAB .pair{gap:7px}#reviewAB .hbar{gap:7px}#reviewAB .pick{font-size:.87rem}#reviewAB .pick b{font-size:1.35rem}#reviewAB .smallbtn,#reviewAB .btn{padding:7px 10px;font-size:.84rem}#reviewAB .counter{font-size:.8rem}#reviewAB .actions{gap:12px}#reviewAB .disclaimer{width:100%}#reviewAB .under{font-size:.76rem}#reviewAB .badge{top:6px;left:6px;width:21px;height:21px}#reviewAB .hint{margin:10px 0}#reviewAB .opinion{gap:6px}
}
</style>
<section id="reviewAB">
  <div class="pair">
  ${['A','B'].map((key,i)=>`<div>
    <div class="monitor">
      <span class="badge">${key}</span>
      <video playsinline preload="auto" aria-label="${key} 版本"></video>
      <button class="pick"><b>＋</b>选择${i?'新版':'原版'} ${key}</button>
    </div>
    <input type="file" accept="video/*" aria-label="导入 ${key} 版视频" hidden>
    <div class="under"><span class="filename">等待选择</span><button hidden aria-label="更换 ${key} 版视频">更换</button></div>
  </div>`).join('')}
  </div>
  <div class="progress"><input type="range" aria-label="共同播放位置" min="0" max="1" step=".001" value="0" disabled><div class="marks"></div></div>
  <div class="hbar control">
    <div class="hbar"><button class="btn orange" id="abPlay" disabled>同步播放</button><output class="counter">00:00.000 / 00:00.000</output></div>
    <div class="hbar">
      <button class="smallbtn" data-listen="0">听 A</button><button class="smallbtn" data-listen="1">听 B</button>
      <button class="smallbtn" id="abImport" disabled>导入初检</button>
      <input hidden id="abFile" type="file" accept=".json,application/json" aria-label="导入初检 JSON">
      
    </div>
  </div>
  <p class="hint" role="status">分别选择两个版本，按共同时间段回放。可导入刘量审片的双片初检 JSON。</p>
  <div class="changes" hidden></div>
  <form class="opinion">
    <input type="text" aria-label="时间点意见" placeholder="写下此刻的修改意见…" maxlength="1000" required disabled>
    <button class="btn border" type="submit" disabled>标记此刻</button>
  </form>
  <div class="notes"></div>
  <div class="hbar actions">
    <span class="disclaimer">关闭后清空本次标记，请先下载。</span>
    <button class="smallbtn" id="abSave" disabled>下载审片意见</button>
  </div>
</section>`;
    const $ = s => box.querySelector('#reviewAB '+s);
    const all = s => Array.from(box.querySelectorAll('#reviewAB '+s));
    const vids = all('video'), [a,b] = vids, clips = [null,null], notes = [];
    const play = $('#abPlay'), scrub = $('input[type=range]'), hint = $('.hint'), comment = $('input[type=text]');
    const save = $('#abSave'), importBtn = $('#abImport'), scanInput = $('#abFile');
    let cancelled=false, span=0, playing=false, active=0, loop=0, scan=null, ticket=0, generation=0;
    function listen(i) {
      active=i;
      vids.forEach(v=>{v.muted=true});
      vids[i].muted=false;
      all('[data-listen]').forEach((button,j)=>{
        button.setAttribute('aria-pressed',String(i===j));
        all('.monitor')[j].toggleAttribute('data-heard',i===j);
      });
    }
    all('[data-listen]').forEach((el,i)=>{el.onclick=()=>listen(i)});
    listen(0);
    function show(t) {
      scrub.value = String(t);
      $('.counter').textContent = clock(t)+' / '+clock(span);
    }
    function stop() {
      ticket++;
      playing=false;
      cancelAnimationFrame(loop);
      play.textContent='同步播放';
      vids.forEach(v=>v.pause());
    }
    function seek(t) {
      if(!span) return;
      stop();
      const x=Math.min(span,Math.max(0,t));
      for(const v of vids) v.currentTime=x;
      show(x);
    }
    function update() {
      if (!playing) return;
      if (a.ended||b.ended||a.currentTime>=span){seek(span); return;}
      // A remains the sole clock even while listening to B.
      if (!a.seeking&&!b.seeking&&Math.abs(b.currentTime-a.currentTime)>.065) b.currentTime=a.currentTime;
      show(a.currentTime);
      loop=requestAnimationFrame(update);
    }
    play.onclick=async()=>{
      if (!span) return;
      if(playing){seek(a.currentTime);return}
      if(a.currentTime>=span-.005)seek(0);
      const now=++ticket;
      playing=true;
      play.textContent='暂停';
      try{
        await Promise.all(vids.map(v=>v.play()));
        if(now===ticket)update();
      }catch{
        if(now===ticket){stop();hint.textContent='未能同时播放，请确认浏览器可以播放两条视频。'}
      }
    };
    scrub.oninput=()=>seek(+scrub.value);
    function resetControls(){
      span=0;
      for (const el of [play,scrub,comment,$('form button'),importBtn])el.disabled=true;
      scrub.max=1;
      show(0);
    }
    function prepare(){
      if(cancelled || !clips.every(c=>c?.ready))return;
      span=Math.min(a.duration,b.duration);
      for(const el of [play,scrub,comment,$('form button')])el.disabled=false;
      scrub.max=String(span);
      show(0);
      importBtn.disabled=!clips.every(c=>c.file);
      $('.pair').classList.toggle('portrait',vids.some(v=>v.videoWidth<v.videoHeight));
      hint.textContent=clips.every(c=>c.file)
        ? '从两版起点同步到 '+clock(span)+'。切换声音可对照原声，写意见时会暂停。'
        : '示例为两条不同镜头，均无声，仅演示同步回放与标记。请选择两条自己的视频进行审片。';
    }
    function clearNotes(){
      if((notes.length||comment.value.trim())&&!window.confirm('更换片源会清空意见。确定继续吗？'))return false;
      stop(); resetControls();
      generation++;
      notes.length=0;
      comment.value='';
      scan=null;$('.changes').hidden=true; $('.marks').replaceChildren();
      renderNotes();
      for (const v of vids) if(v.readyState)v.currentTime=0;
      return true;
    }
    function release(i){
      const v=vids[i];
      v.onloadedmetadata=v.onerror=null;
      v.removeAttribute('src');v.load();
      if(clips[i]?.file)URL.revokeObjectURL(clips[i].src);
      clips[i]=null;
    }
    function assign(i, file, demo){
      release(i);
      const v=vids[i];
      const c=clips[i]={file,src:URL.createObjectURL(file),name:file.name};
      const name=all('.filename')[i];
      name.textContent=c.name;
      name.title=c.name;
      hint.textContent='正在读取视频…';
      all('.pick')[i].hidden=true;
      all('.under button')[i].hidden=false;
      function error(){
        if(cancelled||clips[i]!==c)return;
        c.ready=false;stop();resetControls();
        all('.pick')[i].hidden=false;
        hint.textContent='无法读取 '+('AB'[i])+' 版画面，请更换为浏览器支持的 MP4 或 WebM 文件。';
      }
      v.onerror=error;
      v.onloadedmetadata=()=>{
        if(cancelled||clips[i]!==c)return;
        if(!v.videoWidth||!Number.isFinite(v.duration)||v.duration<=0){error();return}
        c.ready=true;
        name.textContent=c.name+' · '+clock(v.duration);
        if(!clips[1-i])hint.textContent='请再选择 '+('BA'[i])+' 版视频。';
        prepare();
      };
      v.src=c.src;
    }
    all('.pair input').forEach((input,i)=>{
      all('.pick')[i].onclick=all('.under button')[i].onclick=()=>input.click();
      input.onchange=()=>{
        const f=input.files[0];input.value='';
        if(f&&clearNotes()){
          if(clips[1-i]&&!clips[1-i].file){
            release(1-i); all('.pick')[1-i].hidden=false;
            all('.filename')[1-i].textContent='等待选择';all('.under button')[1-i].hidden=true;
          }
          assign(i,f);
        }
      };
    });
    function renderNotes(){
      const root=$('.notes');
      root.replaceChildren();
      save.disabled=!notes.length;
      notes.forEach((n,i)=>{
        const line=document.createElement('div'), jump=document.createElement('button'), time=document.createElement('code'), del=document.createElement('button');
        line.className='note';jump.className='jump';del.className='light';
        time.textContent=clock(n.t)+' · '+n.track;
        jump.append(time,document.createTextNode(n.text));
        jump.onclick=()=>{seek(n.t);listen('AB'.indexOf(n.track))};
        del.textContent='删除';del.onclick=()=>{notes.splice(i,1);renderNotes()};
        line.append(jump,del);root.append(line);
      });
    }
    comment.onfocus=()=>{if(playing)seek(a.currentTime)};
    $('form').onsubmit=event=>{
      event.preventDefault();
      if(!span||!comment.value.trim())return;
      seek(a.currentTime);
      notes.push({t:a.currentTime,text:comment.value.trim(),track:'AB'[active]});
      notes.sort((x,y)=>x.t-y.t);
      comment.value='';
      renderNotes();
    };
    importBtn.onclick=()=>scanInput.click();
    scanInput.onchange=async()=>{
      const f=scanInput.files[0];scanInput.value='';
      if(!f||!span)return;
      stop();
      const id=++generation;
      try{
        if(f.size>64*1024*1024)throw Error();
        const d=JSON.parse((await f.text()).replace(/^\uFEFF/,''));
        if(cancelled||id!==generation)return;
        if(d.schema!=='liuliang-review/1'||!Array.isArray(d.compare?.changes)||d.media?.length!==2||!/^[0-9a-f]{64}$/.test(d.scan_id))throw Error();
        if(!clips.every((c,i)=>c.file && c.name.normalize()===d.media[i].file.split('/').pop().normalize() && c.file.size===d.media[i].size && Math.abs(c.file.lastModified-Number(BigInt(d.media[i].mtime_ns)/1000000n))<=1)){
          hint.textContent='初检中的文件名、大小或修改时间与 A、B 版不符。请检查版本顺序，或重新做初检。';
          return;
        }
        const ranges=[...d.compare.changes,...(d.compare.short||[])].sort((p,q)=>p.start-q.start);
        const end=Math.min(span,...d.media.map(m=>m.video.end_sec));
        if(!Number.isFinite(end)||end<=0||ranges.length>10000||ranges.some(t=>!Number.isFinite(t.start)||!Number.isFinite(t.end)||t.end<t.start||t.start<0))throw Error();
        const marks=$('.marks'),changes=$('.changes');
        marks.replaceChildren();changes.replaceChildren();
        scan={id:d.scan_id,end};
        const matching=ranges.filter(t=>t.start<span&&(!t.b||Math.abs(t.start-t.b.start)<.001));
        for(const range of matching){
          const mark=document.createElement('i'), btn=document.createElement('button');
          mark.style.left=100*range.start/span+'%';
          mark.style.width=100*(Math.min(range.end,span)-range.start)/span+'%';
          marks.append(mark);
          btn.className='smallbtn';
          btn.textContent=clock(range.start)+' – '+clock(Math.min(range.end,span));
          btn.onclick=()=>seek(range.start);
          changes.append(btn);
        }
        changes.hidden=!matching.length;
        hint.textContent='初检中有 '+matching.length+' 处同刻画面差异，可点时码定位。异时段和声音变化请查本机复核单。';
      }catch{
        if(!cancelled&&id===generation)hint.textContent='请使用刘量审片生成的双版本初检.json，文件大小不超过 64 MB。';
      }
    };
    save.onclick=()=>{
      if(!notes.length)return;
      const end=scan?.end||span;
      const items=notes.map(n=>{
        const t=Math.min(end,n.t);
        const start=Math.max(0,Math.min(t,end-.1));
        return {start,end:Math.min(end,start+.5),title:clock(t)+' · 听 '+n.track,detail:n.text,tag:'审片建议',time:t,track:n.track};
      });
      const title=clips[0].name+' / '+clips[1].name;
      const out=scan?[{title,scan_id:scan.id,items,coverage:'网页手动标记，未记录完整看听范围。',opinion:'仅供剪辑复核，未作通过判定。'}]:
        {schema:'liuliang.web.notes.v1',title,demo:clips.some(c=>!c.file),duration:span,items};
      const src=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}));
      const link=document.createElement('a');
      link.href=src;link.download=scan?'复核意见.json':'审片意见.json';
      box.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(src),30000);
    };
    desk.addEventListener('close',()=>{
      cancelled=true;stop();
      vids.forEach((_,i)=>release(i));
      box.replaceChildren();
    },{once:true});
    desk.showModal();
    desk.scrollTop=0;
  };
})();
