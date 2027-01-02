"""FastAPI server for WhyTheDip — Milestone 2 (Candle Lab + Catalyst & Dossier Intelligence)."""

from __future__ import annotations

import os
from collections.abc import Mapping
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import logging
import re
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Load optional backend/.env keys (FINNHUB_API_KEY, GEMINI_API_KEY) if present
load_dotenv(Path(__file__).resolve().parent / ".env")

from cache import (  # noqa: E402
    get_cached,
    get_namespace_cached,
    get_ttl_seconds,
    init_cache,
    set_cached,
    set_namespace_cached,
)
from candle_math import compute_what_if, enrich_candles  # noqa: E402
from catalyst import get_historical_catalyst  # noqa: E402
from db_config import get_storage_health, log_data_dir_once  # noqa: E402
from dossier import get_company_dossier  # noqa: E402
from fx_rates import get_fx_rates  # noqa: E402
from home_feed import get_batch_quotes, get_home_feed  # noqa: E402
from learn_challenge import generate_learn_challenge  # noqa: E402
from market_provider import (  # noqa: E402
    CIRCUIT_BREAKERS,
    fetch_benchmark_points_reliable,
    fetch_candles_reliable,
)
from news_feed import get_news_feed  # noqa: E402
from profiles import (  # noqa: E402
    SESSION_DAYS,
    ProfileError,
    change_password,
    delete_user_account,
    get_profile_by_token,
    init_profiles_db,
    login_user,
    logout_session,
    register_user,
    sync_profile_data,
)
from market_data import (  # noqa: E402
    SEBI_LAG_DAYS,
    VALID_INTERVALS,
    VALID_RANGES,
    DexRateLimitError,
    get_ttl_seconds_for_range,
    is_dex_symbol,
    is_indian_equity,
    normalize_interval,
    normalize_range,
    normalize_symbol,
    search_tickers,
)

logger = logging.getLogger(__name__)


def _configure_logging() -> None:
    """Configure stdlib logging once without duplicating Uvicorn handlers."""
    level_name = (os.getenv("LOG_LEVEL") or "INFO").strip().upper()
    level = getattr(logging, level_name, logging.INFO)
    root_logger = logging.getLogger()
    if not root_logger.handlers:
        logging.basicConfig(
            level=level,
            format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
        )
    else:
        root_logger.setLevel(level)
    if level > logging.DEBUG:
        logging.getLogger("httpx").setLevel(logging.WARNING)
        logging.getLogger("httpcore").setLevel(logging.WARNING)
        logging.getLogger("yfinance").setLevel(logging.WARNING)


_configure_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_cache()
    init_profiles_db()
    log_data_dir_once()
    yield


app = FastAPI(
    title="WhyTheDip API",
    version="3.0.0",
    description="Zero-money candlestick terminal with universal search, catalyst attribution, dossier, benchmark overlay & replay.",
    lifespan=lifespan,
)

DEFAULT_LOCAL_CORS_ORIGINS: tuple[str, ...] = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)


