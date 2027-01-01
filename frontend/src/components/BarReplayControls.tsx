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
import { formatPct } from '../api/client'
import { useCurrency } from '../context/CurrencyContext'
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
  const { formatMoney } = useCurrency()
  const defaultAmt = currency === '₹' ? '2000' : '50'
  const [buyAmount, setBuyAmount] = useState<string>(defaultAmt)
  const [logTag, setLogTag] = useState<ReasonTag>('Bought the dip')
  const [logNote, setLogNote] = useState<string>('')
  const [showLogForm, setShowLogForm] = useState<boolean>(false)

  const parsedBuyAmount = Number(buyAmount)
  const canStepBack = currentIndex !== null && currentIndex > 15
  const canStepNext = currentIndex !== null && currentIndex < totalBars - 1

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
    <div className="rounded-[18px] bg-[#0D1322]/90 backdrop-blur-md border border-white/[0.10] p-3.5 space-y-3 shrink-0 shadow-xl">
      {/* Row 1: Playback Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 pr-1">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            Practice Replay
          </span>

          <button
            type="button"
            onClick={onTogglePickCutoff}
            className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium border transition-all ${
              isPickingCutoff
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : 'bg-white/[0.04] border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{isPickingCutoff ? 'Click a candle…' : 'Pick Start'}</span>
          </button>

          <button
            type="button"
            onClick={onRandomBlindDate}
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium bg-white/[0.04] border border-white/[0.08] text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white transition-all"
          >
            <Shuffle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Random Date</span>
          </button>
        </div>

        {currentIndex !== null ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={onStepBack}
              disabled={!canStepBack}
              title="Step back 1 bar"
              className="px-2.5 h-8 rounded-full bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.09] text-xs text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 disabled:opacity-35 transition-colors"
            >
              <SkipBack className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Back</span>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!canStepNext && !isPlaying}
              className="px-4 h-8 rounded-full bg-white text-[#070B14] hover:bg-slate-100 font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-35 transition-colors"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" strokeWidth={1.75} />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.75} />
                  Play
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onStepNext}
              disabled={!canStepNext}
              title="Reveal next candle"
              className="px-3 h-8 rounded-full bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.09] text-xs text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 disabled:opacity-35 transition-colors"
            >
              <span>Next</span>
              <SkipForward className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>

            <div className="glass-inset inline-flex items-center p-0.5 rounded-full gap-0.5 ml-1">
              {([1, 2, 4] as ReplaySpeed[]).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onChangeSpeed(spd)}
                  className={`px-2.5 h-7 rounded-full text-[11px] tabular-nums transition-all ${
                    speed === spd
                      ? 'glass-pill-active'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>

            <span className="text-xs text-[#94A3B8] pl-1.5 tabular-nums">
              Bar <strong className="text-white">{currentIndex + 1}</strong> / {totalBars}
            </span>
          </div>
        ) : (
          <span className="text-xs text-[#94A3B8]">
            Click a starting candle or try a Random Date to hide future bars
          </span>
        )}

        <button
          type="button"
          onClick={onExitReplay}
          className="inline-flex items-center gap-1 px-3 h-8 rounded-full bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/25 text-xs font-medium text-rose-300 transition-colors"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
          Exit
        </button>
      </div>

      {/* Row 2: In-Replay Play Money Trade Simulator */}
      {currentIndex !== null && edgeBar && (
        <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          {!openPosition ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs text-[#94A3B8] tabular-nums">
                Current bar price:{' '}
                <strong className="text-white">
                  {formatMoney(edgeBar.close, currency)}
                </strong>
              </span>
              <div className="inline-flex items-center bg-black/35 border border-white/[0.10] focus-within:border-white/[0.25] rounded-full px-3 h-8">
                <span className="text-xs text-[#64748B] mr-1">{currency}</span>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={buyAmount}
                  onChange={(e) => setBuyAmount(e.target.value)}
                  aria-label="Play money buy amount"
                  className="bg-transparent w-20 text-xs text-white tabular-nums focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!Number.isFinite(parsedBuyAmount) || parsedBuyAmount <= 0}
                onClick={() => {
                  onSimulateBuy(parsedBuyAmount)
                  setShowLogForm(false)
                }}
                className="px-4 h-8 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-xs font-semibold text-emerald-200 disabled:opacity-35 transition-colors tabular-nums"
              >
                Buy {currency}
                {Number.isFinite(parsedBuyAmount) && parsedBuyAmount > 0
                  ? parsedBuyAmount.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US')
                  : defaultAmt}{' '}
                Play Money
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                <span className="text-amber-300 font-medium">
                  Bought {formatMoney(openPosition.amount, currency)} at{' '}
                  {formatMoney(openPosition.entryPrice, currency)}
                </span>
                <span>
                  <span className="text-[#64748B] mr-1.5">Now</span>
                  <strong
                    className={
                      unrealizedPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {formatMoney(unrealizedPnL, currency, { signed: true })} (
                    {formatPct(unrealizedPct)})
                  </strong>
                </span>
                <span>
                  <span className="text-[#64748B] mr-1.5">Worst Dip</span>
                  <strong className="text-rose-400">{formatPct(maxDrawdownPct)}</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={onClosePosition}
                className="px-4 h-8 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-xs font-semibold text-rose-200 transition-colors"
              >
                Close Trade
              </button>
            </div>
          )}

          {closedResult && !openPosition && (
            <div className="w-full pt-3 border-t border-white/[0.07] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                  <span className="text-[#94A3B8]">Trade closed:</span>
                  <span
                    className={`font-semibold ${
                      closedResult.profitLoss >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatMoney(closedResult.profitLoss, currency, { signed: true })} (
                    {formatPct(closedResult.returnPct)})
                  </span>
                  <span className="text-[#64748B]">
                    · Biggest dip {formatPct(closedResult.maxDrawdownPct)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {closedResult.loggedToWallet ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      Saved to Journal
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowLogForm((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 h-7 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs font-medium text-emerald-300 transition-colors"
                    >
                      <Wallet className="w-3.5 h-3.5" strokeWidth={1.75} />
                      Save to Journal
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDismissClosedResult}
                    className="text-[#64748B] hover:text-white p-1"
                    title="Dismiss summary"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              {showLogForm && !closedResult.loggedToWallet && (
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <select
                    value={logTag}
                    onChange={(e) => setLogTag(e.target.value as ReasonTag)}
                    aria-label="Why did you take this trade"
                    className="bg-black/40 border border-white/[0.12] focus:border-white/[0.25] rounded-full px-3 h-8 text-xs text-white focus:outline-none"
                  >
                    {REASON_TAGS.map((tag) => (
                      <option key={tag} value={tag} className="bg-[#0D1322]">
                        {tag}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                    placeholder="Optional quick note about what you noticed…"
                    maxLength={120}
                    className="flex-1 min-w-[180px] bg-black/40 border border-white/[0.12] focus:border-white/[0.25] rounded-full px-3.5 h-8 text-xs text-white placeholder:text-[#64748B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onLogClosedToWallet(logTag, logNote)
                      setShowLogForm(false)
                      setLogNote('')
                    }}
                    className="px-4 h-8 rounded-full bg-white text-[#070B14] text-xs font-semibold hover:bg-slate-100 transition-colors"
                  >
                    Save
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
