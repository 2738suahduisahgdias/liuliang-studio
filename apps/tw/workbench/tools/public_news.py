"""Read public lists only. No account data or session is sent upstream."""
import hashlib, json, re, subprocess, threading, time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote
import ops
from tools import audience

FEEDS = {
    '今日头条':'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc',
    '百度热搜':'https://top.baidu.com/board?tab=realtime',
    '澎湃推荐':'https://www.thepaper.cn/',
}
ANGLES = [
 ('门店经营',r'直播间|被直播|探店|门店直播|商家直播','门店直播怎么避开顾客入镜？开播前先检查机位、动线和提示。'),
 ('成交转化',r'卖不动|销量下滑|滞销|销量下跌|客户流失|转化率','咨询多、成交少，顾客在哪一步放弃？拆开客流、询价和成交记录。'),
 ('餐饮获客',r'地方菜|菜好吃|小吃街|网红店|美食街|排队打卡|打卡地','一道菜被推荐后，附近餐厅怎样把搜索量变成到店订单？'),
 ('团队管理',r'组织扁平化|管理层级|店长|门店员工|全员营销','顾客反馈要转几次才能解决？小店怎么把决定权交给一线员工？'),
 ('门店获客',r'AI宠物|宠物视频','宠物视频能带来播放量，宠物店怎么判断有没有带来到店预约？'),
 ('内容制作',r'文旅宣传片|预告片','小店用 AI 做宣传片，哪些镜头必须让顾客看到真实门店？'),
 ('品牌营销',r'营销部|年终奖','门店给营销团队发奖金，该看曝光、到店还是复购？'),
 ('门店经营',r'理发师','顾客多付款后，门店怎么处理才能既有温度又有账可查？'),
 ('定价策略',r'低至','低价广告要说清哪些使用条件，才能避免到店后流失？'),
 ('消费趋势',r'消费券|国补','补贴和店铺券叠加，怎么设计满减门槛还能留住毛利？'),
 ('品牌营销',r'广告','曝光增加却招来反感，门店广告该怎样选择出现的时机？'),
 ('AI应用',r'AI宠物|AI视频|短视频|自媒体|直播带货','门店做短视频，怎样从播放量追到实际到店人数？'),
 ('AI应用',r'AI|人工智能|智能体|服务机器人|GPT|大模型|豆包|DeepSeek','哪些获客环节值得用 AI？用咨询到预约的转化率做对照。'),
 ('门店经营',r'理发|餐饮|顾客|门店|实体店|健身房|瑜伽馆|健身馆|美甲店|美发店|养生馆|美容院|商家|会员费|超市|连锁店|便利店','从顾客的一次到店体验，拆解门店怎么做复购和转介绍。'),
 ('品牌营销',r'营销|广告|品牌|联名|代言|瑞幸|山姆|海底捞|胖东来|蜜雪|霸王茶姬|奶茶','品牌这次引起讨论的原因是什么？小店能借鉴哪一步？'),
 ('定价策略',r'降价|涨价|价格战|促销|折扣|优惠券|低至|满减','降价换客流划算吗？算一笔首单成本和复购毛利账。'),
 ('获客渠道',r'抖音|小红书|视频号|公众号|电商|外卖|本地生活|团购|美团|淘宝|京东|拼多多|获客','平台流量怎样转成门店自己的回头客？'),
 ('消费趋势',r'消费券|新消费|消费品|以旧换新|回收内存|零售|新茶饮|消费市场|线下消费|商场|商圈|开店|开业|闭店|客流|摆摊|夜市|预付卡|办卡|退卡|预付费|餐厅|餐馆|火锅|咖啡|酒店|民宿|便利店|生鲜|外卖骑手|实体经济','顾客会为哪些变化走进门店？用客流、成交和回访判断需求。')
]
guard=threading.Lock()

def parse(name,raw):
    if name=='今日头条':
        for row in json.loads(raw)['data']:
            key=str(row['ClusterId'])
            if key.isdigit():
                yield row['Title'],'https://www.toutiao.com/trending/'+key+'/'
    elif name=='百度热搜':
        data=json.JSONDecoder().raw_decode(raw.split('<!--s-data:',1)[1])[0]
        for row in data['data']['cards'][0]['content']:
            yield row['word'],'https://www.baidu.com/s?wd='+quote(row['word'])
    else:
        s=raw.split('id="__NEXT_DATA__" type="application/json">')[1].split('</script>')[0]
        data=json.loads(s)['props']['pageProps']['data']
        for row in [x for group in data['recommendTxt'] for x in group]+data['recommendImg']:
            key=str(row.get('contId',''))
            if key.isdigit() and row.get('name'):
                yield row['name'],'https://www.thepaper.cn/newsDetail_forward_'+key

