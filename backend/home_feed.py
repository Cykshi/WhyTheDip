"""Batched Home Market Hub & Watchlist Quotes Engine for WhyTheDip.

- GET /api/home: Cached 5 minutes in SQLite ('home' namespace)
- POST /api/quotes: Cached 3 minutes per symbol ('quotes' namespace)
- Strict SEBI 30-day educational lag on all Indian (.NS / .BO) equities
- Trending DEX powered 100% by DexScreener public APIs (ZERO GeckoTerminal calls)
- Zero API keys required.
"""

from __future__ import annotations

import json
import logging
import math
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
import pandas as pd
import yfinance as yf

from cache import get_cached, get_namespace_cached, set_namespace_cached
from market_data import (
    BINANCE_SPOT_ENDPOINTS,
    DEXSCREENER_TO_GECKO_CHAIN,
    SEBI_LAG_NOTE,
    detect_symbol_meta,
    fetch_dexscreener_pair,
    is_crypto_symbol,
    is_dex_symbol,
    is_indian_equity,
    normalize_symbol,
    parse_dex_symbol,
    pretty_dex,
    pretty_network,
)

logger = logging.getLogger(__name__)
from market_provider import (
    CIRCUIT_BREAKERS,
    apply_india_30d_lag,
    fetch_candles_reliable,
    get_india_30d_cutoff_ts,
    run_yfinance_bounded,
)

HOME_US_STOCKS: list[tuple[str, str]] = [
    ("NVDA", "NVIDIA Corp."),
    ("AAPL", "Apple Inc."),
    ("MSFT", "Microsoft Corp."),
    ("TSLA", "Tesla Inc."),
    ("AMZN", "Amazon.com Inc."),
    ("META", "Meta Platforms Inc."),
    ("GOOGL", "Alphabet Inc."),
    ("AMD", "Advanced Micro Devices"),
]

HOME_IN_STOCKS: list[tuple[str, str]] = [
    ("RELIANCE.NS", "Reliance Industries"),
    ("TCS.NS", "Tata Consultancy Services"),
    ("INFY.NS", "Infosys Ltd."),
    ("HDFCBANK.NS", "HDFC Bank Ltd."),
    ("ICICIBANK.NS", "ICICI Bank Ltd."),
    ("SBIN.NS", "State Bank of India"),
]

HOME_CRYPTO: list[tuple[str, str, str]] = [
    ("BTCUSDT", "BTC/USDT", "Bitcoin"),
    ("ETHUSDT", "ETH/USDT", "Ethereum"),
    ("SOLUSDT", "SOL/USDT", "Solana"),
    ("BNBUSDT", "BNB/USDT", "BNB"),
    ("XRPUSDT", "XRP/USDT", "XRP"),
    ("DOGEUSDT", "DOGE/USDT", "Dogecoin"),
]

BINANCE_TICKER_24HR_ENDPOINTS: tuple[str, ...] = (
    "https://data-api.binance.vision/api/v3/ticker/24hr",
    "https://api.binance.com/api/v3/ticker/24hr",
)

DEXSCREENER_HEADERS = {
    "Accept": "application/json",
    "User-Agent": "WhyTheDip/3.1",
}


STALE_REASON = (
    "Live feed is temporarily slow or unavailable — showing last saved data."
)


def _utc_date_str(unix_ts: int) -> str:
    return datetime.fromtimestamp(unix_ts, tz=timezone.utc).strftime("%Y-%m-%d")


