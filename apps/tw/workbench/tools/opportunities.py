"""Rank audience-led pitches from verified morning reports and the owner's actual work."""
from datetime import date,timedelta
from statistics import median
from urllib.parse import urlsplit
import json,re
import ops
from tools import astra,editorial,audience

PATH=ops.R/'hot_directions.json'
ACCOUNTS={'wx':ops.options()['wxAccount'],'xhs':ops.options()['xhsAccount']}
KINDS={'wx':['长文','贴图'],'xhs':['图文','视频']}
def norm(s):return re.sub(r'\W','',s or '').lower()

def candidates(posts,day):
    start=(date.fromisoformat(day)-timedelta(days=89)).isoformat()
    pool={}
    for platform,kinds in KINDS.items():
        for kind in kinds:
            rows=[]
            for p in sorted(posts,key=lambda p:bool(p.get('agentId')),reverse=True):
                if p.get('platform')!=platform or p.get('account')!=ACCOUNTS[platform] or p.get('type')!=kind:continue
                if not start<=(p.get('date') or '')<=day or not p.get('title') or not (p.get('views') or 0)>0:continue
                if p.get('referenceOnly') or p.get('publicationOnly') or p.get('displayCount'):continue
                # Some imported rows are earlier snapshots with a shorter title.
                if any(q['date']==p['date'] and (not p.get('agentId') or p.get('agentId')==q.get('agentId'))
                       and (norm(p['title']) in norm(q['title']) or norm(q['title']) in norm(p['title'])) for q in rows):continue
                rows.append(p)
            if not rows:continue
            med=median(p['views'] for p in rows)
            field='saves' if kind=='图文' else 'shares'
            rates=[100*p[field]/p['views'] for p in rows if p.get(field)!=None]
            rate_med=round(median(rates),2) if rates else None
            best=[]
            for p in rows:
                v=p['views'];num=p.get(field)
                rate=round(100*num/v,2) if num is not None else None
                high_rate=num!=None and num>=3 and rate>rate_med
                if v<100 or not (v>=1.5*med or high_rate):continue
                ref=dict(platform=platform,account=ACCOUNTS[platform],kind=kind,example=p['title'][:65],
                         date=p['date'],views=v,shares=p.get('shares'),saves=p.get('saves'),count=len(rows),
                         median=med,ratio=round(v/med,1),measure='收藏' if field=='saves' else '分享',
                         rate=rate,rateMedian=rate_med,highRate=high_rate)
                best.append((min(v/med,6)+(num or 0)*100/(v+150),ref))
            for _,ref in sorted(best,key=lambda t:-t[0])[:6]:
                pool['P'+ops.fingerprint(ref)]=ref
    return pool

def sources(report,db):
    result={}
    for row in report.get('items',[]):
        a=db.get(row['id'],{}).get('analysis') or {}
        url=a.get('sourceUrl','')
        if not re.fullmatch(r'https://[^\s]+',url) or not urlsplit(url).hostname:continue
        if not a.get('summary') or len(a.get('body',''))<200 or len(norm(a.get('evidence')))<10:continue
        if norm(a['evidence']) not in norm(a['body']):continue
        if row.get('captured','')[:10]!=report['date']:continue
        result[row['id']]={'headline':row['title'],'provider':row['provider'],'rank':row.get('rank'),
            'fact':a['summary'],'evidence':a['evidence'],'sourceTitle':a['sourceTitle'],'url':url,'body':a['body'][:7000]}
    return result

def propose(news,examples,library):
    S=astra.S
    spec=astra.obj(issue=S,question=S,newsId=S,postId=S,source=S,title=S,opening=S,bridge=S,why=S,structure=S,limit=S)
    prompt=editorial.rules+"""
先为小店老板做明天一开门就能用的选题。只参考账号定位、相关原稿和历史强表现作品。先想顾客在哪一步犹豫、店员哪一句话或哪个动作会影响结果，老板需要做什么决定。question 是老板视角的短问题（作为假设，不声称来自留言），title 直接写情境或具体办法，不重复 question。标题、开场和提纲不提外部品牌、不复述新闻、不跨行业类比。删掉新闻仍有独立价值才选。
公众号长文和贴图、小红书图文和视频各一条，按最值得先试的顺序输出。四个问题不同。若有 questionsByIssue，优先同平台近期留言中有提问的环节。数字仅为主题匹配条数，不能冒充用户原话。issue 选经营环节的英文键，postId 和原稿 source 必须来自该环节的候选编号，内容形式由作品决定。source 无关则空。标题和开头必须直接点出该环节。开头给具体情景，写清行业和动作，45字内。bridge 解释为什么这一步会流失顾客，给可核实的判断，不虚构结果。why 用一句话解释过去作品反映哪种兴趣、这次给的具体工具为何值得点开或收藏，区分推测和证据。不把浏览等同成交，历史标题不能证明正文做法。structure 是直接可执行的3步提纲（按形式写到页、镜头或长文步骤，给示范、算式或操作细节）。limit 写老板怎么用实际经营记录验证假设。标题小红书<=20字，公众号<=32字。字段不出现内部编号及账号统计。
newsId 默认空字符串。仅当所给原文证据中同一种门店面临同一决策，且能改变具体做法，才能填对应编号，并在 bridge 说清这个事实怎样影响老板的选择。仅有降价、管理、流量等共性一律不用。没有合适新闻仍然出选题。
"""
    tasks={k:dict(环节=v[0],历史作品=[i for i,r in examples.items() if audience.matches(r['example'],k)],
                  原稿=[i for i,t in library.items() if audience.matches(t,k)]) for k,v in audience.NEEDS.items()}
    data={'日期':ops.today(),'经营问题':tasks,'历史作品':examples,'原稿':library,
          '候选证据':{k:v['proofs'] for k,v in news.items() if v['proofs']}}
    return astra.model_json(prompt+json.dumps(data,ensure_ascii=False),astra.obj(pitches={'type':'array','items':spec}),'medium')['pitches']

