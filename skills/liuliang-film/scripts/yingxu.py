#!/usr/bin/env python3
"""在「刘量 · AI 导演工作台与视频特效动效素材库」中只读检索本地索引。可运行 python3 yingxu.py 口播 --limit 3 --json"""
import argparse
import os
import html
import json
from pathlib import Path

DEFAULT = Path(os.environ.get("YINGXU_ROOT") or Path.cwd())
INDEX = {
    "travel": "src/pages/videoEffects.json",
    "motiongit": "public/library/engineering/motiongit/catalog.json",
    "video-shotcraft": "public/library/video-shotcraft/catalog.json",
    "lieflat-lens": "public/library/lieflat-lens/catalog.json",
}
PURPOSE = dict(product="产品宣传", talk="口播视频", explainer="动画解说",
               industry="行业模板", art="视觉艺术", life="生活记录")
NOTICE = "仅查所选本机子目录，命中数与预览数均不可用作全库统计。原片参考与成片不得直接入镜。仅供内部选型。许可取自本地索引，预览、字体、音乐等素材的对外使用权未核实。"


def asset(root, url):
    if url and url.startswith(("/assets/", "/library/")) and ".." not in Path(url).parts:
        path = root / "public" / url.lstrip("/")
        if path.is_file() and path.stat().st_size:
            return str(path)
    return None


def card(root, lib, row):
    name = html.unescape(row["name"])
    url = row.get("sourceUrl")
    # 来源、帧率和预览路径与素材库的 src/pages/videoEffects.ts 一致。
    if lib == "travel":
        code = row["code"]
        key = "travel-film-" + code
        local = row["group"] == "旅行实验"
        source = row.get("source") or ("旅行胶片实拍" if local else "外部参考，来源见本地索引")
        source += f" · 帧 {row['startFrame']}–{row['endFrame']} @30fps"
        base = "/assets/yingxu-travel-fx/" + code
        video, poster = base + ".mp4", base + ".jpg"
        usage = row["usage"] + " " + " → ".join(row["steps"])
        rights = "授权未知，仅参考动作和节奏，使用自有素材重制"
    elif lib == "motiongit":
        key = row["id"]
        source = f"MotionGit · {key} · {row.get('version') or '版本未知'}"
        video, poster = row.get("previewUrl"), row.get("posterUrl")
        tags = [PURPOSE.get(k, k) for k in row.get("categories", [])]
        usage = " / ".join(tags + [row["type"]]) + "。替换素材前核对包内 licenses/ 与 asset-manifest.json。"
        rights = " · ".join(filter(None, [row.get("license"), row.get("licenseNote")]))
    else:
        key, source = row["id"], row["source"]
        media = row.get("preview") or {}
        video, poster = media.get("previewUrl"), media.get("posterUrl")
        usage = row["fields"]["usage"] + " · " + row["summary"]
        rights = (row.get("shotcraft") or row.get("lens") or {}).get("license")
        if "非商业用途" in source:
            rights = source.split(" · ")[-1] + " · " + (rights or "许可未知")
    return dict(library=lib, id=key, name=name, source=source, source_url=url,
                preview=asset(root, video), poster=asset(root, poster),
                usage=usage, restrictions=rights or "授权未知")


def search(root, terms, library=None, limit=None):
    counts, errors, hits = {}, [], []
    for lib, relative in INDEX.items():
        if library and lib != library:
            continue
        path = root / relative
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            rows = data["items"] if isinstance(data, dict) else data
            if not isinstance(rows, list):
                raise ValueError("缺少条目数组")
        except (OSError, ValueError, TypeError, KeyError) as exc:
            errors.append(f"{path} · {exc}")
            continue
        stats = counts[lib] = dict(index=str(path), total=len(rows), previews=0, matched=0)
        for pos, row in enumerate(rows, 1):
            try:
                item = card(root, lib, row)
            except (KeyError, OSError, TypeError, AttributeError) as exc:
                errors.append(f"{lib} 第 {pos} 项 · {exc}")
                continue
            stats["previews"] += int(bool(item["preview"]))
            text = " ".join([lib, item["name"], item["usage"], item["id"],
                             json.dumps(row, ensure_ascii=False)]).casefold()
            if all(t in text for t in terms):
                stats["matched"] += 1
                hits.append(item)
    hits.sort(key=lambda x: (not x["preview"], -sum(t in x["name"].casefold() for t in terms)))
    displayed = hits[:limit]
    return dict(scope="本机子目录", complete_catalog=False, counts=counts, matched=len(hits),
                displayed=len(displayed), truncated=len(displayed)<len(hits), items=displayed,
                errors=errors, notice=NOTICE)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("keywords", nargs="*", help="多个关键词同时匹配，留空查全部")
    parser.add_argument("--root", type=Path, default=DEFAULT, help="导演与动效素材库的 webapp 目录")
    parser.add_argument("--library", choices=INDEX)
    parser.add_argument("--limit", "-n", type=int, default=None, help="默认显示全部命中。指定上限时截断，0 仅统计")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 0:
        parser.error("--limit 不能为负数")
    root = args.root.expanduser().resolve()
    if (root / "webapp").is_dir():
        root /= "webapp"
    result = search(root, " ".join(args.keywords).casefold().split(), args.library, args.limit)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        for lib, c in result["counts"].items():
            print(f"{lib} · 索引 {c['total']} · 本地预览 {c['previews']} · 匹配 {c['matched']}")
        print(f"匹配 {result['matched']} 条，显示 {len(result['items'])} 条。{NOTICE}")
        for item in result["items"]:
            print(f"\n[{item['library']}] {item['name']} · {item['id']}")
            for field, label in [("source", "来源"), ("source_url", "原址"), ("preview", "预览"),
                                 ("poster", "封面"), ("usage", "用法"), ("restrictions", "限制")]:
                print(f"  {label}  {item[field] or '未收录或本地不可用'}")
        for error in result["errors"]:
            print("读取警告  " + error)
    return 0 if result["counts"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
