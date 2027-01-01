import type {
  BenchmarkResponse,
  CandlesResponse,
  CatalystResponse,
  DossierResponse,
  IntervalKey,
  RangeKey,
  TickerSearchResult,
  WhatIfResponse,
} from '../types'

const RAW_API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (import.meta.env.VITE_API_BASE as string | undefined) ??
  ''

export const API_BASE = RAW_API_BASE.trim().replace(/\/+$/, '')

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 65_000,
): Promise<Response> {
  const controller = new AbortController()
  const externalSignal = init.signal

  const onExternalAbort = () => controller.abort(externalSignal?.reason)
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason)
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  const timer = window.setTimeout(() => {
    controller.abort(new DOMException('Request timed out', 'TimeoutError'))
  }, timeoutMs)

  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    window.clearTimeout(timer)
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort)
    }
  }
}

export async function pingHealth(
  signal?: AbortSignal,
  timeoutMs = 65_000,
): Promise<{ status: string; milestone?: string }> {
  const res = await fetchWithTimeout(`${API_BASE}/api/health`, { signal }, timeoutMs)
  if (!res.ok) {
    throw new Error(await parseError(res))
  }
  return (await res.json()) as { status: string; milestone?: string }
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: string }
    if (data?.detail) return data.detail
  } catch {
    // ignore JSON parse error
  }
  return `Request failed with status ${res.status}`
}

export async function searchTickers(
  query: string,
  signal?: AbortSignal,
): Promise<TickerSearchResult[]> {
  const params = new URLSearchParams({ q: query })
  const res = await fetch(`${API_BASE}/api/search?${params.toString()}`, { signal })
  if (!res.ok) {
    throw new Error(await parseError(res))
  }
  const data = (await res.json()) as { results: TickerSearchResult[] }
  return data.results
}

export async function fetchCandles(
  symbol: string,
  interval: IntervalKey,
  signal?: AbortSignal,
  timeoutMs = 65_000,
  range?: RangeKey | null,
): Promise<CandlesResponse> {
  const params = new URLSearchParams({ symbol })
  if (range) {
    params.set('range', range)
  } else {
    params.set('interval', interval)
  }
  const res = await fetchWithTimeout(
    `${API_BASE}/api/candles?${params.toString()}`,
    { signal },
    timeoutMs,
  )
  if (!res.ok) {
    throw new Error(await parseError(res))
  }
  return (await res.json()) as CandlesResponse
}

export async function runWhatIf(
  payload: {
    symbol: string
    interval: IntervalKey
    range?: RangeKey | null
    entryTime: number
    amount: number
  },
  signal?: AbortSignal,
): Promise<WhatIfResponse> {
  const res = await fetch(`${API_BASE}/api/what-if`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  if (!res.ok) {
    throw new Error(await parseError(res))
  }
  return (await res.json()) as WhatIfResponse
}

export async function fetchCatalyst(
  symbol: string,
  timestamp: number,
  interval: IntervalKey,
  signal?: AbortSignal,
): Promise<CatalystResponse> {
  const params = new URLSearchParams({
    symbol,
    timestamp: String(timestamp),
    interval,
  })
  const res = await fetch(`${API_BASE}/api/catalyst?${params.toString()}`, { signal })
  if (!res.ok) {
    throw new Error(await parseError(res))
  }
  return (await res.json()) as CatalystResponse
}

export async function fetchDossier(
  symbol: string,
  signal?: AbortSignal,
): Promise<DossierResponse> {
  const params = new URLSearchParams({ symbol })
  const res = await fetch(`${API_BASE}/api/dossier?${params.toString()}`, { signal })
  if (!res.ok) {
    throw new Error(await parseError(res))
  }
  return (await res.json()) as DossierResponse
}

export async function fetchBenchmark(
  symbol: string,
  interval: IntervalKey,
  signal?: AbortSignal,
): Promise<BenchmarkResponse> {
  const params = new URLSearchParams({ symbol, interval })
  const res = await fetch(`${API_BASE}/api/benchmark?${params.toString()}`, { signal })
  if (!res.ok) {
    throw new Error(await parseError(res))
  }
  return (await res.json()) as BenchmarkResponse
}

export function formatPrice(value: number, currency = '$'): string {
  if (!Number.isFinite(value)) return `${currency}—`
  const abs = Math.abs(value)
  let decimals = 2
  if (abs > 0 && abs < 0.001) decimals = 7
  else if (abs > 0 && abs < 0.01) decimals = 6
  else if (abs > 0 && abs < 1) decimals = 4
  else if (abs >= 10000) decimals = 2

  const locale = currency === '₹' ? 'en-IN' : 'en-US'
  return `${currency}${value.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`
}

export function formatMoney(value: number, currency = '$', signed = false): string {
  if (!Number.isFinite(value)) return `${currency}—`
  const locale = currency === '₹' ? 'en-IN' : 'en-US'
  const abs = Math.abs(value)
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  if (value < 0) return `-${currency}${formatted}`
  if (signed && value > 0) return `+${currency}${formatted}`
  return `${currency}${formatted}`
}

export function formatPct(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '0.00%'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(decimals)}%`
}

export function formatVolume(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0'
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`
  if (value >= 10) return value.toFixed(0)
  return value.toFixed(2)
}

export function formatShares(shares: number): string {
  if (!Number.isFinite(shares)) return '0'
  if (shares >= 100) return shares.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (shares >= 1) return shares.toLocaleString('en-US', { maximumFractionDigits: 4 })
  return shares.toLocaleString('en-US', { maximumFractionDigits: 6 })
}

export function isIntradayInterval(interval: IntervalKey): boolean {
  return interval !== '1d' && interval !== '1w'
}

export function formatCandleTimestamp(unixSeconds: number, interval: IntervalKey): string {
  const date = new Date(unixSeconds * 1000)
  if (isIntradayInterval(interval)) {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatShortDate(unixSeconds: number, interval: IntervalKey): string {
  const date = new Date(unixSeconds * 1000)
  if (isIntradayInterval(interval)) {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: '2-digit',
    timeZone: 'UTC',
  })
}

export function formatIsoDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
