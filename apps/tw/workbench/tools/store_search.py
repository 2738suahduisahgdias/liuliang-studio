"""Find shop owners' questions in public Toutiao articles. No account data is sent to search."""
from datetime import date
import json,re,subprocess,shutil,hashlib
import ops
from tools import audience
GROUPS={
 '获客':['实体店获客','同城团购到店核销','小红书门店引流'],
 '成交':['门店成交率','顾客问价不买','美容院顾客办卡'],
 '复购':['门店复购','老顾客回店','餐饮回头客'],
}
TERMS={g:re.compile(s) for g,s in {
 '获客':'获客|引流|拉新|新客|客流|探店|团购|进店',
 '成交':'成交|转化率|问价|询价|报价|办卡|开卡|预约|顾客嫌贵|客单价',
 '复购':'复购|回头客|再次到店|回店|二次消费|老顾客|老客|回访|老客户|留客'
}.items()}
def queries():
    return [dict(group=k,term=v[i]) for i in range(3) for k,v in GROUPS.items()]
def norm(s):
    return re.sub(r'\W','',s).lower()

def parse(lines,day,hidden):
    valid={q['term']:q['group'] for q in queries()}
    dates=date.fromisoformat(day)
    meta=dict(queries=[],errors=[],hits=0,read=0,selected=0)
    rows={};seen=set();bodies=set()
    for line in lines:
        try:r=json.loads(line)
        except ValueError:continue
        if r.get('type')=='stop':
            meta['errors'].append(r['error']);break
        term=r.get('term');g=valid.get(term)
        if not g or g!=r.get('group'):continue
        if r['type']=='query':
            meta['queries'].append(r)
            meta['hits']+=r['hits']
            continue
        if r['type']!='article':continue
        title=r['title'].strip();body=r['body'].strip();url=r['url']
        if not re.fullmatch(r'https://www\.toutiao\.com/article/\d+/?',url):continue
        key=norm(title);digest=hashlib.sha256(norm(body)[:500].encode()).hexdigest()
        if len(body)<200 or len(body)>100000 or len(key)<6 or url in seen or key in seen or digest in bodies:continue
        seen.update([url,key]);bodies.add(digest)
        meta['read']+=1
        try:published=date.fromisoformat(r['meta'][:10])
        except ValueError:continue
        if not 0<=(dates-published).days<30:continue
        if re.search('哪家好|哪家强|哪位|招商加盟|品牌推荐|导师推荐|排行榜|实力榜|股票|法拍|拍卖|毛交易|地产成交|二手房|楼市|销售教练|免费领取',title):continue
        if re.search('加我微信|联系我司|扫码咨询|私信领取|全国招商|欢迎加盟|招代理|索取方案',body):continue
        if re.search('拍卖|土库曼|期货|大宗商品|楼市|二手房|毛交易|交易中心|招商热线|加盟热线|收银会员方案|系统代理',body):continue
        if not TERMS[g].search(title+body[:350]) or (g=='获客' and not re.search('获客|拉新|新客|客流|引流|进店|到店率',title+body[:240])) or not re.search(audience.SHOP,title+body):continue
        if not TERMS[g].search(title) and not audience.proofs(body):continue
        if len(body)>8000 and not audience.proofs(body) and re.search('推开|结婚|婆婆|老公|丈夫|妻子|离婚',body[:1000]):continue
        uid='news-'+hashlib.sha256(key.encode()).hexdigest()[:16]
        if uid in hidden:continue
        row=dict(id=uid,title=title,url=url,provider='今日头条',captured=ops.now(),tag=g,query=term,
                 published=published.isoformat(),origin='search',rank=None,angle='')
        rows[uid]=(row,dict(uid=uid,title=title,url=url,body=body))
    for term,g in valid.items():
        if not any(q['term']==term for q in meta['queries']):
            meta['queries'].append(dict(term=term,group=g,hits=0,error='未完成'))
    meta['selected']=len(rows)
    meta['byGroup']={g:sum(n['tag']==g for n,a in rows.values()) for g in GROUPS}
    if not meta['hits']:meta['errors'].append('头条搜索未返回可读结果')
    elif not meta['read']:meta['errors'].append('头条搜索结果未取得可读正文')
    return meta,rows

def fetch(day,hidden):
    # Small batches retain completed results if one public page takes too long.
    lines=[]
    tasks=queries()
    for i in range(0,len(tasks),2):
        try:
            job=subprocess.run([shutil.which('node') or '/usr/local/bin/node',str(ops.ROOT/'tools/store_search.cjs')],
                  input=json.dumps(tasks[i:i+2]).encode(),capture_output=True,timeout=105)
            data=job.stdout
        except subprocess.TimeoutExpired as e:data=e.stdout or b''
        except OSError:break
        lines.extend(data.splitlines())
        if b'"type":"stop"' in data:break
    return parse(lines,day,hidden)
