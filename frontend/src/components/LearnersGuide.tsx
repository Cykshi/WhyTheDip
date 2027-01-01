import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CandlestickChart,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Table2,
  Target,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react'
import { CaseArena } from './CaseArena'
import { InteractiveCandle3D } from './InteractiveCandle3D'

type LearnTab = 'anatomy' | 'patterns' | 'volume' | 'metrics' | 'drill'

interface LearnersGuideProps {
  onTryLiveChart: (symbol?: string) => void
}

/* ============================================================================
 * SUB-TAB 1 — INTERACTIVE CANDLE LAB (11 Visual Presets + Dynamic Storyteller)
 * ============================================================================ */
interface CandlePreset {
  id: string
  label: string
  subtitle: string
  tone: 'bull' | 'bear' | 'amber'
  o: number
  h: number
  l: number
  c: number
}

const CANDLE_PRESETS: CandlePreset[] = [
  { id: 'strong-green', label: 'Strong Green', subtitle: 'Bullish Marubozu', tone: 'bull', o: 22, h: 84, l: 20, c: 82 },
  { id: 'heavy-red', label: 'Heavy Red', subtitle: 'Bearish Marubozu', tone: 'bear', o: 82, h: 84, l: 20, c: 22 },
  { id: 'hammer', label: 'Hammer', subtitle: 'Dip Bought Back', tone: 'bull', o: 72, h: 82, l: 18, c: 80 },
  { id: 'shooting-star', label: 'Shooting Star', subtitle: 'Rally Rejected', tone: 'bear', o: 28, h: 86, l: 18, c: 20 },
  { id: 'inverted-hammer', label: 'Inverted Hammer', subtitle: 'Buyers Testing Up', tone: 'bull', o: 22, h: 84, l: 18, c: 30 },
  { id: 'hanging-man', label: 'Hanging Man', subtitle: 'Drop Warning', tone: 'bear', o: 80, h: 82, l: 18, c: 72 },
  { id: 'doji-tie', label: 'Doji Tie', subtitle: 'Balanced Pause', tone: 'amber', o: 50, h: 66, l: 34, c: 50 },
  { id: 'wild-doji', label: 'Wild Doji', subtitle: 'Long-Legged Battle', tone: 'amber', o: 50, h: 88, l: 12, c: 50 },
  { id: 'dragonfly-doji', label: 'Dragonfly Doji', subtitle: 'T-Shape Bounce', tone: 'bull', o: 80, h: 82, l: 16, c: 80 },
  { id: 'gravestone-doji', label: 'Gravestone Doji', subtitle: 'Failed Spike', tone: 'bear', o: 20, h: 86, l: 18, c: 20 },
  { id: 'spinning-top', label: 'Spinning Top', subtitle: 'Small Hesitation', tone: 'amber', o: 45, h: 74, l: 26, c: 55 },
]

function MiniPresetCandleIcon({ preset }: { preset: CandlePreset }) {
  const yOf = (v: number) => 22 - (v / 100) * 18
  const color =
    preset.tone === 'bull'
      ? '#34D399'
      : preset.tone === 'bear'
        ? '#FB7185'
        : '#FBBF24'
  const yHigh = yOf(preset.h)
  const yLow = yOf(preset.l)
  const yTop = yOf(Math.max(preset.o, preset.c))
  const yBot = yOf(Math.min(preset.o, preset.c))
  const bodyH = Math.max(2, yBot - yTop)

  return (
    <svg
      width="16"
      height="24"
      viewBox="0 0 16 24"
      className="shrink-0"
      aria-hidden="true"
    >
      <line
        x1="8"
        y1={yHigh}
        x2="8"
        y2={yLow}
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <rect
        x="4"
        y={yTop}
        width="8"
        height={bodyH}
        rx={bodyH <= 2.5 ? '0.8' : '1.5'}
        fill={color}
      />
    </svg>
  )
}

