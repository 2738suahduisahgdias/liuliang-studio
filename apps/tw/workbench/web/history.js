'use strict';
function wxPublishedAt(p){
 return (p.publishedAt||p.recordedAt||p.date||'').slice(0,16).replace('T',' ');
}
function wxWorks(){
 return D.posts.filter(p=>p.platform==='wx'&&(p.account||'')===wxGroup)
  .sort((a,b)=>wxPublishedAt(b).localeCompare(wxPublishedAt(a))||(b.asof||'').localeCompare(a.asof||''));
}
function wxSummary(){
 const wx=wxWorks(),archive=D.wxProfile?.account_name===wxGroup?D.wxProfile:null;
 const total=archive?.profile?.total_publications,cutoff=archive?.captured_at?.slice(0,10);
 const verified=wx.filter(p=>p.date&&p.date<=cutoff).length;
 const extra=wx.filter(p=>p.date&&p.date>cutoff).length;
 const scope=postFilter==='wx'?postKind:'all';
 const selected=wx.filter(p=>scope==='all'||kind(p)===scope);
 const detail=selected.filter(p=>p.wxDetail).map(p=>p.detailDate||p.asof).filter(Boolean).sort().at(-1);
 const connected=D.wxReady&&D.settings.wxAccount===wxGroup;
 const tabs=postFilter==='wx'?seg('wxScope',Object.fromEntries(['all',...wxTypes].map(k=>[k,(k==='all'?'全部':k)+' '+(k==='all'?wx.length:wx.filter(p=>kind(p)===k).length)])),scope):'';
 const owner=wxGroups().length>1?`<select id="wxReportGroup" aria-label="公众号报表来源">${wxOptions()}</select>`:`<small>${esc(wxGroup||(wx.length?'账号未注明':D.settings.wxAccount||'账号未绑定'))}</small>`;
 const gap=cutoff&&Number.isFinite(total)?`${esc(cutoff)} 后台累计发表 ${total} 条，已核对 ${verified} 条${verified<total?'，还差 '+(total-verified)+' 条':''}。${extra?'此后已收录 '+extra+' 条。':''}`:'';
 return `<section class="box wxHistory">
 <div class="row"><h2>${logo('wx')}公众号内容质量 ${owner}</h2>
 <div class="actions">${btn('wxHistoryDialog','历史报表','button')}${btn('wxHistorySync',icon('sync')+'补充历史','button primary')}</div></div>
 <div class="wxCoverage"><span>已收录${scope==='all'?'作品':scope}最近发表 <b>${esc(selected[0]?.date||'—')}</b></span><span>${detail?'单篇明细截至 '+esc(detail):'暂无单篇明细'}</span><span class="${connected?'':'wxOffline'}">${connected?'已连接公众号接口':'未连接公众号接口'}</span></div>
 ${tabs}
 ${articleQuality(selected)}
 ${gap?'<p class="wxArchiveNote">'+gap+'</p>':''}
 <div id="wxProgress">${syncStatus()}</div></section>`;
}
function syncStatus(){
 const s=D.wxSync;
 if(!s?.updated&&!s?.running)return '';
 const stale=syncFailures>=2&&failedSync===s;
 const last=s.updated?'上次核对 '+shortDate(s.updated):'尚无核对时间';
 return `<p>${s.running?(stale?'上次进度':'正在核对发表日')+' '+esc(s.current)+' · ':''}${last}　${s.done} / ${s.total} 天 · 返回 ${s.posts} 篇 · 待复查 ${s.pending} 天</p>
 ${s.error?`<p class="clawWarn">${esc(s.error)}</p>`:''}
 ${stale?`<p role="status" class="clawWarn">同步进度可能已过期。${btn('retryWxProgress','重新获取','plain')}</p>`:''}`;
}
function wxHistorySync(){
 const ready=D.wxReady;
 modal('补充公众号历史',`<p>${ready?'已配置公众号 '+esc(D.settings.wxAccount)+'。将按发表日期逐天查询，每天单独保存，遇到中断可续查。':'当前没有已核验的公众号接口。可导入发表清单、单篇明细、账号趋势或批量作品表。'}</p>
 ${ready?`<label>查询范围<select id="wxDays"><option value="">补查历史缺口并刷新近 30 天</option><option value="7">刷新最近 7 天</option><option value="30">刷新最近 30 天</option><option value="90">刷新最近 90 天</option><option value="365">刷新最近 365 天</option></select></label><small>按本机时间查至昨日，最早从 2025-11-01 开始。更早的记录可从报表补入。</small>`:''}
 <div id="wxModalProgress">${syncStatus()}</div>
 <div class="actions">${ready&&!D.wxSync?.running?btn('sync','开始同步','button primary'):''}${btn('wxImport',icon('upload')+'导入公众号报表',ready?'button':'button primary')}${btn('connect','数据与发布设置','plain')}</div>`);
}
function compactTable(cols,rows){
 return `<div class="historyScroll"><table><thead><tr>${cols.map(c=>`<th>${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${rows.map(x=>`<tr>${cols.map(([k])=>`<td>${esc(x[k]??'—')}</td>`).join('')} </tr>`).join('')}</tbody></table></div>`;
}
function detailsList(name,stuff,open=false){
 return `<details class="wxDetails" ${open?'open':''}><summary>${esc(name)}</summary>${stuff}</details>`;
}
function wxHistoryDialog(){
 const a=D.wxProfile, rows=D.wxTrend||[];
 const parts=a?`<h3>${esc(a.account_name)}</h3><p>${esc(a.captured_at.slice(0,10))} 后台存档　粉丝 ${num(a.profile.followers)}　原创 ${a.profile.original_content_count}　累计发表 ${a.profile.total_publications}</p>
 <p>${a.daily_summary.date}　阅读人数 ${a.daily_summary.readers}　分享人数 ${a.daily_summary.sharers}　新增关注 ${a.daily_summary.new_followers}</p>
 ${compactTable([['period','周报区间'],['recommendation_reads','推荐阅读']],a.weekly_reports)}
 <small>档案来源　${esc(a.source)} · 首页截图 ${esc(a.shotAt)}</small>`:'';
 const trends=[...new Set(rows.map(r=>r.account||''))].map(account=>{
  const series=rows.filter(x=>(x.account||'')===account),all=series.filter(x=>x.channel==='全部'),other=series.filter(x=>x.channel!=='全部');
  const fields=[['date','统计日'],['channel','渠道'],['reads','阅读次数'],['views','阅读人数'],['shareCount','分享次数'],['shares','分享人数'],['originalReads','阅读原文次数'],['originalUsers','阅读原文人数'],['saveCount','收藏次数'],['saves','收藏人数'],['sent','群发篇数']];
  return `<h3>账号趋势 · ${esc(account||'报表未注明账号')}</h3><p>${series.at(-1).date} 至 ${series[0].date}，仅展示有记录的日期。各渠道可能重叠。</p>
  ${detailsList('全部渠道 · '+all.length+' 天',compactTable(fields,all),true)}${detailsList('分渠道 · '+other.length+' 条',compactTable(fields,other))}
  <small>来源　${esc([...new Set(series.map(r=>r.source.split('/').pop()))].join('、'))}</small>`;
 }).join('');
 modal('公众号历史报表',parts+trends||'<p>尚无账号级报表。</p>',true);
}
function wxExtra(p){
 if(p.platform!=='wx')return '';
 const d=p.wxDetail,shots=p.snapshots||[];
 const group=items=>`<dl class="facts">${items.map(r=>`<div><dt>${esc(r.label)}</dt><dd>${esc(r.value??'—')}</dd></div>`).join('')}</dl>`;
 let text=p.referenceOnly?'<p>早期历史参考，不计入近期作品均值。</p>':'';
 if(p.publicationSource)text+=`<small>发表清单　${esc(p.publicationSource.split('/').pop())} · 核对于 ${esc(p.publicationAsOf)}</small>`;
 if(shots.length){
  const entries=shots.map(s=>({...s,origin:wxSourceName(s)}));
  text+=detailsList('历史快照 · '+shots.length+' 次',compactTable([['asof','统计日'],['origin','来源'],['views','阅读'],['likes','点赞'],['shares','分享'],['hearts','心形'],['comments','评论'],['saves','收藏'],['followers','涨粉']],entries)+'<small>各次快照单独记录。首页图标值和单篇人数口径可能不同，不直接相减。</small>',shots.length>1);
 }
 if(d){
  text+=`<h3>单篇明细 · 截至 ${esc(p.detailDate||p.asof)}</h3><small>${esc((p.detailSource||p.source||'').split('/').pop())}</small>`;
  text+=detailsList('逐日阅读与分享 · '+d.daily.length+' 天',compactTable([['date','日期'],['views','阅读人数'],['shares','分享人数']],d.daily),true);
  text+=detailsList('分渠道明细 · '+d.channels.length+' 条','<small>各渠道读者可能重叠，请以报表「全部」为准。</small>'+compactTable([['date','日期'],['channel','渠道'],['views','阅读人数'],['shares','分享人数']],d.channels));
  text+=detailsList('数据概况与阅读转化',group(d.overview)+group(d.conversion));
  text+=detailsList('读者分布',group(d.gender)+group(d.age)+group(d.region));
 }
 return text;
}
let syncFailures=0,progressChecking=false,failedSync=null;
function displayWxProgress(){
 for(const el of $$('#wxProgress,#wxModalProgress')){
  const focused=el.contains(document.activeElement);
  el.setAttribute('role','status');
  const content=syncStatus();
  if(el.innerHTML!==content)el.innerHTML=content;
  if(focused){
   el.tabIndex=-1;
   (el.querySelector('button')||el).focus({preventScroll:true});
  }
 }
}
async function refreshWxProgress(){
 if(progressChecking||!D||document.hidden)return;
 progressChecking=true;
 const start=D;
 try{
  const r=await fetch('/api/wx-progress',{cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('读取失败');
  const info=await r.json();if(start!==D)return;
  const done=D.wxSync?.running&&!info.running;
  if(done)await load();else D.wxSync=info;
  syncFailures=0;failedSync=null;
  displayWxProgress();
  if(done){if(['home','posts','diagnostics'].includes(route()))draw();toast(info.error||'已完成本轮公众号历史核对')}
 }catch{
  if(start!==D)return;
  if(failedSync!==D.wxSync)syncFailures=0;
  failedSync=D.wxSync;
  if(++syncFailures>=2)displayWxProgress();
 }finally{progressChecking=false}
}
setInterval(()=>{if(D?.wxSync?.running)refreshWxProgress()},4000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&D?.wxSync?.running)refreshWxProgress()});
