export type IntervalKey = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w'

export type RangeKey = '1H' | '4H' | '1D' | '1W' | '1M' | '1Y' | 'ALL'

export type ChartMode = 'line' | 'candles'

export type ViewMode = 'home' | 'terminal' | 'learn'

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
  isDelayed30d?: boolean
  asOfDate?: string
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
  stale?: boolean
  staleFallback?: boolean
  staleReason?: string
  fetchedAt: number | string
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

export type CatalystMatchLevel = 'event' | 'news' | 'market' | 'noise'

export interface CatalystHeadline {
  title: string
  source?: string
  publisher: string
  publishedDate?: string
  url: string
  publishedAt: number
}

export interface CatalystCorporateEvent {
  type: 'earnings' | 'split' | 'dividend'
  label: string
  detail: string
  date: string
  epsActual?: number | null
  epsEstimate?: number | null
  surprisePct?: number | null
}

export interface CatalystBenchmarkContext {
  benchmarkSymbol: string
  benchmarkName: string
  benchmarkChangePct: number
  assetChangePct: number
  driver: 'market' | 'specific' | 'mixed'
  driverLabel: string
  note: string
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
  timestamp?: number
  date: string
  dateFormatted?: string
  interval: IntervalKey
  matchLevel: CatalystMatchLevel
  label: string
  summary: string
  event: CatalystCorporateEvent | null
  benchmarkContext: CatalystBenchmarkContext | null
  headlines: CatalystHeadline[]
  newsDegraded?: boolean
  newsStatus?: string
  tier?: 'technical' | 'earnings' | 'news' | 'no_news'
  contextBadge?: string
  benchmarkSymbol?: string | null
  benchmarkLabel?: string | null
  benchmarkChangePct?: number | null
  candleChangePct?: number | null
  earningsEvent?: CatalystEarningsEvent | null
  aiSynthesized?: boolean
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
  isDelayed30d?: boolean
  asOfDate?: string | null
  valuationLagNote?: string | null
  stale?: boolean
  staleFallback?: boolean
  present: {
    summary: string
    sector: string
    industry: string
    marketCap: number | null
    marketCapFormatted: string
    valuationLagNote?: string | null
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

export type PracticeTradeMode = 'live' | 'time-machine'

export interface PracticePosition {
  id: string
  symbol: string
  displaySymbol: string
  name?: string
  currency: '$' | '₹'
  nativeCurrency?: 'USD' | 'INR'
  assetType: AssetType
  amount: number
  investedAmount?: number
  entryPrice: number
  shares: number
  entryTime: number
  entryDate?: string
  boughtFromPastDate?: boolean
  mode?: PracticeTradeMode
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
  entryDate?: string
  mode?: PracticeTradeMode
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

export interface MarketCardItem {
  symbol: string
  displaySymbol: string
  name: string
  assetType: AssetType
  currency: string
  price: number
  changePct: number
  sparkline: number[]
  zScore: number
  volumeRatio: number
  isAnomaly: boolean
  isLagged: boolean
  isDelayed30d?: boolean
  asOfDate?: string
  volume24h?: number | null
  liquidityUsd?: number | null
  network?: string
  dexName?: string
}

export interface DipSpotlightItem extends MarketCardItem {
  spotlightSummary: string
}

export interface HomeFeedResponse {
  usStocks: MarketCardItem[]
  indiaStocks: MarketCardItem[]
  crypto: MarketCardItem[]
  trendingDex: MarketCardItem[]
  dipSpotlight: DipSpotlightItem[]
  indiaLagNote: string
  cached: boolean
  stale?: boolean
  staleReason?: string
  fetchedAt: number | string
}

export interface HighlightItem {
  symbol: string
  displaySymbol: string
  name: string
  assetType: AssetType
  currency: string
}

export type CurrencyCode =
  | 'USD'
  | 'INR'
  | 'CNY'
  | 'KRW'
  | 'EUR'
  | 'GBP'
  | 'JPY'
  | 'AED'
  | 'SGD'
  | 'CAD'
  | 'AUD'

export type DisplayCurrencyMode = 'AUTO' | CurrencyCode

export interface FxRatesResponse {
  base: string
  rates: Record<string, number>
  source: string
  updatedAt: string
  isFallback: boolean
  cached?: boolean
}

export type NewsCategory = 'all' | 'stocks' | 'crypto'

export interface NewsItem {
  id: string
  title: string
  summary: string
  url: string
  source: string
  category: 'stocks' | 'crypto'
  publishedAt: number
  imageUrl: string | null
  relatedSymbol: string | null
}

export interface NewsFeedResponse {
  category: NewsCategory
  items: NewsItem[]
  stocksCount: number
  cryptoCount: number
  cached: boolean
  fetchedAt: number
}

export type LearnChallengeMarket = 'all' | 'us' | 'india' | 'crypto'

export interface NormalizedChallengeBar {
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface LearnChallengeResponse {
  roundId: string
  market: 'us' | 'india' | 'crypto'
  beforeBars: NormalizedChallengeBar[]
  afterBars: NormalizedChallengeBar[]
  clues: {
    recentTrend: string
    lastCandleLabel: string
    volumeSignal: string
  }
  reveal: {
    symbol: string
    displaySymbol: string
    name: string
    assetType: AssetType
    nativeCurrency: 'USD' | 'INR'
    isDelayed30d: boolean
    splitDate: string
    endDate: string
    realEntryPrice: number
    realExitPrice: number
    returnPct: number
    direction: 'up' | 'down'
    takeaway: string
  }
}
