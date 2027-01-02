# WhyTheDip — Zero-Money Candlestick, Catalyst & Market Learning Terminal

A beginner-friendly, zero-money stock & crypto analysis terminal built so learners can explore authentic charts (`1m` to `1W`), understand *why* candles moved on specific dates, and practice with virtual Play Money — **100% locally with zero required API keys**.

> **PRACTICE & EDUCATION ONLY — NOT FINANCIAL ADVICE.** Historical simulations and patterns never guarantee future outcomes. Indian `.NS`/`.BO` equity data is strictly delayed by **30 days** for SEBI educational practice compliance; US stocks and 24/7 Crypto remain live.

---

## Key Features

- **Home Market Hub (`/api/home`, `/api/quotes`, `/api/news`):**
  - **Today's Movers** (live US + Crypto movers on `All`, switching transparently to `India · 30d Lagged` on the `India` tab) paired with an interactive **Spotlight** & quick **What-If** slider.
  - **Your Favorites** mini-graph cards (zero defaults — pin any asset from Home or Chart), **Explore Markets**, **Your Bought Shares** live/time-machine portfolio tracker, and a live zero-key Stock & Crypto RSS news feed.
- **Interactive Multi-Market Chart Terminal (`/api/candles`, `/api/benchmark`):**
  - Supports **US equities**, **Indian `.NS`/`.BO` equities** (centralized 30-day SEBI educational lag cutoff), **24/7 CEX crypto** (live Binance WebSocket ticks with capped exponential backoff reconnect + `● LIVE` / `● Reconnecting` indicator), and **on-chain DEX pools** (with upfront low-liquidity / volatility caution banners).
  - Dual **Line** (`1H`–`ALL`) & **Candles** (`1m`–`1W`) modes, **Benchmark Overlay** (`vs S&P 500`, `Nifty 50`, `BTC`), **2-Click Dip Ruler** (`Measure`), **20-Bar Trend Line** (`SMA-20`), **Big Moves** highlights, and **Blind Bar Replay**.
- **Date-Exact Catalyst Engine & What-If Simulator (`/api/catalyst`, `/api/what-if`):**
  - Clicking any candle runs exact-date (`±2d`) news attribution (Google News RSS + secondary RSS waterfall + optional GNews/Marketaux), corporate action checks (earnings, splits, dividends), and asset-vs-benchmark context — displaying an honest degraded-feed notice when upstream RSS is slow rather than claiming "no news".
- **Company / Asset Dossier (`/api/dossier`):**
  - 3-tab dossier (**Health**, **Past Drops** with Pandas-computed top historical drawdowns & 52W range, **What Moves It**) with stale-cache fallback. For Indian `.NS`/`.BO` stocks, live price-derived valuation metrics (`marketCap`, `P/E`, analyst targets) and post-cutoff events are suppressed to respect the 30-day lag.
- **Play Money Virtual Portfolio (`Live` vs `Time-Machine`):**
  - Separate `$1,000` USD & `₹50,000` INR sandboxes with chart entry price lines, 2-decimal cash/P&L formatting, real asset nouns (`shares` / coin ticker), Reason Tags, and a **History** tab. Past-date **Time-Machine** experiments stay cleanly isolated from **Live** cash and win-rate stats.
- **Interactive Learn Hub (`Learn`):**
  - **1. Candle Lab** (orbitable 3D candlestick + 11 visual presets + synchronized intraday path), **2. Patterns** (12 1/2/3-candle patterns + What/How/Why deep-dive modal), **3. Volume & Timeframes**, **4. Tables & Metrics**, and **5. Case Arena** (**Quiz 1–3** blind company showdowns, **MCQ 1–3** visual chart drills, plus the **Endless Real-Chart Challenge** with background prefetch and synced streaks).
- **Multi-Currency Switcher, Global Search & Resilience (`/api/fx`, `/api/search`):**
  - Instant client-side conversion across `AUTO`, `USD`, `INR`, `CNY`, `KRW`, `EUR`, `GBP`, `JPY`, `AED`, `SGD`, `CAD`, `AUD`, and `CHF` (SQLite-cached 6h).
  - Universal Search (`/` or `Ctrl+K`) combining presets, `yfinance` autocomplete, and DexScreener on-chain pools, paired with unified toasts and graceful `stale` / `offline` status banners.
- **Optional User Profiles & Auto-Sync (`/api/profile/*`):**
  - Guest Mode by default (zero login walls). Optional ID + Password profiles use `PBKDF2-HMAC-SHA256` (`600,000` iterations, `128`-char cap), `sha256$`-hashed session tokens stored in SQLite, `HttpOnly; SameSite=Lax; Path=/api` cookies via same-origin `/api` proxy, session rotation on password change, sliding-window `429` rate limiting with `Retry-After`, and `Origin` + `X-Requested-With` CSRF protection.

---

## Local Development Setup

### 1-Click Launch (Windows)
Double-click **`start-whythedip.bat`** in the repository root to start FastAPI (`:8000`), Vite (`:5173`), and open `http://127.0.0.1:5173`.

### Manual Setup

1. **Backend (FastAPI, port `8000`):**
   ```powershell
   cd backend
   .\.venv\Scripts\activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
   - Local SQLite databases (`cache.db` and `profiles.db`) run in **WAL mode** (`busy_timeout=5000`, `foreign_keys=ON`) inside `DATA_DIR` — defaulting on Windows to `%LOCALAPPDATA%\WhyTheDip` (safely outside OneDrive sync).
   - Health endpoints: `GET /api/health` and `GET /api/health/deps` (storage WAL status + per-provider circuit breaker states).

2. **Frontend (Vite + React + Tailwind v4, port `5173`):**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   - Vite automatically proxies `/api` to `http://127.0.0.1:8000` (`VITE_DEV_PROXY_TARGET` optional) so `HttpOnly` session cookies remain first-party. Leave `VITE_API_BASE_URL` empty when using the `/api` proxy.

### Running Offline Tests
```powershell
# Backend unit tests (zero network calls, isolated temp SQLite DBs — also pytest-compatible)
backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v

# Frontend unit tests (zero extra dependencies — node:test + bundled esbuild)
npm --prefix frontend test
```

### Production Frontend Build
```powershell
npm --prefix frontend run build
```

---

## Optional Environment Variables

Everything runs locally with **zero API keys**. To customize storage, CORS, or enable optional keyed providers, copy `backend/.env.example` → `backend/.env`:

- `DATA_DIR` — custom folder for `cache.db` and `profiles.db`
- `DATABASE_URL` — optional Postgres hook (SQLite WAL active when unset)
- `CORS_ORIGINS` / `CORS_ORIGIN_REGEX` / `TRUST_PROXY_HEADERS` / `COOKIE_SECURE` / `LOG_LEVEL`
- `TWELVE_DATA_API_KEY`, `FINNHUB_API_KEY` — optional US equity providers ahead of `yfinance`/Yahoo v8
- `GNEWS_API_KEY`, `MARKETAUX_API_KEY` — optional catalyst news providers ahead of Google News RSS
- `GEMINI_API_KEY`, `GEMINI_MODEL` — optional AI catalyst polishing

---

*WhyTheDip is an open-source educational chart simulator. No real money, no investment advice, and Indian `.NS`/`.BO` data is delayed 30 days for SEBI educational practice compliance. Charting powered by [TradingView Lightweight Charts™](https://www.tradingview.com).*
