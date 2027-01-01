import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { normalizeCurrencyCode, useCurrency } from '../context/CurrencyContext'
import type { BinanceLiveTick, LiveTickSubscribe } from '../hooks/useBinanceLiveStream'
import type { CandleData, CandlesResponse, ChartMode, RangeKey } from '../types'

interface LivePriceReadoutProps {
  series: CandlesResponse | null
  replayEdgeBar: CandleData | null
  chartMode: ChartMode
  selectedRange: RangeKey
  isIndian: boolean
  seriesAsOfShort: string
  isBlindReplayActive: boolean
  loading: boolean
  activeDisplaySymbol: string
  subscribeLiveTick: LiveTickSubscribe
}

export const LivePriceReadout = memo(function LivePriceReadout({
  series,
  replayEdgeBar,
  chartMode,
  selectedRange,
  isIndian,
  seriesAsOfShort,
  isBlindReplayActive,
  loading,
  activeDisplaySymbol,
  subscribeLiveTick,
}: LivePriceReadoutProps) {
  const { formatMoney, getEffectiveCurrency, isConverted } = useCurrency()

  const [liveClose, setLiveClose] = useState<number | null>(null)
  const [tickFlash, setTickFlash] = useState<'up' | 'down' | null>(null)
  const prevCloseRef = useRef<number | null>(null)
  const flashTimerRef = useRef<number | null>(null)

  // Reset local live state whenever symbol/interval/replay changes
  useEffect(() => {
    setLiveClose(null)
    setTickFlash(null)
    prevCloseRef.current = series?.latestPrice ?? null
  }, [series?.symbol, series?.interval, series?.latestPrice, isBlindReplayActive])

  // Subscribe directly to 1-second Binance ticks — ONLY this readout re-renders
  useEffect(() => {
    if (!series || isBlindReplayActive) return

    const handleTick = (tick: BinanceLiveTick) => {
      if (
        tick.symbol.toUpperCase() !== series.symbol.toUpperCase() ||
        tick.interval !== series.interval
      ) {
        return
      }

      const prev = prevCloseRef.current
      if (prev !== null && tick.close !== prev) {
        setTickFlash(tick.close > prev ? 'up' : 'down')
        if (flashTimerRef.current !== null) {
          window.clearTimeout(flashTimerRef.current)
        }
        flashTimerRef.current = window.setTimeout(() => {
          setTickFlash(null)
          flashTimerRef.current = null
        }, 350)
      }
      prevCloseRef.current = tick.close
      setLiveClose(tick.close)
    }

    const unsub = subscribeLiveTick(handleTick)
    return () => {
      unsub()
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current)
        flashTimerRef.current = null
      }
    }
  }, [series, isBlindReplayActive, subscribeLiveTick])

  const displayedPrice = replayEdgeBar
    ? replayEdgeBar.close
    : (liveClose ?? series?.latestPrice ?? 0)

  const displayedChangePct = useMemo(() => {
    if (replayEdgeBar) return replayEdgeBar.pctChange
    if (liveClose !== null && series && series.candles.length > 0) {
      if (chartMode === 'line') {
        const firstClose = series.candles[0].close
        return firstClose > 0
          ? ((liveClose - firstClose) / firstClose) * 100
          : (series.rangeChangePct ?? series.changePct)
      }
      const prevClose = series.previousClose
      if (prevClose > 0) {
        return ((liveClose - prevClose) / prevClose) * 100
      }
    }
    return chartMode === 'line'
      ? (series?.rangeChangePct ?? series?.changePct ?? 0)
      : (series?.changePct ?? 0)
  }, [replayEdgeBar, liveClose, series, chartMode])

  // Keep browser tab title synced cleanly with live price
  useEffect(() => {
    if (!series) return
    const px = formatMoney(displayedPrice, series.currency)
    document.title = `${activeDisplaySymbol} ${px} · WhyTheDip`
  }, [series, displayedPrice, activeDisplaySymbol, formatMoney])

  const isPositive = displayedChangePct >= 0

  return (
    <div className="flex items-baseline flex-wrap gap-2 shrink-0">
      {series ? (
        <>
          <span
            className={`font-display text-2xl font-bold tracking-[-0.03em] tabular-nums leading-none transition-colors duration-300 ${
              tickFlash === 'up'
                ? 'text-emerald-300'
                : tickFlash === 'down'
                  ? 'text-rose-300'
                  : 'text-white'
            }`}
          >
            {formatMoney(displayedPrice, series.currency)}
          </span>
          {isConverted(series.currency) && (
            <span
              title={`Converted from ${normalizeCurrencyCode(series.currency)} using daily reference FX`}
              className="text-[10px] font-medium text-[#94A3B8] bg-white/[0.05] border border-white/[0.08] rounded-full px-1.5 py-0.5 cursor-help"
            >
              {getEffectiveCurrency(series.currency)}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
              isPositive
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            <span>{isPositive ? 'Up' : 'Down'}</span>
            <span>{Math.abs(displayedChangePct).toFixed(2)}%</span>
            <span className="opacity-75 font-normal hidden sm:inline">
              {replayEdgeBar
                ? 'bar'
                : chartMode === 'line'
                  ? isIndian
                    ? `· ${series.range ?? selectedRange} (${seriesAsOfShort})`
                    : `· ${series.range ?? selectedRange}`
                  : isIndian
                    ? `· ${seriesAsOfShort}`
                    : 'today'}
            </span>
          </span>
        </>
      ) : (
        <span className="text-xs text-[#64748B]">
          {loading ? 'Loading price…' : '—'}
        </span>
      )}
    </div>
  )
})
