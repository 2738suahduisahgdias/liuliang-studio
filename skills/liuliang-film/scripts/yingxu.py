#!/usr/bin/env python3
"""在「刘量 · AI 导演工作台与视频特效动效素材库」及本机「镜寻」素材库中只读检索。
支持仓库自带的 apps/yx/fx/index.json，也兼容完整版 webapp/ 目录与本机镜寻服务（--jx）。
示例：python3 yingxu.py 口播 --limit 5 --json
"""
import argparse
import html
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from film_paths import FX_ROOT, JX_CANDIDATES, JX_URL, STUDIO_ROOT

DEFAULT = Path(os.environ.get("YINGXU_ROOT") or STUDIO_ROOT or Path.cwd())
INDEX = {
    "travel": "src/pages/videoEffects.json",
    "motiongit": "public/library/engineering/motiongit/catalog.json",
    "video-shotcraft": "public/library/video-shotcraft/catalog.json",
    "lieflat-lens": "public/library/lieflat-lens/catalog.json",
}
PURPOSE = dict(
    product="产品宣传",
    talk="口播视频",
    explainer="动画解说",
    industry="行业模板",
    art="视觉艺术",
    life="生活记录",
)
NOTICE = (
    "仅查所选本机子目录，命中数与预览数均不可用作全库统计。"
    "原片参考与成片不得直接入镜。仅供内部选型。许可取自本地索引，预览、字体、音乐等素材的对外使用权未核实。"
)


def asset(root, url):
    if url and url.startswith(("/assets/", "/library/")) and ".." not in Path(url).parts:
        path = root / "public" / url.lstrip("/")
        if path.is_file() and path.stat().st_size:
            return str(path)
    return None


def local_fx_file(fx_root, rel):
    if not rel:
        return None
    p = (fx_root / rel).resolve()
    try:
        if p.is_relative_to(fx_root.resolve()) and p.is_file() and p.stat().st_size > 0:
            return str(p)
    except OSError:
        pass
    return None


def card(root, lib, row):
    name = html.unescape(row["name"])
    url = row.get("sourceUrl")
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
    return dict(
        library=lib,
        id=key,
        name=name,
        source=source,
        source_url=url,
        preview=asset(root, video),
        poster=asset(root, poster),
        usage=usage,
        restrictions=rights or "授权未知",
    )


