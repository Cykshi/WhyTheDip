"""4-Tier Dip/Spike Catalyst Attribution Engine (Milestone 2).

Works 100% with ZERO API keys via yfinance + benchmark comparison, and
automatically unlocks deeper Finnhub historical news/earnings and Gemini 2.5 Flash
plain-English synthesis whenever FINNHUB_API_KEY / GEMINI_API_KEY are set in backend/.env.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx
import pandas as pd
import yfinance as yf
from pydantic import BaseModel

from cache import get_cached, get_namespace_cached, set_cached, set_namespace_cached
from market_data import (
    SHORT_INTRADAY_INTERVALS,
    detect_symbol_meta,
    fetch_candles,
    is_crypto_symbol,
    is_dex_symbol,
    is_indian_equity,
    normalize_interval,
    normalize_symbol,
)

BENCHMARK_LABELS: dict[str, str] = {
    "^GSPC": "S&P 500",
    "^NSEI": "Nifty 50",
    "BTCUSDT": "Bitcoin (BTC)",
    "ETHUSDT": "Ethereum (ETH)",
}


class _GeminiCatalystSchema(BaseModel):
    summary: str


def _utc_date_str(unix_ts: int) -> str:
    return datetime.fromtimestamp(unix_ts, tz=timezone.utc).strftime("%Y-%m-%d")


def _parse_iso_to_unix(value: Any) -> Optional[int]:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        val = int(value)
        return val // 1000 if val > 10_000_000_000 else val
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return int(dt.timestamp())
        except ValueError:
            return None
    return None


def _get_benchmark_symbol(symbol: str, asset_type: str) -> str:
    if asset_type == "IN":
        return "^NSEI"
    if asset_type in ("CRYPTO", "DEX"):
        upper = symbol.upper()
        if upper in ("BTCUSDT", "BTC-USD"):
            return "ETHUSDT"
        return "BTCUSDT"
    return "^GSPC"


def _get_daily_candles_cached(symbol: str) -> list[dict[str, Any]]:
    """Retrieve daily candles using SQLite cache to keep catalyst lookups snappy."""
    cached = get_cached(symbol, "1d")
    if cached is not None:
        payload = cached[0]
        if isinstance(payload, dict) and payload.get("candles"):
            return payload["candles"]

    try:
        res = fetch_candles(symbol, "1d")
        candles = res["candles"]
        # Store lightweight cache payload under benchmark key if not already cached
        set_cached(
            symbol,
            "1d",
            {
                "symbol": res["meta"]["symbol"],
                "displaySymbol": res["meta"].get("displaySymbol", res["meta"]["symbol"]),
                "displayName": res["meta"]["name"],
                "interval": "1d",
                "assetType": res["meta"]["assetType"],
                "currency": res["meta"]["currency"],
                "source": res["source"],
                "isLagged": res["isLagged"],
                "lagNote": res["lagNote"],
                "notice": res["notice"],
                "candles": candles,
            },
        )
        return candles
    except Exception:
        return []


def _find_bar_return_on_date(candles: list[dict[str, Any]], target_ts: int) -> Optional[float]:
    """Find close-to-close (or open-to-close) % return for the bar matching target_ts's UTC date."""
    if not candles:
        return None
    target_date = _utc_date_str(target_ts)
    best_idx: Optional[int] = None
    best_diff = 10**12

    for idx, c in enumerate(candles):
        c_ts = int(c["time"])
        if _utc_date_str(c_ts) == target_date:
            best_idx = idx
            break
        diff = abs(c_ts - target_ts)
        if diff < best_diff and diff <= 2 * 86400:
            best_diff = diff
            best_idx = idx

    if best_idx is None:
        return None

    bar = candles[best_idx]
    close_p = float(bar["close"])
    if best_idx > 0:
        prev_close = float(candles[best_idx - 1]["close"])
        if prev_close > 0:
            return round((close_p - prev_close) / prev_close * 100.0, 2)
    open_p = float(bar["open"])
    if open_p > 0:
        return round((close_p - open_p) / open_p * 100.0, 2)
    return None


