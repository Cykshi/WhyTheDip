"""Zero-API-key live Stock & Crypto RSS news aggregator with 10-minute SQLite caching.

Uses only stdlib (`xml.etree.ElementTree`, `email.utils`, `html`, `re`) + `httpx.AsyncClient`.
"""

from __future__ import annotations

import asyncio
import hashlib
import html
import logging
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from cache import get_namespace_cached, set_namespace_cached

logger = logging.getLogger(__name__)

NEWS_NAMESPACE = "news"
NEWS_CACHE_KEY = "latest_all"
NEWS_TTL_SECONDS = 600  # 10 minutes

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

STOCK_FEEDS: list[tuple[str, str]] = [
    ("Yahoo Finance", "https://finance.yahoo.com/news/rssindex"),
    (
        "CNBC",
        "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258",
    ),
    (
        "ET Markets",
        "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms",
    ),
    (
        "Google News",
        "https://news.google.com/rss/search?q=stock+market+OR+Nifty+OR+Wall+Street+when:2d&hl=en-IN&gl=IN&ceid=IN:en",
    ),
]

CRYPTO_FEEDS: list[tuple[str, str]] = [
    ("CoinDesk", "https://www.coindesk.com/arc/outboundfeeds/rss/"),
    ("Cointelegraph", "https://cointelegraph.com/rss"),
    ("Decrypt", "https://decrypt.co/feed"),
    (
        "Google News",
        "https://news.google.com/rss/search?q=bitcoin+OR+ethereum+OR+cryptocurrency+when:2d&hl=en-US&gl=US&ceid=US:en",
    ),
]

# Auto-detect major chartable tickers from headlines/summaries
TICKER_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(nvidia|nvda)\b", re.I), "NVDA"),
    (re.compile(r"\b(apple|aapl)\b", re.I), "AAPL"),
    (re.compile(r"\b(microsoft|msft)\b", re.I), "MSFT"),
    (re.compile(r"\b(tesla|tsla)\b", re.I), "TSLA"),
    (re.compile(r"\b(amazon|amzn)\b", re.I), "AMZN"),
    (re.compile(r"\b(meta platforms|facebook|\bmeta\b)\b", re.I), "META"),
    (re.compile(r"\b(alphabet|google|googl)\b", re.I), "GOOGL"),
    (re.compile(r"\b(reliance industries|reliance)\b", re.I), "RELIANCE.NS"),
    (re.compile(r"\b(tata consultancy|\btcs\b)\b", re.I), "TCS.NS"),
    (re.compile(r"\b(hdfc bank|hdfcbank)\b", re.I), "HDFCBANK.NS"),
    (re.compile(r"\b(bitcoin|\bbtc\b)\b", re.I), "BTCUSDT"),
    (re.compile(r"\b(ethereum|ether|\beth\b)\b", re.I), "ETHUSDT"),
    (re.compile(r"\b(solana|\bsol\b)\b", re.I), "SOLUSDT"),
    (re.compile(r"\b(ripple|\bxrp\b)\b", re.I), "XRPUSDT"),
    (re.compile(r"\b(binance coin|\bbnb\b)\b", re.I), "BNBUSDT"),
    (re.compile(r"\b(dogecoin|\bdoge\b)\b", re.I), "DOGEUSDT"),
]

TAG_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")
IMG_SRC_RE = re.compile(r'<img[^>]+src=["\']([^"\']+)["\']', re.I)
NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def _strip_html(raw: str | None) -> str:
    if not raw:
        return ""
    unescaped = html.unescape(raw)
    cleaned = TAG_RE.sub(" ", unescaped)
    cleaned = html.unescape(cleaned)
    return WS_RE.sub(" ", cleaned).strip()


