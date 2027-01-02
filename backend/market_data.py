"""Universal market data & search engine for WhyTheDip (v2.1 — DexScreener + Protected GeckoTerminal).

- Universal Search: Curated presets + yfinance live Stock/ETF search + DexScreener public search (300 req/min)
- DEX Pool Metadata: DexScreener /latest/dex/pairs/{chainId}/{pairAddress} (ZERO GeckoTerminal calls)
- DEX OHLCV Candles: GeckoTerminal V2 strictly reserved for OHLCV with:
  1. Thread-safe 2.2s pacing lock + in-flight request deduplication
  2. Cache-first local Pandas resampling (e.g. 1d -> 1w with 0 extra API calls)
  3. Graceful HTTP 429 retry (capped 4s) -> Stale SQLite cache -> Binance Spot/Futures fallback via baseToken.symbol
  4. Clean DexRateLimitError (HTTP 429) if all fallbacks fail
- Equities: yfinance with SEBI 30-day educational lag safeguard for Indian (.NS / .BO) tickers
Zero API keys required.
"""

from __future__ import annotations

import logging
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait
from typing import Any, Optional

logger = logging.getLogger(__name__)

import httpx
import pandas as pd
import yfinance as yf

from cache import get_cached, get_namespace_cached, set_cached, set_namespace_cached
from india_lag import (
    SEBI_LAG_DAYS,
    SEBI_LAG_NOTE,
    apply_india_30d_lag,
    is_india_symbol,
)

VALID_INTERVALS: tuple[str, ...] = ("1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w")
VALID_RANGES: tuple[str, ...] = ("1H", "4H", "1D", "1W", "1M", "1Y", "ALL")
SHORT_INTRADAY_INTERVALS: tuple[str, ...] = ("1m", "5m", "15m", "30m")

YFINANCE_LOOKBACK: dict[str, tuple[str, str]] = {
    "1m": ("5d", "1m"),
    "5m": ("30d", "5m"),
    "15m": ("30d", "15m"),
    "30m": ("30d", "30m"),
    "1h": ("6mo", "1h"),
    "4h": ("6mo", "1h"),  # fetched as 1h then resampled cleanly to 4h
    "1d": ("2y", "1d"),
    "1w": ("5y", "1wk"),
}

BINANCE_SPOT_ENDPOINTS: tuple[str, ...] = (
    "https://api.binance.com/api/v3/klines",
    "https://data-api.binance.vision/api/v3/klines",
)
BINANCE_FUTURES_ENDPOINT = "https://fapi.binance.com/fapi/v1/klines"

DEXSCREENER_API_BASE = "https://api.dexscreener.com/latest/dex"
DEXSCREENER_HEADERS = {
    "Accept": "application/json",
    "User-Agent": "WhyTheDip/2.1",
}

GECKO_API_BASE = "https://api.geckoterminal.com/api/v2"
GECKO_HEADERS = {
    "Accept": "application/json;version=20230203",
    "User-Agent": "WhyTheDip/2.1",
}

# Bidirectional chain slug mapping: DexScreener chainId <-> GeckoTerminal network
DEXSCREENER_TO_GECKO_CHAIN: dict[str, str] = {
    "bsc": "bsc",
    "ethereum": "eth",
    "solana": "solana",
    "base": "base",
    "arbitrum": "arbitrum",
    "polygon": "polygon_pos",
    "avalanche": "avax",
    "optimism": "optimism",
    "ton": "ton",
    "sui": "sui-network",
    "fantom": "ftm",
    "linea": "linea",
    "blast": "blast",
    "scroll": "scroll",
    "mantle": "mantle",
    "cronos": "cro",
    "sei": "sei-evm",
    "sonic": "sonic",
    "hyperliquid": "hyperevm",
}

GECKO_TO_DEXSCREENER_CHAIN: dict[str, str] = {
    gecko: ds for ds, gecko in DEXSCREENER_TO_GECKO_CHAIN.items()
}

# GeckoTerminal pacing lock + in-flight deduplication (protects ~10 req/min public limit)
GECKO_MIN_SPACING_SEC = 2.2
_GECKO_PACE_LOCK = threading.Lock()
_GECKO_LAST_CALL_MONO = 0.0

_GECKO_INFLIGHT_LOCK = threading.Lock()
_GECKO_INFLIGHT_EVENTS: dict[str, threading.Event] = {}
_GECKO_INFLIGHT_RESULTS: dict[str, tuple[Any, Optional[Exception]]] = {}

FRIENDLY_DEX_429_MSG = (
    "DEX public feed is briefly rate-limited. Wait ~10 seconds and click Try Again, "
    "or switch to a CEX pair / stock."
)


class DexRateLimitError(RuntimeError):
    """Raised when GeckoTerminal returns HTTP 429 and all fallbacks are exhausted."""


POPULAR_TICKERS: list[dict[str, Any]] = [
    # US Equities
    {"symbol": "NVDA", "displaySymbol": "NVDA", "name": "NVIDIA Corp.", "currency": "$", "assetType": "US"},
    {"symbol": "AAPL", "displaySymbol": "AAPL", "name": "Apple Inc.", "currency": "$", "assetType": "US"},
    {"symbol": "TSLA", "displaySymbol": "TSLA", "name": "Tesla Inc.", "currency": "$", "assetType": "US"},
    {"symbol": "MSFT", "displaySymbol": "MSFT", "name": "Microsoft Corp.", "currency": "$", "assetType": "US"},
    {"symbol": "AMZN", "displaySymbol": "AMZN", "name": "Amazon.com Inc.", "currency": "$", "assetType": "US"},
    {"symbol": "GOOGL", "displaySymbol": "GOOGL", "name": "Alphabet Inc.", "currency": "$", "assetType": "US"},
    {"symbol": "META", "displaySymbol": "META", "name": "Meta Platforms Inc.", "currency": "$", "assetType": "US"},
    {"symbol": "SPY", "displaySymbol": "SPY", "name": "SPDR S&P 500 ETF", "currency": "$", "assetType": "US"},
    # Indian NSE Equities
    {"symbol": "RELIANCE.NS", "displaySymbol": "RELIANCE.NS", "name": "Reliance Industries", "currency": "₹", "assetType": "IN"},
    {"symbol": "TCS.NS", "displaySymbol": "TCS.NS", "name": "Tata Consultancy Services", "currency": "₹", "assetType": "IN"},
    {"symbol": "INFY.NS", "displaySymbol": "INFY.NS", "name": "Infosys Ltd.", "currency": "₹", "assetType": "IN"},
    {"symbol": "ETERNAL.NS", "displaySymbol": "ETERNAL.NS", "name": "Eternal Ltd. (Zomato)", "currency": "₹", "assetType": "IN"},
    {"symbol": "HDFCBANK.NS", "displaySymbol": "HDFCBANK.NS", "name": "HDFC Bank Ltd.", "currency": "₹", "assetType": "IN"},
    {"symbol": "TATAMOTORS.NS", "displaySymbol": "TATAMOTORS.NS", "name": "Tata Motors Ltd.", "currency": "₹", "assetType": "IN"},
    # 24/7 Crypto Pairs
    {"symbol": "BTCUSDT", "displaySymbol": "BTC/USDT", "name": "Bitcoin / Tether (24/7)", "currency": "$", "assetType": "CRYPTO"},
    {"symbol": "ETHUSDT", "displaySymbol": "ETH/USDT", "name": "Ethereum / Tether (24/7)", "currency": "$", "assetType": "CRYPTO"},
    {"symbol": "SOLUSDT", "displaySymbol": "SOL/USDT", "name": "Solana / Tether (24/7)", "currency": "$", "assetType": "CRYPTO"},
    {"symbol": "BNBUSDT", "displaySymbol": "BNB/USDT", "name": "BNB / Tether (24/7)", "currency": "$", "assetType": "CRYPTO"},
]

