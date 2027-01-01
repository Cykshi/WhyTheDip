import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  MousePointerClick,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react'
import {
  formatCandleTimestamp,
  formatMoney,
  formatPct,
  formatPrice,
  formatShares,
  formatShortDate,
  runWhatIf,
} from '../api/client'
import type { CandleData, EquityPoint, IntervalKey, RangeKey, WhatIfResponse } from '../types'

interface WhatIfSimulatorProps {
  symbol: string
  interval: IntervalKey
  activeRange?: RangeKey | null
  currency: string
  entryCandle: CandleData
  amountInput: string
  onAmountInputChange: (val: string) => void
  showPriceLine: boolean
  onTogglePriceLine: (visible: boolean) => void
}

function EquityCurveChart({
  curve,
  initialAmount,
  currency,
  interval,
  peakDate,
  worstDate,
}: {
  curve: EquityPoint[]
  initialAmount: number
  currency: string
  interval: IntervalKey
  peakDate: number
  worstDate: number
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const layout = useMemo(() => {
    const w = 320
    const h = 112
    const padX = 8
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
  const stroke = layout.isProfit ? '#10B981' : '#F43F5E'

  return (
    <div className="surface-inset rounded-xl p-3">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] uppercase tracking-wider text-[#6F86AA]">
          Simulated Equity Curve
        </span>
        {activePoint ? (
          <span className="font-num text-[11px] text-[#E6EEF9]">
            {formatShortDate(activePoint.time, interval)} ·{' '}
            <span className="font-semibold">
              {formatMoney(activePoint.value, currency)}
            </span>
          </span>
        ) : (
          <span className="text-[10px] font-num text-[#6F86AA]">
            {curve.length} bars · Hover to inspect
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
          <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        <line
          x1="8"
          y1={layout.baselineY}
          x2={layout.w - 8}
          y2={layout.baselineY}
          stroke="#374151"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {layout.areaPath && <path d={layout.areaPath} fill="url(#equityGrad)" />}

        {layout.pts.length > 1 ? (
          <path
            d={layout.linePath}
            fill="none"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : (
          <circle cx={layout.pts[0].x} cy={layout.pts[0].y} r="4" fill={stroke} />
        )}

        {layout.peakPt && layout.pts.length > 1 && (
          <circle
            cx={layout.peakPt.x}
            cy={layout.peakPt.y}
            r="3.2"
            fill="#10B981"
            stroke="#0B0E14"
            strokeWidth="1.5"
          />
        )}
        {layout.worstPt && layout.pts.length > 1 && (
          <circle
            cx={layout.worstPt.x}
            cy={layout.worstPt.y}
            r="3.2"
            fill="#F43F5E"
            stroke="#0B0E14"
            strokeWidth="1.5"
          />
        )}

        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1="6"
              x2={activePoint.x}
              y2={layout.h - 6}
              stroke="#6B7280"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4"
              fill="#F3F4F6"
              stroke={stroke}
              strokeWidth="2"
            />
          </>
        )}
      </svg>

      <div className="flex items-center justify-between text-[10px] font-num text-[#6B7280] mt-1">
        <span>Entry: {formatMoney(initialAmount, currency)}</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#10B981]" /> Peak
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#F43F5E]" /> Dip
          </span>
        </div>
      </div>
    </div>
  )
}

export function WhatIfSimulator({
  symbol,
  interval,
  activeRange,
  currency,
  entryCandle,
  amountInput,
  onAmountInputChange,
  showPriceLine,
  onTogglePriceLine,
}: WhatIfSimulatorProps) {
  const presets = useMemo(
    () => (currency === '₹' ? [500, 5000, 25000, 100000] : [10, 50, 100, 1000]),
    [currency],
  )

  const [result, setResult] = useState<WhatIfResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const numericAmount = Number(amountInput)

  useEffect(() => {
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter an amount greater than 0.')
      setResult(null)
      return
    }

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
          amount: numericAmount,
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
  }, [symbol, interval, activeRange, entryCandle.time, numericAmount])

  const isProfit = (result?.profitLoss ?? 0) >= 0

  return (
    <div className="space-y-4">
      {/* Entry Point Card */}
      <div className="surface-glow-amber rounded-xl p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
              Simulated Entry Candle
            </p>
            <p className="font-num text-xs font-semibold text-[#E6EEF9] mt-0.5">
              {formatCandleTimestamp(entryCandle.time, interval)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-[#8DA2C0]">
              Entry Close
            </p>
            <p className="font-num text-xs font-bold text-amber-300 mt-0.5">
              {formatPrice(entryCandle.close, currency)}
            </p>
          </div>
        </div>
        <div className="mt-2 pt-2 border-t border-amber-400/20 flex items-center justify-between gap-2 text-[11px] text-[#8DA2C0]">
          <div className="flex items-center gap-1.5 min-w-0">
            <MousePointerClick className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Click any candle to move entry</span>
          </div>
          <button
            type="button"
            onClick={() => onTogglePriceLine(!showPriceLine)}
            className={`interactive-lift shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-num border ${
              showPriceLine
                ? 'bg-amber-500/18 text-amber-200 border-amber-400/40 hover:bg-amber-500/25'
                : 'surface-inset text-[#8DA2C0] hover:text-[#E6EEF9]'
            }`}
          >
            {showPriceLine ? (
              <>
                <X className="w-2.5 h-2.5" />
                Hide Line
              </>
            ) : (
              'Show Line'
            )}
          </button>
        </div>
      </div>

      {/* Amount Picker */}
      <div className="space-y-2">
        <label className="block text-[10px] uppercase tracking-wider text-[#8DA2C0]">
          Hypothetical Investment ({currency})
        </label>
        <div className="grid grid-cols-4 gap-1.5">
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
                className={`interactive-lift py-1.5 rounded-lg font-num text-xs font-semibold ${
                  active
                    ? 'surface-pill-active'
                    : 'surface-inset text-[#8DA2C0] hover:text-[#E6EEF9] hover:border-sky-400/35'
                }`}
              >
                {currency}
                {preset.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US')}
              </button>
            )
          })}
        </div>

        <div className="surface-inset flex items-center focus-within:border-sky-400/60 focus-within:ring-1 focus-within:ring-sky-400/25 rounded-xl px-3 h-9 transition-all duration-150">
          <span className="font-num text-xs text-[#6F86AA] mr-2">{currency}</span>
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
            className="bg-transparent text-xs font-num font-semibold text-[#E6EEF9] focus:outline-none w-full"
          />
        </div>
      </div>

      {error && (
        <div className="surface-glow-bear rounded-xl p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Simulation Outcome */}
      {result && !error && (
        <div className={`space-y-3 transition-opacity ${loading ? 'opacity-65' : 'opacity-100'}`}>
          <div
            className={`rounded-xl p-3.5 ${
              isProfit ? 'surface-glow-bull' : 'surface-glow-bear'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#8DA2C0]">
                  Simulated Value (Latest Bar)
                </p>
                <p className="font-num text-2xl font-bold text-[#F0F6FF] mt-0.5">
                  {formatMoney(result.currentValue, result.currency)}
                </p>
              </div>
              <div
                className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-lg font-num text-xs font-bold border ${
                  isProfit
                    ? 'bg-emerald-500/20 text-[#10B981] border-emerald-400/35'
                    : 'bg-rose-500/20 text-[#F43F5E] border-rose-400/35'
                }`}
              >
                {isProfit ? (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5" />
                )}
                {formatPct(result.returnPct)}
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-blue-400/15 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-[#8DA2C0] block">Profit / Loss</span>
                <span
                  className={`font-num font-semibold ${
                    isProfit ? 'text-[#10B981]' : 'text-[#F43F5E]'
                  }`}
                >
                  {formatMoney(result.profitLoss, result.currency, true)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-[#8DA2C0] block">
                  {result.assetType === 'CRYPTO' || result.assetType === 'DEX'
                    ? 'Units Bought'
                    : 'Shares Bought'}
                </span>
                <span className="font-num font-semibold text-[#E6EEF9]">
                  {formatShares(result.sharesBought)}
                </span>
              </div>
            </div>
          </div>

          <EquityCurveChart
            curve={result.equityCurve}
            initialAmount={result.amount}
            currency={result.currency}
            interval={interval}
            peakDate={result.peakDate}
            worstDate={result.worstDate}
          />

          <div className="grid grid-cols-2 gap-2.5">
            <div className="surface-glow-bull rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#10B981] font-semibold">
                <Trophy className="w-3.5 h-3.5" />
                Best Exit (Peak)
              </div>
              <p className="font-num text-sm font-bold text-[#F0F6FF] mt-1.5">
                {formatMoney(result.peakValue, result.currency)}
              </p>
              <p className="font-num text-[11px] text-[#10B981] font-medium">
                {formatPct(result.peakReturnPct)}
              </p>
              <p className="font-num text-[10px] text-[#8DA2C0] mt-1.5">
                {formatPrice(result.peakPrice, result.currency)} ·{' '}
                {formatShortDate(result.peakDate, interval)}
              </p>
            </div>

            <div className="surface-glow-bear rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#F43F5E] font-semibold">
                <ShieldAlert className="w-3.5 h-3.5" />
                Scariest Dip
              </div>
              <p className="font-num text-sm font-bold text-[#F0F6FF] mt-1.5">
                {formatMoney(result.worstValue, result.currency)}
              </p>
              <p className="font-num text-[11px] text-[#F43F5E] font-medium">
                {formatPct(result.maxDrawdownPct)} drawdown
              </p>
              <p className="font-num text-[10px] text-[#8DA2C0] mt-1.5">
                {formatPrice(result.worstPrice, result.currency)} ·{' '}
                {formatShortDate(result.worstDate, interval)}
              </p>
            </div>
          </div>

          <div className="surface-inset rounded-xl p-3 text-[11px] text-[#8DA2C0] leading-relaxed">
            {result.barsHeld === 0 ? (
              <span>
                You picked the latest candle — click an earlier dip or breakout bar on the
                chart to see how a real hold would have played out over time.
              </span>
            ) : result.maxDrawdownPct <= -10 ? (
              <span>
                <strong className="text-[#E6EEF9]">Discipline check:</strong> Even if this
                trade ended at{' '}
                <span className="font-num text-[#E6EEF9]">{formatPct(result.returnPct)}</span>,
                you would have watched your position drop to{' '}
                <span className="font-num text-[#F43F5E]">
                  {formatPct(result.maxDrawdownPct)}
                </span>{' '}
                along the way.
              </span>
            ) : (
              <span>
                <strong className="text-[#E6EEF9]">Position summary:</strong> Held across{' '}
                <span className="font-num text-[#E6EEF9]">{result.barsHeld}</span> bars from{' '}
                <span className="font-num text-[#E6EEF9]">
                  {formatPrice(result.entryPrice, result.currency)}
                </span>{' '}
                to{' '}
                <span className="font-num text-[#E6EEF9]">
                  {formatPrice(result.currentPrice, result.currency)}
                </span>
                .
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
