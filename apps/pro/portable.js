'use strict'
const port=18793,demo=Number(location.port)===port
const $=s=>document.querySelector(s),panel=$('article'),msg=s=>$('#status').textContent=s
$('#switch').href='http://127.0.0.1:'+(demo?port+10000:port)+'/'
$('#switch').textContent=demo?'进入个人空间 →':'返回演示空间 →'
const store='studio-pro-v1'
let state=JSON.parse(localStorage.getItem(store)||'{}'),rows=[],selected
function save(){localStorage.setItem(store,JSON.stringify(state))}
function el(tag,text,click){const e=document.createElement(tag);e.textContent=text;if(click)e.onclick=click;return e}
function list(){
 const q=$('#query').value.trim().toLowerCase(),found=rows.filter(x=>label(x).toLowerCase().includes(q))
 $('aside').replaceChildren(...found.map(x=>{const b=el('button',label(x),()=>{selected=x;list();show(x)});if(x===selected)b.className='active';return b}))
 if(!found.length)$('aside').append('没有匹配项')
}
function refresh(){selected=rows[0];list();panel.replaceChildren();if(selected)show(selected)}
$('#query').oninput=list
$('#reset').hidden=!demo
$('#reset').onclick=()=>{if(demo){localStorage.removeItem(store);location.reload()}}
function download(data,title){
 const a=el('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=title+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
$('#scope').textContent=(demo?'脱敏空间 · 仅显示真实分类与已有草稿。':'个人空间 · 导入 JSON 数组，每条含 name、category，可选 stage、draft、follow。仅保存在当前浏览器。')+' 公开版支持跟进记录，商业版地图、采集与外发需另行授权。'
const label=x=>[x.name,x.category,x.stage,x.follow].join(' ')
$('#export').textContent='导出跟进记录'
$('#export').onclick=()=>download({space:demo?'sample':'personal',rows},'跟进记录')
function show(x){
 panel.replaceChildren(el('h3',x.name+' · '+x.category),el('p',x.date||''))
 const stage=el('input',''),draft=el('textarea',''),follow=el('input','')
 stage.value=x.stage;draft.value=x.draft;follow.value=x.follow
 panel.append(el('p','需求阶段'),stage,el('p','回复草稿 · 不会发送'),draft,el('p','下次跟进时间与安排'),follow,el('button','保存跟进',()=>{
  Object.assign(x,{stage:stage.value,draft:draft.value,follow:follow.value});state.rows=rows;save();list();msg('已保存到当前空间。')
 }))
}
async function init(){
 if(demo){
  const [records,drafts]=await (await fetch('/sample')).json()
  rows=state.rows||records.map(([uid,category,stage,kind,status,date,sent,topic])=>({name:'匿名 '+uid,category,stage,date,draft:drafts[topic]||'',follow:''}))
 }else{
  rows=state.rows||[];$('#add').hidden=false;$('#files').accept='.json'
  $('#files').onchange=async e=>{try{
   const data=JSON.parse(await e.target.files[0].text())
   if(data.space==='sample')throw Error()
   const more=(data.rows||data).map(x=>{if(!x.name||!x.category)throw Error();return {name:String(x.name),category:String(x.category),stage:x.stage||'',draft:x.draft||'',follow:x.follow||''}})
   rows=[...more,...rows];state.rows=rows;save();refresh()
  }catch{msg('请导入个人空间的跟进记录，检查文件格式和可用空间。')}}
 }
 refresh()
}
init()
