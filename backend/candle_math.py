"""Deterministic candlestick anatomy, anomaly detection, and What-If math engine.

Pure mathematical computation — zero AI/LLM calls.
"""

from __future__ import annotations

import math
from typing import Any


def _format_pct(value: float) -> str:
    sign = "+" if value > 0 else ""
    return f"{sign}{value:.2f}%"


def _classify_pattern(
    *,
    direction: str,
    total_range: float,
    body_ratio: float,
    upper_wick_ratio: float,
    lower_wick_ratio: float,
    pct_change: float,
    z_score: float,
) -> str:
    """Classify a single bar into an intuitive, beginner-friendly candlestick pattern."""
    if total_range <= 1e-12 or body_ratio <= 0.10:
        return "Doji / Indecision"

    if lower_wick_ratio >= 0.55 and body_ratio <= 0.35 and upper_wick_ratio <= 0.15:
        return "Hammer / Buyer Rejection"

    if upper_wick_ratio >= 0.55 and body_ratio <= 0.35 and lower_wick_ratio <= 0.15:
        return "Shooting Star / Seller Rejection"

    if direction == "bullish" and body_ratio >= 0.75:
        return "Strong Bullish Push (Marubozu)"

    if direction == "bearish" and (
        (body_ratio >= 0.70 and (z_score <= -1.5 or pct_change <= -2.0))
        or z_score <= -2.0
        or pct_change <= -3.5
    ):
        return "Heavy Sell-Off"

    if direction == "bearish" and body_ratio >= 0.75:
        return "Strong Bearish Push (Marubozu)"

    if body_ratio <= 0.30 and upper_wick_ratio >= 0.25 and lower_wick_ratio >= 0.25:
        return "Spinning Top"

    if direction == "bullish" and body_ratio >= 0.55:
        return "Steady Bullish Advance"

    if direction == "bearish" and body_ratio >= 0.55:
        return "Steady Bearish Decline"

    return "Standard Bar"


def _build_explanation(
    *,
    direction: str,
    pct_change: float,
    body_ratio: float,
    upper_wick_ratio: float,
    lower_wick_ratio: float,
    volume_ratio: float,
    volume: float,
) -> list[str]:
    """Generate 3 concise, plain-English bullets covering Body, Wicks, and Volume."""
    body_pct = round(body_ratio * 100)
    upper_pct = round(upper_wick_ratio * 100)
    lower_pct = round(lower_wick_ratio * 100)
    move_str = _format_pct(pct_change)

    # 1. Body thickness — session control
    if body_ratio <= 0.10:
        body_bullet = (
            f"Razor-thin body ({body_pct}% of bar range, {move_str}) — buyers and sellers "
            f"finished in a near-tie, showing clear indecision."
        )
    elif direction == "bullish":
        if body_ratio >= 0.70:
            body_bullet = (
                f"Thick bullish body ({body_pct}% of range, {move_str}) — buyers controlled "
                f"almost the entire session from open to close."
            )
        elif body_ratio >= 0.40:
            body_bullet = (
                f"Moderate bullish body ({body_pct}% of range, {move_str}) — buyers won the "
                f"session, though price saw back-and-forth trading."
            )
        else:
            body_bullet = (
                f"Compact bullish body ({body_pct}% of range, {move_str}) — buyers edged ahead "
                f"by the close, but lacked dominant control."
            )
    elif direction == "bearish":
        if body_ratio >= 0.70:
            body_bullet = (
                f"Thick bearish body ({body_pct}% of range, {move_str}) — sellers dominated "
                f"from open to close with minimal relief."
            )
        elif body_ratio >= 0.40:
            body_bullet = (
                f"Moderate bearish body ({body_pct}% of range, {move_str}) — sellers kept "
                f"pressure on through the close despite brief bounces."
            )
        else:
            body_bullet = (
                f"Compact bearish body ({body_pct}% of range, {move_str}) — sellers finished "
                f"slightly ahead after contested trading."
            )
    else:
        body_bullet = (
            f"Flat body ({move_str}) — price closed right where it opened, leaving neither "
            f"side in clear control."
        )

    # 2. Upper/lower wicks — pushback / rejection
    if lower_wick_ratio >= 0.45 and upper_wick_ratio < 0.25:
        wick_bullet = (
            f"Long lower wick ({lower_pct}% of range) — sellers pushed price lower mid-bar, "
            f"but buyers aggressively absorbed the dip."
        )
    elif upper_wick_ratio >= 0.45 and lower_wick_ratio < 0.25:
        wick_bullet = (
            f"Long upper wick ({upper_pct}% of range) — buyers tried to rally higher, "
            f"but sellers stepped in and rejected those highs."
        )
    elif upper_wick_ratio >= 0.25 and lower_wick_ratio >= 0.25:
        wick_bullet = (
            f"Balanced wicks on both ends ({upper_pct}% upper, {lower_pct}% lower) — price "
            f"swung both ways as buyers and sellers tested each other."
        )
    elif upper_wick_ratio <= 0.12 and lower_wick_ratio <= 0.12:
        wick_bullet = (
            f"Minimal wicks ({upper_pct}% upper, {lower_pct}% lower) — almost no pushback "
            f"against the bar's direction, showing clean momentum."
        )
    elif lower_wick_ratio > upper_wick_ratio:
        wick_bullet = (
            f"Noticeable lower wick ({lower_pct}% lower vs {upper_pct}% upper) — mild "
            f"dip-buying cushioned the lows during the session."
        )
    else:
        wick_bullet = (
            f"Noticeable upper wick ({upper_pct}% upper vs {lower_pct}% lower) — some "
            f"profit-taking or supply appeared near the session highs."
        )

    # 3. Volume conviction
    if volume <= 0:
        vol_bullet = (
            "Volume data is zero or unavailable for this bar, so treat conviction with caution."
        )
    elif volume_ratio >= 2.5:
        vol_bullet = (
            f"Surging volume at {volume_ratio:.2f}× the 20-bar average — unusually heavy "
            f"crowd participation confirms strong conviction behind this move."
        )
    elif volume_ratio >= 1.5:
        vol_bullet = (
            f"Elevated volume at {volume_ratio:.2f}× the 20-bar average — above-normal "
            f"activity lends solid credibility to this price action."
        )
    elif volume_ratio >= 0.8:
        vol_bullet = (
            f"Typical volume at {volume_ratio:.2f}× the 20-bar average — steady, normal "
            f"participation without unusual urgency."
        )
    else:
        vol_bullet = (
            f"Light volume at {volume_ratio:.2f}× the 20-bar average — thin participation "
            f"suggests weaker conviction behind this bar."
        )

    return [body_bullet, wick_bullet, vol_bullet]


