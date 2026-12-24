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

def apply(s,action,p):
    uid=p.get('user_id');a=app.get(s.get('authors',[]),uid)
    if not authors.valid(uid):raise ValueError('用户稳定ID无效')
    if action=='user-maintain':
        note=str(p.get('note','')).strip();tags=list(dict.fromkeys(t.strip() for t in str(p.get('tags','')).split(',') if t.strip()));stage=p.get('stage','未加入跟进')
        if len(note)>3000 or len(tags)>15 or any(len(t)>30 for t in tags):raise ValueError('备注最多3000字，标签最多15个且每个30字')
        if stage not in ['未加入跟进','待核实','有需求','跟进中','已转化','不适合','停止联系']:raise ValueError('客户阶段无效')
        item=dict(note=note,tags=tags,stage=stage,updated_at=app.now());s.setdefault('user_maintenance',{})[uid]=item
        if stage=='停止联系' and 'user:'+uid in s.get('contact_followups',{}):s['contact_followups']['user:'+uid]['status']='停止联系'
        elif stage!='停止联系' and s.get('contact_followups',{}).get('user:'+uid,{}).get('status')=='停止联系':
            s['contact_followups']['user:'+uid].update(status='待跟进',at=app.now())
        # Manual notes are independent from collected nicknames and locations.
        s.setdefault('contact_records',[]).append(dict(id=app.ident('contact'),owner='user:'+uid,comment_id='',type='note',body=note,at=app.now(),source='人工维护',stage=stage,tags=tags))
        return {'maintenance':item}
    import contacts
    if action=='user-followup' and s.get('user_maintenance',{}).get(uid,{}).get('stage')=='停止联系' and p.get('status')!='停止联系':raise ValueError('用户已停止联系，请先调整客户阶段')
    if action in ['user-followup','user-response']:return contacts.apply(s,'contact-followup' if action=='user-followup' else 'contact-response',p)
    if action=='user-draft':
        contacts.ensure_contact_allowed(s,user_id=uid)
        channel=p.get('channel');body=str(p.get('body','')).strip();purpose=p.get('purpose');cid=p.get('comment_id','')
        if channel not in ['dm','comment'] or not 1<=len(body)<=500 or purpose not in contacts.PURPOSES:raise ValueError('请填写有效渠道、用途和500字以内文案')
        c=next((c for c in s['comments'] if c['id']==cid and c.get('user_id')==uid),None)
        if channel=='comment' and not c:raise ValueError('评论回复必须选择该用户的原评论')
        from urllib.parse import quote
        key=':'.join(quote(x,safe='') for x in ['lead',channel,uid if channel=='dm' else cid])
        context=str(p.get('context',''))
        if len(context)>2000:raise ValueError('补充信息最多2000字')
        d=dict(mode='lead',channel=channel,body=body,purpose=purpose,context=context,user_id=uid,comment_id=c['id'] if c else '',at=app.now())
        s.setdefault('workspace_drafts',{})[key]=d
        s.setdefault('contact_records',[]).append(dict(id=app.ident('contact'),owner='user:'+uid,comment_id=d['comment_id'],type='draft',channel=channel,purpose=purpose,body=body,at=d['at'],source='本地文案，未发送'))
        return {'draft':d,'key':key}
    raise ValueError('不支持的用户维护操作')
