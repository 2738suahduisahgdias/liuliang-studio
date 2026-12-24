/* 本机镜寻选段试剪。只在用户明确点击时创建分析或合成任务。 */
(() => {
  'use strict';
  const mixes={live:'保留现场声',voice:'突出人声',ambient:'突出环境声'};
  const states={running:'进行中',done:'已完成',failed:'未完成',stopped:'已停止'};
  const round=n=>Math.round(n*1000)/1000;
  const join=(...args)=>args.filter(Boolean).join(' · ');
  const span=c=>c.start+' – '+c.end+' 秒';
  const plans=new Map(),reopen=new Map();
  function savePlan(id,plan){
    plans.set(id,plan);
    try{localStorage.setItem('ll-mix-plan:'+id,JSON.stringify(plan))}catch{}
  }
  function loadPlan(id){
    try{return plans.get(id)||JSON.parse(localStorage.getItem('ll-mix-plan:'+id))}catch{return null}
  }
  function el(p,tag,text,cls){
    const n=document.createElement(tag);
    if(cls)n.className='lla-'+cls;
    if(text!=null)n.textContent=text;
    p.append(n);return n;
  }
  const div=(p,cls)=>el(p,'div',null,cls);
  const note=(p,s)=>el(p,'small',s);
  function btn(p,label,fn,cls){
    const b=el(p,'button',label,cls);
    b.type='button';b.onclick=fn;return b;
  }
  function check(p,s,selected,change){
    const label=el(p,'label',null,'check'),x=el(label,'input');
    x.type='checkbox';x.checked=selected;x.onchange=()=>change(x.checked);
    label.append(s);return x;
  }
  function stream(path,download=false){
    const base=new URL(window.LL.base||'http://127.0.0.1:8867',location.href);
    const url=new URL(path,base);
    if(url.origin!==base.origin||!/^\/stream\/[\w-]+$/.test(url.pathname))throw Error('本机预览链接无效，请刷新任务。');
    if(download)url.searchParams.set('download','1');
    return url.href;
  }
  async function api(name,payload){
    if(!window.LL?.api)throw Error('请连接本机镜寻。');
    const result=await window.LL.api('jx-'+name,payload);
    if(!result||result.error)throw Error(result?.error||'本机服务未返回任务。');
    return result;
  }
  function panel(box,title,options){
    const {onOpen,onClose}=options;
    box.querySelectorAll('audio,video').forEach(n=>n.pause());
    box.replaceChildren();
    const root=div(box,'root'),nav=div(root,'nav'),body=div(root,'panel');
    let timer=0,busy=false;
    const active=()=>root.parentNode===box&&root.isConnected;
    const pause=()=>root.querySelectorAll('audio,video').forEach(n=>n.pause());
    function cleanup(){clearTimeout(timer);pause();root.remove()}
    function open(id){
      if(!active())return;
      clearTimeout(timer);pause();
      if(onOpen)onOpen(id);
      else status(box,{id,onClose});
    }
    el(nav,'strong',title);
    const exit=btn(nav,'返回',()=>{if(!busy){cleanup();onClose?.()}},'back');
    const error=note(root,'');error.setAttribute('role','alert');
    function later(fn){clearTimeout(timer);timer=setTimeout(()=>{if(active())fn()},2500)}
    async function submit(action,data,plan){
      if(busy||!active()||!LLVideoRead.ready(body.querySelector('.llvr-choice')))return;
      busy=body.inert=exit.disabled=true;
      error.textContent='';
      const message=note(root,'正在提交本机任务…');
      let created='';
      try{
        const res=await api(action,data);
        if(typeof res.id!=='string'||!res.id)throw Error('未取得任务编号。');
        created=res.id;
        if(plan)savePlan(created,plan);
        open(created);
      }catch(e){
        if(!active())return;
        error.textContent=created?'任务已创建，请从最近任务打开 '+created:
          (e.message||'本机请求失败。')+' 如遇断线，请先检查最近任务以免重复创建。';
      }finally{
        message.remove();busy=exit.disabled=false;body.inert=!!created;
      }
    }
    return {root,body,error,active,later,open,submit,cleanup,pause,cancelPoll:()=>clearTimeout(timer)};
  }
  function controls(p,plan){
    const row=div(p,'row');
    el(row,'b','声音处理');
    optionsBar(row,mixes,plan.mode,k=>{plan.mode=k});
    if(plan.music){
      const a=plan.music;
      check(p,'加入配乐 · '+a.title+' · 从 '+a.start+' 秒开始',plan.withMusic,use=>{plan.withMusic=use});
      note(p,join('配乐延续到片尾或原曲结束，以较短者为准，不循环。试听出点不截断配乐。',a.rights||'授权待核实'));
    }
    note(p,'默认保留各镜原声，自动排片时可改为整组共用一段原声。原工程的独立音轨、字幕、包装和网络参考不带入。');
  }
  function mount(box,options={}){
    const {assets={},scene=0}=options;
    const {body,submit,cleanup}=panel(box,'镜寻片段试剪',options);
    const plan={clips:[],mode:scene===0?'voice':'live',music:null,withMusic:false};
    el(body,'strong','按镜号顺序拼接');
    for(const i of [0,1,2]){
      const x=assets[i],name='第 '+(i+1)+' 镜';
      const seconds=x&&round(x.end-x.start);
      if(!x||x.kind!=='video'||!x.id||!Number.isFinite(x.start)||!Number.isFinite(x.end)||
        x.start<0||x.start>86400||!(seconds>=.3&&seconds<=90)||x.duration<1||x.end>round(x.duration)){
        note(body,join(name,x?.title,!x?'未选素材':x.kind==='link'?'仅登记出处':x.kind!=='video'?'请选镜寻视频':
          '原片须满 1 秒，选段须为 0.3 至 90 秒','跳过'));
        continue;
      }
      const c={id:x.id,start:x.start,end:x.end,title:x.title,slot:i,rights:x.rights,keepAudio:x.keepAudio};
      plan.clips.push(c);
      el(body,'b',join(name,c.title,span(c)));
      note(body,join(seconds+' 秒',c.rights||'授权待核实',c.keepAudio?'原选择为只换画面，本次独立试剪将使用该镜头自身原声。':''));
    }
    const a=assets.music;
    if(a?.kind==='audio'&&a.id&&Number.isFinite(a.start)&&a.start>=0&&a.start<=86400&&a.start<a.duration){
      plan.music={id:a.id,start:a.start,title:a.title,rights:a.rights};plan.withMusic=true;
    } else note(body,a?'配乐不可用，跳过。':'未选配乐。');
    if(!plan.clips.length){note(body,'请先从镜寻选取至少一段本机视频。');return cleanup}
    controls(body,plan);
    let transcribe=scene===1;
    check(body,'在本机转写对白，排片时保护完整原句',transcribe,v=>{transcribe=v});
    const total=round(plan.clips.reduce((n,c)=>n+c.end-c.start,0));
    note(body,plan.clips.length+' 段，约 '+total+' 秒。先在本机分析画面与原声，再核对时间码并确认合成。');
    body.append(LLVideoRead.choice());
    btn(body,'确认分析所选片段',()=>{
      const files=plan.clips.map(c=>{
        const seconds=Math.max(1,round(c.end-c.start));
        return {id:c.id,start:Math.max(0,round(c.end-seconds)),seconds};
      });
      submit('start',{files,asr:transcribe,pref:plan.mode==='voice'?'voice':plan.mode==='ambient'?'nature':'balanced'},plan);
    },'primary');
    return cleanup;
  }
  function optionsBar(box,choices,value,change){
    const options=[];
    for(const [k,title] of Object.entries(choices)){
      const b=btn(box,title,()=>{
        options.forEach(n=>n.setAttribute('aria-pressed',String(n===b)));
        change(k);
      });
      b.setAttribute('aria-pressed',String(k===value));options.push(b);
    }
  }
  function numberField(box,title,value,low,high,change){
    const label=el(box,'label',title);
    label.style.flex='0 1 126px';
    const input=el(label,'input');
    Object.assign(input,{type:'number',min:low,max:high,step:'any',value,placeholder:'自动'});
    input.oninput=()=>change(input.valueAsNumber);
    return input;
  }
  const strings=items=>Array.isArray(items)?items.filter(x=>typeof x==='string'&&x.trim()):[];
  const overlaps=(x,first,end)=>x.first<end&&first<x.first+(x.count??1);
  function reviewOverview(box,review){
    if(!review||typeof review!=='object')return;
    const rounds=Array.isArray(review.rounds)?review.rounds:[];
    const result=passed=>passed===true?'通过':passed===false?'未通过':'';
    const panel=el(box,'section',null,'panel');
    panel.style.cssText='min-width:0;overflow-wrap:anywhere';
    panel.setAttribute('aria-label','自动审片记录');
    el(panel,'strong',join('自动审片',result(review.passed),rounds.length&&rounds.length+' 轮',
      Number.isInteger(review.frames)&&review.frames>0&&'成片复查 '+review.frames+' 帧'));
    panel.append(LLVideoRead.report(review.videoRead));
    panel.append(LLVideoRead.report(review.priorCheck?.assessment?.videoRead));
    if(review.priorCheck?.assessment?.issues?.length){
      el(panel,'b','原交付复查触发自动换镜');
      for(const x of review.priorCheck.assessment.issues)note(panel,'原第 '+(x.index+1)+' 镜 · '+x.reason);
    }
    if(typeof review.summary==='string'&&review.summary.trim())note(panel,review.summary);
    if(!rounds.length)return;
    const limit=6,pages=Math.ceil(rounds.length/limit);
    let page=pages-1,prev,next,info;
    if(pages>1){
      const nav=div(panel,'row');
      prev=btn(nav,'前一页',()=>show(page-1));
      info=note(nav,'');
      info.setAttribute('aria-live','polite');
      next=btn(nav,'后一页',()=>show(page+1));
    }
    const list=div(panel,'');
    list.style.cssText='display:grid;gap:10px;min-width:0';
    function show(n){
      page=Math.min(pages-1,Math.max(0,n));
      const last=rounds.length-(pages-1-page)*limit,first=Math.max(0,last-limit);
      if(info){
        prev.disabled=page===0;next.disabled=page===pages-1;
        info.textContent='第 '+(first+1)+(last>first+1?'–'+last:'')+' 轮';
      }
      list.replaceChildren();
      for(let i=first;i<last;i++){
        const r=rounds[i]||{};
        const line=div(list,'');
        line.style.cssText='display:grid;gap:4px;min-width:0';
        el(line,'b',join('第 '+(i+1)+' 轮',typeof r.stage==='string'&&r.stage,
          Number.isInteger(r.shots)&&r.shots>0&&r.shots+' 镜',result(r.passed)));
        line.append(LLVideoRead.report(r.videoRead||r.assessment?.videoRead));
        if(i>0&&Number.isInteger(r.replaced)&&r.replaced>0)note(line,'较上一轮换掉 '+r.replaced+' 条原片');
        for(const issue of Array.isArray(r.issues)?r.issues:[]){
          if(typeof issue?.reason!=='string'||!issue.reason.trim())continue;
          const label=Number.isInteger(issue.index)&&issue.index>=0?'第 '+(issue.index+1)+' 镜':'全片';
          note(line,join(label,issue.reason));
        }
      }
    }
    show(page);
  }
  function storyOverview(box,story){
    const theme=strings(story.theme).join('、');
    const count=(n,message)=>Number.isInteger(n)&&n>=0?message(n):'';
    el(box,'b','选镜依据');
    if(theme)note(box,'主题推测 · '+theme);
    if(story.day)note(box,'拍摄日期参考 · '+story.day+'（UTC 或相机时间）');
    note(box,join(count(story.events,n=>'比较 '+n+' 个候选事件'),
      count(story.rejected,n=>'初筛排除 '+n+' 帧'),count(story.checked,n=>'逐镜复查 '+n+' 帧')));
    for(const line of strings(story.notes))note(box,line);
  }
  function timeline(box,plan,rows,edit,story){
    el(box,'strong',plan.summary);
    const bar=div(box,'row');
    bar.style.cssText='display:flex;gap:3px;flex-wrap:nowrap';
    for(const c of plan.clips){
      const segment=el(bar,'span',String(c.index+1));
      segment.title=c.role+' · '+c.frames+' 帧';
      segment.style.cssText='flex:'+c.frames+' 1 0;border-radius:5px;text-align:center;font-size:12px;line-height:26px;overflow:hidden;'+
        (c.role==='收尾'?'color:white;background:#90431d':'background:#fce3ce;color:#713717');
    }
    for(const warn of plan.warnings)note(box,warn);
    const transitions=new Map();
    for(const t of Array.isArray(plan.transitions)?plan.transitions:[]){
      if(Number.isInteger(t?.at)&&t.at>0&&t.at<plan.clips.length&&typeof t.type==='string'&&t.type.trim())transitions.set(t.at,t);
    }
    let group;
    for(const c of plan.clips){
      const row=rows[c.key];
      if(c.group!==group){
        group=c.group;
        const end=c.index+plan.clips.filter(x=>x.group===group).length;
        const beds=(plan.audio||[]).filter(x=>overlaps(x,c.index,end)&&x.count>1);
        const sound=beds.find(x=>x.first<=c.index&&x.first+x.count>=end);
        const caption=beds.length?'按镜头分别使用同期声与连续环境声':'逐镜保留现场声';
        el(box,'b','第 '+group+' 组 · '+(sound?'第 '+(sound.source+1)+' 镜原声连续播放'+(sound.wind?'，减弱风噪':'')+(sound.trim?'，'+sound.trim+' dB':''):caption));
      }
      const t=transitions.get(c.index);
      if(t){
        const entry=div(box,'');
        entry.style.cssText='display:grid;gap:3px;min-width:0;overflow-wrap:anywhere;border-inline-start:2px solid currentColor;padding-inline-start:10px';
        el(entry,'b',join('第 '+t.at+' → '+(t.at+1)+' 镜',t.type,
          Number.isInteger(t.frames)&&t.frames>0&&t.frames+' 帧'));
        if(typeof t.reason==='string'&&t.reason.trim())note(entry,t.reason);
      }
      const line=div(box,'between');
      const text=div(line,'');
      const cut=story?.cuts?.[c.index];
      el(text,'span',join('第 '+(c.index+1)+' 镜',cut?.purpose,cut?.purpose!==c.role&&c.role,round(c.frames/30)+' 秒',c.frames+' 帧'));
      if(cut){
        const tags=strings(cut.tags).join('、');
        if(cut.reason)el(text,'div',cut.reason);
        if(tags)note(text,'画面标签推测 · '+tags);
      }
      note(text,join(row?.name,span({start:round(c.start),end:round(c.end)})));
      if(c.framing)note(text,'取景 '+c.framing.zoom+'% · 水平 '+c.framing.left+'% → '+c.framing.right+'% · 垂直 '+c.framing.top+'%');
      if(edit)edit(line,c,row);
    }
  }
  function rhythmPanel(box,job,base,show,onChange,active){
    const rows=job.candidates, bySource=new Map();
    for(const c of rows)if(!bySource.has(c.source))bySource.set(c.source,c);
    const defaults=[...bySource.values()].sort((a,b)=>a.source-b.source);
    const header=div(box,'between');
    el(header,'strong','自动排片');
    const saved=job.lastRhythm;
    let style=saved?.style||'auto',version=0,windows=null,audio=[],result=null,settings=null,dirty=false;
    const styles=div(box,'row');
    const modes={auto:'自动混合',pair:'两短一长',build:'多短一长'};
    optionsBar(styles,modes,style,k=>{
      if(k!==style){style=k;reset()}
    });
    const line=div(box,'row');
    const duration=numberField(line,'目标时长（秒）',saved?.seconds??'',.1,300,()=>invalidate());
    const go=btn(line,'自动排片',arrange,'dark');
    const clear=btn(line,'还原选段',()=>reset());
    if(saved)btn(line,'载入上次剪点',()=>{
      style=saved.style||'auto';
      [...styles.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(Object.keys(modes)[i]===style)));
      windows=saved.windows.map(w=>({...w}));audio=(saved.audio||[]).map(s=>({...s}));
      duration.value=saved.seconds??'';
      arrange();
    });
    const helper=note(box,'');
    const feedback=note(box,'');feedback.setAttribute('role','status');
    const output=div(box,'');output.style.cssText='display:grid;gap:10px';
    const editor=div(box,'');
    const sourceList=()=>base().length?base():defaults;
    function reset(){
      audio=[];windows=null;dirty=false;feedback.textContent='';
      invalidate(true);
      const n=sourceList().length;
      helper.textContent=(base().length?'已选 '+n+' 段。':'未勾选时按原片顺序，每条取首选候选，共 '+n+' 段。')+
        '至少 3 段。先核对剪点，再确认合成。'+(job.asr===false?'本次未转写对白，请复听切口。':'');
      go.disabled=n<3||n>12;
      clear.disabled=true;
    }
    function invalidate(resetAll=false){
      ++version;
      if(result||windows)dirty=!resetAll;
      result=null;settings=null;
      output.replaceChildren();
      if(resetAll)editor.replaceChildren();
      if(dirty)feedback.textContent='选段或时长已变更，重新自动排片后可合成。';
      go.disabled=sourceList().length<3||sourceList().length>12;
      onChange();
    }
    function edit(c,row,group,action){
      editor.replaceChildren();
      const p=div(editor,'panel');
      el(p,'b',join('第 '+(c.index+1)+' 镜',row.name));
      note(p,'可用范围 '+row.low+' – '+row.high+' 秒，均为原片时间。');
      const line=div(p,'row');
      const w=windows[c.index];
      const first=group[0].index,endIndex=first+group.length;
      const resolved=x=>result?.audio?.find(y=>y.first===x.first)??x;
      const touches=x=>overlaps(resolved(x),first,endIndex);
      const s=audio.find(touches);
      const crosses=audio.some(x=>touches(x)&&(x.first<first||x.first+(resolved(x).count??1)>endIndex));
      const target=action==='audio';
      const current=target?!crosses&&s?.source===c.index?s:{start:row.low,end:row.high,wind:false}:w;
      const a=numberField(line,target?'原声起点（秒）':'画面范围起点（秒）',current.start,row.low,row.high,()=>{});
      const b=numberField(line,target?'原声终点（秒）':'画面范围终点（秒）',current.end,row.low,row.high,()=>{});
      let wind=current.wind||false,trim,zoom,left,right,top;
      if(target){
        if(crosses)note(p,'当前原声跨组连续播放。改用本组原声或恢复逐镜原声时，将移除这整段连续原声，其他受影响的组恢复同期声。');
        note(p,'让这一段声音替代本组各镜的同期声。全组会跟随这段原声的长度。');
        check(p,'减弱风噪',wind,v=>{wind=v});
        trim=numberField(line,'音量微调（dB）',current.trim??0,-12,0,()=>{});
        note(p,'0 为自动混音，最多再降低 12 dB。');
      }else{
        const frame=w.framing||{};
        const fields=div(p,'row');
        zoom=numberField(fields,'取景放大（%）',frame.zoom??100,100,200,()=>{});
        left=numberField(fields,'起始水平（%）',frame.left??50,0,100,()=>{});
        right=numberField(fields,'结束水平（%）',frame.right??50,0,100,()=>{});
        top=numberField(fields,'垂直位置（%）',frame.top??50,0,100,()=>{});
        note(p,'100% 保留全画面，最多放大至 200%。位置从左上 0% 到右下 100%。水平起止不同，镜头后段会平滑移动。预览显示原片，合成时应用取景。');
      }
      const actions=div(p,'row');
      const message=note(p,'');message.setAttribute('role','alert');
      btn(actions,'应用并重排',()=>{
        const start=a.valueAsNumber,end=b.valueAsNumber;
        if(!(start>=row.low&&start<end&&end<=row.high)){message.textContent='请在可用范围内填写起点和终点。';return}
        const inputs=target?[trim]:[zoom,left,right,top];
        if(inputs.some(i=>!i.validity.valid||!Number.isFinite(i.valueAsNumber))){
          message.textContent='请核对音量或取景数值。';return;
        }
        if(target)audio=audio.filter(x=>!touches(x)).concat({source:c.index,start,end,first:group[0].index,wind,trim:trim.valueAsNumber});
        else Object.assign(w,{start,end,framing:zoom.valueAsNumber===100?null:{
          zoom:zoom.valueAsNumber,left:left.valueAsNumber,right:right.valueAsNumber,top:top.valueAsNumber
        }});
        arrange();
      },'dark');
      if(target&&s)btn(actions,'恢复逐镜原声',()=>{audio=audio.filter(x=>!touches(x));arrange()});
      btn(actions,'收起',()=>editor.replaceChildren());
      editor.scrollIntoView({block:'nearest'});
    }
    async function arrange(){
      invalidate(true);
      if(!duration.validity.valid){feedback.textContent='请填写 0.1 至 300 秒，或留空自动估算。';return}
      if(!windows)windows=sourceList().map(({key,start,end})=>({key,start,end}));
      const opts={style,windows,audio};
      if(duration.value)opts.seconds=duration.valueAsNumber;
      const stamp=version;
      dirty=true;onChange();go.disabled=true;clear.disabled=false;
      feedback.textContent='正在计算逐镜时长…';
      try{
        const plan=await api('arrange',{id:job.id,...opts});
        if(stamp!==version||!active()||!box.isConnected)return;
        timeline(output,plan,rows,(line,c,row)=>{
          const group=plan.clips.filter(x=>x.group===c.group);
          const actions=div(line,'row');
          btn(actions,'预览原片',()=>show({...row,start:c.start,end:c.end}));
          btn(actions,'调范围与取景',()=>edit(c,row,group,'range'));
          btn(actions,'用本镜原声贯穿本组',()=>edit(c,row,group,'audio'));
        });
        result=plan;settings=opts;dirty=false;
        feedback.textContent='深色为各组收尾。修改范围后会重算全片时长。';
        output.scrollIntoView({block:'nearest'});
      }catch(e){
        if(stamp===version){
          feedback.textContent=e.message+' 可还原选段后再试。';
          output.replaceChildren();
        }
      }finally{if(stamp===version){go.disabled=false;onChange()}}
    }
    return {reset,get result(){return result},get settings(){return settings},get dirty(){return dirty}};
  }
  function renderResult(ctx,job){
    const {body,open}=ctx;
    if(job.auto){
      const a=job.auto;
      el(body,'strong',join('整批自动剪辑',a.total+' 条原片',job.rhythm.clips.length+' 镜',a.seconds+' 秒'));
      note(body,join('本批索引 '+a.frames+' 帧','进一步分析 '+a.inspected+' 段',a.candidates+' 个候选',
        '未沿用历史选段'));
    }
    const player=el(body,'video');
    player.controls=true;player.playsInline=true;player.preload='metadata';
    player.onerror=()=>{ctx.error.textContent='成片预览未能载入，请刷新任务获取新链接。'};
    if(job.rhythm){
      player.style.alignSelf='center';
      player.style.maxHeight='62vh';
      player.onloadedmetadata=()=>{
        if(player.videoHeight)player.style.maxWidth=(62*player.videoWidth/player.videoHeight)+'vh';
      };
    }
    player.src=stream(job.url);
    const links=div(body,'row');
    for(const [key,label] of [['url','保存成片'],['edl','下载剪辑表'],['report','下载交付记录']]){
      if(!job[key])continue;
      const a=el(links,'a',label);
      a.href=stream(job[key],true);a.download='';a.target='_blank';a.rel='noopener noreferrer';
    }
    el(body,'b','声音与技术审片');
    note(body,join(mixes[job.mode],Number.isFinite(job.lufs)&&job.lufs+' LUFS',Number.isFinite(job.peak)&&job.peak+' dBTP'));
    note(body,job.qc?.summary||job.message);
    for(const message of new Set([...(job.qc?.warnings||[]),...(job.notes||[])]))note(body,message);
    reviewOverview(body,job.auto?.story?.review);
    if(job.rhythm){
      const panel=div(body,'panel');
      const story=job.auto?.story;
      if(story)storyOverview(panel,story);
      timeline(panel,job.rhythm,job.rhythm.clips.reduce((a,c)=>{a[c.key]=c;return a},{}),null,story);
    }
    if(job.automatic&&job.auto)recheckBatch(ctx,job);
    if(job.parent)btn(body,job.rhythm?'返回选镜并调整排片':'查看原选镜任务',()=>{
      if(job.rhythm?.settings)reopen.set(job.parent,job.rhythm.settings);
      open(job.parent);
    });
  }
  function recheckBatch(ctx,job){
    const {body,open}=ctx;
    {
      const msg=note(body,'复查人物表情、动作衔接和突发声。发现问题会用原始清单重新自动剪辑，原版保留。');
      const review=LLVideoRead.choice();body.append(review);
      const recheck=btn(body,'复查声画与剪口',async()=>{
        if(!LLVideoRead.ready(review))return;
        recheck.disabled=true;msg.textContent='正在复查，原版会保留。';
        try{
          const result=await api('auto',{reviewJob:job.reviewJob||job.id});
          if(result.unchanged){
            msg.textContent='本次复查未发现需要重排的问题。';
            const verdict=result.videoRead||result.assessment?.videoRead;
            if(verdict)LLVideoRead.display(ctx.readReport,verdict);
          }
          else open(result.id);
        }catch(e){msg.textContent=e.message||'复查失败，请核对本机任务。'}
        finally{recheck.disabled=false}
      });
    }
  }
  function scanResult(ctx,job){
    const {body,submit,active,pause}=ctx,rows=job.candidates||[];
    const plan=loadPlan(job.id)||{clips:[],mode:job.pref==='voice'?'voice':job.pref==='nature'?'ambient':'live'};
    const preview=div(body,'player');
    let serial=0;
    async function show(c){
      const stamp=++serial;
      pause();preview.textContent='正在准备原片预览…';
      try{
        const result=await api('preview',{id:c.id,start:c.start,seconds:Math.min(90,Math.max(1,round(c.end-c.start)))});
        if(!active()||stamp!==serial||!preview.isConnected)return;
        if(result.id!==c.id)throw Error('原片已变更，请重新选择。');
        preview.replaceChildren();
        const video=el(preview,'video');
        video.controls=true;video.playsInline=true;video.src=stream(result.url);
        video.onerror=()=>{preview.textContent='请重新请求预览。'};
        note(preview,join(c.title||c.name,span(c),result.end>c.end+.001?'含相邻画面':''));
        video.play().catch(()=>{});
        preview.scrollIntoView?.({block:'nearest'});
      }catch(e){if(stamp===serial&&active())preview.textContent=e.message||'预览失败。'}
    }
    for(const message of job.notes||[])note(body,message);
    // A candidate grants access only to the analyzed interval of that same indexed source.
    const original=[], missing=[];
    for(const c of plan.clips){
      const row=rows.find(r=>r.id===c.id&&r.low<=c.start&&r.high>=c.end);
      if(row)original.push({...c,key:row.key});
      else missing.push(c);
    }
    const selected=new Map();
    if(original.length){
      el(body,'strong','原片时间码核对');
      for(const c of original){
        const line=div(body,'between');
        el(line,'b',join('第 '+(c.slot+1)+' 镜',c.title,span(c)));
        btn(line,'预览',()=>show(c));
        note(body,join(c.rights||'授权待核实',c.keepAudio?'本次使用入选片段自身的声音。':''));
      }
    }
    if(missing.length){
      for(const c of missing)note(body,'第 '+(c.slot+1)+' 镜「'+c.title+'」未获得覆盖原入出点的候选。');
      note(body,'原选择无法完整合成。可重新选镜分析，或手动勾选下方候选另行试剪。');
    }
    const complete=original.length>0&&!missing.length;
    if(!rows.length){note(body,'本次分析未返回可用片段。');return}
    let manual=!complete;
    const tools=div(body,'row');
    const section=div(body,'panel');
    job.lastRhythm=reopen.get(job.id);reopen.delete(job.id);
    const list=div(body,'panel');
    if(complete){
      const switcher=btn(tools,'改选分析候选',()=>{
        manual=!manual;
        switcher.textContent=manual?'恢复原选段':'改选分析候选';
        list.style.display=manual?'':'none';refresh();
      });
      list.style.display='none';
    }
    el(list,'b','分析候选 · '+rows.length+' 段');
    note(list,'按勾选顺序拼接，使用下方候选的时间码。最多 12 段，共 5 分钟。');
    const choices=div(list,'rows');
    for(const c of rows){
      const item=div(choices,'panel');
      const line=div(item,'between');
      check(line,join(c.name,span(c)),false,checked=>{
        if(checked)selected.set(c.key,c);else selected.delete(c.key);
        refresh();
      });
      btn(line,'预览候选',()=>show(c));
      note(item,join(c.labels?.join('、'),c.why?.join('、'),c.cutCheck?'切口可能影响对白，请复听。':''));
      const text=c.speech?.map(x=>x.text).filter(Boolean).join(' ');
      if(text)note(item,'“'+text+'”');
    }
    const order=note(list,'');
    controls(body,plan);
    const summary=note(body,'');
    const base=()=>manual?[...selected.values()]:original;
    const rhythm=rhythmPanel(section,job,base,show,update,active);
    const current=()=>rhythm.result?.clips||base();
    body.append(LLVideoRead.choice());
    const run=btn(body,'确认合成并审片',()=>{
      if(run.disabled)return;
      const clips=current().map(c=>({key:c.key,start:c.start,end:c.end}));
      const payload={id:job.id,clips,mode:plan.mode};
      if(rhythm.settings)payload.rhythm=rhythm.settings;
      if(plan.withMusic&&plan.music){payload.music=plan.music.id;payload.offset=plan.music.start}
      submit('render',payload);
    },'primary');
    function refresh(){rhythm.reset()}
    function update(){
      const clips=current();
      order.textContent=manual?base().map((c,i)=>(i+1)+'. '+c.name+'（'+span(c)+'）').join(' → '):'';
      const total=round(clips.reduce((n,c)=>n+c.end-c.start,0));
      run.disabled=rhythm.dirty||!clips.length||clips.length>12||total>300||
        clips.some(c=>!Number.isInteger(c.key)||!(c.end-c.start>=.3-1e-6&&c.end-c.start<=90+1e-6));
      summary.textContent=rhythm.dirty?'请完成自动排片或还原选段。':rhythm.result?rhythm.result.summary+' · 确认后按以上剪点合成。':clips.length?join(manual?'手动候选':'原选段',clips.length+' 段','约 '+total+' 秒',
        run.disabled?'请检查时长和数量。':'请核对素材与音乐的使用授权。'):'请先勾选一个或多个候选。';
    }
    refresh();
  }
  function status(box,options={}){
    const {id}=options,ctx=panel(box,'镜寻任务',options);
    const {body,active,later,error,cleanup,pause}=ctx;
    const header=div(body,'between'),heading=el(header,'strong','正在读取任务…');
    ctx.readReport=div(body,'read');
    const meta=note(body,id),progress=note(body,'');progress.setAttribute('role','status');
    const actions=div(body,'row');
    let loading=false,stopping=false;
    const retry=btn(actions,'刷新任务',poll);
    const stop=btn(actions,'停止分析',async()=>{
      if(stopping)return;
      stopping=stop.disabled=true;
      stop.textContent='正在停止…';
      try{await api('stop',{id})}
      catch(e){error.textContent=e.message;stopping=stop.disabled=false;stop.textContent='停止分析'}
      if(active())poll();
    });
    stop.style.display='none';
    const detail=div(body,'panel');
    detail.style.display='none';
    async function poll(){
      if(!active()||loading)return;
      ctx.cancelPoll();
      loading=retry.disabled=true;
      error.textContent='';
      try{
        const job=await api('status',{id});
        if(!active())return;
        if(job.id!==id||!['scan','render'].includes(job.kind))throw Error('本机任务编号或类型不匹配。');
        heading.textContent=join(job.kind==='scan'?'画面和声音分析':'合成与审片',states[job.state]||job.state);
        meta.textContent=join(job.name,job.created?.replace('T',' '),id);
        const sources=job.sources?.filter(x=>x.videoRead)||[];
        if(sources.length){
          ctx.readReport.hidden=false;
          ctx.readReport.replaceChildren();
          for(const source of sources){
            el(ctx.readReport,'b',join(source.name,span(source)));
            ctx.readReport.append(LLVideoRead.report(source.videoRead));
          }
        }else LLVideoRead.display(ctx.readReport,job.videoRead??(job.videoReadEnabled===false?{status:'local'}:null));
        progress.textContent=job.message||'';
        stop.style.display=job.state==='running'?'':'none';
        if(!stopping)stop.textContent=job.automatic?'停止自动剪辑':job.kind==='render'?'停止合成与审片':'停止分析';
        pause();detail.replaceChildren();detail.style.display='none';
        if(job.state==='running'){later(poll);return}
        if(job.state==='done'&&(job.kind==='scan'||!LLVideoRead.blocked(job.videoRead))){
          detail.style.display='';
          const inner={...ctx,body:detail};
          if(job.kind==='render')renderResult(inner,job);
          else scanResult(inner,job);
        }else if(job.canRecheck&&job.automatic){
          detail.style.display='';
          recheckBatch({...ctx,body:detail},job);
        }else if(job.kind==='render'&&(job.parent||job.auto?.story?.review)){
          detail.style.display='';
          reviewOverview(detail,job.auto?.story?.review);
          if(job.parent)btn(detail,'返回分析结果',()=>ctx.open(job.parent));
        }
      }catch(e){
        if(active())error.textContent=(e.message||'无法读取本机任务。')+' 可刷新任务重试。';
      }finally{loading=retry.disabled=false}
    }
    poll();
    return cleanup;
  }
  window.LLMix={mount,status};
})();
