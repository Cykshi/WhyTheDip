import { useEffect } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import {
  barToneColor,
  buildSmoothPath,
  type PatternSpec,
} from '../data/patterns'

export function PatternBarsSvg({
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

export function PatternModal({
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
