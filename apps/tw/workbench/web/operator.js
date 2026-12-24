'use strict';
function operatorPage(){
 const d=D.operator,day=d.day,s=d.summary,plan=day.plan,arr=s.tracked||[],rules=s.policy?.rules||{};
 const b=(k,l,cl='button')=>'<button class="'+cl+'" data-op="'+k+'" '+(d.running&&!['pause','resume'].includes(k)?'disabled':'')+'>'+esc(l)+'</button>';
 const flag=(v,w=false)=>'<span class="opchip '+(w?'opwarn':'')+'">'+esc(v)+'</span>';
 const show=(label,value)=>'<div><small>'+label+'</small><b>'+num(value)+'</b></div>';
 const tally=key=>{let vals=arr.map(r=>r[key]??r.latest[key]).filter(n=>typeof n==='number');return vals.length?vals.reduce((a,b)=>a+b,0):null};
 const types={xhs:'小红书图文',wxpic:'公众号贴图',wx:'公众号长文'},states={draft:'未提交',pending:'待核实',preparing:'后台核对中',submitting:'正在提交',blocked:'未提交',unknown:'结果待核实',published:'已核实公开'};
 const other=(v)=>'<div class="opsub">'+esc(v)+'</div>';
 const when=t=>t?.slice(5,16).replace('T',' ')||'待更新';
 const path=plan?'/images/'+day.date+'/'+day.version+'/':'';
 const studio=plan&&D.generated?.[day.uid]?.pack?'<a class="button" href="'+flowHref(day.uid)+'">进入工坊预览</a>':'';
 const cards=plan?Object.entries(day.tests).map(([k,t])=>{
 const j=d.jobs[k]||{},img=({xhs:'01',wx:'wx',wxpic:'wxpic-01'})[k];
 return '<article class="opbox"><div class="opbar">'+flag(types[k]+(k==='wx'?'':(' · '+(day.pageCount?.[k]??D.generated?.[day.uid]?.pack?.[k]?.cards?.length??'—')+' 张')))+flag(states[j.state]||'待核实',j.state!=='published')+'</div><div class="oprow opchoice"><img src="'+path+img+'.png" alt="'+types[k]+'封面"><div><strong>'+esc(day.titles[k])+'</strong>'+other(t.test+' '+t.variant+' · '+t.instruction)+'</div></div>'+'<details><summary>最初策划</summary>'+other(plan[k])+'</details>'+'<div class="oprow">'+esc(j.detail)+(safeURL(j.url)?link(j.url,'查作品'):'')+'</div></article>'
 }).join(''):'';
 const reviewFacts=(s.facts||[]).map(f=>'<div class="oprow"><strong>'+esc(f.form)+' · 近 '+f.count+' 篇</strong>'+other('阅读较高　'+f.reach+' · '+num(f.views))+other((f.form==='图文'?'收藏':'分享')+'较多　'+f.best+' · '+num(f.actions)+' / '+num(f.base))+'</div>').join('');
 const tests=Object.entries(s.stats||{}).map(([k,v])=>'<div class="oprow"><div class="opbar"><strong>'+k+'</strong>'+flag(rules[k]?'优先 '+rules[k]:'继续观察')+'</div><span class="oprail"><i style="width:'+Math.min(100,v.count*100/3)+'%"></i></span>'+other(v.count+' 对有效 · '+v.waiting+' 对待补 · '+v.hold+' 对需复核')+'</div>').join('');
 const tracked=arr.slice().reverse().map(r=>'<div class="oprow" data-ref="'+esc(r.ref)+'"><strong>'+esc(types[r.kind]+' · '+r.latest.title)+'</strong>'+other('阅读或观看 '+num(r.latest.views)+'　分享 '+num(r.latest.shares)+'　收藏 '+num(r.latest.collects)+'　已回收 '+(Object.keys(r.windows).map(h=>h+'h').join(' / ')||'等待到龄'))+'<div class="opbar"><label>有效咨询 <input type="number" min="0" name="leads" value="'+esc(r.leads??'')+'"></label><label>成交人数 <input type="number" min="0" name="orders" value="'+esc(r.orders??'')+'"></label><label><input type="checkbox" name="exclude" '+(r.exclude?'checked':'')+'> 异常样本</label>'+b('outcome','存入复盘')+'</div></div>').join('');
 return title('自主运营','GPT-6.3 Astra　·　'+esc(modes[d.mode])+'　·　策略 v'+(s.policy?.version||1),b('review','同步并复盘')+b(d.paused?'resume':'pause',d.paused?'恢复运营':'暂停运营')+(!d.paused?b('prepare','生成今日稿')+b('run','执行日更','button primary'):''))+
 '<div class="llops"><section class="opbox"><div class="opbar">'+flag(d.paused?'已暂停':d.running?'运行中':d.health.ok?'自检通过':'检查异常',!d.health.ok||d.paused)+other(when(d.progress.at)+' · '+(d.progress.note||'等待启动')+' '+d.health.missing.join('、'))+studio+'</div>'+
 (plan?'<div class="oprow oplead"><div><h2>'+esc(plan.question)+'</h2>'+esc(plan.problem)+'</div><div class="opnote"><strong>文中示范的门店指标</strong>'+other(plan.conversion.split('。')[0])+'<details><summary>示范记录口径</summary>'+other(plan.conversion)+'</details>'+other('账号转化按本篇有效咨询和成交人数单独核对。')+'</div></div><details><summary>选题依据、备选封面与审核意见</summary><p>'+esc(plan.why)+'</p>'+plan.angles.map(x=>'<div class="oprow"><b>'+esc(x.title)+'</b>　'+esc(x.cover)+other(x.reason)+'</div>').join('')+other(plan.discard.join('　'))+'<p class="oplog">'+esc(day.notes)+'</p></details>':other('尚无今日自主稿。生成只进工坊，执行日更将按发布设置处理。'))+'</section><div class="opgrid">'+cards+'</div>'+
 '<section class="opbox"><h2>自主作品回收</h2>'+other(Object.entries(s.platforms||{}).map(([n,v])=>n+' '+when(v.采集时间)+' 纳入 '+v.纳入+'/'+v.总数).join('　 ·　 '))+
 '<div class="opmetrics">'+show('已核实作品',arr.length)+show('可核实曝光',tally('exposure'))+show('分享次数',tally('shares'))+show('有效咨询',tally('leads'))+show('累计阅读或观看',tally('views'))+show('收藏次数',tally('collects'))+show('成交人数',tally('orders'))+show('评论次数',tally('comments'))+'</div>'+other('仅汇总已有值，缺失显示 —。咨询与成交只统计已核对并录入的人数。')+(tracked||other('尚无自主稿的公开记录。首次核实后按 24 小时、72 小时、7 天和 30 天回收。'))+'</section>'+
 '<div class="opgrid"><section class="opbox"><h2>下一轮改什么</h2>'+other(s.action||'待选题')+tests+other('至少 3 对有效对照，覆盖 2 个子题，方向一致且未明显损失其他关键指标时才更新。')+'</section><section class="opbox"><h2>历史作品依据</h2>'+other('累计数据仅用于选题，不混入自主稿实验。')+reviewFacts+'</section></div></div>'
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-op]');if(!b||b.disabled)return;
 const op=b.dataset.op,q={op};
 if(op==='run'){
  if(!confirm('执行今日任务？自动模式下将由 Kimi 在查重、审核通过后立即提交至设置中已确认的小红书和公众号账号，每个账号当天最多一篇。'))return;
  q.confirmed=true;
 }
 if(op==='outcome'){
  const row=b.closest('[data-ref]');q.ref=row.dataset.ref;
  for(const k of ['orders','leads']){const x=row.querySelector('[name="'+k+'"]');if(!x.reportValidity())return;q[k]=x.value===''?null:x.valueAsNumber}
  q.exclude=row.querySelector('[name=exclude]').checked
 }
 b.disabled=true;
 try{await send('graphic',q,'已处理本次请求');}catch(err){toast(err.message)}finally{b.disabled=false}
});
setInterval(async()=>{
 if(location.hash!=='#operator'||!D?.operator||dlg.open||main.querySelector('input:focus,details[open],[data-unsaved]'))return;
 try{
 const r=await fetch('/api/graphic',{cache:'no-store'});if(!r.ok)return;
 const state=await r.json();if(location.hash!=='#operator'||main.querySelector('input:focus,details[open],[data-unsaved]'))return;
 if(JSON.stringify(state)!==JSON.stringify(D.operator)){if(await load())draw()}
 }catch{}
},7000);

document.addEventListener('input',e=>{if(e.target.closest('.llops [data-ref]'))e.target.closest('[data-ref]').dataset.unsaved='true'});
function operatorQueue(){
 const obj=D.operator,day=obj?.day;if(!day?.uid)return '';
 const draft=D.generated?.[day.uid];
 return '<section class="box"><div class="row"><h2>今日自主稿</h2><a class="plain" href="#operator">自主运营</a></div>'+
 Object.entries(obj.jobs).map(([k,v])=>'<p><strong>'+({xhs:'小红书',wx:'公众号长文',wxpic:'公众号贴图'})[k]+' · '+esc(day.titles[k])+'</strong>　'+esc(v.detail)+'</p>').join('')+
 (draft?.pack?'<a class="plain" href="'+flowHref(day.uid)+'">查看工坊稿件</a>':'<small>原稿已移除，保留任务记录</small>')+'</section>';
}
