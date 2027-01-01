"""FastAPI server for WhyTheDip — Milestone 2 (Candle Lab + Catalyst & Dossier Intelligence)."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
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
from catalyst_engine import analyze_catalyst  # noqa: E402
from dossier import get_company_dossier  # noqa: E402
from market_data import (  # noqa: E402
    VALID_INTERVALS,
    VALID_RANGES,
    DexRateLimitError,
    fetch_benchmark_points,
    fetch_candles,
    fetch_candles_for_range,
    get_ttl_seconds_for_range,
    is_dex_symbol,
    normalize_interval,
    normalize_range,
    normalize_symbol,
    search_tickers,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_cache()
    yield


app = FastAPI(
    title="WhyTheDip API",
    version="3.0.0",
    description="Zero-money candlestick terminal with universal search, catalyst attribution, dossier, benchmark overlay & replay.",
    lifespan=lifespan,
)

def _build_cors_config() -> dict[str, Any]:
    raw = os.getenv("ALLOWED_ORIGINS", "").strip()
    if raw:
        origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    else:
        origins = [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "*",
        ]

    has_wildcard = "*" in origins
    if has_wildcard:
        return {
            "allow_origins": ["*"],
            "allow_credentials": False,
            "allow_methods": ["*"],
            "allow_headers": ["*"],
        }

    return {
        "allow_origins": origins,
        "allow_origin_regex": r"^https://.*\.vercel\.app$",
        "allow_credentials": True,
        "allow_methods": ["*"],
        "allow_headers": ["*"],
    }


app.add_middleware(CORSMiddleware, **_build_cors_config())


class WhatIfRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=128)
    interval: str = Field(default="1d")
    range: str | None = Field(default=None)
    entryTime: int = Field(..., gt=0)
    amount: float = Field(..., gt=0, le=100_000_000)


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


def _load_or_fetch_series(
    symbol: str,
    interval: str,
    range_key: str | None = None,
) -> tuple[dict[str, Any], bool]:
    """Return enriched candle payload from SQLite TTL cache or fetch live & cache."""
    norm_symbol = normalize_symbol(symbol)
    is_dex = is_dex_symbol(norm_symbol)

    # Range-based fetch (Line Mode: 1H, 4H, 1D, 1W, 1M, 1Y, ALL)
    if range_key is not None and range_key.strip():
        norm_range = normalize_range(range_key)
        ttl = get_ttl_seconds_for_range(norm_range, is_dex=is_dex)
        cache_key = f"{norm_symbol}::RANGE::{norm_range}"

        cached = get_namespace_cached("candles", cache_key, ttl_seconds=ttl)
        if cached is not None:
            payload, fetched_at = cached
            result = dict(payload)
            result["cached"] = True
            result["fetchedAt"] = int(fetched_at)
            result["ttlSeconds"] = ttl
            return result, True

        try:
            fetched = fetch_candles_for_range(norm_symbol, norm_range)
            enriched = enrich_candles(fetched["candles"])
        except DexRateLimitError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except Exception as exc:
            stale = get_namespace_cached("candles", cache_key, ttl_seconds=ttl, allow_stale=True)
            if stale is not None:
                payload, fetched_at = stale
                result = dict(payload)
                result["cached"] = True
                result["staleFallback"] = True
                result["fetchedAt"] = int(fetched_at)
                result["ttlSeconds"] = ttl
                return result, True
            raise HTTPException(status_code=502, detail=str(exc)) from exc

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
        result = dict(payload)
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
        )
        return result, True

    try:
        fetched = fetch_candles(norm_symbol, norm_interval)
        enriched = enrich_candles(fetched["candles"])
    except DexRateLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except Exception as exc:
        stale = get_cached(norm_symbol, norm_interval, allow_stale=True)
        if stale is not None:
            payload, fetched_at = stale
            result = dict(payload)
            result["cached"] = True
            result["staleFallback"] = True
            result["fetchedAt"] = int(fetched_at)
            result["ttlSeconds"] = get_ttl_seconds(norm_interval, is_dex=is_dex)
            return result, True
        raise HTTPException(status_code=502, detail=str(exc)) from exc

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
    )
    return result, False


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "WhyTheDip",
        "milestone": "v3.0",
        "intervals": list(VALID_INTERVALS),
        "ranges": list(VALID_RANGES),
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
    timestamp: int = Query(..., gt=0),
    interval: str = Query(default="1d"),
) -> dict[str, Any]:
    try:
        normalize_interval(interval)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return analyze_catalyst(symbol=symbol, timestamp=timestamp, interval=interval)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/dossier")
def api_dossier(
    symbol: str = Query(..., min_length=1, max_length=128),
) -> dict[str, Any]:
    try:
        return get_company_dossier(symbol)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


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
        result = fetch_benchmark_points(
            symbol=symbol,
            interval=interval,
            benchmark_override=benchmark,
        )
        return {
            "symbol": normalize_symbol(symbol),
            **result,
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
