import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Calculator,
  CandlestickChart,
  Clock,
  EyeOff,
  GitCompareArrows,
  Info,
  Loader2,
  PlayCircle,
  RefreshCw,
  Ruler,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from 'lucide-react'
import {
  API_BASE,
  fetchBenchmark,
  fetchCandles,
  fetchDossier,
  fetchHomeFeed,
  fetchQuotes,
  isNetworkApiError,
  pingHealth,
} from './api/client'
import { useCurrency } from './context/CurrencyContext'
import { useProfile } from './context/ProfileContext'
import { useBinanceLiveStream } from './hooks/useBinanceLiveStream'
import type { ReplaySpeed } from './components/BarReplayControls'
import { ErrorBoundary, LazyPanelSkeleton } from './components/ErrorBoundary'
import { Footer } from './components/Footer'
import { HomeScreen } from './components/HomeScreen'
import { LivePriceReadout } from './components/LivePriceReadout'
import { StatusBanner } from './components/StatusBanner'
import { useToast } from './components/Toast'

const BarReplayControls = lazy(() =>
  import('./components/BarReplayControls').then((m) => ({ default: m.BarReplayControls })),
)
const CandleChart = lazy(() =>
  import('./components/CandleChart').then((m) => ({ default: m.CandleChart })),
)
const CandleXRay = lazy(() =>
  import('./components/CandleXRay').then((m) => ({ default: m.CandleXRay })),
)
const CompanyDossier = lazy(() =>
  import('./components/CompanyDossier').then((m) => ({ default: m.CompanyDossier })),
)
const LearnersGuide = lazy(() =>
  import('./components/LearnersGuide').then((m) => ({ default: m.LearnersGuide })),
)
const PracticeWallet = lazy(() =>
  import('./components/PracticeWallet').then((m) => ({ default: m.PracticeWallet })),
)
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal })),
)
const WhatIfSimulator = lazy(() =>
  import('./components/WhatIfSimulator').then((m) => ({ default: m.WhatIfSimulator })),
)
import { TopHeader } from './components/TopHeader'
import {
  canonicalHighlightSymbol,
  getHighlights,
  isHighlighted,
  toggleHighlight,
} from './storage/highlights'
import {
  closeVirtualPosition,
  createInitialWallet,
  evaluatePosition,
  formatIsoDateShort,
  getPositionMode,
  loadPracticeWallet,
  logCompletedReplayTrade,
  openVirtualPosition,
  savePracticeWallet,
} from './storage/practiceWallet'
import {
  formatShortDate as formatLagShortDate,
  formatUnixToIsoDate,
  INDIA_LAG_TOOLTIP,
  isIndiaDelayed,
} from './utils/dateLabels'
import type {
  AssetType,
  BenchmarkResponse,
  CandleData,
  CandlesResponse,
  ChartMode,
  ChartPriceLineOverlay,
  DossierResponse,
  HighlightItem,
  HomeFeedResponse,
  InspectorTab,
  IntervalKey,
  MarketCardItem,
  PracticePosition,
  PracticeWalletState,
  RangeKey,
  ReasonTag,
  ReplayClosedResult,
  ReplayOpenPosition,
  ViewMode,
} from './types'

function pickDefaultCandle(candles: CandleData[]): CandleData | null {
  if (candles.length === 0) return null
  for (let i = candles.length - 1; i >= 0; i--) {
    if (candles[i].isAnomaly) return candles[i]
  }
  return candles[candles.length - 1]
}

const SPEED_MS: Record<ReplaySpeed, number> = {
  1: 900,
  2: 450,
  4: 200,
}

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

const AVATAR_GRADIENTS = [
  'from-sky-500/30 to-indigo-500/20 text-sky-200 border-sky-400/25',
  'from-emerald-500/30 to-teal-500/20 text-emerald-200 border-emerald-400/25',
  'from-rose-500/30 to-orange-500/20 text-rose-200 border-rose-400/25',
  'from-violet-500/30 to-fuchsia-500/20 text-violet-200 border-violet-400/25',
  'from-amber-500/30 to-orange-500/20 text-amber-200 border-amber-400/25',
  'from-cyan-500/30 to-blue-500/20 text-cyan-200 border-cyan-400/25',
]

function avatarTone(sym: string): string {
  let hash = 0
  for (let i = 0; i < sym.length; i++) {
    hash = (hash * 31 + sym.charCodeAt(i)) | 0
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length]
}

function monogramText(displaySymbol: string): string {
  const clean = displaySymbol
    .replace(/\.NS$|\.BO$/i, '')
    .replace(/\/USDT$|-USD$|USDT$/i, '')
    .replace(/[^A-Za-z0-9]/g, '')
  return (clean.slice(0, 2) || 'WD').toUpperCase()
}

function categoryBadge(assetType: AssetType | string, isLagged?: boolean) {
  if (assetType === 'IN' || isLagged) {
    return {
      label: 'India · 30d lag',
      tone: 'bg-amber-500/12 text-amber-300 border-amber-400/25 cursor-help',
      title: INDIA_LAG_TOOLTIP,
    }
  }
  if (assetType === 'CRYPTO') {
    return {
      label: 'Crypto · 24/7',
      tone: 'bg-sky-500/12 text-sky-300 border-sky-400/25',
      title: 'Live 24/7 cryptocurrency market data',
    }
  }
  if (assetType === 'DEX') {
    return {
      label: 'Trending On-Chain',
      tone: 'bg-violet-500/12 text-violet-300 border-violet-400/25',
      title: 'On-chain decentralized exchange pool',
    }
  }
  return {
    label: 'US Stock',
    tone: 'bg-white/[0.06] text-[#CBD5E1] border-white/[0.10]',
    title: 'US equity market data',
  }
}

function readInitialRoute(): { viewMode: ViewMode; symbol: string } {
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get('view') === 'learn') {
      return { viewMode: 'learn', symbol: 'NVDA' }
    }
    const raw = params.get('symbol')?.trim()
    if (raw) {
      const norm = raw.toUpperCase().startsWith('DEX:') ? raw : raw.toUpperCase()
      return { viewMode: 'terminal', symbol: norm }
    }
  } catch {
    // ignore URL parse error
  }
  return { viewMode: 'home', symbol: 'NVDA' }
}

function deriveFallbackLabel(sym: string): string {
  if (sym.toUpperCase().startsWith('DEX:')) {
    const parts = sym.split(':')
    const net = (parts[1] || 'DEX').toUpperCase()
    const addr = parts[2] || ''
    const shortAddr = addr.length > 10 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr
    return `DEX Pool (${shortAddr}) • ${net}`
  }
  return sym
}