def _compute_context_badge(
    candle_change_pct: Optional[float],
    benchmark_change_pct: Optional[float],
    asset_type: str,
) -> str:
    specific_label = "Token-Specific Move" if asset_type in ("CRYPTO", "DEX") else "Company-Specific Move"
    if benchmark_change_pct is None or candle_change_pct is None:
        return specific_label

    # Broad market selloff vs rally filter
    if benchmark_change_pct <= -0.8 and candle_change_pct < 0:
        if abs(candle_change_pct) <= max(abs(benchmark_change_pct) * 2.2, 2.5):
            return "Broad Market Pullback"
    if benchmark_change_pct >= 0.8 and candle_change_pct > 0:
        if abs(candle_change_pct) <= max(abs(benchmark_change_pct) * 2.2, 2.5):
            return "Broad Market Rally"

    # If the asset strongly diverged from the benchmark, it's idiosyncratic
    if abs(candle_change_pct - benchmark_change_pct) >= 1.5:
        return specific_label

    if benchmark_change_pct <= -0.8:
        return "Broad Market Pullback"
    if benchmark_change_pct >= 0.8:
        return "Broad Market Rally"
    return specific_label


def _check_tier1_earnings(
    symbol: str,
    target_ts: int,
    asset_type: str,
) -> Optional[dict[str, Any]]:
    """Tier 1: Check earnings events within ±2 days via yfinance and optional Finnhub."""
    if asset_type not in ("US", "IN"):
        return None

    target_dt = datetime.fromtimestamp(target_ts, tz=timezone.utc).date()
    window_days = 2

    # 1a. Optional Finnhub historical earnings (US equities)
    finnhub_key = os.getenv("FINNHUB_API_KEY", "").strip()
    if finnhub_key and asset_type == "US":
        try:
            with httpx.Client(timeout=5.0) as client:
                resp = client.get(
                    "https://finnhub.io/api/v1/stock/earnings",
                    params={"symbol": symbol, "limit": 12, "token": finnhub_key},
                )
                if resp.status_code == 200:
                    rows = resp.json()
                    if isinstance(rows, list):
                        for row in rows:
                            period_str = str(row.get("period") or "")
                            if not period_str:
                                continue
                            try:
                                ev_date = datetime.strptime(period_str[:10], "%Y-%m-%d").date()
                            except ValueError:
                                continue
                            if abs((ev_date - target_dt).days) <= window_days:
                                actual = row.get("actual")
                                estimate = row.get("estimate")
                                surprise = row.get("surprisePercent")
                                return {
                                    "date": ev_date.isoformat(),
                                    "epsActual": actual,
                                    "epsEstimate": estimate,
                                    "surprisePct": round(float(surprise), 2) if surprise is not None else None,
                                    "source": "finnhub",
                                }
        except Exception:
            pass

    # 1b. Free yfinance earnings_dates
    try:
        ticker = yf.Ticker(symbol)
        ed = ticker.get_earnings_dates(limit=16)
        if ed is not None and not ed.empty:
            for idx_ts, row in ed.iterrows():
                ev_dt = pd.Timestamp(idx_ts)
                ev_date = ev_dt.date()
                if abs((ev_date - target_dt).days) <= window_days:
                    est = row.get("EPS Estimate")
                    rep = row.get("Reported EPS")
                    surp = row.get("Surprise(%)")
                    return {
                        "date": ev_date.isoformat(),
                        "epsActual": None if pd.isna(rep) else round(float(rep), 4),
                        "epsEstimate": None if pd.isna(est) else round(float(est), 4),
                        "surprisePct": None if pd.isna(surp) else round(float(surp), 2),
                        "source": "yfinance",
                    }
    except Exception:
        pass

    return None


