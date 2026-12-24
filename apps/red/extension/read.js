(() => {
 const text=e=>e?.innerText?.trim()||'';
 if(/安全验证|验证码验证/.test(document.title)||document.querySelector('.login-container,.login-modal,.captcha-container'))return {blocked:true,rows:[]};
 if(/^\/search_result(?:_ai)?\/?$/.test(location.pathname))return {rows:RadarSearch.cards(false)};
 const out=[];
 for(const el of document.querySelectorAll('.comment-item[id]')){
  const id=el.id.replace(/^comment-/,'');
  const body=text(el.querySelector('.content'));
  if(id&&body&&el.getClientRects().length)out.push({id,text:body,author:text(el.querySelector('.author .name,.author a')),likes:text(el.querySelector('.like .count')),url:location.href});
 }
 return {rows:out};
})()
