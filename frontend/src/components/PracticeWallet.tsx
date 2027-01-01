import { useMemo, useState } from 'react'
import {
  Award,
  BookOpen,
  Lock,
  RotateCcw,
  Tag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import {
  formatMoney,
  formatPct,
  formatPrice,
  formatShares,
  formatShortDate,
} from '../api/client'
import { computeHabitInsights } from '../storage/practiceWallet'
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
  assetType: AssetType
  currency: '$' | '₹'
  interval: IntervalKey
  executionBar: CandleData
  isReplayActive: boolean
  wallet: PracticeWalletState
  onOpenPosition: (params: {
    amount: number
    reasonTag: ReasonTag
    note: string
  }) => string | null
  onClosePosition: (positionId: string, exitPrice: number, exitTime: number) => void
  onResetWallet: () => void
  onSelectSymbol: (symbol: string) => void
}

export function PracticeWallet({
  symbol,
  displaySymbol,
  currency,
  interval,
  executionBar,
  isReplayActive,
  wallet,
  onOpenPosition,
  onClosePosition,
  onResetWallet,
  onSelectSymbol,
}: PracticeWalletProps) {
  const presets = useMemo(
    () => (currency === '₹' ? [500, 2000, 5000] : [10, 50, 100]),
    [currency],
  )

  const [amountInput, setAmountInput] = useState<string>(
    currency === '₹' ? '2000' : '50',
  )
  const [selectedTag, setSelectedTag] = useState<ReasonTag | null>(null)
  const [note, setNote] = useState<string>('')
  const [ticketError, setTicketError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState<boolean>(false)

  // Keep default amount aligned when switching currency markets
  const [lastCurrency, setLastCurrency] = useState<'$' | '₹'>(currency)
  if (lastCurrency !== currency) {
    setLastCurrency(currency)
    setAmountInput(currency === '₹' ? '2000' : '50')
    setTicketError(null)
  }

  const parsedAmount = Number(amountInput)
  const insights = useMemo(
    () => computeHabitInsights(wallet.closedTrades),
    [wallet.closedTrades],
  )

  const handleSubmit = () => {
    if (!selectedTag) {
      setTicketError('Pick a 1-click Reason Tag before logging this practice position.')
      return
    }
    const err = onOpenPosition({
      amount: parsedAmount,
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

  return (
    <div className="space-y-4">
      {/* Virtual Sandbox Badge */}
      <div className="surface-inset rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] text-[#8DA2C0]">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
          <span>100% Virtual Local Sandbox — Stored in your browser only</span>
        </span>
      </div>

      {/* Dual Virtual Balances + Reset */}
      <div className="surface-inset rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#8DA2C0] font-semibold">
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
            Virtual Balances
          </span>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 text-[10px] text-[#8DA2C0] hover:text-rose-300 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Balance
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onResetWallet()
                  setConfirmReset(false)
                }}
                className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-0.5 rounded bg-[#132340] border border-blue-400/20 text-[10px] text-[#8DA2C0]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div
            className={`rounded-lg px-2.5 py-2 ${
              currency === '$'
                ? 'surface-glow-bull'
                : 'bg-[#0C172B] border border-blue-400/15'
            }`}
          >
            <span className="text-[10px] text-[#8DA2C0] block">USD Sandbox</span>
            <span className="font-num text-sm font-bold text-[#F0F6FF]">
              {formatMoney(wallet.usdBalance, '$')}
            </span>
          </div>
          <div
            className={`rounded-lg px-2.5 py-2 ${
              currency === '₹'
                ? 'bg-sky-500/12 border border-sky-400/35'
                : 'bg-[#0C172B] border border-blue-400/15'
            }`}
          >
            <span className="text-[10px] text-[#8DA2C0] block">INR Sandbox</span>
            <span className="font-num text-sm font-bold text-[#F0F6FF]">
              {formatMoney(wallet.inrBalance, '₹')}
            </span>
          </div>
        </div>
      </div>

      {/* Simulated Position Ticket */}
      <div className="surface-inset rounded-xl p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#6F86AA]">
              Practice Ticket ({isReplayActive ? 'Replay Edge' : 'Latest Bar'})
            </p>
            <p className="font-num text-xs font-semibold text-[#E6EEF9]">
              {displaySymbol} @ {formatPrice(executionBar.close, currency)}
            </p>
          </div>
          {isReplayActive && (
            <span className="text-[10px] font-num px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/35">
              REPLAY
            </span>
          )}
        </div>

        {/* Amount Quick Chips + Input */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmountInput(String(preset))}
                className={`interactive-lift py-1 rounded-lg font-num text-xs font-semibold ${
                  parsedAmount === preset
                    ? 'surface-pill-active'
                    : 'bg-[#0D192F] border border-blue-400/15 text-[#8DA2C0] hover:text-[#E6EEF9] hover:border-sky-400/35'
                }`}
              >
                {currency}
                {preset.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US')}
              </button>
            ))}
          </div>
          <div className="flex items-center bg-[#070E1D] border border-blue-400/20 focus-within:border-sky-400/60 rounded-lg px-2.5 h-8 transition-colors">
            <span className="font-num text-xs text-[#6F86AA] mr-1.5">{currency}</span>
            <input
              type="number"
              min="1"
              step="any"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              aria-label="Practice position amount"
              className="bg-transparent text-xs font-num font-semibold text-[#E6EEF9] focus:outline-none w-full"
            />
          </div>
        </div>

        {/* Required 1-Click Reason Tag */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#8DA2C0] font-semibold">
              <Tag className="w-3 h-3 text-amber-400" />
              Reason Tag (Required)
            </span>
            {!selectedTag && (
              <span className="text-[10px] text-amber-300">Pick 1 to log</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {REASON_TAGS.map((tag) => {
              const active = selectedTag === tag
              const isFomo = tag === 'Just testing / FOMO'
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setSelectedTag(tag)
                    setTicketError(null)
                  }}
                  className={`interactive-lift px-2 py-1 rounded-lg text-[11px] font-medium border ${
                    active
                      ? isFomo
                        ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                        : 'surface-pill-active'
                      : 'bg-[#0D192F] text-[#8DA2C0] border-blue-400/15 hover:text-[#E6EEF9] hover:border-sky-400/35'
                  }`}
                >
                  {tag}
                </button>
              )
            })}
          </div>
        </div>

        {/* Optional 1-line note */}
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={120}
          placeholder="Why I thought this would work... (optional)"
          aria-label="Optional trade rationale note"
          className="w-full bg-[#070E1D] border border-blue-400/20 focus:border-sky-400/60 rounded-lg px-2.5 py-1.5 text-xs text-[#E6EEF9] placeholder:text-[#6F86AA] focus:outline-none"
        />

        {ticketError && (
          <p className="text-[11px] text-rose-300">{ticketError}</p>
        )}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!selectedTag || !Number.isFinite(parsedAmount) || parsedAmount <= 0}
          className="interactive-lift w-full py-2 px-3 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 disabled:from-[#132340] disabled:to-[#132340] disabled:text-[#607699] text-[#05121B] text-xs font-bold shadow-md"
        >
          Open Virtual Position ({currency}
          {Number.isFinite(parsedAmount) && parsedAmount > 0
            ? parsedAmount.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US')
            : '0'}
          )
        </button>
      </div>

      {/* Open Virtual Positions */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[10px] uppercase tracking-wider text-[#6F86AA] font-semibold">
            Open Positions ({wallet.openPositions.length})
          </p>
        </div>

        {wallet.openPositions.length === 0 ? (
          <div className="surface-inset rounded-xl p-3 text-[11px] text-[#6F86AA] text-center">
            No open virtual positions yet. Pick a Reason Tag above to practice an entry.
          </div>
        ) : (
          <div className="space-y-2">
            {wallet.openPositions.map((pos) => {
              const isCurrentSymbol =
                pos.symbol.toLowerCase() === symbol.toLowerCase()
              const markPrice = isCurrentSymbol ? executionBar.close : pos.entryPrice
              const liveValue = pos.shares * markPrice
              const livePnL = liveValue - pos.amount
              const livePct = (livePnL / pos.amount) * 100
              const isUp = livePnL >= 0

              return (
                <div
                  key={pos.id}
                  className={`${
                    isCurrentSymbol
                      ? isUp
                        ? 'surface-glow-bull'
                        : 'surface-glow-bear'
                      : 'surface-inset'
                  } rounded-xl p-3 space-y-2`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectSymbol(pos.symbol)}
                          className="font-num text-xs font-bold text-[#F0F6FF] hover:text-sky-300 transition-colors truncate"
                        >
                          {pos.displaySymbol}
                        </button>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#132340] border border-blue-400/20 text-amber-300 truncate">
                          {pos.reasonTag}
                        </span>
                      </div>
                      <p className="font-num text-[10px] text-[#8DA2C0] mt-0.5">
                        {formatShares(pos.shares)} @{' '}
                        {formatPrice(pos.entryPrice, pos.currency)} (
                        {formatMoney(pos.amount, pos.currency)})
                      </p>
                    </div>

                    {isCurrentSymbol ? (
                      <div className="text-right shrink-0">
                        <p
                          className={`font-num text-xs font-bold inline-flex items-center gap-0.5 ${
                            isUp ? 'text-[#10B981]' : 'text-[#F43F5E]'
                          }`}
                        >
                          {isUp ? (
                            <TrendingUp className="w-3 h-3" />
                          ) : (
                            <TrendingDown className="w-3 h-3" />
                          )}
                          {formatPct(livePct)}
                        </p>
                        <p
                          className={`font-num text-[10px] ${
                            isUp ? 'text-[#10B981]' : 'text-[#F43F5E]'
                          }`}
                        >
                          {formatMoney(livePnL, pos.currency, true)}
                        </p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectSymbol(pos.symbol)}
                        className="text-[10px] font-num px-2 py-0.5 rounded bg-[#132340] border border-sky-400/25 text-sky-300 hover:border-sky-400/50 shrink-0"
                      >
                        View Chart
                      </button>
                    )}
                  </div>

                  {pos.note && (
                    <p className="text-[11px] text-[#8DA2C0] italic">
                      &ldquo;{pos.note}&rdquo;
                    </p>
                  )}

                  {isCurrentSymbol && (
                    <button
                      type="button"
                      onClick={() =>
                        onClosePosition(pos.id, executionBar.close, executionBar.time)
                      }
                      className="interactive-lift w-full py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] font-semibold text-rose-200"
                    >
                      Close Position @ {formatPrice(executionBar.close, pos.currency)}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Habit Insights Card */}
      <div className="surface-inset rounded-xl p-3 space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Award className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-[10px] uppercase tracking-wider text-[#E6EEF9] font-semibold">
            Habit Insights (By Reason Tag)
          </span>
        </div>

        {insights.length === 0 ? (
          <p className="text-[11px] text-[#6F86AA] leading-relaxed">
            Close a virtual position or log a Bar Replay trade to discover which trading
            habits actually produce positive simulated returns for you.
          </p>
        ) : (
          <div className="space-y-2">
            {insights.map((item) => {
              const positive = item.avgReturnPct >= 0
              return (
                <div
                  key={item.tag}
                  className="rounded-lg bg-[#0D192F] border border-blue-400/15 px-2.5 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#E6EEF9] truncate">
                      {item.tag}
                    </p>
                    <p className="font-num text-[10px] text-[#8DA2C0]">
                      {item.wins}/{item.total} positive ({item.winRatePct}% win rate)
                    </p>
                  </div>
                  <span
                    className={`font-num text-xs font-bold shrink-0 px-2 py-0.5 rounded border ${
                      positive
                        ? 'bg-emerald-500/12 text-[#10B981] border-emerald-400/30'
                        : 'bg-rose-500/12 text-[#F43F5E] border-rose-400/30'
                    }`}
                  >
                    {formatPct(item.avgReturnPct, 1)} avg
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Recent Closed Practice Trade Journal */}
      {wallet.closedTrades.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#8DA2C0]" />
            <p className="text-[10px] uppercase tracking-wider text-[#6F86AA] font-semibold">
              Closed Practice Journal ({wallet.closedTrades.length})
            </p>
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
            {wallet.closedTrades.slice(0, 12).map((tr) => {
              const isWin = tr.profitLoss >= 0
              return (
                <div
                  key={tr.id}
                  className="surface-inset rounded-lg px-2.5 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-num text-[11px] font-bold text-[#E6EEF9] truncate">
                        {tr.displaySymbol}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#132340] border border-blue-400/15 text-[#8DA2C0] truncate">
                        {tr.reasonTag}
                      </span>
                      {tr.source === 'replay' && (
                        <span className="text-[9px] font-num px-1 py-0.2 rounded bg-amber-500/15 text-amber-300">
                          REPLAY
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-num text-[11px] font-bold shrink-0 ${
                        isWin ? 'text-[#10B981]' : 'text-[#F43F5E]'
                      }`}
                    >
                      {formatMoney(tr.profitLoss, tr.currency, true)} ({formatPct(tr.returnPct, 1)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-num text-[#6F86AA]">
                    <span>
                      {formatPrice(tr.entryPrice, tr.currency)} →{' '}
                      {formatPrice(tr.exitPrice, tr.currency)}
                    </span>
                    <span>{formatShortDate(tr.exitTime, interval)}</span>
                  </div>
                  {tr.note && (
                    <p className="text-[10px] text-[#8DA2C0] italic truncate">
                      &ldquo;{tr.note}&rdquo;
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
