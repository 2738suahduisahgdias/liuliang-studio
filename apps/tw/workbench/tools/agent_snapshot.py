"""本机采集器只读交接。每个平台独立留存可核对的版本。"""
import csv, hashlib, json, sys, re
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import ops
from tools import incremental as inc
ROOT=ops.BASE/'运营数据归档'
SOURCE=Path.home()/'Downloads/公众号数据采集/内容数据_latest.json'
from collections.abc import Mapping
class Platforms(Mapping):
    def __iter__(self):return iter(('xiaohongshu','wechat_mp'))
    def __len__(self):return 2
    def __getitem__(self,k):
        label,short={'xiaohongshu':('小红书','xhs'),'wechat_mp':('公众号','wx')}[k]
        return label,short,ops.options().get(short+'Account','')
PLAT=Platforms()
def archive_folder(name,label,data):
    digest=hashlib.sha256(json.dumps(data,ensure_ascii=False,sort_keys=True).encode()).hexdigest()[:12]
    return ROOT/name/(re.sub(r'[^0-9A-Za-z一-鿿_-]','-',label)+'_'+digest)

def archive(name,label,data):
    folder=archive_folder(name,label,data)
    folder.mkdir(parents=True,exist_ok=True)
    ops.save(folder/'平台快照.json',data)
    ops.save(folder/'账号分析.json',dict(account=data.get('account'),extras=data.get('extras')))
    rows=data['items']
    for kind in set(x.get('type') for x in rows):
        title={'文章':'长文','长文':'长文','贴图':'贴图','图文':'图文','视频':'视频'}.get(kind,'其他')
        group=[p for p in rows if p.get('type')==kind]
        ops.save(folder/(title+'明细.json'),group)
        with (folder/(title+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
            w=csv.writer(f)
            w.writerow('发布时间 标题 阅读或观看 点赞 评论 分享 收藏 涨粉 完播率 平均秒数 在看 赞赏 链接'.split())
            for p in group:
                m=p.get('metrics') or p
                e=p.get('extra') or p
                row=[p.get('published_at') or p.get('date'),p.get('title'),*[m.get(k) for k in ('views','likes','comments','shares')],m.get('collects',m.get('saves')),m.get('followers_gained',m.get('followers')),m.get('completion_rate'),m.get('avg_play_sec',m.get('avgSeconds')),e.get('wow'),e.get('reward_money'),p.get('url')]
                w.writerow(["'"+v if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')) else v for v in row])
    print(folder,len(rows),file=sys.stderr)
from datetime import datetime,timezone,timedelta
ZONE=timezone(timedelta(hours=8))
def stamp(value):
    d=datetime.fromisoformat(value)
    return (d if d.tzinfo else d.replace(tzinfo=ZONE)).astimezone(ZONE).isoformat()
def overlay(data,runtime=None):
    state=ops.read((runtime or ops.R)/'agent_selected.json',{})
    for key,block in state.items():
        for row in block['posts']:
            matches=[p for p in data['posts'] if p['platform']==key and p['account']==row['account'] and
              (p.get('agentId')==row['agentId'] or
               ((inc.local(p.get('agentId')) or inc.local(row['agentId'])) and
               ((row['url'] and row['url']==p.get('url')) or
               (row['title']==p['title'] and row['date']==p.get('date') and p.get('type') in (None,row['type'])))))]
            if not matches:data['posts'].append(row)
            elif len(matches)==1:
                p=matches[0]
                if (p.get('asof') or '')[:10]>row['asof']:continue
                old=ops.pid(p)
                p.update({k:v for k,v in row.items() if v is not None and v!=''})
                p['legacyKey']=old
                for flag in ('displayCount','publicationOnly','pendingExposure'):
                    p.pop(flag,None)
        if block.get("daily") and "daily" in data:
            ops.merge(data,{'daily':block['daily']})
    return data
def normalize(p,key,account,when):
    if p.get('visibility') not in ('公开','公开可见','所有人可见','已发表') or p.get('status') not in ('正常','已发表'):return
    kind={'文章':'长文','贴图':'贴图','长文':'长文'} if key=='wx' else {'图文':'图文','视频':'视频'}
    if p.get('type') not in kind or not p.get('id') or not (p.get('title') or '').strip():return
    date=datetime.fromtimestamp(float(p['published_ts']),ZONE).date().isoformat() if p.get('published_ts') else stamp(p['published_at'])[:10]
    url=p.get('url') or ''
    if not re.match(r'^https://(?:mp\.weixin\.qq\.com|www\.xiaohongshu\.com|xiaohongshu\.com)/',url):url=''
    if key=='xhs':url=url.split('?')[0]
    row=dict(agentId=str(p['id']),account=account,platform=key,title=p['title'],date=date,asof=when[:10],type=kind[p['type']],source='全平台内容数据采集器',url=url,exposure=None,ctr=None)
    m=p.get('metrics') or {}
    for k in 'views exposure likes comments shares collects followers_gained avg_play_sec completion_rate fast_flip_rate'.split():
        v=m.get(k)
        row[dict(collects='saves',followers_gained='followers',avg_play_sec='avgSeconds').get(k,k)]=v if type(v) in (float,int) and 0<=v<1e18 else None
    if key=='wx':
        e=p.get('extra') or {}
        row.update(hearts=e.get('wow'),reward_money=e.get('reward_money'))
    if row['views'] is not None:return row
def history_index():
    """Rebuild the local chronological catalogue from immutable platform snapshots."""
    import tempfile
    root=ROOT/'采集器'
    root.mkdir(parents=True,exist_ok=True)
    # Reuse previously indexed, immutable snapshots. Rebuild old-format catalogues once.
    cached={}
    try:
        with (root/'采集时间表.csv').open(encoding='utf-8-sig',newline='') as inp:
            for row in csv.DictReader(inp):
                if '新增作品' in row and row.get('采集条数','').isdigit():
                    row['采集条数']=int(row['采集条数'])
                    cached[row['原始数据']]=row
    except (OSError,csv.Error,ValueError,KeyError):cached={}
    rows=[]
    for name,key,acc in PLAT.values():
        for path in (ROOT/name).glob('????-??-??T*/平台快照.json'):
            if str(path) in cached:
                rows.append(cached[str(path)])
                continue
            diff=path.with_name('增量明细.json')
            delta=ops.read(diff,{}).get('stats',{})
            p=ops.read(path,{})
            if (p.get('account') or {}).get('name')!=acc or not p.get('items'):continue
            try:when=stamp(p['collected_at'])
            except (KeyError,TypeError,ValueError):continue
            items=p['items']
            accepted=0
            for x in items:
                try:accepted+=int(normalize(x,key,acc,when) is not None)
                except (AttributeError,KeyError,TypeError,ValueError,OverflowError,OSError):pass
            kinds=[x.get('type') for x in items if isinstance(x,dict)]
            rows.append({'采集时间（北京时间）':when[:19].replace('T',' '),'平台':name,'账号':acc,
                         '新增作品':delta.get('added',''),'更新作品':delta.get('updated',''),'未变作品':delta.get('unchanged',''),
                         '移除作品':delta.get('removed',''),'原有作品阅读或观看变化':delta.get('viewsDelta','') if delta.get('compared') else '',
                         '增量明细':str(diff) if delta else '',
                         '采集条数':len(items),'符合纳入条件':accepted,'未纳入':len(items)-accepted,
                         '长文':kinds.count('文章')+kinds.count('长文'),'贴图':kinds.count('贴图'),
                         '图文':kinds.count('图文'),'视频':kinds.count('视频'),
                         '原始数据':str(path),'账号分析':str(path.with_name('账号分析.json'))})
    if not rows:return
    rows.sort(key=lambda r:(r['采集时间（北京时间）'],r['平台'],r['原始数据']))
    previous={}
    for r in rows:
        n=r['平台']
        r['较前次采集条数变化']=r['采集条数']-previous[n] if n in previous else ''
        previous[n]=r['采集条数']
    with tempfile.NamedTemporaryFile('w',encoding='utf-8-sig',newline='',dir=root,delete=False) as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(reversed(rows))
    Path(f.name).replace(root/'采集时间表.csv')

def match_local_picture(account,items,when):
    """Reconcile a public collector snapshot locally. Called under ops.locked(), never publishes."""
    from tools import astra,wx_verify as wx,kimi_publish as kp
    for j in wx.login_jobs():
        if j['state']!='blocked' or j['account']!=account:continue
        f=wx.folder(j);m=ops.read(f/'发布清单.json',{})
        if m.get('version')!=j['version'] or m.get('account')!=account:continue
        old=wx.receipt(j)
        if not ops.verified_long(old,j['draft'],'wxpic',j['version'],account):continue
        hits=[x for x in items if x.get('title')==m.get('title') and x.get('type')=='贴图']
        if len(hits)!=1:continue
        item=hits[0]
        url=kp.proof_link('wxpic',item.get('url'))
        if not url or not item.get('id') or item.get('visibility') not in ('公开','公开可见','所有人可见','已发表') or item.get('status') not in ('正常','已发表'):continue
        try:
            pub=datetime.fromtimestamp(float(item['published_ts']),ZONE) if item.get('published_ts') else datetime.fromisoformat(stamp(item['published_at']))
            if not datetime.fromisoformat(j['at'])<=pub<=datetime.fromisoformat(when)<=datetime.now(ZONE):continue
        except (ValueError,KeyError,TypeError,OverflowError,OSError):continue
        if any(ops.read(x,{}).get('wx',{}).get('url')==url for x in (ops.R/'records').glob('[!.]*.json')):continue
        if not re.fullmatch('[0-9a-f]{16}',j['version']):continue
        archive=ops.R/'records'/('draft-'+astra.key(j['draft'])+'-long-'+j['version']+'.json')
        if archive.exists() and ops.read(archive)!={'wx':old}:continue
        metrics=wx.counts(dict(item.get('metrics') or {},wow=(item.get('extra') or {}).get('wow')))
        rec=dict(account=account,title=m['title'],format='newspic',version=j['version'],state='published',
                 publishedAt=pub.isoformat(),checkedAt=when,postId=str(item['id']),url=url,wxMetrics=metrics,
                 kimiId=j['id'],draft=j['draft'],detail='本机采集记录已核对公众号、同名贴图、发表时间和公开链接。')
        if not archive.exists():ops.save(archive,{'wx':old})
        ops.record(j['date'],'wx',rec,j['draft'])
        ops.save(f/'发表回执.json',rec)
        kp.write(dict(j,url=url),'published',rec['detail'])
        wx.state(j,'published',rec['detail'])

def sync(live=None):
    with ops.locked():
        path=ops.R/'agent_selected.json'
        state=ops.read(path,{})
        found={}
        changed=False
        for f in (candidates() if live is None else ()):
            if not re.fullmatch(r'内容数据_latest(?: ?\(\d+\))?\.json',f.name) or f.is_symlink():continue
            try:
                data=json.loads(f.read_text(encoding='utf-8-sig'))
                if data.get('schema_version')!=1:continue
                for k,(_,key,acc) in PLAT.items():
                    p=data['platforms'].get(k) or {}
                    if (p.get('account') or {}).get('name')!=acc or not p.get('items'):continue
                    when=stamp(p['collected_at'])
                    # Preserve older exports without rolling back the dashboard.
                    name=PLAT[k][0]
                    folder=archive_folder(name,when,p)
                    if not all((folder/file).is_file() for file in ('平台快照.json','账号分析.json')):
                        archive(name,when,p)
                        changed=True
                    if when>found.get(k,('',))[0]:found[k]=(when,p)
            except (AttributeError,OSError,ValueError,KeyError,TypeError):continue
        if live is not None:
            k=live['platform']
            name,key,acc=PLAT[k]
            when=stamp(live['collected_at'])
            if live['account']['name']!=acc or not live['items'] or when>ops.now():raise ValueError('采集结果异常')
            inc.verify(live,state.get(key,{}))
            archive(name,when,live)
            if when>found.get(k,('',))[0]:found[k]=(when,live)
        if not found:raise ValueError('未找到匹配账号的快照，请在采集器完成抓取后点「给 Agent」')
        msgs=[]
        for k,(when,p) in found.items():
            name,key,acc=PLAT[k]
            prior=state.get(key,{})
            if prior.get('when') and datetime.fromisoformat(when)<=datetime.fromisoformat(prior['when']):
                msgs.append(name+'没有更新')
                continue
            records=[]
            hidden=set()
            for x in p['items']:
                try:r=normalize(x,key,acc,when)
                except (TypeError,ValueError,KeyError,OverflowError):continue
                if r:
                    if p is live:r['source']=p['source']
                    records.append(r)
                elif x.get('id') and x.get('visibility') in ('已删除','仅自己可见'):hidden.add(str(x['id']))
            if not records:
                msgs.append(name+'未返回有效公开作品')
                continue
            window=p.get('window') if p is live else None
            rows,included,diff,cursor=inc.reconcile(prior,records,hidden,when,window)
            accepted=len(included)
            ops.save(archive_folder(name,when,p)/'增量明细.json',diff)
            changed=True
            if key=='wx' and p is not live:match_local_picture(acc,p['items'],when)
            extra=p.get('extras') or {}
            partial=p is live and not p.get('complete')
            if partial:
                included=list(dict.fromkeys(included+[i for i in prior.get('included',[]) if i in rows]))
            followers=p['account'].get('followers')
            daily=prior.get('daily',[])
            if p is live and extra.get('daily'):
                daily=ops.merge(dict(posts=[],daily=daily),{'daily':extra['daily']})['daily']
            keep=p is live or not extra
            state[key]=dict(when=when,delta=diff["stats"],window=window,**cursor,included=included,followers=followers if followers is not None else prior.get('followers'),
                profileDate=prior.get('profileDate') if keep else extra.get('profile_date'),
                analysisWhen=prior.get('analysisWhen',prior.get('when','')) if keep else when,
                analysis=prior.get('analysis') if keep else account_analysis(key,extra),
                daily=daily,partial=partial,source=p['source'] if p is live else '扩展导出',
                posts=list(rows.values()),count=accepted,total=len(p['items']))
            msgs.append(f'{name}纳入 {accepted}/{len(p["items"])} 条')
        if changed:
            ops.save(path,state)
            export_lists()
            history_index()
        return '，'.join(msgs)
def status():
    return ' · '.join(('公众号' if k=='wx' else '小红书')+' '+v['when'][:16].replace('T',' ')+f" 纳入 {v['count']}/{v['total']}" for k,v in ops.read(ops.R/'agent_selected.json',{}).items())
def account_analysis(platform,extras):
    """Build the dashboard from selected aggregate fields only."""
    def obj(v):return v if isinstance(v,dict) else {}
    def seq(v):return [x for x in v if isinstance(x,dict)] if isinstance(v,list) else []
    def number(v):return type(v) in (int,float) and 0<=v<10**15
    def when(v,pattern):
        if number(v) and v:
            try:return datetime.fromtimestamp(v/1000 if v>10**11 else v,ZONE).strftime(pattern)
            except (ValueError,OverflowError,OSError):pass
        return ''
    extras=obj(extras)
    result=dict(groups=[],missing=[],comments=[],stats=[],tables=[])
    def group(label,pairs,unit='人'):
        rows=[dict(name=str(k).strip()[:50],value=v) for k,v in pairs if k and number(v)]
        if rows and sum(x['value'] for x in rows)>0:
            result['groups'].append(dict(label=label,unit=unit,rows=sorted(rows,key=lambda x:-x['value'])))
    if platform=='wx':
        snapshots=seq(obj(extras.get('user_profile')).get('list'))
        profile=max(snapshots,key=lambda r:r.get('ref_date') or '',default={})
        result['date']=profile.get('ref_date') or extras.get('profile_date')
        for key,title in [('genders','性别'),('ages','年龄'),('regions','地区'),('langs','语言'),('platforms','系统'),('devices','设备品牌')]:
            group(title,[(obj(x.get('region')).get('region_name') if key=='regions' else x.get('attr_name') or (x.get('attr_value') if key=='devices' else None) or '未知',x.get('user_count')) for x in seq(profile.get(key))])
        if not result['groups']:result['missing'].append('画像')
        for entry in seq(extras.get('comments')):
            title=obj(entry.get('item')).get('title') or '未命名文章'
            for c in seq(obj(entry.get('comment')).get('comment')):
                text=c.get('content')
                if c.get('del_flag') or c.get('shield_status') or not isinstance(text,str) or not text.strip():continue
                result['comments'].append(dict(title=str(title),body=text.strip(),time=when(c.get('post_time'),'%Y-%m-%d %H:%M')))
        result['comments'].sort(key=lambda x:x['time'],reverse=True)
        for key,title in [('growth','用户增长'),('content_analysis','传播渠道'),('regular_readers','常读用户')]:
            tables=obj(extras.get(key)).get('tables') or []
            ready=[]
            for t in tables if isinstance(tables,list) else []:
                if isinstance(t,list) and len(t)>1 and all(isinstance(r,list) for r in t):
                    ready.append([[str(cell)[:100] for cell in row[:12]] for row in t[:101]])
            if ready:result['tables'].append(dict(title=title,rows=ready))
            else:result['missing'].append(title)
    else:
        endpoints=obj(obj(extras.get('account_overview')).get('endpoints'))
        def get(path):
            return obj(next((obj(v).get('data') for k,v in endpoints.items() if k.endswith('/'+path)),None))
        base=obj(get('account/base').get('thirty'))
        result['date']=when(base.get('end_time'),'%Y-%m-%d')
        for field,title,suffix in [('cover_click_rate','封面点击率','%'),('avg_view_time','平均观看',' 秒'),('video_full_view_rate','视频完播率','%'),('home_view_count','主页访客',' 人'),('rise_fans_count','新增关注',' 人'),('loss_fans_count','取消关注',' 人')]:
            if number(base.get(field)):result['stats'].append(dict(label=title,value=str(base[field])+suffix))
        group('流量来源',[(x.get('title'),x.get('value')) for x in seq(get('audience/source/account').get('thirty'))],'')
        group('观看时段',[(str(x['start_point']).zfill(2)+':00',x.get('count')) for x in seq(get('audience/view/periods').get('thirty')) if number(x.get('start_point'))],'次')
    return result

def analytics():
    data={}
    for k,v in ops.read(ops.R/'agent_selected.json',{}).items():
        analysis=v.get('analysis')
        included=v.get('included',[])
        if not isinstance(analysis,dict):
            folder=ROOT/('公众号' if k=='wx' else '小红书')
            prefix=re.sub(r'[^0-9A-Za-z一-鿿_-]','-',v['when'])
            archived=next(folder.glob(prefix+'_*/账号分析.json'),None)
            info=ops.read(archived,{}) if archived else {}
            analysis=account_analysis(k,info.get('extras'))
            if archived and k=='xhs':
                items=ops.read(archived.with_name('平台快照.json'),{}).get('items',[])
                imported={row['agentId'] for row in v.get('posts',[])}
                included=[str(x.get('id')) for x in items if str(x.get('id')) in imported and x.get('status')=='正常' and x.get('visibility') in ('公开','公开可见','所有人可见')]
        data[k]=dict(included=included,delta=v.get('delta'),window=v.get('window'),when=v['when'],analysisWhen=v.get('analysisWhen',v['when']),partial=v.get('partial',False),source=v.get('source','扩展导出'),count=v['count'],total=v['total'],followers=v.get('followers'),analysis=analysis)
    return data

def candidates():
    for folder in (SOURCE.parent,ROOT/'采集器'/'接收区'):
        for f in folder.glob('内容数据_latest*.json'):
            if f.is_file() and not f.is_symlink() and re.fullmatch(r'内容数据_latest(?: ?\(\d+\))?\.json',f.name):
                yield f

def export_lists():
    import tempfile
    posts=ops.annotated(ops.history())['posts']
    summary={}
    for name,key,acc in PLAT.values():
        folder=ROOT/name
        folder.mkdir(parents=True,exist_ok=True)
        rows=[p for p in posts if p.get('platform')==key and p.get('account')==acc]
        rows.sort(key=lambda r:r.get('date') or '',reverse=True)
        summary[name]=dict(账号=acc,作品数=len(rows),类型={kind:sum(p['type']==kind for p in rows) for kind in sorted({p['type'] for p in rows if p.get('type')})})
        with tempfile.NamedTemporaryFile('w',dir=folder,encoding='utf-8-sig',newline='',delete=False) as tmp:
            w=csv.writer(tmp)
            w.writerow('发布日期 类型 标题 阅读或观看 曝光 点赞 收藏 分享 评论 涨粉 在看 赞赏 平均秒数 统计截至 数据口径 链接'.split())
            for p in rows:
                scope='历史参考' if p.get('referenceOnly') else '首页显示' if p.get('displayCount') else '仅发表记录' if p.get('publicationOnly') else p.get('source','采集器') if p.get('agentId') else '工作台历史'
                row=[p.get(k) for k in 'date type title views exposure likes saves shares comments followers hearts reward_money avgSeconds asof'.split()]+[scope,p.get('url')]
                w.writerow(["'"+v if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')) else v for v in row])
        Path(tmp.name).replace(folder/'全部作品.csv')
    ops.save(ROOT/'数据目录.json',dict(工作台明细=summary,插件同步=status() or '尚未收到插件导出文件'))

def poll():
    import time
    previous=None
    while True:
        try:
            files=tuple(sorted((str(f),f.stat().st_size,f.stat().st_mtime_ns) for f in candidates()))
            if files and files!=previous:
                sync()
            previous=files
        except (ValueError,TypeError,KeyError,AttributeError):
            previous=files
        except OSError:
            pass
        time.sleep(10)

def start_receiver():
    import threading
    threading.Thread(target=poll,name='local-export-receiver',daemon=True).start()

if __name__=='__main__':
    base=ops.annotated(ops.history())
    for name,key,acc in PLAT.values():
        archive(name,'工作台历史',dict(account=acc,items=[p for p in base['posts'] if p['platform']==key],extras={k:v for k,v in base.items() if k.startswith(key)}))
    try:print(sync())
    except ValueError as exc:print(exc)



