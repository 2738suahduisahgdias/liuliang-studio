"""Resumable WeChat publication-day checks. No publishing or browser access."""
from datetime import date, timedelta
import studio_lock as fcntl
import hashlib
import os
import re
import threading

import ops
from tools import wechat_api as api


FIRST = date(2025, 11, 1)
_MUTEX = threading.Lock()
_NOTE = '微信单篇数据取发表日起最多 30 天内的最新累计快照。阅读、分享、点赞、收藏和关注按人数统计，评论按条数统计。'
_INTERRUPTED = '上次同步已中断，已保存核对进度，可继续补齐。'


def _identity():
    account = ops.options()['wxAccount']
    app = os.environ.get('TW_WX_APPID', '').strip()
    key = hashlib.sha256((account + '\0' + app).encode()).hexdigest()[:24]
    return account, ops.R / ('wx_backfill_' + key + '.json')


def _empty():
    return dict(running=False, done=0, total=0, posts=0, error='', updated='',
                pending=0, current='', checked=[], deferred=[])


def _public(state, today):
    out = {k: state[k] for k in _empty() if k not in ('checked', 'deferred')}
    out['covered'] = len(state['checked'])
    out['gapDays'] = max(0, (today - FIRST).days - out['covered'])
    return out


def _acquire():
    """One foreground or background reader per project across server and CLI."""
    if not _MUTEX.acquire(blocking=False):
        return None
    try:
        file = (ops.R / 'wx_backfill.lock').open('a')
        try:
            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            file.close()
            _MUTEX.release()
            return None
        except BaseException:
            file.close()
            raise
        return file
    except BaseException:
        _MUTEX.release()
        raise


def _release(file):
    try:
        file.close()
    finally:
        _MUTEX.release()


def status():
    _, path = _identity()
    state = ops.read(path, _empty())
    if state['running']:
        # An abrupt process exit releases flock but leaves the last checkpoint.
        file = _acquire()
        if file:
            try:
                state = ops.read(path, _empty())
                if state['running']:
                    state.update(running=False, error=_INTERRUPTED, current='')
                    ops.save(path, state)
            finally:
                _release(file)
    return _public(state, date.fromisoformat(ops.today()))


def _read_day(token, account, day, today, seen):
    iso = day.isoformat()
    reply = api._post(api._DATA, {'begin_date': iso, 'end_date': iso}, token)
    articles = reply.get('list')
    if not isinstance(articles, list):
        return [], False
    complete = str(reply.get('is_delay', False)).strip().lower() in ('false', '0')
    posts = []
    for article in articles:
        try:
            row = api._row(article, day, today, account)
        except api.WeChatError:
            complete = False
            continue
        if row is None or row['msgid'] in seen:
            complete = False
            continue
        if row['views'] is None:
            complete = False
            if not row.get('publicationOnly'):
                continue
        seen.add(row['msgid'])
        posts.append(row)
    return posts, complete


def _execute(file, path, state, account, plan, today):
    checked, deferred = set(state['checked']), set(state['deferred'])
    seen = set()

    def checkpoint():
        state.update(updated=ops.now(), checked=sorted(checked), deferred=sorted(deferred))
        ops.save(path, state)

    try:
        try:
            token, owner = api._auth()
            if account != owner or _identity() != (account, path):
                raise api.WeChatError('绑定已变化')
            for i, day in enumerate(plan):
                iso = day.isoformat()
                state['current'] = iso
                # Commit the batch first. An interrupted day can be ingested
                # again safely even when the previous checkpoint is missing.
                posts, complete = _read_day(token, account, day, today, seen)
                if _identity() != (account, path):
                    raise api.WeChatError('绑定已变化')
                if posts:
                    ops.ingest({'posts': posts, 'daily': [], 'notes': [_NOTE]})
                state['posts'] += len(posts)
                state['done'] += 1
                if complete:
                    checked.add(iso)
                    deferred.discard(iso)
                else:
                    checked.discard(iso)
                    deferred.add(iso)
                    state['pending'] += 1
                state['current'] = plan[i + 1].isoformat() if i + 1 < len(plan) else ''
                checkpoint()
        except Exception as exc:
            current = state['current']
            if current:
                checked.discard(current)
                deferred.add(current)
            code = re.search(r'微信错误码 ([0-9]{1,6})\b', str(exc)) if isinstance(exc, api.WeChatError) else None
            reason = api._ERRORS.get(int(code[1]), '微信接口异常') + '（' + code[1] + '）' if code else '同步中断，请检查网络、接口配置和本机存储'
            state['error'] = (current + ' ' if current else '') + reason + '。已保留此前进度。'
        state['running'] = False
        checkpoint()
        return _public(state, today)
    finally:
        _release(file)


def _launch(days, background):
    account, path = _identity()
    if not account or account != os.environ.get('TW_WX_ACCOUNT') or not api.configured():
        raise ValueError('请先绑定公众号名称并配置该账号的官方接口')
    today = date.fromisoformat(ops.today())
    span = (today - FIRST).days
    if span <= 0 or days is not None and (type(days) is not int or not 1 <= days <= span):
        raise ValueError('请填写正整数天数，查询范围为 2025-11-01 至昨日')
    file = _acquire()
    if file is None:
        raise ValueError('公众号历史同步正在进行，请稍后查看进度')
    try:
        saved = ops.read(path, _empty())
        checked = set(saved['checked'])
        plan = []
        for offset in range(1, (days or span) + 1):
            day = today - timedelta(days=offset)
            if days is not None or offset <= 30 or day.isoformat() not in checked:
                plan.append(day)
        state = _empty()
        state.update(running=True, total=len(plan), updated=ops.now(), current=plan[0].isoformat(),
                     checked=saved['checked'], deferred=saved['deferred'])
        ops.save(path, state)
        args = (file, path, state, account, plan, today)
        if background:
            initial = _public(state, today)
            threading.Thread(target=_execute, args=args, name='wx-backfill', daemon=True).start()
            return initial
    except BaseException:
        _release(file)
        raise
    return _execute(*args)


def run(days=None):
    """Check all gaps and the mutable last 30 publication days, or refresh N days."""
    return _launch(days, background=False)


def start(days=None):
    """Acquire the same lock and persist initial progress before returning to HTTP."""
    return _launch(days, background=True)
