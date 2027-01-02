import { lazy, Suspense, useEffect, useId, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Infinity as InfinityIcon,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
  XCircle,
} from 'lucide-react'
import { useCurrency } from '../context/CurrencyContext'
import {
  QUIZ_SETS,
  type CaseOption,
  type QuizSet,
  type VitalPill,
} from '../data/caseStudies'
import {
  MCQ_SETS,
  type ChartMcqQuestion,
  type McqSet,
} from '../data/mcqSets'
import {
  clearTestScores,
  loadEndlessStats,
  loadTestScores,
  recordModuleScore,
  type EndlessStats,
  type ModuleScoreRecord,
  type TestScoresMap,
} from '../storage/testScores'
import { ErrorBoundary, LazyPanelSkeleton } from './ErrorBoundary'

const EndlessChallenge = lazy(() =>
  import('./EndlessChallenge').then((m) => ({ default: m.EndlessChallenge })),
)

type ModuleId = QuizSet['id'] | McqSet['id']
type ActiveArenaView = ModuleId | 'endless' | null

const MODULE_ORDER: ModuleId[] = [
  'quiz-1',
  'quiz-2',
  'quiz-3',
  'mcq-1',
  'mcq-2',
  'mcq-3',
]

interface RoundRecord {
  caseNum: number
  title: string
  picked: CaseOption
  best: CaseOption
  startBalUsd: number
  endBalUsd: number
  profitLossUsd: number
}

interface CaseArenaProps {
  onOpenLiveChart: (symbol?: string) => void
}

const STARTING_PORTFOLIO_USD = 1000

function vitalPillClass(tone: VitalPill['tone']): string {
  if (tone === 'good') return 'bg-emerald-500/12 text-emerald-300 border-emerald-400/20'
  if (tone === 'bad') return 'bg-rose-500/12 text-rose-300 border-rose-400/20'
  return 'bg-amber-500/12 text-amber-200 border-amber-400/20'
}

function outcomeTagClass(tag: CaseOption['outcomeTag']): string {
  if (tag === 'Big Winner') return 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
  if (tag === 'Steady Gain') return 'bg-sky-500/15 text-sky-300 border-sky-400/30'
  if (tag === 'Flat') return 'bg-white/[0.08] text-slate-300 border-white/[0.12]'
  return 'bg-rose-500/15 text-rose-300 border-rose-400/30'
}

function formatSignedPct(val: number): string {
  return `${val >= 0 ? '+' : ''}${Math.round(val)}%`
}

function moduleShortLabel(id: ModuleId): string {
  const q = QUIZ_SETS.find((s) => s.id === id)
  if (q) return q.shortTitle
  const m = MCQ_SETS.find((s) => s.id === id)
  return m ? m.shortTitle : id
}

function ScoreStatusChip({
  record,
  showReturn,
}: {
  record?: ModuleScoreRecord
  showReturn?: boolean
}) {
  if (!record) {
    return (
      <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-white/[0.05] text-[#94A3B8] border border-white/[0.08]">
        Not tried
      </span>
    )
  }

  const isPerfect = record.bestScore >= record.total
  return (
    <span
      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 tabular-nums ${
        isPerfect
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
          : 'bg-sky-500/15 text-sky-200 border-sky-400/25'
      }`}
    >
      {isPerfect && <Check className="w-3 h-3" strokeWidth={2.5} />}
      <span>
        {isPerfect ? `${record.bestScore}/${record.total}` : `Best: ${record.bestScore}/${record.total}`}
      </span>
      {showReturn && record.bestReturnPct !== undefined && (
        <span
          className={`ml-0.5 ${
            record.bestReturnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
          }`}
        >
          ({formatSignedPct(record.bestReturnPct)})
        </span>
      )}
    </span>
  )
}

/* ============================================================================
 * BLIND CASE ANIMATED BEFORE / AFTER SVG CHART
 * ============================================================================ */
function CaseChartSvg({
  beforeSeries,
  afterSeries,
  returnPct,
  revealed,
}: {
  beforeSeries: number[]
  afterSeries: number[]
  returnPct: number
  revealed: boolean
}) {
  const gradId = useId()
  const isGain = returnPct >= 0
  const futureStroke = isGain ? '#34D399' : '#FB7185'

  const geo = useMemo(() => {
    const w = 320
    const h = 84
    const padX = 6
    const padRight = 10
    const padY = 10
    const splitX = 196

    const visiblePts = revealed ? [...beforeSeries, ...afterSeries] : beforeSeries
    const minV = Math.min(...visiblePts)
    const maxV = Math.max(...visiblePts)
    const span = maxV - minV || Math.max(1, maxV * 0.1)

    const yAt = (v: number) => padY + ((maxV - v) / span) * (h - padY * 2)

    const bCoords = beforeSeries.map((v, i) => ({
      x: padX + (i / Math.max(1, beforeSeries.length - 1)) * (splitX - padX),
      y: yAt(v),
    }))
    const beforePath = bCoords
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')

    const aCoords = afterSeries.map((v, i) => ({
      x: splitX + (i / Math.max(1, afterSeries.length - 1)) * (w - padRight - splitX),
      y: yAt(v),
    }))
    const afterPath = aCoords
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')

    const afterLast = aCoords[aCoords.length - 1]
    const afterArea =
      aCoords.length > 1
        ? `${afterPath} L${afterLast.x.toFixed(1)},${h - 4} L${splitX},${h - 4} Z`
        : ''

    const todayPt = bCoords[bCoords.length - 1]

    return {
      w,
      h,
      splitX,
      beforePath,
      afterPath,
      afterArea,
      todayPt,
      afterLast,
    }
  }, [beforeSeries, afterSeries, revealed])

  return (
    <div className="rounded-[14px] bg-black/35 border border-white/[0.06] px-2.5 py-2 relative overflow-hidden">
      <svg
        viewBox={`0 0 ${geo.w} ${geo.h}`}
        className="w-full h-[80px] overflow-visible block"
        aria-label={
          revealed ? 'Historical price before and after' : 'Historical price before decision'
        }
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={futureStroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={futureStroke} stopOpacity="0" />
          </linearGradient>
        </defs>

        {!revealed && (
          <g>
            <rect
              x={geo.splitX}
              y="2"
              width={geo.w - geo.splitX - 2}
              height={geo.h - 4}
              rx="6"
              fill="rgba(255, 255, 255, 0.025)"
            />
            <text
              x={geo.splitX + (geo.w - geo.splitX) / 2}
              y={geo.h / 2 + 5}
              textAnchor="middle"
              fill="rgba(148, 163, 184, 0.35)"
              fontSize="20"
              fontWeight="700"
            >
              ?
            </text>
          </g>
        )}

        <line
          x1={geo.splitX}
          y1="4"
          x2={geo.splitX}
          y2={geo.h - 4}
          stroke="rgba(56, 189, 248, 0.45)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <text
          x={geo.splitX - 4}
          y="12"
          textAnchor="end"
          fill="#38BDF8"
          fontSize="8.5"
          fontWeight="600"
        >
          TODAY
        </text>

        <path
          d={geo.beforePath}
          fill="none"
          stroke="#94A3B8"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={geo.todayPt.x} cy={geo.todayPt.y} r="3" fill="#38BDF8" />

        {revealed && (
          <g>
            {geo.afterArea && (
              <path
                d={geo.afterArea}
                fill={`url(#${gradId})`}
                className="animate-fade-soft"
              />
            )}
            <path
              d={geo.afterPath}
              fill="none"
              stroke={futureStroke}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-draw-future"
            />
            <circle
              cx={geo.afterLast.x}
              cy={geo.afterLast.y}
              r="5.5"
              fill={futureStroke}
              fillOpacity="0.25"
              className="animate-fade-soft"
            />
            <circle
              cx={geo.afterLast.x}
              cy={geo.afterLast.y}
              r="3"
              fill={futureStroke}
              className="animate-fade-soft"
            />
          </g>
        )}
      </svg>
    </div>
  )
}

