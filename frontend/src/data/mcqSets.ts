export interface ChartMcqBar {
  o: number
  h: number
  l: number
  c: number
  vol: number
  highlight?: boolean
}

export interface McqMetricCard {
  title: string
  badge: string
  badgeTone: 'good' | 'warn' | 'bad'
  rows: { k: string; v: string; tone?: 'good' | 'warn' | 'bad' }[]
}

export interface ChartMcqQuestion {
  id: string
  topic: string
  prompt: string
  visualType: 'candles' | 'metrics' | 'drawdown'
  beforeBars?: ChartMcqBar[]
  revealBars?: ChartMcqBar[]
  refLineY?: number
  refLineLabel?: string
  metricCards?: McqMetricCard[]
  options: [string, string, string, string]
  correctIdx: number
  why: string
}

export interface McqSet {
  id: 'mcq-1' | 'mcq-2' | 'mcq-3'
  shortTitle: string
  title: string
  subtitle: string
  questions: [
    ChartMcqQuestion,
    ChartMcqQuestion,
    ChartMcqQuestion,
    ChartMcqQuestion,
    ChartMcqQuestion,
  ]
}

/* ============================================================================
 * MCQ 1 — CANDLE SHAPES (5 Questions)
 * ============================================================================ */
const MCQ_1_QUESTIONS: McqSet['questions'] = [
  {
    id: 'm1-hammer',
    topic: 'Hammer Bounce',
    prompt:
      'After 3 red days, Bar 4 prints a long bottom wick closing near its top on 2.2× volume. What does this signal?',
    visualType: 'candles',
    beforeBars: [
      { o: 84, h: 86, l: 68, c: 70, vol: 45 },
      { o: 70, h: 73, l: 52, c: 54, vol: 52 },
      { o: 54, h: 56, l: 38, c: 40, vol: 58 },
      { o: 36, h: 42, l: 12, c: 40, vol: 95, highlight: true },
    ],
    revealBars: [
      { o: 42, h: 60, l: 40, c: 58, vol: 84 },
      { o: 58, h: 72, l: 55, c: 70, vol: 78 },
      { o: 70, h: 80, l: 66, c: 78, vol: 72 },
    ],
    options: [
      'Sellers slammed price down, then strong buyers stepped in to defend the floor',
      'The stock is guaranteed to crash another 30% tomorrow',
      'Nobody traded this stock today',
      'The company just filed for bankruptcy',
    ],
    correctIdx: 0,
    why: 'That Hammer shape on heavy 2.2× volume shows buyers aggressively absorbing panic selling at the lows — watch the green follow-through bars confirm the bounce.',
  },
  {
    id: 'm1-shooting-star',
    topic: 'Shooting Star',
    prompt:
      'After a 3-day rally, Bar 4 spikes way up then collapses to close red near its low. What happened?',
    visualType: 'candles',
    beforeBars: [
      { o: 24, h: 40, l: 22, c: 38, vol: 48 },
      { o: 38, h: 56, l: 36, c: 54, vol: 56 },
      { o: 54, h: 70, l: 52, c: 68, vol: 62 },
      { o: 68, h: 94, l: 58, c: 61, vol: 92, highlight: true },
    ],
    revealBars: [
      { o: 60, h: 63, l: 42, c: 44, vol: 85 },
      { o: 44, h: 48, l: 32, c: 34, vol: 74 },
      { o: 34, h: 38, l: 26, c: 29, vol: 68 },
    ],
    options: [
      'Buyers have unlimited momentum and zero sellers exist',
      'FOMO buyers chased the top, then heavy sellers slammed price back down (Shooting Star)',
      'This is a bullish Hammer buy signal',
      'The market was closed all afternoon',
    ],
    correctIdx: 1,
    why: 'A Shooting Star after a steep climb warns that bigger holders sold into the excitement, leaving late buyers trapped underwater.',
  },
  {
    id: 'm1-doji-pause',
    topic: 'Doji Tie',
    prompt:
      'After 3 strong green bars, Bar 4 prints a Doji tie (Open = Close). What is the smartest next step?',
    visualType: 'candles',
    beforeBars: [
      { o: 22, h: 38, l: 20, c: 36, vol: 52 },
      { o: 36, h: 54, l: 34, c: 52, vol: 58 },
      { o: 52, h: 72, l: 50, c: 70, vol: 64 },
      { o: 70, h: 86, l: 58, c: 70, vol: 76, highlight: true },
    ],
    revealBars: [
      { o: 68, h: 71, l: 48, c: 50, vol: 84 },
      { o: 50, h: 54, l: 40, c: 43, vol: 74 },
    ],
    options: [
      'Go all-in immediately because a Doji guarantees a +40% rally',
      'Pause and wait for the next bar to confirm — a Doji shows momentum is catching its breath',
      'Ignore the daily chart and switch to 5-second candles',
      'Sell everything before the candle even closes',
    ],
    correctIdx: 1,
    why: 'A Doji means "pause and watch," never an automatic direction by itself. Waiting for the next bar to break above or below the Doji prevents guessing.',
  },
  {
    id: 'm1-bullish-engulfing',
    topic: 'Bullish Engulfing',
    prompt:
      'Bar 4 opens lower than Bar 3, then surges past the ENTIRE prior red body on heavy volume. What pattern is this?',
    visualType: 'candles',
    beforeBars: [
      { o: 76, h: 80, l: 62, c: 64, vol: 45 },
      { o: 64, h: 66, l: 48, c: 50, vol: 50 },
      { o: 50, h: 54, l: 34, c: 37, vol: 54, highlight: true },
      { o: 32, h: 68, l: 28, c: 65, vol: 94, highlight: true },
    ],
    revealBars: [
      { o: 65, h: 78, l: 62, c: 76, vol: 82 },
      { o: 76, h: 86, l: 72, c: 84, vol: 76 },
    ],
    options: [
      'A quiet Spinning Top',
      'A Gravestone Doji ceiling',
      'A Bullish Engulfing flip showing buyers completely took over',
      'Three Black Crows',
    ],
    correctIdx: 2,
    why: 'When a strong green bar swallows the entire prior red candle on expanded volume, it signals a dramatic handoff from seller control to buyer control.',
  },
  {
    id: 'm1-marubozu-vs-wick',
    topic: 'Close Quality',
    prompt:
      'Both candles closed +4% green, but Candle A closed right at its High (Marubozu) while Candle B left a huge top wick. Which shows stronger buyer control?',
    visualType: 'candles',
    beforeBars: [
      { o: 28, h: 78, l: 26, c: 76, vol: 82, highlight: true },
      { o: 45, h: 50, l: 42, c: 47, vol: 35 },
      { o: 28, h: 92, l: 26, c: 50, vol: 80, highlight: true },
    ],
    revealBars: [
      { o: 76, h: 88, l: 74, c: 86, vol: 86 },
      { o: 86, h: 94, l: 82, c: 92, vol: 80 },
    ],
    options: [
      'Candle A (Marubozu) — buyers stayed in full control right up to the final bell',
      'Candle B — a giant top wick means sellers gave up completely',
      'Both show identical buyer strength because both are green',
      'Wicks do not carry any information about buyers or sellers',
    ],
    correctIdx: 0,
    why: 'A full green Marubozu closing near its high proves buyers held all their gains into the close, whereas a giant top wick shows heavy selling pushed price back down.',
  },
]

