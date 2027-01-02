import type {
  BenchmarkResponse,
  CandlesResponse,
  CatalystResponse,
  DossierResponse,
  FxRatesResponse,
  HomeFeedResponse,
  IntervalKey,
  LearnChallengeMarket,
  LearnChallengeResponse,
  MarketCardItem,
  NewsCategory,
  NewsFeedResponse,
  RangeKey,
  TickerSearchResult,
  WhatIfResponse,
} from '../types'

const RAW_API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (import.meta.env.VITE_API_BASE as string | undefined) ??
  ''

export const API_BASE = RAW_API_BASE.trim().replace(/\/+$/, '')

export const DEFAULT_TIMEOUT_MS = 12_000

export class ApiError extends Error {
  readonly status: number
  readonly retryAfterSeconds: number | null
  readonly isNetworkError: boolean
  readonly isTimeout: boolean

  constructor(
    message: string,
    opts?: {
      status?: number
      retryAfterSeconds?: number | null
      isNetworkError?: boolean
      isTimeout?: boolean
    },
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = opts?.status ?? 0
    this.retryAfterSeconds = opts?.retryAfterSeconds ?? null
    this.isNetworkError = Boolean(opts?.isNetworkError)
    this.isTimeout = Boolean(opts?.isTimeout)
  }
}

export function isNetworkApiError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.isNetworkError || err.isTimeout || err.status === 0
  }
  return err instanceof TypeError
}

function parseRetryAfterHeader(res: Response): number | null {
  const raw = res.headers.get('Retry-After')
  if (!raw) return null
  const asNum = Number(raw.trim())
  if (Number.isFinite(asNum) && asNum > 0) return Math.ceil(asNum)
  const asDate = Date.parse(raw)
  if (!Number.isNaN(asDate)) {
    const diff = Math.ceil((asDate - Date.now()) / 1000)
    return diff > 0 ? diff : null
  }
  return null
}

async function buildApiErrorFromResponse(res: Response): Promise<ApiError> {
  let detail: string | null = null
  try {
    const data = (await res.json()) as { detail?: unknown }
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      detail = data.detail.trim()
    } else if (Array.isArray(data?.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: string } | undefined
      if (first?.msg) detail = first.msg
    }
  } catch {
    // ignore JSON parse error
  }

  const retryAfterSeconds = res.status === 429 ? parseRetryAfterHeader(res) : null

  if (res.status === 429) {
    const fallback = retryAfterSeconds
      ? `Too many attempts. Please wait ${
          retryAfterSeconds >= 60
            ? `${Math.ceil(retryAfterSeconds / 60)} min`
            : `${retryAfterSeconds} sec`
        } and try again.`
      : 'Too many requests right now. Please wait a moment and try again.'
    return new ApiError(detail || fallback, {
      status: 429,
      retryAfterSeconds,
    })
  }

  if (res.status === 503 || res.status === 502 || res.status === 504) {
    return new ApiError(
      detail || 'Market data feed is temporarily unavailable. Please try again shortly.',
      { status: res.status },
    )
  }

  return new ApiError(detail || `Something went wrong (error ${res.status}).`, {
    status: res.status,
  })
}

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export async function apiFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController()
  const externalSignal = init.signal
  let timedOut = false

  const onExternalAbort = () => controller.abort(externalSignal?.reason)
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason)
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort(new DOMException('Request timed out', 'TimeoutError'))
  }, timeoutMs)

  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  if (STATE_CHANGING_METHODS.has(method) && !headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'WhyTheDip')
  }

  try {
    return await fetch(url, {
      ...init,
      headers,
      credentials: init.credentials ?? 'include',
      signal: controller.signal,
    })
  } catch (err: unknown) {
    // Preserve intentional caller cancellations (e.g., React useEffect unmount)
    if (externalSignal?.aborted) {
      throw err
    }
    if (timedOut || (err instanceof DOMException && err.name === 'TimeoutError')) {
      throw new ApiError('The data server took too long to respond. Please try again.', {
        status: 0,
        isNetworkError: true,
        isTimeout: true,
      })
    }
    throw new ApiError("Can't reach the local data server right now.", {
      status: 0,
      isNetworkError: true,
    })
  } finally {
    window.clearTimeout(timer)
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort)
    }
  }
}

export async function apiRequestJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const res = await apiFetch(url, init, timeoutMs)
  if (!res.ok) {
    throw await buildApiErrorFromResponse(res)
  }
  return (await res.json()) as T
}