export default function App() {
  const {
    formatMoney: formatDisplayMoney,
    getEffectiveCurrency,
  } = useCurrency()
  const { modalOpen: profileModalOpen } = useProfile()
  const { showToast } = useToast()
  const initialRoute = useMemo(() => readInitialRoute(), [])
  const [viewMode, setViewMode] = useState<ViewMode>(initialRoute.viewMode)
  const [symbol, setSymbol] = useState<string>(initialRoute.symbol)
  const [symbolLabel, setSymbolLabel] = useState<string>(() =>
    deriveFallbackLabel(initialRoute.symbol),
  )
  const [chartMode, setChartMode] = useState<ChartMode>('candles')
  const [interval, setInterval] = useState<IntervalKey>('1d')
  const [selectedRange, setSelectedRange] = useState<RangeKey>('1D')
  const [series, setSeries] = useState<CandlesResponse | null>(null)
  const [selectedCandle, setSelectedCandle] = useState<CandleData | null>(null)
  const [activeTab, setActiveTab] = useState<InspectorTab>('xray')
  const [showAnomalies, setShowAnomalies] = useState<boolean>(true)
  const [loading, setLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshNonce, setRefreshNonce] = useState<number>(0)
  const [focusSearchNonce, setFocusSearchNonce] = useState<number>(0)
  const [candlesSettledSymbol, setCandlesSettledSymbol] = useState<string | null>(null)
  const [backendReady, setBackendReady] = useState<boolean>(false)
  const [serverOffline, setServerOffline] = useState<boolean>(false)
  const [retryingServer, setRetryingServer] = useState<boolean>(false)
  const [isWakingBackend, setIsWakingBackend] = useState<boolean>(false)
  const [wakeError, setWakeError] = useState<string | null>(null)
  const [wakeNonce, setWakeNonce] = useState<number>(0)
  const [pendingReplayLaunch, setPendingReplayLaunch] = useState<boolean>(false)

  // Home Market Hub & Favorites state
  const [homeFeed, setHomeFeed] = useState<HomeFeedResponse | null>(null)
  const [homeLoading, setHomeLoading] = useState<boolean>(true)
  const [homeError, setHomeError] = useState<string | null>(null)
  const [homeRefreshNonce, setHomeRefreshNonce] = useState<number>(0)
  const [highlights, setHighlights] = useState<HighlightItem[]>(() => getHighlights())
  const [customQuotes, setCustomQuotes] = useState<Record<string, MarketCardItem>>({})

  // What-If shared state
  const [whatIfAmountInput, setWhatIfAmountInput] = useState<string>('100')
  const [showWhatIfLine, setShowWhatIfLine] = useState<boolean>(true)

  // Company Dossier state
  const [dossier, setDossier] = useState<DossierResponse | null>(null)
  const [dossierLoading, setDossierLoading] = useState<boolean>(true)
  const [dossierError, setDossierError] = useState<string | null>(null)

  // Benchmark Comparison Overlay, Dip Ruler & 20-Bar Trend Line state
  const [showBenchmark, setShowBenchmark] = useState<boolean>(false)
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null)
  const [benchmarkLoading, setBenchmarkLoading] = useState<boolean>(false)
  const [isMeasureActive, setIsMeasureActive] = useState<boolean>(false)
  const [showTrendLine, setShowTrendLine] = useState<boolean>(false)

  // Practice Replay state
  const [isReplayOpen, setIsReplayOpen] = useState<boolean>(false)
  const [replayIndex, setReplayIndex] = useState<number | null>(null)
  const [isPickingReplayCutoff, setIsPickingReplayCutoff] = useState<boolean>(false)
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false)
  const [replaySpeed, setReplaySpeed] = useState<ReplaySpeed>(1)
  const [replayOpenPos, setReplayOpenPos] = useState<ReplayOpenPosition | null>(null)
  const [replayClosedResult, setReplayClosedResult] = useState<ReplayClosedResult | null>(null)

  // Persistent Local Play Money Wallet & Habit Journal
  const [wallet, setWallet] = useState<PracticeWalletState>(() => loadPracticeWallet())

  // Live hydration when a signed-in profile loads Favorites & Play Money Wallet
  useEffect(() => {
    const onProfileHydrated = () => {
      setHighlights(getHighlights())
      setWallet(loadPracticeWallet())
    }
    window.addEventListener('whythedip:profile-hydrated', onProfileHydrated)
    return () => window.removeEventListener('whythedip:profile-hydrated', onProfileHydrated)
  }, [])

  const prevSymbolRef = useRef<string>(symbol)

  useEffect(() => {
    if (viewMode === 'learn') {
      document.title = 'Learn · WhyTheDip'
    } else if (viewMode === 'terminal') {
      const tag = series?.displaySymbol || symbolLabel || symbol
      if (series) {
        const px = formatDisplayMoney(series.latestPrice, series.currency)
        document.title = `${tag} ${px} · WhyTheDip`
      } else {
        document.title = `${tag} · WhyTheDip`
      }
    } else {
      document.title = 'WhyTheDip — Markets & Learning Lab'
    }
  }, [viewMode, series, symbolLabel, symbol, formatDisplayMoney])

  const exitReplay = useCallback(() => {
    setIsReplayOpen(false)
    setReplayIndex(null)
    setIsPickingReplayCutoff(false)
    setReplayPlaying(false)
    setReplayOpenPos(null)
    setReplayClosedResult(null)
  }, [])

  const navigateHome = useCallback(
    (pushHistory = true) => {
      exitReplay()
      setViewMode('home')
      if (pushHistory && window.location.search) {
        window.history.pushState({ viewMode: 'home' }, '', '/')
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [exitReplay],
  )

  const handleSelectSymbol = useCallback(
    (nextSymbol: string, readableLabel?: string, pushHistory = true) => {
      exitReplay()
      setSymbol(nextSymbol)
      setViewMode('terminal')
      if (pushHistory) {
        const nextUrl = `/?symbol=${encodeURIComponent(nextSymbol)}`
        const currentUrl = `${window.location.pathname}${window.location.search}`
        if (currentUrl !== nextUrl) {
          window.history.pushState(
            { viewMode: 'terminal', symbol: nextSymbol },
            '',
            nextUrl,
          )
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
      const isNextIndian =
        nextSymbol.toUpperCase().endsWith('.NS') ||
        nextSymbol.toUpperCase().endsWith('.BO')
      if (isNextIndian) {
        setSelectedRange((prev) =>
          prev === '1H' || prev === '4H' || prev === '1D' ? '1M' : prev,
        )
      }
      setSymbolLabel(readableLabel || deriveFallbackLabel(nextSymbol))
    },
    [exitReplay],
  )

  const navigateLearn = useCallback(
    (pushHistory = true) => {
      exitReplay()
      setViewMode('learn')
      if (pushHistory) {
        const nextUrl = '/?view=learn'
        const currentUrl = `${window.location.pathname}${window.location.search}`
        if (currentUrl !== nextUrl) {
          window.history.pushState({ viewMode: 'learn' }, '', nextUrl)
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [exitReplay],
  )

  // Browser Back / Forward support
  useEffect(() => {
    const handlePopState = () => {
      const route = readInitialRoute()
      exitReplay()
      if (route.viewMode === 'terminal') {
        setSymbol(route.symbol)
        setSymbolLabel(deriveFallbackLabel(route.symbol))
        setViewMode('terminal')
      } else if (route.viewMode === 'learn') {
        setViewMode('learn')
      } else {
        setViewMode('home')
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [exitReplay])

  const handleSelectInterval = useCallback(
    (nextInterval: IntervalKey) => {
      exitReplay()
      setInterval(nextInterval)
    },
    [exitReplay],
  )

  const handleSelectRange = useCallback(
    (nextRange: RangeKey) => {
      exitReplay()
      setSelectedRange(nextRange)
    },
    [exitReplay],
  )

  const handleChangeChartMode = useCallback(
    (nextMode: ChartMode) => {
      if (nextMode === chartMode) return
      exitReplay()
      if (
        nextMode === 'line' &&
        (symbol.toUpperCase().endsWith('.NS') || symbol.toUpperCase().endsWith('.BO')) &&
        (selectedRange === '1H' || selectedRange === '4H' || selectedRange === '1D')
      ) {
        setSelectedRange('1M')
      }
      setChartMode(nextMode)
    },
    [chartMode, exitReplay, symbol, selectedRange],
  )

  // Initial health ping (65s for remote cold starts, 12s for local dev server)
  useEffect(() => {
    const controller = new AbortController()
    setWakeError(null)
    setIsWakingBackend(false)

    const isRemote = Boolean(API_BASE)
    const wakeTimer = window.setTimeout(() => {
      if (isRemote) setIsWakingBackend(true)
    }, 4000)

    pingHealth(controller.signal, isRemote ? 65_000 : 12_000)
      .then(() => {
        window.clearTimeout(wakeTimer)
        setIsWakingBackend(false)
        setServerOffline(false)
        setBackendReady(true)
      })
      .catch((err: unknown) => {
        window.clearTimeout(wakeTimer)
        if (err instanceof DOMException && err.name === 'AbortError') return
        setIsWakingBackend(false)
        setHomeLoading(false)
        if (isNetworkApiError(err)) {
          setServerOffline(true)
        }
        setWakeError(
          err instanceof Error
            ? err.message
            : "Can't reach the local data server right now.",
        )
      })

    return () => {
      window.clearTimeout(wakeTimer)
      controller.abort()
    }
  }, [wakeNonce])

  const handleRetryServer = useCallback(async () => {
    setRetryingServer(true)
    try {
      await pingHealth(undefined, 12_000)
      setServerOffline(false)
      setWakeError(null)
      setBackendReady(true)
      setHomeRefreshNonce((n) => n + 1)
      setRefreshNonce((n) => n + 1)
    } catch {
      setServerOffline(true)
    } finally {
      setRetryingServer(false)
    }
  }, [])

  const activeRange: RangeKey | null = chartMode === 'line' ? selectedRange : null

  // Fetch Home Market Hub once backend is ready
  useEffect(() => {
    if (!backendReady) return
    const controller = new AbortController()
    setHomeLoading(true)
    setHomeError(null)

    fetchHomeFeed(controller.signal, API_BASE ? 65_000 : 18_000)
      .then((data) => {
        setHomeFeed(data)
        setServerOffline(false)
        setHomeLoading(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (isNetworkApiError(err)) {
          setServerOffline(true)
        }
        setHomeError(err instanceof Error ? err.message : 'Failed to load Market Hub.')
        setHomeLoading(false)
      })

    return () => controller.abort()
  }, [backendReady, homeRefreshNonce])

  const jumpToBoughtShares = useCallback(() => {
    const scrollToSection = () => {
      const el = document.getElementById('bought-shares-section')
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
    if (viewMode === 'home') {
      scrollToSection()
      return
    }
    exitReplay()
    setViewMode('home')
    if (window.location.search) {
      window.history.pushState({ viewMode: 'home' }, '', '/')
    }
    window.setTimeout(scrollToSection, 90)
  }, [viewMode, exitReplay])

  // Hydrate custom starred symbols & open Play Money holdings via POST /api/quotes
  useEffect(() => {
    if (!backendReady || viewMode !== 'home') return
    if (highlights.length === 0 && wallet.openPositions.length === 0) return

    const homeKeys = new Set<string>()
    if (homeFeed) {
      for (const group of [
        homeFeed.usStocks,
        homeFeed.indiaStocks,
        homeFeed.crypto,
        homeFeed.trendingDex,
      ]) {
        for (const item of group) {
          homeKeys.add(canonicalHighlightSymbol(item.symbol))
        }
      }
    }

    const neededByKey = new Map<string, string>()
    for (const h of highlights) {
      const key = canonicalHighlightSymbol(h.symbol)
      if (!homeKeys.has(key) && !neededByKey.has(key)) {
        neededByKey.set(key, h.symbol)
      }
    }
    for (const pos of wallet.openPositions) {
      const key = canonicalHighlightSymbol(pos.symbol)
      if (!homeKeys.has(key) && !neededByKey.has(key)) {
        neededByKey.set(key, pos.symbol)
      }
    }

    const missingSymbols = Array.from(neededByKey.values())
    if (missingSymbols.length === 0) return

    const controller = new AbortController()
    fetchQuotes(missingSymbols, controller.signal)
      .then((quotes) => {
        setCustomQuotes((prev) => {
          const next = { ...prev }
          for (const q of quotes) {
            next[canonicalHighlightSymbol(q.symbol)] = q
          }
          return next
        })
      })
      .catch(() => {
        // ignore aborted or transient quote errors
      })

    return () => controller.abort()
  }, [backendReady, viewMode, highlights, wallet.openPositions, homeFeed])

  // Fetch candles (Terminal mode only)
  useEffect(() => {
    if (!backendReady || viewMode !== 'terminal') return
    const controller = new AbortController()
    const isSymbolChange = prevSymbolRef.current !== symbol
    prevSymbolRef.current = symbol

    if (isSymbolChange) {
      setSeries(null)
      setSelectedCandle(null)
      setBenchmark(null)
      setShowWhatIfLine(true)
      setCandlesSettledSymbol(null)
      setIsMeasureActive(false)
    }
    setLoading(true)
    setError(null)

    fetchCandles(symbol, interval, controller.signal, API_BASE ? 65_000 : 18_000, activeRange)
      .then((data) => {
        setSeries(data)
        setServerOffline(false)
        setSelectedCandle(pickDefaultCandle(data.candles))
        if (data.displaySymbol) {
          setSymbolLabel(
            data.assetType === 'DEX'
              ? `${data.displaySymbol}${data.displayName.includes('•') ? ` • ${data.displayName.split('•')[1].trim()}` : ''}`
              : data.displaySymbol,
          )
        }
        if (isSymbolChange) {
          setWhatIfAmountInput(data.currency === '₹' ? '5000' : '100')
        }
        setLoading(false)
        setCandlesSettledSymbol(symbol)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (isNetworkApiError(err)) {
          setServerOffline(true)
        }
        setSeries(null)
        setSelectedCandle(null)
        setError(err instanceof Error ? err.message : 'Failed to load market data.')
        setLoading(false)
        setCandlesSettledSymbol(symbol)
      })

    return () => controller.abort()
  }, [backendReady, viewMode, symbol, interval, activeRange, refreshNonce])

  // Fetch Company / Asset Dossier (DEX waits for /api/candles first)
  useEffect(() => {
    if (!backendReady || viewMode !== 'terminal') return
    const isDex = symbol.toUpperCase().startsWith('DEX:')
    if (isDex && candlesSettledSymbol !== symbol) {
      setDossier(null)
      setDossierLoading(true)
      setDossierError(null)
      return
    }

    const controller = new AbortController()
    setDossier(null)
    setDossierLoading(true)
    setDossierError(null)

    fetchDossier(symbol, controller.signal)
      .then((data) => {
        setDossier(data)
        if (data.displaySymbol && isDex) {
          setSymbolLabel(data.displayName || data.displaySymbol)
        }
        setDossierLoading(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setDossier(null)
        setDossierError(err instanceof Error ? err.message : 'Failed to load company info.')
        setDossierLoading(false)
      })

    return () => controller.abort()
  }, [backendReady, viewMode, symbol, refreshNonce, candlesSettledSymbol])

  // Fetch Benchmark Overlay when toggled ON
  useEffect(() => {
    if (!backendReady || !showBenchmark || !series) {
      setBenchmarkLoading(false)
      return
    }

    const controller = new AbortController()
    setBenchmarkLoading(true)

    fetchBenchmark(series.symbol, series.interval, controller.signal)
      .then((data) => {
        setBenchmark(data)
        setBenchmarkLoading(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setBenchmark(null)
        setBenchmarkLoading(false)
      })

    return () => controller.abort()
  }, [backendReady, showBenchmark, series?.symbol, series?.interval])

  // Displayed candles (hides future bars during Practice Replay)
  const isBlindReplayActive = isReplayOpen && replayIndex !== null && series !== null
  const displayedCandles = useMemo(() => {
    if (!series) return []
    if (isReplayOpen && replayIndex !== null) {
      return series.candles.slice(0, replayIndex + 1)
    }
    return series.candles
  }, [series, isReplayOpen, replayIndex])

  const replayEdgeBar = useMemo(() => {
    if (!isBlindReplayActive || displayedCandles.length === 0) return null
    return displayedCandles[displayedCandles.length - 1]
  }, [isBlindReplayActive, displayedCandles])

  // Live 1-Second Binance WebSocket Stream (zero-re-render pub-sub; throttled 2.5s only for Play Money tab)
  const {
    streamStatus: binanceStreamStatus,
    subscribe: subscribeLiveTick,
    throttledTick: binanceThrottledTick,
  } = useBinanceLiveStream({
    symbol: series?.symbol ?? symbol,
    assetType: series?.assetType,
    interval: series?.interval ?? interval,
    enabled:
      viewMode === 'terminal' &&
      Boolean(series) &&
      !isBlindReplayActive &&
      !loading,
    emitThrottled: activeTab === 'wallet',
    throttleMs: 2500,
  })

  // Session-only per-symbol dismissal for the upfront DEX risk guardrail
  const [dismissedDexCaution, setDismissedDexCaution] = useState<Record<string, boolean>>({})

  const activeThrottledTick = useMemo(() => {
    if (!binanceThrottledTick || !series || isBlindReplayActive) return null
    if (
      binanceThrottledTick.symbol.toUpperCase() !== series.symbol.toUpperCase() ||
      binanceThrottledTick.interval !== series.interval
    ) {
      return null
    }
    return binanceThrottledTick
  }, [binanceThrottledTick, series, isBlindReplayActive])

  const executionBar = useMemo(() => {
    if (replayEdgeBar) return replayEdgeBar
    if (displayedCandles.length > 0) {
      const last = displayedCandles[displayedCandles.length - 1]
      if (activeThrottledTick && activeThrottledTick.time >= last.time) {
        return {
          ...last,
          time: activeThrottledTick.time,
          open: activeThrottledTick.open,
          high: activeThrottledTick.high,
          low: activeThrottledTick.low,
          close: activeThrottledTick.close,
          volume: activeThrottledTick.volume,
        }
      }
      return last
    }
    return null
  }, [replayEdgeBar, displayedCandles, activeThrottledTick])

  const stepReplayForward = useCallback(() => {
    if (!series || replayIndex === null) return
    const nextIdx = replayIndex + 1
    if (nextIdx >= series.candles.length) {
      setReplayPlaying(false)
      return
    }
    const nextBar = series.candles[nextIdx]
    setReplayIndex(nextIdx)

    setReplayOpenPos((prev) =>
      prev
        ? {
            ...prev,
            worstPriceSeen: Math.min(prev.worstPriceSeen, nextBar.low),
          }
        : null,
    )

    if (nextBar.isAnomaly) {
      setSelectedCandle(nextBar)
      setActiveTab('xray')
    }

    if (nextIdx >= series.candles.length - 1) {
      setReplayPlaying(false)
    }
  }, [series, replayIndex])

  const stepReplayBack = useCallback(() => {
    if (!series || replayIndex === null) return
    setReplayPlaying(false)
    const prevIdx = Math.max(15, replayIndex - 1)
    setReplayIndex(prevIdx)
    const prevBar = series.candles[prevIdx]
    if (selectedCandle && selectedCandle.time > prevBar.time) {
      setSelectedCandle(prevBar)
    }
    setReplayOpenPos((prev) => (prev && prevIdx < prev.entryIndex ? null : prev))
  }, [series, replayIndex, selectedCandle])

  useEffect(() => {
    if (!replayPlaying || !isBlindReplayActive) return
    const id = window.setInterval(() => {
      stepReplayForward()
    }, SPEED_MS[replaySpeed])
    return () => window.clearInterval(id)
  }, [replayPlaying, isBlindReplayActive, replaySpeed, stepReplayForward])

  const startRandomBlindDate = useCallback(() => {
    if (!series || series.candles.length < 40) return
    const total = series.candles.length
    const minIdx = Math.floor(total * 0.35)
    const maxIdx = Math.floor(total * 0.75)
    const randomIdx = minIdx + Math.floor(Math.random() * Math.max(1, maxIdx - minIdx + 1))
    setIsReplayOpen(true)
    setIsPickingReplayCutoff(false)
    setReplayPlaying(false)
    setReplayOpenPos(null)
    setReplayClosedResult(null)
    setReplayIndex(randomIdx)
    setSelectedCandle(series.candles[randomIdx])
  }, [series])

  useEffect(() => {
    if (
      pendingReplayLaunch &&
      viewMode === 'terminal' &&
      series &&
      series.candles.length >= 40 &&
      !loading
    ) {
      setPendingReplayLaunch(false)
      startRandomBlindDate()
    }
  }, [pendingReplayLaunch, viewMode, series, loading, startRandomBlindDate])

  const showActionToast = useCallback(
    (
      text: string,
      tone: 'amber' | 'emerald' | 'violet' | 'slate',
      icon: 'star' | 'wallet',
    ) => {
      showToast(text, { tone, icon })
    },
    [showToast],
  )

  const showPinFeedback = useCallback(
    (text: string, pinned: boolean) => {
      showToast(text, { tone: pinned ? 'amber' : 'slate', icon: 'star' })
    },
    [showToast],
  )

  const handleToggleHighlightItem = useCallback(
    (item: HighlightItem) => {
      const wasPinned = isHighlighted(item.symbol, highlights)
      setHighlights((prev) => toggleHighlight(item, prev))
      showPinFeedback(
        wasPinned
          ? `Removed ${item.displaySymbol} from Favorites`
          : `Pinned ${item.displaySymbol} to Favorites`,
        !wasPinned,
      )
    },
    [highlights, showPinFeedback],
  )

  const canonicalActiveSymbol = useMemo(
    () => canonicalHighlightSymbol(symbol || series?.symbol || ''),
    [symbol, series?.symbol],
  )

  const isCurrentHighlighted = useMemo(
    () => (canonicalActiveSymbol ? isHighlighted(canonicalActiveSymbol, highlights) : false),
    [canonicalActiveSymbol, highlights],
  )

  const handleToggleHighlightCurrent = useCallback(() => {
    if (!canonicalActiveSymbol) return
    const wasPinned = isHighlighted(canonicalActiveSymbol, highlights)
    const upper = canonicalActiveSymbol.toUpperCase()
    const inferredType: AssetType = upper.startsWith('DEX:')
      ? 'DEX'
      : upper.endsWith('.NS') || upper.endsWith('.BO')
        ? 'IN'
        : upper.endsWith('USDT') || upper.endsWith('-USD')
          ? 'CRYPTO'
          : 'US'
    const inferredCurrency = inferredType === 'IN' ? '₹' : '$'

    handleToggleHighlightItem({
      symbol: canonicalActiveSymbol,
      displaySymbol: series?.displaySymbol || symbolLabel || canonicalActiveSymbol,
      name: series?.displayName || symbolLabel || canonicalActiveSymbol,
      assetType: series?.assetType || inferredType,
      currency: series?.currency || inferredCurrency,
    })

    showPinFeedback(
      wasPinned ? 'Removed from Favorites' : 'Added to Your Favorites on Home',
      !wasPinned,
    )
  }, [
    canonicalActiveSymbol,
    highlights,
    series,
    symbolLabel,
    handleToggleHighlightItem,
    showPinFeedback,
  ])

  const handleToggleReplay = useCallback(() => {
    if (isReplayOpen) {
      exitReplay()
      return
    }
    if (!series || series.candles.length < 40) return
    setIsReplayOpen(true)
    setReplayIndex(null)
    setIsPickingReplayCutoff(true)
    setReplayPlaying(false)
    setReplayOpenPos(null)
    setReplayClosedResult(null)
  }, [isReplayOpen, exitReplay, series])

  const handleSelectCandle = useCallback(
    (candle: CandleData) => {
      if (isPickingReplayCutoff && series) {
        const idx = series.candles.findIndex((c) => c.time === candle.time)
        if (idx >= 10 && idx < series.candles.length - 1) {
          setReplayIndex(idx)
          setIsPickingReplayCutoff(false)
          setReplayPlaying(false)
          setReplayOpenPos(null)
          setReplayClosedResult(null)
          setSelectedCandle(candle)
          return
        }
      }
      setSelectedCandle(candle)
    },
    [isPickingReplayCutoff, series],
  )

  const handleReplaySimulateBuy = useCallback(
    (amount: number) => {
      if (!replayEdgeBar || replayIndex === null || amount <= 0) return
      setReplayClosedResult(null)
      setReplayOpenPos({
        entryIndex: replayIndex,
        entryTime: replayEdgeBar.time,
        entryPrice: replayEdgeBar.close,
        amount,
        shares: amount / replayEdgeBar.close,
        worstPriceSeen: replayEdgeBar.close,
      })
    },
    [replayEdgeBar, replayIndex],
  )

  const handleReplayClosePosition = useCallback(() => {
    if (!replayOpenPos || !replayEdgeBar) return
    setReplayPlaying(false)
    const exitPrice = replayEdgeBar.close
    const proceeds = replayOpenPos.shares * exitPrice
    const profitLoss = proceeds - replayOpenPos.amount
    const returnPct = (profitLoss / replayOpenPos.amount) * 100
    const worst = Math.min(replayOpenPos.worstPriceSeen, replayEdgeBar.low)
    const maxDrawdownPct =
      ((worst - replayOpenPos.entryPrice) / replayOpenPos.entryPrice) * 100

    setReplayClosedResult({
      entryTime: replayOpenPos.entryTime,
      exitTime: replayEdgeBar.time,
      entryPrice: replayOpenPos.entryPrice,
      exitPrice,
      amount: replayOpenPos.amount,
      shares: replayOpenPos.shares,
      proceeds,
      profitLoss,
      returnPct,
      maxDrawdownPct,
      loggedToWallet: false,
    })
    setReplayOpenPos(null)
  }, [replayOpenPos, replayEdgeBar])

  const handleLogReplayToWallet = useCallback(
    (reasonTag: ReasonTag, note: string) => {
      if (!replayClosedResult || !series) return
      const cur: '$' | '₹' = series.currency === '₹' ? '₹' : '$'
      setWallet((prev) =>
        logCompletedReplayTrade(prev, {
          symbol: series.symbol,
          displaySymbol: series.displaySymbol || series.symbol,
          currency: cur,
          assetType: series.assetType,
          amount: replayClosedResult.amount,
          entryPrice: replayClosedResult.entryPrice,
          exitPrice: replayClosedResult.exitPrice,
          shares: replayClosedResult.shares,
          proceeds: replayClosedResult.proceeds,
          profitLoss: replayClosedResult.profitLoss,
          returnPct: replayClosedResult.returnPct,
          maxDrawdownPct: replayClosedResult.maxDrawdownPct,
          entryTime: replayClosedResult.entryTime,
          exitTime: replayClosedResult.exitTime,
          reasonTag,
          note,
        }),
      )
      setReplayClosedResult((prev) => (prev ? { ...prev, loggedToWallet: true } : null))
    },
    [replayClosedResult, series],
  )

  // Play Money Wallet handlers
  const handleWalletOpenPosition = useCallback(
    (params: {
      amount: number
      entryPrice: number
      entryTime: number
      entryDate: string
      boughtFromPastDate: boolean
      reasonTag: ReasonTag
      note: string
    }): string | null => {
      if (!series) return 'No active chart loaded.'
      const cur: '$' | '₹' = series.currency === '₹' ? '₹' : '$'
      const label = series.displaySymbol || series.symbol
      const res = openVirtualPosition(wallet, {
        symbol: series.symbol,
        displaySymbol: label,
        name: series.displayName || label,
        currency: cur,
        assetType: series.assetType,
        amount: params.amount,
        entryPrice: params.entryPrice,
        entryTime: params.entryTime,
        entryDate: params.entryDate,
        boughtFromPastDate: params.boughtFromPastDate,
        mode: params.boughtFromPastDate ? 'time-machine' : 'live',
        reasonTag: params.reasonTag,
        note: params.note,
        source: isBlindReplayActive ? 'replay' : 'live',
      })
      if (res.error) return res.error
      setWallet(res.wallet)
      const amtText = formatDisplayMoney(params.amount, cur, { kind: 'amount' })
      showActionToast(
        params.boughtFromPastDate
          ? `Tracked ${amtText} Time-Machine pick on ${label} (${formatIsoDateShort(params.entryDate, false)})`
          : `Bought ${amtText} of ${label}`,
        params.boughtFromPastDate ? 'violet' : 'emerald',
        'wallet',
      )
      return null
    },
    [series, wallet, isBlindReplayActive, formatDisplayMoney, showActionToast],
  )

  const handleWalletClosePosition = useCallback(
    (positionId: string, exitPrice: number, exitTime: number) => {
      const target = wallet.openPositions.find((p) => p.id === positionId)
      setWallet((prev) => closeVirtualPosition(prev, positionId, exitPrice, exitTime))
      if (target) {
        const val = evaluatePosition(target, exitPrice)
        const isTM = getPositionMode(target) === 'time-machine'
        showActionToast(
          isTM
            ? `Closed Time-Machine pick ${target.displaySymbol} (${formatDisplayMoney(val.pnlAmount, target.currency, { signed: true, kind: 'amount' })} · Live cash unchanged)`
            : `Sold ${target.displaySymbol} for ${formatDisplayMoney(val.currentValue, target.currency, { kind: 'amount' })} (${formatDisplayMoney(val.pnlAmount, target.currency, { signed: true, kind: 'amount' })})`,
          isTM ? 'violet' : val.pnlAmount >= 0 ? 'emerald' : 'slate',
          'wallet',
        )
      }
    },
    [wallet.openPositions, formatDisplayMoney, showActionToast],
  )

  const handleSellFromHome = useCallback(
    (pos: PracticePosition, currentPrice: number, exitTime: number) => {
      setWallet((prev) => closeVirtualPosition(prev, pos.id, currentPrice, exitTime))
      const val = evaluatePosition(pos, currentPrice)
      const isTM = getPositionMode(pos) === 'time-machine'
      showActionToast(
        isTM
          ? `Closed Time-Machine pick ${pos.displaySymbol} (${formatDisplayMoney(val.pnlAmount, pos.currency, { signed: true, kind: 'amount' })} · Live cash unchanged)`
          : `Sold ${pos.displaySymbol} for ${formatDisplayMoney(val.currentValue, pos.currency, { kind: 'amount' })} (${formatDisplayMoney(val.pnlAmount, pos.currency, { signed: true, kind: 'amount' })})`,
        isTM ? 'violet' : val.pnlAmount >= 0 ? 'emerald' : 'slate',
        'wallet',
      )
    },
    [formatDisplayMoney, showActionToast],
  )

  const handleWalletReset = useCallback(() => {
    const fresh = createInitialWallet()
    savePracticeWallet(fresh)
    setWallet(fresh)
    showToast('Play Money wallet reset to starting cash', {
      tone: 'sky',
      icon: 'wallet',
    })
  }, [showToast])

  const anomalies = useMemo(
    () => displayedCandles.filter((c) => c.isAnomaly),
    [displayedCandles],
  )

  const latestDisplayedTime = useMemo(() => {
    if (displayedCandles.length === 0) return null
    return displayedCandles[displayedCandles.length - 1].time
  }, [displayedCandles])

  const numericWhatIfAmount = Number(whatIfAmountInput)
  const activePriceLines = useMemo<ChartPriceLineOverlay[]>(() => {
    if (!series) return []
    const lines: ChartPriceLineOverlay[] = []

    if (replayOpenPos) {
      lines.push({
        price: replayOpenPos.entryPrice,
        color: '#F59E0B',
        title: `Replay Entry: ${formatDisplayMoney(replayOpenPos.entryPrice, series.currency)} (${formatDisplayMoney(replayOpenPos.amount, series.currency, { kind: 'amount' })})`,
        dashed: true,
      })
    }

    if (
      !isBlindReplayActive &&
      activeTab === 'whatif' &&
      showWhatIfLine &&
      selectedCandle &&
      Number.isFinite(numericWhatIfAmount) &&
      numericWhatIfAmount > 0
    ) {
      const displayCode = getEffectiveCurrency(series.currency)
      lines.push({
        price: selectedCandle.close,
        color: '#F59E0B',
        title: `What-If Entry: ${formatDisplayMoney(selectedCandle.close, series.currency)} (${formatDisplayMoney(numericWhatIfAmount, displayCode, { alreadyConverted: true, targetCode: displayCode, kind: 'amount' })})`,
        dashed: true,
      })
    }

    const activeKey = canonicalHighlightSymbol(series.symbol)
    for (const pos of wallet.openPositions) {
      if (canonicalHighlightSymbol(pos.symbol) !== activeKey) continue
      const invested = pos.investedAmount ?? pos.amount
      const shortDate = formatIsoDateShort(pos.entryDate, false)
      const isTM = getPositionMode(pos) === 'time-machine'
      lines.push({
        price: pos.entryPrice,
        color: isTM ? '#A78BFA' : '#10B981',
        title: isTM
          ? `Time-Machine · ${formatDisplayMoney(invested, pos.currency, { kind: 'amount' })} · ${shortDate}`
          : `Live · Bought ${formatDisplayMoney(invested, pos.currency, { kind: 'amount' })} · ${shortDate}`,
        dashed: true,
      })
    }

    return lines
  }, [
    series,
    replayOpenPos,
    isBlindReplayActive,
    activeTab,
    showWhatIfLine,
    selectedCandle,
    numericWhatIfAmount,
    wallet.openPositions,
    formatDisplayMoney,
    getEffectiveCurrency,
  ])

  const canStartReplay = Boolean(series && !loading && series.candles.length >= 40)
  const currencyKey: '$' | '₹' = series?.currency === '₹' ? '₹' : '$'

  const isIndian = isIndiaDelayed(
    series?.symbol ?? symbol,
    series?.isDelayed30d ?? series?.isLagged,
    series?.assetType,
  )
  const seriesAsOfIso =
    series?.asOfDate ?? (executionBar ? formatUnixToIsoDate(executionBar.time) : null)
  const seriesAsOfShort = formatLagShortDate(seriesAsOfIso)

  const isPositive = useMemo(() => {
    if (replayEdgeBar) return replayEdgeBar.pctChange >= 0
    const pct =
      chartMode === 'line'
        ? (series?.rangeChangePct ?? series?.changePct ?? 0)
        : (series?.changePct ?? 0)
    return pct >= 0
  }, [replayEdgeBar, series, chartMode])
  const activeDisplaySymbol = series?.displaySymbol || symbolLabel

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

  const badge = series
    ? categoryBadge(series.assetType, series.isLagged)
    : categoryBadge('US', false)

  return (
    <div className="min-h-screen flex flex-col bg-[#070B14] text-[#F1F5F9] overflow-x-clip">
      <TopHeader
        viewMode={viewMode}
        activeDisplaySymbol={activeDisplaySymbol}
        loading={viewMode === 'home' ? homeLoading : loading}
        focusSearchNonce={focusSearchNonce}
        onGoHome={() => navigateHome(true)}
        onOpenLearn={() => navigateLearn(true)}
        onOpenWallet={jumpToBoughtShares}
        onSelectSymbol={(sym, label) => handleSelectSymbol(sym, label, true)}
        onRefresh={() => {
          if (viewMode === 'home') {
            setHomeRefreshNonce((n) => n + 1)
          } else {
            setRefreshNonce((n) => n + 1)
          }
        }}
      />

      {serverOffline && (
        <div className="max-w-[1480px] w-full mx-auto px-4 sm:px-6 pt-2.5">
          <StatusBanner
            variant="offline"
            retrying={retryingServer}
            onRetry={handleRetryServer}
          />
        </div>
      )}

      {viewMode === 'learn' ? (
        <div className="flex-1 flex flex-col">
          <ErrorBoundary label="Learn Hub" minHeightClass="min-h-[480px]">
            <Suspense
              fallback={
                <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
                  <LazyPanelSkeleton label="Loading Learn Hub…" heightClass="min-h-[480px]" />
                </div>
              }
            >
              <LearnersGuide
                onTryLiveChart={(sym) =>
                  handleSelectSymbol(sym || symbol || 'NVDA', undefined, true)
                }
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      ) : viewMode === 'home' ? (
        <HomeScreen
          homeFeed={homeFeed}
          homeLoading={homeLoading || (!backendReady && !serverOffline)}
          homeError={wakeError || homeError}
          serverOffline={serverOffline}
          isWakingBackend={isWakingBackend}
          highlights={highlights}
          customQuotes={customQuotes}
          wallet={wallet}
          onOpenAsset={(sym, label) => handleSelectSymbol(sym, label, true)}
          onToggleHighlight={handleToggleHighlightItem}
          onFocusSearch={() => setFocusSearchNonce((n) => n + 1)}
          onJumpToReplay={() => {
            setChartMode('candles')
            setPendingReplayLaunch(true)
            handleSelectSymbol(symbol || 'NVDA', undefined, true)
          }}
          onOpenWallet={jumpToBoughtShares}
          onSellPosition={handleSellFromHome}
          onRetryHome={() => {
            if (!backendReady) setWakeNonce((n) => n + 1)
            else setHomeRefreshNonce((n) => n + 1)
          }}
        />
      ) : (
        <div className="relative flex-1 overflow-x-clip">
          {/* Soft Dynamic Ambient Mood Glow */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[920px] h-[420px] rounded-full blur-[130px] transition-colors duration-700 ${
              isPositive ? 'bg-emerald-500/[0.08]' : 'bg-rose-500/[0.08]'
            }`}
          />

          <div className="relative max-w-[1480px] w-full mx-auto px-4 sm:px-6 pt-3 pb-6 space-y-4">
            {/* Stale-Cache Fallback Banner when live chart feed paused */}
            {!serverOffline && (series?.stale || series?.staleFallback) && (
              <StatusBanner
                variant="stale"
                fetchedAt={series.fetchedAt}
                retrying={loading}
                onRetry={() => setRefreshNonce((n) => n + 1)}
              />
            )}

            {/* Quiet Notice Pill (if backend returns a helpful notice, e.g., India 30D lag auto-switch) */}
            {series?.notice && (
              <div className="rounded-2xl bg-sky-500/[0.08] border border-sky-400/20 px-3.5 py-2 flex items-center gap-2 text-xs text-sky-200">
                <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" strokeWidth={1.75} />
                <span>{series.notice}</span>
              </div>
            )}

            {/* Upfront DEX Volatility / Low-Liquidity Caution Strip (dismissible per-symbol in session) */}
            {(() => {
              const activeSym = series?.symbol ?? symbol
              const isDexPool =
                String(series?.assetType ?? '').toUpperCase() === 'DEX' ||
                activeSym.toUpperCase().startsWith('DEX:')
              const dexKey = canonicalHighlightSymbol(activeSym)
              if (!isDexPool || dismissedDexCaution[dexKey]) return null
              return (
                <div
                  role="note"
                  className="rounded-[14px] bg-amber-500/[0.09] border border-amber-400/30 backdrop-blur-xl px-3.5 py-2 flex items-center justify-between gap-2.5 text-xs text-amber-100"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-amber-300 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span className="leading-snug">
                      On-chain DEX pool — thin liquidity and sudden swings or rug-pulls happen
                      often. Educational simulation only.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedDexCaution((prev) => ({ ...prev, [dexKey]: true }))
                    }
                    aria-label="Dismiss DEX risk notice"
                    className="w-6 h-6 rounded-full hover:bg-white/[0.10] text-amber-200/70 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              )
            })()}

            {/* One-Frame Split Chart Workspace (fits cleanly inside standard laptop viewport) */}
            <main className="flex flex-col lg:flex-row gap-4 items-stretch lg:h-[calc(100vh-76px)] lg:min-h-[500px] lg:max-h-[calc(100vh-76px)]">
              {/* Left Chart Card (~66%) */}
              <section className="glass-card rounded-[20px] p-3.5 flex-1 lg:flex-[66_1_0%] min-w-0 min-h-[480px] lg:min-h-0 flex flex-col gap-2.5">
                {/* Compact Single-Row Asset Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl bg-gradient-to-br border flex items-center justify-center font-display text-xs font-bold shrink-0 ${avatarTone(
                        series?.symbol || symbol,
                      )}`}
                    >
                      {monogramText(activeDisplaySymbol)}
                    </div>

                    <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h1 className="font-display text-lg font-bold tracking-[-0.03em] text-white truncate max-w-[190px] sm:max-w-[260px]">
                        {series?.displayName || activeDisplaySymbol}
                      </h1>
                      <span className="text-xs font-medium text-[#64748B]">
                        {activeDisplaySymbol}
                      </span>
                      <span
                        title={badge.title}
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${badge.tone}`}
                      >
                        {badge.label}
                      </span>
                      {!isBlindReplayActive && binanceStreamStatus === 'live' && (
                        <span
                          title="Streaming real-time 1-second trades via Binance WebSocket"
                          className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 shrink-0"
                        >
                          <span className="relative flex h-1.5 w-1.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                          </span>
                          LIVE
                        </span>
                      )}
                      {!isBlindReplayActive && binanceStreamStatus === 'reconnecting' && (
                        <span
                          title="Live crypto stream interrupted — reconnecting automatically"
                          className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 shrink-0"
                        >
                          <span className="inline-flex rounded-full h-1.5 w-1.5 bg-amber-400 animate-pulse" />
                          Reconnecting
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleToggleHighlightCurrent}
                        title={
                          isCurrentHighlighted
                            ? 'Remove from Your Favorites on Home'
                            : 'Pin to Your Favorites on Home'
                        }
                        aria-pressed={isCurrentHighlighted}
                        className={`rounded-full px-3 py-1 text-xs inline-flex items-center gap-1.5 border transition-all cursor-pointer shrink-0 ${
                          isCurrentHighlighted
                            ? 'bg-amber-400/15 border-amber-400/40 text-amber-300 font-semibold shadow-[0_0_14px_rgba(251,191,36,0.16)]'
                            : 'bg-white/[0.06] border-white/[0.14] text-white/80 hover:bg-white/[0.12] hover:text-white font-medium'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${isCurrentHighlighted ? 'fill-current' : ''}`}
                          strokeWidth={1.75}
                        />
                        <span>{isCurrentHighlighted ? 'Pinned' : 'Pin to Home'}</span>
                      </button>
                      {replayEdgeBar && (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/25">
                          Replay
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Isolated Live Price & Plain-English Change Pill (zero App re-renders on live ticks) */}
                  <LivePriceReadout
                    series={series}
                    replayEdgeBar={replayEdgeBar}
                    chartMode={chartMode}
                    selectedRange={selectedRange}
                    isIndian={isIndian}
                    seriesAsOfShort={seriesAsOfShort}
                    isBlindReplayActive={isBlindReplayActive}
                    loading={loading}
                    activeDisplaySymbol={activeDisplaySymbol}
                    subscribeLiveTick={subscribeLiveTick}
                  />
                </div>

                {/* Compact Single-Row Control Bar */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06] overflow-x-auto no-scrollbar whitespace-nowrap shrink-0">
                  {/* Left: [Line | Candles] + Timeframe / Range Pills */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      className="glass-inset inline-flex items-center p-0.5 rounded-full shrink-0"
                      role="group"
                      aria-label="Chart style"
                    >
                      <button
                        type="button"
                        onClick={() => handleChangeChartMode('line')}
                        className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1 text-[11px] transition-all ${
                          chartMode === 'line'
                            ? 'glass-pill-active'
                            : 'text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <TrendingUp className="w-3 h-3" strokeWidth={1.75} />
                        <span>Line</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChangeChartMode('candles')}
                        className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1 text-[11px] transition-all ${
                          chartMode === 'candles'
                            ? 'glass-pill-active'
                            : 'text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <CandlestickChart className="w-3 h-3" strokeWidth={1.75} />
                        <span>Candles</span>
                      </button>
                    </div>

                    {chartMode === 'line' ? (
                      <div
                        className="glass-inset inline-flex items-center p-0.5 rounded-full shrink-0"
                        role="group"
                        aria-label="Time range"
                      >
                        {LINE_RANGES.map((rk) => {
                          const active = selectedRange === rk
                          const isLaggedIntraday =
                            isIndian && (rk === '1H' || rk === '4H' || rk === '1D')
                          return (
                            <button
                              key={rk}
                              type="button"
                              onClick={() => handleSelectRange(rk)}
                              title={
                                isLaggedIntraday
                                  ? 'Uses 1-hour bars inside the 30-day Indian practice window'
                                  : `Show ${rk} price history`
                              }
                              className={`h-7 px-2 rounded-full text-[11px] tabular-nums transition-all ${
                                active
                                  ? 'glass-pill-active'
                                  : isLaggedIntraday
                                    ? 'text-[#64748B] hover:text-[#CBD5E1]'
                                    : 'text-[#94A3B8] hover:text-white'
                              }`}
                            >
                              {rk}
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div
                        className="glass-inset inline-flex items-center p-0.5 rounded-full shrink-0"
                        role="group"
                        aria-label="Candle timeframe"
                      >
                        {TIMEFRAMES.map((tf) => {
                          const active = (series?.interval ?? interval) === tf.key
                          return (
                            <button
                              key={tf.key}
                              type="button"
                              onClick={() => handleSelectInterval(tf.key)}
                              className={`h-7 px-2 rounded-full text-[11px] tabular-nums transition-all ${
                                active
                                  ? 'glass-pill-active'
                                  : 'text-[#94A3B8] hover:text-white'
                              }`}
                            >
                              {tf.label}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right: Compare · Practice Replay · Measure · Trend Line · Big Moves */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowBenchmark((prev) => !prev)}
                      disabled={!series || loading}
                      title={`Compare performance against ${benchmarkShortLabel}`}
                      className={`h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        showBenchmark
                          ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      {benchmarkLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin text-sky-400" strokeWidth={1.75} />
                      ) : (
                        <GitCompareArrows className="w-3 h-3" strokeWidth={1.75} />
                      )}
                      <span>vs {benchmarkShortLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMeasureActive(false)
                        handleToggleReplay()
                      }}
                      disabled={!canStartReplay && !isReplayOpen}
                      title={
                        !canStartReplay && !isReplayOpen
                          ? 'Needs at least 40 bars to start Practice Replay'
                          : 'Practice Replay — hide future bars and step forward one candle at a time'
                      }
                      className={`h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        isReplayOpen
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <PlayCircle className="w-3 h-3" strokeWidth={1.75} />
                      <span>Replay</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsMeasureActive((prev) => !prev)}
                      disabled={!series || loading}
                      title="2-Click Dip Ruler — measure % change, price delta & duration between any two points"
                      className={`h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        isMeasureActive
                          ? 'bg-sky-400/15 border-sky-400/40 text-sky-300'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <Ruler className="w-3 h-3" strokeWidth={1.75} />
                      <span>Measure</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowTrendLine((prev) => !prev)}
                      disabled={!series || loading || displayedCandles.length < 20}
                      title="20-bar average price — smooths daily noise so you can see the overall direction"
                      className={`h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        showTrendLine
                          ? 'bg-sky-400/15 border-sky-400/40 text-sky-300'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <Activity className="w-3 h-3" strokeWidth={1.75} />
                      <span>Trend Line</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAnomalies((prev) => !prev)}
                      title="Highlight unusually big price or volume moves on the chart"
                      className={`h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 border transition-all ${
                        showAnomalies
                          ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#94A3B8] hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <Zap className="w-3 h-3" strokeWidth={1.75} />
                      <span className="tabular-nums">
                        Big Moves{series ? ` (${series.anomalyCount})` : ''}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Flexible Chart Viewport fills exact remaining height cleanly */}
                <div className="flex-1 min-h-[340px] rounded-[14px] overflow-hidden border border-white/[0.07] bg-[#070C17] relative">
                  {wakeError && !backendReady ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center">
                      <Clock className="w-6 h-6 text-amber-400 mb-3" strokeWidth={1.75} />
                      <h2 className="font-display text-base font-bold text-white">
                        Server is waking up
                      </h2>
                      <p className="text-xs text-[#94A3B8] mt-1.5 max-w-md">
                        {wakeError} Free servers pause when idle — click below to reconnect.
                      </p>
                      <button
                        type="button"
                        onClick={() => setWakeNonce((n) => n + 1)}
                        className="mt-4 inline-flex items-center gap-2 px-4 h-9 rounded-full bg-white text-[#070B14] text-xs font-semibold hover:bg-slate-100 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Try Again
                      </button>
                    </div>
                  ) : error ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center">
                      <AlertCircle className="w-6 h-6 text-rose-400 mb-3" strokeWidth={1.75} />
                      <h2 className="font-display text-base font-bold text-white">
                        Couldn&apos;t load {symbolLabel}
                      </h2>
                      <p className="text-xs text-[#94A3B8] mt-1.5 max-w-md leading-relaxed">
                        {error}
                      </p>
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setFocusSearchNonce((n) => n + 1)}
                          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-medium text-white transition-colors"
                        >
                          <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Search another asset
                        </button>
                        <button
                          type="button"
                          onClick={() => setRefreshNonce((n) => n + 1)}
                          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-white text-[#070B14] text-xs font-semibold hover:bg-slate-100 transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Try Again
                        </button>
                      </div>
                    </div>
                  ) : series && displayedCandles.length > 0 ? (
                    <>
                      <ErrorBoundary label="Interactive Chart" minHeightClass="h-full min-h-[340px]">
                        <Suspense
                          fallback={
                            <div className="h-full min-h-[340px] flex items-center justify-center gap-2 text-xs text-[#94A3B8]">
                              <RefreshCw
                                className="w-4 h-4 animate-spin text-sky-400"
                                strokeWidth={1.75}
                              />
                              <span>Loading interactive chart…</span>
                            </div>
                          }
                        >
                          <CandleChart
                            symbol={series.symbol}
                            displaySymbol={series.displaySymbol || series.symbol}
                            assetType={series.assetType}
                            chartMode={chartMode}
                            interval={series.interval}
                            activeRange={series.range ?? activeRange}
                            rangeChangePct={series.rangeChangePct}
                            currency={series.currency}
                            candles={displayedCandles}
                            selectedCandle={selectedCandle}
                            showAnomalies={showAnomalies}
                            activeTab={activeTab}
                            priceLineOverlays={activePriceLines}
                            showBenchmark={showBenchmark}
                            benchmark={benchmark}
                            isReplayActive={isBlindReplayActive}
                            isPickingReplayCutoff={isPickingReplayCutoff}
                            subscribeLiveTick={subscribeLiveTick}
                            isMeasureActive={isMeasureActive}
                            onExitMeasure={() => setIsMeasureActive(false)}
                            showTrendLine={showTrendLine}
                            onSelectCandle={handleSelectCandle}
                          />
                        </Suspense>
                      </ErrorBoundary>
                      {loading && (
                        <div className="pointer-events-none absolute inset-0 bg-[#070B14]/60 backdrop-blur-[2px] flex items-center justify-center z-20">
                          <div className="px-4 py-2 rounded-full bg-[#0D1322]/95 border border-white/[0.12] text-xs font-medium text-white flex items-center gap-2 shadow-xl">
                            <RefreshCw
                              className="w-3.5 h-3.5 animate-spin text-sky-400"
                              strokeWidth={1.75}
                            />
                            Loading {activeDisplaySymbol}…
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center gap-2.5 px-6 text-center">
                      <RefreshCw
                        className="w-5 h-5 animate-spin text-sky-400"
                        strokeWidth={1.75}
                      />
                      <span className="text-xs text-[#94A3B8]">
                        {isWakingBackend
                          ? 'Waking up free backend server (first load can take 30–60s)…'
                          : `Loading ${symbolLabel}…`}
                      </span>
                    </div>
                  )}
                </div>

                {/* Floating Practice Replay Controls */}
                {isReplayOpen && series && (
                  <ErrorBoundary label="Bar Replay Controls" minHeightClass="min-h-[84px]">
                    <Suspense
                      fallback={
                        <LazyPanelSkeleton label="Loading Replay controls…" heightClass="min-h-[84px]" />
                      }
                    >
                      <BarReplayControls
                        currency={currencyKey}
                        currentIndex={replayIndex}
                        totalBars={series.candles.length}
                        edgeBar={replayEdgeBar}
                        isPlaying={replayPlaying}
                        speed={replaySpeed}
                        isPickingCutoff={isPickingReplayCutoff}
                        openPosition={replayOpenPos}
                        closedResult={replayClosedResult}
                        onTogglePickCutoff={() => setIsPickingReplayCutoff((v) => !v)}
                        onRandomBlindDate={startRandomBlindDate}
                        onStepBack={stepReplayBack}
                        onStepNext={stepReplayForward}
                        onTogglePlay={() => setReplayPlaying((p) => !p)}
                        onChangeSpeed={setReplaySpeed}
                        onExitReplay={exitReplay}
                        onSimulateBuy={handleReplaySimulateBuy}
                        onClosePosition={handleReplayClosePosition}
                        onLogClosedToWallet={handleLogReplayToWallet}
                        onDismissClosedResult={() => setReplayClosedResult(null)}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}
              </section>

              {/* Right Interactive Inspector Card (~34%) — matches Chart height cleanly */}
              <aside className="glass-card rounded-[20px] w-full lg:flex-[34_1_0%] lg:max-w-[440px] lg:min-w-[345px] flex flex-col overflow-hidden min-h-0">
                {/* Recessed Pill Tab Bar */}
                <div className="p-2.5 border-b border-white/[0.07] shrink-0">
                  <div
                    className="glass-inset grid grid-cols-3 gap-1 p-1 rounded-full"
                    role="tablist"
                    aria-label="Chart inspector"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'xray'}
                      onClick={() => setActiveTab('xray')}
                      className={`h-7 rounded-full text-xs inline-flex items-center justify-center gap-1.5 transition-all ${
                        activeTab === 'xray'
                          ? 'glass-pill-active'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span className="truncate">Why Moved</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'whatif'}
                      onClick={() => {
                        setActiveTab('whatif')
                        setShowWhatIfLine(true)
                      }}
                      className={`h-7 rounded-full text-xs inline-flex items-center justify-center gap-1.5 transition-all ${
                        activeTab === 'whatif'
                          ? 'glass-pill-active'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      <Calculator className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>What-If</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'wallet'}
                      onClick={() => setActiveTab('wallet')}
                      className={`h-7 rounded-full text-xs inline-flex items-center justify-center gap-1.5 transition-all ${
                        activeTab === 'wallet'
                          ? 'glass-pill-active'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      <Wallet className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span className="truncate">Play Money</span>
                      {wallet.openPositions.length > 0 && (
                        <span
                          className={`text-[10px] font-bold tabular-nums ${
                            activeTab === 'wallet' ? 'text-emerald-700' : 'text-emerald-400'
                          }`}
                        >
                          {wallet.openPositions.length}
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                {/* Scrollable Inspector Body */}
                <div className="flex-1 overflow-y-auto p-4">
                  <ErrorBoundary label="Inspector panel" minHeightClass="min-h-[260px]">
                    <Suspense
                      fallback={
                        <LazyPanelSkeleton label="Loading panel…" heightClass="min-h-[260px]" />
                      }
                    >
                      {activeTab === 'wallet' && series && executionBar ? (
                        <PracticeWallet
                          symbol={series.symbol}
                          displaySymbol={series.displaySymbol || series.symbol}
                          displayName={series.displayName || series.displaySymbol || series.symbol}
                          assetType={series.assetType}
                          currency={currencyKey}
                          interval={series.interval}
                          asOfDate={seriesAsOfIso}
                          isDelayed30d={isIndian}
                          executionBar={executionBar}
                          selectedCandle={selectedCandle}
                          isReplayActive={isBlindReplayActive}
                          wallet={wallet}
                          onOpenPosition={handleWalletOpenPosition}
                          onClosePosition={handleWalletClosePosition}
                          onResetWallet={handleWalletReset}
                          onSelectSymbol={handleSelectSymbol}
                        />
                      ) : selectedCandle && series ? (
                        activeTab === 'xray' ? (
                          <CandleXRay
                            symbol={series.symbol}
                            displaySymbol={series.displaySymbol || series.symbol}
                            displayName={series.displayName}
                            assetType={series.assetType}
                            candle={selectedCandle}
                            isLatestBar={latestDisplayedTime === selectedCandle.time}
                            interval={series.interval}
                            currency={series.currency}
                            anomalies={anomalies}
                            onSelectCandle={handleSelectCandle}
                            onOpenSimulator={() => {
                              setActiveTab('whatif')
                              setShowWhatIfLine(true)
                            }}
                          />
                        ) : isBlindReplayActive ? (
                          <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-5 text-center space-y-3">
                            <EyeOff
                              className="w-5 h-5 text-amber-400 mx-auto"
                              strokeWidth={1.75}
                            />
                            <p className="font-display text-sm font-bold text-white">
                              What-If is paused during Practice Replay
                            </p>
                            <p className="text-xs text-[#94A3B8] leading-relaxed">
                              Future prices stay hidden while replaying so there are no spoilers. Use
                              the Buy button under the chart or switch to Play Money.
                            </p>
                            <button
                              type="button"
                              onClick={exitReplay}
                              className="px-4 h-8 rounded-full bg-white text-[#070B14] text-xs font-semibold hover:bg-slate-100 transition-colors"
                            >
                              Exit Replay
                            </button>
                          </div>
                        ) : (
                          <WhatIfSimulator
                            symbol={series.symbol}
                            interval={series.interval}
                            activeRange={series.range ?? activeRange}
                            currency={series.currency}
                            asOfDate={seriesAsOfIso}
                            isDelayed30d={isIndian}
                            entryCandle={selectedCandle}
                            amountInput={whatIfAmountInput}
                            onAmountInputChange={setWhatIfAmountInput}
                            showPriceLine={showWhatIfLine}
                            onTogglePriceLine={setShowWhatIfLine}
                          />
                        )
                      ) : (
                        <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4">
                          <Sparkles
                            className="w-5 h-5 text-[#64748B] mb-2.5"
                            strokeWidth={1.75}
                          />
                          <p className="text-sm font-medium text-[#CBD5E1]">
                            {loading
                              ? 'Reading price history…'
                              : error
                                ? 'Pick an asset to inspect'
                                : 'Click any bar on the chart'}
                          </p>
                          <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                            See who controlled that move, related news headlines, or test a zero-risk
                            What-If trade.
                          </p>
                        </div>
                      )}
                    </Suspense>
                  </ErrorBoundary>
                </div>
              </aside>
            </main>

            {/* About [Company] Dossier Module */}
            {isBlindReplayActive ? (
              <section className="glass-card rounded-[22px] px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/12 border border-amber-400/25 flex items-center justify-center shrink-0">
                    <EyeOff className="w-4 h-4 text-amber-300" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h2 className="font-display text-sm font-bold text-white">
                      Company Info Hidden During Practice Replay
                    </h2>
                    <p className="text-xs text-[#94A3B8] mt-0.5">
                      Recent highs, past drops, and news stay tucked away until you exit replay.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={exitReplay}
                  className="px-4 h-9 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-xs font-semibold text-amber-200 shrink-0 transition-colors"
                >
                  Exit Replay &amp; Reveal
                </button>
              </section>
            ) : (
              <ErrorBoundary label="Company Dossier" minHeightClass="min-h-[180px]">
                <Suspense
                  fallback={
                    <LazyPanelSkeleton
                      label="Loading company snapshot…"
                      heightClass="min-h-[180px]"
                    />
                  }
                >
                  <CompanyDossier
                    symbol={series?.displaySymbol || symbolLabel}
                    dossier={dossier}
                    loading={dossierLoading}
                    error={dossierError}
                  />
                </Suspense>
              </ErrorBoundary>
            )}
          </div>
        </div>
      )}

      <Footer />

      {/* Optional ID + Password Profile Modal (lazy-loaded only when opened) */}
      {profileModalOpen && (
        <ErrorBoundary label="Profile dialog" minHeightClass="min-h-[160px]">
          <Suspense fallback={null}>
            <ProfileModal />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
