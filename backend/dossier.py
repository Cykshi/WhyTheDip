"""Company & Asset Dossier Engine (Milestone 2): Present, Past, and Catalysts.

- Cached 24h in SQLite ('dossier' namespace)
- 100% functional with ZERO API keys (yfinance, Binance, GeckoTerminal, Pandas drawdowns)
- Optionally polishes catalysts with Gemini 2.5 Flash structured JSON if GEMINI_API_KEY is set
"""

from __future__ import annotations

import json
import logging
import math
import os
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
import numpy as np
import pandas as pd
import yfinance as yf
from pydantic import BaseModel

from cache import get_any_cached_candles, get_namespace_cached, set_namespace_cached
from market_data import (
    SEBI_LAG_NOTE,
    detect_symbol_meta,
    fetch_daily_history_for_analysis,
    fetch_dexscreener_pair,
    is_crypto_symbol,
    is_dex_symbol,
    is_indian_equity,
    normalize_symbol,
    parse_dex_symbol,
)
from market_provider import (
    INDIA_VALUATION_LAG_NOTE,
    apply_india_30d_lag,
    get_india_30d_cutoff_date,
)

logger = logging.getLogger(__name__)

CRYPTO_DESCRIPTIONS: dict[str, str] = {
    "BTC": (
        "Bitcoin is the original decentralized proof-of-work blockchain network with a hard supply cap "
        "of 21 million coins. Traders and institutions widely track it as the benchmark liquidity anchor "
        "for the entire digital-asset market."
    ),
    "ETH": (
        "Ethereum is the leading programmable smart-contract blockchain powering decentralized finance (DeFi), "
        "stablecoins, NFTs, and Layer-2 rollups. ETH is used to pay network gas fees and secure the chain via staking."
    ),
    "SOL": (
        "Solana is a high-throughput Layer-1 blockchain designed for low-latency, low-fee decentralized "
        "exchanges, consumer apps, and on-chain trading. SOL is used for transaction fees and proof-of-stake validation."
    ),
    "BNB": (
        "BNB is the native utility token of the BNB Chain ecosystem and Binance exchange ecosystem, "
        "used for on-chain gas fees, DeFi liquidity, and trading-fee discounts."
    ),
}


class _GeminiCatalystsSchema(BaseModel):
    bullishDrivers: list[str]
    dipTriggers: list[str]


def _trim_sentences(text: str, max_sentences: int = 3, max_chars: int = 440) -> str:
    clean = " ".join(str(text or "").split()).strip()
    if not clean:
        return ""
    parts = [p.strip() for p in clean.split(". ") if p.strip()]
    selected = ". ".join(parts[:max_sentences])
    if not selected.endswith("."):
        selected += "."
    if len(selected) > max_chars:
        cut = selected[:max_chars].rsplit(" ", 1)[0].rstrip(",;:")
        return f"{cut}…"
    return selected


def _format_compact_currency(value: Optional[float], currency: str) -> str:
    if value is None or not math.isfinite(value) or value <= 0:
        return "N/A"
    if value >= 1_000_000_000_000:
        return f"{currency}{value / 1_000_000_000_000:.2f}T"
    if value >= 1_000_000_000:
        return f"{currency}{value / 1_000_000_000:.2f}B"
    if value >= 1_000_000:
        return f"{currency}{value / 1_000_000:.2f}M"
    if value >= 1_000:
        return f"{currency}{value / 1_000:.1f}K"
    return f"{currency}{value:.0f}"


def _utc_date_from_ts(ts: int) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")


