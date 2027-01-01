"""Date-Exact Historical Catalyst Engine for WhyTheDip (Zero API Keys).

Explains *what actually happened on a specific clicked candle date* using:
1. Exact-date Google News RSS search (±2 days window, strictly verified ±3d pubDate,
   India 30-day SEBI lag respected — NEVER padded with unrelated recent news).
2. Free yfinance corporate action checks (earnings dates + EPS beat/miss, stock splits,
   ex-dividend dates — cached 24h in SQLite per stock).
3. Company-specific vs. whole-market wave check against SPY (US), ^NSEI (India),
   or BTCUSDT (Crypto altcoins).
4. Plain-English confidence verdict: "event" | "news" | "market" | "noise".
5. Dedicated SQLite `catalyst_cache` table keyed by `symbol + date`
   (6h TTL if within last 3 days, 7 days TTL if older).
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Optional
from urllib.parse import urlencode

import httpx
import pandas as pd
import yfinance as yf

from cache import (
    get_cached,
    get_catalyst_cached,
    get_namespace_cached,
    set_cached,
    set_catalyst_cached,
    set_namespace_cached,
)
from market_data import (
    SEBI_LAG_DAYS,
    detect_symbol_meta,
    fetch_candles,
    is_crypto_symbol,
    is_dex_symbol,
    is_indian_equity,
    normalize_symbol,
)

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

CRYPTO_BRAND_MAP: dict[str, str] = {
    "BTC": "Bitcoin",
    "ETH": "Ethereum",
    "SOL": "Solana",
    "BNB": "BNB",
    "XRP": "XRP",
    "DOGE": "Dogecoin",
    "ADA": "Cardano",
    "AVAX": "Avalanche",
    "LINK": "Chainlink",
    "DOT": "Polkadot",
    "MATIC": "Polygon",
    "POL": "Polygon",
    "LTC": "Litecoin",
    "SHIB": "Shiba Inu",
    "UNI": "Uniswap",
    "SUI": "Sui",
    "TON": "Toncoin",
    "PEPE": "Pepe",
}

CORPORATE_SUFFIX_RE = re.compile(
    r"\b(inc\.?|corp\.?|corporation|ltd\.?|limited|plc|holdings?|group|co\.?|company|n\.v\.|s\.a\.|ag|se|class\s+[a-z])\b",
    re.IGNORECASE,
)


def _format_human_date(d: date) -> str:
    return d.strftime("%b %d, %Y")


def _format_short_human_date(d: date) -> str:
    return d.strftime("%b %d")


def _clean_brand_name(raw_name: str, fallback: str) -> str:
    cleaned = CORPORATE_SUFFIX_RE.sub("", raw_name or "")
    cleaned = re.sub(r"[,\.\(\)]+", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned if len(cleaned) >= 2 else fallback


def _extract_crypto_base(symbol: str, display_symbol: str) -> str:
    raw = (display_symbol or symbol).strip().upper()
    if "/" in raw:
        return raw.split("/", 1)[0].strip()
    raw = re.sub(r"^DEX:[^:]+:", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"(USDT|USDC|BUSD|-USD|USD)$", "", raw, flags=re.IGNORECASE)
    return raw.strip() or symbol.upper()


def _build_news_query(
    symbol: str,
    display_symbol: str,
    name: str,
    asset_type: str,
) -> tuple[str, str, str, str]:
    """Return (query, hl, gl, ceid) tailored cleanly for US, India, or Crypto/DEX."""
    if asset_type == "IN":
        short_ticker = re.sub(r"\.(NS|BO)$", "", symbol, flags=re.IGNORECASE).upper()
        brand = _clean_brand_name(name, short_ticker)
        if brand.upper() == short_ticker:
            q = f'"{short_ticker}" share OR stock India'
        else:
            q = f'("{brand}" OR {short_ticker}) share'
        return q, "en-IN", "IN", "IN:en"

    if asset_type in ("CRYPTO", "DEX"):
        base = _extract_crypto_base(symbol, display_symbol)
        brand = CRYPTO_BRAND_MAP.get(base) or _clean_brand_name(name.split("•")[0], base)
        if brand.upper() == base.upper():
            q = f"{base} crypto"
        else:
            q = f"({brand} OR {base}) crypto"
        return q, "en-US", "US", "US:en"

    # US / global stock
    ticker = symbol.upper()
    brand = _clean_brand_name(name, ticker)
    if brand.upper() == ticker:
        q = f'"{ticker}" stock'
    else:
        q = f'("{brand}" OR {ticker}) stock'
    return q, "en-US", "US", "US:en"


def _title_tokens(title: str) -> set[str]:
    words = re.findall(r"[a-z0-9]{3,}", title.lower())
    stop = {"the", "and", "for", "with", "that", "this", "from", "are", "was", "has", "have", "its", "stock", "shares"}
    return {w for w in words if w not in stop}


def _is_near_duplicate(title: str, existing_token_sets: list[set[str]]) -> bool:
    toks = _title_tokens(title)
    if not toks:
        return True
    for other in existing_token_sets:
        if not other:
            continue
        inter = len(toks & other)
        union = len(toks | other)
        if union > 0 and (inter / union) >= 0.62:
            return True
    return False


def _build_relevance_keywords(
    symbol: str,
    display_symbol: str,
    name: str,
    asset_type: str,
) -> list[str]:
    """Build lowercase anchor terms so headlines genuinely talk about this asset."""
    anchors: set[str] = set()
    if asset_type in ("CRYPTO", "DEX"):
        base = _extract_crypto_base(symbol, display_symbol).lower()
        if len(base) >= 2:
            anchors.add(base)
        brand = CRYPTO_BRAND_MAP.get(base.upper()) or _clean_brand_name(name.split("•")[0], base)
        for tok in re.findall(r"[a-z0-9]{3,}", brand.lower()):
            anchors.add(tok)
    else:
        short_sym = re.sub(r"\.(NS|BO)$", "", symbol, flags=re.IGNORECASE).lower()
        if len(short_sym) >= 2:
            anchors.add(short_sym)
        brand = _clean_brand_name(name, short_sym)
        for tok in re.findall(r"[a-z0-9]{3,}", brand.lower()):
            if tok not in {"india", "global", "bank", "energy", "services", "motors", "systems"}:
                anchors.add(tok)
    return list(anchors)


def _title_mentions_asset(title: str, keywords: list[str]) -> bool:
    if not keywords:
        return True
    low = title.lower()
    for kw in keywords:
        if len(kw) <= 3:
            if re.search(rf"\b{re.escape(kw)}\b", low):
                return True
        else:
            if kw in low:
                return True
    return False


def _fetch_date_exact_google_news(
    *,
    symbol: str,
    display_symbol: str,
    name: str,
    asset_type: str,
    target_date: date,
    is_indian: bool,
) -> list[dict[str, Any]]:
    """Fetch exact-date Google News RSS headlines strictly within target_date ±3 days."""
    today_utc = datetime.now(timezone.utc).date()
    max_allowed_date = (
        today_utc - timedelta(days=SEBI_LAG_DAYS)
        if is_indian
        else today_utc + timedelta(days=1)
    )

    start_date = target_date - timedelta(days=2)
    end_date = min(target_date + timedelta(days=2), max_allowed_date)
    if end_date < start_date:
        end_date = start_date

    # Google News `before:` is exclusive, so add 1 day to include end_date
    before_exclusive = end_date + timedelta(days=1)

    query, hl, gl, ceid = _build_news_query(symbol, display_symbol, name, asset_type)
    relevance_keywords = _build_relevance_keywords(symbol, display_symbol, name, asset_type)
    full_q = f"{query} after:{start_date.isoformat()} before:{before_exclusive.isoformat()}"
    url = "https://news.google.com/rss/search?" + urlencode(
        {"q": full_q, "hl": hl, "gl": gl, "ceid": ceid}
    )

    try:
        with httpx.Client(
            timeout=5.5,
            follow_redirects=True,
            headers={"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/xml, text/xml"},
        ) as client:
            resp = client.get(url)
            if resp.status_code != 200 or not resp.text:
                return []
            xml_text = resp.text
    except Exception:
        return []

    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []

    candidates: list[tuple[int, dict[str, Any]]] = []
    for item in root.findall(".//item"):
        raw_title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        source_el = item.find("source")
        source_name = (source_el.text or "").strip() if source_el is not None else ""

        if not raw_title or not link or not pub_raw:
            continue

        try:
            pub_dt = parsedate_to_datetime(pub_raw)
            if pub_dt.tzinfo is None:
                pub_dt = pub_dt.replace(tzinfo=timezone.utc)
            else:
                pub_dt = pub_dt.astimezone(timezone.utc)
        except Exception:
            continue

        pub_date = pub_dt.date()

        # STRICT date verification: never include articles outside ±3 days or past India 30d cutoff
        day_diff = abs((pub_date - target_date).days)
        if day_diff > 3:
            continue
        if is_indian and pub_date > max_allowed_date:
            continue

        # Strip redundant " - Publisher" suffix that Google News appends to titles
        clean_title = raw_title
        if source_name and clean_title.endswith(f" - {source_name}"):
            clean_title = clean_title[: -(len(source_name) + 3)].strip()
        elif " - " in clean_title and not source_name:
            parts = clean_title.rsplit(" - ", 1)
            if 2 <= len(parts[1]) <= 40:
                clean_title = parts[0].strip()
                source_name = parts[1].strip()

        if not source_name:
            source_name = "Google News"

        # Ensure headline title actually references this company/coin (avoids off-topic mentions)
        if not _title_mentions_asset(clean_title, relevance_keywords):
            continue

        candidates.append(
            (
                day_diff,
                {
                    "title": clean_title,
                    "source": source_name,
                    "publisher": source_name,
                    "publishedDate": pub_date.isoformat(),
                    "publishedAt": int(pub_dt.timestamp()),
                    "url": link,
                },
            )
        )

    # Prefer articles closest to target_date, then newest within same day
    candidates.sort(key=lambda pair: (pair[0], -pair[1]["publishedAt"]))

    deduped: list[dict[str, Any]] = []
    seen_tokens: list[set[str]] = []
    for _, art in candidates:
        if _is_near_duplicate(art["title"], seen_tokens):
            continue
        seen_tokens.append(_title_tokens(art["title"]))
        deduped.append(art)
        if len(deduped) >= 4:
            break

    return deduped


def _fetch_corporate_actions_cached(symbol: str, asset_type: str) -> dict[str, Any]:
    """Fetch earnings dates, splits, and dividends via yfinance and cache 24h in SQLite."""
    if asset_type not in ("US", "IN"):
        return {"earnings": [], "splits": [], "dividends": []}

    cache_key = f"v1::{symbol.upper()}"
    cached = get_namespace_cached("corp_actions", cache_key, ttl_seconds=86400)
    if cached is not None:
        return cached[0]

    earnings_list: list[dict[str, Any]] = []
    splits_list: list[dict[str, Any]] = []
    dividends_list: list[dict[str, Any]] = []

    def _load_all() -> dict[str, Any]:
        ticker = yf.Ticker(symbol)

        # 1. Earnings dates
        try:
            ed = ticker.get_earnings_dates(limit=16)
            if ed is not None and not ed.empty:
                for idx_ts, row in ed.iterrows():
                    ev_date = pd.Timestamp(idx_ts).date().isoformat()
                    est = row.get("EPS Estimate")
                    rep = row.get("Reported EPS")
                    surp = row.get("Surprise(%)")
                    earnings_list.append(
                        {
                            "date": ev_date,
                            "epsActual": None if pd.isna(rep) else round(float(rep), 4),
                            "epsEstimate": None if pd.isna(est) else round(float(est), 4),
                            "surprisePct": None if pd.isna(surp) else round(float(surp), 2),
                        }
                    )
        except Exception:
            pass

        # 2. Stock splits
        try:
            sp = ticker.splits
            if sp is not None and len(sp) > 0:
                for idx_ts, val in sp.items():
                    ratio = float(val)
                    if ratio > 0 and abs(ratio - 1.0) > 1e-6:
                        splits_list.append(
                            {
                                "date": pd.Timestamp(idx_ts).date().isoformat(),
                                "ratio": round(ratio, 4),
                            }
                        )
        except Exception:
            pass

        # 3. Ex-dividend dates
        try:
            divs = ticker.dividends
            if divs is not None and len(divs) > 0:
                for idx_ts, val in divs.tail(24).items():
                    amt = float(val)
                    if amt > 0:
                        dividends_list.append(
                            {
                                "date": pd.Timestamp(idx_ts).date().isoformat(),
                                "amount": round(amt, 4),
                            }
                        )
        except Exception:
            pass

        return {
            "earnings": earnings_list,
            "splits": splits_list,
            "dividends": dividends_list,
        }

    result = {"earnings": [], "splits": [], "dividends": []}
    try:
        with ThreadPoolExecutor(max_workers=1) as pool:
            fut = pool.submit(_load_all)
            result = fut.result(timeout=4.5)
    except Exception:
        pass

    set_namespace_cached("corp_actions", cache_key, result)
    return result


def _format_split_ratio(ratio: float) -> str:
    if ratio >= 1.0:
        if abs(ratio - round(ratio)) < 0.05:
            return f"{int(round(ratio))}-for-1 split"
        return f"{ratio:.2f}-for-1 split"
    inv = 1.0 / ratio if ratio > 0 else 1.0
    if abs(inv - round(inv)) < 0.05:
        return f"1-for-{int(round(inv))} reverse split"
    return f"1-for-{inv:.2f} reverse split"


def _detect_corporate_event(
    symbol: str,
    asset_type: str,
    currency: str,
    target_date: date,
) -> Optional[dict[str, Any]]:
    """Match earnings (±2d), splits (±1d), or ex-dividend (±1d) around target_date."""
    if asset_type not in ("US", "IN"):
        return None

    actions = _fetch_corporate_actions_cached(symbol, asset_type)

    # Priority 1: Earnings (±2 days)
    for ev in actions.get("earnings") or []:
        try:
            ev_d = date.fromisoformat(str(ev["date"])[:10])
        except ValueError:
            continue
        if abs((ev_d - target_date).days) <= 2:
            surp = ev.get("surprisePct")
            if surp is not None:
                if surp > 0.2:
                    detail = f"Beat profit estimates by +{surp:.1f}%"
                elif surp < -0.2:
                    detail = f"Missed profit estimates by {surp:.1f}%"
                else:
                    detail = "Matched profit estimates"
            else:
                detail = "Quarterly earnings announced"
            return {
                "type": "earnings",
                "label": "Earnings Report",
                "detail": detail,
                "date": ev_d.isoformat(),
                "epsActual": ev.get("epsActual"),
                "epsEstimate": ev.get("epsEstimate"),
                "surprisePct": surp,
            }

    # Priority 2: Stock Split (±1 day)
    for sp in actions.get("splits") or []:
        try:
            sp_d = date.fromisoformat(str(sp["date"])[:10])
        except ValueError:
            continue
        if abs((sp_d - target_date).days) <= 1:
            return {
                "type": "split",
                "label": "Stock Split",
                "detail": _format_split_ratio(float(sp.get("ratio", 1.0))),
                "date": sp_d.isoformat(),
            }

    # Priority 3: Ex-Dividend Date (±1 day)
    for dv in actions.get("dividends") or []:
        try:
            dv_d = date.fromisoformat(str(dv["date"])[:10])
        except ValueError:
            continue
        if abs((dv_d - target_date).days) <= 1:
            amt = float(dv.get("amount", 0.0))
            detail = f"Ex-dividend date ({currency}{amt:.2f}/share)" if amt > 0 else "Ex-dividend date"
            return {
                "type": "dividend",
                "label": "Dividend Day",
                "detail": detail,
                "date": dv_d.isoformat(),
            }

    return None


def _get_daily_candles_cached(symbol: str) -> list[dict[str, Any]]:
    cached = get_cached(symbol, "1d")
    if cached is not None:
        payload = cached[0]
        if isinstance(payload, dict) and payload.get("candles"):
            return payload["candles"]

    try:
        res = fetch_candles(symbol, "1d")
        candles = res["candles"]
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


def _find_daily_return_on_date(candles: list[dict[str, Any]], target_date: date) -> Optional[float]:
    if not candles:
        return None
    target_iso = target_date.isoformat()
    best_idx: Optional[int] = None
    best_day_diff = 999

    for idx, bar in enumerate(candles):
        bar_date = datetime.fromtimestamp(int(bar["time"]), tz=timezone.utc).date()
        if bar_date.isoformat() == target_iso:
            best_idx = idx
            break
        diff = abs((bar_date - target_date).days)
        if diff < best_day_diff and diff <= 2:
            best_day_diff = diff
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


def _build_benchmark_context(
    *,
    symbol: str,
    display_symbol: str,
    asset_type: str,
    target_date: date,
    asset_change_pct: Optional[float],
) -> Optional[dict[str, Any]]:
    """Compare asset's move against SPY (US), ^NSEI (India), or BTCUSDT (Crypto altcoins)."""
    upper = symbol.upper()
    if asset_type in ("CRYPTO", "DEX") and upper in ("BTCUSDT", "BTC-USD"):
        return None  # Skip self-comparison for Bitcoin

    if asset_type == "IN":
        bench_sym = "^NSEI"
        bench_name = "Nifty 50"
        market_phrase = "The Indian market (Nifty 50)"
    elif asset_type in ("CRYPTO", "DEX"):
        bench_sym = "BTCUSDT"
        bench_name = "Bitcoin"
        market_phrase = "Bitcoin"
    else:
        bench_sym = "SPY"
        bench_name = "S&P 500"
        market_phrase = "The whole US market (S&P 500)"

    bench_candles = _get_daily_candles_cached(bench_sym)
    bench_chg = _find_daily_return_on_date(bench_candles, target_date)
    if bench_chg is None:
        return None

    # If caller didn't send changePct, try daily asset candles
    eff_asset_chg = asset_change_pct
    if eff_asset_chg is None:
        asset_candles = _get_daily_candles_cached(symbol)
        eff_asset_chg = _find_daily_return_on_date(asset_candles, target_date)
    if eff_asset_chg is None:
        eff_asset_chg = 0.0

    same_dir = (eff_asset_chg > 0 and bench_chg > 0) or (eff_asset_chg < 0 and bench_chg < 0)
    opposite_dir = (eff_asset_chg > 0 and bench_chg < 0) or (eff_asset_chg < 0 and bench_chg > 0)

    b_sign = "+" if bench_chg >= 0 else ""
    a_sign = "+" if eff_asset_chg >= 0 else ""
    a_verb = "jumped" if eff_asset_chg >= 2.0 else "rose" if eff_asset_chg > 0 else "dropped" if eff_asset_chg <= -2.0 else "dipped"
    b_verb = "rose" if bench_chg >= 0 else "fell"

    # Whole-Market Wave
    if same_dir and abs(bench_chg) >= 1.2 and abs(eff_asset_chg) <= max(abs(bench_chg) * 3.0, 2.5):
        wave_word = "broad market rally" if bench_chg > 0 else "broad market sell-off"
        note = (
            f"{market_phrase} also {b_verb} {b_sign}{bench_chg:.1f}% that day — "
            f"this looks like a {wave_word}, not just {display_symbol} news."
        )
        driver = "market"
        driver_label = "Market-Wide"
    # Company-Specific Move
    elif (abs(eff_asset_chg) >= 2.0 and abs(bench_chg) < 0.8) or (
        opposite_dir and abs(eff_asset_chg) >= 1.2
    ):
        bench_state = (
            f"stayed flat ({b_sign}{bench_chg:.1f}%)"
            if abs(bench_chg) < 0.8
            else f"moved the other way ({b_sign}{bench_chg:.1f}%)"
        )
        note = (
            f"{display_symbol} {a_verb} {a_sign}{eff_asset_chg:.1f}% while {bench_name} {bench_state} — "
            "something specific to this asset moved the price."
        )
        driver = "specific"
        driver_label = "Token-Specific" if asset_type in ("CRYPTO", "DEX") else "Company-Specific"
    else:
        note = (
            f"{display_symbol} moved {a_sign}{eff_asset_chg:.1f}% alongside "
            f"{bench_name} ({b_sign}{bench_chg:.1f}%) on that session."
        )
        driver = "mixed"
        driver_label = "Mixed / Mild"

    return {
        "benchmarkSymbol": bench_sym,
        "benchmarkName": bench_name,
        "benchmarkChangePct": round(bench_chg, 2),
        "assetChangePct": round(eff_asset_chg, 2),
        "driver": driver,
        "driverLabel": driver_label,
        "note": note,
    }


