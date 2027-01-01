import { memo, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Loader2,
  RefreshCw,
  Search,
  User,
  X,
} from 'lucide-react'
import { searchTickers } from '../api/client'
import {
  CURRENCY_LIST,
  formatValueInCurrency,
  getCurrencyMeta,
  useCurrency,
} from '../context/CurrencyContext'
import { useProfile } from '../context/ProfileContext'
import type { AssetType, TickerSearchResult, ViewMode } from '../types'

const LOCAL_PRESET_RESULTS: TickerSearchResult[] = [
  { symbol: 'NVDA', displaySymbol: 'NVDA', name: 'NVIDIA Corp.', currency: '$', assetType: 'US' },
  { symbol: 'AAPL', displaySymbol: 'AAPL', name: 'Apple Inc.', currency: '$', assetType: 'US' },
  { symbol: 'TSLA', displaySymbol: 'TSLA', name: 'Tesla Inc.', currency: '$', assetType: 'US' },
  { symbol: 'MSFT', displaySymbol: 'MSFT', name: 'Microsoft Corp.', currency: '$', assetType: 'US' },
  { symbol: 'RELIANCE.NS', displaySymbol: 'RELIANCE.NS', name: 'Reliance Industries', currency: '₹', assetType: 'IN' },
  { symbol: 'TCS.NS', displaySymbol: 'TCS.NS', name: 'Tata Consultancy Services', currency: '₹', assetType: 'IN' },
  { symbol: 'INFY.NS', displaySymbol: 'INFY.NS', name: 'Infosys Ltd.', currency: '₹', assetType: 'IN' },
  { symbol: 'BTCUSDT', displaySymbol: 'BTC/USDT', name: 'Bitcoin (24/7)', currency: '$', assetType: 'CRYPTO' },
  { symbol: 'ETHUSDT', displaySymbol: 'ETH/USDT', name: 'Ethereum (24/7)', currency: '$', assetType: 'CRYPTO' },
  { symbol: 'SOLUSDT', displaySymbol: 'SOL/USDT', name: 'Solana (24/7)', currency: '$', assetType: 'CRYPTO' },
]

interface TopHeaderProps {
  viewMode: ViewMode
  activeDisplaySymbol: string
  loading: boolean
  focusSearchNonce: number
  onGoHome: () => void
  onOpenLearn: () => void
  onOpenWallet?: () => void
  onSelectSymbol: (symbol: string, readableLabel?: string) => void
  onRefresh: () => void
}

function assetBadgeLabel(assetType: AssetType | string): string {
  if (assetType === 'IN') return 'India · 30d'
  if (assetType === 'CRYPTO') return 'Crypto'
  if (assetType === 'DEX') return 'Trending'
  return 'US Stock'
}

function assetTagTone(assetType: AssetType | string): string {
  if (assetType === 'IN') return 'text-amber-300 bg-amber-500/10 border-amber-400/20'
  if (assetType === 'CRYPTO') return 'text-sky-300 bg-sky-500/10 border-sky-400/20'
  if (assetType === 'DEX') return 'text-violet-300 bg-violet-500/10 border-violet-400/20'
  return 'text-[#94A3B8] bg-white/[0.04] border-white/[0.08]'
}

function BrandMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <line x1="7" y1="3" x2="7" y2="21" stroke="#FB7185" strokeWidth="2" strokeLinecap="round" />
      <rect x="4.5" y="6.5" width="5" height="9" rx="1.5" fill="#FB7185" />
      <line x1="17" y1="4" x2="17" y2="20" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
      <rect x="14.5" y="8" width="5" height="8" rx="1.5" fill="#34D399" />
    </svg>
  )
}

