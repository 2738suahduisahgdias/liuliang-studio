
'use strict';
const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q)), main=$('#main'), dlg=$('#dialog');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=x=>x==null?'—':Number(x).toLocaleString('zh-CN',{maximumFractionDigits:2});
const pct=x=>x==null?'—':num(x)+'%';
const ratio=(v,b)=>v!=null&&b>0?pct(v/b*100):'—';
const fmt=d=>d?d.slice(5).replace('-','/'):'—';
const refURL='https://mp.weixin.qq.com/s/LFB81dI0QxFfIiU3PBU9tw';
const labels={xhs:'小红书',wx:'公众号',wxpic:'公众号贴图'};
const wxFormats={news:'长文',newspic:'贴图'};
const wxTypes=['长文','贴图'];
const kind=p=>p.type==='贴图'?'贴图':'长文';
const wxTypeOptions=cur=>wxTypes.map(k=>`<option value="${k}" ${cur===k?'selected':''}>${k}</option>`).join('');
const postOptions=(platform,selected,format='all')=>'<option value="">选择已核实的同题作品</option>'+D.posts.filter(x=>x.platform===platform&&(format==='all'||kind(x)===format)).map(x=>`<option value="${esc(x.key)}" ${selected===x.key?'selected':''}>${platform==='wx'?'【'+kind(x)+'】':''}${esc(x.title)}（${x.date||x.asof+' 报表'}）</option>`).join('');
const wxFormat=p=>(p.records?.wx?.format||p.wxFormat)==='newspic'?'newspic':'news';
const wxLabel=p=>'公众号'+wxFormats[wxFormat(p)];
const canEdit=p=>!Object.keys(p.records||{}).length;
const wxTypeFilter=(id,value,name)=>`<select id="${id}" aria-label="${name}"><option value="all">全部类型</option>${wxTypeOptions(value)}</select>`;
const safeURL=s=>/^https:\/\/(?:(?:creator|www)\.xiaohongshu\.com|mp\.weixin\.qq\.com|xiaohongshu\.com)\//.test(s)?esc(s):'';
const icon=(n,z=17)=>`<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||''}</svg>`;
const logo=p=>p=='wx'?`<span class="logo wx"><svg viewBox="0 0 32 32" width="21"><path fill="#fff" d="M3 13c0-10 20-11 20 0 0 10-11 8-14 8l-5 2 1-5z"/><path fill="#fff" stroke="#04ae69" stroke-width="1.5" d="M12 20c0-10 18-10 18 0q0 3-3 5l1 4-5-2c-6 1-11-2-11-7"/><g fill="#04ae69"><circle cx="9" cy="11" r="1.4"/><circle cx="16" cy="11" r="1.4"/><circle cx="18" cy="19" r="1.2"/><circle cx="24" cy="19" r="1.2"/></g></svg></span>`:'<span class="logo xhs">小红书</span>';
const platform=p=>`<span class="platform">${logo(p)}${labels[p]}</span>`;
const btn=(a,label,cl='',v='')=>`<button class="${cl}" data-a="${a}" data-v="${esc(v)}">${label}</button>`;
const link=(url,label,cl='plain')=>`<a class="${cl}" href="${url}" target="_blank" rel="noreferrer">${label} ${icon('go',14)}</a>`;
const seg=(action,values,cur)=>`<div class="seg" role="group" aria-label="${({filter:'作品平台',platform:'账号平台',qTab:'分析维度',editor:'稿件平台',overviewKind:'发表类型',wxScope:'公众号作品类型',cat:'选题类别',newsSource:'热点来源',newsMode:'热点匹配范围',clawKind:'收件类型'})[action]||'筛选'}">${Object.entries(values).map(([k,v])=>`<button data-a="${action}" data-v="${esc(k)}" class="${String(cur)===k?'active':''}" aria-pressed="${String(cur)===k}">${v}</button>`).join('')}</div>`;
const pages={operator:'自主运营',home:'运营总览',diagnostics:'账号诊断',posts:'作品数据',studio:'图文工坊',library:'选题库',publish:'发布记录'};
const modes={auto:'核验后发布',review:'审核后发布',hold:'仅出稿'};
let D,P='xhs',metric='views',postFilter='all',order='date',kw='',libkw='',cat='all',datePick='',slide=0,editP='xhs',wxGroup='',toastTimer;
let overviewKind='all',postKind='all';
if(location.hash==='#studio-wxpic')editP='wxpic';
if(location.hash==='#posts')postFilter='all';
 if(location.hash==='#wx-history')postFilter='wx';
 if(location.hash==='#xhs-history')postFilter='xhs';
const route=()=>location.hash.startsWith('#studio-draft-')?'studio':['#wx-history','#xhs-history'].includes(location.hash)?'diagnostics':['#compare','#posts-wx','#posts-xhs'].includes(location.hash)?'posts':['#claw','#claw-connect'].includes(location.hash)?'library':['#studio-wxpic','#studio-wx'].includes(location.hash)?'studio':Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'home';
function toast(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,4200)}
function title(h,sub,actions=''){
 return `<div class="pagetitle"><div><h1>${esc(h)}</h1><div class="muted">${sub}</div></div><div class="actions">${actions}</div></div>`;
}
const importBtn=()=>btn('import',icon('upload')+'导入报表','button');
const wxGroups=()=>[...new Set(D.posts.filter(x=>x.platform==='wx').map(x=>x.account||''))];
const wxOptions=()=>wxGroups().map(x=>`<option value="${esc(x)}" ${wxGroup===x?'selected':''}>${esc(x||'账号未注明')}</option>`).join('');
const image=(p,i,tab='xhs')=>`/images/${p.date}/${p.version}/${tab==='wxpic'?'wxpic-':''}${i=='wx'?'wx':String(i+1).padStart(2,'0')}.png`;
const current=()=>D.packs.find(x=>x.date===datePick)||D.packs[0];
let homeType='all';
function overviewNotes(){
 const all=D.posts.filter(p=>p.platform==='xhs'),ids=new Set(D.agentAnalytics?.xhs?.included||[]);
 const cutoff=D.agentAnalytics?.xhs?.when?.slice(0,10);
 return ids.size?all.filter(p=>ids.has(p.agentId)||p.account==='刘量'&&p.date>=cutoff):all;
}
const viewCount=t=>overviewNotes().filter(p=>!t||t===p.type).length;
const homeMetrics={xhs:'views',wx:'views'};
function analytics(P){
 let metric=homeMetrics[P];
 const isX=P==='xhs',source=D.daily.filter(x=>x.platform==='xhs');
 const allWx=D.posts.filter(x=>!x.referenceOnly&&x.platform==='wx'&&(x.account||'')===wxGroup);
 const week=isX&&D.xhsWeek?.account===(D.settings.xhsAccount||'')?D.xhsWeek:null;
 const recent=source.map(x=>x.date).filter(Boolean).sort().reverse();
 let coverage=recent.length?1:0;
 while(coverage<Math.min(30,recent.length)&&addDay(recent[coverage-1],-1)===recent[coverage])coverage++;
 const selected=periodFor(isX?'home-xhs':'home-wx-'+wxGroup,(isX?source:allWx).map(x=>x.date).concat(week?[week.start,week.end]:[]),isX?(week&&(!recent[0]||week.end>=recent[0])?7:coverage||30):0);
 const daily=isX?periodDays(source,selected):[];
 const weekly=week&&week.start===selected.start&&week.end===selected.end?week.values:null;
 const wxPosts=allWx.filter(p=>!reportDates[selected.id]||p.date>=selected.start&&p.date<=selected.end);
 const listedWx=wxPosts.concat(!reportDates[selected.id]?wxWorks().filter(p=>p.referenceOnly):[]);
 const rows=isX?daily:wxPosts.filter(p=>overviewKind==='all'||kind(p)===overviewKind);
 const comparable=rows.filter(p=>!p.displayCount&&!p.publicationOnly);
 const typeTabs=isX?'<div class="wx-summary">'+seg('homeType',{all:'全部 '+viewCount(),图文:'图文 '+viewCount('图文'),视频:'视频 '+viewCount('视频')},homeType)+'</div>':`<div class="wx-summary">${seg('overviewKind',Object.fromEntries(['all',...wxTypes].map(k=>[k,(k==='all'?'全部':k)+' '+(k==='all'?listedWx.length:listedWx.filter(p=>kind(p)===k).length)])),overviewKind)}</div>`;
 const metrics=isX&&weekly?{views:'观看量',exposure:'曝光量',engagement:'互动数',visitors:'主页访客',followers:'涨粉数'}:isX?{views:'观看量',exposure:'曝光量',saves:'收藏数',shares:'分享数',followers:'净涨粉'}:{views:'篇均阅读',shares:'篇均分享',...(comparable.some(p=>Number.isFinite(p.saves))?{saves:'篇均收藏'}:{}),hearts:'篇均在看',likes:'篇均点赞'};
 if(!Object.hasOwn(metrics,metric))metric='views';
 const measured=k=>comparable.filter(x=>Number.isFinite(x[k]));
 const agg=k=>{
  if(Number.isFinite(weekly?.[k]))return weekly[k];
  const samples=measured(k);
  if(!samples.length||isX&&samples.length!==daily.length)return null;
  return samples.reduce((a,b)=>a+b[k],0)/(isX?1:samples.length);
 };
 const head='<h2>'+platform(P)+'<small>'+esc(isX?'刘量':wxGroup)+'</small></h2>';
 const picker=DateRangeUI.render({...selected,label:isX?'账号数据日期':'按发表日期筛选'});
 const limit=isX||wxGroups().length<2?picker:`<select id="group" aria-label="公众号报表来源">${wxOptions()}</select>${allWx.some(p=>p.date)?picker:''}`;
 const kpis=Object.entries(metrics).map(([k,label])=>`<button data-a="dashboardMetric" data-v="${P}:${k}" class="${k===metric?'active':''}" aria-pressed="${k===metric}"><span>${icon(k,16)}${label}</span><b>${num(agg(k))}</b>${DataArt.spark(DataArt.series(comparable,k,!isX))}</button>`).join('');
 
 const primary=measured(metric);
 const series=isX?rows:[...new Set(primary.map(p=>p.date).filter(Boolean))].sort().map(date=>{
   const group=primary.filter(p=>p.date===date);
   return {date,[metric]:group.reduce((sum,p)=>sum+p[metric],0)/group.length};
 });
 const trend=chart(series,metric,metrics[metric],P);
 const viewList=isX?overviewNotes():listedWx.filter(p=>overviewKind==='all'||kind(p)===overviewKind);
 const digest=D.agentAnalytics?.[P];
 const info=weekly?'账号近七日 · '+daily.filter(r=>Number.isFinite(r[metric])).length+' 天有逐日数据':isX?'按日统计 · '+daily.filter(r=>Number.isFinite(r.views)).length+' 天有观看数据':'按发表日计算篇均 · '+primary.length+' 条计入';
 return `<section class="box analytics" data-side="${P}"><div class="summaryTop"><div class="row analytics-row">${head}${limit}</div>
 <div class="metrics">${kpis}</div></div><div class="summaryPlot">
 <div class="row chartLabel"><b>${metrics[metric]}趋势</b><small>${info}</small></div>${trend}
 <div class="row dashMeta"><small>${weekly?'账号统计截至 '+esc(week.end):isX?'逐日统计截至 '+esc(recent[0]||'暂无'):digest?'作品采集 '+esc(digest.when.slice(5,16).replace('T',' ')):'历史报表'}${isX&&daily.some(r=>r[metric]==null)?' · 部分日期缺数据':''}</small><a class="plain" href="#${P}-history">账号诊断 ${icon('arrow',14)}</a></div>
 </div><div class="summaryList">${typeTabs}${dashboardWorks(P,viewList)}</div></section>`;

}
const recState=r=>r?({unpublished:'未发表 · 已留草稿',published:'已发表',failed:'提交失败',pending:'待核实'}[r.state]||'待核实'):'未提交';
const combined=p=>Object.keys(p.records).length===0?(p.approved?'已通过':'未发布'):['wx','xhs'].every(k=>p.records[k]?.state==='published')?'已发表':'查看回执';
function todayCard(){
 const p=D.packs[0];if(!p)return `<aside class="box">还没有图文稿</aside>`;
 return `<aside class="box today"><div class="row"><h2>${p.date===D.today?'今日图文':'最近图文'}</h2><span class="badge">${combined(p)}</span></div>
 <button data-a="pack" data-v="${p.date}" aria-label="查看图文" class="stack">${p.ready?[2,1,0].filter(i=>p.xhs.cards[i]).map(i=>`<img src="${image(p,i)}" alt="第 ${i+1} 张">`).join(''):'请生成图文'}</button>
 <h3>${esc(p.topic)}</h3><p>${wxLabel(p)}${wxFormat(p)==='newspic'?' '+(p.wxpic?.cards.length||0)+' 图':''}　/　小红书 ${p.xhs.cards.length} 图</p>
 ${btn('pack','查看双端稿件'+icon('arrow'),'button primary',p.date)}</aside>`;
}
function feature(){
 const pair=reviewPosts(D.settings);
 const open=btn('reference','选择同题作品 '+icon('compare',16),'button primary');
 if(pair.every(Boolean)){
   const list=pair.map(p=>`<div><div class="muted">${platform(p.platform)} · ${p.platform==='wx'?kind(p):esc(p.type||'笔记')}　${p.publicationOnly?'暂无阅读统计':'截至 '+esc(p.asof)}</div>${btn('post',esc(p.title),'em',p.key)}
   <p>${p.platform==='wx'?(p.displayCount?'首页阅读 ':'阅读人数 ')+num(p.views)+'　分享 '+num(p.shares)+'　分享率 '+fmtQuality('shareRate',p.shareRate):'观看 '+num(p.views)+'　收藏 '+num(p.saves)+'　封面点击率 '+fmtQuality('ctr',p.ctr)}</p></div>`).join('');
   return `<section class="box study"><div class="row"><h2>同题复盘</h2>${open}</div><div class="studybody">${list}</div></section>`;
 }
 const lucky=D.posts.find(p=>p.platform==='xhs'&&p.noteId==='6b05b3330000000022039d3c');
 const p=lucky?.bench?lucky:D.posts.find(p=>p.platform==='xhs'&&p.bench?.ctr&&p.bench?.interaction);
 if(!p)return `<section class="box study"><div class="row"><h2>同题复盘</h2>${open}</div><p class="reviewEmpty">选一篇公众号作品和一篇小红书笔记，保存后在这里查看同题表现。</p></section>`;
 const meters=['ctr','interaction'].filter(k=>p.bench[k]).map(k=>{
   const [v,m]=p.bench[k],scale=Math.max(v,m,0.01);
   return `<div><div class="row">${qualityFields[k]}<strong>${fmtQuality(k,v)}</strong></div><div class="meter"><i style="width:${100*v/scale}%"></i></div>
   <div class="meter mutedbar"><i style="width:${100*m/scale}%"></i></div><small>同类中位数 ${fmtQuality(k,m)}</small></div>`;
 }).join('');
 const archive=p===lucky?'<details class="reviewArchive"><summary>历史案例 · 2026.11.30</summary><p>当时的封面点击率为 8%，同类中位数为 20%。互动率为 13.3%，同类中位数为 5.4%。</p></details>':'';
 return `<section class="box study"><div class="row"><h2>单篇复盘</h2>${open}</div>
 <div class="studybody"><div><div class="muted">${logo('xhs')} ${esc(p.type||'笔记')} · 最新诊断截至 ${esc(p.benchDate)}</div>
 ${btn('post',esc(p.title),'em',p.key)}<p>${reviewAdvice(p)}</p>
 <div class="reviewLinks">${btn('post','查看最新诊断 '+icon('arrow',14),'plain',p.key)}${archive}</div></div>
 <div class="meters">${meters}</div></div></section>`;
}
function home(){
 const lead=D.packs.find(p=>p.date===D.today)||current();
 const t=new Date(D.today+'T12:00:00+08:00');
 const wx=wxWorks(),latest=wx[0]?.date,alerts=[];
 if(!D.wxReady)alerts.push(['公众号接口未连接'+(latest?'，已收录作品最近发表于 '+latest:''),'#wx-history','查看公众号']);
 if(!D.packs.some(p=>p.date===D.today))alerts.push(['今日尚无排版稿','#library','去选题']);
 const pending=D.packs.filter(p=>Object.values(p.records||{}).some(r=>r.state==='failed'||r.state==='pending'));
 if(pending.length)alerts.push([pending.length+' 组稿件有待核实或失败的回执','#publish','核对回执']);
 return title('运营总览',`${t.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'})}　·　${D.settings.schedule?'每日 '+esc(D.settings.schedule):'尚未排期'}　·　${modes[D.settings.mode]}`, btn('recent','近期作品','button')+btn('agentSync',icon('sync',15)+' 同步采集器','button primary'))+
 (lead?`<section class="homeStrip"><div><span>${lead.date===D.today?'今日图文':'最近图文'}</span><b>${esc(lead.topic)}</b><small>${esc(combined(lead))}</small></div>${btn('pack','查看稿件 '+icon('arrow',14),'plain',lead.date)}</section>`:'')+
 `<div class="dualHome">${analytics('xhs')}${analytics('wx')}</div>
 ${lead?'':'<div class="homeBottom">'+todayCard()+'</div>'}`+
 (alerts.length?`<section class="box notices"><h2>运营提醒</h2>${alerts.map(([text,href,label])=>`<div class="row"><span>${esc(text)}</span><a class="plain" href="${href}">${label} ${icon('arrow',14)}</a></div>`).join('')}</section>`:'');
}


