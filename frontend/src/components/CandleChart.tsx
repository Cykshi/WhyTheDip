import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  formatVolume,
  isIntradayInterval,
} from '../api/client'
import { formatValueInCurrency, useCurrency } from '../context/CurrencyContext'
import type { BinanceLiveTick, LiveTickSubscribe } from '../hooks/useBinanceLiveStream'
import type {
  AssetType,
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
  assetType?: AssetType | string
  chartMode: ChartMode
  interval: IntervalKey
  activeRange?: RangeKey | null
  rangeChangePct?: number
  currency: string
  candles: CandleData[]
  selectedCandle: CandleData | null
  showAnomalies: boolean
  activeTab: InspectorTab
  priceLineOverlays: ChartPriceLineOverlay[]
  showBenchmark: boolean
  benchmark: BenchmarkResponse | null
  isReplayActive: boolean
  isPickingReplayCutoff: boolean
  liveTick?: BinanceLiveTick | null
  subscribeLiveTick?: LiveTickSubscribe
  isMeasureActive: boolean
  onExitMeasure: () => void
  showTrendLine: boolean
  onSelectCandle: (candle: CandleData) => void
}

type PrimarySeriesApi = ISeriesApi<'Candlestick'> | ISeriesApi<'Area'>

interface RulerAnchor {
  time: number
  price: number
  index: number
}

interface RulerScreenCoords {
  x1: number
  y1: number
  x2: number | null
  y2: number | null
  containerWidth: number
  containerHeight: number
}

