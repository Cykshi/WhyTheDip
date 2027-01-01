import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Calculator,
  Clock,
  EyeOff,
  Info,
  Microscope,
  RefreshCw,
  Search,
  Wallet,
} from 'lucide-react'
import {
  fetchBenchmark,
  fetchCandles,
  fetchDossier,
  formatMoney,
  formatPrice,
  pingHealth,
} from './api/client'
import { BarReplayControls, type ReplaySpeed } from './components/BarReplayControls'
import { CandleChart } from './components/CandleChart'
import { CandleXRay } from './components/CandleXRay'
import { CompanyDossier } from './components/CompanyDossier'
import { Footer } from './components/Footer'
import { PracticeWallet } from './components/PracticeWallet'
import { TopHeader } from './components/TopHeader'
import { WhatIfSimulator } from './components/WhatIfSimulator'
import {
  closeVirtualPosition,
  createInitialWallet,
  loadPracticeWallet,
  logCompletedReplayTrade,
  openVirtualPosition,
  savePracticeWallet,
} from './storage/practiceWallet'
import type {
  BenchmarkResponse,
  CandleData,
  CandlesResponse,
  ChartMode,
  ChartPriceLineOverlay,
  DossierResponse,
  InspectorTab,
  IntervalKey,
  PracticeWalletState,
  RangeKey,
  ReasonTag,
  ReplayClosedResult,
  ReplayOpenPosition,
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

export default function App() {
  const [symbol, setSymbol] = useState<string>('NVDA')
  const [symbolLabel, setSymbolLabel] = useState<string>('NVDA')
  const [chartMode, setChartMode] = useState<ChartMode>('candles')
  const [interval, setInterval] = useState<IntervalKey>('1d')
  const [selectedRange, setSelectedRange] = useState<RangeKey>('1D')
  const [series, setSeries] = useState<CandlesResponse | null>(null)
  const [selectedCandle, setSelectedCandle] = useState<CandleData | null>(null)
  const [activeTab, setActiveTab] = useState<InspectorTab>('xray')
  const [showAnomalies, setShowAnomalies] = useState<boolean>(true)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshNonce, setRefreshNonce] = useState<number>(0)
  const [focusSearchNonce, setFocusSearchNonce] = useState<number>(0)
  const [candlesSettledSymbol, setCandlesSettledSymbol] = useState<string | null>(null)
  const [backendReady, setBackendReady] = useState<boolean>(false)
  const [isWakingBackend, setIsWakingBackend] = useState<boolean>(false)
  const [wakeError, setWakeError] = useState<string | null>(null)
  const [wakeNonce, setWakeNonce] = useState<number>(0)

  // What-If shared state
  const [whatIfAmountInput, setWhatIfAmountInput] = useState<string>('100')
  const [showWhatIfLine, setShowWhatIfLine] = useState<boolean>(true)

  // Milestone 2 Dossier state
  const [dossier, setDossier] = useState<DossierResponse | null>(null)
  const [dossierLoading, setDossierLoading] = useState<boolean>(true)
  const [dossierError, setDossierError] = useState<string | null>(null)

  // Milestone 3: Benchmark Comparison Overlay state
  const [showBenchmark, setShowBenchmark] = useState<boolean>(false)
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null)
  const [benchmarkLoading, setBenchmarkLoading] = useState<boolean>(false)

  // Milestone 3: Blind Bar Replay state
  const [isReplayOpen, setIsReplayOpen] = useState<boolean>(false)
  const [replayIndex, setReplayIndex] = useState<number | null>(null)
  const [isPickingReplayCutoff, setIsPickingReplayCutoff] = useState<boolean>(false)
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false)
  const [replaySpeed, setReplaySpeed] = useState<ReplaySpeed>(1)
  const [replayOpenPos, setReplayOpenPos] = useState<ReplayOpenPosition | null>(null)
  const [replayClosedResult, setReplayClosedResult] = useState<ReplayClosedResult | null>(null)

  // Milestone 3: Persistent Local Practice Wallet & Habit Journal
  const [wallet, setWallet] = useState<PracticeWalletState>(() => loadPracticeWallet())

  const prevSymbolRef = useRef<string>(symbol)

  const exitReplay = useCallback(() => {
    setIsReplayOpen(false)
    setReplayIndex(null)
    setIsPickingReplayCutoff(false)
    setReplayPlaying(false)
    setReplayOpenPos(null)
    setReplayClosedResult(null)
  }, [])

  const handleSelectSymbol = useCallback(
    (nextSymbol: string, readableLabel?: string) => {
      exitReplay()
      setSymbol(nextSymbol)
      // Default .NS/.BO tickers to 1M in Line Mode if currently on a short intraday range
      const isNextIndian =
        nextSymbol.toUpperCase().endsWith('.NS') ||
        nextSymbol.toUpperCase().endsWith('.BO')
      if (isNextIndian) {
        setSelectedRange((prev) =>
          prev === '1H' || prev === '4H' || prev === '1D' ? '1M' : prev,
        )
      }
      if (readableLabel) {
        setSymbolLabel(readableLabel)
      } else if (nextSymbol.toUpperCase().startsWith('DEX:')) {
        const parts = nextSymbol.split(':')
        const net = (parts[1] || 'DEX').toUpperCase()
        const addr = parts[2] || ''
        const shortAddr = addr.length > 10 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr
        setSymbolLabel(`DEX Pool (${shortAddr}) • ${net}`)
      } else {
        setSymbolLabel(nextSymbol)
      }
    },
    [exitReplay],
  )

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

  // Initial cold-start health ping (65s timeout; shows friendly wake-up banner after 4s)
  useEffect(() => {
    const controller = new AbortController()
    setWakeError(null)
    setIsWakingBackend(false)

    const wakeTimer = window.setTimeout(() => {
      setIsWakingBackend(true)
    }, 4000)

    pingHealth(controller.signal, 65_000)
      .then(() => {
        window.clearTimeout(wakeTimer)
        setIsWakingBackend(false)
        setBackendReady(true)
      })
      .catch((err: unknown) => {
        window.clearTimeout(wakeTimer)
        if (err instanceof DOMException && err.name === 'AbortError') return
        setIsWakingBackend(false)
        setWakeError(
          err instanceof Error
            ? err.message
            : 'Backend server did not respond in time.',
        )
      })

    return () => {
      window.clearTimeout(wakeTimer)
      controller.abort()
    }
  }, [wakeNonce])

  const activeRange: RangeKey | null = chartMode === 'line' ? selectedRange : null

  // Fetch candles — CRITICAL: immediately clear all stale ticker state when switching symbols
  useEffect(() => {
    if (!backendReady) return
    const controller = new AbortController()
    const isSymbolChange = prevSymbolRef.current !== symbol
    prevSymbolRef.current = symbol

    if (isSymbolChange) {
      setSeries(null)
      setSelectedCandle(null)
      setBenchmark(null)
      setShowWhatIfLine(true)
      setCandlesSettledSymbol(null)
    }
    setLoading(true)
    setError(null)

    fetchCandles(symbol, interval, controller.signal, 65_000, activeRange)
      .then((data) => {
        setSeries(data)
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
        setSeries(null)
        setSelectedCandle(null)
        setError(err instanceof Error ? err.message : 'Failed to load market data.')
        setLoading(false)
        setCandlesSettledSymbol(symbol)
      })

    return () => controller.abort()
  }, [backendReady, symbol, interval, activeRange, refreshNonce])

  // Fetch Company / Asset Dossier — wait for backendReady (and for DEX: pools, wait until /api/candles finishes)
  useEffect(() => {
    if (!backendReady) return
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
        setDossierError(err instanceof Error ? err.message : 'Failed to load dossier.')
        setDossierLoading(false)
      })

    return () => controller.abort()
  }, [backendReady, symbol, refreshNonce, candlesSettledSymbol])

  // Milestone 3: Fetch Benchmark Overlay when toggled ON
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

  // Compute displayed candles (hides all future candles when Blind Bar Replay cutoff is active!)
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

  const executionBar = useMemo(() => {
    if (replayEdgeBar) return replayEdgeBar
    if (displayedCandles.length > 0) return displayedCandles[displayedCandles.length - 1]
    return null
  }, [replayEdgeBar, displayedCandles])

  // Step forward helper (updates Replay open position drawdown & auto-selects newly printed anomaly bars!)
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
    // Clear replay open pos if user rewound before entry
    setReplayOpenPos((prev) => (prev && prevIdx < prev.entryIndex ? null : prev))
  }, [series, replayIndex, selectedCandle])

  // Play / Pause timer for Bar Replay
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

  // Practice Wallet handlers
  const handleWalletOpenPosition = useCallback(
    (params: { amount: number; reasonTag: ReasonTag; note: string }): string | null => {
      if (!series || !executionBar) return 'No active bar available.'
      const cur: '$' | '₹' = series.currency === '₹' ? '₹' : '$'
      const res = openVirtualPosition(wallet, {
        symbol: series.symbol,
        displaySymbol: series.displaySymbol || series.symbol,
        currency: cur,
        assetType: series.assetType,
        amount: params.amount,
        entryPrice: executionBar.close,
        entryTime: executionBar.time,
        reasonTag: params.reasonTag,
        note: params.note,
        source: isBlindReplayActive ? 'replay' : 'live',
      })
      if (res.error) return res.error
      setWallet(res.wallet)
      return null
    },
    [series, executionBar, wallet, isBlindReplayActive],
  )

  const handleWalletClosePosition = useCallback(
    (positionId: string, exitPrice: number, exitTime: number) => {
      setWallet((prev) => closeVirtualPosition(prev, positionId, exitPrice, exitTime))
    },
    [],
  )

  const handleWalletReset = useCallback(() => {
    const fresh = createInitialWallet()
    savePracticeWallet(fresh)
    setWallet(fresh)
  }, [])

  const anomalies = useMemo(
    () => displayedCandles.filter((c) => c.isAnomaly),
    [displayedCandles],
  )

  const latestDisplayedTime = useMemo(() => {
    if (displayedCandles.length === 0) return null
    return displayedCandles[displayedCandles.length - 1].time
  }, [displayedCandles])

  // Priority horizontal entry line on chart: Replay Position > What-If Entry > Open Practice Position
  const numericWhatIfAmount = Number(whatIfAmountInput)
  const activePriceLine = useMemo<ChartPriceLineOverlay | null>(() => {
    if (!series) return null

    if (replayOpenPos) {
      return {
        price: replayOpenPos.entryPrice,
        color: '#F59E0B',
        title: `Replay Entry: ${formatPrice(replayOpenPos.entryPrice, series.currency)} (${formatMoney(replayOpenPos.amount, series.currency)})`,
        dashed: true,
      }
    }

    if (
      !isBlindReplayActive &&
      activeTab === 'whatif' &&
      showWhatIfLine &&
      selectedCandle &&
      Number.isFinite(numericWhatIfAmount) &&
      numericWhatIfAmount > 0
    ) {
      return {
        price: selectedCandle.close,
        color: '#F59E0B',
        title: `What-If Entry: ${formatPrice(selectedCandle.close, series.currency)} (${formatMoney(numericWhatIfAmount, series.currency)})`,
        dashed: true,
      }
    }

    const matchingWalletPos = wallet.openPositions.find(
      (p) => p.symbol.toLowerCase() === series.symbol.toLowerCase(),
    )
    if (matchingWalletPos) {
      return {
        price: matchingWalletPos.entryPrice,
        color: '#10B981',
        title: `Practice Entry: ${formatPrice(matchingWalletPos.entryPrice, matchingWalletPos.currency)} (${formatMoney(matchingWalletPos.amount, matchingWalletPos.currency)})`,
        dashed: true,
      }
    }

    return null
  }, [
    series,
    replayOpenPos,
    isBlindReplayActive,
    activeTab,
    showWhatIfLine,
    selectedCandle,
    numericWhatIfAmount,
    wallet.openPositions,
  ])

  const canStartReplay = Boolean(series && !loading && series.candles.length >= 40)
  const currencyKey: '$' | '₹' = series?.currency === '₹' ? '₹' : '$'

  return (
    <div className="min-h-screen flex flex-col text-[#E6EEF9]">
      <TopHeader
        symbol={symbol}
        displayLabel={symbolLabel}
        chartMode={chartMode}
        interval={interval}
        selectedRange={selectedRange}
        series={series}
        loading={loading}
        error={error}
        showAnomalies={showAnomalies}
        showBenchmark={showBenchmark}
        benchmarkLoading={benchmarkLoading}
        isReplayOpen={isReplayOpen}
        replayEdgeBar={replayEdgeBar}
        canStartReplay={canStartReplay}
        focusSearchNonce={focusSearchNonce}
        onSelectSymbol={handleSelectSymbol}
        onChangeChartMode={handleChangeChartMode}
        onSelectInterval={handleSelectInterval}
        onSelectRange={handleSelectRange}
        onToggleAnomalies={() => setShowAnomalies((prev) => !prev)}
        onToggleBenchmark={() => setShowBenchmark((prev) => !prev)}
        onToggleReplay={handleToggleReplay}
        onRefresh={() => setRefreshNonce((n) => n + 1)}
      />

      {/* SEBI 30-Day Educational Lag Banner for Indian .NS / .BO Equities */}
      {series?.isLagged && (
        <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              <strong className="font-semibold text-amber-300">
                30-Day Educational Lag Active
              </strong>{' '}
              — Indian equity data is capped at 30 days ago for historical chart study.
            </span>
          </div>
          {series.notice && (
            <span className="inline-flex items-center gap-1 text-[11px] font-num bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded text-amber-200">
              <Info className="w-3 h-3 shrink-0" />
              {series.notice}
            </span>
          )}
        </div>
      )}

      {/* Non-lag fallback notice */}
      {!series?.isLagged && series?.notice && (
        <div className="px-4 py-1.5 bg-sky-500/10 border-b border-sky-500/30 text-sky-200 text-xs flex items-center gap-2">
          <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{series.notice}</span>
        </div>
      )}

      {/* Main Split Terminal: Floating Glass Chart Module (~68%) + Inspector Module (~32%) */}
      <main className="p-3 flex flex-col lg:flex-row gap-3 max-w-[1704px] w-full mx-auto lg:h-[calc(100vh-112px)] lg:min-h-[620px] lg:max-h-[860px]">
        {/* Left Chart Stage (~68%) */}
        <section className="surface-panel rounded-2xl overflow-hidden flex-1 lg:flex-[68_1_0%] min-w-0 min-h-[480px] lg:min-h-0 flex flex-col relative">
          <div className="flex-1 min-h-0 relative">
            {wakeError && !backendReady ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center">
                <div className="w-11 h-11 rounded-full bg-amber-500/12 border border-amber-400/30 flex items-center justify-center mb-3">
                  <Clock className="w-5 h-5 text-amber-400" />
                </div>
                <h2 className="text-sm font-semibold text-[#E6EEF9]">
                  Backend server is still waking up
                </h2>
                <p className="text-xs text-[#8DA2C0] mt-1 max-w-md">
                  {wakeError} Free cloud instances sleep after inactivity — click below to retry.
                </p>
                <button
                  type="button"
                  onClick={() => setWakeNonce((n) => n + 1)}
                  className="surface-pill-active interactive-lift mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Connection
                </button>
              </div>
            ) : error ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center">
                <div className="w-11 h-11 rounded-full bg-rose-500/12 border border-rose-400/30 flex items-center justify-center mb-3">
                  <AlertCircle className="w-5 h-5 text-[#F43F5E]" />
                </div>
                <h2 className="text-sm font-semibold text-[#E6EEF9]">
                  Could not load {symbolLabel} ({interval})
                </h2>
                <p className="text-xs text-[#8DA2C0] mt-1 max-w-md">{error}</p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFocusSearchNonce((n) => n + 1)}
                    className="surface-glow-amber interactive-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-amber-200"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Did you mean to search stocks &amp; DEX pools? Type in the search bar and pick from live suggestions.
                  </button>
                  <button
                    type="button"
                    onClick={() => setRefreshNonce((n) => n + 1)}
                    className="surface-pill-active interactive-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Try Again
                  </button>
                </div>
              </div>
            ) : series && displayedCandles.length > 0 ? (
              <>
                <CandleChart
                  symbol={series.symbol}
                  displaySymbol={series.displaySymbol || series.symbol}
                  chartMode={chartMode}
                  interval={series.interval}
                  activeRange={series.range ?? activeRange}
                  rangeChangePct={series.rangeChangePct}
                  currency={series.currency}
                  candles={displayedCandles}
                  selectedCandle={selectedCandle}
                  showAnomalies={showAnomalies}
                  activeTab={activeTab}
                  priceLineOverlay={activePriceLine}
                  showBenchmark={showBenchmark}
                  benchmark={benchmark}
                  isReplayActive={isBlindReplayActive}
                  isPickingReplayCutoff={isPickingReplayCutoff}
                  onSelectCandle={handleSelectCandle}
                />
                {loading && (
                  <div className="pointer-events-none absolute inset-0 bg-[#070D1A]/50 backdrop-blur-[2px] flex items-center justify-center z-20">
                    <div className="surface-panel px-4 py-2 rounded-xl text-xs font-num text-[#E6EEF9] flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
                      Loading {symbolLabel} · {activeRange ?? interval}…
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-2.5 px-6 text-center">
                <div className="flex items-center gap-2.5 text-xs font-num text-[#8DA2C0]">
                  <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
                  <span>
                    {isWakingBackend
                      ? 'Waking up free backend server (first load can take 30–60s)...'
                      : `Fetching ${symbolLabel} candles (${activeRange ?? interval})…`}
                  </span>
                </div>
                {isWakingBackend && (
                  <p className="text-[11px] text-[#6F86AA] max-w-sm">
                    Render&apos;s free tier sleeps after idle periods. Charts will load
                    automatically as soon as the API finishes starting.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Floating Replay Control Bar beneath the chart when active */}
          {isReplayOpen && series && (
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
          )}
        </section>

        {/* Right Interactive Inspector (~32%): Floating Glass Module with Recessed Tab Track */}
        <aside className="surface-panel rounded-2xl overflow-hidden w-full lg:flex-[32_1_0%] lg:max-w-[460px] lg:min-w-[360px] flex flex-col min-h-0">
          <div className="p-2.5 border-b border-blue-400/15 shrink-0">
            <div className="surface-inset grid grid-cols-3 gap-1 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('xray')}
                className={`py-2 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all duration-150 ${
                  activeTab === 'xray'
                    ? 'surface-pill-active'
                    : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
                }`}
              >
                <Microscope className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">X-Ray</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('whatif')
                  setShowWhatIfLine(true)
                }}
                className={`py-2 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all duration-150 ${
                  activeTab === 'whatif'
                    ? 'surface-pill-active'
                    : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
                }`}
              >
                <Calculator className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">What-If</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('wallet')}
                className={`py-2 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all duration-150 ${
                  activeTab === 'wallet'
                    ? 'surface-pill-active'
                    : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span className="truncate">Wallet</span>
                {wallet.openPositions.length > 0 && (
                  <span className="font-num text-[9px] px-1 rounded-full bg-emerald-500/20 text-[#10B981]">
                    {wallet.openPositions.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {activeTab === 'wallet' && series && executionBar ? (
              <PracticeWallet
                symbol={series.symbol}
                displaySymbol={series.displaySymbol || series.symbol}
                assetType={series.assetType}
                currency={currencyKey}
                interval={series.interval}
                executionBar={executionBar}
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
                <div className="surface-glow-amber rounded-xl p-4 text-center space-y-2.5">
                  <EyeOff className="w-5 h-5 text-amber-300 mx-auto" />
                  <p className="text-xs font-semibold text-[#E6EEF9]">
                    What-If Simulator paused during Blind Replay
                  </p>
                  <p className="text-[11px] text-[#8DA2C0] leading-relaxed">
                    To prevent spoiling future prices, use the{' '}
                    <strong className="text-emerald-300">Simulate Buy</strong> controls in
                    the Replay bar below the chart (or switch to the{' '}
                    <strong className="text-[#10B981]">Practice Wallet</strong> tab).
                  </p>
                  <button
                    type="button"
                    onClick={exitReplay}
                    className="surface-pill-active interactive-lift px-3 py-1.5 rounded-lg text-xs font-medium"
                  >
                    Exit Blind Replay
                  </button>
                </div>
              ) : (
                <WhatIfSimulator
                  symbol={series.symbol}
                  interval={series.interval}
                  activeRange={series.range ?? activeRange}
                  currency={series.currency}
                  entryCandle={selectedCandle}
                  amountInput={whatIfAmountInput}
                  onAmountInputChange={setWhatIfAmountInput}
                  showPriceLine={showWhatIfLine}
                  onTogglePriceLine={setShowWhatIfLine}
                />
              )
            ) : (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4">
                <div className="surface-inset w-9 h-9 rounded-xl flex items-center justify-center mb-2.5">
                  <Microscope className="w-4 h-4 text-[#6F86AA]" />
                </div>
                <p className="text-xs font-medium text-[#8DA2C0]">
                  {loading
                    ? 'Analyzing candles…'
                    : error
                      ? 'Pick a valid symbol to inspect candles'
                      : 'Select any candle on the chart'}
                </p>
                <p className="text-[11px] text-[#6F86AA] mt-1">
                  Inspect body strength, wick rejections, verified news catalysts, and
                  practice zero-money entries.
                </p>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Milestone 2/3: Full-Width Company Dossier (shielded during Blind Replay so zero future spoilers leak!) */}
      {isBlindReplayActive ? (
        <section className="px-3 pb-4">
          <div className="surface-glow-amber max-w-[1680px] mx-auto rounded-2xl px-5 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                <EyeOff className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#E6EEF9]">
                  Company Dossier Hidden During Blind Bar Replay
                </h2>
                <p className="text-xs text-[#8DA2C0]">
                  52-week ranges, future drawdowns, and recent catalysts are temporarily
                  shielded so you can practice reading price action without spoilers.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={exitReplay}
              className="surface-pill-active interactive-lift px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0"
            >
              Exit Replay &amp; Reveal Dossier
            </button>
          </div>
        </section>
      ) : (
        <CompanyDossier
          symbol={series?.displaySymbol || symbolLabel}
          dossier={dossier}
          loading={dossierLoading}
          error={dossierError}
        />
      )}

      {/* Compliance & TradingView Attribution Footer */}
      <Footer />
    </div>
  )
}
