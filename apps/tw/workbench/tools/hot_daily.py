"""Daily 09:00 Asia/Shanghai. Run with python3 -B -m tools.hot_daily."""
import studio_lock as fcntl
import json,time,threading
from concurrent.futures import ThreadPoolExecutor
import ops
from tools import editorial,news_analysis as news,public_news,store_search,audience

def collect(force=False,search_result=None,progress=lambda _:None):
    day=ops.today()
    path=ops.R/'hot_daily.json'
    dest=ops.BASE/'运营数据归档'/'热点新闻'/'每日选题'/day
    previous=ops.read(path,{})
    same=previous.get('date')==day
    if same and previous.get('complete') and previous.get('search') and not force:return previous
    hidden=ops.deleted_topics()
    meta,found=search_result if search_result is not None else store_search.fetch(day,hidden)
    progress(f"头条读到 {meta['read']} 篇原文，正在核对热榜和正文")
    # A manual update extends today's selection and keeps the morning edition intact.
    feeds=public_news.fetch_feeds(False if same else True)['feeds']
    rows={k:n for k,(n,a) in found.items()}
    if same:
        for n in previous.get('items',[]):
            if n['id'] not in hidden:rows.setdefault(n['id'],n)
    if same and not force:
        for n in previous.get('leads',[]):
            if n['id'] not in hidden and not n.get('origin'):rows.setdefault(n['id'],{k:v for k,v in n.items() if k!='issue'})
    for name in (public_news.FEEDS if not same or force else []):
        feed=feeds.get(name,{})
        if feed.get('at','')[:10]!=day:continue
        for n in feed.get('items',[]):
            if n['id'] not in hidden:rows.setdefault(n['id'],n)
    if not rows:raise RuntimeError('头条搜索和榜单均无可用材料，已保留上一期')
    if found:
        news.process([n for n,a in found.values()],seed='\n'.join(json.dumps(a,ensure_ascii=False) for n,a in found.values()))
    db=ops.read(news.cache,{})
    missing=[n for k,n in rows.items() if n.get('origin')!='search' and (not same or force or k not in db) and (not db.get(k,{}).get('analysis') or time.time()-db[k].get('tried',0)>86400)]
    for i in range(0,len(missing),6):news.process(missing[i:i+6])
    db=ops.read(news.cache,{})
    ready={};leads=[];errors=list(meta["errors"])
    for uid,n in rows.items():
        a=db.get(uid,{}).get('analysis',{})
        if a.get('body') and news.match(n,dict(body=a['body'],title=a['sourceTitle'])):
            ready[uid]=a
        else:leads.append(dict(n,issue='未取得匹配原文'))
    progress(f'已核对 {len(ready)} 篇原文，正在分析选题')
    refs=editorial.examples()
    results={k:v for k,v in ready.items() if v.get('generatedAt','')[:10]==day}
    keys=[k for k in ready if k not in results]
    def analyze(ids):
        return editorial.analyze({k:ready[k] for k in ids},refs)
    with ThreadPoolExecutor(2) as pool:
        futures=[pool.submit(analyze,keys[i:i+4]) for i in range(0,len(keys),4)]
        for future in futures:
            try:results.update(future.result())
            except Exception as e:errors.append(str(e)[:140] if type(e) is ValueError else '模型分析未完成')
    results={k:audience.article(a) for k,a in results.items()}
    for k in ready:
        if k not in results:leads.append(dict(rows[k],issue='已取得正文，分析或原文证据核对未通过'))
    items=[]
    for k,n in rows.items():
        if k not in results:continue
        a=results[k]
        folder=dest/n['provider']/k
        ops.save(folder/'选题分析.json',dict(news=n,analysis=a))
        (folder/'原文.txt').write_text(a['sourceTitle']+'\n'+a['sourceUrl']+'\n'+a['body'])
        items.append(n)
    items.sort(key=lambda n:(results[n['id']]['infoOnly'],n.get('origin')!='search'))
    meta['analyzed']=sum(k in results for k in found)
    meta['actionable']=sum(k in results and not results[k]['infoOnly'] for k in found)
    report=dict(search=meta,date=day,at=ops.now(),profile=editorial.profile,model=editorial.MODEL,
                sources={k:{'total':v.get('total',0),'offline':bool(v.get('offline'))} for k,v in feeds.items()},
                items=items,leads=leads,errors=errors,matched=len(rows),articles=len(ready),
                complete=not errors and bool(results) and len(results)==len(ready) and not any(f.get('offline') for f in feeds.values()))
    if not items:
        raise RuntimeError((errors[0] if errors else '没有通过原文核验的分析')+'，保留已有精选')
    with ops.locked():
        db=ops.read(news.cache,{})
        for k,a in results.items():
            if k in found or k in keys:db[k]={'analysis':a,'tried':time.time()}
        ops.save(news.cache,db)
        ops.save(dest/'日报.json',report)
        ops.save(path,report)
    return report

