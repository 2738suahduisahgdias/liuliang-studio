"""Local merchant evidence for the opportunity and competitor pages.

The store is deliberately separate from the legacy state JSON. A merchant is
identified by its own stable local ID, while every platform URL and observed
fact keeps its source and observation time. No platform request is made here.
"""
import hashlib
import re
import sqlite3
from datetime import datetime
from urllib.parse import urlparse, urlunparse
from uuid import uuid4


PLATFORMS = {
    '小红书': {'xiaohongshu.com', 'xhslink.com', 'xhslink.cn'},
    '大众点评': {'dianping.com'},
}
SOURCE_KINDS = {'门店地点', '门店账号', '作品', '评价', '团购', '其他'}
OBSERVATION_FIELDS = {
    'name', 'address', 'category', 'price_per_person', 'rating', 'product',
    'promotion', 'action', 'latitude', 'longitude', 'hours', 'shop_status',
    'review_count', 'note_count',
}


def stamp():
    return datetime.now().astimezone().isoformat(timespec='seconds')


def setup(db):
    db.execute('PRAGMA foreign_keys=ON')
    db.executescript('''
    CREATE TABLE IF NOT EXISTS market_merchants (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '', industry TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '', latitude REAL, longitude REAL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS market_sources (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL REFERENCES market_merchants(id),
      platform TEXT NOT NULL, kind TEXT NOT NULL, url TEXT NOT NULL,
      canonical_url TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT '待读取',
      observed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS market_sources_merchant ON market_sources(merchant_id);
    CREATE TABLE IF NOT EXISTS market_observations (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL REFERENCES market_merchants(id),
      source_id TEXT REFERENCES market_sources(id), field TEXT NOT NULL,
      value TEXT NOT NULL, observed_at TEXT NOT NULL, recorded_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT '已核实'
    );
    CREATE INDEX IF NOT EXISTS market_observations_merchant ON market_observations(merchant_id, observed_at);
    CREATE TABLE IF NOT EXISTS market_note_links (
      merchant_id TEXT NOT NULL REFERENCES market_merchants(id), note_id TEXT NOT NULL,
      source_id TEXT REFERENCES market_sources(id), relation TEXT NOT NULL,
      observed_at TEXT NOT NULL,
      PRIMARY KEY(merchant_id,note_id,relation)
    );
    CREATE INDEX IF NOT EXISTS market_note_links_note ON market_note_links(note_id);
    CREATE TABLE IF NOT EXISTS market_comment_links (
      merchant_id TEXT NOT NULL REFERENCES market_merchants(id),
      comment_id TEXT NOT NULL, note_id TEXT NOT NULL,
      relation TEXT NOT NULL, observed_at TEXT NOT NULL,
      PRIMARY KEY(merchant_id,comment_id,relation)
    );
    CREATE INDEX IF NOT EXISTS market_comment_links_comment ON market_comment_links(comment_id);
    CREATE TABLE IF NOT EXISTS market_reviews (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL REFERENCES market_merchants(id),
      source_id TEXT NOT NULL REFERENCES market_sources(id),
      author TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, rating TEXT NOT NULL DEFAULT '',
      published_at TEXT NOT NULL DEFAULT '', observed_at TEXT NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE
    );
    CREATE INDEX IF NOT EXISTS market_reviews_merchant ON market_reviews(merchant_id,observed_at);
    ''')
    columns = {row[1] for row in db.execute('PRAGMA table_info(market_merchants)')}
    if 'is_rival' not in columns:
        db.execute('ALTER TABLE market_merchants ADD COLUMN is_rival INTEGER NOT NULL DEFAULT 0')
    if 'location_precision' not in columns:
        db.execute("ALTER TABLE market_merchants ADD COLUMN location_precision TEXT NOT NULL DEFAULT ''")
    source_columns = {row[1] for row in db.execute('PRAGMA table_info(market_sources)')}
    if 'label' not in source_columns:
        db.execute("ALTER TABLE market_sources ADD COLUMN label TEXT NOT NULL DEFAULT ''")


def clean_url(value):
    value = str(value or '').strip()
    parsed = urlparse(value)
    host = (parsed.hostname or '').lower()
    if parsed.scheme != 'https' or parsed.username or parsed.password or not host:
        raise ValueError('请填写完整的 https 平台链接。')
    platform = next((label for label, hosts in PLATFORMS.items()
                     if any(host == domain or host.endswith('.' + domain) for domain in hosts)), None)
    if not platform:
        raise ValueError('目前只支持小红书或大众点评的门店及内容链接。')
    if not parsed.path or parsed.path == '/':
        raise ValueError('请填写具体门店、账号或内容页面链接。')
    canonical = urlunparse(('https', host, parsed.path.rstrip('/'), '', '', ''))
    return platform, value, canonical