def _compute_past_drawdowns(
    candles: list[dict[str, Any]],
    is_lagged: bool,
) -> dict[str, Any]:
    """Deterministically compute Top 3 Historical Crashes / Major Drawdowns & 52W range via Pandas."""
    if not candles or len(candles) < 5:
        return {
            "periodLabel": "Limited Price History",
            "historyBars": len(candles),
            "high52w": None,
            "low52w": None,
            "currentPrice": None,
            "positionPct": None,
            "topDrawdowns": [],
        }

    df = pd.DataFrame(candles)
    df["dt"] = pd.to_datetime(df["time"], unit="s", utc=True)
    df = df.sort_values("time").reset_index(drop=True)

    # 52-week range (approx last 252 trading days for stocks, or last 365 calendar days)
    latest_ts = int(df["time"].iloc[-1])
    one_year_ago = latest_ts - 365 * 86400
    recent = df[df["time"] >= one_year_ago]
    if recent.empty:
        recent = df

    high_52w = float(recent["high"].max())
    low_52w = float(recent["low"].min())
    current_price = float(df["close"].iloc[-1])
    span = high_52w - low_52w
    position_pct = round(((current_price - low_52w) / span) * 100.0, 1) if span > 1e-12 else 50.0
    position_pct = max(0.0, min(100.0, position_pct))

    # Extract distinct peak-to-trough drawdown episodes
    episodes: list[dict[str, Any]] = []
    peak_price = float(df["high"].iloc[0])
    peak_ts = int(df["time"].iloc[0])

    in_drawdown = False
    trough_price = peak_price
    trough_ts = peak_ts
    ep_start_ts = peak_ts
    ep_peak_price = peak_price

    for row in df.itertuples(index=False):
        bar_ts = int(row.time)
        bar_high = float(row.high)
        bar_low = float(row.low)

        if bar_high >= peak_price:
            if in_drawdown:
                drop_pct = (trough_price - ep_peak_price) / ep_peak_price * 100.0
                if drop_pct <= -5.0:
                    recovery_days = max(1, int(round((bar_ts - trough_ts) / 86400)))
                    episodes.append(
                        {
                            "startDate": _utc_date_from_ts(ep_start_ts),
                            "troughDate": _utc_date_from_ts(trough_ts),
                            "recoveryDate": _utc_date_from_ts(bar_ts),
                            "peakPrice": round(ep_peak_price, 6),
                            "troughPrice": round(trough_price, 6),
                            "dropPct": round(drop_pct, 2),
                            "recoveryDays": recovery_days,
                            "recovered": True,
                        }
                    )
                in_drawdown = False

            peak_price = bar_high
            peak_ts = bar_ts
            trough_price = bar_high
            trough_ts = bar_ts
            ep_start_ts = bar_ts
            ep_peak_price = bar_high
        else:
            current_dd = (bar_low - peak_price) / peak_price * 100.0
            if not in_drawdown and current_dd <= -5.0:
                in_drawdown = True
                ep_start_ts = peak_ts
                ep_peak_price = peak_price
                trough_price = bar_low
                trough_ts = bar_ts
            elif in_drawdown and bar_low < trough_price:
                trough_price = bar_low
                trough_ts = bar_ts

    # Capture ongoing / unrecovered drawdown at the end of the series
    if in_drawdown:
        drop_pct = (trough_price - ep_peak_price) / ep_peak_price * 100.0
        if drop_pct <= -5.0:
            episodes.append(
                {
                    "startDate": _utc_date_from_ts(ep_start_ts),
                    "troughDate": _utc_date_from_ts(trough_ts),
                    "recoveryDate": None,
                    "peakPrice": round(ep_peak_price, 6),
                    "troughPrice": round(trough_price, 6),
                    "dropPct": round(drop_pct, 2),
                    "recoveryDays": None,
                    "recovered": False,
                }
            )

    episodes.sort(key=lambda e: e["dropPct"])
    top_3 = episodes[:3]

    first_date = _utc_date_from_ts(int(df["time"].iloc[0]))
    last_date = _utc_date_from_ts(latest_ts)
    period_label = (
        f"{first_date} to {last_date} (30D SEBI Lagged)"
        if is_lagged
        else f"{first_date} to {last_date}"
    )

    return {
        "periodLabel": period_label,
        "historyBars": int(len(df)),
        "high52w": round(high_52w, 6),
        "low52w": round(low_52w, 6),
        "currentPrice": round(current_price, 6),
        "positionPct": position_pct,
        "topDrawdowns": top_3,
    }


def _compute_30d_volatility(candles: list[dict[str, Any]]) -> Optional[float]:
    if len(candles) < 10:
        return None
    closes = np.array([float(c["close"]) for c in candles[-31:]], dtype=float)
    if len(closes) < 6 or np.any(closes <= 0):
        return None
    returns = np.diff(closes) / closes[:-1]
    daily_vol = float(np.std(returns))
    # Annualized volatility (365 days for crypto)
    ann_vol = daily_vol * math.sqrt(365) * 100.0
    return round(ann_vol, 1)