const input=(id,ph,v='')=>`<input type="search" id="${id}" aria-label="${ph}" name="${id}" placeholder="${ph}…" value="${esc(v)}" autocomplete="off">`;
function recentRows(){
 const wx=P==='wx';
 const arr=(wx?wxWorks():D.posts).filter(p=>!p.referenceOnly&&p.platform===P&&(!wx||overviewKind==='all'||kind(p)===overviewKind)).slice(0,5);
 const head=['作品','发布日期',wx?'阅读':'观看',wx?'分享率':'封面点击率','点赞','评论','收藏','分享','涨粉','统计截至'];
 const rows=arr.map(p=>{
  const tag=wx?kind(p)+(p.publicationOnly?' · 暂无统计':p.displayCount?' · 首页':''):p.type||'笔记';
  const quality=wx?'shareRate':'ctr';
  const cells=[p.date||'—',num(p.views),fmtQuality(quality,p[quality]),...['likes','comments','saves','shares','followers'].map(k=>num(p[k])),p.publicationOnly?'—':p.asof||'—'];
  return `<tr><td>${btn('post',logo(p.platform)+`<span>${esc(p.title)}<small>${esc(p.account||'账号未注明')}　${esc(tag)}</small></span>`,'rowlink',p.key)}</td>
   ${cells.map((x,i)=>`<td data-label="${head[i+1]}">${esc(x)}</td>`).join('')}</tr>`;
 }).join('');
 return `<div class="scroll recentTable"><table><thead><tr>${head.map(t=>`<th>${t}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>${arr.length?'':'<p class="empty">没有匹配的作品，试试其他关键词或类型。</p>'}`;
}
function tableBox(){
 return `<div class="box tablebox"><div class="row tools"><h2>${P==='wx'?'公众号':'小红书'} · 最近 5 条</h2><a class="plain" href="#posts">全部作品 ${icon('arrow')}</a></div><div id="table">${recentRows()}</div></div>`;
}
function setPostScope(scope,reset=false){
 if(reset||scope!==postFilter){
   kw='';postKind='all';noteType='all';wxDiagnosticId='';
 }
 postFilter=scope;
}
function selectWxKind(value){
 postKind=value;wxDiagnosticId='';draw();
}
function qualityTable(){
 const x=postFilter==='xhs',w=postFilter==='wx';
 const columns={views:w?'阅读':x?'观看':'阅读 / 观看',...(!w?{exposure:'曝光',ctr:'封面点击率'}:{}),avgSeconds:w?'平均停留':x?'平均观看':'平均停留 / 观看',completion:w?'完读率':x?'完播率':'完读 / 完播',...(x?{exit2:'2 秒退出率'}:{}),saves:'收藏',shares:'分享',...(x?{saveRate:'收藏率'}:{}),shareRate:'分享率',followers:'涨粉',likes:'点赞',comments:'评论'};
 const scope=w?wxWorks():D.posts.filter(p=>postFilter==='all'||p.platform===postFilter);
 const search=kw.trim().toLowerCase();
 const items=scope.filter(p=>(!w||postKind==='all'||kind(p)===postKind)&&(!x||noteType==='all'||p.type===noteType)&&p.title.toLowerCase().includes(search));
 const filtered=search||(w&&postKind!=='all')||(x&&noteType!=='all');
 const notice=filtered?`<div class="workFilterState"><span role="status">已筛选 ${items.length} / ${scope.length} 条作品</span>${btn('clearWorks','清除筛选','plain')}</div>`:'';
 if(order!=='date')items.sort((a,b)=>(b[order]??-Infinity)-(a[order]??-Infinity));
 const head=Object.entries(columns).map(([k,label])=>`<th class="${k===order?'qKey':''}">${label}</th>`).join('');
 const scales={};
 for(const p of items){
   if(p.referenceOnly||p.displayCount||p.publicationOnly)continue;
   for(const k of ['views','shareRate','saveRate','completion','ctr']){
     if(Number.isFinite(p[k]))scales[p.platform+k]=Math.max(scales[p.platform+k]||0,p[k]);
   }
 }
 const text=items.map(p=>{
  const wx=p.platform==='wx',q=p.qualitySnapshot;
  const label=wx?kind(p)+(p.publicationOnly?' · 暂无统计':'')+(p.displayCount?' · 首页':'')+(p.referenceOnly?' · 历史参考':''):p.type;
  const mobile=wx?(p.avgSeconds==null&&p.completion==null?['views','shares','shareRate','likes']:['views','avgSeconds','completion','shares']):['views','ctr','avgSeconds',p.type==='视频'&&p.completion!=null?'completion':'saves'];
  if(order!=='date'&&!mobile.includes(order)&&p[order]!=null)mobile[3]=order;
  const row=Object.keys(columns).map(k=>{
    const dated=wx&&['avgSeconds','completion'].includes(k)&&q.date!==p.asof&&p[k]!=null;
    const name=({views:wx?'阅读':'观看',avgSeconds:wx?'停留':'观看时长',completion:wx?'完读率':'完播率',ctr:'点击率',exit2:'2秒退出率'})[k]||columns[k];
    return `<td data-label="${name}" style="order:${mobile.includes(k)?mobile.indexOf(k):4}" class="${k===order?'qKey ':''}phoneMetric">${fmtQuality(k,p[k])}${!p.referenceOnly&&!p.displayCount&&!p.publicationOnly?DataArt.bar(p[k],scales[p.platform+k]):''}${dated?'<small>'+esc(q.date)+'</small>':''}</td>`;
  }).join('');
  return `<tr data-channel="${p.platform==='wx'?'wx':'xhs'}"><td>${btn('post',logo(p.platform)+`<span>${esc(p.title)}<small>${esc(p.account||'账号未注明')}　${esc(label)}</small></span>`,'rowlink',p.key)}</td>
   <td>${esc(p.date||'—')}${p.publicationOnly?'':'<span class="mobileThrough">　统计截至 '+esc(p.asof)+'</span>'}</td>${row}<td>${p.publicationOnly?'—':esc(p.asof)}</td></tr>`;
 }).join('');
 return `${notice}${DataArt.works(items)}<div class="scroll"><table><thead><tr><th>作品</th><th>发布日期</th>${head}<th>统计截至</th></tr></thead><tbody>${text}</tbody></table></div>${items.length?'':'<p class="empty">没有匹配的作品，试试其他关键词或类型。</p>'}`;
}
function worksPanel(){
 const wx=postFilter==='wx',red=postFilter==='xhs';
 const orders={date:'按时间',views:'按阅读或观看',...(!wx?{exposure:'按曝光',ctr:'按封面点击率'}:{}),avgSeconds:wx?'按停留时长':'按观看或停留时长',completion:wx?'按完读率':red?'按完播率':'按完读或完播率',...(red?{exit2:'按 2 秒退出率',saveRate:'按收藏率'}:{}),saves:'按收藏',shares:'按分享',shareRate:'按分享率',followers:'按涨粉',likes:'按点赞',comments:'按评论'};
 if(!Object.hasOwn(orders,order))order='date';
 const types=wx?wxTypeFilter('postKind',postKind,'筛选公众号类型'):red?`<select id="noteType" aria-label="筛选笔记类型">${['all','图文','视频'].map(t=>`<option value="${t}" ${t===noteType?'selected':''}>${t==='all'?'全部类型':t}</option>`).join('')}</select>`:'';
 return `<div class="box tablebox workQuality"><div class="row tools"><div class="qTableTitle"><h2>作品明细</h2><small>按单篇累计，独立于账号统计周期</small></div>
 <div class="actions">${types}${input('search','搜索标题',kw)}<select id="order" aria-label="作品排序">${Object.entries(orders).map(([k,v])=>`<option value="${k}" ${order===k?'selected':''}>${v}</option>`).join('')}</select></div></div>
 <div id="table">${qualityTable()}</div></div>`;
}
function posts(){
 const current=location.hash.startsWith('#posts')?'#posts':location.hash;
 const tabs=[['#posts','全部作品'],['#compare','跨平台复盘']];
 const nav=`<nav class="workTabs" aria-label="作品数据视图">${tabs.map(([href,label])=>`<a href="${href}" ${href===current?'aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
 let panel;
 if(current==='#compare'){
   const pair=reviewPosts(D.settings);
   panel=feature()+(pair.every(Boolean)?'<section class="box">'+comparisonReadout(...pair)+'</section>':'');
 }else if(current==='#posts'){
   const group=postFilter==='wx'&&wxGroups().length>1?`<select id="group" aria-label="公众号报表来源">${wxOptions()}</select>`:'';
   panel=`<div class="qualityScope">${seg('filter',{all:'全部',xhs:'小红书',wx:'公众号'},postFilter)}${group}<small>共 ${(postFilter==='wx'?wxWorks():D.posts.filter(p=>postFilter==='all'||p.platform===postFilter)).length} 条作品</small></div>`+worksPanel()+
    `<div class="notes"><p>分享率和收藏率按同一报表的阅读或观看计算。缺少数据用「—」表示。</p>${D.notes.map(n=>`<p>${esc(n)}</p>`).join('')}</div>`;
 }
 return title('作品数据',esc(D.agentStatus||'尚未导入采集器快照'),btn('agentSync','同步采集器','plain'))+nav+panel;
}
function detail(key){
 const p=D.posts.find(x=>x.key===key);if(!p)return;
 const url=safeURL(p.url);
 const compareButton=$('#compareKind')?btn('close','返回跨平台内容复盘','button primary'):btn('compare','添加到同题对照','button primary',key);
 modal('单篇数据',`<div class="row">${platform(p.platform)} <span class="muted">${esc(p.account||'账号未注明')}</span></div><h3>${esc(p.title)}</h3>
 ${p.platform!=='wx'?'':p.typeFixed?`<p>公众号${kind(p)}　<small class="inline-type">平台已标注</small></p>`:`<div class="actions classify-row"><label for="wxKind">公众号类型</label><select id="wxKind">${wxTypeOptions(kind(p))}</select>${btn('classify','保存标记','button',p.key)}${p.typeManual?btn('resetType','撤销标记','plain',p.key):''}</div><small>${p.typeManual?'已按你的标记统计。':kind(p)==='贴图'?'同日另发的版本按贴图统计，可在此更正。':'原报表没有标注类型，默认按长文统计，可在此更正。'}</small>`}
 <p>发布于 ${esc((p.platform==='wx'?wxPublishedAt(p):p.date)||'未提供')}　${p.publicationOnly?'已收录发表记录，暂无阅读统计':'统计截至 '+esc(p.asof)}</p>${facts(p)}${extraQuality(p)}${p.pendingExposure?'<p>平台暂未显示曝光和封面点击率。</p>':''}${p.titleSource?'<p>报表未填标题，沿用'+esc(p.titleSource)+'中的名称。</p>':''}<p class="source">来源　${esc(p.source?.split('/').pop()||'未注明')}</p>
 <div class="actions">${url?link(url,'打开平台页面'):''}${compareButton}</div>`,p.platform==='wx');
}
function factGrid(row,labels){
 return `<dl class="facts">${Object.entries(labels).map(([k,t])=>`<div><dt>${t}</dt><dd>${fmtQuality(k,row[k])}</dd></div>`).join('')}</dl>`;
}
function facts(p,compare=false){
 if(!p)return '';
 if(p.platform==='xhs'){
  const quality=compare?{avgSeconds:'平均观看',...p.type==='视频'?{completion:'视频完播率',exit2:'2 秒退出率'}:{},shareRate:'分享率'}:{};
  return factGrid(p,{exposure:'曝光',ctr:'封面点击率',views:'观看',saves:'收藏',saveRate:'收藏率',shares:'分享',...quality,followers:'涨粉',likes:'点赞',comments:'评论'})+cohortBars(p);
 }
 const q=p.qualitySnapshot;
 const separate=p.wxDetail&&(p.displayCount||q.date!==p.asof||q.views!==p.views||q.shares!==p.shares);
 const quality={avgSeconds:'平均停留',completion:'完读率',fromShare:'分享带来阅读'};
 const current={views:p.displayCount?'首页阅读':'阅读人数',shares:p.displayCount?'首页分享':'分享人数',shareRate:p.displayCount?'首页分享率':'分享率',saves:'收藏人数',followers:'新增关注',likes:p.displayCount?'首页点赞':'点赞人数',comments:'评论'};
 const secondary=separate?`<div class="snapshotTitle">单篇报表 · 截至 ${esc(q.date)}</div>${factGrid(q,{views:'阅读人数',shares:'分享人数',shareRate:'分享率',...quality,saves:'收藏人数',followers:'新增关注'})}`:'';
 return `${factGrid({...p,fromShare:q.fromShare},{...current,...separate?{}:quality})}${secondary}${cohortBars(p)}`;
}
function reviewPosts(pair){
 return ['wx','xhs'].map(k=>D.posts.find(p=>p.platform===k&&p.key===pair[k+'Post']));
}
function reviewAdvice(p){
 const bench=p.bench||{};
 const valid=k=>Number.isFinite(bench[k]?.[0])&&Number.isFinite(bench[k]?.[1]);
 const below=k=>valid(k)&&bench[k][0]<bench[k][1];
 const good=k=>valid(k)&&bench[k][0]>bench[k][1];
 const video=p.type==='视频';
 if(below('ctr')){
  const preserve=good('interaction')?'互动率高于同类中位数，保留'+(video?'视频主体':'内页步骤')+'。':'';
  return `封面点击率低于同类中位数。${preserve}下一篇试用顾客会问的具体问题做封面，复看点击率。`;
 }
 if(video&&below('avgSeconds'))return '平均观看时长低于同类中位数。下一条试把演示结果放在开头，再看平均观看时长和 2 秒退出率。';
 if(below('interaction'))return '互动率低于同类中位数。下一篇试给出可直接使用的清单，再对照收藏率。';
 if(good('ctr'))return '封面点击率高于同类中位数。下一篇沿用封面结构，跟踪点击后的观看时长与收藏率。';
 if(p.views>0&&p.saves===0&&!video)return '这篇有观看，暂未记录收藏。下一篇可试加一页步骤清单，再观察收藏率。';
 if(!valid('ctr')&&!valid('interaction'))return '缺少平台同类基准。下次选同类型作品，在发布后相同天数复看点击率和'+(video?'完播率。':'收藏率。');
 return '本次没有明确的改版信号。下次保留内容结构，只改一个要素复测。';
}
function comparisonReadout(wx,xhs){
 if(!wx||!xhs)return '';
 const q=wx.qualitySnapshot;
 const wxSummary=wx.publicationOnly?'已收录发表记录，暂无阅读统计。':wx.wxDetail?`${esc(q.date)} 单篇报表记录 ${num(q.views)} 人阅读、${num(q.shares)} 人分享，分享率 ${fmtQuality('shareRate',q.shareRate)}。`:
  wx.displayCount?'只有首页展示值，需补充单篇报表核对阅读与分享人数。':`本篇分享率 ${fmtQuality('shareRate',wx.shareRate)}。`;
 const verify=kind(wx)==='贴图'?'贴图可尝试把结论放在首图，跟踪分享和收藏。':'长文可复查开头与标题是否一致，跟踪停留和完读率。';
 const benchmark=['ctr','interaction'].filter(k=>Number.isFinite(xhs.bench?.[k]?.[0])&&Number.isFinite(xhs.bench?.[k]?.[1])).map(k=>{
   const [v,m]=xhs.bench[k];return qualityFields[k]+' '+fmtQuality(k,v)+'，同类中位数 '+fmtQuality(k,m);
 }).join('。');
 return `<div class="comparisonReadout"><h3>分别看表现，下一篇怎么试</h3>
 <p><strong>公众号</strong>${wxSummary}${verify}</p>
 <p><strong>小红书</strong>${benchmark?'截至 '+esc(xhs.benchDate)+'，'+benchmark+'。':''}${reviewAdvice(xhs)}</p>
 <small>阅读与观看的统计口径不同。比率只在各自平台内核对，无法仅凭这组数据判断原因。</small></div>`;
}
function reference(key){
 const s=D.settings;
 const history=(s.reviewPairs||[]).map(reviewPosts).filter(pair=>pair.every(Boolean));
 const current=reviewPosts(s).every(Boolean);
 const historyPicker=history.length>(current?1:0)?`<label class="pairHistory">已保存组合<select id="pairHistory" aria-label="选择已保存组合"><option value="">查看最近 10 组配对</option>${history.map(([w,x],i)=>`<option value="${i}" data-wx="${esc(w.key)}" data-xhs="${esc(x.key)}">${esc(w.title)} ／ ${esc(x.title)}</option>`).join('')}</select></label>`:'';
 const col=k=>{
  const selected=D.posts.find(x=>x.key===key&&x.platform===k)?.key||s[k+'Post'];
  return `<section><div class="row compare-head">${platform(k)}${k==='wx'?wxTypeFilter('compareKind','all','筛选对照公众号类型'):''}</div>
  <select id="${k}Post" aria-label="${labels[k]}对照作品">${postOptions(k,selected)}</select>${k==='wx'?'<small id="compareHint" role="status"></small>':''}</section>`;
 };
 modal('跨平台内容复盘',`<div class="reviewIntro"><p><strong>同题对照</strong>　请选择同一选题的公众号作品与小红书笔记。保存后显示在跨平台复盘。</p>${importBtn()}</div>
 ${historyPicker}
 <div class="compare">${col('wx')}${col('xhs')}
 <section class="channelFacts" aria-label="公众号表现" id="wxFacts"></section>
 <section class="channelFacts" aria-label="小红书表现" id="xhsFacts"></section></div>
 <div id="reviewReadout" aria-live="polite"></div>
 <section class="reviewReference"><div class="row"><h3>日更参考 · 可选</h3>${link(refURL,'打开指定公众号原文')}</div>
 <p>这条原文链接固定不变。参考文字供日更选题使用，可单独保存，和上方作品配对无关。</p>
 <label>参考文章标题<input id="refTitle" maxlength="280" placeholder="填写参考标题…" value="${esc(s.referenceTitle)}"></label>
 <label>参考正文或要保留的思路<textarea id="refText" rows="3" maxlength="25000" placeholder="写下下次创作要保留的内容…">${esc(s.referenceText)}</textarea></label>
 ${btn('saveReferenceOnly','仅保存参考','button')}</section>
 <div class="reviewFooter"><span id="reviewStatus" role="status"></span><div class="actions">
 ${s.wxPost||s.xhsPost?btn('unpair','解除配对','plain'):''}${btn('saveRef','保存配对','button primary')}</div></div>`,true);
 for(const id of ['#refTitle','#refText'])$(id).addEventListener('input',reviewStatus);
 $('#pairHistory')?.addEventListener('change',e=>{
  const keys=e.target.selectedOptions[0]?.dataset;if(!keys?.wx)return;
  $('#compareKind').value='all';
  for(const k of ['wx','xhs'])$('#'+k+'Post').innerHTML=postOptions(k,keys[k]);
  filterComparison('all');
 });
 filterComparison('all');
}
function comparisonChanged(){
 return !!$('#refTitle')&&($('#refTitle').value!==D.settings.referenceTitle||$('#refText').value!==D.settings.referenceText);
}
function reviewSelection(){
 return {wxPost:$('#wxPost').value,xhsPost:$('#xhsPost').value};
}
function reviewStatus(){
 const {wxPost,xhsPost}=reviewSelection(),s=D.settings,ref=comparisonChanged();
 const both=!!wxPost&&!!xhsPost,active=both&&s.wxPost===wxPost&&s.xhsPost===xhsPost;
 const existing=$('#pairHistory');
 if(existing)existing.value=Array.from(existing.options).find(o=>o.dataset.wx===wxPost&&o.dataset.xhs===xhsPost)?.value||'';
 const status=active?'已保存配对':existing?.value?'正在查看历史配对':both?'待确认同题':!wxPost&&!xhsPost?'请各选一篇作品':'还需选择'+(wxPost?'小红书笔记':'公众号作品');
 $('#reviewStatus').textContent=status+(ref?' · 参考未保存':'');
 const save=$('#dialog [data-a=saveRef]'),remove=$('#dialog [data-a=unpair]');
 save.disabled=!both||active&&!ref;
 save.textContent=ref?'保存配对和参考':existing?.value&&!active?'设为当前配对':'保存配对';
 $('#dialog [data-a=saveReferenceOnly]').disabled=!ref;
 if(remove)remove.hidden=!active&&reviewPosts(s).every(Boolean);
}
function filterComparison(value){
 for(const k of ['wx','xhs']){
   const select=$('#'+k+'Post'),selected=select.value;
   select.innerHTML=postOptions(k,selected,k==='wx'?value:'all');
   if(k==='wx'&&selected&&!select.value){
    const p=D.posts.find(p=>p.key===selected&&p.platform==='wx');
    if(p){
     const retained=new Option('已选 · '+kind(p)+'　'+p.title,selected,true,true);
     retained.dataset.retained='true';select.add(retained);
    }
   }
 }
 updateFacts('wx');updateFacts('xhs');
}
function updateFacts(k){
 const p=D.posts.find(x=>x.key===$('#'+k+'Post').value&&x.platform===k);
 $('#'+k+'Facts').innerHTML=p?`<p class="selectedTitle">${logo(k)}<span>${esc(p.title)}</span></p><small>${k==='wx'?kind(p):esc(p.type||'笔记')} · ${esc(p.account||'账号未注明')} · ${p.publicationOnly?'暂无阅读统计':'截至 '+esc(p.asof)}</small>
 ${facts(p,true)}${btn('post','查看单篇明细 '+icon('arrow',14),'plain',p.key)}`:'';
 if(k==='wx'){
  $('#wxPost [data-retained]:not(:checked)')?.remove();
  const type=$('#compareKind').value;
  const available=D.posts.some(x=>x.platform==='wx'&&kind(x)===type);
  $('#compareHint').textContent=type==='all'?'':(available?'':'暂无此类型作品。')+(p&&kind(p)!==type?'保留已选'+kind(p)+'，筛选只影响候选列表。':'');
 }
 $('#reviewReadout').innerHTML=comparisonReadout(...reviewPosts(reviewSelection()));
 reviewStatus();
}
async function saveComparison(action){
 const pair=reviewSelection();
 const ref={referenceTitle:$('#refTitle').value,referenceText:$('#refText').value};
 const submit=async (fields,message)=>{
   const pending=Array.from(dlg.querySelectorAll(':is(input,textarea,select,button):enabled'));
   pending.forEach(control=>control.disabled=true);
   try{return await send('settings',fields,message)}
   finally{pending.forEach(control=>control.disabled=false)}
 };
 if(action==='unpair'){
  if(comparisonChanged())throw Error('请先保存或还原参考文字，再解除配对。');
  if(!confirm('从跨平台复盘和已保存组合中解除当前配对？两篇作品与日更参考会保留。'))return;
  return submit({wxPost:'',xhsPost:''},'已解除配对，作品与日更参考保留');
 }
 if(action==='saveReferenceOnly')return submit(ref,'日更参考已保存，作品配对未变');
 if(!reviewPosts(pair).every(Boolean))throw Error('请完整选择两端作品，原有配对已保留。');
 const changed=comparisonChanged();
 return submit(changed?{...pair,...ref}:pair,changed?'配对和日更参考已保存':'配对已保存至跨平台复盘');
}
function libRows(){
 const arr=originals().filter(p=>p.source!=="自主运营"&&!p.news&&!p.parent&&(cat==='all'||cat===p.topic)&&(p.title+p.tags.join('')+p.body).toLowerCase().includes(libkw.toLowerCase()));
 return arr.map(p=>{
  let used=D.packs.filter(t=>t.sourceId===p.id).length;
  return `<article class="librow"><span class="index">${p.id}</span><div>${btn('script',esc(p.title),'em',p.id)}<small>${esc(p.topic)}　/　${p.cards.length} 页　${used?'已衍生 '+used+' 组':''}${flowLinked(p.id)}</small></div>
   <span class="topicActions">${btn('ideas','生成选题','button primary',p.id)}${flowEntry(p.id)}${btn('choose',flowChooseLabel(p.id,'下次优先'),D.settings.pick===p.id?'button selected':'plain',p.id)}${deleteButton(p.id)}</span></article>`;
 }).join('')||'<p class="empty">没有符合条件的原稿</p>';
}
function todayQueue(){
 const pack=D.packs.find(p=>p.date===D.today);
 const records=pack?.records||{};
 const rows=[];
 if(pack)for(const k of ['xhs','wx']){
   if(records[k])continue;
   const tab=k==='wx'&&wxFormat(pack)==='newspic'?'wxpic':k,item=pack[tab];
   if(!item)continue;
   const status=!pack.ready?'待排版':D.settings.mode==='hold'?'仅出稿':
     D.settings.mode==='review'&&!pack.approved?'待审核':
     k==='wx'&&!D.wxReady?'待配置接口':pack.approved?'已审核':'待发布';
   const label=tab==='xhs'?'小红书':wxLabel(pack);
   const thumb=pack.ready?`<img alt="" width="60" height="68" src="${image(pack,tab==='wx'?'wx':0,tab)}">`:'';
   rows.push(`<div class="todayRow" data-platform="${k}">
    <button data-a="todayPack" data-v="${tab}" aria-label="查看${label}稿件，${esc(item.title)}，${status}">
    ${thumb}<span class="todayText"><span class="todayMeta"><span class="platform">${logo(k)}${label}</span><span class="todayState">${status}</span></span><strong>${esc(item.title)}</strong></span>${icon('right',17)}</button></div>`);
 }
 const empty=!pack?'今天还没有排版稿。':['xhs','wx'].every(k=>records[k]?.state==='published')?'今天的稿件已全部发表。':Object.keys(records).length?'今天没有待发稿件，提交结果见发布记录。':'今天暂无可发布的稿件。';
 return `<section id="todayQueue" class="box" aria-labelledby="todayTitle">
 <div class="row"><h2 id="todayTitle">今日待发 <small>${rows.length} 条</small></h2><a class="plain" href="#publish">发布记录 ${icon('arrow',15)}</a></div>
 <div class="todayContent">${rows.join('')||`<p>${empty}</p>`}</div>
 <small class="todayNotice" role="status" hidden></small></section>`;
}
function library(){
 const actions=btn('trash','回收站'+(D.trash?.length?' · '+D.trash.length:''),'button');
 if(location.hash==='#claw')return clawPageView(D.trash?.length?actions:'');
 const source=originals().filter(p=>p.source!=="自主运营"&&!p.news&&!p.parent),topics=[...new Set(source.map(x=>x.topic))];
 if(cat!=='all'&&!topics.includes(cat))cat='all';
 return title('选题库',`送到图文工坊后，Codex CLI 会用 GPT-6.3-Astra 生成三版预览，确认后再发布。设为「下次优先」后，日更会优先使用该选题。`,actions)+todayQueue()+operatorQueue()+newsSection()+`<h2 class="sourceHead">原稿库 <small>原稿 ${source.length} 篇 · ${source.reduce((n,p)=>n+p.cards.length,0)} 页图文脚本</small></h2><div class="box tablebox"><div class="ideaShort"><span>按思路出选题</span>${topics.map(k=>btn('ideaGroup',esc(k),'button',k)).join('')}</div><div class="row tools">${seg('cat',{all:'全部',...Object.fromEntries(topics.map(t=>[t,t]))},cat)}${input('libsearch','搜索标题、正文或话题',libkw)}</div><div id="libRows">${libRows()}</div></div>`;
}
async function showScript(id){
 let p=D.library.find(x=>x.id===id);
 if(!p&&D.packs.some(x=>x.sourceId===id)){
  const res=await fetch('/api/topic-source/'+encodeURIComponent(id));
  if(res.ok)p=await res.json();
 }
 if(!p)throw Error('原始选题暂不可用');
 if(p?.source==="微信 Claw")return showClaw(p);
 modal(p.news?'热点选题':p.parent?p.source+' · 相关原稿 '+p.parent:'原稿 '+p.id,`<h3>${esc(p.title)}</h3><p class="prose">${esc(p.body)}</p><p class="blue">${esc(p.tags.map(t=>'#'+t).join(' '))}</p>${p.cards.map((t,i)=>`<details><summary>第 ${i+1} 页脚本</summary><p class="prose">${esc(t)}</p></details>`).join('')}${p.directionWhy?`<p>${esc(p.directionWhy)}</p><small>关联作品 · ${esc(p.reference)}</small><p>${esc(p.sourceSummary)}</p>${p.sourceUrl?link(esc(p.sourceUrl),'查看报道原文'):''}`:''}<p class="source">${p.news?newsLink(p.news):esc(p.source)}</p>${/^\d{2}$/.test(id)?btn('ideas','生成选题','button primary',id):''}${sourceActions(id,'下次创作优先用此选题')}`,true);
}
function formatBar(p){
 if(editP==='wx')return '<div class="wx-format">仅保留长文预览，不发布</div>';
 if(editP==='xhs')return '';
 const target=editP==='wxpic'?'newspic':'news';
 if(!p[editP])return '';
 if(wxFormat(p)===target)return '<div class="wx-format"><strong>'+ (p.records.wx?'本期已选用此稿':'本期公众号拟发此稿')+'</strong></div>';
 if(!canEdit(p))return '<div class="wx-format">本期发布稿已锁定，当前为备选稿</div>';
 return '<div class="wx-format">'+btn('wxFormat','设为本期公众号发布稿','button',target)+'<small>保留两份稿件，不会立即发布。</small></div>';
}
function studio(){
 if(location.hash.startsWith('#studio-draft-'))return flowStudio();
 const p=current();if(!p)return title('图文工坊','从选题库送入草稿，生成后在这里预览。',flowShelfButton())+astraList();
 const wx=editP==='wx',pic=editP==='wxpic',item=p[editP],caption=wx?'公众号长文':labels[editP];
 const imgs=wx?['wx']:(item?.cards||[]).map((_,i)=>i);
 slide=Math.max(0,Math.min(slide,imgs.length-1));
 const idx=wx?'wx':slide,src=image(p,idx,editP),bundle=pic?'newspic':wx?'news':'xhs';
 const tabs={xhs:platform('xhs'),wx:`<span class="platform">${logo('wx')}公众号长文</span>`,wxpic:`<span class="platform">${logo('wx')}公众号贴图</span>`};
 const packagePath=`/bundle/${p.date}/${p.version}`;
 const download=p.ready&&item?`<a class="quiet" href="${packagePath}/${bundle}.zip" data-pack-download download="tuwen-${p.date}-${bundle}.zip">${icon('down',15)}下载${pic?'贴图':wx?'长文':'小红书'}包</a>`:'';
 const preview=!p.ready?'请重新排版':`<button data-a="zoom" aria-label="查看原图"><img class="hero ${wx?'widepic':''}" src="${src}" alt="${caption}${wx?'封面':'第 '+(slide+1)+' 张'}"></button>
 ${wx?'':`<div class="thumbs" role="group" aria-label="图片页码">${imgs.map(i=>`<button data-a="slide" data-v="${i}" aria-pressed="${i===slide}" class="${i===slide?'active':''}"><img alt="第 ${i+1} 页" src="${image(p,i,editP)}"></button>`).join('')}</div>`}
 ${pic&&imgs.length>1?`<div class="pic-navigation"><button data-a="picPage" data-v="${slide-1}" aria-label="上一张" ${!slide?'disabled':''}>${icon('left')}</button><span aria-live="polite">第 ${slide+1} / ${imgs.length} 张${!slide?' · 封面':''}</span><button data-a="picPage" data-v="${slide+1}" aria-label="下一张" ${slide===imgs.length-1?'disabled':''}>${icon('right')}</button></div>`:''}
 <div class="actions pic-downloads"><a class="quiet" href="${src}" download>${icon('down',15)}下载${wx?'公众号封面':'第 '+(slide+1)+' 张'}</a>${download}</div>`;
 const content=item?`<div class="split"><div class="preview">${preview}</div><div class="copy">
 <div class="row"><small>${caption}${pic?'说明':''}　${item.body.length} 字符</small><div class="actions">${btn('copy',pic?'复制说明':'复制正文','plain')}${canEdit(p)?btn('edit',icon('edit',15)+'编辑','plain'):''}</div></div>
 <h2>${esc(item.title)}</h2><article class="prose">${esc(item.body)}</article>
 ${pic?`<p class="pic-desc">${imgs.length} 张贴图，首张用作封面。<br>图片和说明独立于公众号长文及小红书稿件。</p>`:''}</div></div>`:
 `<div class="empty pic-empty"><p>本期暂无公众号贴图。</p>${canEdit(p)?btn('edit','新建贴图','button'):''}</div>`;
 return title('图文工坊',esc(p.topic),flowShelfButton()+`<select id="datePick" aria-label="稿件日期">${D.packs.map(a=>`<option ${p.date===a.date?'selected':''}>${a.date}</option>`).join('')}</select>${p.ready?`<a class="button" href="${packagePath}.zip" data-pack-download download="tuwen-${p.date}.zip">${icon('down')}下载发布包</a>`:''}${!wx&&item&&p.ready?btn('kimiOpen',p.records?.[pic?'wx':'xhs']?'查看发布状态':pic?'Kimi 发布公众号贴图':'Kimi 发布小红书','button primary',editP):''}`)+
 astraList()+`<div class="box work"><div class="row studio-tabs">${seg('editor',tabs,editP)}<span class="badge">${combined(p)}</span></div>
 ${formatBar(p)}${content}
 <div class="footrow"><p>${esc(p.reason)}</p>${p.sourceId?btn('script','查看原稿 '+icon('arrow'),'plain',p.sourceId):''}</div></div>
 <div class="endactions">${link(wx||pic?'https://mp.weixin.qq.com/':'https://creator.xiaohongshu.com/','前往'+(pic?'公众号':labels[editP])+'后台','button')}${D.settings.mode==='review'&&!p.approved?btn('approve','双端稿件审核通过','button primary'):'<a href="#publish" class="button primary">查看发布记录</a>'}</div>`;
}
// A stale bookmark must never silently download the current version.
document.addEventListener('click',async e=>{
 const link=e.target.closest('a[data-pack-download]');
 if(!link||e.defaultPrevented||e.altKey||e.ctrlKey||e.shiftKey||e.metaKey)return;
 e.preventDefault();
 if(link.hasAttribute('aria-busy'))return;
 link.setAttribute('aria-busy','true');
 try{
  const res=await fetch(link.href,{cache:'no-store'});
  if(!res.ok)throw Error((await res.json()).error);
  const file=document.createElement('a');
  file.href=URL.createObjectURL(await res.blob());file.download=link.download;
  document.body.appendChild(file);file.click();file.remove();
  setTimeout(()=>URL.revokeObjectURL(file.href),30000);
 }catch(err){toast(err.message||'下载失败，请刷新后重试')}
 finally{link.removeAttribute('aria-busy')}
});
const editField=(name,id,val,n)=>`<label>${name}<textarea id="${id}" name="${id}" rows="${n}">${esc(val)}</textarea></label>`;
function picFields(cards){
 const move=(action,name,i,disabled)=>`<button data-a="${action}" data-v="${i}" class="plain" aria-label="${name}第 ${i+1} 张" ${disabled?'disabled':''}>${name}</button>`;
 return cards.map((c,i)=>`<section class="pic-card">
 <div class="row"><strong>第 ${i+1} 张${i===0?' · 封面':''}</strong>
 <div class="actions">${move('picUp','上移',i,i===0)}${move('picDown','下移',i,i===cards.length-1)}${move('picRemove','移除',i,cards.length===1)}</div></div>
 <div class="editrow">${editField('图片标题','t'+i,c.title,3)}${editField('图片文字','c'+i,c.text,6)}</div></section>`).join('')+
 `<div class="row"><button class="button" data-a="picAdd" ${cards.length>=20?'disabled':''}>＋ 新增贴图</button><small>${cards.length} / 20 张</small></div>`;
}
function picValues(){
 return $$('#picCards .pic-card').map((_,i)=>({title:$('#t'+i).value,text:$('#c'+i).value}));
}
// These references live only for the lifetime of this specific editing session.
let packSession=null;
const packEditorActive=()=>dlg.open&&packSession?.form.isConnected;
const packEditorValues=()=>JSON.stringify($$('#packEditor input,#packEditor textarea').map(n=>n.value));
const packDirty=()=>packEditorActive()&&packEditorValues()!==packSession.initial;
function canLeavePackEditor(){
 if(!packEditorActive())return true;
 if(packSession.form.disabled)return false;
 return !packDirty()||confirm('放弃本次修改并关闭？按「取消」继续编辑。');
}
addEventListener('beforeunload',e=>{
 if(packEditorActive()&&(packSession.form.disabled||packDirty())){e.preventDefault();e.returnValue=true}
});
function packEditStatus(){
 const text=packDirty()?'有未保存的修改':'尚无修改';
 if($('#packState').textContent!==text)$('#packState').textContent=text;
}
function changePicture(action,i){
 if(!packEditorActive()||packSession.form.disabled)return;
 const cards=picValues();
 const undo=$('#picUndo');
 if(action==='picUndo'){
  if(!packSession.removed||cards.length>=20)return;
  i=Math.min(packSession.removed.index,cards.length);
  cards.splice(i,0,packSession.removed.card);
  packSession.removed=null;undo.hidden=true;
 }else if(action==='picAdd'){
  if(cards.length>=20)return;
  i=cards.length;cards.push({title:'',text:''});
 }else if(action==='picRemove'){
  if(cards.length===1||!cards[i])return;
  packSession.removed={index:i,card:cards[i]};
  $('#picUndoText').textContent=i===0?'已移除首图，下一张改为封面':'已移除第 '+(i+1)+' 张';
  undo.hidden=false;
  cards.splice(i,1);i=Math.min(i,cards.length-1);
 }else{
  const target=i+(action==='picUp'?-1:1);
  if(!cards[target])return;
  [cards[i],cards[target]]=[cards[target],cards[i]];i=target;
 }
 $('#picCards').innerHTML=picFields(cards);
 $('#picUndo [data-a=picUndo]').disabled=cards.length>=20;
 packEditStatus();
 const field=$('#t'+i);field.closest('.pic-card').scrollIntoView({block:'nearest'});
 (action==='picRemove'?$('#picUndo [data-a=picUndo]'):field).focus({preventScroll:true});
}
function edit(p=current(),channel=editP,fromDraft=null){
 const editP=channel,wx=editP==='wx',pic=editP==='wxpic',b=p[editP]||{title:'',body:'',cards:[{title:'',text:''}]};
 if(!canEdit(p))throw Error('本期稿件已锁定');
 const fields=wx?editField('封面文字','cover',b.cover,2):pic?
 `<p>首张作为封面。每张标题最多两行、30 字，图片文字最多 16 行、195 字。内容过密时请拆开。表格用全角竖线「｜」分列，行数为 2 至 7 行，列数为 2 至 4 列。</p>
 <div id="picCards">${picFields(b.cards)}</div>`:
 b.cards.map((c,i)=>`<div class="editrow">${editField('第 '+(i+1)+' 张标题','t'+i,c.title,3)}${editField('图片文字','c'+i,c.text,5)}</div>`).join('');
 modal('编辑'+labels[editP]+'稿件',`<fieldset id="packEditor" aria-label="编辑${wx?'公众号长文':labels[editP]}"><label>标题<input id="editTitle" name="editTitle" maxlength="${wx||pic?32:20}" value="${esc(b.title)}"></label>${editField(pic?'贴图说明':'正文','body',b.body,pic?5:10)}${fields}
 <p>保存时重新生成图片和发布包，保留上一个版本。${pic?'本期公众号拟发类型保持不变。':''}</p>
 <div class="packSaveBar">${pic?`<div id="picUndo" hidden><span id="picUndoText" role="status"></span>${btn('picUndo','撤销移除','plain')}</div>`:''}
 <div class="row"><small id="packState" role="status">尚无修改</small>${btn('savePack','保存并重新排版','button primary')}</div></div></fieldset>`,true);
 const form=$('#packEditor');
 packSession={form,initial:packEditorValues(),snapshot:fromDraft?{pack:structuredClone(p)}:draftCopy(),fromDraft,channel:editP};
 form.addEventListener('input',packEditStatus);
 dlg.addEventListener('close',()=>{if(!dlg.open&&packSession?.form===form)packSession=null},{once:true});
}
function draftCopy(){
 const p=current();
 if(!canEdit(p))throw Error('本期稿件已锁定');
 const {version,approved,records,ready,...pack}=structuredClone(p);
 return {version,pack};
}
async function selectWxFormat(fmt){
 const data=draftCopy();
 if(!Object.hasOwn(wxFormats,fmt)||fmt==='newspic'&&!data.pack.wxpic)throw Error('请先保存本期贴图');
 if(wxFormat(current())===fmt)return;
 data.pack.wxFormat=fmt;
 await send('make',data,'本期公众号拟发'+wxFormats[fmt]+'，未发布');
}
async function savePack(){
 if(!packEditorActive()||packSession.form.disabled)return;
 const {form,channel,snapshot}=packSession;
 const data=structuredClone(snapshot),{pack}=data;
 if(channel==='wxpic'&&!pack.wxpic)pack.wxpic={};
 const b=pack[channel];
 b.title=$('#editTitle').value;b.body=$('#body').value;
 if(channel==='wx')b.cover=$('#cover').value;
 else if(channel==='wxpic')b.cards=picValues();
 else b.cards.forEach((c,i)=>{c.title=$('#t'+i).value;c.text=$('#c'+i).value});
 const close=dlg.querySelector('.dialoghead [data-a="close"]');
 form.disabled=true;if(close)close.disabled=true;
 $('#packState').textContent='正在排版…';
 try{
  if(packSession.fromDraft)await send('workbench/edit',{...packSession.fromDraft,kind:channel,item:b},'已更新预览，请核对后发布');
  else await send('make',data,'已保存新版本并生成发布包')
 }
 finally{
  form.disabled=false;if(close)close.disabled=false;
  if(packEditorActive()&&form===packSession.form)packEditStatus();
 }
}
function publish(){
 const s=D.settings;
 return title('发布记录','每个选题在两端分别核对回执。待核实和失败的提交会锁定，请先去平台核实，避免重复发送。',btn('refreshReceipts',icon('sync')+'刷新回执','button'))+
 `<div class="box statuses"><div class="row"><h2>${icon('clock',19)} ${s.schedule?'每日 '+esc(s.schedule)+' · 北京时间':'尚未排期'}</h2><span class="badge">${modes[s.mode]}</span></div>
 <p>公众号　只发贴图，长文保留预览，每日最多一篇。<br>${D.wxReady?'已配置官方接口，权限以实际响应为准':'官方接口未配置。自主运营通过 Kimi 和刘量发布技能单独核对登录状态'}<br>小红书　刘量 · 执行时检查创作服务平台登录与操作权限</p><small id="receiptTime" role="status">本地回执更新于 ${loadedAt}</small></div>
 ${operatorQueue()}
 ${astraReceipts()}
 ${D.packs.map(p=>`<article class="box statuses"><div class="row"><h3>${p.date}　${esc(p.topic)}</h3>${btn('pack','查看稿件 '+icon('arrow'),'plain',p.date)}</div>${['wx','xhs'].map(k=>{
  const r=p.records[k],url=safeURL(r?.url);
  const selected=k==='wx'&&wxFormat(p)==='newspic'?p.wxpic:p[k];
  return `<div class="receipt">${k==='wx'?`<span class="platform">${logo(k)}${wxLabel(p)}</span>`:platform(k)}<div>${esc(r?.title||selected?.title||'缺少稿件')}<small>${esc(r?.detail||'暂无平台提交记录')} ${r?.at?esc(r.at.slice(0,16).replace('T',' ')):''}</small></div>${url?link(url,'查看发表'):`<span class="receiptState"><span class="badge">${recState(r)}</span>${r?link(k==='wx'?'https://mp.weixin.qq.com/':'https://creator.xiaohongshu.com/','去平台核实'):''}</span>`}</div>`;
 }).join('')}</article>`).join('')}`;
}


function connect(){
 const s=D.settings;
 modal('设置与数据同步',`<div id="modeLabel" class="safetyLabel" role="status">当前生效 · ${modes[s.mode]}</div><div class="row">${platform('wx')}<span class="badge">${D.wxReady?'已配置，待接口响应':'待配置接口'}</span></div>
 <p>历史资料只用于复盘。核实并绑定账号后，日报会用同名的本机配置访问官方接口。只发表图文，不群发。</p>
 <label>小红书名称<input id="studioXhs" maxlength="80" value="${esc(s.xhsAccount||'')}"></label><label>公众号名称<input id="account" value="${esc(s.wxAccount)}" name="account" maxlength="80" placeholder="请输入实际账号名称…" ${D.wxAccountLocked?'readonly':''}></label>
 ${D.wxAccountLocked?'<small>此名称已关联接口、同步或发布记录。更换前需核对历史归属。</small>':s.wxAccount?'<small>可更正未核验名称，已导入报表仍保留原账号归属。</small>':''}
 ${D.wxBindingReview?btn('reviewBinding','核对并更换公众号','plain'):''}
 <label>公众号发布类型<select id="wxFormat" disabled><option value="newspic" selected>贴图</option></select></label>
 <small>只发布公众号贴图和小红书图文。长文保留预览，历史数据照常同步。</small>
 <details><summary>公众号接口如何接入</summary><p>在本机运行环境中配置该号的 TW_WX_APPID、TW_WX_SECRET、TW_WX_ACCOUNT，名称须与上方一致。服务进程与每日任务都要能读取配置。请勿在此处或对话中填写密钥。没有接口权限时可导入后台报表。</p></details>
 ${btn('wxHistorySync','补充公众号历史','button')}<hr>
 <div class="row">${platform('xhs')} <span class="badge">刘量 · 需登录核验</span></div><p>每日任务在允许访问的创作服务平台核对账号、读取数据和提交图文。登录失效或不能操作时保留稿件。也可导入创作服务平台报表。</p>
 <hr><label>${s.schedule?'每日 '+esc(s.schedule)+'（北京时间）':'每日任务'}<select id="mode">${Object.entries(modes).map(([k,v])=>`<option value="${k}" ${k===s.mode?'selected':''}>${v}</option>`).join('')}</select></label>
 <p>核验后发布会在任务运行时向已核实的账号各发一篇。审核后发布会在下次运行时处理已通过的最新稿件。选择仅出稿会暂停对外发布。</p>
 <div id="separateSaves" hidden><div class="actions">${btn('saveAccount','仅保存账号','button')}${btn('saveMode','仅保存发布偏好','button')}</div></div>
 <div class="actions">${btn('saveSettings','保存设置','button primary')}${importBtn()}${btn('reload',icon('sync')+'刷新数据','plain')}</div>`);
}
function importer(plat=['posts','diagnostics'].includes(route())&&postFilter!=='all'?postFilter:P){
 modal('导入后台报表',`<div class="actions links">${link('https://mp.weixin.qq.com/','微信公众平台')}${link('https://creator.xiaohongshu.com/','小红书创作服务平台')}</div>
 <label>报表平台<select id="plat"><option value="xhs">小红书</option><option value="wx">公众号</option></select></label>
 <div class="editrow"><label>报表账号<input id="owner"></label><label>数据截止日<input type="date" id="asof" value="${D.today}" max="${D.today}"></label></div>
 <p id="filehint"></p><label>选择报表文件<input type="file" multiple id="files" name="files" aria-describedby="filehint" accept=".xls,.csv,.xlsx,.json"></label>
 <p id="workHint">作品表需要标题、发布日期及阅读人数或观看量。未知指标留空。相同账号、标题和发布日期的较新数据会更新旧记录。</p>
 <p id="wxListHint" hidden>没有阅读数据也可导入发表清单。请保留标题、发表时间、发表类型（长文或贴图）和发表状态（已发表、已发布、已群发或公开）。补充统计时请保持标题、日期和类型一致。
 <a class="plain" id="wxListTemplate" href="data:text/csv;charset=utf-8,${encodeURIComponent('\ufeff标题,发表时间,发表类型,发表状态,链接\r\n')}" download="公众号发表清单.csv">${icon('down',15)}发表清单模板</a></p>
 <div class="actions">${btn('upload','导入并核对','button primary')}<a href="/template.csv" class="plain" download>${icon('down',15)}作品表模板</a></div>`);
 $('#plat').value=plat;toggleImport();
}
function toggleImport(){
 const x=$('#plat').value==='xhs';
 $('#workHint').hidden=!x;$('#wxListHint').hidden=x;
 $('#owner').value=x?D.settings.xhsAccount:(D.settings.wxAccount||wxGroup||D.wxProfile?.account_name||'');$('#owner').readOnly=x||!!D.settings.wxAccount;
 $('#filehint').textContent=x?'刘量账号可导入「近7日」「近30日」趋势报表，或按作品表模板整理的公开笔记。导入官方「笔记列表明细表.xlsx」时，请同时选择同批「笔记状态.json」核对公开状态，并保持截止日一致。':'支持公众号单篇明细、账号趋势（XLS），以及发表清单和批量作品表（CSV / XLSX）。请核对账号和统计截止日。';
}
async function upload(){
 const list=Array.from($('#files').files);if(!list.length)throw Error('请选择报表');
 if(list.some(x=>x.size>8000000)||list.reduce((n,x)=>n+x.size,0)>16000000)throw Error('单份报表限 8 MB，每批限 16 MB');
 const files=await Promise.all(list.map(file=>new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve({name:file.name,bytes:reader.result.split(',')[1]});reader.onerror=()=>reject(Error('文件读取失败'));reader.readAsDataURL(file);
 })));
 const plat=$('#plat').value,account=$('#owner').value.trim();
 const out=await send('import',{files,platform:plat,account,asof:$('#asof').value});
 P=plat;if(P==='wx'){wxGroup=account;wxDiagnosticId='';if(postFilter==='wx')setPostScope('wx',true)}
 reportNotice=out;draw();
 if(dlg.open)dlg.querySelector('.dialogbody').insertAdjacentHTML('afterbegin',reportResult());
 else $('.reportResult')?.scrollIntoView({block:'nearest'});
 toast(out.message||'报表已处理');
}
let reportNotice=null;
function reportResult(){
 const out=reportNotice;
 if(!out)return '';
 const names={...qualityFields,type:'类型',url:'链接',noteId:'笔记 ID'};
 const value=(key,v)=>typeof v==='string'?esc(v||'—'):fmtQuality(key,v);
 const details=(out.conflictDetails||[]).map(c=>`<p>${esc(c.title)} · ${esc(c.asof)}　${Object.entries(c.changes).map(([key,[old,next]])=>`${esc(names[key]||key)}　保留 ${value(key,old)} / 导入 ${value(key,next)}`).join('，')}</p>`).join('');
 return `<section class="reportResult" role="status"><div class="row"><strong>${esc(out.message||'已处理本批报表')}</strong>${btn('dismissReport','收起','plain')}</div>${details?' <details open><summary>查看冲突明细（最多 10 条）</summary>'+details+'</details>':''}</section>`;
}
let collectTick=0,collectPoll=false;
function showCollection(){
 const b=main.querySelector('[data-a="agentSync"]');
 clearTimeout(collectTick);
 if(!b||!D.collector)return;
 let panel=main.querySelector('.collectLine');
 if(!panel){
  panel=document.createElement('section');panel.className='collectLine';panel.setAttribute('role','status');
  main.querySelector('.pagetitle').after(panel);
 }
 const j=D.collector,running=j.state==='running';
 b.disabled=running;b.setAttribute('aria-busy',String(running));
 b.innerHTML=icon('sync',15)+(running?' 采集中…':' 同步采集器');
 const stamp=s=>s?s.slice(5,16).replace('T',' '):'尚未采集';
 const cells=['xhs','wx'].map(k=>{
  const last=D.agentAnalytics?.[k],part=j.platforms?.[k];
  const bad=part?.state==='failed'&&(!last?.when||last.when<=(part.when||''));
  const fresh=part?.when&&(!last?.when||part.when>=last.when)?part:last;
  const delta=!bad&&fresh?.delta,windowInfo=fresh?.window;
  const counts=delta?' · 新增 '+Number(delta.added)+' · 更新 '+Number(delta.updated)+' · 未变 '+Number(delta.unchanged)+
   (delta.removed?' · 移除 '+Number(delta.removed):''):(fresh?.count&&!bad?' · 已读取 '+Number(fresh.count)+' 条':'');
  const scope=bad||!windowInfo?'':!windowInfo.covered?' · 未核完，下次补查':windowInfo.anchorOnly?' · 区间无新作，复核最近一条':'';
  const detail=windowInfo?windowInfo.start+' 至 '+windowInfo.end+(delta?.compared?'，可比作品'+(k==='wx'?'阅读':'观看')+'量变化 '+(delta.viewsDelta>0?'+':'')+delta.viewsDelta:''):'';
  return '<span title="'+esc(detail)+'" class="'+(bad||scope&&!windowInfo.covered?'needs':'')+'"><b>'+(k==='wx'?'公众号':'小红书')+'</b> '+
    (bad?esc(part.message)+' · 上次 ':'')+esc(stamp(fresh?.when))+
    counts+scope+(bad&&part.message.includes('登录')?' <a href="'+(k==='wx'?'https://mp.weixin.qq.com/':'https://creator.xiaohongshu.com/')+'" target="_blank" rel="noreferrer">去登录</a>':'')+'</span>';
 });
 panel.innerHTML='<strong class="'+(running?'working':'')+'">'+esc(running?j.message:j.state==='failed'?'同步未完成':j.state==='partial'?'部分完成':'增量同步')+'</strong>'+cells.join('')+
    '<small>每天 '+esc(j.schedule||'00:30')+' · 日查 7 天，周查 30 天</small>';
 collectTick=setTimeout(pollCollection,running?3000:30000);
}
async function pollCollection(){
 if(collectPoll||document.hidden||!main.querySelector('.collectLine'))return;
 collectPoll=true;
 try{
  const res=await fetch('/api/agent-status',{cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!res.ok)throw Error('读取同步进度失败');
  const next=await res.json(),prev=D.collector;
  if(!main.querySelector('.collectLine'))return;
  const changed=next.id!==prev?.id||next.state!==prev?.state||JSON.stringify(next.platforms)!==JSON.stringify(prev?.platforms)||next.snapshot!==prev?.snapshot;
  if(changed&&!dlg.open){
   if(await load()&&main.querySelector('.collectLine')&&!dlg.open){
    draw();
    if(prev?.state==='running'&&next.state!=='running')toast(next.message);
   }
  }else if(!changed)D.collector=next;
  showCollection();
 }catch{
  const title=main.querySelector('.collectLine strong');
  if(title)title.textContent='连接中断，正在重试';
 }finally{
  collectPoll=false;
  if(main.querySelector('.collectLine')){
   clearTimeout(collectTick);collectTick=setTimeout(pollCollection,D.collector?.state==='running'?3000:20000);
  }
 }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollCollection()});
async function startCollection(){
 const b=main.querySelector('[data-a="agentSync"]');
 if(b)b.disabled=true;
 try{
  const res=await fetch('/api/agent-sync',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':D.token},body:'{}'});
  const ans=await res.json();
  if(!res.ok)throw Error(ans.error);
  D.collector=ans.result;newsData=null;showCollection();
 }catch(e){if(b)b.disabled=false;throw e}
}


function draw(){
 const pairing=location.hash==='#claw-connect';
 if(pairing)history.replaceState(null,'','#claw');
 const tab=route(),refocus=focusAfterDraw();
 disposeChart();
 navigation();
 if(!wxGroups().includes(wxGroup))wxGroup=wxGroups()[0]||'';
 main.innerHTML=({home,operator:operatorPage,diagnostics:diagnosticPage,posts,library,studio,publish})[tab]();
 showCollection();
 if(reportNotice&&!dlg.open)main.querySelector('.pagetitle')?.insertAdjacentHTML('afterend',reportResult());
 if(pairing)pairClaw();
 if($('#newsBoard'))refreshNews();
 kimiMount(tab);mountChart();rememberWorkspace();refocus();
}
async function act(a,v){
 if(a==='kimiOpen')return openKimi(v);
 if(a==='kimiStart')return startKimi();
 if(a==='kimiStop'||a==='kimiDelete')return kimiControl(a==='kimiStop'?'stop':'delete',v);
 if(a.startsWith('claw'))return clawAction(a,v);
 switch(a){

 case 'recent':modal('近期作品',tableBox(),true);break;
 case 'agentSync':return startCollection();
 case 'newsRefresh':await refreshNews(true);break;
 case 'selectClaw':case 'unselectClaw':await send('select-claw',{id:v,keep:a==='selectClaw'},a==='selectClaw'?'已加入选题库':'已移出选题，微信原件保留');break;
 case 'directionDraft':
  if(!flowTopic(v))await send('directions/keep',{id:v});
  return flowOpen(v);
 case 'directionKeep':
  if(flowTopic(v))return showScript(v);
  await send('directions/keep',{id:v},'已加入选题库');return;
 case 'ideas':return openIdeas(v);
 case 'ideaGroup':return groupIdeas(v);
 case 'ideasAgain':return requestIdeas(v,true);
 case 'ideaKeep':case 'ideaSend':return chooseIdea(v,a==='ideaSend');
 case 'newsKeep':await send('news/keep',{id:v},'已加入热点选题');break;
 case 'newsMore':newsExpanded=!newsExpanded;renderNews();break;
 case 'newsMode':newsMode=v;newsExpanded=false;renderNews();break;
 case 'newsSource':newsMode='auto';newsSource=v;newsExpanded=false;renderNews();break;
 case 'dismissReport':reportNotice=null;$$('.reportResult').forEach(x=>x.remove());break;
 case 'reload':await load();draw();if(!settingsChanged())requestClose();else updateModeLabel();toast('已刷新本地数据，未保存的设置不会生效');break;
 case 'refreshReceipts':await refreshReceipts(true);break;
 case 'retryWxProgress':await refreshWxProgress();break;
 case 'close':requestClose();break;
 case 'import':importer();break;
 case 'upload':await upload();break;
 case 'connect':connect();break;
 case 'saveSettings':case 'saveAccount':case 'saveMode':await savePreferences(a);break;
 case 'reviewBinding':reviewBinding();break;
 case 'backToSettings':if(canExitModal()){hideModal();connect()}break;
 case 'switchAccount':await switchAccount();break;
 case 'wxImport':importer('wx');break;
 case 'wxHistoryDialog':wxHistoryDialog();break;
 case 'wxHistorySync':wxHistorySync();break;
 case 'sync':{const days=Number($('#wxDays')?.value)||null;await send('sync',{days},'已启动公众号历史同步');location.hash='wx-history';break}
 case 'post':detail(v);break;
 case 'classify':await send('classify',{key:v,kind:$('#wxKind').value},'已更新本机作品类型');break;
 case 'resetType':await send('classify',{key:v,kind:'reset'},'已撤销本机标记');break;
 case 'todayPack':
  datePick=D.today;slide=0;
  location.hash=v==='wxpic'?'studio-wxpic':v==='wx'?'studio-wx':'studio';
  break;
 case 'rankSide':homeRank[v]=!homeRank[v];draw();break;
 case 'moreSide':homeAll[v]=!homeAll[v];draw();break;
 case 'homeType':homeType=v;draw();break;
 case 'overviewKind':overviewKind=v;draw();break;
 case 'compare':case 'reference':reference(v);break;
 case 'saveRef':case 'saveReferenceOnly':case 'unpair':await saveComparison(a);break;
 case 'platform':P=v;metric='views';draw();break;
 case 'qTrend':qualityMetric=v;draw();break;
 case 'qTab':qualityTab=v;qualityMetric=qualitySets[v][0];draw();break;
 case 'dashboardMetric':{const [side,key]=v.split(':');P=side;homeMetrics[side]=key;draw();break}
 case 'metric':metric=v;draw();break;
 case 'filter':{const hash=v==='all'?'#posts':'#posts-'+v;if(location.hash!==hash)history.pushState(null,'',hash);setPostScope(v,true);draw();break}
 case 'wxScope':selectWxKind(v);break;
 case 'clearWorks':setPostScope(postFilter,true);draw();$('#search')?.focus({preventScroll:true});break;
 case 'cat':cat=v;draw();break;
 case 'script':await showScript(v);break;
 case 'deleteTopic':askDelete(v);break;
 case 'trash':showTrash();break;
 case 'confirmDelete':await send('topic/delete',{id:v},'已移入回收站，可在选题库恢复');break;
 case 'restoreTopic':await send('topic/restore',{id:v},'已恢复选题');break;
 case 'choose':await flowChoose(v);break;
 case 'pack':hideModal();datePick=v;slide=0;editP='xhs';if(location.hash==='#studio')draw();else location.hash='studio';break;
 case 'editor':
  if(editP!==v)slide=0;
  editP=v;
  history.replaceState(null,'',v==='wxpic'?'#studio-wxpic':v==='wx'?'#studio-wx':'#studio');
  draw();break;
 case 'wxFormat':await selectWxFormat(v);break;
 case 'picUndo':case 'picAdd':case 'picUp':case 'picDown':case 'picRemove':changePicture(a,Number(v));break;
 case 'picPage':case 'slide':
  slide=Number(v);draw();
  if(!document.activeElement?.closest('.work .preview'))$('.work .thumbs .active')?.focus({preventScroll:true});
  break;
 case 'zoom':modal('图片预览',`<img class="zoom" src="${image(current(),editP==='wx'?'wx':slide,editP)}" alt="图文预览">`,true);break;
 case 'copy':await navigator.clipboard.writeText(current()[editP].body);toast(editP==='wxpic'?'贴图说明已复制':'正文已复制');break;
 case 'edit':edit();break;
 case 'savePack':await savePack();break;
 case 'approve':await send('approve',{date:current().date,version:current().version},'已记录审核通过，尚未发布');break;
 }
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-a]');if(!b||b.disabled)return;
 const a=b.dataset.a,old=b.innerHTML,waiting=['directionDraft','directionKeep','ideaKeep','ideaSend','kimiStart','kimiStop','kimiDelete','upload','savePack','sync','saveSettings','saveAccount','saveMode','switchAccount','saveRef','unpair','saveReferenceOnly','wxFormat','classify','resetType','confirmDelete','restoreTopic'].includes(a);
 const busy=waiting&&dlg.open;
 if(dlg.open&&dlg.getAttribute('aria-busy')==='true')return;
 if(busy)dlg.setAttribute('aria-busy','true');
 if(waiting){b.disabled=true;b.textContent=a==='savePack'?'正在排版…':'处理中…'}
 dlg.querySelector('.error')?.remove();
 dlg.querySelectorAll('[aria-invalid=true]').forEach(f=>{f.removeAttribute('aria-invalid');f.removeAttribute('aria-describedby')});
 try{await act(a,b.dataset.v)}catch(err){showError(err)}
 finally{
  if(busy)dlg.removeAttribute('aria-busy');
  if(waiting){b.disabled=false;b.innerHTML=old}
 }
});
document.addEventListener('input',e=>{
 if(e.target.id==='search'){kw=e.target.value;$('#table').innerHTML=qualityTable()}
 if(e.target.id==='libsearch'){libkw=e.target.value;$('#libRows').innerHTML=libRows()}
});
document.addEventListener('change',e=>{
 const {id,value}=e.target;
 if(id==='order'){order=value;$('#table').innerHTML=qualityTable()}
 if(id==='group'){wxGroup=value;draw()}
 if(id==='postKind')selectWxKind(value);
 if(id==='wxReportGroup'){wxGroup=value;setPostScope(postFilter,true);draw()}
 if(id==='noteType'){noteType=value;draw()}
 if(id==='diagnoseNote'){qualityNote=value;$('.qSingle').outerHTML=singleQuality();$('#diagnoseNote').focus({preventScroll:true})}
 if(id==='diagnoseArticle'){wxDiagnosticId=value;draw();$('#diagnoseArticle').focus({preventScroll:true})}
 if(id==='compareKind')filterComparison(value);
 if(id==='datePick'){datePick=value;slide=0;draw()}
 if(id==='plat'){$('#files').value='';toggleImport()}
 if(id==='wxPost'||id==='xhsPost')updateFacts(id.slice(0,-4));
});
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||e.altKey||e.metaKey||e.shiftKey||e.ctrlKey||e.target.isContentEditable)return;
 if(!e.target.closest?.('.work .preview'))return;
 if(route()==='studio'&&!location.hash.startsWith('#studio-draft-')&&!dlg.open&&editP!=='wx'&&current()?.[editP]?.cards?.length&&['ArrowLeft','ArrowRight'].includes(e.key)&&!['SELECT','INPUT','TEXTAREA'].includes(e.target.tagName)){
  e.preventDefault();slide=Math.max(0,Math.min(current()[editP].cards.length-1,slide+(e.key==='ArrowLeft'?-1:1)));draw();
  $('.thumbs .active')?.focus({preventScroll:true});
 }
});
function syncPage(){
 const hadCalendar=!!document.querySelector('.reportRangeDialog[open]');
 document.querySelectorAll('.reportRangeDialog[open]').forEach(n=>n.close());
 const h=location.hash;
 if(h==='#posts'||h==='#compare')setPostScope('all',true);
 if(h==='#posts-wx'||h==='#posts-xhs')setPostScope(h.slice(7));
 if(h==='#wx-history')setPostScope('wx');
 if(h==='#xhs-history'||h==='#diagnostics')setPostScope('xhs');
 if(h==='#studio-wxpic'||h==='#studio-wx'||h==='#studio'){
   editP=h==='#studio-wxpic'?'wxpic':h==='#studio-wx'?'wx':'xhs';slide=0;
 }
 draw();scrollTo(0,0);
 if(hadCalendar)main.focus({preventScroll:true});
 if(route()==='library'){refreshTodayQueue();refreshClaw()}
 if(h==='#publish')refreshReceipts();
}
addEventListener('hashchange',event=>{
 if(!D)return;
 if(!canExitModal()){history.replaceState(null,'',event.oldURL);return}
 hideModal();syncPage()
});
installDialogs();
$('#skip').onclick=()=>main.focus();
load().then(()=>{restoreWorkspace();syncPage()}).catch(e=>{main.textContent='数据载入失败，请重新启动图文运营台。'+e.message;console.error(e)});

let newsData=null,newsBusy=false,newsFailed=false,newsExpanded=false,newsMode='auto',newsSource='全部';
function newsLink(n){
 if(n.origin==='search')return link(esc(n.url),'今日头条 · '+esc(n.tag))+' <small>'+esc(n.published)+' 发布 · 搜索「'+esc(n.query)+'」</small>';
 return link(esc(n.url),esc(n.provider)+(n.provider==='澎湃推荐'?'':' · 榜单第 '+n.rank+' 位'))+' <small>采集于 '+shortDate(n.captured)+'</small>';
}
function newsSection(){
 const saved=D.library.filter(p=>p.news||p.parent||p.source==='微信 Claw'&&(D.clawSelected||[]).includes(p.id));
 const selected=saved.length?`<section class="box curated"><h2>已选选题 <small>${saved.length} 条</small></h2>${saved.map(p=>`<article class="newsItem"><div>${btn('script',esc(p.title),'em',p.id)}<small>${esc(p.source)} · ${esc(p.topic||p.kind)}${flowLinked(p.id)}</small></div><div class="actions">${flowEntry(p.id)}${btn('choose',flowChooseLabel(p.id,'下次优先'),'plain',p.id)}${p.news||p.parent?deleteButton(p.id):btn('unselectClaw','移出选题','plain',p.id)}</div></article>`).join('')}</section>`:'';
 return '<div class="row collectionBar"><h2>选题管理</h2>'+clawSource()+'</div>'+selected+'<section class="box newsBoard" id="newsBoard">'+newsHTML()+'</section>';
}
function newsHTML(){
 const feeds=new Map(Object.entries(newsData?.feeds||{}));
 const selected=new Set(D.library.map(p=>p.id)),deleted=new Set((D.trash||[]).map(p=>p.id));
 const board=[],related=[],seen=new Set();
 for(const [name,feed] of feeds){
  if(newsSource!=='全部'&&newsSource!==name)continue;
  const matched=new Map(feed.items.map(n=>[n.id,n]));
  for(const row of feed.board||feed.items){
   if(seen.has(row.id)||deleted.has(row.id))continue;
   seen.add(row.id);
   const item=matched.get(row.id);
   board.push(item||row);
   if(item?.analysis&&!item.analysis.infoOnly)related.push(item);
  }
 }
 const report=newsData?.morning,job=newsData?.job;
 const current=!!report?.date&&report.date===(job?.today||new Date(Date.now()+28800000).toISOString().slice(0,10));
 const stamp=t=>t?t.slice(5,16).replace('T',' '):'';
 const edition=report?.date?(current?'本期精选':'上期精选')+' · '+esc(stamp(report.at)||report.date)+' · 已分析 '+report.items.length+' 篇':'尚未生成精选';
 const daily=(report?.items||[]).filter(n=>n.analysis&&!deleted.has(n.id)&&(newsSource==='全部'||n.provider===newsSource));
 const search=daily.filter(n=>n.origin==='search');
 const groups=['获客','成交','复购'],scope=report?.search;
 for(const n of daily)if(current&&!n.analysis.infoOnly&&!related.some(x=>x.id===n.id))related.push(n);
 const fresh=related.filter(n=>!selected.has(n.id)).length;
 const mode=newsMode==='auto'?(current&&daily.length?'morning':fresh?'related':'all'):newsMode;
 const morning=mode==='morning',all=mode==='all';
 const matches=morning?daily:all?board:mode==='related'?related:mode==='search'?search:search.filter(n=>n.tag===mode);
 const tabs=seg('newsSource',Object.fromEntries([...new Set(['全部',...feeds.keys(),...(report?.items||[]).map(n=>n.provider)])].map(k=>[k,esc(k)])),newsSource);
 const modeTabs=seg('newsMode',{morning:(current?'早间精选 ':'上期精选 ')+daily.length,related:'账号匹配 '+related.length,all:'全部热榜 '+board.length},mode);
 const showSearch=scope&&['全部','今日头条'].includes(newsSource);
 const searchTabs=showSearch?seg('newsMode',{search:'主动搜索 '+search.length,...Object.fromEntries(groups.map(g=>[g,g+' '+search.filter(n=>n.tag===g).length]))},mode):'';
 const stats=showSearch?`<div class="newsModes">${searchTabs}<small>今日头条 · ${current?'近 30 天':esc(report.date)+' 搜索记录'}</small></div>
 <details class="leadList"><summary>头条搜索命中 ${scope.hits} 条 · 读到原文 ${scope.read} 篇 · 本轮分析 ${scope.analyzed} 篇 · 可选题 ${scope.actionable} 篇</summary>
 <p>命中数按搜索词累计。原文按链接、标题和正文去重，筛去过期及不相关内容。</p>
 ${scope.queries.map(q=>'<p>'+esc(q.group)+'　'+esc(q.term)+' · '+(q.error?esc(q.error):num(q.hits)+' 条')+'</p>').join('')}
 ${(report.errors||[]).map(msg=>'<p>'+esc(msg)+'</p>').join('')}</details>`:'';
 const status=[...feeds].filter(([k])=>newsSource==='全部'||k===newsSource).map(([k,f])=>esc(k)+(f.offline?(f.at?' · 上次缓存':' · 暂不可用'):' '+f.total+' 条')).join('　');
 const list=matches.slice(0,newsExpanded?matches.length:4).map(n=>newsCard(n,selected)).join('');
 return `<div class="row"><h2>全网热点 <small>匹配 ${related.length} 条 · 未选 ${fresh} 条</small></h2>${btn('newsRefresh',icon('sync',15)+(newsData?.searching?'正在搜索并分析…':newsBusy?'更新中…':'刷新热点'),'plain')}</div>
 <p>${edition}　·　每天 09:00 自动更新${!current&&report?.date&&newsMode==='auto'?'　·　当前显示最新热榜内容':''}</p>
 <div class="newsModes">${tabs}${modeTabs}</div>${stats}
 <small class="newsState" role="status">${newsFailed?'更新失败，请稍后重试。 ':''}${newsData?.searching?esc(job?.message||'正在更新选题')+'。 ':newsData?.searchError?esc(newsData.searchError)+'。 ':''}热榜 · ${status}</small>
 ${feeds.size&&board.length&&!fresh&&all?'<p>'+(related.length?'当前匹配项已全部加入选题。':'当前榜单没有命中账号关键词。')+'可从全部热榜中挑选。</p>':''}
 ${list||'<p class="empty">'+(newsBusy?'正在读取公开榜单…':'暂无新的匹配选题')+'</p>'}
 ${morning&&report?.leads?.length?'<details class="leadList"><summary>未进入精选的线索 · '+report.leads.length+'</summary>'+report.leads.map(n=>'<p>'+esc(n.provider)+' · '+esc(n.title)+' — '+esc(n.issue)+'</p>').join('')+'</details>':''}
 ${matches.length>4?btn('newsMore',newsExpanded?'收起':'展开其余 '+(matches.length-4)+' 条','plain'):''}`;
}
function renderNews(){
 const root=$('#newsBoard');if(root)root.innerHTML=newsHTML();
}
async function refreshNews(force=false,changed=false){
 if(newsBusy||!$('#newsBoard')||force&&newsData?.searching||!changed&&!force&&newsData&&!newsData.searching&&!newsData.processing&&Date.now()/1000-newsData.checked<1800)return;
 newsBusy=true;renderNews();
 try{
  const res=await fetch('/api/news',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':D.token},body:JSON.stringify({force}),signal:AbortSignal.timeout(16000)});
  if(!res.ok)throw Error();
  const data=(await res.json()).result;
  if(force&&data.searching)toast('已开始搜索头条并更新热榜');else if(force&&newsData?.checked===data.checked)toast('已是最近一次结果，刷新间隔 45 秒');
  if(newsData?.morning?.date!==data.morning?.date&&newsMode==='morning')newsMode='auto';
  newsData=data;newsFailed=false;
 }catch{newsFailed=true}
 finally{newsBusy=false;renderNews()}
}
let checkingNews=false;
async function syncNewsStatus(){
 if(checkingNews||newsBusy||document.hidden||!$('#newsBoard')||dlg.open||$('#newsBoard details[open]'))return;
 checkingNews=true;
 try{
  const response=await fetch('/api/news/status',{cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error();
  const job=await response.json();
  if(!$('#newsBoard')||dlg.open)return;
  const changed=JSON.stringify(job)!==JSON.stringify(newsData?.job)||!!newsData?.searching!==job.busy;
  if(changed||!newsData||newsFailed||newsData.processing||Date.now()/1000-newsData.checked>=1800)await refreshNews(false,true);
 }catch{newsFailed=true;renderNews()}finally{checkingNews=false}
}
setInterval(syncNewsStatus,15000);
document.addEventListener('visibilitychange',syncNewsStatus);
addEventListener('hashchange',syncNewsStatus);

function diagnosticPage(){
 const wx=location.hash==='#wx-history',side=wx?'wx':'xhs';
 const nav='<nav class="workTabs" aria-label="账号诊断平台">'+['xhs','wx'].map(k=>'<a href="#'+k+'-history" '+(side===k?'aria-current="page"':'')+'>'+platform(k)+'</a>').join('')+'</nav>';
 const info=accountPanel(side);
 return title('账号诊断',esc(wx?wxGroup:D.settings.xhsAccount||''),btn('agentSync','同步采集器','button'))+nav+
 accountDirections(side)+(wx?info+wxSummary():diagnosis()+info)+worksPanel();
}
function accountPanel(side){
 if(side==='wx'&&wxGroup!==D.settings.wxAccount||side==='xhs'&&!D.settings.xhsAccount)return '';
 const block=D.agentAnalytics?.[side],a=block?.analysis;
 if(!a||!Array.isArray(a.groups))return '<section class="box profileBox">暂无账号分析快照</section>';
 const wx=side==='wx',profile=wx?'用户画像':'流量与互动';
 const detail=(rows,limit)=>rows.slice(0,limit).join('')+(rows.length>limit?'<details><summary>其余 '+(rows.length-limit)+' 项</summary>'+rows.slice(limit).join('')+'</details>':'');
 const sections=a.groups.map(g=>{
  const total=g.rows.reduce((s,r)=>s+r.value,0);
  const bars=g.rows.map((r,i)=>{
   const pct=total?r.value*100/total:0;
   return '<div class="segBar" style="--plot:'+DataArt.colors(wx)[g.label==='观看时段'?0:Math.min(i,6)]+'"><span>'+esc(r.name)+'</span><i aria-hidden="true"><i style="width:'+pct+'%"></i></i><span>'+(g.unit?num(r.value)+esc(g.unit):'')+'</span><b>'+pct.toFixed(1)+'%</b></div>';
  });
  return '<section><h4>'+esc(g.label)+'</h4>'+DataArt.profile(g,wx)+detail(bars,wx?7:5)+'</section>';
 });
 const comments=a.comments.map(c=>'<article><p>'+esc(c.body)+'</p><small>'+esc(c.time)+'　'+esc(c.title)+'</small></article>');
 const stats=a.stats.map(x=>'<span>'+esc(x.label)+'<b>'+esc(x.value)+'</b></span>').join('');
 const tables=a.tables.map(t=>'<h3>'+esc(t.title)+'</h3>'+t.rows.map(rows=>'<div class="scroll"><table>'+rows.map((r,i)=>'<tr>'+r.map(c=>i?'<td>'+esc(c)+'</td>':'<th>'+esc(c)+'</th>').join('')+'</tr>').join('')+'</table></div>').join('')).join('');
 const gender=a.groups.find(g=>g.label==='性别');
 const count=gender?num(gender.rows.reduce((s,r)=>s+r.value,0))+' 人 · ':'';
 return '<section class="box profileBox '+side+'"><div class="row"><h2>'+profile+'</h2><small>'+count+(a.date?(wx?'统计日 ':'近 30 天截至 ')+esc(a.date):'')+'</small></div>'+
 (stats?'<div class="statLine">'+stats+'</div>':'')+'<div class="profileGrid">'+sections.join('')+'</div>'+tables+
 (comments.length?'<div class="readerNotes"><h3>最近留言 · '+comments.length+' 条</h3>'+detail(comments,5)+'</div>':'')+
 '<footer>账号分析 '+esc(block.analysisWhen?block.analysisWhen.slice(0,16).replace('T',' '):'暂无更新')+' · 作品数据 '+esc(block.when.slice(0,16).replace('T',' '))+' · 纳入 '+block.count+' / '+block.total+(block.followers!=null?' · 粉丝 '+num(block.followers):'')+(a.missing.length?' · 未返回'+a.missing.map(esc).join('、'):'')+'</footer></section>';
}
const homeRank={wx:false,xhs:false},homeAll={xhs:false,wx:false};
function dashboardWorks(side,rows){
 const wx=side==='wx',rank=homeRank[side],field=['visitors','engagement'].includes(homeMetrics[side])?'views':homeMetrics[side];
 let items=rows.filter(p=>wx||homeType==='all'||p.type===homeType).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 const label={views:wx?'阅读':'观看',saves:'收藏',shares:'分享',likes:'点赞',followers:'涨粉',exposure:'曝光',hearts:'在看'};
 const fields=[...new Set(['views',...(rank?[field]:[]),...(wx?['分享','在看']:['收藏','分享']).map(n=>n==='分享'?'shares':n==='在看'?'hearts':'saves')])].slice(0,3);
 if(rank)items=items.filter(p=>!p.referenceOnly&&!p.displayCount&&!p.publicationOnly&&Number.isFinite(p[field])).sort((a,b)=>b[field]-a[field]);
 const maxes=Object.fromEntries(fields.map(k=>[k,items.reduce((m,p)=>Number.isFinite(p[k])?Math.max(m,p[k]):m,0)]));
 const line=p=>'<article><div>'+btn('post',esc(p.title),'dashTitle',p.key)+'<small>'+esc(p.date)+' · '+esc(wx?kind(p):p.type)+(p.referenceOnly?' · 历史参考':p.displayCount?' · 首页显示':p.publicationOnly?' · 暂无统计':'')+'</small></div>'+fields.map(k=>'<span>'+num(p[k])+DataArt.bar(p[k],maxes[k])+'</span>').join('')+'</article>';
 return '<section class="workDigest"><div class="row"><h3>作品表现</h3>'+btn('rankSide',rank?'按最新发表':'按'+label[field]+'排行','plain',side)+'</div>'+
 '<div class="lineHeader"><span>'+(!wx&&D.agentAnalytics?.xhs?.included?.length?'公开作品':'单篇累计')+' · '+items.length+' 条</span>'+fields.map(k=>'<span>'+label[k]+'</span>').join('')+'</div>'+
 (items.slice(0,homeAll[side]?items.length:5).map(line).join('')||'<small>当前范围没有可展示的作品</small>')+
 '<div class="row">'+(items.length>5?btn('moreSide',homeAll[side]?'收起':'展开其余 '+(items.length-5)+' 条','plain',side):'')+'<a class="plain" href="#posts-'+side+'">全部指标 '+icon('arrow',14)+'</a></div></section>';
}

// Only read the local task status. Timers and progress cards cannot initiate a publication.
const kimiJobs=new Map(),kimiChecks=new Set(),kimiWx=new Map();
const kimiKey=t=>JSON.stringify([t.draft||t.date,t.kind]);
const kimiBusy=j=>['preparing','submitting','login_wait'].includes(j?.state);
const kimiWatch=j=>kimiBusy(j)||['pending','unknown','manual'].includes(j?.state);
function kimiStage(j){
 const phase=kimiWx.get(j.id)?.phase;
 if(j.stopping)return [0,'终止中'];
 if(j.state==='preparing'&&j.reuseOnly)return [0,'正在核对微信草稿'];
 const statuses={
  preparing:[0,'准备草稿'],login_wait:[0,'等待微信登录'],manual:[1,'等待你在后台确认'],
  submitting:[1,'正在提交'],pending:[2,'等待平台回执'],unknown:[2,'结果待核实'],
  blocked:[0,'已终止'],published:[3,'已核实发布']
 };
 const wx={waiting:[1,'等待微信扫码'],scanned:[1,'请在手机上确认'],expired:[1,'二维码已失效'],
  login:[1,'等待微信登录'],closed:[2,'核对发表结果'],reviewing:[2,'微信审核中'],scheduled:[2,'已定时，等待发表']};
 if(j.state!=='published'&&j.state!=='blocked'&&wx[phase])return wx[phase];
 if(j.state==='pending'&&j.when)return [2,'等待核实预约'];
 return statuses[j.state]||[0,'核对任务状态'];
}
function kimiProgress(j,offline=false){
 const action=!offline&&j.id&&!j.stopping&&(
  j.state==='blocked'?btn('kimiDelete','删除记录','plain kpAction',j.id):
  ['preparing','login_wait'].includes(j.state)?btn('kimiStop','终止','plain kpAction',j.id):'');
 return '<span class="kpStatus">'+esc(offline?'正在重连':kimiStage(j)[1])+'</span>'+(action||'');
}
function kimiForget(key){
 const old=kimiJobs.get(key);
 if(!old)return;
 kimiJobs.delete(key);
 if(dlg.open&&dlg.querySelector('.kimiPanel[data-wx-task]')?.dataset.wxTask===old.job.id)hideModal();
 kimiRender();
}
async function kimiControl(action,id){
 const entry=[...kimiJobs.values()].find(e=>e.job.id===id);
 if(!entry)throw Error('任务已变化，请刷新');
 const {target:t}=entry,key=kimiKey(t);
 try{
  const j=await kimiRequest(action,{date:t.date,kind:t.kind,draft:t.draft,id});
  if(kimiJobs.get(key)?.job.id!==id)return;
  if(action==='delete')return kimiForget(key);
  const box=dlg.open&&dlg.querySelector('.kimiPanel[data-wx-task]');
  kimiTrack(t,j,box?.dataset.wxTask===id?box:null);
 }catch(err){kimiPoll(t);throw err}
}
function kimiRender(){
 const area=$('#kimiActivity');
 if(area){
  const draft=location.hash.startsWith('#studio-draft-')?flowId():null;
  const html=[...kimiJobs.values()].filter(e=>!draft||e.target.draft===draft).map(({job:j,target:t,offline})=>{
   const p=t.draft?D.generated?.[t.draft]?.pack:D.packs.find(p=>p.date===t.date&&p.version===j.version);
   const item=p?.[t.kind];
   const past=j.state==='blocked'&&D.wxGallery?.[j.version]==='reuse'&&t.kind==='wxpic';
   const name=(past?'上次尝试 · ':'')+esc(j.target||flowChannels[t.kind])+' · '+esc(item?.title||t.date+' 稿');
   const url=j.state==='published'&&safeURL(j.url);
   const title=!draft&&t.draft&&flowRecord(t.draft)?'<a href="'+esc(flowHref(t.draft))+'">'+name+'</a>':name;
   return '<section class="box kpCard"><span class="kpTitle">'+title+'</span>'+kimiProgress(j,offline)+(url?link(url,'查看作品'):'')+'</section>';
  }).join('');
  if(area.innerHTML!==html)area.innerHTML=html;
  area.hidden=!html;
 }
 for(const b of main.querySelectorAll('[data-flow=astraPublishPic],[data-flow=astraPublishXhs],[data-a=kimiOpen]')){
  const kind=b.dataset.v||(b.dataset.flow==='astraPublishPic'?'wxpic':'xhs');
  const entry=kimiJobs.get(kimiKey({draft:b.dataset.id,date:current()?.date,kind}));
  if(!entry){if(b.dataset.rest)b.textContent=b.dataset.rest;continue}
  const j=entry.job;
  if(!b.dataset.rest)b.dataset.rest=b.textContent;
  const label=kimiWatch(j)?flowChannels[kind]+' · '+kimiStage(j)[1]:b.dataset.rest;
  if(b.textContent!==label)b.textContent=label;
 }
 for(const el of main.querySelectorAll('[data-astra-state]'))el.textContent=astraState(el.dataset.astraState);
}
function kimiTrack(target,job,box){
 if(!job?.id)return;
 const key=kimiKey(target),prev=kimiJobs.get(key);
 const changed=prev&&(prev.job.id!==job.id||prev.job.state!==job.state);
 if(!prev&&!kimiWatch(job)&&job.state!=='blocked'){
  if(box)showKimi(box,job);
  return;
 }
 const entry={job,target,next:Date.now()+(kimiBusy(job)?2000:15000)};
 kimiJobs.set(key,entry);
 kimiRender();
 if(box)showKimi(box,job);
 if(changed&&['published','pending','unknown'].includes(job.state)){
  load().then(ok=>{
   if(ok&&['studio','publish'].includes(route())&&!main.querySelector('input:focus,textarea:focus,[data-unsaved]'))draw();
  }).catch(()=>toast('请刷新查看最新记录'));
 }
}
async function kimiPoll(t){
 const key=kimiKey(t),before=kimiJobs.get(key);
 if(kimiChecks.has(key))return;
 kimiChecks.add(key);
 const panel=()=>dlg.open&&dlg.querySelector('.kimiPanel[data-wx-task]')||null;
 try{
  const j=await kimiRequest('status',{date:t.date,kind:t.kind,draft:t.draft});
  if(before!==kimiJobs.get(key))return;
  if(!j.id){if(before?.job.state==='blocked')kimiForget(key);return}
  const box=panel();
  kimiTrack(t,j,box?.dataset.wxTask===j.id?box:null);
 }catch{
  if(!before||before!==kimiJobs.get(key))return;
  before.offline=true;before.next=Date.now()+4000;
  kimiRender();
  const box=panel();
  if(box?.dataset.wxTask===before.job.id)showKimi(box,before.job,true);
 }finally{kimiChecks.delete(key)}
}
let kimiScanned='';
function kimiMount(tab){
 if(!['studio','publish'].includes(tab)){kimiScanned='';return}
 main.querySelector('.pagetitle')?.insertAdjacentHTML('afterend','<div id="kimiActivity" hidden></div>');
 kimiRender();
 const scope=location.hash+'|'+current()?.date;
 if(kimiScanned===scope)return;
 kimiScanned=scope;
 const scan=(p,draft)=>{
  for(const kind of ['wxpic','xhs']){
   if(!p?.[kind])continue;
   const t={date:p.date,draft,kind};
   kimiPoll(t);
  }
 };
 for(const [id,g] of Object.entries(D.generated||{}))if(g?.pack)scan(g.pack,id);
 for(const p of D.packs)scan(p,null);
}
function kimiWxUpdate(tasks){
 kimiWx.clear();
 for(const t of tasks)kimiWx.set(t.id,{phase:t.phase});
 for(const e of kimiJobs.values()){
  const wx=kimiWx.get(e.job.id);
  if(wx&&wx.phase!==e.phase){
   e.phase=wx.phase;e.next=0;
  }
 }
}
setInterval(()=>{
 if(document.hidden)return;
 for(const e of kimiJobs.values())if(kimiWatch(e.job)&&Date.now()>=e.next)kimiPoll(e.target);
},1000);

window.addEventListener('focus',()=>{
 for(const e of kimiJobs.values())if(e.job.state==='blocked')kimiPoll(e.target);
});
async function kimiRequest(action,data){
 const res=await fetch('/api/kimi/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':D.token},body:JSON.stringify(data)});
 const ans=await res.json();
 if(!res.ok)throw Error(ans.error);
 return ans.result;
}
async function openKimi(kind,p=current(),draft=null){
 if(!['wxpic','xhs'].includes(kind))return toast('公众号仅发布贴图');
 const item=p[kind],pic=kind==='wxpic',wechat=kind!=='xhs',account=wechat?D.settings.wxAccount:D.settings.xhsAccount;
 modal('发布'+(pic?'公众号贴图':'小红书图文'),`<div class="kimiBox">
 <div class="kimiAccount">${platform(wechat?'wx':'xhs')}<strong>${esc(account)}</strong><span class="muted">${p.date} · ${kind==="wx"?"长文封面":item.cards.length+" 张"}</span></div>
 <h3>${esc(item.title)}</h3>
 <div class="kimiImages">${(item.cards||[1]).map((_,i)=>`<img src="${image(p,kind==="wx"?"wx":i,kind)}" alt="${i?'第 '+(i+1)+' 张':'首图封面'}">`).join('')}</div>
 <details><summary>核对${pic?'贴图说明':kind==='wx'?'长文正文':'笔记正文'}</summary><article class="prose">${esc(item.body)}</article></details>
 <div class="kimiPanel" role="status">正在核对发布记录…</div></div>`);
 const box=$('.kimiPanel');
 box.targetInfo={date:p.date,version:p.version,kind,account,draft,base:draft?astraData(draft).base:undefined};
 const job=await kimiRequest('status',{date:p.date,kind,draft});
 if(!box.isConnected||!dlg.open)return;
 if(job.state&&job.state!=='blocked')return kimiTrack(box.targetInfo,job,box);
 if(job.id)kimiTrack(box.targetInfo,job);
 else kimiForget(kimiKey(box.targetInfo));
 const rec=draft?astraReceipt(astraData(draft),kind):p.records?.[wechat?'wx':'xhs'];
 if(rec){box.textContent='本期已有发布记录，禁止重复提交。';return}
 if(pic&&!draft&&wxFormat(p)!=='newspic'){box.textContent=canEdit(p)?'请返回稿件页，先将贴图设为本期公众号发布稿。':'本期已锁定为长文，不能发布贴图。';return}
 if(D.settings.mode==='hold'||D.settings.mode==='review'&&!draft&&!p.approved){
  box.textContent=D.settings.mode==='hold'?'当前为「仅出稿」模式，请先调整发布偏好。':'请先在稿件页底部完成双端稿件审核。';return
 }
 const notice=D.dailyPublishNotice?.[kind];
 const policy=pic&&D.wxGallery?.[p.version];
 const reuse=['reuse','recover'].includes(policy);
 if(reuse)box.targetInfo.reuseOnly=true;
 const summary=policy==='reuse'?'已存微信草稿 · 核对原稿后发布，不重复上传。':
  reuse?'已有选图记录 · 只核对现有草稿，不重复上传。':
  pic?'先查微信草稿箱，有同稿就复用。':'';
 box.innerHTML=`${notice?'<p>'+esc(notice)+'</p>':''}
 <div class="kimiChoices">
 <label>发布时间（北京时间）<select id="kimiTime"><option value="now">立即发布</option><option value="scheduled">定时发布</option></select></label>
 <label>最后一步由谁确认<select id="kimiFinal"><option value="agent">由 Kimi 确认发布</option><option value="publisher">我自己在后台确认</option></select></label>
 </div>
 <div id="kimiDate" hidden><label>预约日期和时间<input type="datetime-local" id="kimiAt"></label></div>
 <small>${summary||'调用本机 Kimi CLI，使用「刘量发布」技能。只处理本页稿件，遇到登录或权限限制会暂停。'}${wechat?'不群发。':''}</small>
 <div class="actions">${btn('close','取消','button')}${btn('kimiStart','用 Kimi CLI 发布'+flowChannels[kind],'button primary')}</div>`;
 if(notice)box.querySelector('[data-a=kimiStart]').disabled=true;
 box.onchange=()=>{
  dlg.querySelector('.error')?.remove();
  $('#kimiDate').hidden=$('#kimiTime').value!=='scheduled';
  $('[data-a=kimiStart]').textContent=({publisher:reuse?'让 Kimi 核对已有草稿':'让 Kimi 填好草稿',agent:'用 Kimi CLI '+($('#kimiTime').value==='scheduled'?'定时发布':'发布')+flowChannels[kind]})[$('#kimiFinal').value]||'调用 Kimi';
 };
}
async function startKimi(){
 const box=$('.kimiPanel'),timing=$('#kimiTime').value,final=$('#kimiFinal').value,at=$('#kimiAt').value;
 if(!timing||!final)throw Error('请选择发布时间和最终确认人');
 if(timing==='scheduled'&&!at)throw Error('请填写预约日期和时间');
 if([...dlg.querySelectorAll('.kimiImages img')].some(img=>!img.complete||!img.naturalWidth))throw Error('请等待全部预览图加载完成，如有缺图请刷新核对');
 const pending=document.createElement('div');
 pending.innerHTML=kimiProgress({state:'preparing',reuseOnly:box.targetInfo.reuseOnly});
 box.prepend(pending);
 try{
  const result=await kimiRequest('start',{...box.targetInfo,timing,final,at,confirm:true});
  box.onchange=null;
  kimiTrack(box.targetInfo,result,box);
 }finally{pending.remove()}
}
function showKimi(box,job,offline=false){
 if(!box.isConnected||!dlg.open)return;
 const stamp=JSON.stringify([job,offline,kimiStage(job)]);
 if(stamp===box.lastProgress)return;
 box.lastProgress=stamp;
 box.dataset.wxTask=job.id||'';
 box.innerHTML=`<div class="kpControls">${kimiProgress(job,offline)}</div>
 ${job.when&&job.state!=='blocked'?'<small>'+esc(job.when.slice(0,16).replace('T',' '))+' 北京时间</small>':''}
 ${job.version!==box.targetInfo.version&&job.state!=='blocked'?'<small>此任务对应旧版稿件</small>':''}
 <div class="actions">${safeURL(job.url)?link(safeURL(job.url),'核对作品','button'):''}${btn('close','关闭','button')}</div>`;
}

function newsCard(n,selected){
 const a=n.analysis;
 if(a?.infoOnly)return `<article class="newsItem"><div><div class="newsMeta">${newsLink(n)}<span>仅作资讯 · 选题依据不足</span></div>
 <h3>${esc(n.title)}</h3><p>${esc(a.summary)}</p>
 <details><summary>查看报道原文</summary>${link(esc(a.sourceUrl),esc(a.sourceTitle))}<div class="newsBody">${esc(a.body)}</div></details></div>
 ${selected.has(n.id)?'<span class="badge">已收藏</span>':btn('newsKeep','收藏报道','button',n.id)}</article>`;
 return `<article class="newsItem"><div><div class="newsMeta">${newsLink(n)}<span>${esc(n.tag)} · ${a?.model?'已分析原文':a?'已匹配正文':'仅标题线索'}</span></div>
 <h3>${esc(a?.topic||n.title)}</h3>${a?`<small>报道 · ${esc(n.title)}</small><p>${esc(a.summary)}</p>
 <p><b>门店决策</b>　${esc(a.decision)}</p><p><b>创作切入点</b>　${esc(a.hook)}</p>${a.reason?`<p><b>为什么适合你</b>　${esc(a.reason)}</p>`:''}
 <details><summary>平台写法、历史作品与原文</summary>
 ${['xhs','wx','wxpic'].map(k=>a[k]?'<p><b>'+flowChannels[k]+'</b>　'+esc(a[k])+'</p>':'').join('')}
 <p>历史参考 · ${a.refs.map(esc).join('<br>')||'暂无足够样本'}</p>${link(esc(a.sourceUrl),esc(a.sourceTitle))}
 <details><summary>展开报道正文</summary><div class="newsBody">${esc(a.body)}</div></details></details>`:
 '<p>尚未获取匹配正文，暂不生成分析。</p>'}</div>
 ${selected.has(n.id)?'<span class="badge">已加入选题</span>':btn('newsKeep',a?'加入选题':'收藏线索','button',n.id)}</article>`
}
const ideaChoices=new Map();
function groupIdeas(topic){
 const items=originals().filter(p=>/^\d{2}$/.test(p.id)&&p.topic===topic);
 if(!items.length)return;
 const idx=(ideaChoices.get(topic)||0)%items.length;
 ideaChoices.set(topic,idx+1);
 return openIdeas(items[idx].id);
}
function openIdeas(id){
 const p=flowTopic(id);if(!p)throw Error('原稿已移动');
 modal(p.topic+' · 衍生选题',`<div class="ideaPanel"><small>依据原稿 ${esc(id)}</small><h3>${esc(p.title)}</h3>
 <div class="ideaResults" role="status"></div></div>`,true);
 return requestIdeas(id,false);
}
async function ideaRequest(payload){
 const r=await fetch('/api/ideas',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':D.token},body:JSON.stringify(payload)});
 const v=await r.json();if(!r.ok)throw Error(v.error);return v.result;
}
async function requestIdeas(id,again){
 const root=$('.ideaResults');if(!root)return;
 root.innerHTML='<p>正在用 GPT-6.3-Astra 拆解原稿和历史作品，关闭后仍会继续。</p>';
 try{
  let data=await ideaRequest({action:'generate',again,id});
  while(data.busy&&root.isConnected&&dlg.open){
   await new Promise(resolve=>setTimeout(resolve,2300));
   if(!root.isConnected||!dlg.open)return;
   data=await ideaRequest({action:'status',id});
  }
  if(!root.isConnected||!dlg.open)return;
  root.innerHTML=(data.error?'<p class="error">'+esc(data.error)+'</p>':'')+
   (data.items||[]).map((v,i)=>{
    const key=id+'|'+v.id;
    return `<article class="ideaRow"><small>选题 0${i+1}</small><h3>${esc(v.title)}</h3>
    <p>${esc(v.method)}</p><p><b>开场</b>　${esc(v.hook)}</p><p><b>小店怎么做</b>　${esc(v.action)}</p>
    ${v.ref?'<small>历史参考 · '+esc(v.ref)+'</small>':''}
    <div class="actions">${flowTopic(v.id)?'<span class="badge">已加入选题</span>':btn('ideaKeep','加入选题','button',key)}
    ${btn('ideaSend',flowRecord(v.id)?'打开草稿':'送到图文工坊','button primary',key)}</div></article>`
   }).join('')+'<div class="actions">'+btn('ideasAgain','换一批','button',id)+'</div>';
 }catch(e){if(root.isConnected)root.innerHTML='<p>'+esc(e.message)+'</p>'+btn('ideasAgain','重试','button',id)}
}
async function chooseIdea(value,sendToStudio){
 const [id,idea]=value.split('|');
 const k=await ideaRequest({id,idea,action:'keep'});
 await load();draw();
 if(sendToStudio){hideModal();await flowOpen(k)}
 else{toast('已加入选题，原稿已保留');await requestIdeas(id,false)}
}
function historyDirections(side){
 const data=(D.directions?.[side]||[]).filter(x=>x.account===(side==='wx'?wxGroup:D.settings.xhsAccount||''));
 if(!data.length)return '<section class="box"><h2>接下来发什么</h2><p>近 90 天还没有足够的同类作品数据判断方向。</p></section>';
 return `<section class="box nextTopics"><div class="row"><h2>历史内容方向</h2><small>近 90 天 · 按内容形式比较</small></div>
 <div class="directionGrid">${data.map(x=>`<article><div class="row"><strong>${esc(x.kind)} · ${esc(x.label)}</strong><span class="badge">${x.verdict}</span></div>
 <h3>${esc(x.title)}</h3><p>${esc(x.action)}</p><p class="directionWhy">${esc(x.why)}</p>
 <div class="directionEvidence"><small>参考作品 · ${esc(x.date)}</small><b>${esc(x.example)}</b>
 <p>${num(x.views)} ${side==='wx'?'阅读':'观看'}${x.stats?'，'+esc(x.stats):''}</p>
 <small>同类 ${x.count} 篇，中位数 ${num(x.median)}。这篇是中位数的 ${x.ratio} 倍。该方向 ${x.matched} 篇中有 ${x.strong} 篇高于中位数。</small></div>
 <div class="actions">${flowTopic(x.source)?btn('script','看相关原稿','plain',x.source)+btn('ideas','生成更多选题','button',x.source):''}
 ${btn('directionKeep',flowTopic(x.id)?'查看已选题':'加入选题','button primary',x.id)}</div>
 </article>`).join('')}</div><small>先看同类作品的阅读或观看表现，再结合每篇的分享、收藏、涨粉选出参考作品。样本少时先试一篇，复盘后再决定是否连载。</small></section>`
}

function pitchEvidence(x){
 const unit=x.platform==='wx'?'阅读':'观看';
 const counts=['shares','saves'].filter(k=>x[k]!=null).map(k=>num(x[k])+(k==='shares'?' 次分享':' 次收藏')).join('，');
 const reach=num(x.views)+' '+unit+(counts?'，'+counts:'');
 const compare='近 90 天 '+x.count+' 篇同类作品的'+unit+'中位数为 '+num(x.median)+'。';
 const strength=x.highRate?
  x.measure+'率 '+x.rate+'%，同类中位数 '+x.rateMedian+'%。':
  x.ratio>=1.5?unit+'达到同类中位数的 '+x.ratio+' 倍。':'';
 const check=x.highRate?'看新稿的'+x.measure+'率能否超过同类中位数 '+x.rateMedian+'%。':
  '先看'+unit+'能否超过 '+num(x.median)+'，再看'+x.measure+'有没有跟上。';
 return {reach,compare,strength,check};
}
function hotPitch(x,i){
 const e=pitchEvidence(x),saved=flowTopic(x.id);
 const label=x.platform==='wx'?'公众号'+x.kind:'小红书'+x.kind;
 return `<article class="hotPitch">
 <div class="pitchTop"><strong>${i?'备选':'建议先发'} · ${esc(label)}</strong><small>${esc(x.need)}${x.news?.url?' · '+esc(x.news.provider):''}</small></div>
 <h3>${esc(x.title)}</h3>
 <div class="pitchLead"><b>${x.kind==='贴图'?'首图':x.kind==='视频'?'开场':'开头'}</b>${esc(x.opening)}</div>
 <div class="pitchLogic"><h4>店主可能遇到的问题</h4><p>${esc(x.question)}</p>
 ${x.questionsByIssue?.[x.issue]?'<small>近期留言中有 '+num(x.questionsByIssue[x.issue])+' 条同类提问</small>':''}
 <p>${esc(x.bridge)}</p>
 <h4>为什么值得试</h4><p>${esc(x.why)}</p></div>
 <div class="pitchProof"><small>你的${esc(x.kind)} · ${esc(x.date)}</small><strong>${esc(x.example)}</strong>
 <p>${esc(e.reach)}。<b>${esc(e.strength)}</b></p>
 <small>${esc(e.compare)}${x.count<5?'样本偏少，建议先试一篇。':''}</small></div>
 <p class="pitchPlan"><b>怎么做</b>　${esc(x.structure)}</p>
 <details class="pitchDetail"><summary>${x.news?.url?'看报道依据和试发指标':'看验证方法'}</summary>
 ${x.news?.url?`
 <p><b>热榜</b>　${esc(x.news.headline)}</p>
 <p>${esc(x.news.evidence)}</p>${link(esc(x.news.url),esc(x.news.sourceTitle))}`:''}
 <p><b>经营验证</b>　${esc(x.limit)}</p><p><b>复盘</b>　${esc(e.check)}</p>
 ${flowTopic(x.source)?btn('script','看相关原稿','plain',x.source)+btn('ideas','生成更多选题','plain',x.source):''}</details>
 <div class="actions">${btn('directionKeep',saved?'查看已选题':'加入选题','button',x.id)}${btn('directionDraft',flowRecord(x.id)?'打开工坊草稿':'送到图文工坊','button primary',x.id)}</div></article>`
}
function accountDirections(side){
 const report=D.dailyPitches||{},account=side==='wx'?wxGroup:D.settings.xhsAccount||'';
 const options=(report.sides?.[side]||[]).filter(x=>x.account===account),has=options.length>0;
 return `<section class="box nextTopics dailyPitches"><div class="row"><h2>接下来发什么</h2><small>${report.date?esc(report.date)+' · 已核对 '+num(report.read)+' 篇原文'+(has&&!options.some(x=>x.news?.url)?' · 暂无直接相关报道，依据账号表现推荐':''):'每日 09:00 更新'}</small></div>
 ${has?`<div class="pitchGrid">${options.map(hotPitch).join('')}</div>`:
 `<p>${report.date?'暂时没有足够依据推荐新的门店选题。':'今天的选题诊断尚未就绪。'}可先参考下方历史内容方向。</p>`}
 </section>`+(has?`<details class="pastDirections"><summary>查看历史内容方向</summary>${historyDirections(side)}</details>`:historyDirections(side));
}
let refreshingPitch=false;
async function refreshHotPitches(){
 if(!D||refreshingPitch||document.hidden||dlg.open||!$('.dailyPitches'))return;
 refreshingPitch=true;
 try{
  const r=await fetch('/api/directions/today',{cache:'no-store'});
  if(!r.ok)return;
  const next=await r.json(),node=$('.dailyPitches');
  if(!node||dlg.open||JSON.stringify(next)===JSON.stringify(D.dailyPitches))return;
  D.dailyPitches=next;
  const block=document.createElement('div');block.innerHTML=accountDirections(location.hash==='#wx-history'?'wx':'xhs');
  if(node.nextElementSibling?.matches('.pastDirections,.nextTopics'))node.nextElementSibling.remove();
  node.replaceWith(...block.childNodes);
 }catch{}finally{refreshingPitch=false}
}
setInterval(refreshHotPitches,60000);
document.addEventListener('visibilitychange',refreshHotPitches);
addEventListener('hashchange',refreshHotPitches);

