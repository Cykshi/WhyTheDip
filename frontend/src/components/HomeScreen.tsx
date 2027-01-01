import { useEffect, useId, useMemo, useState } from 'react'
import {
  ArrowRight,
  PlayCircle,
  RefreshCw,
  Star,
  Wallet,
} from 'lucide-react'
import { formatMoney as formatNativeMoney, formatPct } from '../api/client'
import {
  formatValueInCurrency,
  useCurrency,
} from '../context/CurrencyContext'
import { BoughtSharesSection } from './BoughtSharesSection'
import { NewsFeedSection } from './NewsFeedSection'
import { StatusBanner } from './StatusBanner'
import { canonicalHighlightSymbol } from '../storage/highlights'
import {
  formatShortDate,
  INDIA_LAG_TOOLTIP,
  isIndiaDelayed,
} from '../utils/dateLabels'
import type {
  AssetType,
  CurrencyCode,
  HighlightItem,
  HomeFeedResponse,
  MarketCardItem,
  PracticePosition,
  PracticeWalletState,
} from '../types'

type MarketFilter = 'all' | 'us' | 'in' | 'crypto' | 'dex'
type MoverTab = 'dips' | 'gainers' | 'popular'
type ListSort = 'movers' | 'gainers' | 'dips'

interface HomeScreenProps {
  homeFeed: HomeFeedResponse | null
  homeLoading: boolean
  homeError: string | null
  serverOffline: boolean
  isWakingBackend: boolean
  highlights: HighlightItem[]
  customQuotes: Record<string, MarketCardItem>
  wallet: PracticeWalletState
  onOpenAsset: (symbol: string, readableLabel?: string) => void
  onToggleHighlight: (item: HighlightItem) => void
  onFocusSearch: () => void
  onJumpToReplay: () => void
  onOpenWallet: () => void
  onSellPosition: (
    pos: PracticePosition,
    currentPrice: number,
    exitTime: number,
  ) => void
  onRetryHome: () => void
}

function normalizeSymKey(symbol: string): string {
  return canonicalHighlightSymbol(symbol)
}

function friendlyCategory(assetType: AssetType | string): string {
  if (assetType === 'IN') return 'India · 30d history'
  if (assetType === 'CRYPTO') return 'Crypto'
  if (assetType === 'DEX') return 'Trending'
  return 'US Stock'
}

function getFriendlyMood(item: MarketCardItem): {
  label: string
  cls: string
} {
  if ((item.isAnomaly || item.changePct <= -2.5) && item.changePct < 0) {
    return {
      label: 'Big Dip',
      cls: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
    }
  }
  if ((item.isAnomaly || item.changePct >= 2.5) && item.changePct > 0) {
    return {
      label: 'Big Jump',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
    }
  }
  if (item.volumeRatio >= 1.8) {
    return {
      label: 'Unusually Busy',
      cls: 'bg-amber-500/15 text-amber-200 border-amber-400/25',
    }
  }
  return {
    label: 'Steady Day',
    cls: 'bg-white/[0.05] text-[#94A3B8] border-white/[0.08]',
  }
}

const MONOGRAM_PALETTES = [
  'bg-emerald-500/15 text-emerald-300 border-emerald-400/20',
  'bg-sky-500/15 text-sky-300 border-sky-400/20',
  'bg-amber-500/15 text-amber-200 border-amber-400/20',
  'bg-rose-500/15 text-rose-300 border-rose-400/20',
  'bg-indigo-500/15 text-indigo-300 border-indigo-400/20',
  'bg-teal-500/15 text-teal-300 border-teal-400/20',
]

