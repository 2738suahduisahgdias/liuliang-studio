"""Local Xiaohongshu workbench. Browser jobs are executed by Codex, not this server."""
import argparse
import base64
import csv
import io
import json
import hashlib
import mimetypes
import re
import sqlite3
import subprocess
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote
from uuid import uuid4

ROOT = Path(__file__).resolve().parent
DB = ROOT / 'data' / 'workbench.sqlite3'
EXTENSION_DOWNLOADS = {'/downloads/xhs-extension.zip', '/插件下载/xhs-extension.zip'}

def now():
    return datetime.now().astimezone().isoformat(timespec='seconds')

def ident(prefix):
    return prefix + '_' + uuid4().hex[:12]

def connect():
    DB.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB, timeout=15)
    c.execute('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, value TEXT NOT NULL)')
    return c

def read():
    with connect() as c:
        row = c.execute('SELECT value FROM state WHERE id=1').fetchone()
    return json.loads(row[0]) if row else None

def save(c, s):
    import work_archive
    work_archive.flush(c,s)
    # Heartbeats change connection freshness, not the business revision.
    view={**s,'executor':{k:v for k,v in s.get('executor',{}).items() if k not in ['last_seen','token_hash','pair_hash','pair_until']},
          'jobs':[{k:v for k,v in j.items() if k not in ['heartbeat','lease']} for j in s.get('jobs',[])]}
    revision=hashlib.sha256(json.dumps(view,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    c.execute('CREATE TABLE IF NOT EXISTS state_meta (id INTEGER PRIMARY KEY, revision TEXT NOT NULL, connection TEXT NOT NULL)')
    connection={k:v for k,v in s.get('executor',{}).items() if k in ['enabled','last_seen','version']}
    previous=c.execute('SELECT connection FROM state_meta WHERE id=1').fetchone()
    if previous:
        meta=json.loads(previous[0])
        if meta.get('last_seen',0)>connection.get('last_seen',0):
            connection.update({k:v for k,v in meta.items() if k in ('last_seen','version')})
    c.execute('INSERT OR REPLACE INTO state_meta VALUES (1,?,?)',(revision,json.dumps(connection)))
    c.execute('INSERT INTO state VALUES (1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value', (json.dumps(s, ensure_ascii=False),))

def classify(text, is_author=False):
    # Only classify the reply itself. Author status alone is not evidence of intent.
    text = re.sub(r'^回复\s*[^:：\n]{1,60}[:：]\s*', '', (text or '').strip())
    if re.search(r'(?:我们家|我家店|本店|我们店)(?:呀|啊|还有|提供|可以|欢迎|有活动|可约)|(?:来|试试|看看)我们(?:家|店)|我们每家店|欢迎.{0,8}再来体验', text):
        return '服务提供方', '出现自荐或介绍自家服务的表达，需确认身份。'
    if re.search(r'^(?:请问)?(?:在哪里|在哪儿|在哪|店名|地址)[呀啊呢吗？?\s]*$|(?:点餐|自助|包间|大厅|预约|到店).{0,12}还是.{1,15}', text):
        return '待核实需求', '询问地点或服务方式，需核实上下文及是否已有答复。'
    if re.search(r'(?:是|有|包含|包括|可以做|能做).{0,8}(?:按摩|推拿|足疗|精油|全身|肩颈|护理|spa)(?:的)?(?:吗|么|嘛|[?？])', text, re.I):
        return '待核实需求', '询问具体服务范围，需核实是否有消费计划。'
    if re.search(r'哪(?:家|个店|一家|家店).{0,10}(?:环境好|好一点|好点|靠谱|推荐|好[吗呀啊？?]|好$)|(?:怎么|如何)(?:预约|预订|收费)|(?:具体地址|店名|地址)(?:是|在)?(?:哪里|哪儿|什么|在哪|叫啥)|求(?:个|一下)?(?:店名|地址|推荐)|(?:多少钱|什么价位|人均多少)[呀啊呢吗？?\s]*$', text):
        return '待核实需求', '询问选店、位置、价格或预约，需结合原笔记核实服务和时效。'
    if any(w in text for w in ['需要代运营', '求推荐', '找用户运营', '有专业运营商的吗']):
        return '待核实需求', '出现找服务或询问服务的表达，需要结合上下文核实。'
    if any(w in text for w in ['专业团队', '代运营', '有案例', '投流', '滴滴', '运营团队', '可以聊聊', '可以承接', '私我', '一代', '有推广', '成功账号', '获客我们', '价格划算', '可分享', '推荐杭州', '有家装合作客户']):
        return '服务提供方', '主要在介绍或推销自己的服务，暂不作为客户优先跟进。'
    return '待判断', '单条文字不足以判断购买需求。'

def init():
    if read() is not None:
        import authors
        with connect() as c:
            c.execute('BEGIN IMMEDIATE')
            s=json.loads(c.execute('SELECT value FROM state WHERE id=1').fetchone()[0]);authors.backfill(s);authors.migrate_locations(s);__import__('foundation').migrate(s);__import__('note_counts').migrate_metrics(s);save(c,s)
        return
    s=dict(version=1, profile=dict(service='', audience='', region='', confirmed=False),
           notes=[], comments=[], drafts=[], jobs=[], receipts=[], events=[],
           account={'name':'未同步账号','id':''}, executor={'enabled':False,'last_seen':0})
    with connect() as c:
        save(c,s)

def note_url(value):
    u=urlparse(value)
    if u.scheme != 'https' or not (u.hostname=='xiaohongshu.com' or (u.hostname or '').endswith('.xiaohongshu.com')):
        raise ValueError('请粘贴 https 的小红书笔记链接。')
    if not re.search(r'/(explore|discovery/item|search_result(?:_ai)?)/[0-9a-f]{24}',u.path):
            raise ValueError('请提供完整笔记详情链接。')
    return value

def get(items, key):
    item=next((x for x in items if x['id']==key),None)
    if item is None:
        raise ValueError('记录不存在。')
    return item

def event(s, text):
    s['events'].append(dict(at=now(),text=text))
    s['events']=s['events'][-200:]

def apply(s, action, p):
    if action in ['clone-video-document','clone-start','clone-retry','clone-stop','draft-batch','draft-batch-stop','draft-send']:
        import draft_center
        return draft_center.local(s,action,p)
    if action=='collection-foundation':
        import collection_schema
        return collection_schema.start(s,p)
    if action in ['user-maintain','user-followup','user-response','user-draft']:
        import foundation
        return foundation.apply(s,action,p)
    if action in ['contact-response','contact-followup']:
        import contacts
        return contacts.apply(s,action,p)
    if action.startswith('authors-'):
        import authors
        return authors.local(s,action,p)
    if action in ['pair-code','executor-toggle','pause','resume','stop','collection-start','collection-pause']:
        import executor
        return executor.local(s,action,p)
    if action=='job':
        kind=p.get('kind')
        if kind not in ['search','collect']:
            raise ValueError('不支持的任务类型。')
        value=str(p.get('value','')).strip()
        if not value or len(value)>2000:
            raise ValueError('请填写有效关键词或笔记链接。')
        limit=int(p.get('limit',3))
        if limit<1 or (kind=='collect' and limit>20):
            raise ValueError('请填写有效的作品篇数。')
        detail_only = kind == 'collect' and p.get('detail_only') is True
        if kind == 'collect':
            note_url(value)
        for existing in s['jobs']:
            if existing['status'] not in ('waiting','queued','running','verification','paused'):
                continue
            if existing['kind'] != kind or existing['value'] != value:
                continue
            if kind == 'collect':
                if existing.get('video_clone_only') or bool(existing.get('detail_only')) != detail_only:
                    continue
                if detail_only:
                    return {'job_id': existing['id']}
                raise ValueError('这篇作品已有评论采集任务，请在待采集队列或任务记录查看。')
            filters = [('recommendation','综合'),('publish_time','不限'),('sort','综合'),('note_type','全部')]
            if all(existing.get(k,default)==p.get(k,default) for k,default in filters):
                raise ValueError('同一任务已在队列中。')
        comment_limit=int(p.get('comment_limit',50 if kind=='collect' else 300))
        if not 1<=comment_limit<=2000:
            raise ValueError('每篇评论上限请输入 1 至 2000 条。')
        job=dict(id=ident('job'),kind=kind,value=value,limit=limit,status='queued',at=now(),result='等待浏览器执行器',comment_limit=comment_limit)
        sort=p.get('sort','综合');note_type=p.get('note_type','全部');interval=float(p.get('interval',1.2))
        if sort not in ['综合','最新','最多点赞','最多评论','最多收藏'] or note_type not in ['全部','图文','视频'] or not 1<=interval<=30:raise ValueError('搜索筛选或间隔无效')
        publish_time=p.get('publish_time','不限')
        if publish_time not in ['不限','一天内','一周内','半年内']:raise ValueError('发布时间筛选无效')
        author_region=str(p.get('author_region','')).strip()
        if len(author_region)>20 or any(c in author_region for c in '<>\r\n'):raise ValueError('作者IP属地格式无效')
        job.update(sort=sort,note_type=note_type,publish_time=publish_time,interval=interval,author_region=author_region)
        if kind=='search':
            job['search_only']=True
            job['search_ui_version']=2
            term=str(p.get('recommendation','综合')).strip()
            if not term or len(term)>80 or any(c in term for c in '<>\r\n'):raise ValueError('搜索推荐词无效')
            if term!='综合':
                parent=get(s['jobs'],p.get('search_parent_id'))
                if parent.get('kind')!='search' or parent.get('value')!=value or term not in parent.get('search_suggestions',[]):raise ValueError('推荐词不属于这次真实搜索，请刷新推荐列表')
                job['search_parent_id']=parent['id']
            job['recommendation']=term

        if p.get('workspace_mode') in ('lead','brand'):job['workspace_mode']=p['workspace_mode']
        if detail_only:job['detail_only']=True
        if kind=='collect':
            parent=next((x for x in s['jobs'] if x['id']==p.get('search_job_id') and x['kind']=='search'),None)
            if parent and parent.get('workspace_mode'):job['workspace_mode']=parent['workspace_mode']
            job.update(search_job_id=parent['id'] if parent else '',task_label=parent['value'] if parent else '单篇采集',task_instruction=str(p.get('task_instruction',''))[:3000],manual_analysis=True)
        if kind=='collect' and not job.get('detail_only'):
            job.update(status='waiting',result='已加入待采集列表；点击开始本轮后执行',interval=max(3,job['interval']))
        s['jobs'].append(job)
        event(s,'新建任务 '+job['id'])
        return {'job_id':job['id']}
    elif action=='workspace-draft':
        c = get(s['comments'],p.get('comment_id'))
        import contacts
        contacts.ensure_contact_allowed(s,c)
        mode, channel = p.get('mode'), p.get('channel')
        purpose, body = str(p.get('purpose','')).strip(), str(p.get('body','')).strip()
        context=str(p.get('context',''))
        if len(context)>2000:raise ValueError('补充信息最多2000字')
        if mode not in ('lead','brand') or channel not in ('comment','dm') or not 1<=len(body)<=500 or not 1<=len(purpose)<=80:
            raise ValueError('请填写 1 至 500 字的文案并选择用途。')
        from urllib.parse import quote
        target = c.get('user_id') or c['id'] if channel=='dm' else c['id']
        key = ':'.join(quote(x,safe='') for x in (mode,channel,target))
        drafts = s.setdefault('workspace_drafts',{})
        original = drafts.get(key,{})
        drafts[key] = dict(mode=mode,channel=channel,purpose=purpose,context=context,body=body,
                           comment_id=c['id'],at=now())
        import contacts
        s.setdefault('contact_records',[]).append(dict(id=ident('contact'),owner=contacts.identity(c),comment_id=c['id'],type='draft',channel=channel,purpose=purpose,body=body,at=now(),source='本地文案，未发送'))
        return {'draft':drafts[key], 'key':key}
    elif action=='lead':
        item=get(s['comments'],p.get('id'))
        if p.get('stage') not in ['未跟进','待确认','已联系','不适合','待后续']:
            raise ValueError('无效状态。')
        item['stage']=p['stage']
    elif action=='draft':
        item=get(s['comments'],p.get('comment_id'))
        import contacts
        contacts.ensure_contact_allowed(s,item)
        if any(r['comment_id']==item['id'] and r['status']=='sent' for r in s['receipts']):
            raise ValueError('这条评论已有成功发送记录；请等待对方回复，避免重复触达。')
        existing=next((d for d in s['drafts'] if d['comment_id']==item['id'] and d['status'] in ['draft','approved']),None)
        if existing:
            return {'draft_id':existing['id']}
        text=item['text'][:120]
        body=f'你好，看到你提到“{text}”，想了解一下你目前最想解决的具体问题是什么？'
        if item['category']=='服务提供方':
            body='你好，看到你在分享运营服务，想了解一下你们目前服务客户时，有哪些重复工作比较耗时间？'
        if item['category']=='待判断':
            body='你好，想确认一下，你目前是在找相关服务，还是提供相关服务呢？'
        draft=dict(id=ident('draft'),comment_id=item['id'],body=body,status='draft',at=now(),method='基于原文的规则草稿，可修改；未使用AI接口')
        s['drafts'].append(draft)
        item['stage']='待确认'
        event(s,'已生成待审核草稿 '+draft['id'])
        return {'draft_id':draft['id']}
    elif action in ['save-draft','approve']:
        d=get(s['drafts'],p.get('id'))
        import contacts
        contacts.ensure_contact_allowed(s,get(s['comments'],d['comment_id']))
        if d['status']!='draft':
            raise ValueError('已确认或已完成的草稿不能修改；请先撤回未执行任务。')
        body=str(p.get('body','')).strip()
        if not body or len(body)>500:
            raise ValueError('回复内容需为1至500字。')
        d['body']=body
        if action=='approve':
            item=get(s['comments'],d['comment_id'])
            if any(r['comment_id']==item['id'] and r['status']=='sent' for r in s['receipts']):
                raise ValueError('已有成功记录，拒绝重复发送。')
            import executor
            executor.defaults(s)
            if not item.get('source_id') or not item.get('user_id'):
                raise ValueError('请先重新采集，获得目标评论和用户的稳定ID')
            d['status']='approved';d['approved_at']=now()
            s['jobs'].append(dict(id=ident('job'),kind='reply',value=item['id'],draft_id=d['id'],body=body,
                status='queued',at=now(),account=dict(s['account']),target={k:item.get(k) for k in ['source_id','user_id','user','text','note_id']},result='具体账号、目标和正文已锁定，等待浏览器核验后发送一次'))
            event(s,'用户确认回复 '+d['id'])
    elif action=='cancel':
        j=get(s['jobs'],p.get('id'))
        if j['status']!='queued':
            raise ValueError('仅可撤回尚未执行的任务。执行中任务请在 Codex 对话中停止。')
        j['status']='cancelled';j['result']='用户撤回'
        if j.get('draft_id'):
            get(s['drafts'],j['draft_id'])['status']='draft'
    else:
        raise ValueError('未知操作。')
    return {}

def mutate(action,p,request_key=None):
    with connect() as c:
        if action=='market-read-start':
            import market_store
            market_store.setup(c)
        c.execute('BEGIN IMMEDIATE')
        if request_key:
            c.execute('CREATE TABLE IF NOT EXISTS phone_requests (id TEXT PRIMARY KEY, signature TEXT, response TEXT)')
            signature=hashlib.sha256(json.dumps([action,p],sort_keys=True).encode()).hexdigest()
            previous=c.execute('SELECT signature,response FROM phone_requests WHERE id=?',(request_key,)).fetchone()
            if previous:
                if previous[0]!=signature:raise ValueError('请求内容已变化，请重新提交。')
                return json.loads(previous[1])
        s=json.loads(c.execute('SELECT value FROM state WHERE id=1').fetchone()[0])
        if action=='market-read-start':
            import market_store
            result=market_store.queue_page_read(c,s,p)
        elif action=='note-counts':
            import note_counts
            def cached_count(nid):
                row=c.execute("SELECT card FROM note_card_cache WHERE note_id=?",(nid,)).fetchone()
                return json.loads(row[0]) if row else {}
            result=note_counts.enqueue(s,p,cached_count)
        else:
            result=apply(s,action,p)
        if action in ('job','market-read-start','pause','resume','stop','cancel'):
            import work_archive
            job_id=result.get('job_id') or p.get('id')
            work_archive.touch_run(s,next((job for job in s['jobs'] if job['id']==job_id),None))
        if request_key:
            c.execute('INSERT INTO phone_requests VALUES (?,?,?)',(request_key,signature,json.dumps(result)))
        save(c,s)
    return result

def csv_bytes(s):
    out=io.StringIO(newline='')
    writer=csv.writer(out)
    writer.writerow(['本地ID','笔记标题','用户名','评论原文','类型','所属主评论序号','时间地区原文','分类','判断依据','跟进状态','来源','图片备注'])
    for item in s['comments']:
        n=get(s['notes'],item['note_id'])
        row=[item['id'],n['title'],item['user'],item['text'],item['kind'],item['parent_seq'],item['displayed_time'],item['category'],item['reason'],item['stage'],n['url'],item['media_note']]
        writer.writerow(["'"+str(v) if str(v).lstrip().startswith(('=','+','-','@')) else v for v in row])
    return ('\ufeff'+out.getvalue()).encode('utf-8')

class Handler(BaseHTTPRequestHandler):
    def respond(self,code,data,kind='application/json; charset=utf-8',cache='no-store'):
        body=json.dumps(data,ensure_ascii=False).encode() if not isinstance(data,bytes) else data
        self.send_response(code);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(body)))
        origin=self.headers.get('Origin','')
        if self.path.startswith('/bridge/') and re.fullmatch(r'chrome-extension://[a-p]{32}',origin):self.send_header('Access-Control-Allow-Origin',origin)
        self.send_header('Cache-Control',cache);self.send_header('X-Content-Type-Options','nosniff')
        if urlparse(self.path).path=='/market-map.html':
            policy="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://tile.openstreetmap.org; img-src 'self' data: blob: https://*.xhscdn.com https://tile.openstreetmap.org; worker-src 'self' blob:; frame-ancestors 'self'"
        elif urlparse(self.path).path=='/account-diagnosis.html':
            page=(ROOT/'static'/'account-diagnosis.html').read_text(encoding='utf-8')
            script_hashes=' '.join("'sha256-"+base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()+"'" for body in re.findall(r'<script(?:\s[^>]*)?>(.*?)</script>',page,re.S|re.I) if body.strip())
            policy=f"default-src 'self'; script-src 'self' https://cdn.tailwindcss.com https://cdn.jsdelivr.net {script_hashes}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data:; frame-ancestors 'self'"
        else:
            policy="default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob: https://*.xhscdn.com https://tile.openstreetmap.org; frame-ancestors 'none'"
        self.send_header('Content-Security-Policy',policy)
        if unquote(urlparse(self.path).path) in EXTENSION_DOWNLOADS:self.send_header('Content-Disposition','attachment; filename="xhs-extension.zip"')
        if self.path.startswith('/images.zip'):self.send_header('Content-Disposition','attachment; filename="xhs-images.zip"')
        if self.path.startswith('/clone.zip?'):self.send_header('Content-Disposition','attachment; filename="xhs-original-note.zip"')
        if self.path=='/export.csv':self.send_header('Content-Disposition','attachment; filename="xhs-leads.csv"')
        self.end_headers();self.wfile.write(body)
    def serve_market_asset(self, path):
        root=(ROOT/'static'/'market-map-assets').resolve()
        file=(root/unquote(path).removeprefix('/market-map-assets/')).resolve()
        if not file.is_relative_to(root) or not file.is_file():
            return self.respond(404,{'error':'地图文件不存在'})
        size=file.stat().st_size
        requested=self.headers.get('Range','')
        match=re.fullmatch(r'bytes=(\d+)-(\d*)',requested) if requested else None
        if requested and not match:return self.respond(416,{'error':'无效文件范围'})
        start,end=0,size-1
        if match:
            start=int(match.group(1));end=min(int(match.group(2)),size-1) if match.group(2) else size-1
            if start>end or start>=size:return self.respond(416,{'error':'文件范围超出大小'})
        kind=mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        if file.suffix in ('.js','.mjs'):kind='text/javascript; charset=utf-8'
        self.send_response(206 if match else 200)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(end-start+1))
        self.send_header('Accept-Ranges','bytes')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-store' if file.suffix in ('.js','.mjs') else 'private, max-age=86400')
        if match:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
        self.end_headers()
        with file.open('rb') as source:
            source.seek(start);left=end-start+1
            while left:
                chunk=source.read(min(left,262144))
                if not chunk:break
                self.wfile.write(chunk);left-=len(chunk)
    def valid_host(self):
        return self.headers.get('Host','') in [f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}']
    def do_GET(self):
        # LLNAV_STATUS_BEGIN
        if self.path=='/__ll_workbench_status':
            import json as _js, socket as _socket, concurrent.futures as _f
            if self.headers.get('Host')!='127.0.0.1:'+str(self.server.server_port) or self.headers.get('Sec-Fetch-Site','same-origin')!='same-origin':
                self.send_error(403)
                return
            def _ping(pair):
                key,port=pair
                try:
                    with _socket.create_connection(('127.0.0.1',port),timeout=.4):
                        return key,'online'
                except OSError:
                    return key,'offline'
            with _f.ThreadPoolExecutor(max_workers=8) as _pool:
                _data=_js.dumps({'states':dict(_pool.map(_ping,[('jx', 17864), ('yx', 8765), ('edit', 8867), ('tw', 17638), ('cutskills', 17867), ('red', 8795), ('pro', 8793), ('brand', 8794)]))}).encode()
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(_data)))
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            self.wfile.write(_data)
            return
        # LLNAV_STATUS_END
        if not self.valid_host():return self.respond(403,{'error':'非法Host'})
        path=urlparse(self.path).path
        if path.startswith('/market-map-assets/'):
            return self.serve_market_asset(path)
        if path=='/market-map.html':
            return self.respond(200,(ROOT/'static'/'market-map.html').read_bytes(),'text/html; charset=utf-8')
        if path=='/mobile-qr.png':
            import mobile_reader
            with mobile_reader.LOCK:
                image=mobile_reader.listener.qr if mobile_reader.listener else None
            return self.respond(200,image,'image/png') if image else self.respond(404,{'error':'手机访问已关闭'})
        if path=='/api/revision':
            import time
            with connect() as db:
                row=db.execute('SELECT revision,connection FROM state_meta WHERE id=1').fetchone()
            connection=json.loads(row[1]) if row else {}
            connection['connected']=time.time()-connection.get('last_seen',0)<50
            return self.respond(200,{'revision':row[0] if row else '', 'executor':connection})
        if path=='/api/draft-progress':
            import draft_center
            params=parse_qs(urlparse(self.path).query)
            channel=params.get('channel',['comment'])[0]
            if channel not in ('comment','dm'):return self.respond(400,{'error':'未知渠道'})
            with connect() as db:
                progress=draft_center.reply_progress(db,channel,params.get('cursor',[''])[0])
            return self.respond(200,progress)
        if path=='/api/work-archive':
            import work_archive
            run=parse_qs(urlparse(self.path).query).get('run',[''])[0]
            with connect() as db:
                return self.respond(200,work_archive.read(db,run))
        if path=='/api/market-store':
            import market_store
            with connect() as db:
                return self.respond(200,market_store.snapshot(db))
        if path=='/api/market-intercept':
            import market_intercept
            params=parse_qs(urlparse(self.path).query)
            with connect() as db:
                return self.respond(200,market_intercept.snapshot(db,params.get('merchant_id',[''])[0],params.get('run_id',[''])[0]))
        if path=='/api/diagnosis':
            import diagnosis_refresh
            return self.respond(200,diagnosis_refresh.public_status())
        if path=='/api/state':
            import executor, model_backend, features, image_backend
            with connect() as db:
                db.execute('BEGIN')
                raw=json.loads(db.execute('SELECT value FROM state WHERE id=1').fetchone()[0])
                row=db.execute('SELECT revision,connection FROM state_meta WHERE id=1').fetchone()
                if row:
                    meta=json.loads(row[1])
                    if meta.get('last_seen',0)>raw['executor'].get('last_seen',0):
                        raw['executor'].update({k:v for k,v in meta.items() if k in ('last_seen','version')})
            features.defaults(raw);data=executor.public(raw);data['_revision']=row[0] if row else '';data['model_config']=model_backend.public();data['image_config']=image_backend.public();data['local_paths']={'root':str(ROOT),'clones':str(ROOT/'data'/'clones')}
            return self.respond(200,data)
        if path=='/export.csv':return self.respond(200,csv_bytes(read()),'text/csv; charset=utf-8')
        if path.startswith('/covers/'):
            match=re.fullmatch(r'/covers/([a-f0-9]{24})/([a-zA-Z0-9_.-]{1,160})',path)
            if match:
                with connect() as db:
                    row=db.execute("SELECT image,mime FROM work_covers WHERE note_id=? AND resource=? AND image IS NOT NULL",match.groups()).fetchone()
                if row:return self.respond(200,row[0],row[1],cache='private, max-age=86400')
            return self.respond(404,{'error':'本地尚无这张封面'})
        if path.startswith('/assets/'):
            import features
            name=path.removeprefix('/assets/')
            if not re.fullmatch(r'asset_[a-f0-9]{24}\.(png|jpg|webp|gif)',name):return self.respond(404,{'error':'图片不存在'})
            file=features.ASSETS/name
            if not file.is_file():return self.respond(404,{'error':'图片不存在'})
            return self.respond(200,file.read_bytes(),features.image_type(file.read_bytes()[:32])[0])
        if path=='/clone.zip':
            import features
            try:return self.respond(200,features.clone_zip(parse_qs(urlparse(self.path).query).get('id',[''])[0]),'application/zip')
            except (ValueError,KeyError) as e:return self.respond(400,{'error':str(e)})
        if path=='/images.zip':
            import features
            ids=parse_qs(urlparse(self.path).query).get('id',[])
            try:return self.respond(200,features.images_zip(ids),'application/zip')
            except ValueError as e:return self.respond(400,{'error':str(e)})
        if path=='/catalog.json':return self.respond(200,(ROOT/'docs/功能目录.json').read_bytes())
        if path=='/controls.json':return self.respond(200,(ROOT/'docs/按钮目录.json').read_bytes())
        if unquote(path) in EXTENSION_DOWNLOADS:
            import release_package
            return self.respond(200,release_package.extension_zip(),'application/zip')
        if unquote(path) in {'/ai-install','/AI安装指引.html'}:return self.respond(200,(ROOT/'AI安装指引.html').read_bytes(),'text/html; charset=utf-8')
        if unquote(path) in {'/help','/使用说明.html'}:
            return self.respond(200,(ROOT/'使用说明.html').read_bytes(),'text/html; charset=utf-8')
        if path=='/INSTALL-AGENT.md':
            return self.respond(200,(ROOT/'INSTALL-AGENT.md').read_bytes(),'text/plain; charset=utf-8')
        if path=='/health':return self.respond(200,{'ok':True,'version':(ROOT/'VERSION').read_text().strip()})
        if path=='/account-diagnosis.html':
            return self.respond(200,(ROOT/'static'/'account-diagnosis.html').read_bytes(),'text/html; charset=utf-8')
        assets={'/diagnosis-native.js':('diagnosis-native.js','text/javascript; charset=utf-8'),'/diagnosis-native.css':('diagnosis-native.css','text/css; charset=utf-8'),'/home-insights.js':('home-insights.js','text/javascript; charset=utf-8'),'/mobile-control.js':('mobile-control.js','text/javascript; charset=utf-8'),'/market-ui.js':('market-ui.js','text/javascript; charset=utf-8'),'/market-ops.js':('market-ops.js','text/javascript; charset=utf-8'),'/market-map-bridge.js':('market-map-bridge.js','text/javascript; charset=utf-8'),'/market-dossier.js':('market-dossier.js','text/javascript; charset=utf-8'),'/purpose-ui.js':('purpose-ui.js','text/javascript; charset=utf-8'),'/static/help.css':('help.css','text/css; charset=utf-8'),'/static/help.js':('help.js','text/javascript; charset=utf-8'),'/draft-center.js':('draft-center.js','text/javascript; charset=utf-8'),'/search-workspace.js':('search-workspace.js','text/javascript; charset=utf-8'),'/editor-state.js':('editor-state.js','text/javascript; charset=utf-8'),'/user-profile.js':('user-profile.js','text/javascript; charset=utf-8'),'/local-ui.js':('local-ui.js','text/javascript; charset=utf-8'),'/local-data.js':('local-data.js','text/javascript; charset=utf-8'),'/contacts.js':('contacts.js','text/javascript; charset=utf-8'),'/workspaces.js':('workspaces.js','text/javascript; charset=utf-8'),'/comment_tasks.js':('comment_tasks.js','text/javascript; charset=utf-8'),'/authors.js':('authors.js','text/javascript; charset=utf-8'),'/':('index.html','text/html; charset=utf-8'),'/app.js':('app.js','text/javascript; charset=utf-8'),'/features.js':('features.js','text/javascript; charset=utf-8'),'/video-ui.js':('video-ui.js','text/javascript; charset=utf-8'),'/style.css':('style.css','text/css; charset=utf-8')}
        if path in assets:
            name,kind=assets[path];return self.respond(200,(ROOT/'static'/name).read_bytes(),kind)
        self.respond(404,{'error':'不存在'})
    def do_OPTIONS(self):
        if not self.valid_host() or not re.fullmatch(r'chrome-extension://[a-p]{32}',self.headers.get('Origin','')):
            return self.respond(403,{'error':'非法来源'})
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin',self.headers['Origin'])
        self.send_header('Access-Control-Allow-Methods','POST')
        self.send_header('Access-Control-Allow-Headers','Content-Type, Authorization')
        self.end_headers()
    def do_POST(self):
        if not self.valid_host():return self.respond(403,{'error':'非法Host'})
        if self.path.startswith('/bridge/'):
            return self.bridge_request()
        expected={f'http://127.0.0.1:{self.server.server_port}',f'http://localhost:{self.server.server_port}'}
        if self.headers.get('Origin') not in expected or self.headers.get('X-Workbench')!='1':
            return self.respond(403,{'error':'仅接受本地工作台操作'})
        try:
            size=int(self.headers.get('Content-Length',0))
            if not 0<size<=(17*1024*1024 if self.path=='/api/asset-upload' else 4*1024*1024 if self.path in ['/api/purpose-create','/api/analyze'] else 20000):raise ValueError('请求大小无效')
            payload=json.loads(self.rfile.read(size))
            action=self.path.removeprefix('/api/')
            import features
            if action in ('mobile-start','mobile-renew','mobile-stop','mobile-status'):
                import mobile_reader
                try:result=mobile_reader.control(action,DB,self.server.server_port)
                except OSError as err:raise ValueError('无法开启 Wi-Fi 查看：'+str(err)) from err
                except subprocess.SubprocessError as err:raise ValueError('Mac 未能生成手机二维码，请重新开启。') from err
            elif action=='diagnosis-refresh':
                import diagnosis_refresh
                result=diagnosis_refresh.start()
            elif action=='note-count-progress':
                import note_counts
                with connect() as db:
                    result=note_counts.progress(db,payload)
            elif action in features.LOCAL_ACTIONS or action in ['asset-upload','note-images','plan','draft','message-draft','content-ai','clone-text-source','clone-text-preview']:
                result=features.handle(action,payload)
            elif action in ['clone-image-create','clone-image-retry']:
                import image_backend
                result=image_backend.create_clone_tasks(payload) if action=='clone-image-create' else image_backend.retry_clone_task(payload['id'])
            elif action=='image-config':
                import image_backend
                result={'image_config':image_backend.configure(payload)}
            elif action=='image-check':
                import image_backend
                result=image_backend.check_service()
            elif action=='image-edit':
                import image_backend
                result=image_backend.edit(payload)
            elif action=='clone-open-folder':
                import draft_center
                result=draft_center.open_folder(payload['id'])
            elif action=='contact-generate':
                import contacts
                result=contacts.generate(read(),payload)
            elif action=='market-read-start':
                result=mutate(action,payload)
            elif action in ('market-intercept-create','market-intercept-step','market-intercept-override','market-intercept-candidate'):
                import market_intercept
                with connect() as db:
                    if action=='market-intercept-create':result=market_intercept.create(db,payload,read())
                    elif action=='market-intercept-step':result=market_intercept.step(db,str(payload.get('run_id') or ''),read())
                    elif action=='market-intercept-override':result=market_intercept.override(db,payload)
                    else:result=market_intercept.add_candidate(db,payload,read())
            elif action in ('market-merchant-add','market-source-add','market-observe','market-note-link','market-comment-link','market-set-rival','market-set-location','market-review-add'):
                import market_store
                with connect() as db:
                    if action=='market-merchant-add':result=market_store.add_merchant(db,payload)
                    elif action=='market-source-add':result=market_store.add_source(db,payload)
                    elif action=='market-observe':result=market_store.observe(db,payload)
                    elif action=='market-note-link':result=market_store.link_note(db,payload,{n['id'] for n in read().get('notes',[])})
                    elif action=='market-set-rival':result=market_store.set_rival(db,payload)
                    elif action=='market-set-location':result=market_store.set_location(db,payload)
                    elif action=='market-review-add':result=market_store.add_review(db,payload)
                    else:result=market_store.link_comment(db,payload,{c['id']:c for c in read().get('comments',[])})
            elif action=='model-cli-probe':
                import model_backend
                result=model_backend.probe_cli(payload.get('provider'))
            elif action=='model-config':
                import model_backend
                result={'model_config':model_backend.configure(payload)}
            elif action in ['analyze','purpose-create','purpose-step','purpose-report']:
                import purpose_analysis
                result=purpose_analysis.handle('purpose-create' if action=='analyze' else action,payload)
            else:
                key=self.headers.get('X-Phone-Request','')
                result=mutate(action,payload,key if re.fullmatch('[a-f0-9]{32}',key) else None)
            self.respond(200,{'ok':True,**result})
        except (ValueError,TypeError,KeyError,IndexError) as e:
            self.respond(400,{'error':str(e)})
    def bridge_request(self):
        import executor
        origin=self.headers.get('Origin','')
        if not re.fullmatch(r'chrome-extension://[a-p]{32}',origin):
            return self.respond(403,{'error':'非法扩展来源'})
        try:
            size=int(self.headers.get('Content-Length',0))
            if not 0<size<=2000000:raise ValueError('请求大小无效')
            p=json.loads(self.rfile.read(size));action=self.path.removeprefix('/bridge/')
            if action=='pair':p['extension_id']=origin.split('://')[1]
            result=executor.transact(action,p,self.headers.get('Authorization','').removeprefix('Bearer '),origin.split('://')[1])
            return self.respond(200,{'ok':True,**result})
        except (ValueError,TypeError,KeyError,IndexError) as e:
            return self.respond(400,{'error':str(e)})
    def log_message(self,*args):pass

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8793)
    args=parser.parse_args();init()
    import comment_media
    comment_media.start_worker()
    import image_backend
    image_backend.start_clone_worker()
    import draft_center
    draft_center.start_worker()
    import cover_cache
    cover_cache.start_worker()
    server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    import mobile_reader
    if mobile_reader.workspace.Devices(DB).port():
        try:mobile_reader.control('mobile-start',DB,args.port)
        except (OSError,ValueError,subprocess.SubprocessError):pass
    print(f'Local: http://127.0.0.1:{args.port}',flush=True)
    server.serve_forever()
