"""SQLite TTL cache for WhyTheDip supporting multiple namespaces.

Namespaces & default TTLs:
- candles (stocks/CEX): 1m/5m=60s, 15m/30m=180s, 1h/4h=900s, 1d/1w=21600s (6h)
- candles (DEX pools):  1m=120s, 5m/15m/30m=300s (5m), 1h/4h=1800s (30m), 1d/1w=21600s (6h)
- dossier:  86400s (24h)
- catalyst: 21600s (6h)
- search:   600s (10m)
- dex_meta: 3600s (1h)
"""

from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from db_config import CACHE_DB_PATH, open_sqlite

DB_PATH = CACHE_DB_PATH

INTERVAL_TTL_SECONDS: dict[str, int] = {
    "1m": 60,
    "5m": 60,
    "15m": 180,
    "30m": 180,
    "1h": 900,
    "4h": 900,
    "1d": 21600,  # 6 hours
    "1w": 21600,  # 6 hours
}

INDIA_DELAYED_DAILY_TTL_SECONDS = 43200  # 12 hours for 30-day-lagged .NS/.BO daily/weekly bars

DEX_INTERVAL_TTL_SECONDS: dict[str, int] = {
    "1m": 120,
    "5m": 300,    # 5 minutes
    "15m": 300,   # 5 minutes
    "30m": 300,   # 5 minutes
    "1h": 1800,   # 30 minutes
    "4h": 1800,   # 30 minutes
    "1d": 21600,  # 6 hours
    "1w": 21600,  # 6 hours
}

NAMESPACE_TTL_SECONDS: dict[str, int] = {
    "dossier": 86400,      # 24 hours
    "catalyst": 21600,     # 6 hours
    "corp_actions": 86400, # 24 hours
    "fx": 21600,           # 6 hours
    "news": 600,           # 10 minutes
    "search": 600,         # 10 minutes
    "dex_meta": 3600,      # 1 hour
    "home": 300,           # 5 minutes
    "quotes": 180,         # 3 minutes
    "candles": 300,        # fallback if interval not provided
}


def get_ttl_seconds(
    interval: str,
    *,
    is_dex: bool = False,
    is_india: bool = False,
) -> int:
    """Return TTL in seconds for a normalized candle interval."""
    norm = interval.lower()
    if is_dex:
        return DEX_INTERVAL_TTL_SECONDS.get(norm, 300)
    if is_india and norm in ("1d", "1w"):
        return INDIA_DELAYED_DAILY_TTL_SECONDS
    return INTERVAL_TTL_SECONDS.get(norm, 300)


def get_namespace_ttl(namespace: str) -> int:
    """Return default TTL in seconds for a cache namespace."""
    return NAMESPACE_TTL_SECONDS.get(namespace.lower(), 300)


def _connect() -> sqlite3.Connection:
    return open_sqlite(DB_PATH, timeout=10.0)


_TABLES_INITIALIZED = False


