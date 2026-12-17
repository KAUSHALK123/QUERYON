"""Application configuration anchored to D: drive directories."""

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _load_dotenv_file(env_path: Path) -> None:
    """Load key=value pairs from local .env without overriding shell variables."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


_load_dotenv_file(PROJECT_ROOT / ".env")

DATA_DIR = Path(os.getenv("DATA_DIR", PROJECT_ROOT / "data"))
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", DATA_DIR / "uploads"))
DB_DIR = Path(os.getenv("DB_DIR", DATA_DIR / "db"))
LOG_DIR = Path(os.getenv("LOG_DIR", DATA_DIR / "logs"))

# Ensure storage directories exist
for _directory in (DATA_DIR, UPLOAD_DIR, DB_DIR, LOG_DIR):
    _directory.mkdir(parents=True, exist_ok=True)

# Documented Phase 1 limits
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB per CSV
MAX_ROWS_PER_FILE = 100_000
MAX_DATASETS_PER_SESSION = 5
MAX_PREVIEW_PAGE_SIZE = 100
MAX_CHART_CATEGORIES = 25
MAX_SCATTER_POINTS = 500