def assemble(pitches,news,examples,library):
    out={k:[] for k in ACCOUNTS}
    for p in pitches:
        ref=examples.get(p.get('postId'))
        issue=p.get('issue')
        if not ref or issue not in audience.NEEDS or not audience.matches(ref['example'],issue):continue
        n=news.get(p.get('newsId'),{})
        if p.get('newsId') and issue not in n.get('proofs',{}):continue
        side=ref['platform']
        if any(x['kind']==ref['kind'] for x in out[side]):continue
        if not all(isinstance(p.get(k),str) and p[k].strip() for k in ('question','title','opening','bridge','why','structure','limit')):continue
        if len(p['title'])>(20 if side=='xhs' else 32) or norm(p['title'])==norm(ref['example']):continue
        if not audience.on_topic(p['title']+p['opening'],issue):continue
        if any(x['issue']==issue for x in out[side]):continue
        uid='idea-'+ops.fingerprint([side,ref['kind'],p['newsId'],p['title']])
        out[side].append({**p,**ref,'need':audience.NEEDS[issue][0],
                         'source':p['source'] if audience.matches(library.get(p.get('source'),''),issue) else '',
                         'id':uid,'news':{**{k:v for k,v in n.items() if k not in ('body','proofs')},'evidence':n['proofs'][issue]} if n else {}})
    return out

def build(report):
    day=report['date']
    db=ops.read(ops.R/'news_analysis.json',{})
    hidden=ops.deleted_topics()
    news={k:v for k,v in sources(report,db).items() if k not in hidden}
    for key,n in news.items():
        analysis=audience.article(db[key]['analysis'])
        n['proofs']={} if analysis['infoOnly'] else {analysis['issue']:analysis['proof']}
    examples=candidates(ops.annotated(ops.history())['posts'],day)
    from tools.agent_snapshot import analytics
    for side,info in analytics().items():
        counts=audience.question_counts(info['analysis'].get('comments',[]))
        for ref in examples.values():
            if ref['platform']!=side:continue
            signals={k:v for k,v in counts.items() if audience.matches(ref['example'],k)}
            if signals:ref['questionsByIssue']=signals
    library={t['id']:t['title'] for t in ops.read(ops.ROOT/'data/library.json') if t['id'] not in ops.deleted_topics()}
    signature=ops.fingerprint([audience.VERSION,day,news,examples,library])
    old=ops.read(PATH,{})
    if old.get('signature')==signature and not old.get('error'):return old
    result=dict(version=audience.VERSION,date=day,signature=signature,at=ops.now(),read=len(news),sides={'wx':[],'xhs':[]})
    if examples:
        try:
            result['sides']=assemble(propose(news,examples,library),news,examples,library)
            if not any(result['sides'].values()):result['error']='没有通过核对的经营选题'
        except Exception as e:
            result['error']=str(e)[:100] if type(e)==ValueError else '本轮热点诊断生成失败'
    if result.get('error') and old.get('version')==audience.VERSION and old.get('date')==day and any(old.get('sides',{}).values()):
        return {**old,'error':result['error']}
    dest=ops.BASE/'运营数据归档'/'热点新闻'/'每日选题'/day
    ops.save(dest/'账号诊断.json',result)
    ops.save(PATH,result)
    return result

def visible():
    doc=ops.read(PATH,{})
    if doc.get('version')!=audience.VERSION or doc.get('date')!=ops.today():return {}
    deleted=ops.deleted_topics()
    doc['sides']={k:[x for x in rows if x['newsId'] not in deleted and x['id'] not in deleted] for k,rows in doc['sides'].items()}
    return doc

def selected(uid):
    doc=visible()
    for rows in doc.get('sides',{}).values():
        for x in rows:
            if x['id']!=uid:continue
            n=x['news']
            return dict(id=uid,source='账号诊断',parent=x['source'] or '经营问题',title=x['title'],topic=x['kind'],
                        body='\n\n'.join([x['opening'],x['bridge'],x['structure'],'核查提醒　'+x['limit']]),
                        cards=[],tags=[x['kind'],x['need']],reference=x['example'],hotId=x['newsId'],
                        hotDate=doc['date'],sourceUrl=n.get('url',''),sourceSummary=n.get('evidence',''),directionWhy=x['why'])
    return None