CATALOG_BY_SYMBOL: dict[str, dict[str, Any]] = {
    item["symbol"].upper(): item for item in POPULAR_TICKERS
}


def normalize_interval(interval: str) -> str:
    norm = interval.strip().lower()
    if norm not in VALID_INTERVALS:
        raise ValueError(
            f"Unsupported interval '{interval}'. Allowed: {', '.join(VALID_INTERVALS)}"
        )
    return norm


def normalize_range(range_key: str) -> str:
    norm = range_key.strip().upper()
    if norm not in VALID_RANGES:
        raise ValueError(
            f"Unsupported range '{range_key}'. Allowed: {', '.join(VALID_RANGES)}"
        )
    return norm


def normalize_symbol(symbol: str) -> str:
    """Normalize symbol while preserving case-sensitive DEX pool addresses (e.g. Solana)."""
    clean = symbol.strip()
    if clean.upper().startswith("DEX:"):
        parts = clean.split(":", 2)
        if len(parts) == 3 and parts[1] and parts[2]:
            raw_chain = parts[1].strip().lower()
            gecko_net = DEXSCREENER_TO_GECKO_CHAIN.get(raw_chain, raw_chain)
            return f"DEX:{gecko_net}:{parts[2].strip()}"
    return clean.upper()


def is_dex_symbol(symbol: str) -> bool:
    clean = symbol.strip()
    if not clean.upper().startswith("DEX:"):
        return False
    parts = clean.split(":", 2)
    return len(parts) == 3 and bool(parts[1].strip()) and bool(parts[2].strip())


def parse_dex_symbol(symbol: str) -> tuple[str, str]:
    parts = symbol.strip().split(":", 2)
    if len(parts) != 3 or not parts[1].strip() or not parts[2].strip():
        raise ValueError(
            f"Invalid DEX symbol format '{symbol}'. Expected DEX:{{network}}:{{pool_address}}"
        )
    raw_chain = parts[1].strip().lower()
    gecko_net = DEXSCREENER_TO_GECKO_CHAIN.get(raw_chain, raw_chain)
    return gecko_net, parts[2].strip()


def is_crypto_symbol(symbol: str) -> bool:
    upper = symbol.strip().upper()
    return upper.endswith("USDT") or upper.endswith("-USD")


def is_indian_equity(symbol: str) -> bool:
    return is_india_symbol(symbol)


def pretty_network(network: str) -> str:
    mapping = {
        "bsc": "BSC",
        "eth": "Ethereum",
        "ethereum": "Ethereum",
        "solana": "Solana",
        "base": "Base",
        "arbitrum": "Arbitrum",
        "polygon_pos": "Polygon",
        "polygon": "Polygon",
        "avax": "Avalanche",
        "avalanche": "Avalanche",
        "optimism": "Optimism",
        "ton": "TON",
        "sui-network": "Sui",
        "sui": "Sui",
    }
    low = network.lower()
    return mapping.get(low, low.upper())


def pretty_dex(dex_id: str) -> str:
    if not dex_id:
        return "DEX"
    low = dex_id.lower()
    for key, label in (
        ("pancakeswap", "PancakeSwap"),
        ("uniswap", "Uniswap"),
        ("raydium", "Raydium"),
        ("orca", "Orca"),
        ("meteora", "Meteora"),
        ("aerodrome", "Aerodrome"),
        ("sushiswap", "SushiSwap"),
        ("quickswap", "QuickSwap"),
        ("camelot", "Camelot"),
        ("pumpswap", "PumpSwap"),
        ("pumpfun", "Pump.fun"),
        ("thena", "Thena"),
        ("biswap", "BiSwap"),
        ("traderjoe", "LFJ"),
    ):
        if key in low:
            return label
    cleaned = re.sub(r"[-_]+", " ", dex_id).strip()
    return cleaned.title()


def _format_compact_usd(val: float) -> str:
    if val >= 1_000_000_000:
        return f"${val / 1_000_000_000:.2f}B"
    if val >= 1_000_000:
        return f"${val / 1_000_000:.2f}M"
    if val >= 1_000:
        return f"${val / 1_000:.0f}K"
    return f"${val:.0f}"


def fetch_dexscreener_pair(network: str, pool_address: str) -> Optional[dict[str, Any]]:
    """Fetch DEX pool metadata from DexScreener (300 req/min free, 1h SQLite cached)."""
    gecko_net = DEXSCREENER_TO_GECKO_CHAIN.get(network.lower(), network.lower())
    ds_chain = GECKO_TO_DEXSCREENER_CHAIN.get(gecko_net, gecko_net)
    cache_key = f"{gecko_net}:{pool_address}"

    cached = get_namespace_cached("dex_meta", cache_key)
    if cached is not None:
        return cached[0]

    url = f"{DEXSCREENER_API_BASE}/pairs/{ds_chain}/{pool_address}"
    try:
        with httpx.Client(timeout=6.0, headers=DEXSCREENER_HEADERS) as client:
            resp = client.get(url)
            if resp.status_code != 200:
                return None
            body = resp.json()
    except Exception as exc:
        logger.warning("market_data: dexscreener pair lookup failed for %s/%s: %s", chain_id, pair_address[:10], type(exc).__name__)
        return None

    pair = body.get("pair")
    if not pair:
        pairs = body.get("pairs") or []
        pair = pairs[0] if pairs else None
    if not isinstance(pair, dict):
        return None

    base = pair.get("baseToken") or {}
    quote = pair.get("quoteToken") or {}
    base_sym = str(base.get("symbol") or "").strip()
    base_name = str(base.get("name") or base_sym).strip()
    quote_sym = str(quote.get("symbol") or "USD").strip()
    dex_id = str(pair.get("dexId") or "").strip()
    dex_label = pretty_dex(dex_id)
    net_label = pretty_network(gecko_net)

    liq_usd = float((pair.get("liquidity") or {}).get("usd") or 0.0) or None
    vol_24h = float((pair.get("volume") or {}).get("h24") or 0.0) or None
    fdv_usd = float(pair.get("fdv") or 0.0) or None
    mc_usd = float(pair.get("marketCap") or 0.0) or None
    try:
        price_usd = float(pair.get("priceUsd") or 0.0) or None
    except (TypeError, ValueError):
        price_usd = None

    display_symbol = f"{base_sym}/{quote_sym}" if base_sym else f"DEX/{pool_address[:6]}"
    info = {
        "symbol": f"DEX:{gecko_net}:{pool_address}",
        "displaySymbol": display_symbol,
        "baseSymbol": base_sym,
        "baseName": base_name,
        "quoteSymbol": quote_sym,
        "dexId": dex_id,
        "dexName": dex_label,
        "chainId": ds_chain,
        "network": net_label,
        "name": f"{base_sym or display_symbol} • {net_label} ({dex_label})",
        "liquidityUsd": liq_usd,
        "volume24hUsd": vol_24h,
        "fdvUsd": fdv_usd,
        "marketCapUsd": mc_usd,
        "priceUsd": price_usd,
        "currency": "$",
        "assetType": "DEX",
    }
    set_namespace_cached("dex_meta", cache_key, info)
    return info


