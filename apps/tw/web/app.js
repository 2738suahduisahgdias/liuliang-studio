'use strict';
const el=id=>document.getElementById(id);
let key='', version='', selected='', dirty=false;
async function api(path,body){
  const res=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Local-Key':key},body:JSON.stringify(body)}:{});
  const data=await res.json();
  if(!res.ok)throw Error(data.error);
  return data;
}
function notice(message){el('message').textContent=message}
function updateCards(group){
  const pic=group.id==='picCards';
  Array.from(group.children).forEach((div,i)=>{
    div.querySelector('strong').textContent=pic?'贴图 '+(i+1):i?'图卡 '+(i+1):'首图';
    div.querySelector('button').disabled=group.children.length<=(pic?1:2);
    div.querySelector('input').maxLength=pic||i?30:36;
    div.querySelector('textarea').maxLength=pic?195:i?150:45;
  });
}
function add(group,c={}){
  if(group.children.length>=(group.id==='picCards'?20:9))return notice('图卡数量已达上限');
  const div=document.createElement('div');div.className='card';
  div.innerHTML='<div class="card-head"><strong></strong><button type="button">删除本页</button></div><label>图卡标题<input required></label><label>图卡文字<textarea required rows="3"></textarea></label>';
  div.querySelector('input').value=c.title||'';
  div.querySelector('textarea').value=c.text||'';
  div.querySelector('button').onclick=()=>{div.remove();updateCards(group);changed()};
  group.append(div);updateCards(group);
}
function toggle(){
  el('extra').hidden=!el('picture').checked;
  for(const e of el('extra').querySelectorAll('textarea,input')){e.required=el('picture').checked;e.disabled=!e.required}
}
function changed(){dirty=true;notice('修改尚未保存')}
function cards(id){return Array.from(el(id).children,e=>({title:e.querySelector('input').value,text:e.querySelector('textarea').value}))}
function draft(){
  const pack={date:el('date').value,topic:el('topic').value,wx:{title:el('wxTitle').value,cover:el('cover').value,body:el('wxBody').value},xhs:{title:el('redTitle').value,body:el('redBody').value,cards:cards('cards')}};
  if(el('picture').checked)pack.wxpic={title:el('picTitle').value,body:el('picBody').value,cards:cards('picCards')};
  return pack;
}
function preview(p){
  el('links').replaceChildren();el('preview').replaceChildren();
  el('hint').textContent=p?'最近保存的版本，可点开图片查看原图。':'保存后可在这里查看图片和下载文件。';
  if(!p)return;
  const path=p.date+'/'+version;
  for(const [name,suffix] of [['全部下载',''],['小红书','/xhs'],['公众号','/news'],['公众号贴图','/newspic']]){
    if(suffix==='/newspic'&&!p.wxpic)continue;
    const a=document.createElement('a');a.href='/bundle/'+path+suffix+'.zip';a.textContent=name;el('links').append(a);
  }
  const images=['wx',...p.xhs.cards.map((_,i)=>'0'+(i+1)),...(p.wxpic?.cards||[]).map((_,i)=>'wxpic-'+(i+1))];
  for(const id of images){
    const a=document.createElement('a');a.href='/images/'+path+'/'+id+'.png';a.target='_blank';a.rel='noopener';
    const img=new Image();img.src=a.href;img.alt=id==='wx'?'公众号封面':id.startsWith('wxpic')?'公众号贴图 '+id.slice(6):'小红书图卡 '+id;
    a.append(img);el('preview').append(a);
  }
}
async function openDraft(date){
  const data=date?await api('/api/draft/'+date):null;
  const p=data?.pack;
  selected=date;version=data?.version||'';
  el('saved').value=date;el('date').value=date||el('date').defaultValue;
  el('topic').value=p?.topic||'';
  for(const [prefix,part] of [['wx',p?.wx],['red',p?.xhs],['pic',p?.wxpic]]){
    el(prefix+'Title').value=part?.title||'';el(prefix+'Body').value=part?.body||'';
  }
  el('cover').value=p?.wx.cover||'';el('picture').checked=!!p?.wxpic;
  el('cards').replaceChildren();el('picCards').replaceChildren();
  for(const card of p?.xhs.cards||[{},{}])add(el('cards'),card);
  for(const card of p?.wxpic?.cards||[{}])add(el('picCards'),card);
  toggle();preview(p);dirty=false;notice('');
}
async function initialize(){
  const data=await api('/api/index');key=data.key;
  for(const date of data.dates)el('saved').add(new Option(date,date));
  el('date').defaultValue=data.today;
  await openDraft(data.dates.includes(data.today)?data.today:'');
}
el('saved').onchange=async()=>{
  if(dirty&&!confirm('放弃尚未保存的改动？')){el('saved').value=selected;return}
  try{await openDraft(el('saved').value)}catch(e){notice(e.message)}
};
el('add').onclick=()=>{changed();add(el('cards'))};
el('addPic').onclick=()=>{changed();add(el('picCards'))};
el('picture').onchange=toggle;el('edit').oninput=changed;
el('edit').onsubmit=async event=>{
  event.preventDefault();const pack=draft();
  el('edit').inert=true;el('saved').disabled=true;notice('本机排版中…');
  try{
    const data=await api('/api/make',{pack,version:selected===pack.date?version:null});
    version=data.version;selected=pack.date;
    if(![...el('saved').options].some(o=>o.value===selected))el('saved').add(new Option(selected,selected));
    el('saved').value=selected;preview(pack);dirty=false;notice('已保存，可下载图片和文案。');
    if(matchMedia('(max-width:760px)').matches)el('preview').parentNode.scrollIntoView();
  }catch(e){notice(e.message)}finally{el('edit').inert=false;el('saved').disabled=false}
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
initialize().catch(e=>notice(e.message));