def _name(value):
    name = str(value or '').strip()
    if not 1 <= len(name) <= 120:
        raise ValueError('门店名称请填写 1 至 120 个字。')
    return name


def _short(value, label, limit=120):
    value = str(value or '').strip()
    if len(value) > limit:
        raise ValueError(label + '过长。')
    return value


def _coords(payload):
    lat, lon = payload.get('latitude'), payload.get('longitude')
    if lat in ('', None) and lon in ('', None):
        return None, None
    if lat in ('', None) or lon in ('', None):
        raise ValueError('经纬度需同时填写；没有核实坐标时可留空。')
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError) as err:
        raise ValueError('经纬度格式无效。') from err
    if not -90 <= lat <= 90 or not -180 <= lon <= 180:
        raise ValueError('经纬度超出有效范围。')
    return lat, lon


def add_merchant(db, payload):
    setup(db)
    name = _name(payload.get('name'))
    city = _short(payload.get('city'), '城市', 60)
    district = _short(payload.get('district'), '区域', 60)
    industry = _short(payload.get('industry'), '行业', 60)
    address = _short(payload.get('address'), '地址', 240)
    lat, lon = _coords(payload)
    raw_sources = payload.get('sources') or []
    if not isinstance(raw_sources, list) or len(raw_sources) > 10:
        raise ValueError('门店来源最多填写 10 条。')
    sources = []
    for row in raw_sources:
        platform, url, canonical = clean_url(row.get('url'))
        kind = row.get('kind') or '门店地点'
        if kind not in SOURCE_KINDS:
            raise ValueError('门店来源类型无效。')
        sources.append((platform, kind, url, canonical))
    if len(set(item[3] for item in sources)) != len(sources):
        raise ValueError('同一门店链接填写了多次。')
    for _, _, _, canonical in sources:
        owner = db.execute('SELECT merchant_id FROM market_sources WHERE canonical_url=?', (canonical,)).fetchone()
        if owner:
            raise ValueError('这条平台链接已经归属一个门店，请打开已有门店核对。')
    merchant_id = 'merchant_' + uuid4().hex[:16]
    at = stamp()
    with db:
        db.execute('''INSERT INTO market_merchants
            (id,name,city,district,industry,address,latitude,longitude,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?)''',
            (merchant_id,name,city,district,industry,address,lat,lon,at,at))
        for platform, kind, url, canonical in sources:
            db.execute('''INSERT INTO market_sources
                (id,merchant_id,platform,kind,url,canonical_url,observed_at)
                VALUES (?,?,?,?,?,?,?)''',
                ('source_' + uuid4().hex[:16],merchant_id,platform,kind,url,canonical,at))
    return {'merchant_id': merchant_id}


def add_source(db, payload):
    setup(db)
    merchant_id = str(payload.get('merchant_id') or '')
    if not db.execute('SELECT 1 FROM market_merchants WHERE id=?', (merchant_id,)).fetchone():
        raise ValueError('门店不存在。')
    platform, url, canonical = clean_url(payload.get('url'))
    kind = payload.get('kind') or '门店地点'
    if kind not in SOURCE_KINDS:
        raise ValueError('门店来源类型无效。')
    existing = db.execute('SELECT id,merchant_id FROM market_sources WHERE canonical_url=?', (canonical,)).fetchone()
    if existing:
        if existing[1] == merchant_id:
            return {'source_id': existing[0], 'existing': True}
        raise ValueError('这条平台链接已归属其他门店，请先核对身份。')
    source_id = 'source_' + uuid4().hex[:16]
    with db:
        db.execute('''INSERT INTO market_sources
            (id,merchant_id,platform,kind,url,canonical_url,observed_at)
            VALUES (?,?,?,?,?,?,?)''',
            (source_id,merchant_id,platform,kind,url,canonical,stamp()))
    return {'source_id': source_id, 'existing': False}