function MonogramBadge({
  symbol,
  size = 'md',
}: {
  symbol: string
  size?: 'sm' | 'md'
}) {
  const clean = symbol.replace(/\.NS$|\.BO$|USDT$/i, '').replace(/[^A-Za-z0-9]/g, '')
  const letters = (clean.slice(0, 2) || 'WD').toUpperCase()
  let hash = 0
  for (let i = 0; i < letters.length; i++) hash += letters.charCodeAt(i)
  const palette = MONOGRAM_PALETTES[hash % MONOGRAM_PALETTES.length]
  const sizeCls =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl text-xs'
      : 'w-[38px] h-[38px] rounded-xl text-xs'

  return (
    <div
      className={`${sizeCls} ${palette} border font-display font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {letters}
    </div>
  )
}

function getSliderConfig(code: CurrencyCode): {
  min: number
  max: number
  step: number
  defaultVal: number
} {
  switch (code) {
    case 'INR':
      return { min: 500, max: 50000, step: 500, defaultVal: 2000 }
    case 'KRW':
      return { min: 10000, max: 1000000, step: 10000, defaultVal: 50000 }
    case 'JPY':
      return { min: 1000, max: 150000, step: 1000, defaultVal: 5000 }
    case 'CNY':
      return { min: 50, max: 5000, step: 50, defaultVal: 300 }
    case 'AED':
      return { min: 50, max: 5000, step: 50, defaultVal: 200 }
    default:
      return { min: 10, max: 1000, step: 10, defaultVal: 50 }
  }
}

function SpotlightCurve({
  points,
  positive,
  startLabel = 'Last 14 days',
  endLabel = 'Today',
}: {
  points: number[]
  positive: boolean
  startLabel?: string
  endLabel?: string
}) {
  const gradId = useId()
  const stroke = positive ? '#34D399' : '#FB7185'

  const geo = useMemo(() => {
    const pts = points?.slice(-14) ?? []
    if (pts.length < 2) return null
    const w = 320
    const h = 68
    const padX = 4
    const padRight = 8
    const padY = 6
    const minV = Math.min(...pts)
    const maxV = Math.max(...pts)
    const span = maxV - minV || Math.max(1e-6, Math.abs(maxV) * 0.01)

    const coords = pts.map((v, i) => ({
      x: padX + (i / (pts.length - 1)) * (w - padX - padRight),
      y: padY + ((maxV - v) / span) * (h - padY * 2),
    }))

    let linePath = `M${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1]
      const curr = coords[i]
      const midX = ((prev.x + curr.x) / 2).toFixed(1)
      const midY = ((prev.y + curr.y) / 2).toFixed(1)
      linePath += ` Q${prev.x.toFixed(1)},${prev.y.toFixed(1)} ${midX},${midY}`
    }
    const last = coords[coords.length - 1]
    linePath += ` L${last.x.toFixed(1)},${last.y.toFixed(1)}`
    const areaPath = `${linePath} L${last.x.toFixed(1)},${h} L${coords[0].x.toFixed(1)},${h} Z`
    return { w, h, linePath, areaPath, last }
  }, [points])

  if (!geo) {
    return (
      <div className="h-[84px] my-2 rounded-xl bg-white/[0.02] flex items-center justify-center text-xs text-[#64748B]">
        2-week price preview unavailable
      </div>
    )
  }

  return (
    <div className="h-[84px] my-2 flex flex-col justify-between">
      <div className="flex items-center justify-between text-[10px] text-[#64748B] leading-none">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>
      <svg
        viewBox={`0 0 ${geo.w} ${geo.h}`}
        className="w-full h-[68px] overflow-visible block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={geo.areaPath} fill={`url(#${gradId})`} />
        <path
          d={geo.linePath}
          fill="none"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={geo.last.x} cy={geo.last.y} r="6" fill={stroke} fillOpacity="0.22" />
        <circle cx={geo.last.x} cy={geo.last.y} r="3" fill={stroke} />
      </svg>
    </div>
  )
}

function FavoriteMiniGraph({
  points,
  positive,
}: {
  points: number[]
  positive: boolean
}) {
  const gradId = useId()
  const stroke = positive ? '#34D399' : '#FB7185'

  const geo = useMemo(() => {
    const pts = points?.filter((v) => Number.isFinite(v))?.slice(-14) ?? []
    if (pts.length < 2) return null

    const w = 220
    const h = 44
    const padLeft = 2
    const padRight = 9
    const padY = 6
    const minV = Math.min(...pts)
    const maxV = Math.max(...pts)
    const span = maxV - minV || Math.max(1e-6, Math.abs(maxV) * 0.01)

    const coords = pts.map((v, i) => ({
      x: padLeft + (i / (pts.length - 1)) * (w - padLeft - padRight),
      y: padY + ((maxV - v) / span) * (h - padY * 2),
    }))

    let linePath = `M${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(0, i - 1)]
      const p1 = coords[i]
      const p2 = coords[i + 1]
      const p3 = coords[Math.min(coords.length - 1, i + 2)]

      const cp1x = p1.x + (p2.x - p0.x) / 6
      const cp1y = Math.max(2, Math.min(h - 2, p1.y + (p2.y - p0.y) / 6))
      const cp2x = p2.x - (p3.x - p1.x) / 6
      const cp2y = Math.max(2, Math.min(h - 2, p2.y - (p3.y - p1.y) / 6))

      linePath += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`
    }

    const last = coords[coords.length - 1]
    const areaPath = `${linePath} L${last.x.toFixed(1)},${h} L${coords[0].x.toFixed(1)},${h} Z`
    return { w, h, linePath, areaPath, last }
  }, [points])

  if (!geo) {
    return (
      <div className="h-[44px] w-full rounded-lg bg-white/[0.025] animate-pulse" />
    )
  }

  return (
    <svg
      viewBox={`0 0 ${geo.w} ${geo.h}`}
      className="w-full h-[44px] overflow-visible block"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.24" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={geo.areaPath} fill={`url(#${gradId})`} />
      <path
        d={geo.linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={geo.last.x} cy={geo.last.y} r="5.5" fill={stroke} fillOpacity="0.24" />
      <circle cx={geo.last.x} cy={geo.last.y} r="2.6" fill={stroke} />
    </svg>
  )
}

