const state=document.querySelector('[role=status]');
chrome.storage.local.get('token').then(s=>state.textContent=s.token?'已配对':'等待配对');
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault();
 try{const r=await chrome.runtime.sendMessage({pair:document.querySelector('input').value.trim()});state.textContent=r.error||'已配对';if(!r.error)document.querySelector('form').reset()}catch{state.textContent='无法连接，请检查本机服务后重试。'}
};