def _extract_yf_news_item(item: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Normalize both yfinance v1 nested 'content' items and legacy flat news dicts."""
    if not isinstance(item, dict):
        return None

    content = item.get("content") if isinstance(item.get("content"), dict) else item
    title = str(content.get("title") or item.get("title") or "").strip()
    if not title:
        return None

    provider = content.get("provider")
    if isinstance(provider, dict):
        publisher = str(provider.get("displayName") or "Yahoo Finance").strip()
    else:
        publisher = str(content.get("publisher") or item.get("publisher") or "Market News").strip()

    canonical = content.get("canonicalUrl")
    clickthrough = content.get("clickThroughUrl")
    url = ""
    if isinstance(canonical, dict) and canonical.get("url"):
        url = str(canonical["url"])
    elif isinstance(clickthrough, dict) and clickthrough.get("url"):
        url = str(clickthrough["url"])
    else:
        url = str(content.get("link") or item.get("link") or "").strip()

    if not url:
        return None

    pub_ts = (
        _parse_iso_to_unix(content.get("pubDate"))
        or _parse_iso_to_unix(content.get("displayTime"))
        or _parse_iso_to_unix(item.get("providerPublishTime"))
    )
    if pub_ts is None:
        return None

    return {
        "title": title,
        "publisher": publisher,
        "url": url,
        "publishedAt": pub_ts,
    }


def _fetch_tier3_headlines(
    symbol: str,
    display_symbol: str,
    target_ts: int,
    asset_type: str,
) -> list[dict[str, Any]]:
    """Tier 3: Fetch verified news headlines strictly within ±2 days (or ±3d across weekends)."""
    target_dt = datetime.fromtimestamp(target_ts, tz=timezone.utc)
    # ±2.5 days gives clean coverage around UTC midnight & market close timestamps
    window_secs = int(2.5 * 86400)
    raw_items: list[dict[str, Any]] = []

    # 3a. Optional Finnhub historical company news (super accurate for older US stock dates)
    finnhub_key = os.getenv("FINNHUB_API_KEY", "").strip()
    if finnhub_key and asset_type == "US":
        try:
            date_from = (target_dt - timedelta(days=2)).strftime("%Y-%m-%d")
            date_to = (target_dt + timedelta(days=2)).strftime("%Y-%m-%d")
            with httpx.Client(timeout=5.0) as client:
                resp = client.get(
                    "https://finnhub.io/api/v1/company-news",
                    params={
                        "symbol": symbol,
                        "from": date_from,
                        "to": date_to,
                        "token": finnhub_key,
                    },
                )
                if resp.status_code == 200:
                    articles = resp.json()
                    if isinstance(articles, list):
                        for art in articles:
                            title = str(art.get("headline") or "").strip()
                            url = str(art.get("url") or "").strip()
                            pub_ts = _parse_iso_to_unix(art.get("datetime"))
                            if title and url and pub_ts:
                                raw_items.append(
                                    {
                                        "title": title,
                                        "publisher": str(art.get("source") or "Finnhub").strip(),
                                        "url": url,
                                        "publishedAt": pub_ts,
                                    }
                                )
        except Exception:
            pass

    # 3b. Free yfinance Ticker.news (for stocks & crypto -USD pairs)
    yf_sym = symbol
    if is_crypto_symbol(symbol) and symbol.upper().endswith("USDT"):
        yf_sym = f"{symbol.upper()[:-4]}-USD"

    if not is_dex_symbol(symbol):
        try:
            ticker_news = yf.Ticker(yf_sym).news or []
            for item in ticker_news:
                parsed = _extract_yf_news_item(item)
                if parsed:
                    raw_items.append(parsed)
        except Exception:
            pass

    # 3c. Free yfinance Search news (helps for Indian stocks, Crypto, and DEX base tokens)
    search_term = (
        display_symbol.split("/")[0]
        if asset_type in ("CRYPTO", "DEX")
        else symbol.split(".")[0]
    )
    if search_term:
        try:
            sr = yf.Search(search_term, news_count=8)
            for item in getattr(sr, "news", None) or []:
                parsed = _extract_yf_news_item(item)
                if parsed:
                    raw_items.append(parsed)
        except Exception:
            pass

    # Filter strictly to ±2.5 days around target_ts and deduplicate titles
    matched: list[dict[str, Any]] = []
    seen_titles: set[str] = set()
    for art in raw_items:
        if abs(int(art["publishedAt"]) - target_ts) > window_secs:
            continue
        norm_title = art["title"].lower().strip()
        if norm_title in seen_titles:
            continue
        seen_titles.add(norm_title)
        matched.append(art)

    matched.sort(key=lambda a: abs(int(a["publishedAt"]) - target_ts))
    return matched[:5]


def _synthesize_with_gemini(
    *,
    symbol: str,
    date_str: str,
    candle_change_pct: Optional[float],
    benchmark_label: str,
    benchmark_change_pct: Optional[float],
    context_badge: str,
    earnings_event: Optional[dict[str, Any]],
    headlines: list[dict[str, Any]],
) -> Optional[str]:
    """Optional Gemini 2.5 Flash synthesis strictly grounded in verified facts & headlines."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    if not earnings_event and not headlines:
        return None

    try:
        from google import genai
        from google.genai import types
    except Exception:
        return None

    facts = {
        "symbol": symbol,
        "date": date_str,
        "candleChangePct": candle_change_pct,
        "benchmark": benchmark_label,
        "benchmarkChangePct": benchmark_change_pct,
        "contextBadge": context_badge,
        "earningsEvent": earnings_event,
        "headlines": [{"title": h["title"], "publisher": h["publisher"]} for h in headlines[:4]],
    }

    prompt = (
        "You are an educational financial chart analyst for beginners. "
        "Using ONLY the verified JSON facts below, write a concise 2-sentence plain-English explanation "
        "of what coincided with this candlestick move. "
        "Rules: Do NOT invent any facts not present in the JSON. Do NOT give buy, sell, or investment advice. "
        "Return JSON matching the schema.\n\n"
        f"VERIFIED FACTS:\n{json.dumps(facts)}"
    )

    try:
        client = genai.Client(api_key=api_key)
        model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_GeminiCatalystSchema,
                temperature=0.2,
            ),
        )
        raw_text = (response.text or "").strip()
        parsed = json.loads(raw_text)
        summary = str(parsed.get("summary") or "").strip()
        return summary or None
    except Exception:
        return None


