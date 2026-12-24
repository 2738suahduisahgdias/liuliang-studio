"""Local Xiaohongshu workbench. Browser jobs are executed by Codex, not this server."""
import argparse
import csv
import io
import json
import re
import sqlite3
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from uuid import uuid4

ROOT = Path(__file__).resolve().parent
DB = ROOT / 'data' / 'workbench.sqlite3'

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
    c.execute('INSERT OR REPLACE INTO state VALUES (1,?)', (json.dumps(s, ensure_ascii=False),))

def classify(text, is_author=False):
    if is_author:
        return '明确需求', '笔记作者明确寻找代运营与获客服务；要求杭州线下团队，业务匹配待确认。'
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
            s=json.loads(c.execute('SELECT value FROM state WHERE id=1').fetchone()[0]);authors.backfill(s);authors.migrate_locations(s);__import__('foundation').migrate(s);save(c,s)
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
    if not re.search(r'/(explore|discovery/item|search_result)/[0-9a-f]{24}',u.path):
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
    if action=='collection-foundation':
        import collection_schema
        return collection_schema.start(s,p)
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
        if kind=='collect': note_url(value)
        if any(j['kind']==kind and j['value']==value and (kind!='search' or all(j.get(k,default)==p.get(k,default) for k,default in [('recommendation','综合'),('publish_time','不限'),('sort','综合'),('note_type','全部')])) and j['status'] in ['waiting','queued','running','verification','paused'] for j in s['jobs']):
            raise ValueError('同一任务已在队列中。')
        job=dict(id=ident('job'),kind=kind,value=value,limit=limit,status='queued',at=now(),result='等待浏览器执行器',comment_limit=max(1,min(2000,int(p.get('comment_limit',300)))))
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
        if kind=='collect' and p.get('detail_only') is True:job['detail_only']=True
        if kind=='collect':
            parent=next((x for x in s['jobs'] if x['id']==p.get('search_job_id') and x['kind']=='search'),None)
            if parent and parent.get('workspace_mode'):job['workspace_mode']=parent['workspace_mode']
            job.update(search_job_id=parent['id'] if parent else '',task_label=parent['value'] if parent else '单篇采集',task_instruction=str(p.get('task_instruction',''))[:3000],manual_analysis=True)
        if kind=='collect' and not job.get('detail_only'):
            job.update(status='waiting',result='已加入待采集列表；点击开始本轮后执行',comment_limit=min(50,job['comment_limit']),interval=max(3,job['interval']))
        s['jobs'].append(job)
        event(s,'新建任务 '+job['id'])
        return {'job_id':job['id']}
    elif action=='workspace-draft':
        c = get(s['comments'],p.get('comment_id'))
        mode, channel = p.get('mode'), p.get('channel')
        purpose, body = str(p.get('purpose','')).strip(), str(p.get('body','')).strip()
        if mode not in ('lead','brand') or channel not in ('comment','dm') or not 1<=len(body)<=500 or not 1<=len(purpose)<=80:
            raise ValueError('请填写 1 至 500 字的文案并选择用途。')
        from urllib.parse import quote
        target = c.get('user_id') or c['id'] if channel=='dm' else c['id']
        key = ':'.join(quote(x,safe='') for x in (mode,channel,target))
        drafts = s.setdefault('workspace_drafts',{})
        original = drafts.get(key,{})
        drafts[key] = dict(mode=mode,channel=channel,purpose=purpose,body=body,
                           comment_id=original.get('comment_id',c['id']),at=now())
        return {'draft':drafts[key], 'key':key}
    elif action=='lead':
        item=get(s['comments'],p.get('id'))
        if p.get('stage') not in ['未跟进','待确认','已联系','不适合','待后续']:
            raise ValueError('无效状态。')
        item['stage']=p['stage']
    elif action=='draft':
        item=get(s['comments'],p.get('comment_id'))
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

def mutate(action,p):
    with connect() as c:
        c.execute('BEGIN IMMEDIATE')
        s=json.loads(c.execute('SELECT value FROM state WHERE id=1').fetchone()[0])
        result=apply(s,action,p)
        save(c,s)
    return result

def csv_bytes(s):
    out=io.StringIO(newline='')
    writer=csv.writer(out)
    writer.writerow(['本地ID','笔记标题','用户名','评论原文','类型','所属主评论序号','时间地区原文','分类','判断依据','跟进状态','来源','图片备注'])
    for item in s['comments']:
        n=get(s['notes'],item['note_id'])
        row=[item['id'],n['title'],item['user'],item['text'],item.get('kind',''),item.get('parent_seq',''),item.get('displayed_time',''),item.get('category',''),item.get('reason',''),item.get('stage',''),n['url'],item.get('media_note','')]
        writer.writerow(["'"+str(v) if str(v).lstrip().startswith(('=','+','-','@')) else v for v in row])
    return ('\ufeff'+out.getvalue()).encode('utf-8')

