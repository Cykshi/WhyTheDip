"""Optional ID + Password User Profile & Auto-Sync store using stdlib SQLite + PBKDF2."""

from __future__ import annotations

import hashlib
import hmac
import json
import math
import re
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from db_config import (
    PROFILES_DB_PATH,
    get_database_url,
    get_db_mode,
    migrate_legacy_profiles_db_once,
    open_sqlite,
)

# SQLite path safely outside OneDrive sync (managed Postgres can swap in via DATABASE_URL)
DB_PATH: Path = PROFILES_DB_PATH
DATABASE_URL_HOOK: str = get_database_url()

USERNAME_RE = re.compile(r"^[A-Za-z0-9_-]{3,24}$")
PBKDF2_ITERATIONS = 600_000
LEGACY_PBKDF2_ITERATIONS = 200_000
HASH_SCHEME = "pbkdf2_sha256"
SESSION_DAYS = 30
MAX_PASSWORD_LEN = 128

# Sliding-window rate-limit policy
LOGIN_USER_MAX = 5
LOGIN_IP_MAX = 20
LOGIN_WINDOW_SEC = 900       # 15 minutes
REGISTER_IP_MAX = 5
REGISTER_WINDOW_SEC = 3600   # 1 hour
ACCT_SEC_MAX = 5
ACCT_SEC_WINDOW_SEC = 900    # 15 minutes
ATTEMPT_RETENTION_SEC = 3600


