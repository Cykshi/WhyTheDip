import { useCallback, useEffect, useRef, useState } from 'react'
import type { AssetType, IntervalKey } from '../types'

export interface BinanceLiveTick {
  symbol: string
  streamSymbol: string
  interval: IntervalKey
  time: number // Candle open time in unix seconds
  open: number
  high: number
  low: number
  close: number
  volume: number
  isClosed: boolean
  receivedAt: number
}

export type LiveTickListener = (tick: BinanceLiveTick) => void
export type LiveTickSubscribe = (listener: LiveTickListener) => () => void

interface UseBinanceLiveStreamParams {
  symbol: string | null | undefined
  assetType: AssetType | string | null | undefined
  interval: IntervalKey
  enabled: boolean
  /** Emit throttled React state ticks (e.g., for Play Money tab) at most every throttleMs. */
  emitThrottled?: boolean
  throttleMs?: number
}

interface UseBinanceLiveStreamResult {
  isLive: boolean
  /** Zero-re-render pub-sub emitter for LivePriceReadout & CandleChart canvas updates. */
  subscribe: LiveTickSubscribe
  /** Throttled tick (updates at most once every 2.5s or >=0.25% move when emitThrottled=true). */
  throttledTick: BinanceLiveTick | null
}

const VALID_BINANCE_INTERVALS: Record<IntervalKey, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '4h': '4h',
  '1d': '1d',
  '1w': '1w',
}

function resolveBinanceStreamSymbol(
  symbol: string | null | undefined,
  assetType: AssetType | string | null | undefined,
): string | null {
  if (!symbol || String(assetType || '').toUpperCase() !== 'CRYPTO') return null
  const upper = symbol.trim().toUpperCase()
  if (
    !upper ||
    upper.startsWith('DEX:') ||
    upper.endsWith('.NS') ||
    upper.endsWith('.BO')
  ) {
    return null
  }
  const normalized = upper.endsWith('-USD') ? `${upper.slice(0, -4)}USDT` : upper
  if (!/^[A-Z0-9]{2,20}USDT$/.test(normalized)) return null
  return normalized.toLowerCase()
}