def set_rival(db, payload):
    setup(db)
    merchant_id = str(payload.get('merchant_id') or '')
    enabled = payload.get('enabled')
    if type(enabled) is not bool:
        raise ValueError('请选择是否关注这家竞争门店。')
    with db:
        changed = db.execute('''UPDATE market_merchants SET is_rival=?,updated_at=?
            WHERE id=?''', (int(enabled), stamp(), merchant_id)).rowcount
    if not changed:
        raise ValueError('门店不存在。')
    return {'merchant_id': merchant_id, 'is_rival': enabled}


def set_location(db, payload):
    setup(db)
    merchant_id = str(payload.get('merchant_id') or '')
    source_id = str(payload.get('source_id') or '')
    latitude, longitude = _coords(payload)
    if latitude is None:
        raise ValueError('请填写已核实的经纬度。')
    if not db.execute('SELECT 1 FROM market_merchants WHERE id=?', (merchant_id,)).fetchone():
        raise ValueError('门店不存在。')
    if not source_id or not db.execute('SELECT 1 FROM market_sources WHERE id=? AND merchant_id=?', (source_id,merchant_id)).fetchone():
        raise ValueError('请先选择这家门店的来源链接。')
    at = stamp()
    with db:
        db.execute('UPDATE market_merchants SET latitude=?,longitude=?,updated_at=? WHERE id=?',
                   (latitude,longitude,at,merchant_id))
        db.execute("UPDATE market_merchants SET location_precision='门店点位' WHERE id=?", (merchant_id,))
        for field,value in [('latitude',latitude),('longitude',longitude)]:
            db.execute('''INSERT INTO market_observations
                (id,merchant_id,source_id,field,value,observed_at,recorded_at)
                VALUES (?,?,?,?,?,?,?)''',
                ('observation_'+uuid4().hex[:16],merchant_id,source_id,field,str(value),at,at))
    return {'merchant_id':merchant_id,'latitude':latitude,'longitude':longitude}


def observe(db, payload):
    setup(db)
    merchant_id = str(payload.get('merchant_id') or '')
    source_id = str(payload.get('source_id') or '') or None
    field = str(payload.get('field') or '')
    value = _short(payload.get('value'), '观察值', 500)
    if field not in OBSERVATION_FIELDS or not value:
        raise ValueError('请选择可记录的字段并填写观察值。')
    if not db.execute('SELECT 1 FROM market_merchants WHERE id=?', (merchant_id,)).fetchone():
        raise ValueError('门店不存在。')
    if source_id and not db.execute('SELECT 1 FROM market_sources WHERE id=? AND merchant_id=?', (source_id,merchant_id)).fetchone():
        raise ValueError('来源不属于这家门店。')
    observed_at = str(payload.get('observed_at') or stamp())
    if not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:[+-]\d\d:\d\d|Z)', observed_at):
        raise ValueError('观察时间格式无效。')
    observation_id = 'observation_' + uuid4().hex[:16]
    with db:
        db.execute('''INSERT INTO market_observations
            (id,merchant_id,source_id,field,value,observed_at,recorded_at)
            VALUES (?,?,?,?,?,?,?)''',
            (observation_id,merchant_id,source_id,field,value,observed_at,stamp()))
    return {'observation_id': observation_id}


def link_note(db, payload, known_notes):
    setup(db)
    merchant_id = str(payload.get('merchant_id') or '')
    note_id = str(payload.get('note_id') or '')
    source_id = str(payload.get('source_id') or '') or None
    relation = str(payload.get('relation') or '地点关联')
    if relation not in {'地点关联', '账号发布', '提及门店'}:
        raise ValueError('作品与门店的关系无效。')
    if not db.execute('SELECT 1 FROM market_merchants WHERE id=?', (merchant_id,)).fetchone():
        raise ValueError('门店不存在。')
    if note_id not in known_notes:
        raise ValueError('作品未收录，先在作品页核对原帖。')
    if source_id and not db.execute('SELECT 1 FROM market_sources WHERE id=? AND merchant_id=?', (source_id,merchant_id)).fetchone():
        raise ValueError('来源不属于这家门店。')
    with db:
        db.execute('''INSERT OR IGNORE INTO market_note_links
            (merchant_id,note_id,source_id,relation,observed_at)
            VALUES (?,?,?,?,?)''', (merchant_id,note_id,source_id,relation,stamp()))
    return {'merchant_id': merchant_id, 'note_id': note_id}


