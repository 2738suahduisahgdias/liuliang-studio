"""Local authenticated product assets. Only initial image submission spends credits."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import struct
import stat
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from model_runtime import HERE, PYTHON, STUDIO_STORE, find_blender, find_pbr, save

ROOT=STUDIO_STORE
BLENDER=find_blender()
SKILL=find_pbr()
PREFIX='/liuliang/films/hy3d'
MODELS={'flash':'hy-3d-3.6-flash','standard':'hy-3d-3.6'}
ENDPOINT='https://tokenhub.tencentmaas.com/v1/api/3d/'
CLI_CONFIG=Path.home()/'.thcli/default.tokenhub.json'
FILES={'open.png':'image/png','parts.glb':'model/gltf-binary','input.jpg':'image/jpeg','white.glb':'model/gltf-binary','scene.blend':'application/octet-stream',
       'preview.png':'image/png','render.png':'image/png','report.json':'application/json'}
LOCK=threading.Lock()
active=None

class Problem(Exception):
    pass

def credentials(override=''):
    # Resolve at request time. Never send a stored value to the client.
    for key,name in [(override,'本次输入'),(os.getenv('TOKENHUB_API_KEY',''),'环境变量')]:
        if key.strip():
            return key.strip(),name
    try:
        if CLI_CONFIG.is_symlink() or not CLI_CONFIG.is_file():
            return '',None
        def open_config(path, flags):
            return os.open(path, flags | getattr(os,'O_NOFOLLOW',0) | getattr(os,'O_NONBLOCK',0))
        with open(CLI_CONFIG,'rb',opener=open_config) as fp:
            st=os.fstat(fp.fileno())
            if ((os.name!='nt' and (st.st_uid!=os.getuid() or st.st_mode&0o077))
                or not stat.S_ISREG(st.st_mode) or st.st_size>1024**2):
                return '',None
            key=json.load(fp)['sites']['cn']['gz']['th']['default']
        if isinstance(key,str) and re.fullmatch(r'sk-[!-~]{5,1021}',key) and '*' not in key:
            return key,'TokenHub CLI · default / cn / gz'
    except (OSError,TypeError,ValueError,KeyError,RecursionError):
        pass
    return '',None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None

def request(action, payload, key):
    req=urllib.request.Request(ENDPOINT+action, data=json.dumps(payload).encode(),
        headers={'Content-Type':'application/json','Authorization':'Bearer '+key})
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=70) as res:
            result=json.loads(res.read(2_000_000))
    except urllib.error.HTTPError as e:
        if e.code in (401,403):
            raise Problem('腾讯鉴权未通过，请核对 TokenHub 密钥、模型权限与 IP 白名单。') from None
        raise Problem(f'腾讯接口返回 HTTP {e.code}，请在 TokenHub 核对额度和任务记录。') from None
    except (OSError,ValueError):
        raise Problem('连接腾讯接口中断。若已提交，请先核对腾讯任务记录，避免重复扣费。') from None
    if not isinstance(result,dict) or result.get('error'):
        raise Problem('腾讯接口返回错误，请核对 TokenHub 任务记录。')
    return result

def validate_glb(blob):
    # Accept only self-contained binary geometry. No local or external URIs.
    if len(blob)<24 or struct.unpack_from('<4sII',blob)!=(b'glTF',2,len(blob)):
        raise Problem('文件不是完整的 GLB 2.0。')
    length,kind=struct.unpack_from('<I4s',blob,12)
    if kind!=b'JSON' or length>min(16*1024**2,len(blob)-20):
        raise Problem('白模描述损坏或过大。')
    doc=json.loads(blob[20:20+length].decode('utf8'))
    def check(value):
        if isinstance(value,dict):
            if 'uri' in value:
                raise Problem('请使用不引用外部资源的单文件 GLB。')
            for item in value.values():
                check(item)
        elif isinstance(value,list):
            for item in value:
                check(item)
    check(doc)
    if not doc.get('meshes') or len(doc.get('buffers',[]))!=1:
        raise Problem('没有可用的白模网格。')

def download(url):
    parts=urllib.parse.urlsplit(url)
    if (parts.scheme!='https' or parts.port not in (None,443) or parts.username is not None
        or not re.fullmatch(r'[a-z0-9.-]+\.(?:myqcloud\.com|tencentcos\.cn|tencent-cloud\.com|tencentmaas\.com|qcloudimg\.com)',parts.hostname or '')):
        raise Problem('模型下载地址未识别，请保留任务号并核对腾讯返回的域名。')
    with urllib.request.build_opener(NoRedirect).open(url,timeout=180) as res:
        limit=160*1024**2
        data=res.read(limit+1)
        if len(data)>limit:
            raise Problem('白模超过 160 MB，请降低面数。')
        return data

def read(path):
    return json.loads(path.read_text(encoding='utf8'))

def jobdir(jid):
    if not isinstance(jid,str) or not re.fullmatch('[0-9a-f]{24}',jid) or (ROOT/jid).is_symlink():
        raise Problem('无效资产编号。')
    return ROOT/jid

def state(job):
    item=read(job/'status.json')
    if item['state']=='running' and active!=job.name:
        item.update(state='error',message='工作台已重启，可从已保存的白模或腾讯任务号继续。')
    if item['state']=='running' and (job/'step.json').is_file():
        item['stage']=read(job/'step.json')['step']
    item['assets']=[n for n in FILES if (job/n).is_file() and not (job/n).is_symlink()
                    and (n not in ('scene.blend','render.png','parts.glb','open.png') or item['state']=='done')]
    if 'report.json' in item['assets']:
        report=read(job/'report.json')
        item['geometry']=report.get('geometry',{})
        item['look']={k:report.get(k) for k in ('surface','color','colorSource','meshes','blender')}
    return item

def dependencies():
    checks={'Blender':BLENDER,'栗子老师的材质 Skill':SKILL/'scripts/pbr_skill.py',
            'Python 与 Pillow':PYTHON,'几何处理':HERE/'hy3d_shape.py','渲染脚本':HERE/'hy3d_render.py'}
    return [k for k,v in checks.items() if not v.is_file()]

def worker(job, item, key, image, mesh, source):
    global active
    def update(stage,**values):
        item.update(stage=stage,**values)
        save(job/'status.json',item)
    try:
        env={k:v for k,v in os.environ.items() if k in ('HOME','LANG','PATH','TMPDIR','USER','LOGNAME','LC_ALL','SYSTEMROOT','SystemRoot','USERPROFILE',
               'LOCALAPPDATA','APPDATA','TMP','TEMP','WINDIR','PROGRAMDATA','PROGRAMFILES','COMSPEC')}
        env['LL3D_PBR_DIR']=str(SKILL)
        env['PYTHONUTF8']='1'
        if source:
            shutil.copyfile(source/'input.jpg',job/'input.jpg')
            if (source/'white.glb').exists():
                mesh=(source/'white.glb').read_bytes()
        else:
            photo=subprocess.run([PYTHON,'-I',HERE/'hy3d_photo.py',job/'input.jpg'],input=image,env=env,
                                 stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=45)
            if photo.returncode:
                raise Problem('请使用单张 JPG、PNG 或 WebP 产品图，每边 128 至 5000 像素，避免过长的全景图。')
        jpeg=(job/'input.jpg').read_bytes()
        if len(jpeg)>6*1024**2:
            raise Problem('图片转换后超过 6 MB，请减小尺寸。')
        item['photoHash']=hashlib.sha256(jpeg).hexdigest()
        if mesh is None:
            model=item['model']
            if not item.get('remote'):
                update('submit')
                answer=request('submit',dict(model=model,generate_type='Geometry',face_count=180000,
                    image_base64=base64.b64encode(jpeg).decode()),key)
                remote=answer.get('id')
                if not isinstance(remote,str) or not re.fullmatch(r'[\w-]{1,128}',remote):
                    raise Problem('腾讯未返回可用任务号，请在控制台确认，未自动重发。')
                item['remote']=remote
            update('query')
            for _ in range(360):
                result=request('query',dict(model=model,id=item['remote']),key)
                status=result.get('status')
                if status=='completed':
                    break
                if status not in ('queued','in_progress'):
                    raise Problem('腾讯未成功生成白模，请核对产品图和云端任务状态。')
                time.sleep(5)
            else:
                raise Problem('已等候约 30 分钟，请稍后继续查询原任务。')
            update('download',credits=result.get('result_credit_consumed'))
            url=next((d.get('url') for d in result.get('data',[]) if d.get('type','').lower()=='glb'),None)
            if not url:
                raise Problem('腾讯没有返回 GLB，请在控制台核对原任务。')
            mesh=download(url)
        validate_glb(mesh)
        tmp=job/'white.part'
        tmp.write_bytes(mesh)
        tmp.replace(job/'white.glb')
        update('import',meshHash=hashlib.sha256(mesh).hexdigest())
        del mesh, image, key
        with (job/'blender.log').open('wb') as log:
            run=subprocess.run([BLENDER,'-b','--factory-startup','--disable-autoexec','--python-exit-code','1',
                '-t',str(max(1,min(8,(os.cpu_count() or 4)-1))),'-P',HERE/'hy3d_render.py','--',job],
                cwd=job,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=7200)
        required=set(FILES)-{'open.png'}
        if (job/'report.json').exists() and read(job/'report.json').get('geometry',{}).get('split'):
            required.add('open.png')
        if (run.returncode or not all((job/n).is_file() and (job/n).stat().st_size for n in required)
            or read(job/'step.json')['step']!='complete' or read(job/'report.json')['packed']['status']!='PASS'):
            raise Problem('本地渲染或材质检查未完成，已保留白模。请查看材质报告或任务目录的 blender.log。')
        update('complete',state='done',message='材质和工程重开检查通过，请对照原图核对外形与色泽。')
    except Exception as exc:
        message=str(exc) if isinstance(exc,Problem) else {
            'download':'白模下载或校验失败，可继续查询原任务。',
            'import':'本地处理异常，请检查 Blender 日志及可用磁盘。'}.get(item['stage'],'任务中断，请检查环境后重试。')
        update(item['stage'],state='error',message=message)
    finally:
        with LOCK:
            active=None

def decode(value,limit):
    if not isinstance(value,str) or len(value)>limit*4//3+4:
        raise Problem('附件过大。')
    data=base64.b64decode(value,validate=True)
    if not data or len(data)>limit:
        raise Problem('附件为空或过大。')
    return data

def start(data):
    global active
    if dependencies():
        raise Problem('请先配置 '+ '、'.join(dependencies()))
    finish=data.get('finish','auto')
    color=data.get('color','')
    size=data.get('size',200)
    res=data.get('resolution',768)
    if (finish not in ('auto','clay','metal','glass','matte','coat','rubber','ceramic')
        or not re.fullmatch(r'(?:#[a-fA-F0-9]{6})?',color)
        or type(size)!=int or not 10<=size<=5000 or res not in (768,1280,1920)):
        raise Problem('请核对材质、色值和产品最长边（10 至 5000 毫米）。')
    settings=dict(size=size,resolution=res,finish=finish,color=color)
    key=''
    source=jobdir(data['source']) if data.get('source') else None
    image=mesh=remote=None
    model=MODELS.get(data.get('model','flash'))
    if source:
        if not (source/'status.json').is_file() or not (source/'input.jpg').is_file():
            raise Problem('未找到原任务。')
        prior=state(source)
        remote=prior.get('remote')
        model=prior['model']
        if not (source/'white.glb').exists() and not remote:
            raise Problem('原任务无白模和任务号，无法续接。')
    else:
        image=decode(data['image'],6*1024**2)
        if data.get('mesh'):
            mesh=decode(data['mesh'],32*1024**2)
            model='local'
    if not model:
        raise Problem('未识别的模型。')
    local=mesh is not None or (source and (source/'white.glb').exists())
    settings['generated']=model!='local'
    if not local:
        key,_=credentials(data.get('key',''))
        if not re.fullmatch(r'[!-~]{8,1024}',key):
            raise Problem('请填写腾讯云 TokenHub API Key。')
        if not remote and data.get('submit')!=model:
            raise Problem('请明确本次上传图片及建模费用。')
    with LOCK:
        if active:
            raise Problem('当前已有一个任务，请等待完成。')
        job=ROOT/secrets.token_hex(12)
        job.mkdir(mode=0o700,parents=True)
        item=dict(id=job.name,created=time.time(),stage='photo',state='running',model=model,
                  remote=remote,source=source.name if source else None,settings=settings,local=bool(local))
        save(job/'settings.json',settings)
        save(job/'status.json',item)
        active=job.name
        threading.Thread(target=worker,args=(job,item,key if not local else '',image,mesh,source),
                         daemon=True).start()
        return job.name

def handle(h,path,csrf,send):
    try:
        if path==PREFIX and h.command=='GET':
            configured=credentials()[1]
            entries=sorted(ROOT.glob('*/status.json'),key=lambda p:p.stat().st_mtime,reverse=True)
            jobs=[state(p.parent) for p in entries if re.fullmatch('[0-9a-f]{24}',p.parent.name)
                  and not p.parent.is_symlink() and not p.is_symlink()]
            return send(h,200,dict(csrf=csrf,jobs=jobs[:60],missing=dependencies(),
                                   hasKey=bool(configured),keySource=configured))
        if path==PREFIX and h.command=='POST':
            sizes=h.headers.get_all('Content-Length') or []
            if (len(sizes)!=1 or not re.fullmatch('[0-9]{1,8}',sizes[0]) or not 0<int(sizes[0])<=54*1024**2
                or h.headers.get('Transfer-Encoding') or h.headers.get_content_type()!='application/json'):
                raise Problem('请检查附件大小，产品图限 6 MB，本地 GLB 限 32 MB。')
            data=json.loads(h.rfile.read(int(sizes[0])))
            return send(h,202,dict(id=start(data)))
        match=re.fullmatch(PREFIX+r'/([a-f0-9]{24})/([a-z.]+\d*)',path)
        if match and h.command=='GET' and match[2] in FILES:
            job=jobdir(match[1])
            name=match[2]
            if (job/'status.json').is_file() and name in state(job)['assets']:
                file=job/name
                with file.open('rb') as f:
                    h.send_response(200)
                    h.send_header('Content-Type',FILES[name])
                    if name.endswith(('.blend','.glb','.json')):
                        h.send_header('Content-Disposition',f'attachment; filename="{job.name}-{name}"')
                    h.send_header('Content-Length',str(file.stat().st_size))
                    h.send_header('Cache-Control','private, no-store')
                    h.send_header('X-Content-Type-Options','nosniff')
                    h.send_header('Cross-Origin-Resource-Policy','same-origin')
                    h.end_headers()
                    shutil.copyfileobj(f,h.wfile)
                    return
        return send(h,404,{'error':'找不到该资产。'})
    except Problem as exc:
        return send(h,400,{'error':str(exc)})
