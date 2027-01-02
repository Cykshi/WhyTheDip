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
import dossier  # noqa: E402
import main as app_main  # noqa: E402
import market_provider  # noqa: E402
import profiles  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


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


class TestSecuritySessionAndCors(unittest.TestCase):
    """6. Session token hashing, password-change rotation, sanitized benchmark errors & strict CORS."""

    def test_session_tokens_stored_hashed_and_logout_deletes_hash(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "profiles_test.db"
            orig_db = profiles.DB_PATH
            orig_migrated = db_config._MIGRATED_ONCE
            try:
                profiles.DB_PATH = tmp_db
                db_config._MIGRATED_ONCE = True
                profiles.init_profiles_db()

                reg = profiles.register_user("sec_tester", "initialPass123", client_ip="127.0.0.1")
                raw_token = reg["token"]
                self.assertFalse(raw_token.startswith("sha256$"))

                # DB must store sha256$ digest, never the raw token
                with db_config.open_sqlite(tmp_db) as conn:
                    rows = conn.execute("SELECT token FROM sessions").fetchall()
                self.assertEqual(len(rows), 1)
                stored_digest = str(rows[0][0])
                self.assertTrue(stored_digest.startswith("sha256$"))
                self.assertNotEqual(stored_digest, raw_token)
                self.assertEqual(stored_digest, profiles._hash_session_token(raw_token))

                # Raw token authenticates cleanly; passing the stored DB digest directly fails
                me = profiles.get_profile_by_token(raw_token)
                self.assertEqual(me["user"]["username"], "sec_tester")

                with self.assertRaises(profiles.ProfileError) as ctx_digest:
                    profiles.get_profile_by_token(stored_digest)
                self.assertEqual(ctx_digest.exception.status_code, 401)

                # Logout deletes the hashed session row
                profiles.logout_session(raw_token)
                with db_config.open_sqlite(tmp_db) as conn:
                    remaining = conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
                self.assertEqual(remaining, 0)

                with self.assertRaises(profiles.ProfileError) as ctx_after:
                    profiles.get_profile_by_token(raw_token)
                self.assertEqual(ctx_after.exception.status_code, 401)
            finally:
                profiles.DB_PATH = orig_db
                db_config._MIGRATED_ONCE = orig_migrated

    def test_change_password_revokes_all_sessions_and_rotates_token(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "profiles_rotate.db"
            orig_db = profiles.DB_PATH
            orig_migrated = db_config._MIGRATED_ONCE
            try:
                profiles.DB_PATH = tmp_db
                db_config._MIGRATED_ONCE = True
                profiles.init_profiles_db()

                reg = profiles.register_user("rotate_user", "oldPassword1", client_ip="127.0.0.1")
                token_device_a = reg["token"]
                login_b = profiles.login_user("rotate_user", "oldPassword1", client_ip="127.0.0.2")
                token_device_b = login_b["token"]
                self.assertNotEqual(token_device_a, token_device_b)

                # Both sessions valid before password change
                self.assertEqual(profiles.get_profile_by_token(token_device_a)["user"]["username"], "rotate_user")
                self.assertEqual(profiles.get_profile_by_token(token_device_b)["user"]["username"], "rotate_user")

                res = profiles.change_password(token_device_a, "oldPassword1", "newStrongPass2")
                self.assertTrue(res["ok"])
                rotated_token = res.get("token")
                self.assertIsInstance(rotated_token, str)
                assert isinstance(rotated_token, str)
                self.assertNotEqual(rotated_token, token_device_a)
                self.assertNotEqual(rotated_token, token_device_b)

                # Old current token AND second-device token must both be revoked
                for revoked in (token_device_a, token_device_b):
                    with self.assertRaises(profiles.ProfileError) as ctx:
                        profiles.get_profile_by_token(revoked)
                    self.assertEqual(ctx.exception.status_code, 401)

                # Rotated token authenticates cleanly and only 1 hashed row exists in DB
                self.assertEqual(profiles.get_profile_by_token(rotated_token)["user"]["username"], "rotate_user")
                with db_config.open_sqlite(tmp_db) as conn:
                    rows = conn.execute("SELECT token FROM sessions").fetchall()
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0][0], profiles._hash_session_token(rotated_token))
            finally:
                profiles.DB_PATH = orig_db
                db_config._MIGRATED_ONCE = orig_migrated

    def test_benchmark_error_is_sanitized_without_leaking_exception(self) -> None:
        with mock.patch.object(
            app_main,
            "fetch_benchmark_points_reliable",
            side_effect=RuntimeError("secret-upstream-detail"),
        ):
            with self.assertRaises(HTTPException) as ctx:
                app_main.api_benchmark(symbol="NVDA", interval="1d", benchmark=None)
        self.assertIn(ctx.exception.status_code, (502, 503))
        self.assertNotIn("secret-upstream-detail", str(ctx.exception.detail))
        self.assertIn("temporarily unavailable", str(ctx.exception.detail).lower())

    def test_cors_helper_rejects_arbitrary_vercel_origin_with_credentials(self) -> None:
        cfg = app_main.build_cors_config({"CORS_ORIGINS": "https://whythedip.example.com"})
        self.assertTrue(cfg["allow_credentials"])
        self.assertNotIn("allow_origin_regex", cfg)
        self.assertIn("Retry-After", cfg["expose_headers"])

        mw = CORSMiddleware(app=lambda *a, **k: None, **cfg)
        self.assertTrue(mw.is_allowed_origin("https://whythedip.example.com"))
        self.assertFalse(mw.is_allowed_origin("https://attacker-app.vercel.app"))

        # Legacy ALLOWED_ORIGINS fallback still works without enabling broad *.vercel.app regex
        legacy_cfg = app_main.build_cors_config({"ALLOWED_ORIGINS": "http://localhost:5173"})
        mw_legacy = CORSMiddleware(app=lambda *a, **k: None, **legacy_cfg)
        self.assertTrue(mw_legacy.is_allowed_origin("http://localhost:5173"))
        self.assertFalse(mw_legacy.is_allowed_origin("https://attacker-app.vercel.app"))

        # Unset env defaults to strict localhost list (no wildcard, no *.vercel.app)
        default_cfg = app_main.build_cors_config({})
        mw_default = CORSMiddleware(app=lambda *a, **k: None, **default_cfg)
        self.assertTrue(mw_default.is_allowed_origin("http://127.0.0.1:5173"))
        self.assertFalse(mw_default.is_allowed_origin("https://attacker-app.vercel.app"))


