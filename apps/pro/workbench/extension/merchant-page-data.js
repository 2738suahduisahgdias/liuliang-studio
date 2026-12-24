'use strict';
// Parse only text currently rendered in the paired browser tab. Missing fields
// remain missing; page counts never stand in for collected notes or reviews.
const RadarMerchant={
 parse(platform,text,url){
  const lines=String(text||'').split(/\n+/).map(s=>s.trim()).filter(Boolean);
  const stop=lines.findIndex(s=>/小伙伴们还喜欢|附近推荐/.test(s));
  const visible=stop<0?lines:lines.slice(0,stop);
  const first=visible.slice(0,28);
  const address=first.find(s=>!/^距(?:地铁|公交)/.test(s)&&(
   /(?:省|市|区|县|街道|路|街|大道).{0,100}\d+号/.test(s)||
   /(?:路|街|巷|大道).{0,100}(?:交叉口|路口).{0,20}\d+米/.test(s)
  ))||'';
  const fields={};
  const count=(pattern)=>first.map(s=>s.match(pattern)).find(Boolean)?.[1]||'';
  if(platform==='小红书'){
   fields.note_count=count(/(?:笔记|相关笔记)[·:：\s]*(\d+)/);
   fields.rating=first.find(s=>/^(?:\d(?:\.\d)?分|暂无评分)$/.test(s))||'';
  }else{
   fields.review_count=count(/(?:评价|点评|评论)[·:：\s]*(\d+)/)||count(/^(\d+)条(?:评价|点评)?$/)||count(/(?:评价|点评|评论)\((\d+)\)/);
   fields.rating=count(/(?:评分|星级)[·:：\s]*(\d(?:\.\d)?)/);
   fields.price_per_person=count(/人均[¥￥]?\s*(\d+(?:\.\d+)?\s*元?)/);
  }
  fields.shop_status=first.find(s=>/^(?:营业中|休息中|暂停营业|已关门|歇业)/.test(s))||'';
  fields.hours=first.find(s=>/周[一二三四五六日天].*\d{1,2}:\d{2}/.test(s))||'';
  const promotions=[];
  if(platform==='大众点评'){
   const idx=visible.findIndex(s=>s==='团购'||s==='团购优惠');
   if(idx>=0)for(const line of visible.slice(idx+1,idx+12)){
    if(/^(?:评价|商家|推荐|全部团购|查看更多)/.test(line))break;
    if(/(?:元|¥|￥|折|套餐|代金券)/.test(line)&&line.length<=160)promotions.push(line);
   }
  }
  const name=visible.find(s=>s.length>=3&&s.length<=90&&!/^(?:打开App|小红书|大众点评|商户|搜索|首页|登录|笔记)/.test(s))||'';
  fields.category=first.slice(0,10).find(s=>s!==name&&s!==address&&s.length<=60&&/(?:诊所|医馆|中医治疗|养生|咖啡|美容|理疗)/.test(s)&&!/(?:元|¥|￥|评价|笔记)/.test(s))||'';
  return {platform,final_url:url,name,address,fields,promotions:promotions.slice(0,10),reviews:[],note_links:[]};
 }
};
if(typeof module!=='undefined')module.exports=RadarMerchant;
