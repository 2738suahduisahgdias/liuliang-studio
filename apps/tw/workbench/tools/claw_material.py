"""Claw video and article bundles. Original inbox files never move or change."""
from pathlib import Path
import studio_lock as fcntl
import errno,hashlib,json,os,shutil,subprocess,tempfile,threading,unicodedata,re,time
from tools import claw_library as lib
from tools.claw_text import _probe, _PYTHON
import sys
ROOT=Path(os.getenv('TW_DOWNLOADS',str(Path.home()/'Downloads'/'LiuLiang')))
DEMUX=Path(os.getenv('TW_STEM_PYTHON',sys.executable))
BUSY={'queued','copy','speech','music','checking'}
NAMES={'video':'视频','copy':'文案','music':'BGM'}
def title_name(s,fallback='未命名视频'):
    text=unicodedata.normalize('NFC',s)
    text=re.sub(r'https?://\S+','',text)
    text=re.sub(r'^.*?复制打开抖音.*?】','',text)
    text=re.sub(r'[\\/:*?"<>\x00-\x1f]',' ',text)
    text=lib.clean(text).strip('. ') or fallback
    return text.encode()[:216].decode('utf-8','ignore').rstrip('. ')

def safe_file(p):
    return p.is_file() and not p.is_symlink() and p.stat().st_size>0

def folder(key,name):
    if not name or name.startswith('.') or Path(name).name!=name:return
    dest=ROOT/name;tag=dest/'.claw.json'
    if dest.is_symlink() or not dest.is_dir() or not safe_file(tag):return
    try:
        if lib.read(tag).get('id')==key:return dest
    except (OSError,ValueError,AttributeError):return

def allocate(key,title,prior,fallback='未命名视频'):
    if not ROOT.is_dir() or ROOT.is_symlink():raise ValueError('请连接 Kimi 下载盘 EXTERNAL_USB')
    old=folder(key,prior)
    if old:return old
    base=title_name(title,fallback)
    for i in range(1,1000):
        name=base if i==1 else f'{base}（{i}）'
        d=ROOT/name
        try:d.mkdir(mode=0o700)
        except FileExistsError:
            if folder(key,name):return d
            continue
        lib.write(d/'.claw.json',dict(id=key,title=title))
        return d
    raise ValueError('同名目录过多，请检查下载目录')

def video(row):
    names=[n for n in row.get('files',[]) if Path(n).name==n and Path(n).suffix.lower() in lib.VIDEO]
    return names[0] if len(names)==1 else None

def article_files(row):
    """Map original inbox filenames to stable, human-readable names in the Kimi folder."""
    if row.get('kind')!='图文' or video(row):return {}
    names={}
    for src in row.get('files',[]):
        if Path(src).name!=src or src.startswith('.'):raise ValueError('图文原件路径异常')
        name=src.removeprefix('Kimi-')
        if not name or name.startswith('.') or Path(name).name!=name:raise ValueError('图文目标路径异常')
        if name in names.values():raise ValueError('图文原件重名')
        names[src]=name
    return names

def snapshot(record):
    s=lib.read(record/'material.json')
    if not s:return {}
    try:
        d=folder(record.name,s.get('name'))
        if s.get('name') and not d:
            return dict(s,state='offline',percent=None,label='下载目录不可用',error='请检查 EXTERNAL_USB 是否连接或文件夹是否已移动',ready=[])
        if d:
            expected=set(s['expected']) if s.get('kind')=='图文' else set(NAMES)
            ready=[k for k,v in s.get('files',{}).items() if k in expected and Path(v['name']).name==v['name'] and
                   safe_file(d/v['name']) and (d/v['name']).stat().st_size==v['size']]
            if s.get('state')=='done' and set(ready)!=expected:
                s.update(state='partial',label='素材缺失',percent=len(ready)*100//max(1,len(expected)),error='部分文件已移动或发生变化')
            s['ready']=ready
    except OSError:return dict(state='offline',label='下载盘不可用',ready=[])
    return s

def digest(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1048576),b''):h.update(b)
    return h.hexdigest()

def audio(path,expected=0):
    if not safe_file(path):return False
    try:
        result=subprocess.run(['ffprobe','-v','error','-protocol_whitelist','file,pipe','-format_whitelist',
          'mov,mp4,m4a,3gp,3g2,mj2,mp3,aac,flac,wav,ogg,matroska,webm','-show_entries',
          'stream=codec_type:format=duration','-of','json',str(path)],capture_output=True,timeout=20,check=True)
        meta=json.loads(result.stdout)
        return {r['codec_type'] for r in meta['streams']}=={'audio'} and float(meta['format']['duration'])>=max(.24,expected-.35)
    except (OSError,ValueError,KeyError,subprocess.SubprocessError):return False

