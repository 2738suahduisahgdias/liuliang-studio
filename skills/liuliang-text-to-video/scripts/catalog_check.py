#!/usr/bin/env python3
"""对比同次联网取证的分项记录、主分类、来源和页面逐项结果。任何缺口都不输出全库总数。"""
from pathlib import Path
from collections import Counter
import json,argparse

CATS=('视觉风格','动效设计','音效','工程模板','运镜光影','视频特效','导演方法')
def load(d,n):
    return json.loads((d/n).read_text(encoding='utf-8-sig'))

def check(rows,tabs,diff):
    ids=[r['id'] for r in rows]
    if any(not x for x in ids) or len(set(ids))!=len(ids):
        raise ValueError('有重号或缺号')
    groups=Counter(r['category'] for r in rows)
    if set(groups)!=set(CATS) or tabs.get('全部素材')!=len(ids):
        raise ValueError('分类范围或总量不一致')
    for category in CATS:
        d=diff[category]
        if not (d['DOM']==d['listed']==tabs[category]==groups[category]) or d['missingInIndex'] or d['missingInBrowser']:
            raise ValueError(category+' 的页面与目录不一致')
    return dict(total=len(ids), groups=dict(groups),
                details={c:dict(Counter(r['subcategory'] for r in rows if r['category']==c)) for c in CATS},
                sources=dict(Counter(r['origin'] for r in rows)))

def audit(d):
    p=load(d,'工作台复测.json')
    rows=load(d,'全量目录.json')
    if p['errors'] or not p.get('completed') or not all(p['normalized'].get(k,0)>0 for k in ('motion-prompt','atlas','artists-v4','engineering-v2')):
        raise ValueError('仍有来源未加载完成')
    if any(not 200<=r['status']<300 for r in p['http']):
        raise ValueError('联网请求存在错误')
    atlas=load(d,'atlas-000.json')
    if atlas['total']!=p['normalized']['atlas']:
        raise ValueError('Atlas 目录未取全')
    motion=load(d,'motion-prompt.json')
    if motion['count']!=len(motion['elements']) or motion['count']!=p['normalized']['motion-prompt']:
        raise ValueError('Motion Prompt 条目不完整')
    ids={x['id'] for x in rows}
    by_id={x['id']:x for x in rows}
    loaded=set()
    for k,count in p['normalized'].items():
        records=load(d,'加载-'+k+'.json')
        src={x['id'] for x in records}
        if count!=len(records) or len(src)!=count or not src<=ids or src & loaded:
            raise ValueError('缺少来源条目 '+k)
        if any(x['name']!=by_id[x['id']]['name'] for x in records):
            raise ValueError('来源标题与清单不一致 '+k)
        loaded.update(src)
    for key,origin in [('atlas','atlas'),('motion-prompt','motion-prompt'),('artists-v4','artist')]:
        if sum(x['origin']==origin for x in rows)!=p['normalized'][key]:
            raise ValueError('来源与全表数量不同 '+key)
    dom=load(d,'逐项页面核验.json')
    if dom['errors'] or not dom.get('completed') or dom['tabs']!=p['tabs']:
        raise ValueError('逐项页面复核未完成或两次记录不一致')
    for cat in CATS:
        if Counter(x['name'] for x in dom['pages'][cat]['rows'])!=Counter(x['name'] for x in rows if x['category']==cat):
            raise ValueError('页面逐项复查差异 '+cat)
    tabs=dict((name,int(num)) for name,num in (t.splitlines() for t in p['tabs']))
    stats=check(rows,tabs,load(d,'页面逐项差异.json'))
    stats['as_of']=dom['completed']
    return stats

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('evidence',type=Path,help='同次取证目录。旧取证只表示当时的完整快照。')
    try:
        print(json.dumps(audit(cli.parse_args().evidence),ensure_ascii=False,indent=2))
    except (KeyError,OSError,TypeError,ValueError) as exc:
        cli.error('未确认完整统计，不得引用为全库总量。'+str(exc))
