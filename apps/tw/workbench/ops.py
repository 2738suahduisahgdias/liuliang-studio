"""本地数据与制作流程。所有可变记录都留在本项目内。"""
from pathlib import Path
from contextlib import contextmanager
from datetime import datetime,date,timezone,timedelta
from urllib.parse import urlsplit
import studio_lock as fcntl
import shutil, os, re, json, tempfile, subprocess, io, zipfile, hashlib, html, argparse
from tools.import_history import wechat,red_daily
ROOT=Path(__file__).resolve().parent
BASE=Path(os.environ.get('TW_LOCAL_DIR',ROOT)).resolve()
R=BASE/'runtime'
INBOX=BASE/'reports'
ST=BASE/'studio'
OUT=BASE/'每日图文'
for folder in [R,ST,OUT,INBOX]:folder.mkdir(exist_ok=True,parents=True)
TZ=timezone(timedelta(hours=8))
def now():return datetime.now(TZ).isoformat(timespec='seconds')
def today():return now()[:10]
def read(path,default=None):
    return json.loads(path.read_text(encoding='utf-8')) if path.is_file() else default
def save(path,obj):
    path.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile('w',encoding='utf-8',dir=path.parent,delete=False) as f:
        json.dump(obj,f,ensure_ascii=False,indent=2,allow_nan=False)
    os.replace(f.name,path)
@contextmanager
def locked():
    with (R/'lock').open('a') as f:
        fcntl.flock(f,fcntl.LOCK_EX)
        try:yield
        finally:fcntl.flock(f,fcntl.LOCK_UN)
