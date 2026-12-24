"""Read historical creator exports. No online access or account inference.

Run with Python 3 and redirect stdout to a new JSON file. The default inputs
are the macOS exports found during the 2026-12-13 initial setup. For a new
export call wechat(path), red_daily(paths, account, asof) directly. Only
the original xlslib and creator dashboard formats below are accepted.
"""
import datetime as dt
import json
import re
import struct
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET


def _xls_rows(path):
    """Read the contiguous BIFF8 LABEL/NUMBER records used by WeChat xlslib."""
    if path.stat().st_size > 8_000_000:
        raise ValueError('超出单篇明细文件大小')
    data = path.read_bytes()
    if not (data.startswith(bytes.fromhex('D0CF11E0A1B11AE1')) and
            data[512:518] == bytes.fromhex('090810000006')):
        raise ValueError('仅支持公众号原始 xlslib 单篇导出')
    pos, ends, rows = 512, 0, {}
    while pos + 4 <= len(data) and ends < 2:
        tag, length = struct.unpack_from('<HH', data, pos)
        pos += 4
        cell = data[pos:pos + length]
        pos += length
        if tag == 10:
            ends += 1
        if tag not in (0x203, 0x204):
            continue
        r, c = struct.unpack_from('<HH', cell)
        if tag == 0x203:
            val = struct.unpack_from('<d', cell, 6)[0]
        else:
            count, wide = struct.unpack_from('<HB', cell, 6)
            if wide not in (0, 1) or length != count * (1 + wide) + 9:
                raise ValueError('不支持该 XLS 文本格式')
            val = cell[9:].decode('utf-16-le' if wide else 'latin1')
        rows.setdefault(r, {})[c] = val
    if ends != 2:
        raise ValueError('未完整读取 XLS，拒绝导入')
    return rows


_WX_SECTIONS = {
    '数据概况': 'overview', '阅读转化': 'conversion', '阅读数据趋势明细': 'trend',
    '性别分布': 'gender', '年龄分布': 'age', '地域分布': 'region',
}


def _wx_count(value):
    if value in (None, '', '-', '--', '—'):
        return None
    if isinstance(value, str) and value.isdecimal():
        return int(value)
    if isinstance(value, (int, float)) and value >= 0 and float(value).is_integer():
        return int(value)
    raise ValueError('公众号人数、条数、时长或金额不是有效整数')


def _wx_percentage(value):
    """Keep exported percentage strings verbatim. Raw ratios use percentage points."""
    if value in (None, '', '-', '--', '—'):
        return None
    is_label = isinstance(value, str) and value.endswith('%')
    points = float(value[:-1]) if is_label else float(value) * 100
    if not 0 <= points <= 100:
        raise ValueError('公众号报告的占比超出范围')
    return value if is_label else f'{points:.4f}'.rstrip('0').rstrip('.') + '%'


def _wx_detail(rows):
    """Parse each section as reported. Channels overlap and are not additive."""
    detail = {k: [] for k in ('overview', 'conversion', 'daily', 'channels', 'gender', 'age', 'region')}
    section, seen = None, set()
    for n, row in sorted(rows.items()):
        label, value = row.get(1), row.get(2)
        if n == 0 or not label:
            continue
        if label in _WX_SECTIONS and value is None:
            section = _WX_SECTIONS[label]
            continue
        if section in ('overview', 'conversion'):
            if label == '数据指标':
                continue
            value = _wx_percentage(value) if label == '完读率' else _wx_count(value)
            detail[section].append(dict(label=label, value=value))
        elif section == 'trend':
            if label == '日期':
                if [row.get(c) for c in range(2, 5)] != ['传播渠道', '阅读人数', '分享人数']:
                    raise ValueError('阅读数据趋势明细的表头发生变化，请核对人数与次数')
                continue
            day = dt.date.fromisoformat(str(label)).isoformat()
            if not isinstance(value, str) or not value.strip() or (day, value) in seen:
                raise ValueError('公众号阅读渠道缺失或同日重复')
            seen.add((day, value))
            entry = dict(date=day, views=_wx_count(row.get(3)), shares=_wx_count(row.get(4)))
            if value == '全部':
                detail['daily'].append(entry)
            else:
                detail['channels'].append(dict(**entry, channel=value))
        elif section in ('gender', 'age', 'region') and value != '占比':
            detail[section].append(dict(label=str(label), value=_wx_percentage(value)))
    for name in ('daily', 'channels'):
        detail[name].sort(key=lambda item: item['date'])
    return detail


def wechat(path):
    """Read one WeChat report without guessing the account, format or post date."""
    path = Path(path).resolve()
    rows = _xls_rows(path)
    if not rows.get(0, {}).get(1) or rows.get(2, {}).get(1) != '数据概况':
        raise ValueError('未找到公众号阅读数据明细')
    detail = _wx_detail(rows)
    stats = {r['label']: r['value'] for r in detail['overview'] + detail['conversion']}
    dates = [r['date'] for r in detail['daily']]
    if not dates or stats.get('公众号消息阅读人数') is None:
        raise ValueError('日期或公众号消息阅读人数缺失')
    # This xlslib template has no content format. Listening and completion
    # metrics are not explicit evidence of a long article or an image post.
    result = dict(platform='wx', title=rows[0][1], date=None, account=None,
                  url=None, source=str(path), asof=dates[-1], firstReadDate=dates[0],
                  type=None, ctr=None, exposure=None, wxDetail=detail)
    for key, field in {'阅读(人)': 'views', '点赞(人)': 'likes', '评论（条）': 'comments',
                       '分享(人)': 'shares', '收藏(人)': 'saves', '新增关注（人）': 'followers',
                       '平均停留时长(秒)': 'avgSeconds', '送达人数': 'delivered',
                       '公众号消息阅读人数': 'messageReads', '分享产生的阅读人数': 'shareReads'}.items():
        result[field] = int(stats[key]) if stats.get(key) is not None else None
    if result['views'] is None:
        raise ValueError('缺少阅读人数')
    if stats.get('完读率') is not None:
        result['completion'] = float(stats['完读率'][:-1])
    return result


