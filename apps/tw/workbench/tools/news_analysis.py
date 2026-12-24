import re,html,json,subprocess,threading,time
import ops
from tools import audience
from concurrent.futures import ThreadPoolExecutor
cache=ops.R/'news_analysis.json'
lock=threading.Lock()
def paper(n):
    url=n['url']
    if not re.fullmatch(r'https://www\.thepaper\.cn/newsDetail_forward_\d+',url):return
    try:
        raw=subprocess.check_output(['curl','-q','-fsS','--compressed','--max-time','9','--max-filesize','6000000',url],timeout=12).decode()
        a=json.loads(raw.split('id="__NEXT_DATA__" type="application/json">')[1].split('</script>')[0])['props']['pageProps']['detailData']['contentDetail']
        return dict(uid=n['id'],title=a['name'],url=url,body=html.unescape(re.sub('<[^>]*>','',a['content'].replace('</p>','\n'))))
    except (ValueError,KeyError,IndexError,TypeError,subprocess.SubprocessError,OSError):return
def match(n,a):
    title=n['title']
    body=a['body']
    if len(body)<200:return False
    if any(x in title and x not in body for x in ['流浪地球','宠物','王者荣耀','理发','奥迪','波司登','内存','捐']):return False
    words=set(re.findall(r'(?=([一-鿿]{2}))',title))
    return title==a['title'] or sum(w in body for w in words)>=max(2,len(words)*.32)
def brief(n,a,posts):
    body=a['body']
    lines=[x.strip() for x in re.split('[。！？\n]',body) if 21<len(x.strip())<112 and not re.search('关注我|欢迎评论|点击|免责声明',x)]
    terms=set(re.findall(r'(?=([一-鿿]{2}))',n['title']))
    score=lambda x:sum(t in x for t in terms)+bool(re.search(r'\d',x))+bool(re.search('但是|不过|因此|原因|成本|通过',x))
    best=sorted(sorted(dict.fromkeys(lines),key=score,reverse=True)[:2],key=body.index)
    summary='。'.join(best)+'。' if best else body[:140]+'…'
    return audience.article(dict(summary=summary,sourceTitle=a['title'],sourceUrl=a['url'],body=body))
def process(items,seed=None):
    try:
        articles=[]
        if seed is None:
            tt=[dict(id=n['id'],url=n['url']) for n in items if n['provider'] in ('今日头条','百度热搜')]
            with ThreadPoolExecutor(3) as pool:articles.extend(filter(None,pool.map(paper,[n for n in items if n['provider']=='澎湃推荐'])))
            seed=''
            if tt:
                try:seed=subprocess.run([__import__('shutil').which('node') or '/usr/local/bin/node',str(ops.ROOT/'tools/news_pages.cjs')],input=json.dumps(tt),text=True,capture_output=True,timeout=150).stdout
                except (OSError,subprocess.TimeoutExpired):pass
        articles.extend(json.loads(line) for line in seed.splitlines() if line.strip())
        db={}
        posts=ops.annotated(ops.history())['posts']
        for n in items:
            uid=n['id']
            if not re.fullmatch('news-[0-9a-f]{16}',uid):continue
            matches=[a for a in articles if a['uid']==uid and match(n,a)]
            db[uid]=dict(tried=time.time())
            if not matches:continue
            a=max(matches,key=lambda a:len(a['body']))
            analysis=brief(n,a,posts)
            db[uid]['analysis']=analysis
            folder=ops.BASE/'运营数据归档'/'热点新闻'/n['provider']/n['captured'][:10]/uid
            ops.save(folder/'选题分析.json',dict(news=n,analysis=analysis))
            (folder/'原文.txt').write_text(a['title']+'\n'+a['url']+'\n'+a['body'])
        with ops.locked():
            live=ops.read(cache,{})
            for uid,item in db.items():
                old=live.get(uid,{}).get('analysis',{})
                if old and ('analysis' not in item or old.get('model') and old['body']==item['analysis']['body']):continue
                live[uid]=item
            ops.save(cache,live)
    finally:
        if threading.current_thread().name=='news-worker':lock.release()
def enrich(data):
    db=ops.read(cache,{})
    missing=[]
    posts=ops.annotated(ops.history())["posts"]
    for f in data.get('feeds',{}).values():
        for n in f['items']:
            entry=db.get(n['id'],{})
            if 'analysis' in entry:
                a=entry['analysis']
                n['analysis']=audience.article(a) if a.get('model') else brief(n,dict(title=a['sourceTitle'],url=a['sourceUrl'],body=a['body']),posts)
            elif time.time()-entry.get('tried',0)>1800:missing.append(n)
    if missing and ops.BASE==ops.ROOT and lock.acquire(False):
        threading.Thread(target=process,args=(missing,),name='news-worker',daemon=True).start()
    data['morning']=ops.read(ops.R/'hot_daily.json',{})
    for n in data['morning'].get('items',[]):
        a=db.get(n['id'],{}).get('analysis')
        if a:n['analysis']=audience.article(a)
    data['processing']=lock.locked()
    return data
