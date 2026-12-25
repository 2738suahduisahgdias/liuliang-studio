#!/usr/bin/env python3
"""Unified read-only search CLI for the Liuliang Studio library (zero external deps)."""
import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_URL = 'http://127.0.0.1:8765'
REQUEST_TIMEOUT = 1.5

CATEGORY_ALIASES = {
    'styles': 'styles', 'style': 'styles', '视觉风格': 'styles', '风格': 'styles',
    'motion': 'motion', '动效设计': 'motion', '动效': 'motion',
    'effects': 'effects', 'effect': 'effects', 'video-effects': 'effects', '视频特效': 'effects', '特效': 'effects',
    'camera-light': 'camera-light', 'camera': 'camera-light', '运镜光影': 'camera-light', '运镜': 'camera-light', '光影': 'camera-light',
    'sounds': 'sounds', 'sound': 'sounds', 'sfx': 'sounds', '音效': 'sounds', '声音': 'sounds',
    'engineering': 'engineering', '工程模板': 'engineering', '工程': 'engineering',
    'methods': 'methods', 'method': 'methods', 'director': 'methods', '导演方法': 'methods', '导演原则': 'methods', '手法': 'methods',
}


def normalize_category(raw: str) -> str:
    if not raw:
        return ''
    stripped = raw.strip()
    if stripped in CATEGORY_ALIASES:
        return CATEGORY_ALIASES[stripped]
    return CATEGORY_ALIASES.get(stripped.lower(), '')


