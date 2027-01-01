import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type MouseEventParams,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import {
  formatCandleTimestamp,
  formatPct,
  formatPrice,
  formatVolume,
  isIntradayInterval,
} from '../api/client'
import type {
  BenchmarkResponse,
  CandleData,
  ChartMode,
  ChartPriceLineOverlay,
  InspectorTab,
  IntervalKey,
  RangeKey,
} from '../types'

interface CandleChartProps {
  symbol: string
  displaySymbol: string
  chartMode: ChartMode
  interval: IntervalKey
  activeRange?: RangeKey | null
  rangeChangePct?: number
  currency: string
  candles: CandleData[]
  selectedCandle: CandleData | null
  showAnomalies: boolean
  activeTab: InspectorTab
  priceLineOverlay: ChartPriceLineOverlay | null
  showBenchmark: boolean
  benchmark: BenchmarkResponse | null
  isReplayActive: boolean
  isPickingReplayCutoff: boolean
  onSelectCandle: (candle: CandleData) => void
}

type PrimarySeriesApi = ISeriesApi<'Candlestick'> | ISeriesApi<'Area'>

export function CandleChart({
  symbol,
  displaySymbol,
  chartMode,
  interval,
  activeRange,
  rangeChangePct,
  currency,
  candles,
  selectedCandle,
  showAnomalies,
  activeTab,
  priceLineOverlay,
  showBenchmark,
  benchmark,
  isReplayActive,
  isPickingReplayCutoff,
  onSelectCandle,
}: CandleChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const primarySeriesRef = useRef<PrimarySeriesApi | null>(null)
  const primaryModeRef = useRef<ChartMode | null>(null)
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null)
  const benchmarkSeriesRef = useRef<ISeriesApi<'Line'> | null>(null)
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const priceLineRef = useRef<IPriceLine | null>(null)

  const prevRenderRef = useRef<{
    symbol: string
    interval: IntervalKey
    range: RangeKey | null
    mode: ChartMode | null
    count: number
    firstTime: number | null
    lastTime: number | null
    wasReplayActive: boolean
  }>({
    symbol: '',
    interval: '1d',
    range: null,
    mode: null,
    count: 0,
    firstTime: null,
    lastTime: null,
    wasReplayActive: false,
  })

  const [hoveredCandle, setHoveredCandle] = useState<CandleData | null>(null)

  const candleByTime = useMemo(() => {
    const map = new Map<number, CandleData>()
    for (const c of candles) {
      map.set(c.time, c)
    }
    return map
  }, [candles])

  // Compute live net performance of currently displayed bars (respects Replay cutoff!)
  const displayedNetPct = useMemo(() => {
    if (candles.length >= 2) {
      const first = candles[0].close
      const last = candles[candles.length - 1].close
      if (first > 0) return ((last - first) / first) * 100
    }
    return rangeChangePct ?? 0
  }, [candles, rangeChangePct])

  const candleMapRef = useRef(candleByTime)
  candleMapRef.current = candleByTime
  const onSelectRef = useRef(onSelectCandle)
  onSelectRef.current = onSelectCandle

  // 1. Mount lightweight-charts v5 instance once with ResizeObserver cleanup
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        attributionLogo: true,
        background: {
          type: ColorType.VerticalGradient,
          topColor: '#0E192E',
          bottomColor: '#08101F',
        },
        textColor: '#94A9C9',
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
        panes: {
          separatorColor: 'rgba(96, 145, 224, 0.2)',
          separatorHoverColor: 'rgba(96, 165, 250, 0.45)',
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: 'rgba(96, 145, 224, 0.08)' },
        horzLines: { color: 'rgba(96, 145, 224, 0.08)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(96, 165, 250, 0.45)',
          labelBackgroundColor: '#172A4D',
        },
        horzLine: {
          color: 'rgba(96, 165, 250, 0.45)',
          labelBackgroundColor: '#172A4D',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(96, 145, 224, 0.2)',
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      timeScale: {
        borderColor: 'rgba(96, 145, 224, 0.2)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 9,
        shiftVisibleRangeOnNewBar: true,
      },
    })

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoveredCandle(null)
        return
      }
      const match = candleMapRef.current.get(param.time)
      setHoveredCandle(match ?? null)
    }

    const handleClick = (param: MouseEventParams<Time>) => {
      if (!param.time || typeof param.time !== 'number') return
      const match = candleMapRef.current.get(param.time)
      if (match) {
        onSelectRef.current(match)
      }
    }

    chart.subscribeCrosshairMove(handleCrosshairMove)
    chart.subscribeClick(handleClick)

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) {
        chart.applyOptions({
          width: Math.floor(width),
          height: Math.floor(height),
        })
      }
    })
    resizeObserver.observe(el)

    chartRef.current = chart

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove)
      chart.unsubscribeClick(handleClick)
      resizeObserver.disconnect()
      if (priceLineRef.current && primarySeriesRef.current) {
        try {
          primarySeriesRef.current.removePriceLine(priceLineRef.current)
        } catch {
          // ignore
        }
        priceLineRef.current = null
      }
      if (markersPluginRef.current) {
        try {
          markersPluginRef.current.detach()
        } catch {
          // ignore
        }
        markersPluginRef.current = null
      }
      if (benchmarkSeriesRef.current) {
        try {
          chart.removeSeries(benchmarkSeriesRef.current)
        } catch {
          // ignore
        }
        benchmarkSeriesRef.current = null
      }
      chart.remove()
      chartRef.current = null
      primarySeriesRef.current = null
      primaryModeRef.current = null
      volumeSeriesRef.current = null
    }
  }, [])

  // 2. Toggle shiftVisibleRangeOnNewBar cleanly when entering/exiting Blind Bar Replay
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    chart.applyOptions({
      timeScale: {
        shiftVisibleRangeOnNewBar: !isReplayActive,
      },
    })
  }, [isReplayActive])

  // 3. Ensure primary series matches chartMode ('line' AreaSeries vs 'candles' CandlestickSeries + Volume)
  //    and push data (with flicker-free incremental series.update() during Replay!)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return

    const isPositiveArea = displayedNetPct >= 0
    const areaLineColor = isPositiveArea ? '#10B981' : '#F43F5E'
    const areaTopColor = isPositiveArea
      ? 'rgba(16, 185, 129, 0.30)'
      : 'rgba(244, 63, 94, 0.30)'
    const areaBottomColor = isPositiveArea
      ? 'rgba(16, 185, 129, 0.00)'
      : 'rgba(244, 63, 94, 0.00)'

    // Swap series cleanly when chartMode changes (no leaks, no duplicates)
    if (primaryModeRef.current !== chartMode || !primarySeriesRef.current) {
      if (priceLineRef.current && primarySeriesRef.current) {
        try {
          primarySeriesRef.current.removePriceLine(priceLineRef.current)
        } catch {
          // ignore
        }
        priceLineRef.current = null
      }
      if (markersPluginRef.current) {
        try {
          markersPluginRef.current.detach()
        } catch {
          // ignore
        }
        markersPluginRef.current = null
      }
      if (primarySeriesRef.current) {
        try {
          chart.removeSeries(primarySeriesRef.current)
        } catch {
          // ignore
        }
        primarySeriesRef.current = null
      }
      if (volumeSeriesRef.current) {
        try {
          chart.removeSeries(volumeSeriesRef.current)
        } catch {
          // ignore
        }
        volumeSeriesRef.current = null
      }

      if (chartMode === 'line') {
        const areaSeries = chart.addSeries(
          AreaSeries,
          {
            lineColor: areaLineColor,
            topColor: areaTopColor,
            bottomColor: areaBottomColor,
            lineWidth: 2,
            crosshairMarkerVisible: true,
            crosshairMarkerRadius: 4,
            priceLineVisible: false,
          },
          0,
        )
        primarySeriesRef.current = areaSeries
        markersPluginRef.current = createSeriesMarkers(areaSeries, [])
      } else {
        const candleSeries = chart.addSeries(
          CandlestickSeries,
          {
            upColor: '#10B981',
            downColor: '#F43F5E',
            borderVisible: false,
            wickUpColor: '#10B981',
            wickDownColor: '#F43F5E',
          },
          0,
        )
        const volSeries = chart.addSeries(
          HistogramSeries,
          {
            priceFormat: { type: 'volume' },
            priceLineVisible: false,
            lastValueVisible: false,
          },
          1,
        )
        const panes = chart.panes()
        if (panes.length > 1 && typeof panes[1].setStretchFactor === 'function') {
          panes[1].setStretchFactor(0.26)
        }
        primarySeriesRef.current = candleSeries
        volumeSeriesRef.current = volSeries
        markersPluginRef.current = createSeriesMarkers(candleSeries, [])
      }

      primaryModeRef.current = chartMode
    } else if (chartMode === 'line' && primarySeriesRef.current) {
      // Update dynamic green/red AreaSeries colors cleanly when net range performance flips
      ;(primarySeriesRef.current as ISeriesApi<'Area'>).applyOptions({
        lineColor: areaLineColor,
        topColor: areaTopColor,
        bottomColor: areaBottomColor,
      })
    }

    const primarySeries = primarySeriesRef.current
    if (!primarySeries) return

    const prev = prevRenderRef.current
    const firstTime = candles.length > 0 ? candles[0].time : null
    const lastTime = candles.length > 0 ? candles[candles.length - 1].time : null
    const normalizedRange = activeRange ?? null

    const isIncrementalReplayStep =
      isReplayActive &&
      prev.mode === chartMode &&
      prev.symbol === symbol &&
      prev.interval === interval &&
      prev.range === normalizedRange &&
      candles.length === prev.count + 1 &&
      firstTime === prev.firstTime &&
      prev.lastTime !== null &&
      candles.length >= 2 &&
      candles[candles.length - 2].time === prev.lastTime

    if (isIncrementalReplayStep) {
      const nextBar = candles[candles.length - 1]
      if (chartMode === 'line') {
        ;(primarySeries as ISeriesApi<'Area'>).update({
          time: nextBar.time as UTCTimestamp,
          value: nextBar.close,
        })
      } else {
        ;(primarySeries as ISeriesApi<'Candlestick'>).update({
          time: nextBar.time as UTCTimestamp,
          open: nextBar.open,
          high: nextBar.high,
          low: nextBar.low,
          close: nextBar.close,
        })
        volumeSeriesRef.current?.update({
          time: nextBar.time as UTCTimestamp,
          value: nextBar.volume,
          color:
            nextBar.direction === 'bearish'
              ? 'rgba(244, 63, 94, 0.45)'
              : 'rgba(16, 185, 129, 0.45)',
        })
      }

      prevRenderRef.current = {
        symbol,
        interval,
        range: normalizedRange,
        mode: chartMode,
        count: candles.length,
        firstTime,
        lastTime,
        wasReplayActive: isReplayActive,
      }
      return
    }

    const intraday = isIntradayInterval(interval)
    chart.applyOptions({
      timeScale: {
        timeVisible: intraday,
        secondsVisible: false,
      },
    })

    const lastClose = candles.length > 0 ? candles[candles.length - 1].close : 10
    let pricePrecision = 2
    if (lastClose > 0 && lastClose < 0.001) pricePrecision = 7
    else if (lastClose > 0 && lastClose < 0.01) pricePrecision = 6
    else if (lastClose > 0 && lastClose < 1) pricePrecision = 4

    const minMove = Number((10 ** -pricePrecision).toFixed(pricePrecision))
    primarySeries.applyOptions({
      priceFormat: {
        type: 'price',
        precision: pricePrecision,
        minMove,
      },
    })

    if (chartMode === 'line') {
      ;(primarySeries as ISeriesApi<'Area'>).setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.close,
        })),
      )
    } else {
      ;(primarySeries as ISeriesApi<'Candlestick'>).setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      )
      volumeSeriesRef.current?.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color:
            c.direction === 'bearish'
              ? 'rgba(244, 63, 94, 0.45)'
              : 'rgba(16, 185, 129, 0.45)',
        })),
      )
    }

    const shouldResetViewport =
      prev.symbol !== symbol ||
      prev.interval !== interval ||
      prev.range !== normalizedRange ||
      prev.mode !== chartMode ||
      prev.wasReplayActive !== isReplayActive ||
      Math.abs(candles.length - prev.count) > 2

    if (candles.length > 0 && shouldResetViewport) {
      if (chartMode === 'line' && !isReplayActive) {
        chart.timeScale().fitContent()
      } else {
        const visibleBars = Math.min(candles.length, isReplayActive ? 75 : 110)
        chart.timeScale().setVisibleLogicalRange({
          from: Math.max(0, candles.length - visibleBars),
          to: candles.length + (isReplayActive ? 14 : 4),
        })
      }
    }

    prevRenderRef.current = {
      symbol,
      interval,
      range: normalizedRange,
      mode: chartMode,
      count: candles.length,
      firstTime,
      lastTime,
      wasReplayActive: isReplayActive,
    }
  }, [symbol, interval, activeRange, chartMode, candles, displayedNetPct, isReplayActive])

  // 4. Benchmark Comparison Overlay (lightweight-charts v5 LineSeries + PriceScaleMode.Percentage)
  useEffect(() => {
    const chart = chartRef.current
    const primarySeries = primarySeriesRef.current
    if (!chart || !primarySeries) return

    const canShow =
      showBenchmark &&
      benchmark !== null &&
      benchmark.points.length > 0 &&
      candles.length > 0

    if (!canShow) {
      if (benchmarkSeriesRef.current) {
        try {
          chart.removeSeries(benchmarkSeriesRef.current)
        } catch {
          // ignore
        }
        benchmarkSeriesRef.current = null
      }
      primarySeries.priceScale().applyOptions({
        mode: PriceScaleMode.Normal,
      })
      return
    }

    const minTime = candles[0].time
    const maxTime = candles[candles.length - 1].time
    const alignedPoints = benchmark.points
      .filter((pt) => pt.time >= minTime && pt.time <= maxTime)
      .map((pt) => ({
        time: pt.time as UTCTimestamp,
        value: pt.close,
      }))

    if (alignedPoints.length === 0) {
      if (benchmarkSeriesRef.current) {
        try {
          chart.removeSeries(benchmarkSeriesRef.current)
        } catch {
          // ignore
        }
        benchmarkSeriesRef.current = null
      }
      primarySeries.priceScale().applyOptions({
        mode: PriceScaleMode.Normal,
      })
      return
    }

    if (!benchmarkSeriesRef.current) {
      benchmarkSeriesRef.current = chart.addSeries(
        LineSeries,
        {
          color: '#60A5FA',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: true,
          title: benchmark.benchmarkName,
        },
        0,
      )
    } else {
      benchmarkSeriesRef.current.applyOptions({
        title: benchmark.benchmarkName,
      })
    }

    primarySeries.priceScale().applyOptions({
      mode: PriceScaleMode.Percentage,
    })

    benchmarkSeriesRef.current.setData(alignedPoints)
  }, [showBenchmark, benchmark, candles, chartMode])

  // 5. Render Anomaly Pins + Selected Candle Marker via v5 createSeriesMarkers (works in Line & Candles!)
  useEffect(() => {
    const plugin = markersPluginRef.current
    if (!plugin) return

    const markerMap = new Map<number, SeriesMarker<Time>>()

    if (showAnomalies) {
      for (const c of candles) {
        if (!c.isAnomaly) continue
        const isBull = c.direction === 'bullish'
        const label =
          Math.abs(c.zScore) >= 2.0
            ? `${c.zScore > 0 ? '+' : ''}${c.zScore.toFixed(1)}σ`
            : `${c.volumeRatio.toFixed(1)}×`
        markerMap.set(c.time, {
          time: c.time as UTCTimestamp,
          position: isBull ? 'belowBar' : 'aboveBar',
          color: '#F59E0B',
          shape: isBull ? 'arrowUp' : 'arrowDown',
          text: label,
          size: 1,
        })
      }
    }

    if (selectedCandle && candleByTime.has(selectedCandle.time)) {
      markerMap.set(selectedCandle.time, {
        time: selectedCandle.time as UTCTimestamp,
        position: selectedCandle.direction === 'bearish' ? 'aboveBar' : 'belowBar',
        color:
          activeTab === 'whatif'
            ? '#F59E0B'
            : activeTab === 'wallet'
              ? '#10B981'
              : '#F3F4F6',
        shape: 'circle',
        text: activeTab === 'whatif' ? 'ENTRY' : 'X-RAY',
        size: 1.2,
      })
    }

    const sortedMarkers = Array.from(markerMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, marker]) => marker)

    plugin.setMarkers(sortedMarkers)
  }, [candles, candleByTime, showAnomalies, selectedCandle, activeTab, chartMode])

  // 6. Manage Horizontal Entry Price Line across both AreaSeries & CandlestickSeries
  useEffect(() => {
    const primarySeries = primarySeriesRef.current
    if (!primarySeries) return

    if (priceLineRef.current) {
      try {
        primarySeries.removePriceLine(priceLineRef.current)
      } catch {
        // ignore
      }
      priceLineRef.current = null
    }

    if (
      priceLineOverlay &&
      Number.isFinite(priceLineOverlay.price) &&
      priceLineOverlay.price > 0
    ) {
      priceLineRef.current = primarySeries.createPriceLine({
        price: priceLineOverlay.price,
        color: priceLineOverlay.color,
        lineWidth: 2,
        lineStyle:
          priceLineOverlay.dashed === false ? LineStyle.Solid : LineStyle.Dashed,
        axisLabelVisible: true,
        title: priceLineOverlay.title,
      })
    }

    return () => {
      if (priceLineRef.current && primarySeriesRef.current) {
        try {
          primarySeriesRef.current.removePriceLine(priceLineRef.current)
        } catch {
          // ignore
        }
        priceLineRef.current = null
      }
    }
  }, [priceLineOverlay, symbol, chartMode])

  const hudCandle = hoveredCandle ?? selectedCandle

  return (
    <div className="relative w-full h-full flex flex-col bg-[#0A1324] select-none">
      {/* Floating Top-Left HUD + Benchmark Legend */}
      <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-col items-start gap-1.5 max-w-[calc(100%-80px)]">
        {hudCandle && (
          <div className="surface-panel flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 rounded-xl text-[11px]">
            <span className="font-num text-[#8DA2C0]">
              {formatCandleTimestamp(hudCandle.time, interval)}
            </span>
            {chartMode === 'line' ? (
              <>
                <span className="font-num">
                  <span className="text-[#6F86AA] mr-1">Price</span>
                  <span
                    className={
                      displayedNetPct >= 0
                        ? 'text-[#10B981] font-semibold'
                        : 'text-[#F43F5E] font-semibold'
                    }
                  >
                    {formatPrice(hudCandle.close, currency)}
                  </span>
                </span>
                <span
                  className={`font-num font-semibold ${
                    hudCandle.pctChange >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                  }`}
                >
                  Bar {formatPct(hudCandle.pctChange)}
                </span>
              </>
            ) : (
              <>
                <span className="font-num">
                  <span className="text-[#6F86AA] mr-1">O</span>
                  <span className="text-[#E6EEF9]">
                    {formatPrice(hudCandle.open, currency)}
                  </span>
                </span>
                <span className="font-num">
                  <span className="text-[#6F86AA] mr-1">H</span>
                  <span className="text-[#E6EEF9]">
                    {formatPrice(hudCandle.high, currency)}
                  </span>
                </span>
                <span className="font-num">
                  <span className="text-[#6F86AA] mr-1">L</span>
                  <span className="text-[#E6EEF9]">
                    {formatPrice(hudCandle.low, currency)}
                  </span>
                </span>
                <span className="font-num">
                  <span className="text-[#6F86AA] mr-1">C</span>
                  <span
                    className={
                      hudCandle.direction === 'bearish'
                        ? 'text-[#F43F5E] font-medium'
                        : 'text-[#10B981] font-medium'
                    }
                  >
                    {formatPrice(hudCandle.close, currency)}
                  </span>
                </span>
                <span
                  className={`font-num font-semibold ${
                    hudCandle.pctChange >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                  }`}
                >
                  {formatPct(hudCandle.pctChange)}
                </span>
                <span className="font-num text-[#8DA2C0]">
                  Vol {formatVolume(hudCandle.volume)}{' '}
                  <span className="text-[#6F86AA]">({hudCandle.volumeRatio.toFixed(1)}×)</span>
                </span>
              </>
            )}
            {hudCandle.isAnomaly && (
              <span className="text-[10px] font-num px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                ANOMALY
              </span>
            )}
          </div>
        )}

        {showBenchmark && benchmark && (
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-sky-500/12 border border-sky-400/35 backdrop-blur-sm text-[11px] font-num text-sky-200 shadow-md">
            <span className="w-4 border-t-2 border-dashed border-[#60A5FA]" />
            <span>
              {displaySymbol} vs {benchmark.benchmarkName} (% mode)
            </span>
          </div>
        )}

        {isPickingReplayCutoff && (
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-amber-500/18 border border-amber-400/50 backdrop-blur-sm text-[11px] font-medium text-amber-200 animate-pulse shadow-md">
            Click any point on the chart to cut off future data and begin Blind Bar Replay
          </div>
        )}
      </div>

      {/* Subtle bottom-left interaction hint */}
      <div className="pointer-events-none absolute bottom-10 left-3 z-10 text-[10px] text-[#8DA2C0] bg-[#08101F]/80 px-2.5 py-0.5 rounded-md border border-blue-400/20 backdrop-blur-sm">
        {isPickingReplayCutoff
          ? 'Picking cutoff point — click anywhere on the chart'
          : isReplayActive
            ? 'Blind Bar Replay active — future bars hidden to prevent spoilers'
            : chartMode === 'line'
              ? 'Line Mode — click any point to inspect bar anatomy or simulate an entry'
              : 'Click any candle to inspect anatomy, catalyst, or What-If entry · Scroll to zoom'}
      </div>

      <div
        ref={containerRef}
        className={`w-full h-full min-h-[380px] ${
          isPickingReplayCutoff ? 'cursor-crosshair' : ''
        }`}
      />
    </div>
  )
}