def _synthesize_summary(
    *,
    display_symbol: str,
    target_date: date,
    change_pct: Optional[float],
    volume_ratio: Optional[float],
    event: Optional[dict[str, Any]],
    headlines: list[dict[str, Any]],
    benchmark_ctx: Optional[dict[str, Any]],
) -> tuple[str, str, str]:
    """Return (matchLevel, label, plain_english_summary)."""
    short_d = _format_short_human_date(target_date)
    chg = change_pct if change_pct is not None else 0.0
    vol = volume_ratio if volume_ratio is not None else 1.0
    move_phrase = (
        f"rose +{chg:.2f}%"
        if chg > 0.05
        else f"fell {chg:.2f}%"
        if chg < -0.05
        else "finished nearly flat"
    )
    vol_tail = (
        f" on {vol:.1f}× normal trading volume"
        if vol >= 1.8
        else ""
    )

    # 1. Corporate Event
    if event is not None:
        ev_label = event["label"]
        ev_detail = event["detail"]
        summary = f"{display_symbol} {move_phrase}{vol_tail} around its {ev_label.lower()} ({ev_detail})."
        if benchmark_ctx and benchmark_ctx["driver"] == "specific":
            summary += f" {benchmark_ctx['benchmarkName']} was {benchmark_ctx['benchmarkChangePct']:+.1f}% the same day."
        return "event", "Earnings / Event", summary

    # 2. Exact-Date Headlines
    if headlines:
        top = headlines[0]
        summary = (
            f"{display_symbol} {move_phrase}{vol_tail} on {short_d} with fresh coverage "
            f'from {top["source"]}: "{top["title"]}".'
        )
        if benchmark_ctx and benchmark_ctx["driver"] == "market":
            summary += f" Broad market momentum ({benchmark_ctx['benchmarkName']} {benchmark_ctx['benchmarkChangePct']:+.1f}%) also contributed."
        return "news", "Date-Matched News", summary

    # 3. Broad Market Wave
    if benchmark_ctx and benchmark_ctx["driver"] == "market":
        summary = benchmark_ctx["note"]
        if vol >= 1.8:
            summary += f" Trading volume also jumped to {vol:.1f}× normal."
        return "market", "Market-Wide Move", summary

    # 4. Normal Noise / Technical Flow
    if abs(chg) >= 2.5 or vol >= 2.0:
        summary = (
            f"No major headline found for {short_d} — {display_symbol} {move_phrase}{vol_tail}, "
            "likely driven by investor positioning or a technical chart swing rather than public news."
        )
    else:
        summary = f"No major headline found for {short_d} — looks like normal day-to-day trading."
    return "noise", "Normal Noise", summary