function CandlePlayground() {
  const [open, setOpen] = useState(22)
  const [close, setClose] = useState(82)
  const [high, setHigh] = useState(84)
  const [low, setLow] = useState(20)

  const applyPreset = (p: CandlePreset) => {
    setOpen(p.o)
    setHigh(p.h)
    setLow(p.l)
    setClose(p.c)
  }

  const activePresetId = useMemo(() => {
    const match = CANDLE_PRESETS.find(
      (p) => p.o === open && p.h === high && p.l === low && p.c === close,
    )
    return match?.id ?? null
  }, [open, high, low, close])

  const updateOpen = (val: number) => {
    setOpen(val)
    setHigh((h) => Math.max(h, val))
    setLow((l) => Math.min(l, val))
  }

  const updateClose = (val: number) => {
    setClose(val)
    setHigh((h) => Math.max(h, val))
    setLow((l) => Math.min(l, val))
  }

  const updateHigh = (val: number) => {
    setHigh(Math.max(val, open, close))
  }

  const updateLow = (val: number) => {
    setLow(Math.min(val, open, close))
  }

  const stats = useMemo(() => {
    const isBull = close > open
    const isBear = close < open
    const range = Math.max(1, high - low)
    const body = Math.abs(close - open)
    const upper = Math.max(0, high - Math.max(open, close))
    const lower = Math.max(0, Math.min(open, close) - low)
    const bodyPct = Math.round((body / range) * 100)
    const upperPct = Math.round((upper / range) * 100)
    const lowerPct = Math.round((lower / range) * 100)

    const isDoji = bodyPct <= 10
    const isDragonfly = isDoji && lowerPct >= 65 && upperPct <= 15
    const isGravestone = isDoji && upperPct >= 65 && lowerPct <= 15
    const isLongLeggedDoji = isDoji && range >= 50 && upperPct >= 30 && lowerPct >= 30
    const isHammer = isBull && lowerPct >= 48 && upperPct <= 22 && bodyPct <= 35
    const isHangingMan = isBear && lowerPct >= 48 && upperPct <= 22 && bodyPct <= 35
    const isInvertedHammer = isBull && upperPct >= 48 && lowerPct <= 22 && bodyPct <= 35
    const isShootingStar = isBear && upperPct >= 48 && lowerPct <= 22 && bodyPct <= 35
    const isSpinningTop = !isDoji && bodyPct <= 32 && upperPct >= 24 && lowerPct >= 24

    // Determine realistic intraday path direction
    const dipFirst =
      isDragonfly || isHammer || isHangingMan
        ? true
        : isGravestone || isShootingStar || isInvertedHammer
          ? false
          : isBull
            ? true
            : lowerPct > upperPct

    let shapeName = isBull ? 'Standard Green Bar' : isBear ? 'Standard Red Bar' : 'Flat Bar'
    let whatText = dipFirst
      ? `Opened at $${open}, dipped down to $${low}, climbed to $${high}, and finished at $${close}.`
      : `Opened at $${open}, pushed up to $${high}, slid down to $${low}, and finished at $${close}.`
    let howText = `Body takes up ${bodyPct}% of the bar with ${upperPct}% top wick and ${lowerPct}% bottom wick — a balanced everyday candle.`
    let whyText = 'Buyers and sellers traded back and forth without either side running away.'

    if (isDragonfly) {
      shapeName = 'Dragonfly Doji'
      whatText = `Opened near the top at $${open}, plunged all the way down to $${low}, then bounced straight back to close right at $${close}.`
      howText = `Paper-thin ${bodyPct}% body at the very top with a huge ${lowerPct}% lower tail — a classic "T-shape" Dragonfly Doji.`
      whyText = 'Sellers tried to crash price, got completely absorbed, and buyers erased 100% of the drop before the bell.'
    } else if (isGravestone) {
      shapeName = 'Gravestone Doji'
      whatText = `Opened near the floor at $${open}, spiked sharply up to $${high}, then fell all the way back to close at $${close}.`
      howText = `Paper-thin ${bodyPct}% body sitting at the bottom with a tall ${upperPct}% upper tail — an upside-down "T" Gravestone Doji.`
      whyText = 'Buyers tried to spark a rally, hit a brick wall of sellers, and gave back every single cent of the move.'
    } else if (isLongLeggedDoji) {
      shapeName = 'Long-Legged Doji (Wild Doji)'
      whatText = `Opened at $${open}, swung wildly up to $${high} and down to $${low}, yet ended right back where it started at $${close}.`
      howText = `Tiny ${bodyPct}% body centered between two giant tails (${upperPct}% top, ${lowerPct}% bottom) — extreme two-way battle.`
      whyText = 'Huge emotion on both sides with zero winner — often shows up right before a sharp trend shift or breakout.'
    } else if (isDoji) {
      shapeName = 'Doji Tie'
      whatText = `Opened at $${open}, drifted gently between $${low} and $${high}, and closed right back at $${close}.`
      howText = `Body is only ${bodyPct}% of the bar — a balanced Doji pause where buyers and sellers tied.`
      whyText = 'The market caught its breath with neither side in control — wait for the next bar to reveal direction.'
    } else if (isHammer) {
      shapeName = 'Hammer'
      whatText = `Opened at $${open}, sellers slammed it down to $${low}, then buyers stepped in and lifted it to close green at $${close}.`
      howText = `Small green ${bodyPct}% body near the top + long ${lowerPct}% lower wick — classic Hammer dip bounce.`
      whyText = 'Panic selling ran out of steam at the lows as eager buyers defended the floor.'
    } else if (isHangingMan) {
      shapeName = 'Hanging Man'
      whatText = `Opened near the top at $${open}, dropped sharply to $${low}, and bounced partway back — still finishing red at $${close}.`
      howText = `Same long ${lowerPct}% lower wick as a Hammer, but closing red after a rally — a Hanging Man warning.`
      whyText = 'Even though buyers recovered most of the dip, the sudden wave of mid-session selling warns that the uptrend may be tiring.'
    } else if (isInvertedHammer) {
      shapeName = 'Inverted Hammer'
      whatText = `Opened near the bottom at $${open}, buyers tested higher up to $${high}, and even after pulling back it still closed green at $${close}.`
      howText = `Small green ${bodyPct}% body at the bottom + long ${upperPct}% upper wick — Inverted Hammer bounce attempt.`
      whyText = 'After a downtrend, this shows buyers finally waking up and testing higher prices — watch if the next candle confirms green.'
    } else if (isShootingStar) {
      shapeName = 'Shooting Star'
      whatText = `Opened at $${open}, surged excitedly up to $${high}, then sellers slammed it down to close red at $${close}.`
      howText = `Small red ${bodyPct}% body near the bottom + tall ${upperPct}% upper wick — classic Shooting Star rejection.`
      whyText = 'Late buyers chased the spike and got trapped as bigger holders unloaded right into the rally.'
    } else if (isSpinningTop) {
      shapeName = 'Spinning Top'
      whatText = `Opened at $${open}, explored up to $${high} and down to $${low}, and finished with a modest body at $${close}.`
      howText = `Compact ${bodyPct}% body tucked between balanced upper (${upperPct}%) and lower (${lowerPct}%) wicks — a Spinning Top.`
      whyText = 'Shows mild hesitation and back-and-forth energy — momentum is cooling down while traders decide the next move.'
    } else if (isBull && bodyPct >= 70) {
      shapeName = 'Bullish Marubozu'
      howText = `Solid ${bodyPct}% green body with tiny wicks — strong buyer drive from open to close.`
      whyText = 'Buyers dominated from start to finish, leaving sellers almost zero room to fight back.'
    } else if (isBear && bodyPct >= 70) {
      shapeName = 'Bearish Marubozu'
      howText = `Solid ${bodyPct}% red body closing near $${low} — heavy selling pressure all session.`
      whyText = 'Sellers stayed firmly in charge the whole time, trapping anyone trying to catch the dip early.'
    } else if (isBull) {
      whyText = 'Buyers finished ahead after healthy two-way trading during the session.'
    } else if (isBear) {
      whyText = 'Sellers finished ahead even though buyers staged brief bounces along the way.'
    }

    return {
      isBull,
      isBear,
      bodyPct,
      upperPct,
      lowerPct,
      dipFirst,
      shapeName,
      whatText,
      howText,
      whyText,
    }
  }, [open, high, low, close])

  const yOf = (val: number) => 224 - (val / 100) * 202
  const yOpen = yOf(open)
  const yClose = yOf(close)
  const yHigh = yOf(high)
  const yLow = yOf(low)
  const color = stats.isBull ? '#34D399' : stats.isBear ? '#FB7185' : '#FBBF24'

  const p0 = { x: 24, y: yOpen, label: 'Open' }
  const p1 = stats.dipFirst
    ? { x: 86, y: yLow, label: 'Low' }
    : { x: 86, y: yHigh, label: 'High' }
  const p2 = stats.dipFirst
    ? { x: 148, y: yHigh, label: 'High' }
    : { x: 148, y: yLow, label: 'Low' }
  const p3 = { x: 204, y: yClose, label: 'Close' }

  const pathD = `M ${p0.x},${p0.y} C ${p0.x + 28},${p0.y} ${p1.x - 24},${p1.y} ${p1.x},${p1.y} C ${p1.x + 28},${p1.y} ${p2.x - 28},${p2.y} ${p2.x},${p2.y} C ${p2.x + 24},${p2.y} ${p3.x - 22},${p3.y} ${p3.x},${p3.y}`

  return (
    <div className="space-y-4">
      {/* Compact 11-Preset Visual Strip with Inline Mini-Candle SVGs */}
      <div className="glass-card rounded-[20px] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white">
            Try a classic candlestick shape
          </span>
          <span className="text-xs text-sky-300 font-medium">
            Detected: <strong className="text-white">{stats.shapeName}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {CANDLE_PRESETS.map((p) => {
            const active = activePresetId === p.id
            const activeBorder =
              p.tone === 'bull'
                ? 'bg-emerald-500/12 border-emerald-400/45 text-white'
                : p.tone === 'bear'
                  ? 'bg-rose-500/12 border-rose-400/45 text-white'
                  : 'bg-amber-500/12 border-amber-400/45 text-white'

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                title={`${p.label} — ${p.subtitle}`}
                className={`px-2.5 py-2 rounded-[14px] border text-left flex items-center gap-2 transition-all cursor-pointer ${
                  active
                    ? activeBorder
                    : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.07] hover:border-white/[0.16] text-[#CBD5E1] hover:text-white'
                }`}
              >
                <MiniPresetCandleIcon preset={p} />
                <div className="min-w-0">
                  <span className="text-xs font-semibold block truncate leading-tight">
                    {p.label}
                  </span>
                  <span className="text-[10px] text-[#64748B] block truncate leading-tight mt-0.5">
                    {p.subtitle}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Spin-able 3D Candlestick + Synchronized Intraday Path */}
        <div className="glass-card lg:col-span-7 rounded-[22px] p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            <div className="rounded-[18px] bg-black/30 border border-white/[0.07] overflow-hidden flex flex-col justify-between">
              <InteractiveCandle3D open={open} high={high} low={low} close={close} />
            </div>

            <div className="rounded-[18px] bg-black/30 border border-white/[0.07] p-4 flex flex-col items-center justify-between gap-2">
              <div className="w-full flex items-center justify-between text-[11px] font-medium text-[#94A3B8]">
                <span>Price Journey Inside</span>
                <span className="text-[#64748B]">Same scale</span>
              </div>
              <svg
                viewBox="0 0 228 246"
                className="w-full max-w-[228px] h-[228px] overflow-visible"
                aria-label="Simulated price journey matching slider values"
              >
                <line
                  x1="10"
                  y1={yOpen}
                  x2="218"
                  y2={yOpen}
                  stroke="rgba(255, 255, 255, 0.16)"
                  strokeDasharray="3 4"
                />
                <line
                  x1="10"
                  y1={yClose}
                  x2="218"
                  y2={yClose}
                  stroke={color}
                  strokeOpacity="0.4"
                  strokeDasharray="3 4"
                />

                <path
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />

                {[p0, p1, p2, p3].map((pt, idx) => (
                  <g key={pt.label}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4"
                      fill={idx === 3 ? color : idx === 0 ? '#FFFFFF' : '#38BDF8'}
                    />
                    <text
                      x={pt.x}
                      y={pt.y < 38 ? pt.y + 16 : pt.y - 10}
                      textAnchor="middle"
                      fill={idx === 3 ? color : '#E2E8F0'}
                      fontSize="10"
                      fontWeight="600"
                    >
                      {pt.label}
                    </text>
                  </g>
                ))}

                <text x="14" y="240" fill="#64748B" fontSize="9.5">
                  Start
                </text>
                <text x="114" y="240" textAnchor="middle" fill="#64748B" fontSize="9.5">
                  During Session
                </text>
                <text x="214" y="240" textAnchor="end" fill="#64748B" fontSize="9.5">
                  End
                </text>
              </svg>
            </div>
          </div>

          {/* 3 Clean Pill Progress Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.06] px-3.5 py-2.5">
              <span className="text-[11px] text-[#64748B] block">Color</span>
              <span
                className={`text-xs font-semibold block mt-1 ${
                  stats.isBull
                    ? 'text-emerald-400'
                    : stats.isBear
                      ? 'text-rose-400'
                      : 'text-amber-300'
                }`}
              >
                {stats.isBull
                  ? 'Green (Close > Open)'
                  : stats.isBear
                    ? 'Red (Close < Open)'
                    : 'Tie (Close = Open)'}
              </span>
            </div>

            <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.06] px-3.5 py-2.5 space-y-2">
              <div className="flex justify-between text-xs tabular-nums">
                <span className="text-[#94A3B8]">Body Size</span>
                <span className="text-white font-semibold">{stats.bodyPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    stats.isBull ? 'bg-emerald-400' : stats.isBear ? 'bg-rose-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${Math.max(5, stats.bodyPct)}%` }}
                />
              </div>
            </div>

            <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.06] px-3.5 py-2.5 space-y-2">
              <div className="flex justify-between text-xs tabular-nums">
                <span className="text-[#94A3B8]">Wicks</span>
                <span className="text-white font-semibold">
                  {stats.upperPct}% top · {stats.lowerPct}% low
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden flex">
                <div
                  className="bg-sky-400 h-full transition-all duration-200"
                  style={{ width: `${stats.upperPct}%` }}
                />
                <div
                  className="bg-amber-400 h-full transition-all duration-200"
                  style={{ width: `${stats.lowerPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: 4 Modern Interactive OHLC Sliders */}
        <div className="glass-card lg:col-span-5 rounded-[22px] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-white block">
                Sculpt Your Own Candle
              </span>
              <span className="text-[11px] text-[#64748B]">
                Drag any price to see the 3D bar &amp; story react live
              </span>
            </div>
          </div>

          <div className="space-y-3 flex-1 flex flex-col justify-center">
            {[
              {
                label: 'Highest Price',
                value: high,
                min: Math.max(open, close),
                max: 98,
                onChange: updateHigh,
                accent: 'accent-sky-400',
              },
              {
                label: 'Opening Price',
                value: open,
                min: 4,
                max: 96,
                onChange: updateOpen,
                accent: 'accent-slate-300',
              },
              {
                label: 'Closing Price',
                value: close,
                min: 4,
                max: 96,
                onChange: updateClose,
                accent: stats.isBull
                  ? 'accent-emerald-400'
                  : stats.isBear
                    ? 'accent-rose-400'
                    : 'accent-amber-400',
              },
              {
                label: 'Lowest Price',
                value: low,
                min: 2,
                max: Math.min(open, close),
                onChange: updateLow,
                accent: 'accent-sky-400',
              },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-[16px] bg-white/[0.03] border border-white/[0.06] px-4 py-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[#94A3B8] font-medium">{s.label}</span>
                  <span className="text-white font-semibold">${s.value}</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  value={s.value}
                  onChange={(e) => s.onChange(Number(e.target.value))}
                  aria-label={`${s.label} slider`}
                  className={`w-full h-1.5 bg-white/10 rounded-full cursor-pointer ${s.accent}`}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live Dynamic What · How · Why Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card rounded-[20px] p-4 space-y-1.5">
          <span className="text-xs font-semibold text-sky-300 block">What Happened</span>
          <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">{stats.whatText}</p>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1.5">
          <span className="text-xs font-semibold text-emerald-300 block">How to Read It</span>
          <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">{stats.howText}</p>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1.5">
          <span className="text-xs font-semibold text-amber-300 block">Why It Matters</span>
          <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">{stats.whyText}</p>
        </div>
      </div>
    </div>
  )
}

/* ============================================================================
 * SUB-TAB 2 — 12-PATTERN GALLERY WITH FILTER PILLS & DEEP-DIVE MODAL
 * ============================================================================ */
type PatternCategory = 'all' | '1-candle' | '2-candle' | '3-candle'

interface ContextBar {
  o: number
  h: number
  l: number
  c: number
  highlight?: boolean
}

interface PatternBar {
  o: number
  h: number
  l: number
  c: number
  tone?: 'bull' | 'bear' | 'amber'
  tag?: string
}

interface PatternSpec {
  id: string
  category: '1-candle' | '2-candle' | '3-candle'
  name: string
  vibe: string
  tone: 'bull' | 'bear' | 'amber'
  line: string
  bars: PatternBar[]
  refLineY?: number
  refLineLabel?: string
  pathPoints: [number, number][]
  whatSummary: string
  contextBars: ContextBar[]
  contextNote: string
  howWhere: string
  howVolume: string
  howConfirm: string
  whyCrowd: string
  trap: string
}

const PATTERN_SPECS: PatternSpec[] = [
  // ===================== 1-CANDLE (7) =====================
  {
    id: 'bullish-marubozu',
    category: '1-candle',
    name: 'Bullish Marubozu',
    vibe: 'Total Buyer Control',
    tone: 'bull',
    line: 'Full green body with almost no wicks.',
    bars: [{ o: 18, h: 86, l: 16, c: 84, tone: 'bull' }],
    pathPoints: [
      [0, 18],
      [20, 30],
      [45, 50],
      [72, 68],
      [90, 81],
      [100, 84],
    ],
    whatSummary:
      'Opened near the floor and climbed steadily all session with buyers chasing right into the final bell.',
    contextBars: [
      { o: 34, h: 38, l: 28, c: 30 },
      { o: 30, h: 35, l: 26, c: 33 },
      { o: 33, h: 74, l: 32, c: 72, highlight: true },
      { o: 72, h: 82, l: 66, c: 78 },
      { o: 78, h: 90, l: 74, c: 87 },
    ],
    contextNote: 'Breaking cleanly out of a tight sideways base.',
    howWhere: 'At a fresh breakout or right off a strong floor.',
    howVolume: 'Most reliable when trading volume is 1.8× higher than normal.',
    howConfirm: 'Next bar holds the upper half of the green body.',
    whyCrowd:
      'Aggressive buyers absorbed every sell order at higher prices — big investors often leave this footprint when buying urgently.',
    trap: 'Chasing a giant green bar AFTER a 5-day vertical rally often means buying right as early buyers take profits.',
  },
  {
    id: 'bearish-marubozu',
    category: '1-candle',
    name: 'Bearish Marubozu',
    vibe: 'Total Seller Control',
    tone: 'bear',
    line: 'Full red body closing near the very bottom.',
    bars: [{ o: 84, h: 86, l: 16, c: 18, tone: 'bear' }],
    pathPoints: [
      [0, 84],
      [22, 72],
      [48, 52],
      [74, 32],
      [92, 20],
      [100, 18],
    ],
    whatSummary:
      'Opened near the high and fell relentlessly all session, closing right at its lowest point with zero late bounce.',
    contextBars: [
      { o: 76, h: 84, l: 74, c: 81 },
      { o: 81, h: 86, l: 77, c: 79 },
      { o: 79, h: 80, l: 30, c: 32, highlight: true },
      { o: 32, h: 40, l: 22, c: 25 },
      { o: 25, h: 29, l: 16, c: 19 },
    ],
    contextNote: 'Dropping below a prior floor with heavy downward momentum.',
    howWhere: 'Drop below a floor or right after surprise bad news.',
    howVolume: '2×+ trading activity signals forced selling or big funds exiting.',
    howConfirm: 'Weak bounces fail to recover even half of the red bar.',
    whyCrowd:
      'Sellers sold urgently while buyers stepped aside rather than trying to catch a falling knife.',
    trap: 'Buying blindly mid-drop just because it "looks cheap" — heavy high-volume drops often see more selling first.',
  },
  {
    id: 'hammer',
    category: '1-candle',
    name: 'Hammer',
    vibe: 'Dip Bought Back',
    tone: 'bull',
    line: 'Tiny body on top, long bottom wick rejecting lower prices.',
    bars: [{ o: 72, h: 84, l: 16, c: 80, tone: 'bull' }],
    pathPoints: [
      [0, 72],
      [24, 40],
      [46, 16],
      [70, 50],
      [88, 78],
      [100, 80],
    ],
    whatSummary:
      'Sellers slammed price straight down, then buyers flooded in and dragged it all the way back to close near the top.',
    contextBars: [
      { o: 84, h: 86, l: 68, c: 70 },
      { o: 70, h: 73, l: 54, c: 56 },
      { o: 56, h: 58, l: 42, c: 45 },
      { o: 42, h: 48, l: 14, c: 46, highlight: true },
      { o: 47, h: 66, l: 44, c: 63 },
    ],
    contextNote: 'Appearing at the floor after a 3-bar pullback, followed by a green confirmation bar.',
    howWhere: 'Only after a multi-bar drop or near a known price floor.',
    howVolume: 'Stronger signal when volume is at least 1.5× normal.',
    howConfirm: 'Watch if the NEXT candle holds and closes above the Hammer body.',
    whyCrowd:
      'Sellers tried to trigger panic selling, ran out of ammo at the lows, and buyers stepped in to defend the floor.',
    trap: 'A single Hammer on tiny volume during bad earnings news often fails — never treat one candle as a guaranteed reversal.',
  },
  {
    id: 'shooting-star',
    category: '1-candle',
    name: 'Shooting Star',
    vibe: 'Rally Rejected',
    tone: 'bear',
    line: 'Tiny body on bottom, long top wick rejecting higher prices.',
    bars: [{ o: 28, h: 88, l: 18, c: 20, tone: 'bear' }],
    pathPoints: [
      [0, 28],
      [25, 64],
      [48, 88],
      [72, 48],
      [90, 23],
      [100, 20],
    ],
    whatSummary:
      'Buyers pushed price sharply higher mid-session, hit a wall of sellers, and lost the entire gain before close.',
    contextBars: [
      { o: 20, h: 34, l: 18, c: 32 },
      { o: 32, h: 48, l: 30, c: 46 },
      { o: 46, h: 62, l: 44, c: 60 },
      { o: 61, h: 90, l: 54, c: 57, highlight: true },
      { o: 56, h: 59, l: 36, c: 38 },
    ],
    contextNote: 'Appearing after a multi-bar run-up at an overhead ceiling.',
    howWhere: 'After a strong rally or near a previous price ceiling.',
    howVolume: 'High volume confirms big holders sold into the excitement.',
    howConfirm: 'Next candle drops below the Shooting Star low.',
    whyCrowd:
      'FOMO buyers rushed in at the highs, giving larger holders an easy exit and leaving late buyers underwater.',
    trap: 'In a strong uptrend, a Shooting Star without red follow-through often gets erased the very next day.',
  },
  {
    id: 'inverted-hammer',
    category: '1-candle',
    name: 'Inverted Hammer',
    vibe: 'Early Bounce Attempt',
    tone: 'bull',
    line: 'Small green body at the bottom with a tall upward test wick.',
    bars: [{ o: 22, h: 84, l: 18, c: 30, tone: 'bull' }],
    pathPoints: [
      [0, 22],
      [22, 54],
      [46, 84],
      [74, 44],
      [92, 28],
      [100, 30],
    ],
    whatSummary:
      'After falling for days, buyers suddenly stepped in and pushed price way up; even after pulling back, it held above the open.',
    contextBars: [
      { o: 82, h: 84, l: 64, c: 66 },
      { o: 66, h: 68, l: 48, c: 50 },
      { o: 50, h: 52, l: 32, c: 34 },
      { o: 26, h: 62, l: 24, c: 32, highlight: true },
      { o: 34, h: 56, l: 32, c: 54 },
    ],
    contextNote: 'Shows buyers waking up after a multi-day slide — needs a green next bar.',
    howWhere: 'Strictly at the bottom of a downtrend (looks identical to a Shooting Star at tops!).',
    howVolume: 'Rising volume shows fresh buyers testing the waters.',
    howConfirm: 'Essential: wait for the next bar to open/close above the small body.',
    whyCrowd:
      'Even though sellers pushed the first bounce back down, buyers proved they are finally willing to bid aggressively.',
    trap: 'Confusing an Inverted Hammer with a Shooting Star — location is everything. Bottom of a drop = potential bounce; top of a rally = warning.',
  },
  {
    id: 'dragonfly-gravestone-doji',
    category: '1-candle',
    name: 'Dragonfly & Gravestone Doji',
    vibe: 'Extreme Rejection T / Inverted T',
    tone: 'amber',
    line: 'Open and close match at one extreme after a giant tail.',
    bars: [
      { o: 80, h: 82, l: 16, c: 80, tone: 'bull', tag: 'Dragonfly' },
      { o: 20, h: 84, l: 18, c: 20, tone: 'bear', tag: 'Gravestone' },
    ],
    pathPoints: [
      [0, 80],
      [28, 44],
      [50, 16],
      [76, 54],
      [100, 80],
    ],
    whatSummary:
      'Dragonfly ("T") plunges hard and snaps 100% back to the open. Gravestone (inverted "T") spikes high and collapses right back to the floor.',
    contextBars: [
      { o: 80, h: 82, l: 64, c: 66 },
      { o: 66, h: 68, l: 48, c: 50 },
      { o: 48, h: 50, l: 16, c: 48, highlight: true },
      { o: 50, h: 68, l: 48, c: 66 },
      { o: 66, h: 80, l: 64, c: 78 },
    ],
    contextNote: 'A Dragonfly Doji snapping back off a floor often kicks off a rebound.',
    howWhere: 'Dragonfly at the bottom of a drop; Gravestone at the peak of a rally.',
    howVolume: 'High volume turns a rare T-shape into a major rejection signal.',
    howConfirm: 'Wait for the following bar to move in the direction of the snap-back.',
    whyCrowd:
      'One side went all-in during the session and got completely wiped out by opposing orders before the close.',
    trap: 'Spotting these on super-quiet stocks or 1-minute charts where a single stray trade creates fake long tails.',
  },
  {
    id: 'spinning-top-doji',
    category: '1-candle',
    name: 'Spinning Top & Doji',
    vibe: 'Market Pause / Indecision',
    tone: 'amber',
    line: 'Tiny body between two wicks — neither side won the day.',
    bars: [
      { o: 50, h: 84, l: 16, c: 50, tone: 'amber', tag: 'Doji' },
      { o: 44, h: 78, l: 22, c: 56, tone: 'bull', tag: 'Spinning Top' },
    ],
    pathPoints: [
      [0, 50],
      [25, 84],
      [55, 16],
      [82, 60],
      [100, 50],
    ],
    whatSummary:
      'Price pushed both above and below the open, yet closed near the middle — a clear pause while traders rethink direction.',
    contextBars: [
      { o: 22, h: 36, l: 20, c: 34 },
      { o: 34, h: 52, l: 32, c: 50 },
      { o: 50, h: 68, l: 48, c: 65 },
      { o: 65, h: 86, l: 46, c: 66, highlight: true },
      { o: 64, h: 67, l: 42, c: 45 },
    ],
    contextNote: 'After a steep run, a Doji or Spinning Top warns momentum is cooling.',
    howWhere: 'Meaningful after a stretched rally or drop — mostly noise in sideways chop.',
    howVolume: 'Heavy volume on a Doji signals an intense clash between big camps.',
    howConfirm: 'Watch which edge breaks next: above the High or below the Low.',
    whyCrowd:
      'The side driving the recent trend met an equal wall of opposing orders — conviction temporarily ran out.',
    trap: 'Guessing reversal immediately. A Doji or Spinning Top means "pause and watch," not "automatically flip."',
  },

  // ===================== 2-CANDLE (3) =====================
  {
    id: 'engulfing',
    category: '2-candle',
    name: 'Bullish & Bearish Engulfing',
    vibe: 'Full Momentum Flip',
    tone: 'bull',
    line: 'Second candle body completely swallows the previous bar.',
    bars: [
      { o: 64, h: 72, l: 34, c: 40, tone: 'bear' },
      { o: 22, h: 88, l: 16, c: 84, tone: 'bull' },
    ],
    pathPoints: [
      [0, 64],
      [28, 40],
      [44, 20],
      [68, 56],
      [88, 86],
      [100, 84],
    ],
    whatSummary:
      'After a red bar, the next session opened even lower and then surged straight past the entire previous candle.',
    contextBars: [
      { o: 76, h: 80, l: 62, c: 64 },
      { o: 64, h: 66, l: 48, c: 50 },
      { o: 50, h: 54, l: 34, c: 37, highlight: true },
      { o: 33, h: 74, l: 29, c: 71, highlight: true },
      { o: 71, h: 84, l: 67, c: 82 },
    ],
    contextNote: 'Green bar completely swallows the prior red bar after a pullback.',
    howWhere: 'Bullish Engulfing at the bottom of a drop; Bearish Engulfing at the top of a rally.',
    howVolume: 'Second bar should print noticeably higher volume than bar 1.',
    howConfirm: 'Next candle stays above the halfway mark of the engulfing body.',
    whyCrowd:
      'Sellers looked comfortably in charge on day 1, then buyers flipped the entire board on day 2 — forcing late sellers to cover.',
    trap: 'Tiny engulfing bars inside quiet midday chop mean very little; size and volume expansion give it real teeth.',
  },
  {
    id: 'tweezer',
    category: '2-candle',
    name: 'Tweezer Bottom & Top',
    vibe: 'Double Floor / Double Ceiling',
    tone: 'bull',
    line: 'Two back-to-back bars hit the exact same floor (or ceiling) and bounce.',
    bars: [
      { o: 72, h: 76, l: 22, c: 30, tone: 'bear' },
      { o: 30, h: 74, l: 22, c: 68, tone: 'bull' },
    ],
    refLineY: 22,
    refLineLabel: 'Matching Floor',
    pathPoints: [
      [0, 72],
      [28, 22],
      [48, 34],
      [62, 22],
      [84, 58],
      [100, 68],
    ],
    whatSummary:
      'Sellers drove price down to a floor on bar 1, tried the exact same price again on bar 2, failed twice, and buyers took over.',
    contextBars: [
      { o: 84, h: 86, l: 68, c: 70 },
      { o: 70, h: 72, l: 52, c: 54 },
      { o: 54, h: 56, l: 22, c: 28, highlight: true },
      { o: 28, h: 60, l: 22, c: 56, highlight: true },
      { o: 56, h: 74, l: 52, c: 70 },
    ],
    contextNote: 'Matching lows on bars 3 and 4 mark a solid price floor.',
    howWhere: 'Tweezer Bottom after a slide; Tweezer Top (matching highs) after a rally.',
    howVolume: 'Stronger when the second reversal bar carries rising volume.',
    howConfirm: 'Price breaks above the high of the two-bar pair.',
    whyCrowd:
      'A large buyer (or wall of limit orders) defended the exact same price twice in a row, signaling strong demand.',
    trap: 'Expecting penny-exact perfection — on real charts, matching floors within ~0.2–0.5% still count as a Tweezer.',
  },
  {
    id: 'piercing-dark-cloud',
    category: '2-candle',
    name: 'Piercing Line / Dark Cloud',
    vibe: 'Halfway Comeback',
    tone: 'bull',
    line: 'Second bar gaps past the edge, then fights back past the 50% midpoint.',
    bars: [
      { o: 82, h: 86, l: 26, c: 30, tone: 'bear' },
      { o: 20, h: 70, l: 18, c: 64, tone: 'bull' },
    ],
    refLineY: 56,
    refLineLabel: '50% Midpoint',
    pathPoints: [
      [0, 82],
      [34, 30],
      [50, 20],
      [76, 52],
      [100, 64],
    ],
    whatSummary:
      'After a heavy red day, day 2 opened even lower in panic — then buyers staged a strong comeback and closed more than halfway back up bar 1.',
    contextBars: [
      { o: 88, h: 90, l: 72, c: 74 },
      { o: 74, h: 76, l: 56, c: 58 },
      { o: 58, h: 60, l: 22, c: 26, highlight: true },
      { o: 20, h: 52, l: 18, c: 48, highlight: true },
      { o: 48, h: 68, l: 45, c: 64 },
    ],
    contextNote: 'Bar 4 opens below bar 3 and climbs past its midpoint (Dark Cloud is the mirror at tops).',
    howWhere: 'Piercing Line at the end of a drop; Dark Cloud Cover at the end of an uptrend.',
    howVolume: 'Higher volume on bar 2 proves buyers stepped up aggressively.',
    howConfirm: 'Close MUST finish past the 50% midpoint of bar 1 — weaker bounces do not count.',
    whyCrowd:
      'Overnight panic sellers dumped at the open, only to watch buyers absorb everything and push price right back up.',
    trap: 'Entering if bar 2 only recovers 20–30% of the red bar — that is just a weak dead-cat bounce, not a Piercing Line.',
  },

  // ===================== 3-CANDLE (2) =====================
  {
    id: 'morning-evening-star',
    category: '3-candle',
    name: 'Morning Star & Evening Star',
    vibe: '3-Step Turnaround',
    tone: 'bull',
    line: 'Big drop → tiny pause star → strong green surge back up.',
    bars: [
      { o: 82, h: 86, l: 30, c: 34, tone: 'bear' },
      { o: 24, h: 32, l: 16, c: 26, tone: 'amber' },
      { o: 32, h: 82, l: 30, c: 78, tone: 'bull' },
    ],
    pathPoints: [
      [0, 82],
      [26, 34],
      [50, 22],
      [74, 52],
      [100, 78],
    ],
    whatSummary:
      'Day 1 sellers dominate, Day 2 shrinks to a tiny pause ("the star"), and Day 3 buyers erupt back above Day 1’s midpoint. Evening Star is the upside-down top version.',
    contextBars: [
      { o: 88, h: 90, l: 70, c: 72 },
      { o: 72, h: 74, l: 34, c: 38, highlight: true },
      { o: 28, h: 34, l: 20, c: 30, highlight: true },
      { o: 36, h: 72, l: 34, c: 68, highlight: true },
      { o: 68, h: 84, l: 64, c: 80 },
    ],
    contextNote: 'Three-bar U-turn: sell-off, tiny pause bar at the floor, strong green launch.',
    howWhere: 'Morning Star after a sustained drop; Evening Star after an extended rally.',
    howVolume: 'Classic footprint: heavy sell volume on bar 1, quiet star on bar 2, surging buy volume on bar 3.',
    howConfirm: 'Bar 3 should close well above the halfway point of bar 1.',
    whyCrowd:
      'Shows the full emotional transition from panic (bar 1) → exhaustion (bar 2) → fresh conviction (bar 3).',
    trap: 'Jumping in on bar 2 before bar 3 actually completes — without that strong third bar, the drop often keeps going.',
  },
  {
    id: 'three-soldiers-crows',
    category: '3-candle',
    name: 'Three White Soldiers / Black Crows',
    vibe: 'Relentless 3-Bar Run',
    tone: 'bull',
    line: 'Three strong consecutive bars stepping steadily higher (or lower).',
    bars: [
      { o: 18, h: 42, l: 16, c: 40, tone: 'bull' },
      { o: 36, h: 64, l: 34, c: 62, tone: 'bull' },
      { o: 58, h: 88, l: 56, c: 86, tone: 'bull' },
    ],
    pathPoints: [
      [0, 18],
      [26, 40],
      [54, 62],
      [82, 82],
      [100, 86],
    ],
    whatSummary:
      'Three solid candles in a row, each opening inside the prior body and closing near its own high — steady, persistent institutional buying (Black Crows is 3 red steps down).',
    contextBars: [
      { o: 34, h: 38, l: 22, c: 24 },
      { o: 24, h: 44, l: 22, c: 42, highlight: true },
      { o: 38, h: 64, l: 36, c: 62, highlight: true },
      { o: 58, h: 84, l: 56, c: 82, highlight: true },
      { o: 82, h: 90, l: 76, c: 86 },
    ],
    contextNote: 'Three steady, clean green bars climbing out of a base with tiny wicks.',
    howWhere: 'Emerging from a bottom base (Soldiers) or rolling over from a peak (Crows).',
    howVolume: 'Steady or rising volume across all 3 sessions confirms real accumulation.',
    howConfirm: 'Small wicks on each bar show almost zero hesitation along the way.',
    whyCrowd:
      'Big funds rarely finish buying in a single day — three orderly green bars show multi-day institutional conviction.',
    trap: 'Buying blindly right after 3 giant vertical bars when the asset is already stretched — waiting for a small breather pullback is calmer.',
  },
]

function barToneColor(bar: PatternBar, fallback: 'bull' | 'bear' | 'amber'): string {
  const tone = bar.tone ?? (bar.c > bar.o ? 'bull' : bar.c < bar.o ? 'bear' : fallback)
  if (tone === 'bull') return '#34D399'
  if (tone === 'bear') return '#FB7185'
  return '#FBBF24'
}

function buildSmoothPath(pts: [number, number][], w: number, yOf: (p: number) => number) {
  const coords = pts.map(([xp, pr]) => ({ x: 14 + (xp / 100) * (w - 28), y: yOf(pr) }))
  let d = `M ${coords[0].x},${coords[0].y}`
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1]
    const curr = coords[i]
    const midX = (prev.x + curr.x) / 2
    d += ` C ${midX},${prev.y} ${midX},${curr.y} ${curr.x},${curr.y}`
  }
  return { d, coords }
}

function PatternBarsSvg({
  pattern,
  mode,
}: {
  pattern: PatternSpec
  mode: 'card' | 'modal'
}) {
  const isModal = mode === 'modal'
  const w = isModal ? 210 : 140
  const h = isModal ? 176 : 92
  const yOf = (v: number) =>
    isModal ? 156 - (v / 100) * 134 : 80 - (v / 100) * 68

  const count = pattern.bars.length
  const barWidth = isModal
    ? count === 1
      ? 32
      : count === 2
        ? 26
        : 22
    : count === 1
      ? 24
      : count === 2
        ? 20
        : 16

  const centers =
    count === 1
      ? [w / 2]
      : count === 2
        ? [w * 0.34, w * 0.66]
        : [w * 0.24, w * 0.5, w * 0.76]

  const primary = pattern.bars[pattern.bars.length - 1]
  const primaryColor = barToneColor(primary, pattern.tone)

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={isModal ? 'w-full max-w-[210px] h-[160px]' : 'w-32 h-20'}
    >
      {isModal &&
        [25, 50, 75].map((lvl) => (
          <line
            key={lvl}
            x1="10"
            y1={yOf(lvl)}
            x2={w - 10}
            y2={yOf(lvl)}
            stroke="rgba(255,255,255,0.06)"
            strokeDasharray="3 4"
          />
        ))}

      {pattern.refLineY !== undefined && (
        <g>
          <line
            x1="10"
            y1={yOf(pattern.refLineY)}
            x2={w - 10}
            y2={yOf(pattern.refLineY)}
            stroke="#38BDF8"
            strokeOpacity="0.6"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          {isModal && pattern.refLineLabel && (
            <text
              x={w - 12}
              y={yOf(pattern.refLineY) - 5}
              textAnchor="end"
              fill="#38BDF8"
              fontSize="9"
              fontWeight="600"
            >
              {pattern.refLineLabel}
            </text>
          )}
        </g>
      )}

      {pattern.bars.map((bar, idx) => {
        const cx = centers[idx]
        const col = barToneColor(bar, pattern.tone)
        const yTop = yOf(Math.max(bar.o, bar.c))
        const yBot = yOf(Math.min(bar.o, bar.c))
        const bodyH = Math.max(isModal ? 4 : 3, yBot - yTop)

        return (
          <g key={idx}>
            <line
              x1={cx}
              y1={yOf(bar.h)}
              x2={cx}
              y2={yOf(bar.l)}
              stroke={col}
              strokeWidth={isModal ? 2.4 : 2}
              strokeLinecap="round"
            />
            <rect
              x={cx - barWidth / 2}
              y={yTop}
              width={barWidth}
              height={bodyH}
              rx={bodyH <= 4 ? 1.5 : 4}
              fill={col}
            />
            {isModal && bar.tag && (
              <text
                x={cx}
                y={h - 4}
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="9"
                fontWeight="600"
              >
                {bar.tag}
              </text>
            )}
          </g>
        )
      })}

      {/* Clean O/H/L/C labels on single-bar modal diagrams */}
      {isModal && count === 1 && (
        <>
          <text x={centers[0] + 24} y={yOf(primary.h) + 4} fill="#94A3B8" fontSize="10">
            High
          </text>
          <text x={centers[0] + 24} y={yOf(primary.l) + 4} fill="#94A3B8" fontSize="10">
            Low
          </text>
          <text
            x={centers[0] - 24}
            y={yOf(primary.o) + 4}
            textAnchor="end"
            fill="#E2E8F0"
            fontSize="10"
          >
            Open
          </text>
          <text
            x={centers[0] - 24}
            y={yOf(primary.c) + (Math.abs(primary.o - primary.c) < 8 ? 14 : 4)}
            textAnchor="end"
            fill={primaryColor}
            fontSize="10"
            fontWeight="600"
          >
            Close
          </text>
        </>
      )}
    </svg>
  )
}

function PatternModal({
  patterns,
  index,
  onClose,
  onNavigate,
}: {
  patterns: PatternSpec[]
  index: number
  onClose: () => void
  onNavigate: (nextIdx: number) => void
}) {
  const p = patterns[index]

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') onNavigate((index + 1) % patterns.length)
      if (e.key === 'ArrowLeft')
        onNavigate((index - 1 + patterns.length) % patterns.length)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [index, patterns.length, onClose, onNavigate])

  if (!p) return null

  const yOf = (v: number) => 156 - (v / 100) * 134
  const startPrice = p.pathPoints[0][1]
  const endPrice = p.pathPoints[p.pathPoints.length - 1][1]
  const color = p.tone === 'bull' ? '#34D399' : p.tone === 'bear' ? '#FB7185' : '#FBBF24'

  const path = buildSmoothPath(p.pathPoints, 230, yOf)
  const ctxY = (v: number) => 112 - (v / 100) * 96

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pattern-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-[26px] bg-[#0D1322]/95 backdrop-blur-xl border border-white/[0.12] shadow-2xl divide-y divide-white/[0.07] animate-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="pattern-modal-title"
                className="font-display text-xl font-bold tracking-[-0.02em] text-white"
              >
                {p.name}
              </h2>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                  p.tone === 'bull'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : p.tone === 'bear'
                      ? 'bg-rose-500/15 text-rose-300'
                      : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {p.vibe}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.05] text-[#94A3B8]">
                {p.category === '1-candle'
                  ? '1-Candle'
                  : p.category === '2-candle'
                    ? '2-Candle'
                    : '3-Candle'}
              </span>
              <span className="text-xs text-[#64748B] tabular-nums">
                {index + 1} of {patterns.length}
              </span>
            </div>
            <p className="text-sm text-[#94A3B8]">{p.line}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pattern deep dive"
            className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* BLOCK 1 — WHAT */}
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-sky-300">1. What Happened Inside</span>
            <span className="text-[#64748B]">Same price scale</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-[18px] bg-black/30 border border-white/[0.07] p-3 flex items-center justify-center">
              <PatternBarsSvg pattern={p} mode="modal" />
            </div>

            <div className="rounded-[18px] bg-black/30 border border-white/[0.07] p-3 flex items-center justify-center">
              <svg viewBox="0 0 230 176" className="w-full max-w-[230px] h-[160px]">
                <line
                  x1="10"
                  y1={yOf(startPrice)}
                  x2="220"
                  y2={yOf(startPrice)}
                  stroke="rgba(255,255,255,0.16)"
                  strokeDasharray="3 4"
                />
                <line
                  x1="10"
                  y1={yOf(endPrice)}
                  x2="220"
                  y2={yOf(endPrice)}
                  stroke={color}
                  strokeOpacity="0.4"
                  strokeDasharray="3 4"
                />
                <path
                  d={path.d}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx={path.coords[0].x} cy={path.coords[0].y} r="4" fill="#FFFFFF" />
                <circle
                  cx={path.coords[path.coords.length - 1].x}
                  cy={path.coords[path.coords.length - 1].y}
                  r="4"
                  fill={color}
                />
                <text x="14" y="172" fill="#64748B" fontSize="9.5">
                  Start
                </text>
                <text x="216" y="172" textAnchor="end" fill="#64748B" fontSize="9.5">
                  Finish
                </text>
              </svg>
            </div>
          </div>

          <p className="text-sm text-[#CBD5E1] leading-relaxed">{p.whatSummary}</p>
        </div>

        {/* BLOCK 2 — HOW */}
        <div className="p-6 space-y-4">
          <span className="text-xs font-semibold text-emerald-300 block">
            2. How to Spot It on a Real Chart
          </span>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-5 rounded-[18px] bg-black/30 border border-white/[0.07] p-3.5 space-y-2">
              <svg viewBox="0 0 220 122" className="w-full h-28">
                {p.contextBars.map((b, i) => {
                  const cx = 26 + i * 42
                  const bull = b.c >= b.o
                  const cCol =
                    Math.abs(b.c - b.o) <= 2 ? '#FBBF24' : bull ? '#34D399' : '#FB7185'
                  const bt = ctxY(Math.max(b.o, b.c))
                  const bb = ctxY(Math.min(b.o, b.c))
                  return (
                    <g key={i}>
                      {b.highlight && (
                        <rect
                          x={cx - 16}
                          y={8}
                          width="32"
                          height="106"
                          rx="8"
                          fill="rgba(56, 189, 248, 0.08)"
                          stroke="rgba(56, 189, 248, 0.4)"
                          strokeDasharray="3 3"
                        />
                      )}
                      <line
                        x1={cx}
                        y1={ctxY(b.h)}
                        x2={cx}
                        y2={ctxY(b.l)}
                        stroke={cCol}
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <rect
                        x={cx - 8}
                        y={bt}
                        width="16"
                        height={Math.max(4, bb - bt)}
                        rx="3"
                        fill={cCol}
                        fillOpacity={b.highlight ? 1 : 0.7}
                      />
                    </g>
                  )
                })}
              </svg>
              <p className="text-xs text-[#94A3B8] text-center">{p.contextNote}</p>
            </div>

            <div className="md:col-span-7 space-y-2.5">
              {[
                { label: 'Where to look', text: p.howWhere },
                { label: 'Volume check', text: p.howVolume },
                { label: 'Confirmation', text: p.howConfirm },
              ].map((chk) => (
                <div
                  key={chk.label}
                  className="rounded-[14px] bg-white/[0.03] border border-white/[0.06] px-3.5 py-2.5 flex items-start gap-2.5"
                >
                  <Check
                    className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                    strokeWidth={2}
                  />
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">
                    <strong className="text-white font-semibold mr-1">{chk.label}:</strong>
                    {chk.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* BLOCK 3 — WHY & TRAP */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-4 space-y-1.5">
            <span className="text-xs font-semibold text-white block">
              3. Why It Matters (Crowd Psychology)
            </span>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">{p.whyCrowd}</p>
          </div>

          <div className="rounded-[18px] bg-amber-500/[0.07] border border-amber-400/20 p-4 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Watch Out · #1 Beginner Trap</span>
            </div>
            <p className="text-xs text-amber-100/90 leading-relaxed">{p.trap}</p>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 flex items-center justify-between bg-black/25">
          <button
            type="button"
            onClick={() => onNavigate((index - 1 + patterns.length) % patterns.length)}
            className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.10] text-xs font-medium text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Prev</span>
          </button>

          <span className="text-[11px] text-[#64748B] hidden sm:inline">
            Educational guide only · Not financial advice
          </span>

          <button
            type="button"
            onClick={() => onNavigate((index + 1) % patterns.length)}
            className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-white text-[#070B14] hover:bg-slate-100 text-xs font-semibold transition-colors"
          >
            <span>Next</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </div>
  )
}

function PatternCheatSheet() {
  const [category, setCategory] = useState<PatternCategory>('all')
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)

  const filteredPatterns = useMemo(() => {
    if (category === 'all') return PATTERN_SPECS
    return PATTERN_SPECS.filter((p) => p.category === category)
  }, [category])

  const counts = useMemo(
    () => ({
      all: PATTERN_SPECS.length,
      one: PATTERN_SPECS.filter((p) => p.category === '1-candle').length,
      two: PATTERN_SPECS.filter((p) => p.category === '2-candle').length,
      three: PATTERN_SPECS.filter((p) => p.category === '3-candle').length,
    }),
    [],
  )

  const filterButtons: { key: PatternCategory; label: string }[] = [
    { key: 'all', label: `All (${counts.all})` },
    { key: '1-candle', label: `1-Candle (${counts.one})` },
    { key: '2-candle', label: `2-Candle (${counts.two})` },
    { key: '3-candle', label: `3-Candle (${counts.three})` },
  ]

  return (
    <div className="space-y-5">
      {/* Category Filter Pill Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="glass-inset inline-flex items-center gap-1 p-1 rounded-full"
          role="tablist"
          aria-label="Filter patterns by candle count"
        >
          {filterButtons.map((btn) => {
            const active = category === btn.key
            return (
              <button
                key={btn.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCategory(btn.key)
                  setSelectedIdx(null)
                }}
                className={`h-8 px-3.5 rounded-full text-xs transition-all tabular-nums ${
                  active ? 'glass-pill-active' : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#94A3B8]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            Bullish
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            Bearish
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            Neutral
          </span>
        </div>
      </div>

      {/* 12-Pattern Responsive Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredPatterns.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setSelectedIdx(idx)}
            className="glass-card group rounded-[22px] p-5 flex flex-col items-center text-center gap-3 hover:border-white/[0.18] hover:bg-white/[0.05] hover:-translate-y-0.5 transition-all duration-200 cursor-pointer"
          >
            <div className="relative w-full rounded-[16px] bg-black/30 border border-white/[0.06] py-3.5 flex items-center justify-center">
              <span className="absolute top-2.5 right-2.5 text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/[0.05] text-[#94A3B8]">
                {p.category === '1-candle'
                  ? '1-Bar'
                  : p.category === '2-candle'
                    ? '2-Bar'
                    : '3-Bar'}
              </span>
              <PatternBarsSvg pattern={p} mode="card" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display text-base font-bold text-white">{p.name}</h3>
              <span
                className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  p.tone === 'bull'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : p.tone === 'bear'
                      ? 'bg-rose-500/15 text-rose-300'
                      : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {p.vibe}
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">{p.line}</p>
            <span className="text-xs font-medium text-sky-300/80 group-hover:text-sky-300 pt-0.5 inline-flex items-center gap-1 transition-colors">
              Tap to explore What · How · Why →
            </span>
          </button>
        ))}
      </div>

      <p className="text-center text-xs text-[#64748B]">
        Patterns show past crowd behavior — they never guarantee what happens next.
      </p>

      {selectedIdx !== null && (
        <PatternModal
          patterns={filteredPatterns}
          index={selectedIdx}
          onClose={() => setSelectedIdx(null)}
          onNavigate={setSelectedIdx}
        />
      )}
    </div>
  )
}

/* ============================================================================
 * SUB-TAB 3 — VOLUME & TIME
 * ============================================================================ */
type TfKey = 'micro' | 'swing' | 'daily' | 'macro'

const TF_DETAILS: Record<
  TfKey,
  {
    tf: string
    tag: string
    desc: string
    bar: string
    what: string
    how: string
    why: string
  }
> = {
  micro: {
    tf: '1m – 15m',
    tag: 'Short-Term Noise',
    desc: 'Fast wicks & rapid order flow',
    bar: 'w-1/4 bg-slate-400',
    what: 'Driven by automated bots, quick scalpers, and short-term trades — rarely by real company news.',
    how: 'Check the 1D chart first for the big direction, then zoom into 15m only to inspect details.',
    why: 'Staring only at 1-minute bars makes tiny 0.3% wiggles look scary and leads to hasty trades.',
  },
  swing: {
    tf: '1h – 4h',
    tag: 'Multi-Day Moves',
    desc: 'Breakouts, dips & bounces',
    bar: 'w-2/4 bg-sky-400',
    what: 'Captures multi-day shifts, steady institutional buying, and post-news follow-through.',
    how: 'Use Candles here to spot Hammers or Engulfing bars forming near recent price floors.',
    why: 'Smooths out minute-by-minute noise while still showing turning points early.',
  },
  daily: {
    tf: '1D',
    tag: 'News & Earnings',
    desc: 'Best for reading why stocks moved',
    bar: 'w-3/4 bg-amber-400',
    what: 'Each candle summarizes one full trading day — earnings reports, big news, and major fund flows.',
    how: 'Use 1D with Big Moves markers to match sharp drops directly to real headlines.',
    why: 'Daily closes matter most because major investors make decisions based on daily prices.',
  },
  macro: {
    tf: '1W / ALL',
    tag: 'Big Picture Trend',
    desc: 'Multi-year growth & crashes',
    bar: 'w-full bg-emerald-400',
    what: 'Shows real multi-year business growth, market cycles, and historic 30–60% dips.',
    how: 'Switch to Line Mode (1Y / ALL) and turn on Compare (S&P 500, Nifty 50, or BTC).',
    why: 'Zooming out keeps a normal 8% dip inside a 3-year uptrend from feeling like the end of the world.',
  },
}

function VolumeTimeframesTab() {
  const [volOpen, setVolOpen] = useState<'weak' | 'strong' | null>(null)
  const [selectedTf, setSelectedTf] = useState<TfKey>('daily')
  const [anomalyOpen, setAnomalyOpen] = useState(false)

  const tfInfo = TF_DETAILS[selectedTf]

  return (
    <div className="space-y-5">
      {/* 1. Trading Volume */}
      <div className="glass-card rounded-[22px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-400" strokeWidth={1.75} />
            <h3 className="font-display text-base font-bold text-white">
              Volume: Crowd Conviction
            </h3>
          </div>
          <span className="text-xs text-[#64748B]">Click a card to see why</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setVolOpen(volOpen === 'weak' ? null : 'weak')}
            className={`rounded-[18px] p-4 flex items-center gap-4 text-left border transition-all cursor-pointer ${
              volOpen === 'weak'
                ? 'bg-amber-500/[0.08] border-amber-400/30'
                : 'bg-white/[0.03] hover:bg-white/[0.05] border-white/[0.07]'
            }`}
          >
            <svg viewBox="0 0 110 100" className="w-24 h-24 shrink-0">
              <line x1="55" y1="8" x2="55" y2="54" stroke="#34D399" strokeWidth="2.2" strokeLinecap="round" />
              <rect x="44" y="12" width="22" height="38" rx="4" fill="#34D399" />
              <line x1="12" y1="68" x2="98" y2="68" stroke="rgba(255,255,255,0.12)" />
              {[20, 34, 48, 62, 76].map((x, i) => (
                <rect
                  key={x}
                  x={x}
                  y={i === 2 ? 84 : 76}
                  width="10"
                  height={i === 2 ? 12 : 20}
                  rx="2"
                  fill={i === 2 ? '#FBBF24' : 'rgba(148,163,184,0.28)'}
                />
              ))}
            </svg>
            <div className="space-y-1 flex-1">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
                Weak Move (0.4× volume)
              </span>
              <p className="text-sm text-white font-semibold">+5% Green Bar + Tiny Volume</p>
              <p className="text-xs text-[#94A3B8]">Very few buyers — easy fakeout.</p>
            </div>
            {volOpen === 'weak' ? (
              <ChevronUp className="w-4 h-4 text-amber-300 shrink-0" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" strokeWidth={1.75} />
            )}
          </button>

          <button
            type="button"
            onClick={() => setVolOpen(volOpen === 'strong' ? null : 'strong')}
            className={`rounded-[18px] p-4 flex items-center gap-4 text-left border transition-all cursor-pointer ${
              volOpen === 'strong'
                ? 'bg-emerald-500/[0.08] border-emerald-400/30'
                : 'bg-white/[0.03] hover:bg-white/[0.05] border-white/[0.07]'
            }`}
          >
            <svg viewBox="0 0 110 100" className="w-24 h-24 shrink-0">
              <line x1="55" y1="8" x2="55" y2="54" stroke="#34D399" strokeWidth="2.2" strokeLinecap="round" />
              <rect x="44" y="12" width="22" height="38" rx="4" fill="#34D399" />
              <line x1="12" y1="68" x2="98" y2="68" stroke="rgba(255,255,255,0.12)" />
              {[20, 34, 48, 62, 76].map((x, i) => (
                <rect
                  key={x}
                  x={x}
                  y={i === 2 ? 64 : 80}
                  width="10"
                  height={i === 2 ? 32 : 16}
                  rx="2"
                  fill={i === 2 ? '#34D399' : 'rgba(148,163,184,0.28)'}
                />
              ))}
            </svg>
            <div className="space-y-1 flex-1">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                <Check className="w-3.5 h-3.5" strokeWidth={2} />
                Strong Backing (2.5× volume)
              </span>
              <p className="text-sm text-white font-semibold">+5% Green Bar + 2.5× Volume</p>
              <p className="text-xs text-[#94A3B8]">Real crowd &amp; big-money conviction.</p>
            </div>
            {volOpen === 'strong' ? (
              <ChevronUp className="w-4 h-4 text-emerald-300 shrink-0" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" strokeWidth={1.75} />
            )}
          </button>
        </div>

        {volOpen && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
              <span className="text-xs font-semibold text-sky-300 block">What It Means</span>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                {volOpen === 'weak'
                  ? 'A +5% jump on 0.4× volume means just a few small orders nudged a thin market up — not broad demand.'
                  : 'A +5% jump on 2.5× volume means 2.5 times the usual trading money flowed in during that single bar.'}
              </p>
            </div>
            <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
              <span className="text-xs font-semibold text-emerald-300 block">How to Check</span>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Click any candle and check the <strong>Trading Activity</strong> bar in{' '}
                <strong>Why Moved</strong> (&lt;0.8× quiet · ≥1.5× busy · ≥2.0× very busy).
              </p>
            </div>
            <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
              <span className="text-xs font-semibold text-amber-300 block">Why It Matters</span>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                {volOpen === 'weak'
                  ? 'Low-volume rallies often fade right back down once regular sellers show up.'
                  : 'Big investors leave volume footprints — heavy backing makes support and breakouts much sturdier.'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 2. Timeframe Zoom Ladder */}
      <div className="glass-card rounded-[22px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-400" strokeWidth={1.75} />
            <h3 className="font-display text-base font-bold text-white">
              Picking the Right Timeframe
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <span className="text-emerald-300">Line → Big Trends</span>
            <span>·</span>
            <span className="text-sky-300">Candles → Exact Entries</span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {(['micro', 'swing', 'daily', 'macro'] as TfKey[]).map((key) => {
            const step = TF_DETAILS[key]
            const active = selectedTf === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedTf(key)}
                className={`rounded-[16px] p-4 text-left space-y-2 border transition-all cursor-pointer ${
                  active
                    ? 'bg-white/[0.08] border-white/[0.22]'
                    : 'bg-white/[0.025] hover:bg-white/[0.05] border-white/[0.06]'
                }`}
              >
                <span className="font-display text-base font-bold text-white block">
                  {step.tf}
                </span>
                <span className="text-xs font-medium text-sky-300 block">{step.tag}</span>
                <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                  <div className={`h-full rounded-full ${step.bar}`} />
                </div>
                <p className="text-xs text-[#94A3B8]">{step.desc}</p>
              </button>
            )
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
            <span className="text-xs font-semibold text-sky-300 block">
              What Moves {tfInfo.tf}
            </span>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">{tfInfo.what}</p>
          </div>
          <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
            <span className="text-xs font-semibold text-emerald-300 block">How to Use It</span>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">{tfInfo.how}</p>
          </div>
          <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
            <span className="text-xs font-semibold text-amber-300 block">Why It Matters</span>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">{tfInfo.why}</p>
          </div>
        </div>
      </div>

      {/* 3. What Big Moves Mean */}
      <div className="glass-card rounded-[22px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
            <h3 className="font-display text-base font-bold text-white">
              What &ldquo;Big Move&rdquo; Markers Mean
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setAnomalyOpen((o) => !o)}
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-white transition-colors"
          >
            <span>{anomalyOpen ? 'Hide details' : 'See What · How · Why'}</span>
            {anomalyOpen ? (
              <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
          </button>
        </div>

        <div className="rounded-[18px] bg-black/30 border border-white/[0.06] p-4 flex flex-col items-center gap-2">
          <svg viewBox="0 0 420 120" className="w-full max-w-[520px] h-28 overflow-visible">
            <path d="M 20,100 C 55,98 78,86 98,64 L 98,100 Z" fill="rgba(251, 113, 133, 0.32)" />
            <path d="M 322,64 C 342,86 365,98 400,100 L 322,100 Z" fill="rgba(52, 211, 153, 0.32)" />
            <path
              d="M 98,64 C 135,20 175,14 210,14 C 245,14 285,20 322,64 L 322,100 L 98,100 Z"
              fill="rgba(148, 163, 184, 0.12)"
            />
            <path
              d="M 20,100 C 65,98 85,80 112,50 C 145,18 178,14 210,14 C 242,14 275,18 308,50 C 335,80 355,98 400,100"
              fill="none"
              stroke="#94A3B8"
              strokeWidth="2"
            />
            <line x1="98" y1="22" x2="98" y2="104" stroke="#FB7185" strokeDasharray="3 4" />
            <line x1="322" y1="22" x2="322" y2="104" stroke="#34D399" strokeDasharray="3 4" />

            <text x="58" y="54" textAnchor="middle" fill="#FB7185" fontSize="11" fontWeight="600">
              Big Dip
            </text>
            <text x="210" y="64" textAnchor="middle" fill="#94A3B8" fontSize="11">
              Normal Everyday Noise (~95%)
            </text>
            <text x="362" y="54" textAnchor="middle" fill="#34D399" fontSize="11" fontWeight="600">
              Big Jump
            </text>
          </svg>
          <p className="text-xs text-[#94A3B8] text-center">
            Top ~5% most unusual days — always worth clicking to check if real news drove the move.
          </p>
        </div>

        {anomalyOpen && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
              <span className="text-xs font-semibold text-sky-300 block">What It Measures</span>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Compares a bar&apos;s jump or drop against how much that asset normally moves over
                the past 20 bars.
              </p>
            </div>
            <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
              <span className="text-xs font-semibold text-emerald-300 block">How It Helps</span>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                WhyTheDip automatically tags rare price swings and 2×+ volume bursts on your chart
                so you know which days actually mattered.
              </p>
            </div>
            <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-4 space-y-1">
              <span className="text-xs font-semibold text-amber-300 block">Why Check News First</span>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Ordinary 1% days are mostly random noise. Huge moves usually follow earnings, big
                announcements, or market-wide shocks.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ============================================================================
 * SUB-TAB 4 — NUMBERS & RATIOS
 * ============================================================================ */
interface MetricGauge {
  id: string
  name: string
  meaning: string
  labels: [string, string, string]
  what: string
  example: string
  howRead: string
  whyMoves: string
}

const STOCK_GAUGES: MetricGauge[] = [
  {
    id: 'rev-growth',
    name: 'Sales Growth',
    meaning: 'How fast yearly sales are expanding.',
    labels: ['<0% Shrinking', '0–12% Steady', '12%+ Strong'],
    what: 'Percentage increase in total company sales compared to the same period last year.',
    example: 'Sales grew from $100B → $120B YoY = +20% Sales Growth (Green).',
    howRead: 'Green ≥12% (fast growth) · Amber 0–12% (steady) · Red <0% (shrinking).',
    whyMoves: 'When growth slows from +25% to +8%, investors often re-price the stock sharply lower.',
  },
  {
    id: 'net-margin',
    name: 'Profit Margin',
    meaning: 'Cents of pure profit kept per dollar of sales.',
    labels: ['<0% Losing', '1–12% Thin', '12%+ Healthy'],
    what: 'Net Profit ÷ Total Sales — what remains after paying salaries, taxes, and every expense.',
    example: '$18M profit on $100M sales = 18% Profit Margin (keeps 18¢ per $1).',
    howRead: 'Green ≥12% (strong cushion) · Amber 1–12% (tight) · Red <0% (losing money).',
    whyMoves: 'High-margin companies weather slowdowns easily; thin margins dip hard when costs rise.',
  },
  {
    id: 'debt-equity',
    name: 'Debt Level',
    meaning: 'Borrowed money compared to company net worth.',
    labels: ['>2× Heavy', '1–2× Moderate', '<1× Safe'],
    what: 'Total Debt ÷ Shareholders’ Equity — shows how heavily the company relies on borrowing.',
    example: '$40M debt ÷ $100M equity = 0.4× (Green) vs $280M debt ÷ $100M equity = 2.8× (Red).',
    howRead: 'Green <1.0× (safe balance sheet) · Amber 1.0–2.0× (watch) · Red >2.0× (heavy debt).',
    whyMoves: 'Companies with heavy debt face steep interest bills whenever interest rates rise.',
  },
  {
    id: 'pe-ratio',
    name: 'Price vs Profit (P/E)',
    meaning: 'Years of current profits you are paying for.',
    labels: ['>60× Expensive', '25–50× Growth', '10–25× Fair'],
    what: 'Share Price ÷ Profit per Share — how expensive the stock is relative to what it earns.',
    example: 'Stock at $150 earning $6/share → $150 ÷ $6 = 25× P/E.',
    howRead: 'Green 10–25× (reasonable) · Amber 25–50× (high hopes baked in) · Red >60× (priced for perfection).',
    whyMoves: 'If a 60× P/E stock slows down even slightly, it can drop 15–20% overnight.',
  },
]

const CRYPTO_GAUGES: MetricGauge[] = [
  {
    id: 'vol-24h',
    name: '24h Trading Volume',
    meaning: 'Total dollar value traded in the last 24 hours.',
    labels: ['<$250K Thin', '$250K–$5M Mid', '$5M+ Active'],
    what: 'Total buy + sell activity across exchanges or pools in the last 24 hours.',
    example: '$18M daily volume = lively market vs $12K = quiet pool where one trade moves price.',
    howRead: 'Green $5M+ (very active) · Amber $250K–$5M (mid-cap) · Red <$250K (thin / jumpy).',
    whyMoves: 'Healthy tokens trade actively relative to their size; tiny volume makes exits painful.',
  },
  {
    id: 'pool-liq',
    name: 'Pool Liquidity',
    meaning: 'Locked cash reserves — low liquidity causes wild swings.',
    labels: ['<$50K Risky', '$50K–$500K Mid', '$500K+ Safer'],
    what: 'Value of both tokens locked inside a pool ready to fill swaps.',
    example: 'A $50M token with only $30K in its pool can drop -25% from a single $5K sell.',
    howRead: 'Green $500K+ (absorbs normal trades) · Amber $50K–$500K (caution) · Red <$50K (extreme risk).',
    whyMoves: 'Shallow pools look explosive on the way up and vanish on the way down.',
  },
  {
    id: 'fdv',
    name: 'Total Value (FDV)',
    meaning: 'Value if every locked or future token existed today.',
    labels: ['Huge Unlocks', 'Moderate', 'Mostly Live'],
    what: 'Current Token Price × Maximum Total Supply (including locked insider tokens).',
    example: '1B max supply × $0.50 = $500M FDV, even if only 10% is trading today.',
    howRead: 'Green = most supply live · Amber = steady unlocks · Red = huge locked supply overhang.',
    whyMoves: 'Monthly token unlocks add constant new sellers even when a project looks popular.',
  },
  {
    id: 'vol-30d',
    name: '30-Day Swings',
    meaning: 'How wildly daily prices bounced over the past month.',
    labels: ['>100% Wild', '55–100% Active', '<55% Calmer'],
    what: 'Measures how big the typical ups and downs have been over the past 30 days.',
    example: '120% swing rating means routine ±6% daily moves are completely normal.',
    howRead: 'Green <55% (calmer large-cap) · Amber 55–100% (typical altcoin) · Red >100% (wild swings).',
    whyMoves: 'Knowing normal swing size helps you stay calm instead of panicking on routine dips.',
  },
]

function MetricsCheatTab() {
  const [mode, setMode] = useState<'stocks' | 'crypto'>('stocks')
  const [openOhlcv, setOpenOhlcv] = useState(false)
  const [openDd, setOpenDd] = useState(false)
  const [openMetricId, setOpenMetricId] = useState<string | null>('pe-ratio')

  const gauges = mode === 'stocks' ? STOCK_GAUGES : CRYPTO_GAUGES

  return (
    <div className="space-y-5">
      {/* 1. Open/High/Low/Close + Biggest Dip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-card rounded-[22px] p-5 space-y-4">
          <button
            type="button"
            onClick={() => setOpenOhlcv((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Table2 className="w-4 h-4 text-sky-400" strokeWidth={1.75} />
              <h3 className="font-display text-base font-bold text-white">
                The 5 Numbers on Every Bar
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-300">
              <span>{openOhlcv ? 'Hide' : 'Example'}</span>
              {openOhlcv ? (
                <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
            </span>
          </button>

          <div className="grid grid-cols-5 gap-2">
            {[
              { k: 'O', desc: 'Open', cls: 'text-white' },
              { k: 'H', desc: 'High', cls: 'text-sky-300' },
              { k: 'L', desc: 'Low', cls: 'text-rose-300' },
              { k: 'C', desc: 'Close', cls: 'text-emerald-300' },
              { k: 'V', desc: 'Vol', cls: 'text-amber-300' },
            ].map((b) => (
              <div
                key={b.k}
                className="rounded-[14px] bg-white/[0.03] border border-white/[0.06] py-2.5 text-center"
              >
                <strong className={`font-display block text-base font-bold ${b.cls}`}>{b.k}</strong>
                <span className="text-[11px] text-[#64748B]">{b.desc}</span>
              </div>
            ))}
          </div>

          <p className="text-xs text-[#94A3B8]">
            Every candle packs thousands of trades into those 5 simple numbers.
          </p>

          {openOhlcv && (
            <div className="pt-3 border-t border-white/[0.07] space-y-2 text-xs">
              <p className="rounded-xl bg-black/30 border border-white/[0.07] px-3 py-2 text-sky-300 tabular-nums">
                Open $100 · High $108 · Low $96 · Close $106 · Volume 4.2M (2.1× usual)
              </p>
              <p className="text-[#CBD5E1]">
                <strong className="text-emerald-300 mr-1">How to read it:</strong>
                Finished +6% above open, barely dipped to $96, backed by 2.1× normal crowd activity.
              </p>
              <p className="text-[#94A3B8]">
                <strong className="text-amber-300 mr-1">Why it helps:</strong>
                Comparing Close vs High tells you whether buyers kept control into the end of the day.
              </p>
            </div>
          )}
        </div>

        <div className="glass-card rounded-[22px] p-5 space-y-4">
          <button
            type="button"
            onClick={() => setOpenDd((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <h3 className="font-display text-base font-bold text-white">Biggest Dip (Drawdown)</h3>
              <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 text-xs font-semibold tabular-nums">
                -18%
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-300">
              <span>{openDd ? 'Hide' : 'Example'}</span>
              {openDd ? (
                <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
            </span>
          </button>

          <div className="rounded-[16px] bg-black/30 border border-white/[0.06] p-3">
            <svg viewBox="0 0 280 76" className="w-full h-16 overflow-visible">
              <path
                d="M 10,48 L 70,28 L 155,64 L 268,14"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line x1="70" y1="28" x2="155" y2="28" stroke="#FB7185" strokeDasharray="3 4" />
              <line x1="155" y1="28" x2="155" y2="64" stroke="#FB7185" strokeWidth="2" />
              <circle cx="70" cy="28" r="3.5" fill="#FFFFFF" />
              <circle cx="155" cy="64" r="3.5" fill="#FB7185" />
              <circle cx="268" cy="14" r="3.5" fill="#34D399" />
              <text x="64" y="18" textAnchor="middle" fill="#E2E8F0" fontSize="10">
                $100
              </text>
              <text x="164" y="50" fill="#FB7185" fontSize="10" fontWeight="600">
                $82 (-18%)
              </text>
              <text x="258" y="10" textAnchor="end" fill="#34D399" fontSize="10" fontWeight="600">
                $115 (+15%)
              </text>
            </svg>
          </div>

          <p className="text-xs text-[#94A3B8]">
            The scariest drop from peak to bottom while holding — shows how bumpy the ride got.
          </p>

          {openDd && (
            <div className="pt-3 border-t border-white/[0.07] space-y-1.5 text-xs">
              <p className="text-[#CBD5E1]">
                <strong className="text-sky-300 mr-1">Example:</strong>
                Bought $50 at $100 → dipped to{' '}
                <span className="text-rose-300 font-semibold">$82 (-18% biggest dip)</span> →
                recovered to <span className="text-emerald-300 font-semibold">$115 (+15%)</span>.
              </p>
              <p className="text-[#94A3B8]">
                <strong className="text-amber-300 mr-1">Why it helps:</strong>
                Knowing past dips keeps you from panic-selling at the bottom right before a bounce.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 2. Health Cards Cheat Sheet */}
      <div className="glass-card rounded-[22px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-bold text-white">
            Company &amp; Crypto Health Ratios
          </h3>

          <div className="glass-inset inline-flex items-center p-1 rounded-full">
            <button
              type="button"
              onClick={() => {
                setMode('stocks')
                setOpenMetricId('pe-ratio')
              }}
              className={`h-7 px-3.5 rounded-full text-xs transition-all ${
                mode === 'stocks' ? 'glass-pill-active' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Stocks
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('crypto')
                setOpenMetricId('pool-liq')
              }}
              className={`h-7 px-3.5 rounded-full text-xs transition-all ${
                mode === 'crypto' ? 'glass-pill-active' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Crypto &amp; Trending
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {gauges.map((g) => {
            const expanded = openMetricId === g.id
            return (
              <div
                key={g.id}
                className={`rounded-[18px] p-4 border transition-all space-y-3 ${
                  expanded
                    ? 'bg-white/[0.06] border-white/[0.16]'
                    : 'bg-white/[0.025] hover:bg-white/[0.045] border-white/[0.07]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenMetricId(expanded ? null : g.id)}
                  className="w-full text-left space-y-2.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-base font-bold text-white">{g.name}</p>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-300">
                      <span>{expanded ? 'Hide' : 'Example'}</span>
                      {expanded ? (
                        <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-rose-400 rounded-l-full" />
                    <div className="bg-amber-400" />
                    <div className="bg-emerald-400 rounded-r-full" />
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-[11px]">
                    <span className="text-rose-300">{g.labels[0]}</span>
                    <span className="text-center text-amber-300">{g.labels[1]}</span>
                    <span className="text-right text-emerald-300">{g.labels[2]}</span>
                  </div>
                  <p className="text-xs text-[#94A3B8]">{g.meaning}</p>
                </button>

                {expanded && (
                  <div className="pt-3 border-t border-white/[0.08] space-y-2 text-xs">
                    <p className="rounded-xl bg-black/35 border border-white/[0.07] px-3 py-2 text-sky-300">
                      {g.example}
                    </p>
                    <p className="text-[#CBD5E1] leading-relaxed">
                      <strong className="text-white mr-1">What:</strong>
                      {g.what}
                    </p>
                    <p className="text-[#CBD5E1] leading-relaxed">
                      <strong className="text-emerald-300 mr-1">How:</strong>
                      {g.howRead}
                    </p>
                    <p className="text-[#94A3B8] leading-relaxed">
                      <strong className="text-amber-300 mr-1">Why:</strong>
                      {g.whyMoves}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ============================================================================
 * MAIN LEARNERS GUIDE SHELL
 * ============================================================================ */
export function LearnersGuide({ onTryLiveChart }: LearnersGuideProps) {
  const [tab, setTab] = useState<LearnTab>('anatomy')

  const subTabs: { key: LearnTab; label: string; icon: typeof CandlestickChart }[] = [
    { key: 'anatomy', label: '1. Candle Lab', icon: CandlestickChart },
    { key: 'patterns', label: '2. Patterns', icon: TrendingUp },
    { key: 'volume', label: '3. Volume & Time', icon: BarChart3 },
    { key: 'metrics', label: '4. Numbers & Ratios', icon: Table2 },
    { key: 'drill', label: '5. Case Arena', icon: Target },
  ]

  return (
    <div className="relative flex-1 flex flex-col overflow-x-clip">
      {/* Soft Indigo / Sky Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[880px] h-[380px] rounded-full bg-indigo-500/[0.10] blur-[130px]"
      />

      <div className="relative flex-1 px-4 sm:px-6 py-5">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Expressive Hero Header + Sleek Pill Navigation */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5 text-indigo-300" strokeWidth={1.75} />
              </div>
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-white">
                  Learn How Markets Move
                </h1>
                <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
                  Visual, zero-jargon interactive guides to reading charts with confidence.
                </p>
              </div>
            </div>

            <div
              className="glass-inset inline-flex items-center gap-1 p-1 rounded-full overflow-x-auto no-scrollbar max-w-full"
              role="tablist"
              aria-label="Learn sections"
            >
              {subTabs.map((t) => {
                const Icon = t.icon
                const active = tab === t.key
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.key)}
                    className={`h-8 px-3.5 rounded-full text-xs whitespace-nowrap inline-flex items-center gap-1.5 transition-all ${
                      active
                        ? 'glass-pill-active'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{t.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {tab === 'anatomy' && <CandlePlayground />}
          {tab === 'patterns' && <PatternCheatSheet />}
          {tab === 'volume' && <VolumeTimeframesTab />}
          {tab === 'metrics' && <MetricsCheatTab />}
          {tab === 'drill' && <CaseArena onOpenLiveChart={onTryLiveChart} />}
        </div>
      </div>
    </div>
  )
}