class Handler(BaseHTTPRequestHandler):
    def respond(self,code,data,kind='application/json; charset=utf-8'):
        body=json.dumps(data,ensure_ascii=False).encode() if not isinstance(data,bytes) else data
        self.send_response(code);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(body)))
        origin=self.headers.get('Origin','')
        if self.path.startswith('/bridge/') and re.fullmatch(r'chrome-extension://[a-p]{32}',origin):self.send_header('Access-Control-Allow-Origin',origin)
        self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
        ancestors="'self'" if urlparse(self.path).path=='/workbench' else "'none'"
        self.send_header('Content-Security-Policy',f"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob: https://*.xhscdn.com; frame-ancestors {ancestors}")
        if self.path.startswith('/downloads/xhs-extension.zip'):self.send_header('Content-Disposition','attachment; filename="xhs-extension.zip"')
        if self.path.startswith('/images.zip'):self.send_header('Content-Disposition','attachment; filename="xhs-images.zip"')
        if self.path.startswith('/clone.zip?'):self.send_header('Content-Disposition','attachment; filename="xhs-original-note.zip"')
        if self.path=='/export.csv':self.send_header('Content-Disposition','attachment; filename="xhs-leads.csv"')
        self.end_headers();self.wfile.write(body)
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
        if path in ['/api/research-brands','/api/research-sources','/api/research-detail']:
            import research_store
            try:
                q=parse_qs(urlparse(self.path).query)
                if path=='/api/research-brands':out={'brands':research_store.list_brands()}
                elif path=='/api/research-sources':out=research_store.catalog()
                else:
                    sid=q.get('id',[''])[0];out=research_store.detail(sid)
                    if q.get('history'):out['report']=research_store.history(sid,q['history'][0]);out['source_current']=False
                return self.respond(200,out)
            except (ValueError,KeyError) as e:return self.respond(400,{'error':str(e)})
        if path=='/research' or path.startswith('/research/'):
            return self.respond(200,(ROOT/'static/brand.html').read_bytes(),'text/html; charset=utf-8')
        if path=='/api/research-foundation':
            import collection_schema,research_demo_data
            return self.respond(200,collection_schema.public_scope(read(),research_demo_data.NOTE_IDS))
        if path=='/api/research-demo':
            import research_demo_data
            if not research_demo_data.PATH.is_file():return self.respond(503,{'error':'喜纯分析快照尚未生成，请稍后重新读取；不会显示预置假结果。'})
            data=json.loads(research_demo_data.PATH.read_text())
            try:current=research_demo_data.snapshot(read())
            except ValueError:current={}
            import hashlib
            fingerprint=research_demo_data.fingerprint(current)
            return self.respond(200,{'data':data,'source_current':fingerprint==data.get('fingerprint')})
        if path=='/api/service-health':
            import runtime_ops
            out=runtime_ops.status();return self.respond(503 if out['database']['status']=='error' else 200,out)
        if path=='/api/state':
            import executor, model_backend, features, image_backend
            raw=read();features.defaults(raw);data=executor.public(raw);data['model_config']=model_backend.public();data['image_config']=image_backend.public()
            return self.respond(200,data)
        if path=='/export.csv':return self.respond(200,csv_bytes(read()),'text/csv; charset=utf-8')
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
        if path=='/downloads/xhs-extension.zip':
            import release_package
            return self.respond(200,release_package.extension_zip(),'application/zip')
        if path=='/help':return self.respond(200,(ROOT/'static/help.html').read_bytes(),'text/html; charset=utf-8')
        if path=='/health':return self.respond(200,{'ok':True})
        assets={'/research.js':('research.js','text/javascript; charset=utf-8'),'/research.css':('research.css','text/css; charset=utf-8'),'/research-demo.js':('research-demo.js','text/javascript; charset=utf-8'),'/research-demo.css':('research-demo.css','text/css; charset=utf-8'),'/workspace-embed.js':('workspace-embed.js','text/javascript; charset=utf-8'),'/brand':('brand.html','text/html; charset=utf-8'),'/brand.js':('brand.js','text/javascript; charset=utf-8'),'/brand.css':('brand.css','text/css; charset=utf-8'),'/workspaces.js':('workspaces.js','text/javascript; charset=utf-8'),'/comment_tasks.js':('comment_tasks.js','text/javascript; charset=utf-8'),'/authors.js':('authors.js','text/javascript; charset=utf-8'),'/':('brand.html','text/html; charset=utf-8'),'/workbench':('index.html','text/html; charset=utf-8'),'/app.js':('app.js','text/javascript; charset=utf-8'),'/features.js':('features.js','text/javascript; charset=utf-8'),'/video-ui.js':('video-ui.js','text/javascript; charset=utf-8'),'/style.css':('style.css','text/css; charset=utf-8')}
        assets['/search-workspace.js']=('search-workspace.js','text/javascript; charset=utf-8')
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
            if not 0<size<=(17*1024*1024 if self.path=='/api/asset-upload' else 20000):raise ValueError('请求大小无效')
            payload=json.loads(self.rfile.read(size))
            action=self.path.removeprefix('/api/')
            import features
            if action in features.LOCAL_ACTIONS or action in ['asset-upload','note-images','plan','draft','message-draft','content-ai']:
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
            elif action=='model-config':
                import model_backend
                result={'model_config':model_backend.configure(payload)}
            elif action in ['research-save','research-start']:
                import research_store
                result={'study':research_store.save(payload)} if action=='research-save' else {'run':research_store.start(payload.get('study_id'))}
            elif action=='research-reply':
                import research_reply
                result=research_reply.prepare(payload)
            elif action=='analyze':
                import model_backend
                result=model_backend.analyze(payload.get('note_ids'),payload.get('job_id'))
            else:
                result=mutate(action,payload)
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
            elif read().get('executor',{}).get('extension_id')!=origin.split('://')[1]:raise ValueError('扩展未配对')
            result=executor.transact(action,p,self.headers.get('Authorization','').removeprefix('Bearer '))
            return self.respond(200,{'ok':True,**result})
        except (ValueError,TypeError,KeyError,IndexError) as e:
            return self.respond(400,{'error':str(e)})
    def log_message(self,*args):pass

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8794)
    args=parser.parse_args();init()
    import model_backend
    model_backend.start_worker()
    import comment_media
    comment_media.start_worker()
    import image_backend
    image_backend.start_clone_worker()
    server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    print(f'Local: http://127.0.0.1:{args.port}',flush=True)
    server.serve_forever()
