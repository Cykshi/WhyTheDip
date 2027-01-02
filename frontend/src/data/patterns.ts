export type PatternCategory = 'all' | '1-candle' | '2-candle' | '3-candle'

export interface ContextBar {
  o: number
  h: number
  l: number
  c: number
  highlight?: boolean
}

export interface PatternBar {
  o: number
  h: number
  l: number
  c: number
  tone?: 'bull' | 'bear' | 'amber'
  tag?: string
}

export interface PatternSpec {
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

export const PATTERN_SPECS: PatternSpec[] = [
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

export function barToneColor(bar: PatternBar, fallback: 'bull' | 'bear' | 'amber'): string {
  const tone = bar.tone ?? (bar.c > bar.o ? 'bull' : bar.c < bar.o ? 'bear' : fallback)
  if (tone === 'bull') return '#34D399'
  if (tone === 'bear') return '#FB7185'
  return '#FBBF24'
}

export function buildSmoothPath(pts: [number, number][], w: number, yOf: (p: number) => number) {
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
