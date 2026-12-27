# SPDX-License-Identifier: AGPL-3.0-only
"""Serve packaged skills only. Review explicitly specified media in CLI mode."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
import json
import hashlib
import argparse
import webbrowser

BASE=Path(__file__).resolve().parent
SKILLS=BASE.parent.parent/'skills'
HOST='127.0.0.1'
PORT=17867
def read(key, name):
    entry=SKILLS/key/name
    if entry.resolve()!=entry or not entry.is_relative_to(SKILLS/key) or '..' in entry.parts:
        raise ValueError('文件路径异常')
    data=entry.read_bytes()
    if hashlib.sha256(data).hexdigest()!=INDEX[key][name]:
        raise ValueError('本地文件已更改，请使用原始版本或在检查后重建清单')
    return data
INDEX=json.loads((BASE/'manifest.json').read_text(encoding='utf8'))
GATE_FILES=('ll_av_gate.py','ll_av_reader.py','ll_av_six.py','ll_rules28.py')
# These packages provide planning, lookup, modeling or third-party tools.
# Review-capable packages must still include the entire gate and pass the hash check.
NON_REVIEW_SKILLS = frozenset({
    'bb-video', 'liuliang-3d-modeler', 'liuliang-library',
    'liuliang-product-director', 'liuliang-reel',
})

def require_gate_manifest(key):
    if any('scripts/'+name not in INDEX.get(key,{}) for name in GATE_FILES):
        raise ValueError('清单缺少视听验收依赖，请核实本机安装包')
def get(path):
    static={'/':('index.html','text/html'),'/cuts.js':('cuts.js','text/javascript'),'/cuts.css':('cuts.css','text/css'),
            '/ll-studio.css':('ll-studio.css','text/css'),'/ll-studio.js':('ll-studio.js','text/javascript')}
    if path in static:
        file,mime=static[path]
        return (BASE/file).read_bytes(),mime,None
    if path=='/health':
        return b'{"app":"liuliang-cut-skills"}','application/json',None
    if path=='/skills':
        return json.dumps({key:len(value) for key,value in INDEX.items()}).encode(),'application/json',None
    for key in INDEX:
        if path=='/source/'+key:
            return read(key,'SKILL.md'),'text/plain',None
        if path=='/download/'+key:
            if key not in NON_REVIEW_SKILLS:
                require_gate_manifest(key)
            b=BytesIO()
            with ZipFile(b,'w',compression=ZIP_DEFLATED) as z:
                for name in sorted(INDEX[key]):
                    z.writestr(key+'/'+name,read(key,name))
            return b.getvalue(),'application/zip',key+'.zip'
    return None
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get_all('Host')!=[f'{HOST}:{PORT}'] or self.headers.get('Sec-Fetch-Site')=='cross-site' and self.path!='/':
            return self.send_error(403)
        try:
            answer=get(self.path)
        except (ValueError,OSError):
            return self.send_error(409,'Modified or missing files')
        if not answer:
            return self.send_error(404)
        body,mime,name=answer
        self.send_response(200)
        self.send_header('Content-Type',mime if name else mime+'; charset=utf-8')
        if name:self.send_header('Content-Disposition','attachment; filename="'+name+'"')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'")
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*args): pass

def review(args):
    """Local CLI only. Never honour ambient consent or expose files to Handler."""
    from importlib.util import spec_from_file_location, module_from_spec
    import math

    if args.deliver.exists() or args.deliver.is_symlink() or not args.deliver.parent.is_dir():
        raise ValueError('交付文件须为现有目录中的新文件，不能覆盖旧文件')
    if args.deliver.suffix.lower()!=args.review.suffix.lower():
        raise ValueError('请保留视频原有扩展名')
    if args.out.is_symlink() or (args.out.exists() and not args.out.is_dir()):
        raise ValueError('请为当前版本指定独立的本机核验目录')
    if not args.from_tool.strip() or not args.from_tool.isprintable() or len(args.from_tool)>100:
        raise ValueError('来源工具名无效')
    key='liuliang-video-direction'
    scripts=SKILLS/key/'scripts'
    require_gate_manifest(key)
    for name in GATE_FILES:
        src=scripts/name
        if src.resolve()!=src or not src.is_file():
            raise ValueError('缺少仓库内的视听核验组件，请保留完整目录')
        read(key,'scripts/'+name)
    spec=spec_from_file_location('_studio_review',scripts/'ll_av_gate.py')
    av=module_from_spec(spec)
    spec.loader.exec_module(av)
    duration,_=av.probe(args.review)
    if any(not math.isfinite(t) or not 0<t<duration for t in args.cut):
        raise ValueError('请用秒标记片内的实际剪口')
    selected=args.review
    cuts=args.cut or None
    if args.authorize_proxy:
        if not args.project or not args.project.is_file() or args.project.is_symlink():
            raise ValueError('请先用 --project 指定可信的本地工程清单，补录原片区间、创作目标和实际分轨')
        if args.repair_to and (args.repair_to.is_symlink() or args.repair_to.exists()
                or not args.repair_to.parent.is_dir()
                or args.repair_to.resolve()==args.deliver.resolve()
                or args.repair_to.suffix.lower()!=args.review.suffix.lower()):
            raise ValueError('返修片应另存为新的同格式文件，不能覆盖原片或指定交付位置')
        if args.project.stat().st_size>8_000_000:
            raise ValueError('项目清单过大，请只写素材路径和工程参数')
        plan=json.loads(args.project.read_text(encoding='utf-8-sig'))
        if not isinstance(plan,dict) or not isinstance(plan.get('sources'),list) or not plan['sources']:
            raise ValueError('工程缺少原片，请补录原件路径、起止范围和对应意图')
        if not isinstance(plan.get('tracks'),dict) or not (plan['tracks'] or args.silent_requested):
            raise ValueError('请从原工程补录独立干声、音乐、现场声和音效，不能用混音代替分轨')
        declared=plan.get('cuts',[])
        if not isinstance(declared,list) or any(type(t) not in (float,int) or not math.isfinite(t)
                                                or not 0<t<duration for t in declared):
            raise ValueError('请按秒列出真实片内剪口')
        if cuts and declared!=cuts:
            raise ValueError('命令行剪口和工程清单不一致，请检查版本')
        cuts=declared
        result=av.run(args.review,args.out,stage='final',consent=True,cuts=cuts,
                      project=args.project.resolve(),repair_to=args.repair_to,
                      allow_silent=args.silent_requested)
        if not isinstance(result,dict):
            raise ValueError('未取得本次验收结果')
        if result.get('repaired'):
            selected=Path(result['repaired'])
            if not args.repair_to or selected.resolve()!=args.repair_to.resolve():
                raise ValueError('返修位置与本次指定文件不符')
    elif not args.verify_only:
        raise ValueError('未获本次授权，未发送任何视频')
    if not av.verified(selected,args.out,stage='final',cuts=cuts):
        raise ValueError('缺少当前版本的六项完整验收记录。请核对原片、分轨、剪口和返修后的实际文件')
    av.deliver(selected,args.out,args.deliver,cuts=cuts)
    print(f'{args.from_tool} · 已对 {selected} 完成六项视听核验并交付至 {args.deliver}。画面按时间窗采样，发布需另行授权。')

def main():
    p=argparse.ArgumentParser(allow_abbrev=False)
    p.add_argument('--open',action='store_true',help='打开浏览器')
    p.add_argument('--review',type=Path,metavar='FILE',help='仅在命令行核验已渲染的成片')
    p.add_argument('--project',type=Path,metavar='JSON',help='可信本地工程清单，列明原片、剪口、分轨、区域和创作要求')
    p.add_argument('--repair-to',type=Path,metavar='FILE',help='允许一轮自动返修并复审，修订版另存到新文件')
    p.add_argument('--silent-requested',action='store_true',help='明确要求全无声，工具仍会检查无音轨')
    p.add_argument('--out',type=Path,metavar='DIR',help='本版影片的视听核验目录')
    p.add_argument('--deliver',type=Path,metavar='FILE',help='验收通过后复制至新文件')
    p.add_argument('--cut',type=float,metavar='SEC',action='append',default=[],help='实际剪口时间，可重复')
    p.add_argument('--from-tool',metavar='NAME',help='标注成片来源，如 Breeze、即梦、LibTV、OpenMotion 或自有技能')
    mode=p.add_mutually_exclusive_group()
    mode.add_argument('--authorize-proxy',action='store_true',help='本次允许向模型提交指定原片区间、分轨、制作要求、成片及所选返修版的视听代理')
    mode.add_argument('--verify-only',action='store_true',help='只核对本机已有的终审回执，不上传')
    args=p.parse_args()
    if args.project or args.repair_to or args.silent_requested or args.review or args.out or args.deliver or args.cut or args.from_tool is not None or args.authorize_proxy or args.verify_only:
        if args.open or not (args.review and args.out and args.deliver):
            p.error('验收请同时提供 --review、--out 和 --deliver，不使用 --open')
        if not (args.authorize_proxy or args.verify_only):
            p.error('未授权外发。已有终审记录可用 --verify-only。获准本次发送才使用 --authorize-proxy')
        if args.verify_only and (args.project or args.repair_to or args.silent_requested):
            p.error('仅复验时读取原有工程证据，不接收替换项目、静音或返修要求')
        if args.authorize_proxy and not args.project:
            p.error('未审稿。请先用 --project 指定工程清单并补齐原片与独立音轨')
        if args.from_tool is None:args.from_tool='自有技能'
        try:
            review(args)
        except (ValueError,OSError,ImportError,KeyError,TypeError,OverflowError) as e:
            p.error('未通过视听验收，未交付。'+str(e)[:220])
        return
    with ThreadingHTTPServer((HOST,PORT),Handler) as server:
        url=f'http://{HOST}:{PORT}/'
        print('刘量 · AI 视频创作技能库  '+url,flush=True)
        if args.open:webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass

if __name__=='__main__':
    main()
