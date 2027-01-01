"""Fast offline reliability smoke tests for WhyTheDip backend.

Runnable with zero network calls and zero extra packages via:
    backend\\.venv\\Scripts\\python.exe -m unittest backend/tests/test_reliability.py -v
Also 100% discoverable and runnable under pytest.
"""

from __future__ import annotations

import math
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import cache  # noqa: E402
import catalyst  # noqa: E402
import db_config  # noqa: E402
import main as app_main  # noqa: E402
import market_provider  # noqa: E402


class TestIndiaLagCompliance(unittest.TestCase):
    """1. Central India 30-day SEBI lag filter strictly drops recent .NS/.BO bars."""

    def test_drops_recent_nse_and_bse_bars_and_preserves_older_ones(self) -> None:
        fixed_now = datetime(2026, 12, 31, 12, 0, 0, tzinfo=timezone.utc)
        cutoff_dt = fixed_now - timedelta(days=30)

        bars = [
            {
                "time": int((cutoff_dt - timedelta(days=5)).timestamp()),
                "open": 100.0,
                "high": 102.0,
                "low": 99.0,
                "close": 101.0,
                "volume": 1000.0,
            },
            {
                "time": int(cutoff_dt.timestamp()),  # exactly at 30d cutoff -> allowed
                "open": 101.0,
                "high": 103.0,
                "low": 100.0,
                "close": 102.0,
                "volume": 1200.0,
            },
            {
                "time": int((cutoff_dt + timedelta(seconds=60)).timestamp()),  # newer -> MUST drop
                "open": 102.0,
                "high": 104.0,
                "low": 101.0,
                "close": 103.0,
                "volume": 1500.0,
            },
            {
                "time": int((fixed_now - timedelta(days=1)).timestamp()),  # yesterday -> MUST drop
                "open": 103.0,
                "high": 105.0,
                "low": 102.0,
                "close": 104.0,
                "volume": 1800.0,
            },
        ]

        filtered_ns = market_provider.apply_india_30d_lag(bars, "TCS.NS", now_utc=fixed_now)
        filtered_bo = market_provider.apply_india_30d_lag(bars, "RELIANCE.BO", now_utc=fixed_now)
        unfiltered_us = market_provider.apply_india_30d_lag(bars, "NVDA", now_utc=fixed_now)
        unfiltered_crypto = market_provider.apply_india_30d_lag(bars, "BTCUSDT", now_utc=fixed_now)

        cutoff_ts = int(cutoff_dt.timestamp())
        self.assertEqual(len(filtered_ns), 2)
        self.assertTrue(all(b["time"] <= cutoff_ts for b in filtered_ns))
        self.assertEqual(len(filtered_bo), 2)
        self.assertTrue(all(b["time"] <= cutoff_ts for b in filtered_bo))
        self.assertEqual(len(unfiltered_us), 4)
        self.assertEqual(len(unfiltered_crypto), 4)


