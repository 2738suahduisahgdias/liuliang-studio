"""Local assets and job records are outside the distributable skill."""
from pathlib import Path
import os


def discover_studio_root():
    for env_key in ("LIULIANG_STUDIO_ROOT", "YINGXU_ROOT"):
        val = os.getenv(env_key)
        if val:
            p = Path(val).expanduser().resolve()
            if (p / "apps/yx/fx/index.json").is_file() or (p / "index.json").is_file():
                return p
    for anchor in (Path.cwd().resolve(), Path(__file__).resolve().parent):
        for cand in (anchor, *anchor.parents[:6]):
            if (cand / "apps/yx/fx/index.json").is_file():
                return cand
    return None


def _default_jx_url():
    if os.getenv("LIULIANG_JX_URL"):
        return os.getenv("LIULIANG_JX_URL").rstrip("/")
    if os.getenv("JX_PORT"):
        return f"http://127.0.0.1:{os.getenv('JX_PORT').strip()}"
    return None


HOME = Path.home() / ".local/share/liuliang-film"
STUDIO_ROOT = discover_studio_root()
FX_ROOT = (
    (STUDIO_ROOT / "apps/yx/fx")
    if (STUDIO_ROOT and (STUDIO_ROOT / "apps/yx/fx/index.json").is_file())
    else (STUDIO_ROOT if (STUDIO_ROOT and (STUDIO_ROOT / "index.json").is_file()) else None)
)
_DEFAULT_RES = HOME / "resources"
BASE = Path(os.getenv("LL_FILM_RESOURCES", _DEFAULT_RES if _DEFAULT_RES.exists() else (FX_ROOT or _DEFAULT_RES))).expanduser().resolve()
JOBS = Path(os.getenv("LL_FILM_JOBS", HOME / "projects")).expanduser().resolve()
EFFECTS = Path(os.getenv("LL_FILM_EFFECTS", BASE / "effects.json")).expanduser().resolve()
_DEFAULT_LIB = BASE / "library"
LIBRARY = Path(os.getenv("LIULIANG_LIBRARY_ROOT", _DEFAULT_LIB if _DEFAULT_LIB.exists() else (FX_ROOT or _DEFAULT_LIB))).expanduser().resolve()
_DEFAULT_SFX = BASE / "刘量导演与动效素材库/local-previews"
SFX = Path(os.getenv("LIULIANG_SFX_ROOT", _DEFAULT_SFX if _DEFAULT_SFX.exists() else ((FX_ROOT / "audio") if FX_ROOT else _DEFAULT_SFX))).expanduser().resolve()
JX_URL = _default_jx_url()
JX_CANDIDATES = (
    (JX_URL,)
    if JX_URL
    else ("http://127.0.0.1:17864", "http://127.0.0.1:17863")
)