/* ============================================================================
 * MCQ 2 — VOLUME, TRENDS & TIMEFRAMES (5 Questions)
 * ============================================================================ */
const MCQ_2_QUESTIONS: McqSet['questions'] = [
  {
    id: 'm2-vol-fakeout',
    topic: 'Volume Fakeout',
    prompt:
      'Bar 4 jumps +5% above a flat ceiling, BUT volume drops to just 0.4× normal. What is the biggest risk?',
    visualType: 'candles',
    refLineY: 54,
    refLineLabel: 'Prior Ceiling',
    beforeBars: [
      { o: 44, h: 52, l: 40, c: 50, vol: 55 },
      { o: 50, h: 54, l: 45, c: 47, vol: 50 },
      { o: 47, h: 53, l: 44, c: 51, vol: 52 },
      { o: 52, h: 78, l: 50, c: 74, vol: 18, highlight: true },
    ],
    revealBars: [
      { o: 72, h: 74, l: 48, c: 50, vol: 78 },
      { o: 50, h: 54, l: 38, c: 40, vol: 72 },
      { o: 40, h: 44, l: 32, c: 35, vol: 65 },
    ],
    options: [
      'Huge institutions are secretly accumulating billions of shares',
      'A thin fakeout — tiny 0.4× volume means weak backing and price can snap right back down',
      'Low volume always makes breakouts twice as strong',
      'You should double your position whenever volume disappears',
    ],
    correctIdx: 1,
    why: 'Real breakouts show 1.5×–2.5× crowd conviction. A sharp green bar on tiny 0.4× volume often traps early chasers as soon as normal sellers return.',
  },
  {
    id: 'm2-timeframe-noise',
    topic: 'Timeframe Zoom',
    prompt:
      'A stock is in a smooth 6-month Daily uptrend, but prints two sharp red 1-minute candles at 10:15 AM. What is most likely happening?',
    visualType: 'candles',
    beforeBars: [
      { o: 30, h: 46, l: 28, c: 44, vol: 62 },
      { o: 44, h: 60, l: 42, c: 58, vol: 66 },
      { o: 58, h: 74, l: 56, c: 72, vol: 70 },
      { o: 72, h: 73, l: 64, c: 66, vol: 34, highlight: true },
    ],
    revealBars: [
      { o: 66, h: 80, l: 65, c: 78, vol: 72 },
      { o: 78, h: 90, l: 76, c: 88, vol: 76 },
    ],
    options: [
      'The company’s entire business just collapsed in 120 seconds',
      'Normal short-term order-flow noise — always check the Daily chart before panicking',
      '1-minute charts are more reliable than Daily and Weekly trends',
      'Every red 1-minute bar starts a multi-year bear market',
    ],
    correctIdx: 1,
    why: 'Short 1m–5m bars are driven by bots and routine order flow. Zooming out to 1D / 1W prevents mistaking tiny intraday wiggles for a real trend break.',
  },
  {
    id: 'm2-floor-vs-ceiling',
    topic: 'Floor vs. Ceiling',
    prompt:
      'Price bounced off the exact same $50 floor twice before. Now Bar 4 dips to $50 and prints a green bounce on rising volume. Why do traders watch this zone?',
    visualType: 'candles',
    refLineY: 32,
    refLineLabel: 'Repeated Floor',
    beforeBars: [
      { o: 58, h: 62, l: 32, c: 50, vol: 62 },
      { o: 50, h: 70, l: 48, c: 66, vol: 58 },
      { o: 66, h: 68, l: 36, c: 40, vol: 54 },
      { o: 38, h: 52, l: 32, c: 50, vol: 84, highlight: true },
    ],
    revealBars: [
      { o: 50, h: 68, l: 48, c: 66, vol: 82 },
      { o: 66, h: 78, l: 62, c: 76, vol: 78 },
    ],
    options: [
      'Buyers have repeatedly stepped in at that floor, giving a clearer risk point than chasing a ceiling',
      'Stocks are legally forbidden from ever falling below a floor',
      'Chasing straight into a ceiling is always safer than buying near a floor',
      'Repeated price levels never matter on real charts',
    ],
    correctIdx: 0,
    why: 'Support floors show where real buyers stepped in before. While floors can still break, watching a bounce off a floor beats chasing right into an overhead ceiling.',
  },
  {
    id: 'm2-catalyst-first',
    topic: 'Big Move Protocol',
    prompt:
      'A stock suddenly drops -8% in one day on 3× normal volume (flagged as a Big Move). What should you check FIRST?',
    visualType: 'candles',
    beforeBars: [
      { o: 72, h: 78, l: 70, c: 76, vol: 40 },
      { o: 76, h: 80, l: 74, c: 78, vol: 42 },
      { o: 78, h: 82, l: 75, c: 80, vol: 44 },
      { o: 76, h: 77, l: 36, c: 38, vol: 98, highlight: true },
    ],
    revealBars: [
      { o: 38, h: 42, l: 28, c: 30, vol: 84 },
      { o: 30, h: 35, l: 24, c: 26, vol: 72 },
    ],
    options: [
      'Buy immediately with 100% of your money without reading anything',
      'Check the News & Earnings Catalyst first to see if it’s a temporary scare or broken fundamentals',
      'Close the chart and guess based on the ticker letters',
      'Assume 3× volume means nobody noticed the drop',
    ],
    correctIdx: 1,
    why: 'An -8% bar on 3× volume is institutional money reacting to real news. Always inspect Why Moved & Related News before deciding whether it’s a bargain or a falling knife.',
  },
  {
    id: 'm2-max-drawdown',
    topic: 'Max Drawdown',
    prompt:
      'You put $100 into a winning stock. Along the way it dips -22% before finishing +30% higher a year later. What does that -22% dip teach you?',
    visualType: 'drawdown',
    options: [
      'Good investments never dip even 1%',
      'Max Drawdown — even great stocks have scary bumps along the way, so position size matters',
      'You should always panic-sell the moment a stock turns red',
      'Drawdown only applies to crypto, never to stocks',
    ],
    correctIdx: 1,
    why: 'Checking historical Max Drawdowns in WhyTheDip’s What-If tool prepares your emotions ahead of time so normal pullbacks don’t shake you out right before recovery.',
  },
]

