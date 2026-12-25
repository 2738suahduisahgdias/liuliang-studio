"""Local-only director's library. No private indexes or credentials are imported."""
import argparse
import travel_review
import hashlib
import json
import os
import re
import subprocess
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlsplit, unquote
from content_workbench.domain.errors import DomainError
from content_workbench.licensing.service import LicenseService

ROOT = Path(__file__).resolve().parent
LOCAL = ROOT / '.local'
WEB = LOCAL / 'web'
VAULT = ROOT / '素材'
TYPES = {'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png',
         '.webp':'image/webp','.gif':'image/gif','.mp4':'video/mp4','.webm':'video/webm'}
GROUPS = {'运镜光影':'camera-light','动效设计':'motion','视觉风格':'styles','工程模板':'engineering'}

LIBRARY_CATEGORIES = ('styles', 'motion', 'effects', 'camera-light', 'sounds', 'engineering', 'methods')
CATEGORY_LABELS = {
    'styles': '视觉风格',
    'motion': '动效设计',
    'effects': '视频特效',
    'camera-light': '运镜光影',
    'sounds': '音效',
    'engineering': '工程模板',
    'methods': '导演方法',
}
CATEGORY_ALIASES = {
    'styles': 'styles', 'style': 'styles', '视觉风格': 'styles', '风格': 'styles',
    'motion': 'motion', '动效设计': 'motion', '动效': 'motion',
    'effects': 'effects', 'effect': 'effects', 'video-effects': 'effects', '视频特效': 'effects', '特效': 'effects',
    'camera-light': 'camera-light', 'camera': 'camera-light', '运镜光影': 'camera-light', '运镜': 'camera-light', '光影': 'camera-light',
    'sounds': 'sounds', 'sound': 'sounds', 'sfx': 'sounds', '音效': 'sounds', '声音': 'sounds',
    'engineering': 'engineering', '工程模板': 'engineering', '工程': 'engineering',
    'methods': 'methods', 'method': 'methods', 'director': 'methods', '导演方法': 'methods', '导演原则': 'methods', '手法': 'methods',
}


def _normalize_category(raw, fallback='styles'):
    if isinstance(raw, str):
        stripped = raw.strip()
        if stripped in CATEGORY_ALIASES:
            return CATEGORY_ALIASES[stripped]
        lowered = stripped.lower()
        if lowered in CATEGORY_ALIASES:
            return CATEGORY_ALIASES[lowered]
    return fallback if fallback in LIBRARY_CATEGORIES else 'styles'


def _sanitize_media_path(raw):
    if not isinstance(raw, str):
        return ''
    trimmed = raw.strip()
    if not trimmed:
        return ''
    if (trimmed.startswith('/Volumes/') or trimmed.startswith('/Users/')
            or re.match(r'^[A-Za-z]:[\\/]', trimmed) or trimmed.startswith('\\\\')):
        return ''
    return trimmed.lstrip('/')


