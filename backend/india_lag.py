"""Single source of truth for India (.NS / .BO) 30-day SEBI educational lag rules."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

INDIA_LAG_DAYS = 30
SEBI_LAG_DAYS = INDIA_LAG_DAYS
SEBI_LAG_NOTE = (
    "Indian equity data is delayed by 30 days for educational practice "
    "(SEBI compliance). US stocks and 24/7 Crypto remain live."
)
INDIA_VALUATION_LAG_NOTE = (
    "Live valuation metrics (market cap, P/E, analyst targets) reflect today's price "
    "and are hidden to respect the 30-day Indian equity lag."
)


def is_india_symbol(symbol: str) -> bool:
    """Return True when symbol is an Indian NSE (.NS) or BSE (.BO) ticker."""
    upper = (symbol or "").strip().upper()
    return upper.endswith(".NS") or upper.endswith(".BO")


def get_india_30d_cutoff_dt(now_utc: Optional[datetime] = None) -> datetime:
    """Return UTC-aware datetime representing the 30-day educational lag cutoff."""
    ref_now = now_utc if now_utc is not None else datetime.now(timezone.utc)
    if ref_now.tzinfo is None:
        ref_now = ref_now.replace(tzinfo=timezone.utc)
    return ref_now - timedelta(days=INDIA_LAG_DAYS)


def get_india_30d_cutoff_ts(now_utc: Optional[datetime] = None) -> int:
    """Return integer UTC epoch seconds for the 30-day educational lag cutoff."""
    return int(get_india_30d_cutoff_dt(now_utc=now_utc).timestamp())


def get_india_30d_cutoff_date(now_utc: Optional[datetime] = None) -> str:
    """Return ISO YYYY-MM-DD date string for the 30-day educational lag cutoff."""
    return get_india_30d_cutoff_dt(now_utc=now_utc).strftime("%Y-%m-%d")


def apply_india_30d_lag(
    bars: list[dict[str, Any]],
    symbol: str,
    *,
    now_utc: Optional[datetime] = None,
    force: bool = False,
) -> list[dict[str, Any]]:
    """ONE central SEBI 30-day educational lag cutoff filter for Indian (.NS / .BO / ^NSEI) series."""
    if not force and not is_india_symbol(symbol):
        return list(bars)
    cutoff_ts = get_india_30d_cutoff_ts(now_utc=now_utc)
    return [b for b in bars if int(b["time"]) <= cutoff_ts]