def search_studio_fx(fx_root, terms, library=None, limit=None):
    index_path = fx_root / "index.json"
    rows = json.loads(index_path.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise ValueError("apps/yx/fx/index.json 格式无效")
    counts = {
        "studio-fx": dict(index=str(index_path), total=len(rows), previews=0, matched=0)
    }
    hits = []
    lib_filter = library.casefold() if library else None
    for row in rows:
        rel = row.get("file") or ""
        local_path = local_fx_file(fx_root, rel)
        if local_path:
            counts["studio-fx"]["previews"] += 1
        cat = str(row.get("category") or "")
        grp = str(row.get("group") or "")
        sub_lib = rel.split("/", 1)[0] if "/" in rel else (cat or "studio-fx")
        if lib_filter and lib_filter not in ("studio-fx", sub_lib.casefold(), cat.casefold(), grp.casefold()):
            continue
        text = " ".join([
            sub_lib,
            str(row.get("id", "")),
            str(row.get("name", "")),
            cat,
            grp,
            str(row.get("note", "")),
            rel,
        ]).casefold()
        if all(t in text for t in terms):
            counts["studio-fx"]["matched"] += 1
            hits.append(
                dict(
                    library=sub_lib,
                    id=row.get("id", ""),
                    name=html.unescape(str(row.get("name", ""))),
                    category=cat,
                    group=grp,
                    source=row.get("source") or row.get("link") or "本包 apps/yx/fx",
                    source_url=row.get("link") or row.get("source") or None,
                    preview=local_path,
                    poster=None,
                    usage=f"{cat} / {grp}".strip(" /") + (f" · {row['note']}" if row.get("note") else ""),
                    restrictions=row.get("license") or "授权未知",
                )
            )
    hits.sort(key=lambda x: (not x["preview"], -sum(t in x["name"].casefold() for t in terms)))
    displayed = hits[:limit]
    return dict(
        scope="本机随包动效库 (apps/yx/fx)",
        complete_catalog=False,
        counts=counts,
        matched=len(hits),
        displayed=len(displayed),
        truncated=len(displayed) < len(hits),
        items=displayed,
        errors=[],
        notice=NOTICE,
    )


def search_jx(terms, limit=None, jx_url=None):
    query = " ".join(terms).strip()
    urls = [jx_url.rstrip("/")] if jx_url else list(JX_CANDIDATES)
    if not query:
        return dict(available=False, url=urls[0], items=[], error="镜寻检索需要提供关键词")
    last_err = None
    for base in urls:
        if not base.startswith(("http://", "https://")):
            return dict(available=False, url=base, items=[], error="镜寻地址须以 http:// 或 https:// 开头")
        try:
            req = urllib.request.Request(
                f"{base}/search?" + urllib.parse.urlencode({"q": query}),
                headers={"Accept": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=8) as r:
                data = json.loads(r.read().decode("utf-8", "replace"))
            items = data.get("items") or []
            return dict(
                available=True,
                url=base,
                matched=len(items),
                items=items[:limit] if limit is not None else items,
            )
        except (OSError, urllib.error.URLError, ValueError) as exc:
            last_err = exc
    return dict(
        available=False,
        url=urls[0],
        tried=urls,
        items=[],
        error=f"镜寻未连接（已尝试 {', '.join(urls)}：{last_err}；可用 --jx-url 或 LIULIANG_JX_URL / JX_PORT 指定）",
    )


def search(root, terms, library=None, limit=None):
    # 1) 优先支持仓库内置的 apps/yx/fx/index.json
    for cand in (root / "apps/yx/fx", root, FX_ROOT):
        if cand and (cand / "index.json").is_file():
            # 若 root 同时存在完整版 webapp 分库则走下方，否则直接走 studio-fx
            if not (root / INDEX["video-shotcraft"]).is_file():
                return search_studio_fx(cand, terms, library=library, limit=limit)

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
            text = " ".join(
                [lib, item["name"], item["usage"], item["id"], json.dumps(row, ensure_ascii=False)]
            ).casefold()
            if all(t in text for t in terms):
                stats["matched"] += 1
                hits.append(item)
    hits.sort(key=lambda x: (not x["preview"], -sum(t in x["name"].casefold() for t in terms)))
    displayed = hits[:limit]
    return dict(
        scope="本机子目录",
        complete_catalog=False,
        counts=counts,
        matched=len(hits),
        displayed=len(displayed),
        truncated=len(displayed) < len(hits),
        items=displayed,
        errors=errors,
        notice=NOTICE,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("keywords", nargs="*", help="多个关键词同时匹配，留空查全部")
    parser.add_argument("--root", type=Path, default=DEFAULT, help="仓库根目录、apps/yx/fx 或完整版 webapp 目录")
    parser.add_argument("--library", help="按分库筛选，如 video-shotcraft / audio / cat / projects / motion-prompt")
    parser.add_argument("--limit", "-n", type=int, default=None, help="默认显示全部命中。指定上限时截断，0 仅统计")
    parser.add_argument("--jx", action="store_true", help="同时查询本机镜寻素材库（自动探测 17864/17863，或读取 LIULIANG_JX_URL / JX_PORT）")
    parser.add_argument("--jx-url", help="显式指定镜寻服务地址，如 http://127.0.0.1:17863")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 0:
        parser.error("--limit 不能为负数")
    root = args.root.expanduser().resolve()
    if (root / "webapp").is_dir() and not (root / "apps/yx/fx/index.json").is_file():
        root /= "webapp"
    terms = " ".join(args.keywords).casefold().split()
    result = search(root, terms, args.library, args.limit)
    if args.jx or args.jx_url:
        result["jingxun"] = search_jx(terms, limit=args.limit, jx_url=args.jx_url)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        for lib, c in result["counts"].items():
            print(f"{lib} · 索引 {c['total']} · 本地文件 {c['previews']} · 匹配 {c['matched']}")
        print(f"匹配 {result['matched']} 条，显示 {len(result['items'])} 条。{NOTICE}")
        for item in result["items"]:
            print(f"\n[{item['library']}] {item['name']} · {item['id']}")
            for field, label in [
                ("source", "来源"),
                ("source_url", "原址"),
                ("preview", "本地文件"),
                ("poster", "封面"),
                ("usage", "用法"),
                ("restrictions", "限制"),
            ]:
                if item.get(field) or field in ("source", "preview", "usage", "restrictions"):
                    print(f"  {label}  {item.get(field) or '未收录或本地不可用'}")
        if args.jx:
            jx = result["jingxun"]
            print(f"\n[镜寻] {jx['url']} · {'已连接' if jx['available'] else jx['error']}")
            for item in jx.get("items", []):
                print(" ", json.dumps(item, ensure_ascii=False))
        for error in result["errors"]:
            print("读取警告  " + error)
    return 0 if result["counts"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
