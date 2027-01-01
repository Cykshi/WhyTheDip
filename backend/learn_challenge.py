"""Endless Real-Chart Challenge Engine for WhyTheDip (Zero Paid APIs).

Serves unlimited blind real-market rounds (`40` visible + `10` hidden candles)
powered by cached/live daily market data:
- US equities, Indian (.NS) equities (strictly respecting today - 30 days SEBI lag), and Crypto
- Anti-spoiler OHLC normalization (indexed to 100.0 at first visible candle open)
- 3 pre-split plain-English clues computed strictly from beforeBars
- Post-guess reveal with real asset identity, dates, real entry/exit prices, and takeaway
"""

from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from cache import get_cached, set_cached
from market_data import (
    SEBI_LAG_DAYS,
    fetch_candles,
    is_indian_equity,
)

BEFORE_BARS = 40
AFTER_BARS = 10
MIN_BARS_REQUIRED = 60
MIN_MOVE_THRESHOLD = 0.025  # 2.5% minimum 10-bar outcome move for interesting rounds

CHALLENGE_POOLS: dict[str, list[tuple[str, str]]] = {
    "us": [
        ("NVDA", "NVIDIA Corp."),
        ("AAPL", "Apple Inc."),
        ("MSFT", "Microsoft Corp."),
        ("AMZN", "Amazon.com Inc."),
        ("META", "Meta Platforms Inc."),
        ("TSLA", "Tesla Inc."),
        ("AMD", "Advanced Micro Devices"),
        ("NFLX", "Netflix Inc."),
        ("GOOGL", "Alphabet Inc."),
        ("COST", "Costco Wholesale"),
    ],
    "india": [
        ("TCS.NS", "Tata Consultancy Services"),
        ("RELIANCE.NS", "Reliance Industries"),
        ("INFY.NS", "Infosys Ltd."),
        ("HDFCBANK.NS", "HDFC Bank Ltd."),
        ("ICICIBANK.NS", "ICICI Bank Ltd."),
        ("TITAN.NS", "Titan Company Ltd."),
    ],
    "crypto": [
        ("BTCUSDT", "Bitcoin"),
        ("ETHUSDT", "Ethereum"),
        ("SOLUSDT", "Solana"),
        ("BNBUSDT", "BNB"),
        ("DOGEUSDT", "Dogecoin"),
    ],
}


def _utc_iso_date(unix_ts: int) -> str:
    return datetime.fromtimestamp(int(unix_ts), tz=timezone.utc).strftime("%Y-%m-%d")


def _load_daily_series_for_challenge(symbol: str) -> Optional[dict[str, Any]]:
    """Reuse SQLite 1d candle cache first, else fetch live daily candles and cache."""
    cached = get_cached(symbol, "1d")
    if cached is not None:
        payload = cached[0]
        if isinstance(payload, dict) and payload.get("candles"):
            return payload

    try:
        fetched = fetch_candles(symbol, "1d")
        candles = fetched.get("candles") or []
        if not candles:
            return None
        payload = {
            "symbol": fetched["meta"]["symbol"],
            "displaySymbol": fetched["meta"].get("displaySymbol") or fetched["meta"]["symbol"],
            "displayName": fetched["meta"]["name"],
            "interval": "1d",
            "assetType": fetched["meta"]["assetType"],
            "currency": fetched["meta"]["currency"],
            "source": fetched["source"],
            "isLagged": fetched["isLagged"],
            "lagNote": fetched["lagNote"],
            "notice": fetched["notice"],
            "candles": candles,
        }
        set_cached(symbol, "1d", payload)
        return payload
    except Exception:
        return None


def _classify_last_candle(bar: dict[str, Any]) -> tuple[str, str]:
    """Return (plain_label, short_key) describing the final visible candle."""
    o = float(bar["open"])
    h = float(bar["high"])
    l = float(bar["low"])
    c = float(bar["close"])

    total_range = max(h - l, 1e-9)
    body = abs(c - o)
    upper_wick = max(0.0, h - max(o, c))
    lower_wick = max(0.0, min(o, c) - l)

    body_ratio = body / total_range
    upper_ratio = upper_wick / total_range
    lower_ratio = lower_wick / total_range
    is_bull = c >= o

    if lower_ratio >= 0.48 and body_ratio <= 0.36:
        return "Hammer (Long lower wick)", "hammer"
    if upper_ratio >= 0.48 and body_ratio <= 0.36:
        return "Upper Rejection Wick", "shooting_star"
    if body_ratio <= 0.12:
        return "Doji Tie (Indecision)", "doji"
    if body_ratio >= 0.62:
        return ("Strong Green", "strong_green") if is_bull else ("Heavy Red", "heavy_red")
    if upper_ratio >= 0.26 and lower_ratio >= 0.26 and body_ratio <= 0.36:
        return "Spinning Top (Pause)", "spinning_top"
    return ("Steady Green", "steady_green") if is_bull else ("Steady Red", "steady_red")