def _extract_upcoming_events(
    ticker: yf.Ticker,
    info: dict[str, Any],
    *,
    is_lagged: bool = False,
) -> tuple[Optional[str], list[dict[str, Any]]]:
    """Extract next earnings date and ex-dividend date when available (filtered for 30d Indian lag)."""
    events: list[dict[str, Any]] = []
    next_earnings_iso: Optional[str] = None
    today = datetime.now(timezone.utc).date()
    cutoff_iso = get_india_30d_cutoff_date() if is_lagged else None

    # Check ticker.calendar (can be dict or DataFrame depending on yfinance version)
    try:
        cal = ticker.calendar
        if isinstance(cal, dict):
            ed = cal.get("Earnings Date")
            if isinstance(ed, list) and ed:
                dt_obj = ed[0]
                if hasattr(dt_obj, "isoformat"):
                    next_earnings_iso = dt_obj.isoformat()[:10]
            elif hasattr(ed, "isoformat"):
                next_earnings_iso = ed.isoformat()[:10]

            ex_div = cal.get("Ex-Dividend Date")
            if hasattr(ex_div, "isoformat"):
                ex_iso = ex_div.isoformat()[:10]
                if cutoff_iso is None or ex_iso <= cutoff_iso:
                    try:
                        ex_d = datetime.strptime(ex_iso, "%Y-%m-%d").date()
                        days_until = (ex_d - today).days
                        if days_until >= -7 or is_lagged:
                            events.append(
                                {
                                    "type": "dividend",
                                    "label": "Ex-Dividend Date",
                                    "date": ex_iso,
                                    "daysUntil": days_until,
                                }
                            )
                    except ValueError:
                        pass
    except Exception as exc:
        logger.debug("dossier: calendar parse skipped for %s: %s", getattr(ticker, "ticker", "unknown"), type(exc).__name__)

    # Fallback: check info earningsTimestamp
    if not next_earnings_iso:
        ts = info.get("earningsTimestamp") or info.get("earningsTimestampStart")
        if isinstance(ts, (int, float)) and ts > 0:
            next_earnings_iso = _utc_date_from_ts(int(ts))

    if next_earnings_iso:
        norm_ed = next_earnings_iso[:10]
        if cutoff_iso is not None and norm_ed > cutoff_iso:
            # Exclude post-cutoff earnings dates inside/after the 30-day Indian lag window
            next_earnings_iso = None
        else:
            try:
                ed_date = datetime.strptime(norm_ed, "%Y-%m-%d").date()
                days_until = (ed_date - today).days
                events.insert(
                    0,
                    {
                        "type": "earnings",
                        "label": "Next Earnings Report",
                        "date": norm_ed,
                        "daysUntil": days_until,
                    },
                )
            except ValueError:
                pass

    # Final guard: strictly exclude any event date newer than the 30-day India cutoff
    if cutoff_iso is not None:
        events = [ev for ev in events if str(ev.get("date") or "")[:10] <= cutoff_iso]

    return next_earnings_iso, events