export async function pingHealth(
  signal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<{ ok?: boolean; status: string; timestamp?: string; indiaLagDays?: number; milestone?: string }> {
  return apiRequestJson(`${API_BASE}/api/health`, { signal }, timeoutMs)
}

export async function searchTickers(
  query: string,
  signal?: AbortSignal,
): Promise<TickerSearchResult[]> {
  const params = new URLSearchParams({ q: query })
  const data = await apiRequestJson<{ results: TickerSearchResult[] }>(
    `${API_BASE}/api/search?${params.toString()}`,
    { signal },
    DEFAULT_TIMEOUT_MS,
  )
  return data.results
}

export async function fetchCandles(
  symbol: string,
  interval: IntervalKey,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  range?: RangeKey | null,
): Promise<CandlesResponse> {
  const params = new URLSearchParams({ symbol })
  if (range) {
    params.set('range', range)
  } else {
    params.set('interval', interval)
  }
  return apiRequestJson<CandlesResponse>(
    `${API_BASE}/api/candles?${params.toString()}`,
    { signal },
    timeoutMs,
  )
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
  return apiRequestJson<WhatIfResponse>(
    `${API_BASE}/api/what-if`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    DEFAULT_TIMEOUT_MS,
  )
}

export async function fetchCatalyst(
  params: {
    symbol: string
    date: string
    timestamp?: number
    interval: IntervalKey
    changePct?: number
    volumeRatio?: number
    name?: string
    assetType?: string
  },
  signal?: AbortSignal,
): Promise<CatalystResponse> {
  const qs = new URLSearchParams({
    symbol: params.symbol,
    date: params.date,
    interval: params.interval,
  })
  if (params.timestamp !== undefined) qs.set('timestamp', String(params.timestamp))
  if (params.changePct !== undefined && Number.isFinite(params.changePct)) {
    qs.set('changePct', String(Number(params.changePct.toFixed(2))))
  }
  if (params.volumeRatio !== undefined && Number.isFinite(params.volumeRatio)) {
    qs.set('volumeRatio', String(Number(params.volumeRatio.toFixed(2))))
  }
  if (params.name) qs.set('name', params.name)
  if (params.assetType) qs.set('assetType', params.assetType)

  return apiRequestJson<CatalystResponse>(
    `${API_BASE}/api/catalyst?${qs.toString()}`,
    { signal },
    DEFAULT_TIMEOUT_MS,
  )
}

export async function fetchDossier(
  symbol: string,
  signal?: AbortSignal,
): Promise<DossierResponse> {
  const params = new URLSearchParams({ symbol })
  return apiRequestJson<DossierResponse>(
    `${API_BASE}/api/dossier?${params.toString()}`,
    { signal },
    DEFAULT_TIMEOUT_MS,
  )
}

export async function fetchBenchmark(
  symbol: string,
  interval: IntervalKey,
  signal?: AbortSignal,
): Promise<BenchmarkResponse> {
  const params = new URLSearchParams({ symbol, interval })
  return apiRequestJson<BenchmarkResponse>(
    `${API_BASE}/api/benchmark?${params.toString()}`,
    { signal },
    DEFAULT_TIMEOUT_MS,
  )
}

export async function fetchHomeFeed(
  signal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<HomeFeedResponse> {
  return apiRequestJson<HomeFeedResponse>(`${API_BASE}/api/home`, { signal }, timeoutMs)
}

export async function fetchFxRates(signal?: AbortSignal): Promise<FxRatesResponse> {
  return apiRequestJson<FxRatesResponse>(`${API_BASE}/api/fx`, { signal }, DEFAULT_TIMEOUT_MS)
}

export async function fetchNewsFeed(
  category: NewsCategory = 'all',
  signal?: AbortSignal,
): Promise<NewsFeedResponse> {
  const params = new URLSearchParams({ category })
  return apiRequestJson<NewsFeedResponse>(
    `${API_BASE}/api/news?${params.toString()}`,
    { signal },
    DEFAULT_TIMEOUT_MS,
  )
}

export async function fetchQuotes(
  symbols: string[],
  signal?: AbortSignal,
): Promise<MarketCardItem[]> {
  if (symbols.length === 0) return []
  const data = await apiRequestJson<{ quotes: MarketCardItem[] }>(
    `${API_BASE}/api/quotes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbols: symbols.slice(0, 15) }),
      signal,
    },
    DEFAULT_TIMEOUT_MS,
  )
  return data.quotes ?? []
}

export async function fetchLearnChallenge(
  market: LearnChallengeMarket = 'all',
  excludeSymbols: string[] = [],
  signal?: AbortSignal,
): Promise<LearnChallengeResponse> {
  const qs = new URLSearchParams({ market })
  if (excludeSymbols.length > 0) {
    qs.set('exclude', excludeSymbols.slice(-6).join(','))
  }
  return apiRequestJson<LearnChallengeResponse>(
    `${API_BASE}/api/learn/challenge?${qs.toString()}`,
    { signal },
    DEFAULT_TIMEOUT_MS,
  )
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return '—'
  }
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`
  return `$${value.toFixed(0)}`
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
