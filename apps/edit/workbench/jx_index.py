"""只读镜寻正式库。公开接口只接受检索词、分页、条目 ID、秒数，不接受文件路径。

D05/D06 正在以 WAL 方式工作，不使用 immutable 快照。paths.json 是同一版镜寻
仍在使用的旧条目白名单。旧视频还须在旧元数据中逐条核对 ID、路径和 stamp。
"""
from __future__ import annotations

from collections import defaultdict
from contextlib import contextmanager
from dataclasses import dataclass, field
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import stat
import threading
import time
import unicodedata

_BASE = Path(os.getenv('LL_JX_PATH',str(Path(__file__).resolve().parents[2]/'jx')))
_JX = _BASE / "镜寻Demo工程"
_MAIN = _JX / "D05/library.sqlite"
_TAGS = _JX / "D06/content.sqlite"
_PATHS = _JX / "paths.json"
_OLD = _JX / "sample.sqlite"
_AUDIO = _JX / "audio.json"
_AUDIO_ROOTS = {"音乐":_BASE/'音乐',"音乐素材":_BASE/'音乐',"口播伴奏":_BASE/'口播伴奏'}
_ROOTS = (_BASE/'视频',_BASE/'音乐',*(Path(p).resolve() for p in os.getenv('LL_MEDIA_ROOTS','').split(os.pathsep) if p))
_VIDEO_EXT = frozenset(("mp4 m4v mov mkv avi mpv mpeg mpg m2v webm wmv mts m2ts 3gp 3g2 3gpp 3gpp2 flv "
                        "f4v mxf vob ogv asf rm rmvb ts m2t m2p mpeg4 mp4v divx dv mod tod vro y4m qt m1v "
                        "264 265 h264 h265 hevc r3d braw insv 360").split())
_AUDIO_EXT = {"mp3", "wav", "m4a"}
_SKIP = frozenset(("library applications appdata containers node_modules __pycache__ $recycle.bin trash "
                   "caches cache gpucache steamlibrary steamlibrary-mac site-packages deriveddata rendercache "
                   "cacheclip vendor render_cache mediacache proxy proxies preview previews local-previews "
                   "tmp temp temporary backups backup logs appsupport dependencies extensions jianyingpro "
                   "sessions cachefiles normalized qa shots dist parts windows recovery programdata "
                   "镜寻demo工程 镜寻 刘量剪辑室 回收站 废纸篓 代理文件 工程 缓存 返修前镜头 返修抽检中间镜头").split()) | {
                   "system volume information", "render files", "proxy media", "optimized media",
                   "media cache files", "documents and settings", "program files", "program files (x86)"}
_PACKAGES = (".app", ".bundle", ".framework", ".plugin", ".kext", ".vst", ".vst3", ".sparsebundle",
             ".photoslibrary", ".photolibrary", ".pkg", ".fcpbundle", ".xcassets", ".trash")
_SKIP_SEGMENTS = ("/webapp/public/", "/src/assets/", "/public/assets/", "/public/media/",
                  "/public/clips/", "/public/loops/", "/backend/assets/samples/", "/web/static/",
                  "/build/static/", "/contents/resources/", "/voicestudio/project/backend/examples/")
_BAD_ID = "该镜寻条目不可用，可能已离线、隐藏或更改，请重新检索"
_LOCK = threading.RLock()
_VECTOR_LOCK = threading.RLock()
_MUSIC_LOCK = threading.RLock()
_CACHE = {}
_ID = re.compile(r"([va])([0-9a-f]{1,15})-([0-9a-f]{24})")
_CLEAN = re.compile(r"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]")


def _norm(s):
    return unicodedata.normalize("NFKC", s).casefold()


def _public_text(s, limit=180):
    s = _CLEAN.sub(" ", s).strip()
    s = re.sub(r"(?i)(?:file://|/(?:Volumes|Users|private|var|tmp|Applications)/)\S+", "〔本机路径〕", s)
    return s[:limit]


def _key(kind, v, p, stamp):
    digest = hashlib.sha256(f"{kind}\0{v}\0{p}\0{stamp}".encode()).hexdigest()[:24]
    return f"{kind}{v:x}-{digest}"


