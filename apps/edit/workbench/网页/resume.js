/* Home reads the local draft banks, never uploads or renders a project.
   Media lives in the existing quota-limited blob store, separately from JSON. */
(() => {
  'use strict';
  const quick='ll.quick.drafts.v1', layers='ll.storyboards.v3';
  const panel=$('#recentWork'), list=$('#resumeList'), bank=$('#quickBank'), status=$('#resumeStatus');
  const T=window.LLTracks;
  const read=k=>{
    const a=JSON.parse(localStorage.getItem(k)||'[]');
    if(!Array.isArray(a))throw Error('无法读取本机工程列表。');
    return a;
  };
  function notice(text=''){
    status.textContent=text; status.hidden=!text;
    if(text&&!$('dialog[open]'))status.scrollIntoView({block:'nearest'});
  }
  const store=rows=>localStorage.setItem(quick,JSON.stringify(rows));
  function write(project){
    const rows=read(quick);
    store([project,...rows.filter(q=>q.id!==project.id)]);
  }
  // Attach cache IDs only to the matching version, even if a later cut was
  // already saved or removed while a large file was still being copied.
  const saving=new Map();
  window.llCacheQuick=(p,files)=>{
    const key=p.id+'@'+p.updated;
    const job=(async()=>{
      const refs=[];
      for(const f of new Set(files)){
        const ref={_file:f};
        if(await T.cache(ref))refs.push({assetId:ref.assetId,name:f.name});
      }
      return refs;
    })();
    saving.set(key,job);
    job.then(refs=>{
      if(saving.get(key)!==job)return;
      const rows=read(quick), current=rows.find(d=>d.id===p.id&&d.updated===p.updated);
      if(!current)return;
      current._media=refs;
      store(rows); paint();
    }).catch(()=>notice('素材未能缓存。重开时可以重新选择原片。'))
      .finally(()=>{if(saving.get(key)===job)saving.delete(key)});
  };
  window.addEventListener('ll:quick-save',e=>{
    const p=e.detail;
    if(!p?.id||!p.clips?.length)return;
    try{
      const old=read(quick).find(q=>q.id===p.id);
      if(old&&old.updated>p.updated)return;
      const keep=old&&JSON.stringify(old.assets)===JSON.stringify(p.assets);
      write({...p,_media:keep?old._media:[]});notice();paint();
    }catch{
      e.preventDefault();
      notice('浏览器未能保存这次修改，请下载工程文件再关闭网页。');
      const warn=document.querySelector('#quickNotice');
      if(warn)warn.textContent=status.textContent;
    }
  });
  function node(parent,tag,text='',cls=''){
    const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el
  }
  const quickType=p=>p.schema==='liuliang.quick.v1';
  const title=p=>p.title?.trim()||p.clips?.[0]?.source||'未命名工程';
  const segmentLength=c=>Math.max(0,+c.seconds||(+c.out- +c.in)||0);
  const clock=n=>{const t=Math.round(n*100);return Math.floor(t/6000)+':'+(t%6000/100).toFixed(2).replace(/\.00$/,'').padStart(t%100?5:2,'0')};
  const state=p=>{
    const q=quickType(p), seq=q?p.clips:p.shots;
    const type=q?(typeof p.role==='string'?p.role:'快捷剪辑'):
      ['镜头精剪','旅行选镜','口播剪辑','广告分镜','商品实拍','文案配片'][p.role]||'多轨剪辑';
    const duration=p.role==='双片对比'?Math.max(...seq.map(segmentLength)):seq.reduce((n,c)=>n+segmentLength(c),0);
    const notes=[];
    if(q){
      if(p.version)notes.push(p.version===1?(/未能|不可用|未完成|请稍后|未连接/.test(p.summary||'')?'原片保留':'初版可看'):'第 '+p.version+' 版可看');
      if(p.diff?.length)notes.push('已改 '+p.diff.length+' 处');
      const needs=(p.assets?.length||0)-(p._media?.length||0);
      if(needs>0)notes.push(saving.has(p.id+'@'+p.updated)?'正在缓存':'待关联原片');
      if(p.reviewNotes?.length)notes.push(p.reviewNotes.length+' 条意见');
    }else{
      const hold=seq.filter(c=>c.hold).length;
      const missing=seq.filter(c=>!c.hold&&!(c.layers||[]).some(l=>l.kind!=='voice'&&(l.name||l.ref))).length;
      const reconnect=seq.some(c=>!c.hold&&c.layers?.some(l=>l.name&&!l.assetId));
      if(hold)notes.push(hold+' 镜暂缓');
      if(missing)notes.push(missing+' 镜待配画');
      else if(reconnect)notes.push('待关联素材');
    }
    return {type,seq,label:seq.length+(type==='双片对比'?' 版':q?' 段':' 镜')+' · '+clock(duration),notes};
  };
  window.llRelatedCuts=(id,previousId)=>{
    try{const rows=read(quick);return {before:rows.find(p=>p.id===previousId),after:rows.find(p=>p.previousId===id)}}catch{return {}}
  };
  window.llOpenSaved=(id,at,files)=>{
    const p=read(quick).find(d=>d.id===id);
    if(!p)return notice('未找到这个版本。');
    return resume({...p,playhead:at},document.createElement('button'),files)
  };
  async function resume(p,btn,available=[]){
    if(btn.disabled)return;
    notice();btn.disabled=true;
    try{
      if(!quickType(p)){await window.openLayersDraft(p.id,true);return}
      const {_media,...project}=p;
      const refs=await saving.get(p.id+'@'+p.updated)||_media||[];
      const shot={seconds:1,layers:refs.map(r=>({...r}))};
      await T.restore(shot);
      if($('#board').open)$('#board').close();
      pauseMedia();
      await window.llOpenQuickProject(project,[...available,...shot.layers.map(l=>l._file).filter(f=>f&&!available.some(g=>f.name===g.name&&f.size===g.size))]);
    }catch(error){
      const message=error?.message||'此工程暂时无法打开，请重新选择工程文件。';
      if($('#board').open)$('#planStatus').textContent=message;
      else notice(message);
    }finally{btn.disabled=false}
  }
  function addRecent(p){
    const {type,seq,label,notes}=state(p);
    const btn=node(list,'button','','resumeCut');
    const diff=Array.isArray(p.diff)?p.diff.find(d=>d&&Number.isFinite(d.after)&&d.after>=0&&typeof d.label==='string'):null;
    const t=diff?diff.after:Math.max(0,+p.playhead||0);
    const voice=!diff&&p.role==='旅行选镜'?seq.flatMap(c=>['鸟叫','鸟鸣','笑声','流水','海浪','掌声'].filter(k=>c.audioEvidence?.includes(k))):[];
    const prompt=diff?'回看 '+clock(t)+'　'+diff.label:!quickType(p)?
      (notes.some(n=>n.includes('待配画'))?'查看待补素材':notes.length?'查看分镜与暂缓内容':'查看方案'):
      voice.length?'试听现场声 · '+[...new Set(voice)].join('、'):
      t>.1?'从 '+clock(t)+' 继续看':p.role==='双片对比'?'对照两版':'看样片，告诉 AI 怎么改';
    btn.type='button';btn.title=title(p)+'　'+prompt;
    btn.onclick=()=>resume(diff?{...p,playhead:Math.max(0,t-.65)}:p,btn);
    const icon=type.includes('旅行')?'camera':type.includes('口播')?'voice':type.includes('文案')?'page':type.includes('审片')?'compare':'film';
    const badge=node(btn,'span','','resumeIcon');badge.innerHTML=ico(icon);badge.dataset.symbol=icon;
    const text=node(btn,'span','','resumeText');
    node(text,'strong',title(p));node(text,'small',[type,label,...notes.filter(n=>!n.includes('可看'))].join(' · '));
    const focus=node(btn,'span','','projectFocus');
    const needs=notes.some(n=>/待关联|正在缓存|保留/.test(n));
    const stateText=needs?notes.find(n=>/待关联|正在缓存|保留/.test(n)):diff?'第 '+p.version+' 版已更新':!quickType(p)?(notes.some(n=>n.includes('待配画'))?'待补素材':'方案可看'):p.role==='双片对比'?'可对照':'初剪可看';
    const badgeText=node(focus,'span',stateText,'projectState');
    badgeText.dataset.color=needs||stateText.includes('待')?'warm':diff?'update':'preview';
    node(focus,'span',prompt,'resumeAction');
    node(btn,'span','','resumeGo').innerHTML=ico('chevron');
  }
  function buildBank(rows){
    const open=bank.querySelector('details')?.open??true;
    bank.replaceChildren();bank.hidden=!rows.length;
    if(!rows.length)return;
    const details=node(bank,'details');details.open=open;
    node(details,'summary','快捷剪辑工程（'+rows.length+'）');
    for(const p of rows){
      const line=node(details,'div','','quickLine');
      const btn=node(line,'button',title(p)+(p.version?' · 第 '+p.version+' 版':'')+' · '+state(p).label,'link');
      btn.onclick=()=>resume(p,btn);
      const download=node(line,'button','下载','link');
      download.onclick=()=>{
        const {_media,...portable}=p;
        const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(portable,null,2)],{type:'application/json'}));
        a.download=title(p).replace(/[\\/:*?"<>|]/g,'-').slice(0,76)+'-剪辑工程.json';
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
      };
      node(line,'button','移除','link').onclick=()=>{
        if(!confirm('从本浏览器移除「'+title(p)+'」的工程记录？原始视频保留。要继续编辑，请先下载工程备份。'))return;
        try{store(read(quick).filter(q=>q.id!==p.id));paint()}
        catch{$('#planStatus').textContent='移除未成功，草稿仍在。'}
      };
    }
  }
  function paint(){
    try{
      const a=read(quick).filter(q=>q?.clips?.length&&quickType(q));
      const b=read(layers).filter(p=>p?.shots?.length&&p.id);
      const time=p=>Number(p.updatedAt||p.updated)||0;
      const rows=[...a,...b].sort((p,q)=>time(q)-time(p));
      list.replaceChildren();panel.hidden=!rows.length;
      const parents=new Set(rows.map(p=>p.previousId).filter(Boolean));
      rows.filter(p=>!parents.has(p.id)).slice(0,3).forEach(addRecent);
      $('#showDrafts').firstChild.textContent='全部项目（'+rows.length+'）';
      buildBank(a);
    }catch{notice('工程列表暂时无法读取。可从「打开工程」导入本地备份。')}
  }
  $('#showDrafts').onclick=()=>$('#openCut').click();
  window.addEventListener('storage',e=>{if(!e.key||[quick,layers].includes(e.key))paint()});
  window.addEventListener('ll:drafts-changed',()=>{if(!$('#board').open)paint()});
  $('#board').addEventListener('close',paint);
  $('#openCut').addEventListener('click',paint);
  paint();
})();