/* ============================================================================
 * MCQ 3 — COMPANY HEALTH & CRYPTO TRAPS (5 Questions)
 * ============================================================================ */
const MCQ_3_QUESTIONS: McqSet['questions'] = [
  {
    id: 'm3-priced-for-perfection',
    topic: 'Valuation Risk',
    prompt:
      'Which stock faces a much harsher drop if next quarter’s sales slow down slightly?',
    visualType: 'metrics',
    metricCards: [
      {
        title: 'Company A',
        badge: 'P/E 85×',
        badgeTone: 'bad',
        rows: [
          { k: 'Price vs Profit', v: '85× (Priced High)', tone: 'bad' },
          { k: 'Sales Trend', v: 'Slowing Down', tone: 'warn' },
          { k: 'Profit Margin', v: '3% Thin', tone: 'bad' },
        ],
      },
      {
        title: 'Company B',
        badge: 'P/E 22×',
        badgeTone: 'good',
        rows: [
          { k: 'Price vs Profit', v: '22× (Fair)', tone: 'good' },
          { k: 'Sales Trend', v: 'Steady +14%', tone: 'good' },
          { k: 'Profit Margin', v: '24% Strong', tone: 'good' },
        ],
      },
    ],
    options: [
      'Company A — paying 85× profits with thin margins leaves zero cushion for a slowdown',
      'Company B — 24% profit margins are too risky',
      'Both carry the exact same valuation risk',
      'Higher P/E ratios always protect stocks from falling',
    ],
    correctIdx: 0,
    why: 'An 85× P/E stock is priced for perfection. Even a tiny slowdown often triggers a brutal 20–40% valuation reset compared to a fairly priced, high-margin firm.',
  },
  {
    id: 'm3-debt-trap',
    topic: 'Debt Trap',
    prompt:
      'Company X brags about "$5 Billion in yearly sales!" — but look closer at its 3 health numbers. What is the hidden red flag?',
    visualType: 'metrics',
    metricCards: [
      {
        title: 'Company X',
        badge: '$5B Sales Headline',
        badgeTone: 'warn',
        rows: [
          { k: 'Profit Margin', v: '-16% Losing Money', tone: 'bad' },
          { k: 'Debt vs Equity', v: '4.2× Massive Debt', tone: 'bad' },
          { k: 'Cash Cushion', v: 'Shrinking Fast', tone: 'bad' },
        ],
      },
      {
        title: 'Healthy Peer',
        badge: '$2B Sales',
        badgeTone: 'good',
        rows: [
          { k: 'Profit Margin', v: '+19% Profitable', tone: 'good' },
          { k: 'Debt vs Equity', v: '0.4× Low Debt', tone: 'good' },
          { k: 'Cash Cushion', v: 'Growing', tone: 'good' },
        ],
      },
    ],
    options: [
      'Big sales headlines guarantee a safe investment',
      'Sales without profit + 4.2× debt is a classic Debt Trap — interest bills can crush the company',
      'Negative profit margins are always better than positive ones',
      'Smaller, profitable companies are always riskier than indebted giants',
    ],
    correctIdx: 1,
    why: 'Revenue is vanity, profit is sanity, cash is reality. Selling $5B at a loss while buried in 4.2× debt leaves shareholders exposed when borrowing gets expensive.',
  },
  {
    id: 'm3-dex-liquidity-trap',
    topic: 'DEX Liquidity Trap',
    prompt:
      'Two trending on-chain tokens are up +45% today. Which one carries extreme rug-pull & single-whale crash risk?',
    visualType: 'metrics',
    metricCards: [
      {
        title: 'Token Alpha',
        badge: 'Up +45%',
        badgeTone: 'good',
        rows: [
          { k: 'Total Value (FDV)', v: '$14M', tone: 'good' },
          { k: 'Pool Cash (Liquidity)', v: '$3.2M Deep', tone: 'good' },
          { k: '24h Volume', v: '$6.8M', tone: 'good' },
        ],
      },
      {
        title: 'Token Beta',
        badge: 'Up +45%',
        badgeTone: 'bad',
        rows: [
          { k: 'Total Value (FDV)', v: '$40M', tone: 'warn' },
          { k: 'Pool Cash (Liquidity)', v: '$18K (Tiny)', tone: 'bad' },
          { k: '24h Volume', v: '$14K', tone: 'bad' },
        ],
      },
    ],
    options: [
      'Token Alpha — deep pool liquidity prevents gains',
      'Token Beta — a $40M valuation resting on just $18K of pool cash can crash violently from one sell',
      'Neither — +45% today proves both tokens are safe',
      'Pool liquidity does not affect how easily you can sell',
    ],
    correctIdx: 1,
    why: 'Pool liquidity is the actual cash cushion behind DEX trades. A $40M headline cap on an $18K pool means a single $4K sell order can collapse the price overnight.',
  },
  {
    id: 'm3-two-dipping-stocks',
    topic: 'Healthy Dip vs. Trap',
    prompt:
      'Both stocks are down -30% this quarter. Which one looks like a healthier temporary dip to research?',
    visualType: 'metrics',
    metricCards: [
      {
        title: 'Stock 1',
        badge: 'Down -30%',
        badgeTone: 'warn',
        rows: [
          { k: 'Sales Growth', v: '+21% Expanding', tone: 'good' },
          { k: 'Profit Margin', v: '26% Strong', tone: 'good' },
          { k: 'Debt Level', v: '0.3× Safe', tone: 'good' },
        ],
      },
      {
        title: 'Stock 2',
        badge: 'Down -30%',
        badgeTone: 'bad',
        rows: [
          { k: 'Sales Growth', v: '-18% Shrinking', tone: 'bad' },
          { k: 'Profit Margin', v: '-11% Burning Cash', tone: 'bad' },
          { k: 'Debt Level', v: '2.9× Heavy', tone: 'bad' },
        ],
      },
    ],
    options: [
      'Stock 1 — growing sales, strong profits, and low debt give it real staying power',
      'Stock 2 — shrinking sales mean it is guaranteed to rebound faster',
      'Both are identical because both dropped -30%',
      'Never inspect company health before buying a dip',
    ],
    correctIdx: 0,
    why: 'Two identical -30% charts can tell completely opposite business stories. Always check Sales, Profit, and Debt in the About Company section before trusting a dip.',
  },
  {
    id: 'm3-chasing-parabolic-spike',
    topic: 'FOMO Spike Trap',
    prompt:
      'A stock suddenly rockets +180% in 2 days on social media hype with ZERO real earnings or news. Why is buying at the peak so risky?',
    visualType: 'candles',
    beforeBars: [
      { o: 18, h: 22, l: 16, c: 20, vol: 20 },
      { o: 20, h: 24, l: 19, c: 22, vol: 22 },
      { o: 24, h: 58, l: 23, c: 56, vol: 90, highlight: true },
      { o: 58, h: 94, l: 55, c: 90, vol: 98, highlight: true },
    ],
    revealBars: [
      { o: 88, h: 91, l: 52, c: 54, vol: 92 },
      { o: 54, h: 58, l: 30, c: 32, vol: 84 },
      { o: 32, h: 36, l: 22, c: 24, vol: 70 },
    ],
    options: [
      'Vertical hype spikes with no fundamental backing usually snap back fast as early buyers take profits',
      'Anything up +180% in 2 days must climb another +180% next week',
      'Zero news means the spike is permanently supported by profits',
      'Buying after a vertical move carries zero downside risk',
    ],
    correctIdx: 0,
    why: 'When price decouples completely from real business value on pure hype, early traders quickly lock in profits — leaving late FOMO buyers holding steep -50% to -75% drops.',
  },
]

export const MCQ_SETS: McqSet[] = [
  {
    id: 'mcq-1',
    shortTitle: 'MCQ 1',
    title: 'Candle Shapes',
    subtitle: 'Hammers · Shooting Stars · Dojis · Engulfing & Marubozu',
    questions: MCQ_1_QUESTIONS,
  },
  {
    id: 'mcq-2',
    shortTitle: 'MCQ 2',
    title: 'Volume & Trends',
    subtitle: 'Breakout Fakeouts · Timeframes · Floors · News & Drawdowns',
    questions: MCQ_2_QUESTIONS,
  },
  {
    id: 'mcq-3',
    shortTitle: 'MCQ 3',
    title: 'Company & Crypto Traps',
    subtitle: 'High P/E Risk · Debt Traps · DEX Liquidity · Parabolic FOMO',
    questions: MCQ_3_QUESTIONS,
  },
]