def detect_symbol_meta(symbol: str) -> dict[str, Any]:
    """Infer symbol metadata (using cached/live DexScreener details for DEX pools when available)."""
    norm = normalize_symbol(symbol)
    if norm.upper() in CATALOG_BY_SYMBOL:
        return dict(CATALOG_BY_SYMBOL[norm.upper()])

    if is_dex_symbol(norm):
        network, pool_addr = parse_dex_symbol(norm)
        ds_info = fetch_dexscreener_pair(network, pool_addr)
        if ds_info:
            return dict(ds_info)
        short_addr = f"{pool_addr[:6]}…{pool_addr[-4:]}" if len(pool_addr) > 12 else pool_addr
        net_label = pretty_network(network)
        return {
            "symbol": norm,
            "displaySymbol": f"DEX/{short_addr}",
            "name": f"On-Chain Pool • {net_label}",
            "currency": "$",
            "assetType": "DEX",
            "network": net_label,
        }

    if is_crypto_symbol(norm):
        base = norm[:-4]
        quote = "USDT" if norm.endswith("USDT") else "USD"
        return {
            "symbol": norm,
            "displaySymbol": f"{base}/{quote}",
            "name": f"{base} / {quote} (Crypto)",
            "currency": "$",
            "assetType": "CRYPTO",
        }

    if is_indian_equity(norm):
        base = norm.rsplit(".", 1)[0]
        return {
            "symbol": norm,
            "displaySymbol": norm,
            "name": f"{base} (India)",
            "currency": "₹",
            "assetType": "IN",
        }

    return {
        "symbol": norm,
        "displaySymbol": norm,
        "name": norm,
        "currency": "$",
        "assetType": "US",
    }


def _search_yfinance_quotes(query: str) -> list[dict[str, Any]]:
    """Live Stock/ETF autocomplete via yfinance Search."""
    results: list[dict[str, Any]] = []
    try:
        search = yf.Search(query, max_results=6)
        quotes = getattr(search, "quotes", None) or []
    except Exception as exc:
        logger.warning("market_data: yfinance search failed for %r: %s", query, type(exc).__name__)
        return results

    allowed_types = {"EQUITY", "ETF", "INDEX", "CRYPTOCURRENCY", "MUTUALFUND"}
    for q in quotes:
        if not isinstance(q, dict):
            continue
        sym = str(q.get("symbol") or "").strip().upper()
        if not sym:
            continue
        qtype = str(q.get("quoteType") or "").upper()
        if qtype and qtype not in allowed_types:
            continue

        name = str(q.get("shortname") or q.get("longname") or sym).strip()
        exchange = str(q.get("exchDisp") or q.get("exchange") or "").strip()

        if is_indian_equity(sym):
            asset_type = "IN"
            currency = "₹"
        elif qtype == "CRYPTOCURRENCY" or is_crypto_symbol(sym):
            asset_type = "CRYPTO"
            currency = "$"
        else:
            asset_type = "US"
            currency = "$"

        display_name = f"{name} · {exchange}" if exchange and exchange not in name else name
        results.append(
            {
                "symbol": sym,
                "displaySymbol": sym,
                "name": display_name,
                "currency": currency,
                "assetType": asset_type,
                "source": "yfinance",
            }
        )
        if len(results) >= 6:
            break

    return results


def _search_dexscreener_pools(query: str, limit: int = 3) -> list[dict[str, Any]]:
    """Live on-chain DEX pool search via DexScreener public API (300 req/min, ZERO GeckoTerminal calls)."""
    results: list[dict[str, Any]] = []
    try:
        with httpx.Client(timeout=5.0, headers=DEXSCREENER_HEADERS) as client:
            resp = client.get(
                f"{DEXSCREENER_API_BASE}/search",
                params={"q": query},
            )
            if resp.status_code != 200:
                return results
            body = resp.json()
    except Exception as exc:
        logger.warning("market_data: dexscreener search failed for %r: %s", query, type(exc).__name__)
        return results

    raw_pairs = body.get("pairs") or []
    scored_pairs: list[tuple[float, float, dict[str, Any]]] = []
    for pair in raw_pairs:
        if not isinstance(pair, dict):
            continue
        chain_id = str(pair.get("chainId") or "").strip().lower()
        pair_addr = str(pair.get("pairAddress") or "").strip()
        if not chain_id or not pair_addr:
            continue
        liq = float((pair.get("liquidity") or {}).get("usd") or 0.0)
        vol24 = float((pair.get("volume") or {}).get("h24") or 0.0)
        scored_pairs.append((liq, vol24, pair))

    # Rank by real 24h trading volume first (filters out fake-liquidity $0-volume scam pools), then liquidity
    scored_pairs.sort(key=lambda t: (t[1], t[0]), reverse=True)

    seen_symbols: set[str] = set()
    for liq, vol24, pair in scored_pairs:
        chain_id = str(pair.get("chainId") or "").strip().lower()
        gecko_net = DEXSCREENER_TO_GECKO_CHAIN.get(chain_id, chain_id)
        pair_addr = str(pair.get("pairAddress") or "").strip()
        full_symbol = f"DEX:{gecko_net}:{pair_addr}"
        if full_symbol in seen_symbols:
            continue
        seen_symbols.add(full_symbol)

        base = pair.get("baseToken") or {}
        quote = pair.get("quoteToken") or {}
        base_sym = str(base.get("symbol") or "").strip()
        base_name = str(base.get("name") or base_sym).strip()
        quote_sym = str(quote.get("symbol") or "USD").strip()
        if not base_sym:
            continue

        dex_id = str(pair.get("dexId") or "").strip()
        net_label = pretty_network(gecko_net)
        dex_label = pretty_dex(dex_id)
        display_symbol = f"{base_sym}/{quote_sym}"
        liq_suffix = f" · {_format_compact_usd(liq)} liq" if liq >= 1000 else ""

        # Prime dex_meta cache directly from search results so subsequent /candles & /dossier need 0 extra calls!
        set_namespace_cached(
            "dex_meta",
            f"{gecko_net}:{pair_addr}",
            {
                "symbol": full_symbol,
                "displaySymbol": display_symbol,
                "baseSymbol": base_sym,
                "baseName": base_name,
                "quoteSymbol": quote_sym,
                "dexId": dex_id,
                "dexName": dex_label,
                "chainId": chain_id,
                "network": net_label,
                "name": f"{base_sym} • {net_label} ({dex_label})",
                "liquidityUsd": liq or None,
                "volume24hUsd": vol24 or None,
                "fdvUsd": float(pair.get("fdv") or 0.0) or None,
                "marketCapUsd": float(pair.get("marketCap") or 0.0) or None,
                "priceUsd": float(pair.get("priceUsd") or 0.0) if pair.get("priceUsd") else None,
                "currency": "$",
                "assetType": "DEX",
            },
        )

        results.append(
            {
                "symbol": full_symbol,
                "displaySymbol": display_symbol,
                "name": f"{base_sym} • {net_label} ({dex_label}){liq_suffix}",
                "currency": "$",
                "assetType": "DEX",
                "network": net_label,
                "dexName": dex_label,
                "source": "dexscreener",
                "meta": {
                    "baseSymbol": base_sym,
                    "quoteSymbol": quote_sym,
                    "chainId": chain_id,
                    "pairAddress": pair_addr,
                    "dexId": dex_id,
                },
            }
        )
        if len(results) >= limit:
            break

    return results


