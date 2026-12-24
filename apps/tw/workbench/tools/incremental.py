"""Incremental checks. All dates refer to the publisher's China calendar."""
from datetime import date, timedelta

METRICS=('views','likes','saves','shares','comments','exposure','followers','hearts',
         'reward_money','avgSeconds','completion_rate','fast_flip_rate','ctr')
def plan(block, today, scheduled=False):
    end=date.fromisoformat(today)
    last=block.get('checkedThrough') or block.get('when','')[:10] or today
    last=min(end,date.fromisoformat(last))
    monday=end-timedelta(days=end.weekday())
    sweep=bool(scheduled and (block.get('sweepWeek') or '')<monday.isoformat())
    start=min(last-timedelta(days=1),end-timedelta(days=30 if sweep else 7))
    if block.get('retryFrom'):
        start=min(start,date.fromisoformat(block['retryFrom']))
    return dict(start=str(start),end=today,previous=str(last),sweepWeek=str(monday) if sweep else None)

def expected(block,plan):
    ids=set(block.get('included',[]))
    return {row['agentId']:row['date'] for row in block.get('posts',[])
            if row['agentId'] in ids and plan['start']<=row['date']<=plan['end']}

def verify(payload,prior):
    """A list that stops loading must never advance the cursor or replace the full set."""
    window=payload.get('window')
    if not window:return
    known=expected(prior,window)
    rows={p['agentId']:p for p in prior.get('posts',[])}
    for r in payload['items']:
        uid=lookup(rows,dict(agentId=r['id'],date=r['published_at'][:10],title=r['title'],type=r['type'],url=r.get('url')))
        known.pop(uid,None)
    window['missing']=len(known)
    if known:
        window['covered']=False
        window['missingDates']=sorted(set(known.values()))
    # A bounded live query is never an authoritative account-wide inventory.
    payload['complete']=False

def prompt(plan):
    return f"""本轮{('每周复核' if plan['sweepWeek'] else '增量同步')}。按发表日期从新到旧检查 {plan['start']} 至今的全部公开作品，包括起始日当天及同日多条。先看最新列表，未到起始日之前就继续翻页或滚动，不逐条进详情。见到第一条早于起始日的非置顶公开作品时，额外返回该条用于核对边界，随即停止。若区间没有作品，仍只返回最近一条公开作品。不要补全其余旧作品，不打开下载或保存框。最多返回80条。出现“正在加载中”、滚动不动、只有首屏或仅10条且未越界时，均不代表到达末尾，必须继续核对，无法继续就返回covered=false。只在确实到列表末尾或越过起始日期时把covered设为true，无法继续则设为false。"""

def apply_window(payload,plan,reported):
    items=payload['items']
    older=[r for r in items if r['published_at']<plan['start']]
    window=[r for r in items if r['published_at']>=plan['start']]
    verified=(payload['complete'] or reported is True or (older and reported is None))
    # Keep a single real observation as proof, even for a dormant account.
    payload['items']=window or [max(items,key=lambda r:r['published_at'])]
    payload['window']={**plan,'covered':bool(verified and not payload.get('skipped')),
                       'anchorOnly':not window,'scanned':len(items)}
    if len(payload['items'])<len(items) or payload.get('skipped'):payload['complete']=False
    return payload

def same_key(p):
    return (p.get('date'),p.get('title'),p.get('type'))

def local(uid):
    return not uid or str(uid).startswith('local-')

def lookup(rows,new):
    """Never conflate different known platform IDs on a title match."""
    uid=new.get('agentId')
    if uid in rows:
        stored=rows[uid].get('url')
        if local(uid) and stored and new.get('url') and stored!=new['url']:
            raise ValueError('同名作品需要平台标识')
        return uid
    url=new.get('url')
    if url:
        matches=[k for k,p in rows.items() if p.get('url')==url and (local(k) or local(uid))]
        if len(matches)==1:return matches[0]
    matches=[k for k,p in rows.items() if same_key(p)==same_key(new) and
             (local(k) or local(uid)) and not (url and p.get('url') and p['url']!=url)]
    if len(matches)>1:raise ValueError('同名作品需要平台标识')
    return matches[0] if matches else None

def reconcile(prior,records,hidden,when,window):
    rows={p['agentId']:p for p in prior.get('posts',[])}
    visible=set(prior.get('included',rows))
    included=[]
    changes=[]
    seen=set()
    stats=dict(added=0,updated=0,unchanged=0,removed=0,viewsDelta=0,compared=0)
    for r in records:
        oldid=lookup(rows,r)
        uid=r['agentId']
        if oldid and local(uid):
            uid=oldid
            r={**r,'agentId':uid}
        if uid in seen:raise ValueError('重复作品标识')
        seen.add(uid)
        included.append(uid)
        prev=rows.get(oldid,{})
        if oldid and oldid!=uid:
            del rows[oldid]
            visible.discard(oldid)
        merged={**prev,**{k:v for k,v in r.items() if v is not None and v!=''}}
        if not prev:merged={**r,**merged}
        diff={k:[prev.get(k),merged[k]] for k in (*METRICS,'title','type','date','url','agentId')
              if merged.get(k) not in (None,'') and merged[k]!=prev.get(k)}
        kind='added' if not prev else 'updated' if diff or oldid not in visible else 'unchanged'
        stats[kind]+=1
        if prev.get('views') is not None and r.get('views') is not None:
            stats['viewsDelta']+=r['views']-prev['views']
            stats['compared']+=1
        if kind!='unchanged':
            changes.append(dict(id=uid,title=r['title'],action=kind,fields=diff))
        rows[uid]=merged
    for uid in hidden-seen:
        old=rows.pop(uid,None)
        if old:
            stats['removed']+=1
            changes.append(dict(id=uid,title=old['title'],action='removed'))
    cursor={k:prior[k] for k in ('checkedThrough','sweepWeek','retryFrom') if k in prior}
    if window:
        if window['covered']:
            cursor.update(checkedThrough=window['end'])
            cursor.pop('retryFrom',None)
            if window.get('sweepWeek'):cursor['sweepWeek']=window['sweepWeek']
        else:
            cursor.update(checkedThrough=window['previous'],retryFrom=window['start'])
    return rows,included,dict(when=when,stats=stats,window=window,changes=changes),cursor