def link_comment(db, payload, known_comments):
    setup(db)
    merchant_id = str(payload.get('merchant_id') or '')
    comment_id = str(payload.get('comment_id') or '')
    relation = str(payload.get('relation') or '竞争对象评论')
    if relation not in {'竞争对象评论', '地点关联评论', '商家回应'}:
        raise ValueError('评论与门店的关系无效。')
    source_comment = known_comments.get(comment_id)
    if not source_comment:
        raise ValueError('评论未收录，请先核对原评论。')
    note_id = source_comment.get('note_id')
    if not note_id or not db.execute('''SELECT 1 FROM market_note_links
        WHERE merchant_id=? AND note_id=?''', (merchant_id,note_id)).fetchone():
        raise ValueError('请先把原帖关联到这家门店，再关联评论。')
    with db:
        db.execute('''INSERT OR IGNORE INTO market_comment_links
            (merchant_id,comment_id,note_id,relation,observed_at)
            VALUES (?,?,?,?,?)''', (merchant_id,comment_id,note_id,relation,stamp()))
    return {'merchant_id':merchant_id,'comment_id':comment_id,'note_id':note_id}


def sync_collected_comments(db, state, note_ids):
    """Attach newly collected comments to already verified merchant note links.

    The relation records provenance only; it does not infer that a commenter is
    a customer or that the comment is about the merchant. Existing manual links
    retain their relation and are not duplicated.
    """
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='market_note_links'").fetchone():
        return 0
    added = 0
    for note_id in set(note_ids):
        merchants = {row[0] for row in db.execute(
            'SELECT merchant_id FROM market_note_links WHERE note_id=?', (note_id,))}
        if not merchants:
            continue
        existing = {(row[0], row[1]) for row in db.execute(
            'SELECT merchant_id,comment_id FROM market_comment_links WHERE note_id=?', (note_id,))}
        for comment in state.get('comments', []):
            if comment.get('note_id') != note_id:
                continue
            comment_id = comment.get('id')
            if not comment_id:
                continue
            for merchant_id in merchants:
                if (merchant_id, comment_id) in existing:
                    continue
                db.execute('''INSERT INTO market_comment_links
                    (merchant_id,comment_id,note_id,relation,observed_at)
                    VALUES (?,?,?,?,?)''',
                    (merchant_id,comment_id,note_id,'关联作品评论',stamp()))
                existing.add((merchant_id, comment_id))
                added += 1
    return added


def add_review(db, payload):
    """Keep a sourced public review separate from Xiaohongshu comments."""
    setup(db)
    merchant_id = str(payload.get('merchant_id') or '')
    source_id = str(payload.get('source_id') or '')
    source = db.execute('SELECT platform FROM market_sources WHERE id=? AND merchant_id=?',
                        (source_id, merchant_id)).fetchone()
    if not source or source[0] != '大众点评':
        raise ValueError('评价需要选择这家门店的大众点评来源链接。')
    body = _short(payload.get('body'), '评价原文', 4000)
    if not body:
        raise ValueError('请填写页面实际展示的评价原文。')
    author = _short(payload.get('author'), '评价昵称', 120)
    rating = _short(payload.get('rating'), '评分', 30)
    published_at = _short(payload.get('published_at'), '评价时间', 80)
    key = hashlib.sha256('\0'.join((source_id, author, body, published_at)).encode()).hexdigest()
    existing = db.execute('SELECT id FROM market_reviews WHERE dedupe_key=?', (key,)).fetchone()
    if existing:
        return {'review_id': existing[0], 'existing': True}
    review_id = 'review_' + uuid4().hex[:16]
    with db:
        db.execute('''INSERT INTO market_reviews
            (id,merchant_id,source_id,author,body,rating,published_at,observed_at,dedupe_key)
            VALUES (?,?,?,?,?,?,?,?,?)''',
            (review_id,merchant_id,source_id,author,body,rating,published_at,stamp(),key))
    return {'review_id': review_id, 'existing': False}


def snapshot(db):
    setup(db)
    db.row_factory = sqlite3.Row
    merchants = [dict(row) for row in db.execute('SELECT * FROM market_merchants ORDER BY updated_at DESC, name')]
    sources = [dict(row) for row in db.execute('SELECT * FROM market_sources ORDER BY observed_at DESC')]
    observations = [dict(row) for row in db.execute('SELECT * FROM market_observations ORDER BY observed_at DESC')]
    note_links = [dict(row) for row in db.execute('SELECT * FROM market_note_links ORDER BY observed_at DESC')]
    comment_links = [dict(row) for row in db.execute('SELECT * FROM market_comment_links ORDER BY observed_at DESC')]
    reviews = [dict(row) for row in db.execute('SELECT * FROM market_reviews ORDER BY observed_at DESC')]
    linked_note_ids = {row['note_id'] for row in note_links}
    has_covers = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='work_covers'").fetchone()
    cover_resources = ({row['note_id']:row['resource'] for row in db.execute(
        'SELECT note_id, resource FROM work_covers WHERE image IS NOT NULL')
        if row['note_id'] in linked_note_ids} if has_covers else {})
    return {'merchants':merchants,'sources':sources,'observations':observations,
            'note_links':note_links,'comment_links':comment_links,'reviews':reviews,
            'cover_resources':cover_resources}


