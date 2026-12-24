"""Local authenticated queue bridge. The extension operates visible DOM only."""
import hashlib
import hmac
import json
import secrets
import time
import app

def version_at_least(value,minimum):
    import re
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+",str(value or "")):return False
    return tuple(map(int,value.split(".")))>=tuple(map(int,minimum.split(".")))



def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def snapshot(s, j):
    out = dict(j)
    if j['kind']=='collect':
        import collection_schema
        out['collected_comments']=[dict(c,source_id=collection_schema.source_id(c)) for c in s.get('comments',[]) if c['id'] in j.get('comment_ids',[])]
    if j['kind'] in ['dm','publish']:
        import delivery
        delivery.frozen(s,j)
    if j['kind'] == 'reply':
        d = app.get(s['drafts'], j['draft_id'])
        c = app.get(s['comments'], j['value'])
        if d['status'] != 'approved' or d['body'] != j['body']:
            raise ValueError('批准正文不一致')
        if any(r['comment_id'] == c['id'] and r['status'] == 'sent' for r in s['receipts']):
            raise ValueError('目标已有发送记录')
        out.update(target=j['target'], note=app.get(s['notes'], c['note_id']))
    return out


def defaults(s):
    s.setdefault('executor', {'enabled': False, 'last_seen': 0})
    s.setdefault('account', {'name': '未同步账号', 'id': ''})


def public(s):
    s = json.loads(json.dumps(s))
    defaults(s)
    e = s['executor']
    s['executor'] = {k: v for k, v in e.items() if k not in ['token_hash', 'pair_hash', 'pair_until']}
    s['executor']['connected'] = time.time() - e.get('last_seen', 0) < 50
    for j in s['jobs']:
        j.pop('lease', None)
    return s


def local(s, action, p):
    defaults(s)
    e = s['executor']
    if action == 'collection-pause':
        for j in s['jobs']:
            if j['kind']=='collect' and not j.get('detail_only') and j['status'] in ['queued','running']:
                j.update(status='paused',result='采集队列已暂停，保留检查点')
        return {}
    if action == 'collection-start':
        if any(j['kind']=='collect' and j['status']=='verification' for j in s['jobs']):
            raise ValueError('请先处理验证码任务，再开始下一轮')
        if any(j['kind']=='collect' and j['status'] in ['running','queued'] for j in s['jobs']):
            raise ValueError('已有采集轮次，请等待或暂停')
        rows=[j for j in s['jobs'] if j['kind']=='collect' and not j.get('detail_only') and j['status']=='waiting'][:5]
        if not rows:raise ValueError('待采集列表为空')
        batch_id, started_at = app.ident('batch'), app.now()
        for j in rows:
            # Resumed jobs keep their original batch and accumulated comments.
            j.setdefault('collection_batch_id', batch_id)
            j.setdefault('collection_batch_at', started_at)
            j.update(status='queued',result='本轮待执行',comment_limit=min(2000 if j.get('collection_mode')=='research' else 50,j.get('comment_limit',50)),interval=max(3,j.get('interval',3)))
        return {'count':len(rows)}
    if action == 'pair-code':
        code = secrets.token_urlsafe(16)
        e.update(pair_hash=digest(code), pair_until=time.time()+600)
        return {'code': code}
    if action == 'executor-toggle':
        e['enabled'] = p.get('enabled') is True
        return {}
    if action in ['pause', 'resume', 'stop']:
        j = app.get(s['jobs'], p['id'])
        if j['status'] in ['done', 'cancelled']:
            raise ValueError('任务已经结束')
        if action == 'resume':
            if j['status'] not in ['paused', 'verification', 'failed', 'uncertain', 'partial']:
                raise ValueError('该任务不能恢复')
            j.update(status='waiting' if j['kind']=='collect' and not j.get('detail_only') else 'queued', result='已回到待采集列表' if j['kind']=='collect' and not j.get('detail_only') else '从检查点恢复；已尝试发送的任务仅核对结果，不再点击发送')
            j.pop('lease', None)
        elif action == 'pause':
            j.update(status='paused', result='用户暂停；保留已采集数据与检查点')
        else:
            if j.get('send_attempted'):
                j.update(status='uncertain', result='已停止；存在发送尝试，须核对结果，禁止重发')
            else:
                j.update(status='cancelled', result='用户停止')
                if j.get('draft_id'):
                    app.get(s[{'reply':'drafts','dm':'message_drafts','publish':'contents'}[j['kind']]], j['draft_id'])['status'] = 'draft'
        app.event(s, f'任务 {j["id"]}：{j["status"]}')
        return {}
    raise ValueError('未知执行器操作')


def authenticate(s, token):
    defaults(s)
    if not token or not hmac.compare_digest(s['executor'].get('token_hash', ''), digest(token)):
        raise ValueError('执行器未配对')