def _utc_iso_str(unix_ts: float) -> str:
    return (
        datetime.fromtimestamp(unix_ts, tz=timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def _compute_card_stats_from_df(
    df: pd.DataFrame,
    *,
    symbol: str,
    display_symbol: str,
    name: str,
    asset_type: str,
    currency: str,
    apply_sebi_lag: bool = False,
) -> Optional[dict[str, Any]]:
    """Compute latest price, changePct, 14-point sparkline, Z-score, volumeRatio, isAnomaly from OHLCV df."""
    if df is None or df.empty:
        return None

    clean = df.copy()
    rename_map = {}
    for col in clean.columns:
        low = str(col).strip().lower()
        if low in ("open", "high", "low", "close", "volume"):
            rename_map[col] = low
    clean = clean.rename(columns=rename_map)

    if "close" not in clean.columns:
        return None
    if "volume" not in clean.columns:
        clean["volume"] = 0.0

    clean = clean.dropna(subset=["close"])
    if clean.empty:
        return None

    if not isinstance(clean.index, pd.DatetimeIndex):
        clean.index = pd.to_datetime(clean.index, utc=True)
    elif clean.index.tz is None:
        clean.index = clean.index.tz_localize("UTC")
    else:
        clean.index = clean.index.tz_convert("UTC")

    clean = clean.sort_index()

    # CRITICAL SEBI 30-day educational lag compliance for Indian (.NS / .BO) stocks
    if apply_sebi_lag:
        cutoff_ts = get_india_30d_cutoff_ts()
        clean = clean[clean.index.map(lambda ts: int(ts.timestamp()) <= cutoff_ts)]
        if clean.empty:
            return None

    closes = [float(v) for v in clean["close"].tolist() if pd.notna(v) and float(v) > 0]
    volumes = [max(0.0, float(v)) if pd.notna(v) else 0.0 for v in clean["volume"].tolist()]
    if not closes:
        return None

    latest_close = closes[-1]
    prev_close = closes[-2] if len(closes) >= 2 else latest_close
    change_pct = ((latest_close - prev_close) / prev_close * 100.0) if prev_close > 0 else 0.0

    # Daily close-to-close returns for rolling 20-bar Z-score
    returns: list[float] = []
    for i in range(1, len(closes)):
        if closes[i - 1] > 0:
            returns.append((closes[i] - closes[i - 1]) / closes[i - 1] * 100.0)

    if len(returns) >= 6:
        prior_returns = returns[max(0, len(returns) - 21) : -1]
        mean_r = sum(prior_returns) / len(prior_returns)
        var_r = sum((r - mean_r) ** 2 for r in prior_returns) / len(prior_returns)
        std_r = math.sqrt(var_r)
        z_score = ((returns[-1] - mean_r) / std_r) if std_r > 1e-9 else 0.0
    else:
        z_score = 0.0

    # 20-bar average volume ratio
    latest_vol = volumes[-1] if volumes else 0.0
    prior_vols = [v for v in volumes[max(0, len(volumes) - 21) : -1] if v > 0]
    avg_vol = (sum(prior_vols) / len(prior_vols)) if prior_vols else latest_vol
    volume_ratio = (latest_vol / avg_vol) if (avg_vol > 0 and latest_vol > 0) else 1.0

    is_anomaly = bool(abs(z_score) >= 2.0 or volume_ratio >= 2.0)
    sparkline = [round(v, 4) for v in closes[-14:]]
    as_of_ts = int(clean.index[-1].timestamp())

    return {
        "symbol": symbol,
        "displaySymbol": display_symbol,
        "name": name,
        "assetType": asset_type,
        "currency": currency,
        "price": round(latest_close, 6),
        "changePct": round(change_pct, 2),
        "sparkline": sparkline,
        "zScore": round(z_score, 2),
        "volumeRatio": round(volume_ratio, 2),
        "isAnomaly": is_anomaly,
        "isLagged": apply_sebi_lag,
        "isDelayed30d": apply_sebi_lag,
        "asOfDate": _utc_date_str(as_of_ts),
    }


def _extract_ticker_subdf(batch_df: pd.DataFrame, ticker: str, total_tickers: int) -> pd.DataFrame:
    if batch_df is None or batch_df.empty:
        return pd.DataFrame()
    if isinstance(batch_df.columns, pd.MultiIndex):
        lvl0 = set(batch_df.columns.get_level_values(0))
        if ticker in lvl0:
            return batch_df[ticker].copy()
        lvl1 = set(batch_df.columns.get_level_values(1))
        if ticker in lvl1:
            return batch_df.xs(ticker, axis=1, level=1).copy()
        return pd.DataFrame()
    if total_tickers == 1:
        return batch_df.copy()
    return pd.DataFrame()


def _compute_card_stats_from_bars(
    bars: list[dict[str, Any]],
    *,
    symbol: str,
    display_symbol: str,
    name: str,
    asset_type: str,
    currency: str,
    apply_sebi_lag: bool = False,
) -> Optional[dict[str, Any]]:
    """Compute card metrics from validated OHLCV bars (used when falling back to market_provider)."""
    filtered = apply_india_30d_lag(bars, symbol) if apply_sebi_lag else list(bars)
    if not filtered:
        return None
    closes = [float(b["close"]) for b in filtered if float(b.get("close", 0)) > 0]
    volumes = [max(0.0, float(b.get("volume", 0.0))) for b in filtered]
    if not closes:
        return None

    latest_close = closes[-1]
    prev_close = closes[-2] if len(closes) >= 2 else latest_close
    change_pct = ((latest_close - prev_close) / prev_close * 100.0) if prev_close > 0 else 0.0

    returns = [
        (closes[i] - closes[i - 1]) / closes[i - 1] * 100.0
        for i in range(1, len(closes))
        if closes[i - 1] > 0
    ]
    if len(returns) >= 6:
        prior_returns = returns[max(0, len(returns) - 21) : -1]
        mean_r = sum(prior_returns) / len(prior_returns)
        var_r = sum((r - mean_r) ** 2 for r in prior_returns) / len(prior_returns)
        std_r = math.sqrt(var_r)
        z_score = ((returns[-1] - mean_r) / std_r) if std_r > 1e-9 else 0.0
    else:
        z_score = 0.0

    latest_vol = volumes[-1] if volumes else 0.0
    prior_vols = [v for v in volumes[max(0, len(volumes) - 21) : -1] if v > 0]
    avg_vol = (sum(prior_vols) / len(prior_vols)) if prior_vols else latest_vol
    volume_ratio = (latest_vol / avg_vol) if (avg_vol > 0 and latest_vol > 0) else 1.0
    is_anomaly = bool(abs(z_score) >= 2.0 or volume_ratio >= 2.0)

    return {
        "symbol": symbol,
        "displaySymbol": display_symbol,
        "name": name,
        "assetType": asset_type,
        "currency": currency,
        "price": round(latest_close, 6),
        "changePct": round(change_pct, 2),
        "sparkline": [round(v, 4) for v in closes[-14:]],
        "zScore": round(z_score, 2),
        "volumeRatio": round(volume_ratio, 2),
        "isAnomaly": is_anomaly,
        "isLagged": apply_sebi_lag,
        "isDelayed30d": apply_sebi_lag,
        "asOfDate": _utc_date_str(int(filtered[-1]["time"])),
    }


def _fetch_batched_equities(
    items: list[tuple[str, str]],
    *,
    period: str,
    asset_type: str,
    currency: str,
    apply_sebi_lag: bool,
) -> list[dict[str, Any]]:
    if not items:
        return []
    tickers = [sym for sym, _ in items]
    yf_breaker = CIRCUIT_BREAKERS.get("yfinance")
    batch_df = pd.DataFrame()
    if yf_breaker.allow_request():
        try:
            batch_df = run_yfinance_bounded(
                lambda: yf.download(
                    tickers=tickers,
                    period=period,
                    interval="1d",
                    group_by="ticker",
                    auto_adjust=False,
                    progress=False,
                    threads=True,
                ),
                timeout_sec=12.0,
            )
            if batch_df is not None and not batch_df.empty:
                yf_breaker.record_success()
            else:
                yf_breaker.record_failure("empty batch download")
        except Exception as exc:
            yf_breaker.record_failure(str(exc))
            batch_df = pd.DataFrame()

    cards: list[dict[str, Any]] = []
    for sym, name in items:
        sub = _extract_ticker_subdf(batch_df, sym, len(tickers))
        card = _compute_card_stats_from_df(
            sub,
            symbol=sym,
            display_symbol=sym,
            name=name,
            asset_type=asset_type,
            currency=currency,
            apply_sebi_lag=apply_sebi_lag,
        )
        if not card:
            # Fallback to reliable per-symbol provider waterfall (Yahoo v8 / optional keyed)
            try:
                res = fetch_candles_reliable(sym, "1d")
                card = _compute_card_stats_from_bars(
                    res["candles"],
                    symbol=sym,
                    display_symbol=sym,
                    name=name,
                    asset_type=asset_type,
                    currency=currency,
                    apply_sebi_lag=apply_sebi_lag,
                )
            except Exception as exc:
                logger.warning("home_feed: fallback candle fetch failed for %s: %s", sym, type(exc).__name__)
                card = None
        if card:
            cards.append(card)
    return cards


def _fetch_binance_daily_series_light(sym: str) -> list[dict[str, Any]]:
    """Reuse cached 1d candles if present, else fetch lightweight 30-day daily klines from Binance."""
    cached = get_cached(sym, "1d", allow_stale=False)
    if cached is not None and cached[0].get("candles"):
        return cached[0]["candles"][-30:]

    params = {"symbol": sym, "interval": "1d", "limit": 30}
    with httpx.Client(timeout=8.0, headers={"User-Agent": "WhyTheDip/3.1"}) as client:
        for url in BINANCE_SPOT_ENDPOINTS:
            try:
                resp = client.get(url, params=params)
                if resp.status_code == 200:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        return [
                            {
                                "time": int(r[0] // 1000),
                                "close": float(r[4]),
                                "volume": float(r[5]),
                            }
                            for r in rows
                        ]
            except Exception as exc:
                logger.debug("home_feed: binance daily klines mirror failed for %s: %s", binance_symbol, type(exc).__name__)
                continue
    return []


def _fetch_home_crypto() -> list[dict[str, Any]]:
    symbols = [sym for sym, _, _ in HOME_CRYPTO]
    ticker_map: dict[str, dict[str, Any]] = {}

    # 1. Single batched 24h ticker call (circuit-breaker protected across Binance mirrors)
    symbols_param = json.dumps(symbols, separators=(",", ":"))
    mirror_pairs = (
        ("binance_vision", BINANCE_TICKER_24HR_ENDPOINTS[0]),
        ("binance_com", BINANCE_TICKER_24HR_ENDPOINTS[1]),
    )
    with httpx.Client(timeout=8.0, headers={"User-Agent": "WhyTheDip/3.1"}) as client:
        for provider_name, url in mirror_pairs:
            br = CIRCUIT_BREAKERS.get(provider_name)
            if not br.allow_request():
                continue
            try:
                resp = client.get(url, params={"symbols": symbols_param})
                if resp.status_code == 200:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        for row in rows:
                            s = str(row.get("symbol") or "").upper()
                            if s:
                                ticker_map[s] = row
                        br.record_success()
                        break
                br.record_failure(f"HTTP {resp.status_code}")
            except Exception as exc:
                br.record_failure(str(exc))
                continue

    # 2. Lightweight 14–30d daily sparkline & Z-score fetch concurrently (reusing SQLite cache)
    daily_by_sym: dict[str, list[dict[str, Any]]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = {sym: pool.submit(_fetch_binance_daily_series_light, sym) for sym in symbols}
        for sym, fut in futs.items():
            try:
                daily_by_sym[sym] = fut.result(timeout=8.0)
            except Exception as exc:
                logger.warning("home_feed: crypto daily series timed out/failed for %s: %s", sym, type(exc).__name__)
                daily_by_sym[sym] = []

    cards: list[dict[str, Any]] = []
    for sym, disp, name in HOME_CRYPTO:
        t_row = ticker_map.get(sym)
        bars = daily_by_sym.get(sym) or []

        if t_row:
            price = float(t_row.get("lastPrice") or 0.0)
            change_pct = float(t_row.get("priceChangePercent") or 0.0)
            vol_24h = float(t_row.get("quoteVolume") or 0.0)
        elif bars:
            price = float(bars[-1]["close"])
            prev = float(bars[-2]["close"]) if len(bars) >= 2 else price
            change_pct = ((price - prev) / prev * 100.0) if prev > 0 else 0.0
            vol_24h = 0.0
        else:
            continue

        if price <= 0:
            continue

        closes = [float(b["close"]) for b in bars if float(b.get("close", 0)) > 0]
        vols = [float(b.get("volume", 0)) for b in bars]
        sparkline = [round(v, 4) for v in closes[-14:]] if closes else [round(price, 4)]

        returns = [
            (closes[i] - closes[i - 1]) / closes[i - 1] * 100.0
            for i in range(1, len(closes))
            if closes[i - 1] > 0
        ]
        if len(returns) >= 6:
            prior_r = returns[max(0, len(returns) - 21) : -1]
            mean_r = sum(prior_r) / len(prior_r)
            std_r = math.sqrt(sum((r - mean_r) ** 2 for r in prior_r) / len(prior_r))
            z_score = ((returns[-1] - mean_r) / std_r) if std_r > 1e-9 else 0.0
        else:
            z_score = 0.0

        latest_vol = vols[-1] if vols else 0.0
        prior_v = [v for v in vols[max(0, len(vols) - 21) : -1] if v > 0]
        avg_v = (sum(prior_v) / len(prior_v)) if prior_v else latest_vol
        volume_ratio = (latest_vol / avg_v) if (avg_v > 0 and latest_vol > 0) else 1.0
        is_anomaly = bool(abs(z_score) >= 2.0 or volume_ratio >= 2.0)

        cards.append(
            {
                "symbol": sym,
                "displaySymbol": disp,
                "name": name,
                "assetType": "CRYPTO",
                "currency": "$",
                "price": round(price, 6),
                "changePct": round(change_pct, 2),
                "sparkline": sparkline,
                "zScore": round(z_score, 2),
                "volumeRatio": round(volume_ratio, 2),
                "isAnomaly": is_anomaly,
                "isLagged": False,
                "isDelayed30d": False,
                "volume24h": round(vol_24h, 2) if vol_24h > 0 else None,
                "asOfDate": _utc_date_str(int(time.time())),
            }
        )

    return cards


def _build_dex_sparkline_from_changes(price: float, price_change: dict[str, Any]) -> list[float]:
    """Build a 5-point relative trajectory from DexScreener's real h24/h6/h1/m5 % changes."""
    if price <= 0:
        return []
    pts: list[float] = []
    for key in ("h24", "h6", "h1", "m5"):
        raw = price_change.get(key)
        try:
            pct = float(raw)
            denom = 1.0 + (pct / 100.0)
            if denom > 0.05:
                pts.append(round(price / denom, 8))
        except (TypeError, ValueError):
            pass
    pts.append(round(price, 8))
    return pts if len(pts) >= 2 else [round(price, 8), round(price, 8)]


def _fetch_trending_dex() -> list[dict[str, Any]]:
    """Fetch top 6 liquid trending on-chain pools via DexScreener ONLY (ZERO GeckoTerminal calls)."""
    ds_breaker = CIRCUIT_BREAKERS.get("dexscreener")
    if not ds_breaker.allow_request():
        return []
    try:
        with httpx.Client(timeout=12.0, headers=DEXSCREENER_HEADERS) as client:
            boosts_resp = client.get("https://api.dexscreener.com/token-boosts/top/v1")
            if boosts_resp.status_code != 200:
                ds_breaker.record_failure(f"HTTP {boosts_resp.status_code}")
                return []
            boosts = boosts_resp.json()
            if not isinstance(boosts, list):
                ds_breaker.record_failure("invalid boosts json")
                return []

            # Group unique (chainId, tokenAddress) entries by chainId
            by_chain: dict[str, list[str]] = {}
            seen_pairs: set[tuple[str, str]] = set()
            for entry in boosts:
                if not isinstance(entry, dict):
                    continue
                chain_id = str(entry.get("chainId") or "").strip().lower()
                token_addr = str(entry.get("tokenAddress") or "").strip()
                if not chain_id or not token_addr or chain_id not in DEXSCREENER_TO_GECKO_CHAIN:
                    continue
                key = (chain_id, token_addr)
                if key in seen_pairs:
                    continue
                seen_pairs.add(key)
                bucket = by_chain.setdefault(chain_id, [])
                if len(bucket) < 20:
                    bucket.append(token_addr)

            # Hydrate top 4 chains in batch via /tokens/v1/{chainId}/{addresses}
            top_chains = sorted(by_chain.items(), key=lambda kv: len(kv[1]), reverse=True)[:4]
            hydrated_pairs: list[dict[str, Any]] = []
            for chain_id, addrs in top_chains:
                try:
                    resp = client.get(
                        f"https://api.dexscreener.com/tokens/v1/{chain_id}/{','.join(addrs)}"
                    )
                    if resp.status_code == 200:
                        rows = resp.json()
                        if isinstance(rows, list):
                            hydrated_pairs.extend(rows)
                except Exception as exc:
                    logger.warning("home_feed: dexscreener token-pairs batch failed for %s: %s", chain_id, type(exc).__name__)
                    continue
        ds_breaker.record_success()
    except Exception as exc:
        ds_breaker.record_failure(str(exc))
        return []

    # Filter out low-liquidity / zero-volume junk, deduplicate by base token, rank by 24h volume
    candidates: list[tuple[float, dict[str, Any]]] = []
    for pair in hydrated_pairs:
        if not isinstance(pair, dict):
            continue
        chain_id = str(pair.get("chainId") or "").strip().lower()
        pair_addr = str(pair.get("pairAddress") or "").strip()
        if not chain_id or not pair_addr or chain_id not in DEXSCREENER_TO_GECKO_CHAIN:
            continue
        liq = float((pair.get("liquidity") or {}).get("usd") or 0.0)
        vol24 = float((pair.get("volume") or {}).get("h24") or 0.0)
        try:
            price = float(pair.get("priceUsd") or 0.0)
        except (TypeError, ValueError):
            price = 0.0
        if liq < 50_000 or vol24 < 25_000 or price <= 0:
            continue
        candidates.append((vol24, pair))

    candidates.sort(key=lambda t: t[0], reverse=True)

    cards: list[dict[str, Any]] = []
    seen_base_tokens: set[str] = set()
    for vol24, pair in candidates:
        base = pair.get("baseToken") or {}
        quote = pair.get("quoteToken") or {}
        base_sym = str(base.get("symbol") or "").strip()
        quote_sym = str(quote.get("symbol") or "USD").strip()
        if not base_sym:
            continue
        base_key = base_sym.upper()
        if base_key in seen_base_tokens:
            continue
        seen_base_tokens.add(base_key)

        chain_id = str(pair.get("chainId") or "").strip().lower()
        gecko_net = DEXSCREENER_TO_GECKO_CHAIN[chain_id]
        pair_addr = str(pair.get("pairAddress") or "").strip()
        dex_id = str(pair.get("dexId") or "").strip()
        net_label = pretty_network(gecko_net)
        dex_label = pretty_dex(dex_id)

        price = float(pair.get("priceUsd") or 0.0)
        liq = float((pair.get("liquidity") or {}).get("usd") or 0.0)
        price_change = pair.get("priceChange") or {}
        try:
            change_24h = float(price_change.get("h24") or 0.0)
        except (TypeError, ValueError):
            change_24h = 0.0

        full_symbol = f"DEX:{gecko_net}:{pair_addr}"
        display_symbol = f"{base_sym}/{quote_sym}"
        display_name = f"{base_sym} • {net_label} ({dex_label})"

        # Prime dex_meta cache so clicking a Trending DEX card needs 0 extra metadata calls
        set_namespace_cached(
            "dex_meta",
            f"{gecko_net}:{pair_addr}",
            {
                "symbol": full_symbol,
                "displaySymbol": display_symbol,
                "baseSymbol": base_sym,
                "baseName": str(base.get("name") or base_sym).strip(),
                "quoteSymbol": quote_sym,
                "dexId": dex_id,
                "dexName": dex_label,
                "chainId": chain_id,
                "network": net_label,
                "name": display_name,
                "liquidityUsd": liq,
                "volume24hUsd": vol24,
                "fdvUsd": float(pair.get("fdv") or 0.0) or None,
                "marketCapUsd": float(pair.get("marketCap") or 0.0) or None,
                "priceUsd": price,
                "currency": "$",
                "assetType": "DEX",
            },
        )

        cards.append(
            {
                "symbol": full_symbol,
                "displaySymbol": display_symbol,
                "name": display_name,
                "assetType": "DEX",
                "currency": "$",
                "price": round(price, 8),
                "changePct": round(change_24h, 2),
                "sparkline": _build_dex_sparkline_from_changes(price, price_change),
                "zScore": 0.0,
                "volumeRatio": 1.0,
                "isAnomaly": abs(change_24h) >= 15.0,
                "isLagged": False,
                "isDelayed30d": False,
                "volume24h": round(vol24, 2),
                "liquidityUsd": round(liq, 2),
                "network": net_label,
                "dexName": dex_label,
                "asOfDate": _utc_date_str(int(time.time())),
            }
        )
        if len(cards) >= 6:
            break

    return cards


def _build_dip_spotlight(
    us_stocks: list[dict[str, Any]],
    india_stocks: list[dict[str, Any]],
    crypto: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Select up to 3 standout statistical movers across US, India, and Crypto."""
    pool = us_stocks + india_stocks + crypto
    if not pool:
        return []

    def _score(item: dict[str, Any]) -> tuple[int, int, float, float]:
        is_anom = 1 if item.get("isAnomaly") else 0
        is_dip = 1 if float(item.get("changePct", 0.0)) < 0 else 0
        abs_z = abs(float(item.get("zScore", 0.0)))
        abs_chg = abs(float(item.get("changePct", 0.0)))
        return (is_anom, is_dip, abs_z, abs_chg)

    ranked = sorted(pool, key=_score, reverse=True)
    spotlight: list[dict[str, Any]] = []
    for item in ranked[:3]:
        chg = float(item.get("changePct", 0.0))
        z = float(item.get("zScore", 0.0))
        vr = float(item.get("volumeRatio", 1.0))
        chg_str = f"{'+' if chg > 0 else ''}{chg:.2f}%"
        z_str = f"{'+' if z > 0 else ''}{z:.1f}σ"
        tag = "anomaly" if item.get("isAnomaly") else "move"
        summary = (
            f"{chg_str} move · {vr:.1f}× volume · {z_str} {tag} — "
            "click to inspect candle anatomy & catalyst"
        )
        spotlight.append({**item, "spotlightSummary": summary})
    return spotlight


def _fetch_all_home_equities() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Fetch US and India equities in ONE bounded yf.download batch with circuit-breaker + Yahoo v8 fallback."""
    all_tickers = [sym for sym, _ in HOME_US_STOCKS] + [sym for sym, _ in HOME_IN_STOCKS]
    yf_breaker = CIRCUIT_BREAKERS.get("yfinance")
    batch_df = pd.DataFrame()
    if yf_breaker.allow_request():
        try:
            batch_df = run_yfinance_bounded(
                lambda: yf.download(
                    tickers=all_tickers,
                    period="3mo",
                    interval="1d",
                    group_by="ticker",
                    auto_adjust=False,
                    progress=False,
                    threads=True,
                ),
                timeout_sec=14.0,
            )
            if batch_df is not None and not batch_df.empty:
                yf_breaker.record_success()
            else:
                yf_breaker.record_failure("empty home equity batch")
        except Exception as exc:
            yf_breaker.record_failure(str(exc))
            batch_df = pd.DataFrame()

    us_cards: list[dict[str, Any]] = []
    for sym, name in HOME_US_STOCKS:
        sub = _extract_ticker_subdf(batch_df, sym, len(all_tickers))
        card = _compute_card_stats_from_df(
            sub,
            symbol=sym,
            display_symbol=sym,
            name=name,
            asset_type="US",
            currency="$",
            apply_sebi_lag=False,
        )
        if not card:
            try:
                res = fetch_candles_reliable(sym, "1d")
                card = _compute_card_stats_from_bars(
                    res["candles"],
                    symbol=sym,
                    display_symbol=sym,
                    name=name,
                    asset_type="US",
                    currency="$",
                    apply_sebi_lag=False,
                )
            except Exception as exc:
                logger.warning("home_feed: US fallback card fetch failed for %s: %s", sym, type(exc).__name__)
                card = None
        if card:
            us_cards.append(card)

    in_cards: list[dict[str, Any]] = []
    for sym, name in HOME_IN_STOCKS:
        sub = _extract_ticker_subdf(batch_df, sym, len(all_tickers))
        card = _compute_card_stats_from_df(
            sub,
            symbol=sym,
            display_symbol=sym,
            name=name,
            asset_type="IN",
            currency="₹",
            apply_sebi_lag=True,
        )
        if not card:
            try:
                res = fetch_candles_reliable(sym, "1d")
                card = _compute_card_stats_from_bars(
                    res["candles"],
                    symbol=sym,
                    display_symbol=sym,
                    name=name,
                    asset_type="IN",
                    currency="₹",
                    apply_sebi_lag=True,
                )
            except Exception as exc:
                logger.warning("home_feed: India fallback card fetch failed for %s: %s", sym, type(exc).__name__)
                card = None
        if card:
            in_cards.append(card)

    return us_cards, in_cards


def get_home_feed() -> dict[str, Any]:
    """Return 5-minute SQLite-cached Home Market Hub payload with isolated per-section fallbacks."""
    cache_key = "v3"
    cached = get_namespace_cached("home", cache_key)
    if cached is not None:
        payload, fetched_at = cached
        return {**payload, "cached": True, "fetchedAt": int(fetched_at)}

    us_stocks: list[dict[str, Any]] = []
    india_stocks: list[dict[str, Any]] = []
    crypto: list[dict[str, Any]] = []
    trending_dex: list[dict[str, Any]] = []

    def _safe_equities() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        try:
            return _fetch_all_home_equities()
        except Exception as exc:
            logger.warning("home_feed: equities group fetch failed: %s", type(exc).__name__)
            return [], []

    def _safe_crypto() -> list[dict[str, Any]]:
        try:
            return _fetch_home_crypto()
        except Exception as exc:
            logger.warning("home_feed: crypto group fetch failed: %s", type(exc).__name__)
            return []

    def _safe_dex() -> list[dict[str, Any]]:
        try:
            return _fetch_trending_dex()
        except Exception as exc:
            logger.warning("home_feed: trending DEX group fetch failed: %s", type(exc).__name__)
            return []

    with ThreadPoolExecutor(max_workers=3) as executor:
        f_eq = executor.submit(_safe_equities)
        f_cr = executor.submit(_safe_crypto)
        f_dx = executor.submit(_safe_dex)

        us_stocks, india_stocks = f_eq.result()
        crypto = f_cr.result()
        trending_dex = f_dx.result()

    # If upstream feeds failed or timed out, gracefully serve the last cached SQLite snapshot
    if not us_stocks and not crypto and not india_stocks:
        stale_hit = get_namespace_cached("home", cache_key, allow_stale=True)
        if stale_hit is not None:
            stale_payload, stale_ts = stale_hit
            return {
                **stale_payload,
                "cached": True,
                "stale": True,
                "staleReason": STALE_REASON,
                "fetchedAt": _utc_iso_str(stale_ts),
            }
        raise RuntimeError(
            "Market data feed is temporarily unavailable. Please try again shortly."
        )

    dip_spotlight = _build_dip_spotlight(us_stocks, india_stocks, crypto)

    payload = {
        "usStocks": us_stocks,
        "indiaStocks": india_stocks,
        "crypto": crypto,
        "trendingDex": trending_dex,
        "dipSpotlight": dip_spotlight,
        "indiaLagNote": SEBI_LAG_NOTE,
    }

    # Only persist full 5m cache when all 4 sections are populated so transient glitches auto-heal
    if us_stocks and india_stocks and crypto and trending_dex:
        fetched_at = set_namespace_cached("home", cache_key, payload)
    else:
        fetched_at = time.time()
    return {
        **payload,
        "cached": False,
        "stale": False,
        "fetchedAt": _utc_iso_str(fetched_at),
    }


def get_batch_quotes(symbols: list[str]) -> list[dict[str, Any]]:
    """Fetch lightweight card summaries for up to 15 user-pinned symbols (cache-first, 3m TTL)."""
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in symbols[:15]:
        if not raw or not raw.strip():
            continue
        norm = normalize_symbol(raw)
        if norm not in seen:
            seen.add(norm)
            cleaned.append(norm)

    if not cleaned:
        return []

    results_by_sym: dict[str, dict[str, Any]] = {}

    # 1. Check existing cached Home feed first (instant hit for popular tickers)
    home_hit = get_namespace_cached("home", "v3")
    if home_hit is not None:
        hp = home_hit[0]
        for group in ("usStocks", "indiaStocks", "crypto", "trendingDex"):
            for card in hp.get(group) or []:
                s = normalize_symbol(card["symbol"])
                if s in seen and s not in results_by_sym:
                    results_by_sym[s] = card

    # 2. Check individual quotes cache (3m TTL)
    missing: list[str] = []
    for sym in cleaned:
        if sym in results_by_sym:
            continue
        q_hit = get_namespace_cached("quotes", sym)
        if q_hit is not None:
            cached_card = dict(q_hit[0])
            if "isDelayed30d" not in cached_card:
                cached_card["isDelayed30d"] = bool(
                    cached_card.get("isLagged") or is_indian_equity(sym)
                )
            results_by_sym[sym] = cached_card
        else:
            missing.append(sym)

    # 3. Fetch any remaining symbols by asset class
    dex_missing = [s for s in missing if is_dex_symbol(s)]
    crypto_missing = [s for s in missing if is_crypto_symbol(s)]
    us_missing = [s for s in missing if not is_dex_symbol(s) and not is_crypto_symbol(s) and not is_indian_equity(s)]
    in_missing = [s for s in missing if is_indian_equity(s)]

    # 3a. DEX symbols via DexScreener /latest/dex/pairs
    for sym in dex_missing:
        try:
            net, addr = parse_dex_symbol(sym)
            pair_info = fetch_dexscreener_pair(net, addr)
            if not pair_info or not pair_info.get("priceUsd"):
                continue
            price_val = float(pair_info["priceUsd"])
            cached_1d = get_cached(sym, "1d", allow_stale=True)
            change_pct = 0.0
            if cached_1d is not None and cached_1d[0].get("candles"):
                c_bars = cached_1d[0]["candles"]
                sparkline = [round(float(c["close"]), 8) for c in c_bars[-14:]]
                if len(c_bars) >= 2 and float(c_bars[-2]["close"]) > 0:
                    change_pct = (
                        (float(c_bars[-1]["close"]) - float(c_bars[-2]["close"]))
                        / float(c_bars[-2]["close"])
                        * 100.0
                    )
            else:
                raw_pc = pair_info.get("priceChange") or {}
                try:
                    change_pct = float(raw_pc.get("h24") or pair_info.get("priceChange24h") or 0.0)
                except (TypeError, ValueError):
                    change_pct = 0.0
                sparkline = _build_dex_sparkline_from_changes(price_val, raw_pc)
                if len(sparkline) < 2:
                    denom = 1.0 + (change_pct / 100.0)
                    open24h = price_val / denom if denom > 0.05 else price_val
                    sparkline = [round(open24h, 8), round(price_val, 8)]
            card = {
                "symbol": sym,
                "displaySymbol": pair_info["displaySymbol"],
                "name": pair_info["name"],
                "assetType": "DEX",
                "currency": "$",
                "price": round(price_val, 8),
                "changePct": round(change_pct, 2),
                "sparkline": sparkline,
                "zScore": 0.0,
                "volumeRatio": 1.0,
                "isAnomaly": False,
                "isLagged": False,
                "isDelayed30d": False,
                "volume24h": pair_info.get("volume24hUsd"),
                "liquidityUsd": pair_info.get("liquidityUsd"),
                "network": pair_info.get("network"),
                "dexName": pair_info.get("dexName"),
                "asOfDate": _utc_date_str(int(time.time())),
            }
            set_namespace_cached("quotes", sym, card)
            results_by_sym[sym] = card
        except Exception as exc:
            logger.warning("home_feed: DEX quote fetch failed for %s: %s", sym, type(exc).__name__)
            continue

    # 3b. Crypto symbols via Binance
    for sym in crypto_missing:
        try:
            meta = detect_symbol_meta(sym)
            b_sym = f"{sym[:-4]}USDT" if sym.endswith("-USD") else sym
            bars = _fetch_binance_daily_series_light(b_sym)
            if not bars:
                continue
            closes = [float(b["close"]) for b in bars if float(b.get("close", 0)) > 0]
            price = closes[-1]
            prev = closes[-2] if len(closes) >= 2 else price
            chg = ((price - prev) / prev * 100.0) if prev > 0 else 0.0
            card = {
                "symbol": sym,
                "displaySymbol": meta.get("displaySymbol", sym),
                "name": meta["name"],
                "assetType": "CRYPTO",
                "currency": "$",
                "price": round(price, 6),
                "changePct": round(chg, 2),
                "sparkline": [round(v, 6) for v in closes[-14:]],
                "zScore": 0.0,
                "volumeRatio": 1.0,
                "isAnomaly": False,
                "isLagged": False,
                "isDelayed30d": False,
                "asOfDate": _utc_date_str(int(time.time())),
            }
            set_namespace_cached("quotes", sym, card)
            results_by_sym[sym] = card
        except Exception as exc:
            logger.warning("home_feed: crypto quote fetch failed for %s: %s", sym, type(exc).__name__)
            continue

    # 3c. US stocks batched via yfinance
    if us_missing:
        try:
            us_items = [(s, detect_symbol_meta(s)["name"]) for s in us_missing]
            for card in _fetch_batched_equities(
                us_items, period="2mo", asset_type="US", currency="$", apply_sebi_lag=False
            ):
                set_namespace_cached("quotes", card["symbol"], card)
                results_by_sym[card["symbol"]] = card
        except Exception as exc:
            logger.warning("home_feed: US batch quotes failed: %s", type(exc).__name__)

    # 3d. Indian stocks batched via yfinance with strict 30-day SEBI lag
    if in_missing:
        try:
            in_items = [(s, detect_symbol_meta(s)["name"]) for s in in_missing]
            for card in _fetch_batched_equities(
                in_items, period="3mo", asset_type="IN", currency="₹", apply_sebi_lag=True
            ):
                set_namespace_cached("quotes", card["symbol"], card)
                results_by_sym[card["symbol"]] = card
        except Exception as exc:
            logger.warning("home_feed: India batch quotes failed: %s", type(exc).__name__)

    # 4. Stale SQLite fallback for any symbol whose live fetch failed
    for sym in cleaned:
        if sym in results_by_sym:
            continue
        stale_q = get_namespace_cached("quotes", sym, allow_stale=True)
        if stale_q is not None:
            card = dict(stale_q[0])
            card["stale"] = True
            card["fetchedAt"] = _utc_iso_str(stale_q[1])
            results_by_sym[sym] = card

    return [results_by_sym[s] for s in cleaned if s in results_by_sym]
