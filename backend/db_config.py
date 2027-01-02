"""Safe Data Directory & SQLite WAL configuration for WhyTheDip.

- Resolves DATA_DIR outside OneDrive on Windows (%LOCALAPPDATA%\\WhyTheDip) by default,
  or honors an explicit DATA_DIR environment variable.
- Separates disposable cache.db from user accounts/sessions in profiles.db.
- Applies WAL mode, busy_timeout=5000ms, synchronous=NORMAL, and foreign_keys=ON.
- Exposes DATABASE_URL hook so managed Postgres can be swapped in cleanly at deploy time.
"""

from __future__ import annotations

import logging
import os
import platform
import shutil
import sqlite3
import threading
from pathlib import Path
from typing import Any, Mapping

logger = logging.getLogger(__name__)

REPO_BACKEND_DIR = Path(__file__).resolve().parent
LEGACY_PROFILES_DB_PATH = REPO_BACKEND_DIR / "profiles.db"

_STARTUP_LOGGED = False
_STARTUP_LOG_LOCK = threading.Lock()
_MIGRATED_ONCE = False
_MIGRATE_LOCK = threading.Lock()


def resolve_data_dir(
    env: Mapping[str, str] | None = None,
    *,
    is_windows: bool | None = None,
    create: bool = True,
) -> Path:
    """Resolve the writable data directory safely outside OneDrive sync on Windows."""
    env_map = os.environ if env is None else env
    override = (env_map.get("DATA_DIR") or "").strip()
    if override:
        target = Path(override).expanduser()
    else:
        win = (
            (os.name == "nt" or platform.system().lower() == "windows")
            if is_windows is None
            else is_windows
        )
        if win:
            local_app = (env_map.get("LOCALAPPDATA") or "").strip()
            if local_app:
                target = Path(local_app) / "WhyTheDip"
            else:
                target = REPO_BACKEND_DIR / "data"
        else:
            xdg = (env_map.get("XDG_DATA_HOME") or "").strip()
            if xdg:
                target = Path(xdg) / "whythedip"
            else:
                try:
                    target = Path.home() / ".local" / "share" / "whythedip"
                except (OSError, RuntimeError):
                    target = REPO_BACKEND_DIR / "data"

    if create:
        try:
            target.mkdir(parents=True, exist_ok=True)
        except OSError:
            target = REPO_BACKEND_DIR / "data"
            target.mkdir(parents=True, exist_ok=True)
    return target


DATA_DIR: Path = resolve_data_dir()
CACHE_DB_PATH: Path = DATA_DIR / "cache.db"
PROFILES_DB_PATH: Path = DATA_DIR / "profiles.db"


def get_database_url() -> str:
    """Optional external DATABASE_URL hook (SQLite is active when unset)."""
    return os.getenv("DATABASE_URL", "").strip()


def get_db_mode() -> str:
    """Return active database engine mode ('postgres' if configured, else 'sqlite')."""
    url = get_database_url().lower()
    if url.startswith("postgres://") or url.startswith("postgresql://"):
        return "postgres"
    return "sqlite"


class _AutoClosingConnection(sqlite3.Connection):
    """SQLite connection that commits/rolls back AND closes cleanly on `with` exit."""

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> bool:
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()
        return False


def open_sqlite(
    db_path: Path,
    *,
    row_factory: Any = None,
    timeout: float = 15.0,
) -> sqlite3.Connection:
    """Open a SQLite connection configured with WAL mode and safe reliability PRAGMAs."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=timeout, factory=_AutoClosingConnection)
    if row_factory is not None:
        conn.row_factory = row_factory
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def migrate_legacy_profiles_db_once() -> bool:
    """Copy repo-local profiles.db into DATA_DIR once if destination does not exist yet.

    Leaves the legacy repo file untouched so existing local accounts migrate seamlessly.
    """
    global _MIGRATED_ONCE
    if _MIGRATED_ONCE:
        return False

    with _MIGRATE_LOCK:
        if _MIGRATED_ONCE:
            return False
        _MIGRATED_ONCE = True

        try:
            src = LEGACY_PROFILES_DB_PATH.resolve()
            dst = PROFILES_DB_PATH.resolve()
        except OSError:
            return False

        if src == dst or not src.exists() or dst.exists():
            return False

        dst.parent.mkdir(parents=True, exist_ok=True)
        try:
            # Prefer SQLite online backup API so WAL-mode legacy DBs copy cleanly
            src_conn = sqlite3.connect(src, timeout=10.0)
            dst_conn = sqlite3.connect(dst, timeout=10.0)
            try:
                src_conn.backup(dst_conn)
            finally:
                dst_conn.close()
                src_conn.close()
            return True
        except (OSError, sqlite3.Error) as exc:
            logger.warning("db_config: SQLite backup copy failed, falling back to shutil.copy2: %s", type(exc).__name__)
            try:
                shutil.copy2(src, dst)
                return True
            except OSError as copy_exc:
                logger.warning("db_config: legacy profiles.db migration failed: %s", type(copy_exc).__name__)
                return False


def log_data_dir_once() -> None:
    """Print the active DATA_DIR path once on startup so local storage location is clear."""
    global _STARTUP_LOGGED
    if _STARTUP_LOGGED:
        return
    with _STARTUP_LOG_LOCK:
        if _STARTUP_LOGGED:
            return
        _STARTUP_LOGGED = True
        print(
            f"[WhyTheDip] DATA_DIR={DATA_DIR} "
            f"(db_mode={get_db_mode()}, cache={CACHE_DB_PATH.name}, profiles={PROFILES_DB_PATH.name})",
            flush=True,
        )


def _check_sqlite_wal(db_path: Path) -> dict[str, Any]:
    exists = db_path.exists()
    wal_enabled = False
    if exists:
        try:
            with open_sqlite(db_path, timeout=5.0) as conn:
                mode = str(conn.execute("PRAGMA journal_mode;").fetchone()[0]).lower()
                wal_enabled = mode == "wal"
        except (OSError, sqlite3.Error) as exc:
            logger.warning("db_config: WAL health check failed for %s: %s", db_path.name, type(exc).__name__)
            wal_enabled = False
    return {
        "file": db_path.name,
        "exists": exists,
        "wal": wal_enabled,
    }


def get_storage_health() -> dict[str, Any]:
    """Return safe storage metadata for /api/health/deps (no secrets or raw credentials)."""
    outside_onedrive = "onedrive" not in str(DATA_DIR).lower()
    return {
        "dbMode": get_db_mode(),
        "dataDirName": DATA_DIR.name,
        "dataDirOutsideOneDrive": outside_onedrive,
        "databaseUrlConfigured": bool(get_database_url()),
        "cacheDb": _check_sqlite_wal(CACHE_DB_PATH),
        "profilesDb": _check_sqlite_wal(PROFILES_DB_PATH),
    }
