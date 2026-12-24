"""Local evidence and user maintenance. Never creates browser jobs."""
import hashlib,json
import app,authors

def merge(target, incoming):
    # A missing/empty DOM reading is not evidence that a historical value was deleted.
    for k,v in incoming.items():
        if v is not None and v!='' and v!=[]:target[k]=v
    return target

def track(item,at):
    from datetime import datetime
    def epoch(v):
        if 'T' not in str(v) and ' ' not in str(v):return None
        try:return datetime.fromisoformat(str(v).replace('Z','+00:00')).timestamp()
        except (TypeError,ValueError):return None
    first=item.get('first_seen_at','')
    if epoch(first) is not None and epoch(at) is not None and epoch(at)<epoch(first):item['first_seen_at']=at
    values=[v for v in [item.get('last_observed_at'),item.get('collected_at'),item.get('search_at'),at] if epoch(v) is not None]
    if values:item['last_observed_at']=max(values,key=epoch)

def observation_time(item,at):
    """Unknown legacy first dates stay unknown; valid clocks never move backwards."""
    item.setdefault('first_seen_at',at)
    track(item,at)
    return item.get('last_observed_at',at)

def older_observation(item,at):
    from datetime import datetime
    previous=str(item.get('last_observed_at') or item.get('collected_at'))
    # A date without a time is not a midnight observation; do not invent ordering.
    if not any(c in str(at) for c in ['T',' ']) or not any(c in previous for c in ['T',' ']):return False
    try:return datetime.fromisoformat(str(at).replace('Z','+00:00')).timestamp()<datetime.fromisoformat(previous.replace('Z','+00:00')).timestamp()
    except (ValueError,TypeError):return False

def observation(s,kind,item,at,job=None):
    fields=['text','title','author','author_id','user','user_id','parent_source_id','post_region','comment_region','published_at','displayed_time','image_urls']
    value={k:item[k] for k in fields if k in item}
    signature=hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    rows=s.setdefault('entity_observations',{}).setdefault(kind+':'+item['id'],[])
    if not rows or rows[-1]['signature']!=signature or rows[-1]['job_id']!=(job or {}).get('id',''):
        rows.append(dict(observed_at=at,job_id=(job or {}).get('id',''),signature=signature,value=value))

def source(s,kind,item,job=None,at=''):
    key=kind+':'+item['id'];rows=s.setdefault('entity_sources',{}).setdefault(key,[]);j=job or {}
    # Reply verification is not a collection source.
    if j and j.get('kind') not in ['search','collect']:return
    parent=next((x for x in s.get('jobs',[]) if x['id']==j.get('search_job_id')), {})
    token=j.get('id','legacy')
    edge=next((x for x in rows if x['job_id']==token),None)
    if edge:
        for k,value in [('sort',j.get('sort') or parent.get('sort','')),('note_type',j.get('note_type') or parent.get('note_type','')),('query',j.get('task_label') or parent.get('value',''))]:
            if not edge.get(k) and value:edge[k]=value
        if at:
            clock={'first_seen_at':edge.get('first_observed_at',''),'last_observed_at':edge.get('last_observed_at','')}
            observation_time(clock,at)
            edge.update(first_observed_at=clock['first_seen_at'],last_observed_at=clock['last_observed_at'])
        return
    rows.append(dict(job_id=token,batch_id=j.get('collection_batch_id',''),kind='图文读取' if j.get('detail_only') else j.get('kind','历史本地记录'),search_job_id=j.get('search_job_id',''),query=j.get('task_label') or parent.get('value') or (j.get('value','') if j.get('kind')=='search' else ''),sort=j.get('sort') or parent.get('sort',''),note_type=j.get('note_type') or parent.get('note_type',''),publish_time=j.get('publish_time') or parent.get('publish_time',''),recommendation=j.get('recommendation') or parent.get('recommendation',''),first_observed_at=at,last_observed_at=at,note_id=item.get('note_id') or item['id']))

def migrate(s):
    if s.get('user_foundation_version')==4:return
    jobs={j['id']:j for j in s.get('jobs',[])}
    for n in s.get('notes',[]):
        authors.touch(s,n.get('author_id'),'','发帖人',n['id'])
        linked=[j for j in jobs.values() if n['id'] in j.get('note_ids',[]) and j['kind'] in ['search','collect']]
        if not linked:source(s,'note',n,at=n.get('collected_at') or n.get('search_at',''))
        for j in linked:source(s,'note',n,j) # Task creation time must not become an observation time.
    for c in s.get('comments',[]):
        authors.touch(s,c.get('user_id'),'','评论人',c.get('note_id',''),c['id'])
        linked=[j for j in jobs.values() if j.get('kind')=='collect' and (j['id'] in c.get('collection_job_ids',[]) or c['id'] in j.get('comment_ids',[]))]
        if not linked:source(s,'comment',c,at=c.get('collected_at',''))
        for j in linked:
            existing=any(x['job_id']==j['id'] for x in s.get('entity_sources',{}).get('comment:'+c['id'],[]))
            source(s,'comment',c,j,at=c.get('collected_at','') if len(linked)==1 and not existing else '')
    s.setdefault('user_maintenance',{});s['user_foundation_version']=4