def bridge(s, action, p, token):
    import worker,features
    features.defaults(s)
    e = s['executor']
    if action == 'pair':
        if time.time() > e.get('pair_until', 0) or not hmac.compare_digest(e.get('pair_hash', ''), digest(str(p.get('code', '')))):
            raise ValueError('配对码无效或已过期')
        value = secrets.token_urlsafe(32)
        e.update(token_hash=digest(value), extension_id=p['extension_id'], last_seen=time.time())
        e.pop('pair_hash', None); e.pop('pair_until', None)
        return {'token': value}
    authenticate(s, token)
    e['last_seen'] = time.time()
    if action == 'status':
        e['version']=str(p.get('version',e.get('version','0.1.0')))
        return {'enabled':bool(e['enabled'])}
    if action == 'claim':
        e['version']=str(p.get('version','0.1.0'))
        # No implicit replay of interrupted sends. Stale read jobs can be explicitly resumed.
        for j in s['jobs']:
            if j['status'] == 'running':
                if time.time()-j.get('heartbeat', 0) > 90:
                    j.update(status='uncertain' if j.get('send_attempted') else 'paused', result='执行器连接中断，检查点已保存，请恢复')
                else:
                    return {'job': None}
        if not e['enabled']:
            return {'job': None}
        allowed=['search','collect','reply','account','dm','publish'] if version_at_least(e.get('version'), '0.2.0') else ['search','collect','reply']
        if version_at_least(e.get('version'), '0.3.7'):allowed.append('author')
        j = next((j for j in s['jobs'] if j['status'] == 'queued' and (not j.get('author_region') or version_at_least(e.get('version'), '0.3.6')) and (not j.get('search_ui_version') or version_at_least(e.get('version'),'0.5.4')) and j['kind'] in allowed and (not j.get('manual_analysis') or version_at_least(e.get('version'), '0.3.8')) and (j['kind']!='collect' or j.get('detail_only') or time.time()>=s.get('collection_next_at',0)) and (not j.get('detail_only') or version_at_least(e.get('version'), '0.3.1')) and (not j.get('search_only') or version_at_least(e.get('version'), '0.3.0'))), None)
        if not j:
            return {'job': None}
        if j['kind'] == 'reply' and not j.get('target'):
            j.update(status='failed', result='旧任务缺少锁定账号与目标，请重新审核')
            return {'job': None}
        out = snapshot(s, j)
        j.update(status='running', lease=secrets.token_urlsafe(24), heartbeat=time.time(), result='浏览器正在执行')
        out.update(j)
        return {'job': out}
    j = app.get(s['jobs'], p.get('job_id'))
    if not p.get('lease') or not hmac.compare_digest(j.get('lease',''), p['lease']):
        # Let an obsolete page stop cleanly without modifying the newer job.
        if action == 'heartbeat':
            return {'status': 'superseded', 'enabled': False}
        if action == 'result' and p.get('status') in ['paused','failed','verification','uncertain']:
            return {'ignored': True}
        raise ValueError('执行租约已失效')
    if action == 'result' and j['status'] == 'cancelled' and p.get('status') != 'done':
        return {'ignored': True}
    if action in ['author-cache','author-profile']:
        import authors
        if j['kind'] not in ['search','author'] or j['status']!='running' or not e['enabled']:raise ValueError('非运行中作者任务')
        authors.backfill(s)
        if action=='author-cache':
            a=authors.touch(s,p.get('id'),p.get('name'),'发帖人' if j['kind']=='search' else '')
            return {'profile':a if authors.cached(a) else None}
        expected=j['value'] if j['kind']=='author' else (j.get('checkpoint',{}).get('candidates') or [{}])[j.get('checkpoint',{}).get('index',0)].get('author_id')
        if p.get('id')!=expected:raise ValueError('作者资料与任务目标不符')
        a=authors.profile(s,p);j['profile_saved']=True
        return {'profile':a}
    if action == 'heartbeat':
        j['heartbeat'] = time.time()
        return {'status': j['status'], 'enabled': e['enabled']}
    if action == 'checkpoint':
        if j['status'] not in ['running', 'paused']:
            raise ValueError('任务已停止')
        if 'search_suggestions' in p:
            if j['kind']!='search' or p.get('search_context',{}).get('query')!=j['value']:raise ValueError('推荐词与搜索任务不符')
            terms=p['search_suggestions']
            if not isinstance(terms,list) or len(terms)>60 or any(not isinstance(t,str) or not t.strip() or len(t)>80 or any(c in t for c in '<>\r\n') for t in terms):raise ValueError('网页推荐词格式无效')
            ctx=p['search_context']
            if ctx.get('selected_term','综合')!=j.get('recommendation','综合'):raise ValueError('网页推荐词选中状态与任务不符')
            if ctx.get('publish_time','不限')!=j.get('publish_time','不限'):raise ValueError('网页发布时间筛选与任务不符')
            j.update(search_suggestions=list(dict.fromkeys(terms)),search_suggestions_status='ready' if terms else 'empty',search_context={k:ctx.get(k) for k in ['query','selected_term','publish_time','sort','note_type','observed_at','previous_card_ids']},search_suggestions_at=app.now())
        if 'search_results' in p:
            if j['kind']!='search':raise ValueError('只有搜索任务可以回写作品列表')
            worker.import_search(s,p['search_results'],j)
        if p.get('detail'):
            if not j.get('detail_only'):raise ValueError('非图文详情任务')
            worker.import_detail(s,p['detail'],j)
        batch = p.get('batch')
        if batch:
            if j['kind'] not in ['search','collect']:raise ValueError('发送核验不得写入采集批次')
            worker.import_notes(s, batch, j)
            j['note_ids']=list(dict.fromkeys(j.get('note_ids',[])+[n['id'] for n in batch['notes']]))
        j['checkpoint'] = p.get('checkpoint', {})
        j['result'] = str(p.get('evidence', '采集中'))[:2000]
        j['heartbeat'] = time.time()
        return {}
    if j['kind'] in ['dm','publish','account'] and (action in ['permit-send','assets'] or (action=='result' and p.get('status')=='done')):
        import delivery
        if j['status'] in ['done','cancelled']:raise ValueError('任务已结束')
        return delivery.action(s,j,action,p)
    if action == 'permit-send':
        if j['kind'] != 'reply' or j['status'] != 'running' or not e['enabled']:
            raise ValueError('任务未处于可发送状态')
        snapshot(s, j)
        t = j['target']
        if p.get('account_id') != j['account']['id'] or p.get('target_id') != t['source_id'] or p.get('user_id') != t['user_id'] or p.get('text') != t['text'] or p.get('body') != j['body']:
            raise ValueError('账号、目标或正文不一致')
        if j.get('send_attempted'):
            raise ValueError('已发放发送许可，只允许检查结果，禁止再次发送')
        j['send_attempted'] = True
        j['attempt_at'] = app.now()
        j['before_ids'] = p.get('before_ids', [])
        app.event(s, '已记录一次发送尝试 '+j['id'])
        return {'permitted': True}
    if action == 'result':
        status = p['status']
        if status not in ['done', 'verification', 'failed', 'uncertain', 'paused']:
            raise ValueError('无效结果')
        if j['status'] in ['done', 'cancelled']:
            raise ValueError('任务已结束')
        if status=='done' and j['kind']=='author':
            a=app.get(s.get('authors',[]),j['value'])
            if not j.get('profile_saved'):raise ValueError('作者资料尚未回写，不能标记完成')
        if status == 'done' and j['kind'] == 'reply':
            if not j.get('send_attempted') or p.get('account_id') != j['account']['id'] or p.get('parent_id') != j['target']['source_id'] or p.get('body') != j['body'] or p.get('source_id') in j.get('before_ids', []):
                raise ValueError('缺少新回复的准确账号、正文和目标证据')
            worker.result(s, {**p, 'account': j['account']['name']})
        else:
            if not p.get('evidence'):
                raise ValueError('必须提供实际执行结果')
            j.update(status=status, result=str(p['evidence'])[:4000], updated_at=app.now())
            if j['kind']=='author' and status!='done':
                a=app.get(s.get('authors',[]),j['value']);a.update(status=status,error=str(p['evidence'])[:500])
            if status=='done' and j['kind'] in ['search','collect'] and not j.get('search_only') and not j.get('detail_only') and j.get('note_ids'):
                j['analysis_status']='awaiting_review' if j.get('manual_analysis') else 'pending'
                notes=[app.get(s['notes'],nid) for nid in j['note_ids']]
                if any(not n.get('complete') for n in notes):
                    j['status']='partial'
                    j['result']='本轮部分采集：'+'；'.join(f"{n['title']} {n['collected_count']}/{n.get('displayed_count','未知')} 条" for n in notes)+'。可恢复补采，尚未读取全部评论。'
            # Author enrichment is explicit; completion never silently queues profile visits.
            if j['kind']=='author' and status=='failed':
                import authors
                authors.location(s,j['value'],'主页',j['value'],'','采集失败',app.now(),j['id'])
            if j['kind']=='collect' and not j.get('detail_only'):
                s['collection_next_at']=time.time()+60
                if status in ['verification','failed','uncertain']:
                    for pending in s['jobs']:
                        if pending['kind']=='collect' and not pending.get('detail_only') and pending['status']=='queued':
                            pending.update(status='paused',result='上一项异常，整轮暂停；请检查后恢复')
            if status=='done' and j['kind']=='collect':
                import collection_schema
                collection_schema.queue_profiles(s,j)
            app.event(s, '任务 '+j['id']+'：'+j['result'])
        return {}
    raise ValueError('未知桥接操作')


def transact(action, p, token):
    with app.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        s = json.loads(c.execute('SELECT value FROM state WHERE id=1').fetchone()[0])
        out = bridge(s, action, p, token)
        app.save(c, s)
    return out