def _normalize_library_item(raw, default_category='styles', default_source_type='liuliang-builtin'):
    if not isinstance(raw, dict):
        return None
    item_id = str(raw.get('id') or '').strip()
    if not item_id:
        return None
    category = _normalize_category(raw.get('category'), default_category)
    fields = raw.get('fields') if isinstance(raw.get('fields'), dict) else {}
    preview = raw.get('preview') if isinstance(raw.get('preview'), dict) else {}
    poster_url = str(raw.get('posterUrl') or preview.get('posterUrl') or raw.get('imageUrl') or '').strip()
    preview_url = str(raw.get('previewUrl') or preview.get('previewUrl') or '').strip()
    raw_kind = str(raw.get('mediaKind') or '').strip().lower()
    if isinstance(raw.get('hasVideo'), bool):
        has_video = raw['hasVideo']
    else:
        has_video = raw_kind == 'video' or bool(re.search(r'\.(mp4|webm|mov)(\?|$|#)', preview_url, re.I))
    media_kind = raw_kind or ('video' if has_video else ('audio' if category == 'sounds' else 'image'))
    raw_media_path = raw.get('mediaPath') or (preview_url if preview_url.startswith('/') else (poster_url if poster_url.startswith('/') else ''))
    media_path = _sanitize_media_path(raw_media_path)
    palette_raw = raw.get('palette') if raw.get('palette') is not None else fields.get('palette')
    if isinstance(palette_raw, list):
        palette = [str(v).strip() for v in palette_raw if str(v).strip()]
    elif isinstance(palette_raw, str):
        palette = list(dict.fromkeys(re.findall(r'#[0-9A-Fa-f]{3,8}\b', palette_raw)))
    else:
        palette = []
    tags_raw = raw.get('tags')
    tags = []
    if isinstance(tags_raw, list):
        for tag in tags_raw:
            value = str(tag).strip()
            if value and value not in tags:
                tags.append(value)
    elif isinstance(tags_raw, str):
        for tag in re.split(r'[,\s，、|/]+', tags_raw):
            value = tag.strip()
            if value and value not in tags:
                tags.append(value)
    source_category = str(raw.get('sourceCategory') or fields.get('styleCategory') or CATEGORY_LABELS[category]).strip()
    if source_category and source_category not in tags:
        tags.append(source_category)
    name = str(raw.get('name') or raw.get('title') or item_id).strip()
    summary = str(raw.get('summary') or fields.get('visualFeatures') or name).strip()
    prompt = str(raw.get('prompt') or summary).strip()
    eng = raw.get('engineering') if isinstance(raw.get('engineering'), dict) else {}
    return {
        'id': item_id,
        'name': name,
        'category': category,
        'categoryLabel': CATEGORY_LABELS[category],
        'sourceType': str(raw.get('sourceType') or default_source_type).strip(),
        'sourceCategory': source_category,
        'summary': summary,
        'prompt': prompt,
        'palette': palette,
        'tags': tags[:24],
        'hasVideo': has_video,
        'mediaKind': media_kind,
        'posterUrl': poster_url,
        'previewUrl': preview_url,
        'mediaPath': media_path,
        'license': str(raw.get('license') or eng.get('license') or 'AGPL-3.0').strip(),
        'sourceUrl': str(raw.get('sourceUrl') or '').strip(),
    }


def _search_library(items, category='', source='', q='', has_video=False, limit=20):
    cat_norm = _normalize_category(category, '') if category else ''
    if category and not cat_norm:
        return []
    src_norm = source.strip().lower()
    tokens = [token for token in q.strip().lower().split() if token]
    matched = []
    for item in items:
        if cat_norm and item.get('category') != cat_norm:
            continue
        if src_norm and str(item.get('sourceType', '')).lower() != src_norm:
            continue
        if has_video and not item.get('hasVideo'):
            continue
        if tokens:
            haystack = ' '.join([
                str(item.get('id', '')),
                str(item.get('name', '')),
                str(item.get('summary', '')),
                str(item.get('prompt', '')),
                str(item.get('sourceCategory', '')),
                ' '.join(str(tag) for tag in (item.get('tags') or [])),
            ]).lower()
            if not all(token in haystack for token in tokens):
                continue
        matched.append(item)
    return matched[:limit]




def build():
    subprocess.run(['node','build.mjs'], cwd=ROOT, check=True)
    # A generated beat provides the clock for the local travel editor.
    if not (WEB/'beat.m4a').is_file():
        source = 'aevalsrc=0.1*sin(2*PI*(220+110*mod(floor(2*t)\\,4))*t)*exp(-9*mod(t\\,0.5)):s=48000:d=10'
        subprocess.run(['ffmpeg','-v','error','-nostdin','-y','-f','lavfi','-i',source,
                        '-c:a','aac','-b:a','128k',WEB/'beat.tmp.m4a'],check=True)
        (WEB/'beat.tmp.m4a').replace(WEB/'beat.m4a')


