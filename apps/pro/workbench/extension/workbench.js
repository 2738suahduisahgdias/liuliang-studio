window.addEventListener('message',e=>{if(e.source===window&&['http://127.0.0.1:8793','http://127.0.0.1:8794'].includes(e.origin)&&e.data?.type==='xhs-search-wake')chrome.runtime.sendMessage({kind:'wake'}).catch(()=>{});});

window.addEventListener('message',async event=>{
 const msg=event.data;
 if(event.source!==window||event.origin!==location.origin||msg?.type!=='xhs-focus-prepared')return;
 let result;
 try{result=await chrome.runtime.sendMessage({kind:'focus-prepared',jobId:msg.jobId});}
 catch{result={error:'请重新加载执行器并刷新工作台'};}
 window.postMessage({type:'xhs-prepared-focus-result',jobId:msg.jobId,...result},location.origin);
});
