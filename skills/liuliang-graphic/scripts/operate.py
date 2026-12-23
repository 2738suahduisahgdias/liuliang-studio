"""「刘量 · AI 图文运营工作台」的同龄样本对照与选题复盘，使用本地汇总数据。"""
import argparse
import collections
import json
import statistics
import math
from pathlib import Path

TESTS={'封面':['首图直接问老板一个具体问题','首图直接给工具名称'],'工具页':['完整工具在第2页','完整工具在倒数第2页'],
       '末页':['末页用一句经营判断和理由收尾','末页给店长带负责人和复查时间的交接单'],
       '开篇':['第一段先讲判断或公式','第一段先写明确为示例的经营现场']}

def num(v):return type(v) in (int,float) and v>=0

def ratio(a,b):return a/b if num(a) and num(b) and b else None

def compare(rows):
    grouped=collections.defaultdict(dict)
    stats={k:dict(count=0,issues=[],diff=[],hold=0,waiting=0) for k in TESTS}
    for x in rows:
        if x.get('test') in TESTS:grouped[x['pair']][x['variant']]=x
    for pair,v in grouped.items():
        t=next(iter(v.values()))['test']
        st=stats[t]
        def usable(x):
            m=x.get('windows',{}).get('168')
            if not m or x.get('exclude') or x['test']!=t:return
            views=m.get('views')
            if not num(views) or not views:return
            action=m.get('collects' if t in ('封面','工具页') else 'shares')
            ctr=m.get('ctr')
            if t=='封面':
                if not num(m.get('exposure')) or m['exposure']<500:return
                primary,guard=ctr,ratio(action,views)
            else:
                if views<100:return
                primary,guard=ratio(action,views),views
            if num(primary) and num(guard):return primary,guard,m['age'],action
        a,b=(usable(v.get(k,{})) for k in 'AB')
        if not a or not b or v['A']['issue']!=v['B']['issue'] or abs(a[2]-b[2])>6 or (t!='封面' and a[3]+b[3]<5):
            st['waiting']+=1
            continue
        win,lose=(b,a) if b[0]>a[0] else (a,b)
        # Same-age exposure denominator for conversions. Never infer a sale from shares.
        left,right=(v['A'],v['B']) if a[0]>b[0] else (v['B'],v['A'])
        hurts=False
        for field in ('leads','orders'):
            # Only compare conversion counts explicitly captured at the seven-day window.
            x,y=(entry.get('sevenDay',{}).get(field) for entry in (left,right))
            if num(x) and num(y) and x+y>=5:
                wx=left['windows']['168']['views'];wy=right['windows']['168']['views']
                if y and x/wx<.8*y/wy:hurts=True
        if hurts or not lose[1] or win[1]<lose[1]*0.8:
            st['hold']+=1
            continue
        st['count']+=1;st['diff'].append(b[0]-a[0]);st['issues'].append(v['A']['issue'])
    ruleset={}
    for k,s in stats.items():
        if s['count']<3 or len(set(s['issues']))<2 or s['hold']:continue
        for sign in (1,-1):
            if statistics.median(s['diff'])*sign>0 and sum(n*sign>0 for n in s['diff'])*3>=2*s['count']:
                ruleset[k]='B' if sign==1 else 'A'
    return stats,ruleset

def focus_topics(rows):
    # Keep format, outcome denominator and week of observation consistent.
    advice={}
    for kind in ('xhs','wxpic','wx'):
        data=[r for r in rows if r.get('kind')==kind and not r.get('exclude') and '168' in r['windows']]
        action='collects' if kind=='xhs' else 'shares'
        def points(group):
            pts=[]
            for r in group:
                m=r['windows']['168']
                if not num(m.get('views')) or m['views']<100 or not num(m.get(action)):continue
                pts.append((m['views'],m[action],m['age'],r.get('sevenDay',{})))
            return pts
        candidates=[]
        for issue in sorted({r['issue'] for r in data}):
            a,b=[points([r for r in data if (r['issue']==issue)==same]) for same in (True,False)]
            if min(len(a),len(b))<3:continue
            med=lambda pts,i:statistics.median(p[i] for p in pts)
            if abs(med(a,2)-med(b,2))>6 or med(a,0)<med(b,0)*.8:continue
            rates=[statistics.median(p[1]/p[0] for p in pts) for pts in (a,b)]
            if sum(p[1] for p in a)<5 or rates[0]<=rates[1] or rates[0]<1.2*rates[1]:continue
            weight=0;harm=False
            for key in ('leads','orders'):
                if not all(num(p[3].get(key)) for p in a+b) or sum(p[3][key] for p in a+b)<5:continue
                x,y=[sum(p[3][key] for p in pts)/sum(p[0] for p in pts) for pts in (a,b)]
                if x<y*.8:harm=True
                if x>y:weight+=1
            if not harm:candidates.append((weight,rates[0]-rates[1],issue))
        if candidates:advice[kind]=max(candidates)[2]
    return advice

