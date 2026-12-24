"""Import one account's posts from creator XLSX or CSV using the standard library.

No file is modified. Dates are Shanghai calendar dates. CTR is in percentage
points, e.g. 8%, 8, or a percentage-formatted Excel cell storing 0.08.
"""
import csv
import datetime as dt
import io
import posixpath
import re
import unicodedata
import zipfile
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

# The same header must not silently change its meaning across platforms.
COMMON = {
    'title': '标题 内容标题 title',
    'date': '发布日期 首次发布日期 发布时间 首次发布时间 发布日期时间 日期 date',
    'views': '阅读/观看 阅读/观看数 阅读量/观看量 views',
    'likes': '点赞 点赞数 点赞量 点赞(人) 点赞人数 likes',
    'comments': '评论 评论数 评论量 评论(条) 留言条数 comments',
    'saves': '收藏 收藏数 收藏量 收藏(人) 收藏人数 saves',
    'shares': '分享 分享数 分享量 分享(人) 分享人数 转发数 shares',
    'followers': '涨粉 涨粉数 新增关注 新增关注(人) 新增关注人数 新增粉丝 新增粉丝数 followers',
    'exposure': '曝光 曝光量 曝光数 exposure',
    'ctr': '封面点击率 封面点击率(%) 封面点击率% ctr',
    'type': '类型 体裁 内容类型 type', 'url': '链接 内容链接 url',
    'account': '账号 账号名 账号名称 account', 'platform': '平台 platform',
    'asof': '数据截止日期 统计截止日期 截止日期 asof',
    'status': '状态 发布状态 内容状态',
}
SPECIFIC = {
    'xhs': {
        'title': '笔记标题 笔记名称', 'views': '观看 观看数 观看量 笔记观看数 浏览量',
        'date': '笔记发布时间', 'type': '笔记类型 笔记体裁 笔记形式',
        'url': '笔记链接 笔记地址', 'noteId': '笔记id noteid', 'status': '笔记状态',
    },
    'wx': {
        'title': '文章标题 图文标题', 'views': '阅读 阅读数 阅读人数 阅读量 阅读(人) 图文阅读人数 文章阅读人数',
        'date': '群发时间 群发日期 发表时间 发表日期',
        'type': '文章类型 图文类型 消息类型 发表类型 发布类型 内容形式 article_type articletype',
        'url': '文章链接 图文链接 文章地址', 'account': '公众号名称', 'status': '发表状态 群发状态',
    },
}
SKIP = set('序号 排名 封面 笔记封面 人均观看时长 平均观看时长 人均观看时长(秒) 平均观看时长(秒) '
           '视频完播率 完播率 互动量 互动率 互动数 观看总时长 完读率 在看 在看人数 送达人数'.split())
METRICS = 'views likes comments saves shares followers exposure ctr'.split()
GAPS = {'', '-', '—', '--', '暂无', '暂无数据', '未出', 'n/a'}
PLATFORM = {'小红书': 'xhs', 'xhs': 'xhs', '公众号': 'wx', '微信公众号': 'wx', 'wx': 'wx'}
TYPES = {'图文': '图文', '图文笔记': '图文', '图文消息': '图文', '文章': '图文',
         '视频': '视频', '视频笔记': '视频', '短视频': '视频'}
WX_TYPES = {
    '长文': '长文', '文章': '长文', '长文章': '长文', '公众号文章': '长文', 'news': '长文',
    '贴图': '贴图', '图片': '贴图', '图片消息': '贴图', '图片贴': '贴图', 'newspic': '贴图',
    # Generic legacy labels do not establish either specific WeChat format.
    '图文': '图文', '图文消息': '图文', '图文笔记': '图文',
    '视频': '视频', '视频笔记': '视频', '短视频': '视频',
}
MAX_ROWS, MAX_COLS = 20_000, 128


def _norm(s):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', s).lower())