function CurrencySelector() {
  const { mode, setMode, rates, fxUpdatedAt, fxIsFallback } = useCurrency()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  const activeMeta = mode === 'AUTO' ? null : getCurrencyMeta(mode)
  const previewCode = mode === 'AUTO' || mode === 'USD' ? 'INR' : mode
  const previewRate = rates[previewCode]

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Display Currency (instant conversion)"
        className={`h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-all tabular-nums ${
          open || mode !== 'AUTO'
            ? 'bg-white/[0.10] border-white/[0.20] text-white'
            : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08] hover:border-white/[0.16] text-[#CBD5E1] hover:text-white'
        }`}
      >
        <span>{activeMeta ? `${activeMeta.code} ${activeMeta.symbol}` : 'AUTO'}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#94A3B8] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select display currency"
          className="absolute right-0 mt-2 w-64 rounded-[20px] bg-[#0D1322]/95 backdrop-blur-xl border border-white/[0.12] shadow-2xl z-50 overflow-hidden p-2 space-y-1.5"
        >
          <button
            type="button"
            role="option"
            aria-selected={mode === 'AUTO'}
            onClick={() => {
              setMode('AUTO')
              setOpen(false)
            }}
            className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition-colors ${
              mode === 'AUTO'
                ? 'bg-white text-[#070B14] font-semibold'
                : 'text-[#CBD5E1] hover:bg-white/[0.06]'
            }`}
          >
            <span className="text-xs">Auto (Native)</span>
            <span className="text-[11px] opacity-70">$ / ₹</span>
          </button>

          <div className="grid grid-cols-2 gap-1">
            {CURRENCY_LIST.map((cur) => {
              const selected = mode === cur.code
              return (
                <button
                  key={cur.code}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setMode(cur.code)
                    setOpen(false)
                  }}
                  className={`px-3 py-1.5 rounded-xl flex items-center justify-between text-left transition-colors tabular-nums ${
                    selected
                      ? 'bg-white text-[#070B14] font-semibold'
                      : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="text-xs">{cur.code}</span>
                  <span className="text-[11px] opacity-70">{cur.symbol}</span>
                </button>
              )
            })}
          </div>

          <div className="px-2 pt-1.5 border-t border-white/[0.08] flex items-center justify-between text-[10px] text-[#64748B] tabular-nums">
            <span>
              1 USD ={' '}
              {previewRate ? formatValueInCurrency(previewRate, previewCode) : '—'}
            </span>
            <span>{fxIsFallback ? 'Ref' : fxUpdatedAt ?? 'Daily ref'}</span>
          </div>
        </div>
      )}
    </div>
  )
}