def catalog():
    items, routing = [], {}
    for group, category in GROUPS.items():
        directory = VAULT/group
        directory.mkdir(parents=True,exist_ok=True)
        for path in sorted(directory.iterdir()):
            ext = path.suffix.lower()
            if (ext not in TYPES or path.name.startswith('.') or path.is_symlink()
                    or path.resolve() != path or not path.is_file()):
                continue
            key = hashlib.sha256((group+'/'+path.name).encode()).hexdigest()[:24]
            url = '/media/'+key+ext
            routing[url] = (path, TYPES[ext])
            video = TYPES[ext].startswith('video/')
            fields = dict(styleCategory=group,visualFeatures=path.stem,usage=group,
                          composition='',lighting='',palette='',typography='',texture='')
            row = dict(name=path.stem,id='local-'+key,category=category,pattern='editorial',
                       source='本机导入',sourceCategory=group,summary=path.stem,prompt=path.stem,
                       fields=fields,status='confirmed',mediaKind='video' if video else 'image')
            note = path.with_suffix(path.suffix+'.txt')
            if note.is_file() and note.resolve()==note and note.stat().st_size<32000:
                text=note.read_text(encoding='utf8',errors='replace').strip()
                if text:
                    row.update(prompt=text,summary=text[:160])
                    fields.update(usage=text,visualFeatures=text[:160])
            if video:
                row['preview']={'previewUrl':url,'posterUrl':''}
            else:
                row['imageUrl']=url
            items.append(row)
    data = {'items':items}
    for key in ('lens','shotcraft','effects','engineering'):
        index = VAULT/(key+'.json')
        if index.is_file() and index.resolve()==index:
            value=json.loads(index.read_text(encoding='utf-8'))
            if not isinstance(value,list):
                raise ValueError(f'{index.name} 需要为 JSON 数组')
            data[key]=value
    merged = []
    seen_ids = set()

    def _add_item(raw_item, default_cat='styles', default_src='liuliang-builtin'):
        norm = _normalize_library_item(raw_item, default_cat, default_src)
        if not norm or norm['id'] in seen_ids:
            return
        seen_ids.add(norm['id'])
        merged.append(norm)

    for idx_path in (WEB / 'library-index.json', ROOT / 'library-index.json'):
        if idx_path.is_file() and idx_path.resolve() == idx_path:
            try:
                loaded = json.loads(idx_path.read_text(encoding='utf8'))
                if isinstance(loaded, dict) and isinstance(loaded.get('items'), list):
                    for entry in loaded['items']:
                        _add_item(entry)
                    break
            except (OSError, ValueError):
                pass
    for row in items:
        _add_item(row, row.get('category', 'styles'), 'local-import')
    for key, default_cat, default_src in (('lens', 'camera-light', 'lieflat-lens'), ('shotcraft', 'motion', 'video-shotcraft'),
                                         ('effects', 'effects', 'video-effects'), ('engineering', 'engineering', 'engineering')):
        for entry in data.get(key, []):
            _add_item(entry, default_cat, default_src)

    by_category = {cat: 0 for cat in LIBRARY_CATEGORIES}
    for entry in merged:
        by_category[entry['category']] = by_category.get(entry['category'], 0) + 1
    unified_index = {
        'schemaVersion': 1,
        'generatedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'counts': {'total': len(merged), 'byCategory': by_category},
        'items': merged,
    }
    return ('window.__library='+json.dumps(data)+';').encode(), routing, unified_index


import sys,secrets
class Session:
    @staticmethod
    def authenticate(h,write=False):
        license_service.require_active()
        if write and not secrets.compare_digest(h.headers.get('X-CSRF-Token',''), travel_review.TOKEN):
            raise ValueError('请刷新页面并重新确认操作')
        return travel_review.TOKEN
    @staticmethod
    def csrf(session):return session
V2=Session()
def film(h):
    if h.server.server_port!=args.port:return h.send_error(403)
    sys.path.insert(0,str(ROOT/'production')) if str(ROOT/'production') not in sys.path else None
    import film_server
    return film_server.handle(h,sys.modules[__name__],args.port)
