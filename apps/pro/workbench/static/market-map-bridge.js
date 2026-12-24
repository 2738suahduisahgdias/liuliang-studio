'use strict';
// Keep the large map isolated from the workbench CSS while sharing only the
// current local records. The map never writes business data on its own.
let marketMapDistrict=null,marketMapSelection='',marketMapLastCity='';
marketMap=function(){return '<iframe id="market-map-frame" title="全城商机地图" src="/market-map.html" loading="eager"></iframe>';};

function sendMarketMapData(frame){
  if(!frame?.isConnected||!frame.contentWindow||!marketData||!state)return;
  frame.contentWindow.postMessage({type:'market-map-data',payload:{market:marketData,
    notes:state.notes||[],comments:state.comments||[],city:marketCity,
    district:marketMapDistrict,selected:marketMapSelection,query:marketQuery}},location.origin);
}

const renderBeforeMarketMapBridge=render;
render=function(){
  if(tab==='market'&&marketMapLastCity&&marketCity!==marketMapLastCity){marketMapDistrict=null;marketMapSelection='';}
  renderBeforeMarketMapBridge();
  if(tab!=='market')return;
  marketMapLastCity=marketCity;
  document.querySelector('.market-map-host')?.classList.toggle('is-store-open',!!marketMapSelection);
  const frame=document.querySelector('#market-map-frame');
  if(frame)frame.addEventListener('load',()=>sendMarketMapData(frame),{once:true});
};

window.addEventListener('message',event=>{
  if(event.origin!==location.origin||tab!=='market')return;
  const frame=document.querySelector('#market-map-frame');
  if(!frame||event.source!==frame.contentWindow)return;
  const message=event.data||{};
  if(message.type==='market-map-ready'){sendMarketMapData(frame);return;}
  if(message.type==='market-map-filter'){
    marketMapDistrict=message.district||null;marketMapSelection='';return;
  }
  if(message.type==='market-map-back'){marketMapSelection='';document.querySelector('.market-map-host')?.classList.remove('is-store-open');return;}
  if(message.type==='market-map-city'){
    if(!marketData?.merchants.some(m=>marketCityLabel(m.city)===message.city))return;
    marketCity=message.city;marketMapLastCity=message.city;marketMapDistrict=null;
    marketMapSelection='';marketSelected='';marketQuery='';render();return;
  }
  if(message.type==='market-map-select'){
    if(!marketData?.merchants.some(m=>m.id===message.id))return;
    marketMapSelection=message.id;marketSelected=message.id;
    const position=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo(0,position));
  }
});

if(state)render();
