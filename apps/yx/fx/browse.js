(()=>{
const grid=document.querySelector('main'),nav=document.querySelector('nav'),search=document.querySelector('input'),more=document.querySelector('#more');
let category='动效设计',list=[],pos=0;
function add(parent,tag,text=''){let el=document.createElement(tag);el.textContent=text;parent.append(el);return el}
function link(parent,url,text,local=false){
 if(!url||(!local&&!url.startsWith('https://')))return;
 const a=add(parent,'a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';
 if(local&&!url.endsWith('.html'))a.download='';
}
function show(){
 for(const r of list.slice(pos,pos+18)){
 const card=add(grid,'article');add(card,'small',r.group||r.category);add(card,'h2',r.name);
 if(r.animation){
  let c=add(card,'canvas');c.width=960;c.height=540;
  const draw=t=>FX.draw(c.getContext('2d'),r.animation.id,t,r.animation.label||'');draw(.5);
  const b=add(card,'button','播放动效');b.onclick=()=>{let start=performance.now();b.disabled=true;function frame(now){if(!c.isConnected)return;let t=Math.min(1,(now-start)*30/(1000*r.animation.frames));draw(t);if(t<1)requestAnimationFrame(frame);else b.disabled=false}requestAnimationFrame(frame)};
 }else if(r.file&&!r.file.endsWith('.html')){
 const type=r.file.endsWith('.wav')?'audio':r.file.endsWith('.mp4')?'video':'img';
 const el=add(card,type);if(type==='img')el.alt=r.name;else {el.controls=true;el.preload='metadata';el.playsInline=true}el.src=r.file;
 }
 if(r.note)add(card,'p',r.note);
 let bar=add(card,'footer');link(bar,r.file,r.file.endsWith('.html')?'打开工程':'保存文件',true);
 link(bar,r.link,r.label||'原站下载');link(bar,r.source,'查看来源');
 if(!bar.childElementCount&&!r.animation)add(bar,'span','暂无公开原件');
 }
 pos+=18;more.hidden=pos>=list.length
}
function render(){
 grid.querySelectorAll('video,audio').forEach(el=>el.pause());grid.replaceChildren();pos=0;
 const q=search.value.trim().toLowerCase();
 list=library.filter(r=>(q||r.category===category)&&[r.name,r.group,r.id,r.category].join(' ').toLowerCase().includes(q));
 list.sort((a,b)=>Number(!!(b.file||b.animation))-Number(!!(a.file||a.animation)));
 for(const b of nav.children)b.setAttribute('aria-pressed',String(!q&&b.textContent===category));
 document.querySelector('#info').textContent=(q?'跨分类搜索':category)+' · '+list.length+' 条';show()
}
for(const k of ['视觉风格','动效设计','音效','工程模板','运镜光影','视频特效','导演方法']){
 add(nav,'button',k).onclick=()=>{search.value='';category=k;render()}
}
search.oninput=render;more.onclick=show;render()
})();
