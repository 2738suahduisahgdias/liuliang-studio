"""Local report ingestion. Report the visible result, not just the number of parsed rows."""
from collections import Counter
from datetime import datetime
from decimal import InvalidOperation

import ops
from tools import quality
from tools.import_history import red_daily, TREND_FIELDS
from tools.tables import _xlsx
from tools.xhs_archive import parse_notes

PAIR = {'笔记列表明细表.xlsx', '笔记状态.json'}
DAILY = (*TREND_FIELDS.values(), *quality.EXTRA.values())


def trends(paths, account, asof):
    """A partial upload may supply daily values but cannot certify a period total."""
    rows = red_daily(paths, account, asof)
    by_date = {row['date']: row for row in rows}
    periods, files = [], {p.name: p for p in paths}
    for path in paths:
        for sheet, cells in quality._sheets(path):
            key = quality.EXTRA.get(sheet)
            if not key:
                continue
            if not cells or cells[0] != ['日期', '数值']:
                raise ValueError(f'{sheet} 表头不匹配')
            for label, raw in cells[1:]:
                date = datetime.strptime(label, '%Y年%m月%d日').date().isoformat()
                if date not in by_date:
                    raise ValueError(f'{sheet} 与本批趋势日期不一致')
                row = by_date[date]
                value = None if raw in ('-', '--', '') else quality._number(raw, key, daily=True)
                if key in row and row[key] != value:
                    raise ValueError(f'{date} {sheet} 同一日期出现不同数值')
                row[key] = value
                row['sources'][key] = path.name
    for days in (7, 30):
        names = [f'近{days}日{group}数据.xlsx' for group in quality.GROUPS]
        if all(name in files for name in names):
            if len({files[n].parent for n in names}) > 1:
                raise ValueError('请在同一文件夹使用本批全部周期报表')
            period, values = quality._period(files[names[0]].parent, days)
            period['signature'] = _series_signature(values)
            periods.append(period)
    return rows, periods


def _series_signature(days):
    # The trend loader may return 5.0 where the period loader returns 5.
    def normalized(value):
        return int(value) if isinstance(value, float) and value.is_integer() else value
    return ops.fingerprint([[d, *(normalized(days[d].get(k)) for k in DAILY)] for d in sorted(days)])


def _supplement(row, q):
    return {**q.get('daily', {}).get(row['date'], {}), **row}


def _mark_trends(rows, before, archive, periods, official):
    """Invalidate only affected summaries. A later CLI refresh has its own fingerprint."""
    persisted = {r['date']: r for r in archive.get('daily', [])}
    old = {r['date']: r for r in before['daily'] if r['platform'] == 'xhs'}
    q, diag = ops.read(ops.R/'quality.json', {}), ops.read(ops.R/'diagnosis.json', {})
    fingerprints = {'quality': ops.fingerprint(q), 'diagnosis': ops.fingerprint(diag)}
    # A repeated upload should identify the same report contents. File names and cutoff
    # dates alone cannot distinguish two revisions delivered on the same day.
    batch_id = ops.fingerprint([sorted(rows, key=lambda row: row['date']), periods])
    accepted = []
    for r in rows:
        date = r['date']
        previous = _supplement(old.get(date, {'date': date}), q)
        if previous.get('asof', '') > r['asof']:
            continue
        if not official and persisted.get(date, {}).get('asof', '') >= r['asof'] and any(
                r.get(k) != previous.get(k) and (k in previous or k in TREND_FIELDS.values())
                for k in r['sources']):
            # Reject the whole day rather than combining two conflicting snapshots.
            continue
        accepted.append(r)
        changed = any(r.get(k) != previous.get(k) for k in r['sources'])
        if changed:
            r['_revised'] = fingerprints
            # A partial replacement of a watch/follower group must not inherit stale ratios.
            for k in quality.EXTRA.values():
                if k not in r and ('followers' if k == 'visitRate' else 'views') in r['sources']:
                    r[k] = None
                    r['sources'][k] = r['sources']['followers' if k == 'visitRate' else 'views']
        # Separate week and month uploads can have the same end day.
        batch = {'id': batch_id, 'asof': r['asof']}
        # A single day's metrics may come from several uploads. Keep provenance
        # for untouched metrics, even if the latest upload has a later cutoff.
        r['_batches'] = {
            k: previous.get('_batches', {}).get(k, {'asof': previous.get('asof')})
            for k in DAILY if k in previous and k not in r['sources']
        }
        r['_batches'].update({k: batch for k in r['sources']})
        applicable = {p['start']: p for p in previous.get('_periods', [])}
        applicable.update({p['start']: {**p, 'batch': batch} for p in periods if date == p['end']})
        if applicable:
            r['_periods'] = list(applicable.values())
    return accepted