def fetch_json(url: str, timeout: float = REQUEST_TIMEOUT):
    req = urllib.request.Request(url, headers={'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode('utf-8'))


def query_online(base_url: str, args: argparse.Namespace):
    base = base_url.rstrip('/')
    if args.id:
        encoded = urllib.parse.quote(args.id, safe='')
        url = f'{base}/api/library/item/{encoded}'
        return fetch_json(url)

    params = {}
    if args.category:
        params['category'] = args.category
    if args.source:
        params['source'] = args.source
    if args.q:
        params['q'] = args.q
    if args.has_video:
        params['has_video'] = '1'
    params['limit'] = str(max(1, min(args.limit, 200)))
    qs = urllib.parse.urlencode(params)
    url = f'{base}/api/library/search?{qs}'
    return fetch_json(url)


def resolve_offline_index_path(explicit_index: str | None) -> Path | None:
    candidates = []
    if explicit_index:
        candidates.append(Path(explicit_index).expanduser())
    env_index = os.environ.get('LIULIANG_LIBRARY_INDEX', '').strip()
    if env_index:
        candidates.append(Path(env_index).expanduser())

    repo_root = Path(__file__).resolve().parents[3]
    candidates.append(repo_root / 'apps' / 'yx' / '.local' / 'web' / 'library-index.json')
    candidates.append(repo_root / 'apps' / 'yx' / 'library-index.json')

    cwd = Path.cwd()
    candidates.append(cwd / 'apps' / 'yx' / '.local' / 'web' / 'library-index.json')
    candidates.append(cwd / 'apps' / 'yx' / 'library-index.json')

    for path in candidates:
        if path.is_file():
            return path
    return None


def query_offline(index_path: Path, args: argparse.Namespace):
    data = json.loads(index_path.read_text(encoding='utf-8'))
    items = data.get('items', []) if isinstance(data, dict) else []

    if args.id:
        for item in items:
            if isinstance(item, dict) and item.get('id') == args.id:
                return item
        return None

    cat_norm = normalize_category(args.category) if args.category else ''
    if args.category and not cat_norm:
        return {'schemaVersion': 1, 'total': 0, 'items': []}

    src_norm = (args.source or '').strip().lower()
    tokens = [tok for tok in (args.q or '').strip().lower().split() if tok]
    limit = max(1, min(args.limit, 200))

    matched = []
    for item in items:
        if not isinstance(item, dict):
            continue
        if cat_norm and item.get('category') != cat_norm:
            continue
        if src_norm and str(item.get('sourceType', '')).lower() != src_norm:
            continue
        if args.has_video and not item.get('hasVideo'):
            continue
        if tokens:
            haystack = ' '.join([
                str(item.get('id', '')),
                str(item.get('name', '')),
                str(item.get('summary', '')),
                str(item.get('prompt', '')),
                str(item.get('sourceCategory', '')),
                ' '.join(str(t) for t in (item.get('tags') or [])),
            ]).lower()
            if not all(tok in haystack for tok in tokens):
                continue
        matched.append(item)

    return {
        'schemaVersion': int(data.get('schemaVersion', 1)) if isinstance(data, dict) else 1,
        'total': len(matched),
        'items': matched[:limit],
    }


def format_human(payload, is_item: bool) -> str:
    if is_item:
        lines = [
            f"[{payload.get('id')}] {payload.get('name')} ({payload.get('categoryLabel', payload.get('category'))})",
            f"  来源: {payload.get('sourceType')} / {payload.get('sourceCategory')}",
            f"  许可: {payload.get('license', '')}",
            f"  摘要: {payload.get('summary', '')}",
        ]
        if payload.get('palette'):
            lines.append(f"  色板: {', '.join(payload['palette'])}")
        if payload.get('mediaPath'):
            lines.append(f"  资源路径: {payload['mediaPath']}")
        if payload.get('previewUrl'):
            lines.append(f"  动态预览: {payload['previewUrl']}")
        if payload.get('posterUrl'):
            lines.append(f"  参考图: {payload['posterUrl']}")
        if payload.get('sourceUrl'):
            lines.append(f"  来源链接: {payload['sourceUrl']}")
        if payload.get('prompt'):
            lines.append('  提示词:')
            for line in str(payload['prompt']).splitlines():
                lines.append(f'    {line}')
        return '\n'.join(lines)

    items = payload.get('items', [])
    total = payload.get('total', len(items))
    lines = [f'命中 {total} 条（当前展示 {len(items)} 条）：']
    for item in items:
        video_flag = ' [视频]' if item.get('hasVideo') else ''
        lines.append(
            f"- {item.get('id')} | {item.get('name')} | {item.get('categoryLabel', item.get('category'))}"
            f" | {item.get('sourceType')}{video_flag}"
        )
        if item.get('summary'):
            lines.append(f"  {item['summary']}")
    return '\n'.join(lines)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description='检索刘量 Studio 全库统一索引（优先在线 API，自动离线回退）。'
    )
    parser.add_argument('--category', default='', help='按分类筛选（支持英文枚举与中文分类名）')
    parser.add_argument('--source', default='', help='按 sourceType 来源过滤')
    parser.add_argument('--q', default='', help='关键词模糊检索')
    parser.add_argument('--has-video', action='store_true', help='仅返回含动态视频预览的条目')
    parser.add_argument('--id', default='', help='按精确 ID 获取单条完整资产包')
    parser.add_argument('--limit', type=int, default=20, help='最多返回条数（默认 20，最大 200）')
    parser.add_argument('--json', action='store_true', dest='as_json', help='输出机器可读 JSON')
    parser.add_argument('--index', default='', help='显式指定离线 library-index.json 路径')
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    base_url = os.environ.get('LIULIANG_LIBRARY_URL', DEFAULT_URL).strip() or DEFAULT_URL

    result = None
    try:
        result = query_online(base_url, args)
    except urllib.error.HTTPError as err:
        if err.code == 404 and args.id:
            print(f'未找到素材 ID: {args.id}', file=sys.stderr)
            return 1
        # Fall back to offline index on server errors or unexpected HTTP status
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        # Local workbench unreachable -> fall back to offline index
        pass

    if result is None:
        index_path = resolve_offline_index_path(args.index or None)
        if index_path is None:
            print('本地工作台不可达，且未找到可用的 library-index.json 离线索引文件。', file=sys.stderr)
            return 2
        result = query_offline(index_path, args)
        if result is None:
            print(f'未找到素材 ID: {args.id}', file=sys.stderr)
            return 1

    if args.as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(format_human(result, is_item=bool(args.id)))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
