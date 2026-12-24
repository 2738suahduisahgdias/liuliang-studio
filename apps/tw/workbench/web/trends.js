'use strict';
const charts=[],cleanCharts=[];
const plotTypes={};
function chart(rows,key,custom='',scope=''){
 const label=custom||qualityFields[key]||key;
 charts.push({rows,key,label,scope});
 const peak=rows.filter(r=>Number.isFinite(r[key])).sort((a,b)=>b[key]-a[key])[0];
 const mark=peak?'<button class="peakDay" data-i="'+rows.indexOf(peak)+'" aria-label="定位峰值 '+peak.date+' '+esc(label)+' '+fmtQuality(key,peak[key])+'">峰值 '+fmtQuality(key,peak[key])+' · '+(scope==='wx'?peak.date:fmt(peak.date))+'</button>':'';
 const buttons=rows.map((r,i)=>`<button type="button" data-i="${i}" aria-label="${r.date} ${label} ${r[key]==null?'暂无记录':fmtQuality(key,r[key])}"><span>${r.date}</span><b>${fmtQuality(key,r[key])}</b></button>`).join('');
 return `<section class="trendPanel" aria-label="${label}逐日数据">
 <div class="trendTools"><div class="plotMode" role="group" aria-label="图表类型">${[['line','trend','折线图'],['bar','bars','柱状图'],['table','table','逐日明细']].map(([mode,symbol,name])=>`<button type="button" data-plot="${mode}" aria-label="${name}" title="${name}">${icon(symbol,17)}</button>`).join('')}</div>
 ${mark}<div class="dayStepper"><button aria-label="前一天" data-stepday="-1">${icon('left',16)}</button><output aria-live="polite"></output><button aria-label="后一天" data-stepday="1">${icon('right',16)}</button></div></div>
 <div class="chart" role="img" aria-label="${label}每日趋势。可切换逐日明细查看每个日期和数值。"></div>
 <div class="targets" hidden>${buttons}</div></section>`;
}
function disposeChart(){
 cleanCharts.splice(0).forEach(fn=>fn());charts.length=0;
}
function mountChart(){
 mountChartMotion();
 document.querySelectorAll('.trendPanel').forEach((panel,i)=>{if(charts[i])mountPanel(panel,charts[i])});
}
function mountPanel(panel,{rows,key,label,scope}){
 let graph=null,chartWatch=null;
 cleanCharts.push(()=>{chartWatch?.disconnect();graph?.dispose()});
 const element=panel.querySelector('.chart'),table=panel.querySelector('.targets'),output=panel.querySelector('output');
 const days=rows.map(d=>d.date),values=rows.map(d=>d[key]??null);
 const spansYears=days[0]?.slice(0,4)!==days.at(-1)?.slice(0,4);
 const slot=route()+':'+scope+':'+key;
 let index=days.length-1,type=plotTypes[slot]||'line';
 const describe=i=>{
   index=i;output.textContent=(spansYears?days[i]:fmt(days[i]))+'　'+(values[i]==null?'暂无记录':fmtQuality(key,values[i]));
   output.setAttribute('aria-label',days[i]+' '+label+' '+output.textContent);
   for(const b of panel.querySelectorAll('[data-stepday]'))b.disabled=!rows[index+Number(b.dataset.stepday)];
   table.querySelector('[aria-current]')?.removeAttribute('aria-current');
   table.children[i]?.setAttribute('aria-current','date');
 };
 function options(){
  const w=element.clientWidth,compact=w<530;
  const ink='#53617b',blue=scope==='wx'?'#008660':'#3856e9';
  const unit=['completion','ctr','visitRate'].includes(key)?'%':['avgSeconds','totalSeconds'].includes(key)?'秒':'';
  const names={fontFamily:'system-ui, PingFang SC, sans-serif',fontSize:compact?11:12,color:ink};
  const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const peak=Math.max(...values.filter(Number.isFinite));
  const gradient=new TWCharts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:blue},{offset:1,color:scope==='wx'?'#68cbb0':'#a1b6ff'}]);
  return {animation:motion,animationDuration:type==='bar'?390:670,animationDelay:i=>type==='bar'?Math.min(i*12,240):0,
   animationDurationUpdate:340,animationEasing:'cubicOut',grid:{top:17,right:spansYears?30:compact?18:26,bottom:7,left:4,containLabel:true},
   tooltip:{trigger:'axis',confine:true,renderMode:'richText',transitionDuration:0,backgroundColor:'#172346',textStyle:{color:'#fff',fontSize:13},borderWidth:0,
    axisPointer:{type:type==='bar'?'shadow':'line',lineStyle:{color:'#7287ea',type:'dashed'}},
    formatter:parts=>{const i=parts[0]?.dataIndex;if(!rows[i])return '';return days[i]+'\n'+label+'   '+(values[i]==null?'暂无记录':fmtQuality(key,values[i]))}},
   xAxis:{type:'category',data:days,boundaryGap:type==='bar',axisTick:{show:false},axisLine:{lineStyle:{color:'#e0e6f1'}},axisLabel:{...names,margin:12,hideOverlap:true,showMinLabel:true,showMaxLabel:true,interval:Math.max(0,Math.ceil(days.length/Math.max(2,Math.floor(w/75)))-1),formatter:d=>spansYears?d.slice(0,7).replace('-','/'):fmt(d)}},
   yAxis:{type:'value',splitNumber:4,axisLabel:{...names,formatter:v=>num(v)+unit},splitLine:{lineStyle:{color:'#e3e9f3',type:'dashed'}},...(!unit?{minInterval:1}:{})},
   series:[{type,name:label,data:values,connectNulls:false,barMaxWidth:40,symbol:'circle',showSymbol:true,symbolSize:(v,idx)=>v===peak?8:(days.length<=14||values.includes(null)?5:2.5),
     itemStyle:{color:type==='bar'?gradient:blue,borderRadius:[4,4,0,0]},lineStyle:{width:2.7,color:blue},
     emphasis:{scale:1.65,itemStyle:{color:blue,borderColor:'#fff',borderWidth:2,shadowBlur:10,shadowColor:blue+'55'}},
     ...(type==='line'?{areaStyle:{color:new TWCharts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:scope==='wx'?'rgba(0,160,124,.32)':'rgba(64,101,247,.33)'},{offset:1,color:'rgba(165,199,255,.018)'}])}}:{})}]};
 }
 function select(i){
   if(!rows[i])return;
   describe(i);
   if(type==='table')table.children[i].scrollIntoView({block:'nearest'});
   else graph?.dispatchAction({type:'showTip',seriesIndex:0,dataIndex:i});
 }
 function render(){
   for(const b of panel.querySelectorAll('[data-plot]'))b.setAttribute('aria-pressed',String(b.dataset.plot===type));
   element.hidden=type==='table';table.hidden=type!=='table';
   if(type==='table')return;
   if(!graph){
     graph=TWCharts.init(element,null,{renderer:'svg'});
     graph.on('updateAxisPointer',e=>{const i=e.axesInfo?.[0]?.value;if(rows[i]&&i!==index)describe(i)});
   }
   graph.resize();graph.setOption(options(),true);
 }
 panel.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.plot){type=b.dataset.plot;plotTypes[slot]=type;render()}
   else if(b.dataset.stepday)select(index+Number(b.dataset.stepday));
   else if(b.dataset.i!=null)select(Number(b.dataset.i));
 });
 panel.addEventListener('keydown',e=>{
   if(e.isComposing||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();select(index+(e.key==='ArrowLeft'?-1:1));
 });
 if(!rows.length){panel.innerHTML='<p class="empty">所选期间暂无趋势数据。</p>';return}
 describe(index);
 if(typeof TWCharts==='undefined'){
   type='table';panel.querySelectorAll('[data-plot]:not([data-plot=table])').forEach(n=>n.disabled=true);
 }
 render();
 let width=element.clientWidth;
 chartWatch=new ResizeObserver(()=>{if(!element.isConnected||!graph||element.hidden||width===element.clientWidth)return;width=element.clientWidth;graph.resize();graph.setOption(options(),true)});
 chartWatch.observe(element);
}

