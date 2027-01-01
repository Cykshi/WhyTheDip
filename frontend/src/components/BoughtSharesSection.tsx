import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Clock,
  History,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { formatPct, formatShares } from '../api/client'
import { formatValueInCurrency, useCurrency } from '../context/CurrencyContext'
import { canonicalHighlightSymbol } from '../storage/highlights'
import {
  computeLiveWalletStats,
  evaluatePosition,
  formatIsoDateShort,
  getAssetQuantityUnit,
  getClosedTradeMode,
  getPositionMode,
} from '../storage/practiceWallet'
import {
  formatShortDate as formatLagShortDate,
  INDIA_LAG_TOOLTIP,
  isIndiaDelayed,
} from '../utils/dateLabels'
import type {
  CurrencyCode,
  MarketCardItem,
  PracticePosition,
  PracticeWalletState,
} from '../types'

interface BoughtSharesSectionProps {
  wallet: PracticeWalletState
  homeBySymbol: Map<string, MarketCardItem>
  customQuotes: Record<string, MarketCardItem>
  onOpenAsset: (symbol: string, readableLabel?: string) => void
  onSellPosition: (
    pos: PracticePosition,
    currentPrice: number,
    exitTime: number,
  ) => void
}

type PortfolioTab = 'live' | 'time-machine' | 'history'

const MONOGRAM_PALETTES = [
  'bg-emerald-500/15 text-emerald-300 border-emerald-400/20',
  'bg-sky-500/15 text-sky-300 border-sky-400/20',
  'bg-amber-500/15 text-amber-200 border-amber-400/20',
  'bg-rose-500/15 text-rose-300 border-rose-400/20',
  'bg-indigo-500/15 text-indigo-300 border-indigo-400/20',
  'bg-teal-500/15 text-teal-300 border-teal-400/20',
]

function HoldingMonogram({ symbol }: { symbol: string }) {
  const clean = symbol.replace(/\.NS$|\.BO$|USDT$/i, '').replace(/[^A-Za-z0-9]/g, '')
  const letters = (clean.slice(0, 2) || 'WD').toUpperCase()
  let hash = 0
  for (let i = 0; i < letters.length; i++) hash += letters.charCodeAt(i)
  const palette = MONOGRAM_PALETTES[hash % MONOGRAM_PALETTES.length]
  return (
    <div
      className={`w-9 h-9 rounded-xl border font-display font-bold text-xs flex items-center justify-center shrink-0 ${palette}`}
    >
      {letters}
    </div>
  )
}

