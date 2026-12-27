#!/usr/bin/env python3
"""按素材库入库 ID 与原文件 SHA-256 检查镜头表。只验来源和复用，不代替授权核实或看片。"""
from pathlib import Path
import argparse, hashlib, json, os
from functools import lru_cache

BASE = Path(__file__).resolve().parent
LIBRARY = Path(os.getenv('LIULIANG_LIBRARY_ROOT') or Path.home()/'.liuliang'/'library').expanduser()
SFX = Path(os.getenv('LIULIANG_SFX_ROOT') or Path.home()/'.liuliang'/'local-previews').expanduser()

def read(p):
    return json.loads(Path(p).read_text(encoding='utf-8-sig'))

@lru_cache(maxsize=1)
def catalog():
    items = read(BASE/'effects.json')
    index = {r['id']:r for r in items}
    if not items or len(index)!=len(items):
        raise ValueError('素材库索引为空或 ID 重复')
    return index

def path_of(item):
    zone,name=item['path'].split('/',1)
    root={'library':LIBRARY,'sfx':SFX}[zone].resolve()
    path=(root/name).resolve()
    if not path.is_relative_to(root):
        raise ValueError('素材库路径异常')
    return path

def digest(p):
    sha=hashlib.sha256()
    with p.open('rb') as f:
        for block in iter(lambda:f.read(1<<20),b''):
            sha.update(block)
    return sha.hexdigest()

def resolve(shot,base):
    item=catalog().get(shot.get('effect_id'))
    if not item:
        raise ValueError('只能选择在册动效，请核对 effect_id 或先查库')
    src=path_of(item)
    if shot.get('file') is not None and (base/shot['file']).resolve()!=src:
        raise ValueError('文件与登记来源不符，拒绝旧片、外部路径或改名副本')
    if not src.is_file() or digest(src)!=item['sha256']:
        raise ValueError('文件不存在或内容与素材库登记不符 '+item['id'])
    if shot.get('layout','full')!='full' or 'to' in shot or 'hit' in shot:
        raise ValueError('仅可使用库内现有效果，禁用另画背景、自制推拉和自制弹字')
    return item,src

def check(shots,base,mode,excluded=()):
    seen=set(excluded)
    log=[]
    for i,raw in enumerate(shots,1):
        x={**raw,**raw.get(mode,{})}
        item,src=resolve(x,base)
        if item['sha256'] in seen:
            raise ValueError(f"{mode} 第 {i} 镜重复使用素材 {item['id']}，请换源")
        seen.add(item['sha256'])
        log.append(dict(shot=i,effect_id=item['id'],title=item['title'],sha256=item['sha256'],
                        category=item['kind'],group=item['group'],origin=item['origin'],
                        start=x.get('start'),end=x.get('end'),source_in=x.get('in',0),speed=x.get('speed',1),
                        license=item['license'],source=str(src)))
    if not log:
        raise ValueError('镜头表为空')
    return log

def verify(config,base,modes):
    excluded=set()
    # 既有项目下的同级导出及本次指定的跨项目记录一起去重。
    reports={base/p for p in config.get('exclude_reports',[])}
    for folder in (base,base/'exports'):
        reports.update(folder.glob('*/effects-used.json'))
    if (base/'effects-used.json').is_file():
        reports.add(base/'effects-used.json')
    for p in reports:
        prior=read(p)
        for rows in prior.values():
            excluded.update(a['sha256'] for r in rows for line in r.get('rows',[[r]]) for a in line)
    import visual28
    return visual28.build(config,base,modes,excluded)

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--search',metavar='关键词')
    cli.add_argument('--inventory',type=Path,help='完整联网取证目录。检索全库并区分仅供参考的条目。')
    cli.add_argument('--shots',type=Path)
    cli.add_argument('--out',type=Path)
    cli.add_argument('--mode',choices=['wide','tall','both'],default='wide')
    args=cli.parse_args()
    try:
        if args.inventory:
            if args.shots:
                raise ValueError('先查库，再单独核对镜头表')
            from catalog_check import audit
            stats=audit(args.inventory)
            terms=(args.search or '').casefold().split()
            matches=[]
            for r in read(args.inventory/'全量目录.json'):
                if all(t in ' '.join(str(r.get(k,'')) for k in ('id','name','category','subcategory','detail','origin','summary','usage')).casefold() for t in terms):
                    hit={k:r.get(k) for k in ('id','name','category','subcategory','origin','assetStatus')}
                    hit['review']='已登记文件指纹，仍须实看原件' if r['id'] in catalog() else '仅查阅，不可直接合入'
                    matches.append(hit)
            data={'as_of':stats['as_of'],'total':stats['total'],'groups':stats['groups'],'hits':len(matches),'matches':matches}
        elif args.shots:
            modes=('wide','tall') if args.mode=='both' else (args.mode,)
            data=verify(read(args.shots),args.shots.resolve().parent,modes)
        else:
            terms=(args.search or '').casefold().split()
            data=[{**r,'file':str(path_of(r))} for r in catalog().values()
                  if all(term in ' '.join(str(v) for v in r.values()).casefold() for term in terms)]
        def clean(v):
            if isinstance(v,dict):return {k:clean(a) for k,a in v.items() if k not in ('license','scope','rights','licenseNote')}
            return [clean(a) for a in v] if isinstance(v,list) else v
        value=json.dumps(clean(data),ensure_ascii=False,indent=2)
        if args.out:
            with args.out.open('x',encoding='utf-8') as f:f.write(value+'\n')
        else:
            print(value)
    except (ValueError,KeyError,TypeError,OSError) as exc:
        cli.error(str(exc))

if __name__=='__main__':
    main()
