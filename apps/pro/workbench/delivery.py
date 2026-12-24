"""Frozen approval and evidence contracts shared by message/publish browser jobs."""
import base64,hashlib,json,re
import app,features
KINDS={'dm':'message_drafts','publish':'contents'}
def frozen(s,j,check_contact=True):
    features.defaults(s);d=app.get(s[KINDS[j['kind']]],j['draft_id'])
    if d['status']!='approved':raise ValueError('内容没有处于已确认状态')
    if j['kind']=='dm':
        if check_contact:
            import contacts
            contacts.ensure_contact_allowed(s,user_id=j['target']['user_id'])
        if d['body']!=j['body']:raise ValueError('私信正文与确认内容不同')
        if any(r.get('channel')=='私信' and r.get('user_id')==j['target']['user_id'] for r in s['receipts']):raise ValueError('目标已有私信成功记录')
    else:
        snapshot={k:d[k] for k in j['payload']}
        h=hashlib.sha256(json.dumps(snapshot,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
        if h!=j['payload_hash']:raise ValueError('图文内容与确认快照不同')
        if any(r.get('content_id')==d['id'] for r in s['publication_receipts']):raise ValueError('已有发布成功记录')
    return d

def image_assets(s,j):
    return {'assets':[dict(id=a['id'],name=a['file'],mime=a['mime'],data=base64.b64encode((features.ASSETS/a['file']).read_bytes()).decode()) for aid in j['payload']['asset_ids'] for a in [app.get(s['assets'],aid)]]}

def action(s,j,action,p):
    if action=='assets':
        if j['kind']!='publish' or j['status']!='running':raise ValueError('不允许读取发布素材')
        frozen(s,j)
        return image_assets(s,j)
    if action=='permit-send':
        if j['status']!='running' or not s['executor']['enabled']:raise ValueError('任务当前不可发送')
        frozen(s,j)
        if p.get('account_id')!=j['account']['id']:raise ValueError('当前账号与批准账号不一致')
        if j['kind']=='dm':
            if p.get('user_id')!=j['target']['user_id'] or p.get('body')!=j['body']:raise ValueError('会话或正文与确认内容不同')
        elif p.get('payload_hash')!=j['payload_hash']:raise ValueError('图文快照不一致')
        elif not j['account'].get('public_number') or p.get('public_number')!=j['account']['public_number']:raise ValueError('创作后台账号编号与批准账号不一致')
        if j.get('send_attempted'):raise ValueError('已尝试发送，禁止重复提交')
        j.update(send_attempted=True,attempt_at=app.now(),before_ids=p.get('before_ids',[]))
        app.event(s,'记录一次发送尝试 '+j['id']);return {'permitted':True}
    if action=='result' and p.get('status')=='done':
        if j['kind']=='account':
            if not re.fullmatch(r'[a-f0-9]{24}',str(p.get('account_id',''))) or not p.get('account_name'):raise ValueError('缺少当前网页登录账号证据')
            public_number=str(p.get('public_number','')).strip()
            if public_number and not re.fullmatch(r'[A-Za-z0-9_-]{3,64}',public_number):raise ValueError('账号公开编号格式无效')
            a={'public_number':public_number,'id':p['account_id'],'name':str(p['account_name'])[:100],'verified_at':app.now(),'status':'verified'}
            old=next((x for x in s['accounts'] if x['id']==a['id']),None)
            if old:old.update(a)
            else:s['accounts'].append(a)
            s['account']={k:a[k] for k in ['id','name','public_number']}
        else:
            # A stop after a send attempt must not prevent saving its real receipt.
            d=frozen(s,j,check_contact=False)
            if not j.get('send_attempted') or p.get('account_id')!=j['account']['id'] or not p.get('evidence'):raise ValueError('缺少真实提交与账号证据')
            if j['kind']=='dm':
                if not p.get('source_id') or p['source_id'] in j.get('before_ids',[]) or p.get('user_id')!=j['target']['user_id'] or p.get('body')!=j['body']:raise ValueError('缺少新增私信的稳定ID、目标及完整正文证据')
                if any(r.get('source_id')==p['source_id'] for r in s['receipts']):raise ValueError('重复回执')
                s['receipts'].append(dict(id=app.ident('receipt'),comment_id=d['comment_id'],user_id=j['target']['user_id'],channel='私信',body=j['body'],source_id=p['source_id'],account=j['account']['name'],status='sent',at=app.now(),evidence=p['evidence']))
                app.get(s['comments'],d['comment_id'])['stage']='已联系';d['status']='sent'
            else:
                url=app.note_url(str(p.get('url','')))
                if p.get('title')!=j['payload']['title'] or p.get('payload_hash')!=j['payload_hash']:raise ValueError('发布回执与快照不一致')
                s['publication_receipts'].append(dict(id=app.ident('publication'),content_id=d['id'],url=url,title=d['title'],account=j['account'],at=app.now(),evidence=p['evidence']))
                d['status']='published';d['published_url']=url
        j.update(status='done',result=str(p.get('evidence','账号已同步')),updated_at=app.now());return {}
    raise ValueError('不支持的交付动作')
