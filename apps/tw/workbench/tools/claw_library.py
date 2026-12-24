"""Owner-only Claw inbox. Save the original first. Each item has its own retryable processing state."""
import datetime as dt, html, json, hashlib, os, re, subprocess, shutil, threading, tempfile, zipfile, http.client, queue
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin
from tools.claw_history import read_inbox
import sys
QIAOMU=Path(os.getenv('TW_DOWNLOAD_SCRIPT',str(Path.home()/'.codex/skills/qiaomu-download/scripts/download.py')))
TZ=dt.timezone(dt.timedelta(hours=8))
VIDEO={'.mp4','.webm','.mov','.m4v','.mkv','.avi'}
IMAGE={'.png','.jpeg','.jpg','.webp','.gif','.heic','.avif'}
def stamp():return dt.datetime.now(TZ).isoformat(timespec='seconds')
def safeid(key):
    if not re.fullmatch('(?:wechat_[a-f0-9]{20}|[a-f0-9]{40})',key):raise ValueError('微信消息编号无效')
    return key
def read(p):return json.loads(p.read_text()) if p.exists() else {}
def write(p,val):
    p.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as f:
        f.write(val if isinstance(val,bytes) else val.encode() if isinstance(val,str) else json.dumps(val,ensure_ascii=False,indent=2).encode())
    os.replace(f.name,p)
def clean(s):return re.sub(r'\s+',' ',s or '').strip()
def digest(s):
    s=re.sub(r'https?://\S+','',s)
    rows=list(dict.fromkeys(x.strip() for x in re.split(r'(?<=[。！？!?])|[\r\n]+',s) if len(x.strip())>5))
    if not rows:return clean(s)[:180]
    if len(rows)<=3:return ' '.join(rows)[:310]
    scores=lambda i: (3 if re.search(r'因为|所以|关键|原理|方法|结果|建议|发现|步骤|问题|第一|总结|原因|做法|如何|需要|可以|首先|最后',rows[i]) else 0)+(1 if re.search(r'\d',rows[i]) else 0)+(1 if 12<len(rows[i])<95 else 0)
    best=sorted([0]+sorted(range(1,len(rows)),key=scores,reverse=True)[:2])
    return ' '.join(rows[i] for i in best)[:320]
def group(text):
    groups={'AI 应用':'AI|智能体|模型|代码|提示词|[Cc]laude|[Gg]emini','门店经营':'门店|客户|获客|会员|连锁|消费|生意','内容创作':'剪辑|视频|拍摄|图文|教程|文案|创作','品牌营销':'营销|投流|品牌|增长|定位|广告','商业观察':'产品|商业|投资|企业|策略|行业'}
    return [k for k,v in groups.items() if re.search(v,text,re.I)]
def douyin_note(url,text):
    u=urlsplit(url)
    return u.hostname in ('v.douyin.com','www.douyin.com') and bool(
        re.match(r'^/(?:share/)?note/\d+(?:/|$)',u.path)
        or re.search(r'【[^【】\n]+的图文作品】',text or ''))

def classify_unsaved(row):
    # Older records assigned every Douyin link to video. Leave verified originals intact.
    if (row.get('kind')=='视频' and not row.get('files') and row.get('platform')=='抖音'
            and douyin_note(row.get('url',''),row.get('raw',''))):
        return dict(row,kind='图文',tags=['抖音','图文',*row.get('tags',[])[2:]])
    return row