def init_cache() -> None:
    """Initialize SQLite cache tables if they do not exist (safe on ephemeral restarts)."""
    global _TABLES_INITIALIZED
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS kv_cache (
                namespace TEXT NOT NULL,
                cache_key TEXT NOT NULL,
                payload TEXT NOT NULL,
                fetched_at REAL NOT NULL,
                PRIMARY KEY (namespace, cache_key)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS market_cache (
                symbol TEXT NOT NULL,
                interval TEXT NOT NULL,
                payload TEXT NOT NULL,
                fetched_at REAL NOT NULL,
                PRIMARY KEY (symbol, interval)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS catalyst_cache (
                cache_key TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                fetched_at REAL NOT NULL
            )
            """
        )
        conn.commit()
    _TABLES_INITIALIZED = True


def _ensure_ready() -> None:
    if not _TABLES_INITIALIZED or not DB_PATH.exists():
        init_cache()


def get_namespace_cached(
    namespace: str,
    cache_key: str,
    *,
    ttl_seconds: Optional[int] = None,
    allow_stale: bool = False,
) -> Optional[tuple[Any, float]]:
    """Fetch JSON payload and fetched_at timestamp from a cache namespace."""
    _ensure_ready()
    ns = namespace.strip().lower()
    ttl = ttl_seconds if ttl_seconds is not None else get_namespace_ttl(ns)

    with _connect() as conn:
        row = conn.execute(
            "SELECT payload, fetched_at FROM kv_cache WHERE namespace = ? AND cache_key = ?",
            (ns, cache_key),
        ).fetchone()

    if not row:
        return None

    payload_str, fetched_at = row
    age = time.time() - float(fetched_at)
    if not allow_stale and age > ttl:
        return None

    try:
        return json.loads(payload_str), float(fetched_at)
    except json.JSONDecodeError:
        return None


def set_namespace_cached(namespace: str, cache_key: str, payload: Any) -> float:
    """Store JSON payload under (namespace, cache_key) and return fetched_at timestamp."""
    _ensure_ready()
    ns = namespace.strip().lower()
    now = time.time()
    payload_str = json.dumps(payload, separators=(",", ":"))

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO kv_cache (namespace, cache_key, payload, fetched_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(namespace, cache_key) DO UPDATE SET
                payload = excluded.payload,
                fetched_at = excluded.fetched_at
            """,
            (ns, cache_key, payload_str, now),
        )
        conn.commit()

    return now


def _normalize_cache_symbol(symbol: str) -> str:
    clean = symbol.strip()
    if clean.upper().startswith("DEX:"):
        parts = clean.split(":", 2)
        if len(parts) == 3:
            return f"DEX:{parts[1].lower()}:{parts[2]}"
    return clean.upper()


def _candle_cache_key(symbol: str, interval: str) -> str:
    return f"{_normalize_cache_symbol(symbol)}::{interval.strip().lower()}"


def get_cached(
    symbol: str,
    interval: str,
    *,
    allow_stale: bool = False,
) -> Optional[tuple[dict[str, Any], float]]:
    """Fetch cached candle payload keyed by (symbol, interval)."""
    norm_interval = interval.strip().lower()
    upper = symbol.strip().upper()
    is_dex = upper.startswith("DEX:")
    is_india = upper.endswith(".NS") or upper.endswith(".BO")
    key = _candle_cache_key(symbol, norm_interval)
    return get_namespace_cached(
        "candles",
        key,
        ttl_seconds=get_ttl_seconds(norm_interval, is_dex=is_dex, is_india=is_india),
        allow_stale=allow_stale,
    )


def get_catalyst_cached(
    cache_key: str,
    *,
    ttl_seconds: int,
    allow_stale: bool = False,
) -> Optional[tuple[Any, float]]:
    """Fetch cached catalyst payload from dedicated catalyst_cache table."""
    _ensure_ready()
    with _connect() as conn:
        row = conn.execute(
            "SELECT payload, fetched_at FROM catalyst_cache WHERE cache_key = ?",
            (cache_key,),
        ).fetchone()
    if not row:
        return None
    payload_str, fetched_at = row
    age = time.time() - float(fetched_at)
    if not allow_stale and age > ttl_seconds:
        return None
    try:
        return json.loads(payload_str), float(fetched_at)
    except json.JSONDecodeError:
        return None


def set_catalyst_cached(cache_key: str, payload: Any) -> float:
    """Persist catalyst payload in dedicated catalyst_cache table."""
    _ensure_ready()
    now = time.time()
    payload_str = json.dumps(payload, separators=(",", ":"))
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO catalyst_cache (cache_key, payload, fetched_at)
            VALUES (?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                payload = excluded.payload,
                fetched_at = excluded.fetched_at
            """,
            (cache_key, payload_str, now),
        )
        conn.commit()
    return now


def set_cached(symbol: str, interval: str, payload: dict[str, Any]) -> float:
    """Store candle payload keyed by (symbol, interval)."""
    norm_interval = interval.strip().lower()
    key = _candle_cache_key(symbol, norm_interval)
    return set_namespace_cached("candles", key, payload)


def get_any_cached_candles(
    symbol: str,
    preferred_intervals: tuple[str, ...] = ("1d", "4h", "1h", "1w", "15m", "5m"),
) -> Optional[tuple[str, dict[str, Any], float]]:
    """Return the best already-cached candle payload for symbol across intervals without network calls."""
    # Prefer fresh cache first
    for iv in preferred_intervals:
        hit = get_cached(symbol, iv, allow_stale=False)
        if hit is not None and isinstance(hit[0], dict) and hit[0].get("candles"):
            return iv, hit[0], hit[1]
    # Fallback to stale cache
    for iv in preferred_intervals:
        hit = get_cached(symbol, iv, allow_stale=True)
        if hit is not None and isinstance(hit[0], dict) and hit[0].get("candles"):
            return iv, hit[0], hit[1]
    return None