function MiniSparkline({ points, positive }: { points: number[]; positive: boolean }) {
  const stroke = positive ? '#34D399' : '#FB7185'
  const geo = useMemo(() => {
    const pts = points?.filter((v) => Number.isFinite(v))?.slice(-14) ?? []
    if (pts.length < 2) return null
    const w = 110
    const h = 24
    const minV = Math.min(...pts)
    const maxV = Math.max(...pts)
    const span = maxV - minV || Math.max(1e-6, Math.abs(maxV) * 0.01)
    const coords = pts.map((v, i) => ({
      x: 2 + (i / (pts.length - 1)) * (w - 6),
      y: 3 + ((maxV - v) / span) * (h - 6),
    }))
    const d = coords
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')
    const last = coords[coords.length - 1]
    return { d, last }
  }, [points])

  if (!geo) return null

  return (
    <svg
      viewBox="0 0 110 24"
      className="w-24 h-6 overflow-visible shrink-0"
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

export function BoughtSharesSection({
  wallet,
  homeBySymbol,
  customQuotes,
  onOpenAsset,
  onSellPosition,
}: BoughtSharesSectionProps) {
  const { mode, formatMoney, convertPrice } = useCurrency()
  const summaryCode: CurrencyCode = mode === 'AUTO' ? 'USD' : mode

  const enrichedHoldings = useMemo(() => {
    return wallet.openPositions.map((pos) => {
      const key = canonicalHighlightSymbol(pos.symbol)
      const liveQuote = homeBySymbol.get(key) ?? customQuotes[key] ?? null
      const livePrice =
        liveQuote && Number.isFinite(liveQuote.price) && liveQuote.price > 0
          ? liveQuote.price
          : pos.entryPrice
      const valuation = evaluatePosition(pos, livePrice)
      const posMode = getPositionMode(pos)
      return {
        pos,
        posMode,
        liveQuote,
        livePrice,
        valuation,
      }
    })
  }, [wallet.openPositions, homeBySymbol, customQuotes])

  const liveHoldings = useMemo(
    () => enrichedHoldings.filter((h) => h.posMode === 'live'),
    [enrichedHoldings],
  )
  const timeMachineHoldings = useMemo(
    () => enrichedHoldings.filter((h) => h.posMode === 'time-machine'),
    [enrichedHoldings],
  )
  const liveStats = useMemo(
    () => computeLiveWalletStats(wallet.closedTrades),
    [wallet.closedTrades],
  )

  const [activeTab, setActiveTab] = useState<PortfolioTab>(() => {
    if (liveHoldings.length > 0) return 'live'
    if (timeMachineHoldings.length > 0) return 'time-machine'
    return 'live'
  })
  const [historyFilter, setHistoryFilter] = useState<'all' | 'live' | 'time-machine'>('all')

  // Automatically pick a populated tab if the active open-holdings tab becomes empty
  useEffect(() => {
    if (activeTab === 'live' && liveHoldings.length === 0 && timeMachineHoldings.length > 0) {
      setActiveTab('time-machine')
    } else if (
      activeTab === 'time-machine' &&
      timeMachineHoldings.length === 0 &&
      liveHoldings.length > 0
    ) {
      setActiveTab('live')
    }
  }, [activeTab, liveHoldings.length, timeMachineHoldings.length])

  // Live Portfolio Totals — strictly Live holdings so hindsight Time-Machine picks never distort Live stats
  const liveTotals = useMemo(() => {
    let putIn = 0
    let worthToday = 0
    for (const item of liveHoldings) {
      const invested = item.pos.investedAmount ?? item.pos.amount
      putIn += convertPrice(invested, item.pos.currency, summaryCode)
      worthToday += convertPrice(item.valuation.currentValue, item.pos.currency, summaryCode)
    }
    const pnl = worthToday - putIn
    const pnlPct = putIn > 0 ? (pnl / putIn) * 100 : 0

    const hasInrHolding = liveHoldings.some((h) => h.pos.currency === '₹')
    const hasUsdHolding = liveHoldings.some((h) => h.pos.currency === '$')
    const cashConverted =
      hasInrHolding && !hasUsdHolding
        ? convertPrice(wallet.inrBalance, '₹', summaryCode)
        : convertPrice(wallet.usdBalance, '$', summaryCode)

    return {
      putIn,
      worthToday,
      pnl,
      pnlPct,
      cashConverted,
    }
  }, [liveHoldings, convertPrice, summaryCode, wallet.usdBalance, wallet.inrBalance])

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return wallet.closedTrades
    return wallet.closedTrades.filter((t) => getClosedTradeMode(t) === historyFilter)
  }, [wallet.closedTrades, historyFilter])

  // Compact single-line prompt when user has 0 open holdings AND 0 closed history
  if (enrichedHoldings.length === 0 && wallet.closedTrades.length === 0) {
    return (
      <section id="bought-shares-section" className="scroll-mt-16">
        <div className="rounded-[18px] bg-white/[0.025] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#94A3B8]">
            <Wallet className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={1.75} />
            <span>
              <strong className="text-white font-semibold">No shares bought yet</strong> · Click
              any stock to try investing {formatMoney(10, '$', { kind: 'amount' })} of Play Money
            </span>
          </div>
          <span className="text-xs font-semibold text-emerald-300 tabular-nums">
            Live Cash: {formatMoney(wallet.usdBalance, '$', { kind: 'amount' })}
          </span>
        </div>
      </section>
    )
  }

  const isTotalUp = liveTotals.pnl >= 0
  const displayedHoldings = activeTab === 'time-machine' ? timeMachineHoldings : liveHoldings

  return (
    <section id="bought-shares-section" className="scroll-mt-16 space-y-3.5">
      {/* Sleek Live Portfolio Summary Bar + Live / Time-Machine / History Switcher */}
      <div className="glass-card rounded-[20px] px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4 text-emerald-300" strokeWidth={1.75} />
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold tracking-[-0.02em] text-white">
              Your Bought Shares
            </h2>

            {/* 3-Tab Switcher: Live | Time-Machine | History */}
            <div
              className="glass-inset inline-flex items-center gap-0.5 p-0.5 rounded-full"
              role="tablist"
              aria-label="Portfolio mode filter"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'live'}
                onClick={() => setActiveTab('live')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 transition-all tabular-nums ${
                  activeTab === 'live'
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Live ({liveHoldings.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'time-machine'}
                onClick={() => setActiveTab('time-machine')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 transition-all tabular-nums ${
                  activeTab === 'time-machine'
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                <span>Time-Machine ({timeMachineHoldings.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'history'}
                onClick={() => setActiveTab('history')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 transition-all tabular-nums ${
                  activeTab === 'history'
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <History className="w-3 h-3" strokeWidth={1.75} />
                <span>History ({wallet.closedTrades.length})</span>
              </button>
            </div>
          </div>

          {/* Live Portfolio Metrics (strictly Live cash & Live holdings — zero hindsight distortion) */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 tabular-nums">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                Live Put In
              </span>
              <span className="font-display text-sm sm:text-base font-bold text-white">
                {formatValueInCurrency(liveTotals.putIn, summaryCode, { kind: 'amount' })}
              </span>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                Live Value
              </span>
              <span className="font-display text-sm sm:text-base font-bold text-white">
                {formatValueInCurrency(liveTotals.worthToday, summaryCode, { kind: 'amount' })}
              </span>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                {isTotalUp ? 'Live Profit' : 'Live Loss'}
              </span>
              <span
                className={`font-display text-sm sm:text-base font-bold inline-flex items-center gap-1 ${
                  liveHoldings.length === 0
                    ? 'text-[#94A3B8]'
                    : isTotalUp
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                }`}
              >
                {formatValueInCurrency(liveTotals.pnl, summaryCode, {
                  signed: true,
                  kind: 'amount',
                })}
                {liveHoldings.length > 0 && (
                  <span className="text-xs font-sans font-semibold">
                    ({formatPct(liveTotals.pnlPct, 2)})
                  </span>
                )}
              </span>
            </div>

            {liveStats.liveWinRatePct !== null && (
              <div>
                <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                  Live Win Rate
                </span>
                <span className="font-display text-sm sm:text-base font-bold text-sky-300">
                  {liveStats.liveWinRatePct}%{' '}
                  <span className="text-[11px] font-sans font-medium text-[#94A3B8]">
                    ({liveStats.liveWinCount}/{liveStats.liveClosedCount})
                  </span>
                </span>
              </div>
            )}

            <div className="pl-4 border-l border-white/[0.08]">
              <span className="text-[10px] uppercase tracking-wider text-[#64748B] block">
                Live Cash Left
              </span>
              <span className="font-display text-sm sm:text-base font-bold text-emerald-300">
                {formatValueInCurrency(liveTotals.cashConverted, summaryCode, {
                  kind: 'amount',
                })}
              </span>
            </div>
          </div>
        </div>

        {/* Context strip for Time-Machine tab */}
        {activeTab === 'time-machine' && (
          <div className="rounded-xl bg-violet-500/[0.08] border border-violet-400/20 px-3 py-2 text-xs text-violet-200/90 flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-violet-300 shrink-0" strokeWidth={1.75} />
            <span>
              <strong>Time-Machine Picks</strong> test past chart dates — tracked live here without
              affecting your Live Play Money cash or win rate.
            </span>
          </div>
        )}
      </div>

      {/* TAB CONTENT: LIVE or TIME-MACHINE OPEN HOLDINGS */}
      {activeTab !== 'history' ? (
        displayedHoldings.length === 0 ? (
          <div className="rounded-[18px] bg-white/[0.025] border border-white/[0.07] px-4 py-4 text-xs text-[#94A3B8] text-center">
            {activeTab === 'live'
              ? 'No Live holdings right now. Open any chart and buy at Today’s Price to track real-time Play Money performance.'
              : 'No Time-Machine picks yet. Click any past candle on a chart and track a Time-Machine experiment.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {displayedHoldings.map(({ pos, posMode, liveQuote, livePrice, valuation }) => {
              const isUp = valuation.pnlAmount >= 0
              const isTM = posMode === 'time-machine'
              const invested = pos.investedAmount ?? pos.amount
              const displayName = liveQuote?.name || pos.name || pos.displaySymbol
              const barFillPct = Math.min(100, Math.max(8, Math.abs(valuation.pnlPct) * 3))
              const isIndian = isIndiaDelayed(
                pos.symbol,
                liveQuote?.isDelayed30d ?? liveQuote?.isLagged,
                pos.assetType,
              )
              const holdingAsOfShort = formatLagShortDate(
                liveQuote?.asOfDate ?? pos.entryDate,
              )
              const qtyUnit = getAssetQuantityUnit(pos.displaySymbol, pos.assetType, pos.shares)

              return (
                <div
                  key={pos.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenAsset(pos.symbol, pos.displaySymbol)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onOpenAsset(pos.symbol, pos.displaySymbol)
                    }
                  }}
                  className={`group rounded-[20px] p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer border ${
                    isTM
                      ? 'bg-violet-500/[0.04] hover:bg-violet-500/[0.07] border-violet-400/20 hover:border-violet-400/35'
                      : 'bg-white/[0.035] hover:bg-white/[0.055] border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  {/* Top Row: Monogram + Name/Ticker + Mode & Bought Date Badges */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <HoldingMonogram symbol={pos.displaySymbol} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-sm font-bold text-white truncate">
                            {displayName}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-white shrink-0 transition-colors" />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] font-medium text-[#94A3B8]">
                            {pos.displaySymbol}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.2 rounded-full border ${
                              isTM
                                ? 'bg-violet-500/15 border-violet-400/30 text-violet-200'
                                : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isTM ? 'bg-violet-400' : 'bg-emerald-400'
                              }`}
                            />
                            {isTM ? 'Time-Machine' : 'Live'}
                          </span>
                          <span className="text-[10px] px-2 py-0.2 rounded-full bg-white/[0.05] text-[#94A3B8]">
                            Bought on {formatIsoDateShort(pos.entryDate, true)}
                          </span>
                          {isIndian && (
                            <span
                              title={INDIA_LAG_TOOLTIP}
                              className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/12 text-amber-300 cursor-help"
                            >
                              India · 30d lag
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Middle Data Row: Put In / Shares (Left) vs Worth Today / Profit or Loss (Right) */}
                  <div className="flex items-end justify-between gap-3 tabular-nums">
                    <div className="space-y-0.5 text-xs">
                      <p className="text-[#94A3B8]">
                        Put in{' '}
                        <strong className="text-white font-semibold">
                          {formatMoney(invested, pos.currency, { kind: 'amount' })}
                        </strong>
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {formatShares(pos.shares)} {qtyUnit} · Buy{' '}
                        {formatMoney(pos.entryPrice, pos.currency, { kind: 'price' })}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[10px] text-[#64748B] block">
                        {isIndian ? `Worth (${holdingAsOfShort})` : 'Worth today'}
                      </span>
                      <p className="font-display text-lg font-bold text-white leading-tight">
                        {formatMoney(valuation.currentValue, pos.currency, { kind: 'amount' })}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          isUp
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {isUp ? (
                          <TrendingUp className="w-3 h-3" strokeWidth={2} />
                        ) : (
                          <TrendingDown className="w-3 h-3" strokeWidth={2} />
                        )}
                        {isUp ? 'Profit' : 'Loss'}{' '}
                        {formatMoney(valuation.pnlAmount, pos.currency, {
                          signed: true,
                          kind: 'amount',
                        })}{' '}
                        ({formatPct(valuation.pnlPct, 2)})
                      </span>
                    </div>
                  </div>

                  {/* Thin Visual Gain/Loss Bar + Mini Sparkline + Sell / Close Pick Button */}
                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      {liveQuote?.sparkline && liveQuote.sparkline.length >= 2 ? (
                        <MiniSparkline points={liveQuote.sparkline} positive={isUp} />
                      ) : (
                        <div className="h-1.5 flex-1 max-w-[110px] rounded-full bg-white/[0.07] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isUp ? 'bg-emerald-400' : 'bg-rose-400'
                            }`}
                            style={{ width: `${barFillPct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onSellPosition(pos, livePrice, Math.floor(Date.now() / 1000))
                      }}
                      className={`h-7 px-3.5 rounded-full border text-xs font-semibold transition-colors shrink-0 ${
                        isTM
                          ? 'bg-violet-500/12 hover:bg-violet-500/25 border-violet-400/30 text-violet-200 hover:text-white'
                          : 'bg-rose-500/12 hover:bg-rose-500/25 border-rose-400/30 text-rose-200 hover:text-white'
                      }`}
                    >
                      {isTM ? 'Close Pick' : 'Sell'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )
      ) : (
        /* TAB CONTENT: TRADE HISTORY */
        <div className="glass-card rounded-[20px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
              <span>Closed trades &amp; experiments</span>
              {liveStats.timeMachineClosedCount > 0 && (
                <span className="text-[11px] text-[#64748B]">
                  (Live win rate excludes Time-Machine picks)
                </span>
              )}
            </div>

            <div className="glass-inset inline-flex items-center gap-0.5 p-0.5 rounded-full">
              {(
                [
                  { key: 'all', label: `All (${wallet.closedTrades.length})` },
                  { key: 'live', label: `Live (${liveStats.liveClosedCount})` },
                  {
                    key: 'time-machine',
                    label: `Time-Machine (${liveStats.timeMachineClosedCount})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setHistoryFilter(f.key)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all tabular-nums ${
                    historyFilter === f.key
                      ? 'glass-pill-active'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <p className="text-xs text-[#64748B] py-4 text-center">
              No closed trades in this category yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filteredHistory.slice(0, 18).map((tr) => {
                const isWin = tr.profitLoss >= 0
                const isTM = getClosedTradeMode(tr) === 'time-machine'
                const closedDateStr = new Date(tr.closedAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: '2-digit',
                })

                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => onOpenAsset(tr.symbol, tr.displaySymbol)}
                    className="text-left rounded-[16px] bg-white/[0.025] hover:bg-white/[0.05] border border-white/[0.07] hover:border-white/[0.14] p-3 transition-all space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {tr.displaySymbol}
                        </span>
                        <span
                          className={`text-[9px] font-semibold px-1.5 py-0.2 rounded-full shrink-0 ${
                            isTM
                              ? 'bg-violet-500/15 text-violet-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {isTM ? 'Time-Machine' : 'Live'}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-semibold tabular-nums shrink-0 ${
                          isWin ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isWin ? 'Profit' : 'Loss'}{' '}
                        {formatMoney(tr.profitLoss, tr.currency, {
                          signed: true,
                          kind: 'amount',
                        })}{' '}
                        ({formatPct(tr.returnPct, 1)})
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8] tabular-nums">
                      <span>
                        Put in {formatMoney(tr.amount, tr.currency, { kind: 'amount' })}
                      </span>
                      <span className="text-[#64748B]">
                        {formatMoney(tr.entryPrice, tr.currency, { kind: 'price' })} →{' '}
                        {formatMoney(tr.exitPrice, tr.currency, { kind: 'price' })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#64748B]">
                      <span className="truncate">{tr.reasonTag}</span>
                      <span className="shrink-0">Closed {closedDateStr}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