class App(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_HEAD(self):
        self.do_GET()

    def do_POST(self):
        if self.path.startswith('/liuliang/films') and self.path!=travel_review.REVIEW:return film(self)
        if self.path != travel_review.REVIEW or self.headers.get('Host') != host:
            return self.send_error(403)
        try:
            license_service.require_active()
        except DomainError as error:
            return self.send_error(error.status)
        return travel_review.handle(self, args.port, LOCAL, travel_review.TOKEN)

    def do_GET(self):
        demo=self.server.server_port==args.port+10000
        host='127.0.0.1:'+str(self.server.server_port)
        path=unquote(urlsplit(self.path).path)
        landing = (self.command == 'GET' and self.path == '/library/director' and
                   self.headers.get('Sec-Fetch-Mode') == 'navigate' and
                   self.headers.get('Sec-Fetch-Dest') == 'document')
        if self.headers.get('Host') != host or (not landing and self.headers.get('Sec-Fetch-Site','none') not in ('same-origin','none')):
            return self.send_error(403)
        if path in ('/','/library','/library/'):
            self.send_response(302)
            self.send_header('Location','/library/director')
            self.end_headers()
            return
        if demo and path==travel_review.ROOT:return self.send_error(403)
        if path.startswith('/liuliang/films'):return film(self)
        if path==travel_review.ROOT:
            return self.send_data(json.dumps({'csrf':travel_review.TOKEN}).encode(),'application/json')
        if path=='/session-bootstrap':
            return self.send_data(b'{}','application/json')
        if path=='/api/v2/license':
            try:
                state=license_service.status()
            except DomainError as error:
                return self.send_error(error.status)
            return self.send_data(json.dumps({k:state[k] for k in ('mode','status','onboarding')}).encode(),'application/json')
        if path=='/activation':
            return self.send_data('请联系原授权服务完成激活。'.encode(),'text/plain; charset=utf-8')
        if re.fullmatch('/library/(director|all|methods|effects|sounds|shot|mine|recent|styles|motion|camera-light|engineering|favorites|mix)/?',path):
            html=(ROOT/'index.html').read_text(encoding='utf-8').replace('<body>', '<body data-online="yes">' if args.online else '<body>')
            html=html.replace('<body', '<body data-space="'+('demo' if demo else 'personal')+'"',1)
            return self.send_data(html.encode(),'text/html; charset=utf-8')
        if path=='/liuliang/catalog.js':
            return self.send_data(b'window.__library={"items":[]};' if demo else catalog_js,'text/javascript')
        if path=='/api/library/index.json':
            return self.send_data(library_index_bytes,'application/json; charset=utf-8')
        if path=='/api/library/search':
            params=parse_qs(urlsplit(self.path).query)
            category=(params.get('category') or [''])[0]
            source=(params.get('source') or [''])[0]
            q=(params.get('q') or [''])[0]
            has_video_raw=(params.get('has_video') or [''])[0].strip().lower()
            has_video=has_video_raw in ('1','true','yes')
            try:
                limit=int((params.get('limit') or ['20'])[0])
            except ValueError:
                limit=20
            limit=max(1,min(limit,200))
            matched=_search_library(library_index['items'],category=category,source=source,q=q,has_video=has_video,limit=limit)
            payload={'schemaVersion':1,'total':len(matched),'items':matched[:limit]}
            return self.send_data(json.dumps(payload,ensure_ascii=False).encode('utf-8'),'application/json; charset=utf-8')
        if path.startswith('/api/library/item/'):
            item_id=path[len('/api/library/item/'):]
            item=library_items_by_id.get(item_id)
            if item is None:
                return self.send_error(404)
            return self.send_data(json.dumps(item,ensure_ascii=False).encode('utf-8'),'application/json; charset=utf-8')
        file,mime=files.get(path,(None,None))
        if demo and not path.startswith(('/fx/','/liuliang/')):return self.send_error(403)
        if not file and path.startswith(('/library/','/assets/yingxu-travel-fx/')):
            parts=path.strip('/').split('/')
            if any(not p or p.startswith('.') or '\0' in p for p in parts):
                return self.send_error(404)
            file=VAULT.joinpath(*parts)
            mime={**TYPES,'.json':'application/json'}.get(file.suffix.lower())
            if not file.exists() and path=='/library/engineering/motiongit/catalog.json':
                return self.send_data(b'{"items":[]}', 'application/json')
            if not file.exists() and path=='/library/artists/catalog.json':
                return self.send_data(b'[]', 'application/json')
        if not file or not mime or file.resolve()!=file or not file.is_file():
            return self.send_error(404)
        return self.send_data(file,mime)

    def send_data(self,source,mime):
        size=len(source) if isinstance(source,bytes) else source.stat().st_size
        lo,hi=0,size-1
        span=self.headers.get('Range')
        if span:
            parts=re.fullmatch(r'bytes=(\d{0,18})-(\d{0,18})',span)
            if not parts or not any(parts.groups()):
                return self.send_error(416)
            start,end=parts.groups()
            lo=int(start) if start else max(0,size-int(end))
            if start and end:hi=min(int(end),hi)
            if lo>hi:return self.send_error(416)
        self.send_response(206 if span else 200)
        if span:self.send_header('Content-Range',f'bytes {lo}-{hi}/{size}')
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(hi-lo+1))
        self.send_header('Accept-Ranges','bytes')
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        external=' https://atlas.letz.ai https://showheyohtaki.github.io' if args.online else ''
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; media-src 'self' blob:; "
                         "img-src 'self' blob: data:"+external+"; connect-src 'self'"+external)
        self.end_headers()
        if self.command=='HEAD':return
        try:
            if isinstance(source,bytes):
                self.wfile.write(source[lo:hi+1])
            else:
                with source.open('rb') as stream:
                    stream.seek(lo)
                    remaining=hi-lo+1
                    while remaining:
                        block=stream.read(min(remaining,262144))
                        if not block:break
                        self.wfile.write(block)
                        remaining-=len(block)
        except (ConnectionResetError,BrokenPipeError):
            pass


