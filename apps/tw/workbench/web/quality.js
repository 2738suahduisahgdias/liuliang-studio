'use strict';
// Overview and diagnosis share one calendar with independent selections and report boundaries.
const reportDates = {};
const addDay=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
const dateSpan=(a,b)=>1+Math.round((Date.parse(b)-Date.parse(a))/86400000);
function periodFor(id,dates,days=0){
 const sorted=dates.filter(Boolean).sort(),min=sorted[0]||D.today,max=sorted.at(-1)||D.today;
 const saved=reportDates[id];
 const ok=saved&&saved.start>=min&&saved.start<=saved.end&&saved.end<=max;
 if(saved&&!ok){delete reportDates[id];toast('可用日期已更新，已恢复默认范围')}
 const start=ok?saved.start:days?addDay(max,-Math.min(days-1,dateSpan(min,max)-1)):min,end=ok?saved.end:max;
 return {id,min,max,start,end};
}
function periodDays(rows,{start,end}){
 const index=new Map(rows.map(r=>[r.date,r]));
 return Array.from({length:dateSpan(start,end)},(_,i)=>{
   const date=addDay(start,i);return index.get(date)||{date};
 });
}
document.addEventListener('report-range',e=>{
 const {id,start,end}=e.detail;
 reportDates[id]={start,end};draw();
});
const fmtQuality=(key,v)=>{
 if(v==null||!Number.isFinite(v))return '—';
 const n=v.toLocaleString('zh-CN',{maximumFractionDigits:3});
 if(['exit2','ctr','visitRate','completion','five','interaction','saveRate','shareRate'].includes(key))return n+'%';
 if(key==='avgSeconds')return n+' 秒';
 if(key==='totalSeconds')return (v>=3600?Math.floor(v/3600)+'时':'')+Math.floor(v%3600/60)+'分'+Math.round(v%60)+'秒';
 return n;
};
const qualityFields={exposure:'曝光量',views:'观看量',ctr:'封面点击率',avgSeconds:'平均观看时长',completion:'视频完播率',exit2:'2 秒退出率',five:'5 秒完播率',totalSeconds:'总观看时长',likes:'点赞',comments:'评论',saves:'收藏',shares:'分享',followers:'净涨粉',visitors:'主页访客',published:'发布数',interaction:'互动率',quality:'画质得分',richness:'内容丰富度',engagement:'互动数',visitRate:'主页转粉率',newFollowers:'新增关注',lostFollowers:'取消关注',videos:'视频',images:'图文',saveRate:'收藏率',shareRate:'分享率'};
const qualitySets={quality:['exposure','ctr','avgSeconds','completion'],reactions:['likes','comments','saves','shares'],fans:['newFollowers','lostFollowers','visitors','visitRate'],output:['published','images','videos','totalSeconds']};
let qualityTab='quality',qualityMetric='ctr',qualityNote='',wxDiagnosticId='',noteType='all';
const reportSum=(r,k)=>r.length&&r.every(t=>Number.isFinite(t[k]))?r.reduce((n,t)=>n+t[k],0):null;
const percentage=(a,b)=>a!=null&&b>0?100*a/b:null;
function wxSnapshot(p){
 const detail=p.wxDetail;
 const get=(items,name)=>{
   const x=items?.find(t=>t.label===name)?.value;
   const value=parseFloat(String(x).replaceAll(',',''));
   return Number.isFinite(value)?value:null;
 };
 if(!detail)return {date:p.asof,avgSeconds:p.avgSeconds,completion:p.completion,views:p.views,shares:p.shares,saves:p.saves,followers:p.followers};
 const s=detail.overview;
 return {date:p.detailDate||p.asof,avgSeconds:get(s,'平均停留时长(秒)'),completion:get(s,'完读率'),views:get(s,'阅读(人)'),shares:get(s,'分享(人)'),saves:get(s,'收藏(人)'),followers:get(s,'新增关注（人）'),fromShare:get(detail.conversion,'分享产生的阅读人数')};
}
function applyQuality(data){
 for(const p of data.posts){
   if(p.platform==='wx'){
    const q=wxSnapshot(p);p.qualitySnapshot=q;
    p.completion=q.completion;p.avgSeconds=q.avgSeconds;
    // The latest counters and the original detailed report are distinct snapshots.
    p.shareRate=percentage(p.shares,p.views);
    q.shareRate=percentage(q.shares,q.views);
    continue;
   }
   const d=data.diagnosis,t=d?.notes?.[p.key];
   if(d?.account===p.account&&t&&t.publishedAt===p.publishedAt){
     if(d.asof>=p.asof)Object.assign(p,t.core);
     if(t.bench){p.bench=t.bench;p.benchDate=t.through}
   }
   if(p.pendingExposure&&p.avgSeconds===0)p.avgSeconds=null;
   p.saveRate=percentage(p.saves,p.views);
   p.shareRate=percentage(p.shares,p.views);
 }
}
function reportBlock(){
 const account=D.settings.xhsAccount||'刘量';
 const same=D.quality?.account===account;
 const source=D.daily.filter(r=>r.platform==='xhs'&&r.account===account).map(r=>{
   const row={...(same?D.quality.daily?.[r.date]:{}),...r};
   row.engagement=[row.likes,row.comments,row.saves].every(Number.isFinite)?row.likes+row.comments+row.saves:null;
   return row;
 });
 const week=D.xhsWeek?.account===account?D.xhsWeek:null;
 const range=periodFor('quality',source.map(r=>r.date).concat(week?[week.start,week.end]:[]),7);
 const match=x=>x?.start===range.start&&x?.end===range.end;
 const official=same?D.quality.periods?.find(match):null;
 const peer=match(week)?week:(D.diagnosis?.account===account&&match(D.diagnosis.cohort)?D.diagnosis.cohort:null);
 const days=periodDays(source,range),n=days.length;
 const previous=periodDays(source,{start:addDay(range.start,-n),end:addDay(range.start,-1)});
 const total=(rows,key)=>rows.length===1?rows[0][key]??null:['ctr','avgSeconds','visitRate','completion','visitors'].includes(key)?null:reportSum(rows,key);
 const value=k=>peer?.values?.[k]??official?.values?.[k]??total(days,k);
 const delta=k=>{
   if(official?.changes?.[k]!=null)return official.changes[k];
   const a=total(previous,k),b=value(k);
   return a>0&&b!=null?Math.round((b/a-1)*1000)/10:null;
 };
 return {account,range,days,peer,official,value,delta};
}
function changeLabel(v){
 if(v==null)return '<small>无可比数据</small>';
 return `<small class="qDelta ${v>0?'pos':v<0?'neg':''}">环比 ${v>0?'+':''}${pct(v)}</small>`;
}
function reportSources(days,active,official,peer){
 const batch=b=>[b?.asof?'截至 '+b.asof:'',b?.id?'导入批次 '+b.id:''].filter(Boolean).join(' · ')||'存档未记录批次';
 const metrics=active==='engagement'?['likes','comments','saves']:[active];
 const sources=new Map();
 for(const day of days){
  if(!Number.isFinite(day[active]))continue;
  for(const key of metrics){
   const file=day.sources?.[key];
   const ref=day._batches?.[key]||(file?{asof:day.asof}:null);
   const label=(file||'逐日质量明细')+' · '+batch(ref);
   if(!sources.has(label))sources.set(label,new Set());
   sources.get(label).add(day.date);
  }
 }
 const lines=[];
 if(peer?.when)lines.push('小红书账号概览 · '+peer.start+' 至 '+peer.end+' · 采集 '+peer.when.slice(0,16).replace('T',' '));
 else if(peer)lines.push('同类对比 · '+(D.diagnosis.source||'账号诊断')+' · '+batch(D.diagnosis));
 if(official)lines.push('周期汇总 · '+official.start+' 至 '+official.end+' · '+batch(official.batch));
 else if(!peer?.when)lines.push('无可用的周期报表。可加总的指标按完整逐日记录汇总。');
 for(const [label,dates] of sources)lines.push(qualityFields[active]+'趋势 · '+dates.size+' 天 · '+label);
 if(!sources.size)lines.push(qualityFields[active]+'暂无逐日记录。');
 return `<details class="wxDetails qualitySource"><summary>汇总与趋势来源</summary>${lines.map(line=>`<small>${esc(line)}</small>`).join('')}</details>`;
}
function diagnosis(){
 const {account,range,days,peer,official,value,delta}=reportBlock();
 const kpis=['views','engagement','followers','visitors','published'];
 const tracked=qualitySets[qualityTab];
 const active=qualityMetric;
 const main=kpis.map(k=>{
   const rank=peer?.percentiles?.[k];
   return `<button data-a="qTrend" data-v="${k}" class="qStat ${active===k?'on':''}" aria-pressed="${active===k}">
   <span>${icon(k,16)}${qualityFields[k]}</span><strong>${fmtQuality(k,value(k))}</strong>${DataArt.spark(days.map(d=>d[k]))}
   ${rank!=null?`<small>超过 <b>${rank}%</b> 同类<span class="peerWord">创作者</span></small>`:changeLabel(delta(k))}</button>`;
 }).join('');
 const tabs=seg('qTab',{quality:'内容质量',reactions:'互动',fans:'涨粉',output:'发布'},qualityTab);
 const factors=tracked.map(k=>`<button data-a="qTrend" data-v="${k}" class="qStat ${active===k?'on':''}" aria-pressed="${active===k}"><span>${qualityFields[k]}</span>
 <strong>${fmtQuality(k,value(k))}</strong>${DataArt.spark(days.map(d=>d[k]))}${value(k)==null?'<small>查看每日值</small>':changeLabel(delta(k))}</button>`).join('');
 const unit=['ctr','completion','visitRate'].includes(active)?'（%）':['avgSeconds','totalSeconds'].includes(active)?'（秒）':'';
 const tip=peer?.when?'周期汇总来自小红书账号概览，趋势只展示有逐日数据的日期。':official?'环比来自平台周期报表。':'未提供周期汇总的比率、时长均值及访客数仅展示每日值。';
 return `<section class="box redHistory qReport">
 <div class="row qHeader"><h2>${logo('xhs')}账号诊断 <small>${esc(account)}</small></h2>${DateRangeUI.render({...range,label:'账号诊断日期'})}</div>
 <div class="qStats accountStats">${main}</div>
 <div class="qColumns">
 <section class="qChart">${tabs}<div class="qStats factorStats">${factors}</div>
 <div class="row trendHeading"><h3>${qualityFields[active]}${unit}</h3><small>${fmt(range.start)} 至 ${fmt(range.end)} · 每日趋势</small></div>
 ${days.some(r=>r[active]!=null)?chart(days,active):'<p class="empty">该时段没有这项指标的逐日记录。</p>'}
 <small class="qualitySource">${tip}互动数含赞、评论和收藏，分享单列。</small>
 ${reportSources(days,active,official,peer)}</section>
 ${singleQuality()}</div></section>`;
}
function benchChart(p,expanded=false){
 if(!p.bench)return '';
 return `<div class="benchChart"><div class="benchLegend"><span>本篇</span><span>同类中位数</span><small>诊断截至 ${p.benchDate}</small></div>
 ${Object.entries(p.bench).map(([k,[v,m,rank]])=>{
 const scale=Math.max(v,m,0.01);
 return `<div class="benchItem"><div class="row"><span>${qualityFields[k]}</span><span><b>${fmtQuality(k,v)}</b>　${m==null?'超过 '+rank+'% 同类作者':fmtQuality(k,m)}</span></div>
 ${m!=null?`<div class="benchBar"><i style="width:${100*v/scale}%"></i><i style="width:${100*m/scale}%"></i></div>`:''}
 ${expanded&&m!=null?`<small>超过 ${rank}% 同类作者</small>`:''}</div>`;
 }).join('')}</div>`;
}
function singleQuality(){
 const items=D.posts.filter(p=>p.platform==='xhs');
 const p=items.find(x=>x.key===qualityNote)||items.find(x=>x.bench&&x.type==='图文')||items.find(x=>x.bench)||items[0];
 if(!p)return '<aside class="qSingle">暂无公开笔记数据</aside>';
 const fields=p.type==='视频'?['views','avgSeconds','completion','exit2','saves','shares']:['views','ctr','avgSeconds','saves','shares','saveRate'];
 return `<aside class="qSingle"><div class="row"><h2>单篇诊断</h2>${btn('post','数据详情 '+icon('arrow',14),'plain',p.key)}</div>
 <select aria-label="选择诊断笔记" id="diagnoseNote">${items.map(t=>`<option value="${t.key}" ${t.key===p.key?'selected':''}>${esc(t.title)}</option>`).join('')}</select>
 <small>${esc(p.type||'笔记')} · 发布于 ${p.date}　${p.bench?'平台同类对比':'累计至 '+p.asof}</small>
 ${p.bench?benchChart(p):`<dl class="facts">${fields.map(k=>`<div><dt>${qualityFields[k]}</dt><dd>${fmtQuality(k,p[k])}</dd></div>`).join('')}</dl><small>${p.pendingExposure?'发布时间较近，部分指标尚未更新。':'当前没有可用的同类对比数据。'}</small>`}
 </aside>`;
}
function wxSourceName(p){
 if(p.publicationOnly)return '发表清单';
 if(p.displayCount)return '首页';
 if(p.source?.endsWith('.xls'))return '单篇报表';
 if(p.source?.endsWith('.yaml'))return '发表记录';
 return '内容统计';
}
function articleQuality(items){
 const p=items.find(x=>x.key===wxDiagnosticId)||items[0];
 if(!p)return '<p class="wxUnavailable">尚未收录这类作品，可导入公众号发表记录或作品表。</p>';
 const v=p.qualitySnapshot,detail=!!p.wxDetail||v.avgSeconds!=null||v.completion!=null;
 const stats=detail?[['阅读人数',v.views],['平均停留',v.avgSeconds,'avgSeconds'],['完读率',v.completion,'completion'],['分享人数',v.shares],['分享带来阅读',v.fromShare],['收藏人数',v.saves],['新增关注',v.followers]]
  :[['阅读',p.views],['分享',p.shares],['分享率',p.shareRate,'shareRate'],['点赞',p.likes],['评论',p.comments],['心形',p.hearts],['收藏',p.saves]];
 const stamp=t=>wxPublishedAt(t)||'未提供发表日期';
 const capture=p.displayCount&&p.account===D.wxProfile?.account_name&&D.wxProfile.shotAt?.startsWith(p.asof)?D.wxProfile.shotAt:p.asof;
 const source=p.publicationOnly?'已收录发表记录，暂无阅读统计。':detail?
  `单篇报表截至 ${esc(v.date)} · 分享率 ${fmtQuality('shareRate',v.shareRate)}`:
  `${wxSourceName(p)} · 统计截至 ${esc(capture)} · 未提供停留和完读数据`;
 const separate=detail&&(p.displayCount||p.asof!==v.date||p.views!==v.views||p.shares!==v.shares);
 return `<div class="wxQuality"><div class="row"><select id="diagnoseArticle" aria-label="选择诊断作品">${items.map(t=>`<option value="${esc(t.key)}" ${p.key===t.key?'selected':''}>${esc(stamp(t))} · ${kind(t)} · ${esc(t.title)}</option>`).join('')}</select>${btn('post','查看单篇明细 '+icon('arrow',14),'plain',p.key)}</div>
 ${p.publicationOnly&&!stats.some(([,n])=>Number.isFinite(n))?'':`<div class="qStats">${stats.map(([label,n,k])=>`<div class="qStat"><span>${label}</span><strong>${fmtQuality(k,n)}</strong></div>`).join('')}</div>`}
 ${cohortBars(p)}<small>${source}</small>
 ${separate?`<small>${wxSourceName(p)} · ${esc(capture)}　阅读 ${num(p.views)}　分享 ${num(p.shares)}　分享率 ${fmtQuality('shareRate',p.shareRate)}。两次统计单独记录。</small>`:''}</div>`;
}
function extraQuality(p){
 if(p.platform==='wx')return wxExtra(p);
 const prev=p.priorSnapshot;
 const archive=prev?detailsList('历史快照 · '+prev.asof,
  (prev.title!==p.title?'<p>当时的标题　'+esc(prev.title)+'</p>':'')+
  factGrid(prev,{views:'观看',exposure:'曝光',ctr:'封面点击率',likes:'点赞',comments:'评论',saves:'收藏',shares:'分享',followers:'涨粉'})+
  '<small>同一篇笔记在该日的累计值，未重复计入作品和账号趋势。</small>'):'';
 const items=[['avgSeconds','平均观看时长'],['shareRate','分享 / 观看'],...(p.type==='视频'?[['completion','视频完播率'],['exit2','2 秒退出率']]:[])];
 return `<dl class="facts qExtra">${items.map(([k,n])=>`<div><dt>${n}</dt><dd>${fmtQuality(k,p[k])}</dd></div>`).join('')}</dl>
 ${p.bench?`<h3>笔记诊断</h3>${benchChart(p,true)}`:''}${p.bench||p.avgSeconds%1?'<small>来源包括创作服务平台的笔记数据详情。</small>':''}${archive}`;
}