def _build_deterministic_summary(
    *,
    tier: str,
    symbol_label: str,
    candle_change_pct: Optional[float],
    benchmark_label: str,
    benchmark_change_pct: Optional[float],
    context_badge: str,
    earnings_event: Optional[dict[str, Any]],
    headlines: list[dict[str, Any]],
) -> str:
    move_txt = (
        f"{symbol_label} moved {'+' if candle_change_pct > 0 else ''}{candle_change_pct:.2f}%"
        if candle_change_pct is not None
        else f"{symbol_label} moved on this session"
    )
    bench_txt = (
        f" while {benchmark_label} moved {'+' if benchmark_change_pct > 0 else ''}{benchmark_change_pct:.2f}%"
        if benchmark_change_pct is not None
        else ""
    )

    if tier == "earnings" and earnings_event:
        actual = earnings_event.get("epsActual")
        est = earnings_event.get("epsEstimate")
        surp = earnings_event.get("surprisePct")
        if actual is not None and est is not None:
            surp_part = f" ({'+' if surp and surp > 0 else ''}{surp:.1f}% surprise)" if surp is not None else ""
            return (
                f"This bar coincided with an earnings report on {earnings_event['date']} "
                f"(Reported EPS {actual} vs. estimate {est}{surp_part}). "
                f"{move_txt}{bench_txt}, pointing to an earnings-driven repricing."
            )
        return (
            f"This bar falls within ±2 days of an earnings event ({earnings_event['date']}). "
            f"{move_txt}{bench_txt}, which commonly triggers elevated volatility around results."
        )

    if tier == "news" and headlines:
        top = headlines[0]
        return (
            f"{move_txt}{bench_txt} ({context_badge.lower()}). "
            f"Verified coverage around this date includes {top['publisher']}: \"{top['title']}\"."
        )

    # Tier 4 honest fallback
    if benchmark_change_pct is not None and abs(benchmark_change_pct) >= 0.8:
        return (
            f"No company-specific news found for this date — likely technical trading, sector rotation, "
            f"or profit-taking. Note that {benchmark_label} also moved "
            f"{'+' if benchmark_change_pct > 0 else ''}{benchmark_change_pct:.2f}% on this date ({context_badge})."
        )
    return (
        "No company-specific news found for this date — likely technical trading, "
        "sector rotation, or profit-taking."
    )


