import { useState } from 'react'
import {
  CheckCircle2,
  Crosshair,
  Pause,
  Play,
  Shuffle,
  SkipBack,
  SkipForward,
  Wallet,
  X,
} from 'lucide-react'
import { formatMoney, formatPct, formatPrice } from '../api/client'
import {
  REASON_TAGS,
  type CandleData,
  type ReasonTag,
  type ReplayClosedResult,
  type ReplayOpenPosition,
} from '../types'

export type ReplaySpeed = 1 | 2 | 4

interface BarReplayControlsProps {
  currency: '$' | '₹'
  currentIndex: number | null
  totalBars: number
  edgeBar: CandleData | null
  isPlaying: boolean
  speed: ReplaySpeed
  isPickingCutoff: boolean
  openPosition: ReplayOpenPosition | null
  closedResult: ReplayClosedResult | null
  onTogglePickCutoff: () => void
  onRandomBlindDate: () => void
  onStepBack: () => void
  onStepNext: () => void
  onTogglePlay: () => void
  onChangeSpeed: (speed: ReplaySpeed) => void
  onExitReplay: () => void
  onSimulateBuy: (amount: number) => void
  onClosePosition: () => void
  onLogClosedToWallet: (reasonTag: ReasonTag, note: string) => void
  onDismissClosedResult: () => void
}