def _build_stock_dossier(
    symbol: str,
    meta: dict[str, str],
    daily_candles: list[dict[str, Any]],
    *,
    is_lagged: bool = False,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Build Present vitals + Catalysts context for US / Indian stocks via yfinance."""
    ticker = yf.Ticker(symbol)
    info_failed = False
    try:
        info = ticker.info or {}
    except Exception as exc:
        logger.warning("yfinance ticker.info failed for %s: %s", symbol, exc)
        info = {}
        info_failed = True

    if info_failed and not daily_candles:
        raise RuntimeError(f"Unable to fetch company profile or history for {symbol}.")

    currency = meta["currency"]
    raw_summary = info.get("longBusinessSummary") or ""
    summary = _trim_sentences(raw_summary) or (
        f"{meta['name']} ({symbol}) is a publicly traded equity. Explore its candlestick price action, "
        "historical drawdowns, and key financial vitals below."
    )

    sector = info.get("sector") or "Equity"
    industry = info.get("industry") or (
        "Indian NSE / BSE Market" if meta["assetType"] == "IN" else "Public Equity"
    )
    website = info.get("website") if isinstance(info.get("website"), str) else None
    country = info.get("country") if isinstance(info.get("country"), str) else None
    employees = (
        int(info["fullTimeEmployees"])
        if isinstance(info.get("fullTimeEmployees"), (int, float)) and info["fullTimeEmployees"] > 0
        else None
    )

    if is_lagged:
        # Suppress live price-derived valuation fields (market cap, P/E, P/B, P/S, yield, live targets)
        market_cap_num = None
    else:
        market_cap = info.get("marketCap")
        market_cap_num = (
            float(market_cap) if isinstance(market_cap, (int, float)) and market_cap > 0 else None
        )

    next_earnings_iso, upcoming_events = _extract_upcoming_events(
        ticker, info, is_lagged=is_lagged
    )

    # 1. Growth (Revenue Growth YoY)
    rev_growth = info.get("revenueGrowth")
    if isinstance(rev_growth, (int, float)) and math.isfinite(rev_growth):
        rg_pct = rev_growth * 100.0
        rg_status = "healthy" if rg_pct >= 12 else ("watch" if rg_pct >= 0 else "risk")
        rg_val = f"{'+' if rg_pct > 0 else ''}{rg_pct:.1f}%"
        rg_detail = "Strong top-line expansion" if rg_status == "healthy" else (
            "Modest positive sales growth" if rg_status == "watch" else "Revenue shrinking YoY"
        )
    else:
        rg_pct = None
        rg_status = "na"
        rg_val = "N/A"
        rg_detail = "Not reported by feed"

    # 2. Profitability (Net Profit Margin)
    margin = info.get("profitMargins")
    if isinstance(margin, (int, float)) and math.isfinite(margin):
        mg_pct = margin * 100.0
        mg_status = "healthy" if mg_pct >= 12 else ("watch" if mg_pct > 0 else "risk")
        mg_val = f"{mg_pct:.1f}%"
        mg_detail = "High earnings efficiency" if mg_status == "healthy" else (
            "Thin but positive margin" if mg_status == "watch" else "Currently unprofitable"
        )
    else:
        mg_pct = None
        mg_status = "na"
        mg_val = "N/A"
        mg_detail = "Not reported by feed"

    # 3. Debt Safety (Debt-to-Equity)
    dte_raw = info.get("debtToEquity")
    if isinstance(dte_raw, (int, float)) and math.isfinite(dte_raw) and dte_raw >= 0:
        # yfinance reports debtToEquity as a percentage (e.g. 45.2 means 0.45x)
        dte_ratio = dte_raw / 100.0 if dte_raw > 5 else dte_raw
        dte_status = "healthy" if dte_ratio < 1.0 else ("watch" if dte_ratio <= 2.0 else "risk")
        dte_val = f"{dte_ratio:.2f}×"
        dte_detail = "Conservative balance sheet" if dte_status == "healthy" else (
            "Moderate leverage" if dte_status == "watch" else "Heavy debt burden"
        )
    else:
        dte_ratio = None
        dte_status = "na"
        dte_val = "N/A"
        dte_detail = "Not reported by feed"

    # 4. Valuation (Trailing P/E Ratio, fallback Forward P/E) — suppressed for 30d-lagged Indian stocks
    if is_lagged:
        pe_val_num = None
        pe_status = "na"
        pe_val = "30d lag"
        pe_detail = "Hidden to respect India 30-day lag"
        valuation_vital = {
            "id": "valuation",
            "label": "Live Valuation (Hidden)",
            "jargonTerm": "Live Valuation · 30d Lag",
            "value": pe_val,
            "status": pe_status,
            "detail": pe_detail,
            "tooltip": INDIA_VALUATION_LAG_NOTE,
        }
    else:
        pe_raw = info.get("trailingPE") or info.get("forwardPE")
        pe_label_suffix = "" if info.get("trailingPE") else " (Fwd)"
        if isinstance(pe_raw, (int, float)) and math.isfinite(pe_raw) and pe_raw > 0:
            pe_val_num = float(pe_raw)
            pe_status = "healthy" if pe_val_num <= 28 else ("watch" if pe_val_num <= 55 else "risk")
            pe_val = f"{pe_val_num:.1f}×{pe_label_suffix}"
            pe_detail = "Reasonable earnings multiple" if pe_status == "healthy" else (
                "Growth expectations priced in" if pe_status == "watch" else "Priced for high growth — sensitive to misses"
            )
        else:
            pe_val_num = None
            pe_status = "risk" if (mg_pct is not None and mg_pct < 0) else "na"
            pe_val = "Loss" if pe_status == "risk" else "N/A"
            pe_detail = "No positive trailing earnings" if pe_status == "risk" else "Not reported by feed"
        valuation_vital = {
            "id": "valuation",
            "label": "Valuation",
            "jargonTerm": "Trailing P/E Ratio",
            "value": pe_val,
            "status": pe_status,
            "detail": pe_detail,
            "tooltip": (
                "Price-to-Earnings (P/E) shows how many years of current annual profits investors "
                "are paying for one share. High P/E stocks can rally fast, but tend to dip sharply on earnings misses."
            ),
        }

    vitals = [
        {
            "id": "growth",
            "label": "Growth",
            "jargonTerm": "Revenue Growth YoY",
            "value": rg_val,
            "status": rg_status,
            "detail": rg_detail,
            "tooltip": (
                "Year-over-Year Revenue Growth measures how fast total sales are expanding compared "
                "to the same quarter a year ago. Double-digit growth usually reflects strong customer demand."
            ),
        },
        {
            "id": "profitability",
            "label": "Profitability",
            "jargonTerm": "Net Profit Margin",
            "value": mg_val,
            "status": mg_status,
            "detail": mg_detail,
            "tooltip": (
                f"Net Profit Margin shows how much of every {currency}100 in sales remains as pure profit "
                "after all costs, interest, and taxes. Higher margins cushion downturns."
            ),
        },
        {
            "id": "debt",
            "label": "Debt Safety",
            "jargonTerm": "Debt-to-Equity",
            "value": dte_val,
            "status": dte_status,
            "detail": dte_detail,
            "tooltip": (
                "Debt-to-Equity compares total borrowed money to shareholders' equity. Below 1.0× "
                "generally signals a conservative balance sheet; above 2.0× raises risk when rates rise."
            ),
        },
        valuation_vital,
    ]

    # Grounded deterministic drivers & dip triggers (educational — zero buy/sell advice)
    bullish_drivers: list[str] = []
    dip_triggers: list[str] = []

    if rg_pct is not None and rg_pct >= 12:
        bullish_drivers.append(
            f"Sustaining strong sales momentum ({rg_val} YoY revenue growth) reinforces market confidence in {sector} demand."
        )
    elif rg_pct is not None and rg_pct > 0:
        bullish_drivers.append(
            f"Re-accelerating top-line revenue above its current {rg_val} YoY pace could attract fresh institutional interest."
        )
    else:
        bullish_drivers.append(
            f"Returning to consistent YoY revenue expansion in {industry} is typically a key catalyst for re-rating."
        )

    if mg_pct is not None and mg_pct >= 12:
        bullish_drivers.append(
            f"Healthy {mg_val} net profit margins give the business operating leverage and resilience during sector slowdowns."
        )
    else:
        bullish_drivers.append(
            f"Expanding operating and net profit margins (currently {mg_val}) tends to drive strong earnings surprises."
        )

    if next_earnings_iso:
        bullish_drivers.append(
            f"Upbeat guidance or better-than-expected results around the upcoming {next_earnings_iso} earnings report."
        )
    else:
        bullish_drivers.append(
            f"Favorable {sector} industry tailwinds, new product cycles, or upward analyst earnings revisions."
        )

    # Dip triggers grounded in actual metrics
    if pe_val_num is not None and pe_val_num > 35:
        dip_triggers.append(
            f"Elevated valuation ({pe_val} P/E) leaves little room for error — even a minor guidance slowdown can trigger sharp multiple compression."
        )
    elif mg_pct is not None and mg_pct < 0:
        dip_triggers.append(
            f"Negative profit margin ({mg_val}) increases sensitivity to financing costs and investor risk-off cycles."
        )
    else:
        dip_triggers.append(
            f"Earnings misses or softer forward revenue guidance relative to market expectations in {industry}."
        )

    if dte_ratio is not None and dte_ratio > 1.2:
        dip_triggers.append(
            f"Higher leverage ({dte_val} Debt-to-Equity) can amplify downside pressure if interest rates stay elevated or cash flow slows."
        )
    else:
        dip_triggers.append(
            f"Broad {sector} rotation, macro interest-rate shocks, or index-wide pullbacks dragging down correlated stocks."
        )

    vol_30d = _compute_30d_volatility(daily_candles)
    if vol_30d is not None and vol_30d >= 40:
        dip_triggers.append(
            f"High realized volatility (~{vol_30d:.0f}% annualized over the last 30 bars) means sudden 5–10% swings are statistically normal."
        )
    else:
        dip_triggers.append(
            "Profit-taking after strong multi-month rallies or margin pressure from rising input and competition costs."
        )

    present = {
        "summary": summary,
        "sector": sector,
        "industry": industry,
        "website": website,
        "country": country,
        "fullTimeEmployees": employees,
        "marketCap": market_cap_num,
        "marketCapFormatted": "30d lag" if is_lagged else _format_compact_currency(market_cap_num, currency),
        "trailingPE": None if is_lagged else (
            round(float(info["trailingPE"]), 2)
            if isinstance(info.get("trailingPE"), (int, float)) and math.isfinite(info["trailingPE"]) and info["trailingPE"] > 0
            else None
        ),
        "forwardPE": None if is_lagged else (
            round(float(info["forwardPE"]), 2)
            if isinstance(info.get("forwardPE"), (int, float)) and math.isfinite(info["forwardPE"]) and info["forwardPE"] > 0
            else None
        ),
        "targetMeanPrice": None if is_lagged else (
            round(float(info["targetMeanPrice"]), 4)
            if isinstance(info.get("targetMeanPrice"), (int, float)) and math.isfinite(info["targetMeanPrice"]) and info["targetMeanPrice"] > 0
            else None
        ),
        "valuationLagNote": INDIA_VALUATION_LAG_NOTE if is_lagged else None,
        "currency": currency,
        "nextEarningsDate": next_earnings_iso,
        "vitals": vitals,
    }

    catalysts = {
        "upcomingEvents": upcoming_events,
        "bullishDrivers": bullish_drivers[:3],
        "dipTriggers": dip_triggers[:3],
    }

    return present, catalysts


def _build_crypto_or_dex_dossier(
    symbol: str,
    meta: dict[str, str],
    daily_candles: list[dict[str, Any]],
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Build Present vitals + Catalysts context tailored for CEX Crypto and On-Chain DEX pools."""
    vol_24h: Optional[float] = None
    liquidity_or_fdv: Optional[float] = None
    liquidity_label = "Pool Liquidity / FDV"
    fdv_val: Optional[float] = None
    sector = "On-Chain DEX" if is_dex_symbol(symbol) else "24/7 Crypto Spot/Perp"
    industry = meta.get("network") or "Digital Assets"
    summary = ""

    if is_dex_symbol(symbol):
        network, pool_addr = parse_dex_symbol(symbol)
        ds_pair = fetch_dexscreener_pair(network, pool_addr)
        if ds_pair:
            vol_24h = ds_pair.get("volume24hUsd")
            liquidity_or_fdv = ds_pair.get("liquidityUsd")
            fdv_val = ds_pair.get("fdvUsd") or ds_pair.get("marketCapUsd")
            industry = ds_pair.get("network") or industry
            dex_name = ds_pair.get("dexName") or "DEX"
            pool_name = ds_pair.get("displaySymbol") or meta.get("displaySymbol") or symbol
            summary = (
                f"{pool_name} is an on-chain {dex_name} liquidity pool on {industry}. "
                "Prices update continuously 24/7 based on automated market-maker (AMM) pool reserves and on-chain swaps."
            )
        if not summary:
            summary = (
                f"{meta.get('displaySymbol', symbol)} trades on-chain via a decentralized exchange pool on {industry}. "
                "On-chain pools settle 24/7 and can exhibit sharper wicks when liquidity is thin."
            )
    else:
        base = symbol.upper().replace("USDT", "").replace("-USD", "")
        binance_sym = f"{base}USDT"
        for url in (
            "https://api.binance.com/api/v3/ticker/24hr",
            "https://data-api.binance.vision/api/v3/ticker/24hr",
            "https://fapi.binance.com/fapi/v1/ticker/24hr",
        ):
            try:
                with httpx.Client(timeout=5.0) as client:
                    resp = client.get(url, params={"symbol": binance_sym})
                    if resp.status_code == 200:
                        row = resp.json()
                        qv = float(row.get("quoteVolume") or 0.0)
                        if qv > 0:
                            vol_24h = qv
                            break
            except Exception as exc:
                logger.debug("dossier: binance 24hr ticker attempt failed for %s: %s", binance_sym, type(exc).__name__)
                continue

        # Try yfinance market cap for major crypto pairs
        try:
            yf_info = yf.Ticker(f"{base}-USD").info or {}
            mc = yf_info.get("marketCap")
            if isinstance(mc, (int, float)) and mc > 0:
                fdv_val = float(mc)
                liquidity_or_fdv = fdv_val
                liquidity_label = "Market Cap"
        except Exception as exc:
            logger.debug("dossier: yfinance crypto market cap lookup skipped for %s: %s", base, type(exc).__name__)

        summary = CRYPTO_DESCRIPTIONS.get(
            base,
            f"{base} ({meta.get('displaySymbol', symbol)}) is a 24/7 actively traded digital asset pair. "
            "Crypto markets never close, making volatility management and liquidity checks essential for beginners.",
        )

    vol_30d = _compute_30d_volatility(daily_candles)

    # 1. 24h Volume
    if vol_24h is not None and vol_24h > 0:
        v_status = "healthy" if vol_24h >= 5_000_000 else ("watch" if vol_24h >= 250_000 else "risk")
        v_val = _format_compact_currency(vol_24h, "$")
        v_detail = "Deep 24h trading activity" if v_status == "healthy" else (
            "Moderate turnover" if v_status == "watch" else "Thin volume — watch slippage"
        )
    else:
        v_status = "na"
        v_val = "N/A"
        v_detail = "Live 24h volume unavailable"

    # 2. Pool Liquidity / FDV
    metric_liq = liquidity_or_fdv or fdv_val
    if metric_liq is not None and metric_liq > 0:
        if is_dex_symbol(symbol):
            l_status = "healthy" if metric_liq >= 500_000 else ("watch" if metric_liq >= 50_000 else "risk")
        else:
            l_status = "healthy" if metric_liq >= 1_000_000_000 else ("watch" if metric_liq >= 100_000_000 else "risk")
        l_val = _format_compact_currency(metric_liq, "$")
        if is_dex_symbol(symbol) and fdv_val:
            l_detail = f"FDV {_format_compact_currency(fdv_val, '$')}"
        else:
            l_detail = "Strong market size" if l_status == "healthy" else (
                "Mid-tier liquidity" if l_status == "watch" else "Low liquidity pool"
            )
    else:
        l_status = "na"
        l_val = "N/A"
        l_detail = "Liquidity data unavailable"

    # 3. Volatility (30d)
    if vol_30d is not None:
        vol_status = "healthy" if vol_30d <= 55 else ("watch" if vol_30d <= 100 else "risk")
        vol_val = f"{vol_30d:.0f}%"
        vol_detail = "Contained crypto swings" if vol_status == "healthy" else (
            "Active daily swings" if vol_status == "watch" else "Extreme swing risk"
        )
    else:
        vol_status = "na"
        vol_val = "N/A"
        vol_detail = "Need 10+ daily bars"

    # 4. Market Depth (combined liquidity/volume health)
    if v_status == "healthy" and l_status in ("healthy", "na"):
        d_status, d_val, d_detail = "healthy", "Deep", "Tighter spreads & smoother fills"
    elif v_status == "risk" or l_status == "risk":
        d_status, d_val, d_detail = "risk", "Shallow", "Large orders can move price sharply"
    elif v_status == "na" and l_status == "na":
        d_status, d_val, d_detail = "na", "N/A", "Depth unavailable"
    else:
        d_status, d_val, d_detail = "watch", "Moderate", "Watch wick spikes on lower timeframes"

    vitals = [
        {
            "id": "volume24h",
            "label": "24h Volume",
            "jargonTerm": "24h Dollar Turnover",
            "value": v_val,
            "status": v_status,
            "detail": v_detail,
            "tooltip": (
                "Total dollar value traded over the past 24 hours. Higher turnover generally means "
                "more real participants and cleaner candlestick patterns."
            ),
        },
        {
            "id": "liquidity",
            "label": liquidity_label,
            "jargonTerm": "Pool Reserve / Cap",
            "value": l_val,
            "status": l_status,
            "detail": l_detail,
            "tooltip": (
                "On DEX pools, Reserve Liquidity is the capital locked in the pool that absorbs buys and sells. "
                "Low liquidity pools can experience violent price slippage from a single whale trade."
            ),
        },
        {
            "id": "volatility30d",
            "label": "Volatility (30d)",
            "jargonTerm": "Annualized Realized Vol",
            "value": vol_val,
            "status": vol_status,
            "detail": vol_detail,
            "tooltip": (
                "Measures how wildly daily returns have swung over the last 30 bars, scaled to an annual rate. "
                "Readings above 100% warn of frequent double-digit swings."
            ),
        },
        {
            "id": "depth",
            "label": "Market Depth",
            "jargonTerm": "Order-Book / Pool Resilience",
            "value": d_val,
            "status": d_status,
            "detail": d_detail,
            "tooltip": (
                "Estimates how easily the market absorbs large buy or sell orders without triggering "
                "long stop-hunt wicks or sudden flash dips."
            ),
        },
    ]

    bullish_drivers = [
        "Sustained inflows into Bitcoin and major spot/ETF venues often lift risk appetite across the broader crypto market.",
        f"Rising 24h volume (currently {v_val}) alongside higher-low price structure signals genuine buyer accumulation.",
        (
            "Growing on-chain liquidity, new exchange listings, or ecosystem adoption can narrow spreads and stabilize trends."
            if is_dex_symbol(symbol)
            else "Network upgrades, developer/DeFi activity growth, and positive funding/spot demand balance."
        ),
    ]

    dip_triggers = [
        "Bitcoin drawdowns or sudden macro risk-off headlines frequently trigger cascading leveraged liquidations across crypto.",
        (
            f"Thin DEX liquidity ({l_val}) increases whale exit impact, slippage, and sharp stop-hunt wicks."
            if is_dex_symbol(symbol)
            else f"Elevated 30-day realized volatility ({vol_val}) can produce sudden 10–25% pullbacks even inside uptrends."
        ),
        "Token unlocks, overheated perpetual futures funding rates, or abrupt drops in trading volume.",
    ]

    present = {
        "summary": summary,
        "sector": sector,
        "industry": industry,
        "marketCap": fdv_val or liquidity_or_fdv,
        "marketCapFormatted": _format_compact_currency(fdv_val or liquidity_or_fdv, "$"),
        "currency": "$",
        "nextEarningsDate": None,
        "vitals": vitals,
    }

    catalysts = {
        "upcomingEvents": [],
        "bullishDrivers": bullish_drivers,
        "dipTriggers": dip_triggers,
    }

    return present, catalysts


def _maybe_polish_catalysts_with_gemini(
    *,
    display_sym: str,
    present: dict[str, Any],
    past: dict[str, Any],
    catalysts: dict[str, Any],
) -> bool:
    """Optionally polish bullishDrivers & dipTriggers with Gemini 2.5 Flash using grounded data only."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return False
    try:
        from google import genai
        from google.genai import types
    except ImportError:
        return False

    context = {
        "asset": display_sym,
        "sector": present.get("sector"),
        "industry": present.get("industry"),
        "marketCap": present.get("marketCapFormatted"),
        "vitals": [{k: v[k] for k in ("label", "value", "status")} for v in present.get("vitals", [])],
        "topDrawdowns": past.get("topDrawdowns", []),
        "upcomingEvents": catalysts.get("upcomingEvents", []),
    }

    prompt = (
        "You are an educational market risk educator for beginner investors. "
        "Using ONLY the grounded JSON metrics below, produce exactly 3 concise bullishDrivers "
        "(factors that could support price) and exactly 3 concise dipTriggers (specific risks that could cause a dip). "
        "Rules: Plain English, under 22 words per bullet, strictly NO buy/sell/hold advice or price targets.\n\n"
        f"METRICS:\n{json.dumps(context)}"
    )

    try:
        client = genai.Client(api_key=api_key)
        model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_GeminiCatalystsSchema,
                temperature=0.2,
            ),
        )
        parsed = json.loads((response.text or "").strip())
        bull = [str(x).strip() for x in parsed.get("bullishDrivers", []) if str(x).strip()]
        bear = [str(x).strip() for x in parsed.get("dipTriggers", []) if str(x).strip()]
        if len(bull) >= 3 and len(bear) >= 3:
            catalysts["bullishDrivers"] = bull[:3]
            catalysts["dipTriggers"] = bear[:3]
            return True
    except Exception as exc:
        logger.warning("dossier: Gemini catalyst polish failed for %s: %s", display_sym, type(exc).__name__)
        return False
    return False


def get_company_dossier(symbol: str) -> dict[str, Any]:
    """Build or retrieve 24h-cached Company/Asset Dossier (Present, Past, Catalysts) with stale fallback."""
    norm_symbol = normalize_symbol(symbol)
    cache_key = f"v22::{norm_symbol}"
    cached = get_namespace_cached("dossier", cache_key)
    if cached is not None:
        payload, fetched_at = cached
        return {**payload, "cached": True, "fetchedAt": int(fetched_at)}

    # Keep any expired snapshot ready so transient upstream failures return stale data instead of 503
    stale_snapshot = get_namespace_cached("dossier", cache_key, allow_stale=True)

    meta = detect_symbol_meta(norm_symbol)
    is_lagged = is_indian_equity(norm_symbol)

    try:
        # For DEX pools, NEVER fire a second concurrent GeckoTerminal OHLCV call if any cached candles exist
        daily_candles: list[dict[str, Any]] = []
        history_failed = False
        if is_dex_symbol(norm_symbol):
            cached_any = get_any_cached_candles(norm_symbol)
            if cached_any is not None:
                _iv, cached_payload, _ts = cached_any
                daily_candles = cached_payload.get("candles") or []
            else:
                try:
                    daily_candles, fetched_meta = fetch_daily_history_for_analysis(norm_symbol, years=3)
                    meta = {**meta, **fetched_meta}
                except Exception as exc:
                    logger.warning("DEX dossier history fetch failed for %s: %s", norm_symbol, exc)
                    daily_candles = []
                    history_failed = True
        else:
            try:
                daily_candles, fetched_meta = fetch_daily_history_for_analysis(norm_symbol, years=3)
                meta = {**meta, **fetched_meta}
            except Exception as exc:
                logger.warning("Dossier history fetch failed for %s: %s", norm_symbol, exc)
                daily_candles = []
                history_failed = True

        if is_lagged and daily_candles:
            daily_candles = apply_india_30d_lag(daily_candles, norm_symbol)

        past = _compute_past_drawdowns(daily_candles, is_lagged=is_lagged)

        if is_dex_symbol(norm_symbol) or is_crypto_symbol(norm_symbol):
            present, catalysts = _build_crypto_or_dex_dossier(norm_symbol, meta, daily_candles)
            if history_failed and stale_snapshot is not None:
                raise RuntimeError(f"Upstream history unavailable for {norm_symbol}.")
        else:
            present, catalysts = _build_stock_dossier(
                norm_symbol,
                meta,
                daily_candles,
                is_lagged=is_lagged,
            )

        ai_polished = _maybe_polish_catalysts_with_gemini(
            display_sym=meta.get("displaySymbol") or norm_symbol,
            present=present,
            past=past,
            catalysts=catalysts,
        )
    except Exception as exc:
        logger.warning("Dossier build failed for %s: %s", norm_symbol, exc)
        if stale_snapshot is not None:
            stale_payload, stale_ts = stale_snapshot
            return {
                **stale_payload,
                "cached": True,
                "stale": True,
                "staleFallback": True,
                "fetchedAt": int(stale_ts),
            }
        raise

    as_of_date = (
        _utc_date_from_ts(int(daily_candles[-1]["time"]))
        if daily_candles
        else (get_india_30d_cutoff_date() if is_lagged else None)
    )

    payload = {
        "symbol": norm_symbol,
        "displaySymbol": meta.get("displaySymbol") or norm_symbol,
        "displayName": meta.get("name") or norm_symbol,
        "assetType": meta["assetType"],
        "currency": meta["currency"],
        "isLagged": is_lagged,
        "isDelayed30d": is_lagged,
        "asOfDate": as_of_date,
        "lagNote": SEBI_LAG_NOTE if is_lagged else None,
        "valuationLagNote": INDIA_VALUATION_LAG_NOTE if is_lagged else None,
        "aiPolished": ai_polished,
        "present": present,
        "past": past,
        "catalysts": catalysts,
    }

    fetched_at = set_namespace_cached("dossier", cache_key, payload)
    return {**payload, "cached": False, "fetchedAt": int(fetched_at)}
