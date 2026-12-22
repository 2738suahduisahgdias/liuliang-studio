"""Local assets and job records are outside the distributable skill."""
from pathlib import Path
import os

HOME = Path.home() / ".local/share/liuliang-film"
BASE = Path(os.getenv("LL_FILM_RESOURCES", HOME / "resources")).expanduser().resolve()
JOBS = Path(os.getenv("LL_FILM_JOBS", HOME / "projects")).expanduser().resolve()
EFFECTS = Path(os.getenv("LL_FILM_EFFECTS", BASE / "effects.json")).expanduser().resolve()
LIBRARY = Path(os.getenv("LIULIANG_LIBRARY_ROOT", BASE / "library")).expanduser().resolve()
SFX = Path(os.getenv("LIULIANG_SFX_ROOT", BASE / "刘量导演与动效素材库/local-previews")).expanduser().resolve()