if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser(description='刘量 · AI 导演与特效工作台')
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--online',action='store_true',help='允许读取 Atlas 和 Motion Prompt 公开目录')
    args=parser.parse_args()
    host='127.0.0.1:'+str(args.port)
    build()
    license_service=LicenseService(LOCAL)
    catalog_js,files,library_index=catalog()
    library_index_bytes=json.dumps(library_index,ensure_ascii=False).encode('utf-8')
    library_items_by_id={item['id']:item for item in library_index['items']}
    fx=ROOT/'fx'
    for name in ('gallery.html','catalog.js','effects.js','browse.js'):
        files['/fx/'+name]=(fx/name, 'text/html; charset=utf-8' if name.endswith('.html') else 'text/javascript')
    for item in json.loads((fx/'index.json').read_text(encoding='utf-8')):
        relative=item.get('file')
        if not relative:continue
        p=fx/relative
        if p.resolve()!=p or fx not in p.parents:continue
        kind={**TYPES,'.wav':'audio/wav','.html':'application/octet-stream'}.get(p.suffix)
        if kind:files['/fx/'+relative]=(p,kind)
    for name,mime in [('gallery.js','text/javascript'),('gallery.css','text/css'),('beat.m4a','audio/mp4')]:
        files['/liuliang/'+name]=(WEB/name,mime)
    for p in (fx/'audio').glob('*.wav'):
        if p.is_file() and not p.is_symlink():files['/liuliang/sfx/'+p.name]=(p,'audio/wav')
    import threading
    with ThreadingHTTPServer(('127.0.0.1',args.port),App) as httpd, ThreadingHTTPServer(('127.0.0.1',args.port+10000),App) as demo_server:
        threading.Thread(target=demo_server.serve_forever,daemon=True).start()
        print('刘量 · AI 导演与特效工作台 http://'+host+'/library/director',flush=True)
        try:httpd.serve_forever()
        except KeyboardInterrupt:pass