def describe(raw):
    parsed=urlsplit(raw['url']);host=parsed.hostname or ''
    plat={'mp.weixin.qq.com':'微信公众号','weixin.qq.com':'视频号','channels.weixin.qq.com':'视频号','v.douyin.com':'抖音','www.douyin.com':'抖音','www.xiaohongshu.com':'小红书','xhslink.com':'小红书'}.get(host,host or '微信 Claw')
    kind='视频' if raw['kind']=='video' or plat in ('视频号','抖音','www.bilibili.com','b23.tv','www.youtube.com','youtu.be') else '图文' if raw['kind'] in ('image','link') else '随手记' if raw['kind']=='text' else '附件'
    if raw['kind']!='video' and douyin_note(raw['url'],raw.get('text')):
        plat,kind='抖音','图文'
    t=clean(raw.get('title'))
    if t in ('视频号','微信公众平台','公众号'):t=''
    txt=clean(re.sub('https?://[^ ]+','',raw['text']))
    title=t.split(' 最近刷屏')[0][:64] or (txt[:65] if len(txt)>6 else '') or (plat+' · '+(parsed.path.split('/')[-1][:7] or raw['received_at'][5:16].replace('T',' ')))
    return plat,kind,title
_av_lock=threading.Lock()

def has_video(item):
    return item.get('kind')=='视频' or any(Path(x).suffix.lower() in VIDEO for x in item.get('files',[]))

def _av_paths(folder,item):
    names=[x for x in item.get('files',[]) if Path(x).suffix.lower() in VIDEO]
    if len(names)!=1 or Path(names[0]).name!=names[0]:
        raise ValueError('请先下载单个视频原件。多条视频请逐条入库核验。')
    media=folder/names[0]
    evidence=folder.parent.parent/'verified-av'/safeid(folder.name)
    if folder.is_symlink() or media.is_symlink() or not media.is_file() or evidence.is_symlink() or evidence.parent.is_symlink():
        raise ValueError('未取得可核实的原件或记录目录，请重新检查文件。')
    return media,evidence

def verified_video(folder,item):
    # Only use server-created records outside the incoming attachments directory.
    try:
        media,evidence=_av_paths(folder,item)
        if not (evidence/'ll-av-source.json').is_file():return ''
        import ll_av_gate as av
        report=read(evidence/'视频理解.json')
        if not av.verified(media,evidence,stage='source'):return ''
        if report!=read(evidence/'视频理解.json'):return ''
        details=read(evidence/'视频理解'/(report['record']+'.json'))
        if details['stage']!='source' or details['record']!=report['record']:return ''
        blocks=['原片观察记录 · 仅供选题和拆解。这里核对的是原视频的画面和随片声音，不能证明后期分轨或成片通过验收。']
        for w in details['analysis']:
            blocks.append(f"{w['start']:.2f}–{w['end']:.2f} 秒（窗内时间从零计）\n画面　{w['visual']}\n声音　{w['heard']}\n声画关系　{w['judgement']}")
        for issue in report['issues']:
            blocks.append(f"待核对　原片 {issue['start']:.2f}–{issue['end']:.2f} 秒　{issue['reason']}")
        if len(blocks)==1 or report!=read(evidence/'视频理解.json'):return ''
        return '\n\n'.join(blocks)
    except (ImportError,KeyError,AttributeError,ValueError,TypeError,OSError,RuntimeError):
        return ''

def review_video(folder,consent):
    if consent is not True:raise ValueError('未授权发送原片的画面和声音，尚未完成视频拆解。')
    if not _av_lock.acquire(False):raise ValueError('另一个视频正在核验，请稍后重试。')
    try:
        if folder.is_symlink():raise ValueError('原件目录无效。')
        item=read(folder/'info.json')
        if item.get('state') in ('等待整理','整理中','下载中'):raise ValueError('请先等待原件入库。')
        media,evidence=_av_paths(folder,item)
        try:import ll_av_gate as av
        except ImportError as e:raise ValueError('未安装视听核验组件，尚未完成视频拆解。') from e
        evidence.mkdir(mode=0o700,parents=True,exist_ok=True)
        av.run(media,evidence,stage='source',consent=True)
        text=verified_video(folder,read(folder/'info.json'))
        if not text:raise ValueError('文件已变化或凭证无效，视频拆解未通过。')
        return dict(reviewed=True,avStage='source',avEvidence=text)
    finally:_av_lock.release()

