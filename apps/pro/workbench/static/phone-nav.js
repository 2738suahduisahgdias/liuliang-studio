'use strict';
(() => {
  const sheet=document.querySelector('#more-sheet'), more=document.querySelector('#phone-more');
  more.addEventListener('click',()=>{sheet.showModal();more.setAttribute('aria-expanded','true');});
  window.addEventListener('click',e=>{
    if(sheet.open && sheet.contains(e.target) && (e.target.closest('button') || e.target===sheet&&e.clientY<sheet.getBoundingClientRect().top))sheet.close();
  },true);
  sheet.addEventListener('close',()=>more.setAttribute('aria-expanded','false'));
})();