def _number(token, kind):
    m = _ID.fullmatch(token) if isinstance(token, str) and len(token) <= 42 else None
    if not m or m[1] != kind:
        raise ValueError(_BAD_ID)
    return int(m[2], 16)


def _page(limit, offset):
    return min(max(1, int(limit)), 200), max(0, int(offset))


@contextmanager
def _read(path):
    # Use the current WAL. Opening immutable=1 here would silently lose recent edits.
    if not path.is_file() or path.is_symlink():
        raise ValueError("镜寻索引暂不可用，请检查素材盘是否已连接")
    conn = None
    try:
        conn = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=3)
        conn.execute("PRAGMA query_only = ON")
        conn.execute("PRAGMA trusted_schema = OFF")
        conn.execute("BEGIN")
        yield conn
    except sqlite3.Error:
        raise ValueError("无法读取镜寻索引，请检查本机镜寻服务") from None
    finally:
        if conn is not None:
            conn.close()


def _json(path):
    try:
        if not path.is_symlink():
            return json.loads(path.read_bytes())
    except (OSError, ValueError):
        pass
    raise ValueError("镜寻清单不可用，请检查本机镜寻服务")


def _rules(c, audio=False):
    keys = ("folderRules", "musicHidden" if audio else "hiddenOldVideos")
    opts = dict(c.execute("SELECT k,val FROM control WHERE k IN (?,?)", keys))
    try:
        roots = json.loads(opts.get(keys[0], '[]'))
        hidden = json.loads(opts.get(keys[1], '[]'))
        if not isinstance(roots, list) or not isinstance(hidden, list):
            raise ValueError
        return tuple(_norm(s.replace(os.sep,"/")).rstrip("/") + "/" for s in roots), {int(v) for v in hidden}
    except (ValueError, TypeError, AttributeError):
        raise ValueError("镜寻排除规则暂不可用") from None


def _allowed(p, rules, audio=False):
    # Lexical checks precede any stat or realpath call. Never descend into protected packages.
    if not p.is_absolute() or not any(p.is_relative_to(r) for r in _ROOTS):
        return False
    text = _norm(p.as_posix())
    if _CLEAN.search(text) or "\\" in text or text.startswith(rules):
        return False
    if any(s in text for s in _SKIP_SEGMENTS):
        return False
    if any(s.startswith(".") or s in _SKIP or s.endswith(_PACKAGES) for s in text.split("/")):
        return False
    return p.suffix.lower()[1:] in (_AUDIO_EXT if audio else _VIDEO_EXT)


def _valid(p, stamp, dirs=None):
    """Reject aliases, cloud placeholders, unreadable files and stale index generations."""
    try:
        parent = p.parent
        if dirs is None or parent not in dirs:
            if os.path.realpath(parent, strict=True) != str(parent):
                return False
            if dirs is not None:
                dirs.add(parent)
        st = p.lstat()
        return (stat.S_ISREG(st.st_mode) and st.st_size > 0 and not getattr(st, "st_flags", 0) & 0x40000000
                and stamp == f"{st.st_mtime_ns}/{st.st_size}" and os.access(p, os.R_OK))
    except (OSError, ValueError):
        return False


def _stamp(*paths):
    out = []
    for p in paths:
        try:
            s = p.stat()
            out.append((s.st_mtime_ns, s.st_size, s.st_ino))
        except OSError:
            out.append(None)
    return tuple(out)


def _cached(name, paths, build):
    key = _stamp(*paths)
    then, oldkey, obj = _CACHE.get(name, (-1, None, None))
    if oldkey != key or time.monotonic() - then >= 90:
        obj = build()
        _CACHE[name] = time.monotonic(), key, obj
    return obj