class ProfileError(Exception):
    """Domain error with an HTTP status code, friendly message, and optional Retry-After."""

    def __init__(
        self,
        message: str,
        status_code: int = 400,
        retry_after: int | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.retry_after = retry_after


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso(dt: datetime | None = None) -> str:
    return (dt or _utc_now()).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _connect() -> sqlite3.Connection:
    # Future deploy hook: when DATABASE_URL points to managed Postgres (get_db_mode() == "postgres"),
    # swap this repository connection layer to psycopg / SQLAlchemy while keeping service signatures identical.
    _ = get_db_mode()
    return open_sqlite(DB_PATH, row_factory=sqlite3.Row, timeout=15.0)


def init_profiles_db() -> None:
    """Auto-create SQLite tables for optional user profiles, sessions, and synced data."""
    migrate_legacy_profiles_db_once()
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                password_salt TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS profile_data (
                user_id INTEGER PRIMARY KEY,
                highlights_json TEXT NOT NULL DEFAULT '[]',
                wallet_json TEXT NOT NULL DEFAULT '{}',
                test_scores_json TEXT NOT NULL DEFAULT '{}',
                preferences_json TEXT NOT NULL DEFAULT '{}',
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)"
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_attempts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bucket_key TEXT NOT NULL,
                created_at REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_auth_attempts_bucket_time
            ON auth_attempts(bucket_key, created_at)
            """
        )
        conn.commit()


def _format_retry_wait(seconds: int) -> str:
    if seconds >= 60:
        mins = max(1, math.ceil(seconds / 60))
        return f"{mins} min"
    return f"{max(1, seconds)} sec"


def _prune_old_attempts(conn: sqlite3.Connection, now_ts: float) -> None:
    conn.execute(
        "DELETE FROM auth_attempts WHERE created_at < ?",
        (now_ts - ATTEMPT_RETENTION_SEC,),
    )


def _check_rate_limit(
    conn: sqlite3.Connection,
    bucket_key: str,
    max_attempts: int,
    window_seconds: int,
) -> None:
    now_ts = time.time()
    cutoff = now_ts - window_seconds
    rows = conn.execute(
        """
        SELECT created_at
        FROM auth_attempts
        WHERE bucket_key = ? AND created_at >= ?
        ORDER BY created_at ASC
        """,
        (bucket_key, cutoff),
    ).fetchall()
    if len(rows) >= max_attempts:
        oldest = float(rows[0]["created_at"])
        retry_after = max(1, int(math.ceil(oldest + window_seconds - now_ts)))
        wait_label = _format_retry_wait(retry_after)
        raise ProfileError(
            f"Too many attempts. Please wait {wait_label} and try again.",
            status_code=429,
            retry_after=retry_after,
        )


def _record_attempt(conn: sqlite3.Connection, bucket_key: str) -> None:
    now_ts = time.time()
    _prune_old_attempts(conn, now_ts)
    conn.execute(
        "INSERT INTO auth_attempts (bucket_key, created_at) VALUES (?, ?)",
        (bucket_key, now_ts),
    )


def _clear_bucket(conn: sqlite3.Connection, bucket_key: str) -> None:
    conn.execute("DELETE FROM auth_attempts WHERE bucket_key = ?", (bucket_key,))


def _guard_password_length(password: str) -> None:
    if not isinstance(password, str) or len(password) > MAX_PASSWORD_LEN:
        raise ProfileError(
            f"Password is too long (max {MAX_PASSWORD_LEN} characters).",
            status_code=400,
        )


def _validate_username(raw: str) -> tuple[str, str]:
    cleaned = raw.strip()
    if not USERNAME_RE.match(cleaned):
        raise ProfileError(
            "User ID must be 3–24 characters using only letters, numbers, _ or -.",
            status_code=400,
        )
    return cleaned.lower(), cleaned


def _validate_password(password: str) -> None:
    if not isinstance(password, str) or len(password) < 6:
        raise ProfileError(
            "Password must be at least 6 characters long.",
            status_code=400,
        )
    if len(password) > 128:
        raise ProfileError("Password is too long (max 128 characters).", status_code=400)


def _hash_password(
    password: str,
    salt_bytes: bytes | None = None,
    iterations: int = PBKDF2_ITERATIONS,
) -> tuple[str, str]:
    salt = salt_bytes if salt_bytes is not None else secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations,
    )
    return f"{HASH_SCHEME}${iterations}${digest.hex()}", salt.hex()


def _parse_stored_hash(stored_hash: str) -> tuple[int, str, bool]:
    """Return (iterations, expected_hex, needs_upgrade) supporting both versioned & legacy hashes."""
    if isinstance(stored_hash, str) and stored_hash.startswith(f"{HASH_SCHEME}$"):
        parts = stored_hash.split("$", 2)
        if len(parts) == 3 and parts[1].isdigit() and parts[2]:
            iters = int(parts[1])
            return iters, parts[2], iters < PBKDF2_ITERATIONS
    return LEGACY_PBKDF2_ITERATIONS, stored_hash, True


def _verify_password(
    password: str,
    stored_hash: str,
    salt_hex: str,
) -> tuple[bool, bool]:
    """Verify password and return (is_valid, needs_rehash_upgrade)."""
    try:
        salt = bytes.fromhex(salt_hex)
    except ValueError:
        return False, False
    iters, expected_hex, needs_upgrade = _parse_stored_hash(stored_hash)
    computed_hex = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iters,
    ).hex()
    return hmac.compare_digest(computed_hex, expected_hex), needs_upgrade


def _safe_json_loads(raw: str, fallback: Any) -> Any:
    try:
        return json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return fallback


def _serialize_profile_row(row: sqlite3.Row | None) -> dict[str, Any]:
    if row is None:
        return {
            "highlights": [],
            "wallet": {},
            "testScores": {},
            "preferences": {},
            "updatedAt": _utc_iso(),
        }
    return {
        "highlights": _safe_json_loads(row["highlights_json"], []),
        "wallet": _safe_json_loads(row["wallet_json"], {}),
        "testScores": _safe_json_loads(row["test_scores_json"], {}),
        "preferences": _safe_json_loads(row["preferences_json"], {}),
        "updatedAt": row["updated_at"],
    }


def _hash_session_token(raw_token: str) -> str:
    """Return a non-reversible SHA-256 storage digest for a session Bearer token."""
    digest = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    return f"sha256${digest}"


def _issue_session(conn: sqlite3.Connection, user_id: int) -> str:
    now = _utc_now()
    raw_token = secrets.token_urlsafe(32)
    token_hash = _hash_session_token(raw_token)
    expires = now + timedelta(days=SESSION_DAYS)
    conn.execute(
        """
        INSERT INTO sessions (token, user_id, created_at, expires_at)
        VALUES (?, ?, ?, ?)
        """,
        (token_hash, user_id, _utc_iso(now), _utc_iso(expires)),
    )
    return raw_token


def _resolve_session(conn: sqlite3.Connection, token: str) -> sqlite3.Row:
    if not token or len(token) < 16:
        raise ProfileError("Session expired or invalid. Please sign in again.", 401)

    token_hash = _hash_session_token(token)
    row = conn.execute(
        """
        SELECT
            s.token,
            s.expires_at,
            u.id AS user_id,
            u.username,
            u.display_name,
            u.password_hash,
            u.password_salt,
            u.created_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ?
        """,
        (token_hash,),
    ).fetchone()

    if row is None:
        raise ProfileError("Session expired or invalid. Please sign in again.", 401)

    try:
        expires_dt = datetime.fromisoformat(row["expires_at"].replace("Z", "+00:00"))
    except ValueError:
        expires_dt = datetime.min.replace(tzinfo=timezone.utc)

    if expires_dt <= _utc_now():
        conn.execute("DELETE FROM sessions WHERE token = ?", (token_hash,))
        conn.commit()
        raise ProfileError("Your session has expired. Please sign in again.", 401)

    return row


def register_user(
    username: str,
    password: str,
    initial_data: dict[str, Any] | None = None,
    client_ip: str = "unknown",
) -> dict[str, Any]:
    _guard_password_length(password)
    norm_username, display_name = _validate_username(username)
    _validate_password(password)

    ip_key = f"register_ip:{(client_ip or 'unknown').strip() or 'unknown'}"

    init = initial_data if isinstance(initial_data, dict) else {}
    highlights = init.get("highlights") if isinstance(init.get("highlights"), list) else []
    wallet = init.get("wallet") if isinstance(init.get("wallet"), dict) else {}
    test_scores = init.get("testScores") if isinstance(init.get("testScores"), dict) else {}
    preferences = init.get("preferences") if isinstance(init.get("preferences"), dict) else {}

    with _connect() as conn:
        _check_rate_limit(conn, ip_key, REGISTER_IP_MAX, REGISTER_WINDOW_SEC)
        _record_attempt(conn, ip_key)
        conn.commit()

        existing = conn.execute(
            "SELECT id FROM users WHERE username = ?",
            (norm_username,),
        ).fetchone()
        if existing is not None:
            raise ProfileError("That User ID is already taken.", status_code=409)

        now_iso = _utc_iso()
        pw_hash, pw_salt = _hash_password(password)

        cur = conn.execute(
            """
            INSERT INTO users (username, display_name, password_hash, password_salt, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (norm_username, display_name, pw_hash, pw_salt, now_iso, now_iso),
        )
        user_id = int(cur.lastrowid)

        conn.execute(
            """
            INSERT INTO profile_data (
                user_id, highlights_json, wallet_json, test_scores_json, preferences_json, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                json.dumps(highlights),
                json.dumps(wallet),
                json.dumps(test_scores),
                json.dumps(preferences),
                now_iso,
            ),
        )

        token = _issue_session(conn, user_id)
        conn.commit()

    return {
        "token": token,
        "user": {
            "username": display_name,
            "createdAt": now_iso,
        },
        "data": {
            "highlights": highlights,
            "wallet": wallet,
            "testScores": test_scores,
            "preferences": preferences,
            "updatedAt": now_iso,
        },
    }


def login_user(
    username: str,
    password: str,
    client_ip: str = "unknown",
) -> dict[str, Any]:
    _guard_password_length(password)
    cleaned = username.strip().lower()
    if not cleaned or not password:
        raise ProfileError("Enter both your User ID and password.", status_code=400)

    safe_ip = (client_ip or "unknown").strip() or "unknown"
    user_bucket = f"login:{safe_ip}:{cleaned}"
    ip_bucket = f"login_ip:{safe_ip}"

    with _connect() as conn:
        _check_rate_limit(conn, user_bucket, LOGIN_USER_MAX, LOGIN_WINDOW_SEC)
        _check_rate_limit(conn, ip_bucket, LOGIN_IP_MAX, LOGIN_WINDOW_SEC)

        user_row = conn.execute(
            """
            SELECT id, display_name, password_hash, password_salt, created_at
            FROM users
            WHERE username = ?
            """,
            (cleaned,),
        ).fetchone()

        is_valid = False
        needs_upgrade = False
        if user_row is not None:
            is_valid, needs_upgrade = _verify_password(
                password, user_row["password_hash"], user_row["password_salt"]
            )

        if user_row is None or not is_valid:
            _record_attempt(conn, user_bucket)
            _record_attempt(conn, ip_bucket)
            conn.commit()
            raise ProfileError("Wrong User ID or password.", status_code=401)

        _clear_bucket(conn, user_bucket)
        user_id = int(user_row["id"])

        # Transparently upgrade legacy 200k-iteration hashes to 600k iterations on valid login
        if needs_upgrade:
            upgraded_hash, upgraded_salt = _hash_password(password)
            conn.execute(
                """
                UPDATE users
                SET password_hash = ?, password_salt = ?, updated_at = ?
                WHERE id = ?
                """,
                (upgraded_hash, upgraded_salt, _utc_iso(), user_id),
            )

        token = _issue_session(conn, user_id)
        data_row = conn.execute(
            "SELECT * FROM profile_data WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        conn.commit()

    return {
        "token": token,
        "user": {
            "username": user_row["display_name"],
            "createdAt": user_row["created_at"],
        },
        "data": _serialize_profile_row(data_row),
    }


def get_profile_by_token(token: str) -> dict[str, Any]:
    with _connect() as conn:
        sess = _resolve_session(conn, token)
        data_row = conn.execute(
            "SELECT * FROM profile_data WHERE user_id = ?",
            (int(sess["user_id"]),),
        ).fetchone()

    return {
        "user": {
            "username": sess["display_name"],
            "createdAt": sess["created_at"],
        },
        "data": _serialize_profile_row(data_row),
    }


def sync_profile_data(token: str, payload: dict[str, Any]) -> dict[str, Any]:
    now_iso = _utc_iso()
    with _connect() as conn:
        sess = _resolve_session(conn, token)
        user_id = int(sess["user_id"])

        row = conn.execute(
            "SELECT * FROM profile_data WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        if row is None:
            highlights_json = json.dumps(
                payload["highlights"] if isinstance(payload.get("highlights"), list) else []
            )
            wallet_json = json.dumps(
                payload["wallet"] if isinstance(payload.get("wallet"), dict) else {}
            )
            test_scores_json = json.dumps(
                payload["testScores"] if isinstance(payload.get("testScores"), dict) else {}
            )
            preferences_json = json.dumps(
                payload["preferences"] if isinstance(payload.get("preferences"), dict) else {}
            )
            conn.execute(
                """
                INSERT INTO profile_data (
                    user_id, highlights_json, wallet_json, test_scores_json, preferences_json, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    highlights_json,
                    wallet_json,
                    test_scores_json,
                    preferences_json,
                    now_iso,
                ),
            )
        else:
            updates: list[str] = []
            params: list[Any] = []

            if "highlights" in payload and payload["highlights"] is not None:
                if not isinstance(payload["highlights"], list):
                    raise ProfileError("Invalid highlights format.", 400)
                updates.append("highlights_json = ?")
                params.append(json.dumps(payload["highlights"]))

            if "wallet" in payload and payload["wallet"] is not None:
                if not isinstance(payload["wallet"], dict):
                    raise ProfileError("Invalid wallet format.", 400)
                updates.append("wallet_json = ?")
                params.append(json.dumps(payload["wallet"]))

            if "testScores" in payload and payload["testScores"] is not None:
                if not isinstance(payload["testScores"], dict):
                    raise ProfileError("Invalid testScores format.", 400)
                updates.append("test_scores_json = ?")
                params.append(json.dumps(payload["testScores"]))

            if "preferences" in payload and payload["preferences"] is not None:
                if not isinstance(payload["preferences"], dict):
                    raise ProfileError("Invalid preferences format.", 400)
                updates.append("preferences_json = ?")
                params.append(json.dumps(payload["preferences"]))

            updates.append("updated_at = ?")
            params.append(now_iso)
            params.append(user_id)

            conn.execute(
                f"UPDATE profile_data SET {', '.join(updates)} WHERE user_id = ?",
                params,
            )

        conn.commit()

    return {"ok": True, "updatedAt": now_iso}


def change_password(token: str, current_password: str, new_password: str) -> dict[str, Any]:
    _guard_password_length(current_password)
    _validate_password(new_password)
    now_iso = _utc_iso()

    with _connect() as conn:
        sess = _resolve_session(conn, token)
        user_id = int(sess["user_id"])
        sec_bucket = f"acct_sec:{user_id}"
        _check_rate_limit(conn, sec_bucket, ACCT_SEC_MAX, ACCT_SEC_WINDOW_SEC)

        valid_pw, _ = _verify_password(
            current_password, sess["password_hash"], sess["password_salt"]
        )
        if not valid_pw:
            _record_attempt(conn, sec_bucket)
            conn.commit()
            raise ProfileError("Current password is incorrect.", status_code=401)

        _clear_bucket(conn, sec_bucket)
        new_hash, new_salt = _hash_password(new_password)
        conn.execute(
            """
            UPDATE users
            SET password_hash = ?, password_salt = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_hash, new_salt, now_iso, user_id),
        )
        # Revoke every active session (old current token + all other devices) and issue a rotated token
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        rotated_token = _issue_session(conn, user_id)
        conn.commit()

    return {"ok": True, "updatedAt": now_iso, "token": rotated_token}


def logout_session(token: str) -> dict[str, Any]:
    if token:
        token_hash = _hash_session_token(token)
        with _connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token_hash,))
            conn.commit()
    return {"ok": True}


def delete_user_account(token: str, password: str) -> dict[str, Any]:
    _guard_password_length(password)
    with _connect() as conn:
        sess = _resolve_session(conn, token)
        user_id = int(sess["user_id"])
        sec_bucket = f"acct_sec:{user_id}"
        _check_rate_limit(conn, sec_bucket, ACCT_SEC_MAX, ACCT_SEC_WINDOW_SEC)

        valid_pw, _ = _verify_password(
            password, sess["password_hash"], sess["password_salt"]
        )
        if not valid_pw:
            _record_attempt(conn, sec_bucket)
            conn.commit()
            raise ProfileError("Incorrect password — profile was not deleted.", status_code=401)

        _clear_bucket(conn, sec_bucket)
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM profile_data WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        conn.commit()

    return {"ok": True}