function formatDurationSpan(seconds: number): string {
  const abs = Math.abs(seconds)
  if (abs < 60) return '<1 min'
  if (abs < 3600) {
    const mins = Math.max(1, Math.round(abs / 60))
    return `${mins} ${mins === 1 ? 'min' : 'mins'}`
  }
  if (abs < 86400) {
    const hrs = Math.max(1, Math.round(abs / 3600))
    return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`
  }
  const days = Math.max(1, Math.round(abs / 86400))
  return `${days} ${days === 1 ? 'day' : 'days'}`
}

export const CandleChart = memo(function CandleChart({
  symbol,
  displaySymbol,
  assetType,
  chartMode,
  interval,
  activeRange,
  rangeChangePct,
  currency,
  candles,
  selectedCandle,
  showAnomalies,
  activeTab,
  priceLineOverlays,
  showBenchmark,
  benchmark,
  isReplayActive,
  isPickingReplayCutoff,
  liveTick,
  subscribeLiveTick,
  isMeasureActive,
  onExitMeasure,
  showTrendLine,
  onSelectCandle,
}: CandleChartProps) {
  const { formatMoney, getConversionFactor, getEffectiveCurrency } = useCurrency()
  const fxFactor = getConversionFactor(currency)
  const displayCode = getEffectiveCurrency(currency)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const primarySeriesRef = useRef<PrimarySeriesApi | null>(null)
  const primaryModeRef = useRef<ChartMode | null>(null)
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null)
  const benchmarkSeriesRef = useRef<ISeriesApi<'Line'> | null>(null)
  const smaSeriesRef = useRef<ISeriesApi<'Line'> | null>(null)
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const priceLinesRef = useRef<IPriceLine[]>([])
  const lastLoadedBarTimeRef = useRef<number>(0)
  const smaMapRef = useRef<Map<number, number>>(new Map())

  const prevRenderRef = useRef<{
    symbol: string
    interval: IntervalKey
    range: RangeKey | null
    mode: ChartMode | null
    count: number
    firstTime: number | null
    lastTime: number | null
    wasReplayActive: boolean
    fxFactor: number
  }>({
    symbol: '',
    interval: '1d',
    range: null,
    mode: null,
    count: 0,
    firstTime: null,
    lastTime: null,
    wasReplayActive: false,
    fxFactor: 1,
  })

  const [hoveredCandle, setHoveredCandle] = useState<CandleData | null>(null)
  const [liveSmaValue, setLiveSmaValue] = useState<number | null>(null)
  const [rulerAnchorA, setRulerAnchorA] = useState<RulerAnchor | null>(null)
  const [rulerAnchorB, setRulerAnchorB] = useState<RulerAnchor | null>(null)
  const [rulerHover, setRulerHover] = useState<RulerAnchor | null>(null)
  const [rulerCoords, setRulerCoords] = useState<RulerScreenCoords | null>(null)

  const candleByTime = useMemo(() => {
    const map = new Map<number, CandleData>()
    for (const c of candles) {
      map.set(c.time, c)
    }
    return map
  }, [candles])

  const candleIndexByTime = useMemo(() => {
    const map = new Map<number, number>()
    for (let i = 0; i < candles.length; i++) {
      map.set(candles[i].time, i)
    }
    return map
  }, [candles])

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
  const candleIndexRef = useRef(candleIndexByTime)
  candleIndexRef.current = candleIndexByTime
  const onSelectRef = useRef(onSelectCandle)
  onSelectRef.current = onSelectCandle
  const isMeasureActiveRef = useRef(isMeasureActive)
  isMeasureActiveRef.current = isMeasureActive
  const rulerAnchorARef = useRef(rulerAnchorA)
  rulerAnchorARef.current = rulerAnchorA
  const rulerAnchorBRef = useRef(rulerAnchorB)
  rulerAnchorBRef.current = rulerAnchorB
  const recomputeRulerRef = useRef<() => void>(() => {})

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
          topColor: '#0B1120',
          bottomColor: '#070C17',
        },
        textColor: '#7E8FA8',
        fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
        fontSize: 11,
        panes: {
          separatorColor: 'rgba(255, 255, 255, 0.06)',
          separatorHoverColor: 'rgba(56, 189, 248, 0.40)',
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.035)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.035)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(148, 163, 184, 0.35)',
          style: LineStyle.Dashed,
          labelBackgroundColor: '#131B2E',
        },
        horzLine: {
          color: 'rgba(148, 163, 184, 0.35)',
          style: LineStyle.Dashed,
          labelBackgroundColor: '#131B2E',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.07)',
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.07)',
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
        if (isMeasureActiveRef.current && rulerAnchorARef.current && !rulerAnchorBRef.current) {
          setRulerHover(null)
        }
        return
      }
      const match = candleMapRef.current.get(param.time)
      setHoveredCandle(match ?? null)
      if (
        match &&
        isMeasureActiveRef.current &&
        rulerAnchorARef.current &&
        !rulerAnchorBRef.current
      ) {
        const idx = candleIndexRef.current.get(match.time) ?? 0
        setRulerHover({ time: match.time, price: match.close, index: idx })
      }
    }

    const handleClick = (param: MouseEventParams<Time>) => {
      if (!param.time || typeof param.time !== 'number') return
      const match = candleMapRef.current.get(param.time)
      if (!match) return

      if (isMeasureActiveRef.current) {
        const idx = candleIndexRef.current.get(match.time) ?? 0
        const anchor: RulerAnchor = { time: match.time, price: match.close, index: idx }
        if (!rulerAnchorARef.current || rulerAnchorBRef.current) {
          setRulerAnchorA(anchor)
          setRulerAnchorB(null)
          setRulerHover(null)
        } else {
          setRulerAnchorB(anchor)
          setRulerHover(null)
        }
        return
      }

      onSelectRef.current(match)
    }

    const handleRangeChange = () => {
      recomputeRulerRef.current()
    }

    chart.subscribeCrosshairMove(handleCrosshairMove)
    chart.subscribeClick(handleClick)
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeChange)

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) {
        chart.applyOptions({
          width: Math.floor(width),
          height: Math.floor(height),
        })
        recomputeRulerRef.current()
      }
    })
    resizeObserver.observe(el)

    chartRef.current = chart

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove)
      chart.unsubscribeClick(handleClick)
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRangeChange)
      resizeObserver.disconnect()
      if (priceLinesRef.current.length > 0 && primarySeriesRef.current) {
        for (const pl of priceLinesRef.current) {
          try {
            primarySeriesRef.current.removePriceLine(pl)
          } catch {
            // ignore
          }
        }
        priceLinesRef.current = []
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
      if (smaSeriesRef.current) {
        try {
          chart.removeSeries(smaSeriesRef.current)
        } catch {
          // ignore
        }
        smaSeriesRef.current = null
      }
      chart.remove()
      chartRef.current = null
      primarySeriesRef.current = null
      primaryModeRef.current = null
      volumeSeriesRef.current = null
    }
  }, [])

  // 2. Toggle shiftVisibleRangeOnNewBar cleanly during Replay
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    chart.applyOptions({
      timeScale: {
        shiftVisibleRangeOnNewBar: !isReplayActive,
      },
    })
  }, [isReplayActive])

  // 2b. Dynamically format right price scale with active currency symbol (skip when % benchmark mode is on)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const benchmarkActive = Boolean(showBenchmark && benchmark && benchmark.points.length > 0)
    chart.applyOptions({
      localization: {
        priceFormatter: benchmarkActive
          ? undefined
          : (price: number) => formatValueInCurrency(price, displayCode),
      },
    })
  }, [displayCode, showBenchmark, benchmark])

  // 3. Manage primary series ('line' AreaSeries vs 'candles' CandlestickSeries + Volume)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return

    const isPositiveArea = displayedNetPct >= 0
    const areaLineColor = isPositiveArea ? '#10B981' : '#F43F5E'
    const areaTopColor = isPositiveArea
      ? 'rgba(16, 185, 129, 0.22)'
      : 'rgba(244, 63, 94, 0.22)'
    const areaBottomColor = isPositiveArea
      ? 'rgba(16, 185, 129, 0.00)'
      : 'rgba(244, 63, 94, 0.00)'

    if (primaryModeRef.current !== chartMode || !primarySeriesRef.current) {
      if (priceLinesRef.current.length > 0 && primarySeriesRef.current) {
        for (const pl of priceLinesRef.current) {
          try {
            primarySeriesRef.current.removePriceLine(pl)
          } catch {
            // ignore
          }
        }
        priceLinesRef.current = []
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
            crosshairMarkerRadius: 3.5,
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
          panes[1].setStretchFactor(0.24)
        }
        primarySeriesRef.current = candleSeries
        volumeSeriesRef.current = volSeries
        markersPluginRef.current = createSeriesMarkers(candleSeries, [])
      }

      primaryModeRef.current = chartMode
    } else if (chartMode === 'line' && primarySeriesRef.current) {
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
      prev.fxFactor === fxFactor &&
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
          value: nextBar.close * fxFactor,
        })
      } else {
        ;(primarySeries as ISeriesApi<'Candlestick'>).update({
          time: nextBar.time as UTCTimestamp,
          open: nextBar.open * fxFactor,
          high: nextBar.high * fxFactor,
          low: nextBar.low * fxFactor,
          close: nextBar.close * fxFactor,
        })
        volumeSeriesRef.current?.update({
          time: nextBar.time as UTCTimestamp,
          value: nextBar.volume,
          color:
            nextBar.direction === 'bearish'
              ? 'rgba(244, 63, 94, 0.32)'
              : 'rgba(16, 185, 129, 0.32)',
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
        fxFactor,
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

    const lastClose =
      candles.length > 0 ? candles[candles.length - 1].close * fxFactor : 10
    let pricePrecision = displayCode === 'KRW' || displayCode === 'JPY' ? 0 : 2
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
          value: c.close * fxFactor,
        })),
      )
    } else {
      ;(primarySeries as ISeriesApi<'Candlestick'>).setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open * fxFactor,
          high: c.high * fxFactor,
          low: c.low * fxFactor,
          close: c.close * fxFactor,
        })),
      )
      volumeSeriesRef.current?.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color:
            c.direction === 'bearish'
              ? 'rgba(244, 63, 94, 0.32)'
              : 'rgba(16, 185, 129, 0.32)',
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
      fxFactor,
    }
    lastLoadedBarTimeRef.current = lastTime ?? 0
  }, [
    symbol,
    interval,
    activeRange,
    chartMode,
    candles,
    displayedNetPct,
    isReplayActive,
    fxFactor,
    displayCode,
  ])

  // 4. Benchmark Comparison Overlay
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
          color: '#38BDF8',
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

  // 5. Render Anomaly Pins + Selected Candle Marker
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
            ? isBull
              ? 'Jump'
              : 'Dip'
            : `${c.volumeRatio.toFixed(1)}× Vol`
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
              : '#38BDF8',
        shape: 'circle',
        text: activeTab === 'whatif' ? 'Entry' : 'Selected',
        size: 1.1,
      })
    }

    const sortedMarkers = Array.from(markerMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, marker]) => marker)

    plugin.setMarkers(sortedMarkers)
  }, [candles, candleByTime, showAnomalies, selectedCandle, activeTab, chartMode])

  // 6. Manage Horizontal Entry Price Lines (Replay / What-If / All Bought Shares)
  useEffect(() => {
    const primarySeries = primarySeriesRef.current
    if (!primarySeries) return

    for (const pl of priceLinesRef.current) {
      try {
        primarySeries.removePriceLine(pl)
      } catch {
        // ignore
      }
    }
    priceLinesRef.current = []

    const created: IPriceLine[] = []
    for (const overlay of priceLineOverlays) {
      if (!Number.isFinite(overlay.price) || overlay.price <= 0) continue
      const pl = primarySeries.createPriceLine({
        price: overlay.price * fxFactor,
        color: overlay.color,
        lineWidth: 1,
        lineStyle: overlay.dashed === false ? LineStyle.Solid : LineStyle.Dashed,
        axisLabelVisible: true,
        title: overlay.title,
      })
      created.push(pl)
    }
    priceLinesRef.current = created

    return () => {
      if (priceLinesRef.current.length > 0 && primarySeriesRef.current) {
        for (const pl of priceLinesRef.current) {
          try {
            primarySeriesRef.current.removePriceLine(pl)
          } catch {
            // ignore
          }
        }
        priceLinesRef.current = []
      }
    }
  }, [priceLineOverlays, symbol, chartMode, fxFactor])

  // 7. Plain-English 20-Bar Trend Line (SMA-20 via Lightweight Charts v5 LineSeries)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return

    if (!showTrendLine || candles.length < 20) {
      if (smaSeriesRef.current) {
        try {
          chart.removeSeries(smaSeriesRef.current)
        } catch {
          // ignore
        }
        smaSeriesRef.current = null
      }
      smaMapRef.current = new Map()
      setLiveSmaValue(null)
      return
    }

    // Re-create cleanly if series missing
    if (!smaSeriesRef.current) {
      smaSeriesRef.current = chart.addSeries(
        LineSeries,
        {
          color: '#38BDF8',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        },
        0,
      )
    }

    const nextMap = new Map<number, number>()
    const points: { time: UTCTimestamp; value: number }[] = []
    let windowSum = 0

    for (let i = 0; i < candles.length; i++) {
      windowSum += candles[i].close
      if (i >= 20) {
        windowSum -= candles[i - 20].close
      }
      if (i >= 19) {
        const smaNative = windowSum / 20
        nextMap.set(candles[i].time, smaNative)
        points.push({
          time: candles[i].time as UTCTimestamp,
          value: smaNative * fxFactor,
        })
      }
    }

    smaMapRef.current = nextMap
    smaSeriesRef.current.setData(points)
    setLiveSmaValue(points.length > 0 ? nextMap.get(candles[candles.length - 1].time) ?? null : null)
  }, [showTrendLine, candles, fxFactor, chartMode])

  // 8. Live 1-Second Binance WebSocket Incremental Updates (exact fxFactor scaling, zero React re-renders)
  const applyLiveTick = useCallback(
    (tick: BinanceLiveTick) => {
      if (isReplayActive || candles.length === 0) return
      if (
        tick.symbol.toUpperCase() !== symbol.toUpperCase() ||
        tick.interval !== interval
      ) {
        return
      }
      const primarySeries = primarySeriesRef.current
      if (!primarySeries) return

      // Guard: never send out-of-order timestamps to Lightweight Charts v5
      if (tick.time < lastLoadedBarTimeRef.current) return

      const convOpen = tick.open * fxFactor
      const convHigh = tick.high * fxFactor
      const convLow = tick.low * fxFactor
      const convClose = tick.close * fxFactor

      if (chartMode === 'line') {
        const lastBar = candles[candles.length - 1]
        const prevBarClose =
          tick.time === lastBar.time && candles.length >= 2
            ? candles[candles.length - 2].close
            : lastBar.close
        const isUp = tick.close >= prevBarClose
        ;(primarySeries as ISeriesApi<'Area'>).update({
          time: tick.time as UTCTimestamp,
          value: convClose,
          lineColor: isUp ? '#10B981' : '#F43F5E',
          topColor: isUp ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.22)',
          bottomColor: isUp ? 'rgba(16, 185, 129, 0.00)' : 'rgba(244, 63, 94, 0.00)',
        })
      } else {
        ;(primarySeries as ISeriesApi<'Candlestick'>).update({
          time: tick.time as UTCTimestamp,
          open: convOpen,
          high: convHigh,
          low: convLow,
          close: convClose,
        })
        volumeSeriesRef.current?.update({
          time: tick.time as UTCTimestamp,
          value: tick.volume,
          color:
            tick.close < tick.open
              ? 'rgba(244, 63, 94, 0.32)'
              : 'rgba(16, 185, 129, 0.32)',
        })
      }

      lastLoadedBarTimeRef.current = tick.time

      // Keep HUD hover map synced with live OHLC
      const existing = candleMapRef.current.get(tick.time) ?? candles[candles.length - 1]
      if (existing) {
        const pct =
          tick.open > 0 ? ((tick.close - tick.open) / tick.open) * 100 : 0
        candleMapRef.current.set(tick.time, {
          ...existing,
          time: tick.time,
          open: tick.open,
          high: tick.high,
          low: tick.low,
          close: tick.close,
          volume: tick.volume,
          pctChange: Number(pct.toFixed(2)),
          direction:
            tick.close > tick.open
              ? 'bullish'
              : tick.close < tick.open
                ? 'bearish'
                : 'neutral',
        })
      }

      // Keep final SMA-20 point synced cleanly on live ticks
      if (showTrendLine && smaSeriesRef.current && candles.length >= 20) {
        const lastLoaded = candles[candles.length - 1]
        const prior19 =
          tick.time === lastLoaded.time
            ? candles.slice(-20, -1)
            : candles.slice(-19)
        if (prior19.length === 19) {
          let sum = tick.close
          for (const bar of prior19) sum += bar.close
          const liveSma = sum / 20
          smaMapRef.current.set(tick.time, liveSma)
          smaSeriesRef.current.update({
            time: tick.time as UTCTimestamp,
            value: liveSma * fxFactor,
          })
          setLiveSmaValue(liveSma)
        }
      }
    },
    [isReplayActive, symbol, interval, chartMode, fxFactor, candles, showTrendLine],
  )

  useEffect(() => {
    if (!subscribeLiveTick || isReplayActive) return
    return subscribeLiveTick(applyLiveTick)
  }, [subscribeLiveTick, isReplayActive, applyLiveTick])

  useEffect(() => {
    if (!liveTick) return
    applyLiveTick(liveTick)
  }, [liveTick, applyLiveTick])

  // 9. Reset Dip Ruler anchors when exiting ruler mode or switching asset/timeframe/style
  useEffect(() => {
    if (!isMeasureActive) {
      setRulerAnchorA(null)
      setRulerAnchorB(null)
      setRulerHover(null)
      setRulerCoords(null)
    }
  }, [isMeasureActive])

  useEffect(() => {
    setRulerAnchorA(null)
    setRulerAnchorB(null)
    setRulerHover(null)
    setRulerCoords(null)
  }, [symbol, interval, activeRange, chartMode])

  // Escape key cleanly clears & exits Measure mode
  useEffect(() => {
    if (!isMeasureActive) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRulerAnchorA(null)
        setRulerAnchorB(null)
        setRulerHover(null)
        setRulerCoords(null)
        onExitMeasure()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isMeasureActive, onExitMeasure])

  // Coordinate-synced ruler box computation (zero flicker on pan/zoom/resize/currency change)
  const activeRulerEnd = rulerAnchorB ?? rulerHover

  const recomputeRulerCoords = useCallback(() => {
    const chart = chartRef.current
    const primarySeries = primarySeriesRef.current
    const el = containerRef.current
    if (!chart || !primarySeries || !el || !isMeasureActive || !rulerAnchorA) {
      setRulerCoords(null)
      return
    }

    const x1 = chart.timeScale().timeToCoordinate(rulerAnchorA.time as UTCTimestamp)
    const y1 = primarySeries.priceToCoordinate(rulerAnchorA.price * fxFactor)
    if (x1 === null || y1 === null) {
      setRulerCoords(null)
      return
    }

    let x2: number | null = null
    let y2: number | null = null
    if (activeRulerEnd) {
      const cx2 = chart.timeScale().timeToCoordinate(activeRulerEnd.time as UTCTimestamp)
      const cy2 = primarySeries.priceToCoordinate(activeRulerEnd.price * fxFactor)
      if (cx2 !== null && cy2 !== null) {
        x2 = cx2
        y2 = cy2
      }
    }

    setRulerCoords({
      x1,
      y1,
      x2,
      y2,
      containerWidth: el.clientWidth,
      containerHeight: el.clientHeight,
    })
  }, [isMeasureActive, rulerAnchorA, activeRulerEnd, fxFactor])

  recomputeRulerRef.current = recomputeRulerCoords

  useEffect(() => {
    recomputeRulerCoords()
  }, [recomputeRulerCoords, candles, showBenchmark, chartMode])

  const hudCandle = hoveredCandle ?? selectedCandle
  const backdropInterval = (activeRange ?? interval).toUpperCase()
  const displayedSma =
    showTrendLine && candles.length >= 20
      ? (hudCandle ? smaMapRef.current.get(hudCandle.time) : undefined) ?? liveSmaValue
      : null

  const rulerMetrics = useMemo(() => {
    if (!rulerAnchorA || !activeRulerEnd) return null
    const priceDelta = activeRulerEnd.price - rulerAnchorA.price
    const pctChange =
      rulerAnchorA.price > 0 ? (priceDelta / rulerAnchorA.price) * 100 : 0
    const timeDiff = Math.abs(activeRulerEnd.time - rulerAnchorA.time)
    const barCount = Math.abs(activeRulerEnd.index - rulerAnchorA.index)
    return {
      priceDelta,
      pctChange,
      isGain: priceDelta >= 0,
      durationLabel: formatDurationSpan(timeDiff),
      barCount,
    }
  }, [rulerAnchorA, activeRulerEnd])

  return (
    <div className="relative w-full h-full flex flex-col bg-[#070C17] select-none">
      {/* Subtle Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-12 left-3.5 z-[2] font-display text-lg sm:text-xl font-bold tracking-[-0.02em] uppercase"
        style={{ color: 'rgba(255, 255, 255, 0.05)' }}
      >
        {displaySymbol} · {backdropInterval}
        {assetType ? ` · ${assetType}` : ''}
      </div>

      {/* Soft Floating Top-Left Price Pill HUD */}
      <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-col items-start gap-1.5 max-w-[calc(100%-84px)]">
        {hudCandle && (
          <div className="bg-[#0B1120]/85 backdrop-blur-md border border-white/[0.08] rounded-full flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3.5 py-1 text-[11px] tabular-nums shadow-lg">
            <span className="text-[#94A3B8]">
              {formatCandleTimestamp(hudCandle.time, interval)}
            </span>
            {chartMode === 'line' ? (
              <>
                <span
                  className={
                    displayedNetPct >= 0
                      ? 'text-emerald-400 font-semibold'
                      : 'text-rose-400 font-semibold'
                  }
                >
                  {formatMoney(hudCandle.close, currency)}
                </span>
                <span
                  className={
                    hudCandle.pctChange >= 0
                      ? 'text-emerald-400 font-medium'
                      : 'text-rose-400 font-medium'
                  }
                >
                  {formatPct(hudCandle.pctChange)}
                </span>
              </>
            ) : (
              <>
                <span>
                  <span className="text-[#64748B] mr-1">O</span>
                  <span className="text-white">{formatMoney(hudCandle.open, currency)}</span>
                </span>
                <span>
                  <span className="text-[#64748B] mr-1">H</span>
                  <span className="text-white">{formatMoney(hudCandle.high, currency)}</span>
                </span>
                <span>
                  <span className="text-[#64748B] mr-1">L</span>
                  <span className="text-white">{formatMoney(hudCandle.low, currency)}</span>
                </span>
                <span>
                  <span className="text-[#64748B] mr-1">C</span>
                  <span
                    className={
                      hudCandle.direction === 'bearish'
                        ? 'text-rose-400 font-semibold'
                        : 'text-emerald-400 font-semibold'
                    }
                  >
                    {formatMoney(hudCandle.close, currency)}
                  </span>
                </span>
                <span
                  className={
                    hudCandle.pctChange >= 0
                      ? 'text-emerald-400 font-medium'
                      : 'text-rose-400 font-medium'
                  }
                >
                  {formatPct(hudCandle.pctChange)}
                </span>
                <span className="text-[#94A3B8]">
                  Vol {formatVolume(hudCandle.volume)}{' '}
                  <span className="text-[#64748B]">
                    ({hudCandle.volumeRatio.toFixed(1)}×)
                  </span>
                </span>
              </>
            )}
            {hudCandle.isAnomaly && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">
                Big Move
              </span>
            )}
            {displayedSma !== null && (
              <span className="inline-flex items-center gap-1.5 text-sky-300 font-medium pl-1 border-l border-white/[0.10]">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                <span>20-Avg: {formatMoney(displayedSma, currency)}</span>
              </span>
            )}
          </div>
        )}

        {showBenchmark && benchmark && (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B1120]/85 backdrop-blur-md border border-sky-400/30 text-[11px] text-sky-300">
            <span className="w-3.5 border-t border-dashed border-sky-400" />
            <span>
              {displaySymbol} vs {benchmark.benchmarkName} (% comparison)
            </span>
          </div>
        )}

        {isMeasureActive && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-sky-500/15 backdrop-blur-md border border-sky-400/35 text-[11px] font-medium text-sky-200 shadow-lg">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
            <span>
              {!rulerAnchorA
                ? 'Click start point, then end point · Esc to exit'
                : !rulerAnchorB
                  ? 'Click end point to lock · Esc to exit'
                  : 'Click anywhere to measure again · Esc to exit'}
            </span>
          </div>
        )}

        {isPickingReplayCutoff && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/15 backdrop-blur-md border border-amber-400/40 text-xs font-medium text-amber-200">
            Click any candle on the chart to pick your starting point
          </div>
        )}
      </div>

      {/* Coordinate-Synced 2-Click Dip Ruler Overlay */}
      {isMeasureActive && rulerCoords && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
        >
          <svg
            width={rulerCoords.containerWidth}
            height={rulerCoords.containerHeight}
            className="w-full h-full block"
          >
            {rulerCoords.x2 !== null && rulerCoords.y2 !== null && rulerMetrics && (
              <>
                <rect
                  x={Math.min(rulerCoords.x1, rulerCoords.x2)}
                  y={Math.min(rulerCoords.y1, rulerCoords.y2)}
                  width={Math.max(2, Math.abs(rulerCoords.x2 - rulerCoords.x1))}
                  height={Math.max(2, Math.abs(rulerCoords.y2 - rulerCoords.y1))}
                  fill={
                    rulerMetrics.isGain
                      ? 'rgba(16, 185, 129, 0.14)'
                      : 'rgba(244, 63, 94, 0.14)'
                  }
                  stroke={rulerMetrics.isGain ? '#34D399' : '#FB7185'}
                  strokeWidth="1.25"
                  strokeDasharray="4 4"
                  rx="4"
                />
                <line
                  x1={rulerCoords.x1}
                  y1={rulerCoords.y1}
                  x2={rulerCoords.x2}
                  y2={rulerCoords.y2}
                  stroke={rulerMetrics.isGain ? '#34D399' : '#FB7185'}
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  strokeOpacity="0.85"
                />
                <circle
                  cx={rulerCoords.x2}
                  cy={rulerCoords.y2}
                  r="6"
                  fill={rulerMetrics.isGain ? '#34D399' : '#FB7185'}
                  fillOpacity="0.25"
                />
                <circle
                  cx={rulerCoords.x2}
                  cy={rulerCoords.y2}
                  r="3.2"
                  fill={rulerMetrics.isGain ? '#34D399' : '#FB7185'}
                  stroke="#070C17"
                  strokeWidth="1.5"
                />
              </>
            )}

            {/* Anchor A glowing dot */}
            <circle
              cx={rulerCoords.x1}
              cy={rulerCoords.y1}
              r="6.5"
              fill={
                rulerMetrics
                  ? rulerMetrics.isGain
                    ? '#34D399'
                    : '#FB7185'
                  : '#38BDF8'
              }
              fillOpacity="0.25"
            />
            <circle
              cx={rulerCoords.x1}
              cy={rulerCoords.y1}
              r="3.4"
              fill={
                rulerMetrics
                  ? rulerMetrics.isGain
                    ? '#34D399'
                    : '#FB7185'
                  : '#38BDF8'
              }
              stroke="#070C17"
              strokeWidth="1.5"
            />
          </svg>

          {/* Floating Frosted-Glass Measurement Pill Badge */}
          {rulerCoords.x2 !== null && rulerCoords.y2 !== null && rulerMetrics && (() => {
            const boxTop = Math.min(rulerCoords.y1, rulerCoords.y2)
            const boxBottom = Math.max(rulerCoords.y1, rulerCoords.y2)
            const centerX = (rulerCoords.x1 + rulerCoords.x2) / 2
            const clampedLeft = Math.max(
              118,
              Math.min(rulerCoords.containerWidth - 118, centerX),
            )
            const placeAbove = boxTop > 64
            const topPx = placeAbove
              ? Math.max(46, boxTop - 44)
              : Math.min(rulerCoords.containerHeight - 54, boxBottom + 10)

            return (
              <div
                style={{
                  left: `${clampedLeft}px`,
                  top: `${topPx}px`,
                  transform: 'translateX(-50%)',
                }}
                className={`absolute rounded-full px-3.5 py-1.5 backdrop-blur-xl shadow-2xl border whitespace-nowrap tabular-nums flex items-center gap-2 text-xs ${
                  rulerMetrics.isGain
                    ? 'bg-[#091518]/92 border-emerald-400/45 text-emerald-200'
                    : 'bg-[#190C13]/92 border-rose-400/45 text-rose-200'
                }`}
              >
                <span
                  className={`font-display font-bold ${
                    rulerMetrics.isGain ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {formatPct(rulerMetrics.pctChange, 2)}
                </span>
                <span className="text-white/90 font-semibold">
                  {formatMoney(rulerMetrics.priceDelta, currency, {
                    signed: true,
                    kind: 'price',
                  })}
                </span>
                <span className="text-[11px] text-[#94A3B8] border-l border-white/[0.14] pl-2">
                  {rulerMetrics.durationLabel}
                  {rulerMetrics.barCount > 0
                    ? ` · ${rulerMetrics.barCount} ${rulerMetrics.barCount === 1 ? 'bar' : 'bars'}`
                    : ''}
                </span>
              </div>
            )
          })()}
        </div>
      )}

      {/* Subtle Bottom-Left Hint (clear of TradingView attribution mark & price scale) */}
      <div className="pointer-events-none absolute bottom-10 left-16 z-10 max-w-[calc(100%-150px)] truncate text-[11px] text-[#64748B] bg-[#0B1120]/82 backdrop-blur-sm px-2.5 py-1 border border-white/[0.06] rounded-full">
        {isMeasureActive
          ? 'Dip Ruler active · Click two points to measure · Esc to exit'
          : isPickingReplayCutoff
            ? 'Picking starting bar…'
            : isReplayActive
              ? 'Practice Replay · Future bars hidden'
              : chartMode === 'line'
                ? 'Click any point to inspect · Scroll to zoom'
                : 'Click any candle to see why it moved · Scroll to zoom'}
      </div>

      <div
        ref={containerRef}
        className={`w-full flex-1 min-h-0 ${
          isPickingReplayCutoff || isMeasureActive ? 'cursor-crosshair' : ''
        }`}
      />
    </div>
  )
})