def collect(name):
    try:
        raw=subprocess.check_output(['curl','-q','-fsS','--compressed','--max-time','9','--max-filesize','4000000',FEEDS[name]],stderr=subprocess.DEVNULL,timeout=12).decode()
        rows=list(dict.fromkeys(parse(name,raw)))
        if not rows:return None
        items=[];board=[]
        for rank,(title,url) in enumerate(rows,1):
            if not isinstance(title,str) or len(title)>180:continue
            uid='news-'+hashlib.sha256(re.sub(r'\W','',title.lower()).encode()).hexdigest()[:16]
            row=dict(id=uid,title=title,url=url,rank=rank,tag='榜单线索',angle='',provider=name,captured=ops.now())
            board.append(row)
            if re.search('遇难|战争|猥亵|刑拘|被捕|死亡|惨案|大屠杀|去世|身亡|救灾|诈骗|遇害|减持|概念股|股票|股价|涨停|军事',title):continue
            for tag,pattern,angle in ANGLES:
                if re.search(pattern,title,re.I):
                    row.update(tag=tag,angle=angle)
                    items.append(row)
                    break
        return dict(at=ops.now(),total=len(rows),items=items,board=board)
    except (ValueError,TypeError,KeyError,AttributeError,IndexError,OSError,subprocess.SubprocessError):
        return None

def refresh(force=False):
    from tools.news_analysis import enrich
    from tools import hot_daily
    if force:hot_daily.request_refresh()
    out=enrich(fetch_feeds(force))
    job=hot_daily.status()
    out.update(job=job,searching=job['busy'] or hot_daily.worker.locked(),
               searchError=job.get('message','') if job.get('state') in ('failed','partial') else '')
    return out

def fetch_feeds(force=False):
    path=ops.R/'news.json'
    with guard:
        old=ops.read(path,{})
        if ops.BASE!=ops.ROOT:return old
        if old.get('boardVersion')==2 and time.time()-old.get('checked',0)<(45 if force else 1800):return old
        feeds={}
        with ThreadPoolExecutor(max_workers=3) as pool:
            for name,result in zip(FEEDS,pool.map(collect,FEEDS)):
                feeds[name]=result or {**old.get('feeds',{}).get(name,dict(items=[],total=0)), 'offline':True}
        out=dict(checked=int(time.time()),feeds=feeds,boardVersion=2)
        ops.save(path,out)
        return out

def keep(uid):
    with ops.locked():
        path=ops.R/'news_saved.json'
        saved=ops.read(path,{})
        if uid in ops.deleted_topics():raise ValueError('请在回收站恢复这条选题')
        if uid in saved:return
        item=next((i for f in ops.read(ops.R/'news.json',{}).get('feeds',{}).values() for i in f.get('board',f['items']) if i['id']==uid),None)
        if not item:item=next((x for x in ops.read(ops.R/'hot_daily.json',{}).get('items',[]) if x['id']==uid),None)
        if not item:raise ValueError('热榜已更新，请刷新后重试')
        a=ops.read(ops.R/'news_analysis.json',{}).get(uid,{}).get('analysis',{})
        a=audience.article(a)
        body='\n'.join([a['summary'],a['hook'],a.get('reason',''),*a['refs'],*[a[k] for k in ('xhs','wx','wxpic') if a.get(k)],a['sourceUrl']]) if a else '仅收录线索，尚未核实正文'
        if a.get('infoOnly'):body=a['summary']+'\n'+a['sourceUrl']
        saved[uid]=dict(id=uid,title=a.get('topic') or item['title'],body=body,source=item['provider'],news=item,topic=item['tag'],tags=[item['tag']],cards=[])
        ops.save(path,saved)

if __name__=='__main__':
    for name,row in refresh(True)['feeds'].items():
        print(name,row['total'],[i['title'] for i in row['items']])

