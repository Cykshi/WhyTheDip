import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  Clock,
  Lock,
  RotateCcw,
  Tag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import {
  formatMoney,
  formatPct,
  formatPrice,
  formatShares,
  formatShortDate,
} from '../api/client'
import { useCurrency } from '../context/CurrencyContext'
import { canonicalHighlightSymbol } from '../storage/highlights'
import {
  computeHabitInsights,
  computeLiveWalletStats,
  evaluatePosition,
  formatIsoDateShort,
  getAssetQuantityUnit,
  getClosedTradeMode,
  getPositionMode,
  unixSecondsToIsoDate,
} from '../storage/practiceWallet'
import {
  formatShortDate as formatLagShortDate,
  isIndiaDelayed,
} from '../utils/dateLabels'
import {
  REASON_TAGS,
  type AssetType,
  type CandleData,
  type IntervalKey,
  type PracticeWalletState,
  type ReasonTag,
} from '../types'

interface PracticeWalletProps {
  symbol: string
  displaySymbol: string
  displayName: string
  assetType: AssetType
  currency: '$' | '₹'
  interval: IntervalKey
  asOfDate?: string | null
  isDelayed30d?: boolean
  executionBar: CandleData
  selectedCandle: CandleData | null
  isReplayActive: boolean
  wallet: PracticeWalletState
  onOpenPosition: (params: {
    amount: number
    entryPrice: number
    entryTime: number
    entryDate: string
    boughtFromPastDate: boolean
    reasonTag: ReasonTag
    note: string
  }) => string | null
  onClosePosition: (positionId: string, exitPrice: number, exitTime: number) => void
  onResetWallet: () => void
  onSelectSymbol: (symbol: string) => void
}

type BuyDateMode = 'today' | 'selected'

