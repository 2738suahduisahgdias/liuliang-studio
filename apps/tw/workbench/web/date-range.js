'use strict';

// The report's last available day, rather than the machine clock, anchors quick ranges.
const DateRangeUI = (() => {
  const dayMs = 86400000;
  const iso = ms => new Date(ms).toISOString().slice(0,10);
  const valid = date => /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && iso(Date.parse(date))===date;
  const shift = (date,n) => iso(Date.parse(date)+n*dayMs);
  const first = date => date.slice(0,7)+'-01';
  const next = month => first(shift(month,31));
  const previous = month => first(shift(month,-1));
  const later = (a,b) => a>b?a:b;
  const earlier = (a,b) => a<b?a:b;
  const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = path => `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const calendar = icon('M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 11h18');
  const spanText = (start,end) => (start+' – '+end).replaceAll('-','.');

  function render({id,min,max,start=min,end=max,label='选择时间范围'}){
    if(!valid(min)||!valid(max)||min>max) return '';
    if(!valid(start)||!valid(end)||start>end||start>max||end<min){start=min;end=max}
    start=later(start,min);
    end=earlier(end,max);
    return `<button type="button" class="reportRange" data-range-id="${escape(id)}"
      data-min="${min}" data-max="${max}" data-start="${start}" data-end="${end}"
      aria-haspopup="dialog" aria-expanded="false" aria-label="${escape(label)}，${start} 至 ${end}">
      ${calendar}<span>${spanText(start,end)}</span>${icon('m6 9 6 6 6-6')}</button>`;
  }

  function open(trigger){
    const {rangeId:id,min,max,start,end}=trigger.dataset;
    const owner=location.href;
    const month=first(max),monthLabel=d=>d.slice(0,4)+'年'+Number(d.slice(5,7))+'月';
    const presets=[
      ['近7天',shift(max,-6),max],['近30天',shift(max,-29),max],
      [monthLabel(month),later(min,month),max],[monthLabel(previous(month)),later(min,previous(month)),shift(month,-1)],
      ['全部时间',min,max]
    ];
    let cursor=first(end), pickingEnd=false;
    const panel=document.createElement('dialog');
    panel.className='reportRangeDialog';
    panel.setAttribute('aria-label','选择时间范围');
    panel.innerHTML=`<form novalidate>
      <div class="rrPresets">${presets.map(([name,a,b],i)=>
        `<button type="button" data-preset="${i}" ${a<min||a>b?'disabled':''}>${name.replace(/^(\d{4}年)(\d{1,2}月)$/,'<span>$1</span><span>$2</span>')}${i<2?'<small>至'+b.slice(5).replace('-','/')+'</small>':''}</button>`).join('')}</div>
      <div class="rrCalendar"><small class="rangeExtent">${id.startsWith('home-wx-')?'发表日期':'数据日期'}　${spanText(min,max)}</small>
        <div class="rrFields">${[['start','开始日期',start],['end','结束日期',end]].map(([key,name,value])=>
          `<label>${name}<input name="${key}" type="date" required min="${min}" max="${max}" value="${value}"></label>`).join('')}</div>
        <div class="rrMonth">
          <button type="button" data-step="-1" aria-label="上个月">${icon('m15 6-6 6 6 6')}</button>
          <strong aria-live="polite"></strong>
          <button type="button" data-step="1" aria-label="下个月">${icon('m9 6 6 6-6 6')}</button>
        </div>
        <div class="rrWeek">${[...'一二三四五六日'].map(w=>`<span>${w}</span>`).join('')}</div>
        <div class="rrDays"></div>
      </div>
      <div class="rrFoot">
        <span role="status"></span>
        <button class="button" type="button" data-dismiss>取消</button>
        <button class="button primary" type="submit">应用</button>
      </div></form>`;
    const form=panel.querySelector('form');
    const from=form.elements.namedItem('start'),to=form.elements.namedItem('end');
    const status=panel.querySelector('[role=status]');
    const grid=panel.querySelector('.rrDays');
    const apply=panel.querySelector('[type=submit]');

    function draw(){
      const a=from.value,b=to.value;
      const error=!a||!b ? (!a?'请选择开始日期':'请选择结束日期') :
        a>b?'结束日期不能早于开始日期':
        a<min||b>max?'日期超出报表范围':'';
      apply.disabled=!!error;
      status.classList.toggle('rrError',!!error&&!pickingEnd);
      status.textContent=error || '共 '+((Date.parse(b)-Date.parse(a))/dayMs+1)+' 天';
      panel.querySelectorAll('[data-preset]').forEach(button=>{
        const [,x,y]=presets[button.dataset.preset];
        button.setAttribute('aria-pressed',String(x===a&&y===b));
      });
      const last=shift(next(cursor),-1);
      panel.querySelector('strong').textContent=cursor.slice(0,4)+' 年 '+Number(cursor.slice(5,7))+' 月';
      panel.querySelector('[data-step="-1"]').disabled=cursor<=min;
      panel.querySelector('[data-step="1"]').disabled=last>=max;
      const offset=(new Date(cursor).getUTCDay()+6)%7;
      const cells=[];
      for(let i=0;i<Number(last.slice(-2));i++){
        const date=shift(cursor,i);
        const edge=date===a||date===b;
        const inside=date>=a&&date<=b;
        const weekday=(offset+i)%7;
        const dayClass=edge?'rrEdge':inside?'rrInside'+(weekday===0?' rrMon':weekday===6?' rrSun':''):'';
        cells.push(`<button type="button" data-date="${date}" aria-label="${date}" aria-pressed="${inside||edge}"
          class="${dayClass}" ${!i?'style="grid-column:'+(offset+1)+'"':''}
          ${date<min||date>max?'disabled':''}>${i+1}</button>`);
      }
      grid.innerHTML=cells.join('');
    }

    form.addEventListener('input',event=>{
      const date=event.target.value;
      if(date>=min&&date<=max) cursor=first(date);
      pickingEnd=!!from.value&&!to.value;
      draw();
    });
    form.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button||button.disabled||button.type==='submit')return;
      const {date,preset,step,dismiss}=button.dataset;
      if(dismiss!==undefined){panel.close();return}
      if(step)cursor=step==='1'?next(cursor):previous(cursor);
      if(preset!==undefined){
        const [,a,b]=presets[preset];
        from.value=a;to.value=b;cursor=first(b);pickingEnd=false;
      }
      if(date){
        if(!pickingEnd||date<from.value){
          from.value=date;to.value='';pickingEnd=true;
        }else{
          to.value=date;pickingEnd=false;
        }
      }
      draw();
      if(date)grid.querySelector(`[data-date="${date}"]`).focus({preventScroll:true});
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!panel.open)return;
      if(!trigger.isConnected||owner!==location.href){panel.close();return}
      if(apply.disabled||!form.checkValidity()||from.value>to.value)return;
      const detail={id,start:from.value,end:to.value};
      panel.close();
      document.dispatchEvent(new CustomEvent('report-range',{detail}));
      const replacement=Array.from(document.querySelectorAll('button.reportRange')).find(el=>el.dataset.rangeId===id);
      replacement?.focus({preventScroll:true});
    });
    panel.addEventListener('click',event=>{if(event.target===panel)panel.close()});
    panel.addEventListener('close',()=>{
      trigger.setAttribute('aria-expanded','false');
      panel.remove();
    },{once:true});
    draw();
    trigger.setAttribute('aria-expanded','true');
    document.body.appendChild(panel);
    panel.showModal();
  }

  document.addEventListener('click',event=>{
    const trigger=event.target.closest('button.reportRange[data-range-id]');
    if(trigger&&!document.querySelector('.reportRangeDialog[open]'))open(trigger);
  });
  return {render,valid};
})();