def get_historical_catalyst(
    *,
    symbol: str,
    target_date_str: str,
    change_pct: Optional[float] = None,
    volume_ratio: Optional[float] = None,
    name: Optional[str] = None,
    asset_type: Optional[str] = None,
    interval: str = "1d",
) -> dict[str, Any]:
    """Return cached or freshly computed date-exact catalyst attribution."""
    norm_symbol = normalize_symbol(symbol)
    meta = detect_symbol_meta(norm_symbol)
    resolved_type = (asset_type or meta["assetType"]).upper()
    resolved_name = (name or meta["name"] or norm_symbol).strip()
    display_symbol = meta.get("displaySymbol") or norm_symbol
    currency = meta.get("currency") or ("₹" if resolved_type == "IN" else "$")
    is_indian = resolved_type == "IN" or is_indian_equity(norm_symbol)

    try:
        target_date = date.fromisoformat(target_date_str[:10])
    except ValueError as exc:
        raise ValueError(f"Invalid date '{target_date_str}'. Expected YYYY-MM-DD.") from exc

    today_utc = datetime.now(timezone.utc).date()
    if is_indian:
        max_in_date = today_utc - timedelta(days=SEBI_LAG_DAYS)
        if target_date > max_in_date:
            target_date = max_in_date

    # Cache TTL: 6h if date is within last 3 days, 7 days if older
    age_days = (today_utc - target_date).days
    ttl_seconds = 21600 if age_days <= 3 else 604800
    cache_key = f"v3::{norm_symbol}::{target_date.isoformat()}"

    cached = get_catalyst_cached(cache_key, ttl_seconds=ttl_seconds)
    if cached is not None:
        payload = dict(cached[0])
        payload["cached"] = True
        return payload

    # Run Google News RSS, Corporate Actions, and Benchmark Lookup concurrently
    with ThreadPoolExecutor(max_workers=3) as pool:
        f_news = pool.submit(
            _fetch_date_exact_google_news,
            symbol=norm_symbol,
            display_symbol=display_symbol,
            name=resolved_name,
            asset_type=resolved_type,
            target_date=target_date,
            is_indian=is_indian,
        )
        f_event = pool.submit(
            _detect_corporate_event,
            norm_symbol,
            resolved_type,
            currency,
            target_date,
        )
        f_bench = pool.submit(
            _build_benchmark_context,
            symbol=norm_symbol,
            display_symbol=display_symbol,
            asset_type=resolved_type,
            target_date=target_date,
            asset_change_pct=change_pct,
        )

        headlines = f_news.result()
        event = f_event.result()
        benchmark_ctx = f_bench.result()

    match_level, label, summary = _synthesize_summary(
        display_symbol=display_symbol,
        target_date=target_date,
        change_pct=change_pct,
        volume_ratio=volume_ratio,
        event=event,
        headlines=headlines,
        benchmark_ctx=benchmark_ctx,
    )

    # Also map legacy tier/fields cleanly for full backward compatibility
    tier_map = {
        "event": "earnings",
        "news": "news",
        "market": "technical",
        "noise": "no_news",
    }

    payload: dict[str, Any] = {
        "symbol": norm_symbol,
        "displaySymbol": display_symbol,
        "date": target_date.isoformat(),
        "dateFormatted": _format_human_date(target_date),
        "interval": interval,
        "matchLevel": match_level,
        "label": label,
        "summary": summary,
        "event": event,
        "benchmarkContext": benchmark_ctx,
        "headlines": headlines,
        # Backward-compatible fields
        "tier": tier_map[match_level],
        "contextBadge": benchmark_ctx["driverLabel"] if benchmark_ctx else label,
        "benchmarkSymbol": benchmark_ctx["benchmarkSymbol"] if benchmark_ctx else None,
        "benchmarkLabel": benchmark_ctx["benchmarkName"] if benchmark_ctx else None,
        "benchmarkChangePct": benchmark_ctx["benchmarkChangePct"] if benchmark_ctx else None,
        "candleChangePct": change_pct,
        "earningsEvent": (
            {
                "date": event["date"],
                "epsActual": event.get("epsActual"),
                "epsEstimate": event.get("epsEstimate"),
                "surprisePct": event.get("surprisePct"),
                "source": "yfinance",
            }
            if event and event.get("type") == "earnings"
            else None
        ),
        "aiSynthesized": False,
        "cached": False,
    }

    set_catalyst_cached(cache_key, payload)
    return payload
