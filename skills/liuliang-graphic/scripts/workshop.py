"""Use the native workshop's generation routes. Never approve or publish."""
import argparse,json,re,time
from urllib.request import build_opener,Request,ProxyHandler,HTTPRedirectHandler
from urllib.error import HTTPError,URLError

HOST='http://127.0.0.1:17638'
class LocalOnly(HTTPRedirectHandler):
    def redirect_request(self,*args):return None
client=build_opener(ProxyHandler({}),LocalOnly())

def request(route,token='',data=None):
    headers={'Origin':HOST,'Content-Type':'application/json','X-Local-Key':token}
    req=Request(HOST+route,None if data is None else json.dumps(data).encode(),headers)
    try:
        with client.open(req,timeout=30) as r:
            if route.startswith('/images/'):
                if r.read(8)!=b'\x89PNG\r\n\x1a\n':raise ValueError('预览图片异常')
                return
            return json.load(r)
    except HTTPError as e:
        try:reason=json.load(e).get('error')
        except ValueError:reason=None
        raise ValueError(reason or '工坊未返回所需数据') from e

def run(uid,status=False,regenerate=False):
    if not re.fullmatch(r'claw-(?:[a-f0-9]{40}|wechat_[a-f0-9]{20})',uid):
        raise ValueError('请指定微信 Claw 原消息的完整选题 ID')
    d=request('/api/dashboard')
    if not any(t['id']==uid and t['source']=='微信 Claw' for t in d['library']):
        raise ValueError('未找到该微信 Claw 素材')
    g=d['generated'].get(uid,{})
    row=d['workbench'].get(uid)
    link=HOST+'/#studio-draft-'+uid
    if status and not row:return dict(state='未送入工坊')
    if status and g.get('busy'):return dict(state=g.get('stage','正在生成'),url=link)
    if not status and not g.get('busy') and (not g.get('pack') or regenerate):
        if g.get('records'):raise ValueError('已有发布回执，请在工坊查看')
        if not d['autoGenerate']:raise ValueError('当前工坊没有启用生成')
        if row:
            request('/api/workbench/generate',d['token'],dict(id=uid,version=row['version'],previous=g.get('version','')))
        else:
            fields={k:dict(title='',body='') for k in ('wx','xhs','wxpic')}
            request('/api/workbench/deliver',d['token'],dict(id=uid,version='',fields=fields))
        g={'busy':True}
    if g.get('busy'):
        end=time.monotonic()+3600
        while request('/api/workbench/status',d['token'],dict(id=uid))['result']['busy']:
            if time.monotonic()>end:return dict(state='仍在处理，请用 --status 查询',url=link)
            time.sleep(4)
        d=request('/api/dashboard')
        row=d['workbench'].get(uid)
        g=d['generated'].get(uid,{})
    if g.get('error'):return dict(state=g['error'],url=link)
    if not row or not g.get('pack'):return dict(state='待生成',url=link)
    if g['base']!=row['version']:return dict(state='底稿已变更，需重新生成',url=link)
    p=g['pack']
    images=['wx']+[f'{i+1:02}' for i in range(len(p['xhs']['cards']))]
    images.extend(f'wxpic-{i+1:02}' for i in range(len(p['wxpic']['cards'])))
    for name in images:request(f"/images/{p['date']}/{g['version']}/{name}.png")
    return dict(state='已有回执' if g.get('records') else '可预览',version=g['version'],
                images=len(images),url=link)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('uid')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--status',action='store_true')
    mode.add_argument('--regenerate',action='store_true')
    try:print(json.dumps(run(**vars(parser.parse_args())),ensure_ascii=False))
    except (ValueError,URLError,TimeoutError) as exc:raise SystemExit(str(exc))
