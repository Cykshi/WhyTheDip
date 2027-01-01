import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  CandlestickChart,
  Database,
  GitCompareArrows,
  Loader2,
  PlayCircle,
  RefreshCw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { formatPct, formatPrice, searchTickers } from '../api/client'
import type {
  AssetType,
  CandleData,
  CandlesResponse,
  ChartMode,
  IntervalKey,
  RangeKey,
  TickerSearchResult,
} from '../types'

const QUICK_PICKS = ['NVDA', 'AAPL', 'RELIANCE.NS', 'TCS.NS', 'BTCUSDT'] as const

const LOCAL_PRESET_RESULTS: TickerSearchResult[] = [
  { symbol: 'NVDA', displaySymbol: 'NVDA', name: 'NVIDIA Corp.', currency: '$', assetType: 'US' },
  { symbol: 'AAPL', displaySymbol: 'AAPL', name: 'Apple Inc.', currency: '$', assetType: 'US' },
  { symbol: 'TSLA', displaySymbol: 'TSLA', name: 'Tesla Inc.', currency: '$', assetType: 'US' },
  { symbol: 'MSFT', displaySymbol: 'MSFT', name: 'Microsoft Corp.', currency: '$', assetType: 'US' },
  { symbol: 'RELIANCE.NS', displaySymbol: 'RELIANCE.NS', name: 'Reliance Industries', currency: '₹', assetType: 'IN' },
  { symbol: 'TCS.NS', displaySymbol: 'TCS.NS', name: 'Tata Consultancy Services', currency: '₹', assetType: 'IN' },
  { symbol: 'INFY.NS', displaySymbol: 'INFY.NS', name: 'Infosys Ltd.', currency: '₹', assetType: 'IN' },
  { symbol: 'BTCUSDT', displaySymbol: 'BTC/USDT', name: 'Bitcoin / Tether (24/7)', currency: '$', assetType: 'CRYPTO' },
  { symbol: 'ETHUSDT', displaySymbol: 'ETH/USDT', name: 'Ethereum / Tether (24/7)', currency: '$', assetType: 'CRYPTO' },
  { symbol: 'SOLUSDT', displaySymbol: 'SOL/USDT', name: 'Solana / Tether (24/7)', currency: '$', assetType: 'CRYPTO' },
]

const TIMEFRAMES: { key: IntervalKey; label: string }[] = [
  { key: '1m', label: '1m' },
  { key: '5m', label: '5m' },
  { key: '15m', label: '15m' },
  { key: '30m', label: '30m' },
  { key: '1h', label: '1h' },
  { key: '4h', label: '4h' },
  { key: '1d', label: '1D' },
  { key: '1w', label: '1W' },
]

const LINE_RANGES: RangeKey[] = ['1H', '4H', '1D', '1W', '1M', '1Y', 'ALL']

interface TopHeaderProps {
  symbol: string
  displayLabel: string
  chartMode: ChartMode
  interval: IntervalKey
  selectedRange: RangeKey
  series: CandlesResponse | null
  loading: boolean
  error: string | null
  showAnomalies: boolean
  showBenchmark: boolean
  benchmarkLoading: boolean
  isReplayOpen: boolean
  replayEdgeBar: CandleData | null
  canStartReplay: boolean
  focusSearchNonce: number
  onSelectSymbol: (symbol: string, readableLabel?: string) => void
  onChangeChartMode: (mode: ChartMode) => void
  onSelectInterval: (interval: IntervalKey) => void
  onSelectRange: (range: RangeKey) => void
  onToggleAnomalies: () => void
  onToggleBenchmark: () => void
  onToggleReplay: () => void
  onRefresh: () => void
}

function assetBadgeStyle(assetType: AssetType | string): string {
  if (assetType === 'IN') {
    return 'bg-sky-500/10 text-sky-300 border-sky-500/25'
  }
  if (assetType === 'CRYPTO') {
    return 'bg-amber-500/10 text-amber-300 border-amber-500/25'
  }
  if (assetType === 'DEX') {
    return 'bg-violet-500/12 text-violet-300 border-violet-500/30'
  }
  return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
}

