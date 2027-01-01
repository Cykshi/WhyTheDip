import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Eye, EyeOff } from 'lucide-react'
import {
  formatCandleTimestamp,
  formatPct,
  formatShares,
  formatShortDate,
  runWhatIf,
} from '../api/client'
import {
  formatValueInCurrency,
  getCurrencyMeta,
  useCurrency,
} from '../context/CurrencyContext'
import { getAssetQuantityUnit } from '../storage/practiceWallet'
import {
  formatShortDate as formatLagShortDate,
  formatUnixToIsoDate,
  isIndiaDelayed,
} from '../utils/dateLabels'
import type {
  CandleData,
  CurrencyCode,
  EquityPoint,
  IntervalKey,
  RangeKey,
  WhatIfResponse,
} from '../types'

interface WhatIfSimulatorProps {
  symbol: string
  interval: IntervalKey
  activeRange?: RangeKey | null
  currency: string
  asOfDate?: string | null
  isDelayed30d?: boolean
  entryCandle: CandleData
  amountInput: string
  onAmountInputChange: (val: string) => void
  showPriceLine: boolean
  onTogglePriceLine: (visible: boolean) => void
}

function EquityCurveChart({
  curve,
  initialAmount,
  displayCode,
  interval,
  peakDate,
  worstDate,
}: {
  curve: EquityPoint[]
  initialAmount: number
  displayCode: CurrencyCode
  interval: IntervalKey
  peakDate: number
  worstDate: number
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const layout = useMemo(() => {
    const w = 320
    const h = 116
    const padX = 6
    const padY = 12
    if (curve.length === 0) return null

    const values = curve.map((p) => p.value).concat(initialAmount)
    const minV = Math.min(...values)
    const maxV = Math.max(...values)
    const span = maxV - minV || Math.max(1, initialAmount * 0.05)

    const xAt = (i: number) =>
      curve.length === 1
        ? w / 2
        : padX + (i / (curve.length - 1)) * (w - padX * 2)
    const yAt = (v: number) => padY + ((maxV - v) / span) * (h - padY * 2)

    const pts = curve.map((p, i) => ({
      x: xAt(i),
      y: yAt(p.value),
      ...p,
    }))

    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')

    const baselineY = yAt(initialAmount)
    const areaPath =
      pts.length > 1
        ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${(h - padY).toFixed(1)} L${pts[0].x.toFixed(1)},${(h - padY).toFixed(1)} Z`
        : ''

    const peakPt = pts.find((p) => p.time === peakDate) ?? null
    const worstPt = pts.find((p) => p.time === worstDate) ?? null
    const lastVal = curve[curve.length - 1].value
    const isProfit = lastVal >= initialAmount

    return {
      w,
      h,
      pts,
      linePath,
      areaPath,
      baselineY,
      peakPt,
      worstPt,
      isProfit,
    }
  }, [curve, initialAmount, peakDate, worstDate])

  if (!layout) return null

  const activePoint =
    hoverIdx !== null && layout.pts[hoverIdx] ? layout.pts[hoverIdx] : null
  const stroke = layout.isProfit ? '#34D399' : '#FB7185'

  return (
    <div className="rounded-[18px] bg-white/[0.025] border border-white/[0.07] p-3.5">
      <div className="flex items-center justify-between mb-2 min-h-[18px] text-xs">
        <span className="text-[#94A3B8]">Your Balance Over Time</span>
        {activePoint ? (
          <span className="text-white font-semibold tabular-nums">
            {formatShortDate(activePoint.time, interval)} ·{' '}
            {formatValueInCurrency(activePoint.value, displayCode, { kind: 'amount' })}
          </span>
        ) : (
          <span className="text-[#64748B] tabular-nums">
            Started with {formatValueInCurrency(initialAmount, displayCode, { kind: 'amount' })}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${layout.w} ${layout.h}`}
        className="w-full h-28 overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const relX = (e.clientX - rect.left) / rect.width
          const idx = Math.round(relX * (layout.pts.length - 1))
          setHoverIdx(Math.max(0, Math.min(layout.pts.length - 1, idx)))
        }}
      >
        <defs>
          <linearGradient id="equityGradGlass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.00" />
          </linearGradient>
        </defs>

        <line
          x1="6"
          y1={layout.baselineY}
          x2={layout.w - 6}
          y2={layout.baselineY}
          stroke="rgba(255, 255, 255, 0.16)"
          strokeDasharray="3 4"
          strokeWidth="1"
        />

        {layout.areaPath && <path d={layout.areaPath} fill="url(#equityGradGlass)" />}

        {layout.pts.length > 1 ? (
          <path
            d={layout.linePath}
            fill="none"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : (
          <circle cx={layout.pts[0].x} cy={layout.pts[0].y} r="3.5" fill={stroke} />
        )}

        {layout.peakPt && layout.pts.length > 1 && (
          <circle cx={layout.peakPt.x} cy={layout.peakPt.y} r="3.5" fill="#34D399" />
        )}
        {layout.worstPt && layout.pts.length > 1 && (
          <circle cx={layout.worstPt.x} cy={layout.worstPt.y} r="3.5" fill="#FB7185" />
        )}

        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1="4"
              x2={activePoint.x}
              y2={layout.h - 4}
              stroke="rgba(56, 189, 248, 0.45)"
              strokeDasharray="2 3"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill="#FFFFFF"
              stroke={stroke}
              strokeWidth="2"
            />
          </>
        )}
      </svg>
    </div>
  )
}