function MiniTrendLine({
  points,
  positive,
  width = 68,
  height = 26,
}: {
  points: number[]
  positive: boolean
  width?: number
  height?: number
}) {
  const stroke = positive ? '#34D399' : '#FB7185'
  const geo = useMemo(() => {
    const pts = points?.filter((v) => Number.isFinite(v))?.slice(-14) ?? []
    if (pts.length < 2) return null
    const minV = Math.min(...pts)
    const maxV = Math.max(...pts)
    const span = maxV - minV || Math.max(1e-6, Math.abs(maxV) * 0.01)
    const coords = pts.map((v, i) => ({
      x: 2 + (i / (pts.length - 1)) * (width - 6),
      y: 3 + ((maxV - v) / span) * (height - 6),
    }))
    let d = `M${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1]
      const curr = coords[i]
      const mx = ((prev.x + curr.x) / 2).toFixed(1)
      const my = ((prev.y + curr.y) / 2).toFixed(1)
      d += ` Q${prev.x.toFixed(1)},${prev.y.toFixed(1)} ${mx},${my}`
    }
    const last = coords[coords.length - 1]
    d += ` L${last.x.toFixed(1)},${last.y.toFixed(1)}`
    return { d, last }
  }, [points, width, height])

  if (!geo) return <div style={{ width, height }} className="shrink-0" />

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width, height }}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <path
        d={geo.d}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={geo.last.x} cy={geo.last.y} r="2.2" fill={stroke} />
    </svg>
  )
}

const POPULAR_PRIORITY = ['NVDA', 'AAPL', 'TSLA', 'BTCUSDT', 'RELIANCE.NS', 'TCS.NS', 'ETHUSDT', 'MSFT']

export function HomeScreen({
  homeFeed,
  homeLoading,
  homeError,
  serverOffline,
  isWakingBackend,
  highlights,
  customQuotes,
  wallet,
  onOpenAsset,
  onToggleHighlight,
  onJumpToReplay,
  onOpenWallet,
  onSellPosition,
  onRetryHome,
}: HomeScreenProps) {
  const { formatMoney, getEffectiveCurrency } = useCurrency()
  const [filter, setFilter] = useState<MarketFilter>('all')
  const [moverTab, setMoverTab] = useState<MoverTab>('dips')
  const [sortBy, setSortBy] = useState<ListSort>('movers')
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null)

  // Live US + Crypto markets (keeps "Today's Movers" 100% live in the All tab)
  const liveMarketItems = useMemo<MarketCardItem[]>(() => {
    if (!homeFeed) return []
    return [...homeFeed.usStocks, ...homeFeed.crypto]
  }, [homeFeed])

  // Core recognizable markets (US + India + Crypto) — DEX / meme coins live strictly in Trending
  const coreMarketItems = useMemo<MarketCardItem[]>(() => {
    if (!homeFeed) return []
    return [
      ...homeFeed.usStocks,
      ...homeFeed.indiaStocks,
      ...homeFeed.crypto,
    ]
  }, [homeFeed])

  const allItems = useMemo<MarketCardItem[]>(() => {
    if (!homeFeed) return []
    return [...coreMarketItems, ...homeFeed.trendingDex]
  }, [homeFeed, coreMarketItems])

  const homeBySymbol = useMemo(() => {
    const map = new Map<string, MarketCardItem>()
    for (const item of allItems) {
      map.set(normalizeSymKey(item.symbol), item)
    }
    return map
  }, [allItems])

  const pinnedKeySet = useMemo(
    () => new Set(highlights.map((h) => normalizeSymKey(h.symbol))),
    [highlights],
  )

  const filteredItems = useMemo<MarketCardItem[]>(() => {
    if (!homeFeed) return []
    if (filter === 'us') return homeFeed.usStocks
    if (filter === 'in') return homeFeed.indiaStocks
    if (filter === 'crypto') return homeFeed.crypto
    if (filter === 'dex') return homeFeed.trendingDex
    return coreMarketItems
  }, [homeFeed, filter, coreMarketItems])

  // Hero left card source: strictly live US + Crypto on "All"; India 30d data on "India"
  const moverSourceItems = useMemo<MarketCardItem[]>(() => {
    if (!homeFeed) return []
    if (filter === 'all') return liveMarketItems
    return filteredItems
  }, [homeFeed, filter, liveMarketItems, filteredItems])

  const indiaAsOfShort = useMemo(() => {
    const iso = homeFeed?.indiaStocks?.[0]?.asOfDate
    return iso ? formatShortDate(iso) : null
  }, [homeFeed])

  // Today's Movers / India Movers (5 crisp rows so nothing ever slices in half on laptop screens)
  const moverRows = useMemo<MarketCardItem[]>(() => {
    if (moverSourceItems.length === 0) return []
    const copy = [...moverSourceItems]
    if (moverTab === 'dips') {
      return copy.sort((a, b) => a.changePct - b.changePct).slice(0, 5)
    }
    if (moverTab === 'gainers') {
      return copy.sort((a, b) => b.changePct - a.changePct).slice(0, 5)
    }
    return copy
      .sort((a, b) => {
        const ia = POPULAR_PRIORITY.indexOf(a.symbol.toUpperCase())
        const ib = POPULAR_PRIORITY.indexOf(b.symbol.toUpperCase())
        const ra = ia === -1 ? 999 : ia
        const rb = ib === -1 ? 999 : ib
        if (ra !== rb) return ra - rb
        return Math.abs(b.changePct) - Math.abs(a.changePct)
      })
      .slice(0, 5)
  }, [moverSourceItems, moverTab])

  // Default spotlight to top item of the active Hero Movers view
  useEffect(() => {
    if (moverSourceItems.length === 0) return
    const selKey = selectedSymbol ? normalizeSymKey(selectedSymbol) : null
    const existsInHero =
      selKey &&
      moverSourceItems.some((it) => normalizeSymKey(it.symbol) === selKey)
    const isPinnedCustom =
      selKey && pinnedKeySet.has(selKey) && Boolean(homeBySymbol.get(selKey) ?? customQuotes[selKey])
    if (existsInHero || isPinnedCustom) return

    const defaultPick = moverRows[0] ?? moverSourceItems[0]
    if (defaultPick) setSelectedSymbol(defaultPick.symbol)
  }, [moverSourceItems, moverRows, selectedSymbol, pinnedKeySet, homeBySymbol, customQuotes])

  const spotlight = useMemo<MarketCardItem | null>(() => {
    if (selectedSymbol) {
      const key = normalizeSymKey(selectedSymbol)
      const match = homeBySymbol.get(key) ?? customQuotes[key]
      if (match) return match
    }
    return moverRows[0] ?? filteredItems[0] ?? allItems[0] ?? null
  }, [selectedSymbol, homeBySymbol, customQuotes, moverRows, filteredItems, allItems])

  // Currency-aware Quick What-If Slider state
  const spotlightCurrencyCode: CurrencyCode = spotlight
    ? getEffectiveCurrency(spotlight.currency)
    : getEffectiveCurrency('USD')
  const sliderCfg = useMemo(
    () => getSliderConfig(spotlightCurrencyCode),
    [spotlightCurrencyCode],
  )
  const [stakeAmount, setStakeAmount] = useState<number>(sliderCfg.defaultVal)
  const [lastSliderCode, setLastSliderCode] = useState<CurrencyCode>(spotlightCurrencyCode)

  useEffect(() => {
    if (lastSliderCode !== spotlightCurrencyCode) {
      setLastSliderCode(spotlightCurrencyCode)
      setStakeAmount(sliderCfg.defaultVal)
    }
  }, [spotlightCurrencyCode, lastSliderCode, sliderCfg.defaultVal])

  // Live 2-week Quick What-If outcome from sparkline[0] -> sparkline[last]
  const whatIfOutcome = useMemo(() => {
    if (!spotlight) return null
    const pts = spotlight.sparkline?.filter((v) => Number.isFinite(v) && v > 0) ?? []
    let mult = 1 + (spotlight.changePct || 0) / 100
    let timeframeLabel = 'today'
    if (pts.length >= 2) {
      mult = pts[pts.length - 1] / pts[0]
      timeframeLabel = 'two weeks ago'
    }
    const endingVal = stakeAmount * mult
    const diff = endingVal - stakeAmount
    return {
      endingVal,
      diff,
      isGain: diff >= 0,
      timeframeLabel,
    }
  }, [spotlight, stakeAmount])

  // Market Vibe summary for Hero left card (uses moverSourceItems so All stays live)
  const heroMarketMood = useMemo(() => {
    let up = 0
    let down = 0
    for (const item of moverSourceItems) {
      if (item.changePct >= 0) up += 1
      else down += 1
    }
    const total = Math.max(1, up + down)
    return { up, down, upPct: (up / total) * 100 }
  }, [moverSourceItems])

  // Market Vibe summary for Explore Markets
  const marketMood = useMemo(() => {
    let up = 0
    let down = 0
    for (const item of filteredItems) {
      if (item.changePct >= 0) up += 1
      else down += 1
    }
    const total = Math.max(1, up + down)
    const upPct = (up / total) * 100
    const isDelayedTab = filter === 'in'
    let summary = isDelayedTab ? 'Quiet session' : 'Quiet day'
    if (up > down * 1.3) summary = isDelayedTab ? 'Mostly green' : 'Mostly green today'
    else if (down > up * 1.3) summary = isDelayedTab ? 'Mostly red' : 'Mostly red today'
    else if (up + down > 0) summary = isDelayedTab ? 'Mixed session' : 'Mixed day'
    return { up, down, upPct, summary }
  }, [filteredItems, filter])

  const sortedList = useMemo(() => {
    const arr = [...filteredItems]
    if (sortBy === 'gainers') {
      return arr.sort((a, b) => b.changePct - a.changePct)
    }
    if (sortBy === 'dips') {
      return arr.sort((a, b) => a.changePct - b.changePct)
    }
    return arr.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
  }, [filteredItems, sortBy])

  const openCard = (
    item: Pick<MarketCardItem, 'symbol' | 'displaySymbol' | 'assetType' | 'network'>,
  ) => {
    const label =
      item.assetType === 'DEX'
        ? `${item.displaySymbol}${item.network ? ` · ${item.network}` : ''}`
        : item.displaySymbol
    onOpenAsset(item.symbol, label)
  }

  const toggleCardPin = (item: MarketCardItem) => {
    onToggleHighlight({
      symbol: item.symbol,
      displaySymbol: item.displaySymbol,
      name: item.name,
      assetType: item.assetType,
      currency: item.currency,
    })
  }

  const filterPills: { key: MarketFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'us', label: 'US' },
    { key: 'in', label: 'India' },
    { key: 'crypto', label: 'Crypto' },
    { key: 'dex', label: 'Trending' },
  ]

  const isSpotlightPositive = (spotlight?.changePct ?? 0) >= 0
  const spotlightMood = spotlight ? getFriendlyMood(spotlight) : null

  return (
    <div className="relative flex-1 bg-[#070B14] overflow-x-clip">
      {/* Dynamic, ultra-soft ambient mood aura behind the Hero */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[920px] h-[520px] rounded-full blur-[130px] transition-colors duration-700 ${
          isSpotlightPositive ? 'bg-emerald-500/[0.085]' : 'bg-rose-500/[0.085]'
        }`}
      />

      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-8 space-y-6">
        {/* Stale-Cache Fallback Banner (when live feed paused and saved snapshot is shown) */}
        {!serverOffline && homeFeed?.stale && (
          <StatusBanner
            variant="stale"
            fetchedAt={homeFeed.fetchedAt}
            retrying={homeLoading}
            onRetry={onRetryHome}
          />
        )}

        {/* Cold-Start or Non-Offline Error Banner */}
        {homeLoading && isWakingBackend && !serverOffline && (
          <div className="glass-card rounded-[16px] px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-200">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
            <span>Waking up the free market server — first load can take 30–60 seconds…</span>
          </div>
        )}

        {homeError && !homeFeed && !serverOffline && (
          <div className="glass-card rounded-[20px] p-5 text-center space-y-3">
            <p className="text-sm font-medium text-[#F8FAFC]">{homeError}</p>
            <button
              type="button"
              onClick={onRetryHome}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#070B14] text-xs font-semibold hover:bg-slate-200 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try Again
            </button>
          </div>
        )}

        {/* Compact Top Filter Strip right below navbar */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-1 mb-2.5">
            <div
              className="glass-inset inline-flex items-center gap-1 p-1 rounded-full"
              role="tablist"
              aria-label="Filter markets"
            >
              {filterPills.map((pill) => {
                const active = filter === pill.key
                return (
                  <button
                    key={pill.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(pill.key)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all duration-200 ${
                      active
                        ? 'glass-pill-active'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {pill.label}
                  </button>
                )
              })}
            </div>

            {filter === 'in' && (
              <span
                title={INDIA_LAG_TOOLTIP}
                className="text-xs text-amber-300/90 cursor-help"
              >
                India · 30d educational lag{indiaAsOfShort ? ` (As of ${indiaAsOfShort})` : ''}
              </span>
            )}
          </div>

          {/* ONE-FRAME HERO: Today's Movers (Left 7) + Spotlight & What-If (Right 5) */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:max-h-[535px]">
            {/* LEFT: Instant-Clarity Movers Card (5 Crisp Rows) */}
            <div className="lg:col-span-7 glass-card rounded-[22px] p-4 flex flex-col justify-between">
              {/* Compact Single-Line Header: Title + Market Vibe + Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <h1 className="font-display text-base sm:text-lg font-bold tracking-[-0.03em] text-white shrink-0">
                    {filter === 'in'
                      ? 'India Movers · 30d Educational Data'
                      : "Today's Movers"}
                  </h1>
                  {filter === 'in' && indiaAsOfShort ? (
                    <span
                      title={INDIA_LAG_TOOLTIP}
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-500/12 border border-amber-400/25 text-[11px] font-medium text-amber-200 cursor-help tabular-nums"
                    >
                      As of {indiaAsOfShort}
                    </span>
                  ) : (
                    moverSourceItems.length > 0 && (
                      <div className="hidden sm:flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.07] text-[11px] tabular-nums">
                        <span className="text-emerald-300 font-semibold">
                          {heroMarketMood.up} Up
                        </span>
                        <div className="w-12 h-1.5 rounded-full bg-black/40 overflow-hidden flex">
                          <div
                            className="h-full bg-emerald-400/90 transition-all duration-500"
                            style={{ width: `${heroMarketMood.upPct}%` }}
                          />
                          <div
                            className="h-full bg-rose-400/90 transition-all duration-500"
                            style={{ width: `${100 - heroMarketMood.upPct}%` }}
                          />
                        </div>
                        <span className="text-rose-300 font-semibold">
                          {heroMarketMood.down} Down
                        </span>
                      </div>
                    )
                  )}
                </div>

                {/* 3-Pill Switcher */}
                <div
                  className="glass-inset inline-flex items-center gap-0.5 p-0.5 rounded-full shrink-0"
                  role="tablist"
                  aria-label="Mover category"
                >
                  {(
                    [
                      { key: 'dips', label: 'Biggest Dips' },
                      { key: 'gainers', label: 'Top Gainers' },
                      { key: 'popular', label: 'Popular' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={moverTab === t.key}
                      onClick={() => setMoverTab(t.key)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all duration-200 ${
                        moverTab === t.key
                          ? 'glass-pill-active'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 5 Crisp Rows */}
              {homeLoading && !homeFeed ? (
                <div className="space-y-2 flex-1 flex flex-col justify-center">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-[60px] rounded-[14px] bg-white/[0.03] border border-white/[0.05] animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-2 flex-1 flex flex-col justify-between">
                  {moverRows.map((item) => {
                    const isUp = item.changePct >= 0
                    const isActive =
                      spotlight !== null &&
                      normalizeSymKey(spotlight.symbol) === normalizeSymKey(item.symbol)
                    const isStandoutDip =
                      (item.isAnomaly || item.changePct <= -2.5) && item.changePct < 0
                    const isStandoutJump =
                      (item.isAnomaly || item.changePct >= 2.5) && item.changePct > 0

                    return (
                      <div
                        key={item.symbol}
                        role="button"
                        tabIndex={0}
                        onMouseEnter={() => setSelectedSymbol(item.symbol)}
                        onFocus={() => setSelectedSymbol(item.symbol)}
                        onClick={() => openCard(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            openCard(item)
                          }
                        }}
                        className={`rounded-[14px] px-3 py-2.5 flex items-center justify-between gap-3 cursor-pointer border transition-all duration-200 ${
                          isActive
                            ? 'bg-white/[0.08] border-sky-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_22px_-10px_rgba(56,189,248,0.32)]'
                            : 'bg-white/[0.02] border-white/[0.05] hover:bg-white/[0.05] hover:border-white/[0.14]'
                        }`}
                      >
                        {/* Left: 36px Monogram + Name & Ticker + Simple Badge */}
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <MonogramBadge symbol={item.displaySymbol} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-display text-sm font-bold text-white truncate">
                                {item.name}
                              </span>
                              <span className="text-xs font-medium text-[#64748B] shrink-0">
                                {item.displaySymbol}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {isStandoutDip && (
                                <span className="text-[10px] font-medium px-2 py-0.2 rounded-full bg-rose-500/15 text-rose-300">
                                  Big Dip
                                </span>
                              )}
                              {isStandoutJump && (
                                <span className="text-[10px] font-medium px-2 py-0.2 rounded-full bg-emerald-500/15 text-emerald-300">
                                  Big Jump
                                </span>
                              )}
                              {item.isLagged && (
                                <span className="text-[10px] text-amber-300/80">
                                  India · 30d
                                </span>
                              )}
                              {!isStandoutDip && !isStandoutJump && !item.isLagged && (
                                <span className="text-[10px] text-[#64748B]">
                                  {friendlyCategory(item.assetType)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Middle: Slim 32px Sparkline */}
                        <div className="hidden sm:block shrink-0">
                          <MiniTrendLine
                            points={item.sparkline}
                            positive={isUp}
                            width={74}
                            height={32}
                          />
                        </div>

                        {/* Right: Converted Price + % Pill */}
                        <div className="text-right tabular-nums shrink-0 min-w-[90px]">
                          <p className="font-display text-sm font-bold text-white leading-tight">
                            {formatMoney(item.price, item.currency)}
                          </p>
                          <span
                            className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold leading-none ${
                              isUp
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {formatPct(item.changePct)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <p className="text-[11px] text-[#64748B] mt-2.5">
                Hover any row to preview · Click to open its full chart
              </p>
            </div>

            {/* RIGHT: Compact Interactive Spotlight Card (100% Visible Above The Fold) */}
            <div className="lg:col-span-5 glass-card rounded-[22px] p-4 flex flex-col justify-between">
              {spotlight ? (
                <>
                  <div>
                    {/* 1. Compact Header: 38px Monogram + Name/Ticker + Star */}
                    <div className="flex items-center justify-between gap-2.5 mb-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <MonogramBadge symbol={spotlight.displaySymbol} size="md" />
                        <div className="min-w-0">
                          <h2 className="font-display text-base font-bold tracking-[-0.02em] text-white truncate">
                            {spotlight.name}
                          </h2>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-xs font-semibold text-[#94A3B8] tabular-nums">
                              {spotlight.displaySymbol}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.07] text-[#94A3B8]">
                              {friendlyCategory(spotlight.assetType)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleCardPin(spotlight)}
                        title={
                          pinnedKeySet.has(normalizeSymKey(spotlight.symbol))
                            ? 'Remove from Favorites'
                            : 'Save to Favorites'
                        }
                        aria-label={`Favorite ${spotlight.displaySymbol}`}
                        className={`w-8 h-8 rounded-full flex items-center justify-center border transition-all shrink-0 ${
                          pinnedKeySet.has(normalizeSymKey(spotlight.symbol))
                            ? 'bg-amber-400/15 border-amber-400/35 text-amber-300'
                            : 'bg-white/[0.04] border-white/[0.08] text-[#94A3B8] hover:text-amber-300 hover:border-amber-400/30'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            pinnedKeySet.has(normalizeSymKey(spotlight.symbol))
                              ? 'fill-current'
                              : ''
                          }`}
                        />
                      </button>
                    </div>

                    {/* 2. Inline Price + Badges Row (Saves ~44px immediately) */}
                    {(() => {
                      const spotlightDelayed = isIndiaDelayed(
                        spotlight.symbol,
                        spotlight.isDelayed30d ?? spotlight.isLagged,
                        spotlight.assetType,
                      )
                      const spotlightShortDate = formatShortDate(spotlight.asOfDate)

                      return (
                        <>
                          <div className="flex items-baseline flex-wrap gap-2">
                            <span className="font-display text-3xl font-bold tracking-[-0.03em] text-white leading-none tabular-nums">
                              {formatMoney(spotlight.price, spotlight.currency)}
                            </span>

                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                                isSpotlightPositive
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {isSpotlightPositive ? 'Up' : 'Down'}{' '}
                              {Math.abs(spotlight.changePct).toFixed(2)}%{' '}
                              {spotlightDelayed ? `· ${spotlightShortDate}` : 'today'}
                            </span>

                            {spotlightDelayed && (
                              <span
                                title={INDIA_LAG_TOOLTIP}
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/12 border border-amber-400/25 text-amber-200 cursor-help"
                              >
                                30d lag
                              </span>
                            )}

                            {spotlightMood && (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${spotlightMood.cls}`}
                              >
                                {spotlightMood.label}
                              </span>
                            )}
                          </div>

                          {/* 3. Sleek 14-Day Curve (h-[84px]) */}
                          <SpotlightCurve
                            points={spotlight.sparkline}
                            positive={isSpotlightPositive}
                            startLabel={spotlightDelayed ? '14d window' : 'Last 14 days'}
                            endLabel={spotlightDelayed ? spotlightShortDate : 'Today'}
                          />

                          {/* 4. Compact What-If Box */}
                          {whatIfOutcome && (
                            <div className="glass-inset rounded-[14px] p-3">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
                                <span className="text-[#94A3B8]">
                                  If you put in{' '}
                                  <strong className="text-white font-semibold">
                                    {formatValueInCurrency(stakeAmount, spotlightCurrencyCode, {
                                      kind: 'amount',
                                    })}
                                  </strong>{' '}
                                  (
                                  {spotlightDelayed
                                    ? whatIfOutcome.timeframeLabel === 'two weeks ago'
                                      ? `2w before ${spotlightShortDate}`
                                      : `on ${spotlightShortDate}`
                                    : whatIfOutcome.timeframeLabel === 'two weeks ago'
                                      ? '2w ago'
                                      : 'today'}
                                  )
                                </span>
                                <span className="font-display font-bold text-white">
                                  {spotlightDelayed
                                    ? `By ${spotlightShortDate} you'd have `
                                    : "You'd have "}
                                  {formatValueInCurrency(
                                    whatIfOutcome.endingVal,
                                    spotlightCurrencyCode,
                                    { kind: 'amount' },
                                  )}{' '}
                                  <span
                                    className={`text-[11px] font-sans font-semibold ${
                                      whatIfOutcome.isGain
                                        ? 'text-emerald-300'
                                        : 'text-rose-300'
                                    }`}
                                  >
                                    (
                                    {formatValueInCurrency(
                                      whatIfOutcome.diff,
                                      spotlightCurrencyCode,
                                      { signed: true, kind: 'amount' },
                                    )}
                                    )
                                  </span>
                                </span>
                              </div>

                              <input
                                type="range"
                                min={sliderCfg.min}
                                max={sliderCfg.max}
                                step={sliderCfg.step}
                                value={stakeAmount}
                                onChange={(e) => setStakeAmount(Number(e.target.value))}
                                aria-label="Simulated investment amount"
                                className={`mt-2 w-full h-1.5 rounded-full bg-white/10 cursor-pointer block ${
                                  whatIfOutcome.isGain
                                    ? 'accent-emerald-400'
                                    : 'accent-rose-400'
                                }`}
                              />
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>

                  {/* 5. Always-Visible Action Buttons */}
                  <div className="mt-3 space-y-2">
                    <button
                      type="button"
                      onClick={() => openCard(spotlight)}
                      className="w-full h-10 px-4 rounded-xl bg-white hover:bg-slate-100 text-[#070B14] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
                    >
                      <span>Explore Chart</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={onOpenWallet}
                        className="h-9 rounded-xl bg-white/[0.035] hover:bg-white/[0.07] border border-white/[0.07] px-3 text-xs text-[#CBD5E1] inline-flex items-center justify-center gap-1.5 transition-colors tabular-nums"
                        title="Open your virtual Play Money wallet"
                      >
                        <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">
                          {formatNativeMoney(wallet.usdBalance, '$')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={onJumpToReplay}
                        className="h-9 rounded-xl bg-white/[0.035] hover:bg-white/[0.07] border border-white/[0.07] px-3 text-xs font-medium text-[#CBD5E1] inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <PlayCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>Practice Mode</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col justify-between gap-3 animate-pulse">
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white/[0.06]" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-4 w-36 rounded-full bg-white/[0.07]" />
                        <div className="h-3 w-24 rounded-full bg-white/[0.05]" />
                      </div>
                    </div>
                    <div className="flex items-baseline gap-2.5">
                      <div className="h-8 w-28 rounded-xl bg-white/[0.07]" />
                      <div className="h-5 w-24 rounded-full bg-white/[0.05]" />
                    </div>
                    <div className="h-[84px] rounded-xl bg-white/[0.04]" />
                    <div className="h-[72px] rounded-[14px] bg-white/[0.04]" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-10 rounded-xl bg-white/[0.07]" />
                    <div className="grid grid-cols-2 gap-2">
                      <div className="h-9 rounded-xl bg-white/[0.05]" />
                      <div className="h-9 rounded-xl bg-white/[0.05]" />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* YOUR BOUGHT SHARES — Live Virtual Portfolio */}
        <BoughtSharesSection
          wallet={wallet}
          homeBySymbol={homeBySymbol}
          customQuotes={customQuotes}
          onOpenAsset={onOpenAsset}
          onSellPosition={onSellPosition}
        />

        {/* YOUR FAVORITES — Compact Mini-Graph Cards (hidden when empty) */}
        {highlights.length > 0 && (
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-white">
                Your Favorites
              </h2>
              <span className="text-xs text-[#64748B] tabular-nums">
                {highlights.length} saved
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {highlights.map((pin) => {
                const key = normalizeSymKey(pin.symbol)
                const hydrated = homeBySymbol.get(key) ?? customQuotes[key]
                const isUp = (hydrated?.changePct ?? 0) >= 0

                return (
                  <div
                    key={pin.symbol}
                    role="button"
                    tabIndex={0}
                    onMouseEnter={() => {
                      if (hydrated) setSelectedSymbol(hydrated.symbol)
                    }}
                    onClick={() =>
                      hydrated
                        ? openCard(hydrated)
                        : onOpenAsset(pin.symbol, pin.displaySymbol)
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        if (hydrated) openCard(hydrated)
                        else onOpenAsset(pin.symbol, pin.displaySymbol)
                      }
                    }}
                    className="glass-card group rounded-[22px] p-4 hover:border-white/[0.16] hover:bg-white/[0.05] cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-start gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onToggleHighlight(pin)
                          }}
                          title="Remove from Favorites"
                          aria-label={`Unpin ${pin.displaySymbol}`}
                          className="mt-0.5 text-amber-300 hover:text-amber-200 shrink-0 transition-colors"
                        >
                          <Star className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <div className="min-w-0">
                          <span className="font-display text-sm font-bold text-white block truncate leading-tight">
                            {hydrated?.displaySymbol ?? pin.displaySymbol}
                          </span>
                          <span className="text-[11px] text-[#94A3B8] block truncate mt-0.5">
                            {hydrated?.name ?? pin.name}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleHighlight(pin)
                        }}
                        title="Remove from Favorites"
                        aria-label={`Remove ${pin.displaySymbol} from Favorites`}
                        className="w-6 h-6 rounded-full opacity-0 group-hover:opacity-100 hover:bg-white/10 text-[#64748B] hover:text-white flex items-center justify-center text-xs transition-all shrink-0"
                      >
                        ×
                      </button>
                    </div>

                    <FavoriteMiniGraph
                      points={hydrated?.sparkline ?? []}
                      positive={isUp}
                    />

                    <div className="flex items-baseline justify-between gap-2 tabular-nums">
                      <span className="font-display text-base font-bold text-white truncate">
                        {hydrated
                          ? formatMoney(hydrated.price, hydrated.currency)
                          : 'Loading…'}
                      </span>
                      {hydrated && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                            isUp
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {formatPct(hydrated.changePct)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* CLEAN, AIRY MARKET SHOWCASE */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-white">
                Explore Markets
              </h2>
              {filteredItems.length > 0 && (
                <span className="text-xs px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.07] text-[#94A3B8] tabular-nums">
                  {marketMood.summary} ·{' '}
                  <span className="text-emerald-300">{marketMood.up} up</span>,{' '}
                  <span className="text-rose-300">{marketMood.down} down</span>
                </span>
              )}
            </div>

            <div
              className="glass-inset inline-flex items-center gap-1 p-1 rounded-full"
              role="group"
              aria-label="Sort markets"
            >
              {(
                [
                  { key: 'movers', label: 'Biggest Movers' },
                  { key: 'gainers', label: 'Gainers' },
                  { key: 'dips', label: 'Dips' },
                ] as const
              ).map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setSortBy(s.key)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    sortBy === s.key
                      ? 'glass-pill-active'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {homeLoading && !homeFeed ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className="glass-row rounded-[18px] px-4 py-3.5 h-[72px] animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {sortedList.map((item) => {
                const isUp = item.changePct >= 0
                const isPinned = pinnedKeySet.has(normalizeSymKey(item.symbol))
                const isStandoutDip =
                  (item.isAnomaly || item.changePct <= -2.5) && item.changePct < 0
                const isStandoutJump =
                  (item.isAnomaly || item.changePct >= 2.5) && item.changePct > 0

                return (
                  <div
                    key={item.symbol}
                    role="button"
                    tabIndex={0}
                    onMouseEnter={() => setSelectedSymbol(item.symbol)}
                    onClick={() => openCard(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openCard(item)
                      }
                    }}
                    className="glass-row group rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <MonogramBadge symbol={item.displaySymbol} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-sm font-bold text-white truncate">
                            {item.displaySymbol}
                          </span>
                          {isStandoutDip && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-rose-500/15 text-rose-300 shrink-0">
                              Big Dip
                            </span>
                          )}
                          {isStandoutJump && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-300 shrink-0">
                              Big Jump
                            </span>
                          )}
                          {!isStandoutDip && !isStandoutJump && item.isLagged && (
                            <span className="text-[10px] text-[#64748B] shrink-0">
                              30d history
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#94A3B8] truncate">{item.name}</p>
                      </div>
                    </div>

                    <div className="hidden sm:block shrink-0">
                      <MiniTrendLine points={item.sparkline} positive={isUp} />
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <p className="font-display text-sm font-bold text-white">
                          {formatMoney(item.price, item.currency)}
                        </p>
                        <span
                          className={`inline-block mt-0.5 px-2 py-0.2 rounded-full text-[11px] font-semibold ${
                            isUp
                              ? 'bg-emerald-500/14 text-emerald-300'
                              : 'bg-rose-500/14 text-rose-300'
                          }`}
                        >
                          {formatPct(item.changePct)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleCardPin(item)
                        }}
                        title={isPinned ? 'Remove from Favorites' : 'Save to Favorites'}
                        aria-label={
                          isPinned
                            ? `Remove ${item.displaySymbol} from Favorites`
                            : `Save ${item.displaySymbol} to Favorites`
                        }
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                          isPinned
                            ? 'text-amber-300 bg-amber-400/12 opacity-100'
                            : 'text-[#64748B] opacity-0 group-hover:opacity-100 hover:text-amber-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* LATEST STOCK & CRYPTO NEWS */}
        <NewsFeedSection onOpenSymbol={(sym) => onOpenAsset(sym)} />
      </div>
    </div>
  )
}
