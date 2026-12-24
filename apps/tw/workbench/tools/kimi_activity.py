"""Read-only, job-scoped activity. Never return commands, URLs, page text or model messages."""
import hashlib
import json
import re
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import ops

SESSIONS = Path.home()/'.kimi-code/sessions'
STEPS = {
    'enter':'已点击创作首页的贴图入口','received':'已将清单原图交给贴图区域的本地上传控件',
    'galleryReady':'贴图缩略图已全部加载','galleryReopened':'已重开贴图并核实图片区数量',
    'account':'已核对目标账号和重复稿件', 'editor':'已定位可见的贴图图片区',
    'upload':'正在向贴图图片区上传原图', 'copy':'正在填入贴图标题与说明',
    'saved':'已保存，等待从草稿箱重开', 'reopen':'正在重开草稿核对类型和图序',
    'wrong':'贴图核验未通过，已停止本次操作',
}
PICTURE_RULES = """本单唯一允许的类型是公众号贴图（newspic）。只从后台可见的「贴图」入口进入，旧长文页和长文草稿一律不操作。禁止向正文、富文本框、封面或隐藏输入框插入原图，禁止使用页面中第一个文件框或通用文件选择器。仅可从可见的贴图图片区「本地上传」选择本单原图。本次操作的目标编辑页若无法确认入口归属、发现图片落在正文、图片区数量不符或出现类型冲突，立即停止，不保存、不发表、不自行清空或删除，返回 blocked。选择文件成功和页面图片总数都不能证明贴图成功。"""
PREP_RULES = PICTURE_RULES + """
在 贴图进度.jsonl 按实际进度追加 account 已查重、copy 开始填写说明、saved 已保存、reopen 开始重开或 wrong 本次目标页区域错误。只读核对上次错误页不记为本次 wrong。每行是仅含 at（实际时间 ISO8601 带时区）和 step 的 JSON。进入贴图、上传及缩略图数量由专用程序写入。
保存之前须核对贴图图片列表与清单完全一致、正文中没有插图。保存后从草稿箱重开同一稿，确认仍是贴图，逐张核对图片内容和顺序。只有确认无误才可返回 ready，额外返回 pictureProof 对象，字段 articleType 为 newspic，reopened 为 true，galleryVisible 为 true，galleryFiles 为按重开后贴图区域实际顺序逐一比对得到的原文件名数组，inlineImages 为正文插图数（必须为整数 0）。若不能确认，停止并说明原因。"""
SUBMIT_RULES = """只允许发表公众号贴图（newspic）。提交前重查同一稿的可见贴图图片区、实际图数、图序、首图和正文无插图，与核验结果.json 中的 pictureProof 逐项对照。不可使用文章、长文、正文插图、封面代替贴图。任何一项不符或无法核实都必须停止，禁止点击发表、另建、改稿、重新上传或切换类型。"""

def picture_proof(result, manifest):
    proof = result.get('pictureProof')
    n = manifest.get('images')
    if type(n) is not int or not 1 <= n <= 20 or not isinstance(proof,dict):
        return False
    expected = ['wxpic-%02d.png'%i for i in range(1,n+1)]
    return (manifest.get('files') == ['公众号贴图.txt'] + expected
            and manifest.get('platform') == 'wechat_mp'
            and proof.get('articleType') == 'newspic'
            and proof.get('galleryVisible') is True and proof.get('reopened') is True
            and type(proof.get('inlineImages')) is int and proof['inlineImages'] == 0
            and proof.get('galleryFiles') == expected)

def lines(path,limit):
    if path.is_symlink() or not path.is_file():return
    with path.open('rb') as f:
        if f.seek(0,2)>limit:
            f.seek(-limit,2)
            f.readline()
        else:f.seek(0)
        for line in f:
            if len(line)>2_000_000:continue
            try:row=json.loads(line)
            except (ValueError,RecursionError):continue
            if isinstance(row,dict):yield row

def fragment(text,key):
    pos=text.find('{"'+key+'"')
    if pos<0:return {}
    try:obj=json.JSONDecoder().raw_decode(text[pos:])[0]
    except (ValueError,RecursionError):return {}
    return obj if isinstance(obj,dict) else {}

