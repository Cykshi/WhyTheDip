"""Zero-API-key FX rate service with 6-hour SQLite TTL caching.

Fetch chain:
1. Primary: Frankfurter v2 (`https://api.frankfurter.dev/v2/rates?base=USD&quotes=...`)
2. Fallback 1 (if Frankfurter fails or misses any code like AED):
   ExchangeRate-API open endpoint (`https://open.er-api.com/v6/latest/USD`)
3. Fallback 2: Stale SQLite cache if present, else hardcoded safe reference rates.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

import httpx

from cache import get_namespace_cached, set_namespace_cached

logger = logging.getLogger(__name__)

FX_NAMESPACE = "fx"
FX_CACHE_KEY = "usd_latest"
FX_TTL_SECONDS = 21600  # 6 hours

SUPPORTED_QUOTES: tuple[str, ...] = (
    "INR",
    "CNY",
    "KRW",
    "EUR",
    "GBP",
    "JPY",
    "AED",
    "SGD",
    "CAD",
    "AUD",
    "CHF",
)

SUPPORTED_CODES: tuple[str, ...] = ("USD", *SUPPORTED_QUOTES)

# Safe reference fallback if completely offline and no SQLite cache exists
SAFE_FALLBACK_RATES: dict[str, float] = {
    "USD": 1.0,
    "INR": 86.5,
    "CNY": 7.25,
    "KRW": 1440.0,
    "EUR": 0.92,
    "GBP": 0.79,
    "JPY": 152.0,
    "AED": 3.6725,
    "SGD": 1.34,
    "CAD": 1.42,
    "AUD": 1.58,
    "CHF": 0.89,
}

FRANKFURTER_URL = "https://api.frankfurter.dev/v2/rates"
OPEN_ER_API_URL = "https://open.er-api.com/v6/latest/USD"


def _fetch_frankfurter(client: httpx.Client) -> tuple[dict[str, float], str | None]:
    """Fetch USD-based rates from Frankfurter v2."""
    quotes_param = ",".join(SUPPORTED_QUOTES)
    resp = client.get(
        FRANKFURTER_URL,
        params={"base": "USD", "quotes": quotes_param},
    )
    resp.raise_for_status()
    data = resp.json()

    rates: dict[str, float] = {"USD": 1.0}
    updated_at: str | None = None

    if isinstance(data, list):
        for entry in data:
            if not isinstance(entry, dict):
                continue
            quote = str(entry.get("quote", "")).upper()
            rate = entry.get("rate")
            if quote in SUPPORTED_QUOTES and isinstance(rate, (int, float)) and rate > 0:
                rates[quote] = float(rate)
            if not updated_at and entry.get("date"):
                updated_at = str(entry["date"])[:10]
    elif isinstance(data, dict) and isinstance(data.get("rates"), dict):
        if data.get("date"):
            updated_at = str(data["date"])[:10]
        for quote, rate in data["rates"].items():
            q = str(quote).upper()
            if q in SUPPORTED_QUOTES and isinstance(rate, (int, float)) and rate > 0:
                rates[q] = float(rate)

    return rates, updated_at


def _fetch_open_er_api(client: httpx.Client) -> tuple[dict[str, float], str | None]:
    """Fetch USD-based rates from ExchangeRate-API open endpoint."""
    resp = client.get(OPEN_ER_API_URL)
    resp.raise_for_status()
    data = resp.json()

    rates: dict[str, float] = {"USD": 1.0}
    updated_at: str | None = None

    if isinstance(data, dict):
        raw_rates = data.get("rates")
        if isinstance(raw_rates, dict):
            for quote in SUPPORTED_QUOTES:
                val = raw_rates.get(quote)
                if isinstance(val, (int, float)) and val > 0:
                    rates[quote] = float(val)

        ts = data.get("time_last_update_unix")
        if isinstance(ts, (int, float)) and ts > 0:
            updated_at = datetime.fromtimestamp(float(ts), tz=timezone.utc).strftime("%Y-%m-%d")

    return rates, updated_at


def get_fx_rates() -> dict[str, Any]:
    """Return USD-based FX rates using SQLite 6h cache + zero-key fetch chain."""
    cached_hit = get_namespace_cached(
        FX_NAMESPACE,
        FX_CACHE_KEY,
        ttl_seconds=FX_TTL_SECONDS,
        allow_stale=False,
    )
    if cached_hit is not None:
        payload, _fetched_at = cached_hit
        if isinstance(payload, dict) and isinstance(payload.get("rates"), dict):
            return {**payload, "cached": True}

    rates: dict[str, float] = {"USD": 1.0}
    updated_at: str | None = None
    source: str | None = None
    used_open_er = False

    with httpx.Client(timeout=6.0, follow_redirects=True) as client:
        # 1. Primary: Frankfurter v2
        try:
            ff_rates, ff_date = _fetch_frankfurter(client)
            if len(ff_rates) > 1:
                rates.update(ff_rates)
                updated_at = ff_date or updated_at
                source = "frankfurter"
        except Exception as exc:
            logger.warning("fx_rates: frankfurter fetch failed: %s", type(exc).__name__)

        # 2. Fallback / Supplement: ExchangeRate-API if Frankfurter failed or missed codes (e.g., AED)
        missing = [code for code in SUPPORTED_QUOTES if code not in rates]
        if missing:
            try:
                er_rates, er_date = _fetch_open_er_api(client)
                filled_any = False
                for code in missing:
                    if code in er_rates:
                        rates[code] = er_rates[code]
                        filled_any = True
                if filled_any:
                    used_open_er = True
                    updated_at = updated_at or er_date
                    if source is None:
                        source = "open-er-api"
            except Exception as exc:
                logger.warning("fx_rates: open-er-api fallback failed: %s", type(exc).__name__)

    # If we obtained real rates from at least one upstream source
    if source is not None and len(rates) > 1:
        # Fill any still-missing edge currency from safe fallback so keys are always complete
        for code in SUPPORTED_CODES:
            if code not in rates:
                rates[code] = SAFE_FALLBACK_RATES[code]

        # Credit open-er-api whenever its data was used (attribution requirement)
        effective_source = "open-er-api" if used_open_er else source
        payload = {
            "base": "USD",
            "rates": {code: round(float(rates[code]), 6) for code in SUPPORTED_CODES},
            "source": effective_source,
            "updatedAt": updated_at or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "isFallback": False,
        }
        set_namespace_cached(FX_NAMESPACE, FX_CACHE_KEY, payload)
        return {**payload, "cached": False}

    # 3. Fallback 2: Serve stale SQLite cache if available
    stale_hit = get_namespace_cached(
        FX_NAMESPACE,
        FX_CACHE_KEY,
        ttl_seconds=FX_TTL_SECONDS,
        allow_stale=True,
    )
    if stale_hit is not None:
        stale_payload, _ = stale_hit
        if isinstance(stale_payload, dict) and isinstance(stale_payload.get("rates"), dict):
            return {**stale_payload, "cached": True}

    # 4. Last resort: hardcoded safe reference map
    return {
        "base": "USD",
        "rates": dict(SAFE_FALLBACK_RATES),
        "source": "fallback",
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "isFallback": True,
        "cached": False,
    }