export function BarReplayControls({
  currency,
  currentIndex,
  totalBars,
  edgeBar,
  isPlaying,
  speed,
  isPickingCutoff,
  openPosition,
  closedResult,
  onTogglePickCutoff,
  onRandomBlindDate,
  onStepBack,
  onStepNext,
  onTogglePlay,
  onChangeSpeed,
  onExitReplay,
  onSimulateBuy,
  onClosePosition,
  onLogClosedToWallet,
  onDismissClosedResult,
}: BarReplayControlsProps) {
  const defaultAmt = currency === '₹' ? '2000' : '50'
  const [buyAmount, setBuyAmount] = useState<string>(defaultAmt)
  const [logTag, setLogTag] = useState<ReasonTag>('Bought the dip')
  const [logNote, setLogNote] = useState<string>('')
  const [showLogForm, setShowLogForm] = useState<boolean>(false)

  const parsedBuyAmount = Number(buyAmount)
  const canStepBack = currentIndex !== null && currentIndex > 15
  const canStepNext = currentIndex !== null && currentIndex < totalBars - 1

  // Live unrealized P&L & drawdown while holding in replay
  let unrealizedPnL = 0
  let unrealizedPct = 0
  let maxDrawdownPct = 0
  if (openPosition && edgeBar) {
    const currentValue = openPosition.shares * edgeBar.close
    unrealizedPnL = currentValue - openPosition.amount
    unrealizedPct = (unrealizedPnL / openPosition.amount) * 100
    const worst = Math.min(openPosition.worstPriceSeen, edgeBar.low)
    maxDrawdownPct = ((worst - openPosition.entryPrice) / openPosition.entryPrice) * 100
  }

  return (
    <div className="border-t border-amber-400/30 bg-[#0B1528]/95 backdrop-blur-md px-3.5 py-2.5 space-y-2.5 shrink-0">
      {/* Main Replay Transport Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-num font-bold uppercase tracking-wider text-amber-300">
            Blind Replay
          </span>

          <button
            type="button"
            onClick={onTogglePickCutoff}
            className={`interactive-lift inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium ${
              isPickingCutoff
                ? 'surface-glow-amber text-amber-200'
                : 'surface-inset text-[#E6EEF9] hover:border-amber-400/40'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5 text-amber-400" />
            <span>{isPickingCutoff ? 'Click Any Candle…' : 'Pick Cutoff Candle'}</span>
          </button>

          <button
            type="button"
            onClick={onRandomBlindDate}
            className="surface-inset interactive-lift inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#E6EEF9] hover:border-amber-400/40"
          >
            <Shuffle className="w-3.5 h-3.5 text-amber-400" />
            <span>Random Blind Date</span>
          </button>
        </div>

        {currentIndex !== null ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={onStepBack}
              disabled={!canStepBack}
              title="Step Back 1 bar"
              className="surface-inset interactive-lift px-2 py-1 rounded-lg hover:border-sky-400/35 text-xs text-[#E6EEF9] inline-flex items-center gap-1 disabled:opacity-40"
            >
              <SkipBack className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!canStepNext && !isPlaying}
              className="interactive-lift px-3 py-1 rounded-lg bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-[#070D1A] font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-40 shadow-md"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onStepNext}
              disabled={!canStepNext}
              title="Reveal next candle"
              className="surface-inset interactive-lift px-2.5 py-1 rounded-lg hover:border-emerald-400/40 text-xs text-[#E6EEF9] inline-flex items-center gap-1 disabled:opacity-40"
            >
              <span>Step Next</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <div className="surface-inset inline-flex items-center rounded-lg p-0.5 ml-1">
              {([1, 2, 4] as ReplaySpeed[]).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onChangeSpeed(spd)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-num font-semibold transition-all duration-150 ${
                    speed === spd
                      ? 'surface-pill-active'
                      : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <span className="surface-inset font-num text-[11px] text-[#8DA2C0] px-2 py-0.5 rounded-lg">
              Bar <strong className="text-[#E6EEF9]">{currentIndex + 1}</strong> / {totalBars}
            </span>
          </div>
        ) : (
          <span className="text-xs text-[#8DA2C0]">
            Choose a cutoff candle or click <strong className="text-amber-300">Random Blind Date</strong> to hide future bars.
          </span>
        )}

        <button
          type="button"
          onClick={onExitReplay}
          className="interactive-lift inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/35 text-xs font-medium text-rose-200"
        >
          <X className="w-3.5 h-3.5" />
          Exit Replay
        </button>
      </div>

      {/* Row 2: In-Replay Decision Simulator */}
      {currentIndex !== null && edgeBar && (
        <div className="pt-2 border-t border-blue-400/15 flex flex-wrap items-center justify-between gap-2.5">
          {!openPosition ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#8DA2C0]">
                Practice decision at edge ({formatPrice(edgeBar.close, currency)}):
              </span>
              <div className="surface-inset inline-flex items-center rounded-lg px-2 h-7">
                <span className="font-num text-[11px] text-[#6F86AA] mr-1">{currency}</span>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={buyAmount}
                  onChange={(e) => setBuyAmount(e.target.value)}
                  aria-label="Replay simulated buy amount"
                  className="bg-transparent w-20 text-xs font-num font-semibold text-[#E6EEF9] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!Number.isFinite(parsedBuyAmount) || parsedBuyAmount <= 0}
                onClick={() => {
                  onSimulateBuy(parsedBuyAmount)
                  setShowLogForm(false)
                }}
                className="interactive-lift px-3 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-xs font-semibold text-[#10B981] disabled:opacity-40"
              >
                Simulate Buy {currency}
                {Number.isFinite(parsedBuyAmount) && parsedBuyAmount > 0
                  ? parsedBuyAmount.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US')
                  : defaultAmt}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex flex-wrap items-center gap-3 text-xs font-num">
                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-200 font-semibold">
                  HOLDING {formatMoney(openPosition.amount, currency)} @{' '}
                  {formatPrice(openPosition.entryPrice, currency)}
                </span>
                <span>
                  <span className="text-[#8DA2C0] mr-1">Unrealized:</span>
                  <strong
                    className={unrealizedPnL >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'}
                  >
                    {formatMoney(unrealizedPnL, currency, true)} ({formatPct(unrealizedPct)})
                  </strong>
                </span>
                <span>
                  <span className="text-[#8DA2C0] mr-1">Max Drawdown:</span>
                  <strong className="text-[#F43F5E]">{formatPct(maxDrawdownPct)}</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={onClosePosition}
                className="interactive-lift px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-xs font-semibold text-rose-200"
              >
                Close Simulated Position
              </button>
            </div>
          )}

          {closedResult && !openPosition && (
            <div
              className={`w-full rounded-xl p-2.5 space-y-2 ${
                closedResult.profitLoss >= 0 ? 'surface-glow-bull' : 'surface-glow-bear'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-num">
                  <span className="text-[#8DA2C0]">Closed Replay:</span>
                  <span
                    className={`font-bold ${
                      closedResult.profitLoss >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                    }`}
                  >
                    {formatMoney(closedResult.profitLoss, currency, true)} (
                    {formatPct(closedResult.returnPct)})
                  </span>
                  <span className="text-[#8DA2C0]">
                    · Max DD {formatPct(closedResult.maxDrawdownPct)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {closedResult.loggedToWallet ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#10B981] font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Logged to Practice Journal
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowLogForm((v) => !v)}
                      className="interactive-lift inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[11px] font-semibold text-[#10B981]"
                    >
                      <Wallet className="w-3 h-3" />
                      Log to Practice Wallet &amp; Journal
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDismissClosedResult}
                    className="text-[#8DA2C0] hover:text-[#E6EEF9] p-0.5"
                    title="Dismiss recap"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {showLogForm && !closedResult.loggedToWallet && (
                <div className="pt-2 border-t border-blue-400/15 flex flex-wrap items-center gap-2">
                  <select
                    value={logTag}
                    onChange={(e) => setLogTag(e.target.value as ReasonTag)}
                    aria-label="Select reason tag"
                    className="bg-[#091122] border border-blue-400/25 rounded-lg px-2 py-1 text-xs text-[#E6EEF9] focus:outline-none focus:border-sky-400/60"
                  >
                    {REASON_TAGS.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                    placeholder="Optional 1-line note (what you noticed)…"
                    maxLength={120}
                    className="flex-1 min-w-[180px] bg-[#091122] border border-blue-400/25 rounded-lg px-2.5 py-1 text-xs text-[#E6EEF9] placeholder:text-[#6F86AA] focus:outline-none focus:border-sky-400/60"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onLogClosedToWallet(logTag, logNote)
                      setShowLogForm(false)
                      setLogNote('')
                    }}
                    className="surface-pill-active px-3 py-1 rounded-lg text-xs font-semibold"
                  >
                    Save Trade
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