export function PracticeWallet({
  symbol,
  displaySymbol,
  assetType,
  currency,
  interval,
  asOfDate,
  isDelayed30d,
  executionBar,
  selectedCandle,
  isReplayActive,
  wallet,
  onOpenPosition,
  onClosePosition,
  onResetWallet,
  onSelectSymbol,
}: PracticeWalletProps) {
  const { formatMoney: formatDisplayMoney, isConverted } = useCurrency()
  const presets = useMemo(
    () => (currency === '₹' ? [500, 1000, 2000, 5000] : [10, 25, 50, 100]),
    [currency],
  )

  const [amountInput, setAmountInput] = useState<string>(
    currency === '₹' ? '1000' : '10',
  )
  const [buyMode, setBuyMode] = useState<BuyDateMode>('today')
  const [selectedTag, setSelectedTag] = useState<ReasonTag>('Bought the dip')
  const [showTagPicker, setShowTagPicker] = useState<boolean>(false)
  const [note, setNote] = useState<string>('')
  const [ticketError, setTicketError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState<boolean>(false)

  const [lastCurrency, setLastCurrency] = useState<'$' | '₹'>(currency)
  if (lastCurrency !== currency) {
    setLastCurrency(currency)
    setAmountInput(currency === '₹' ? '1000' : '10')
    setTicketError(null)
  }

  const hasPastSelectedCandle = Boolean(
    !isReplayActive && selectedCandle && selectedCandle.time < executionBar.time,
  )

  // Whenever user clicks a past candle on the chart, switch to Selected Candle Date smoothly
  useEffect(() => {
    if (hasPastSelectedCandle) {
      setBuyMode('selected')
    } else if (isReplayActive) {
      setBuyMode('today')
    }
  }, [selectedCandle?.time, hasPastSelectedCandle, isReplayActive])

  const effectiveBar =
    buyMode === 'selected' && hasPastSelectedCandle && selectedCandle
      ? selectedCandle
      : executionBar
  const boughtFromPastDate =
    buyMode === 'selected' && hasPastSelectedCandle && Boolean(selectedCandle)

  const entryDateIso = unixSecondsToIsoDate(effectiveBar.time)
  const entryDateLabel = formatIsoDateShort(entryDateIso, true)
  const entryDateShortLabel = formatIsoDateShort(entryDateIso, false)
  const selectedCandleDateLabel = selectedCandle
    ? formatIsoDateShort(unixSecondsToIsoDate(selectedCandle.time), true)
    : null
  const isDelayed = isIndiaDelayed(symbol, isDelayed30d, assetType)
  const latestAsOfShort = formatLagShortDate(
    asOfDate ?? unixSecondsToIsoDate(executionBar.time),
  )

  const parsedAmount = Number(amountInput)
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0

  const previewShares = validAmount && effectiveBar.close > 0 ? parsedAmount / effectiveBar.close : 0
  const previewWorthToday = previewShares * executionBar.close
  const previewPnl = previewWorthToday - parsedAmount
  const previewPnlPct =
    effectiveBar.close > 0
      ? ((executionBar.close - effectiveBar.close) / effectiveBar.close) * 100
      : 0

  const canonicalSym = canonicalHighlightSymbol(symbol)
  const currentAssetPositions = useMemo(
    () =>
      wallet.openPositions.filter(
        (p) => canonicalHighlightSymbol(p.symbol) === canonicalSym,
      ),
    [wallet.openPositions, canonicalSym],
  )
  const otherPositions = useMemo(
    () =>
      wallet.openPositions.filter(
        (p) => canonicalHighlightSymbol(p.symbol) !== canonicalSym,
      ),
    [wallet.openPositions, canonicalSym],
  )

  const insights = useMemo(
    () => computeHabitInsights(wallet.closedTrades),
    [wallet.closedTrades],
  )
  const liveStats = useMemo(
    () => computeLiveWalletStats(wallet.closedTrades),
    [wallet.closedTrades],
  )

  const handleSubmit = () => {
    if (!validAmount) {
      setTicketError('Enter an amount greater than 0.')
      return
    }
    const err = onOpenPosition({
      amount: parsedAmount,
      entryPrice: effectiveBar.close,
      entryTime: effectiveBar.time,
      entryDate: entryDateIso,
      boughtFromPastDate,
      reasonTag: selectedTag,
      note,
    })
    if (err) {
      setTicketError(err)
      return
    }
    setTicketError(null)
    setNote('')
  }

  const previewUnit = getAssetQuantityUnit(displaySymbol, assetType, previewShares)

  return (
    <div className="space-y-4">
      {/* Header Status Row */}
      <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" strokeWidth={1.75} />
          <span>100% Play Money · Virtual Shares</span>
        </span>
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1 text-[#64748B] hover:text-rose-300 transition-colors"
          >
            <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
            Reset
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onResetWallet()
                setConfirmReset(false)
              }}
              className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/35 text-rose-200 text-[11px] font-medium"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-2.5 py-0.5 rounded-full bg-white/[0.05] text-[#CBD5E1] text-[11px]"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Virtual Cash Balances */}
      <div className="grid grid-cols-2 gap-2.5 tabular-nums">
        <div
          className={`rounded-[16px] p-3 border transition-colors ${
            currency === '$'
              ? 'bg-emerald-500/[0.07] border-emerald-400/25'
              : 'bg-white/[0.03] border-white/[0.07]'
          }`}
        >
          <span className="text-[11px] text-[#94A3B8] block">USD Cash</span>
          <span className="font-display text-base font-bold tracking-[-0.02em] text-white block mt-0.5">
            {formatMoney(wallet.usdBalance, '$')}
          </span>
          {isConverted('$') && (
            <span className="text-[10px] text-[#64748B] block mt-0.5">
              ≈ {formatDisplayMoney(wallet.usdBalance, '$', { kind: 'amount' })}
            </span>
          )}
        </div>

        <div
          className={`rounded-[16px] p-3 border transition-colors ${
            currency === '₹'
              ? 'bg-sky-500/[0.07] border-sky-400/25'
              : 'bg-white/[0.03] border-white/[0.07]'
          }`}
        >
          <span className="text-[11px] text-[#94A3B8] block">INR Cash</span>
          <span className="font-display text-base font-bold tracking-[-0.02em] text-white block mt-0.5">
            {formatMoney(wallet.inrBalance, '₹')}
          </span>
          {isConverted('₹') && (
            <span className="text-[10px] text-[#64748B] block mt-0.5">
              ≈ {formatDisplayMoney(wallet.inrBalance, '₹', { kind: 'amount' })}
            </span>
          )}
        </div>
      </div>

      {/* Date-Aware Virtual Share Buy Ticket */}
      <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-3">
        {/* 2-Option Buy-Date Pill Toggle */}
        {!isReplayActive ? (
          <div className="space-y-2">
            <div
              className="glass-inset grid grid-cols-2 gap-1 p-1 rounded-full"
              role="tablist"
              aria-label="Choose buy date"
            >
              <button
                type="button"
                role="tab"
                aria-selected={buyMode === 'today'}
                onClick={() => setBuyMode('today')}
                className={`h-8 px-2 rounded-full text-[11px] inline-flex items-center justify-center gap-1.5 transition-all ${
                  buyMode === 'today'
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">
                  {isDelayed ? `30d (${latestAsOfShort})` : "Today's Price"}
                </span>
                <span
                  className={`text-[9px] font-bold uppercase tracking-wide shrink-0 ${
                    buyMode === 'today' ? 'text-emerald-700' : 'text-emerald-400/90'
                  }`}
                >
                  Live
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={buyMode === 'selected'}
                onClick={() => setBuyMode('selected')}
                className={`h-8 px-2 rounded-full text-[11px] inline-flex items-center justify-center gap-1.5 transition-all ${
                  buyMode === 'selected'
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" />
                <span className="truncate">Time-Machine</span>
              </button>
            </div>

            {buyMode === 'selected' && !hasPastSelectedCandle ? (
              <p className="text-[11px] text-violet-200/90 bg-violet-500/[0.09] border border-violet-400/20 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-violet-300 shrink-0" strokeWidth={1.75} />
                <span>
                  Click any past candle on the chart to test a Time-Machine buy. Currently on{' '}
                  {isDelayed ? `Latest 30d (${latestAsOfShort})` : "Today's Live Price"}.
                </span>
              </p>
            ) : (
              <div className="flex items-center justify-between text-xs px-0.5 tabular-nums">
                <span className="text-[#94A3B8] inline-flex items-center gap-1.5">
                  {boughtFromPastDate && selectedCandleDateLabel ? (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" />
                      <span>Selected: {selectedCandleDateLabel}</span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3 h-3 text-emerald-400 shrink-0" strokeWidth={1.75} />
                      <span>
                        {isDelayed
                          ? `Latest 30d Price (${latestAsOfShort})`
                          : `Today · ${entryDateLabel}`}
                      </span>
                    </>
                  )}
                </span>
                <span className="font-semibold text-white">
                  {formatDisplayMoney(effectiveBar.close, currency)}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-amber-300 font-medium">Replay Edge · {entryDateLabel}</span>
            <span className="font-semibold text-white">
              {formatDisplayMoney(effectiveBar.close, currency)}
            </span>
          </div>
        )}

        {/* Amount Quick Pills + Custom Input */}
        <div className="space-y-2">
          <div className="glass-inset grid grid-cols-4 gap-1 p-1 rounded-full">
            {presets.map((preset) => {
              const active = parsedAmount === preset
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setAmountInput(String(preset))
                    setTicketError(null)
                  }}
                  className={`h-7 rounded-full text-[11px] tabular-nums transition-all ${
                    active ? 'glass-pill-active' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {currency}
                  {preset.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US')}
                </button>
              )
            })}
          </div>

          <div className="flex items-center bg-black/35 border border-white/[0.10] focus-within:border-white/[0.25] rounded-full px-3.5 h-9 transition-colors">
            <span className="text-xs text-[#64748B] mr-2">{currency}</span>
            <input
              type="number"
              min="1"
              step="any"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value)
                setTicketError(null)
              }}
              aria-label="Play money buy amount"
              className="bg-transparent text-xs font-semibold text-white tabular-nums focus:outline-none w-full"
            />
            {isConverted(currency) && validAmount && (
              <span className="text-[10px] text-[#64748B] shrink-0 pl-2 tabular-nums">
                ≈ {formatDisplayMoney(parsedAmount, currency, { kind: 'amount' })}
              </span>
            )}
          </div>
        </div>

        {/* Plain-English Order Summary Receipt */}
        {validAmount && previewShares > 0 && (
          <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2.5 tabular-nums">
            {/* 1. Breakdown Rows */}
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#94A3B8]">You put in</span>
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <span className="font-semibold text-white">
                    {formatDisplayMoney(parsedAmount, currency, { kind: 'amount' })}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-[#CBD5E1]">
                    {boughtFromPastDate
                      ? `on ${entryDateLabel}`
                      : isDelayed
                        ? `Latest 30d (${latestAsOfShort})`
                        : "Today's price"}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[#94A3B8]">Buy price</span>
                <span className="font-medium text-white">
                  {formatDisplayMoney(effectiveBar.close, currency, { kind: 'price' })}
                </span>
              </div>

              {boughtFromPastDate && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#94A3B8]">
                    {isDelayed ? `Price on ${latestAsOfShort}` : 'Price today'}
                  </span>
                  <span className="font-medium text-white">
                    {formatDisplayMoney(executionBar.close, currency, { kind: 'price' })}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#64748B]">You get</span>
                <span className="text-[#94A3B8] font-medium">
                  {formatShares(previewShares)} {previewUnit}
                </span>
              </div>
            </div>

            {/* 2. Hairline Divider */}
            <div className="border-t border-white/[0.07]" />

            {/* 3. Result Footer */}
            {boughtFromPastDate ? (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-[#CBD5E1] pt-0.5">
                    {isDelayed ? `Worth on ${latestAsOfShort}` : 'Worth today'}
                  </span>
                  <div className="text-right space-y-1">
                    <p className="font-display text-lg font-bold text-white leading-none">
                      {formatDisplayMoney(previewWorthToday, currency, { kind: 'amount' })}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        previewPnl >= 0
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {previewPnl >= 0 ? 'Profit' : 'Loss'}{' '}
                      {formatDisplayMoney(previewPnl, currency, {
                        signed: true,
                        kind: 'amount',
                      })}{' '}
                      ({formatPct(previewPnlPct)})
                    </span>
                  </div>
                </div>
                <p className="text-xs text-white/55 leading-relaxed">
                  If you bought{' '}
                  {formatDisplayMoney(parsedAmount, currency, { kind: 'amount' })} on{' '}
                  {entryDateShortLabel} and held till{' '}
                  {isDelayed ? latestAsOfShort : 'today'}, you&apos;d be{' '}
                  {previewPnl >= 0 ? 'up' : 'down'}{' '}
                  {formatDisplayMoney(Math.abs(previewPnl), currency, { kind: 'amount' })}.
                </p>
                <p className="text-[11px] text-violet-300/85 bg-violet-500/[0.08] border border-violet-400/20 rounded-xl px-2.5 py-1.5 leading-snug">
                  Tracked live on Home as a Time-Machine pick — doesn&apos;t change your Live Play
                  Money cash.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#CBD5E1]">Starting value</span>
                  <span className="font-display text-base font-bold text-white">
                    {formatDisplayMoney(parsedAmount, currency, { kind: 'amount' })}
                  </span>
                </div>
                <p className="text-xs text-white/55 leading-relaxed">
                  Your profit or loss starts at{' '}
                  {formatDisplayMoney(0, currency, { kind: 'amount' })} and updates
                  automatically as price moves.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Optional Reason Tag & Note (Collapsible so 1-click buy stays effortless) */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowTagPicker((v) => !v)}
            className="text-[11px] text-[#94A3B8] hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <Tag className="w-3 h-3 text-amber-400" strokeWidth={1.75} />
            <span>
              Tag: <strong className="text-[#CBD5E1] font-medium">{selectedTag}</strong>
            </span>
            <span className="text-[#64748B]">{showTagPicker ? '(hide)' : '(change)'}</span>
          </button>

          {showTagPicker && (
            <div className="space-y-2 animate-fade-soft">
              <div className="flex flex-wrap gap-1.5">
                {REASON_TAGS.map((tag) => {
                  const active = selectedTag === tag
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSelectedTag(tag)}
                      className={`px-2.5 py-1 rounded-full text-[11px] border transition-all ${
                        active
                          ? 'bg-white text-[#070B14] border-white font-semibold'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08]'
                      }`}
                    >
                      {tag}
                    </button>
                  )
                })}
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={120}
                placeholder="Optional quick note…"
                aria-label="Optional trade note"
                className="w-full bg-black/35 border border-white/[0.08] focus:border-white/[0.22] rounded-full px-3 h-8 text-xs text-white placeholder:text-[#64748B] focus:outline-none"
              />
            </div>
          )}
        </div>

        {ticketError && <p className="text-xs text-rose-300">{ticketError}</p>}

        {(String(assetType).toUpperCase() === 'DEX' ||
          symbol.toUpperCase().startsWith('DEX:')) && (
          <div className="rounded-xl bg-amber-500/[0.09] border border-amber-400/25 px-3 py-1.5 flex items-center gap-2 text-[11px] text-amber-200/95">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" strokeWidth={1.75} />
            <span>High-risk DEX pool — simulated Play Money only</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!validAmount}
          className={`w-full h-10 px-4 rounded-full disabled:opacity-40 text-xs font-bold transition-colors tabular-nums ${
            boughtFromPastDate
              ? 'bg-violet-500 hover:bg-violet-400 text-white'
              : 'bg-emerald-500 hover:bg-emerald-400 text-[#052E16]'
          }`}
        >
          {boughtFromPastDate
            ? `Track ${currency}${validAmount ? parsedAmount.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US') : '0'} Time-Machine Pick`
            : `Buy ${currency}${validAmount ? parsedAmount.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US') : '0'} of ${displaySymbol}`}
        </button>
      </div>

      {/* Open Holdings for THIS Asset */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-white">
          Your {displaySymbol} Holdings ({currentAssetPositions.length})
        </p>

        {currentAssetPositions.length === 0 ? (
          <p className="text-xs text-[#64748B]">
            You don&apos;t hold any {displaySymbol} yet. Buy {currency}
            {currency === '₹' ? '1,000' : '10'} above to start tracking it live.
          </p>
        ) : (
          <div className="space-y-2">
            {currentAssetPositions.map((pos) => {
              const { currentValue, pnlAmount, pnlPct } = evaluatePosition(
                pos,
                executionBar.close,
              )
              const isUp = pnlAmount >= 0
              const invested = pos.investedAmount ?? pos.amount
              const posUnit = getAssetQuantityUnit(pos.displaySymbol, pos.assetType, pos.shares)
              const posMode = getPositionMode(pos)
              const isTimeMachine = posMode === 'time-machine'

              return (
                <div
                  key={pos.id}
                  className={`rounded-[16px] p-3.5 space-y-2.5 border ${
                    isTimeMachine
                      ? 'bg-violet-500/[0.04] border-violet-400/20'
                      : 'bg-white/[0.03] border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            isTimeMachine
                              ? 'bg-violet-500/15 border-violet-400/30 text-violet-200'
                              : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isTimeMachine ? 'bg-violet-400' : 'bg-emerald-400'
                            }`}
                          />
                          {isTimeMachine ? 'Time-Machine' : 'Live'}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/[0.05] text-[#CBD5E1]">
                          Bought on {formatIsoDateShort(pos.entryDate, true)}
                        </span>
                      </div>
                      <p className="text-xs text-[#94A3B8] mt-1.5 tabular-nums">
                        Put in{' '}
                        <strong className="text-white font-semibold">
                          {formatDisplayMoney(invested, pos.currency, { kind: 'amount' })}
                        </strong>
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                        {formatShares(pos.shares)} {posUnit} at{' '}
                        {formatDisplayMoney(pos.entryPrice, pos.currency, { kind: 'price' })}
                      </p>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <span className="text-[10px] text-[#64748B] block">
                        {isDelayed ? `Worth on ${latestAsOfShort}` : 'Worth today'}
                      </span>
                      <p className="font-display text-base font-bold text-white leading-tight">
                        {formatDisplayMoney(currentValue, pos.currency, { kind: 'amount' })}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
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
                        {formatDisplayMoney(pnlAmount, pos.currency, {
                          signed: true,
                          kind: 'amount',
                        })}{' '}
                        ({formatPct(pnlPct, 2)})
                      </span>
                    </div>
                  </div>

                  {pos.note && (
                    <p className="text-[11px] text-[#94A3B8] italic">&ldquo;{pos.note}&rdquo;</p>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onClosePosition(pos.id, executionBar.close, executionBar.time)
                    }
                    className={`w-full h-8 rounded-full border text-xs font-semibold transition-colors tabular-nums ${
                      isTimeMachine
                        ? 'bg-violet-500/12 hover:bg-violet-500/22 border-violet-400/25 text-violet-200'
                        : 'bg-rose-500/12 hover:bg-rose-500/22 border-rose-400/25 text-rose-200'
                    }`}
                  >
                    {isTimeMachine
                      ? 'Close Pick'
                      : `Sell · Cash out ${formatDisplayMoney(currentValue, pos.currency, { kind: 'amount' })}`}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Other Open Holdings (quick switcher) */}
      {otherPositions.length > 0 && (
        <div className="pt-3 border-t border-white/[0.07] space-y-2">
          <p className="text-xs font-semibold text-[#CBD5E1]">
            Other Bought Shares ({otherPositions.length})
          </p>
          <div className="space-y-1.5">
            {otherPositions.map((pos) => {
              const isTM = getPositionMode(pos) === 'time-machine'
              return (
                <div
                  key={pos.id}
                  className="rounded-[14px] bg-white/[0.025] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectSymbol(pos.symbol)}
                        className="text-xs font-semibold text-white hover:text-sky-300 truncate transition-colors"
                      >
                        {pos.displaySymbol}
                      </button>
                      <span
                        className={`text-[9px] font-semibold px-1.5 py-0.2 rounded-full ${
                          isTM
                            ? 'bg-violet-500/15 text-violet-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {isTM ? 'TM' : 'Live'}
                      </span>
                    </div>
                    <span className="text-[10px] text-[#64748B] tabular-nums block">
                      Put in{' '}
                      {formatDisplayMoney(pos.investedAmount ?? pos.amount, pos.currency, {
                        kind: 'amount',
                      })}{' '}
                      · Bought on {formatIsoDateShort(pos.entryDate, false)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectSymbol(pos.symbol)}
                    className="text-[11px] px-2.5 h-7 rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-sky-300 shrink-0 transition-colors"
                  >
                    Open
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Habit Insights (Live trades only) */}
      {insights.length > 0 && (
        <div className="pt-3 border-t border-white/[0.07] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
              <span className="text-xs font-semibold text-white">Live Habit Insights</span>
            </div>
            {liveStats.liveWinRatePct !== null && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-300 tabular-nums">
                {liveStats.liveWinRatePct}% Live win rate
              </span>
            )}
          </div>
          <div className="space-y-2">
            {insights.map((item) => {
              const positive = item.avgReturnPct >= 0
              return (
                <div
                  key={item.tag}
                  className="rounded-[12px] bg-white/[0.025] border border-white/[0.06] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-white truncate">{item.tag}</span>
                    <span
                      className={`font-semibold tabular-nums shrink-0 ${
                        positive ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPct(item.avgReturnPct, 1)} avg
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        item.winRatePct >= 50 ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                      style={{ width: `${Math.max(6, item.winRatePct)}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-[#64748B] tabular-nums">
                    {item.wins} of {item.total} ended green ({item.winRatePct}% win rate)
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Closed Trades History */}
      {wallet.closedTrades.length > 0 && (
        <div className="pt-3 border-t border-white/[0.07] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#94A3B8]" strokeWidth={1.75} />
              <p className="text-xs font-semibold text-white">
                Trade History ({wallet.closedTrades.length})
              </p>
            </div>
            {liveStats.timeMachineClosedCount > 0 && (
              <span className="text-[10px] text-[#64748B] tabular-nums">
                {liveStats.liveClosedCount} Live · {liveStats.timeMachineClosedCount} TM
              </span>
            )}
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {wallet.closedTrades.slice(0, 12).map((tr) => {
              const isWin = tr.profitLoss >= 0
              const isTM = getClosedTradeMode(tr) === 'time-machine'
              return (
                <div
                  key={tr.id}
                  className="rounded-[12px] bg-white/[0.025] border border-white/[0.06] px-3 py-2 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-white truncate">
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
                      className={`font-semibold tabular-nums shrink-0 ${
                        isWin ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatDisplayMoney(tr.profitLoss, tr.currency, {
                        signed: true,
                        kind: 'amount',
                      })}{' '}
                      ({formatPct(tr.returnPct, 1)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#64748B] tabular-nums">
                    <span>
                      {formatPrice(tr.entryPrice, tr.currency)} →{' '}
                      {formatPrice(tr.exitPrice, tr.currency)}
                    </span>
                    <span>{formatShortDate(tr.exitTime, interval)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