def next_action(rows,facts,stats,prefs):
    if any(x['hold'] for x in stats.values()):return '先检查表现下降的保护指标或转化率。保留原有发布量，补同题对照。'
    if prefs:return '优先尝试 '+ '、'.join(k+' '+v+'（'+TESTS[k][int(v=='B')]+'）' for k,v in prefs.items())+'。保留其他条件和反向测试。'
    ready=[x for x in rows if not x.get('exclude') and '168' in x['windows']]
    if ready:
        last=ready[-1];m=last['windows']['168']
        if last['kind']=='xhs':
            if not num(m.get('ctr')):return '逐篇点击率不足。保留封面试验，先核对可见性，比较同龄收藏和留言原数，不用观看量推算点击率。'
            if (m.get('views') or 0)>=100 and m.get('collects')==0:return '下一篇优先测试把可照用的完整示范放在第 2 页，保留原来的封面写法。'
        if last['kind']!='xhs' and (m.get('views') or 0)>=100 and m.get('shares')==0:return '复查这篇有没有明确的接收人。下一篇增加能交给店长的执行单，观察每百次阅读分享。'
        return '继续补同类型、同环节的近题对照。确认咨询和成交的来源，样本未成熟不扩大投入。'
    wx=next((x for x in facts if x['form']=='贴图'),None)
    if wx and wx['views']>0:return f"历史贴图《{wx['reach']}》有 {wx['views']} 阅读。先测试把末页改成店长交接单，比较每百次阅读的分享次数，同时检查阅读量。还没有成熟的自主稿对照。"
    return '先收集基准样本，曝光、互动、有效咨询分开核对。'

def review(rows):
    if not isinstance(rows, list):
        raise ValueError("输入应为数组")
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or row.get("kind") not in {"xhs", "wxpic", "wx"}:
            raise ValueError("缺少有效平台 kind")
        if not isinstance(row.get("issue"), str) or not row["issue"].strip():
            raise ValueError("缺少子题 issue")
        if row.get("test"):
            if row["test"] not in TESTS or row.get("variant") not in ("A", "B") or not row.get("pair"):
                raise ValueError("检查 test、variant 和 pair")
            key = (row["pair"], row["variant"])
            if key in seen:
                raise ValueError("同一组不能重复提交同一版本")
            seen.add(key)
        record = row["windows"].get("168")
        if record is not None:
            if not num(record.get("age")) or not 168 <= record["age"] < 192:
                raise ValueError("168 小时窗口的 age 必须在 168 至 192 小时之间，不含 192")
            for source in [record,row.get("sevenDay",{})]:
                for field in ("age","views","shares","collects","exposure","ctr","leads","orders"):
                    value = source.get(field)
                    if value is not None and (not num(value) or not math.isfinite(value)):
                        raise ValueError("无效指标 "+field)
    stats,prefs=compare(rows)
    return dict(stats=stats,preferences=prefs,topics=focus_topics(rows),action=next_action(rows,[],stats,prefs))


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["review"])
    parser.add_argument("file",type=Path)
    args=parser.parse_args()
    try:
        result=review(json.loads(args.file.read_text(encoding="utf-8-sig")))
    except (KeyError, TypeError, AttributeError, ValueError, OSError, OverflowError) as exc:
        parser.error("检查复盘输入和字段格式 "+str(exc))
    print(json.dumps(result, ensure_ascii=False, indent=2))
