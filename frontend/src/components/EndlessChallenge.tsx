import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  CandlestickChart,
  CheckCircle2,
  ExternalLink,
  Flame,
  Infinity as InfinityIcon,
  TrendingUp,
  XCircle,
} from 'lucide-react'
import { fetchLearnChallenge, formatPct } from '../api/client'
import { useCurrency } from '../context/CurrencyContext'
import { formatIsoDateShort } from '../storage/practiceWallet'
import {
  recordEndlessResult,
  type EndlessStats,
} from '../storage/testScores'
import { INDIA_LAG_TOOLTIP } from '../utils/dateLabels'
import type {
  LearnChallengeMarket,
  LearnChallengeResponse,
  NormalizedChallengeBar,
} from '../types'

interface EndlessChallengeProps {
  stats: EndlessStats
  onStatsChange: (next: EndlessStats) => void
  onBackToHub: () => void
  onOpenLiveChart: (symbol?: string) => void
}

const MARKET_PILLS: { key: LearnChallengeMarket; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'us', label: 'US' },
  { key: 'india', label: 'India · 30d' },
  { key: 'crypto', label: 'Crypto' },
]

function BlindCandlestickSvg({
  beforeBars,
  afterBars,
  revealedCount,
  guessed,
  showSma,
  outcomeDirection,
}: {
  beforeBars: NormalizedChallengeBar[]
  afterBars: NormalizedChallengeBar[]
  revealedCount: number
  guessed: boolean
  showSma: boolean
  outcomeDirection: 'up' | 'down'
}) {
  const geo = useMemo(() => {
    const w = 780
    const h = 270
    const padL = 14
    const padR = 14
    const priceTop = 16
    const priceH = 186
    const volTop = 212
    const volH = 44

    const usableW = w - padL - padR
    const leftAreaW = usableW * 0.76
    const rightAreaW = usableW * 0.24
    const splitX = padL + leftAreaW

    const visibleAfter = guessed ? afterBars.slice(0, revealedCount) : []
    const visibleAll = [...beforeBars, ...visibleAfter]

    const highs = visibleAll.map((b) => b.high)
    const lows = visibleAll.map((b) => b.low)
    const minP = Math.min(...lows)
    const maxP = Math.max(...highs)
    const rangeP = maxP - minP || Math.max(1, maxP * 0.05)
    const paddedMin = minP - rangeP * 0.08
    const paddedMax = maxP + rangeP * 0.08
    const paddedSpan = paddedMax - paddedMin || 1

    const yPrice = (v: number) =>
      priceTop + ((paddedMax - v) / paddedSpan) * priceH

    const maxVol = Math.max(1, ...visibleAll.map((b) => b.volume))

    const beforeSlot = leftAreaW / Math.max(1, beforeBars.length)
    const afterSlot = rightAreaW / Math.max(1, afterBars.length)
    const beforeBodyW = Math.max(4, Math.min(10, beforeSlot * 0.64))
    const afterBodyW = Math.max(5, Math.min(12, afterSlot * 0.64))

    const xBefore = (i: number) => padL + (i + 0.5) * beforeSlot
    const xAfter = (i: number) => splitX + (i + 0.5) * afterSlot

    // 20-bar SMA across visible bars
    let smaPath = ''
    if (showSma && visibleAll.length >= 20) {
      let sum = 0
      const pts: { x: number; y: number }[] = []
      for (let i = 0; i < visibleAll.length; i++) {
        sum += visibleAll[i].close
        if (i >= 20) sum -= visibleAll[i - 20].close
        if (i >= 19) {
          const avg = sum / 20
          const x =
            i < beforeBars.length
              ? xBefore(i)
              : xAfter(i - beforeBars.length)
          pts.push({ x, y: yPrice(avg) })
        }
      }
      smaPath = pts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ')
    }

    const entryClose = beforeBars[beforeBars.length - 1]?.close ?? 100
    const entryY = yPrice(entryClose)

    const lastRevealed =
      visibleAfter.length > 0 ? visibleAfter[visibleAfter.length - 1] : null
    const lastRevealedX =
      visibleAfter.length > 0 ? xAfter(visibleAfter.length - 1) : null
    const lastRevealedY = lastRevealed ? yPrice(lastRevealed.close) : null

    return {
      w,
      h,
      padL,
      padR,
      priceTop,
      priceH,
      volTop,
      volH,
      splitX,
      rightAreaW,
      yPrice,
      maxVol,
      beforeBodyW,
      afterBodyW,
      xBefore,
      xAfter,
      visibleAfter,
      smaPath,
      entryY,
      lastRevealedX,
      lastRevealedY,
    }
  }, [beforeBars, afterBars, revealedCount, guessed, showSma])

  const entryStroke = outcomeDirection === 'up' ? '#34D399' : '#FB7185'

  return (
    <svg
      viewBox={`0 0 ${geo.w} ${geo.h}`}
      className="w-full h-[230px] sm:h-[268px] block select-none overflow-visible"
      aria-label="Blind real market candlestick chart"
    >
      {/* Subtle Horizontal Grid Lines */}
      {[0.2, 0.45, 0.7, 0.92].map((frac, idx) => {
        const y = geo.priceTop + geo.priceH * frac
        return (
          <line
            key={idx}
            x1={geo.padL}
            y1={y}
            x2={geo.w - geo.padR}
            y2={y}
            stroke="rgba(255, 255, 255, 0.045)"
            strokeDasharray="3 5"
          />
        )
      })}

      {/* Volume Pane Divider */}
      <line
        x1={geo.padL}
        y1={geo.volTop - 5}
        x2={geo.w - geo.padR}
        y2={geo.volTop - 5}
        stroke="rgba(255, 255, 255, 0.07)"
      />

      {/* Right 24% Mystery / Reveal Zone Backdrop */}
      <rect
        x={geo.splitX + 2}
        y={geo.priceTop - 4}
        width={geo.rightAreaW - 4}
        height={geo.priceH + geo.volH + 20}
        rx="12"
        fill={
          !guessed
            ? 'rgba(56, 189, 248, 0.045)'
            : outcomeDirection === 'up'
              ? 'rgba(16, 185, 129, 0.05)'
              : 'rgba(244, 63, 94, 0.05)'
        }
        stroke={
          !guessed
            ? 'rgba(56, 189, 248, 0.18)'
            : outcomeDirection === 'up'
              ? 'rgba(16, 185, 129, 0.20)'
              : 'rgba(244, 63, 94, 0.20)'
        }
        strokeDasharray={!guessed ? '4 4' : undefined}
        strokeWidth="1"
      />

      {!guessed && (
        <g>
          <text
            x={geo.splitX + geo.rightAreaW / 2}
            y={geo.priceTop + geo.priceH / 2 - 6}
            textAnchor="middle"
            fill="rgba(56, 189, 248, 0.48)"
            fontSize="24"
            fontWeight="700"
          >
            ?
          </text>
          <text
            x={geo.splitX + geo.rightAreaW / 2}
            y={geo.priceTop + geo.priceH / 2 + 16}
            textAnchor="middle"
            fill="rgba(148, 163, 184, 0.65)"
            fontSize="10.5"
            fontWeight="600"
          >
            Next 10 Bars Hidden
          </text>
        </g>
      )}

      {/* Vertical Dashed DECISION POINT Line */}
      <line
        x1={geo.splitX}
        y1={geo.priceTop - 4}
        x2={geo.splitX}
        y2={geo.volTop + geo.volH + 4}
        stroke="rgba(56, 189, 248, 0.55)"
        strokeDasharray="4 4"
        strokeWidth="1.25"
      />
      <rect
        x={geo.splitX - 96}
        y={geo.priceTop - 2}
        width="88"
        height="16"
        rx="8"
        fill="rgba(11, 17, 32, 0.9)"
        stroke="rgba(56, 189, 248, 0.35)"
        strokeWidth="0.8"
      />
      <text
        x={geo.splitX - 52}
        y={geo.priceTop + 9.5}
        textAnchor="middle"
        fill="#7DD3FC"
        fontSize="8.5"
        fontWeight="700"
        letterSpacing="0.04em"
      >
        DECISION POINT
      </text>

      {/* Horizontal Dotted Entry Reference Line on Reveal */}
      {guessed && (
        <line
          x1={geo.xBefore(beforeBars.length - 1)}
          y1={geo.entryY}
          x2={geo.w - geo.padR - 4}
          y2={geo.entryY}
          stroke={entryStroke}
          strokeOpacity="0.65"
          strokeDasharray="3 4"
          strokeWidth="1.25"
        />
      )}

      {/* 40 Known Before Bars (Candles + Volume Histogram) */}
      {beforeBars.map((bar, i) => {
        const cx = geo.xBefore(i)
        const isBull = bar.close >= bar.open
        const col = isBull ? '#10B981' : '#F43F5E'
        const yHigh = geo.yPrice(bar.high)
        const yLow = geo.yPrice(bar.low)
        const yTop = geo.yPrice(Math.max(bar.open, bar.close))
        const yBot = geo.yPrice(Math.min(bar.open, bar.close))
        const bodyH = Math.max(2, yBot - yTop)
        const volBarH = Math.max(2, (bar.volume / geo.maxVol) * geo.volH)
        const isLastKnown = i === beforeBars.length - 1

        return (
          <g key={`before-${i}`}>
            {isLastKnown && (
              <rect
                x={cx - geo.beforeBodyW / 2 - 2}
                y={geo.priceTop}
                width={geo.beforeBodyW + 4}
                height={geo.priceH}
                rx="4"
                fill="rgba(56, 189, 248, 0.08)"
              />
            )}
            <line
              x1={cx}
              y1={yHigh}
              x2={cx}
              y2={yLow}
              stroke={col}
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            <rect
              x={cx - geo.beforeBodyW / 2}
              y={yTop}
              width={geo.beforeBodyW}
              height={bodyH}
              rx="1.5"
              fill={col}
            />
            <rect
              x={cx - geo.beforeBodyW / 2}
              y={geo.volTop + geo.volH - volBarH}
              width={geo.beforeBodyW}
              height={volBarH}
              rx="1.2"
              fill={col}
              fillOpacity={isLastKnown ? '0.62' : '0.32'}
            />
          </g>
        )
      })}

      {/* Animated Sequential Reveal of 10 After Bars */}
      {geo.visibleAfter.map((bar, i) => {
        const cx = geo.xAfter(i)
        const isBull = bar.close >= bar.open
        const col = isBull ? '#34D399' : '#FB7185'
        const yHigh = geo.yPrice(bar.high)
        const yLow = geo.yPrice(bar.low)
        const yTop = geo.yPrice(Math.max(bar.open, bar.close))
        const yBot = geo.yPrice(Math.min(bar.open, bar.close))
        const bodyH = Math.max(2, yBot - yTop)
        const volBarH = Math.max(2, (bar.volume / geo.maxVol) * geo.volH)

        return (
          <g key={`after-${i}`}>
            <line
              x1={cx}
              y1={yHigh}
              x2={cx}
              y2={yLow}
              stroke={col}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <rect
              x={cx - geo.afterBodyW / 2}
              y={yTop}
              width={geo.afterBodyW}
              height={bodyH}
              rx="1.5"
              fill={col}
            />
            <rect
              x={cx - geo.afterBodyW / 2}
              y={geo.volTop + geo.volH - volBarH}
              width={geo.afterBodyW}
              height={volBarH}
              rx="1.2"
              fill={col}
              fillOpacity="0.48"
            />
          </g>
        )
      })}

      {/* Optional 20-Bar Trend Line Overlay */}
      {showSma && geo.smaPath && (
        <path
          d={geo.smaPath}
          fill="none"
          stroke="#38BDF8"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.88"
        />
      )}

      {/* Glowing Endpoint Dot once all 10 hidden bars finish revealing */}
      {guessed &&
        revealedCount >= afterBars.length &&
        geo.lastRevealedX !== null &&
        geo.lastRevealedY !== null && (
          <g>
            <circle
              cx={geo.lastRevealedX}
              cy={geo.lastRevealedY}
              r="7"
              fill={entryStroke}
              fillOpacity="0.24"
            />
            <circle
              cx={geo.lastRevealedX}
              cy={geo.lastRevealedY}
              r="3.2"
              fill={entryStroke}
              stroke="#070B14"
              strokeWidth="1.5"
            />
          </g>
        )}
    </svg>
  )
}

