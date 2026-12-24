(()=>{
'use strict';
let session;
async function post(path,data,token,review={}){
 const uploading=['upload','ko-upload'].includes(path) && data instanceof File;
 const res=await fetch('/api/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{...review,'X-LL-Session':token,'Content-Type':uploading?'application/octet-stream':'application/json'},body:uploading?data:JSON.stringify(data)});
 const result=await res.json();
 if(!res.ok||result.error)throw Object.assign(new Error(result.error||'本机服务无法处理该请求。'),{code:res.status});
 return result;
}
function connect(){
 return session||=post('session',{},'open').then(({token})=>{
 if(!token)throw Error('请重新连接本机服务。');
 sessionStorage.setItem('ll.session',token);return token;
 }).catch(e=>{session=null;throw e});
}
async function api(path,data={}){
 const review=LLVideoRead.headers(path);
 const token=await connect();
 try{return await post(path,data,token,review)}catch(e){
 if(e.code!==403)throw e;
 if(await session===token)session=null;
 return post(path,data,await connect(),review);
 }
}
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
const escape=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const labels={queued:'已排队',running:'制作中',done:'已完成',cancelled:'已停止',stopped:'已中止',failed:'失败',held:'已暂停',error:'出错'};
const archive=[
 {id:'mountain',index:1,img:'rise',title:'千里江山图',summary:'听音乐如何跟着龙走',a:'耳机环绕',b:'音乐随龙环绕',tip:'两版画面相同。戴上耳机播放，切换 A、B 听配乐的位置。',ranges:[[54.8,61.6,'随龙转向'],[4,8,'破水升空'],[22.5,24.5,'琴声落点']]},
 {id:'ferrari',index:4,img:'ferrariposter',title:'法拉利拉大粪',summary:'看口播怎样补画面',a:'导演版',b:'终剪版',tip:'人声保持连续。对照开头的拖斗、手势旁的图标和结尾的任务图解。',ranges:[[0,3.8,'开场反差'],[145.1,152.7,'手势和图标'],[262.333,266.333,'任务图解']]},
 {id:'okinawa',index:2,img:'dive',title:'冲绳那霸海食之旅',summary:'听景点介绍怎样进场',a:'完整攻略版',b:'景点介绍版',tip:'选好景点后播放 B，再切回 A，听旁白是从哪里进入的。',ranges:[[582,590,'福州园'],[630,642,'波上宫'],[0,8,'开场']]},
];
window.LL={api,base:location.origin,read,write,escape,labels,archive};
})();
