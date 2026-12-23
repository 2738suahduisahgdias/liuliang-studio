"""本地数据与制作流程。所有可变记录都留在本项目内。"""
from pathlib import Path
from datetime import datetime,date,timezone,timedelta
import shutil, os, re, json, tempfile, subprocess, io, zipfile, hashlib, html
from threading import RLock
ROOT=Path(__file__).resolve().parent
BASE=Path(os.environ.get('TW_LOCAL_DIR', ROOT/'local')).resolve()
LOCK=RLock()
R=BASE/'runtime'
INBOX=BASE/'reports'
ST=BASE/'studio'
OUT=BASE/'每日图文'
for folder in [R,ST,OUT,INBOX]:folder.mkdir(exist_ok=True,parents=True)
TZ=timezone(timedelta(hours=8))
def now():return datetime.now(TZ).isoformat(timespec='seconds')
def today():return now()[:10]
def read(path,default=None):
    return json.loads(path.read_text(encoding='utf-8')) if path.is_file() else default
def save(path,obj):
    path.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile('w',encoding='utf-8',dir=path.parent,delete=False) as f:
        json.dump(obj,f,ensure_ascii=False,indent=2,allow_nan=False)
    os.replace(f.name,path)
def locked():return LOCK
def day(s):
    if not isinstance(s,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',s):raise ValueError('日期格式应为年-月-日')
    return date.fromisoformat(s).isoformat()
def check_pack(pack):
    day(pack['date'])
    if not isinstance(pack,dict) or not isinstance(pack.get("topic"),str):raise ValueError("选题格式无效")
    if not pack['topic'].strip():raise ValueError('选题不能为空')
    if len(pack["topic"])>120: raise ValueError("选题不超过 120 字")
    def check(s,n,label):
        if not isinstance(s,str) or not s.strip() or len(s)>n:raise ValueError(label+'不能为空，且最多 '+str(n)+' 字')
    for plat,n,limit in [('xhs',20,1000),('wx',32,18000)]:
        check(pack[plat]['title'],n,'小红书标题' if plat=='xhs' else '公众号标题')
        check(pack[plat]['body'],limit,'正文')
    check(pack['wx']['cover'],34,'公众号封面')
    fmt=pack.get('wxFormat','news')
    if fmt not in ('news','newspic'):raise ValueError('公众号发表类型无效')
    if fmt=='newspic' and not pack.get('wxpic'):raise ValueError('本期还没有独立贴图稿')
    if 'wxpic' in pack:
        pic=pack['wxpic']
        check(pic['title'],32,'贴图标题')
        check(pic['body'],18000,'贴图说明')
        if not 1<=len(pic['cards'])<=20:raise ValueError('公众号贴图支持 1 至 20 张图')
        for c in pic['cards']:
            check(c['title'],60,'贴图页标题');check(c['text'],320,'贴图页文字')
    cards=pack['xhs']['cards']
    if not 2<=len(cards)<=9:raise ValueError('当前版式支持 2 到 9 张图')
    for c in cards:
        check(c['title'],50,'图卡标题');check(c['text'],150,'图卡文字')
def fingerprint(obj):return hashlib.sha256(json.dumps([2,obj],sort_keys=True,ensure_ascii=False).encode()).hexdigest()[:16]
def editor(d):
    data=read(ST/(day(d)+'.json'))
    if not data:raise ValueError('没有找到该日图文')
    return data
def render_pack(pack,old,work):
    """Keep the exact original artwork when selecting a format or editing only captions."""
    prev=OUT/pack['date']/fingerprint(old) if old else None
    render={}
    sections=[
        (['wx','xhs'],lambda p:(p['wx']['cover'],p['xhs']['cards']),['wx.png']+[f'{i+1:02}.png' for i in range(len(pack['xhs']['cards']))]),
    ]
    if pack.get('wxpic'):
        sections.append((['wxpic'],lambda p:p.get('wxpic',{}).get('cards'),[f'wxpic-{i+1:02}.png' for i in range(len(pack['wxpic']['cards']))]))
    for keys,content,files in sections:
        if prev and content(old)==content(pack) and all((prev/x).is_file() for x in files):
            for name in files:shutil.copyfile(prev/name,work/name)
        else:render.update({k:pack[k] for k in keys})
    if not render:return
    if not shutil.which("node"):raise ValueError("请安装 Node.js 20.9 或以上版本")
    source=work/'render.json'
    save(source,render)
    res=subprocess.run(['node',str(ROOT/'tools/render.cjs'),str(source),str(work)],timeout=150,capture_output=True,text=True)
    source.unlink()
    if res.returncode:
        if 'Cannot find module' in res.stderr:raise ValueError('缺少 sharp，请在 apps/tw 目录运行 npm install')
        message=next((s for s in res.stderr.splitlines() if s.startswith('Error:')), '请检查排版依赖')
        raise ValueError('排版未完成，请检查图中文字长度。'+message[:140])
def render_version(pack,old=None):
    d=day(pack['date'])
    if old and old['date']!=d:old=None
    ver=fingerprint(pack)
    dest=OUT/d/ver
    if not dest.exists():
        dest.parent.mkdir(exist_ok=True,parents=True)
        with tempfile.TemporaryDirectory(dir=dest.parent) as td:
            work=Path(td)
            save(work/'原稿.json',pack)
            render_pack(pack,old,work)
            if pack.get('wxpic'):
                pic=pack['wxpic']
                (work/'公众号贴图.txt').write_text(pic['title']+'\n\n'+pic['body'],encoding='utf8')
                for i in range(len(pic['cards'])):
                    if not (work/f'wxpic-{i+1:02}.png').is_file():raise ValueError('缺少贴图第 '+str(i+1)+' 张')
            for image in ['wx.png']+[f'{i+1:02}.png' for i,_ in enumerate(pack['xhs']['cards'])]:
                if not (work/image).exists():raise ValueError('缺少图片 '+image)
            for platform,name in [('wx','公众号'),('xhs','小红书')]:
                item=pack[platform];(work/(name+'.txt')).write_text(item['title']+'\n\n'+item['body'],encoding='utf8')
            p=pack['wx'];text=''.join('<p>'+html.escape(t).replace('\n','<br>')+'</p>' for t in p['body'].split('\n\n'))
            (work/'公众号.html').write_text('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html.escape(p['title'])+'</title><article style="max-width:640px;margin:32px auto;padding:0 16px;line-height:1.85;font-size:17px;color:#1d2642"><h1 style="line-height:1.4">'+html.escape(p['title'])+'</h1><img src="wx.png" width="100%">'+text+'</article>',encoding='utf8')
            os.replace(work,dest)
    return dest
def make(pack,previous=None):
    d=day(pack['date']);f=ST/(d+'.json')
    with locked():
        check_pack(pack)
        old=read(f)
        if old and old!=pack and fingerprint(old)!=previous:raise ValueError('稿件已更新，请刷新核对后再保存')
        dest=render_version(pack,old)
        if old and old!=pack:save(R/'versions'/d/(fingerprint(old)+'.json'),old)
        if old!=pack:
            save(f,pack)
        return str(dest)
def bundle(d,only='all',version=None):
    """An open preview keeps its own immutable artwork and text after another save."""
    d=day(d)
    if version is None:version=fingerprint(editor(d))  # Legacy links and local CLI.
    if not re.fullmatch(r'[0-9a-f]{16}',version):
        raise ValueError('稿件版本无效，请刷新刘量 · AI 图文运营工作台')
    dest=OUT/d/version
    pack=read(dest/'原稿.json')
    if not pack or pack.get('date')!=d or fingerprint(pack)!=version:
        raise ValueError('此预览版本已不可用，请刷新刘量 · AI 图文运营工作台后重新核对')
    groups={'news':['wx.png','公众号.txt','公众号.html'],
            'xhs':['小红书.txt']+[f'{i+1:02}.png' for i in range(len(pack['xhs']['cards']))]}
    if pack.get('wxpic'):
        groups['newspic']=['公众号贴图.txt']+[f'wxpic-{i+1:02}.png' for i in range(len(pack['wxpic']['cards']))]
    if only!='all' and only not in groups:
        raise ValueError('此版本没有所选平台的稿件，请重新核对')
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for group,files in groups.items():
            if only!='all' and only!=group:continue
            for filename in files:
                f=dest/filename
                if f.is_symlink() or not f.is_file():raise ValueError('此预览版本的文件不完整，请重新核对')
                name='公众号贴图/'+f.name if only=='all' and group=='newspic' else f.name
                z.write(f,name)
    return buf.getvalue()