function assetBadgeLabel(assetType: AssetType | string): string {
  if (assetType === 'IN') return 'IN • 30D LAG'
  return assetType
}

export function TopHeader({
  symbol,
  displayLabel,
  chartMode,
  interval,
  selectedRange,
  series,
  loading,
  error,
  showAnomalies,
  showBenchmark,
  benchmarkLoading,
  isReplayOpen,
  replayEdgeBar,
  canStartReplay,
  focusSearchNonce,
  onSelectSymbol,
  onChangeChartMode,
  onSelectInterval,
  onSelectRange,
  onToggleAnomalies,
  onToggleBenchmark,
  onToggleReplay,
  onRefresh,
}: TopHeaderProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<TickerSearchResult[]>([])
  const [highlightIndex, setHighlightIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Programmatic focus when user clicks error-state hint button
  useEffect(() => {
    if (focusSearchNonce > 0) {
      setOpen(true)
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [focusSearchNonce])

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Live debounced (450ms) universal search — only calls /api/search when query.trim().length >= 2
  useEffect(() => {
    if (!open) return
    const trimmed = query.trim()

    if (trimmed.length < 2) {
      const qLower = trimmed.toLowerCase()
      const filtered = qLower
        ? LOCAL_PRESET_RESULTS.filter(
            (item) =>
              item.symbol.toLowerCase().includes(qLower) ||
              item.name.toLowerCase().includes(qLower),
          )
        : LOCAL_PRESET_RESULTS
      setResults(filtered)
      setHighlightIndex(0)
      setSearching(false)
      return
    }

    const controller = new AbortController()
    setSearching(true)
    const timer = window.setTimeout(() => {
      searchTickers(trimmed, controller.signal)
        .then((items) => {
          setResults(items)
          setHighlightIndex(0)
          setSearching(false)
        })
        .catch(() => {
          setSearching(false)
        })
    }, 450)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, open])

  const commitSymbol = (nextSym: string, item?: TickerSearchResult) => {
    const cleaned = nextSym.trim()
    if (!cleaned) return
    const normalized = cleaned.toUpperCase().startsWith('DEX:')
      ? cleaned
      : cleaned.toUpperCase()
    const readable = item
      ? item.assetType === 'DEX'
        ? `${item.displaySymbol || item.symbol}${item.network ? ` • ${item.network}` : ''}`
        : item.displaySymbol || item.symbol
      : undefined
    onSelectSymbol(normalized, readable)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
  }

  const isIndian =
    series?.assetType === 'IN' ||
    symbol.toUpperCase().endsWith('.NS') ||
    symbol.toUpperCase().endsWith('.BO')

  const displayedPrice = replayEdgeBar ? replayEdgeBar.close : (series?.latestPrice ?? 0)
  const displayedChangePct = replayEdgeBar
    ? replayEdgeBar.pctChange
    : chartMode === 'line'
      ? (series?.rangeChangePct ?? series?.changePct ?? 0)
      : (series?.changePct ?? 0)
  const isPositive = displayedChangePct >= 0
  const activeDisplaySymbol = series?.displaySymbol ?? displayLabel

  const benchmarkShortLabel = (() => {
    const assetType = series?.assetType
    const upper = symbol.toUpperCase()
    if (assetType === 'IN' || upper.endsWith('.NS') || upper.endsWith('.BO')) {
      return 'Nifty 50'
    }
    if (
      assetType === 'CRYPTO' ||
      assetType === 'DEX' ||
      upper.startsWith('DEX:') ||
      upper.endsWith('USDT') ||
      upper.endsWith('-USD')
    ) {
      return 'BTC'
    }
    return 'S&P 500'
  })()

  return (
    <header className="surface-panel border-x-0 border-t-0 rounded-none sticky top-0 z-30">
      {/* Row 1: Brand + Universal Search Combobox + Live Quote + Disclaimer Pill */}
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Brand Logo */}
          <div className="flex items-center gap-2.5 pr-3 border-r border-blue-400/20">
            <div className="surface-inset w-8 h-8 rounded-xl flex items-center justify-center">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <line x1="7" y1="3" x2="7" y2="21" stroke="#F43F5E" strokeWidth="1.8" strokeLinecap="round" />
                <rect x="4.5" y="6.5" width="5" height="9" rx="1" fill="#F43F5E" />
                <line x1="17" y1="4" x2="17" y2="20" stroke="#10B981" strokeWidth="1.8" strokeLinecap="round" />
                <rect x="14.5" y="8" width="5" height="8" rx="1" fill="#10B981" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-semibold tracking-tight text-[#E6EEF9]">
                  WhyTheDip
                </span>
                <span className="surface-inset text-[10px] font-num uppercase tracking-wider px-1.5 py-0.5 rounded-md text-sky-300">
                  v3.0
                </span>
              </div>
              <p className="text-[10px] text-[#8DA2C0] leading-none mt-0.5">
                Zero-Money Candle &amp; Catalyst Lab
              </p>
            </div>
          </div>

          {/* Universal Live Search Combobox */}
          <div ref={containerRef} className="relative w-72 sm:w-80">
            <div className="surface-inset flex items-center focus-within:border-sky-400/60 focus-within:ring-1 focus-within:ring-sky-400/25 rounded-xl px-3 h-9 transition-all duration-150">
              {searching && open ? (
                <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0 mr-2" />
              ) : (
                <Search className="w-3.5 h-3.5 text-[#8DA2C0] shrink-0 mr-2" />
              )}
              <input
                ref={inputRef}
                type="text"
                value={query}
                onFocus={() => setOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setOpen(true)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setHighlightIndex((prev) =>
                      results.length ? (prev + 1) % results.length : 0,
                    )
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setHighlightIndex((prev) =>
                      results.length ? (prev - 1 + results.length) % results.length : 0,
                    )
                  } else if (e.key === 'Enter') {
                    e.preventDefault()
                    if (results[highlightIndex]) {
                      commitSymbol(results[highlightIndex].symbol, results[highlightIndex])
                    } else if (query.trim()) {
                      commitSymbol(query)
                    }
                  } else if (e.key === 'Escape') {
                    setOpen(false)
                    inputRef.current?.blur()
                  }
                }}
                placeholder={`Search stocks, crypto, DEX (${activeDisplaySymbol})…`}
                aria-label="Search stocks, Indian equities, crypto, or DEX pools"
                className="bg-transparent text-xs text-[#E6EEF9] placeholder:text-[#6F86AA] focus:outline-none w-full font-num"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-[10px] text-[#8DA2C0] hover:text-[#E6EEF9] px-1"
                >
                  ESC
                </button>
              )}
            </div>

            {open && (
              <div className="surface-panel absolute left-0 right-0 mt-1.5 rounded-xl overflow-hidden z-50 max-h-96 overflow-y-auto">
                <div className="px-3 py-1.5 border-b border-blue-400/15 flex items-center justify-between text-[10px] uppercase tracking-wider text-[#8DA2C0] bg-[#091122]/90">
                  <span>US · IN (30D Lag) · Crypto · On-Chain DEX</span>
                  <span>{searching ? 'Searching…' : 'Enter ↵'}</span>
                </div>

                {results.length === 0 && !searching ? (
                  <div className="px-3 py-4 text-center text-xs text-[#8DA2C0]">
                    Type any company name, ticker, or DEX token (e.g. &ldquo;SkyAI&rdquo;, &ldquo;Tata&rdquo;, &ldquo;SOL&rdquo;)
                  </div>
                ) : (
                  results.map((item, idx) => (
                    <button
                      key={`${item.symbol}-${idx}`}
                      type="button"
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        commitSymbol(item.symbol, item)
                      }}
                      className={`w-full px-3 py-2 flex items-center justify-between text-left transition-colors border-b border-blue-400/10 last:border-b-0 ${
                        idx === highlightIndex ? 'bg-[#172A4D]/80' : 'hover:bg-[#13223D]/60'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-num text-xs font-semibold text-[#E6EEF9] truncate">
                            {item.displaySymbol || item.symbol}
                          </span>
                          {item.isCustom === 'true' && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Custom
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#8DA2C0] truncate">{item.name}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-num text-[11px] text-[#8DA2C0]">
                          {item.currency}
                        </span>
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${assetBadgeStyle(
                            item.assetType,
                          )}`}
                        >
                          {assetBadgeLabel(item.assetType)}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Live Quote Header — strictly cleared when loading a new ticker or on error */}
          <div className="flex items-center gap-2.5 pl-1">
            {series ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="font-num text-sm font-semibold text-[#E6EEF9]">
                    {series.displaySymbol || series.symbol}
                  </span>
                  <span className="text-xs text-[#8DA2C0] hidden xl:inline max-w-48 truncate">
                    {series.displayName}
                  </span>
                  <span className="font-num text-base font-bold text-[#F0F6FF]">
                    {formatPrice(displayedPrice, series.currency)}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-num font-semibold border ${
                    isPositive
                      ? 'bg-emerald-500/12 text-[#10B981] border-emerald-400/30 shadow-[0_0_16px_-6px_rgba(16,185,129,0.55)]'
                      : 'bg-rose-500/12 text-[#F43F5E] border-rose-400/30 shadow-[0_0_16px_-6px_rgba(244,63,94,0.55)]'
                  }`}
                >
                  {isPositive ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                  {formatPct(displayedChangePct)}
                  {!replayEdgeBar && chartMode === 'line' && (
                    <span className="text-[10px] opacity-80 font-normal ml-0.5">
                      ({series.range ?? selectedRange})
                    </span>
                  )}
                </span>
                {replayEdgeBar && (
                  <span className="text-[10px] font-num font-semibold px-1.5 py-0.5 rounded-md border bg-amber-500/15 text-amber-300 border-amber-400/40">
                    REPLAY EDGE
                  </span>
                )}
                <span
                  className={`hidden md:inline-flex text-[10px] font-medium px-1.5 py-0.5 rounded-md border ${assetBadgeStyle(
                    series.assetType,
                  )}`}
                >
                  {assetBadgeLabel(series.assetType)}
                </span>
              </>
            ) : error ? (
              <div className="flex items-center gap-2 text-xs text-rose-300 font-num">
                <span>No quote loaded ({activeDisplaySymbol})</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-[#8DA2C0]">
                <Activity className="w-3.5 h-3.5 animate-pulse text-sky-400" />
                <span className="font-num">Loading {activeDisplaySymbol}…</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Practice Disclaimer Pill + Refresh */}
        <div className="flex items-center gap-2">
          <div className="surface-inset px-2.5 py-1 rounded-full text-[10px] font-num tracking-wider text-[#8DA2C0] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <span>PRACTICE &amp; ANALYSIS ONLY — NOT FINANCIAL ADVICE</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Reload chart data"
            className="surface-inset interactive-lift h-7 w-7 rounded-lg hover:border-sky-400/40 text-[#8DA2C0] hover:text-[#E6EEF9] flex items-center justify-center disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Row 2: Quick-Pick Chips + Mode Switcher + Timeframe Bar + Benchmark + Replay + Anomaly */}
      <div className="px-4 py-2 border-t border-blue-400/15 bg-[#091224]/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] uppercase tracking-wider text-[#6F86AA] mr-1">
            Quick:
          </span>
          {QUICK_PICKS.map((ticker) => {
            const active = symbol.toUpperCase() === ticker
            return (
              <button
                key={ticker}
                type="button"
                onClick={() => onSelectSymbol(ticker)}
                className={`interactive-lift px-2.5 py-0.5 rounded-lg text-[11px] font-num font-medium ${
                  active
                    ? 'surface-pill-active'
                    : 'surface-inset text-[#8DA2C0] hover:text-[#E6EEF9] hover:border-sky-400/35'
                }`}
              >
                {ticker}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Segmented Chart Mode Switcher: Line vs Candles inside recessed track */}
          <div
            className="surface-inset inline-flex items-center rounded-xl p-0.5"
            role="group"
            aria-label="Chart display mode"
          >
            <button
              type="button"
              onClick={() => onChangeChartMode('line')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all duration-150 ${
                chartMode === 'line'
                  ? 'surface-pill-active'
                  : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Line</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeChartMode('candles')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all duration-150 ${
                chartMode === 'candles'
                  ? 'surface-pill-active'
                  : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
              }`}
            >
              <CandlestickChart className="w-3.5 h-3.5" />
              <span>Candles</span>
            </button>
          </div>

          {/* Dynamic Timeframe / Range Pill Bar inside recessed track */}
          {chartMode === 'line' ? (
            <div
              className="surface-inset inline-flex items-center rounded-xl p-0.5"
              role="group"
              aria-label="Line chart time range"
            >
              {LINE_RANGES.map((rk) => {
                const active = selectedRange === rk
                const isLaggedIntraday = isIndian && (rk === '1H' || rk === '4H' || rk === '1D')
                return (
                  <button
                    key={rk}
                    type="button"
                    onClick={() => onSelectRange(rk)}
                    title={
                      isLaggedIntraday
                        ? 'Uses 1h bars inside India 30-day SEBI educational lag window'
                        : `View ${rk} performance`
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-num font-medium transition-all duration-150 ${
                      active
                        ? 'surface-pill-active'
                        : isLaggedIntraday
                          ? 'text-[#607699] hover:text-[#8DA2C0] border border-transparent'
                          : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
                    }`}
                  >
                    {rk}
                  </button>
                )
              })}
            </div>
          ) : (
            <div
              className="surface-inset inline-flex items-center rounded-xl p-0.5"
              role="group"
              aria-label="Candlestick interval"
            >
              {TIMEFRAMES.map((tf) => {
                const active = (series?.interval ?? interval) === tf.key
                return (
                  <button
                    key={tf.key}
                    type="button"
                    onClick={() => onSelectInterval(tf.key)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-num font-medium transition-all duration-150 ${
                      active
                        ? 'surface-pill-active'
                        : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
                    }`}
                  >
                    {tf.label}
                  </button>
                )
              })}
            </div>
          )}

          <button
            type="button"
            onClick={onToggleBenchmark}
            disabled={!series || loading}
            className={`interactive-lift inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium disabled:opacity-45 disabled:cursor-not-allowed ${
              showBenchmark
                ? 'surface-pill-active text-sky-200'
                : 'surface-inset text-[#8DA2C0] hover:text-[#E6EEF9] hover:border-sky-400/35'
            }`}
          >
            {benchmarkLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300" />
            ) : (
              <GitCompareArrows className="w-3.5 h-3.5" />
            )}
            <span>Compare vs {benchmarkShortLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleReplay}
            disabled={!canStartReplay && !isReplayOpen}
            title={
              !canStartReplay && !isReplayOpen
                ? 'Needs at least 40 loaded candles to start Blind Bar Replay'
                : 'Practice trading blind without seeing future candles'
            }
            className={`interactive-lift inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium disabled:opacity-45 disabled:cursor-not-allowed ${
              isReplayOpen
                ? 'surface-glow-amber text-amber-200'
                : 'surface-inset text-[#8DA2C0] hover:text-[#E6EEF9] hover:border-amber-400/40'
            }`}
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Bar Replay</span>
          </button>

          <button
            type="button"
            onClick={onToggleAnomalies}
            className={`interactive-lift inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium ${
              showAnomalies
                ? 'surface-glow-amber text-amber-200'
                : 'surface-inset text-[#8DA2C0] hover:text-[#E6EEF9] hover:border-sky-400/35'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Anomaly Pins</span>
            {series && (
              <span
                className={`font-num text-[10px] px-1.5 py-0.2 rounded-full ${
                  showAnomalies
                    ? 'bg-amber-500/25 text-amber-100'
                    : 'bg-[#132340] text-[#8DA2C0]'
                }`}
              >
                {series.anomalyCount}
              </span>
            )}
          </button>

          {series && (
            <span
              title={`Source: ${series.source} (${series.cached ? 'SQLite TTL cache hit' : 'Fresh fetch'})`}
              className="hidden xl:inline-flex items-center gap-1 text-[10px] font-num text-[#6F86AA]"
            >
              <Database className="w-3 h-3" />
              {series.cached ? 'Cached' : 'Live'} · {series.source}
            </span>
          )}
        </div>
      </div>
    </header>
  )
}