class TestOhlcValidationAndCacheProtection(unittest.TestCase):
    """2. OHLC validator rejects empty/corrupted frames and never poisons SQLite cache."""

    def test_rejects_empty_nan_negative_high_lt_low_and_non_monotonic(self) -> None:
        invalid_cases = [
            [],
            [{"time": 1700000000, "open": float("nan"), "high": 10, "low": 9, "close": 9.5, "volume": 10}],
            [{"time": 1700000000, "open": -1.0, "high": 10, "low": -2, "close": 9.5, "volume": 10}],
            [{"time": 1700000000, "open": 10, "high": 9, "low": 11, "close": 10, "volume": 10}],
            [{"time": 1700000000, "open": 10, "high": 12, "low": 9, "close": 11, "volume": -5}],
            [
                {"time": 1700003600, "open": 10, "high": 12, "low": 9, "close": 11, "volume": 10},
                {"time": 1700003600, "open": 11, "high": 13, "low": 10, "close": 12, "volume": 10},
            ],
        ]
        for bad_frame in invalid_cases:
            with self.assertRaises(market_provider.InvalidMarketDataError):
                market_provider.validate_ohlc_bars(bad_frame)

    def test_corrupted_upstream_does_not_overwrite_good_cache(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "cache.db"
            orig_db = cache.DB_PATH
            orig_init = cache._TABLES_INITIALIZED
            try:
                cache.DB_PATH = tmp_db
                cache._TABLES_INITIALIZED = False
                cache.init_cache()

                good_payload = {
                    "symbol": "NVDA",
                    "displaySymbol": "NVDA",
                    "displayName": "NVIDIA Corp.",
                    "interval": "1d",
                    "requestedInterval": "1d",
                    "range": None,
                    "assetType": "US",
                    "currency": "$",
                    "source": "yfinance",
                    "isLagged": False,
                    "isDelayed30d": False,
                    "asOfDate": "2026-12-20",
                    "lagNote": None,
                    "notice": None,
                    "latestPrice": 135.0,
                    "previousClose": 132.0,
                    "change": 3.0,
                    "changePct": 2.27,
                    "rangeChangeAbs": 3.0,
                    "rangeChangePct": 2.27,
                    "anomalyCount": 0,
                    "candleCount": 1,
                    "candles": [
                        {
                            "time": 1766188800,
                            "open": 132.0,
                            "high": 136.0,
                            "low": 131.0,
                            "close": 135.0,
                            "volume": 500000.0,
                        }
                    ],
                }
                cache.set_cached("NVDA", "1d", good_payload)
                # Age the entry so it triggers a refresh attempt
                with db_config.open_sqlite(tmp_db) as conn:
                    conn.execute(
                        "UPDATE kv_cache SET fetched_at = ? WHERE namespace = 'candles'",
                        (time.time() - 999999,),
                    )
                    conn.commit()

                # Simulate upstream failing validation
                with mock.patch.object(
                    app_main,
                    "fetch_candles_reliable",
                    side_effect=market_provider.InvalidMarketDataError("corrupted frame"),
                ):
                    result, was_cached = app_main._load_or_fetch_series("NVDA", "1d")

                self.assertTrue(was_cached)
                self.assertTrue(result.get("staleFallback"))
                self.assertEqual(result["latestPrice"], 135.0)

                # Confirm stored cache entry is still the good payload
                still_good = cache.get_cached("NVDA", "1d", allow_stale=True)
                self.assertIsNotNone(still_good)
                assert still_good is not None
                self.assertEqual(still_good[0]["latestPrice"], 135.0)
            finally:
                cache.DB_PATH = orig_db
                cache._TABLES_INITIALIZED = orig_init


class TestCircuitBreaker(unittest.TestCase):
    """3. Circuit breaker opens after repeated failures, fast-fails, and recovers on half-open."""

    def test_open_cooldown_half_open_and_recovery(self) -> None:
        now = [1000.0]
        breaker = market_provider.ProviderCircuitBreaker(
            "test_provider",
            failure_threshold=4,
            failure_window_sec=60.0,
            cooldown_sec=180.0,
            clock=lambda: now[0],
        )

        # Closed initially
        for i in range(3):
            self.assertTrue(breaker.allow_request())
            breaker.record_failure(f"err {i}")
            self.assertEqual(breaker.snapshot()["state"], "closed")

        # 4th failure within 60s opens the circuit
        self.assertTrue(breaker.allow_request())
        breaker.record_failure("err 3")
        snap = breaker.snapshot()
        self.assertEqual(snap["state"], "open")
        self.assertGreater(snap["retryAfterSec"], 0)

        # Fast-fails during cooldown
        now[0] += 60.0
        self.assertFalse(breaker.allow_request())

        # After cooldown elapses, transitions to half_open allowing exactly ONE probe
        now[0] += 121.0
        self.assertTrue(breaker.allow_request())
        self.assertEqual(breaker.snapshot()["state"], "half_open")
        # Second concurrent caller must be rejected while probe is in flight
        self.assertFalse(breaker.allow_request())

        # Probe succeeds -> circuit closes cleanly
        breaker.record_success()
        snap_ok = breaker.snapshot()
        self.assertEqual(snap_ok["state"], "closed")
        self.assertEqual(snap_ok["recentFailures"], 0)
        self.assertIsNotNone(snap_ok["lastSuccessAt"])
        self.assertTrue(breaker.allow_request())


class TestCatalystNegativeCaching(unittest.TestCase):
    """4. Catalyst engine caches empty 200 OK normally and handles degraded RSS safely."""

    def test_empty_ok_vs_degraded_and_preserve_good_cache(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "cache.db"
            orig_db = cache.DB_PATH
            orig_init = cache._TABLES_INITIALIZED
            try:
                cache.DB_PATH = tmp_db
                cache._TABLES_INITIALIZED = False
                cache.init_cache()

                # Case A: 200 OK with 0 articles -> cached normally with newsDegraded=False
                with (
                    mock.patch.object(catalyst, "_fetch_date_exact_google_news", return_value=("ok", [])) as m_news,
                    mock.patch.object(catalyst, "_detect_corporate_event", return_value=None),
                    mock.patch.object(catalyst, "_build_benchmark_context", return_value=None),
                ):
                    res1 = catalyst.get_historical_catalyst(
                        symbol="NVDA",
                        target_date_str="2026-10-15",
                        change_pct=-1.2,
                        volume_ratio=1.1,
                        name="NVIDIA Corp.",
                        asset_type="US",
                    )
                    self.assertFalse(res1["newsDegraded"])
                    self.assertFalse(res1["cached"])
                    self.assertEqual(m_news.call_count, 1)

                    res2 = catalyst.get_historical_catalyst(
                        symbol="NVDA",
                        target_date_str="2026-10-15",
                        change_pct=-1.2,
                        volume_ratio=1.1,
                        name="NVIDIA Corp.",
                        asset_type="US",
                    )
                    self.assertTrue(res2["cached"])
                    self.assertFalse(res2["newsDegraded"])
                    self.assertEqual(m_news.call_count, 1)

                # Case B: Degraded with NO prior good cache -> short 3m TTL & newsDegraded=True
                with (
                    mock.patch.object(catalyst, "_fetch_date_exact_google_news", return_value=("degraded", [])),
                    mock.patch.object(catalyst, "_detect_corporate_event", return_value=None),
                    mock.patch.object(catalyst, "_build_benchmark_context", return_value=None),
                ):
                    deg1 = catalyst.get_historical_catalyst(
                        symbol="AAPL",
                        target_date_str="2026-10-10",
                        change_pct=-2.5,
                        volume_ratio=1.9,
                        name="Apple Inc.",
                        asset_type="US",
                    )
                    self.assertTrue(deg1["newsDegraded"])
                    self.assertFalse(deg1["cached"])

                # Simulate 4 minutes passing (> DEGRADED_NEWS_CACHE_TTL_SEC = 180s) -> MUST re-fetch
                with db_config.open_sqlite(tmp_db) as conn:
                    conn.execute(
                        "UPDATE catalyst_cache SET fetched_at = ? WHERE cache_key = ?",
                        (time.time() - 240, "v3::AAPL::2026-10-10"),
                    )
                    conn.commit()

                good_headline = [
                    {
                        "title": "Apple unveils next-gen M-series chips",
                        "source": "Reuters",
                        "publishedDate": "2026-10-10",
                        "url": "https://example.com/apple-news",
                    }
                ]
                with (
                    mock.patch.object(catalyst, "_fetch_date_exact_google_news", return_value=("ok", good_headline)) as m_retry,
                    mock.patch.object(catalyst, "_detect_corporate_event", return_value=None),
                    mock.patch.object(catalyst, "_build_benchmark_context", return_value=None),
                ):
                    recovered = catalyst.get_historical_catalyst(
                        symbol="AAPL",
                        target_date_str="2026-10-10",
                        change_pct=-2.5,
                        volume_ratio=1.9,
                        name="Apple Inc.",
                        asset_type="US",
                    )
                    self.assertEqual(m_retry.call_count, 1)
                    self.assertFalse(recovered["newsDegraded"])
                    self.assertEqual(len(recovered["headlines"]), 1)

                # Case C: Good cache expires, next fetch degrades -> MUST preserve good cache without overwriting
                with db_config.open_sqlite(tmp_db) as conn:
                    conn.execute(
                        "UPDATE catalyst_cache SET fetched_at = ? WHERE cache_key = ?",
                        (time.time() - 9999999, "v3::AAPL::2026-10-10"),
                    )
                    conn.commit()

                with (
                    mock.patch.object(catalyst, "_fetch_date_exact_google_news", return_value=("degraded", [])),
                    mock.patch.object(catalyst, "_detect_corporate_event", return_value=None),
                    mock.patch.object(catalyst, "_build_benchmark_context", return_value=None),
                ):
                    preserved = catalyst.get_historical_catalyst(
                        symbol="AAPL",
                        target_date_str="2026-10-10",
                        change_pct=-2.5,
                        volume_ratio=1.9,
                        name="Apple Inc.",
                        asset_type="US",
                    )
                    self.assertTrue(preserved["cached"])
                    self.assertFalse(preserved["newsDegraded"])
                    self.assertEqual(len(preserved["headlines"]), 1)
                    self.assertEqual(preserved["headlines"][0]["title"], "Apple unveils next-gen M-series chips")
            finally:
                cache.DB_PATH = orig_db
                cache._TABLES_INITIALIZED = orig_init


class TestStorageWalAndDataDir(unittest.TestCase):
    """5. SQLite WAL mode is enabled and DATA_DIR resolves outside OneDrive on Windows."""

    def test_sqlite_wal_enabled_and_windows_data_dir_outside_onedrive(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            test_db = Path(tmpdir) / "wal_check.db"
            with db_config.open_sqlite(test_db) as conn:
                conn.execute("CREATE TABLE t (id INTEGER PRIMARY KEY);")
                mode = str(conn.execute("PRAGMA journal_mode;").fetchone()[0]).lower()
                fk = int(conn.execute("PRAGMA foreign_keys;").fetchone()[0])
                busy = int(conn.execute("PRAGMA busy_timeout;").fetchone()[0])
                self.assertEqual(mode, "wal")
                self.assertEqual(fk, 1)
                self.assertEqual(busy, 5000)

        win_dir = db_config.resolve_data_dir(
            {"LOCALAPPDATA": r"C:\Users\demo\AppData\Local"},
            is_windows=True,
            create=False,
        )
        self.assertEqual(win_dir, Path(r"C:\Users\demo\AppData\Local") / "WhyTheDip")
        self.assertNotIn("onedrive", str(win_dir).lower())

        override_dir = db_config.resolve_data_dir(
            {"DATA_DIR": r"D:\CustomData\WhyTheDip", "LOCALAPPDATA": r"C:\Users\demo\AppData\Local"},
            is_windows=True,
            create=False,
        )
        self.assertEqual(override_dir, Path(r"D:\CustomData\WhyTheDip"))


if __name__ == "__main__":
    unittest.main()
