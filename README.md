# WhyTheDip — Interactive Candle Lab, Replay & Catalyst Terminal (v3.0)

A real, zero-money candlestick trading, dip-attribution, Blind Bar Replay, and Virtual Practice Wallet terminal designed so beginners learn on authentic charts (`1m` to `1W`) across **US stocks**, **Indian NSE/BSE stocks** (with SEBI 30-day educational lag), **24/7 CEX crypto**, and **on-chain DEX pools**.

Runs **100% locally with ZERO API keys** using free public feeds (`yfinance`, Binance Spot/Futures, DexScreener, and GeckoTerminal V2), and automatically unlocks deeper historical US news/earnings and Gemini plain-English synthesis when optional keys are placed in `backend/.env`.

> **PRACTICE & ANALYSIS ONLY — NOT FINANCIAL ADVICE**

## Features (v3.0)

- **Universal Search & Multi-Market Data (`/api/search`, `/api/candles`):** US equities, Indian `.NS`/`.BO` equities (with SEBI 30-day educational lag), Binance Spot/Futures crypto, and DexScreener/GeckoTerminal on-chain DEX pools.
- **Deterministic Candle X-Ray & 4-Tier Dip Catalyst Engine (`/api/catalyst`):** Body/wick/volume anatomy, 20-bar Z-score anomaly pins, earnings/benchmark/headline attribution, and honest technical fallbacks.
- **Company / Asset Dossier (`/api/dossier`):** 3-tab dossier (**Present** traffic-light vitals with plain-English tooltips, **Past** Pandas-computed top historical crashes + 52W range, **What Can Move It Next**).
- **Benchmark Comparison Overlay (`/api/benchmark`):** 1-click relative `%` comparison against **S&P 500** (`^GSPC`), **Nifty 50** (`^NSEI`, 30D lagged), or **Bitcoin** (`BTCUSDT`).
- **Blind Bar Replay Mode:** Hide future bars from a chosen or random blind date, step forward flicker-free (`1x` / `2x` / `4x`), simulate buys at the hidden edge with live unrealized P&L & max drawdown, auto-inspect anomalies as they print, and log closed practice trades.
- **Persistent Local Virtual Practice Wallet & Habit Journal:** Browser-stored (`localStorage`) `$1,000` USD & `₹50,000` INR sandboxes with required 1-click Reason Tags and automated **Habit Insights** (win rate & average return per trading habit).

## 1-Click Local Launch (Windows)

Double-click **`start-whythedip.bat`** in the project root to launch the FastAPI backend (`:8000`), Vite frontend (`:5173`), and open `http://127.0.0.1:5173` automatically.

## Manual Local Setup

### 1. Backend (Port 8000)

```powershell
cd backend
.\.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 2. Frontend (Port 5173)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser.

## Optional API Keys (`backend/.env`)

No keys are required to run WhyTheDip. To enable enhanced US historical news/earnings and Gemini plain-English synthesis:

```powershell
Copy-Item backend\.env.example backend\.env
```

```env
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
FINNHUB_API_KEY=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
```

## Free Production Deployment (Render + Vercel)

1. **Backend on Render:** Push to GitHub and create **New → Blueprint** using the root `render.yaml` (`rootDir: backend`, `plan: free`, `healthCheckPath: /api/health`).
2. **Frontend on Vercel:** Import the repo with **Root Directory** set to `frontend`, add `VITE_API_BASE_URL=<your-render-url>`, and deploy (`frontend/vercel.json` handles SPA rewrites and the UI displays a friendly wake-up banner during Render free-tier cold starts).

---

*WhyTheDip is an open-source educational chart simulator. No real money, no investment advice, and historical simulations do not predict future outcomes. Charting powered by [TradingView Lightweight Charts™](https://www.tradingview.com).*