@lru_cache(maxsize=48)
def wire_steps(path,mtime,size,kind,files):
    calls={}
    steps={}
    for row in lines(path,8_000_000):
        if row.get('type')!='context.append_loop_event':continue
        e=row.get('event')
        if not isinstance(e,dict) or not isinstance(e.get('toolCallId'),str):continue
        key=e['toolCallId']
        at=row.get('time')
        if type(at) is not int or not 1_500_000_000_000<at<4_000_000_000_000:continue
        if e.get('type')=='tool.call':
            name=str(e.get('name','')).split('__')[-1]
            args=str(e.get('args',{}))[:16000]
            label=None
            if name=='list_pages' or 'list_tabs' in args:label='定位浏览器工作页'
            if name in ('upload_file','upload_files') or 'upload_file' in args:label='选择原图'
            if name=='take_snapshot' or 'snapshot' in args:label='读取当前页面'
            if name=='evaluate_script' or 'evaluate' in args:label='核对编辑页'
            calls[key]=(at,label)
            continue
        if e.get('type')!='tool.result':continue
        start,label=calls.pop(key,(None,None))
        r=e.get('result')
        if not isinstance(r,dict) or not start:continue
        text=r.get('output','')
        if not isinstance(text,str):continue
        if label and r.get('isError'):
            steps['error']=(at,label+'时工具报错')
            continue
        if label and 'login' not in steps and ('草稿箱' in text and '贴图' in text):
            steps['login']=(at,'读取到草稿箱和贴图入口')
        if kind=='wxpic' and '选择或拖拽图片' in text and '保存为草稿' in text:
            steps.setdefault('page',(at,'检测到贴图编辑页的图片添加入口'))
        data=fragment(text,'ok').get('data')
        if isinstance(data,dict) and data.get('success') is True and isinstance(data.get('files'),list):
            selected=[Path(x).name for x in data['files'] if isinstance(x,str)]
            if selected and tuple(selected)==files and data.get('fileCount')==len(files):
                steps['files']=(at,'浏览器已接收 %d 个文件，尚未核实图片位置'%len(files))
        if kind!='wxpic':continue
        imgs=fragment(text,'imgCount').get('imgs')
        if isinstance(imgs,list):
            n=sum(1 for v in imgs if isinstance(v,dict) and 'js_insertlocalimg' in str(v.get('cls','')))
            if n:steps['inline']=(at,'检测到 %d 张正文插图，不能计为贴图'%n)
        rich=fragment(text,'fis').get('rich')
        if isinstance(rich,list) and any(isinstance(v,dict) and v.get('rect')==[0,0,0,0] and v.get('imgs') and 'rich_media_content' in str(v.get('cls','')) for v in rich):
            steps['hidden']=(at,'检测到隐藏的正文编辑区含图片')
    if calls:
        at,label=max(calls.values(),key=lambda v:v[0])
        if label:steps['waiting']=(at,label+'，等待工具返回')
    return steps

def activity(folder,job):
    jid=job.get('id','')
    if not re.fullmatch('[a-f0-9]{24}',jid) or folder.name!=jid or folder.is_symlink():return {}
    mf=folder/'发布清单.json'
    if mf.is_symlink():return {}
    m=ops.read(mf,{})
    if not m or m.get('version')!=job.get('version'):return {}
    files=tuple(m['files'][1:])
    digest=hashlib.sha256(str(folder.resolve()).encode()).hexdigest()[:12]
    root=SESSIONS/('wd_'+jid+'_'+digest)
    steps={}
    if root.is_dir() and not root.is_symlink():
        for p in sorted(root.glob('session_*/agents/main/wire.jsonl'))[-6:]:
            if p.is_symlink() or not p.resolve().is_relative_to(root.resolve()):continue
            st=p.stat()
            for k,v in wire_steps(p,st.st_mtime_ns,st.st_size,job['kind'],files).items():
                if k not in steps or v[0]>steps[k][0]:steps[k]=v
    if job.get('kind')=='wxpic':
        for row in lines(folder/'贴图进度.jsonl',65536):
            try:
                dt=datetime.fromisoformat(row['at'])
                if not dt.tzinfo or not mf.stat().st_mtime-10<=dt.timestamp()<=datetime.now().timestamp()+5:continue
                at=int(dt.timestamp()*1000)
            except (KeyError,TypeError,ValueError,OverflowError):continue
            key=row.get('step')
            if not isinstance(key,str):continue
            if key in STEPS:steps[key]=(at,STEPS[key])
            if key=='gallery' and type(row.get('count')) is int and 0<=row['count']<=20:
                steps[key]=(at,'贴图图片区可见 %d / %d 张'%(row['count'],len(files)))
    if job.get('state')!='preparing':steps.pop('waiting',None)
    if not steps:return {}
    conflict='wrong' in steps or ('inline' in steps and 'hidden' in steps)
    if conflict:steps.pop('waiting',None)
    events=[dict(at=datetime.fromtimestamp(at/1000,ops.TZ).isoformat(timespec='seconds'),label=s)
            for at,s in sorted(steps.values())]
    return dict(events=events,conflict=conflict)

def report(folder,job):
    try:return activity(folder,job)
    except (ValueError,KeyError,OSError,TypeError,OverflowError,RecursionError,AttributeError):return {}
