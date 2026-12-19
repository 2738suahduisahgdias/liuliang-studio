chrome.action.onClicked.addListener(tab=>{
 if(!/^https?:\/\//.test(tab.url||''))return
 const link=new URL(tab.url)
 if(link.username||link.password)return
 const data=new URLSearchParams({url:link.href,title:tab.title||''})
 chrome.tabs.create({url:'http://127.0.0.1:17864/#capture?'+data})
})
