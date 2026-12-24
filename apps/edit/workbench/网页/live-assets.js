/* 素材管理。仅通过配对接口读取镜寻，向主工作台交回原片 ID 和原片时间码。 */
(() => {
  'use strict';
  const names = {video:'镜寻', audio:'音乐库', link:'网络素材', saved:'我的收藏'};
  const hints = [
    ['主机位', '工具', '笑声'], ['海边', '潜水', '海浪'], ['录屏', '界面', '人物'],
    ['商品', '开盖', '包装'], ['包装', '原料', '注水']
  ];
  const listKey = 'll-live-assets-v1';
  const round = x => Math.round(x*1000)/1000;
  const clock = x => {
    const n = Math.max(0,Math.round(x*1000));
    return String(Math.floor(n/60000)).padStart(2,'0')+':'+String(Math.floor(n/1000)%60).padStart(2,'0')+
      (n%1000 ? '.'+String(n%1000).padStart(3,'0').replace(/0+$/,'') : '');
  };
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  function el(parent,tag,text,cls) {
    const n=document.createElement(tag);
    if(cls)n.className='lla-'+cls;
    if(text!=null)n.textContent=text;
    parent.append(n);
    return n;
  }
  const div=(p,cls)=>el(p,'div',null,cls);
  const note=(p,s)=>el(p,'small',s);
  function button(parent,label,run,cls) {
    const b=el(parent,'button',label,cls);
    b.type='button';b.onclick=run;
    return b;
  }
  function input(parent,title,value='',placeholder='',length=100) {
    const wrap=el(parent,'label',title);
    const field=el(wrap,'input');
    Object.assign(field,{value,placeholder,maxLength:length});
    return field;
  }
  function external(raw) {
    try {
      const url=new URL(raw);
      if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;
    } catch {}
    return '';
  }
  function stream(raw) {
    const base=new URL(window.LL.base||'http://127.0.0.1:8867', location.href);
    const url=new URL(raw,base);
    if(url.origin!==base.origin||!/^\/stream\/[\w-]+$/.test(url.pathname))throw Error('本机预览链接无效，请重新检索。');
    return url.href;
  }
  function stored() {
    const records=JSON.parse(localStorage.getItem(listKey)||'[]');
    if(!Array.isArray(records))throw Error('素材记录格式有误，请检查浏览器存储。');
    return records.filter(r=>r&&typeof r.id==='string'&&typeof r.title==='string'&&
      (['audio','video'].includes(r.kind)||r.kind==='link'&&external(r.sourceUrl)));
  }
  function update(item,remove=false) {
    const records=stored().filter(r=>r.id!==item.id);
    // Do not persist transient playback URLs or session credentials.
    if(!remove)records.unshift({...item,url:''});
    localStorage.setItem(listKey,JSON.stringify(records));
  }
  function mount(box,options={}) {
    const {scene=0,shot=0,onUse,onClose}=options;
    const initial={1:'video',2:'audio',3:'link',4:'saved',music:'audio',web:'link',jx:'video'}[options.tab]||options.tab;
    let currentTab=Object.hasOwn(names,initial)?initial:'video';
    const drafts={video:'',audio:'',link:'',saved:''};
    if(['video','audio'].includes(currentTab))drafts[currentTab]=String(options.query||'').slice(0,100);
    let mode=options.mode==='semantic'?'semantic':'keyword', searchSerial=0, previewSerial=0, disposed=false, applying=false;
    box.querySelectorAll('audio,video').forEach(x=>x.pause());
    box.replaceChildren();
    const root=div(box,'root'), nav=div(root,'nav'), tabs=div(nav,'tabs'), content=div(root,'content');
    const active=()=>!disposed&&root.parentNode===box;
    const pause=()=>root.querySelectorAll('audio,video').forEach(n=>n.pause());
    const clear=()=>{searchSerial++;previewSerial++;pause();content.replaceChildren()};
    function close() {
      if(!active())return;
      clear();disposed=true;root.remove();onClose?.();
    }
    const target=options.targetLabel||'第 '+(Number(shot)+1)+' 镜';
    const voice=!!options.targetLabel&&scene===0;
    const navButtons=Object.entries(names).map(([k,label])=>{
      const b=button(tabs,label,()=>{if(k!==currentTab&&!applying){currentTab=k;render()}});
      b.dataset.source=k;
      return b;
    });
    button(nav,'返回本片',()=>{if(!applying)close()},'back');
    function render() {
      clear();
      for(const b of navButtons)b.setAttribute('aria-pressed',String(b.dataset.source===currentTab));
      if(currentTab==='link')web();else library();
    }
    async function apply(asset,error) {
      if(applying||!active())return;
      applying=true;content.inert=true;
      try {
        if(typeof onUse!=='function')throw Error('请在剪辑项目中打开素材库。');
        const result=await onUse(asset);
        if(result!==false)close();
      } catch(e) {error.textContent=e.message||'未能加入本片，请重试。'}
      finally {applying=false;content.inert=false}
    }
    function itemFrom(row,audio,query) {
      const kind=audio?'audio':'video';
      const duration=Number(row.duration), t=Number(row.t||0);
      const length=Math.min(duration,audio?15:12);
      const start=round(Math.max(0,Math.min(duration-length,t-3)));
      return {
        id:row.id, src:names[kind], title:row.name, kind, duration, start, end:round(start+length),
        detail:join(row.group,row.kind,row.width&&row.height?row.width+'×'+row.height:'',row.match,
          t?'命中 '+clock(t):'',row.tags?.slice(0,3).join('、')),
        query, mode:audio?'music':mode,
        reason:query?join(audio?'音频名称或分类':row.match||'本机检索','匹配「'+query+'」',t?'命中 '+clock(t):''):'手动选取',
        rights:'待核实', sourceUrl:external(row.link), url:''
      };
    }
    function library() {
      const tab=currentTab, audio=tab==='audio', saved=tab==='saved';
      const grid=div(content,'grid'), left=div(grid,'panel'), right=div(grid,'panel');
      const top=div(left,'between');
      el(top,'strong',names[tab]);note(top,audio?'本机配乐与音效':saved?'仅保存在此浏览器':'按原片时间码定位');
      const form=el(left,'form',null,'search');
      let select;
      if(tab==='video'){
        select=el(form,'select');select.setAttribute('aria-label','检索范围');
        for(const [key,label] of [['keyword','文件与标签'],['semantic','按画面找'],['sound','对白与现场声']])
          el(select,'option',label).value=key;
        select.value=mode;
        select.onchange=()=>{mode=select.value;drafts.video=q.value;libraryHelp();search(0)};
      }
      const q=el(form,'input');
      Object.assign(q,{type:'search',maxLength:100,value:drafts[tab]});
      q.setAttribute('aria-label','搜索'+names[tab]);
      q.oninput=()=>{drafts[tab]=q.value};
      el(form,'button','搜索','dark').type='submit';
      form.onsubmit=e=>{e.preventDefault();search(0)};
      const chips=div(left,'row'), status=note(left,''), rows=div(left,'rows'), pages=div(left,'between');
      status.setAttribute('role','status');
      function libraryHelp(){
        q.placeholder=saved?'查找已收藏素材':audio?'配乐名称或分类':
          {keyword:'文件名、目录或标签',semantic:'描述你想看到的画面',sound:'已分析的对白或现场声'}[mode];
        chips.replaceChildren();
        const words=saved?[]:audio?['口播伴奏','鼓点','环境声','转场']:mode==='sound'?['鸟叫','笑声','掌声']:hints[scene]||hints[0];
        if(select&&options.suggestion)button(chips,voice?'按口播要求找':'按本镜内容找',()=>{mode=select.value='semantic';drafts.video=q.value=options.suggestion;libraryHelp();search(0)},'chip');
        for(const word of words)button(chips,word,()=>{drafts[tab]=q.value=word;search(0)},'chip');
        button(chips,'全部',()=>{
          if(select&&mode==='semantic')mode=select.value='keyword';
          drafts[tab]=q.value='';libraryHelp();search(0);
        },'chip');
      }
      const limit=8;
      async function search(offset){
        const serial=++searchSerial, query=q.value.trim();
        previewSerial++;pause();rows.replaceChildren();pages.replaceChildren();right.replaceChildren();
        el(right,'strong',audio?'全片配乐':saved?'预览收藏':target);
        note(right,audio?'点一首音乐试听，最多播放 15 秒。':'选择左侧候选，核对内容、时间码和出处。');
        if(tab==='video'&&mode==='semantic'&&!query){status.textContent='输入画面描述，或选择上面的关键词。';q.focus();return}
        status.textContent=saved?'正在读取收藏…':tab==='video'&&mode==='semantic'?'本机模型正在把描述与原片抽帧对照，首次载入需要一点时间。':'正在读取本机素材…';
        try{
          let items,total;
          if(saved){
            const matches=stored().filter(x=>x.kind!=='link'&&join(x.title,x.detail).toLowerCase().includes(query.toLowerCase()));
            total=matches.length;items=matches.slice(offset,offset+limit);
          } else {
            if(!window.LL?.api)throw Error('请先连接本机镜寻。');
            const res=await window.LL.api('jx-search',{mode:audio?'music':mode,query,limit,offset});
            if(!active()||serial!==searchSerial)return;
            if(!Array.isArray(res?.items))throw Error(res?.error||'镜寻没有返回素材列表。');
            items=res.items.map(x=>itemFrom(x,audio,query));total=res.total;
          }
          status.textContent=items.length?join('共 '+total.toLocaleString('zh-CN')+' 条',query,tab==='video'&&mode==='semantic'?'按画面相似度排序，时间码指向匹配帧':''):
            offset?'这一页已无可用文件。':saved&&!query?'收藏后可在这里重新预览本机素材。':
            tab==='video'&&mode==='sound'?'只查询已有原声分析。暂未找到匹配片段。':'暂无匹配，请换个关键词。';
          items.forEach((item,index)=>{
            const row=button(rows,'',()=>{
              for(const n of rows.children)n.setAttribute('aria-pressed',String(n===row));
              preview(right,item,()=>search(saved&&items.length===1?Math.max(0,offset-limit):offset));
            },'item');
            row.setAttribute('aria-pressed','false');
            el(row,'span',String(offset+index+1).padStart(2,'0'),'num');
            const main=el(row,'span',null,'meta');
            el(main,'b',item.title).title=item.title;
            note(main,join(clock(item.duration),item.detail)).title=item.detail;
            el(row,'span',item.kind==='audio'?'试听':'预览','view');
          });
          if(offset||total>limit){
            button(pages,'上一页',()=>search(offset-limit)).disabled=offset<=0;
            note(pages,(offset/limit+1)+' / '+Math.ceil(total/limit));
            button(pages,'下一页',()=>search(offset+limit)).disabled=offset+limit>=total||offset+limit>100000;
          }
        } catch(e){
          if(!active()||serial!==searchSerial)return;
          status.textContent=e.message||'读取失败，请检查本机连接。';
          button(pages,'重试',()=>search(offset));
        }
      }
      libraryHelp();search(0);
    }
    function preview(right,item,reload){
      const audio=item.kind==='audio', cap=audio?15:90, serial=++previewSerial;
      const valid=()=>active()&&serial===previewSerial;
      let result=null, length=item.duration, loadId=0, favorite=false;
      pause();right.replaceChildren();
      const head=div(right,'between');
      el(head,'strong',audio?'全片配乐':target+' · 候选画面');
      try{favorite=stored().some(x=>x.id===item.id)}catch{}
      const star=button(head,favorite?'取消收藏':'收藏',()=>{
        try{
          update({...item,start:from.valueAsNumber,end:to.valueAsNumber,rights:rights.value.trim()||'待核实',reason:reason.value.trim()},favorite);
          favorite=!favorite;
          star.textContent=favorite?'取消收藏':'收藏';
          if(currentTab==='saved'&&!favorite)reload();
        }catch{error.textContent='收藏未保存，请检查浏览器存储权限或空间。'}
      });
      const current=audio?options.music||options.current:options.current;
      if(current?.kind===item.kind&&current.id){
        const currentRow=div(right,'between');
        note(currentRow,'A · 当前 '+current.title+'　'+clock(current.start)+' – '+clock(current.end));
        const prior=div(right,'player');
        let stamp=0;
        const toggle=button(currentRow,'对照当前',async()=>{
          const n=++stamp;
          pause();
          if(prior.childNodes.length){prior.replaceChildren();toggle.textContent='对照当前';return}
          prior.textContent='正在读取当前选择…';toggle.textContent='收起对照';
          try{
            const data=await window.LL.api(audio?'jx-listen':'jx-preview',{
              id:current.id,start:current.start,seconds:Math.min(cap,Math.max(audio?.01:1,round(current.end-current.start)))});
            if(n!==stamp||!valid())return;
            if(data.id!==current.id)throw Error('原素材已发生变化。');
            prior.replaceChildren();
            const media=el(prior,audio?'audio':'video');
            media.controls=true;media.playsInline=true;media.src=stream(data.url);
            media.onplay=()=>area.querySelector('audio,video')?.pause();
            media.onerror=()=>{prior.textContent='当前素材无法播放，请重新选择。'};
            media.play().catch(()=>{});
          }catch(e){if(valid()&&n===stamp)prior.textContent=e.message||'无法预览当前素材。'}
        });
        note(right,'B · 候选');
      }
      el(right,'b',item.title);note(right,join(item.detail,'全长 '+clock(length)));
      const area=div(right,'player'), range=div(right,'range');
      const from=input(range,'原片入点（秒）',item.start), to=input(range,'原片出点（秒）',item.end);
      for(const f of [from,to]){
        Object.assign(f,{type:'number',min:0,max:round(length),step:0.001,required:true});
        f.oninput=()=>{loadId++;pause();result=null;use.disabled=true;star.disabled=true;
          area.textContent='时间码已改变，请重新'+(audio?'试听':'预览')+'。';error.textContent='';refresh.disabled=false};
      }
      const refresh=button(range,audio?'重新试听':'重新预览',load);
      note(right,audio?'可更改试听区间，每次最多 15 秒。':'每次最多预览 90 秒，不足 1 秒时包含相邻画面。');
      let keepAudio=true;
      if(!audio&&voice)note(right,shot===0?'入点、出点仅控制预览。选用后将读取整条视频和原声。':'只采用这个画面选段，保留口播原声。');
      if(!audio&&!voice){
        const sound=div(right,'row');
        const choices=['只换画面','连同现场声换'].map((label,i)=>{
          const b=button(sound,label,()=>{
            keepAudio=i===0;
            choices.forEach((n,j)=>n.setAttribute('aria-pressed',String(j===i)));
          });
          b.setAttribute('aria-pressed',String(!i));return b;
        });
      }
      const reason=input(right,'入选原因',item.reason,voice?'说明想用这段素材的原因':'说明这段素材适合本镜的原因',200);
      const rights=input(right,'授权记录',item.rights==='待核实'?'':item.rights,'选填，使用前核对授权范围',500);
      const error=note(right,'');error.setAttribute('role','alert');
      const use=button(right,audio?'选作配乐':voice&&shot===0?'使用整条原片':'选用此段 · '+target,()=>{
        if(!result)return;
        apply({...item,...result,keepAudio,reason:reason.value.trim(),rights:rights.value.trim()||'待核实'},error);
      },'primary');
      async function load(){
        const request=++loadId,a=from.valueAsNumber,b=to.valueAsNumber,seconds=round(b-a);
        result=null;use.disabled=star.disabled=true;error.textContent='';
        if(!(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b<=round(length)&&seconds>0&&seconds<=cap&&(!from.validity.stepMismatch&&!to.validity.stepMismatch))){
          error.textContent='请填写有效入点与出点，范围不超过 '+cap+' 秒，最多三位小数。';return;
        }
        pause();refresh.disabled=true;
        area.textContent=audio?'正在准备试听…':'本机正在准备预览…';
        try{
          const data=await window.LL.api(audio?'jx-listen':'jx-preview',{id:item.id,start:a,seconds:audio?seconds:Math.max(1,seconds)});
          if(!valid()||request!==loadId)return;
          if(!data?.url||data.id!==item.id||!(data.end>data.start))throw Error(data?.error||'预览不可用，请重新检索。');
          const url=stream(data.url);
          area.replaceChildren();
          const player=el(area,audio?'audio':'video');
          length=data.duration;from.max=to.max=round(length);
          from.value=round(data.start);to.value=round(Math.min(b,data.end));
          result={url,start:from.valueAsNumber,end:to.valueAsNumber,duration:length};
          player.controls=true;player.playsInline=true;
          player.onplay=()=>right.querySelectorAll('audio,video').forEach(n=>{if(n!==player)n.pause()});
          player.onerror=()=>{if(request===loadId){error.textContent='预览无法播放，请重新载入。';use.disabled=true;result=null}};
          player.src=url;
          note(area,'原片 '+clock(result.start)+' – '+clock(result.end)+(data.end>b+.001?' · 预览含相邻画面':''));
          use.disabled=star.disabled=false;
          player.play().catch(()=>{});
        }catch(e){
          if(valid()&&request===loadId){area.textContent='预览未完成';error.textContent=e.message||'请检查素材和本机连接。'}
        }finally{if(valid()&&request===loadId)refresh.disabled=false}
      }
      load();
    }
    function web(){
      const grid=div(content,'grid'),left=div(grid,'panel'),right=div(grid,'panel');
      el(left,'strong','寻找网络素材');
      const term=input(left,'关键词','','仅输入可公开的画面描述');
      button(left,'在 Pexels 搜视频 ↗',()=>{
        if(!term.value.trim()){term.focus();return}
        window.open('https://www.pexels.com/search/videos/'+encodeURIComponent(term.value.trim())+'/','_blank','noopener,noreferrer');
      },'dark');
      note(left,'点击后在新标签页搜索。请自行核对原站、作者和许可条款。');
      const bar=div(left,'between');el(bar,'strong','出处与许可');
      button(bar,'新增记录',()=>edit());
      const rows=div(left,'rows');
      function list(){
        rows.replaceChildren();
        try{
          const sources=stored().filter(r=>r.kind==='link');
          if(!sources.length)note(rows,'还没有来源记录。保存后仅留在当前浏览器。');
          for(const row of sources){
            const entry=button(rows,'',()=>edit(row),'item'),meta=el(entry,'span',null,'meta');
            el(meta,'b',row.title);note(meta,join(new URL(row.sourceUrl).hostname,row.author));
            el(entry,'span',row.verified?'已登记':'待核验','view');
          }
        }catch{note(rows,'无法读取来源记录，请检查浏览器存储权限。')}
      }
      function edit(old={}){
        right.replaceChildren();
        el(right,'strong',(voice?'口播参考':target)+' · 网络素材参考');
        const title=input(right,'素材标题',old.title,'简要描述这段画面');
        const link=input(right,'来源网址',old.sourceUrl,'https://…',2048);
        const open=button(right,'打开原站核对 ↗',()=>{
          const href=external(link.value);
          if(href)window.open(href,'_blank','noopener,noreferrer');
          else error.textContent='请填写有效的 HTTP 或 HTTPS 网址。';
        });
        const author=input(right,'作者或机构',old.author,'署名或发布机构');
        const rights=input(right,'许可依据与范围',old.rights,'许可页面、授权日期、用途、署名要求',500);
        const check=el(right,'label',null,'check'),verified=el(check,'input');
        verified.type='checkbox';verified.checked=old.verified===true;
        check.append('我已核实此素材的使用许可');
        link.oninput=author.oninput=rights.oninput=()=>{verified.checked=false};
        const error=note(right,'');error.setAttribute('role','alert');
        note(right,'仅登记出处与授权，不会下载素材或替换画面。未核验的来源只存作参考。');
        function save(use){
          const sourceUrl=external(link.value);
          if(!title.value.trim()||!sourceUrl){error.textContent='请补充标题和有效的 HTTP 或 HTTPS 原站网址。';return}
          if((verified.checked||use)&&(!author.value.trim()||!rights.value.trim()||!verified.checked)){
            error.textContent='请填写作者和许可依据，并确认已核实，或先保存为待核验记录。';return;
          }
          const item={
            id:old.id||'web-'+crypto.randomUUID(),title:title.value.trim(),kind:'link',src:names.link,
            sourceUrl,author:author.value.trim(),rights:rights.value.trim(),verified:verified.checked,
            detail:join(new URL(sourceUrl).hostname,author.value.trim(),verified.checked?'已手动核实':'待核验'),
            query:term.value.trim()||old.query||'',reason:'手动登记的网络素材出处',url:'',start:0,end:0
          };
          try{update(item)}catch{error.textContent='记录未保存，请检查浏览器存储权限和可用空间。';return}
          list();
          if(use)apply(item,error);
          else {edit(item);note(right,'已保存到当前浏览器。')}
        }
        const buttons=div(right,'row');
        button(buttons,'保存来源',()=>save(false));
        button(buttons,voice?'关联到口播草稿':'关联到本镜',()=>save(true),'primary');
        if(old.id)button(buttons,'移除记录',e=>{
          if(e.currentTarget.textContent!=='确认移除'){e.currentTarget.textContent='确认移除';return}
          try{update(old,true);list();edit()}catch{error.textContent='未能移除，请检查浏览器存储权限。'}
        });
      }
      list();edit();
    }
    render();
    return ()=>{if(active()){clear();disposed=true;root.remove()}};
  }
  window.LLAssets={mount};
})();