def refresh_analytics(data):
    """Only show imported totals while the underlying daily series still matches."""
    q, diag = data['quality'], data['diagnosis']
    q_id, d_id = ops.fingerprint(q), ops.fingerprint(diag)
    cohort = diag.get('cohort')
    days, published = {}, []
    for row in data['daily']:
        if row['platform'] != 'xhs':
            continue
        date = row['date']
        published.extend(row.pop('_periods', []))
        mark = row.pop('_revised', {})
        if mark.get('quality') == q_id:
            q['periods'] = [p for p in q.get('periods', []) if not p['start'] <= date <= p['end']]
        if mark.get('diagnosis') == d_id and cohort and cohort['start'] <= date <= cohort['end']:
            diag.pop('cohort', None)
        days[date] = _supplement(row, q)
    for period in published:
        start, end = period['start'], period['end']
        series = {k: v for k, v in days.items() if start <= k <= end}
        if _series_signature(series) == period['signature']:
            q.setdefault('account', quality.ACCOUNT)
            q['periods'] = [p for p in q.get('periods', []) if (p['start'], p['end']) != (start, end)]
            q['periods'].append({k: v for k, v in period.items() if k != 'signature'})
    # Detail snapshots are keyed by public note, never expose a no-longer-public record.
    if 'notes' in diag:
        public = {ops.pid(p) for p in data['posts'] if p['platform'] == 'xhs'}
        diag['notes'] = {k: t for k, t in diag['notes'].items() if k in public}


def _notes(files, asof, archive, before, rows):
    if set(files) != PAIR:
        raise ValueError('请同时选择「笔记列表明细表.xlsx」和同日核对的「笔记状态.json」，以排除非公开笔记')
    profile = archive.get('xhsProfile', {})
    if profile.get('asof', '') > asof:
        raise ValueError('已有更新的笔记公开状态，请使用较新的同批报表')
    try:
        meta = ops.read(files['笔记状态.json'])
        if meta['asof'] != asof or meta['account'] != quality.ACCOUNT:
            raise ValueError('笔记状态与所选账号或数据截止日不一致')
        if (not isinstance(meta['status'], dict) or type(meta['total']) is not int or
                any(not isinstance(meta.get(k, {}), dict) or any(not isinstance(v, str)
                    for v in meta.get(k, {}).values()) for k in ('titles', 'aliases'))):
            raise ValueError('请核对笔记状态格式')
        cells, _ = _xlsx(files['笔记列表明细表.xlsx'])
        if cells and cells[0] and cells[0][0].startswith('最多导出排序后前'):
            cells = cells[1:]
        posts, hidden = parse_notes(cells, meta, before['posts'])
        # Do not let a template reintroduce a known private title that had no previous row.
        for row in cells[1:]:
            minute = datetime.strptime(row[1], '%Y年%m月%d日%H时%M分%S秒').strftime('%Y-%m-%d %H:%M')
            if meta['status'][minute] != '公开':
                for title in [row[0].strip(), meta.get('titles', {}).get(minute), meta.get('aliases', {}).get(minute)]:
                    if title:
                        hidden.add(ops.pid(dict(platform='xhs', account=meta['account'], date=minute[:10], title=title)))
    except (KeyError, TypeError, AttributeError, InvalidOperation, IndexError) as e:
        raise ValueError('请核对官方笔记明细和状态文件格式') from e
    hidden.update(archive.get('hidden', []))
    hidden.difference_update(ops.pid(p) for p in posts)
    archive['hidden'] = sorted(hidden)
    archive['posts'] = [p for p in archive['posts'] if ops.pid(p) not in hidden]
    dates = sorted(r['date'] for r in rows)
    archive['xhsProfile'] = {**profile, 'account': meta['account'], 'asof': asof,
                             'total': meta['total'], 'counts': dict(Counter(meta['status'].values()))}
    if dates:
        archive['xhsProfile'].update(start=dates[0], end=dates[-1])
    return posts, meta['total'] - len(posts)


