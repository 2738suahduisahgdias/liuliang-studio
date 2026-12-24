"""Read the official Xiaohongshu period summaries and additional daily metrics."""
import argparse
import datetime as dt
import json
import math
import os
from pathlib import Path
import re
import tempfile
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from tools.import_history import TREND_FIELDS

ROOT = Path(__file__).resolve().parents[1]
import ops
GROUPS = {
    "观看": {"曝光": "exposure", "观看": "views", "封面点击率": "ctr",
           "平均观看时长": "avgSeconds", "总观看时长": "totalSeconds", "总完播率": "completion"},
    "互动": {"点赞": "likes", "评论": "comments", "收藏": "saves", "分享": "shares"},
    "涨粉": {"净涨粉": "followers", "新增关注": "newFollowers", "取消关注": "lostFollowers",
           "主页访客": "visitors", "主页转粉率": "visitRate"},
    "发布": {"总发布": "published", "发布视频": "videos", "发布图文": "images"},
}
EXTRA = {"平均观看时长趋势": "avgSeconds", "观看总时长趋势": "totalSeconds",
         "视频完播率趋势": "completion", "主页转粉率趋势": "visitRate"}
RATES = {"ctr", "completion", "visitRate"}
TIMES = {"avgSeconds", "totalSeconds"}


def _sheets(path):
    """The creator export stores labels as inline strings and counts as numbers."""
    with ZipFile(path) as book:
        if sum(f.file_size for f in book.infolist()) > 10_000_000:
            raise ValueError(f"{path.name} 解压后过大")
        rels = {r.get("Id"): r.get("Target")
                for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
        xml = ET.fromstring(book.read("xl/workbook.xml"))
        seen = set()
        for sheet in xml.findall(".//{*}sheet"):
            name = sheet.get("name")
            if name in seen:
                raise ValueError(f"重复工作表 {name}")
            seen.add(name)
            target = rels[sheet.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")]
            page = ET.fromstring(book.read("xl/" + target))
            rows = []
            for row in page.findall(".//{*}row"):
                cells = row.findall("{*}c")
                if len(cells) != 2 or any(c.get("t") not in ("n", "inlineStr") for c in cells):
                    raise ValueError(f"{name} 表格格式变化")
                rows.append(["".join(c.itertext()).strip() for c in cells])
            yield name, rows


def _number(raw, key, *, daily=False, change=False):
    # A numeric 5.8 in a summary and "5.8%" in a daily cell mean the same thing.
    unit = ("%" if key in RATES else "秒" if key in TIMES else "") if daily else ""
    if not re.fullmatch(r"[+-]?[0-9]+(?:\.[0-9]+)?" + unit, raw):
        raise ValueError(f"{key} 缺少数值或单位不正确")
    value = float(raw.removesuffix(unit))
    if not math.isfinite(value):
        raise ValueError(f"{key} 非有效数字")
    if not change:
        if (key != "followers" and value < 0) or (key in RATES and value > 100):
            raise ValueError(f"{key} 超出范围")
        if key not in RATES | TIMES and not value.is_integer():
            raise ValueError(f"{key} 应是整数")
    return int(value) if value.is_integer() else value


def _period(folder, days):
    values, changes, trends = {}, {}, {}
    fields = {**TREND_FIELDS, **EXTRA}
    for group, labels in GROUPS.items():
        path = folder / f"近{days}日{group}数据.xlsx"
        for name, rows in _sheets(path):
            if name == f"账号总体{group}数据":
                if not rows or rows[0] != ["指标", "数值"]:
                    raise ValueError(f"{name} 表头不匹配")
                for label, raw in rows[1:]:
                    base = label.removesuffix("(%)").removesuffix("(s)")
                    change = base.endswith("环比")
                    key = labels.get(base.removesuffix("环比"))
                    if not key:
                        continue
                    data = changes if change else values
                    if key in data:
                        raise ValueError(f"{name} 指标重复 {label}")
                    data[key] = _number(raw, key, change=change)
            elif name in fields:
                key = fields[name]
                if key in trends or key not in labels.values() or not rows or rows[0] != ["日期", "数值"]:
                    raise ValueError(f"{name} 重复、错放或表头不匹配")
                trend = trends[key] = {}
                for date, raw in rows[1:]:
                    day = dt.datetime.strptime(date, "%Y年%m月%d日").date().isoformat()
                    if day in trend:
                        raise ValueError(f"{name} 日期重复 {day}")
                    trend[day] = _number(raw, key, daily=True)
    required = {v for labels in GROUPS.values() for v in labels.values()}
    if any(data.keys() != required for data in [values, changes, trends]):
        raise ValueError(f"近{days}日总体指标、环比或趋势不完整")
    end = dt.date.fromisoformat(max(trends["views"]))
    dates = sorted((end - dt.timedelta(days=i)).isoformat() for i in range(days))
    for k, trend in trends.items():
        if sorted(trend) != dates:
            raise ValueError(f"{k} 日期不连续或与本批其他报表不一致")
        # Never sum ratios, average durations, or potentially deduplicated visitors.
        if k not in RATES | {"avgSeconds", "visitors"} and sum(trend.values()) != values[k]:
            raise ValueError(f"{k} 日趋势合计与近{days}日总体不一致")
    period = dict(start=dates[0], end=dates[-1], values=values, changes=changes)
    return period, {day: {k: series[day] for k, series in trends.items()} for day in dates}


def _archived(history_path):
    """Trust the older batch only when every original daily value matches the local ledger."""
    if not history_path or not Path(history_path).is_file():
        return {}
    history = json.loads(Path(history_path).read_text(encoding="utf8"))
    old = {r["date"]: r for r in history["daily"]
           if r.get("platform") == "xhs" and r.get("account") == ops.options()["xhsAccount"]}
    sources = {r.get("source") for r in old.values()}
    if len(sources) != 1 or not next(iter(sources)):
        return {}
    folder = Path(next(iter(sources)))
    if not all((folder / f"近30日{s}数据.xlsx").is_file() for s in GROUPS):
        return {}
    period, daily = _period(folder, 30)
    if not old or period["end"] != max(old) or daily.keys() != old.keys():
        return {}
    if any(row[k] != old[day].get(k) for day, row in daily.items() for k in TREND_FIELDS.values()):
        return {}
    return daily


def build(folder, history_path=ROOT / "data/history.json"):
    """Return 7/30-day official snapshots and daily supplements keyed by ISO date."""
    folder = Path(folder)
    short, week = _period(folder, 7)
    long, month = _period(folder, 30)
    if short["end"] != long["end"]:
        raise ValueError("近 7 日和近 30 日的统计截止日期不同")
    # This batch's 7-day export is the most recent, followed by its 30-day export.
    rows = {**_archived(history_path), **month, **week}
    daily = {day: {k: rows[day][k] for k in EXTRA.values()} for day in sorted(rows)}
    return {"account": ops.options()["xhsAccount"], "periods": [short, long], "daily": daily}


def main():
    parser = argparse.ArgumentParser(description="读取小红书官方 7 日和 30 日账号报告")
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    result = build(args.folder)
    target = Path(os.environ.get("TW_LOCAL_DIR", ROOT)) / "runtime/quality.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=target.parent, encoding="utf8", delete=False) as f:
        json.dump(result, f, ensure_ascii=False, indent=2, allow_nan=False)
    os.replace(f.name, target)
    print(target, len(result["daily"]), "天", result["periods"][0]["end"])


if __name__ == "__main__":
    main()
