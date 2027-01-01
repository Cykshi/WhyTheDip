export type IntervalKey = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w'

export type RangeKey = '1H' | '4H' | '1D' | '1W' | '1M' | '1Y' | 'ALL'

export type ChartMode = 'line' | 'candles'

export type AssetType = 'US' | 'IN' | 'CRYPTO' | 'DEX'

export type InspectorTab = 'xray' | 'whatif' | 'wallet'

export interface TickerSearchResult {
  symbol: string
  displaySymbol?: string
  name: string
  currency: string
  assetType: AssetType
  network?: string
  dexName?: string
  source?: string
  isCustom?: string
  meta?: {
    baseSymbol?: string
    quoteSymbol?: string
    chainId?: string
    pairAddress?: string
    dexId?: string
  }
}

export interface CandleData {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  pctChange: number
  direction: 'bullish' | 'bearish' | 'neutral'
  bodyRatio: number
  upperWickRatio: number
  lowerWickRatio: number
  volumeRatio: number
  zScore: number
  isAnomaly: boolean
  pattern: string
  explanation: string[]
}

export interface CandlesResponse {
  symbol: string
  displaySymbol?: string
  displayName: string
  interval: IntervalKey
  requestedInterval?: IntervalKey
  range?: RangeKey | null
  assetType: AssetType
  currency: string
  source: string
  isLagged?: boolean
  lagNote?: string | null
  notice?: string | null
  latestPrice: number
  previousClose: number
  change: number
  changePct: number
  rangeChangeAbs?: number
  rangeChangePct?: number
  anomalyCount: number
  candleCount: number
  cached: boolean
  staleFallback?: boolean
  fetchedAt: number
  ttlSeconds: number
  candles: CandleData[]
}

export interface EquityPoint {
  time: number
  value: number
}

export interface WhatIfResponse {
  symbol: string
  displaySymbol?: string
  displayName: string
  interval: IntervalKey
  currency: string
  assetType: AssetType
  entryTime: number
  entryPrice: number
  amount: number
  sharesBought: number
  currentTime: number
  currentPrice: number
  currentValue: number
  profitLoss: number
  returnPct: number
  peakPrice: number
  peakValue: number
  peakReturnPct: number
  peakDate: number
  worstPrice: number
  worstValue: number
  maxDrawdownPct: number
  worstDate: number
  barsHeld: number
  equityCurve: EquityPoint[]
}

export interface CatalystHeadline {
  title: string
  publisher: string
  url: string
  publishedAt: number
}

export interface CatalystEarningsEvent {
  date: string
  epsActual: number | null
  epsEstimate: number | null
  surprisePct: number | null
  source: string
}

export interface CatalystResponse {
  symbol: string
  displaySymbol: string
  timestamp: number
  date: string
  interval: IntervalKey
  tier: 'technical' | 'earnings' | 'news' | 'no_news'
  label: string
  contextBadge: string
  benchmarkSymbol: string | null
  benchmarkLabel: string | null
  benchmarkChangePct: number | null
  candleChangePct: number | null
  summary: string
  earningsEvent: CatalystEarningsEvent | null
  headlines: CatalystHeadline[]
  aiSynthesized: boolean
  cached: boolean
}

export interface DossierVital {
  id: string
  label: string
  jargonTerm: string
  value: string
  status: 'healthy' | 'watch' | 'risk' | 'na'
  detail: string
  tooltip: string
}

export interface DrawdownEpisode {
  startDate: string
  troughDate: string
  recoveryDate: string | null
  peakPrice: number
  troughPrice: number
  dropPct: number
  recoveryDays: number | null
  recovered: boolean
}

export interface UpcomingEvent {
  type: string
  label: string
  date: string
  daysUntil: number
}

export interface DossierResponse {
  symbol: string
  displaySymbol: string
  displayName: string
  assetType: AssetType
  currency: string
  isLagged: boolean
  lagNote: string | null
  aiPolished: boolean
  cached: boolean
  fetchedAt: number
  present: {
    summary: string
    sector: string
    industry: string
    marketCap: number | null
    marketCapFormatted: string
    currency: string
    nextEarningsDate: string | null
    vitals: DossierVital[]
  }
  past: {
    periodLabel: string
    historyBars: number
    high52w: number | null
    low52w: number | null
    currentPrice: number | null
    positionPct: number | null
    topDrawdowns: DrawdownEpisode[]
  }
  catalysts: {
    upcomingEvents: UpcomingEvent[]
    bullishDrivers: string[]
    dipTriggers: string[]
  }
}

export interface BenchmarkPoint {
  time: number
  close: number
}

export interface BenchmarkResponse {
  symbol: string
  benchmarkSymbol: string
  benchmarkName: string
  interval: IntervalKey
  isLagged: boolean
  cached: boolean
  points: BenchmarkPoint[]
}

export interface ChartPriceLineOverlay {
  price: number
  color: string
  title: string
  dashed?: boolean
}

export type ReasonTag =
  | 'Bought the dip'
  | 'Wick / Hammer bounce'
  | 'Strong breakout bar'
  | 'News / Catalyst move'
  | 'Company fundamentals'
  | 'Just testing / FOMO'

export const REASON_TAGS: readonly ReasonTag[] = [
  'Bought the dip',
  'Wick / Hammer bounce',
  'Strong breakout bar',
  'News / Catalyst move',
  'Company fundamentals',
  'Just testing / FOMO',
] as const

export interface PracticePosition {
  id: string
  symbol: string
  displaySymbol: string
  currency: '$' | '₹'
  assetType: AssetType
  amount: number
  entryPrice: number
  shares: number
  entryTime: number
  openedAt: number
  reasonTag: ReasonTag
  note: string
  source: 'live' | 'replay'
}

export interface ClosedPracticeTrade {
  id: string
  symbol: string
  displaySymbol: string
  currency: '$' | '₹'
  assetType: AssetType
  amount: number
  entryPrice: number
  exitPrice: number
  shares: number
  proceeds: number
  profitLoss: number
  returnPct: number
  maxDrawdownPct?: number
  entryTime: number
  exitTime: number
  closedAt: number
  reasonTag: ReasonTag
  note: string
  source: 'live' | 'replay'
}

export interface PracticeWalletState {
  usdBalance: number
  inrBalance: number
  openPositions: PracticePosition[]
  closedTrades: ClosedPracticeTrade[]
}

export interface ReplayOpenPosition {
  entryIndex: number
  entryTime: number
  entryPrice: number
  amount: number
  shares: number
  worstPriceSeen: number
}

export interface ReplayClosedResult {
  entryTime: number
  exitTime: number
  entryPrice: number
  exitPrice: number
  amount: number
  shares: number
  proceeds: number
  profitLoss: number
  returnPct: number
  maxDrawdownPct: number
  loggedToWallet: boolean
}