@dataclass(slots=True)
class _Video:
    v: int
    path: Path
    stamp: str
    duration: float
    width: int
    height: int
    frames: list = field(default_factory=list)
    notes: list = field(default_factory=list)
    description: str = ""

    @property
    def id(self):
        return _key("v", self.v, self.path, self.stamp)

    @property
    def camera(self):
        return bool(re.match(r"^(?:DJI_|IMG_|VID_|MVI_|GOPR|GH\d|GX\d|PXL_|DSC_|C\d{4}\.)",
                             self.path.name, re.I))

    def link(self, t=0):
        when, fid = min(self.frames, default=(0, 0), key=lambda f: abs(f[0] - t))
        if not when and self.v >= 100000:
            fid = 500000 + self.v
        return f"http://127.0.0.1:17864/#{self.v}-{fid}"

    def public(self, t=0):
        tags = sorted(self.notes, key=lambda r: (abs(r[0] - t), r[1]))
        tags = list(dict.fromkeys(label for r in tags if r[1] == "镜寻画面"
                                 for label in r[2].split("、")))[:5]
        return dict(id=self.id, name=_public_text(self.path.name), group=_public_text(self.path.parent.name),
                    duration=self.duration, width=self.width, height=self.height, tags=tags,
                    t=float(t), link=self.link(t))


def _legacy(v=None):
    if not (_PATHS.is_file() and _OLD.is_file()):
        return
    approved = _json(_PATHS)
    with _read(_OLD) as c:
        sql = "SELECT id,path,stamp,dur,w,h FROM videos WHERE state='ready' AND available=1"
        for k, path, stamp, dur, w, h in c.execute(sql if v is None else sql + " AND id=?", () if v is None else (v,)):
            row = approved.get(str(k))
            if row and len(row) >= 3 and row[0] == path and row[2] == stamp and 0 < k < 100000:
                yield k, path, stamp, dur, w, h, stamp.split("/")[-1]


def _videos(c, v=None):
    rules, hidden = _rules(c)
    projects = {int(k[9:]) for k, in c.execute("SELECT k FROM control WHERE k GLOB 'resource:[0-9]*' AND val='project'")
                if k[9:].isdigit()}
    dirs = set()
    sql = "SELECT v,path,stamp,dur,w,h,size FROM media WHERE state='ready' AND v>=100000"
    batches = []
    if v is None or v >= 100000:
        batches.append(c.execute(sql if v is None else sql + " AND v=?", () if v is None else (v,)))
    if v is None or v < 100000:
        batches.append(_legacy(v))
    for batch in batches:
        for k, path, stamp, dur, w, h, size in batch:
            if (k in hidden or k in projects or not path or not stamp or not dur or not 0 < dur < math.inf
                    or not w or not h or stamp.split("/")[-1] != str(size)):
                continue
            p = Path(path)
            if str(p) == path and _allowed(p, rules) and _valid(p, stamp, dirs):
                yield _Video(k, p, stamp, float(dur), int(w), int(h))


def resolve(id: str) -> Path:
    """Always re-check live membership, folder exclusions and current disk stamp."""
    v = _number(id, "v")
    with _read(_MAIN) as c:
        row = next(_videos(c, v), None)
    if row is None or row.id != id:
        raise ValueError(_BAD_ID)
    return row.path


def _frame_rows(c, old=False, data=False, selected=()):
    key = "vid" if old else "v"
    field = "vec" if data else "length(vec)=2048"
    sql = f"SELECT {key},id,t,{field} FROM frames NOT INDEXED"
    if data:
        # Avoid reading the BLOB overflow pages for the excluded entries. The membership
        # filter must run before the projection. Iterating in rowid order favors local I/O.
        c.execute("PRAGMA mmap_size=1073741824")
        if not selected:
            return
        cap = min(30000, c.getlimit(sqlite3.SQLITE_LIMIT_VARIABLE_NUMBER))
        for i in range(0, len(selected), cap):
            part = selected[i:i + cap]
            args = ",".join("?" for _ in part)
            yield from c.execute(f"{sql} WHERE {key} IN ({args})", part)
    else:
        yield from c.execute(sql)


