"""Join the creator center's note export to verified visibility from 笔记管理."""
from collections import Counter
from datetime import datetime
from pathlib import Path
from decimal import Decimal
from tools.import_history import red_daily
from tools.tables import _xlsx, _metric
import ops

HEADER = '笔记标题 首次发布时间 体裁 曝光 观看量 封面点击率 点赞 评论 收藏 涨粉 分享 人均观看时长 弹幕'.split()
METRICS = 'exposure views ctr likes comments saves followers shares avgSeconds danmaku'.split()


def parse_notes(rows, check, previous):
    # The official sheet includes rejected and private posts with no status column.
    # Require an explicit management-page status at the exact minute for each row.
    asof, account, states = check['asof'], check['account'], check['status']
    if account != ops.options()['xhsAccount'] or ops.day(asof) > ops.today():
        raise ValueError('请确认本人小红书账号和统计日期')
    if not rows or rows[0] != HEADER:
        raise ValueError('笔记列表明细表列名已变化')
    if len(rows)-1 != len(states) or len(states) != check['total'] or not states:
        raise ValueError('管理页与导出表笔记总数不一致')
    posts, seen, hidden = [], set(), set()
    for row in rows[1:]:
        if len(row) != len(HEADER) or row[2] not in ('视频', '图文'):
            raise ValueError('请核对笔记明细列及体裁')
        timestamp = datetime.strptime(row[1], '%Y年%m月%d日%H时%M分%S秒')
        minute, day = timestamp.strftime('%Y-%m-%d %H:%M'), timestamp.date().isoformat()
        status = states.get(minute)
        if minute in seen or day > asof or status not in ('公开', '未通过', '仅自己可见', '审核中'):
            raise ValueError('请逐条核对笔记管理的发布时间和状态')
        seen.add(minute)
        title = row[0].strip() or check.get('titles', {}).get(minute, '')
        alias = check.get('aliases', {}).get(minute)
        matches = [p for p in previous if p['platform']=='xhs' and p['account']==account
                   and p['date']==day and (p.get('publishedAt')==minute or
                   (not p.get('publishedAt') and (not title or p['title'] in (title,alias))))]
        if len(matches)>1:
            raise ValueError(f'{minute} 旧版有多条可能对应的笔记，请核对标题')
        old = matches[0] if matches else {}
        if status!='公开':
            if old:
                hidden.add(ops.pid(old))
            continue
        if not title:
            title = old.get('title')
        if not title:
            raise ValueError(f'{minute} 缺少标题，请从笔记管理核对')
        post = dict(platform='xhs', account=account, title=title, type=row[2], date=day,
                    asof=asof, publishedAt=minute, source='创作服务平台 / 笔记列表明细表.xlsx',
                    url=old.get('url'))
        if old:
            post['legacyKey'] = ops.pid(old)
            for key in ('noteId', 'detailSource'):
                if key in old:
                    post[key] = old[key]
        for key, value in zip(METRICS, row[3:], strict=True):
            if key=='ctr' and value and value not in ('-', '--', '—') and not value.endswith('%'):
                value = str(Decimal(value)*100)+'%'
            post[key] = _metric(value, key)
        if minute in check.get('pending', []):
            post.update(exposure=None, ctr=None, pendingExposure=True)
        if post['views'] is None:
            raise ValueError(f'{minute} 缺少观看量')
        if not row[0].strip():
            post['titleSource'] = '笔记管理' if check.get('titles', {}).get(minute) else '历史存档'
        posts.append(post)
    keys = {ops.pid(p) for p in posts}
    if len(keys)!=len(posts) or keys & hidden:
        raise ValueError('有无法区分的同日同名作品')
    return posts, hidden


def sync(folder):
    folder=Path(folder).resolve()
    check=ops.read(folder/'笔记状态.json')
    if not check:
        raise ValueError('请先核对笔记管理的可见状态和总条数')
    asof, account=check['asof'],check['account']
    files=[folder/('近30日'+name+'数据.xlsx') for name in ('观看','互动','涨粉','发布')]
    daily=red_daily(files,account,asof)
    if len(daily)!=30 or daily[-1]['date']>asof:
        raise ValueError('请核对账号报表统计周期')
    for row in daily:
        row['source']='创作服务平台 / '+folder.name
    rows, _ = _xlsx(folder/'笔记列表明细表.xlsx')
    if rows and rows[0][0].startswith('最多导出排序后前'):
        rows=rows[1:]
    with ops.locked():
        previous=ops.history()
        archive=ops.read(ops.R/'xhs_archive.json', {'posts':[], 'daily':[]})
        if archive.get('xhsProfile',{}).get('asof','')>asof:
            raise ValueError('已保存更新的笔记管理记录')
        posts,hidden=parse_notes(rows,check,previous['posts'])
        archive=ops.merge(archive,{'posts':posts,'daily':daily})
        hidden.update(archive.get('hidden',[]))
        hidden.difference_update(ops.pid(p) for p in posts)
        archive['posts']=[p for p in archive['posts'] if ops.pid(p) not in hidden]
        archive['hidden']=sorted(hidden)
        counts=Counter(check['status'].values())
        archive['xhsProfile']=dict(account=account,asof=asof,total=check['total'],
            counts=dict(counts),start=daily[0]['date'],end=daily[-1]['date'])
        ops.save(ops.R/'xhs_archive.json',archive)
    return archive['xhsProfile']


if __name__ == '__main__':
    import argparse
    cli=argparse.ArgumentParser()
    cli.add_argument('folder', type=Path)
    print(sync(cli.parse_args().folder))
