// Public news only. Use a disposable context, never a logged-in browser profile.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const items=JSON.parse(fs.readFileSync(0,'utf8'));
const allowed=['baidu.com','bdstatic.com','baijiahao.baidu.com','thepaper.cn','news.cn','people.com.cn','chinanews.com.cn','news.qq.com','finance.sina.com.cn','sohu.com','163.com','36kr.com','cctv.com','toutiao.com','toutiaoimg.com','byted-static.com','byteimg.com','bytedance.com','toutiaostatic.com','toutiaoapi.com','snssdk.com','pstatp.com','bytegoofy.com','bytedance.net','bytedapm.com','volccdn.com','ibytedapm.com'];
(async()=>{
 const br=await chromium.launch({headless:true,executablePath:process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-x64/chrome-headless-shell'});
 try{
 const ctx=await br.newContext({acceptDownloads:false,serviceWorkers:'block',locale:'zh-CN',timezoneId:'Asia/Shanghai'});
 await ctx.route('**/*',r=>{
 const req=r.request(),u=new URL(req.url());
 if(u.protocol!=='https:'||!allowed.some(x=>u.hostname===x||u.hostname.endsWith('.'+x))||['media','font','image'].includes(req.resourceType()))return r.abort();
 return r.continue()
 });
 const blocked=async p=>/验证码|安全验证|访问受限|访问验证/.test(await p.title());
 const worker=async()=>{
 const p=await ctx.newPage();p.setDefaultTimeout(8000);
 while(items.length){
  const n=items.shift(),bd=/^https:\/\/www\.baidu\.com\/s\?wd=/.test(n.url);
  if(!bd&&!/^https:\/\/www\.toutiao\.com\/trending\/\d+\/$/.test(n.url))continue;
  try{
   await p.goto(n.url,{waitUntil:'domcontentloaded'});
   if(await blocked(p))continue;
   const selector=bd?'#content_left h3 a':'a[href*="/article/"]';
   await p.locator(selector).first().waitFor({state:'attached'});
   const links=await p.locator(selector).evaluateAll((els,bd)=>{
    const routes=els.map(a=>{
     if(bd){
      const link=a.closest('[mu]')?.getAttribute('mu')||a.href;
      return link.replace(/^http:\/\/www\.baidu\.com\/link/,'https://www.baidu.com/link');
     }
     return a.href.split('?')[0];
    });
    return [...new Set(routes)];
   },bd);
   for(const link of links.slice(0,bd?4:3)){
    if(!bd&&!/^https:\/\/www\.toutiao\.com\/article\/\d+\/?$/.test(link))continue;
    if(!link.startsWith('https://'))continue;
    try{
     const resp=await p.goto(link,{waitUntil:'domcontentloaded'});
     if(await blocked(p))break;
     if(!resp?.ok())continue;
     const selector='article, #article_content, .article-content, .articleContent, #article, .article-body, .index-article, #articleContent, .article-body-content, .article-soure, .content-article, #artibody';
     await p.locator(selector).first().waitFor({state:'attached',timeout:4000});
     const article=await p.evaluate(sel=>{
      const roots=[...document.querySelectorAll(sel)].filter(el=>el.querySelectorAll('p').length>=2);
      const el=roots.sort((a,b)=>b.innerText.length-a.innerText.length)[0];
      if(!el)return null;
      const body=[...el.querySelectorAll('p')].map(x=>x.innerText.trim()).filter(Boolean).join('\n');
      return {title:document.querySelector('h1')?.innerText||document.title,body};
     },selector);
     const url=p.url();
     if(article?.body.length>200 && url.startsWith('https://')&&!url.startsWith('https://www.baidu.com/'))console.log(JSON.stringify({...article,uid:n.id,url}));
    }catch{}
   }
  }catch{}
 }
 };
 await Promise.all([worker(),worker(),worker()]);
 }finally{await br.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