def _load_catalog():
    frames = {}
    vectors = {}
    with _read(_MAIN) as db:
        rows = {r.v: r for r in _videos(db)}
        def collect(c, old):
            for v, fid, t, vec in _frame_rows(c, old):
                x = rows.get(v)
                if x is None or t is None or not 0 <= t < x.duration:
                    continue
                frames[fid] = (v, t)
                x.frames.append((t, fid))
                if vec:
                    vectors[fid] = (v, t)

        collect(db, False)
        if any(k < 100000 for k in rows):
            with _read(_OLD) as old:
                collect(old, True)
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if "descriptions" in tables:
            for v, body in db.execute("SELECT v,body FROM descriptions"):
                if v in rows and body:
                    rows[v].description = _norm(body[:4000])
        # operations.py may create this optional table when a user imports subtitles,
        # OCR or speech. Its records have starts, never inferred ends.
        if "evidence" in tables:
            for v, t, kind, body in db.execute("SELECT v,t,kind,body FROM evidence"):
                if (v in rows and type(t) in (int, float) and 0 <= t < rows[v].duration
                        and kind in ("字幕", "对白", "画面文字", "分镜", "环境声", "声音") and body):
                    rows[v].notes.append((t, kind, _public_text(body, 600)))

    labels = defaultdict(dict)
    if _TAGS.is_file():
        with _read(_TAGS) as db:
            edits = {(v, k, text): val for v, k, text, val in db.execute("SELECT v,k,name,val FROM edits")}
            for fid, v, t, k, name, score in db.execute("SELECT fid,v,t,k,name,score FROM tags"):
                if (fid not in frames or frames[fid] != (v, t) or not name
                        or k not in ("地点", "画面", "事件", "人物")):
                    continue
                # A face cluster ID does not establish anybody's identity.
                vote = edits.get((v, k, name))
                if vote == "no":
                    continue
                label = "人物" if k == "人物" else _public_text(name, 48)
                labels[v, t][label] = (vote == "yes", float(score or 0))
    for (v, t), hits in labels.items():
        text = "、".join(sorted(hits, key=hits.get, reverse=True))
        rows[v].notes.append((t, "镜寻画面", text))
    for x in rows.values():
        x.notes.sort()
        x.frames.sort()
    stats = dict(source="镜寻正式库 · 17864", total=len(rows), frames=len(frames), vectors=len(vectors),
                 cameras=sum(x.camera for x in rows.values()), tagged=len({k for k, t in labels}),
                 labels=sum(map(len, labels.values())), points=len(labels),
                 timedText=sum(kind != "镜寻画面" for r in rows.values() for t, kind, text in r.notes),
                 hours=round(sum(x.duration for x in rows.values()) / 3600, 2))
    return {"rows": rows, "vectors": vectors, "stats": stats, "matrix": None}


def _catalog():
    with _LOCK:
        return _cached("catalog", (_MAIN, Path(str(_MAIN) + "-wal"), _TAGS, Path(str(_TAGS) + "-wal"),
                                   _PATHS, _OLD), _load_catalog)


def summary() -> dict:
    return _catalog()["stats"].copy()


def _query(query):
    if not isinstance(query, str):
        raise ValueError("请输入关键词")
    return _norm(_CLEAN.sub(" ", query[:256])).strip()


def _page_videos(ranked, limit, offset, mode):
    items = []
    for x, t, extra in ranked[offset:offset + limit]:
        if _valid(x.path, x.stamp):
            items.append({**x.public(t), **extra})
    return dict(items=items, total=len(ranked), offset=offset, limit=limit, mode=mode)


def search(query="", limit=60, offset=0) -> dict:
    """Keyword search over file / project names, timed tags and existing descriptions."""
    q = _query(query)
    limit, offset = _page(limit, offset)
    tokens = q.split()[:12]
    ranked = []
    for x in _catalog()["rows"].values():
        t, strength, source = 0, 0, "目录"
        if tokens:
            name = _norm(x.path.name)
            folder = _norm(" ".join(x.path.parts[3:-1]))
            text = f"{name} {folder} {x.description}"
            need = [w for w in tokens if w not in text]
            if need:
                hit = next(((a, k) for a, k, s in x.notes if all(w in _norm(s) for w in need)), None)
                if hit is None:
                    continue
                t, source = hit
                strength = 1
            elif all(w in name for w in tokens):
                strength, source = 5 if q == name else 4, "文件名"
            elif all(w in f"{name} {folder}" for w in tokens):
                strength = 3
            else:
                strength, source = 2, "说明"
        # Prefer clips from cameras, but do not claim a filename proves provenance.
        ranked.append(((strength, x.camera, 4 <= x.duration <= 300, x.v), x, t, dict(match=source)))
    ranked.sort(key=lambda r: r[0], reverse=True)
    return _page_videos([r[1:] for r in ranked], limit, offset, "keyword")


