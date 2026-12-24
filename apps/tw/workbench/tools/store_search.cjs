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

 const log=x=>console.log(JSON.stringify(x));
 const blocked=async p=>/验证码|安全验证|访问受限|访问验证/.test(await p.title());
 const found=new Set();
 let stop=false;
 const queues=[];
 const discover=async()=>{

  while(items.length&&!stop){
   const {term,group}=items.shift();
   const search=await ctx.newPage();
   search.setDefaultTimeout(14000);
   let rows=[];
   try{
    const url='https://so.toutiao.com/search/?keyword='+encodeURIComponent(term)+'&dvpf=pc&pd=information';
    await search.goto(url,{waitUntil:'domcontentloaded'});
    if(await blocked(search)){stop=true;throw Error()}
    const selector='a.text-underline-hover[href*="toutiao.com/search/jump"],a.text-underline-hover[href*="toutiao.com/article/"]';
    await search.locator(selector).first().waitFor({state:'attached',timeout:6500});
    rows=await search.locator(selector).evaluateAll(aa=>aa.map(a=>({
      summary:a.parentNode.parentNode.parentNode.innerText.slice(0,360),title:a.innerText.trim(),link:a.href,stamp:a.parentNode.parentNode.parentNode.innerText.trim().split('\n').pop()
    })).filter(r=>r.title.length>=7 && r.title.length<=130));
    log({type:'query',term,group,hits:rows.length});
    queues.push({term,group,rows});
   }catch{if(await blocked(search).catch(()=>false))stop=true;log({type:'query',term,group,hits:0,error:stop?'需要验证':'搜索页没有可读结果'})}
   finally{await search.close()}
  }
 };
 await Promise.all([discover(),discover()]);
 const worker=async()=>{
  const p=await ctx.newPage();
  p.setDefaultTimeout(12000);
  while(queues.length&&!stop){
   const {term,group,rows}=queues.shift();
   let attempts=0;
   const score=r=>/前|昨天|今天/.test(r.stamp)?3:r.stamp.includes('年')?0:2;
   for(const row of rows.sort((a,b)=>score(b)-score(a))){
    if(stop||attempts>=4)break;
    const title=row.title.replace(/[\s\p{P}]/gu,'');
    if(!/实体店|顾客|门店|进店|客流|核销|回头客|回店|老客|引流|团购|餐饮|美业|美容院|复购|问价|获客|店主|店长/.test(row.summary))continue;
    if(/哪位|导师推荐|销售教练|排行榜|拍卖|楼市|股票|二手房|品牌推荐/.test(title))continue;
    if(found.has(title)||!/^https:\/\/(so|sou|www)\.toutiao\.com\/(search\/jump\?|article\/)/.test(row.link))continue;
    found.add(title);attempts++;
    try{
     await p.goto(row.link,{waitUntil:'domcontentloaded',timeout:11000});
     if(await blocked(p)){stop=true;break}
     await p.waitForURL(/^https:\/\/www\.toutiao\.com\/(?:article\/|a)\d+/, {timeout:4000,waitUntil:'domcontentloaded'});
     const short=new URL(p.url()).pathname.match(/^\/a(\d+)\/?$/);
     if(short){
      await p.goto('https://www.toutiao.com/article/'+short[1]+'/',{waitUntil:'domcontentloaded'});
      if(await blocked(p)){stop=true;break}
     }
     await p.locator('article p').first().waitFor({state:'attached',timeout:5200});
     const a=await p.evaluate(()=>({
       title:document.querySelector('h1')?.innerText.trim()||document.title,
       url:location.origin+location.pathname,
       meta:document.querySelector('.article-meta')?.innerText?.slice(0,110)||'',
       body:[...document.querySelectorAll('article p')].map(el=>el.innerText.trim()).filter(Boolean).join('\n')
     }));
     if(a.body.length>=200)log({type:'article',term,group,...a});
     else log({type:'skip',term,reason:'正文过短'});
    }catch(e){if(await blocked(p).catch(()=>false))stop=true;log({type:'skip',term,reason:e.name})}
   }
  }
 };
 await Promise.all([worker(),worker()]);
 if(stop)log({type:'stop',error:'头条搜索需要验证，已停止'});
 }finally{await br.close()}
})().catch(e=>{console.error(e.name);process.exitCode=1})
