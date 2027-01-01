import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Loader2,
  MoveVertical,
  Newspaper,
  Sparkles,
} from 'lucide-react'
import {
  fetchCatalyst,
  formatCandleTimestamp,
  formatPct,
  formatPrice,
  formatShortDate,
  formatVolume,
} from '../api/client'
import type { CandleData, CatalystResponse, IntervalKey } from '../types'

interface CandleXRayProps {
  symbol: string
  candle: CandleData
  isLatestBar: boolean
  interval: IntervalKey
  currency: string
  anomalies: CandleData[]
  onSelectCandle: (candle: CandleData) => void
  onOpenSimulator: () => void
}

function CandleMiniDiagram({ candle }: { candle: CandleData }) {
  const isBull = candle.direction === 'bullish'
  const isBear = candle.direction === 'bearish'
  const strokeColor = isBull ? '#10B981' : isBear ? '#F43F5E' : '#9CA3AF'
  const fillColor = isBull ? '#10B981' : isBear ? '#F43F5E' : '#9CA3AF'

  const totalHeight = 112
  const topPad = 10
  const upperPct = Math.round(candle.upperWickRatio * 100)
  const bodyPct = Math.round(candle.bodyRatio * 100)
  const lowerPct = Math.round(candle.lowerWickRatio * 100)

  const rawUpper = candle.upperWickRatio * totalHeight
  const rawBody = Math.max(4, candle.bodyRatio * totalHeight)
  const rawLower = candle.lowerWickRatio * totalHeight
  const sum = rawUpper + rawBody + rawLower || 1
  const scale = totalHeight / sum

  const upperH = rawUpper * scale
  const bodyH = Math.max(4, rawBody * scale)
  const lowerH = rawLower * scale

  const yHigh = topPad
  const yBodyTop = yHigh + upperH
  const yBodyBottom = yBodyTop + bodyH
  const yLow = yBodyBottom + lowerH

  const cardGlow = isBull
    ? 'surface-glow-bull'
    : isBear
      ? 'surface-glow-bear'
      : 'surface-inset'

  return (
    <div className={`${cardGlow} rounded-xl p-3 flex items-center gap-4`}>
      <svg
        width="68"
        height="132"
        viewBox="0 0 68 132"
        className="shrink-0"
        aria-label="Selected candlestick anatomy diagram"
      >
        <line
          x1="10"
          y1={yHigh}
          x2="58"
          y2={yHigh}
          stroke="rgba(96, 145, 224, 0.28)"
          strokeDasharray="2 2"
        />
        <line
          x1="10"
          y1={yLow}
          x2="58"
          y2={yLow}
          stroke="rgba(96, 145, 224, 0.28)"
          strokeDasharray="2 2"
        />
        <line
          x1="34"
          y1={yHigh}
          x2="34"
          y2={yBodyTop}
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <line
          x1="34"
          y1={yBodyBottom}
          x2="34"
          y2={yLow}
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <rect
          x="20"
          y={yBodyTop}
          width="28"
          height={bodyH}
          rx="3"
          fill={fillColor}
          fillOpacity={isBull || isBear ? 0.92 : 0.72}
          stroke={strokeColor}
          strokeWidth="1.2"
        />
      </svg>

      <div className="flex-1 space-y-2.5 min-w-0">
        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <span className="text-[#8DA2C0]">Upper Wick</span>
            <span className="font-num text-[#E6EEF9]">{upperPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-[#091122] border border-blue-400/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-300/70 transition-all duration-300"
              style={{ width: `${Math.max(2, upperPct)}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <span className="text-[#8DA2C0]">Real Body</span>
            <span
              className={`font-num font-semibold ${
                isBull ? 'text-[#10B981]' : isBear ? 'text-[#F43F5E]' : 'text-[#8DA2C0]'
              }`}
            >
              {bodyPct}%
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#091122] border border-blue-400/15 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isBull ? 'bg-[#10B981]' : isBear ? 'bg-[#F43F5E]' : 'bg-slate-400'
              }`}
              style={{ width: `${Math.max(2, bodyPct)}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <span className="text-[#8DA2C0]">Lower Wick</span>
            <span className="font-num text-[#E6EEF9]">{lowerPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-[#091122] border border-blue-400/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-300/70 transition-all duration-300"
              style={{ width: `${Math.max(2, lowerPct)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

function CatalystContextCard({
  symbol,
  candle,
  interval,
}: {
  symbol: string
  candle: CandleData
  interval: IntervalKey
}) {
  const [catalyst, setCatalyst] = useState<CatalystResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setCatalyst(null)
    setLoading(true)
    setError(null)

    fetchCatalyst(symbol, candle.time, interval, controller.signal)
      .then((res) => {
        setCatalyst(res)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof Error ? err.message : 'Catalyst lookup failed')
        setLoading(false)
      })

    return () => controller.abort()
  }, [symbol, candle.time, interval])

  const tierTone =
    catalyst?.tier === 'earnings' || candle.isAnomaly
      ? 'surface-glow-amber'
      : catalyst?.tier === 'news'
        ? 'surface-inset border-sky-400/35'
        : 'surface-inset'

  const contextBadgeTone =
    catalyst?.contextBadge === 'Broad Market Pullback'
      ? 'bg-rose-500/12 text-rose-300 border-rose-400/30'
      : catalyst?.contextBadge === 'Broad Market Rally'
        ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/30'
        : 'bg-amber-500/12 text-amber-300 border-amber-400/30'

  return (
    <div className={`rounded-xl p-3 space-y-2.5 ${tierTone}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Newspaper className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#E6EEF9]">
            Catalyst &amp; Market Context
          </span>
        </div>
        {catalyst?.aiSynthesized && (
          <span className="inline-flex items-center gap-1 text-[9px] font-num px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-400/30">
            <Sparkles className="w-2.5 h-2.5" />
            AI Summary
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-2 text-xs text-[#8DA2C0]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          <span>Checking earnings, benchmark &amp; verified headlines…</span>
        </div>
      ) : error ? (
        <p className="text-xs text-[#8DA2C0]">{error}</p>
      ) : catalyst ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#132340] border border-blue-400/25 text-[#E6EEF9]">
              {catalyst.label}
            </span>
            <span
              className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${contextBadgeTone}`}
            >
              {catalyst.contextBadge}
            </span>
          </div>

          {catalyst.benchmarkLabel && catalyst.benchmarkChangePct !== null && (
            <div className="flex items-center justify-between text-[11px] bg-[#070E1D]/80 border border-blue-400/15 rounded-lg px-2.5 py-1.5">
              <span className="text-[#8DA2C0]">
                Benchmark ({catalyst.benchmarkLabel})
              </span>
              <span
                className={`font-num font-semibold ${
                  catalyst.benchmarkChangePct >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                }`}
              >
                {formatPct(catalyst.benchmarkChangePct)}
              </span>
            </div>
          )}

          {catalyst.earningsEvent && (
            <div className="bg-amber-500/10 border border-amber-400/30 rounded-lg px-2.5 py-1.5 text-[11px] font-num flex flex-wrap items-center justify-between gap-1 text-amber-200">
              <span>Earnings ({catalyst.earningsEvent.date})</span>
              {catalyst.earningsEvent.epsActual !== null &&
              catalyst.earningsEvent.epsEstimate !== null ? (
                <span>
                  EPS {catalyst.earningsEvent.epsActual} vs Est{' '}
                  {catalyst.earningsEvent.epsEstimate}
                  {catalyst.earningsEvent.surprisePct !== null &&
                    ` (${formatPct(catalyst.earningsEvent.surprisePct, 1)})`}
                </span>
              ) : (
                <span>Scheduled / Reported Window</span>
              )}
            </div>
          )}

          <p className="text-xs text-[#E6EEF9] leading-relaxed">{catalyst.summary}</p>

          {catalyst.headlines.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-blue-400/15">
              <p className="text-[10px] uppercase tracking-wider text-[#6F86AA]">
                Verified Headlines (±2D Window)
              </p>
              {catalyst.headlines.map((item, idx) => (
                <a
                  key={`${item.url}-${idx}`}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="interactive-lift block rounded-lg bg-[#081020]/90 hover:bg-[#132340] border border-blue-400/15 hover:border-sky-400/35 px-2.5 py-2 group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] text-[#E6EEF9] group-hover:text-white leading-snug line-clamp-2">
                      {item.title}
                    </span>
                    <ExternalLink className="w-3 h-3 text-[#6F86AA] group-hover:text-sky-300 shrink-0 mt-0.5" />
                  </div>
                  <div className="flex items-center justify-between mt-1 text-[10px] text-[#6F86AA] font-num">
                    <span className="truncate">{item.publisher}</span>
                    <span>{formatShortDate(item.publishedAt, '1d')}</span>
                  </div>
                </a>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  )
}

export function CandleXRay({
  symbol,
  candle,
  isLatestBar,
  interval,
  currency,
  anomalies,
  onSelectCandle,
  onOpenSimulator,
}: CandleXRayProps) {
  const isBull = candle.direction === 'bullish'
  const isBear = candle.direction === 'bearish'

  const jumpAnomaly = (dir: -1 | 1) => {
    if (anomalies.length === 0) return
    if (dir === -1) {
      const prev = [...anomalies].reverse().find((a) => a.time < candle.time)
      onSelectCandle(prev ?? anomalies[anomalies.length - 1])
    } else {
      const next = anomalies.find((a) => a.time > candle.time)
      onSelectCandle(next ?? anomalies[0])
    }
  }

  const bulletMeta = [
    { label: 'Body · Control', icon: Layers },
    { label: 'Wicks · Pushback', icon: MoveVertical },
    { label: 'Volume · Conviction', icon: BarChart3 },
  ]

  return (
    <div className="space-y-4">
      {/* Prominent SELECTED BAR Header Badge + Latest vs Historical Tag */}
      <div className="surface-inset rounded-xl p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <CalendarClock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="font-num text-[11px] font-bold tracking-wide text-[#E6EEF9] truncate">
              SELECTED BAR: {formatCandleTimestamp(candle.time, interval)}
            </span>
          </div>
          <span
            className={`shrink-0 text-[10px] font-num font-semibold px-2 py-0.5 rounded-full border ${
              isLatestBar
                ? 'bg-emerald-500/12 text-[#10B981] border-emerald-400/30'
                : 'bg-amber-500/12 text-amber-300 border-amber-400/30'
            }`}
          >
            {isLatestBar ? 'Latest Bar' : 'Historical Bar'}
          </span>
        </div>

        {anomalies.length > 0 && (
          <div className="flex items-center justify-between pt-1.5 border-t border-blue-400/15">
            <span className="text-[10px] text-[#6F86AA]">
              Jump between {anomalies.length} unusual bars:
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => jumpAnomaly(-1)}
                title="Jump to previous anomaly bar"
                className="interactive-lift px-2 py-0.5 rounded-md bg-[#11203B] border border-blue-400/20 hover:border-amber-400/45 text-[10px] text-[#8DA2C0] hover:text-amber-300 inline-flex items-center gap-0.5"
              >
                <ChevronLeft className="w-3 h-3" />
                Prev Dip
              </button>
              <button
                type="button"
                onClick={() => jumpAnomaly(1)}
                title="Jump to next anomaly bar"
                className="interactive-lift px-2 py-0.5 rounded-md bg-[#11203B] border border-blue-400/20 hover:border-amber-400/45 text-[10px] text-[#8DA2C0] hover:text-amber-300 inline-flex items-center gap-0.5"
              >
                Next
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pattern Badge + % Move */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
            isBull
              ? 'bg-emerald-500/12 text-[#10B981] border-emerald-400/30'
              : isBear
                ? 'bg-rose-500/12 text-[#F43F5E] border-rose-400/30'
                : 'bg-slate-500/12 text-slate-300 border-blue-400/25'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isBull ? 'bg-[#10B981]' : isBear ? 'bg-[#F43F5E]' : 'bg-slate-400'
            }`}
          />
          {candle.pattern}
        </span>

        <span
          className={`font-num text-sm font-bold ${
            candle.pctChange >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
          }`}
        >
          {formatPct(candle.pctChange)}
        </span>
      </div>

      {/* Milestone 2 Live Catalyst & Market Context Card */}
      <CatalystContextCard symbol={symbol} candle={candle} interval={interval} />

      {/* O / H / L / C Grid */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: 'Bar Open', value: formatPrice(candle.open, currency) },
          { label: 'Bar High', value: formatPrice(candle.high, currency) },
          { label: 'Bar Low', value: formatPrice(candle.low, currency) },
          { label: 'Bar Close', value: formatPrice(candle.close, currency) },
        ].map((item) => (
          <div
            key={item.label}
            className="surface-inset rounded-lg px-3 py-2 flex items-center justify-between"
          >
            <span className="text-[11px] text-[#8DA2C0]">{item.label}</span>
            <span className="font-num text-xs font-semibold text-[#E6EEF9]">
              {item.value}
            </span>
          </div>
        ))}
      </div>

      {/* Volume Multiple & Z-Score Stats */}
      <div className="grid grid-cols-2 gap-2">
        <div className="surface-inset rounded-lg px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-[#6F86AA]">
            Volume Multiple
          </p>
          <div className="flex items-baseline justify-between mt-0.5">
            <span
              className={`font-num text-sm font-bold ${
                candle.volumeRatio >= 2.0 ? 'text-amber-400' : 'text-[#E6EEF9]'
              }`}
            >
              {candle.volumeRatio.toFixed(2)}× avg
            </span>
            <span className="font-num text-[11px] text-[#8DA2C0]">
              {formatVolume(candle.volume)}
            </span>
          </div>
        </div>

        <div className="surface-inset rounded-lg px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-[#6F86AA]">
            20-Bar Return Z-Score
          </p>
          <div className="flex items-baseline justify-between mt-0.5">
            <span
              className={`font-num text-sm font-bold ${
                Math.abs(candle.zScore) >= 2.0 ? 'text-amber-400' : 'text-[#E6EEF9]'
              }`}
            >
              {candle.zScore >= 0 ? '+' : ''}
              {candle.zScore.toFixed(2)}σ
            </span>
            <span className="text-[10px] text-[#8DA2C0]">
              {Math.abs(candle.zScore) >= 2.0 ? 'Outlier' : 'Normal'}
            </span>
          </div>
        </div>
      </div>

      {/* Proportional Mini-Diagram */}
      <div>
        <p className="text-[10px] uppercase tracking-wider text-[#6F86AA] mb-1.5">
          Candle Anatomy Proportion
        </p>
        <CandleMiniDiagram candle={candle} />
      </div>

      {/* 3 Plain-English Explanations */}
      <div className="space-y-2">
        <p className="text-[10px] uppercase tracking-wider text-[#6F86AA]">
          Plain-English Breakdown
        </p>
        {candle.explanation.slice(0, 3).map((text, idx) => {
          const meta = bulletMeta[idx] ?? bulletMeta[0]
          const Icon = meta.icon
          return (
            <div
              key={idx}
              className="surface-inset rounded-xl p-3 flex items-start gap-2.5"
            >
              <div className="w-6 h-6 rounded-md bg-[#132340] border border-blue-400/20 flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-3.5 h-3.5 text-sky-300" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8DA2C0] mb-0.5">
                  {meta.label}
                </p>
                <p className="text-xs text-[#E6EEF9] leading-relaxed">{text}</p>
              </div>
            </div>
          )
        })}
      </div>

      {/* Shortcut to What-If Simulator */}
      <button
        type="button"
        onClick={onOpenSimulator}
        className="surface-pill-active interactive-lift w-full py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
      >
        <span>Simulate buying on this candle</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