def _parse_timestamp(raw: str | None) -> int:
    if not raw:
        return int(time.time())
    text = raw.strip()
    try:
        dt = parsedate_to_datetime(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except (TypeError, ValueError):
        pass
    try:
        iso = text.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except (TypeError, ValueError):
        return int(time.time())


def _extract_image(item_el: ET.Element, raw_desc: str) -> str | None:
    # Check <media:content>, <media:thumbnail>, <enclosure> across namespaces
    for child in item_el:
        tag = child.tag.split("}")[-1].lower()
        if tag in ("content", "thumbnail"):
            url = child.attrib.get("url")
            if url and url.startswith(("http://", "https://")):
                return url
        elif tag == "enclosure":
            url = child.attrib.get("url")
            mime = child.attrib.get("type", "").lower()
            if url and url.startswith(("http://", "https://")) and (
                not mime or mime.startswith("image/")
            ):
                return url

    if raw_desc:
        match = IMG_SRC_RE.search(html.unescape(raw_desc))
        if match:
            url = match.group(1)
            if url.startswith(("http://", "https://")) and "google" not in url.lower():
                return url
    return None


def _detect_related_symbol(title: str, summary: str) -> str | None:
    # Prioritize headline matches before summary matches
    for pattern, sym in TICKER_PATTERNS:
        if pattern.search(title):
            return sym
    for pattern, sym in TICKER_PATTERNS:
        if pattern.search(summary):
            return sym
    return None


def _clean_source_and_title(title: str, default_source: str, item_el: ET.Element) -> tuple[str, str]:
    source_name = default_source
    for child in item_el:
        if child.tag.split("}")[-1].lower() == "source" and child.text:
            candidate = child.text.strip()
            if candidate:
                source_name = candidate
            break

    # Google News titles often end with " - Publisher Name"
    clean_title = title
    if default_source == "Google News" and " - " in clean_title:
        parts = clean_title.rsplit(" - ", 1)
        if len(parts) == 2 and len(parts[1]) <= 40:
            clean_title = parts[0].strip()
            if source_name == "Google News":
                source_name = parts[1].strip()

    return clean_title, source_name


def _parse_rss_xml(
    xml_text: str,
    *,
    default_source: str,
    category: str,
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return items

    # Handle both RSS 2.0 (<item>) and Atom (<entry>)
    elements = [
        el for el in root.iter() if el.tag.split("}")[-1].lower() in ("item", "entry")
    ]

    for el in elements[:20]:
        raw_title = ""
        raw_link = ""
        raw_desc = ""
        raw_pub = ""

        for child in el:
            tag = child.tag.split("}")[-1].lower()
            if tag == "title" and not raw_title:
                raw_title = (child.text or "").strip()
            elif tag == "link" and not raw_link:
                if child.text and child.text.strip().startswith("http"):
                    raw_link = child.text.strip()
                elif child.attrib.get("href", "").startswith("http"):
                    raw_link = child.attrib["href"].strip()
            elif tag in ("description", "summary") and not raw_desc:
                raw_desc = child.text or ""
            elif tag in ("pubdate", "published", "updated") and not raw_pub:
                raw_pub = (child.text or "").strip()

        clean_title_raw = _strip_html(raw_title)
        if not clean_title_raw or not raw_link:
            continue

        title, source_name = _clean_source_and_title(clean_title_raw, default_source, el)
        summary = _strip_html(raw_desc)
        if summary.lower() == title.lower():
            summary = ""
        if len(summary) > 190:
            summary = summary[:187].rsplit(" ", 1)[0].rstrip(".,;:") + "…"

        published_at = _parse_timestamp(raw_pub)
        # Clamp future-dated feed quirks to now
        now_ts = int(time.time())
        if published_at > now_ts + 300:
            published_at = now_ts

        image_url = _extract_image(el, raw_desc)
        related_symbol = _detect_related_symbol(title, summary)

        item_id = hashlib.md5(f"{category}:{raw_link}:{title}".encode("utf-8")).hexdigest()[:12]
        items.append(
            {
                "id": item_id,
                "title": title,
                "summary": summary,
                "url": raw_link,
                "source": source_name,
                "category": category,
                "publishedAt": published_at,
                "imageUrl": image_url,
                "relatedSymbol": related_symbol,
            }
        )

    return items


async def _fetch_single_feed(
    client: httpx.AsyncClient,
    source_name: str,
    url: str,
    category: str,
) -> list[dict[str, Any]]:
    try:
        resp = await client.get(url)
        resp.raise_for_status()
        return _parse_rss_xml(resp.text, default_source=source_name, category=category)
    except Exception as exc:
        logger.warning("news_feed: RSS fetch failed for %s: %s", source_name, type(exc).__name__)
        return []


def _dedupe_and_limit(items: list[dict[str, Any]], limit: int = 12) -> list[dict[str, Any]]:
    # Sort strictly newest-first before deduplicating
    ordered = sorted(items, key=lambda x: x["publishedAt"], reverse=True)
    seen_urls: set[str] = set()
    seen_title_keys: list[set[str]] = []
    out: list[dict[str, Any]] = []

    for item in ordered:
        norm_url = item["url"].split("?")[0].rstrip("/").lower()
        if norm_url in seen_urls:
            continue

        norm_title = NON_ALNUM_RE.sub(" ", item["title"].lower()).strip()
        words = {w for w in norm_title.split() if len(w) >= 3}
        if not words:
            continue

        is_dup = False
        for prev_words in seen_title_keys:
            overlap = len(words & prev_words)
            denom = min(len(words), len(prev_words))
            if denom > 0 and overlap / denom >= 0.72:
                is_dup = True
                break
        if is_dup:
            continue

        seen_urls.add(norm_url)
        seen_title_keys.append(words)
        out.append(item)
        if len(out) >= limit:
            break

    return out


async def _fetch_all_news_payload() -> dict[str, Any]:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    }
    async with httpx.AsyncClient(
        timeout=6.0,
        follow_redirects=True,
        headers=headers,
    ) as client:
        tasks = [
            *[_fetch_single_feed(client, src, url, "stocks") for src, url in STOCK_FEEDS],
            *[_fetch_single_feed(client, src, url, "crypto") for src, url in CRYPTO_FEEDS],
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)

    stock_raw: list[dict[str, Any]] = []
    crypto_raw: list[dict[str, Any]] = []

    for batch in results:
        if not isinstance(batch, list):
            continue
        for item in batch:
            if item.get("category") == "crypto":
                crypto_raw.append(item)
            else:
                stock_raw.append(item)

    stocks = _dedupe_and_limit(stock_raw, limit=12)
    crypto = _dedupe_and_limit(crypto_raw, limit=12)

    return {
        "stocks": stocks,
        "crypto": crypto,
        "fetchedAt": int(time.time()),
    }


async def get_news_feed(category: str = "all") -> dict[str, Any]:
    """Return latest Stock and/or Crypto news with 10-minute SQLite TTL cache."""
    cat = (category or "all").strip().lower()
    if cat not in ("all", "stocks", "crypto"):
        cat = "all"

    cached_hit = get_namespace_cached(
        NEWS_NAMESPACE,
        NEWS_CACHE_KEY,
        ttl_seconds=NEWS_TTL_SECONDS,
        allow_stale=False,
    )
    payload: dict[str, Any] | None = None
    is_cached = False

    if cached_hit is not None and isinstance(cached_hit[0], dict):
        payload = cached_hit[0]
        is_cached = True
    else:
        fresh = await _fetch_all_news_payload()
        if fresh["stocks"] or fresh["crypto"]:
            set_namespace_cached(NEWS_NAMESPACE, NEWS_CACHE_KEY, fresh)
            payload = fresh
            is_cached = False
        else:
            stale_hit = get_namespace_cached(
                NEWS_NAMESPACE,
                NEWS_CACHE_KEY,
                ttl_seconds=NEWS_TTL_SECONDS,
                allow_stale=True,
            )
            if stale_hit is not None and isinstance(stale_hit[0], dict):
                payload = stale_hit[0]
                is_cached = True
            else:
                payload = fresh
                is_cached = False

    stocks = list(payload.get("stocks") or [])
    crypto = list(payload.get("crypto") or [])

    if cat == "stocks":
        combined = stocks
    elif cat == "crypto":
        combined = crypto
    else:
        combined = sorted(stocks + crypto, key=lambda x: x["publishedAt"], reverse=True)

    return {
        "category": cat,
        "items": combined,
        "stocksCount": len(stocks),
        "cryptoCount": len(crypto),
        "cached": is_cached,
        "fetchedAt": int(payload.get("fetchedAt") or time.time()),
    }