def enrich_candles(raw_candles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Compute anatomy metrics, rolling Z-scores, anomaly flags, patterns, and explanations."""
    n = len(raw_candles)
    if n == 0:
        return []

    pct_changes: list[float] = []
    volumes: list[float] = []
    for c in raw_candles:
        o = float(c["open"])
        cl = float(c["close"])
        pct = ((cl - o) / o * 100.0) if o > 0 else 0.0
        pct_changes.append(pct)
        volumes.append(max(0.0, float(c.get("volume", 0.0))))

    enriched: list[dict[str, Any]] = []

    for i, c in enumerate(raw_candles):
        o = float(c["open"])
        h = float(c["high"])
        l = float(c["low"])
        cl = float(c["close"])
        vol = volumes[i]
        pct_change = pct_changes[i]

        if abs(cl - o) <= 1e-12:
            direction = "neutral"
        elif cl > o:
            direction = "bullish"
        else:
            direction = "bearish"

        total_range = max(0.0, h - l)
        body = abs(cl - o)
        upper_wick = max(0.0, h - max(o, cl))
        lower_wick = max(0.0, min(o, cl) - l)

        if total_range > 1e-12:
            body_ratio = min(1.0, body / total_range)
            upper_wick_ratio = min(1.0, upper_wick / total_range)
            lower_wick_ratio = min(1.0, lower_wick / total_range)
        else:
            body_ratio = 0.0
            upper_wick_ratio = 0.0
            lower_wick_ratio = 0.0

        # Rolling 20-bar average volume (prior bars when available so spikes stand out cleanly)
        if i == 0:
            avg_vol = vol
        else:
            vol_window = [v for v in volumes[max(0, i - 20) : i] if v > 0]
            avg_vol = (sum(vol_window) / len(vol_window)) if vol_window else vol

        if avg_vol > 0 and vol > 0:
            volume_ratio = vol / avg_vol
        elif vol == 0:
            volume_ratio = 0.0
        else:
            volume_ratio = 1.0

        # Rolling 20-bar Z-score of bar returns
        if i >= 5:
            ret_window = pct_changes[max(0, i - 20) : i]
            mean_ret = sum(ret_window) / len(ret_window)
            variance = sum((r - mean_ret) ** 2 for r in ret_window) / len(ret_window)
            std_ret = math.sqrt(variance)
            if std_ret > 1e-9:
                z_score = (pct_change - mean_ret) / std_ret
            else:
                z_score = 0.0
        else:
            z_score = 0.0

        is_anomaly = bool(abs(z_score) >= 2.0 or volume_ratio >= 2.0)

        pattern = _classify_pattern(
            direction=direction,
            total_range=total_range,
            body_ratio=body_ratio,
            upper_wick_ratio=upper_wick_ratio,
            lower_wick_ratio=lower_wick_ratio,
            pct_change=pct_change,
            z_score=z_score,
        )

        explanation = _build_explanation(
            direction=direction,
            pct_change=pct_change,
            body_ratio=body_ratio,
            upper_wick_ratio=upper_wick_ratio,
            lower_wick_ratio=lower_wick_ratio,
            volume_ratio=volume_ratio,
            volume=vol,
        )

        enriched.append(
            {
                "time": int(c["time"]),
                "open": round(o, 6),
                "high": round(h, 6),
                "low": round(l, 6),
                "close": round(cl, 6),
                "volume": round(vol, 4),
                "pctChange": round(pct_change, 4),
                "direction": direction,
                "bodyRatio": round(body_ratio, 4),
                "upperWickRatio": round(upper_wick_ratio, 4),
                "lowerWickRatio": round(lower_wick_ratio, 4),
                "volumeRatio": round(volume_ratio, 4),
                "zScore": round(z_score, 4),
                "isAnomaly": is_anomaly,
                "pattern": pattern,
                "explanation": explanation,
            }
        )

    return enriched


def compute_what_if(
    candles: list[dict[str, Any]],
    *,
    entry_time: int,
    amount: float,
) -> dict[str, Any]:
    """Simulate a historical zero-money buy at entry_time and compute P&L, peak, drawdown, and curve."""
    if not candles:
        raise ValueError("No candle data available for simulation.")
    if amount <= 0:
        raise ValueError("Simulation amount must be greater than zero.")

    # Locate exact candle or first candle at/after entry_time
    entry_idx: int | None = None
    for idx, c in enumerate(candles):
        if int(c["time"]) == entry_time:
            entry_idx = idx
            break
    if entry_idx is None:
        for idx, c in enumerate(candles):
            if int(c["time"]) >= entry_time:
                entry_idx = idx
                break
    if entry_idx is None:
        entry_idx = len(candles) - 1

    entry_candle = candles[entry_idx]
    entry_price = float(entry_candle["close"])
    if entry_price <= 0:
        raise ValueError("Entry candle price must be positive.")

    shares_bought = amount / entry_price
    sub_series = candles[entry_idx:]
    latest_candle = sub_series[-1]
    current_price = float(latest_candle["close"])
    current_value = shares_bought * current_price
    profit_loss = current_value - amount
    return_pct = (profit_loss / amount) * 100.0

    # Track peak (best possible exit after entry) and worst dip (scariest drawdown after entry)
    peak_price = entry_price
    peak_time = int(entry_candle["time"])
    worst_price = entry_price
    worst_time = int(entry_candle["time"])

    equity_curve: list[dict[str, Any]] = []
    for offset, bar in enumerate(sub_series):
        bar_time = int(bar["time"])
        bar_close = float(bar["close"])
        bar_high = float(bar["high"])
        bar_low = float(bar["low"])

        equity_curve.append(
            {
                "time": bar_time,
                "value": round(shares_bought * bar_close, 2),
            }
        )

        # Evaluate post-entry extremes using bar high/low (and close)
        if offset > 0:
            if bar_high > peak_price:
                peak_price = bar_high
                peak_time = bar_time
            if bar_low < worst_price:
                worst_price = bar_low
                worst_time = bar_time

    peak_value = shares_bought * peak_price
    peak_return_pct = ((peak_value - amount) / amount) * 100.0
    worst_value = shares_bought * worst_price
    max_drawdown_pct = ((worst_price - entry_price) / entry_price) * 100.0

    return {
        "entryTime": int(entry_candle["time"]),
        "entryPrice": round(entry_price, 6),
        "amount": round(amount, 2),
        "sharesBought": round(shares_bought, 8),
        "currentTime": int(latest_candle["time"]),
        "currentPrice": round(current_price, 6),
        "currentValue": round(current_value, 2),
        "profitLoss": round(profit_loss, 2),
        "returnPct": round(return_pct, 2),
        "peakPrice": round(peak_price, 6),
        "peakValue": round(peak_value, 2),
        "peakReturnPct": round(peak_return_pct, 2),
        "peakDate": peak_time,
        "worstPrice": round(worst_price, 6),
        "worstValue": round(worst_value, 2),
        "maxDrawdownPct": round(max_drawdown_pct, 2),
        "worstDate": worst_time,
        "barsHeld": max(0, len(sub_series) - 1),
        "equityCurve": equity_curve,
    }