export function WhatIfSimulator({
  symbol,
  interval,
  activeRange,
  currency,
  asOfDate,
  isDelayed30d,
  entryCandle,
  amountInput,
  onAmountInputChange,
  showPriceLine,
  onTogglePriceLine,
}: WhatIfSimulatorProps) {
  const {
    formatMoney,
    getConversionFactor,
    getEffectiveCurrency,
    getWhatIfPresets,
  } = useCurrency()

  const displayCode = getEffectiveCurrency(currency)
  const displayMeta = getCurrencyMeta(displayCode)
  const fxFactor = getConversionFactor(currency, displayCode)

  const presets = useMemo(
    () => getWhatIfPresets(displayCode),
    [displayCode, getWhatIfPresets],
  )

  const sliderMin = presets[0] ?? 10
  const sliderMax = (presets[presets.length - 1] ?? 1000) * 2
  const sliderStep = Math.max(1, Math.round(sliderMin / 2))

  const [lastDisplayCode, setLastDisplayCode] = useState<CurrencyCode>(displayCode)
  useEffect(() => {
    if (lastDisplayCode !== displayCode) {
      setLastDisplayCode(displayCode)
      const nextDefault = presets[1] ?? presets[0] ?? 50
      onAmountInputChange(String(nextDefault))
    }
  }, [displayCode, lastDisplayCode, presets, onAmountInputChange])

  const [result, setResult] = useState<WhatIfResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const numericAmount = Number(amountInput)

  useEffect(() => {
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter an amount greater than 0')
      setResult(null)
      return
    }

    const nativeAmount = fxFactor > 0 ? numericAmount / fxFactor : numericAmount

    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError(null)
      runWhatIf(
        {
          symbol,
          interval,
          range: activeRange ?? undefined,
          entryTime: entryCandle.time,
          amount: nativeAmount,
        },
        controller.signal,
      )
        .then((res) => {
          setResult(res)
          setLoading(false)
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          setError(err instanceof Error ? err.message : 'Simulation failed')
          setLoading(false)
        })
    }, 180)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [symbol, interval, activeRange, entryCandle.time, numericAmount, fxFactor])

  const isProfit = (result?.profitLoss ?? 0) >= 0
  const isDelayed = isIndiaDelayed(symbol, isDelayed30d, result?.assetType)
  const resolvedAsOfShort = formatLagShortDate(
    asOfDate ?? (result ? formatUnixToIsoDate(result.currentTime) : null),
  )

  const convertedCurve = useMemo(() => {
    if (!result) return []
    return result.equityCurve.map((pt) => ({
      time: pt.time,
      value: pt.value * fxFactor,
    }))
  }, [result, fxFactor])

  const formatPresetChip = (preset: number) => {
    if (preset >= 1_000_000) return `${displayMeta.symbol}${preset / 1_000_000}M`
    if (preset >= 10_000) return `${displayMeta.symbol}${preset / 1_000}K`
    return `${displayMeta.symbol}${preset.toLocaleString(displayCode === 'INR' ? 'en-IN' : 'en-US')}`
  }

  const clampedSliderVal = Number.isFinite(numericAmount)
    ? Math.min(sliderMax, Math.max(sliderMin, numericAmount))
    : sliderMin

  return (
    <div className="space-y-4">
      {/* Entry Point Card + Chart Line Toggle */}
      <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[11px] text-[#94A3B8] block truncate">
            If you bought on {formatCandleTimestamp(entryCandle.time, interval)}
          </span>
          <span className="text-sm font-semibold text-amber-300 tabular-nums block mt-0.5">
            at {formatMoney(entryCandle.close, currency)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onTogglePriceLine(!showPriceLine)}
          title={showPriceLine ? 'Hide entry line on chart' : 'Show entry line on chart'}
          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
            showPriceLine
              ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
              : 'bg-white/[0.04] border-white/[0.08] text-[#94A3B8] hover:text-white'
          }`}
        >
          {showPriceLine ? (
            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
          ) : (
            <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {/* Amount Picker: Quick Preset Pills + Interactive Slider + Custom Input */}
      <div className="space-y-2.5">
        <div className="glass-inset grid grid-cols-4 gap-1 p-1 rounded-full">
          {presets.map((preset) => {
            const active = numericAmount === preset
            return (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  onAmountInputChange(String(preset))
                  onTogglePriceLine(true)
                }}
                className={`h-7 rounded-full text-xs tabular-nums transition-all ${
                  active
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {formatPresetChip(preset)}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-3">
          <input
            type="range"
            min={sliderMin}
            max={sliderMax}
            step={sliderStep}
            value={clampedSliderVal}
            onChange={(e) => {
              onAmountInputChange(e.target.value)
              onTogglePriceLine(true)
            }}
            aria-label="Adjust What-If amount"
            className="flex-1 accent-emerald-400 cursor-pointer h-1.5 bg-white/10 rounded-full"
          />

          <div className="inline-flex items-center bg-black/35 border border-white/[0.10] focus-within:border-white/[0.25] rounded-full px-3 h-8 w-28 shrink-0">
            <span className="text-xs text-[#64748B] mr-1">{displayMeta.symbol}</span>
            <input
              type="number"
              min="1"
              step="any"
              value={amountInput}
              onChange={(e) => {
                onAmountInputChange(e.target.value)
                onTogglePriceLine(true)
              }}
              aria-label="Custom simulation amount"
              className="bg-transparent text-xs font-semibold text-white tabular-nums focus:outline-none w-full"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-400/20 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Big Expressive Outcome + Smooth Equity Curve + 3 Summary Tiles */}
      {result && !error && (
        <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : 'opacity-100'}`}>
          <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-4">
            <span className="text-xs text-[#94A3B8] block">
              {isDelayed ? `By ${resolvedAsOfShort} you'd have` : "Today you'd have"}
            </span>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mt-1">
              <p className="font-display text-3xl font-bold tracking-[-0.03em] text-white tabular-nums">
                {formatMoney(result.currentValue, result.currency, { kind: 'amount' })}
              </p>
              <span
                className={`inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                  isProfit
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {isProfit ? (
                  <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2} />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5" strokeWidth={2} />
                )}
                {formatMoney(result.profitLoss, result.currency, {
                  signed: true,
                  kind: 'amount',
                })}{' '}
                ({formatPct(result.returnPct)})
              </span>
            </div>
            <p className="text-[11px] text-[#64748B] mt-1.5 tabular-nums">
              {formatShares(result.sharesBought)}{' '}
              {getAssetQuantityUnit(symbol, result.assetType, result.sharesBought)}
            </p>
          </div>

          <EquityCurveChart
            curve={convertedCurve}
            initialAmount={result.amount * fxFactor}
            displayCode={displayCode}
            interval={interval}
            peakDate={result.peakDate}
            worstDate={result.worstDate}
          />

          {/* 3 Clean Summary Tiles: Now / As-Of Date | Highest Point | Biggest Dip */}
          <div className="grid grid-cols-3 gap-2 tabular-nums">
            <div className="rounded-[14px] bg-white/[0.03] border border-white/[0.06] p-3">
              <span className="text-[11px] text-[#64748B] block">
                {isDelayed ? resolvedAsOfShort : 'Now'}
              </span>
              <span className="text-xs font-semibold text-white block mt-1 truncate">
                {formatMoney(result.currentValue, result.currency, { kind: 'amount' })}
              </span>
              <span
                className={`text-[11px] font-medium block mt-0.5 ${
                  isProfit ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatPct(result.returnPct, 1)}
              </span>
            </div>

            <div
              className="rounded-[14px] bg-white/[0.03] border border-white/[0.06] p-3"
              title={`Highest price ${formatMoney(result.peakPrice, result.currency)} on ${formatShortDate(result.peakDate, interval)}`}
            >
              <span className="text-[11px] text-emerald-300/80 block">Highest</span>
              <span className="text-xs font-semibold text-white block mt-1 truncate">
                {formatMoney(result.peakValue, result.currency, { kind: 'amount' })}
              </span>
              <span className="text-[11px] font-medium text-emerald-400 block mt-0.5">
                {formatPct(result.peakReturnPct, 1)}
              </span>
            </div>

            <div
              className="rounded-[14px] bg-white/[0.03] border border-white/[0.06] p-3"
              title={`Lowest dip ${formatMoney(result.worstPrice, result.currency)} on ${formatShortDate(result.worstDate, interval)}`}
            >
              <span className="text-[11px] text-rose-300/80 block">Biggest Dip</span>
              <span className="text-xs font-semibold text-white block mt-1 truncate">
                {formatMoney(result.worstValue, result.currency, { kind: 'amount' })}
              </span>
              <span className="text-[11px] font-medium text-rose-400 block mt-0.5">
                {formatPct(result.maxDrawdownPct, 1)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