def search_tickers(query: str) -> list[dict[str, Any]]:
    """Universal live search combining presets, yfinance stocks/ETFs, and DexScreener DEX pools."""
    q = query.strip()
    if not q:
        return [dict(item) for item in POPULAR_TICKERS[:12]]

    cache_key = f"v22::{q.lower()}"
    cached = get_namespace_cached("search", cache_key)
    if cached is not None:
        return cached[0]

    q_lower = q.lower()
    q_upper = q.upper()

    # 1. Local preset matches
    preset_matches: list[dict[str, Any]] = []
    for item in POPULAR_TICKERS:
        if (
            q_lower in item["symbol"].lower()
            or q_lower in item["displaySymbol"].lower()
            or q_lower in item["name"].lower()
            or q_lower == item["assetType"].lower()
        ):
            preset_matches.append(dict(item))

    preset_matches.sort(
        key=lambda x: (
            0 if x["symbol"].upper() == q_upper else 1,
            0 if x["symbol"].upper().startswith(q_upper) else 1,
            x["symbol"],
        )
    )

    # 2 & 3. Run live yfinance search + DexScreener DEX search concurrently (ZERO GeckoTerminal calls)
    yf_matches: list[dict[str, Any]] = []
    dex_matches: list[dict[str, Any]] = []
    if len(q) >= 2:
        pool = ThreadPoolExecutor(max_workers=2)
        try:
            fut_yf = pool.submit(_search_yfinance_quotes, q)
            fut_dex = pool.submit(_search_dexscreener_pools, q, 3)
            done, _ = wait([fut_yf, fut_dex], timeout=6.0)
            if fut_yf in done:
                try:
                    yf_matches = fut_yf.result(timeout=0.1)
                except Exception as exc:
                    logger.warning("market_data: yfinance search future failed: %s", type(exc).__name__)
            if fut_dex in done:
                try:
                    dex_matches = fut_dex.result(timeout=0.1)
                except Exception as exc:
                    logger.warning("market_data: dexscreener search future failed: %s", type(exc).__name__)
        finally:
            pool.shutdown(wait=False, cancel_futures=True)

    combined: list[dict[str, Any]] = []
    seen: set[str] = set()
    exact_hit = False

    def _add(entry: dict[str, Any]) -> None:
        nonlocal exact_hit
        key = normalize_symbol(entry["symbol"])
        dedup_key = key if key.startswith("DEX:") else key.upper()
        if dedup_key in seen:
            return
        seen.add(dedup_key)
        if dedup_key == q_upper or str(entry.get("displaySymbol", "")).upper() == q_upper:
            exact_hit = True
        combined.append(entry)

    for item in preset_matches[:6]:
        _add(item)
    for item in yf_matches[:6]:
        _add(item)
    for item in dex_matches[:3]:
        _add(item)

    clean_custom = "".join(ch for ch in q.strip() if ch.isalnum() or ch in ".-=^:")
    if clean_custom and not exact_hit:
        custom_meta = detect_symbol_meta(clean_custom)
        custom_meta["isCustom"] = "true"
        _add(custom_meta)

    final_results = combined[:14]
    set_namespace_cached("search", cache_key, final_results)
    return final_results