def day(s):
    if not isinstance(s,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',s):raise ValueError('日期格式应为年-月-日')
    return date.fromisoformat(s).isoformat()
def channel(p):
    if p not in ['wx','xhs']:raise ValueError('请选择平台')
    return p
def publication_allowed(kind):
    scope=read(R/'publish_scope.json',None)
    if scope is None:
        return kind in (('wxpic','xhs') if R==Path(__file__).resolve().parent/'runtime' else ('wx','wxpic','xhs'))
    return isinstance(scope,dict) and kind in scope.get('allowed',[]) and kind in ('wxpic','xhs')
def require_publication(kind):
    if not publication_allowed(kind):raise ValueError('只允许发布公众号贴图和小红书图文。长文保留预览，历史回执只读。')
def options():
    cfg={'wxFormat':'news','mode':'auto','pick':'','referenceTitle':'','referenceText':'','wxPost':'','xhsPost':'','wxAccount':'','xhsAccount':'','schedule':'',**read(R/'settings.json',{})}
    if not publication_allowed('wx'):cfg['wxFormat']='newspic'
    return cfg
def wx_account_locked(account):
    """A typed label can be corrected. Never relabel verified data or receipts."""
    from tools import wechat_api as api
    if not account:return False
    if options().get('wxBindingTag'):return True
    if api.configured() and os.environ.get('TW_WX_ACCOUNT')==account:return True
    if any(read(path,{}).get('wx',{}).get('account')==account for path in (R/'records').glob('[!.]*.json')):return True
    for path in R.glob('wx_backfill_*.json'):
        progress=read(path,{})
        if progress.get('checked') or progress.get('running'):return True
    return any(p.get('platform')=='wx' and p.get('account')==account and p.get('msgid')
               for p in read(R/'updates.json',{}).get('posts',[]))
def wx_binding_review(account, posts):
    """Summarize only the old identity. Never move its reports or receipts."""
    entries=[p for p in posts if p.get('platform')=='wx' and p.get('account')==account]
    receipts=[read(p,{}).get('wx',{}) for p in sorted((R/'records').glob('[!.]*.json'))]
    receipts=[r for r in receipts if r and r.get('account')==account]
    scope={'account':account,'posts':sorted(pid(p) for p in entries),'receipts':receipts}
    return {'posts':len(entries),'receipts':len(receipts),
            'pending':sum(r.get('state')=='pending' for r in receipts),
            'revision':fingerprint(scope)}
def switch_wx_binding(data):
    """Separate from a label correction. Require the new local configuration and a fresh review."""
    from tools import wechat_api as api, wx_backfill
    target=data.get('target')
    if (not isinstance(target,str) or not target.strip() or target!=target.strip() or len(target)>80
            or not api.configured() or os.environ.get('TW_WX_ACCOUNT')!=target):
        raise ValueError('请输入与本机新接口配置一致的公众号名称')
    sync=wx_backfill._acquire()
    if sync is None:raise ValueError('正在核对公众号历史，结束后才能更换账号')
    try:
        with locked():
            opts=options()
            old=opts['wxAccount']
            if not old or data.get('previous')!=old or old==target:
                raise ValueError('原账号有变化或新旧名称相同，请刷新核对')
            if opts['mode']!='hold':raise ValueError('请先保存「仅出稿」，再更换接口账号')
            review=wx_binding_review(old,history()['posts'])
            if review['pending']:raise ValueError('原公众号仍有待核对的发布回执')
            if data.get('revision')!=review['revision'] or data.get('confirmed') is not True:
                raise ValueError('请刷新并核对原账号作品和发布回执')
            # A previous approval must not be reused on a different destination.
            opts.update(wxAccount=target,wxBindingTag=os.urandom(12).hex())
            save(R/'settings.json',opts)
            return {'wxAccount':target}
    finally:wx_backfill._release(sync)
def remember_pair(old,data):
    fields=('wxPost','xhsPost')
    if not any(k in data for k in fields):return
    if not all(isinstance(data.get(k),str) for k in fields):
        raise ValueError('请同时选定两端的作品，或明确解除配对')
    incoming={k:data[k].strip() for k in fields}
    current={k:old.get(k,'') for k in fields}
    posts={(p['platform'],pid(p)) for p in history()['posts']}
    def valid(pair):
        return isinstance(pair,dict) and all((p,pair.get(p+'Post')) in posts for p in ('wx','xhs'))
    if any(incoming.values()) and not valid(incoming):
        raise ValueError('请核对两个平台的作品，原有配对已保留')
    recent=[]
    for pair in [incoming,current,*old.get('reviewPairs',[])]:
        if not any(incoming.values()) and pair==current:continue
        if valid(pair) and pair not in recent:recent.append(pair)
    old['reviewPairs']=recent[:10]
def settings(data):
    with locked():
        old=options()
        data=dict(data)
        confirm=data.pop('confirmWxAccount',None)
        if confirm is not None and confirm!=old['wxAccount']:
            raise ValueError('公众号名称已更新，请刷新后重新核对')
        if 'wxBindingTag' in data:raise ValueError('请从公众号账号核对入口更换')
        if 'reviewPairs' in data:raise ValueError('请通过同题对照管理配对')
        remember_pair(old,data)
        for k,v in data.items():
            if k not in old or not isinstance(v,str) or len(v)>(25000 if k=='referenceText' else 280):raise ValueError('字段或长度不正确')
            if k=='wxFormat' and v=='news':require_publication('wx')
            if k=='wxFormat' and v not in ('news','newspic'):raise ValueError('请选择公众号长文或贴图')
            if k=='mode' and v not in ('auto','review','hold'):raise ValueError('请选择正确的方式')
            if k=='pick' and v and v not in {p['id'] for p in library()}:raise ValueError('选题不存在')
            if k=='xhsAccount' and (len(v)>80 or v!=v.strip()):raise ValueError('请核对账号名称')
            if k=='wxAccount':
                v=v.strip()
                if len(v)>80:raise ValueError('公众号名称最多 80 个字符')
                if old[k] and old[k]!=v:
                    if wx_account_locked(old[k]):raise ValueError('已有接口配置、同步或发布记录，请先核对历史账号')
                    if confirm!=old[k]:raise ValueError('请确认更正原公众号名称，已有报表仍保留原归属')
            old[k]=v.strip()
        save(R/'settings.json',old)
        return old
def all_topics():
    from tools.claw_library import topics
    return read(ROOT/'data'/'library.json')+topics(R/'claw')+list(read(R/'news_saved.json',{}).values())+list(read(R/'original_selected.json',{}).values())+list(read(R/'graphic/topics.json',{}).values())
def deleted_topics():return read(R/'topic_trash.json',{})
def library():
    deleted=deleted_topics()
    return [p for p in all_topics() if p['id'] not in deleted]
def select_claw(uid,keep):
    with locked():
        if not any(x['id']==uid for x in active_claw()):raise ValueError('微信原件不存在')
        path=R/'claw_selected.json'
        ids=set(read(path,[]))
        (ids.add if keep else ids.discard)(uid)
        save(path,sorted(ids))
def active_claw():
    from tools.claw_library import topics
    deleted=deleted_topics()
    return [p for p in topics(R/'claw') if p['id'] not in deleted]
def save_workbench(item_id,version,fields):
    """Drafts are separate from dated, rendered publication packs."""
    if not isinstance(fields,dict) or set(fields)!={'xhs','wx','wxpic'}:
        raise ValueError('请核对三个平台分稿')
    for section in fields.values():
        if not isinstance(section,dict) or set(section)!={'title','body'}:
            raise ValueError('请核对标题和正文')
        for key,limit in [('title',500),('body',50000)]:
            if not isinstance(section[key],str) or len(section[key])>limit:
                raise ValueError('草稿过长，请分段保存')
    with locked():
        if not isinstance(item_id,str) or not any(t['id']==item_id for t in library()):
            raise ValueError('选题已删除或不存在，请先从回收站恢复')
        store=read(R/'workbench.json',{})
        old=store.get(item_id,{})
        if old.get('version','')!=version:
            raise ValueError('工坊里已有更新的草稿，请重新打开核对')
        record={'updated':now(),'fields':fields,'version':fingerprint([version,fields])}
        store[item_id]=record
        save(R/'workbench.json',store)
        return record['version']
def trash_topic(item_id):
    with locked():
        item=next((p for p in all_topics() if p['id']==item_id),None)
        if not item:raise ValueError('选题不存在')
        deleted=deleted_topics()
        if item_id in deleted:return
        opts=options()
        if opts['pick']==item_id:save(R/'settings.json',{**opts,'pick':''})
        deleted[item_id]={'id':item_id,'title':item['title'],'deletedAt':now(),
                         'origin':'原稿衍生' if item.get('parent') else '热点选题' if item.get('news') else '微信 Claw' if item_id.startswith('claw-') else '原稿库'}
        save(R/'topic_trash.json',deleted)
def restore_topic(item_id):
    with locked():
        deleted=deleted_topics()
        if not isinstance(item_id,str) or item_id not in deleted:raise ValueError('回收站没有这条选题')
        if not any(p['id']==item_id for p in all_topics()):raise ValueError('选题原始记录暂不可用')
        del deleted[item_id]
        save(R/'topic_trash.json',deleted)
def linked_source(item_id):
    if not any(read(f,{}).get('sourceId')==item_id for f in ST.glob('????-??-??.json')):
        raise ValueError('没有关联稿件')
    return next((p for p in all_topics() if p['id']==item_id),None)

WX_TYPES=('长文','贴图')
def wx_type(p):
    """Only explicit source formats take part in identity and merge decisions."""
    return p.get('type') if p.get('type') in WX_TYPES else None
def classify(key,kind):
    with locked():
        tags=read(R/'wx_types.json',{})
        post=next((p for p in annotated(history())['posts'] if p['platform']=='wx' and p['key']==key),None)
        if not post or kind not in (*WX_TYPES,'reset'):raise ValueError('请核对作品及类型')
        if post['typeFixed']:raise ValueError('此类型由平台明确标注')
        if kind=='reset':tags.pop(key,None)
        else:tags[key]=kind
        save(R/'wx_types.json',tags)
def annotated(data):
    tags=read(R/'wx_types.json',{})
    formats=read(ROOT/'data'/'wx_archive_formats.json',{}).get('formats',{})
    exact={}
    for f in (R/'records').glob('[!.]*.json'):
        r=read(f,{}).get('wx',{})
        if r.get('state')=='published' and r.get('url'):
            exact[(r.get('account'),r['url'])]='贴图' if r.get('format')=='newspic' else '长文'
    for p in data['posts']:
        p['key']=pid(p)
        if p['platform']=='wx':
            # Resolve display formats after keying, so previous references remain valid.
            fixed=wx_type(p) or exact.get((p.get('account'),p.get('url')))
            manual=tags.get(p['key'])
            other=formats.get(p['key'])=='other_published_format'
            p['typeFixed']=bool(fixed)
            p['typeManual']=not fixed and manual in WX_TYPES
            p['type']=fixed or (manual if p['typeManual'] else '贴图' if other else '长文')
    return data
def history(*,extra=None,red=None):
    base=read(ROOT/'data'/'history.json')
    archive=read(R/'wx_archive.json',{})
    if archive:
        linked={p['legacyKey'] for p in archive['posts'] if p.get('legacyKey')}
        base['posts']=[p for p in base['posts'] if pid(p) not in linked]+archive['posts']
        base['wxProfile']=archive['wxProfile']
        base['wxTrend']=archive['wxTrend']
        base['notes']=[n for n in base.get('notes',[]) if not n.startswith('公众号 3 份单篇报表')]
        base['notes'].append('公众号历史来自单篇明细、发表记录和首页存档。首页阅读图标只记录显示值，未提供的指标保留为空。')
    if extra is None:extra=read(R/'updates.json',{'posts':[],'daily':[],'notes':[]})
    data=merge(base,extra)
    if red is None:red=read(R/'xhs_archive.json',{})
    if red:
        profile=red['xhsProfile']
        data['xhsProfile']=profile
        data=merge(data,red)
        hidden=set(red.get('hidden',[]))
        data['posts']=[p for p in data['posts'] if p['platform']!='xhs' or pid(p) not in hidden]
        data['notes']=[n for n in data['notes'] if not n.startswith(('小红书「刘量」2026-11-30','小红书日趋势来自 2026-10-31'))]
        data['notes'].append(f"小红书「{profile['account']}」于 {profile['asof']} 核对笔记管理。作品只列公开笔记，账号日趋势按平台全账号口径，单篇累计观看不能相加代替日趋势。")
    from tools.agent_snapshot import overlay
    from tools import wx_verify
    return overlay(wx_verify.overlay(data,R),R)
def pid(p):
    if p.get('legacyKey'):return p['legacyKey']
    sig=(p['platform'],p.get('account'),p['title'],p.get('date') or p.get('firstReadDate'))
    if p['platform']=='wx' and p.get('msgid'):sig=('wx',p.get('account'),'msgid',p['msgid'])
    if p['platform']=='wx' and wx_type(p):sig=(*sig,wx_type(p))
    return hashlib.sha256(json.dumps(sig,ensure_ascii=False).encode()).hexdigest()[:18]
def merge(base,batch):
    trend={(x.get('account'),x['date'],x['channel']):x for x in base.get('wxTrend',[])}
    for x in batch.get('wxTrend',[]):trend[(x.get('account'),x['date'],x['channel'])]=x
    base['wxTrend']=sorted(trend.values(),key=lambda x:x['date'],reverse=True)
    for k in ['posts','daily']:
        def key(p):return pid(p) if k=='posts' else (p['platform'],p.get('account'),p['date'])
        by={key(p):p for p in base[k]}
        for p in batch.get(k,[]):
            i=key(p)
            if k=='posts' and p['platform']=='wx':
                if i not in by:
                    matches=[j for j,x in by.items() if same_wx(x,p)]
                    if len(matches)==1:i=matches[0]
                if i in by:
                    by[i]=wx_merge(by[i],p,i)
                    continue
            old=by.get(i,{})
            if old.get('asof','')>p['asof']:continue
            if k=='daily' and old:
                supplied=p.get('sources',{})
                vals={n:v for n,v in p.items() if n in supplied or v is not None}
                vals['sources']={**old.get('sources',{}),**supplied}
                by[i]={**old,**vals}
            else:by[i]=p
        base[k]=sorted(by.values(),key=lambda p:p.get('date') or p.get('firstReadDate') or '',reverse=k=='posts')
    base['notes']=list(dict.fromkeys(base.get('notes',[])+batch.get('notes',[])))
    return base
def same_wx(a,b):
    if a['platform']!='wx' or a.get('account')!=b.get('account'):return False
    if a.get('msgid') and b.get('msgid'):return a['msgid']==b['msgid']
    if a.get('url') and b.get('url'):return a['url']==b['url']
    if a['title']!=b['title']:return False
    if a.get('date') and b.get('date') and a['date']!=b['date']:return False
    if not (a.get('date') and b.get('date')) and a.get('firstReadDate')!=b.get('firstReadDate'):return False
    return wx_type(a)==wx_type(b) or None in (wx_type(a),wx_type(b))
def wx_merge(a,b,key):
    # Preserve separate observations and their dates. A missing value stays missing.
    older,newer=(a,b) if a['asof']<=b['asof'] else (b,a)
    # A publication list confirms identity, not the date or values of a measurement.
    if newer.get('publicationOnly') and not older.get('publicationOnly'):
        older,newer=newer,older
    row={**newer,'legacyKey':key}
    for name in ('date','url','msgid','firstReadDate','recordedAt','referenceOnly','publishedAt'):
        if not row.get(name) and older.get(name):row[name]=older[name]
    if not wx_type(row) and wx_type(older):row['type']=older['type']
    if older.get('publicationOnly'):
        if (a.get('url') and b.get('url') and a['url']!=b['url']) or (wx_type(a) and wx_type(b) and wx_type(a)!=wx_type(b)):
            raise ValueError('发表清单与已有作品的链接或类型不一致，请核对')
        if not newer.get('publicationOnly') and older['asof']>=newer.get('publicationAsOf',''):
            row.update(publicationAsOf=older['asof'],publicationSource=older['source'])
        return row
    if older.get('publicationAsOf','')>newer.get('publicationAsOf',''):
        row.update(publicationAsOf=older['publicationAsOf'],publicationSource=older['publicationSource'])
    shots=[]
    for p in (older,newer):
        for shot in p.get('snapshots',[])+[{k:p[k] for k in ('source','asof','views','likes','shares','hearts','comments','saves','followers','displayCount') if k in p}]:
            if not any(x.get('source')==shot.get('source') and x['asof']==shot['asof'] for x in shots):shots.append(shot)
        if p.get('wxDetail'):
            row['wxDetail']=p['wxDetail'];row['detailDate']=p.get('detailDate',p['asof']);row['detailSource']=p.get('detailSource',p['source'])
    row['snapshots']=sorted(shots,key=lambda x:x['asof'])
    return row
def ingest(batch):
    with locked():
        saved=read(R/'updates.json',{'posts':[],'daily':[],'notes':[]})
        save(R/'updates.json',merge(saved,batch))
    return {'posts':len(batch.get('posts',[])),'daily':len(batch.get('daily',[]))+len({x['date'] for x in batch.get('wxTrend',[])})}
def load_reports(paths,platform,account,asof):
    from tools.tables import read_table
    from tools import report_import
    channel(platform);asof=day(asof)
    if asof>today():raise ValueError('统计日期不能晚于今天')
    account=account.strip()
    if platform=='xhs' and account!=options()['xhsAccount']:raise ValueError('请先在设置核对小红书账号')
    if not account or len(account)>80:raise ValueError('请填写报表对应的账号名称')
    if platform=='wx' and options()['wxAccount'] and account!=options()['wxAccount']:raise ValueError('报表与已绑定的公众号名称不一致')
    daily=[];posts=[];trend=[];official={}
    for path in paths:
        path=Path(path)
        if path.is_symlink() or path.stat().st_size>8000000:raise ValueError('请选择 8 MB 以内的原始报表')
        ext=path.suffix.lower()
        if platform=='xhs' and path.name in report_import.PAIR:
            if path.name in official:raise ValueError('同一批次不能有两份同名笔记报表')
            official[path.name]=path
        elif ext=='.xls' and platform=='wx':
            from tools.import_history import _xls_rows,wechat_trend
            if _xls_rows(path).get(0,{}).get(0)=='日期':
                entries=wechat_trend(path,account)
                if any(x['date']>today() for x in entries):raise ValueError('趋势表含未来日期')
                for x in entries:x['source']='本机导入 / '+path.name
                trend.extend(entries);continue
            row=wechat(path);row['account']=account;posts.append(row)
        elif ext=='.xlsx' and platform=='xhs' and re.match(r'近\d+日(互动|观看|涨粉|发布)数据',path.name):
            daily.append(path)
        elif ext in ['.csv','.xlsx']:
            posts.extend(read_table(path,platform,account,asof))
        else:raise ValueError('请选用公众号单篇 XLS、小红书趋势 XLSX 或作品明细表')
    rows,periods=report_import.trends(daily,account,asof) if daily else ([],[])
    if not rows and not posts and not trend and not official:raise ValueError('没有找到可导入的数据')
    if any((p.get('date') or '')>p['asof'] or p['asof']>today() for p in rows+posts):raise ValueError('统计日早于报表日期，或报表含未来日期')
    unique={};listings={}
    for post in posts:
        k=pid(post)
        group=listings if post.get('publicationOnly') else unique
        if k in group and {**group[k],'source':''}!={**post,'source':''}:raise ValueError('多份表格对同一作品的数据不一致')
        if str(post.get('source','')).startswith(tempfile.gettempdir()):
            post['source']='本机导入 / '+Path(post['source']).name
        group[k]=post
    for k,post in listings.items():
        unique[k]=wx_merge(unique[k],post,k) if k in unique else post
    for r in rows:r['source']='本机导入 / '+'、'.join(sorted(set(r['sources'].values())))
    return report_import.commit({'posts':list(unique.values()),'daily':rows,'wxTrend':trend},
                                platform,account,asof,official,periods)
def sync_wx(days=None):
    from tools.wx_backfill import run
    return run(days)
def scan():
    log=read(R/'imports.json',{})
    for plat in ['wx','xhs']:
        path=INBOX/plat;path.mkdir(exist_ok=True)
        for file in sorted(path.iterdir()):
            if file.name.startswith('.') or file.suffix.lower() not in ['.csv','.xls','.xlsx'] or file.is_symlink() or file.stat().st_size>8000000:continue
            key=plat+'-'+hashlib.sha256(file.read_bytes()).hexdigest()
            if key in log:continue
            stats=load_reports([file],plat,options()[plat+'Account'],datetime.fromtimestamp(file.stat().st_mtime,TZ).date().isoformat())
            log[key]={'file':file.name,'at':now(),**stats}
            save(R/'imports.json',log)
            print(file.name,stats)
def check_pack(pack):
    day(pack['date'])
    if not pack['topic'].strip():raise ValueError('选题不能为空')
    if pack.get('sourceId') and pack['sourceId'] not in {t['id'] for t in library()}:
        previous=read(ST/(day(pack['date'])+'.json'),{})
        if previous.get('sourceId')!=pack['sourceId'] or pack['sourceId'] not in deleted_topics():
            raise ValueError('选题已删除或不存在，请先从回收站恢复')
    def check(s,n,label):
        if not isinstance(s,str) or not s.strip() or len(s)>n:raise ValueError(label+'不能为空，且最多 '+str(n)+' 字')
    for plat,n,limit in [('xhs',20,1000),('wx',32,18000)]:
        check(pack[plat]['title'],n,'小红书标题' if plat=='xhs' else '公众号标题')
        check(pack[plat]['body'],limit,'正文')
    check(pack['wx']['cover'],40,'公众号封面')
    fmt=pack.get('wxFormat','news')
    if fmt not in ('news','newspic'):raise ValueError('公众号发表类型无效')
    if fmt=='newspic' and not pack.get('wxpic'):raise ValueError('本期还没有独立贴图稿')
    if 'wxpic' in pack:
        pic=pack['wxpic']
        check(pic['title'],32,'贴图标题')
        check(pic['body'],18000,'贴图说明')
        if not 1<=len(pic['cards'])<=20:raise ValueError('公众号贴图支持 1 至 20 张图')
        for c in pic['cards']:
            check(c['title'],60,'贴图页标题');check(c['text'],320,'贴图页文字')
    cards=pack['xhs']['cards']
    if not 2<=len(cards)<=9:raise ValueError('当前版式支持 2 到 9 张图')
    for c in cards:
        check(c['title'],50,'图卡标题');check(c['text'],150,'图卡文字')
def fingerprint(obj):return hashlib.sha256(json.dumps([2,obj],sort_keys=True,ensure_ascii=False).encode()).hexdigest()[:16]
def receipt(d,draft=None):
    if draft:
        from tools import astra
        return astra.receipts(draft)
    return read(R/'records'/(day(d)+'.json'),{})
def editor(d):
    data=read(ST/(day(d)+'.json'))
    if not data:raise ValueError('没有找到该日图文')
    return data
def render_pack(pack,old,work):
    """Keep the exact original artwork when selecting a format or editing only captions."""
    prev=OUT/pack['date']/fingerprint(old) if old else None
    render={}
    sections=[
        (['wx','xhs'],lambda p:(p['wx']['cover'],p['xhs']['cards']),['wx.png']+[f'{i+1:02}.png' for i in range(len(pack['xhs']['cards']))]),
    ]
    if pack.get('wxpic'):
        sections.append((['wxpic'],lambda p:p.get('wxpic',{}).get('cards'),[f'wxpic-{i+1:02}.png' for i in range(len(pack['wxpic']['cards']))]))
    for keys,content,files in sections:
        if prev and old.get('visualStyle')==pack.get('visualStyle') and content(old)==content(pack) and all((prev/x).is_file() for x in files):
            for name in files:shutil.copyfile(prev/name,work/name)
        else:render.update({k:pack[k] for k in keys})
    if not render:return
    if pack.get('visualStyle'):render['visualStyle']=pack['visualStyle']
    source=work/'render.json'
    save(source,render)
    res=subprocess.run([shutil.which('node') or '/usr/local/bin/node',str(ROOT/'tools/render.cjs'),str(source),str(work)],timeout=150,capture_output=True,text=True)
    source.unlink()
    if res.returncode:
        message=next((s for s in res.stderr.splitlines() if 'Error:' in s),res.stderr[:125])
        raise ValueError('排版未完成，请检查图中文字长度。'+message[:140])
def render_version(pack,old=None):
    d=day(pack['date'])
    if old and old['date']!=d:old=None
    ver=fingerprint(pack)
    dest=OUT/d/ver
    if not dest.exists():
        dest.parent.mkdir(exist_ok=True,parents=True)
        with tempfile.TemporaryDirectory(dir=dest.parent) as td:
            work=Path(td)
            save(work/'原稿.json',pack)
            render_pack(pack,old,work)
            if pack.get('wxpic'):
                pic=pack['wxpic']
                (work/'公众号贴图.txt').write_text(pic['title']+'\n\n'+pic['body'],encoding='utf8')
                for i in range(len(pic['cards'])):
                    if not (work/f'wxpic-{i+1:02}.png').is_file():raise ValueError('缺少贴图第 '+str(i+1)+' 张')
            for image in ['wx.png']+[f'{i+1:02}.png' for i,_ in enumerate(pack['xhs']['cards'])]:
                if not (work/image).exists():raise ValueError('缺少图片 '+image)
            for platform,name in [('wx','公众号'),('xhs','小红书')]:
                item=pack[platform];(work/(name+'.txt')).write_text(item['title']+'\n\n'+item['body'],encoding='utf8')
            p=pack['wx'];text=''.join('<p>'+html.escape(t).replace('\n','<br>')+'</p>' for t in p['body'].split('\n\n'))
            (work/'公众号.html').write_text('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html.escape(p['title'])+'</title><article style="max-width:640px;margin:32px auto;padding:0 16px;line-height:1.85;font-size:17px;color:#1d2642"><h1 style="line-height:1.4">'+html.escape(p['title'])+'</h1><img src="wx.png" width="100%">'+text+'</article>',encoding='utf8')
            os.replace(work,dest)
    return dest
def make(pack,previous=None):
    d=day(pack['date']);f=ST/(d+'.json')
    with locked():
        check_pack(pack)
        old=read(f)
        if old and old!=pack and fingerprint(old)!=previous:raise ValueError('稿件已更新，请刷新核对后再保存')
        if old!=pack and receipt(d):raise ValueError('已进入发布流程的图文不能覆盖')
        dest=render_version(pack,old)
        if old and old!=pack:save(R/'versions'/d/(fingerprint(old)+'.json'),old)
        if old!=pack:
            save(f,pack)
            if not old and pack.get('sourceId') and options()['pick']==pack['sourceId']:
                save(R/'settings.json',{**options(),'pick':''})
        return str(dest)
def bundle(d,only='all',version=None):
    """An open preview keeps its own immutable artwork and text after another save."""
    d=day(d)
    if version is None:version=fingerprint(editor(d))  # Legacy links and local CLI.
    if not re.fullmatch(r'[0-9a-f]{16}',version):
        raise ValueError('稿件版本无效，请刷新图文工坊')
    dest=OUT/d/version
    pack=read(dest/'原稿.json')
    if not pack or pack.get('date')!=d or fingerprint(pack)!=version:
        raise ValueError('此预览版本已不可用，请刷新图文工坊后重新核对')
    groups={'news':['wx.png','公众号.txt','公众号.html'],
            'xhs':['小红书.txt']+[f'{i+1:02}.png' for i in range(len(pack['xhs']['cards']))]}
    if pack.get('wxpic'):
        groups['newspic']=['公众号贴图.txt']+[f'wxpic-{i+1:02}.png' for i in range(len(pack['wxpic']['cards']))]
    if only!='all' and only not in groups:
        raise ValueError('此版本没有所选平台的稿件，请重新核对')
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for group,files in groups.items():
            if only!='all' and only!=group:continue
            for filename in files:
                f=dest/filename
                if f.is_symlink() or not f.is_file():raise ValueError('此预览版本的文件不完整，请重新核对')
                name='公众号贴图/'+f.name if only=='all' and group=='newspic' else f.name
                z.write(f,name)
    return buf.getvalue()
def record(d,plat,item,draft=None):
    if draft:
        from tools import astra
        save(astra.receipt_file(draft),{**receipt(d,draft),channel(plat):{**item,'at':now(),'draft':draft}})
        return
    save(R/'records'/(day(d)+'.json'),{**receipt(d),channel(plat):{**item,'at':now()}})
def approval_value(version):
    tag=options().get('wxBindingTag')
    return {'version':version,'binding':tag} if tag else version
def approve(d,version):
    with locked():
        if fingerprint(editor(d))!=version:raise ValueError('稿件有更新，请刷新')
        save(R/'approved'/(d+'.json'),approval_value(version))
def approved(d):return read(R/'approved'/(day(d)+'.json'))==approval_value(fingerprint(editor(d)))
def verified_long(r,draft,kind,version,account):
    return bool(draft and kind=='wxpic' and version and r.get('draft')==draft
                and r.get('version')==version and r.get('account')==account
                and r.get('format')=='news' and r.get('state')=='unpublished'
                and r.get('verifiedAt') and not any(r.get(k) for k in ('url','publishedAt','reviewing','continuedOn')))
def claim(d,plat,*,expected_version=None,kimi_account=None,kimi_id=None,before_record=None,draft=None,kind=None,autonomous=False):
    channel(plat)
    with locked():
        opts=options();account=opts[plat+'Account']
        if kimi_account:
            if account and account!=kimi_account:raise ValueError('发布账号已变更')
            account=kimi_account
        manual=bool(kimi_id and kimi_account and not autonomous and kind in ('wxpic','xhs'))
        if day(d)>today() or (not manual and not draft and d!=today() and opts['mode']!='review'):raise ValueError('自动发布仅允许当天的图文')
        if not account or opts['mode']=='hold' or opts['mode']=='review' and not draft and not approved(d):raise ValueError('请先核对账号、发布开关与审核状态')
        prior=receipt(d,draft)
        switch=plat=='wx' and not autonomous and verified_long(prior.get(plat,{}),draft,kind,expected_version,account)
        if plat in prior and not switch:raise ValueError('已有该平台发布记录，禁止重复提交')
        if draft:
            from tools import astra
            if autonomous:
                from tools.graphic import authorize
                pack=authorize(draft,expected_version,kind)
            else:pack=astra.current(draft,expected_version,kind)
            if pack['date']!=d:raise ValueError('稿件日期已变更')
        else:pack=editor(d)
        check_pack(pack)
        if expected_version and fingerprint(pack)!=expected_version:raise ValueError('稿件已变更，请重新核对')
        dest=OUT/d/fingerprint(pack)
        if not dest.is_dir():raise ValueError('请先生成图片')
        fmt=pack.get('wxFormat','news') if plat=='wx' else 'xhs'
        if draft and kind=='wx':fmt='news'
        if switch or (manual and draft and plat=='wx' and kind=='wxpic'):fmt='newspic'
        if kind:require_publication(kind)
        require_publication('wxpic' if fmt=='newspic' else plat)
        selected=pack['wxpic' if fmt=='newspic' else plat]
        if fmt=='newspic' and not all((dest/f'wxpic-{i+1:02}.png').is_file() for i in range(len(selected['cards']))):
            raise ValueError('公众号贴图文件不完整，尚未提交')
        for other in (R/'records').glob('[!.]*.json'):
            r=read(other,{}).get(plat,{})
            if today() in (r.get('claimed'),r.get('continuedOn'),str(r.get('publishedAt',''))[:10]) and r.get('account')==account:raise ValueError('本平台今天已提交过一份稿件')
            if r.get('title')==selected['title']:raise ValueError('相同标题已进入发布流程，需人工核实')
        if any(p.get('account')==account and p['platform']==plat and p['title'].strip()==selected['title'].strip() for p in history()['posts']):
            raise ValueError('作品数据中已存在同标题，需人工核实')
        if switch:
            archive=R/'records'/('draft-'+astra.key(draft)+'-long-'+expected_version+'.json')
            snapshot={'wx':prior['wx']}
            if archive.exists() and read(archive)!=snapshot:raise ValueError('原长文记录不一致')
            if not archive.exists():save(archive,snapshot)
        if before_record:before_record()
        record(d,plat,{**({'kimiId':kimi_id} if kimi_id else {}),'account':account,'claimed':today(),'submittedAt':now(),'format':fmt,'state':'pending','version':fingerprint(pack),'title':selected['title'],'detail':'提交前已加锁，等待平台回执'},draft)
        return pack,dest
def wx_publish(d,query=False):
    from tools import wechat_api as api
    account=options()['wxAccount']
    if not api.configured() or not account or account!=os.environ.get('TW_WX_ACCOUNT'):raise ValueError('公众号接口未配置或账号名称不一致')
    if query:
        item=receipt(d).get('wx',{})
        if not item.get('id') or item.get('state')=='published' or item.get('account')!=account:raise ValueError('没有可核对的微信发表任务')
        result=api.status(item['id'])
    else:
        pack,dest=claim(d,'wx');item=receipt(d)['wx'];wx=pack['wx']
        if item['format']=='newspic':
            pic=pack['wxpic']
            files=[str(dest/f'wxpic-{i+1:02}.png') for i in range(len(pic['cards']))]
            result=api.submit_newspic(pic['title'],pic['body'],files)
        else:result=api.submit(wx['title'],wx['body'],str(dest/'wx.png'))
    with locked():
        current=receipt(d).get('wx',{})
        if current.get('state')=='published':return current
        record(d,'wx',{**item,**result})
    return result
def xhs_result(d,state,proof):
    with locked():
        old=receipt(d).get('xhs',{})
        if old.get('state')!='pending' or not proof.strip():raise ValueError('请先核对提交与回执')
        if state not in ['pending','failed','published']:raise ValueError('未知状态')
        if state=='published':
            u=urlsplit(proof)
            if u.scheme!='https' or u.hostname not in ('www.xiaohongshu.com','xiaohongshu.com') or not re.fullmatch(r'/(explore|discovery/item)/[0-9a-fA-F]{24}/?',u.path):raise ValueError('需核对平台已发表的笔记永久链接')
            proof='https://www.xiaohongshu.com'+u.path
        record(d,'xhs',{**old,'state':state,'detail':proof[:250],'url':proof if state=='published' else ''})
def link_prior_notes(posts, originals):
    """Expose earlier counters only for retained notes with verified archive links."""
    fields=('asof','title','exposure','views','ctr','likes','comments','saves','shares','followers')
    by_key={}
    for row in originals:
        if row.get('platform')!='xhs':continue
        key=pid(row)
        by_key[key]=None if key in by_key else row
    for p in posts:
        if p['platform']!='xhs' or not p.get('publishedAt'):continue
        old=by_key.get(p.get('legacyKey'))
        if not old or not old.get('asof') or old['asof']>=p['asof']:continue
        if not p.get('account') or not p.get('date'):continue
        if any(old.get(k)!=p.get(k) for k in ('date','account')):continue
        if any(old.get(k) and old[k]!=p.get(k) for k in ('noteId','publishedAt')):continue
        p['priorSnapshot']={k:old.get(k) for k in fields}

def dashboard(*,with_prior=False):
    opts=options();data=history()
    from tools import wechat_api as api,report_import
    data['wxReady']=bool(opts['wxAccount'] and api.configured() and os.environ.get('TW_WX_ACCOUNT')==opts['wxAccount'])
    data['wxAccountLocked']=wx_account_locked(opts['wxAccount'])
    if opts['wxAccount']:
        data['wxBindingReview']=wx_binding_review(opts['wxAccount'],data['posts'])
    data['clawSelected']=read(R/'claw_selected.json',[]);data['settings']=opts;data['library']=library();data['today']=today()
    ids={t['id'] for t in data['library']}
    data['workbench']={k:v for k,v in read(R/'workbench.json',{}).items() if k in ids}
    data['quality']=read(R/'quality.json',{})
    data['diagnosis']=read(R/'diagnosis.json',{})
    report_import.refresh_analytics(data)
    data['trash']=list(reversed(deleted_topics().values()))
    annotated(data)
    if with_prior:
        link_prior_notes(data['posts'],read(ROOT/'data'/'history.json')['posts'])
    data['packs']=[]
    for f in sorted(ST.glob('????-??-??.json'),reverse=True):
        p=read(f);d=p['date']
        data['packs'].append({**p,'version':fingerprint(p),'ready':(OUT/d/fingerprint(p)/'01.png').exists(),'records':receipt(d),'approved':approved(d)})
    return data
if __name__=='__main__':
    parser=argparse.ArgumentParser(description='图文运营台本地工作流')
    parser.add_argument('cmd',choices=['build','archive','scan','sync-wx','publish-wx','status-wx','claim-xhs','record-xhs','summary','settings','topics','organize'])
    parser.add_argument('args',nargs='*')
    opts=parser.parse_args();args=opts.args;cmd=opts.cmd
    d=args[0] if args else today()
    if cmd=='build':print(make(read(Path(args[0])) if args else editor(today())))
    elif cmd=='archive':
        target=OUT/(day(d)+'-双平台发布包.zip')
        with tempfile.NamedTemporaryFile(dir=OUT,delete=False) as f:f.write(bundle(d))
        os.replace(f.name,target); print(target)
    elif cmd=='scan':scan()
    elif cmd=='sync-wx':print(sync_wx())
    elif cmd=='publish-wx':print(wx_publish(d))
    elif cmd=='status-wx':print(wx_publish(d,True))
    elif cmd=='claim-xhs':print(claim(d,'xhs')[1])
    elif cmd=='record-xhs':xhs_result(*args)
    elif cmd=='settings':print(options())
    elif cmd=='topics':
        print(json.dumps([{k:t.get(k) for k in ['id','kind','platform','received','title','state','files','basis','body','reviewed','error']} for t in active_claw()],ensure_ascii=False))
    elif cmd=='organize':
        from tools.claw_library import organize
        if len(args)!=2:parser.error('请指定 claw-选题编号及本机整理文件路径')
        with locked():
            if args[0] in deleted_topics():raise ValueError('选题已删除')
            print(organize(R/'claw',args[0],read(Path(args[1]))))
    elif cmd=='summary':
        data=dashboard();data.pop('trash',None)
        pick=data['settings']['pick']
        data['workbench']={k:v for k,v in data['workbench'].items() if k==pick}
        data['quality'].pop('daily',None)
        print(json.dumps({**data,'library':[(p['id'],p['title']) for p in library()],'packs':[{k:p.get(k) for k in ['date','topic','version','approved','records','sourceId','wxFormat']} for p in data['packs']],'daily':data['daily'][-7:]},ensure_ascii=False))
