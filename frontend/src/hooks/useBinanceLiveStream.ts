import { useEffect, useRef, useState } from 'react'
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

interface UseBinanceLiveStreamParams {
  symbol: string | null | undefined
  assetType: AssetType | string | null | undefined
  interval: IntervalKey
  enabled: boolean
}

interface UseBinanceLiveStreamResult {
  isLive: boolean
  latestTick: BinanceLiveTick | null
  tickFlash: 'up' | 'down' | null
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
}: UseBinanceLiveStreamParams): UseBinanceLiveStreamResult {
  const [isLive, setIsLive] = useState(false)
  const [latestTick, setLatestTick] = useState<BinanceLiveTick | null>(null)
  const [tickFlash, setTickFlash] = useState<'up' | 'down' | null>(null)

  const prevCloseRef = useRef<number | null>(null)
  const flashTimerRef = useRef<number | null>(null)

  const streamSym = enabled ? resolveBinanceStreamSymbol(symbol, assetType) : null
  const binanceInterval = VALID_BINANCE_INTERVALS[interval] ?? '1d'

  useEffect(() => {
    setIsLive(false)
    setLatestTick(null)
    setTickFlash(null)
    prevCloseRef.current = null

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

          const prevClose = prevCloseRef.current
          if (prevClose !== null && close !== prevClose) {
            const dir: 'up' | 'down' = close > prevClose ? 'up' : 'down'
            setTickFlash(dir)
            if (flashTimerRef.current !== null) {
              window.clearTimeout(flashTimerRef.current)
            }
            flashTimerRef.current = window.setTimeout(() => {
              setTickFlash(null)
              flashTimerRef.current = null
            }, 350)
          }
          prevCloseRef.current = close

          setLatestTick({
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
            receivedAt: Date.now(),
          })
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
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current)
        flashTimerRef.current = null
      }
      setIsLive(false)
      setLatestTick(null)
      setTickFlash(null)
    }
  }, [enabled, streamSym, symbol, binanceInterval, interval])

  return { isLive, latestTick, tickFlash }
}