export const TopHeader = memo(function TopHeader({
  viewMode,
  activeDisplaySymbol,
  loading,
  focusSearchNonce,
  onGoHome,
  onOpenLearn,
  onOpenWallet,
  onSelectSymbol,
  onRefresh,
}: TopHeaderProps) {
  const { user, syncStatus, openModal } = useProfile()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<TickerSearchResult[]>([])
  const [highlightIndex, setHighlightIndex] = useState(0)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Global "/" and Ctrl+K / Cmd+K keyboard shortcuts to focus search
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const isCmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'
      const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey
      if (!isCmdK && !isSlash) return

      const target = e.target as HTMLElement | null
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if (isSlash && inEditable) return

      e.preventDefault()
      setOpen(true)
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    window.addEventListener('keydown', handleGlobalKey)
    return () => window.removeEventListener('keydown', handleGlobalKey)
  }, [])

  useEffect(() => {
    if (focusSearchNonce > 0) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      window.setTimeout(() => {
        setOpen(true)
        inputRef.current?.focus()
        inputRef.current?.select()
      }, 140)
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

  // Debounced (450ms) universal search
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
        ? `${item.displaySymbol || item.symbol}${item.network ? ` · ${item.network}` : ''}`
        : item.displaySymbol || item.symbol
      : undefined
    onSelectSymbol(normalized, readable)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
  }

  return (
    <header className="sticky top-0 z-50 bg-[#070B14]/85 backdrop-blur-xl border-b border-white/[0.07]">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 h-[52px] py-1.5 flex items-center justify-between gap-3">
        {/* Left: Back Arrow (Chart/Learn) + Brand + Search Pill */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {viewMode !== 'home' && (
            <button
              type="button"
              onClick={onGoHome}
              title="Back to Home"
              aria-label="Back to Home"
              className="w-8 h-8 rounded-full bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.09] hover:border-white/[0.16] text-[#CBD5E1] hover:text-white flex items-center justify-center transition-all shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onGoHome()
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            title="WhyTheDip Home"
            className="flex items-center gap-2 pr-1 shrink-0 group"
          >
            <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.09] group-hover:border-white/[0.18] flex items-center justify-center transition-colors">
              <BrandMark size={15} />
            </div>
            <span className="font-display text-[16px] font-bold tracking-[-0.03em] text-white">
              WhyTheDip
            </span>
          </button>

          {/* Rounded Search Pill */}
          <div ref={containerRef} className="relative flex-1 max-w-[300px] min-w-[140px]">
            <div className="flex items-center bg-black/30 border border-white/[0.08] focus-within:border-white/[0.22] focus-within:bg-white/[0.05] rounded-full px-3 h-8 transition-all">
              {searching && open ? (
                <Loader2
                  className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0 mr-2"
                  strokeWidth={1.75}
                />
              ) : (
                <Search
                  className="w-3.5 h-3.5 text-[#64748B] shrink-0 mr-2"
                  strokeWidth={1.75}
                />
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
                    e.preventDefault()
                    setQuery('')
                    setOpen(false)
                    inputRef.current?.blur()
                  }
                }}
                placeholder={
                  viewMode === 'terminal'
                    ? `Search (${activeDisplaySymbol})…`
                    : 'Search stocks, crypto, India…'
                }
                aria-label="Search stocks, Indian equities, crypto, or trending tokens"
                className="bg-transparent text-xs text-white placeholder:text-[#64748B] focus:outline-none w-full"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="text-[#64748B] hover:text-white pl-1.5"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              ) : (
                <kbd className="hidden sm:inline-block text-[10px] text-[#64748B] border border-white/[0.08] rounded-md px-1.5 py-0.5 leading-none">
                  /
                </kbd>
              )}
            </div>

            {open && (
              <div className="absolute left-0 w-72 sm:w-88 mt-2 rounded-[20px] bg-[#0D1322]/95 backdrop-blur-xl border border-white/[0.12] shadow-2xl overflow-hidden z-50 max-h-96 overflow-y-auto">
                <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>US · India (30d) · Crypto · Trending</span>
                  <span>{searching ? 'Searching…' : 'Enter ↵'}</span>
                </div>

                {results.length === 0 && !searching ? (
                  <div className="px-4 py-5 text-center text-xs text-[#94A3B8]">
                    Type any stock name, Indian ticker, or crypto pair.
                  </div>
                ) : (
                  <div className="p-1.5 space-y-0.5">
                    {results.map((item, idx) => (
                      <button
                        key={`${item.symbol}-${idx}`}
                        type="button"
                        onMouseEnter={() => setHighlightIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault()
                          commitSymbol(item.symbol, item)
                        }}
                        className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition-colors ${
                          idx === highlightIndex
                            ? 'bg-white/[0.08]'
                            : 'hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-white truncate">
                              {item.displaySymbol || item.symbol}
                            </span>
                            {item.isCustom === 'true' && (
                              <span className="text-[10px] font-medium text-amber-300">
                                Custom
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#94A3B8] truncate">{item.name}</p>
                        </div>
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full border shrink-0 ${assetTagTone(item.assetType)}`}
                        >
                          {assetBadgeLabel(item.assetType)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Learn Pill + Currency Pill + Play Money Pill + Refresh */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenLearn}
            title="Learn how candles, patterns & markets work"
            className={`h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border transition-all ${
              viewMode === 'learn'
                ? 'bg-white text-[#070B14] border-white font-semibold'
                : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:text-white hover:bg-white/[0.08] hover:border-white/[0.16]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Learn</span>
          </button>

          <CurrencySelector />

          <button
            type="button"
            onClick={onOpenWallet}
            title="100% virtual Play Money sandbox — zero real money, not financial advice."
            className="hidden lg:inline-flex items-center gap-1.5 px-3 h-8 rounded-full bg-emerald-500/[0.08] hover:bg-emerald-500/[0.14] border border-emerald-400/20 text-xs font-medium text-emerald-300 transition-colors"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>Play Money</span>
          </button>

          {/* Optional Profile Pill (Subtle Login in Guest Mode / Glowing @username when logged in) */}
          {user ? (
            <button
              type="button"
              onClick={openModal}
              title={`Logged in as @${user.username} (${syncStatus === 'offline' ? 'Offline · saved locally' : 'Auto-synced'})`}
              className="h-8 pl-1.5 pr-3 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-sky-400/30 text-xs font-medium text-white inline-flex items-center gap-2 transition-all shrink-0"
            >
              <span className="w-5 h-5 rounded-full bg-gradient-to-br from-sky-400 to-emerald-400 text-[#070B14] font-display font-bold text-[11px] flex items-center justify-center shrink-0">
                {user.username.slice(0, 1).toUpperCase()}
              </span>
              <span className="max-w-[96px] truncate">@{user.username}</span>
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  syncStatus === 'offline'
                    ? 'bg-amber-400'
                    : syncStatus === 'syncing'
                      ? 'bg-sky-400 animate-pulse'
                      : 'bg-emerald-400'
                }`}
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={openModal}
              title="Optional profile — save Favorites, Play Money & Quiz scores"
              className="h-8 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] hover:border-white/[0.18] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 transition-all shrink-0"
            >
              <User className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Login</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh market data"
            aria-label="Refresh market data"
            className="w-8 h-8 rounded-full bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.09] hover:border-white/[0.16] text-[#CBD5E1] hover:text-white flex items-center justify-center disabled:opacity-40 transition-all shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
          </button>
        </div>
      </div>
    </header>
  )
})
