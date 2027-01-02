"""Resilient Market Data Provider Waterfall, Circuit Breaker, Singleflight & Validation.

Sits cleanly in front of upstream market sources (Binance, CoinGecko, yfinance,
direct Yahoo v8 chart JSON, optional Twelve Data / Finnhub, DexScreener, GeckoTerminal):
- Per-provider sliding-window circuit breaker (4 failures in 60s -> open 180s -> single half-open probe)
- Thread-safe Singleflight in-flight request coalescing keyed by (symbol, interval/range)
- Bounded ThreadPoolExecutor with timeouts for synchronous yfinance calls + short jittered retry
- Strict OHLC bar validation (rejects empty, NaN, Inf, <=0 prices, high < low, non-monotonic time)
- ONE central India 30-day SEBI educational lag cutoff filter (<= UTC now - 30d)
"""

from __future__ import annotations

import logging
import math
import os
import random
import threading
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from datetime import datetime, timezone
from typing import Any, Callable, Optional, TypeVar

import httpx

logger = logging.getLogger(__name__)

from cache import get_namespace_cached, set_namespace_cached
from india_lag import (
    INDIA_LAG_DAYS,
    INDIA_VALUATION_LAG_NOTE,
    SEBI_LAG_DAYS,
    SEBI_LAG_NOTE,
    apply_india_30d_lag,
    get_india_30d_cutoff_date,
    get_india_30d_cutoff_dt,
    get_india_30d_cutoff_ts,
    is_india_symbol,
)
from market_data import (
    BINANCE_FUTURES_ENDPOINT,
    SHORT_INTRADAY_INTERVALS,
    DexRateLimitError,
    detect_symbol_meta,
    fetch_candles as legacy_fetch_candles,
    fetch_candles_for_range as legacy_fetch_candles_for_range,
    get_ttl_seconds_for_benchmark,
    is_crypto_symbol,
    is_dex_symbol,
    is_indian_equity,
    normalize_interval,
    normalize_range,
    normalize_symbol,
    resolve_benchmark,
)

T = TypeVar("T")

HTTP_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

# Bounded worker pool so synchronous yfinance calls never starve FastAPI's event loop
YFINANCE_EXECUTOR = ThreadPoolExecutor(max_workers=6, thread_name_prefix="yf-worker")

COINGECKO_COIN_IDS: dict[str, str] = {
    "BTC": "bitcoin",
    "ETH": "ethereum",
    "SOL": "solana",
    "BNB": "binancecoin",
    "XRP": "ripple",
    "DOGE": "dogecoin",
    "ADA": "cardano",
    "AVAX": "avalanche-2",
    "LINK": "chainlink",
    "DOT": "polkadot",
    "LTC": "litecoin",
}

YAHOO_V8_INTERVAL_RANGE: dict[str, tuple[str, str]] = {
    "1m": ("1m", "5d"),
    "5m": ("5m", "1mo"),
    "15m": ("15m", "1mo"),
    "30m": ("30m", "1mo"),
    "1h": ("1h", "6mo"),
    "4h": ("1h", "6mo"),
    "1d": ("1d", "2y"),
    "1w": ("1wk", "5y"),
}

BINANCE_INTERVAL_MAP: dict[str, tuple[str, int]] = {
    "1m": ("1m", 300),
    "5m": ("5m", 300),
    "15m": ("15m", 300),
    "30m": ("30m", 300),
    "1h": ("1h", 400),
    "4h": ("4h", 400),
    "1d": ("1d", 500),
    "1w": ("1w", 260),
}


class InvalidMarketDataError(ValueError):
    """Raised when an upstream response contains empty or corrupted OHLC bars."""


class ProviderCircuitOpenError(RuntimeError):
    """Raised when a provider circuit breaker is open and fast-failing."""