def _build_blind_clues(before_raw: list[dict[str, Any]]) -> tuple[dict[str, str], dict[str, Any]]:
    """Compute 3 beginner-friendly clues strictly from beforeBars (zero future leakage)."""
    last_bar = before_raw[-1]
    ref_10 = before_raw[-10] if len(before_raw) >= 10 else before_raw[0]
    ref_close = float(ref_10["close"])
    last_close = float(last_bar["close"])
    trend_pct = ((last_close - ref_close) / ref_close * 100.0) if ref_close > 0 else 0.0

    if trend_pct >= 1.2:
        recent_trend = f"Up +{trend_pct:.1f}% over last 10 bars"
    elif trend_pct <= -1.2:
        recent_trend = f"Down {trend_pct:.1f}% over last 10 bars"
    else:
        sign = "+" if trend_pct >= 0 else ""
        recent_trend = f"Sideways ({sign}{trend_pct:.1f}%) over last 10 bars"

    last_candle_label, candle_key = _classify_last_candle(last_bar)

    last_vol = max(0.0, float(last_bar.get("volume") or 0.0))
    prior_slice = before_raw[max(0, len(before_raw) - 21) : -1]
    prior_vols = [float(b.get("volume") or 0.0) for b in prior_slice if float(b.get("volume") or 0.0) > 0]
    avg_vol = (sum(prior_vols) / len(prior_vols)) if prior_vols else last_vol
    vol_ratio = (last_vol / avg_vol) if (avg_vol > 0 and last_vol > 0) else 1.0

    if vol_ratio >= 1.8:
        volume_signal = f"{vol_ratio:.1f}× normal volume (Busy)"
    elif vol_ratio <= 0.7:
        volume_signal = f"{vol_ratio:.1f}× normal volume (Quiet)"
    else:
        volume_signal = f"{vol_ratio:.1f}× normal volume"

    clues = {
        "recentTrend": recent_trend,
        "lastCandleLabel": last_candle_label,
        "volumeSignal": volume_signal,
    }
    stats = {
        "trendPct": trend_pct,
        "candleKey": candle_key,
        "candleLabel": last_candle_label,
        "volRatio": vol_ratio,
    }
    return clues, stats


def _build_takeaway(
    *,
    display_symbol: str,
    trend_pct: float,
    candle_key: str,
    vol_ratio: float,
    return_pct: float,
) -> str:
    """Write 1-2 plain-English sentences connecting pre-split setup to the actual 10-bar outcome."""
    went_up = return_pct >= 0
    ret_str = f"+{return_pct:.1f}%" if went_up else f"{return_pct:.1f}%"
    vol_note = f" on {vol_ratio:.1f}× normal volume" if vol_ratio >= 1.6 else ""

    if trend_pct <= -3.0 and went_up:
        if candle_key == "hammer":
            return (
                f"After a {trend_pct:.1f}% slide and a hammer candle{vol_note}, buyers stepped in "
                f"and drove a {ret_str} rebound in {display_symbol} over the next 10 sessions."
            )
        return (
            f"Following a {trend_pct:.1f}% pullback{vol_note}, selling pressure faded and "
            f"{display_symbol} bounced {ret_str} over the next 10 sessions."
        )

    if trend_pct <= -3.0 and not went_up:
        return (
            f"Momentum stayed weak after the {trend_pct:.1f}% drop{vol_note} — {display_symbol} "
            f"kept sliding another {ret_str} over the next 10 sessions instead of bouncing right away."
        )

    if trend_pct >= 3.0 and went_up:
        return (
            f"Buyers stayed firmly in control after the +{trend_pct:.1f}% run{vol_note}, pushing "
            f"{display_symbol} another {ret_str} higher over the next 10 sessions."
        )

    if trend_pct >= 3.0 and not went_up:
        if candle_key == "shooting_star":
            return (
                f"After climbing +{trend_pct:.1f}%, the upper rejection wick{vol_note} signaled profit-taking "
                f"and {display_symbol} pulled back {ret_str} over the next 10 sessions."
            )
        return (
            f"After a +{trend_pct:.1f}% rally{vol_note}, buyers took a breather and "
            f"{display_symbol} cooled off {ret_str} over the next 10 sessions."
        )

    direction_verb = "broke higher by" if went_up else "broke lower by"
    return (
        f"From a tight sideways range{vol_note}, {display_symbol} {direction_verb} {ret_str} "
        "over the following 10 sessions."
    )


def _normalize_bars(raw_bars: list[dict[str, Any]], scale: float) -> list[dict[str, float]]:
    normalized: list[dict[str, float]] = []
    for bar in raw_bars:
        normalized.append(
            {
                "open": round(float(bar["open"]) * scale, 4),
                "high": round(float(bar["high"]) * scale, 4),
                "low": round(float(bar["low"]) * scale, 4),
                "close": round(float(bar["close"]) * scale, 4),
                "volume": round(max(0.0, float(bar.get("volume") or 0.0)), 2),
            }
        )
    return normalized


