"""Read only the owner's WeChat private submissions from three local archives.

This adapter never follows shared URLs, opens attachment paths, or looks at
client configuration. It is a historical view, not a live bot connection.
"""
import datetime as dt
import hashlib
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

import os
_ARCHIVES = tuple(('本机历史库',Path(x)) for x in os.environ.get('TW_HISTORY_DB','').split(os.pathsep) if x)
_OWNER=os.environ.get('TW_OWNER_HASH','')
_TEST = re.compile(r'^[\s「“‘【#\[（(]*'
                   r'(?:测试(?:消息)?(?:\b|[0-9：:])|测试$|自检|联调|验收|本机手动镜像|手动镜像|'
                   r'[^\n]{0,16}(?:联调验收|全链路验收|新通路验收|通道自检|连通性测试|链路测试)|'
                   r'(?:test|self[-_ ]?check|smoke[-_ ]?test)\b)', re.I)
_BLOCKED = re.compile(r'环境异常|完成验证后|去验证|安全验证|访问过于频繁|请先登录|验证码|'
                      r'开启读屏标签|读屏标签已关闭|下载抖音精选|京ICP备|京公网安备|'
                      r'轻点两下取消|扫码登录|^精选\s+推荐\s+|^首页\s+推荐\s+|^Just a moment', re.I)
_ARCHIVED = {'归档','已归档','删除','已删除','archive','archived','deleted','trash','manual_mirror'}
_QUERY = """
SELECT m.id, m.msgid, m.received_at, m.message_type, m.raw_text, m.original_url,
       m.category, r.metadata_json, s.status AS snapshot_status, s.snapshot_json
FROM wechat_topic_messages AS m
JOIN wb_research_items AS r ON r.id=m.research_item_id
LEFT JOIN wechat_link_snapshots AS s ON s.message_id=m.id
WHERE (m.msgid GLOB 'weixin:?*' OR m.msgid GLOB 'openclaw-weixin:?*')
  AND owner_match(m.sender_id)=1 AND m.ingest_status='saved'
  AND CASE WHEN json_valid(r.metadata_json)
           THEN json_extract(r.metadata_json,'$.source_name') END='微信私聊'
ORDER BY m.received_at DESC
"""


def _owner_match(sender):
    return int(isinstance(sender, str) and hashlib.sha256(sender.encode()).hexdigest() == _OWNER)


def _object(data):
    try:
        obj = json.loads(data or '{}')
    except (TypeError, ValueError, RecursionError):
        return {}
    return obj if isinstance(obj, dict) else {}


def _string(v):
    return v.strip() if isinstance(v, str) else ''


def _clean(value):
    value = _string(value)
    return '' if _BLOCKED.search(value) else value


def _link(original):
    url = _string(original)
    if not url or re.search(r'[\x00-\x20<>"\\]', url):
        return '', None
    try:
        parsed = urlsplit(url)
        if parsed.scheme not in {'http', 'https'} or not parsed.hostname or parsed.username is not None:
            return '', None
        return url, parsed
    except ValueError:
        return '', None


def _kind(message_type, parsed):
    if message_type in {'image', 'video', 'file'}:
        return message_type
    if parsed:
        host = parsed.hostname
        if ((host == 'weixin.qq.com' and parsed.path.startswith('/sph/')) or
                host == 'v.douyin.com' or (host in ('www.douyin.com','douyin.com') and parsed.path.startswith('/video/'))):
            return 'video'
        return 'link'
    return 'text'


def _entry(row):
    meta = _object(row['metadata_json'])
    if meta.get('source_name') != '微信私聊' or meta.get('source_key', 'wechat_inbox') != 'wechat_inbox':
        return
    if meta.get('message_id', row['id']) != row['id']:
        return
    if any(meta.get(k) for k in ('archived','archived_at','is_archived','deleted_at','is_deleted','manual_mirror')):
        return
    category = _string(row['category'])
    if any(_string(v).lower() in _ARCHIVED for v in (category, meta.get('status'), meta.get('tag'))):
        return
    text = row['raw_text'] if isinstance(row['raw_text'], str) else ''
    if _TEST.search(text):
        return
    url, parsed = _link(row['original_url'])
    kind = _kind(row['message_type'], parsed)
    if not row['id'] or (not text.strip() and not url and kind == 'text'):
        return
    received = _string(row['received_at'])
    try:
        if dt.datetime.fromisoformat(received.replace('Z', '+00:00')).tzinfo is None:
            return
    except ValueError:
        return
    snap = _object(row['snapshot_json']) if url and row['snapshot_status'] == 'succeeded' else {}
    if snap.get('source_url') and snap.get('source_url') != url:
        # Saved short links resolve to a different, platform-specific page.
        _, resolved = _link(snap['source_url'])
        if not (resolved and parsed and kind == 'video' and (
                (parsed.hostname == 'v.douyin.com' and resolved.hostname == 'www.douyin.com'
                 and resolved.path.startswith('/video/')) or
                (parsed.hostname == 'weixin.qq.com' and resolved.hostname == 'channels.weixin.qq.com'
                 and resolved.path.startswith('/finder-preview/pages/sph')))):
            snap = {}
    excerpt = _clean(snap.get('excerpt')) if not snap.get('limited') else ''
    if excerpt in {url, '视频号', '微信公众平台', '抖音'}:
        excerpt = ''
    return dict(id=row['id'], received_at=received, text=text, url=url, kind=kind, files=[], error='',
                title=_clean(snap.get('title')), excerpt=excerpt, author=_clean(snap.get('author')),
                category='' if category == 'unclassified' else category)


def _read(path):
    if not path.is_file() or path.is_symlink():
        raise FileNotFoundError
    # Without a complete WAL header there are no committed WAL frames. Opening
    # immutable in this case avoids even creating a shared-memory sidecar.
    wal = Path(str(path)+'-wal')
    use_wal = wal.is_file() and wal.stat().st_size >= 32
    if use_wal and not Path(str(path)+'-shm').is_file():
        raise sqlite3.OperationalError('共享索引未就绪')
    uri = path.as_uri() + '?mode=ro' + ('' if use_wal else '&immutable=1')
    with closing(sqlite3.connect(uri, uri=True, timeout=1)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('PRAGMA trusted_schema=OFF')
        db.row_factory = sqlite3.Row
        db.create_function('owner_match', 1, _owner_match)
        return [(row['msgid'], item) for row in db.execute(_QUERY) if (item := _entry(row))]


def read_inbox():
    """Return (newest-first private messages, non-sensitive local source states)."""
    items, states, ids, msgids = [], [], set(), set()
    for label, path in _ARCHIVES:
        try:
            batch = _read(path)
        except FileNotFoundError:
            states.append(label + ' 未连接')
            continue
        except (sqlite3.Error, OSError, ValueError):
            states.append(label + ' 暂时无法读取')
            continue
        count = 0
        for msgid, item in batch:
            if item['id'] in ids or msgid in msgids:
                continue
            ids.add(item['id'])
            msgids.add(msgid)
            items.append(item)
            count += 1
        states.append(f'{label} 已只读连接，筛出 {count} 条')
    items.sort(key=lambda p: dt.datetime.fromisoformat(p['received_at'].replace('Z','+00:00')), reverse=True)
    return items, states
