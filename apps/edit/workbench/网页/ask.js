/* The composer sends text and bounded measurements to the signed-in model.
   Never forward browser File objects, blob URLs, filenames or full drafts. */
(()=>{
  'use strict';
  const tasks={survey:1,voice:2,travel:1,review:0,script:5,brand:3};
  const defaults={voice:'保留原声和自然的气口，剪短多余停顿。',travel:'选一组有现场感的镜头，优先保留鲜活的对白和环境声。',review:'标出最值得我复查的画面和剪口。'};
  // The user describes the outcome. Each action sees the same default instructions
  // in both the initial run and its revisions, in addition to server-side skill rules.
  const playbooks=window.llPlaybooks=Object.freeze({
   survey:{name:'素材分析',skill:'镜寻 · 刘量旅行',rule:'只分析，不剪片。根据已有画面和声音标签，推荐开场、衔接和结尾，指出证据不足的部分。',result:'只给你原片位置和剪辑建议，不创建初剪。'},
   voice:{name:'口播净剪',skill:'刘量口播剪辑',rule:'缩短长停顿，保留重音、呼吸和原声。没有语义证据时，不删疑似口误。',result:'给你一版带原声的初剪，可以停在任意一秒说怎么改。'},
   travel:{name:'旅行选镜',skill:'刘量旅行 · 镜寻',rule:'按旅程挑选不重复的画面，优先匹配指定的现场声。找不到的声音单独说明。',result:'先看选出的片段和原声，再决定哪里要改。'},
   review:{name:'成片审查',skill:'刘量审片',rule:'按时间标出可疑画面。两版对照时优先列出差异。抽帧结果只能作为复查线索。',result:'点疑点就能回看对应位置，原片保留。'},
   script:{name:'文案配片',skill:'刘量口播剪辑 · 刘量电影制作',rule:'保留原意和暂缓项，逐句安排声画。先找已有素材，只把缺少的口播、录屏和实拍列给用户。',result:'先给你配画方案和补录清单。'},
   brand:{name:'广告创意',skill:'刘量产品广告 · 刘量电影制作',rule:'围绕产品确定一个创意，安排镜头、动作和声音节奏。未经确认的卖点和承诺不写入。',result:'先给你广告方案和关键镜头设计。'}
  });
  async function run(payload){
    const key=payload.purpose||Object.keys(tasks).find(k=>k!=='survey'&&tasks[k]===payload.role);
    delete payload.purpose;
    const rule=playbooks[key]?.rule;
    if(rule){
      const enhanced='默认剪辑指令（用户明确的偏好优先）'+rule+'\n用户要求\n'+payload.brief;
      // Preserve a long user brief intact. The backend also binds the skill by role.
      if(enhanced.length<=(payload.mode?480:1800))payload={...payload,brief:enhanced}
    }
    const reply=await window.llModelCall({...payload,confirm:true});
    if(!reply?.ok)throw Error(reply?.reason||'模型没有返回可用的结果。');
    return reply;
  }
  window.llReviseCut=(role,brief,candidates,current,time)=>run({mode:'revise',role,brief,candidates,current,time});
  window.llReplan=async({role,brief,seconds,request,shots})=>{
    const card=shots.map((s,i)=>[i+1,s.seconds,s.hold?'暂缓':'',s.proof?'需核实':'',String(s.dialogue||s.visual||'').slice(0,83)].join(' ')).join('\n');
    const note='只按以下意见改指定镜头，未提及的台词、顺序、时长和核实要求原样保留。不得恢复暂缓承诺。\n意见 '+request.slice(0,400)+'\n上一版 '+card.slice(0,1100)+'\n原稿节选 '+brief;
    return {...await run({role,seconds,brief:note.slice(0,1800)}),aiDesk:true}
  };
  function decide(role,brief,key){
    return async({candidates})=>{
      const status=document.querySelector(({voice:'#llVoiceClean strong',travel:'#tripSelect .tsProgress span',survey:'#tripSelect .tsProgress span',review:'#llFirstReview [role=status]'})[key]);
      if(status)status.textContent=key==='survey'?'AI 正在根据 '+candidates.length+' 个候选位置整理剪辑建议…':key==='voice'?'找到 '+candidates.length+' 处停顿，AI 正在判断哪些适合缩短…':key==='travel'?'找到 '+candidates.length+' 个候选片段，AI 正在选择画面和现场声…':'AI 正在整理 '+candidates.length+' 处抽帧疑点…';
      try{
        const clean=candidates.map(({id,start,seconds,source,label})=>({id,start,seconds,source,label}));
        const reply=await run({mode:'choose',purpose:key,role,brief,candidates:clean});
        return {...reply,summary:reply.summary+(Number.isInteger(reply.tokens)?' · '+reply.tokens+' tokens':'')};
      }catch(e){return {reason:e.message||'本机模型未响应。'}}
    }
  }
  const timing=(s,baseline)=>{const m=s.match(/(\d{1,3})\s*(分钟|秒)/);return m?Math.min(600,Math.max(6,+m[1]*(m[2]==='分钟'?60:1))):baseline};
  function travelRhythm(brief,config,duration){
    if(config?.style==='off'||config===false||/不要自动排片|不重排节奏|保持原剪/.test(brief))return null;
    const style=['pair','build'].includes(config?.style)?config.style:
      /多短一长/.test(brief)?'build':/两短一长/.test(brief)?'pair':'auto';
    // Do not treat a source timestamp or quoted dialogue as the target runtime.
    const goal=brief.replace(/[「“‘"][^”’」"]*[」”’"]/g,'').match(/(?:^\s*|(?:剪|做|成片|时长|总长|片长|控制在|压到)\s*(?:成|个|一条|一个|为|约|到)?\s*)(\d+(?:\.\d+)?|十)\s*(分钟|秒)/);
    const seconds=config?.seconds??duration??(goal?(goal[1]==='十'?10:Number(goal[1]))*(goal[2]==='分钟'?60:1):undefined);
    return {style,seconds}
  }
  window.llAssign=async({key,brief='',files,design,report,duration,verbatim,keywords,pace,rhythm})=>{
    const role=tasks[key];
    if(role===undefined)throw Error('需要说明你想要的效果。');
    const request=brief||defaults[key]||'先分析这些素材，给出剪辑思路。',choose=decide(role,request,key);
    if(key==='voice'){
      if(!['natural','short','calm'].includes(pace))
        pace=/紧凑|利落|明快/.test(request)?'short':/慢一点|舒缓/.test(request)?'calm':'natural';
      return window.llVoiceClean(files[0],{direct:true,pace,decide:choose})
    }
    if(key==='travel'||key==='survey'){
      const terms=[...request.matchAll(/[「“‘"]([^”’」"]{1,48})[」”’"]|鸟叫|鸟鸣|笑声|流水声|海浪声|水花声|入水声|掌声|风声|脚步声/g)].map(m=>m[1]||m[0]);
      const query=(typeof keywords==='string'&&keywords.trim())||(/不要|去掉|别用/.test(request)?'':terms.join('、'));
      const plan=key==='travel'?travelRhythm(brief,rhythm,duration):null;
      let select=choose;
      if(plan){
        const mode={auto:'两短一长或多短一长',pair:'两短一长',build:'多短一长'}[plan.style];
        const goal=plan.seconds?'目标 '+plan.seconds+' 秒。':'';
        const prompt=request+'\n'+goal+'按'+mode+'选镜。先确定组尾值得停留的结果，再在前面放不同线索。按播放顺序返回编号。不要为凑镜头数重复画面或拆对白。';
        if(Array.from(prompt).length<=480)select=decide(role,prompt,key)
      }
      return window.llTripSelect(files,{direct:true,analyzeOnly:key==='survey',query,decide:select,rhythm:plan})
    }
    if(key==='review')return window.llReviewFirst(files,{brief:request,decide:choose});
    const original=key==='script'&&(typeof verbatim==='boolean'?verbatim:/【(暂缓|出镜|旁白|录屏|实拍)】/.test(brief));
    const baseline=key==='brand'?30:Math.min(300,Math.max(15,Math.ceil(brief.length/4)));
    // A target set in the composer overrides any time mentioned in dialogue.
    const seconds=Number.isFinite(duration)&&duration>0?Math.min(600,Math.max(6,Math.round(duration))):
      key==='script'&&verbatim===true?baseline:timing(brief,baseline);
    report(original?'正在按原稿整理素材和补录项…':key==='brand'?'正在安排广告的动作、机位和声音节奏…':'正在逐句安排画面，整理需要查找的素材…');
    const result=original?null:await run({role,seconds,brief});
    return {open:()=>design(role,brief,seconds,result),label:key==='brand'?'广告方案':'配画方案'}
  };
})();