class TestHttpOnlyCookieAndCsrf(unittest.TestCase):
    """7. HttpOnly cookie session transport, CSRF header/origin enforcement & cookie rotation."""

    def test_register_login_sync_password_rotation_and_logout_via_cookie(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "profiles_cookie.db"
            orig_db = profiles.DB_PATH
            orig_migrated = db_config._MIGRATED_ONCE
            try:
                profiles.DB_PATH = tmp_db
                db_config._MIGRATED_ONCE = True
                profiles.init_profiles_db()

                client_a = TestClient(app_main.app, base_url="http://127.0.0.1:8000")
                client_b = TestClient(app_main.app, base_url="http://127.0.0.1:8000")

                # 1. Register sets HttpOnly; Path=/api; SameSite=lax cookie and omits raw token from JSON
                reg_resp = client_a.post(
                    "/api/profile/register",
                    json={"username": "cookie_user", "password": "secretPassword1"},
                    headers={"Origin": "http://127.0.0.1:5173"},
                )
                self.assertEqual(reg_resp.status_code, 200, reg_resp.text)
                reg_json = reg_resp.json()
                self.assertNotIn("token", reg_json)
                self.assertEqual(reg_json["user"]["username"], "cookie_user")

                reg_set_cookie = reg_resp.headers.get("set-cookie", "")
                self.assertIn("whythedip_session=", reg_set_cookie)
                self.assertIn("httponly", reg_set_cookie.lower())
                self.assertIn("samesite=lax", reg_set_cookie.lower())
                self.assertIn("path=/api", reg_set_cookie.lower())

                # 2. Second device logs in via cookie; also omits raw token from JSON
                login_resp = client_b.post(
                    "/api/profile/login",
                    json={"username": "cookie_user", "password": "secretPassword1"},
                    headers={"Origin": "http://localhost:5173"},
                )
                self.assertEqual(login_resp.status_code, 200, login_resp.text)
                self.assertNotIn("token", login_resp.json())
                login_set_cookie = login_resp.headers.get("set-cookie", "")
                self.assertIn("whythedip_session=", login_set_cookie)
                self.assertIn("httponly", login_set_cookie.lower())
                self.assertIn("samesite=lax", login_set_cookie.lower())
                self.assertIn("path=/api", login_set_cookie.lower())

                cookie_before = client_a.cookies.get("whythedip_session")
                self.assertTrue(cookie_before)

                # 3. GET /api/profile/me authenticates via HttpOnly cookie
                me_resp = client_a.get("/api/profile/me")
                self.assertEqual(me_resp.status_code, 200)
                self.assertEqual(me_resp.json()["user"]["username"], "cookie_user")

                # 4. CSRF protection on /api/profile/sync via cookie:
                # 4a. Fails 403 without X-Requested-With
                no_hdr = client_a.post(
                    "/api/profile/sync",
                    json={"preferences": {"currency": "INR"}},
                    headers={"Origin": "http://127.0.0.1:5173"},
                )
                self.assertEqual(no_hdr.status_code, 403)

                # 4b. Fails 403 with cross-site Origin even when X-Requested-With is set
                evil_origin = client_a.post(
                    "/api/profile/sync",
                    json={"preferences": {"currency": "INR"}},
                    headers={
                        "Origin": "https://evil.example",
                        "X-Requested-With": "WhyTheDip",
                    },
                )
                self.assertEqual(evil_origin.status_code, 403)

                # 4c. Succeeds with valid Origin + X-Requested-With: WhyTheDip
                ok_sync = client_a.post(
                    "/api/profile/sync",
                    json={"preferences": {"currency": "INR"}},
                    headers={
                        "Origin": "http://127.0.0.1:5173",
                        "X-Requested-With": "WhyTheDip",
                    },
                )
                self.assertEqual(ok_sync.status_code, 200, ok_sync.text)
                self.assertTrue(ok_sync.json()["ok"])

                # 5. Password change rotates cookie & invalidates client_b's prior cookie session
                pw_resp = client_a.post(
                    "/api/profile/password",
                    json={"currentPassword": "secretPassword1", "newPassword": "newSecretPassword2"},
                    headers={
                        "Origin": "http://127.0.0.1:5173",
                        "X-Requested-With": "WhyTheDip",
                    },
                )
                self.assertEqual(pw_resp.status_code, 200, pw_resp.text)
                self.assertNotIn("token", pw_resp.json())
                cookie_after = client_a.cookies.get("whythedip_session")
                self.assertTrue(cookie_after)
                self.assertNotEqual(cookie_after, cookie_before)

                # client_a stays authenticated with rotated cookie; client_b is rejected 401
                self.assertEqual(client_a.get("/api/profile/me").status_code, 200)
                self.assertEqual(client_b.get("/api/profile/me").status_code, 401)

                # 6. Logout clears cookie and deletes the hashed row from SQLite
                logout_resp = client_a.post(
                    "/api/profile/logout",
                    headers={
                        "Origin": "http://127.0.0.1:5173",
                        "X-Requested-With": "WhyTheDip",
                    },
                )
                self.assertEqual(logout_resp.status_code, 200)
                logout_set_cookie = logout_resp.headers.get("set-cookie", "")
                self.assertIn("whythedip_session=", logout_set_cookie)
                self.assertIn("max-age=0", logout_set_cookie.lower())

                with db_config.open_sqlite(tmp_db) as conn:
                    remaining = conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
                self.assertEqual(remaining, 0)
                self.assertEqual(client_a.get("/api/profile/me").status_code, 401)
            finally:
                profiles.DB_PATH = orig_db
                db_config._MIGRATED_ONCE = orig_migrated


class TestDossierIndiaComplianceAndStaleFallback(unittest.TestCase):
    """8. Dossier hides live Indian valuations/post-cutoff events, keeps US live, and supports stale fallback."""

    @staticmethod
    def _make_daily_bars(count_old: int, count_recent: int = 0) -> list[dict[str, float | int]]:
        cutoff_dt = market_provider.get_india_30d_cutoff_dt()
        bars: list[dict[str, float | int]] = []
        # Older bars strictly <= cutoff
        for i in range(count_old, 0, -1):
            ts = int((cutoff_dt - timedelta(days=i)).timestamp())
            p = 100.0 + (count_old - i) * 1.5
            bars.append(
                {"time": ts, "open": p, "high": p + 2.0, "low": p - 1.5, "close": p + 0.5, "volume": 10000.0}
            )
        # Recent bars newer than cutoff (inside 30-day window)
        for j in range(1, count_recent + 1):
            ts = int((cutoff_dt + timedelta(days=j)).timestamp())
            p = 200.0 + j * 2.0
            bars.append(
                {"time": ts, "open": p, "high": p + 2.0, "low": p - 1.5, "close": p + 1.0, "volume": 12000.0}
            )
        return bars

    def test_india_dossier_hides_live_valuations_and_post_cutoff_events(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "cache_dossier_in.db"
            orig_db = cache.DB_PATH
            orig_init = cache._TABLES_INITIALIZED
            try:
                cache.DB_PATH = tmp_db
                cache._TABLES_INITIALIZED = False
                cache.init_cache()

                today_dt = datetime.now(timezone.utc)
                fake_ticker = mock.MagicMock()
                fake_ticker.info = {
                    "sector": "Technology",
                    "industry": "IT Services",
                    "longBusinessSummary": "Tata Consultancy Services provides enterprise IT consulting worldwide.",
                    "marketCap": 15_000_000_000_000,
                    "trailingPE": 29.4,
                    "forwardPE": 26.8,
                    "targetMeanPrice": 4500.0,
                    "revenueGrowth": 0.085,
                    "profitMargins": 0.192,
                    "debtToEquity": 8.5,
                    "earningsTimestamp": int((today_dt + timedelta(days=5)).timestamp()),
                }
                fake_ticker.calendar = {
                    "Earnings Date": [today_dt + timedelta(days=5)],
                    "Ex-Dividend Date": today_dt - timedelta(days=10),
                }

                mixed_bars = self._make_daily_bars(count_old=10, count_recent=5)
                with (
                    mock.patch.object(
                        dossier,
                        "fetch_daily_history_for_analysis",
                        return_value=(mixed_bars, {"symbol": "TCS.NS", "name": "TCS", "assetType": "IN", "currency": "₹"}),
                    ),
                    mock.patch.object(dossier.yf, "Ticker", return_value=fake_ticker),
                ):
                    res = dossier.get_company_dossier("TCS.NS")

                self.assertTrue(res["isDelayed30d"])
                self.assertTrue(res["isLagged"])
                self.assertTrue(res["valuationLagNote"])
                self.assertIsNone(res["present"]["marketCap"])
                self.assertEqual(res["present"]["marketCapFormatted"], "30d lag")
                self.assertIsNone(res["present"]["trailingPE"])
                self.assertIsNone(res["present"]["forwardPE"])
                self.assertIsNone(res["present"]["targetMeanPrice"])
                self.assertIsNone(res["present"]["nextEarningsDate"])

                # Qualitative profile fields preserved
                self.assertEqual(res["present"]["sector"], "Technology")
                self.assertIn("Tata Consultancy Services", res["present"]["summary"])

                # Valuation vital card explicitly hidden for 30d lag
                val_vital = next(v for v in res["present"]["vitals"] if v["id"] == "valuation")
                self.assertEqual(val_vital["value"], "30d lag")
                self.assertEqual(val_vital["label"], "Live Valuation (Hidden)")

                # Post-cutoff events strictly excluded
                cutoff_iso = market_provider.get_india_30d_cutoff_date()
                for ev in res["catalysts"]["upcomingEvents"]:
                    self.assertLessEqual(str(ev["date"])[:10], cutoff_iso)

                # Past history strictly filtered to <= 30d cutoff (10 old bars kept, 5 recent dropped)
                self.assertEqual(res["past"]["historyBars"], 10)
            finally:
                cache.DB_PATH = orig_db
                cache._TABLES_INITIALIZED = orig_init

    def test_us_dossier_live_valuations_and_stale_fallback_on_failure(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = Path(tmpdir) / "cache_dossier_us.db"
            orig_db = cache.DB_PATH
            orig_init = cache._TABLES_INITIALIZED
            try:
                cache.DB_PATH = tmp_db
                cache._TABLES_INITIALIZED = False
                cache.init_cache()

                today_dt = datetime.now(timezone.utc)
                fake_ticker = mock.MagicMock()
                fake_ticker.info = {
                    "sector": "Technology",
                    "industry": "Semiconductors",
                    "longBusinessSummary": "NVIDIA designs GPUs and AI compute platforms.",
                    "marketCap": 3_200_000_000_000,
                    "trailingPE": 52.3,
                    "forwardPE": 34.1,
                    "targetMeanPrice": 175.0,
                    "revenueGrowth": 0.94,
                    "profitMargins": 0.55,
                    "debtToEquity": 14.0,
                    "earningsTimestamp": int((today_dt + timedelta(days=12)).timestamp()),
                }
                fake_ticker.calendar = {"Earnings Date": [today_dt + timedelta(days=12)]}

                us_bars = self._make_daily_bars(count_old=10, count_recent=5)
                with (
                    mock.patch.object(
                        dossier,
                        "fetch_daily_history_for_analysis",
                        return_value=(us_bars, {"symbol": "NVDA", "name": "NVIDIA Corp.", "assetType": "US", "currency": "$"}),
                    ),
                    mock.patch.object(dossier.yf, "Ticker", return_value=fake_ticker),
                ):
                    live_res = dossier.get_company_dossier("NVDA")

                self.assertFalse(live_res["isDelayed30d"])
                self.assertIsNone(live_res["valuationLagNote"])
                self.assertEqual(live_res["present"]["marketCap"], 3_200_000_000_000.0)
                self.assertEqual(live_res["present"]["trailingPE"], 52.3)
                self.assertEqual(live_res["present"]["forwardPE"], 34.1)
                self.assertEqual(live_res["present"]["targetMeanPrice"], 175.0)
                val_vital = next(v for v in live_res["present"]["vitals"] if v["id"] == "valuation")
                self.assertEqual(val_vital["value"], "52.3×")

                # Expire cache TTL (>24h), then force upstream failure -> MUST return stale fallback
                with db_config.open_sqlite(tmp_db) as conn:
                    conn.execute(
                        "UPDATE kv_cache SET fetched_at = ? WHERE namespace = 'dossier'",
                        (time.time() - 999999,),
                    )
                    conn.commit()

                failing_ticker = mock.MagicMock()
                type(failing_ticker).info = mock.PropertyMock(side_effect=RuntimeError("yf down"))
                with (
                    mock.patch.object(
                        dossier,
                        "fetch_daily_history_for_analysis",
                        side_effect=RuntimeError("history down"),
                    ),
                    mock.patch.object(dossier.yf, "Ticker", return_value=failing_ticker),
                ):
                    stale_res = dossier.get_company_dossier("NVDA")

                self.assertTrue(stale_res["cached"])
                self.assertTrue(stale_res["stale"])
                self.assertTrue(stale_res["staleFallback"])
                self.assertEqual(stale_res["present"]["marketCap"], 3_200_000_000_000.0)
            finally:
                cache.DB_PATH = orig_db
                cache._TABLES_INITIALIZED = orig_init

    def test_catalyst_rss_parser_skips_malformed_dates_and_unsafe_urls(self) -> None:
        from datetime import date as date_cls

        rss_xml = """<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0"><channel>
          <item>
            <title>NVIDIA launches new AI cluster - Reuters</title>
            <link>https://reuters.com/nvda-ai-cluster</link>
            <pubDate>Wed, 25 Nov 2026 14:00:00 GMT</pubDate>
          </item>
          <item>
            <title>NVIDIA bad date item</title>
            <link>https://example.com/bad-date</link>
            <pubDate>not-a-valid-rfc2822-date</pubDate>
          </item>
          <item>
            <title>NVIDIA unsafe link item</title>
            <link>javascript:alert(1)</link>
            <pubDate>Wed, 25 Nov 2026 14:00:00 GMT</pubDate>
          </item>
        </channel></rss>"""

        parsed = catalyst._parse_rss_items(
            rss_xml,
            target_date=date_cls(2026, 11, 25),
            is_indian=False,
            max_allowed_date=date_cls(2026, 11, 27),
            relevance_keywords=["nvda", "nvidia"],
            default_source="Google News",
        )
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0][1]["url"], "https://reuters.com/nvda-ai-cluster")
        self.assertEqual(parsed[0][1]["source"], "Reuters")


if __name__ == "__main__":
    unittest.main()
