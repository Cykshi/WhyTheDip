import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Newspaper,
  Sparkles,
  Zap,
} from 'lucide-react'
import {
  fetchCatalyst,
  formatCandleTimestamp,
  formatPct,
  formatVolume,
} from '../api/client'
import { useCurrency } from '../context/CurrencyContext'
import { formatIsoDateShort, unixSecondsToIsoDate } from '../storage/practiceWallet'
import { formatShortDate as formatLagShortDate } from '../utils/dateLabels'
import type {
  AssetType,
  CandleData,
  CatalystMatchLevel,
  CatalystResponse,
  IntervalKey,
} from '../types'

interface CandleXRayProps {
  symbol: string
  displaySymbol?: string
  displayName?: string
  assetType?: AssetType | string
  candle: CandleData
  isLatestBar: boolean
  interval: IntervalKey
  currency: string
  anomalies: CandleData[]
  onSelectCandle: (candle: CandleData) => void
  onOpenSimulator: () => void
}

function friendlyPatternTitle(pattern: string, direction: CandleData['direction']): string {
  if (pattern.includes('Marubozu')) {
    return direction === 'bearish' ? 'Heavy Selling Wave' : 'Strong Buying Push'
  }
  if (pattern.includes('Hammer')) return 'Dip Bought Right Back'
  if (pattern.includes('Shooting Star')) return 'Rally Pushed Back'
  if (pattern.includes('Doji')) return 'Tug-of-War Tie'
  if (pattern.includes('Spinning Top')) return 'Back-and-Forth Session'
  if (pattern.includes('Heavy Sell-Off')) return 'Sharp Sell-Off'
  if (pattern.includes('Standard')) {
    return direction === 'bullish'
      ? 'Steady Green Session'
      : direction === 'bearish'
        ? 'Steady Red Session'
        : 'Quiet Flat Session'
  }
  return pattern
}

function deriveStoryBullets(candle: CandleData): {
  label: string
  text: string
  dot: string
}[] {
  const { direction, bodyRatio, upperWickRatio, lowerWickRatio, volumeRatio } = candle

  let controlText = 'Buyers and sellers were fairly evenly matched.'
  if (bodyRatio <= 0.14) {
    controlText = 'Price finished close to where it opened — neither side won.'
  } else if (direction === 'bullish') {
    controlText =
      bodyRatio >= 0.65
        ? 'Buyers stayed firmly in charge from open to close.'
        : 'Buyers had the upper hand and pushed price higher.'
  } else if (direction === 'bearish') {
    controlText =
      bodyRatio >= 0.65
        ? 'Sellers dominated the session and closed near the low.'
        : 'Sellers leaned on price and pulled it lower.'
  }

  let wickText = 'Very little back-and-forth outside the main move.'
  if (lowerWickRatio >= 0.4 && upperWickRatio < 0.25) {
    wickText = 'Price dipped sharply earlier, then buyers stepped in to lift it back up.'
  } else if (upperWickRatio >= 0.4 && lowerWickRatio < 0.25) {
    wickText = 'Price tried to climb higher, but sellers pushed it back down.'
  } else if (upperWickRatio >= 0.25 && lowerWickRatio >= 0.25) {
    wickText = 'Price swung both ways before settling in the middle.'
  } else if (lowerWickRatio > upperWickRatio + 0.12) {
    wickText = 'Buyers quietly stepped in on the dips.'
  } else if (upperWickRatio > lowerWickRatio + 0.12) {
    wickText = 'Some profit-taking showed up near the highs.'
  }

  let volText = `Normal crowd activity (${volumeRatio.toFixed(1)}× typical volume).`
  if (volumeRatio >= 2.2) {
    volText = `Very busy session (${volumeRatio.toFixed(1)}× usual volume) — strong crowd conviction.`
  } else if (volumeRatio >= 1.4) {
    volText = `Busier than usual (${volumeRatio.toFixed(1)}× average trading activity).`
  } else if (volumeRatio < 0.75) {
    volText = `Quiet trading (${volumeRatio.toFixed(1)}× usual volume) — thinner conviction.`
  }

  return [
    {
      label: 'Who led',
      text: controlText,
      dot:
        direction === 'bullish'
          ? 'bg-emerald-400'
          : direction === 'bearish'
            ? 'bg-rose-400'
            : 'bg-slate-400',
    },
    {
      label: 'Pushback',
      text: wickText,
      dot: 'bg-sky-400',
    },
    {
      label: 'Crowd size',
      text: volText,
      dot: volumeRatio >= 2.0 ? 'bg-amber-400' : 'bg-indigo-400',
    },
  ]
}