def queue_page_read(db, state, payload):
    """Queue one public merchant page in the existing paired read lane."""
    merchant_id = str(payload.get('merchant_id') or '')
    source_id = str(payload.get('source_id') or '')
    source = db.execute('''SELECT platform,kind,url,status FROM market_sources
                           WHERE id=? AND merchant_id=?''', (source_id, merchant_id)).fetchone()
    if not source:
        raise ValueError('请先选择这家门店的来源链接。')
    platform, kind, url, source_status = source
    if platform not in ('小红书', '大众点评') or kind != '门店地点':
        raise ValueError('目前只能读取小红书地点页或大众点评门店页。')
    if not market_source_usable(source_status):
        raise ValueError('这条来源与门店归属不符；请先添加正确门店链接。')
    merchant_name = db.execute('SELECT name FROM market_merchants WHERE id=?', (merchant_id,)).fetchone()
    if not merchant_name:
        raise ValueError('门店已不存在。')
    for job in state['jobs']:
        if job.get('kind') == 'merchant-read' and job.get('merchant_source_id') == source_id and job.get('status') in ('queued', 'running', 'verification'):
            return {'job_id': job['id'], 'existing': True}
    import app
    job = dict(id=app.ident('job'), kind='merchant-read', value=url, merchant_id=merchant_id,
               merchant_name=merchant_name[0],
               merchant_source_id=source_id, platform=platform, status='queued',
               at=app.now(), result='等待浏览器读取公开门店资料')
    state['jobs'].append(job)
    app.event(state, '门店资料读取已排队 ' + job['id'])
    return {'job_id': job['id'], 'existing': False}


def market_source_usable(status):
    return not re.search(r'门店不匹配|归属待核', str(status or ''))


def _street_number(value):
    match = re.search(r'([\u4e00-\u9fff]{2,16}(?:路|街|巷|道)(?:[东西南北][一二三四五六七八九十0-9]+段)?)\s*(\d+)号?', str(value or ''))
    return (match.group(1), match.group(2)) if match else None