class ProviderCircuitBreaker:
    """Thread-safe sliding-window circuit breaker with single half-open probe."""

    def __init__(
        self,
        name: str,
        *,
        failure_threshold: int = 4,
        failure_window_sec: float = 60.0,
        cooldown_sec: float = 180.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.name = name
        self.failure_threshold = failure_threshold
        self.failure_window_sec = failure_window_sec
        self.cooldown_sec = cooldown_sec
        self._clock = clock

        self._lock = threading.Lock()
        self._state = "closed"  # closed | open | half_open
        self._failures: deque[float] = deque()
        self._opened_until = 0.0
        self._probe_in_flight = False
        self._total_failures = 0
        self._last_success_ts: Optional[float] = None
        self._last_error: Optional[str] = None

    def _prune_locked(self, now: float) -> None:
        cutoff = now - self.failure_window_sec
        while self._failures and self._failures[0] < cutoff:
            self._failures.popleft()

    def allow_request(self) -> bool:
        with self._lock:
            now = self._clock()
            if self._state == "closed":
                return True
            if self._state == "open":
                if now < self._opened_until:
                    return False
                self._state = "half_open"
                self._probe_in_flight = True
                return True
            # half_open: allow only the single probe already in flight
            if self._probe_in_flight:
                return False
            self._probe_in_flight = True
            return True

    def record_success(self) -> None:
        with self._lock:
            self._failures.clear()
            self._state = "closed"
            self._opened_until = 0.0
            self._probe_in_flight = False
            self._last_error = None
            self._last_success_ts = time.time()

    def record_failure(self, error: str = "") -> None:
        with self._lock:
            now = self._clock()
            self._total_failures += 1
            self._last_error = (error or "upstream failure")[:160]
            if self._state == "half_open":
                self._state = "open"
                self._opened_until = now + self.cooldown_sec
                self._probe_in_flight = False
                return
            self._prune_locked(now)
            self._failures.append(now)
            if len(self._failures) >= self.failure_threshold:
                self._state = "open"
                self._opened_until = now + self.cooldown_sec
                self._probe_in_flight = False

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()
            self._state = "closed"
            self._opened_until = 0.0
            self._probe_in_flight = False
            self._last_error = None

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            now = self._clock()
            self._prune_locked(now)
            effective_state = self._state
            retry_after = 0
            if self._state == "open":
                remaining = self._opened_until - now
                if remaining <= 0:
                    effective_state = "half_open"
                else:
                    retry_after = int(math.ceil(remaining))
            last_ok_iso = (
                datetime.fromtimestamp(self._last_success_ts, tz=timezone.utc)
                .replace(microsecond=0)
                .isoformat()
                .replace("+00:00", "Z")
                if self._last_success_ts is not None
                else None
            )
            return {
                "state": effective_state,
                "recentFailures": len(self._failures),
                "totalFailures": self._total_failures,
                "lastSuccessAt": last_ok_iso,
                "retryAfterSec": retry_after,
            }


class CircuitBreakerRegistry:
    """Shared registry of per-provider circuit breakers."""

    DEFAULT_PROVIDERS: tuple[str, ...] = (
        "binance_vision",
        "binance_com",
        "coingecko",
        "yfinance",
        "yahoo_v8",
        "twelve_data",
        "finnhub",
        "dexscreener",
        "geckoterminal",
        "gnews",
        "marketaux",
        "google_news_rss",
        "secondary_rss",
    )

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._breakers: dict[str, ProviderCircuitBreaker] = {
            name: ProviderCircuitBreaker(name) for name in self.DEFAULT_PROVIDERS
        }

    def get(self, name: str) -> ProviderCircuitBreaker:
        key = name.strip().lower()
        with self._lock:
            breaker = self._breakers.get(key)
            if breaker is None:
                breaker = ProviderCircuitBreaker(key)
                self._breakers[key] = breaker
            return breaker

    def snapshot(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            items = list(self._breakers.items())
        return {name: br.snapshot() for name, br in items}


CIRCUIT_BREAKERS = CircuitBreakerRegistry()


class Singleflight:
    """Coalesce concurrent upstream fetches sharing the same key into one call."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._events: dict[str, threading.Event] = {}
        self._results: dict[str, tuple[Any, Optional[BaseException]]] = {}

    def do(self, key: str, fn: Callable[[], T]) -> T:
        with self._lock:
            existing = self._events.get(key)
            if existing is None:
                event = threading.Event()
                self._events[key] = event
                is_leader = True
            else:
                event = existing
                is_leader = False

        if not is_leader:
            event.wait(timeout=20.0)
            with self._lock:
                res_pair = self._results.get(key)
            if res_pair is not None:
                val, err = res_pair
                if err is not None:
                    raise err
                return val
            return fn()

        try:
            result = fn()
            with self._lock:
                self._results[key] = (result, None)
            return result
        except BaseException as exc:
            with self._lock:
                self._results[key] = (None, exc)
            raise
        finally:
            event.set()
            with self._lock:
                self._events.pop(key, None)
                self._results.pop(key, None)


SINGLEFLIGHT = Singleflight()


def run_yfinance_bounded(fn: Callable[[], T], timeout_sec: float = 12.0) -> T:
    """Execute synchronous yfinance call in a bounded threadpool with a hard timeout."""
    fut = YFINANCE_EXECUTOR.submit(fn)
    try:
        return fut.result(timeout=timeout_sec)
    except FuturesTimeoutError as exc:
        fut.cancel()
        raise TimeoutError(f"yfinance request timed out after {timeout_sec:.0f}s") from exc


def http_get_with_retry(
    url: str,
    *,
    params: Optional[dict[str, Any]] = None,
    headers: Optional[dict[str, str]] = None,
    timeout: float = 8.0,
    max_retries: int = 1,
) -> httpx.Response:
    """Perform an HTTP GET with short jittered backoff on transient 429/5xx responses."""
    hdrs = {"User-Agent": HTTP_USER_AGENT, **(headers or {})}
    last_exc: Optional[Exception] = None
    with httpx.Client(timeout=timeout, follow_redirects=True, headers=hdrs) as client:
        for attempt in range(max_retries + 1):
            try:
                resp = client.get(url, params=params)
                if resp.status_code in (429, 500, 502, 503, 504) and attempt < max_retries:
                    time.sleep(0.35 + random.uniform(0.05, 0.45))
                    continue
                return resp
            except Exception as exc:
                last_exc = exc
                if attempt < max_retries:
                    time.sleep(0.30 + random.uniform(0.05, 0.35))
                    continue
                raise
    if last_exc:
        raise last_exc
    raise RuntimeError("HTTP GET failed without response")


# Central India 30-day lag helpers are imported and re-exported from india_lag.py:
# INDIA_LAG_DAYS, is_india_symbol, get_india_30d_cutoff_dt, get_india_30d_cutoff_ts,
# get_india_30d_cutoff_date, apply_india_30d_lag.


def validate_ohlc_bars(bars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Validate OHLCV bars before caching or returning; rejects empty or corrupted frames."""
    if not isinstance(bars, list) or len(bars) == 0:
        raise InvalidMarketDataError("Upstream returned empty OHLC frame.")

    cleaned: list[dict[str, Any]] = []
    prev_time = -1

    for idx, bar in enumerate(bars):
        if not isinstance(bar, dict):
            raise InvalidMarketDataError(f"Bar {idx} is not a dict.")
        try:
            ts = int(bar["time"])
            o = float(bar["open"])
            h = float(bar["high"])
            l = float(bar["low"])
            c = float(bar["close"])
            v = float(bar.get("volume", 0.0))
        except (KeyError, TypeError, ValueError) as exc:
            raise InvalidMarketDataError(f"Bar {idx} missing numeric OHLC fields.") from exc

        if ts <= 0:
            raise InvalidMarketDataError(f"Bar {idx} has invalid timestamp {ts}.")
        if ts <= prev_time:
            raise InvalidMarketDataError(
                f"Bars are not strictly monotonic ascending at index {idx} ({ts} <= {prev_time})."
            )

        for field_name, val in (("open", o), ("high", h), ("low", l), ("close", c)):
            if not math.isfinite(val) or val <= 0:
                raise InvalidMarketDataError(
                    f"Bar {idx} has invalid {field_name}={val}."
                )

        if not math.isfinite(v) or v < 0:
            raise InvalidMarketDataError(f"Bar {idx} has invalid volume={v}.")

        if h < l:
            raise InvalidMarketDataError(f"Bar {idx} has high ({h}) < low ({l}).")

        # Tolerate tiny floating-point rounding jitter while clamping cleanly
        if h < max(o, c) - 1e-6 or l > min(o, c) + 1e-6:
            raise InvalidMarketDataError(
                f"Bar {idx} OHLC bounds inconsistent (O={o}, H={h}, L={l}, C={c})."
            )

        prev_time = ts
        cleaned.append(
            {
                "time": ts,
                "open": round(o, 8),
                "high": round(max(h, o, c), 8),
                "low": round(min(l, o, c), 8),
                "close": round(c, 8),
                "volume": round(v, 4),
            }
        )

    return cleaned


def _resample_1h_to_4h(bars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Pure-Python 1h -> 4h OHLCV resampling (zero Pandas overhead)."""
    buckets: dict[int, list[dict[str, Any]]] = {}
    for b in bars:
        b_ts = (int(b["time"]) // 14400) * 14400
        buckets.setdefault(b_ts, []).append(b)
    out: list[dict[str, Any]] = []
    for b_ts in sorted(buckets.keys()):
        grp = buckets[b_ts]
        out.append(
            {
                "time": b_ts,
                "open": grp[0]["open"],
                "high": max(x["high"] for x in grp),
                "low": min(x["low"] for x in grp),
                "close": grp[-1]["close"],
                "volume": sum(x["volume"] for x in grp),
            }
        )
    return out


def _fetch_yahoo_v8_direct(symbol: str, interval: str) -> list[dict[str, Any]]:
    """Direct Yahoo Finance v8 chart JSON endpoint (fast keyless fallback to yfinance)."""
    breaker = CIRCUIT_BREAKERS.get("yahoo_v8")
    if not breaker.allow_request():
        raise ProviderCircuitOpenError("yahoo_v8 circuit open")

    yf_iv, yf_range = YAHOO_V8_INTERVAL_RANGE.get(interval, ("1d", "2y"))
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
    try:
        resp = http_get_with_retry(
            url,
            params={"interval": yf_iv, "range": yf_range, "includePrePost": "false"},
            timeout=8.0,
            max_retries=1,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"yahoo_v8 HTTP {resp.status_code}")
        data = resp.json()
        results = (data.get("chart") or {}).get("result") or []
        if not results:
            raise InvalidMarketDataError("yahoo_v8 empty chart result")
        r0 = results[0]
        timestamps = r0.get("timestamp") or []
        quote = ((r0.get("indicators") or {}).get("quote") or [{}])[0]
        opens = quote.get("open") or []
        highs = quote.get("high") or []
        lows = quote.get("low") or []
        closes = quote.get("close") or []
        vols = quote.get("volume") or []

        raw_by_ts: dict[int, dict[str, Any]] = {}
        for i, ts_val in enumerate(timestamps):
            if ts_val is None or i >= len(closes):
                continue
            o, h, l, c = opens[i], highs[i], lows[i], closes[i]
            v = vols[i] if i < len(vols) and vols[i] is not None else 0.0
            if None in (o, h, l, c):
                continue
            ts = int(ts_val)
            raw_by_ts[ts] = {
                "time": ts,
                "open": float(o),
                "high": float(h),
                "low": float(l),
                "close": float(c),
                "volume": max(0.0, float(v)),
            }

        bars = [raw_by_ts[k] for k in sorted(raw_by_ts.keys())]
        if interval == "4h":
            bars = _resample_1h_to_4h(bars)
        bars = apply_india_30d_lag(bars, symbol)
        bars = validate_ohlc_bars(bars)
        breaker.record_success()
        return bars
    except Exception as exc:
        breaker.record_failure(str(exc))
        raise


def _fetch_twelve_data_us(symbol: str, interval: str) -> Optional[list[dict[str, Any]]]:
    """Optional Twelve Data US stock OHLCV provider (strictly skipped unless TWELVE_DATA_API_KEY is set)."""
    api_key = os.getenv("TWELVE_DATA_API_KEY", "").strip()
    if not api_key:
        return None
    breaker = CIRCUIT_BREAKERS.get("twelve_data")
    if not breaker.allow_request():
        return None

    iv_map = {
        "1m": "1min",
        "5m": "5min",
        "15m": "15min",
        "30m": "30min",
        "1h": "1h",
        "4h": "4h",
        "1d": "1day",
        "1w": "1week",
    }
    td_iv = iv_map.get(interval, "1day")
    try:
        resp = http_get_with_retry(
            "https://api.twelvedata.com/time_series",
            params={
                "symbol": symbol,
                "interval": td_iv,
                "outputsize": 300,
                "apikey": api_key,
            },
            timeout=8.0,
            max_retries=1,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"twelve_data HTTP {resp.status_code}")
        body = resp.json()
        values = body.get("values")
        if not isinstance(values, list) or not values:
            raise InvalidMarketDataError(body.get("message") or "twelve_data empty values")

        by_ts: dict[int, dict[str, Any]] = {}
        for row in values:
            dt_str = str(row.get("datetime") or "").strip()
            if not dt_str:
                continue
            try:
                if len(dt_str) == 10:
                    dt = datetime.strptime(dt_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
                else:
                    dt = datetime.strptime(dt_str[:19], "%Y-%m-%d %H:%M:%S").replace(
                        tzinfo=timezone.utc
                    )
            except ValueError:
                continue
            ts = int(dt.timestamp())
            by_ts[ts] = {
                "time": ts,
                "open": float(row["open"]),
                "high": float(row["high"]),
                "low": float(row["low"]),
                "close": float(row["close"]),
                "volume": max(0.0, float(row.get("volume") or 0.0)),
            }

        bars = validate_ohlc_bars([by_ts[k] for k in sorted(by_ts.keys())])
        breaker.record_success()
        return bars
    except Exception as exc:
        breaker.record_failure(str(exc))
        return None


def _fetch_finnhub_us(symbol: str, interval: str) -> Optional[list[dict[str, Any]]]:
    """Optional Finnhub US stock candle provider (strictly skipped unless FINNHUB_API_KEY is set)."""
    api_key = os.getenv("FINNHUB_API_KEY", "").strip()
    if not api_key:
        return None
    breaker = CIRCUIT_BREAKERS.get("finnhub")
    if not breaker.allow_request():
        return None

    res_map = {
        "1m": ("1", 5),
        "5m": ("5", 30),
        "15m": ("15", 30),
        "30m": ("30", 30),
        "1h": ("60", 180),
        "4h": ("60", 180),
        "1d": ("D", 730),
        "1w": ("W", 1825),
    }
    resolution, lookback_days = res_map.get(interval, ("D", 730))
    now_ts = int(time.time())
    from_ts = now_ts - lookback_days * 86400

    try:
        resp = http_get_with_retry(
            "https://finnhub.io/api/v1/stock/candle",
            params={
                "symbol": symbol,
                "resolution": resolution,
                "from": from_ts,
                "to": now_ts,
                "token": api_key,
            },
            timeout=8.0,
            max_retries=1,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"finnhub HTTP {resp.status_code}")
        body = resp.json()
        if body.get("s") != "ok" or not body.get("t"):
            raise InvalidMarketDataError("finnhub no_data")

        by_ts: dict[int, dict[str, Any]] = {}
        for ts, o, h, l, c, v in zip(
            body["t"], body["o"], body["h"], body["l"], body["c"], body["v"]
        ):
            t_int = int(ts)
            by_ts[t_int] = {
                "time": t_int,
                "open": float(o),
                "high": float(h),
                "low": float(l),
                "close": float(c),
                "volume": max(0.0, float(v)),
            }

        bars = [by_ts[k] for k in sorted(by_ts.keys())]
        if interval == "4h":
            bars = _resample_1h_to_4h(bars)
        bars = validate_ohlc_bars(bars)
        breaker.record_success()
        return bars
    except Exception as exc:
        breaker.record_failure(str(exc))
        return None


def _parse_binance_klines(rows: Any) -> list[dict[str, Any]]:
    if not isinstance(rows, list) or not rows:
        raise InvalidMarketDataError("Empty Binance klines")
    by_ts: dict[int, dict[str, Any]] = {}
    for row in rows:
        if not isinstance(row, list) or len(row) < 6:
            continue
        ts = int(row[0] // 1000)
        by_ts[ts] = {
            "time": ts,
            "open": float(row[1]),
            "high": float(row[2]),
            "low": float(row[3]),
            "close": float(row[4]),
            "volume": max(0.0, float(row[5])),
        }
    return validate_ohlc_bars([by_ts[k] for k in sorted(by_ts.keys())])


def _fetch_binance_endpoint(
    provider_name: str,
    url: str,
    binance_sym: str,
    interval: str,
) -> list[dict[str, Any]]:
    breaker = CIRCUIT_BREAKERS.get(provider_name)
    if not breaker.allow_request():
        raise ProviderCircuitOpenError(f"{provider_name} circuit open")

    b_iv, limit = BINANCE_INTERVAL_MAP.get(interval, ("1d", 500))
    try:
        resp = http_get_with_retry(
            url,
            params={"symbol": binance_sym, "interval": b_iv, "limit": limit},
            timeout=8.0,
            max_retries=1,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"{provider_name} HTTP {resp.status_code}")
        bars = _parse_binance_klines(resp.json())
        breaker.record_success()
        return bars
    except Exception as exc:
        breaker.record_failure(str(exc))
        raise


def _fetch_coingecko_crypto_fallback(symbol: str, interval: str) -> Optional[list[dict[str, Any]]]:
    """Keyless public CoinGecko OHLC fallback for major crypto pairs."""
    base = symbol.upper().replace("-USD", "").replace("USDT", "")
    coin_id = COINGECKO_COIN_IDS.get(base)
    if not coin_id:
        return None

    breaker = CIRCUIT_BREAKERS.get("coingecko")
    if not breaker.allow_request():
        return None

    days_map = {
        "1m": "1",
        "5m": "1",
        "15m": "1",
        "30m": "1",
        "1h": "14",
        "4h": "30",
        "1d": "365",
        "1w": "365",
    }
    days = days_map.get(interval, "90")
    try:
        resp = http_get_with_retry(
            f"https://api.coingecko.com/api/v3/coins/{coin_id}/ohlc",
            params={"vs_currency": "usd", "days": days},
            timeout=8.0,
            max_retries=0,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"coingecko HTTP {resp.status_code}")
        rows = resp.json()
        if not isinstance(rows, list) or not rows:
            raise InvalidMarketDataError("coingecko empty ohlc")

        by_ts: dict[int, dict[str, Any]] = {}
        for row in rows:
            if not isinstance(row, list) or len(row) < 5:
                continue
            ts = int(row[0] // 1000)
            by_ts[ts] = {
                "time": ts,
                "open": float(row[1]),
                "high": float(row[2]),
                "low": float(row[3]),
                "close": float(row[4]),
                "volume": 0.0,
            }
        bars = validate_ohlc_bars([by_ts[k] for k in sorted(by_ts.keys())])
        breaker.record_success()
        return bars
    except Exception as exc:
        breaker.record_failure(str(exc))
        return None


def _fetch_crypto_waterfall(symbol: str, interval: str) -> dict[str, Any]:
    meta = detect_symbol_meta(symbol)
    binance_sym = f"{symbol[:-4]}USDT" if symbol.endswith("-USD") else symbol

    # 1. data-api.binance.vision (primary mirror)
    try:
        bars = _fetch_binance_endpoint(
            "binance_vision",
            "https://data-api.binance.vision/api/v3/klines",
            binance_sym,
            interval,
        )
        return {
            "meta": meta,
            "candles": bars,
            "source": "binance_vision",
            "effectiveInterval": interval,
            "isLagged": False,
            "lagNote": None,
            "notice": None,
        }
    except Exception as exc:
        logger.debug("market_provider: binance_vision failed for %s: %s", symbol, type(exc).__name__)

    # 2. api.binance.com (spot, then futures fallback for futures-only tokens)
    try:
        bars = _fetch_binance_endpoint(
            "binance_com",
            "https://api.binance.com/api/v3/klines",
            binance_sym,
            interval,
        )
        return {
            "meta": meta,
            "candles": bars,
            "source": "binance_spot",
            "effectiveInterval": interval,
            "isLagged": False,
            "lagNote": None,
            "notice": None,
        }
    except Exception as exc:
        logger.debug("market_provider: binance_com spot failed for %s: %s", symbol, type(exc).__name__)

    # 2b. Binance Futures for futures-only pairs (e.g. SKYAIUSDT)
    try:
        bars = _fetch_binance_endpoint(
            "binance_com",
            BINANCE_FUTURES_ENDPOINT,
            binance_sym,
            interval,
        )
        return {
            "meta": meta,
            "candles": bars,
            "source": "binance_futures",
            "effectiveInterval": interval,
            "isLagged": False,
            "lagNote": None,
            "notice": None,
        }
    except Exception as exc:
        logger.debug("market_provider: binance_futures failed for %s: %s", symbol, type(exc).__name__)

    # 3. CoinGecko public OHLC fallback
    cg_bars = _fetch_coingecko_crypto_fallback(symbol, interval)
    if cg_bars:
        return {
            "meta": meta,
            "candles": cg_bars,
            "source": "coingecko_public",
            "effectiveInterval": interval,
            "isLagged": False,
            "lagNote": None,
            "notice": "Binance feed temporarily slow — displaying CoinGecko public candles.",
        }

    # 4. Final fallback to legacy multi-source crypto handler (e.g. GeckoTerminal / yfinance)
    res = run_yfinance_bounded(lambda: legacy_fetch_candles(symbol, interval), timeout_sec=14.0)
    res["candles"] = validate_ohlc_bars(res["candles"])
    return res


def _fetch_equity_waterfall(symbol: str, interval: str) -> dict[str, Any]:
    meta = detect_symbol_meta(symbol)
    is_india = is_indian_equity(symbol)
    effective_interval = interval
    notice: Optional[str] = None

    # Indian .NS/.BO short intraday bars are unavailable past the 30-day lag window
    if is_india and interval in ("1m", "5m", "15m", "30m"):
        effective_interval = "1h"
        notice = (
            f"Switched to 1h bars for {symbol} — intraday {interval} data is unavailable "
            "beyond the 30-day educational lag window."
        )

    # 1. Optional keyed US providers (strictly opt-in via .env)
    if not is_india:
        td_bars = _fetch_twelve_data_us(symbol, effective_interval)
        if td_bars:
            return {
                "meta": meta,
                "candles": td_bars,
                "source": "twelve_data",
                "effectiveInterval": effective_interval,
                "isLagged": False,
                "lagNote": None,
                "notice": notice,
            }
        fh_bars = _fetch_finnhub_us(symbol, effective_interval)
        if fh_bars:
            return {
                "meta": meta,
                "candles": fh_bars,
                "source": "finnhub",
                "effectiveInterval": effective_interval,
                "isLagged": False,
                "lagNote": None,
                "notice": notice,
            }

    # 2. Primary keyless: yfinance (bounded threadpool + circuit breaker)
    yf_breaker = CIRCUIT_BREAKERS.get("yfinance")
    if yf_breaker.allow_request():
        try:
            res = run_yfinance_bounded(
                lambda: legacy_fetch_candles(symbol, interval),
                timeout_sec=12.0,
            )
            bars = apply_india_30d_lag(res["candles"], symbol)
            res["candles"] = validate_ohlc_bars(bars)
            yf_breaker.record_success()
            return res
        except Exception as exc:
            yf_breaker.record_failure(str(exc))

    # 3. Secondary keyless: Direct Yahoo Finance v8 chart JSON endpoint
    v8_bars = _fetch_yahoo_v8_direct(symbol, effective_interval)
    return {
        "meta": meta,
        "candles": v8_bars,
        "source": "yahoo_v8",
        "effectiveInterval": effective_interval,
        "isLagged": is_india,
        "lagNote": SEBI_LAG_NOTE if is_india else None,
        "notice": notice,
    }


def fetch_candles_reliable(
    symbol: str,
    interval: str,
    *,
    range_key: Optional[str] = None,
) -> dict[str, Any]:
    """Singleflight-coalesced, circuit-broken, validated candle fetch across all asset classes."""
    norm_symbol = normalize_symbol(symbol)

    if range_key is not None and range_key.strip():
        norm_range = normalize_range(range_key)
        sf_key = f"{norm_symbol}::RANGE::{norm_range}"

        def _do_range() -> dict[str, Any]:
            if is_dex_symbol(norm_symbol):
                res = legacy_fetch_candles_for_range(norm_symbol, norm_range)
                res["candles"] = validate_ohlc_bars(res["candles"])
                return res

            yf_breaker = CIRCUIT_BREAKERS.get("yfinance")
            is_crypto = is_crypto_symbol(norm_symbol)
            if not is_crypto and not yf_breaker.allow_request():
                # Fast-fail to direct Yahoo v8 daily fallback for ranges when yfinance circuit is open
                fallback_iv = "1w" if norm_range == "ALL" else ("1d" if norm_range == "1Y" else "1h")
                bars = _fetch_yahoo_v8_direct(norm_symbol, fallback_iv)
                meta = detect_symbol_meta(norm_symbol)
                is_india = is_indian_equity(norm_symbol)
                return {
                    "meta": meta,
                    "candles": bars,
                    "source": "yahoo_v8",
                    "effectiveInterval": fallback_iv,
                    "isLagged": is_india,
                    "lagNote": SEBI_LAG_NOTE if is_india else None,
                    "notice": None,
                }

            try:
                res = run_yfinance_bounded(
                    lambda: legacy_fetch_candles_for_range(norm_symbol, norm_range),
                    timeout_sec=14.0,
                )
                bars = apply_india_30d_lag(res["candles"], norm_symbol)
                res["candles"] = validate_ohlc_bars(bars)
                if not is_crypto:
                    yf_breaker.record_success()
                else:
                    CIRCUIT_BREAKERS.get("binance_vision").record_success()
                return res
            except DexRateLimitError:
                raise
            except Exception as exc:
                if not is_crypto:
                    yf_breaker.record_failure(str(exc))
                    fallback_iv = "1w" if norm_range == "ALL" else ("1d" if norm_range == "1Y" else "1h")
                    bars = _fetch_yahoo_v8_direct(norm_symbol, fallback_iv)
                    meta = detect_symbol_meta(norm_symbol)
                    is_india = is_indian_equity(norm_symbol)
                    return {
                        "meta": meta,
                        "candles": bars,
                        "source": "yahoo_v8",
                        "effectiveInterval": fallback_iv,
                        "isLagged": is_india,
                        "lagNote": SEBI_LAG_NOTE if is_india else None,
                        "notice": None,
                    }
                raise

        return SINGLEFLIGHT.do(sf_key, _do_range)

    norm_interval = normalize_interval(interval)
    sf_key = f"{norm_symbol}::{norm_interval}"

    def _do_interval() -> dict[str, Any]:
        if is_dex_symbol(norm_symbol):
            gecko_br = CIRCUIT_BREAKERS.get("geckoterminal")
            try:
                res = legacy_fetch_candles(norm_symbol, norm_interval)
                res["candles"] = validate_ohlc_bars(res["candles"])
                gecko_br.record_success()
                return res
            except DexRateLimitError as exc:
                gecko_br.record_failure(str(exc))
                raise
            except Exception as exc:
                gecko_br.record_failure(str(exc))
                raise

        if is_crypto_symbol(norm_symbol):
            return _fetch_crypto_waterfall(norm_symbol, norm_interval)

        return _fetch_equity_waterfall(norm_symbol, norm_interval)

    return SINGLEFLIGHT.do(sf_key, _do_interval)


def fetch_benchmark_points_reliable(
    symbol: str,
    interval: str,
    benchmark_override: str | None = None,
) -> dict[str, Any]:
    """Fetch and cache benchmark {time, close} points via the circuit-broken provider waterfall."""
    norm_interval = normalize_interval(interval)
    bench_sym, bench_name, apply_lag = resolve_benchmark(symbol, benchmark_override)

    effective_interval = (
        "1h" if (apply_lag and norm_interval in SHORT_INTRADAY_INTERVALS) else norm_interval
    )

    cache_key = f"BENCH::{bench_sym}::lag={int(apply_lag)}::{effective_interval}"
    ttl = get_ttl_seconds_for_benchmark(effective_interval)
    cached = get_namespace_cached("candles", cache_key, ttl_seconds=ttl)
    if cached is not None:
        payload = dict(cached[0])
        payload["cached"] = True
        return payload

    try:
        fetched = fetch_candles_reliable(bench_sym, effective_interval)
        candles = fetched["candles"]
        if apply_lag:
            lagged = apply_india_30d_lag(candles, bench_sym, force=True)
            if not lagged and effective_interval != "1d":
                effective_interval = "1d"
                fetched = fetch_candles_reliable(bench_sym, "1d")
                lagged = apply_india_30d_lag(fetched["candles"], bench_sym, force=True)
            candles = lagged
    except Exception:
        stale = get_namespace_cached("candles", cache_key, ttl_seconds=ttl, allow_stale=True)
        if stale is not None:
            payload = dict(stale[0])
            payload["cached"] = True
            return payload
        raise

    dedup: dict[int, float] = {}
    for c in candles:
        ts = int(c["time"])
        close_p = float(c["close"])
        if close_p > 0:
            dedup[ts] = round(close_p, 6)

    points = [{"time": ts, "close": dedup[ts]} for ts in sorted(dedup.keys())]
    payload = {
        "benchmarkSymbol": bench_sym,
        "benchmarkName": bench_name,
        "interval": effective_interval,
        "isLagged": apply_lag,
        "points": points,
    }
    set_namespace_cached("candles", cache_key, payload)
    return {**payload, "cached": False}