def organize(root,item_id,fields):
    if not item_id.startswith('claw-') or not isinstance(fields,dict):raise ValueError('需提供选题编号与整理内容')
    p=root/'records'/safeid(item_id[5:])
    item=read(p/'info.json')
    if not item or item['state'] in ('等待整理','整理中','下载中'):raise ValueError('请先等待原件入库')
    if not item['files'] and not item.get('body'):raise ValueError('尚未取得可核对的原件或文字，保留待下载状态')
    if fields.get('videoAnalysis') and has_video(item) and not verified_video(p,item):raise ValueError('请先完成原片视听核验。')
    title,summary,tags=(fields.get(k) for k in ['title','summary','tags'])
    if not isinstance(title,str) or not 1<=len(title.strip())<=85 or not isinstance(summary,str) or not 1<=len(summary.strip())<=1600:
        raise ValueError('请核对标题和摘要')
    if not isinstance(tags,list) or len(tags)>10 or not all(isinstance(s,str) and 1<=len(s.strip())<=24 for s in tags):
        raise ValueError('请使用不超过 10 个分类词')
    review={'title':title.strip(),'summary':summary.strip(),'tags':tags,'updated':stamp(),'source':item['updated']}
    write(p/'review.json',review)
    return item_id
def topics(root):
    out=[]
    for path in (root/'records').glob('*/info.json'):
        row=read(path)
        if not row:continue
        row=classify_unsaved(row)
        extra=read(path.parent/'review.json')
        if extra and extra.get('source')==row['updated']:
            row['original_title']=row['title'];row['excerpt']=row['body']
            row['title']=extra['title'];row['body']=extra['summary']
            row['tags']=list(dict.fromkeys(row['tags'][:2]+extra['tags']+row['tags'][2:]))
            row['basis']='日更整理 · '+(row['basis'] or '已存原件')
            row['updated']=extra['updated'];row['reviewed']=True
            if not row['error']:row['state']='已整理'
        if has_video(row):
            row['avEvidence']=verified_video(path.parent,row)
            row['reviewed']=bool(row['avEvidence'])
            row['avStage']='source' if row['reviewed'] else 'unreviewed'
            if row['reviewed']:row['state']='已观察原片画面与声音'
            elif row['state']=='已整理':row['state']='仅文字整理，视频未核验'
        from tools.claw_material import snapshot
        saved=snapshot(path.parent)
        if saved:row['material']=saved
        row['id']='claw-'+path.parent.name
        row['source']='微信 Claw'
        row['topic']='微信 Claw'
        row['cards']=[]
        out.append(row)
    return sorted(out,key=lambda i:i['received'],reverse=True)
class Article(HTMLParser):
    """Extract only the article body, never expand arbitrary embedded links or run scripts."""
    def __init__(self):
        super().__init__();self.depth=0;self.active='';self.parts={'js_content':[],'activity-name':[],'js_name':[]};self.images=[];self.ignore=0
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag in ('script','style'):self.ignore+=1
        if not self.active and attrs.get('id') in self.parts:self.active=attrs['id']
        if not self.active:return
        if tag=='img' and self.active=='js_content':
            url=attrs.get('data-src') or attrs.get('src') or ''
            if url.startswith('https://'):self.images.append(url)
        if tag=='br':self.parts[self.active].append('\n')
        if tag not in ('img','br','hr','input','meta','link','source','wbr','area','col','param','track','embed'):self.depth+=1
    def handle_endtag(self,tag):
        if tag in ('script','style'):self.ignore=max(0,self.ignore-1)
        if self.active and tag not in ('br','img','hr','input','meta','link','source','wbr','area','col','param','track','embed'):
            if tag in ('p','section','div','li','h1','h2','h3'):self.parts[self.active].append('\n')
            self.depth-=1
            if self.depth<=0:self.active='';self.depth=0
    def handle_data(self,s):
        if self.active and not self.ignore:self.parts[self.active].append(s)
    def result(self,key):return '\n'.join(x.strip() for x in ''.join(self.parts[key]).splitlines() if x.strip())