def _rows(data, q=None):
    for p in data.get('posts', []):
        yield ('post', ops.pid(p)), p
    for r in data.get('daily', []):
        yield ('daily', r['account'], r['date']), _supplement(r, q) if q else r
    for r in data.get('wxTrend', []):
        yield ('wx', r['account'], r['date'], r['channel']), r


def _values(row):
    return {k: v for k, v in row.items() if k not in
            ('source', 'sources', 'legacyKey', '_revised', '_periods', '_batches') and v is not None}


def _result(batch, before, after, excluded):
    q = ops.read(ops.R/'quality.json', {})
    old, current = dict(_rows(before, q)), dict(_rows(after, q))
    result = dict(posts=len(batch['posts']), daily=len(batch['daily'])+
                  len({r['date'] for r in batch['wxTrend']}), added=0, updated=0,
                  ignored=0, conflicts=0, excluded=excluded, conflictDetails=[])
    for key, incoming in dict(_rows(batch)).items():
        if key[0] == 'post' and incoming['platform'] == 'wx' and key not in current:
            matches = [k for k, item in current.items() if k[0] == 'post' and ops.same_wx(item, incoming)]
            if len(matches) == 1:
                key = matches[0]
        was, active = old.get(key), current.get(key)
        if active and not was:
            result['added'] += 1
        elif active and _values(was) != _values(active):
            result['updated'] += 1
        elif active and incoming.get('asof') == active.get('asof'):
            # Count exactly the differences the user can verify. Blank template cells supply no value.
            changes = {k: [active.get(k), incoming[k]] for k in (*DAILY, 'type', 'url', 'noteId')
                       if incoming.get(k) is not None and active.get(k) != incoming[k]}
            if not changes:
                result['ignored'] += 1
                continue
            result['conflicts'] += 1
            if len(result['conflictDetails']) < 10:
                result['conflictDetails'].append(dict(title=active.get('title', active.get('date')),
                                                      asof=active.get('asof'), changes=changes))
        else:
            result['ignored'] += 1
    message = '新增 {added} 条，更新 {updated} 条，未变化或较旧 {ignored} 条'.format(**result)
    if result['conflicts']:
        message += '，同日冲突 %d 条，已保留官方记录' % result['conflicts']
    if excluded:
        message += f'，已排除 {excluded} 条非公开笔记'
    return {**result, 'message': message}


def commit(batch, platform, account, asof, official, periods):
    """Validate the complete batch and compute its effective diff before one atomic write."""
    if official and batch['posts']:
        raise ValueError('官方笔记明细与模板作品表请分批导入')
    with ops.locked():
        if platform == 'wx' and ops.options()['wxAccount'] not in ('', account):
            raise ValueError('绑定已变化，请重新核对账号')
        before = ops.history()
        archive = ops.read(ops.R/'xhs_archive.json', {'posts': [], 'daily': []})
        excluded = 0
        if official:
            batch['posts'], excluded = _notes(official, asof, archive, before, batch['daily'])
        pending = dict(batch)
        if batch['daily']:
            pending['daily'] = _mark_trends(batch['daily'], before, archive, periods, official)
        if official:
            target = ops.R/'xhs_archive.json'
            saved = ops.merge(archive, pending)
            after = ops.history(red=saved)
        else:
            target = ops.R/'updates.json'
            if platform == 'xhs':
                blocked = set(archive.get('hidden', []))
                held = {ops.pid(item): item['asof'] for item in archive.get('posts', [])}
                pending['posts'] = [p for p in batch['posts'] if ops.pid(p) not in blocked and
                                    held.get(ops.pid(p), '') < asof]
            saved = ops.merge(ops.read(target, {'posts': [], 'daily': []}), pending)
            after = ops.history(extra=saved)
        summary = _result(batch, before, after, excluded)
        ops.save(target, saved)
        return summary