def run_model(mode,src,tmp,callback):
    music=mode=='music'
    out=tmp/('stem.mp3' if music else 'script.txt')
    meter=tmp/(mode+'.progress')
    exe=DEMUX if music else _PYTHON
    code=Path(__file__).with_name('claw_stems.py' if music else 'claw_transcript.py')
    if not exe.is_file():raise ValueError('本机缺少音频处理工具')
    cmd=[str(exe),'-B',str(code),str(src),str(out),str(meter)]
    if not music:
        title=lib.read(src.parent/'material.json').get('name')
        if title:cmd.append(title[:90])
    with subprocess.Popen(cmd,
                          stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                          env={**os.environ,'HF_HUB_DISABLE_TELEMETRY':'1'}) as proc:
        start=time.monotonic();prev=None
        try:
            while proc.poll() is None:
                if time.monotonic()-start>14400:raise ValueError('音频处理超时')
                v=meter.read_text().strip() if meter.exists() else ''
                if v.isdigit() and v!=prev:callback(min(99,int(v)));prev=v
                try:proc.wait(1)
                except subprocess.TimeoutExpired:pass
        finally:
            if proc.poll() is None:proc.kill()
        if proc.returncode!=0:return None
    return out if safe_file(out) else None

class Bundles:
    def __init__(self,box,deleted):
        self.box=box;self.deleted=deleted;self.live=set();self.slot=threading.Semaphore(1);self.article_slot=threading.Semaphore(1)

    def record(self,key):
        r=self.box.folder/lib.safeid(key)
        if 'claw-'+key in self.deleted() or r.is_symlink() or not (r/'info.json').is_file():raise ValueError('收件不存在或已移入回收站')
        return r

    def reveal(self,key):
        r=self.record(key);d=folder(key,lib.read(r/'material.json').get('name'))
        if not d:raise ValueError('请检查下载盘和素材目录')
        os.startfile(d) if os.name=='nt' else subprocess.run(['open',str(d)],timeout=12,check=True)
        return dict(detail='已在访达中打开素材目录')

    def start(self,key):
        with self.box.lock:
            r=self.record(key);row=lib.read(r/'info.json')
            if key in self.live:return dict(started=False,detail='素材正在处理')
            assets=article_files(row)
            if not assets and not video(row):raise ValueError('尚未取得可保存的原件')
            s=snapshot(r)
            if s.get('state')=='done' and (not assets or set(s.get('expected',[]))==set(assets)):
                return dict(started=False,detail='素材已保存')
            if assets:
                s.update(kind='图文',expected=list(assets),files={},ready=[])
            lock=(r/'material.lock').open('a')
            try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:
                lock.close()
                return dict(started=False,detail='素材正在处理')
            self.live.add(key)
            try:
                lib.write(r/'material.json',dict(s,state='queued',label='等待整理素材',percent=90 if assets else len(s.get('ready',[]))*100//3,error=''))
                threading.Thread(target=self.work,args=(key,lock),name='claw-material-'+key[:8],daemon=True).start()
            except Exception:lock.close();self.live.discard(key);raise
            return dict(started=True,detail='已加入素材下载队列')

    def resume(self):
        for path in self.box.folder.glob('*/info.json'):
            try:
                manifest=lib.read(path.parent/'material.json')
                if manifest.get('state') in BUSY or (not manifest and article_files(lib.read(path))):
                    self.start(path.parent.name)
            except (ValueError,OSError):continue

    def work(self,key,lock):
        r=self.box.folder/key;status=r/'material.json'
        s=lib.read(status);files=s.setdefault('files',{})
        def update(state,label,percent,error=''):
            s.update(state=state,label=label,percent=percent,error=error,at=lib.stamp(),ready=list(files))
            lib.write(status,s)
        try:
            slot=self.article_slot if s.get('kind')=='图文' else self.slot
            with slot,tempfile.TemporaryDirectory(prefix='claw-bundle-') as tmp:
                self.record(key)
                row=lib.read(r/'info.json')
                assets=article_files(row)
                if not assets:
                    src=r/video(row)
                    if not safe_file(src):raise ValueError('找不到视频原件')
                raw=lib.read(r/'raw.json');original=lib.read(r/'kimi-originals.json')
                review=lib.read(r/'review.json')
                title=(review.get('title') if review and review.get('source')==row.get('updated') else '') or original.get('title') or row['title']
                d=allocate(key,title,s.get('name'),'未命名图文' if assets else '未命名视频')
                s['name']=d.name
                def save(kind,name,source,via):
                    self.record(key)
                    if not folder(key,d.name):raise ValueError('素材目录不可用')
                    dest=d/name
                    if dest.is_symlink():raise ValueError('素材路径异常')
                    if dest.exists():
                        if digest(dest)!=digest(source):raise ValueError('同名文件被修改，已保留原件')
                    else:
                        out=tempfile.NamedTemporaryFile(dir=d,prefix='.writing-',delete=False)
                        hold=Path(out.name)
                        try:
                            with out,source.open('rb') as f:shutil.copyfileobj(f,out,1024*1024)
                            if digest(hold)!=digest(source):raise ValueError('文件校验未通过')
                            try:os.link(hold,dest)
                            except OSError as exc:
                                if exc.errno not in (errno.ENOTSUP,errno.EOPNOTSUPP,errno.EPERM):raise
                                # exFAT cannot link. Reserve exclusively so another file is never overwritten.
                                with dest.open('xb') as target:
                                    try:
                                        with hold.open('rb') as source_file:shutil.copyfileobj(source_file,target,1024*1024)
                                        target.flush()
                                        if digest(dest)!=digest(hold):raise ValueError('文件校验未通过')
                                    except Exception:
                                        dest.unlink(missing_ok=True)
                                        raise
                        finally:hold.unlink(missing_ok=True)
                    files[kind]=dict(name=name,via=via,size=dest.stat().st_size,sha=digest(dest))
                if assets:
                    total=len(assets)
                    for i,(source,name) in enumerate(assets.items()):
                        update('copy',f'保存图文 {i+1}/{total}',90+i*9//total)
                        if not safe_file(r/source):raise ValueError('找不到图文原件，请核对收件箱')
                        save(source,name,r/source,'原件')
                    update('checking','核对图文',99)
                    if not all(safe_file(d/v['name']) and digest(d/v['name'])==v['sha'] for v in files.values()):
                        raise ValueError('图文校验未通过')
                    update('done','下载完成',100)
                    return
                for k,f in list(files.items()):
                    if Path(f['name']).name!=f['name'] or not safe_file(d/f['name']) or digest(d/f['name'])!=f['sha']:files.pop(k)
                update('copy','正在核对视频',40)
                streams,duration=_probe(src)
                if 'video' not in streams or not duration:raise ValueError('原片无法播放')
                if 'video' in files and digest(src)!=files['video']['sha']:raise ValueError('原片已变更，已保留原文件夹')
                if 'video' not in files:save('video','视频'+src.suffix.lower(),src,'原片')
                tmp=Path(tmp);notes=[]
                if 'copy' not in files:
                    update('speech','提取文案',45)
                    try:
                        sections=[];via=[]
                        for name,label in [('Kimi-发布文案.txt','发布文案'),('Kimi-字幕.txt','原字幕')]:
                            if name in row['files'] and safe_file(r/name):
                                sections.append((label,(r/name).read_text(encoding='utf-8-sig').strip()));via.append(label)
                        if not sections and 'audio' in streams:
                            transcript=run_model('speech',src,tmp,lambda n:update('speech','口播转写',45+n*20//100))
                            if transcript:
                                sections.append(('口播转写 · 待校对',transcript.read_text().strip()));via.append('口播转写')
                        if not sections and safe_file(r/'识别文本.txt'):
                            label='画面识字' if 'OCR' in row.get('basis','') else '机器转写'
                            sections.append((label+' · 待校对',(r/'识别文本.txt').read_text().strip()));via.append(label)
                        if (not sections and '#' in original.get('title','') and '的作品】' in raw.get('text','')
                                and original['title'].split('#')[0].strip() in raw['text'].split('的作品】',1)[1]):
                            sections.append(('原分享文案与话题 · 未识别到口播',original['title']));via.append('分享文案与话题')
                        if sections and all(v for _,v in sections):
                            copy=tmp/'copy.txt'
                            copy.write_text('\n\n'.join(label+'\n'+v for label,v in sections)+'\n',encoding='utf-8')
                            save('copy','文案.txt',copy,'、'.join(via))
                        else:notes.append('未取得可核实的文案')
                    except (OSError,ValueError,subprocess.SubprocessError) as e:notes.append(str(e) if type(e)==ValueError else '文案提取失败')
                if 'music' not in files:
                    update('music','提取 BGM',65)
                    try:
                        music=next((r/n for n in row['files'] if re.fullmatch(r'Kimi-配乐\.(mp3|m4a|aac|flac|wav|ogg)',n) and audio(r/n)),None)
                        if music:save('music','BGM'+music.suffix,music,'原配乐')
                        elif 'audio' in streams:
                            stem=run_model('music',src,tmp,lambda n:update('music','分离人声与 BGM',65+n*34//100))
                            if stem and audio(stem,duration):save('music','BGM.mp3',stem,'本机分离，可能含环境音')
                            else:notes.append('未取得可用的独立配乐')
                        else:notes.append('原视频没有音轨')
                    except (OSError,ValueError,subprocess.SubprocessError) as e:notes.append(str(e) if type(e)==ValueError else '配乐处理失败')
                update('checking','核对文件',99)
                if set(files)==set(NAMES) and all(safe_file(d/f['name']) and digest(d/f['name'])==f['sha'] for f in files.values()):
                    update('done','下载完成',100)
                else:update('partial','部分完成',min(99,len(files)*100//3),'，'.join(notes) or '文件未通过校验')
        except Exception as e:
            update('partial' if files else 'failed','部分完成' if files else '保存失败',min(99,len(files)*100//(len(s.get('expected',[])) or 3)),str(e)[:96] if type(e)==ValueError else '请检查下载盘、原片或剩余空间')
        finally:
            lock.close()
            with self.box.lock:self.live.discard(key)