def _header(row, platform):
    mapping = {_norm(k): field for spec in (COMMON, SPECIFIC[platform])
               for field, names in spec.items() for k in names.split()}
    fields = {}
    for idx, name in enumerate(row):
        key = _norm(name)
        if not key or key in SKIP:
            continue
        field = mapping.get(key)
        if not field:
            raise ValueError(f'无法识别列名「{name[:32]}」，请检查平台或使用模板')
        if field in fields:
            raise ValueError(f'重复列「{name}」')
        fields[field] = idx
    if platform == 'wx' and 'views' not in fields:
        if not {'title', 'date', 'type', 'status'}.issubset(fields):
            raise ValueError('公众号发表清单需要标题、发表时间、发表类型和发表状态')
    elif not {'title', 'date', 'views'}.issubset(fields):
        raise ValueError('表头至少包含标题、发布日期和阅读/观看')
    return fields


def _date(text, excel_epoch=None):
    text = unicodedata.normalize('NFKC', text).strip()
    if excel_epoch and re.fullmatch(r'\d{4,5}(?:\.\d+)?', text):
        return (excel_epoch + dt.timedelta(days=int(float(text)))).isoformat()
    if re.fullmatch(r'\d{8}', text):
        return dt.datetime.strptime(text, '%Y%m%d').date().isoformat()
    text = re.sub(r'^(\d{4})年(\d{1,2})月(\d{1,2})日', r'\1-\2-\3', text)
    match = re.fullmatch(r'(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})'
                         r'(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?', text)
    if not match:
        raise ValueError('日期须含年、月、日')
    return dt.datetime(*(int(v or '0') for v in match.groups())).date().isoformat()