def generate_learn_challenge(
    *,
    market: str = "all",
    exclude_symbols: Optional[list[str]] = None,
) -> dict[str, Any]:
    """Generate a single blind 40+10 bar real-chart challenge round."""
    norm_market = (market or "all").strip().lower()
    if norm_market not in ("all", "us", "india", "crypto"):
        norm_market = "all"

    excluded = {s.strip().upper() for s in (exclude_symbols or []) if s and s.strip()}

    pool: list[tuple[str, str, str]] = []  # (market_key, symbol, fallback_name)
    if norm_market == "all":
        for m_key, entries in CHALLENGE_POOLS.items():
            for sym, nm in entries:
                pool.append((m_key, sym, nm))
    else:
        for sym, nm in CHALLENGE_POOLS[norm_market]:
            pool.append((norm_market, sym, nm))

    preferred = [item for item in pool if item[1].upper() not in excluded]
    ordered_candidates = preferred if preferred else pool
    random.shuffle(ordered_candidates)
    # If preferred symbols somehow fail, append excluded ones at the very end as backup
    if preferred and len(preferred) < len(pool):
        backup = [item for item in pool if item[1].upper() in excluded]
        random.shuffle(backup)
        ordered_candidates.extend(backup)

    cutoff_ts_india = int(
        (datetime.now(timezone.utc) - timedelta(days=SEBI_LAG_DAYS)).timestamp()
    )

    last_error = "Could not load chart data for challenge."

    for m_key, sym, fallback_name in ordered_candidates:
        series = _load_daily_series_for_challenge(sym)
        if not series:
            continue

        raw_candles = series.get("candles") or []
        is_india = m_key == "india" or is_indian_equity(sym)

        # Belt-and-suspenders SEBI 30-day lag compliance for Indian (.NS / .BO) stocks
        if is_india:
            bars = [b for b in raw_candles if int(b["time"]) <= cutoff_ts_india]
        else:
            bars = list(raw_candles)

        if len(bars) < MIN_BARS_REQUIRED:
            continue

        # Prefer recent ~260 daily bars so dates feel fresh and relatable
        if len(bars) > 260:
            bars = bars[-260:]

        min_split = BEFORE_BARS
        max_split = len(bars) - AFTER_BARS
        if max_split <= min_split:
            continue

        # Smart split selection: prefer splits with >= 2.5% real 10-bar outcome move
        strong_indices: list[int] = []
        valid_indices: list[int] = []
        for idx in range(min_split, max_split + 1):
            entry_close = float(bars[idx - 1]["close"])
            exit_close = float(bars[idx + AFTER_BARS - 1]["close"])
            if entry_close <= 0 or exit_close <= 0:
                continue
            move = abs(exit_close - entry_close) / entry_close
            if move > 1e-6:
                valid_indices.append(idx)
            if move >= MIN_MOVE_THRESHOLD:
                strong_indices.append(idx)

        pick_pool = strong_indices if strong_indices else valid_indices
        if not pick_pool:
            continue

        split_idx = random.choice(pick_pool)
        before_raw = bars[split_idx - BEFORE_BARS : split_idx]
        after_raw = bars[split_idx : split_idx + AFTER_BARS]

        first_open = float(before_raw[0]["open"])
        if first_open <= 0:
            first_open = float(before_raw[0]["close"])
        if first_open <= 0:
            continue

        scale = 100.0 / first_open
        before_norm = _normalize_bars(before_raw, scale)
        after_norm = _normalize_bars(after_raw, scale)

        clues, clue_stats = _build_blind_clues(before_raw)

        entry_bar = before_raw[-1]
        exit_bar = after_raw[-1]
        real_entry = float(entry_bar["close"])
        real_exit = float(exit_bar["close"])
        return_pct = ((real_exit - real_entry) / real_entry * 100.0) if real_entry > 0 else 0.0
        direction = "up" if real_exit >= real_entry else "down"

        split_date = _utc_iso_date(int(entry_bar["time"]))
        end_date = _utc_iso_date(int(exit_bar["time"]))

        display_symbol = series.get("displaySymbol") or sym
        display_name = series.get("displayName") or fallback_name
        asset_type = "IN" if is_india else ("CRYPTO" if m_key == "crypto" else "US")
        native_currency = "INR" if is_india else "USD"

        takeaway = _build_takeaway(
            display_symbol=display_symbol,
            trend_pct=clue_stats["trendPct"],
            candle_key=clue_stats["candleKey"],
            vol_ratio=clue_stats["volRatio"],
            return_pct=return_pct,
        )

        return {
            "roundId": f"{sym}_{split_date}",
            "market": m_key,
            "beforeBars": before_norm,
            "afterBars": after_norm,
            "clues": clues,
            "reveal": {
                "symbol": sym,
                "displaySymbol": display_symbol,
                "name": display_name,
                "assetType": asset_type,
                "nativeCurrency": native_currency,
                "isDelayed30d": is_india,
                "splitDate": split_date,
                "endDate": end_date,
                "realEntryPrice": round(real_entry, 6),
                "realExitPrice": round(real_exit, 6),
                "returnPct": round(return_pct, 2),
                "direction": direction,
                "takeaway": takeaway,
            },
        }

    raise RuntimeError(last_error)
