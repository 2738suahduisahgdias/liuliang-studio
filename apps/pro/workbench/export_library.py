"""Create a browsable local export without changing the workbench database."""
import csv
import io
import json
import os
import re
import shutil
import sqlite3
import tempfile
from collections import Counter
from contextlib import closing
from datetime import datetime
from pathlib import Path
from urllib.parse import quote

APP = Path(__file__).resolve().parent
ROOT = APP / '小红书数据'
DATA = APP / 'data'


def write(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.stat().st_size == len(payload) and path.read_bytes() == payload:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.整理-', delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(payload)
            f.close()
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def json_file(path, value):
    write(ROOT / path, json.dumps(value, ensure_ascii=False, indent=2).encode('utf-8'))


def csv_file(path, records, columns):
    out = io.StringIO(newline='')
    writer = csv.writer(out)
    writer.writerow(columns.values())
    for record in records:
        row = []
        for key in columns:
            val = record.get(key)
            if isinstance(val, (list, dict)):
                val = json.dumps(val, ensure_ascii=False)
            if isinstance(val, str) and val.lstrip().startswith(('=', '+', '-', '@')):
                val = "'" + val
            row.append(val)
        writer.writerow(row)
    write(ROOT / path, out.getvalue().encode('utf-8-sig'))


def copy_file(source, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and (dest.stat().st_size, dest.stat().st_mtime_ns) == (source.stat().st_size, source.stat().st_mtime_ns):
        return
    with tempfile.NamedTemporaryFile(dir=dest.parent, prefix='.整理-', delete=False) as f:
        temp = Path(f.name)
    try:
        shutil.copy2(source, temp)
        os.replace(temp, dest)
    finally:
        temp.unlink(missing_ok=True)


def files(folder):
    return (p for p in folder.rglob('*') if p.is_file() and not p.is_symlink()
            and not any(part.startswith('.') for part in p.relative_to(folder).parts))


def export():
    counts = Counter()
    db = DATA / 'workbench.sqlite3'
    if not db.is_file():
        raise SystemExit('请先启动工作台，再整理资料。')
    with closing(sqlite3.connect('file:' + quote(str(db)) + '?mode=ro', uri=True)) as c:
        c.row_factory = sqlite3.Row
        c.execute('BEGIN')
        s = json.loads(c.execute('SELECT value FROM state WHERE id=1').fetchone()[0])

        tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}

        def table(name, *encoded):
            if name not in tables:
                return []
            rows = [dict(r) for r in c.execute('SELECT * FROM ' + name)]
            for row in rows:
                for key in encoded:
                    if row[key] is not None:
                        row[key] = json.loads(row[key])
            return rows

        runs = table('search_runs', 'metadata')
        hits = table('search_hits', 'raw_card')
        cards = table('note_card_cache', 'card', 'fields')
        details = table('collected_notes', 'detail')
        json_file('01 搜索作品/搜索批次.json', runs)
        json_file('01 搜索作品/搜索原始快照与历史索引.json', sorted(hits, key=lambda r: (r['run_id'], r['rank'])))
        json_file('01 搜索作品/本地作品卡片.json', cards)
        json_file('02 已采集作品/作品详情与采集情况.json', details)
        json_file('02 已采集作品/采集记录.json', s.get('collection_observations', {}))
        json_file('02 已采集作品/采集任务.json', [{k:j[k] for k in ('id','kind','value','status','at','batch_id','round_id','result') if k in j} for j in s['jobs'] if 'collect' in j.get('kind','')])
        for key, dest in [('authors','04 作者库/作者档案'), ('comments','05 评论库/评论明细'),
                          ('contact_records','06 客户与跟进/沟通记录'), ('contact_followups','06 客户与跟进/后续跟进'),
                          ('user_maintenance','06 客户与跟进/用户维护'), ('receipts','06 客户与跟进/沟通回执'),
                          ('conversations','06 客户与跟进/会话'), ('drafts','07 草稿/回复草稿'),
                          ('message_drafts','07 草稿/会话私信草稿'), ('contents','07 草稿/图文草稿'),
                          ('workspace_drafts','07 草稿/工作区编辑记录'), ('clone_tasks','08 克隆原件/克隆索引')]:
            json_file(dest+'.json',s.get(key, {} if key in ('contact_followups','user_maintenance','workspace_drafts') else []))
        for name, title in [('purpose_batches','分析目标'),('purpose_items','按目标判断'),('comment_meanings','评论原意')]:
            json_file('06 客户与跟进/'+title+'.json',table(name))
        csv_file('04 作者库/作者一览.csv',s.get('authors',[]),dict(id='作者编号',name='昵称',roles='身份',region='属地',region_source='属地来源',profile_url='主页'))
        csv_file('05 评论库/评论一览.csv',s['comments'],dict(id='本地编号',note_id='作品编号',user='昵称',comment_region='评论属地',text='评论原文',displayed_time='页面时间',category='客户分类',stage='跟进阶段'))
        csv_file('01 搜索作品/作品一览.csv',(r['card'] for r in cards),dict(id='作品编号',title='标题',author='作者',url='原帖',likes='点赞',platform_comment_count='评论数',saves='收藏'))
        counts.update({'搜索批次':len(runs),'搜索命中记录':len(hits),'作品卡片':len(cards),'已采集作品':len(details),'作者':len(s.get('authors',[])),'评论':len(s['comments'])})
        covers = ROOT / '03 作品封面'
        covers.mkdir(exist_ok=True)
        for r in (c.execute('SELECT note_id,mime,image FROM work_covers WHERE length(image)>0') if 'work_covers' in tables else ()):
            ext={'image/webp':'webp','image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/avif':'avif'}.get(r['mime'],'img')
            if not re.fullmatch('[a-zA-Z0-9_-]+',r['note_id']):
                raise ValueError('封面编号不合法')
            write(covers / (r['note_id']+'.'+ext),r['image'])
            counts['本地封面']+=1
    comment_assets = {a.get('asset_id') for row in s['comments'] for a in (row.get('image_results') or {}).values() if isinstance(a,dict)}
    asset_map = {a['file']:a for a in s.get('assets',[])}
    index = []
    for path in files(DATA / 'assets'):
        a = asset_map.get(path.name,{})
        group = '05 评论库/评论图片' if a.get('id') in comment_assets or str(a.get('name','')).startswith('评论图片') else '09 图片素材'
        dst = Path(group) / path.relative_to(DATA / 'assets')
        copy_file(path, ROOT / dst)
        index.append({'id':a.get('id'), '名称':a.get('name'), '文件':str(dst)})
        counts['评论图片' if group.startswith('05') else '其他素材']+=1
    json_file('09 图片素材/本地素材索引.json',index)
    for folder, dest in [(DATA/'clones','08 克隆原件'),(APP/'exports','10 工作台导出')]:
        for path in files(folder):
            copy_file(path,ROOT / dest / path.relative_to(folder))
            counts['克隆文件' if folder.name=='clones' else '已有导出文件']+=1
    json_file('最近整理结果.json',{'整理时间':datetime.now().astimezone().isoformat(timespec='seconds'),'数据来源':str(db),'数量':counts})
    print(ROOT)
    print(json.dumps(counts, ensure_ascii=False))


if __name__ == '__main__':
    export()