export function EndlessChallenge({
  stats,
  onStatsChange,
  onBackToHub,
  onOpenLiveChart,
}: EndlessChallengeProps) {
  const { formatMoney } = useCurrency()

  const [market, setMarket] = useState<LearnChallengeMarket>('all')
  const [round, setRound] = useState<LearnChallengeResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [guess, setGuess] = useState<'up' | 'down' | null>(null)
  const [revealedCount, setRevealedCount] = useState<number>(0)
  const [showSma, setShowSma] = useState<boolean>(false)

  const recentSymbolsRef = useRef<string[]>([])
  const prefetchedRef = useRef<{
    market: LearnChallengeMarket
    data: LearnChallengeResponse
  } | null>(null)
  const prefetchAbortRef = useRef<AbortController | null>(null)

  const startBackgroundPrefetch = useCallback(
    (targetMarket: LearnChallengeMarket, excludeList: string[]) => {
      if (prefetchAbortRef.current) {
        prefetchAbortRef.current.abort()
      }
      const controller = new AbortController()
      prefetchAbortRef.current = controller
      prefetchedRef.current = null

      fetchLearnChallenge(targetMarket, excludeList, controller.signal)
        .then((nextRound) => {
          if (controller.signal.aborted) return
          prefetchedRef.current = { market: targetMarket, data: nextRound }
        })
        .catch(() => {
          // silent background prefetch failure
        })
    },
    [],
  )

  const loadRound = useCallback(
    (targetMarket: LearnChallengeMarket, allowPrefetch: boolean) => {
      setError(null)
      setGuess(null)
      setRevealedCount(0)

      if (
        allowPrefetch &&
        prefetchedRef.current &&
        prefetchedRef.current.market === targetMarket
      ) {
        const ready = prefetchedRef.current.data
        prefetchedRef.current = null
        setRound(ready)
        setLoading(false)
        const nextExcludes = [
          ...recentSymbolsRef.current.filter((s) => s !== ready.reveal.symbol),
          ready.reveal.symbol,
        ].slice(-6)
        recentSymbolsRef.current = nextExcludes
        startBackgroundPrefetch(targetMarket, nextExcludes)
        return
      }

      setLoading(true)
      const controller = new AbortController()
      fetchLearnChallenge(targetMarket, recentSymbolsRef.current, controller.signal)
        .then((data) => {
          setRound(data)
          setLoading(false)
          const nextExcludes = [
            ...recentSymbolsRef.current.filter((s) => s !== data.reveal.symbol),
            data.reveal.symbol,
          ].slice(-6)
          recentSymbolsRef.current = nextExcludes
          startBackgroundPrefetch(targetMarket, nextExcludes)
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load a real chart round right now.',
          )
          setLoading(false)
        })

      return () => controller.abort()
    },
    [startBackgroundPrefetch],
  )

  useEffect(() => {
    const cleanup = loadRound(market, false)
    return () => {
      if (cleanup) cleanup()
      if (prefetchAbortRef.current) {
        prefetchAbortRef.current.abort()
      }
    }
  }, [market, loadRound])

  // Sequential ~60ms/bar animation for the 10 hidden outcome bars after guessing
  useEffect(() => {
    if (!guess || !round) return
    const total = round.afterBars.length
    if (revealedCount >= total) return

    const timer = window.setInterval(() => {
      setRevealedCount((prev) => {
        if (prev + 1 >= total) {
          window.clearInterval(timer)
          return total
        }
        return prev + 1
      })
    }, 60)

    return () => window.clearInterval(timer)
  }, [guess, round, revealedCount])

  const handleGuess = useCallback(
    (choice: 'up' | 'down') => {
      if (!round || guess !== null || loading) return
      setGuess(choice)
      setRevealedCount(1)
      const isCorrect = choice === round.reveal.direction
      const updated = recordEndlessResult(isCorrect)
      onStatsChange(updated)
    },
    [round, guess, loading, onStatsChange],
  )

  const handleNext = useCallback(() => {
    loadRound(market, true)
  }, [loadRound, market])

  // Keyboard shortcuts: U/ArrowUp = Up, D/ArrowDown = Down, Enter/Space = Next
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (!round || loading) return

      if (guess === null) {
        if (e.key === 'u' || e.key === 'U' || e.key === 'ArrowUp') {
          e.preventDefault()
          handleGuess('up')
        } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowDown') {
          e.preventDefault()
          handleGuess('down')
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handleNext()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [round, loading, guess, handleGuess, handleNext])

  const accuracyPct =
    stats.totalPlayed > 0
      ? Math.round((stats.totalCorrect / stats.totalPlayed) * 100)
      : null
  const isCorrect = guess !== null && round !== null && guess === round.reveal.direction

  return (
    <div className="space-y-3">
      {/* Compact Top Bar: Back · Market Filter Pills · Live Streak Telemetry */}
      <div className="glass-card rounded-[20px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToHub}
            className="h-7 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.10] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>All Tests</span>
          </button>

          <div
            className="glass-inset inline-flex items-center gap-0.5 p-0.5 rounded-full"
            role="tablist"
            aria-label="Challenge market filter"
          >
            {MARKET_PILLS.map((pill) => {
              const active = market === pill.key
              return (
                <button
                  key={pill.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMarket(pill.key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                    active ? 'glass-pill-active' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Live Telemetry Pills */}
        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${
              stats.currentStreak >= 2
                ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1]'
            }`}
          >
            <Flame
              className={`w-3.5 h-3.5 ${
                stats.currentStreak >= 2 ? 'text-amber-400' : 'text-[#94A3B8]'
              }`}
              strokeWidth={1.75}
            />
            <span>Streak {stats.currentStreak}</span>
          </span>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-white/[0.04] border border-white/[0.08] text-[#CBD5E1]">
            Best: <strong className="text-white">{stats.bestStreak}</strong>
          </span>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-white/[0.04] border border-white/[0.08] text-[#CBD5E1]">
            {stats.totalCorrect} / {stats.totalPlayed}
            {accuracyPct !== null && (
              <span className="text-sky-300 font-semibold">({accuracyPct}%)</span>
            )}
          </span>
        </div>
      </div>

      {/* Main Blind Candlestick Card */}
      <div className="glass-card rounded-[20px] p-4 space-y-3">
        {/* Chart Top Header: Blind Badge vs Unmasked Asset + 20-Avg Trend Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/12 border border-sky-400/25 text-[11px] font-semibold text-sky-200">
              <InfinityIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Real Market Chart</span>
            </span>
            <span className="text-xs text-[#94A3B8] truncate">
              {guess === null
                ? 'Company & price hidden · Predict the next 10 sessions'
                : round
                  ? `${round.reveal.name} · ${round.reveal.displaySymbol}`
                  : ''}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowSma((v) => !v)}
            title="Toggle 20-bar average trend line"
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 border transition-all ${
              showSma
                ? 'bg-sky-400/15 border-sky-400/40 text-sky-300'
                : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Activity className="w-3 h-3" strokeWidth={1.75} />
            <span>20-Avg Trend</span>
          </button>
        </div>

        {/* SVG Viewport */}
        <div className="rounded-[16px] bg-[#070C17] border border-white/[0.07] px-2 py-2 relative min-h-[246px] sm:min-h-[284px] flex items-center justify-center">
          {loading ? (
            <div className="w-full h-[230px] sm:h-[268px] p-4 flex flex-col justify-between animate-pulse">
              <div className="flex-1 flex items-end gap-1.5 px-2">
                {[38, 52, 46, 60, 54, 68, 62, 48, 58, 74, 70, 64, 50, 56, 66, 78, 72, 62].map(
                  (hPct, idx) => (
                    <div
                      key={idx}
                      className="flex-1 rounded-sm bg-white/[0.06]"
                      style={{ height: `${hPct}%` }}
                    />
                  ),
                )}
                <div className="w-[24%] h-full rounded-xl bg-sky-500/[0.05] border border-dashed border-sky-400/15 flex items-center justify-center text-xs text-[#64748B]">
                  Loading…
                </div>
              </div>
              <div className="h-8 flex items-end gap-1.5 px-2 pt-2 border-t border-white/[0.05]">
                {Array.from({ length: 18 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex-1 rounded-sm bg-white/[0.04]"
                    style={{ height: `${25 + ((idx * 17) % 65)}%` }}
                  />
                ))}
                <div className="w-[24%]" />
              </div>
            </div>
          ) : error ? (
            <div className="text-center space-y-2.5 p-4">
              <p className="text-xs text-rose-300">{error}</p>
              <button
                type="button"
                onClick={() => loadRound(market, false)}
                className="px-4 h-8 rounded-full bg-white text-[#070B14] text-xs font-semibold hover:bg-slate-100 transition-colors"
              >
                Try Again
              </button>
            </div>
          ) : round ? (
            <BlindCandlestickSvg
              beforeBars={round.beforeBars}
              afterBars={round.afterBars}
              revealedCount={revealedCount}
              guessed={guess !== null}
              showSma={showSma}
              outcomeDirection={round.reveal.direction}
            />
          ) : null}
        </div>

        {/* BEFORE GUESSING: 3 Compact Clue Pills + Up/Down Decision Buttons */}
        {round && !loading && guess === null && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-[14px] bg-white/[0.03] border border-white/[0.07] px-3 py-2 flex items-center gap-2.5 min-w-0">
                <TrendingUp className="w-3.5 h-3.5 text-sky-400 shrink-0" strokeWidth={1.75} />
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                    Trend
                  </span>
                  <span className="text-xs font-semibold text-white truncate block">
                    {round.clues.recentTrend}
                  </span>
                </div>
              </div>

              <div className="rounded-[14px] bg-white/[0.03] border border-white/[0.07] px-3 py-2 flex items-center gap-2.5 min-w-0">
                <CandlestickChart
                  className="w-3.5 h-3.5 text-amber-300 shrink-0"
                  strokeWidth={1.75}
                />
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                    Last Candle
                  </span>
                  <span className="text-xs font-semibold text-white truncate block">
                    {round.clues.lastCandleLabel}
                  </span>
                </div>
              </div>

              <div className="rounded-[14px] bg-white/[0.03] border border-white/[0.07] px-3 py-2 flex items-center gap-2.5 min-w-0">
                <BarChart3 className="w-3.5 h-3.5 text-emerald-400 shrink-0" strokeWidth={1.75} />
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                    Volume
                  </span>
                  <span className="text-xs font-semibold text-white truncate block">
                    {round.clues.volumeSignal}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleGuess('up')}
                className="group h-12 rounded-[16px] bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/30 hover:border-emerald-400/55 text-emerald-200 hover:text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-all hover:shadow-[0_0_24px_rgba(16,185,129,0.22)] active:scale-[0.99]"
              >
                <ArrowUp className="w-4 h-4 text-emerald-400" strokeWidth={2.25} />
                <span>Went Up</span>
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-black/35 border border-white/[0.10] text-[10px] font-sans font-medium text-emerald-200/75">
                  U
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => handleGuess('down')}
                className="group h-12 rounded-[16px] bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/30 hover:border-rose-400/55 text-rose-200 hover:text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-all hover:shadow-[0_0_24px_rgba(244,63,94,0.22)] active:scale-[0.99]"
              >
                <ArrowDown className="w-4 h-4 text-rose-400" strokeWidth={2.25} />
                <span>Went Down</span>
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-black/35 border border-white/[0.10] text-[10px] font-sans font-medium text-rose-200/75">
                  D
                </kbd>
              </button>
            </div>
          </div>
        )}

        {/* AFTER GUESSING: Unmasked Real Asset Banner + Takeaway + Actions */}
        {round && !loading && guess !== null && (
          <div
            className={`rounded-[16px] p-3.5 border space-y-2.5 animate-fade-soft ${
              isCorrect
                ? 'bg-emerald-500/[0.07] border-emerald-400/30'
                : 'bg-rose-500/[0.07] border-rose-400/30'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                    isCorrect
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                  }`}
                >
                  {isCorrect ? (
                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" strokeWidth={2} />
                  )}
                  <span>{isCorrect ? 'Correct!' : 'Missed'}</span>
                </span>

                <span className="font-display text-sm sm:text-base font-bold text-white truncate">
                  {round.reveal.name} · {round.reveal.displaySymbol}
                </span>

                {round.reveal.isDelayed30d && (
                  <span
                    title={INDIA_LAG_TOOLTIP}
                    className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 cursor-help"
                  >
                    India · 30d lag
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="text-[#94A3B8]">
                  {formatIsoDateShort(round.reveal.splitDate, true)} →{' '}
                  {formatIsoDateShort(round.reveal.endDate, true)}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold ${
                    round.reveal.returnPct >= 0
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {formatPct(round.reveal.returnPct, 2)}
                </span>
                <span className="text-[#CBD5E1] font-medium">
                  {formatMoney(round.reveal.realEntryPrice, round.reveal.nativeCurrency, {
                    kind: 'price',
                  })}{' '}
                  →{' '}
                  {formatMoney(round.reveal.realExitPrice, round.reveal.nativeCurrency, {
                    kind: 'price',
                  })}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#E2E8F0] leading-relaxed">
              {round.reveal.takeaway}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenLiveChart(round.reveal.symbol)}
                className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <span>Open Live Chart</span>
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="h-9 px-5 rounded-full bg-white hover:bg-slate-100 text-[#070B14] text-xs font-bold inline-flex items-center gap-2 transition-colors"
              >
                <span>Next Random Chart</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.25} />
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-black/10 text-[10px] font-sans font-semibold text-[#070B14]/70">
                  Enter
                </kbd>
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="text-center text-[11px] text-[#64748B]">
        Real historical candles normalized for blind chart-reading practice — past moves never
        guarantee future results.
      </p>
    </div>
  )
}