// Small multiples keep the two platforms on separate scales. All values come from the visible report.
const DataArt=(()=>{
 const palette=['#3959e6','#00a094','#f2a447','#9573d9','#df7082','#558ac8','#b5c2d4'];
 const colors=wx=>wx?['#048766','#5275e1','#e6a337','#846ada','#d76880','#4aa8ba','#b5c2d4']:palette;
 const real=Number.isFinite;
 function spark(values){
   if(values.length<4||values.filter(real).length<2)return '';
   const bottom=Math.min(0,...values.filter(real)),ceiling=Math.max(0,...values.filter(real));
   let line='',points='',last=null;
   values.forEach((v,i)=>{
     if(!real(v)){last=null;return}
     const x=(2+i*96/(values.length-1)).toFixed(2),y=(24-21*(v-bottom)/(ceiling-bottom||1)).toFixed(2);
     line+=(last?'L':'M')+x+' '+y;
     if(!real(values[i+1]))points+='<circle cx="'+x+'" cy="'+y+'" r="1.9"/>';
     last=[x,y];
   });
   return '<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path d="'+line+'" fill="none" pathLength="1" stroke="currentColor" stroke-width="1.65" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>'+points+'</svg>';
 }
 function series(rows,key,wx){
   if(!wx)return rows.map(r=>r[key]);
   const map=new Map();
   for(const r of rows){
     if(!r.date)continue;
     const cell=map.get(r.date)||[0,0];
     if(real(r[key])){cell[0]+=r[key];cell[1]++}
     map.set(r.date,cell);
   }
   return [...map.keys()].sort().map(d=>{const [sum,n]=map.get(d);return n?sum/n:null});
 }
 const bar=(v,max)=>real(v)&&max>0&&v>=0?'<i class="cellScale" aria-hidden="true"><i style="transform:scaleX('+Math.min(1,v/max)+')"></i></i>':'';
 function profile(g,wx){
   const rows=g.rows, total=rows.reduce((s,r)=>s+r.value,0);
   if(!total)return '';
   if(g.label==='观看时段'){
     const sorted=rows.slice().sort((a,b)=>parseInt(a.name)-parseInt(b.name));
     const max=Math.max(...rows.map(r=>r.value));
     return '<div class="hoursPlot"><div aria-live="polite">观看最多　'+esc(rows.find(r=>r.value===max).name)+'　'+num(max)+' 次</div><div class="hourCols">'+sorted.map((r,i)=>{
       const name=esc(r.name),title=name+'　'+num(r.value)+' 次';
       return '<button type="button" data-hour="'+title+'" aria-label="'+title+'" class="'+(max===r.value?'hPeak':'')+'" style="--lag:'+i*15+'ms"><i style="height:'+100*r.value/max+'%"></i><small>'+(i%4===0?name.slice(0,2):'')+'</small></button>'
     }).join('')+'</div></div>';
   }
   const parts=rows.slice(0,6);
   if(rows.length>6)parts.push({name:'其他',value:rows.slice(6).reduce((s,r)=>s+r.value,0)});
   const first=parts[0],pal=colors(wx);
   let start=0;
   const slices=parts.map((r,i)=>{
     const frac=r.value*100/total,offset=start;start+=frac;
     return frac?'<circle class="ringArc" cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="'+pal[i]+'" stroke-width="15" stroke-dasharray="'+frac+' 100" stroke-dashoffset="'+(-offset)+'" transform="rotate(-90 60 60)"><title>'+esc(r.name)+' '+(frac).toFixed(1)+'%</title></circle>':'';
   }).join('');
   return '<div class="ringView" aria-hidden="true"><svg viewBox="0 0 120 120">'+slices+'</svg><div><b>'+(100*first.value/total).toFixed(1)+'%</b><small>'+esc(first.name)+'</small></div></div>';
 }
 function plot(items,wx){
   const side=wx?'wx':'xhs',metric=wx?'shareRate':'saveRate',unit=wx?'阅读':'观看',rate=wx?'分享率':'收藏率';
   const rows=items.filter(p=>p.platform===side&&!p.displayCount&&!p.referenceOnly&&!p.publicationOnly&&p.views>0&&real(p[metric])&&p[metric]>=0);
   if(rows.length<2)return '';
   rows.sort((a,b)=>Number(b.views>=100)-Number(a.views>=100)||b[metric]-a[metric]||b.views-a.views);
   const maxX=Math.max(...rows.map(p=>p.views)),maxY=Math.max(...rows.map(p=>p[metric]));
   if(!maxY)return '';
   const header=platform(side)+'<b>'+unit+'与'+rate+'</b>';
   const info=p=>unit+' '+num(p.views)+'　'+(wx?'分享 '+num(p.shares):'收藏 '+num(p.saves))+'　'+rate+' '+num(p[metric])+'%';
   const dots=rows.map((p,i)=>{
     const tip=info(p);
     const color=colors(wx)[wx?Number(kind(p)==='贴图'):Number(p.type==='视频')];
     const size=9+8*Math.sqrt(p.views/maxX);
     return '<button type="button" class="workDot" style="--dot:'+color+';--size:'+size+'px;left:'+100*p.views/maxX+'%;bottom:'+100*p[metric]/maxY+'%;--lag:'+Math.min(i,24)*12+'ms" data-a="post" data-v="'+esc(p.key)+'" data-tip="'+tip+'" data-title="'+esc(p.title)+'" aria-label="'+esc(p.title)+' '+tip+'" tabindex="'+(i?-1:0)+'"></button>';
   }).join('');
   const top=rows[0];
   return '<section class="workMap '+side+'"><div class="mapTop">'+header+'<small>'+rows.length+' 篇有完整数据</small></div>'+
    '<div class="mapKey"><span>'+(wx?'长文':'图文')+'</span><span>'+(wx?'贴图':'视频')+'</span><small>每点一篇 · 点击看详情</small></div>'+
    '<div class="dotArea"><div class="mapAxis"><span>'+num(maxY)+'%</span><span>'+num(maxY/2)+'%</span><span>0</span></div>'+
    '<div class="mapBase"><span>0</span><span>'+unit+'量</span><span>'+num(maxX)+'</span></div>'+dots+'</div>'+
    '<button class="mapRead" data-a="post" data-v="'+esc(top.key)+'"><span>'+esc(top.title)+'</span><b>'+info(top)+'</b></button></section>';
 }
 function works(items){
   const plots=plot(items,false)+plot(items,true);
   return plots?'<div class="mapRow">'+plots+'</div>':'';
 }
 function selectDot(dot){
   const map=dot.closest('.workMap'),out=map.querySelector('.mapRead');
   const old=map.querySelector('.workDot[tabindex="0"]');
   if(old)old.tabIndex=-1;
   dot.tabIndex=0;
   out.dataset.v=dot.dataset.v;
   out.querySelector('span').textContent=dot.dataset.title;
   out.querySelector('b').textContent=dot.dataset.tip;
 }
 function point(e){
   const el=e.target.closest?.('.workDot,[data-hour]');
   if(!el)return;
   if(el.dataset.hour)el.closest('.hoursPlot').firstElementChild.textContent=el.dataset.hour;
   else selectDot(el);
 }
 for(const type of ['pointerover','focusin','click'])document.addEventListener(type,point);
 document.addEventListener('keydown',e=>{
    const dot=e.target.closest?.('.workDot');
    if(!dot||!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const dots=Array.from(dot.parentNode.querySelectorAll('.workDot'));
    dots[(dots.indexOf(dot)+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)+dots.length)%dots.length].focus({preventScroll:true});
 });
 return {spark,series,bar,profile,colors,works};
})();