def _publication_time(text, date, epoch):
    """Keep time when supplied, without treating a date-only value as midnight."""
    value = unicodedata.normalize('NFKC', text).strip()
    if epoch and re.fullmatch(r'\d{4,5}\.\d+', value):
        seconds = round((float(value) % 1) * 86400)
        if 0 < seconds < 86400:
            return date + ' ' + dt.time(seconds // 3600, seconds // 60 % 60, seconds % 60).isoformat()
    clock = re.search(r'[ T](\d{1,2}):(\d{2})(?::(\d{2}))?', value)
    if clock:
        return date + ' ' + dt.time(*(int(v or 0) for v in clock.groups())).isoformat()


def _metric(value, field):
    if value.lower() in GAPS:
        return None
    clean = unicodedata.normalize('NFKC', value).strip()
    if field == 'ctr':
        if not re.fullmatch(r'\d+(?:\.\d+)?\s*%?', clean):
            raise ValueError('封面点击率请填 8% 或 8')
        number = float(clean.rstrip('%'))
        if not 0 <= number <= 100:
            raise ValueError('封面点击率超出 0% 至 100%')
        return number
    if not re.fullmatch(r'(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.0+)?', clean):
        raise ValueError(f'非有效整数「{value[:20]}」')
    return int(clean.split('.')[0].replace(',', ''))


def _url(val, platform):
    if val.lower() in GAPS:
        return None
    uri = urlsplit(val)
    allowed = ('xiaohongshu.com', 'xhslink.com') if platform == 'xhs' else ('mp.weixin.qq.com',)
    if uri.scheme != 'https' or uri.username is not None or uri.port not in (None, 443) or not any(
            uri.hostname == h or (uri.hostname or '').endswith('.' + h) for h in allowed):
        raise ValueError('链接必须是对应平台的 HTTPS 链接')
    if re.search(r'[\s<>"\\]', val):
        raise ValueError('链接中存在无效字符')
    return val


def _xlsx(path):
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        if len(infos) > 500 or sum(i.file_size for i in infos) > 32_000_000:
            raise ValueError('工作簿过大，请按月导出')
        def xml(name):
            raw = archive.read(name)
            if b'<!DOCTYPE' in raw.upper():
                raise ValueError('不支持包含外部声明的工作簿')
            return ET.fromstring(raw)
        # Never extract or execute any spreadsheet content.
        names = set(archive.namelist())
        book = xml('xl/workbook.xml')
        sheets = book.findall('.//{*}sheet')
        if len(sheets) != 1:
            raise ValueError('仅支持单工作表内容明细，请另存为 CSV')
        rel = next(v for k, v in sheets[0].attrib.items() if k.endswith('}id'))
        target = next(r.get('Target') for r in xml('xl/_rels/workbook.xml.rels') if r.get('Id') == rel)
        sheet_path = posixpath.normpath(posixpath.join('xl', target)).lstrip('/')
        if not sheet_path.startswith('xl/worksheets/'):
            raise ValueError('无效工作表')
        prop = book.find('{*}workbookPr')
        epoch = dt.date(1904, 1, 1) if prop is not None and prop.get('date1904') in ('true','1') else dt.date(1899, 12, 30)
        strings, pct = [], set()
        if 'xl/sharedStrings.xml' in names:
            strings = [''.join(t.text or '' for t in si.findall('.//{*}t'))
                       for si in xml('xl/sharedStrings.xml').findall('{*}si')]
        if 'xl/styles.xml' in names:
            style = xml('xl/styles.xml')
            pcids = {'9', '10'} | {fmt.get('numFmtId') for fmt in style.findall('./{*}numFmts/{*}numFmt')
                                   if '%' in fmt.get('formatCode', '')}
            pct = {str(i) for i, xf in enumerate(style.findall('./{*}cellXfs/{*}xf')) if xf.get('numFmtId') in pcids}
        rows = []
        for n, raw in enumerate(xml(sheet_path).findall('./{*}sheetData/{*}row'), 1):
            if n > MAX_ROWS:
                raise ValueError('表格行数超出限制')
            values = []
            for c in raw.findall('{*}c'):
                if c.find('{*}f') is not None or c.get('t') == 'e':
                    raise ValueError('仅支持原始值，请将公式转为数值并修正错误单元格')
                letters = re.fullmatch(r'([A-Z]{1,3})\d+', c.get('r', ''))
                col = 0
                if letters:
                    for letter in letters[1]:
                        col = col * 26 + ord(letter) - 64
                elif c.get('r'):
                    raise ValueError('单元格位置无效')
                else:
                    col = len(values) + 1
                if not len(values) < col <= MAX_COLS:
                    raise ValueError('单元格顺序或列数异常')
                val = c.findtext('{*}v', '')
                if c.get('t') == 's':
                    if not val.isdigit():
                        raise ValueError('无效的共享字符串')
                    val = strings[int(val)]
                elif c.get('t') == 'inlineStr':
                    val = ''.join(t.text or '' for t in c.findall('.//{*}t'))
                elif c.get('t', 'n') == 'n' and val and c.get('s', '0') in pct:
                    val = str(round(float(val) * 100, 8)) + '%'
                values.extend([''] * (col - len(values) - 1))
                values.append(val.strip())
            rows.append(values)
        return rows, epoch


def _rows(path, platform):
    if path.stat().st_size > 10_000_000:
        raise ValueError('文件不能超过 10 MB')
    if path.suffix.lower() == '.csv':
        raw = path.read_bytes()
        try:
            content = raw.decode('utf-8-sig')
        except UnicodeDecodeError:
            content = raw.decode('gb18030')
        if '\x00' in content:
            raise ValueError('请将 CSV 另存为 UTF-8 格式')
        rows = []
        for row in csv.reader(io.StringIO(content, newline=''), strict=True):
            if len(rows) >= MAX_ROWS or len(row) > MAX_COLS:
                raise ValueError('表格行列超出限制，请分批导入')
            rows.append([s.strip() for s in row])
        return rows, None
    if path.suffix.lower() == '.xlsx':
        try:
            return _xlsx(path)
        except (zipfile.BadZipFile, ET.ParseError, KeyError, IndexError, StopIteration, TypeError,
                RuntimeError, OverflowError) as exc:
            raise ValueError('无法读取工作簿，请检查格式或另存为 CSV') from exc
    raise ValueError('支持两平台 CSV 或单篇明细 XLSX')


def read_table(path, platform, account, asof):
    """Return one validated, de-duplicated batch. Invalid input raises ValueError."""
    path = Path(path).resolve()
    if not isinstance(platform, str) or platform not in SPECIFIC or not isinstance(account, str) or account.strip().lower() in GAPS:
        raise ValueError('请选择平台并填写账号名称')
    if not asof:
        raise ValueError('请填写数据截止日期')
    account, asof = account.strip(), _date(str(asof))
    try:
        rows, epoch = _rows(path, platform)
    except (csv.Error, UnicodeError) as exc:
        raise ValueError('无法解析 CSV，请检查引号或使用 UTF-8 编码') from exc
    entries = ((i, row) for i, row in enumerate(rows, 1) if any(row))
    _, header = next(entries, (0, []))
    fields = _header(header, platform)
    records, seen, formats = [], {}, {}
    for n, row in entries:
        try:
            if any(v and (j >= len(header) or not header[j]) for j, v in enumerate(row)):
                raise ValueError('存在没有列名的数据，请检查 CSV 中的逗号和引号')
            raw = {field: row[i] if i < len(row) else '' for field, i in fields.items()}
            title = raw['title']
            if title.lower() in GAPS or len(title) > 500:
                raise ValueError('标题缺失或过长')
            date = _date(raw['date'], epoch)
            if date > asof:
                raise ValueError('发布时间晚于数据截止日期')
            if 'account' in fields and raw['account'] != account:
                raise ValueError('账号与所选账号不一致')
            if 'platform' in fields and PLATFORM.get(raw['platform'].lower()) != platform:
                raise ValueError('平台不一致')
            if 'asof' in fields and _date(raw['asof'], epoch) != asof:
                raise ValueError('数据截止日期不一致')
            if 'status' in fields and raw['status'] not in ('正常', '公开', '已发布', '已发表', '已群发', '已通过'):
                raise ValueError('请仅导入已公开发布的内容')
            typ = raw.get('type', '')
            if platform == 'wx':
                typ = _norm(typ)
                if typ not in GAPS and typ not in WX_TYPES:
                    raise ValueError('公众号类型请填写长文或贴图，无法辨别时留空')
                kind = WX_TYPES.get(typ)
            else:
                if typ.lower() not in GAPS and typ not in TYPES:
                    raise ValueError('类型请填写图文或视频')
                kind = TYPES.get(typ)
            rec = dict(platform=platform, account=account, asof=asof, title=title,
                       date=date, type=kind, source=str(path), url=_url(raw.get('url', ''), platform))
            rec.update({field: _metric(raw.get(field, ''), field) for field in METRICS})
            if platform == 'wx' and rec['views'] is None:
                if kind not in ('长文', '贴图') or raw.get('status') not in ('已发表', '已发布', '已群发', '公开'):
                    raise ValueError('无阅读数据的公众号作品须标明长文或贴图，且状态为已发表、已发布、已群发或公开')
                rec['publicationOnly'] = True
            elif rec['views'] is None:
                raise ValueError('没有阅读人数或观看数')
            keys = [('title', date, title)]
            if platform == 'wx':
                published_at = _publication_time(raw['date'], date, epoch)
                if published_at:
                    rec['publishedAt'] = published_at
                # Split same-day, same-title records only when both formats are explicit.
                kinds = formats.setdefault((date, title), set())
                kinds.add(kind)
                if len(kinds) > 1 and kinds != {'长文', '贴图'}:
                    raise ValueError('同日同名公众号内容须明确区分长文和贴图')
                keys[0] += (kind,)
            if rec['url']:
                keys.append(('url', rec['url']))
            if raw.get('noteId'):
                if not re.fullmatch(r'[a-fA-F0-9]{24}', raw['noteId']):
                    raise ValueError('小红书笔记 ID 格式不符')
                rec['noteId'] = raw['noteId'].lower()
                keys.append(('noteId', rec['noteId']))
            if any(k in seen and seen[k] != rec for k in keys):
                raise ValueError('同一篇内容出现不同数据，请核对重复行')
            if keys[0] not in seen:
                records.append(rec)
                seen.update(dict.fromkeys(keys, rec))
        except ValueError as exc:
            raise ValueError(f'第 {n} 行：{exc}') from exc
    if not records:
        raise ValueError('未找到内容明细，模板需要填写数据')
    return records