def import_page(db, job, page):
    """Validate identity and preserve each visible value with its page source."""
    if job.get('page_saved'):
        return {'matched': True, 'saved': 0}
    if not isinstance(page, dict) or page.get('platform') != job.get('platform'):
        raise ValueError('门店页面平台与任务不一致。')
    final_url = str(page.get('final_url') or '')
    host = (urlparse(final_url).hostname or '').lower()
    if job['platform'] == '小红书':
        valid = host == 'www.xiaohongshu.com' and urlparse(final_url).path.startswith('/apps/sns-poi/detail/')
    else:
        valid = host == 'www.dianping.com' and urlparse(final_url).path.startswith('/shop/')
    if not valid or not final_url.startswith('https://'):
        raise ValueError('没有打开对应平台的门店详情页。')
    merchant = db.execute('SELECT name,address FROM market_merchants WHERE id=?', (job['merchant_id'],)).fetchone()
    source = db.execute('SELECT merchant_id,url,status FROM market_sources WHERE id=?', (job['merchant_source_id'],)).fetchone()
    if not merchant or not source or source[0] != job['merchant_id'] or not market_source_usable(source[2]):
        raise ValueError('门店或来源已变化，停止入库。')
    if job['platform']=='大众点评' and urlparse(source[1]).path.rstrip('/') != urlparse(final_url).path.rstrip('/'):
        raise ValueError('大众点评跳到了另一家门店，未写入资料。')
    observed_name = _short(page.get('name'), '门店名称', 120)
    observed_address = _short(page.get('address'), '门店地址', 240)
    if not observed_name or not observed_address:
        raise ValueError('页面未同时展示门店名称和地址，不能核对归属。')
    expected_name = re.split(r'[（(·]', merchant[0])[0].strip()
    name_matches = expected_name in observed_name or observed_name in merchant[0]
    expected_street, actual_street = _street_number(merchant[1]), _street_number(observed_address)
    address_matches = not expected_street or not actual_street or expected_street == actual_street
    if not name_matches or not address_matches:
        reason = '门店不匹配：页面为' + observed_name + '，' + observed_address
        db.execute('UPDATE market_sources SET status=? WHERE id=?', (reason[:240], job['merchant_source_id']))
        return {'matched': False, 'reason': reason[:300]}
    fields = page.get('fields') or {}
    if not isinstance(fields, dict):
        raise ValueError('门店字段格式无效。')
    allowed = {'name','address','category','hours','shop_status','rating','review_count','note_count','price_per_person'}
    items = [('name', observed_name), ('address', observed_address)]
    items += [(key, fields[key]) for key in allowed if key in fields and key not in ('name','address')]
    promotions = page.get('promotions') or []
    if not isinstance(promotions, list) or len(promotions) > 10:
        raise ValueError('团购记录数量无效。')
    items += [('promotion', value) for value in promotions]
    if len(items) > 22:
        raise ValueError('门店记录数量无效。')
    at = stamp()
    for field, raw in items:
        value = _short(raw, field, 500)
        if not value:
            continue
        db.execute('''INSERT INTO market_observations
                    (id,merchant_id,source_id,field,value,observed_at,recorded_at,status)
                    VALUES (?,?,?,?,?,?,?,?)''',
                   ('observation_' + uuid4().hex[:16], job['merchant_id'], job['merchant_source_id'],
                    field, value, at, at, '已核实' if expected_street and actual_street else '页面可见，地址仍待精确核对'))
    reviews = page.get('reviews') or []
    if job['platform'] != '大众点评' and reviews:
        raise ValueError('小红书地点页不能写入大众点评评价。')
    if not isinstance(reviews, list) or len(reviews) > 5:
        raise ValueError('可见评价数量无效。')
    for review in reviews:
        if not isinstance(review, dict):
            raise ValueError('评价格式无效。')
        author = _short(review.get('author'), '评价昵称', 120)
        body = _short(review.get('body'), '评价原文', 4000)
        published_at = _short(review.get('published_at'), '评价时间', 80)
        rating = _short(review.get('rating'), '评价等级', 30)
        if not body:
            continue
        key = hashlib.sha256('\0'.join((job['merchant_source_id'], author, body, published_at)).encode()).hexdigest()
        db.execute('''INSERT OR IGNORE INTO market_reviews
                    (id,merchant_id,source_id,author,body,rating,published_at,observed_at,dedupe_key)
                    VALUES (?,?,?,?,?,?,?,?,?)''',
                   ('review_' + uuid4().hex[:16], job['merchant_id'], job['merchant_source_id'],
                    author, body, rating, published_at, at, key))
    note_links = page.get('note_links') or []
    if job['platform'] != '小红书' and note_links:
        raise ValueError('大众点评门店页不能写入小红书作品。')
    if not isinstance(note_links, list) or len(note_links) > 100:
        raise ValueError('地点作品数量无效。')
    linked = 0
    for note in note_links:
        if not isinstance(note, dict):
            raise ValueError('地点作品格式无效。')
        platform, note_url, canonical = clean_url(note.get('url'))
        path = urlparse(note_url).path
        if platform != '小红书' or not re.fullmatch(r'/(?:explore|discovery/item)/[a-f0-9]{24}/?', path, re.I):
            raise ValueError('地点作品链接不是小红书原帖。')
        label = _short(note.get('title'), '作品标题', 120)
        owner = db.execute('SELECT merchant_id FROM market_sources WHERE canonical_url=?', (canonical,)).fetchone()
        if owner:
            continue
        db.execute('''INSERT INTO market_sources
                    (id,merchant_id,platform,kind,url,canonical_url,status,observed_at,label)
                    VALUES (?,?,?,?,?,?,?,?,?)''',
                   ('source_' + uuid4().hex[:16],job['merchant_id'],'小红书','作品',note_url,canonical,
                    '地点页可见，原帖未读取',at,label))
        linked += 1
    db.execute('UPDATE market_sources SET status=? WHERE id=?',
               (at[:10] + ' 已核对公开页面', job['merchant_source_id']))
    job['page_saved'] = True
    return {'matched': True, 'saved': len(items), 'reviews_seen': len(reviews), 'note_links_saved': linked}