function getConfidencePillStyle(level: CatalystMatchLevel): {
  label: string
  cls: string
  showSparkle: boolean
} {
  switch (level) {
    case 'event':
      return {
        label: 'Earnings / Event',
        cls: 'bg-amber-400/15 border-amber-400/35 text-amber-200',
        showSparkle: true,
      }
    case 'news':
      return {
        label: 'Date-Matched News',
        cls: 'bg-sky-500/15 border-sky-400/35 text-sky-200',
        showSparkle: false,
      }
    case 'market':
      return {
        label: 'Market-Wide Move',
        cls: 'bg-violet-500/15 border-violet-400/35 text-violet-200',
        showSparkle: false,
      }
    default:
      return {
        label: 'Normal Noise',
        cls: 'bg-white/[0.06] border-white/[0.10] text-[#94A3B8]',
        showSparkle: false,
      }
  }
}

function WhatHappenedCard({
  symbol,
  displaySymbol,
  displayName,
  assetType,
  candle,
  interval,
}: {
  symbol: string
  displaySymbol: string
  displayName?: string
  assetType?: AssetType | string
  candle: CandleData
  interval: IntervalKey
}) {
  const [catalyst, setCatalyst] = useState<CatalystResponse | null>(null)
  const [loading, setLoading] = useState(true)

  const candleIsoDate = unixSecondsToIsoDate(candle.time)
  const fullDateLabel = formatIsoDateShort(candleIsoDate, true)
  const shortDateLabel = formatLagShortDate(candleIsoDate)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)

    fetchCatalyst(
      {
        symbol,
        date: candleIsoDate,
        timestamp: candle.time,
        interval,
        changePct: candle.pctChange,
        volumeRatio: candle.volumeRatio,
        name: displayName,
        assetType,
      },
      controller.signal,
    )
      .then((res) => {
        setCatalyst(res)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setCatalyst(null)
        setLoading(false)
      })

    return () => controller.abort()
  }, [
    symbol,
    candleIsoDate,
    candle.time,
    candle.pctChange,
    candle.volumeRatio,
    interval,
    displayName,
    assetType,
  ])

  const pill = catalyst ? getConfidencePillStyle(catalyst.matchLevel) : null
  const bench = catalyst?.benchmarkContext ?? null

  return (
    <div className="rounded-[16px] bg-white/[0.035] border border-white/[0.09] p-3.5 space-y-3">
      {/* 1. Header Row: Clicked Date + Colored Confidence Pill */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <Newspaper className="w-3.5 h-3.5 text-sky-400 shrink-0" strokeWidth={1.75} />
          <span className="font-display text-xs font-bold text-white truncate">
            {catalyst?.dateFormatted || fullDateLabel}
          </span>
        </div>

        {loading ? (
          <span className="h-5 w-28 rounded-full bg-white/[0.08] animate-pulse" />
        ) : pill ? (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${pill.cls}`}
          >
            {pill.showSparkle && <Sparkles className="w-2.5 h-2.5" strokeWidth={2} />}
            <span>{pill.label}</span>
          </span>
        ) : null}
      </div>

      {/* Loading Skeleton Shimmer (never blocks Candle Anatomy below) */}
      {loading ? (
        <div className="space-y-2.5 animate-pulse">
          <div className="h-3.5 w-11/12 rounded-full bg-white/[0.07]" />
          <div className="h-3.5 w-4/5 rounded-full bg-white/[0.05]" />
          <div className="h-7 w-full rounded-xl bg-white/[0.04]" />
          <div className="h-12 w-full rounded-xl bg-white/[0.03]" />
        </div>
      ) : catalyst ? (
        <>
          {/* 2. Corporate Event Banner (Earnings / Split / Dividend) */}
          {catalyst.event && (
            <div className="rounded-xl bg-amber-400/12 border border-amber-400/30 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" strokeWidth={2} />
                <span className="font-semibold text-amber-200 truncate">
                  {catalyst.event.label} · {catalyst.event.detail}
                </span>
              </div>
              <span className="text-[10px] text-amber-200/80 shrink-0 tabular-nums">
                {formatLagShortDate(catalyst.event.date)}
              </span>
            </div>
          )}

          {/* 3. Plain-English Verdict */}
          <p className="text-xs text-[#E2E8F0] leading-relaxed">{catalyst.summary}</p>

          {/* 4. Asset vs. Market Mini-Comparison Strip */}
          {bench && (
            <div className="rounded-xl bg-black/30 border border-white/[0.07] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-white">{displaySymbol}</span>
                <span
                  className={`font-semibold ${
                    bench.assetChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPct(bench.assetChangePct, 1)}
                </span>
                <span className="text-[#64748B]">vs</span>
                <span className="text-[#CBD5E1] font-medium">{bench.benchmarkName}</span>
                <span
                  className={`font-semibold ${
                    bench.benchmarkChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPct(bench.benchmarkChangePct, 1)}
                </span>
              </div>

              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  bench.driver === 'market'
                    ? 'bg-violet-500/15 border-violet-400/30 text-violet-200'
                    : bench.driver === 'specific'
                      ? 'bg-sky-500/15 border-sky-400/30 text-sky-200'
                      : 'bg-white/[0.05] border-white/[0.10] text-[#94A3B8]'
                }`}
              >
                {bench.driverLabel}
              </span>
            </div>
          )}

          {/* 5. Date-Stamped Headlines List */}
          <div className="pt-1 space-y-1.5">
            <span className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold block">
              Headlines around {shortDateLabel}
            </span>

            {catalyst.headlines.length > 0 ? (
              <div className="space-y-1.5">
                {catalyst.headlines.slice(0, 4).map((item, idx) => {
                  const pubShort = item.publishedDate
                    ? formatLagShortDate(item.publishedDate)
                    : formatLagShortDate(unixSecondsToIsoDate(item.publishedAt))
                  const sourceLabel = item.source || item.publisher || 'News'
                  return (
                    <a
                      key={`${item.url}-${idx}`}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start justify-between gap-2.5 p-2.5 rounded-[12px] bg-white/[0.025] hover:bg-white/[0.06] border border-white/[0.06] hover:border-white/[0.14] transition-all group"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[#E2E8F0] group-hover:text-white leading-snug line-clamp-2">
                          {item.title}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <span className="text-[10px] font-medium text-[#94A3B8] truncate">
                            {sourceLabel}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/[0.06] text-[#CBD5E1] shrink-0 tabular-nums">
                            {pubShort}
                          </span>
                        </div>
                      </div>
                      <ExternalLink
                        className="w-3.5 h-3.5 text-[#64748B] group-hover:text-sky-400 shrink-0 mt-0.5 transition-colors"
                        strokeWidth={1.75}
                      />
                    </a>
                  )
                })}
              </div>
            ) : catalyst.newsDegraded ? (
              <div className="rounded-xl bg-amber-500/[0.08] border border-amber-400/25 px-3 py-2 text-[11px] text-amber-100/90 leading-relaxed">
                News feed is temporarily slow or unreachable — showing corporate events and
                market context instead.
              </div>
            ) : (
              <p className="text-[11px] text-[#64748B] leading-relaxed">
                No major news headlines matched {shortDateLabel} (±2 days).
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="text-xs text-[#64748B]">
          No major news headlines matched {shortDateLabel} (±2 days).
        </p>
      )}
    </div>
  )
}

function CandleVisualHero({ candle }: { candle: CandleData }) {
  const isBull = candle.direction === 'bullish'
  const isBear = candle.direction === 'bearish'
  const mainColor = isBull ? '#10B981' : isBear ? '#F43F5E' : '#94A3B8'
  const glowColor = isBull
    ? 'rgba(16, 185, 129, 0.35)'
    : isBear
      ? 'rgba(244, 63, 94, 0.35)'
      : 'rgba(148, 163, 184, 0.25)'

  const totalHeight = 96
  const topPad = 10
  const bodyPct = Math.round(candle.bodyRatio * 100)
  const upperPct = Math.round(candle.upperWickRatio * 100)
  const lowerPct = Math.round(candle.lowerWickRatio * 100)
  const volFillPct = Math.min(100, Math.round((candle.volumeRatio / 3) * 100))

  const rawUpper = candle.upperWickRatio * totalHeight
  const rawBody = Math.max(6, candle.bodyRatio * totalHeight)
  const rawLower = candle.lowerWickRatio * totalHeight
  const scale = totalHeight / (rawUpper + rawBody + rawLower || 1)

  const upperH = rawUpper * scale
  const bodyH = Math.max(6, rawBody * scale)
  const lowerH = rawLower * scale

  const yHigh = topPad
  const yBodyTop = yHigh + upperH
  const yBodyBottom = yBodyTop + bodyH
  const yLow = yBodyBottom + lowerH

  return (
    <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-4 flex items-center gap-4">
      <svg
        width="54"
        height="116"
        viewBox="0 0 54 116"
        className="shrink-0 overflow-visible"
        aria-label="Visual candle breakdown"
      >
        <defs>
          <filter id="candleGlowSoft" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor={glowColor} />
          </filter>
        </defs>
        <line
          x1="8"
          y1={yHigh}
          x2="46"
          y2={yHigh}
          stroke="rgba(255, 255, 255, 0.12)"
          strokeDasharray="2 3"
        />
        <line
          x1="8"
          y1={yLow}
          x2="46"
          y2={yLow}
          stroke="rgba(255, 255, 255, 0.12)"
          strokeDasharray="2 3"
        />
        <line
          x1="27"
          y1={yHigh}
          x2="27"
          y2={yBodyTop}
          stroke={mainColor}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <line
          x1="27"
          y1={yBodyBottom}
          x2="27"
          y2={yLow}
          stroke={mainColor}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <rect
          x="16"
          y={yBodyTop}
          width="22"
          height={bodyH}
          rx="4"
          fill={mainColor}
          filter="url(#candleGlowSoft)"
        />
      </svg>

      {/* Smooth Rounded Pill Progress Bars */}
      <div className="flex-1 space-y-3 min-w-0">
        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-[#94A3B8]">
              {isBull ? 'Buyer Control' : isBear ? 'Seller Control' : 'Balance'}
            </span>
            <span
              className={`font-semibold tabular-nums ${
                isBull ? 'text-emerald-400' : isBear ? 'text-rose-400' : 'text-slate-300'
              }`}
            >
              {bodyPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isBull ? 'bg-emerald-400' : isBear ? 'bg-rose-400' : 'bg-slate-400'
              }`}
              style={{ width: `${Math.max(6, bodyPct)}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-[#94A3B8]">Trading Activity</span>
            <span
              className={`font-semibold tabular-nums ${
                candle.volumeRatio >= 2.0 ? 'text-amber-300' : 'text-white'
              }`}
            >
              {candle.volumeRatio.toFixed(1)}× normal · {formatVolume(candle.volume)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                candle.volumeRatio >= 2.0 ? 'bg-amber-400' : 'bg-sky-400'
              }`}
              style={{ width: `${Math.max(8, volFillPct)}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#64748B] pt-0.5 tabular-nums">
          <span>Top pushback {upperPct}%</span>
          <span>Bottom bounce {lowerPct}%</span>
        </div>
      </div>
    </div>
  )
}

export function CandleXRay({
  symbol,
  displaySymbol,
  displayName,
  assetType,
  candle,
  isLatestBar,
  interval,
  currency,
  anomalies,
  onSelectCandle,
  onOpenSimulator,
}: CandleXRayProps) {
  const { formatMoney } = useCurrency()
  const isBull = candle.direction === 'bullish'
  const isBear = candle.direction === 'bearish'
  const storyBullets = deriveStoryBullets(candle)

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

  return (
    <div className="space-y-4">
      {/* Timestamp Pill + Big Move Jumpers */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isLatestBar ? 'bg-emerald-400' : 'bg-sky-400'
            }`}
          />
          <span className="text-xs font-medium text-[#CBD5E1] truncate tabular-nums">
            {formatCandleTimestamp(candle.time, interval)}
          </span>
          {candle.isAnomaly && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-semibold shrink-0">
              <Zap className="w-2.5 h-2.5" strokeWidth={2} />
              Big Move
            </span>
          )}
        </div>

        {anomalies.length > 0 && (
          <div className="glass-inset inline-flex items-center p-0.5 rounded-full gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => jumpAnomaly(-1)}
              title="Previous big move"
              aria-label="Previous big move"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => jumpAnomaly(1)}
              title="Next big move"
              aria-label="Next big move"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )}
      </div>

      {/* 1. TOP "WHAT HAPPENED" CATALYST CARD (News / Corporate Event / Market Wave) */}
      <WhatHappenedCard
        symbol={symbol}
        displaySymbol={displaySymbol || symbol}
        displayName={displayName}
        assetType={assetType}
        candle={candle}
        interval={interval}
      />

      {/* 2. CANDLE ANATOMY & VOLUME CLEANLY UNDERNEATH */}
      <div className="pt-1 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            className={`font-display text-base font-bold tracking-[-0.02em] truncate ${
              isBull ? 'text-emerald-300' : isBear ? 'text-rose-300' : 'text-white'
            }`}
          >
            {friendlyPatternTitle(candle.pattern, candle.direction)}
          </h2>
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums shrink-0 ${
              candle.pctChange >= 0
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            {formatPct(candle.pctChange)}
          </span>
        </div>

        {/* Glowing Visual Candle + Pill Bars */}
        <CandleVisualHero candle={candle} />

        {/* Clean 4-Tile Rounded Open / High / Low / Close Mini-Grid */}
        <div className="grid grid-cols-2 gap-2 tabular-nums">
          {[
            { label: 'Open', val: formatMoney(candle.open, currency), cls: 'text-white' },
            { label: 'High', val: formatMoney(candle.high, currency), cls: 'text-emerald-300' },
            { label: 'Low', val: formatMoney(candle.low, currency), cls: 'text-rose-300' },
            {
              label: 'Close',
              val: formatMoney(candle.close, currency),
              cls: isBear ? 'text-rose-300' : 'text-emerald-300',
            },
          ].map((tile) => (
            <div
              key={tile.label}
              className="rounded-[14px] bg-white/[0.03] border border-white/[0.06] px-3 py-2.5"
            >
              <span className="text-[11px] text-[#64748B] block">{tile.label}</span>
              <span className={`text-sm font-semibold block truncate mt-0.5 ${tile.cls}`}>
                {tile.val}
              </span>
            </div>
          ))}
        </div>

        {/* Plain-English Story Bullets */}
        <div className="space-y-2">
          {storyBullets.map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-2.5 text-xs leading-relaxed text-[#CBD5E1]"
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${item.dot}`} />
              <p>
                <strong className="text-white font-semibold">{item.label}:</strong>{' '}
                {item.text}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 1-Click What-If CTA */}
      <button
        type="button"
        onClick={onOpenSimulator}
        className="w-full h-10 px-4 rounded-full bg-white text-[#070B14] hover:bg-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
      >
        <span>See What-If from This Day</span>
        <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </div>
  )
}