def tool(name):
    found=shutil.which(name)
    if found:return found
    for d in ('/opt/homebrew/bin','/usr/local/bin'):
        p=Path(d)/name
        if p.is_file():return str(p)
    return name
def request_public(url,article=False):
    p=urlsplit(url); allowed={'mp.weixin.qq.com'} if article else {'mmbiz.qpic.cn','mmbiz.qlogo.cn','mmbiz.qpic.com','mmbiz.qlogo.com'}
    if p.scheme!='https' or p.netloc not in allowed or article and not (p.path.startswith('/s/') or p.path=='/s'):
        raise ValueError('此来源仅保存链接，暂不支持下载')
    headers={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36','Accept-Language':'zh-CN,zh;q=0.9'}
    conn=http.client.HTTPSConnection(p.hostname,timeout=16)
    try:
        conn.request('GET',p.path+('?'+p.query if p.query else ''),headers=headers)
        r=conn.getresponse()
        if r.status!=200:raise ValueError('链接需验证或暂不可用')
        data=r.read(12_000_001)
        if len(data)>12_000_000:raise ValueError('单个图文资源过大')
        if article and 'html' not in r.headers.get_content_type():raise ValueError('未取得正文')
        return data
    finally:conn.close()
def article_download(url,folder):
    text=request_public(url,True).decode('utf-8','replace')
    if 'id="js_verify"' in text or '完成验证后即可继续访问' in text:raise ValueError('微信要求验证，未取得原文')
    a=Article();a.feed(text);body=a.result('js_content');title=a.result('activity-name')
    if not title or not (body or a.images):raise ValueError('未取得有效正文或图片')
    files=[]
    if body:
        write(folder/'正文.txt',body);files.append('正文.txt')
    urls=list(dict.fromkeys(a.images))
    for i,u in enumerate(urls[:80]):
        try:
            b=request_public(u)
            typ=next((s for m,s in [(b'\xff\xd8\xff','jpg'),(b'\x89PNG','png'),(b'GIF8','gif'),(b'RIFF','webp')] if b.startswith(m)),None)
            if not typ:continue
            name=f'配图-{i+1:02}.{typ}';write(folder/name,b);files.append(name)
        except (OSError,ValueError,http.client.HTTPException):continue
    if not files:raise ValueError('微信未返回可保存的原图')
    return title,body,a.result('js_name'),files,'部分配图尚未取得' if len(files)-int(bool(body))!=len(urls) else ''
def video_download(url,folder):
    u=urlsplit(url)
    if u.scheme!='https' or u.netloc not in ('weixin.qq.com','v.douyin.com','www.douyin.com','www.bilibili.com','b23.tv','www.xiaohongshu.com','xhslink.com','www.xhslink.com','www.youtube.com','youtu.be'):
        raise ValueError('暂不支持此视频地址，原链接已保存')
    if u.netloc=='weixin.qq.com' and not u.path.startswith('/sph/'):raise ValueError('仅支持视频号公开分享链接')
    if not QIAOMU.is_file():raise ValueError('视频下载工具不可用')
    with tempfile.TemporaryDirectory(dir=folder) as td:
        r=subprocess.run([sys.executable,str(QIAOMU),'download',url,'--dir',td,'--cookies-from-browser','none','--wechat-online','never','--single-version','--timeout','60'],timeout=180,capture_output=True)
        obj=json.loads(r.stdout or b'{}')
        if not obj.get('ok'):
            raise ValueError('视频号下载服务未连接' if obj.get('stage')=='wechat_setup_required' else '平台需要验证或暂未提供原片')
        for x in Path(td).iterdir():
            if x.is_symlink() or x.suffix.lower() not in VIDEO:continue
            target='原片'+x.suffix.lower();shutil.move(x,folder/target);return target
        raise ValueError('未取得可核对的原片')
def metadata(f):
    try:
        r=subprocess.run([tool('ffprobe'),'-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=width,height,codec_type','-of','json',str(f)],timeout=15,capture_output=True,check=True)
        j=json.loads(r.stdout);v=next(x for x in j['streams'] if x['codec_type']=='video')
        return f"{v['width']} × {v['height']}"+(' · '+str(round(float(j['format']['duration']),1))+' 秒' if j.get('format',{}).get('duration') else '')
    except Exception:return ''
class Inbox:
    def __init__(self,root):
        self.root=Path(root);self.folder=self.root/'records';self.folder.mkdir(parents=True,exist_ok=True)
        self.lock=threading.RLock();self.jobs=queue.Queue();self.states=[];self.live=set()
    def queue(self,key):
        with self.lock:
            if key not in self.live:self.live.add(key);self.jobs.put(key)
    def stage(self,raw):
        return self._store({**raw,'error':'附件下载中断，请重试'},pending=True)
    def accept_live(self,raw):
        # Only owner messages delivered by ClawClient enter the automatic queue.
        return self.accept(raw,live=True)
    def accept(self,raw,*,live=False):
        links=raw.get('links',[])
        if not self._store(raw,live=live):return False
        for url in links:
            if raw['kind']=='link' and url==raw['url']:continue
            sibling=hashlib.sha256((raw['id']+'\0'+url).encode()).hexdigest()[:40]
            if not self._store(dict(id=sibling,text=raw['text'],kind='link',url=url,received_at=raw['received_at'],files=[],error=''),live=live):return False
        return True
    def _dispatch_link(self,key):
        info=self.folder/key/'info.json'
        try:self.on_link(key,automatic=True)
        except Exception as e:
            message=str(e) if isinstance(e,ValueError) else 'Kimi Code 启动失败，可重试下载'
            write(info,dict(read(info),state='待下载',kimiStatus='failed',error=message[:100],kimiAt=stamp()))
    def _store(self,raw,pending=False,*,live=False):
        key=safeid(raw['id']);p=self.folder/key
        with self.lock:
            old=read(p/'raw.json')
            if old:
                if pending:return True
                if (old==raw or key.startswith('wechat_')) and read(p/'info.json'):return True
                if old['text']!=raw['text'] or old['url']!=raw['url']:return False
            plat,kind,title=describe(raw)
            received=dt.datetime.fromisoformat(raw['received_at'].replace('Z','+00:00')).astimezone(TZ).isoformat(timespec='seconds')
            initial=dict(received=received,raw=raw['text'],url=raw['url'],kind=kind,platform=plat,title=title,
                         body='',tags=[plat,kind],files=[],state='等待整理',basis='',author=raw.get('author',''),error=raw.get('error',''),updated=stamp())
            auto=(live and not pending and not old and raw['kind']=='link' and raw.get('url')
                  and not raw.get('files') and not raw.get('error') and getattr(self,'on_link',None))
            write(p/'raw.json',raw)
            item={**initial,**read(p/'info.json'),'state':'下载中' if pending else '等待整理','error':'' if pending else raw.get('error',''),'updated':stamp()}
            if auto:item.update(state='下载中',autoDownload=True,kimiStatus='queued',kimiAt=stamp())
            write(p/'info.json',item)
            if auto:self._dispatch_link(key)
            elif not pending:self.queue(key)
            return True
    def sync(self):
        batch,self.states=read_inbox()
        for row in batch:self.accept(row)
        return self.states
    def retry(self,key):
        p=self.folder/safeid(key);row=read(p/'info.json')
        if not row:raise ValueError('未找到此选题')
        with self.lock:
            if key in self.live:return
            row['state']='等待整理';write(p/'info.json',row);self.queue(key)
    def start(self,history=True):
        for path in self.folder.glob('*/raw.json'):
            info=path.parent/'info.json'
            item=read(info);state=item.get('state')
            if state=='下载中' and item.get('kimiStatus') in ('queued','running'):
                if read(path.parent/'kimi-originals.json'):
                    write(info,dict(item,state='等待整理',kimiStatus='saved'));self.queue(path.parent.name)
                elif item.get('autoDownload') and getattr(self,'on_link',None):
                    self._dispatch_link(path.parent.name)
                else:write(info,dict(item,state='待下载',kimiStatus='failed',error='上次 Kimi 下载中断，请重新下载'))
                continue
            if not state:self.accept(read(path))
            elif state in ('等待整理','整理中','下载中'):self.queue(path.parent.name)
        def worker():
            while True:
                k=self.jobs.get()
                try:self.process(k)
                except Exception:
                    f=self.folder/k/'info.json';item=read(f)
                    if item:write(f,{**item,'state':'待重试','error':'整理未完成，原消息已保留'})
                finally:
                    with self.lock:
                        self.live.discard(k)
                        if read(self.folder/k/'info.json').get('state')=='等待整理':self.queue(k)
                    self.jobs.task_done()
        for i in range(2):threading.Thread(target=worker,daemon=True).start()
        if history:
            def reader():
                while True:
                    try:self.sync()
                    except Exception:self.states=['历史收件箱读取失败，已保留此前选题']
                    threading.Event().wait(60)
            threading.Thread(target=reader,daemon=True).start()
    def process(self,key):
        p=self.folder/safeid(key)
        with self.lock:
            raw=read(p/'raw.json');row=read(p/'info.json');row['state']='整理中';write(p/'info.json',row)
        plat,kind,title=describe(raw);files=[];body='';error=raw.get('error','');basis='';media=''
        url=raw['url'];sourced=raw.get('excerpt','');author=raw.get('author','')
        try:
            for i,name in enumerate(raw.get('files',[])):
                f=Path(name)
                if f.is_symlink() or not f.is_file() or f.resolve().parent!=(self.root/'incoming').resolve():raise ValueError('原件位置无效')
                slot=re.fullmatch(re.escape(key)+r'-(\d+)',f.stem)
                index=int(slot[1]) if slot else i+1
                ext=f.suffix.lower();dest=f'原件-{index:02}'+(ext if ext in VIDEO|IMAGE|{'.txt','.pdf'} else '.bin')
                if not (p/dest).exists():
                    try:os.link(f,p/dest)
                    except OSError:shutil.copyfile(f,p/dest)
                files.append(dest)
            saved=read(p/'kimi-originals.json')
            if not files and url and saved.get('url')==url and saved.get('files'):
                for n in saved['files']:
                    if not re.fullmatch(r'Kimi-(?:正文|原片|发布文案|字幕|配乐|配图-\d{3})[.][a-z0-9]+',n) or (p/n).is_symlink() or not (p/n).is_file():
                        raise ValueError('已存原件缺失，请核对素材目录')
                files=list(saved['files']);error=''
                title=saved.get('title') or title;author=saved.get('author') or author
                if any(Path(n).suffix in VIDEO for n in files):kind='视频'
                if 'Kimi-正文.txt' in files:
                    kind='图文'
                    body=(p/'Kimi-正文.txt').read_text(encoding='utf-8-sig');basis='原文摘录'
                row.update(kimiStatus='saved',kimiAt=saved['at'])
            if not files and url and not error:
                if plat=='微信公众号':
                    title,body,author,files,error=article_download(url,p)
                    basis='公众号正文摘录' if body else ''
                elif plat=='抖音' and kind=='图文':error='已识别抖音图文，点击下载素材获取正文和原图'
                elif kind=='视频' or plat=='小红书':
                    files.append(video_download(url,p));kind='视频'
                else:error='已记录分享链接，暂不支持自动解析此来源'
        except (OSError,subprocess.SubprocessError,http.client.HTTPException,UnicodeError,json.JSONDecodeError):error='未取得原件，请稍后重试'
        except ValueError as e:error=str(e)[:86]
        if kind=='视频' and any(Path(n).suffix.lower() in VIDEO for n in files):
            if getattr(self,'on_video',None):
                with self.lock:
                    if read(p/'raw.json')!=raw:return
                    write(p/'info.json',dict(row,kind=kind,files=files,title=title))
                try:self.on_video(key)
                except (ValueError,OSError):pass
            for name,label in [('Kimi-字幕.txt','原字幕'),('Kimi-发布文案.txt','发布文案')]:
                if name in files:
                    body=(p/name).read_text(encoding='utf-8-sig')
                    basis=label;media=metadata(next(p/n for n in files if Path(n).suffix.lower() in VIDEO));break
        if files and not body:
            from tools.claw_text import extract
            parts=[];methods=[]
            for name in files:
                f=p/name
                if f.suffix not in IMAGE|VIDEO:continue
                description=metadata(f)
                media=media or description
                try:text,method=extract(f)
                except Exception:text,method='','本地识别未完成'
                if text:
                    parts.append(text);methods.append(method)
            if parts:
                body='\n\n'.join(parts);basis='、'.join(dict.fromkeys(methods))+' · 机器识别，待校对'
                write(p/'识别文本.txt',body);files.append('识别文本.txt')
                if not raw.get('title') and not saved.get('title') and plat!='微信公众号':
                    title=clean(raw.get('text'))[:80] if raw.get('files') and clean(raw.get('text')) and not url else clean(body)[:42]
            elif not error:error='已保存附件，暂未识别到可供摘要的文字'
        summary=digest(body) if body else ''
        if not summary and kind=='随手记':
            summary=raw['text'];basis='本人备注'
        if not summary and sourced:
            summary=digest(sourced);basis='收件箱快照摘录'
        if not summary and raw.get('description_summary') and raw.get('title'):
            summary=raw['description_summary'];basis='据作者的作品说明整理'
        if not summary and raw.get('title') and len(raw['title'])>45:
            summary=digest(raw['title']);basis='据作品说明摘录'
        if error and raw.get('resolver_note'):error=raw['resolver_note']+'。'+error
        tags=list(dict.fromkeys([plat,kind]+group((title if body or raw.get('title') else raw['text'].replace(url,'') if url else raw['text'])+' '+summary)))
        if '保存到高赞' in raw['text']:tags.append('高赞')
        state=('待校对' if '机器识别' in basis else '已整理') if summary and not error else ('待提取' if files else '待下载')
        if state=='已整理' and has_video(dict(kind=kind,files=files)):state='仅文字整理，视频未核验'
        row.update(title=title,author=author,kind=kind,body=summary,basis=basis,files=files,media=media,error=error,tags=tags,state=state,updated=stamp())
        with self.lock:
            if read(p/'raw.json')!=raw:return
            report='\n\n'.join([title,row['received'],plat+' / '+kind,'原消息\n'+raw['text'],url,'来源说明\n'+basis,'摘要\n'+(summary or '尚无可核实的摘要'),error,media])
            write(p/'选题记录.txt',report)
            write(p/'info.json',row)
        if kind=='图文' and files and getattr(self,'on_article',None):
            try:self.on_article(key)
            except (ValueError,OSError):pass
    def package(self,key,sink):
        p=self.folder/safeid(key)
        with self.lock:
            data=read(p/'info.json')
            if not data:raise ValueError('未找到此选题')
            with zipfile.ZipFile(sink,'w') as z:
                if has_video(data) and data.get('files'):
                    z.writestr('视频视听核验.txt',verified_video(p,data) or '仅原件和文字整理，视频未通过视听核验，不能作为完整拆解。')
                extra=read(p/'review.json')
                if extra and extra.get('source')==data['updated']:
                    z.writestr('文字摘要.txt' if has_video(data) else '整理摘要.txt','\n\n'.join([extra['title'],data['basis'],extra['summary'],'、'.join(extra['tags'])]))
                for name in ['选题记录.txt']+data['files']:
                    f=p/Path(name).name
                    if f.is_file() and not f.is_symlink():z.write(f,f.name)
                if not (p/'选题记录.txt').is_file():z.writestr('原消息.txt',data['raw']+'\n'+data['url'])