def run(force=False,progress=lambda _:None):
    from tools import opportunities
    report=collect(force,progress=progress)
    progress("精选已保存，正在更新账号诊断")
    plan=opportunities.build(report)
    if plan.get('error'):raise RuntimeError('热点原文已归档，账号诊断未更新。'+plan['error'])
    return {**report,'directions':{side:len(rows) for side,rows in plan['sides'].items()}}

worker=threading.Lock()

def clock_due(now,report,job):
    """The 09:00 edition is distinct from early manual refreshes."""
    cutoff=now[:10]+'T09:00:00'
    if now<cutoff:return False
    started=job.get('started','')
    same=started>=cutoff and started[:10]==now[:10]
    if same:
        if job.get('state')=='done':return False
        if job.get('state') in ('partial','failed'):
            return now>=now[:10]+'T09:30:00' and started<now[:10]+'T09:30:00'
    return not (report.get('complete') and report.get('date')==now[:10] and
                report.get('at','')>=cutoff and not started)

def status():
    job=ops.read(ops.R/'hot_job.json',{})
    path=ops.R/'hot_daily.lock'
    busy=False
    if path.is_file():
        with path.open('r') as f:
            try:fcntl.flock(f,fcntl.LOCK_SH|fcntl.LOCK_NB)
            except BlockingIOError:busy=True
    if busy and job.get('state')!='running':
        job={'state':'running','message':'正在更新选题'}
    elif not busy and job.get('state')=='running':
        job={**job,'state':'failed','message':'上次更新中断，已保留原有选题'}
    return dict(job,today=ops.today(),busy=busy)

def execute(source='scheduled'):
    with (ops.R/'hot_daily.lock').open('a') as f:
        try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:return {'state':'busy','message':'已有热点任务执行中'}
        path=ops.R/'hot_job.json'
        prior=ops.read(ops.R/'hot_daily.json',{})
        started=ops.now()
        if source=='scheduled' and not clock_due(started,prior,ops.read(path,{})):
            return {'state':'skip','message':'未到早间更新时段或今日任务已执行'}
        job=dict(started=started,source=source,state='running',message='正在搜索获客、成交和复购案例')
        def progress(message):
            job.update(message=message)
            ops.save(path,job)
        progress(job['message'])
        try:
            report=run(force=True,progress=progress)
            if report['date']!=started[:10] or not report['items']:raise RuntimeError('没有生成可用精选')
            job.update(edition=report['date'],analyzed=len(report['items']),articles=report['articles'],
                       directions=report['directions'],hits=report['search']['hits'],read=report['search']['read'])
            if report['complete']:
                job.update(state='done',message='精选和账号诊断已更新')
            else:
                job.update(state='partial',message='部分来源或分析未完成，已保存可用内容')
        except Exception as exc:
            detail=str(exc)[:130] if isinstance(exc,(RuntimeError,ValueError)) else type(exc).__name__
            job.update(state='failed',message='选题更新未完成 · '+detail)
        job['finished']=ops.now()
        dest=ops.BASE/'运营数据归档'/'热点新闻'/'每日选题'/started[:10]/'运行记录'
        ops.save(dest/(started[11:19].replace(':','')+'-'+source+'.json'),job)
        ops.save(path,job)
        return job

def request_refresh(scheduled=False):
    if ops.BASE!=ops.ROOT or not worker.acquire(False):return
    def job():
        try:execute('scheduled' if scheduled else 'manual')
        finally:worker.release()
    threading.Thread(target=job,daemon=True,name='shop-search').start()

if __name__=='__main__':
    import sys
    job=execute('manual' if '--refresh' in sys.argv else 'scheduled')
    print(json.dumps(job,ensure_ascii=False))
    if job['state'] in ('failed','partial'):raise SystemExit(1)

