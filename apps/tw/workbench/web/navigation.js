'use strict';
// Direct destinations are shared by the desktop rail and the mobile function finder.
const destinations = {
 home:['运营总览','home'], operator:['自主运营','review','运营官 实验 转化 复盘'],  diagnostics:['账号诊断','trend'], posts:['作品数据','posts'], 'xhs-history':['小红书诊断','trend'], 'wx-history':['公众号诊断','book'],
 compare:['跨平台内容复盘','compare','同题对照 参考原文'], quality:['内容质量','data'], reactions:['互动分析','likes'], fans:['涨粉分析','followers'], output:['发布分析','published'],
 'wx-history:reports':['公众号历史报表','archive'], 'wx-history:sync':['补充公众号历史','sync'],
 'news':['全网热点','trend','今日头条 热榜 新闻 百度 澎湃'], 'posts:works':['作品明细','table','搜索 排序 筛选 类型'], 'xhs-history:single':['单篇诊断','search'],
 library:['选题库','library','今日待发 今日稿件'], claw:['微信 Claw','claw','消息 微信 bot 视频 图文'], originals:['原稿库','book','脚本'],
 clawPair:['微信连接管理','link','扫码 断开'], trash:['选题回收站','trash','删除 恢复'],
 drafts:['选题草稿','drafts','草稿箱'], studio:['图文工坊','studio','已排版稿'], 'studio-xhs':['小红书稿件','note','预览 编辑 下载'], 'studio-wx':['公众号长文','article','预览 编辑 下载'], 'studio-wxpic':['公众号贴图','pic','预览 编辑 下载'],
 editXhs:['编辑小红书','edit'],editWx:['编辑长文','pencil'],editPic:['编辑贴图','pic','上移 下移 新增 移除 说明 撤销'],
 publish:['发布记录','publish','回执'], approve:['稿件审核','review','审批'], connect:['设置与数据同步','settings','数据与发布 发布设置 账号绑定 仅出稿'],
 importXhs:['导入小红书报表','upload','模板'],importWx:['导入公众号报表','upload','模板']
};
const sections=[
 ['数据分析',['home','diagnostics','posts','xhs-history','wx-history','compare','quality','reactions','fans','output','xhs-history:single','posts:works','wx-history:reports','wx-history:sync']],
 ['选题与创作',['library','claw','news','originals','clawPair','trash','studio','drafts','studio-xhs','studio-wx','studio-wxpic','editXhs','editWx','editPic']],
 ['发布与设置',['operator','publish','approve','connect','importXhs','importWx']]
];
const primaryRoutes=['home','diagnostics','posts','claw','library','studio','operator','publish'];
const sidebarGroups=[['数据分析',['home','diagnostics','posts']],['内容创作',['claw','library','studio']],['发布管理',['operator','publish']]];
const navButton=(k,short=false)=>{
 const [text,symbol,aliases]=destinations[k];
 const direct=[...primaryRoutes,'claw','wx-history','xhs-history','studio-wxpic','studio-wx'].includes(k);
 const exact=location.hash.slice(1),active=(exact==='claw'?'claw':route())===k;
 const current=short?active:exact===k;
 const attrs=short?`class="railLink ${primaryRoutes.includes(k)?'mainLink':'extraLink'} ${active?'parentTab':''}" ${current?'aria-current="page"':''} ${k==='connect'?'id="connect"':''}`:`class="shortcut" data-keywords="${esc(text+' '+(aliases||''))}"`;
 const label=icon(symbol,short?18:17)+`<span>${text}</span>`;
 return direct?`<a href="#${k}" ${attrs}>${label}</a>`:`<button type="button" data-jump="${k}" ${attrs}>${label}</button>`;
};
function navigation(){
 const nav=$('#nav');
 const active=document.activeElement?.closest('#nav a,#nav button');
 const key=active?.getAttribute('href')||active?.dataset.jump;
 const view=route()+location.hash;
 if(nav.dataset.view!==view){
   nav.innerHTML=sidebarGroups.map(([heading,items])=>`<div class="navBlock"><span class="navLabel">${heading}</span>${items.map(k=>navButton(k,true)).join('')}</div>`).join('');
   nav.dataset.view=view;
 }
 if(key)Array.from(nav.querySelectorAll('a,button')).find(a=>(a.getAttribute('href')||a.dataset.jump)===key)?.focus({preventScroll:true});
 const tab=route(),name=pages[tab],local=location.hash.slice(1);
 const section=sidebarGroups.find(([,items])=>items.includes(tab))?.[0];
 const place=local==='compare'?'跨平台复盘':destinations[local]?.[0]||(local.startsWith('studio-draft-')?'选题草稿':name);
 $('#crumb').innerHTML=esc(section)+icon('right',14)+`<b>${esc(place)}</b>`;
 $('#navTools').innerHTML=icon('menu',18)+'<span>全部功能</span><kbd>⌘ K</kbd>';
 $('#topSettings').innerHTML=icon('settings',19);
}
function finder(){
 modal('全部功能',`<div class="finder"><div class="searchRail">${icon('search')}<input type="search" autocomplete="off" id="functionSearch" aria-label="搜索功能、作品或选题" placeholder="搜索功能、作品或选题…"></div><div class="destinations">${sections.map(([category,keys])=>`<section><h3>${category}</h3>${keys.map(k=>navButton(k)).join('')}</section>`).join('')}</div><div id="matches"></div><p class="empty" hidden role="status">没有找到对应功能或标题，请换个关键词。</p></div>`,true);
 const input=$('#functionSearch');
 if(matchMedia('(pointer:fine)').matches)input.focus();
 input.oninput=()=>{
   const q=input.value.trim().toLowerCase();
   $$('.finder .shortcut').forEach(node=>node.hidden=!node.dataset.keywords.toLowerCase().includes(q));
   $$('.destinations section').forEach(group=>group.hidden=!group.querySelector('.shortcut:not([hidden])'));
   const hit=t=>q&&t?.toLowerCase().includes(q);
   const posts=D.posts.filter(p=>hit(p.title));
   const topics=D.library.filter(p=>hit(p.title)||hit(flowRecord(p.id)?.fields?.xhs?.title));
   $('#matches').innerHTML=[
     ...posts.map(p=>btn('post',platform(p.platform)+'<span>'+esc(p.title)+'</span>','hit',p.key)),
     ...topics.map(p=>btn('script','<small>'+(p.source==='微信 Claw'?'微信 Claw':'原稿库')+'</small><span>'+esc(p.title)+'</span>','hit',p.id))
   ].join('');
   $('.finder .empty').hidden=!!$('.finder .shortcut:not([hidden]),.hit');
 };
 input.onkeydown=e=>{
   if(e.isComposing||e.key!=='Enter')return;
   e.preventDefault();
   if(e.repeat)return;
   const result=$('.finder .shortcut:not([hidden]),.finder .hit');
   result?.click();
   if($('#packEditor'))$('#editTitle')?.focus({preventScroll:true});
 };
}
function focusDestination(sel){
 const node=$(sel);if(!node)return;
 node.scrollIntoView({block:'start'});
 if(!node.matches('button,input,select,a'))node.tabIndex=-1;
 node.focus({preventScroll:true});
}
function jumpTo(dest){
 if(!D)return;
 if(dest==='finder'){finder();return}
 if($('.finder'))hideModal();
 switch(dest){
 case 'compare':location.hash='compare';return;
 case 'connect':connect();return;
 case 'drafts':flowShelf();return;
 case 'trash':showTrash();return;
 case 'clawPair':pairClaw();return;
 case 'importXhs':importer('xhs');return;
 case 'importWx':importer('wx');return;
 case 'wx-history:reports':wxHistoryDialog();return;
 case 'wx-history:sync':wxHistorySync();return;
 }
 let page=dest,anchor='',after;
 if(Object.hasOwn(qualitySets,dest)){
   qualityTab=dest;qualityMetric=qualitySets[dest][0];page='xhs-history';anchor='.qChart';
 }else if(dest==='news'){page='library';anchor='#newsBoard'}
 else if(dest==='originals'){page='library';anchor='.sourceHead'}
 else if(dest==='posts:works'){page='posts';anchor='.workQuality'}
 else if(dest==='xhs-history:single'){page='xhs-history';anchor='.qSingle'}
 else if(['editWx','editPic','editXhs','studio-xhs','approve'].includes(dest)){
   page=dest==='editWx'?'studio-wx':dest==='editPic'?'studio-wxpic':'studio';
   if(dest.startsWith('edit'))after=()=>{if(current()&&canEdit(current()))edit();else toast(current()?'本期已有回执，稿件已锁定':'暂无已排版的稿件')};
   if(dest==='approve')after=()=>{if($('[data-a=approve]'))focusDestination('[data-a=approve]');else toast(!current()?'暂无待审核的稿件':current().approved?'本期稿件已通过审核':'在「数据与发布」可选择审核后发布')};
 }
 if(!Object.hasOwn(destinations,page))return;
 if(location.hash!=='#'+page)history.pushState(null,'','#'+page);
 syncPage();
 if(anchor)focusDestination(anchor);
 after?.();
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-jump]');if(b){jumpTo(b.dataset.jump);return}
 const a=e.target.closest('a[href^="#"]');
 if(!a||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 if(a.closest('.finder'))hideModal();
 if(a.getAttribute('href')===location.hash&&!a.dataset.flow){
   e.preventDefault();if(!canExitModal())return;hideModal();syncPage();
 }
});
document.addEventListener('keydown',e=>{
 if(!D||e.isComposing||e.key.toLowerCase()!=='k'||!(e.ctrlKey||e.metaKey)||document.querySelector('dialog[open]'))return;
 e.preventDefault();finder();
});
function restoreWorkspace(){
 if(performance.getEntriesByType('navigation')[0]?.type!=='reload')return;
 try{
   const saved=JSON.parse(sessionStorage.getItem('tw-view-v6'));
   if(!saved)return;
   if(['xhs','wx'].includes(saved.platform))P=saved.platform;
   if(typeof saved.wxGroup==='string')wxGroup=saved.wxGroup;
   if(saved.date){
     if(D.packs.some(p=>p.date===saved.date))datePick=saved.date;
     else toast(D.packs.length?'原日期的稿件已不可用，已切换到最新稿件':'原日期的稿件已不可用，当前没有已排版稿');
   }
   const draft=saved.draft;
   if(draft&&location.hash.startsWith('#studio-draft-')&&flowId()===draft.id&&flowRecord(draft.id)&&Object.hasOwn(flowChannels,draft.tab)){
     flowTabs.set(draft.id,draft.tab);
   }
   if(saved.ranges)for(const [id,r] of Object.entries(saved.ranges)){
     if(id!=='quality'&&id!=='home-xhs'&&!id.startsWith('home-wx-'))continue;
     if(DateRangeUI.valid(r?.start)&&DateRangeUI.valid(r?.end)&&r.start<=r.end)reportDates[id]=r;
     else toast('保存的时间范围无效，已恢复默认范围');
   }
 }catch{}
}
function rememberWorkspace(){
 const id=location.hash.startsWith('#studio-draft-')&&flowId();
 const draft=id&&flowTabs.has(id)?{id,tab:flowTabs.get(id)}:undefined;
 try{sessionStorage.setItem('tw-view-v6',JSON.stringify({ranges:reportDates,platform:P,wxGroup,date:datePick,draft}))}catch{}
}
function focusAfterDraw(){
 const a=document.activeElement;
 if(!a||!main.contains(a))return ()=>{};
 const selector=a.id?'#'+CSS.escape(a.id):a.dataset.a?`[data-a="${CSS.escape(a.dataset.a)}"][data-v="${CSS.escape(a.dataset.v||'')}"]`:null;
 if(!selector)return ()=>{};
 const i=Array.from(main.querySelectorAll(selector)).indexOf(a);
 return ()=>main.querySelectorAll(selector)[i]?.focus({preventScroll:true});
}