def evidence(id: str, start, duration) -> list:
    """Source seconds, half-open window. t==end means a sampled point, not a continuous event."""
    resolve(id)
    a, length = float(start), float(duration)
    if not (0 <= a < math.inf and 0 < length < math.inf):
        raise ValueError("请输入有效的起点和时长")
    x = _catalog()["rows"].get(_number(id, "v"))
    if x is None or x.id != id:
        raise ValueError(_BAD_ID)
    return [dict(start=float(t), end=float(t), text=text, kind=kind, point=True)
            for t, kind, text in x.notes if a <= t < a + length]


def link(id: str, start=0) -> str:
    """Open nearest sampled point in 镜寻, with no source path in the URL."""
    resolve(id)
    row = _catalog()["rows"].get(_number(id, "v"))
    if row is None or row.id != id:
        raise ValueError(_BAD_ID)
    return row.link(float(start))


def _matrix(catalog):
    import numpy as np

    with _VECTOR_LOCK:
        if catalog["matrix"] is not None:
            return catalog["matrix"]
        wanted = catalog["vectors"]
        versions = {v: row.stamp for v, row in catalog["rows"].items()}
        # Background status updates can touch the WAL without adding a single video.
        # Reuse only with an identical frame map and identical source generations.
        prev = _CACHE.get("vectors")
        if prev and prev[0] == wanted and prev[1] == versions:
            catalog["matrix"] = prev[2]
            return prev[2]
        matrix = np.empty((len(wanted), 512), dtype=np.float32)
        meta = []
        for old, db in [(False, _MAIN), (True, _OLD)]:
            selected = [v for v in versions if (v < 100000) == old]
            if not selected:
                continue
            with _read(db) as c:
                for v, fid, t, vec in _frame_rows(c, old, data=True, selected=selected):
                    if not vec or len(vec) != 2048 or wanted.get(fid) != (v, t):
                        continue
                    matrix[len(meta)] = np.frombuffer(vec, "<f4")
                    meta.append((v, t))
        matrix = matrix[:len(meta)]
        lengths = np.linalg.norm(matrix, axis=1)
        bad = ~np.isfinite(lengths) | (lengths < 1e-7)
        lengths[bad] = 1
        matrix[bad] = 0
        matrix /= lengths[:, None]
        catalog["matrix"] = matrix, meta
        _CACHE["vectors"] = wanted, versions, catalog["matrix"]
        return matrix, meta


def semantic(query, limit=30, offset=0) -> dict:
    """Best sampled frame per video using local Chinese CLIP. Scores are relative, not probability."""
    import jx_vision
    import numpy as np

    q = _query(query)
    limit, offset = _page(limit, offset)
    vector = jx_vision.encode_query(q)
    catalog = _catalog()
    matrix, meta = _matrix(catalog)
    sim = matrix @ vector
    seen = set()
    ranked = []
    for i in np.argsort(-sim, kind="stable"):
        v, t = meta[i]
        if sim[i] < .32:
            break
        if v in seen:
            continue
        seen.add(v)
        ranked.append((catalog["rows"][v], t, dict(score=round(jx_vision.query_strength(sim[i]), 5),
                       cosine=round(float(sim[i]), 6), match="画面相似度")))
    return _page_videos(ranked, limit, offset, "semantic")