def build_cors_config(env: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Build strict CORS middleware kwargs from CORS_ORIGINS (or legacy ALLOWED_ORIGINS)."""
    env_map = os.environ if env is None else env
    raw = (env_map.get("CORS_ORIGINS") or env_map.get("ALLOWED_ORIGINS") or "").strip()
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()] if raw else []
    explicit_origins = [o for o in origins if o != "*"]
    has_wildcard = "*" in origins
    allow_wildcard = (env_map.get("ALLOW_WILDCARD_CORS") or "").strip() == "1"
    custom_regex = (env_map.get("CORS_ORIGIN_REGEX") or "").strip()

    if explicit_origins and not has_wildcard:
        cfg: dict[str, Any] = {
            "allow_origins": explicit_origins,
            "allow_credentials": True,
            "allow_methods": ["*"],
            "allow_headers": ["Content-Type", "Authorization", "X-Requested-With"],
            "expose_headers": ["Retry-After"],
        }
        if custom_regex:
            cfg["allow_origin_regex"] = custom_regex
        return cfg

    if allow_wildcard and (has_wildcard or not explicit_origins):
        return {
            "allow_origins": ["*"],
            "allow_credentials": False,
            "allow_methods": ["*"],
            "allow_headers": ["Content-Type", "Authorization", "X-Requested-With"],
            "expose_headers": ["Retry-After"],
        }

    # Strict local-dev default: explicit localhost origins, never wildcard or broad *.vercel.app regex
    cfg = {
        "allow_origins": list(DEFAULT_LOCAL_CORS_ORIGINS),
        "allow_credentials": True,
        "allow_methods": ["*"],
        "allow_headers": ["Content-Type", "Authorization", "X-Requested-With"],
        "expose_headers": ["Retry-After"],
    }
    if custom_regex:
        cfg["allow_origin_regex"] = custom_regex
    return cfg


app.add_middleware(CORSMiddleware, **build_cors_config())


class WhatIfRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=128)
    interval: str = Field(default="1d")
    range: str | None = Field(default=None)
    entryTime: int = Field(..., gt=0)
    amount: float = Field(..., gt=0, le=100_000_000)


class QuotesRequest(BaseModel):
    symbols: list[str] = Field(default_factory=list, max_length=15)


class ProfileRegisterRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)
    initialData: dict[str, Any] | None = Field(default=None)


class ProfileLoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)


class ProfileSyncRequest(BaseModel):
    highlights: list[Any] | None = Field(default=None)
    wallet: dict[str, Any] | None = Field(default=None)
    testScores: dict[str, Any] | None = Field(default=None)
    preferences: dict[str, Any] | None = Field(default=None)


class ProfilePasswordRequest(BaseModel):
    currentPassword: str = Field(..., min_length=1, max_length=128)
    newPassword: str = Field(..., min_length=1, max_length=128)


class ProfileDeleteRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)


STALE_CACHE_REASON = (
    "Live feed is temporarily slow or unavailable — showing last saved data."
)


def _utc_iso_from_ts(ts: float | None = None) -> str:
    dt = (
        datetime.fromtimestamp(ts, tz=timezone.utc)
        if ts is not None
        else datetime.now(timezone.utc)
    )
    return dt.replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _get_client_ip(request: Request) -> str:
    if os.getenv("TRUST_PROXY_HEADERS", "").strip() == "1":
        xff = request.headers.get("x-forwarded-for", "").strip()
        if xff:
            first = xff.split(",", 1)[0].strip()
            if first:
                return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _raise_profile_http(exc: ProfileError) -> None:
    headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else None
    raise HTTPException(
        status_code=exc.status_code,
        detail=exc.message,
        headers=headers,
    ) from exc


SESSION_COOKIE_NAME = "whythedip_session"
SESSION_COOKIE_PATH = "/api"
CSRF_HEADER_NAME = "X-Requested-With"
CSRF_HEADER_VALUE = "WhyTheDip"


def _should_use_secure_cookie(
    request: Request,
    env: Mapping[str, str] | None = None,
) -> bool:
    env_map = os.environ if env is None else env
    explicit = (env_map.get("COOKIE_SECURE") or "").strip().lower()
    if explicit in ("1", "true", "yes"):
        return True
    if explicit in ("0", "false", "no"):
        return False

    if (env_map.get("TRUST_PROXY_HEADERS") or "").strip() == "1":
        xf_proto = (request.headers.get("x-forwarded-proto") or "").split(",", 1)[0].strip().lower()
        if xf_proto == "https":
            return True
    if request.url.scheme.lower() == "https":
        return True
    if (env_map.get("RENDER") or "").strip().lower() == "true":
        return True
    return False


def _set_session_cookie(response: Response, raw_token: str, request: Request) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=SESSION_DAYS * 86400,
        path=SESSION_COOKIE_PATH,
        httponly=True,
        samesite="lax",
        secure=_should_use_secure_cookie(request),
    )


def _clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path=SESSION_COOKIE_PATH,
        httponly=True,
        samesite="lax",
        secure=_should_use_secure_cookie(request),
    )


def _extract_session_token(
    request: Request,
    authorization: str | None,
    *,
    required: bool = True,
) -> tuple[str, str]:
    """Read HttpOnly session cookie first, falling back to Authorization: Bearer for non-browser clients."""
    cookie_token = (request.cookies.get(SESSION_COOKIE_NAME) or "").strip()
    if cookie_token:
        return cookie_token, "cookie"

    if authorization:
        parts = authorization.strip().split(" ", 1)
        if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
            return parts[1].strip(), "bearer"

    if required:
        raise HTTPException(status_code=401, detail="Not logged in.")
    return "", "none"


def _origin_from_referer(referer: str) -> str:
    try:
        parsed = urlparse(referer.strip())
        if parsed.scheme in ("http", "https") and parsed.netloc:
            return f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
    except ValueError:
        return ""
    return ""


def _require_csrf_protection(
    request: Request,
    auth_source: str,
    *,
    require_custom_header: bool,
) -> None:
    """Enforce Origin/Referer allowlisting and X-Requested-With on cookie-authenticated mutations."""
    origin_hdr = (request.headers.get("origin") or "").strip().rstrip("/")
    if not origin_hdr:
        referer_hdr = (request.headers.get("referer") or "").strip()
        if referer_hdr:
            origin_hdr = _origin_from_referer(referer_hdr)

    if origin_hdr:
        cors_cfg = build_cors_config()
        allowed: set[str] = {
            o.rstrip("/")
            for o in (cors_cfg.get("allow_origins") or [])
            if isinstance(o, str) and o != "*"
        }
        allowed.update(DEFAULT_LOCAL_CORS_ORIGINS)

        host = (request.headers.get("host") or request.url.netloc or "").strip()
        if host:
            scheme = request.url.scheme.lower()
            allowed.add(f"{scheme}://{host}".rstrip("/"))
            if os.getenv("TRUST_PROXY_HEADERS", "").strip() == "1":
                xf_proto = (request.headers.get("x-forwarded-proto") or "").split(",", 1)[0].strip().lower()
                if xf_proto in ("http", "https"):
                    allowed.add(f"{xf_proto}://{host}".rstrip("/"))

        origin_ok = origin_hdr in allowed
        regex = cors_cfg.get("allow_origin_regex")
        if not origin_ok and isinstance(regex, str) and regex:
            try:
                origin_ok = bool(re.fullmatch(regex, origin_hdr))
            except re.error:
                origin_ok = False

        if not origin_ok:
            raise HTTPException(status_code=403, detail="Cross-site request blocked.")

    if require_custom_header and auth_source == "cookie":
        header_val = (request.headers.get(CSRF_HEADER_NAME) or "").strip()
        if header_val != CSRF_HEADER_VALUE:
            raise HTTPException(status_code=403, detail="Cross-site request blocked.")


def _assemble_series_payload(
    *,
    meta: dict[str, Any],
    effective_interval: str,
    requested_interval: str,
    range_key: str | None,
    source: str,
    is_lagged: bool,
    lag_note: str | None,
    notice: str | None,
    enriched: list[dict[str, Any]],
) -> dict[str, Any]:
    latest = enriched[-1]
    prev = enriched[-2] if len(enriched) >= 2 else latest
    first = enriched[0]

    latest_price = float(latest["close"])
    prev_close = float(prev["close"])
    change = latest_price - prev_close
    change_pct = (change / prev_close * 100.0) if prev_close > 0 else 0.0

    first_close = float(first["close"]) if len(enriched) >= 2 else float(first["open"])
    range_change_abs = latest_price - first_close
    range_change_pct = (range_change_abs / first_close * 100.0) if first_close > 0 else 0.0

    anomaly_count = sum(1 for c in enriched if c["isAnomaly"])
    as_of_date = datetime.fromtimestamp(int(latest["time"]), tz=timezone.utc).strftime(
        "%Y-%m-%d"
    )
    is_delayed_30d = bool(is_lagged or is_indian_equity(meta["symbol"]))

    return {
        "symbol": meta["symbol"],
        "displaySymbol": meta.get("displaySymbol") or meta["symbol"],
        "displayName": meta["name"],
        "interval": effective_interval,
        "requestedInterval": requested_interval,
        "range": range_key,
        "assetType": meta["assetType"],
        "currency": meta["currency"],
        "source": source,
        "isLagged": is_lagged,
        "isDelayed30d": is_delayed_30d,
        "asOfDate": as_of_date,
        "lagNote": lag_note,
        "notice": notice,
        "latestPrice": round(latest_price, 6),
        "previousClose": round(prev_close, 6),
        "change": round(change, 6),
        "changePct": round(change_pct, 2),
        "rangeChangeAbs": round(range_change_abs, 6),
        "rangeChangePct": round(range_change_pct, 2),
        "anomalyCount": anomaly_count,
        "candleCount": len(enriched),
        "candles": enriched,
    }


def _ensure_delay_fields(result: dict[str, Any], norm_symbol: str) -> dict[str, Any]:
    """Backfill asOfDate and isDelayed30d cleanly for older SQLite cache entries."""
    if "isDelayed30d" not in result:
        result["isDelayed30d"] = bool(result.get("isLagged") or is_indian_equity(norm_symbol))
    if not result.get("asOfDate") and result.get("candles"):
        last_ts = int(result["candles"][-1]["time"])
        result["asOfDate"] = datetime.fromtimestamp(last_ts, tz=timezone.utc).strftime("%Y-%m-%d")
    return result


def _load_or_fetch_series(
    symbol: str,
    interval: str,
    range_key: str | None = None,
) -> tuple[dict[str, Any], bool]:
    """Return enriched candle payload from SQLite TTL cache or fetch live & cache."""
    norm_symbol = normalize_symbol(symbol)
    is_dex = is_dex_symbol(norm_symbol)
    is_india = is_indian_equity(norm_symbol)

    # Range-based fetch (Line Mode: 1H, 4H, 1D, 1W, 1M, 1Y, ALL)
    if range_key is not None and range_key.strip():
        norm_range = normalize_range(range_key)
        ttl = get_ttl_seconds_for_range(norm_range, is_dex=is_dex)
        if is_india and norm_range in ("1Y", "ALL"):
            ttl = max(ttl, 43200)
        cache_key = f"{norm_symbol}::RANGE::{norm_range}"

        cached = get_namespace_cached("candles", cache_key, ttl_seconds=ttl)
        if cached is not None:
            payload, fetched_at = cached
            result = _ensure_delay_fields(dict(payload), norm_symbol)
            result["cached"] = True
            result["fetchedAt"] = int(fetched_at)
            result["ttlSeconds"] = ttl
            return result, True

        try:
            fetched = fetch_candles_reliable(norm_symbol, interval, range_key=norm_range)
            enriched = enrich_candles(fetched["candles"])
        except DexRateLimitError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except Exception as exc:
            stale = get_namespace_cached("candles", cache_key, ttl_seconds=ttl, allow_stale=True)
            if stale is not None:
                payload, fetched_at = stale
                result = _ensure_delay_fields(dict(payload), norm_symbol)
                result["cached"] = True
                result["stale"] = True
                result["staleFallback"] = True
                result["staleReason"] = STALE_CACHE_REASON
                result["fetchedAt"] = _utc_iso_from_ts(fetched_at)
                result["ttlSeconds"] = ttl
                return result, True
            raise HTTPException(
                status_code=503,
                detail="Market data feed is temporarily unavailable. Please try again shortly.",
            ) from exc

        payload = _assemble_series_payload(
            meta=fetched["meta"],
            effective_interval=fetched["effectiveInterval"],
            requested_interval=fetched["effectiveInterval"],
            range_key=norm_range,
            source=fetched["source"],
            is_lagged=fetched["isLagged"],
            lag_note=fetched["lagNote"],
            notice=fetched["notice"],
            enriched=enriched,
        )
        fetched_at = set_namespace_cached("candles", cache_key, payload)
        return {**payload, "cached": False, "fetchedAt": int(fetched_at), "ttlSeconds": ttl}, False

    # Interval-based fetch (Candle Mode: 1m, 5m, 15m, 30m, 1h, 4h, 1d, 1w)
    norm_interval = normalize_interval(interval)

    cached = get_cached(norm_symbol, norm_interval)
    if cached is not None:
        payload, fetched_at = cached
        result = _ensure_delay_fields(dict(payload), norm_symbol)
        # Backfill rangeChange fields cleanly for any older Milestone 2 cache entries
        if "rangeChangePct" not in result and result.get("candles"):
            c_list = result["candles"]
            fc = float(c_list[0]["close"]) if len(c_list) >= 2 else float(c_list[0]["open"])
            lc = float(c_list[-1]["close"])
            result["rangeChangeAbs"] = round(lc - fc, 6)
            result["rangeChangePct"] = round((lc - fc) / fc * 100.0, 2) if fc > 0 else 0.0
        result["cached"] = True
        result["fetchedAt"] = int(fetched_at)
        result["ttlSeconds"] = get_ttl_seconds(
            result.get("interval", norm_interval),
            is_dex=is_dex,
            is_india=is_india,
        )
        return result, True

    try:
        fetched = fetch_candles_reliable(norm_symbol, norm_interval)
        enriched = enrich_candles(fetched["candles"])
    except DexRateLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except Exception as exc:
        stale = get_cached(norm_symbol, norm_interval, allow_stale=True)
        if stale is not None:
            payload, fetched_at = stale
            result = _ensure_delay_fields(dict(payload), norm_symbol)
            result["cached"] = True
            result["stale"] = True
            result["staleFallback"] = True
            result["staleReason"] = STALE_CACHE_REASON
            result["fetchedAt"] = _utc_iso_from_ts(fetched_at)
            result["ttlSeconds"] = get_ttl_seconds(
                norm_interval,
                is_dex=is_dex,
                is_india=is_india,
            )
            return result, True
        raise HTTPException(
            status_code=503,
            detail="Market data feed is temporarily unavailable. Please try again shortly.",
        ) from exc

    payload = _assemble_series_payload(
        meta=fetched["meta"],
        effective_interval=fetched["effectiveInterval"],
        requested_interval=norm_interval,
        range_key=None,
        source=fetched["source"],
        is_lagged=fetched["isLagged"],
        lag_note=fetched["lagNote"],
        notice=fetched["notice"],
        enriched=enriched,
    )

    fetched_at = set_cached(norm_symbol, norm_interval, payload)
    result = dict(payload)
    result["cached"] = False
    result["fetchedAt"] = int(fetched_at)
    result["ttlSeconds"] = get_ttl_seconds(
        fetched["effectiveInterval"],
        is_dex=is_dex,
        is_india=is_india,
    )
    return result, False


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "status": "ok",
        "timestamp": _utc_iso_from_ts(),
        "indiaLagDays": SEBI_LAG_DAYS,
        "service": "WhyTheDip",
        "milestone": "v3.0",
        "intervals": list(VALID_INTERVALS),
        "ranges": list(VALID_RANGES),
    }


@app.get("/api/health/deps")
def health_deps() -> dict[str, Any]:
    return {
        "ok": True,
        "timestamp": _utc_iso_from_ts(),
        "indiaLagDays": SEBI_LAG_DAYS,
        "storage": get_storage_health(),
        "providers": CIRCUIT_BREAKERS.snapshot(),
    }


@app.get("/api/search")
def api_search(q: str = Query(default="", max_length=96)) -> dict[str, Any]:
    results = search_tickers(q)
    return {"query": q, "results": results}


@app.get("/api/candles")
def api_candles(
    symbol: str = Query(default="NVDA", min_length=1, max_length=128),
    interval: str = Query(default="1d"),
    range: str | None = Query(default=None),
) -> dict[str, Any]:
    try:
        if range is not None and range.strip():
            normalize_range(range)
        else:
            normalize_interval(interval)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    payload, _ = _load_or_fetch_series(symbol, interval, range_key=range)
    return payload


@app.post("/api/what-if")
def api_what_if(body: WhatIfRequest) -> dict[str, Any]:
    try:
        if body.range is not None and body.range.strip():
            normalize_range(body.range)
        norm_interval = normalize_interval(body.interval)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    series, _ = _load_or_fetch_series(body.symbol, norm_interval, range_key=body.range)
    candles = series.get("candles", [])
    if not candles:
        raise HTTPException(status_code=404, detail="No candle series found for simulation.")

    try:
        sim = compute_what_if(
            candles,
            entry_time=body.entryTime,
            amount=body.amount,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "symbol": series["symbol"],
        "displaySymbol": series.get("displaySymbol") or series["symbol"],
        "displayName": series["displayName"],
        "interval": series["interval"],
        "currency": series["currency"],
        "assetType": series["assetType"],
        **sim,
    }


@app.get("/api/catalyst")
def api_catalyst(
    symbol: str = Query(..., min_length=1, max_length=128),
    date: str | None = Query(default=None, max_length=32),
    timestamp: int | None = Query(default=None, gt=0),
    interval: str = Query(default="1d"),
    changePct: float | None = Query(default=None),
    volumeRatio: float | None = Query(default=None),
    name: str | None = Query(default=None, max_length=160),
    assetType: str | None = Query(default=None, max_length=24),
) -> dict[str, Any]:
    try:
        normalize_interval(interval)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    resolved_date = (date or "").strip()
    if not resolved_date:
        if timestamp is None:
            raise HTTPException(
                status_code=400,
                detail="Provide either 'date' (YYYY-MM-DD) or 'timestamp'.",
            )
        resolved_date = datetime.fromtimestamp(int(timestamp), tz=timezone.utc).strftime(
            "%Y-%m-%d"
        )

    try:
        return get_historical_catalyst(
            symbol=symbol,
            target_date_str=resolved_date,
            change_pct=changePct,
            volume_ratio=volumeRatio,
            name=name,
            asset_type=assetType,
            interval=interval,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="News & catalyst lookup is temporarily unavailable. Please try again shortly.",
        ) from exc


@app.get("/api/learn/challenge")
def api_learn_challenge(
    market: str = Query(default="all", pattern="^(all|us|india|crypto)$"),
    exclude: str | None = Query(default=None, max_length=512),
) -> dict[str, Any]:
    exclude_list = [s.strip() for s in (exclude or "").split(",") if s.strip()]
    try:
        return generate_learn_challenge(market=market, exclude_symbols=exclude_list)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Challenge chart feed is temporarily unavailable. Please try again shortly.",
        ) from exc


@app.get("/api/dossier")
def api_dossier(
    symbol: str = Query(..., min_length=1, max_length=128),
) -> dict[str, Any]:
    try:
        return get_company_dossier(symbol)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Company info is temporarily unavailable. Please try again shortly.",
        ) from exc


@app.get("/api/fx")
def api_fx() -> dict[str, Any]:
    return get_fx_rates()


@app.get("/api/news")
async def api_news(
    category: str = Query(default="all", pattern="^(all|stocks|crypto)$"),
) -> dict[str, Any]:
    return await get_news_feed(category=category)


@app.get("/api/home")
def api_home() -> dict[str, Any]:
    try:
        return get_home_feed()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Market data feed is temporarily unavailable. Please try again shortly.",
        ) from exc


@app.post("/api/quotes")
def api_quotes(body: QuotesRequest) -> dict[str, Any]:
    try:
        quotes = get_batch_quotes(body.symbols)
        any_stale = any(bool(q.get("stale")) for q in quotes)
        resp: dict[str, Any] = {"quotes": quotes}
        if any_stale:
            resp["stale"] = True
            resp["staleReason"] = STALE_CACHE_REASON
        return resp
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Live quote feed is temporarily unavailable. Please try again shortly.",
        ) from exc


@app.get("/api/benchmark")
def api_benchmark(
    symbol: str = Query(default="NVDA", min_length=1, max_length=128),
    interval: str = Query(default="1d"),
    benchmark: str | None = Query(default=None, max_length=32),
) -> dict[str, Any]:
    try:
        normalize_interval(interval)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        result = fetch_benchmark_points_reliable(
            symbol=symbol,
            interval=interval,
            benchmark_override=benchmark,
        )
        return {
            "symbol": normalize_symbol(symbol),
            **result,
        }
    except Exception as exc:
        logger.warning(
            "Benchmark fetch failed for symbol=%s interval=%s: %s",
            symbol,
            interval,
            exc,
        )
        raise HTTPException(
            status_code=502,
            detail="Benchmark comparison data is temporarily unavailable. Please try again shortly.",
        ) from exc


# ============================================================================
# OPTIONAL USER PROFILE & AUTO-SYNC ENDPOINTS (ID + Password Only)
# ============================================================================


@app.post("/api/profile/register")
def api_profile_register(
    body: ProfileRegisterRequest,
    request: Request,
    response: Response,
) -> dict[str, Any]:
    _require_csrf_protection(request, "none", require_custom_header=False)
    try:
        result = register_user(
            body.username,
            body.password,
            body.initialData,
            client_ip=_get_client_ip(request),
        )
    except ProfileError as exc:
        _raise_profile_http(exc)
    _set_session_cookie(response, result["token"], request)
    return {
        "user": result["user"],
        "data": result["data"],
    }


@app.post("/api/profile/login")
def api_profile_login(
    body: ProfileLoginRequest,
    request: Request,
    response: Response,
) -> dict[str, Any]:
    _require_csrf_protection(request, "none", require_custom_header=False)
    try:
        result = login_user(
            body.username,
            body.password,
            client_ip=_get_client_ip(request),
        )
    except ProfileError as exc:
        _raise_profile_http(exc)
    _set_session_cookie(response, result["token"], request)
    return {
        "user": result["user"],
        "data": result["data"],
    }


@app.get("/api/profile/me")
def api_profile_me(
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    token, _ = _extract_session_token(request, authorization, required=True)
    try:
        return get_profile_by_token(token)
    except ProfileError as exc:
        _raise_profile_http(exc)


@app.api_route("/api/profile/sync", methods=["PUT", "POST"])
def api_profile_sync(
    body: ProfileSyncRequest,
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    token, auth_source = _extract_session_token(request, authorization, required=True)
    _require_csrf_protection(request, auth_source, require_custom_header=True)
    payload = body.model_dump(exclude_none=True)
    try:
        return sync_profile_data(token, payload)
    except ProfileError as exc:
        _raise_profile_http(exc)


@app.post("/api/profile/password")
def api_profile_password(
    body: ProfilePasswordRequest,
    request: Request,
    response: Response,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    token, auth_source = _extract_session_token(request, authorization, required=True)
    _require_csrf_protection(request, auth_source, require_custom_header=True)
    try:
        result = change_password(token, body.currentPassword, body.newPassword)
    except ProfileError as exc:
        _raise_profile_http(exc)
    _set_session_cookie(response, result["token"], request)
    return {
        "ok": True,
        "updatedAt": result["updatedAt"],
    }


@app.post("/api/profile/logout")
def api_profile_logout(
    request: Request,
    response: Response,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    token, auth_source = _extract_session_token(request, authorization, required=False)
    _require_csrf_protection(request, auth_source, require_custom_header=True)
    logout_session(token)
    _clear_session_cookie(response, request)
    return {"ok": True}


@app.delete("/api/profile/me")
def api_profile_delete(
    body: ProfileDeleteRequest,
    request: Request,
    response: Response,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    token, auth_source = _extract_session_token(request, authorization, required=True)
    _require_csrf_protection(request, auth_source, require_custom_header=True)
    try:
        result = delete_user_account(token, body.password)
    except ProfileError as exc:
        _raise_profile_http(exc)
    _clear_session_cookie(response, request)
    return result