def _normalize_candle_list(candles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Sort candles strictly ascending by unix_seconds_int and deduplicate timestamps."""
    dedup: dict[int, dict[str, Any]] = {}
    for c in candles:
        try:
            ts = int(c["time"])
            o = float(c["open"])
            h = float(c["high"])
            l = float(c["low"])
            cl = float(c["close"])
            v = float(c.get("volume", 0.0) or 0.0)
        except (TypeError, ValueError, KeyError):
            continue

        if any(pd.isna(x) for x in (o, h, l, cl, v)):
            continue
        if o <= 0 or h <= 0 or l <= 0 or cl <= 0:
            continue

        h = max(h, o, cl)
        l = min(l, o, cl)
        dedup[ts] = {
            "time": ts,
            "open": o,
            "high": h,
            "low": l,
            "close": cl,
            "volume": max(0.0, v),
        }

    return [dedup[k] for k in sorted(dedup.keys())]


def _resample_candles(candles: list[dict[str, Any]], rule: str) -> list[dict[str, Any]]:
    """Resample normalized OHLCV list using Pandas into a higher timeframe."""
    if not candles:
        return []
    df = pd.DataFrame(candles)
    df["dt"] = pd.to_datetime(df["time"], unit="s", utc=True)
    df = df.set_index("dt").sort_index()
    resampled = (
        df.resample(rule)
        .agg(
            {
                "open": "first",
                "high": "max",
                "low": "min",
                "close": "last",
                "volume": "sum",
            }
        )
        .dropna(subset=["open", "high", "low", "close"])
    )
    out: list[dict[str, Any]] = []
    for ts, row in resampled.iterrows():
        out.append(
            {
                "time": int(ts.timestamp()),
                "open": float(row["open"]),
                "high": float(row["high"]),
                "low": float(row["low"]),
                "close": float(row["close"]),
                "volume": float(row["volume"]) if pd.notna(row["volume"]) else 0.0,
            }
        )
    return _normalize_candle_list(out)


def _gecko_paced_fetch_ohlcv_json(
    network: str,
    pool_address: str,
    timeframe: str,
    aggregate: int,
    limit: int = 300,
) -> dict[str, Any]:
    """Thread-safe paced + deduplicated GeckoTerminal OHLCV request with 1 graceful 429 retry."""
    global _GECKO_LAST_CALL_MONO

    inflight_key = f"{network}:{pool_address}:{timeframe}:{aggregate}:{limit}"

    # In-flight deduplication: if an identical request is already running, wait for it
    with _GECKO_INFLIGHT_LOCK:
        existing_evt = _GECKO_INFLIGHT_EVENTS.get(inflight_key)
        if existing_evt is None:
            evt = threading.Event()
            _GECKO_INFLIGHT_EVENTS[inflight_key] = evt
            is_leader = True
        else:
            evt = existing_evt
            is_leader = False

    if not is_leader:
        evt.wait(timeout=20.0)
        with _GECKO_INFLIGHT_LOCK:
            res = _GECKO_INFLIGHT_RESULTS.get(inflight_key)
        if res is not None:
            data, err = res
            if err is not None:
                raise err
            return data

    url = f"{GECKO_API_BASE}/networks/{network}/pools/{pool_address}/ohlcv/{timeframe}"
    params = {
        "aggregate": aggregate,
        "limit": limit,
        "currency": "usd",
    }

    result_data: Any = None
    result_err: Optional[Exception] = None

    try:
        for attempt in range(2):
            # Enforce >= 2.2s pacing between ANY backend calls to api.geckoterminal.com
            with _GECKO_PACE_LOCK:
                now = time.monotonic()
                elapsed = now - _GECKO_LAST_CALL_MONO
                if _GECKO_LAST_CALL_MONO > 0 and elapsed < GECKO_MIN_SPACING_SEC:
                    time.sleep(GECKO_MIN_SPACING_SEC - elapsed)
                _GECKO_LAST_CALL_MONO = time.monotonic()

            with httpx.Client(timeout=12.0, headers=GECKO_HEADERS) as client:
                resp = client.get(url, params=params)

            if resp.status_code == 200:
                result_data = resp.json()
                break

            if resp.status_code == 429:
                if attempt == 0:
                    retry_after_hdr = resp.headers.get("Retry-After")
                    wait_sec = 2.5
                    if retry_after_hdr:
                        try:
                            wait_sec = float(retry_after_hdr)
                        except ValueError:
                            wait_sec = 2.5
                    wait_sec = max(1.5, min(4.0, wait_sec))
                    time.sleep(wait_sec)
                    continue
                result_err = DexRateLimitError(FRIENDLY_DEX_429_MSG)
                break

            result_err = RuntimeError(
                f"DEX feed returned HTTP {resp.status_code} for this pool."
            )
            break
    except Exception as exc:
        result_err = exc
    finally:
        with _GECKO_INFLIGHT_LOCK:
            _GECKO_INFLIGHT_RESULTS[inflight_key] = (result_data, result_err)
            evt.set()
            _GECKO_INFLIGHT_EVENTS.pop(inflight_key, None)

    if result_err is not None:
        raise result_err
    return result_data


def _parse_gecko_ohlcv_body(
    body: dict[str, Any],
    network: str,
    pool_address: str,
    ds_meta: Optional[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    attrs = ((body.get("data") or {}).get("attributes")) or {}
    ohlcv_list = attrs.get("ohlcv_list") or []
    if not ohlcv_list:
        raise ValueError(f"No DEX OHLCV data returned for {network}:{pool_address}.")

    candles = [
        {
            "time": int(row[0]),
            "open": float(row[1]),
            "high": float(row[2]),
            "low": float(row[3]),
            "close": float(row[4]),
            "volume": float(row[5]),
        }
        for row in ohlcv_list
        if isinstance(row, list) and len(row) >= 6
    ]
    normalized = _normalize_candle_list(candles)
    if not normalized:
        raise ValueError(f"No valid DEX candles after normalization for {network}:{pool_address}.")

    # Prefer rich DexScreener pool metadata when available, otherwise use GeckoTerminal meta block
    if ds_meta:
        meta = dict(ds_meta)
    else:
        meta_block = body.get("meta") or {}
        base_info = meta_block.get("base") or {}
        quote_info = meta_block.get("quote") or {}
        base_sym = str(base_info.get("symbol") or "").strip()
        base_name = str(base_info.get("name") or base_sym).strip()
        quote_sym = str(quote_info.get("symbol") or "USD").strip()
        net_label = pretty_network(network)
        display_sym = f"{base_sym}/{quote_sym}" if base_sym else f"DEX/{pool_address[:6]}"
        meta = {
            "symbol": f"DEX:{network}:{pool_address}",
            "displaySymbol": display_sym,
            "baseSymbol": base_sym,
            "name": f"{base_name or display_sym} • {net_label} DEX",
            "currency": "$",
            "assetType": "DEX",
            "network": net_label,
        }

    return normalized, meta


def _fetch_binance_klines_from_urls(
    endpoints: tuple[str, ...],
    binance_symbol: str,
    interval: str,
    limit: int = 450,
) -> list[dict[str, Any]]:
    params = {
        "symbol": binance_symbol,
        "interval": interval,
        "limit": limit,
    }
    last_error: Exception | None = None
    with httpx.Client(timeout=10.0, headers={"User-Agent": "WhyTheDip/2.1"}) as client:
        for endpoint in endpoints:
            try:
                resp = client.get(endpoint, params=params)
                if resp.status_code == 200:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        candles = [
                            {
                                "time": int(row[0] // 1000),
                                "open": float(row[1]),
                                "high": float(row[2]),
                                "low": float(row[3]),
                                "close": float(row[4]),
                                "volume": float(row[5]),
                            }
                            for row in rows
                        ]
                        normalized = _normalize_candle_list(candles)
                        if normalized:
                            return normalized
                last_error = RuntimeError(f"HTTP {resp.status_code}: {resp.text[:140]}")
            except Exception as exc:
                last_error = exc
    raise RuntimeError(f"Binance fetch failed for {binance_symbol}: {last_error}")


def _fetch_dex_candles_protected(
    norm_symbol: str,
    network: str,
    pool_address: str,
    interval: str,
) -> dict[str, Any]:
    """Route 1 (DEX): Cache-first resampling + paced GeckoTerminal + stale/Binance fallbacks."""
    # Always fetch readable pool metadata from DexScreener first (300 req/min, cached 1h)
    ds_meta = fetch_dexscreener_pair(network, pool_address)
    fallback_meta = ds_meta or detect_symbol_meta(norm_symbol)

    # Smart local resampling from SQLite cache (0 extra GeckoTerminal calls!)
    if interval == "1w":
        cached_1d = get_cached(norm_symbol, "1d", allow_stale=False)
        if cached_1d is not None and cached_1d[0].get("candles"):
            weekly = _resample_candles(cached_1d[0]["candles"], "W-MON")
            if weekly:
                return {
                    "candles": weekly,
                    "meta": fallback_meta,
                    "source": "geckoterminal-resampled-1d",
                    "effectiveInterval": "1w",
                    "isLagged": False,
                    "lagNote": None,
                    "notice": None,
                }
    elif interval == "30m":
        cached_15m = get_cached(norm_symbol, "15m", allow_stale=False)
        if cached_15m is not None and cached_15m[0].get("candles"):
            bars_30m = _resample_candles(cached_15m[0]["candles"], "30min")
            if bars_30m:
                return {
                    "candles": bars_30m,
                    "meta": fallback_meta,
                    "source": "geckoterminal-resampled-15m",
                    "effectiveInterval": "30m",
                    "isLagged": False,
                    "lagNote": None,
                    "notice": None,
                }

    interval_map: dict[str, tuple[str, int, str | None]] = {
        "1m": ("minute", 1, None),
        "5m": ("minute", 5, None),
        "15m": ("minute", 15, None),
        "30m": ("minute", 15, "30min"),
        "1h": ("hour", 1, None),
        "4h": ("hour", 4, None),
        "1d": ("day", 1, None),
        "1w": ("day", 1, "W-MON"),
    }
    timeframe, aggregate, resample_rule = interval_map[interval]

    try:
        body = _gecko_paced_fetch_ohlcv_json(network, pool_address, timeframe, aggregate)
        candles, meta = _parse_gecko_ohlcv_body(body, network, pool_address, ds_meta)

        # If we fetched 1d to build 1w, keep base daily candles warm in cache too for future calls
        if interval == "1w":
            # Store raw daily payload minimally only if 1d isn't already cached
            if get_cached(norm_symbol, "1d", allow_stale=False) is None:
                set_cached(
                    norm_symbol,
                    "1d",
                    {
                        "symbol": meta["symbol"],
                        "displaySymbol": meta.get("displaySymbol", meta["symbol"]),
                        "displayName": meta["name"],
                        "interval": "1d",
                        "assetType": "DEX",
                        "currency": "$",
                        "source": "geckoterminal",
                        "isLagged": False,
                        "lagNote": None,
                        "notice": None,
                        "candles": candles,
                    },
                )
            candles = _resample_candles(candles, "W-MON")
        elif resample_rule:
            candles = _resample_candles(candles, resample_rule)

        return {
            "candles": candles,
            "meta": meta,
            "source": "geckoterminal",
            "effectiveInterval": interval,
            "isLagged": False,
            "lagNote": None,
            "notice": None,
        }
    except DexRateLimitError:
        # Fallback 1: Serve stale cached candles from SQLite
        stale = get_cached(norm_symbol, interval, allow_stale=True)
        if stale is not None and stale[0].get("candles"):
            return {
                "candles": stale[0]["candles"],
                "meta": fallback_meta,
                "source": "geckoterminal-stale-cache",
                "effectiveInterval": interval,
                "isLagged": False,
                "lagNote": None,
                "notice": "Showing cached data while DEX feed cools down",
            }
        if interval == "1w":
            stale_1d = get_cached(norm_symbol, "1d", allow_stale=True)
            if stale_1d is not None and stale_1d[0].get("candles"):
                weekly = _resample_candles(stale_1d[0]["candles"], "W-MON")
                if weekly:
                    return {
                        "candles": weekly,
                        "meta": fallback_meta,
                        "source": "geckoterminal-stale-resampled",
                        "effectiveInterval": "1w",
                        "isLagged": False,
                        "lagNote": None,
                        "notice": "Showing cached data while DEX feed cools down",
                    }

        # Fallback 2: Look up pool's baseToken.symbol via DexScreener and try Binance Spot / Futures
        base_sym = str((ds_meta or {}).get("baseSymbol") or "").strip().upper()
        base_clean = re.sub(r"[^A-Z0-9]", "", base_sym)
        if base_clean and len(base_clean) <= 12:
            binance_sym = f"{base_clean}USDT"
            try:
                spot_candles = _fetch_binance_klines_from_urls(
                    BINANCE_SPOT_ENDPOINTS, binance_sym, interval
                )
                return {
                    "candles": spot_candles,
                    "meta": fallback_meta,
                    "source": "binance-spot-fallback",
                    "effectiveInterval": interval,
                    "isLagged": False,
                    "lagNote": None,
                    "notice": f"DEX feed rate-limited — displaying Binance Spot {binance_sym} candles",
                }
            except Exception as exc:
                logger.debug("market_data: DEX->Binance Spot fallback failed for %s: %s", binance_sym, type(exc).__name__)
            try:
                fut_candles = _fetch_binance_klines_from_urls(
                    (BINANCE_FUTURES_ENDPOINT,), binance_sym, interval
                )
                return {
                    "candles": fut_candles,
                    "meta": fallback_meta,
                    "source": "binance-futures-fallback",
                    "effectiveInterval": interval,
                    "isLagged": False,
                    "lagNote": None,
                    "notice": f"DEX feed rate-limited — displaying Binance Futures {binance_sym} candles",
                }
            except Exception as exc:
                logger.debug("market_data: DEX->Binance Futures fallback failed for %s: %s", binance_sym, type(exc).__name__)

        # All fallbacks exhausted -> raise clean friendly HTTP 429 error
        raise DexRateLimitError(FRIENDLY_DEX_429_MSG)


def _download_yf_dataframe(yf_symbol: str, period: str, yf_interval: str) -> pd.DataFrame:
    df = yf.download(
        tickers=yf_symbol,
        period=period,
        interval=yf_interval,
        auto_adjust=False,
        progress=False,
        threads=False,
    )
    if df is None or df.empty:
        return pd.DataFrame()

    if isinstance(df.columns, pd.MultiIndex):
        df.columns = [col[0] for col in df.columns]

    rename_map = {}
    for col in df.columns:
        lower = str(col).strip().lower()
        if lower in ("open", "high", "low", "close", "volume"):
            rename_map[col] = lower
    df = df.rename(columns=rename_map)

    if not {"open", "high", "low", "close"}.issubset(set(df.columns)):
        return pd.DataFrame()
    if "volume" not in df.columns:
        df["volume"] = 0.0

    df = df[["open", "high", "low", "close", "volume"]].copy()
    df = df.dropna(subset=["open", "high", "low", "close"])

    if not isinstance(df.index, pd.DatetimeIndex):
        df.index = pd.to_datetime(df.index, utc=True)
    elif df.index.tz is None:
        df.index = df.index.tz_localize("UTC")
    else:
        df.index = df.index.tz_convert("UTC")

    return df.sort_index()


def _fetch_yfinance_candles(
    symbol: str,
    interval: str,
    *,
    period_override: str | None = None,
) -> list[dict[str, Any]]:
    period, yf_interval = YFINANCE_LOOKBACK[interval]
    if period_override:
        period = period_override
    upper = symbol.strip().upper()

    candidates = [upper]
    if upper == "ZOMATO.NS":
        candidates.append("ETERNAL.NS")
    elif upper.endswith("USDT"):
        candidates.append(f"{upper[:-4]}-USD")

    df = pd.DataFrame()
    for candidate in candidates:
        df = _download_yf_dataframe(candidate, period, yf_interval)
        if not df.empty:
            break

    if df.empty:
        raise ValueError(
            f"No market data found for '{symbol}' at interval '{interval}'. "
            "Try searching from the live suggestions dropdown for stocks or DEX pools."
        )

    if interval == "4h":
        df = (
            df.resample("4h")
            .agg(
                {
                    "open": "first",
                    "high": "max",
                    "low": "min",
                    "close": "last",
                    "volume": "sum",
                }
            )
            .dropna(subset=["open", "high", "low", "close"])
        )

    candles = [
        {
            "time": int(ts.timestamp()),
            "open": float(row["open"]),
            "high": float(row["high"]),
            "low": float(row["low"]),
            "close": float(row["close"]),
            "volume": float(row["volume"]) if pd.notna(row["volume"]) else 0.0,
        }
        for ts, row in df.iterrows()
    ]

    normalized = _normalize_candle_list(candles)
    if not normalized:
        raise ValueError(f"No valid OHLCV candles returned for '{symbol}'.")
    return normalized


def fetch_candles(symbol: str, interval: str) -> dict[str, Any]:
    """Unified multi-source candle fetcher returning candles, metadata, source, lag info, and notices."""
    norm_symbol = normalize_symbol(symbol)
    norm_interval = normalize_interval(interval)

    # ROUTE 1 — On-Chain DEX Pools (DEX:{network}:{pool_address})
    if is_dex_symbol(norm_symbol):
        network, pool_addr = parse_dex_symbol(norm_symbol)
        return _fetch_dex_candles_protected(norm_symbol, network, pool_addr, norm_interval)

    meta = detect_symbol_meta(norm_symbol)

    # ROUTE 2 — CEX Crypto (*USDT / *-USD)
    if is_crypto_symbol(norm_symbol):
        binance_sym = f"{norm_symbol[:-4]}USDT" if norm_symbol.endswith("-USD") else norm_symbol
        base_token = binance_sym[:-4]

        # 2a. Binance Spot
        try:
            candles = _fetch_binance_klines_from_urls(BINANCE_SPOT_ENDPOINTS, binance_sym, norm_interval)
            return {
                "candles": candles,
                "meta": meta,
                "source": "binance-spot",
                "effectiveInterval": norm_interval,
                "isLagged": False,
                "lagNote": None,
                "notice": None,
            }
        except Exception as exc:
            logger.debug("market_data: Binance Spot failed for %s: %s", binance_sym, type(exc).__name__)

        # 2b. Binance Futures (futures-only tokens like SKYAIUSDT)
        try:
            candles = _fetch_binance_klines_from_urls((BINANCE_FUTURES_ENDPOINT,), binance_sym, norm_interval)
            return {
                "candles": candles,
                "meta": meta,
                "source": "binance-futures",
                "effectiveInterval": norm_interval,
                "isLagged": False,
                "lagNote": None,
                "notice": None,
            }
        except Exception as exc:
            logger.debug("market_data: Binance Futures failed for %s: %s", binance_sym, type(exc).__name__)

        # 2c. DexScreener pool lookup -> protected DEX OHLCV fallback
        try:
            dex_pools = _search_dexscreener_pools(base_token, limit=1)
            if dex_pools:
                dex_sym = dex_pools[0]["symbol"]
                net, addr = parse_dex_symbol(dex_sym)
                dex_res = _fetch_dex_candles_protected(dex_sym, net, addr, norm_interval)
                dex_res["meta"]["symbol"] = norm_symbol
                dex_res["source"] = "geckoterminal-fallback"
                dex_res["notice"] = (
                    dex_res.get("notice")
                    or f"Not listed on Binance Spot/Futures — loaded liquid DEX pool ({dex_res['meta']['displaySymbol']})."
                )
                return dex_res
        except Exception as exc:
            logger.debug("market_data: crypto->DEX fallback failed for %s: %s", base_token, type(exc).__name__)

        # 2d. Final fallback to yfinance (-USD)
        candles = _fetch_yfinance_candles(norm_symbol, norm_interval)
        return {
            "candles": candles,
            "meta": meta,
            "source": "yfinance-fallback",
            "effectiveInterval": norm_interval,
            "isLagged": False,
            "lagNote": None,
            "notice": None,
        }

    # ROUTE 3 — Equities (yfinance) with SEBI 30-day educational lag for Indian .NS / .BO stocks
    effective_interval = norm_interval
    notice: str | None = None
    is_lagged = is_indian_equity(norm_symbol)
    lag_note = SEBI_LAG_NOTE if is_lagged else None

    if is_lagged and norm_interval in SHORT_INTRADAY_INTERVALS:
        effective_interval = "1h"
        notice = (
            f"Timeframe '{norm_interval}' is within India's 30-day educational lag window. "
            "Switched automatically to 1h historical bars (try 1h, 4h, 1D, or 1W)."
        )

    candles = _fetch_yfinance_candles(norm_symbol, effective_interval)

    if is_lagged:
        lagged_candles = apply_india_30d_lag(candles, norm_symbol)
        if not lagged_candles:
            effective_interval = "1d"
            candles = _fetch_yfinance_candles(norm_symbol, "1d")
            lagged_candles = apply_india_30d_lag(candles, norm_symbol)
            notice = (
                "No bars available older than 30 days for the requested interval. "
                "Switched to 1D historical bars for SEBI 30-day practice compliance."
            )
        candles = lagged_candles

    if not candles:
        raise ValueError(f"No historical candles available for '{norm_symbol}'.")

    return {
        "candles": candles,
        "meta": meta,
        "source": "yfinance",
        "effectiveInterval": effective_interval,
        "isLagged": is_lagged,
        "lagNote": lag_note,
        "notice": notice,
    }


BENCHMARK_NAME_MAP: dict[str, str] = {
    "^GSPC": "S&P 500",
    "^NSEI": "Nifty 50",
    "BTCUSDT": "Bitcoin (BTC)",
    "ETHUSDT": "Ethereum (ETH)",
    "^IXIC": "NASDAQ",
}


def resolve_benchmark(
    symbol: str,
    benchmark_override: str | None = None,
) -> tuple[str, str, bool]:
    """Return (benchmark_symbol, benchmark_name, apply_sebi_lag) for an asset."""
    norm_sym = normalize_symbol(symbol)
    apply_lag = is_indian_equity(norm_sym)

    if benchmark_override and benchmark_override.strip():
        bench = normalize_symbol(benchmark_override)
        if bench == "^NSEI":
            apply_lag = True
        name = BENCHMARK_NAME_MAP.get(bench, bench)
        return bench, name, apply_lag

    if is_indian_equity(norm_sym):
        return "^NSEI", "Nifty 50", True
    if is_dex_symbol(norm_sym) or is_crypto_symbol(norm_sym):
        return "BTCUSDT", "Bitcoin (BTC)", False
    return "^GSPC", "S&P 500", False


def fetch_benchmark_points(
    symbol: str,
    interval: str,
    benchmark_override: str | None = None,
) -> dict[str, Any]:
    """Fetch and cache benchmark {time, close} points aligned with the asset's interval & lag rules."""
    norm_interval = normalize_interval(interval)
    bench_sym, bench_name, apply_lag = resolve_benchmark(symbol, benchmark_override)

    # For Indian equities on short intraday intervals, align with the auto-switched 1h historical interval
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

    if is_crypto_symbol(bench_sym):
        res = fetch_candles(bench_sym, effective_interval)
        candles = res["candles"]
    else:
        candles = _fetch_yfinance_candles(bench_sym, effective_interval)
        if apply_lag:
            lagged = apply_india_30d_lag(candles, bench_sym, force=True)
            if not lagged and effective_interval != "1d":
                effective_interval = "1d"
                candles = _fetch_yfinance_candles(bench_sym, "1d")
                lagged = apply_india_30d_lag(candles, bench_sym, force=True)
            candles = lagged

    # Normalize strictly ascending & deduplicated {time, close} points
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


def get_ttl_seconds_for_benchmark(interval: str) -> int:
    if interval in ("1m", "5m"):
        return 60
    if interval in ("15m", "30m"):
        return 180
    if interval in ("1h", "4h"):
        return 900
    return 21600


def _slice_candles_by_window(
    candles: list[dict[str, Any]],
    window_seconds: int,
    *,
    min_bars: int = 8,
) -> list[dict[str, Any]]:
    """Slice candles within window_seconds relative to the latest candle timestamp."""
    if not candles:
        return []
    latest_ts = int(candles[-1]["time"])
    cutoff = latest_ts - window_seconds
    sliced = [c for c in candles if int(c["time"]) >= cutoff]
    if len(sliced) < min_bars and len(candles) >= min_bars:
        return candles[-min_bars:]
    return sliced or candles[-1:]


def get_ttl_seconds_for_range(range_key: str, *, is_dex: bool = False) -> int:
    rk = range_key.upper()
    if rk in ("1H", "4H", "1D"):
        return 300 if is_dex else 60
    if rk in ("1W", "1M"):
        return 1800 if is_dex else 900
    return 21600


def fetch_candles_for_range(symbol: str, range_key: str) -> dict[str, Any]:
    """Fetch and slice OHLCV candles cleanly for Trust Wallet-style Line Mode ranges (1H..ALL)."""
    norm_symbol = normalize_symbol(symbol)
    norm_range = normalize_range(range_key)
    is_dex = is_dex_symbol(norm_symbol)
    is_crypto = is_crypto_symbol(norm_symbol)
    is_in = is_indian_equity(norm_symbol)

    # 1. ALL history (max available across stocks, Binance CEX, and DEX pools)
    if norm_range == "ALL":
        if is_dex:
            network, pool_addr = parse_dex_symbol(norm_symbol)
            ds_meta = fetch_dexscreener_pair(network, pool_addr) or detect_symbol_meta(norm_symbol)
            # Reuse cached 1d candles first -> 0 extra GeckoTerminal rate-limit risk!
            cached_1d = get_cached(norm_symbol, "1d", allow_stale=True)
            if cached_1d is not None and cached_1d[0].get("candles"):
                return {
                    "candles": cached_1d[0]["candles"],
                    "meta": ds_meta,
                    "source": "geckoterminal-cached-1d",
                    "effectiveInterval": "1d",
                    "range": "ALL",
                    "isLagged": False,
                    "lagNote": None,
                    "notice": None,
                }
            # Otherwise fetch 1d with limit=1000 via protected GeckoTerminal route
            try:
                body = _gecko_paced_fetch_ohlcv_json(network, pool_addr, "day", 1, limit=1000)
                candles, meta = _parse_gecko_ohlcv_body(body, network, pool_addr, ds_meta)
                return {
                    "candles": candles,
                    "meta": meta,
                    "source": "geckoterminal",
                    "effectiveInterval": "1d",
                    "range": "ALL",
                    "isLagged": False,
                    "lagNote": None,
                    "notice": None,
                }
            except DexRateLimitError:
                res = _fetch_dex_candles_protected(norm_symbol, network, pool_addr, "1d")
                res["range"] = "ALL"
                return res

        if is_crypto:
            meta = detect_symbol_meta(norm_symbol)
            binance_sym = f"{norm_symbol[:-4]}USDT" if norm_symbol.endswith("-USD") else norm_symbol
            try:
                candles = _fetch_binance_klines_from_urls(
                    BINANCE_SPOT_ENDPOINTS, binance_sym, "1w", limit=1000
                )
                return {
                    "candles": candles,
                    "meta": meta,
                    "source": "binance-spot",
                    "effectiveInterval": "1w",
                    "range": "ALL",
                    "isLagged": False,
                    "lagNote": None,
                    "notice": None,
                }
            except Exception as exc:
                logger.debug("market_data: ALL-range Binance Spot failed for %s: %s", binance_sym, type(exc).__name__)
            try:
                candles = _fetch_binance_klines_from_urls(
                    (BINANCE_FUTURES_ENDPOINT,), binance_sym, "1w", limit=1000
                )
                return {
                    "candles": candles,
                    "meta": meta,
                    "source": "binance-futures",
                    "effectiveInterval": "1w",
                    "range": "ALL",
                    "isLagged": False,
                    "lagNote": None,
                    "notice": None,
                }
            except Exception as exc:
                logger.debug("market_data: ALL-range Binance Futures failed for %s: %s", binance_sym, type(exc).__name__)
            candles = _fetch_yfinance_candles(norm_symbol, "1w", period_override="max")
            return {
                "candles": candles,
                "meta": meta,
                "source": "yfinance-fallback",
                "effectiveInterval": "1w",
                "range": "ALL",
                "isLagged": False,
                "lagNote": None,
                "notice": None,
            }

        # Stocks: yfinance period="max", interval="1wk" (respecting SEBI 30-day lag for .NS/.BO)
        meta = detect_symbol_meta(norm_symbol)
        candles = _fetch_yfinance_candles(norm_symbol, "1w", period_override="max")
        lag_note = SEBI_LAG_NOTE if is_in else None
        if is_in:
            candles = apply_india_30d_lag(candles, norm_symbol)
        if not candles:
            raise ValueError(f"No historical candles available for '{norm_symbol}'.")
        return {
            "candles": candles,
            "meta": meta,
            "source": "yfinance",
            "effectiveInterval": "1w",
            "range": "ALL",
            "isLagged": is_in,
            "lagNote": lag_note,
            "notice": None,
        }

    # 2. Indian .NS/.BO 30-day lag edge case for short Line Mode ranges (1H / 4H / 1D)
    if is_in and norm_range in ("1H", "4H", "1D"):
        res = fetch_candles(norm_symbol, "1h")
        window_sec = 86400 if norm_range == "1D" else 86400
        res["candles"] = _slice_candles_by_window(res["candles"], window_sec, min_bars=10)
        res["range"] = norm_range
        res["notice"] = (
            f"Range '{norm_range}' uses 1h bars inside India's 30-day educational lag window "
            "(1W, 1M, 1Y, and ALL have full historical resolution)."
        )
        return res

    # 3. Standard ranges mapped to optimal underlying interval + slice window
    if norm_range == "1H":
        base_interval = "1m"
        window_sec = 3600
    elif norm_range == "4H":
        base_interval = "5m"
        window_sec = 4 * 3600
    elif norm_range == "1D":
        base_interval = "5m"
        # Crypto/DEX trade 24h; stocks trade ~6.5h sessions (8h captures latest session cleanly)
        window_sec = 24 * 3600 if (is_crypto or is_dex) else 8 * 3600
    elif norm_range == "1W":
        base_interval = "1h"
        window_sec = 7 * 86400
    elif norm_range == "1M":
        # DEX 1h limit=300 is only 12.5d; 4h covers 50d cleanly!
        base_interval = "4h" if is_dex else "1h"
        window_sec = 30 * 86400
    else:  # 1Y
        base_interval = "1d"
        window_sec = 365 * 86400

    res = fetch_candles(norm_symbol, base_interval)
    res["candles"] = _slice_candles_by_window(res["candles"], window_sec, min_bars=8)
    res["range"] = norm_range
    return res


def fetch_daily_history_for_analysis(symbol: str, years: int = 3) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Fetch clean daily OHLCV history for drawdown/benchmark analysis (cache-first for DEX)."""
    norm_symbol = normalize_symbol(symbol)
    if is_dex_symbol(norm_symbol):
        # Reuse cached 1d candles first to avoid extra GeckoTerminal hits
        cached_1d = get_cached(norm_symbol, "1d", allow_stale=True)
        if cached_1d is not None and cached_1d[0].get("candles"):
            return cached_1d[0]["candles"], detect_symbol_meta(norm_symbol)
        res = fetch_candles(norm_symbol, "1d")
        return res["candles"], res["meta"]

    if is_crypto_symbol(norm_symbol):
        cached_1d = get_cached(norm_symbol, "1d", allow_stale=True)
        if cached_1d is not None and cached_1d[0].get("candles"):
            return cached_1d[0]["candles"], detect_symbol_meta(norm_symbol)
        res = fetch_candles(norm_symbol, "1d")
        return res["candles"], res["meta"]

    period = "5y" if years >= 5 else "3y"
    candles = _fetch_yfinance_candles(norm_symbol, "1d", period_override=period)
    if is_indian_equity(norm_symbol):
        candles = apply_india_30d_lag(candles, norm_symbol)
    return candles, detect_symbol_meta(norm_symbol)