/* ============================================================================
 * VISUAL MCQ CHART / METRIC / DRAWDOWN PANEL
 * ============================================================================ */
function McqVisualPanel({
  q,
  revealed,
}: {
  q: ChartMcqQuestion
  revealed: boolean
}) {
  if (q.visualType === 'metrics' && q.metricCards) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-full">
        {q.metricCards.map((card) => (
          <div
            key={card.title}
            className="rounded-[16px] bg-black/30 border border-white/[0.08] p-4 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-white">{card.title}</span>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${vitalPillClass(card.badgeTone)}`}
              >
                {card.badge}
              </span>
            </div>
            <div className="space-y-2">
              {card.rows.map((r) => (
                <div
                  key={r.k}
                  className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/[0.05] last:border-b-0"
                >
                  <span className="text-[#94A3B8]">{r.k}</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      r.tone === 'good'
                        ? 'text-emerald-300'
                        : r.tone === 'bad'
                          ? 'text-rose-300'
                          : 'text-amber-300'
                    }`}
                  >
                    {r.v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (q.visualType === 'drawdown') {
    return (
      <div className="rounded-[16px] bg-black/30 border border-white/[0.08] p-4 flex flex-col justify-center gap-2">
        <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
          <span>1-Year Play Money Journey</span>
          <span className="text-rose-300 font-semibold">-22% Dip Before +30% Finish</span>
        </div>
        <svg viewBox="0 0 320 124" className="w-full h-36 overflow-visible">
          <line
            x1="12"
            y1="54"
            x2="308"
            y2="54"
            stroke="rgba(255,255,255,0.10)"
            strokeDasharray="3 4"
          />
          <path
            d="M 16,54 L 78,42 L 154,100 L 230,40 L 302,18"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="78" y1="42" x2="154" y2="42" stroke="#FB7185" strokeDasharray="3 3" />
          <line x1="154" y1="42" x2="154" y2="100" stroke="#FB7185" strokeWidth="2" />
          <circle cx="16" cy="54" r="3.5" fill="#FFFFFF" />
          <circle cx="154" cy="100" r="4" fill="#FB7185" />
          <circle cx="302" cy="18" r="4" fill="#34D399" />
          <text x="16" y="42" fill="#E2E8F0" fontSize="10" fontWeight="600">
            Buy $100
          </text>
          <text x="164" y="86" fill="#FB7185" fontSize="10.5" fontWeight="700">
            $78 (-22%)
          </text>
          <text x="298" y="12" textAnchor="end" fill="#34D399" fontSize="10.5" fontWeight="700">
            $130 (+30%)
          </text>
        </svg>
      </div>
    )
  }

  const before = q.beforeBars ?? []
  const reveal = q.revealBars ?? []
  const totalSlots = before.length + reveal.length
  const w = 340
  const priceTop = 10
  const priceH = 98
  const volTop = 118
  const volH = 34

  const yPrice = (v: number) => priceTop + ((100 - v) / 100) * priceH
  const slotW = (w - 28) / Math.max(1, totalSlots)
  const xAt = (idx: number) => 18 + idx * slotW + slotW / 2
  const dividerX = 18 + before.length * slotW

  return (
    <div className="rounded-[16px] bg-black/30 border border-white/[0.08] p-3.5 flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
        <span>Price &amp; Volume Snapshot</span>
        <span className={revealed ? 'text-sky-300 font-semibold' : 'text-[#64748B]'}>
          {revealed ? 'Next candles revealed' : 'Pick an answer to reveal next bars'}
        </span>
      </div>

      <svg viewBox={`0 0 ${w} 158`} className="w-full h-40 overflow-visible">
        {[25, 50, 75].map((lvl) => (
          <line
            key={lvl}
            x1="10"
            y1={yPrice(lvl)}
            x2={w - 10}
            y2={yPrice(lvl)}
            stroke="rgba(255,255,255,0.05)"
            strokeDasharray="3 4"
          />
        ))}

        {q.refLineY !== undefined && (
          <g>
            <line
              x1="10"
              y1={yPrice(q.refLineY)}
              x2={w - 10}
              y2={yPrice(q.refLineY)}
              stroke="#38BDF8"
              strokeOpacity="0.6"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
            {q.refLineLabel && (
              <text
                x="14"
                y={yPrice(q.refLineY) - 4}
                fill="#38BDF8"
                fontSize="9"
                fontWeight="600"
              >
                {q.refLineLabel}
              </text>
            )}
          </g>
        )}

        <line
          x1="10"
          y1={volTop - 4}
          x2={w - 10}
          y2={volTop - 4}
          stroke="rgba(255,255,255,0.08)"
        />

        {!revealed && reveal.length > 0 && (
          <g>
            <rect
              x={dividerX + 2}
              y={priceTop}
              width={w - dividerX - 12}
              height={priceH + volH + 12}
              rx="10"
              fill="rgba(56, 189, 248, 0.04)"
              stroke="rgba(56, 189, 248, 0.22)"
              strokeDasharray="4 4"
            />
            <text
              x={dividerX + (w - dividerX - 10) / 2}
              y={priceTop + priceH / 2 + 4}
              textAnchor="middle"
              fill="#38BDF8"
              fillOpacity="0.65"
              fontSize="11"
              fontWeight="600"
            >
              NEXT?
            </text>
          </g>
        )}

        {before.map((b, i) => {
          const cx = xAt(i)
          const bull = b.c > b.o
          const tie = Math.abs(b.c - b.o) <= 1.5
          const col = tie ? '#FBBF24' : bull ? '#34D399' : '#FB7185'
          const top = yPrice(Math.max(b.o, b.c))
          const bot = yPrice(Math.min(b.o, b.c))
          const vHeight = Math.max(4, (b.vol / 100) * volH)

          return (
            <g key={`b-${i}`}>
              {b.highlight && (
                <rect
                  x={cx - 14}
                  y={priceTop}
                  width="28"
                  height={priceH}
                  rx="7"
                  fill="rgba(56, 189, 248, 0.08)"
                  stroke="rgba(56, 189, 248, 0.35)"
                  strokeDasharray="2 3"
                />
              )}
              <line
                x1={cx}
                y1={yPrice(b.h)}
                x2={cx}
                y2={yPrice(b.l)}
                stroke={col}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <rect
                x={cx - 8}
                y={top}
                width="16"
                height={Math.max(3, bot - top)}
                rx="3"
                fill={col}
              />
              <rect
                x={cx - 6}
                y={volTop + volH - vHeight}
                width="12"
                height={vHeight}
                rx="2"
                fill={b.highlight ? col : 'rgba(148, 163, 184, 0.32)'}
                fillOpacity={b.highlight ? 0.85 : 0.65}
              />
            </g>
          )
        })}

        {revealed &&
          reveal.map((b, i) => {
            const cx = xAt(before.length + i)
            const bull = b.c >= b.o
            const col = bull ? '#34D399' : '#FB7185'
            const top = yPrice(Math.max(b.o, b.c))
            const bot = yPrice(Math.min(b.o, b.c))
            const vHeight = Math.max(4, (b.vol / 100) * volH)

            return (
              <g
                key={`r-${i}`}
                className="animate-candle-pop"
                style={{ animationDelay: `${i * 130}ms` }}
              >
                <line
                  x1={cx}
                  y1={yPrice(b.h)}
                  x2={cx}
                  y2={yPrice(b.l)}
                  stroke={col}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <rect
                  x={cx - 8}
                  y={top}
                  width="16"
                  height={Math.max(3, bot - top)}
                  rx="3"
                  fill={col}
                />
                <rect
                  x={cx - 6}
                  y={volTop + volH - vHeight}
                  width="12"
                  height={vHeight}
                  rx="2"
                  fill={col}
                  fillOpacity="0.55"
                />
              </g>
            )
          })}
      </svg>
    </div>
  )
}

/* ============================================================================
 * MAIN 6-MODULE TEST HUB & RUNNER
 * ============================================================================ */
export function CaseArena({ onOpenLiveChart }: CaseArenaProps) {
  const { formatMoney } = useCurrency()

  const [scores, setScores] = useState<TestScoresMap>(() => loadTestScores())
  const [endlessStats, setEndlessStats] = useState<EndlessStats>(() => loadEndlessStats())
  const [activeModuleId, setActiveModuleId] = useState<ActiveArenaView>(null)

  // Live hydration when a signed-in profile loads saved Test Hub scores & Endless streaks
  useEffect(() => {
    const onHydrated = () => {
      setScores(loadTestScores())
      setEndlessStats(loadEndlessStats())
    }
    window.addEventListener('whythedip:profile-hydrated', onHydrated)
    return () => window.removeEventListener('whythedip:profile-hydrated', onHydrated)
  }, [])

  // Quiz state (for Quiz 1, Quiz 2, Quiz 3)
  const [caseIdx, setCaseIdx] = useState(0)
  const [portfolioUsd, setPortfolioUsd] = useState<number>(STARTING_PORTFOLIO_USD)
  const [pickedLetter, setPickedLetter] = useState<CaseOption['letter'] | null>(null)
  const [roundHistory, setRoundHistory] = useState<RoundRecord[]>([])
  const [quizFinished, setQuizFinished] = useState(false)

  // MCQ state (for MCQ 1, MCQ 2, MCQ 3)
  const [mcqIdx, setMcqIdx] = useState(0)
  const [mcqPicked, setMcqPicked] = useState<number | null>(null)
  const [mcqScore, setMcqScore] = useState(0)
  const [mcqStreak, setMcqStreak] = useState(0)
  const [mcqBestStreak, setMcqBestStreak] = useState(0)
  const [mcqFinished, setMcqFinished] = useState(false)

  const activeQuizSet = useMemo(
    () => QUIZ_SETS.find((s) => s.id === activeModuleId) ?? null,
    [activeModuleId],
  )
  const activeMcqSet = useMemo(
    () => MCQ_SETS.find((s) => s.id === activeModuleId) ?? null,
    [activeModuleId],
  )

  const completedSetsCount = useMemo(
    () => MODULE_ORDER.filter((id) => Boolean(scores[id])).length,
    [scores],
  )

  const startModule = (id: ModuleId) => {
    setActiveModuleId(id)
    // Reset quiz state
    setCaseIdx(0)
    setPortfolioUsd(STARTING_PORTFOLIO_USD)
    setPickedLetter(null)
    setRoundHistory([])
    setQuizFinished(false)
    // Reset mcq state
    setMcqIdx(0)
    setMcqPicked(null)
    setMcqScore(0)
    setMcqStreak(0)
    setMcqBestStreak(0)
    setMcqFinished(false)
  }

  const nextModuleId: ModuleId | null = useMemo(() => {
    if (!activeModuleId || activeModuleId === 'endless') return null
    const idx = MODULE_ORDER.indexOf(activeModuleId)
    if (idx === -1 || idx + 1 >= MODULE_ORDER.length) return null
    return MODULE_ORDER[idx + 1]
  }, [activeModuleId])

  /* ---------------- Quiz Handlers ---------------- */
  const currentCase = activeQuizSet ? activeQuizSet.cases[caseIdx] : null
  const bestOption = useMemo(() => {
    if (!currentCase) return null
    return [...currentCase.options].sort((a, b) => b.returnPct - a.returnPct)[0]
  }, [currentCase])

  const lastRound = roundHistory[roundHistory.length - 1] ?? null
  const isCaseRevealed = pickedLetter !== null

  const handlePickOption = (opt: CaseOption) => {
    if (!currentCase || !bestOption || pickedLetter !== null) return
    const startBalUsd = portfolioUsd
    const rawEnd = startBalUsd * (1 + opt.returnPct / 100)
    const endBalUsd = Math.max(10, Math.round(rawEnd * 100) / 100)
    const profitLossUsd = endBalUsd - startBalUsd

    setPickedLetter(opt.letter)
    setPortfolioUsd(endBalUsd)
    setRoundHistory((prev) => [
      ...prev,
      {
        caseNum: currentCase.caseNum,
        title: currentCase.title,
        picked: opt,
        best: bestOption,
        startBalUsd,
        endBalUsd,
        profitLossUsd,
      },
    ])
  }

  const handleNextCase = () => {
    if (!activeQuizSet) return
    if (caseIdx + 1 >= activeQuizSet.cases.length) {
      const greenPicks = roundHistory.filter((r) => r.picked.returnPct > 0).length
      const totalRetPct =
        ((portfolioUsd - STARTING_PORTFOLIO_USD) / STARTING_PORTFOLIO_USD) * 100
      setScores((prev) =>
        recordModuleScore(
          prev,
          activeQuizSet.id,
          greenPicks,
          activeQuizSet.cases.length,
          totalRetPct,
        ),
      )
      setQuizFinished(true)
    } else {
      setCaseIdx((i) => i + 1)
      setPickedLetter(null)
    }
  }

  /* ---------------- MCQ Handlers ---------------- */
  const currentMcq = activeMcqSet ? activeMcqSet.questions[mcqIdx] : null

  const handlePickMcq = (idx: number) => {
    if (!currentMcq || mcqPicked !== null) return
    setMcqPicked(idx)
    if (idx === currentMcq.correctIdx) {
      setMcqScore((s) => s + 1)
      setMcqStreak((st) => {
        const next = st + 1
        setMcqBestStreak((best) => Math.max(best, next))
        return next
      })
    } else {
      setMcqStreak(0)
    }
  }

  const handleNextMcq = () => {
    if (!activeMcqSet) return
    if (mcqIdx + 1 >= activeMcqSet.questions.length) {
      setScores((prev) =>
        recordModuleScore(prev, activeMcqSet.id, mcqScore, activeMcqSet.questions.length),
      )
      setMcqFinished(true)
    } else {
      setMcqIdx((i) => i + 1)
      setMcqPicked(null)
    }
  }

  const totalReturnPct =
    ((portfolioUsd - STARTING_PORTFOLIO_USD) / STARTING_PORTFOLIO_USD) * 100
  const greenPicksCount = roundHistory.filter((r) => r.picked.returnPct > 0).length

  const investorRank = useMemo(() => {
    if (greenPicksCount >= 5 && portfolioUsd >= 4000) {
      return {
        title: 'Sharp Dip Hunter',
        badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
      }
    }
    if (greenPicksCount >= 4 || portfolioUsd >= 2200) {
      return {
        title: 'Steady Compounder',
        badge: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
      }
    }
    if (portfolioUsd >= 1000) {
      return {
        title: 'Balanced Explorer',
        badge: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
      }
    }
    return {
      title: 'Learning the Traps',
      badge: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
    }
  }, [greenPicksCount, portfolioUsd])

  /* ============================================================================
   * VIEW 0 — ENDLESS REAL-CHART CHALLENGE
   * ============================================================================ */
  if (activeModuleId === 'endless') {
    return (
      <ErrorBoundary label="Endless Real-Chart Challenge" minHeightClass="min-h-[420px]">
        <Suspense
          fallback={
            <LazyPanelSkeleton
              label="Loading Endless Real-Chart Challenge…"
              heightClass="min-h-[420px]"
            />
          }
        >
          <EndlessChallenge
            stats={endlessStats}
            onStatsChange={setEndlessStats}
            onBackToHub={() => setActiveModuleId(null)}
            onOpenLiveChart={onOpenLiveChart}
          />
        </Suspense>
      </ErrorBoundary>
    )
  }

  /* ============================================================================
   * VIEW A — 6-MODULE TEST HUB
   * ============================================================================ */
  if (activeModuleId === null) {
    const progressPct = Math.round((completedSetsCount / MODULE_ORDER.length) * 100)
    const endlessAccuracy =
      endlessStats.totalPlayed > 0
        ? Math.round((endlessStats.totalCorrect / endlessStats.totalPlayed) * 100)
        : null

    return (
      <div className="space-y-5">
        {/* FEATURED ENTRY BANNER — Endless Real-Chart Challenge */}
        <div className="glass-card rounded-[22px] p-4 sm:p-5 border border-sky-400/25 bg-gradient-to-r from-sky-500/[0.08] via-indigo-500/[0.05] to-emerald-500/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-400/25 to-emerald-400/20 border border-sky-400/35 flex items-center justify-center shrink-0">
              <InfinityIcon className="w-5 h-5 text-sky-300" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base sm:text-lg font-bold tracking-[-0.02em] text-white">
                  Endless Real-Chart Challenge
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-[10px] font-semibold text-sky-200">
                  <Sparkles className="w-2.5 h-2.5" strokeWidth={2} />
                  Unlimited
                </span>
              </div>
              <p className="text-xs text-[#CBD5E1] mt-0.5">
                Guess Up or Down on real hidden market charts — unlimited rounds
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
            {endlessStats.totalPlayed > 0 && (
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-[11px] font-semibold text-amber-200">
                  <Flame className="w-3 h-3 text-amber-400" strokeWidth={2} />
                  Best Streak: {endlessStats.bestStreak}
                </span>
                {endlessAccuracy !== null && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.10] text-[11px] font-semibold text-white">
                    Accuracy: {endlessAccuracy}%
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveModuleId('endless')}
              className="h-10 px-5 rounded-full bg-white hover:bg-slate-100 text-[#070B14] text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.99] shrink-0"
            >
              <span>Play Endless</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.25} />
            </button>
          </div>
        </div>

        {/* Overall Progress Strip */}
        <div className="glass-card rounded-[20px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-sky-300" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Case &amp; Chart Test Hub
              </h2>
              <p className="text-xs text-[#94A3B8]">
                30 interactive challenges across 6 bite-sized sets — all unlocked, replay anytime.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="space-y-1 min-w-[140px]">
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="text-[#94A3B8]">Completed</span>
                <span className="font-semibold text-white">
                  {completedSetsCount} / {MODULE_ORDER.length} sets
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            </div>

            {completedSetsCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setScores(clearTestScores())
                  setEndlessStats(loadEndlessStats())
                }}
                className="h-8 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-[11px] text-[#94A3B8] hover:text-white inline-flex items-center gap-1 transition-colors"
                title="Clear saved local best scores"
              >
                <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* ROW 1 — 3 Blind Case Quizzes */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-300" strokeWidth={1.75} />
              <h3 className="font-display text-sm sm:text-base font-bold text-white">
                Blind Investment Quizzes
              </h3>
              <span className="text-xs text-[#64748B]">
                · Pick 1 of 4 mystery companies &amp; grow {formatMoney(STARTING_PORTFOLIO_USD, '$')} Play Money
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {QUIZ_SETS.map((qSet) => {
              const rec = scores[qSet.id]
              return (
                <button
                  key={qSet.id}
                  type="button"
                  onClick={() => startModule(qSet.id)}
                  className="glass-card group rounded-[20px] p-4 text-left flex flex-col justify-between gap-3.5 hover:border-white/[0.20] hover:bg-white/[0.05] transition-all cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-400/25">
                        {qSet.shortTitle} · 5 Cases
                      </span>
                      <ScoreStatusChip record={rec} showReturn />
                    </div>

                    <div>
                      <h4 className="font-display text-base font-bold text-white group-hover:text-sky-200 transition-colors">
                        {qSet.title}
                      </h4>
                      <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed line-clamp-2">
                        {qSet.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-xs font-semibold text-white">
                    <span className="text-sky-300 group-hover:text-white transition-colors">
                      {rec ? 'Replay Quiz' : 'Start Quiz'}
                    </span>
                    <ArrowRight
                      className="w-4 h-4 text-[#94A3B8] group-hover:text-white group-hover:translate-x-0.5 transition-all"
                      strokeWidth={1.75}
                    />
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* ROW 2 — 3 Visual Chart & Business MCQ Sets */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-sky-400" strokeWidth={1.75} />
              <h3 className="font-display text-sm sm:text-base font-bold text-white">
                Visual Chart &amp; Metric MCQs
              </h3>
              <span className="text-xs text-[#64748B]">
                · Spot setups &amp; traps with animated next-candle reveals
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {MCQ_SETS.map((mSet) => {
              const rec = scores[mSet.id]
              return (
                <button
                  key={mSet.id}
                  type="button"
                  onClick={() => startModule(mSet.id)}
                  className="glass-card group rounded-[20px] p-4 text-left flex flex-col justify-between gap-3.5 hover:border-white/[0.20] hover:bg-white/[0.05] transition-all cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/25">
                        {mSet.shortTitle} · 5 Questions
                      </span>
                      <ScoreStatusChip record={rec} />
                    </div>

                    <div>
                      <h4 className="font-display text-base font-bold text-white group-hover:text-sky-200 transition-colors">
                        {mSet.title}
                      </h4>
                      <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed line-clamp-2">
                        {mSet.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-xs font-semibold text-white">
                    <span className="text-sky-300 group-hover:text-white transition-colors">
                      {rec ? 'Replay Set' : 'Start Set'}
                    </span>
                    <ArrowRight
                      className="w-4 h-4 text-[#94A3B8] group-hover:text-white group-hover:translate-x-0.5 transition-all"
                      strokeWidth={1.75}
                    />
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <p className="text-center text-[11px] text-[#64748B]">
          Historical cases and simplified visuals are for education only — past market moves never
          guarantee future results.
        </p>
      </div>
    )
  }

  /* ============================================================================
   * VIEW B — ACTIVE QUIZ OR MCQ MODULE RUNNER
   * ============================================================================ */
  return (
    <div className="space-y-4">
      {/* Compact Top Bar: ← All Tests + Quick Module Pill Switcher + Live Telemetry */}
      <div className="glass-card rounded-[20px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={() => setActiveModuleId(null)}
            className="h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>All Tests</span>
          </button>

          <div
            className="glass-inset inline-flex items-center gap-0.5 p-0.5 rounded-full shrink-0"
            role="tablist"
            aria-label="Quick switch test set"
          >
            {MODULE_ORDER.map((id) => {
              const active = id === activeModuleId
              const done = Boolean(scores[id])
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => startModule(id)}
                  className={`h-7 px-2.5 rounded-full text-[11px] whitespace-nowrap inline-flex items-center gap-1 transition-all ${
                    active ? 'glass-pill-active' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <span>{moduleShortLabel(id)}</span>
                  {done && !active && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Live Telemetry Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums shrink-0">
          {activeQuizSet ? (
            <>
              <span className="px-3 h-8 rounded-full bg-white/[0.04] border border-white/[0.08] inline-flex items-center text-[#CBD5E1]">
                {quizFinished ? 'Done 5 / 5' : `Case ${caseIdx + 1} / 5`}
              </span>
              <span
                className={`px-3 h-8 rounded-full border inline-flex items-center gap-1.5 font-semibold ${
                  portfolioUsd >= STARTING_PORTFOLIO_USD
                    ? 'bg-emerald-500/12 border-emerald-400/25 text-emerald-300'
                    : 'bg-rose-500/12 border-rose-400/25 text-rose-300'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{formatMoney(portfolioUsd, '$')}</span>
              </span>
              <button
                type="button"
                onClick={() => startModule(activeQuizSet.id)}
                className="h-8 px-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                <span>Reset</span>
              </button>
            </>
          ) : activeMcqSet ? (
            <>
              <span className="px-3 h-8 rounded-full bg-white/[0.04] border border-white/[0.08] inline-flex items-center text-[#CBD5E1]">
                {mcqFinished ? 'Done 5 / 5' : `Q ${mcqIdx + 1} / 5`}
              </span>
              <span className="px-3 h-8 rounded-full bg-emerald-500/12 border border-emerald-400/25 text-emerald-300 font-semibold inline-flex items-center">
                Score {mcqScore} / 5
              </span>
              {mcqStreak >= 2 && (
                <span className="px-2.5 h-8 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 font-semibold inline-flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {mcqStreak}
                </span>
              )}
              <button
                type="button"
                onClick={() => startModule(activeMcqSet.id)}
                className="h-8 px-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                <span>Reset</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* ====================================================================
       * ACTIVE BLIND CASE QUIZ (Quiz 1, Quiz 2, or Quiz 3)
       * ==================================================================== */}
      {activeQuizSet &&
        (quizFinished ? (
          <div className="glass-card rounded-[22px] p-6 space-y-5 animate-fade-soft">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-400/25">
                    {activeQuizSet.shortTitle} · {activeQuizSet.title}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-0.5 rounded-full border ${investorRank.badge}`}
                  >
                    <Award className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {investorRank.title}
                  </span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-white tabular-nums">
                  {greenPicksCount} / 5 Profitable Picks · {formatMoney(portfolioUsd, '$')}
                </h2>
                <p className="text-sm text-[#94A3B8] tabular-nums">
                  Started with{' '}
                  <strong className="text-white">
                    {formatMoney(STARTING_PORTFOLIO_USD, '$')}
                  </strong>{' '}
                  → Finished at{' '}
                  <strong
                    className={
                      portfolioUsd >= STARTING_PORTFOLIO_USD
                        ? 'text-emerald-300'
                        : 'text-rose-300'
                    }
                  >
                    {formatMoney(portfolioUsd, '$')} ({formatSignedPct(totalReturnPct)})
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => startModule(activeQuizSet.id)}
                  className="h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Retry Quiz</span>
                </button>

                {nextModuleId && (
                  <button
                    type="button"
                    onClick={() => startModule(nextModuleId)}
                    className="h-9 px-4 rounded-full bg-white text-[#070B14] hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>Next Set ({moduleShortLabel(nextModuleId)})</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveModuleId(null)}
                  className="h-9 px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-[#CBD5E1] hover:text-white text-xs font-medium transition-colors"
                >
                  Back to All Tests
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {roundHistory.map((r) => {
                const isGain = r.profitLossUsd >= 0
                const pickedBest = r.picked.letter === r.best.letter
                return (
                  <div
                    key={r.caseNum}
                    className="rounded-[16px] bg-white/[0.03] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#64748B]">
                          Case {r.caseNum}
                        </span>
                        <span className="font-display text-sm font-bold text-white">
                          {r.title}
                        </span>
                        {pickedBest && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                            #1 Pick
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#94A3B8]">
                        You picked{' '}
                        <strong className="text-white">
                          {r.picked.revealedName} ({formatSignedPct(r.picked.returnPct)})
                        </strong>
                        {!pickedBest && (
                          <>
                            {' '}
                            · Top winner was{' '}
                            <span className="text-emerald-300">
                              {r.best.revealedName} ({formatSignedPct(r.best.returnPct)})
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span
                        className={`text-sm font-bold ${
                          isGain ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatMoney(r.endBalUsd, '$')} (
                        {formatMoney(r.profitLossUsd, '$', { signed: true })})
                      </span>
                      {r.best.openSymbol && (
                        <button
                          type="button"
                          onClick={() => onOpenLiveChart(r.best.openSymbol)}
                          className="h-7 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.10] text-[11px] font-medium text-sky-300 inline-flex items-center gap-1 transition-colors"
                        >
                          <span>Chart</span>
                          <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          currentCase &&
          bestOption && (
            <div className="space-y-3.5">
              {/* Case Header */}
              <div className="glass-card rounded-[20px] px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-400/25">
                      {activeQuizSet.shortTitle} · Case {currentCase.caseNum} of 5
                    </span>
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-sky-500/12 text-sky-300 border border-sky-400/20">
                      {currentCase.eraLabel}
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      {currentCase.horizonLabel}
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-white">
                    {currentCase.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#94A3B8]">{currentCase.prompt}</p>
                </div>
              </div>

              {/* Post-Pick Reveal Summary Banner */}
              {isCaseRevealed && lastRound && (
                <div
                  className={`rounded-[20px] p-4 border space-y-2.5 animate-fade-soft ${
                    lastRound.profitLossUsd >= 0
                      ? 'bg-emerald-500/[0.08] border-emerald-400/30'
                      : 'bg-rose-500/[0.08] border-rose-400/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          lastRound.profitLossUsd >= 0
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {lastRound.profitLossUsd >= 0 ? (
                          <TrendingUp className="w-5 h-5" strokeWidth={2} />
                        ) : (
                          <TrendingDown className="w-5 h-5" strokeWidth={2} />
                        )}
                      </div>
                      <div>
                        <p className="font-display text-base font-bold text-white tabular-nums">
                          Your {formatMoney(lastRound.startBalUsd, '$')}{' '}
                          {lastRound.profitLossUsd >= 0 ? 'grew to' : 'dropped to'}{' '}
                          <span
                            className={
                              lastRound.profitLossUsd >= 0
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }
                          >
                            {formatMoney(lastRound.endBalUsd, '$')} (
                            {formatMoney(lastRound.profitLossUsd, '$', { signed: true })})
                          </span>
                        </p>
                        <p className="text-xs text-[#CBD5E1]">
                          You picked <strong>{lastRound.picked.revealedName}</strong> (
                          {formatSignedPct(lastRound.picked.returnPct)}).
                          {lastRound.picked.letter === lastRound.best.letter
                            ? ' You nailed the #1 best choice!'
                            : ` Top winner was ${lastRound.best.revealedName} (${formatSignedPct(lastRound.best.returnPct)}).`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {lastRound.best.openSymbol && (
                        <button
                          type="button"
                          onClick={() => onOpenLiveChart(lastRound.best.openSymbol)}
                          className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.14] text-xs font-medium text-sky-200 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>Open {lastRound.best.revealedTicker}</span>
                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleNextCase}
                        className="h-9 px-4 rounded-full bg-white text-[#070B14] hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <span>{caseIdx + 1 >= 5 ? 'See Scorecard' : 'Next Case'}</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                      </button>
                    </div>
                  </div>

                  <div className="rounded-[12px] bg-black/30 border border-white/[0.08] px-3 py-2 flex items-start gap-2 text-xs text-[#E2E8F0] leading-relaxed">
                    <Lightbulb
                      className="w-4 h-4 text-amber-300 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                    <p>
                      <strong className="text-amber-200 font-semibold mr-1">Key Lesson:</strong>
                      {currentCase.keyLesson}
                    </p>
                  </div>
                </div>
              )}

              {/* 2x2 Mystery Company Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {currentCase.options.map((opt) => {
                  const isPicked = pickedLetter === opt.letter
                  const isBest = opt.letter === bestOption.letter
                  const isPositive = opt.returnPct >= 0

                  let cardBorder = 'border-white/[0.08] hover:border-white/[0.18]'
                  if (isCaseRevealed) {
                    if (isPicked) {
                      cardBorder = isPositive
                        ? 'border-emerald-400/50 bg-emerald-500/[0.05]'
                        : 'border-rose-400/50 bg-rose-500/[0.05]'
                    } else if (isBest) {
                      cardBorder = 'border-sky-400/40 bg-sky-500/[0.04]'
                    } else {
                      cardBorder = 'border-white/[0.06] opacity-80'
                    }
                  }

                  return (
                    <div
                      key={opt.letter}
                      className={`glass-card rounded-[20px] p-4 flex flex-col justify-between gap-2.5 border transition-all ${cardBorder}`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-xl text-xs font-display font-bold flex items-center justify-center shrink-0 border ${
                                isCaseRevealed && isPicked
                                  ? 'bg-white text-[#070B14] border-white'
                                  : 'bg-white/[0.06] text-white border-white/[0.10]'
                              }`}
                            >
                              {opt.letter}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                                  {isCaseRevealed ? opt.revealedName : opt.codename}
                                </h3>
                                {isCaseRevealed && (
                                  <span className="text-xs font-medium text-[#94A3B8]">
                                    {opt.revealedTicker}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#94A3B8] truncate">{opt.sector}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                            {isCaseRevealed && isPicked && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-[#070B14]">
                                Your Pick
                              </span>
                            )}
                            {isCaseRevealed && isBest && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                                Best Choice
                              </span>
                            )}
                            {isCaseRevealed && (
                              <span
                                className={`text-xs font-bold px-2.5 py-0.5 rounded-full tabular-nums ${
                                  isPositive
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {formatSignedPct(opt.returnPct)}
                              </span>
                            )}
                          </div>
                        </div>

                        <CaseChartSvg
                          beforeSeries={opt.beforeSeries}
                          afterSeries={opt.afterSeries}
                          returnPct={opt.returnPct}
                          revealed={isCaseRevealed}
                        />

                        <div className="flex flex-wrap gap-1.5">
                          {opt.vitals.map((v) => (
                            <span
                              key={v.label}
                              className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${vitalPillClass(v.tone)}`}
                            >
                              {v.label}: {v.value}
                            </span>
                          ))}
                        </div>

                        {!isCaseRevealed ? (
                          <ul className="space-y-1 text-xs text-[#CBD5E1] leading-snug">
                            {opt.background.map((line, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <span className="w-1 h-1 rounded-full bg-sky-400 shrink-0 mt-1.5" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="rounded-[14px] bg-black/30 border border-white/[0.06] p-3 space-y-1.5 animate-fade-soft">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${outcomeTagClass(opt.outcomeTag)}`}
                              >
                                {opt.outcomeTag}
                              </span>
                              {opt.openSymbol && (
                                <button
                                  type="button"
                                  onClick={() => onOpenLiveChart(opt.openSymbol)}
                                  className="text-[11px] font-medium text-sky-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                                >
                                  <span>Live Chart</span>
                                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-[#CBD5E1] leading-relaxed">
                              {opt.whyItHappened}
                            </p>
                          </div>
                        )}
                      </div>

                      {!isCaseRevealed && (
                        <button
                          type="button"
                          onClick={() => handlePickOption(opt)}
                          className="w-full h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white text-white hover:text-[#070B14] border border-white/[0.12] hover:border-white text-xs font-semibold transition-all tabular-nums"
                        >
                          Invest {formatMoney(portfolioUsd, '$')} Here
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        ))}

      {/* ====================================================================
       * ACTIVE VISUAL MCQ SET (MCQ 1, MCQ 2, or MCQ 3)
       * ==================================================================== */}
      {activeMcqSet &&
        (mcqFinished ? (
          <div className="glass-card rounded-[22px] p-6 text-center space-y-4 animate-fade-soft">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6 text-sky-300" strokeWidth={1.75} />
            </div>
            <div className="space-y-1">
              <span className="inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/25 mb-1">
                {activeMcqSet.shortTitle} · {activeMcqSet.title}
              </span>
              <h2 className="font-display text-2xl font-bold text-white tabular-nums">
                You scored {mcqScore} / 5!
              </h2>
              <p className="text-sm text-[#94A3B8] tabular-nums">
                Best streak: <strong className="text-amber-300">{mcqBestStreak}</strong> ·{' '}
                {mcqScore === 5
                  ? 'Perfect score — razor-sharp eye!'
                  : mcqScore >= 4
                    ? 'Strong chart reading instincts!'
                    : 'Great practice — replay anytime to lock in 5/5.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => startModule(activeMcqSet.id)}
                className="h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Retry Set</span>
              </button>

              {nextModuleId && (
                <button
                  type="button"
                  onClick={() => startModule(nextModuleId)}
                  className="h-9 px-4 rounded-full bg-white text-[#070B14] hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>Next Set ({moduleShortLabel(nextModuleId)})</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveModuleId(null)}
                className="h-9 px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-[#CBD5E1] hover:text-white text-xs font-medium transition-colors"
              >
                Back to All Tests
              </button>
            </div>
          </div>
        ) : (
          currentMcq && (
            <div className="glass-card rounded-[22px] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/25">
                    {activeMcqSet.shortTitle} · {activeMcqSet.title}
                  </span>
                  <span className="text-xs text-[#94A3B8]">{currentMcq.topic}</span>
                </div>

                <div className="flex items-center gap-1">
                  {activeMcqSet.questions.map((q, i) => (
                    <span
                      key={q.id}
                      className={`h-1.5 rounded-full transition-all ${
                        i === mcqIdx
                          ? 'w-5 bg-white'
                          : i < mcqIdx
                            ? 'w-2.5 bg-emerald-400/75'
                            : 'w-2 bg-white/[0.12]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug">
                <span className="text-sky-400 mr-2">Q{mcqIdx + 1}.</span>
                {currentMcq.prompt}
              </h2>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center">
                  <McqVisualPanel q={currentMcq} revealed={mcqPicked !== null} />
                </div>

                <div className="lg:col-span-6 flex flex-col justify-between gap-2.5">
                  <div className="space-y-2">
                    {currentMcq.options.map((optText, idx) => {
                      const letter = ['A', 'B', 'C', 'D'][idx]
                      const hasAnswered = mcqPicked !== null
                      const isPicked = mcqPicked === idx
                      const isCorrect = idx === currentMcq.correctIdx

                      let cls =
                        'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.08] hover:border-white/[0.18] text-[#E2E8F0]'
                      if (hasAnswered) {
                        if (isCorrect) {
                          cls = 'bg-emerald-500/15 border-emerald-400/45 text-white'
                        } else if (isPicked && !isCorrect) {
                          cls = 'bg-rose-500/15 border-rose-400/45 text-rose-100'
                        } else {
                          cls = 'bg-white/[0.02] border-white/[0.05] text-[#64748B] opacity-55'
                        }
                      }

                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={hasAnswered}
                          onClick={() => handlePickMcq(idx)}
                          className={`w-full rounded-[14px] border px-3.5 py-2.5 text-left flex items-start gap-3 transition-all cursor-pointer disabled:cursor-default ${cls}`}
                        >
                          <span className="w-6 h-6 rounded-lg bg-black/35 border border-white/[0.10] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {letter}
                          </span>
                          <span className="text-xs leading-relaxed flex-1">{optText}</span>
                          {hasAnswered && isCorrect && (
                            <CheckCircle2
                              className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                              strokeWidth={2}
                            />
                          )}
                          {hasAnswered && isPicked && !isCorrect && (
                            <XCircle
                              className="w-4 h-4 text-rose-400 shrink-0 mt-0.5"
                              strokeWidth={2}
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {mcqPicked !== null && (
                    <div className="rounded-[14px] bg-black/35 border border-white/[0.09] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-soft">
                      <p className="text-xs text-[#CBD5E1] leading-relaxed">
                        <strong
                          className={`font-semibold mr-1.5 ${
                            mcqPicked === currentMcq.correctIdx
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {mcqPicked === currentMcq.correctIdx ? 'Spot on:' : 'Why:'}
                        </strong>
                        {currentMcq.why}
                      </p>
                      <button
                        type="button"
                        onClick={handleNextMcq}
                        className="h-9 px-4 rounded-full bg-white text-[#070B14] hover:bg-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                      >
                        <span>{mcqIdx + 1 >= 5 ? 'See Scorecard' : 'Next Question'}</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        ))}

      <p className="text-center text-[11px] text-[#64748B]">
        Historical cases and simplified visuals are for education only — past market moves never
        guarantee future results.
      </p>
    </div>
  )
}