// Animate only the elements coming into view. Offscreen data stays readable without motion support.
function mountChartMotion(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||!window.IntersectionObserver)return;
 const observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
    const n=e.target;observer.unobserve(n);
    n.classList.add('revealData');
  }
 },{rootMargin:'30px'});
 document.querySelectorAll('.metrics,.qStats,.benchChart,.profileGrid>section,.meter,.workDigest,.workMap,.qSingle').forEach(node=>observer.observe(node));
 cleanCharts.push(()=>observer.disconnect());
}

// Only compare matching accounts, formats and counter types.
function cohortBars(p){
 const valid=t=>t&&t.type&&!t.referenceOnly&&!t.displayCount&&!t.publicationOnly;
 if(!valid(p))return '';
 const wx=p.platform==='wx';
 const peers=D.posts.filter(t=>valid(t)&&t.platform===p.platform&&t.account===p.account&&t.type===p.type);
 if(peers.length<3)return '';
 const fields=wx?{views:'阅读',shareRate:'分享率'}:{views:'观看',saveRate:'收藏率'};
 const bars=Object.entries(fields).map(([key,name])=>{
  const values=peers.map(t=>t[key]).filter(Number.isFinite).sort((a,b)=>a-b);
  const n=values.length,v=p[key];
  if(!Number.isFinite(v)||n<3)return '';
  const m=(values[(n-1)>>1]+values[n>>1])/2,scale=Math.max(v,m);
  if(!scale)return '';
  return '<div class="cohortRow"><div>'+name+'<small> · '+n+' 篇</small></div><div class="cohortPair">'+[v,m].map(x=>'<div><i style="transform:scaleX('+x/scale+')"></i><b>'+fmtQuality(key,x)+'</b></div>').join('')+'</div></div>'
 }).join('');
 return bars?'<div class="cohort '+(wx?'wx':'xhs')+'"><div class="mapKey"><b>本账号 · '+esc(p.type)+'</b><span>本篇</span><span>同类累计中位数</span></div>'+bars+'</div>':'';
}