def wechat_trend(path, account=None):
    """Read account-level dates and channels as exported, without filling omitted days."""
    path = Path(path).resolve()
    rows = _xls_rows(path)
    header = ('日期', '阅读次数', '阅读人数', '分享次数', '分享人数', '阅读原文次数',
              '阅读原文人数', '收藏次数', '收藏人数', '群发篇数', '渠道')
    fields = ('reads', 'views', 'shareCount', 'shares', 'originalReads',
              'originalUsers', 'saveCount', 'saves', 'sent')
    if rows.get(0) != dict(enumerate(header)):
        raise ValueError('未找到公众号账号趋势表，请核对人数、次数和渠道表头')
    if account is not None and (not isinstance(account, str) or not account.strip()):
        raise ValueError('请核对公众号名称，账号未注明时应留空')
    records, seen = [], set()
    for n, row in sorted(rows.items()):
        if n == 0:
            continue
        try:
            if row.keys() != rows[0].keys():
                raise ValueError('趋势表列数不匹配')
            if not isinstance(row[0], str) or not re.fullmatch('[0-9]{8}', row[0]):
                raise ValueError('日期格式应为 YYYYMMDD')
            day = dt.datetime.strptime(row[0], '%Y%m%d').date().isoformat()
            channel = row[10]
            if not isinstance(channel, str) or not channel or channel != channel.strip():
                raise ValueError('渠道名称缺失或格式异常')
            key = (day, channel)
            if key in seen:
                raise ValueError('同一日期和渠道有多行数据')
            seen.add(key)
            values = {field: _wx_count(row[col]) for col, field in enumerate(fields, 1)}
            if not any(v is not None for v in values.values()):
                raise ValueError('此行没有有效数据')
            records.append(dict(platform='wx', account=account, date=day, channel=channel,
                                source=str(path), **values))
        except ValueError as exc:
            raise ValueError(f'公众号趋势第 {n+1} 行：{exc}') from exc
    if not records:
        raise ValueError('未找到公众号账号趋势数据')
    return sorted(records, key=lambda item: item['date'])


TREND_FIELDS = {
    '曝光趋势': 'exposure', '观看趋势': 'views', '封面点击率趋势': 'ctr',
    '点赞趋势': 'likes', '评论趋势': 'comments', '收藏趋势': 'saves', '分享趋势': 'shares',
    '净涨粉趋势': 'followers', '新增关注趋势': 'newFollowers', '取消关注趋势': 'lostFollowers',
    '主页访客趋势': 'visitors', '总发布趋势': 'published', '发布视频趋势': 'videos', '发布图文趋势': 'images'
}


def _red_trends(path):
    with zipfile.ZipFile(path) as z:
        if sum(m.file_size for m in z.infolist()) > 10_000_000:
            raise ValueError('不支持超大报表')
        targets = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        book = ET.fromstring(z.read('xl/workbook.xml'))
        count = 0
        for sheet in book.findall('.//{*}sheet'):
            field = TREND_FIELDS.get(sheet.get('name'))
            if field is None:
                continue
            target = targets[sheet.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')]
            xml = ET.fromstring(z.read('xl/' + target))
            for i, row in enumerate(xml.findall('.//{*}row')):
                cells = [''.join(c.itertext()) for c in row.findall('{*}c')]
                if not i:
                    if cells != ['日期', '数值']:
                        raise ValueError('非小红书官方趋势表')
                    continue
                day = dt.datetime.strptime(cells[0], '%Y年%m月%d日').date().isoformat()
                if cells[1] in ('-', '--', ''):
                    val = None
                elif field == 'ctr' and cells[1].endswith('%'):
                    val = float(cells[1][:-1])
                elif field != 'ctr' and float(cells[1]).is_integer():
                    val = int(float(cells[1]))
                else:
                    raise ValueError('指标格式变化，请核对表头和百分比')
                count += 1
                yield day, field, val
        if not count:
            raise ValueError('没有可识别的小红书趋势数据')


def red_daily(paths, account, asof):
    """Merge one account's same-batch xlsx reports. Reject conflicting duplicates."""
    by_day = {}
    for path in map(Path, paths):
        for day, field, value in _red_trends(path):
            row = by_day.setdefault(day, dict(platform='xhs', account=account, date=day,
                                              asof=asof, source=str(path.parent.resolve()), sources={}))
            if field in row and row[field] != value:
                raise ValueError(f'{day} {field} 同一日期出现不同数值')
            row[field] = value
            row['sources'][field] = path.name
    for row in by_day.values():
        for name in TREND_FIELDS.values():
            row.setdefault(name, None)
    return [by_day[d] for d in sorted(by_day)]