def analyze_catalyst(
    *,
    symbol: str,
    timestamp: int,
    interval: str,
) -> dict[str, Any]:
    """Run the 4-tier catalyst attribution funnel with SQLite 6h caching."""
    norm_symbol = normalize_symbol(symbol)
    norm_interval = normalize_interval(interval)
    meta = detect_symbol_meta(norm_symbol)
    display_sym = meta.get("displaySymbol") or norm_symbol
    asset_type = meta["assetType"]

    # Intraday Guard: skip news guessing on 1m, 5m, 15m, 30m
    if norm_interval in SHORT_INTRADAY_INTERVALS:
        return {
            "symbol": norm_symbol,
            "displaySymbol": display_sym,
            "timestamp": timestamp,
            "date": _utc_date_str(timestamp),
            "interval": norm_interval,
            "tier": "technical",
            "label": "Intraday Order-Flow / Technical Move",
            "contextBadge": "Intraday Microstructure",
            "benchmarkSymbol": None,
            "benchmarkLabel": None,
            "benchmarkChangePct": None,
            "candleChangePct": None,
            "summary": (
                "Short-timeframe bars are usually driven by liquidity, stop-losses, "
                "or intraday momentum rather than individual news headlines."
            ),
            "earningsEvent": None,
            "headlines": [],
            "aiSynthesized": False,
            "cached": False,
        }

    date_str = _utc_date_str(timestamp)
    cache_key = f"{norm_symbol}::{norm_interval}::{date_str}"
    cached = get_namespace_cached("catalyst", cache_key)
    if cached is not None:
        payload, _ = cached
        result = dict(payload)
        result["cached"] = True
        return result

    # Look up candle % change from cached series (or daily history)
    candle_change_pct: Optional[float] = None
    series_cached = get_cached(norm_symbol, norm_interval, allow_stale=True)
    if series_cached is not None:
        for bar in series_cached[0].get("candles") or []:
            if int(bar["time"]) == timestamp:
                candle_change_pct = round(float(bar.get("pctChange", 0.0)), 2)
                break
    if candle_change_pct is None:
        asset_daily = _get_daily_candles_cached(norm_symbol)
        candle_change_pct = _find_bar_return_on_date(asset_daily, timestamp)

    # Tier 2: Market-Wide Noise Filter (Benchmark Index Comparison)
    bench_symbol = _get_benchmark_symbol(norm_symbol, asset_type)
    bench_label = BENCHMARK_LABELS.get(bench_symbol, bench_symbol)
    bench_candles = _get_daily_candles_cached(bench_symbol)
    bench_change_pct = _find_bar_return_on_date(bench_candles, timestamp)
    context_badge = _compute_context_badge(candle_change_pct, bench_change_pct, asset_type)

    # Tier 1: Hard Corporate Events (±2 days)
    earnings_event = _check_tier1_earnings(norm_symbol, timestamp, asset_type)

    # Tier 3: Verified News Headlines (±2 days)
    headlines = _fetch_tier3_headlines(norm_symbol, display_sym, timestamp, asset_type)

    # Assign strict funnel tier
    if earnings_event is not None:
        tier = "earnings"
        label = "Earnings / Corporate Event"
    elif headlines:
        tier = "news"
        label = "Verified News Catalyst"
    else:
        tier = "no_news"
        label = "No Specific News Catalyst"

    # Optional Gemini 2.5 Flash synthesis (only when GEMINI_API_KEY is present + verified facts exist)
    ai_summary = _synthesize_with_gemini(
        symbol=display_sym,
        date_str=date_str,
        candle_change_pct=candle_change_pct,
        benchmark_label=bench_label,
        benchmark_change_pct=bench_change_pct,
        context_badge=context_badge,
        earnings_event=earnings_event,
        headlines=headlines,
    )

    if ai_summary:
        summary = ai_summary
        ai_synthesized = True
    else:
        summary = _build_deterministic_summary(
            tier=tier,
            symbol_label=display_sym,
            candle_change_pct=candle_change_pct,
            benchmark_label=bench_label,
            benchmark_change_pct=bench_change_pct,
            context_badge=context_badge,
            earnings_event=earnings_event,
            headlines=headlines,
        )
        ai_synthesized = False

    payload = {
        "symbol": norm_symbol,
        "displaySymbol": display_sym,
        "timestamp": timestamp,
        "date": date_str,
        "interval": norm_interval,
        "tier": tier,
        "label": label,
        "contextBadge": context_badge,
        "benchmarkSymbol": bench_symbol,
        "benchmarkLabel": bench_label,
        "benchmarkChangePct": bench_change_pct,
        "candleChangePct": candle_change_pct,
        "summary": summary,
        "earningsEvent": earnings_event,
        "headlines": headlines,
        "aiSynthesized": ai_synthesized,
    }

    set_namespace_cached("catalyst", cache_key, payload)
    return {**payload, "cached": False}