# Music and effects are separate from video. Audio names are clues only; no acoustic
# classification or usage clearance is implied. Ignore MIDI and never auto-transcode.
_ALIASES = (
    ("水声", "水花", "水流", "流水", "落水", "破水", "splash", "water", "slosh"),
    ("瀑布", "waterfall"), ("海浪", "海潮", "浪花", "ocean", "waves", "surf"),
    ("汽车", "跑车", "车行使", "车发动", "car ", "vehicle"), ("发动机", "引擎", "engine", "motor"),
    ("刹车", "急刹", "brake", "skid"), ("掌声", "鼓掌", "applause", "clap"),
    ("鼓点", "鼓声", "鼓和", "鼓乐", "drum"), ("鸟叫", "鸟鸣", "bird", "chirp"),
    ("转场", "呼啸", "掠过", "飞过", "whoosh", "woosh", "swish", "swoosh"),
    ("重音", "撞击", "冲击", "impact", "boom", "hit "), ("笑声", "大笑", "laugh"),
    ("风声", "刮风", "wind"), ("雨声", "下雨", "rain"), ("雷声", "打雷", "雷雨", "thunder"),
    ("提示音", "叮", "提示声", "ding", "chime"), ("上升", "渐强", "rise", "riser"),
    ("背景音乐", "配乐", "音乐", "bgm"), ("环境声", "环境音", "氛围音", "ambience", "atmosphere"),
    ("口播", "口播伴奏", "旁白伴奏"),
)
_SYNONYMS = {keyword: group for group in _ALIASES for keyword in group}


@dataclass(slots=True)
class _Song:
    code: int
    path: Path
    group: str
    stamp: str
    duration: float
    kind: str
    terms: str

    @property
    def id(self):
        return _key("a", self.code, self.path, self.stamp)

    def public(self):
        return dict(id=self.id, name=_public_text(self.path.name), group=_public_text(self.group),
                    duration=self.duration, kind=self.kind)


def _songs(code=None):
    with _read(_MAIN) as c:
        rules, hidden = _rules(c, True)
    dirs = set()
    for record in _json(_AUDIO):
        if not isinstance(record, list) or len(record) != 6:
            continue
        k, root, rel, size, mtime, dur = record
        if (type(k) != int or k in hidden or (code is not None and k != code)
                or not isinstance(root, str) or root not in _AUDIO_ROOTS or not isinstance(rel, str)
                or type(dur) not in (float, int) or not 0 < dur < math.inf):
            continue
        folder = _AUDIO_ROOTS[root]
        p = folder / rel
        stamp = f"{mtime}/{size}"
        if (Path(rel).is_absolute() or not p.is_relative_to(folder) or not _allowed(p, rules, True)
                or not _valid(p, stamp, dirs)):
            continue
        group = p.parent.name
        first = rel.split("/")[0]
        if root == "口播伴奏":
            kind = "口播伴奏"
        elif first.startswith(("氛围", "环境")):
            kind = "环境声"
        elif "音效" in first or first in ("重音", "转场"):
            kind = "音效"
        else:
            kind = "音乐"
        yield _Song(k, p, group, stamp, float(dur), kind, _norm(f"{kind} {rel}"))


def resolve_music(id: str) -> Path:
    code = _number(id, "a")
    row = next(_songs(code), None)
    if row is None or row.id != id:
        raise ValueError(_BAD_ID)
    return row.path


def music(query="", limit=30, offset=0) -> dict:
    """Search 镜寻音频清单 by localized name/folder. Results require separate editorial clearance."""
    tokens = _query(query).split()[:12]
    limit, offset = _page(limit, offset)
    with _MUSIC_LOCK:
        tracks = _cached("audio", (_AUDIO, _MAIN, Path(str(_MAIN) + "-wal")), lambda: list(_songs()))
    ranked = []
    for x in tracks:
        name = _norm(x.path.name)
        score = 0
        for word in tokens:
            synonyms = _SYNONYMS.get(word, ())
            if word == x.kind:
                score += 6
            elif word in name:
                score += 5
            elif word in x.terms:
                score += 4
            elif any(w in name for w in synonyms):
                score += 3
            elif any(w in x.terms for w in synonyms):
                score += 2
            else:
                break
        else:
            # Prefer effects over music titles when an effect name happens to occur in both.
            preferred = x.kind in ("音效", "环境声") if tokens else x.kind in ("音乐", "口播伴奏")
            ranked.append(((score, preferred, x.kind == "口播伴奏", x.path.suffix.lower() == ".wav"), x))
    ranked.sort(key=lambda r: r[0], reverse=True)
    items = [x.public() for _, x in ranked[offset:offset + limit] if _valid(x.path, x.stamp)]
    return dict(items=items, total=len(ranked), limit=limit, offset=offset)