export function useBinanceLiveStream({
  symbol,
  assetType,
  interval,
  enabled,
  emitThrottled = false,
  throttleMs = 2500,
}: UseBinanceLiveStreamParams): UseBinanceLiveStreamResult {
  const [isLive, setIsLive] = useState(false)
  const [throttledTick, setThrottledTick] = useState<BinanceLiveTick | null>(null)

  const listenersRef = useRef<Set<LiveTickListener>>(new Set())
  const latestTickRef = useRef<BinanceLiveTick | null>(null)
  const emitThrottledRef = useRef<boolean>(emitThrottled)
  emitThrottledRef.current = emitThrottled
  const throttleMsRef = useRef<number>(throttleMs)
  throttleMsRef.current = throttleMs
  const lastThrottledAtRef = useRef<number>(0)
  const lastThrottledCloseRef = useRef<number | null>(null)

  const subscribe = useCallback<LiveTickSubscribe>((listener) => {
    listenersRef.current.add(listener)
    // Immediately hydrate late subscribers with the freshest tick if available
    if (latestTickRef.current) {
      listener(latestTickRef.current)
    }
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  // When user switches into Play Money tab while stream is active, hydrate immediately once
  useEffect(() => {
    if (emitThrottled && latestTickRef.current) {
      setThrottledTick(latestTickRef.current)
      lastThrottledAtRef.current = Date.now()
      lastThrottledCloseRef.current = latestTickRef.current.close
    }
  }, [emitThrottled])

  const streamSym = enabled ? resolveBinanceStreamSymbol(symbol, assetType) : null
  const binanceInterval = VALID_BINANCE_INTERVALS[interval] ?? '1d'

  useEffect(() => {
    setIsLive(false)
    setThrottledTick(null)
    latestTickRef.current = null
    lastThrottledAtRef.current = 0
    lastThrottledCloseRef.current = null

    if (!enabled || !streamSym || !symbol) {
      return
    }

    let disposed = false
    let activeSocket: WebSocket | null = null
    let openedOnce = false
    let triedFallback = false

    const primaryUrl = `wss://data-stream.binance.vision/ws/${streamSym}@kline_${binanceInterval}`
    const fallbackUrl = `wss://stream.binance.com:9443/ws/${streamSym}@kline_${binanceInterval}`

    const cleanupSocket = (ws: WebSocket | null) => {
      if (!ws) return
      ws.onopen = null
      ws.onmessage = null
      ws.onerror = null
      ws.onclose = null
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close()
        }
      } catch {
        // ignore close errors
      }
    }

    const connect = (url: string) => {
      if (disposed) return
      let ws: WebSocket
      try {
        ws = new WebSocket(url)
      } catch {
        if (!triedFallback) {
          triedFallback = true
          connect(fallbackUrl)
        }
        return
      }
      activeSocket = ws

      ws.onopen = () => {
        if (disposed) {
          cleanupSocket(ws)
          return
        }
        openedOnce = true
        setIsLive(true)
      }

      ws.onmessage = (event) => {
        if (disposed) return
        try {
          const msg = JSON.parse(String(event.data)) as {
            k?: {
              t?: number
              o?: string
              h?: string
              l?: string
              c?: string
              v?: string
              x?: boolean
            }
          }
          const k = msg?.k
          if (!k || typeof k.t !== 'number') return

          const openTimeSec = Math.floor(k.t / 1000)
          const open = Number(k.o)
          const high = Number(k.h)
          const low = Number(k.l)
          const close = Number(k.c)
          const volume = Number(k.v)

          if (
            !Number.isFinite(openTimeSec) ||
            !Number.isFinite(open) ||
            !Number.isFinite(high) ||
            !Number.isFinite(low) ||
            !Number.isFinite(close) ||
            close <= 0
          ) {
            return
          }

          const nowMs = Date.now()
          const tick: BinanceLiveTick = {
            symbol,
            streamSymbol: streamSym.toUpperCase(),
            interval,
            time: openTimeSec,
            open,
            high,
            low,
            close,
            volume: Number.isFinite(volume) ? volume : 0,
            isClosed: Boolean(k.x),
            receivedAt: nowMs,
          }

          latestTickRef.current = tick

          // Notify focused direct subscribers (LivePriceReadout + CandleChart) without re-rendering App
          for (const listener of listenersRef.current) {
            listener(tick)
          }

          // Optional throttled state update for secondary consumers (Play Money holdings)
          if (emitThrottledRef.current) {
            const elapsed = nowMs - lastThrottledAtRef.current
            const prevClose = lastThrottledCloseRef.current
            const pctMove =
              prevClose && prevClose > 0 ? Math.abs(close - prevClose) / prevClose : 1
            if (elapsed >= throttleMsRef.current || pctMove >= 0.0025) {
              lastThrottledAtRef.current = nowMs
              lastThrottledCloseRef.current = close
              setThrottledTick(tick)
            }
          }
        } catch {
          // ignore malformed messages silently
        }
      }

      ws.onerror = () => {
        if (disposed) return
        if (!openedOnce && !triedFallback) {
          triedFallback = true
          cleanupSocket(ws)
          connect(fallbackUrl)
        }
      }

      ws.onclose = () => {
        if (disposed) return
        if (!openedOnce && !triedFallback) {
          triedFallback = true
          cleanupSocket(ws)
          connect(fallbackUrl)
          return
        }
        setIsLive(false)
      }
    }

    connect(primaryUrl)

    return () => {
      disposed = true
      cleanupSocket(activeSocket)
      activeSocket = null
      latestTickRef.current = null
      setIsLive(false)
      setThrottledTick(null)
    }
  }, [enabled, streamSym, symbol, binanceInterval, interval])

  return { isLive, subscribe, throttledTick }
}
