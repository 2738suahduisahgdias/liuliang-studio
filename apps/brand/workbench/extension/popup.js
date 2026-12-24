'use strict';
let busy=false;
async function request(m){const r=await chrome.runtime.sendMessage(m);if(r?.error)throw Error(r.error);for(const w of r.workspaces||[]){const node=document.getElementById('status-'+w.id);node.textContent=(w.paired?(w.connected?'已配对 · 已连接':'已配对 · 未连接'):'尚未配对')+(w.connected?(w.enabled?' · 自动执行开启':' · 自动执行暂停'):'')+(w.active?'\n正在执行：'+w.active.kind:'')+(w.error?'\n'+w.error:'');}return r;}
async function act(m,button){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);const result=document.getElementById('result');result.className='status';result.textContent='正在检查…';try{await request(m);if(m.kind==='pair'){document.getElementById('code-'+m.workspace).value='';result.textContent='已保存此工作台的配对，另一工作台配对不变。';}else result.textContent='连接状态已更新。';}catch(e){result.className='status error';result.textContent=e.message;}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
for(const b of document.querySelectorAll('[data-pair]'))b.onclick=()=>act({kind:'pair',workspace:b.dataset.pair,code:document.getElementById('code-'+b.dataset.pair).value},b);
document.getElementById('run').onclick=()=>act({kind:'run'});
act({kind:'status'});
