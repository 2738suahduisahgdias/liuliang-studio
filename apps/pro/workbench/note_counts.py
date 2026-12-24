"""Backfill original-note interaction totals without collecting comment details."""
from decimal import Decimal
import re
import app
import work_archive


def local_value(note):
    for key in ('platform_comment_count', 'displayed_count'):
        value = note.get(key)
        if type(value) is int and value >= 0:
            return value
    return None


METRICS = ('likes', 'platform_comment_count', 'saves')
ALIASES = {'platform_comment_count':'displayed_count', 'saves':'favorites'}


def parsed(raw):
    if raw is None:
        return dict(raw=None, value=0, precision='not_displayed')
    match = re.fullmatch(r'([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)([万亿kKwW]?)(\+?)',str(raw))
    if not match or len(str(raw)) > 24:
        raise ValueError('互动数格式无效')
    quantity, unit, plus = match.groups()
    scale = {'万':10000, 'w':10000, 'k':1000, '亿':100000000}.get(unit.lower(), 1)
    value = Decimal(quantity.replace(',', '')) * scale
    if value != int(value) or value >= 10**12:
        raise ValueError('互动数无效')
    return dict(raw=str(raw), value=int(value), precision='lower_bound' if plus else 'rounded' if unit else 'exact')


def cached_metrics(note, card):
    values = {}
    for key in METRICS:
        for value in (note.get(key), note.get(ALIASES.get(key)), card.get(key)):
            if value is None:
                continue
            try:
                parsed(value)
            except ValueError:
                continue
            values[key] = value
            break
    return values


def enqueue(state, payload, cache=None):
    ids = payload.get('ids')
    if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
        raise ValueError('请先勾选作品')
    full = payload.get('all_metrics') is True
    notes = {n['id']: n for n in state['notes']}
    active = {j['note_id']: j for j in state['jobs'] if j['kind'] == 'note-count'
              and bool(j.get('metric_keys')) == full
              and j['status'] in ('queued', 'running', 'paused', 'verification', 'failed')}
    jobs, local = {}, {}
    for nid in dict.fromkeys(ids):
        if nid not in notes:
            raise ValueError('作品已不存在，请刷新列表')
        note = notes[nid]
        card = (cache(nid) if cache else None) or {}
        values = cached_metrics(note, card)
        keys = METRICS if full else ('platform_comment_count',)
        missing = [key for key in keys if key not in values]
        if not missing:
            local[nid] = values if full else values['platform_comment_count']
            continue
        if work_archive.note_id(note['url']) != nid:
            raise ValueError('原帖链接与所选作品不一致')
        job = active.get(nid)
        if job is None:
            job = dict(id=app.ident('job'), kind='note-count', note_id=nid, title=note['title'],
                       value=note['url'], status='queued', at=app.now(), result='等待读取原帖互动数')
            if full:
                job['metric_keys'] = missing
            state['jobs'].append(job)
        elif job['status'] in ('paused','verification','failed'):
            # Resume only when the user explicitly submits these selected works again.
            job.update(status='queued', result='等待读取原帖互动数')
            job.pop('lease', None)
            if full:
                job['metric_keys'] = missing
        jobs[nid] = job['id']
    return dict(local=local, jobs=jobs)


def migrate_metrics(state):
    for job in state.get('jobs', []):
        keys = job.get('metric_keys') or []
        if job['kind'] != 'note-count' or 'shares' not in keys or job['status'] in ('done','cancelled'):
            continue
        job['metric_keys'] = [key for key in keys if key in METRICS]
        if not job['metric_keys']:
            job.update(status='cancelled', result='分享指标已移除')
        elif job['status']=='running':
            job.update(status='paused', result='互动指标已更新，可继续补全')
        job.pop('lease', None)
    migrate_comment_zeros(state)


def migrate_comment_zeros(state):
    for note in state.get('notes', []):
        obs = note.get('count_observation') or {}
        if obs.get('precision') == 'not_displayed' and local_value(note) is None:
            note['platform_comment_count'] = 0
            state.setdefault('_archive_metrics', []).append((obs.get('observed_at'), '原帖未展示，按0计',
                                                            {'id':note['id'], 'platform_comment_count':0}))


def finish(state, job, payload):
    if job['status'] != 'running' or not state['executor'].get('enabled'):
        raise ValueError('任务已停止')
    if payload.get('note_id') != job['note_id']:
        raise ValueError('结果与目标作品不符')
    keys = job.get('metric_keys')
    if keys:
        raw = payload.get('metrics_raw')
        if not isinstance(raw, dict) or set(raw) != set(keys) or not set(keys) <= set(METRICS):
            raise ValueError('缺少所选原帖的指标结果')
    else:
        if 'count_raw' not in payload:
            raise ValueError('缺少原帖评论总数')
        raw = {'platform_comment_count':payload['count_raw']}
    at = app.now()
    observations = {key:dict(parsed(value), observed_at=at, source='原帖互动栏') for key,value in raw.items()}
    note = app.get(state['notes'], job['note_id'])
    for key, obs in observations.items():
        note[key] = obs['value']
        source = '原帖未展示，按0计' if obs['precision']=='not_displayed' else '原帖互动栏'
        state.setdefault('_archive_metrics', []).append((at, source, {'id':note['id'], key:obs['value']}))
    note.setdefault('metric_observations', {}).update(observations)
    job['metric_observations'] = observations
    if 'platform_comment_count' in observations:
        note['count_observation'] = job['count_observation'] = observations['platform_comment_count']


def progress(db, payload):
    ids = payload.get('jobs', [])
    if not isinstance(ids,list) or not all(isinstance(i,str) for i in ids):
        raise ValueError('任务列表无效')
    db.execute('BEGIN')
    revision = db.execute('SELECT revision FROM state_meta WHERE id=1').fetchone()[0]
    if revision == payload.get('revision'):
        return {'revision':revision}
    import json
    wanted = set(ids)
    state = json.loads(db.execute('SELECT value FROM state WHERE id=1').fetchone()[0])
    rows = [{k:j.get(k) for k in ('id','note_id','status','result','count_observation','metric_observations')} for j in state['jobs']
            if j['id'] in wanted and j['kind']=='note-count']
    return {'revision': revision, 'rows': rows}
