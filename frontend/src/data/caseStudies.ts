export interface VitalPill {
  label: string
  value: string
  tone: 'good' | 'warn' | 'bad'
}

export interface CaseOption {
  letter: 'A' | 'B' | 'C' | 'D'
  codename: string
  sector: string
  background: [string, string]
  vitals: [VitalPill, VitalPill, VitalPill]
  beforeSeries: number[]
  afterSeries: number[]
  returnPct: number
  revealedName: string
  revealedTicker: string
  openSymbol?: string
  outcomeTag: 'Big Winner' | 'Steady Gain' | 'Flat' | 'Value Trap' | 'Crash'
  whyItHappened: string
}

export interface HistoricalCase {
  id: string
  caseNum: number
  title: string
  eraLabel: string
  horizonLabel: string
  prompt: string
  keyLesson: string
  options: [CaseOption, CaseOption, CaseOption, CaseOption]
}

export interface QuizSet {
  id: 'quiz-1' | 'quiz-2' | 'quiz-3'
  shortTitle: string
  title: string
  subtitle: string
  cases: [HistoricalCase, HistoricalCase, HistoricalCase, HistoricalCase, HistoricalCase]
}

/* ============================================================================
 * QUIZ 1 — CLASSICS & HYPE TRAPS (5 Cases)
 * ============================================================================ */
const QUIZ_1_CASES: QuizSet['cases'] = [
  {
    id: 'q1-late-2022-tech-crash',
    caseNum: 1,
    title: 'The Late 2022 Tech Crash',
    eraLabel: 'Late 2022 · Market Sell-Off',
    horizonLabel: 'Next 12 months',
    prompt:
      'Tech stocks just plunged 50–80%. All four look "on sale" — which business is a real rebound and which are traps?',
    keyLesson:
      'A cheap-looking chart alone is never a bargain. Winners kept strong profits or unstoppable product demand through the crash, while heavily indebted, money-losing firms kept falling.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Home Fitness Hardware',
        background: [
          'Sold connected exercise bikes that boomed during lockdowns.',
          'Bike demand dropped sharply as gyms reopened and inventory piled up.',
        ],
        vitals: [
          { label: 'Sales', value: 'Shrinking -25%', tone: 'bad' },
          { label: 'Profit', value: 'Heavy Losses', tone: 'bad' },
          { label: 'Debt', value: 'High', tone: 'bad' },
        ],
        beforeSeries: [100, 92, 85, 76, 68, 60, 52, 48, 42, 36, 31, 28, 26, 23, 21, 20],
        afterSeries: [20, 23, 21, 18, 16, 15, 14, 13, 12, 11, 12, 11],
        returnPct: -45,
        revealedName: 'Peloton',
        revealedTicker: 'PTON',
        openSymbol: 'PTON',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Even after falling 80%, hardware sales kept shrinking and cash burn continued. Without a profitable core business, the stock drifted even lower.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Social Media & Digital Ads',
        background: [
          'Owns apps used daily by over 3 billion people worldwide.',
          'Stock crashed after heavy VR spending, yet core ad profits remained huge.',
        ],
        vitals: [
          { label: 'Sales', value: 'Flat (Huge Base)', tone: 'warn' },
          { label: 'Profit', value: '20%+ Margin', tone: 'good' },
          { label: 'Cash', value: 'Very High', tone: 'good' },
        ],
        beforeSeries: [100, 96, 88, 72, 68, 62, 58, 55, 50, 48, 44, 38, 34, 30, 32, 34],
        afterSeries: [34, 42, 52, 58, 64, 72, 78, 82, 86, 92, 96, 100],
        returnPct: 194,
        revealedName: 'Meta Platforms',
        revealedTicker: 'META',
        openSymbol: 'META',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Management cut bloated costs in its "Year of Efficiency" while ad revenue accelerated. Because the core business stayed deeply profitable, the stock nearly tripled.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'AI & Graphics Chips',
        background: [
          'Designs the #1 specialized chips powering gaming and data-center AI.',
          'Gaming sales paused in 2022, but cloud companies were lining up for AI chips.',
        ],
        vitals: [
          { label: 'Sales', value: 'Data Center +40%', tone: 'good' },
          { label: 'Profit', value: 'Strong Margins', tone: 'good' },
          { label: 'Cash', value: 'Strong', tone: 'good' },
        ],
        beforeSeries: [100, 94, 86, 78, 82, 70, 62, 58, 52, 48, 44, 40, 46, 50, 54, 52],
        afterSeries: [52, 68, 82, 95, 114, 136, 148, 154, 146, 162, 170, 176],
        returnPct: 239,
        revealedName: 'NVIDIA',
        revealedTicker: 'NVDA',
        openSymbol: 'NVDA',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'The generative AI wave caused data-center chip orders to explode. Profits surged multiple times over, making it the standout winner of the rebound.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Home Goods Retail Chain',
        background: [
          'Famous big-box home store losing shoppers to online rivals.',
          'Borrowed billions for share buybacks while store sales collapsed.',
        ],
        vitals: [
          { label: 'Sales', value: 'Falling -33%', tone: 'bad' },
          { label: 'Profit', value: 'Deep Losses', tone: 'bad' },
          { label: 'Debt', value: 'Distressed', tone: 'bad' },
        ],
        beforeSeries: [100, 88, 94, 72, 60, 48, 36, 62, 40, 32, 26, 22, 18, 16, 14, 12],
        afterSeries: [12, 16, 10, 7, 5, 3, 2, 1, 0.5, 0.2, 0.1, 0.1],
        returnPct: -99,
        revealedName: 'Bed Bath & Beyond',
        revealedTicker: 'BBBYQ',
        outcomeTag: 'Crash',
        whyItHappened:
          'Heavy debt and collapsing store traffic left the company unable to pay its bills. It filed for bankruptcy months later, wiping out shareholders.',
      },
    ],
  },
  {
    id: 'q1-2021-pandemic-boom',
    caseNum: 2,
    title: 'The 2021 Stay-at-Home Peak',
    eraLabel: 'Early 2021 · Post-Lockdown Hype',
    horizonLabel: 'Next 24 months',
    prompt:
      'Lockdown winners just skyrocketed 300–500%. Which business keeps compounding after life returns to normal?',
    keyLesson:
      'Temporary hype spikes fade fast once one-time demand cools. Sticky everyday businesses with strong profits and recurring cash flow win over the long run.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Enterprise Cloud & Software',
        background: [
          'Runs workplace software and cloud servers used by millions of companies.',
          'Steady recurring subscriptions with high profit margins year after year.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing +17%', tone: 'good' },
          { label: 'Profit', value: '35% Margin', tone: 'good' },
          { label: 'Cash', value: 'Fortress', tone: 'good' },
        ],
        beforeSeries: [52, 56, 60, 58, 64, 68, 72, 74, 78, 80, 84, 86, 88, 92, 96, 100],
        afterSeries: [100, 108, 118, 130, 122, 112, 105, 114, 126, 138, 148, 156],
        returnPct: 56,
        revealedName: 'Microsoft',
        revealedTicker: 'MSFT',
        openSymbol: 'MSFT',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Cloud and workplace subscriptions kept growing even after offices reopened. Reliable profit growth powered steady long-term gains.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Video Meeting Software',
        background: [
          'Became a household verb during lockdowns with explosive free-user growth.',
          'Stock trades at 100× profits while free rivals are bundled into workplace suites.',
        ],
        vitals: [
          { label: 'Sales', value: 'Slowing Fast', tone: 'warn' },
          { label: 'Profit', value: 'Priced 100×', tone: 'bad' },
          { label: 'Cash', value: 'Healthy', tone: 'good' },
        ],
        beforeSeries: [22, 30, 42, 54, 68, 84, 100, 128, 142, 122, 114, 108, 104, 98, 102, 100],
        afterSeries: [100, 88, 94, 76, 62, 48, 38, 32, 28, 25, 23, 22],
        returnPct: -78,
        revealedName: 'Zoom Video',
        revealedTicker: 'ZM',
        openSymbol: 'ZM',
        outcomeTag: 'Crash',
        whyItHappened:
          'It remained a real product, but growth slowed sharply once lockdowns ended and competition intensified. Paying 100× profits left zero room for slower growth.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Consumer Devices & Services',
        background: [
          'Sells flagship phones and growing recurring app & cloud subscriptions.',
          'Generates massive cash every quarter and consistently buys back shares.',
        ],
        vitals: [
          { label: 'Sales', value: 'Steady +14%', tone: 'good' },
          { label: 'Profit', value: '25% Margin', tone: 'good' },
          { label: 'Cash', value: 'Massive', tone: 'good' },
        ],
        beforeSeries: [48, 52, 58, 62, 70, 76, 84, 90, 86, 92, 96, 94, 98, 100, 99, 100],
        afterSeries: [100, 96, 104, 114, 126, 118, 108, 116, 124, 132, 138, 142],
        returnPct: 42,
        revealedName: 'Apple',
        revealedTicker: 'AAPL',
        openSymbol: 'AAPL',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Customers kept upgrading phones and paying for recurring services every month. Huge cash flows cushioned market dips and drove steady gains.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Connected Fitness Bikes',
        background: [
          'Stock soared 400% as locked-down buyers waited months for home bikes.',
          'Spent heavily on new factories assuming lockdown demand would last forever.',
        ],
        vitals: [
          { label: 'Sales', value: 'One-Time Boom', tone: 'warn' },
          { label: 'Profit', value: 'Barely Even', tone: 'bad' },
          { label: 'Debt', value: 'Rising Fast', tone: 'bad' },
        ],
        beforeSeries: [20, 26, 34, 46, 58, 68, 76, 84, 92, 86, 94, 102, 110, 106, 104, 100],
        afterSeries: [100, 78, 68, 58, 34, 24, 18, 14, 11, 10, 9, 9],
        returnPct: -91,
        revealedName: 'Peloton',
        revealedTicker: 'PTON',
        openSymbol: 'PTON',
        outcomeTag: 'Crash',
        whyItHappened:
          'Demand was pulled forward into 2020. Once gyms reopened, unsold bikes flooded warehouses and losses exploded, erasing over 90% from its peak.',
      },
    ],
  },
  {
    id: 'q1-indian-classics',
    caseNum: 3,
    title: 'Indian Market Crossroads',
    eraLabel: 'Historical India · Compounder vs. Trap',
    horizonLabel: 'Next 24 months',
    prompt:
      'Four household Indian names — spot the steady profit compounder and dodge the high-hype traps.',
    keyLesson:
      'Rapid loan growth or huge app downloads mean little without clean profits. Boring, trusted brands with disciplined balance sheets compound quietly over years.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Fast-Growing Private Bank',
        background: [
          'Aggressively lent money to troubled builders to post rapid loan growth.',
          'Regulators began flagging hidden bad loans and weak capital buffers.',
        ],
        vitals: [
          { label: 'Loans', value: 'Rapid +35%', tone: 'warn' },
          { label: 'Bad Debt', value: 'Surging Risk', tone: 'bad' },
          { label: 'Cash', value: 'Stretched', tone: 'bad' },
        ],
        beforeSeries: [62, 70, 78, 86, 94, 102, 108, 114, 110, 104, 98, 92, 84, 78, 72, 68],
        afterSeries: [68, 54, 42, 34, 26, 18, 12, 9, 7, 6, 5.5, 5.4],
        returnPct: -92,
        revealedName: 'YES Bank (2018–20)',
        revealedTicker: 'YESBANK.NS',
        openSymbol: 'YESBANK.NS',
        outcomeTag: 'Crash',
        whyItHappened:
          'Risky corporate loans went unpaid, wiping out profits and forcing an emergency rescue plan. Fast loan growth hid severe balance-sheet rot.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Branded Jewellery & Watches',
        background: [
          'Trusted Indian consumer brand winning share from unorganized local shops.',
          'Consistent store expansion, loyal shoppers, and clean low-debt finances.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing +22%', tone: 'good' },
          { label: 'Profit', value: 'Consistent', tone: 'good' },
          { label: 'Debt', value: 'Very Low', tone: 'good' },
        ],
        beforeSeries: [54, 58, 60, 64, 68, 70, 74, 72, 78, 82, 86, 88, 90, 94, 97, 100],
        afterSeries: [100, 112, 124, 136, 148, 162, 178, 192, 208, 224, 238, 248],
        returnPct: 148,
        revealedName: 'Titan Company',
        revealedTicker: 'TITAN.NS',
        openSymbol: 'TITAN.NS',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Indian shoppers steadily shifted toward trusted hallmarked jewellery brands. Clean cash flows and store growth compounded earnings year after year.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Digital Payments App (IPO)',
        background: [
          'Massive QR-code payment network used in shops across India.',
          'Listed at a sky-high valuation while losing hundreds of crores every quarter.',
        ],
        vitals: [
          { label: 'Users', value: 'Huge Reach', tone: 'good' },
          { label: 'Profit', value: 'Heavy Losses', tone: 'bad' },
          { label: 'Price', value: 'Rich IPO', tone: 'bad' },
        ],
        beforeSeries: [100, 96, 94, 98, 95, 92, 90, 88, 86, 84, 82, 80, 78, 76, 74, 72],
        afterSeries: [72, 58, 48, 42, 36, 32, 30, 34, 38, 30, 25, 23],
        returnPct: -68,
        revealedName: 'Paytm (2021 IPO)',
        revealedTicker: 'PAYTM.NS',
        openSymbol: 'PAYTM.NS',
        outcomeTag: 'Crash',
        whyItHappened:
          'Popularity does not automatically equal profit. Free UPI payments were hard to monetize, and steep losses dragged the stock far below its IPO price.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Global IT Services',
        background: [
          'Builds software for global banks and Fortune 500 enterprises.',
          'Debt-free cash generator returning steady dividends every year.',
        ],
        vitals: [
          { label: 'Sales', value: 'Steady +11%', tone: 'good' },
          { label: 'Profit', value: '24% Margin', tone: 'good' },
          { label: 'Debt', value: 'Near Zero', tone: 'good' },
        ],
        beforeSeries: [64, 66, 68, 72, 70, 74, 78, 80, 82, 86, 88, 90, 92, 94, 98, 100],
        afterSeries: [100, 106, 112, 118, 124, 130, 136, 142, 148, 154, 158, 162],
        returnPct: 62,
        revealedName: 'Tata Consultancy Services',
        revealedTicker: 'TCS.NS',
        openSymbol: 'TCS.NS',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Long-term enterprise tech contracts and industry-leading profit margins delivered dependable growth and lower stress through market swings.',
      },
    ],
  },
  {
    id: 'q1-turnaround-or-knife',
    caseNum: 4,
    title: 'Turnaround Dip or Falling Knife?',
    eraLabel: 'Mid-2022 · Big Brand Pullbacks',
    horizonLabel: 'Next 24 months',
    prompt:
      'All four famous brands dropped hard. Spot which ones had a temporary hiccup vs. a permanent product problem.',
    keyLesson:
      'Temporary cost spikes or one slow quarter can heal quickly when a company still leads its market. Losing your core product edge is much harder to fix.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Action Cameras',
        background: [
          'Invented rugged mini action cameras loved by travelers and athletes.',
          'Modern smartphones added waterproof lenses, shrinking standalone camera upgrades.',
        ],
        vitals: [
          { label: 'Sales', value: 'Declining', tone: 'bad' },
          { label: 'Profit', value: 'Weak / Red', tone: 'bad' },
          { label: 'Moat', value: 'Shrinking', tone: 'bad' },
        ],
        beforeSeries: [100, 94, 88, 82, 78, 72, 68, 64, 60, 56, 54, 50, 48, 46, 44, 42],
        afterSeries: [42, 38, 35, 31, 28, 25, 22, 19, 16, 14, 12, 10],
        returnPct: -76,
        revealedName: 'GoPro',
        revealedTicker: 'GPRO',
        openSymbol: 'GPRO',
        outcomeTag: 'Crash',
        whyItHappened:
          'Smartphones kept getting better every year, reducing the need for a separate pocket camera. Without a growing market, the stock kept sliding.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Legacy PC & Server Chips',
        background: [
          'Once-dominant chipmaker losing server market share to faster rivals.',
          'Spending tens of billions building new factories while cash flow turned negative.',
        ],
        vitals: [
          { label: 'Sales', value: 'Falling -20%', tone: 'bad' },
          { label: 'Profit', value: 'Cash Burn', tone: 'bad' },
          { label: 'Debt', value: 'Climbing', tone: 'warn' },
        ],
        beforeSeries: [100, 96, 92, 88, 84, 80, 76, 72, 68, 64, 60, 58, 56, 52, 50, 48],
        afterSeries: [48, 44, 48, 54, 58, 50, 42, 36, 30, 28, 27, 26],
        returnPct: -46,
        revealedName: 'Intel',
        revealedTicker: 'INTC',
        openSymbol: 'INTC',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Catching up in advanced chip manufacturing takes years and massive cash. Market-share losses and factory costs weighed heavily on the stock.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'E-Commerce & Cloud Giant',
        background: [
          'Overbuilt delivery warehouses in 2021, temporarily squeezing retail profits.',
          'Its #1 cloud computing division remained wildly profitable and growing.',
        ],
        vitals: [
          { label: 'Sales', value: 'Cloud +27%', tone: 'good' },
          { label: 'Profit', value: 'Temp Dip', tone: 'warn' },
          { label: 'Scale', value: '#1 Leader', tone: 'good' },
        ],
        beforeSeries: [100, 96, 90, 86, 78, 72, 68, 74, 66, 62, 58, 55, 52, 50, 51, 50],
        afterSeries: [50, 56, 62, 70, 76, 74, 82, 88, 92, 95, 96, 98],
        returnPct: 96,
        revealedName: 'Amazon',
        revealedTicker: 'AMZN',
        openSymbol: 'AMZN',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'The warehouse overbuild was temporary. Once delivery routes were streamlined and cloud/advertising kept growing, profits rebounded and the stock nearly doubled.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Global Video Streaming',
        background: [
          'Stock crashed 70% after reporting its first subscriber dip in a decade.',
          'Still deeply profitable with 220M paying homes, launching an ad tier & password rules.',
        ],
        vitals: [
          { label: 'Users', value: '220M Paid', tone: 'good' },
          { label: 'Profit', value: '18% Margin', tone: 'good' },
          { label: 'Cash', value: 'Turning Positive', tone: 'good' },
        ],
        beforeSeries: [100, 94, 82, 68, 56, 48, 36, 32, 30, 29, 31, 30, 32, 33, 34, 34],
        afterSeries: [34, 42, 48, 54, 62, 68, 74, 80, 88, 94, 98, 100],
        returnPct: 195,
        revealedName: 'Netflix',
        revealedTicker: 'NFLX',
        openSymbol: 'NFLX',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Paid sharing and the cheaper ad plan brought millions of new paying subscribers while rivals bled cash. Profits surged and the stock nearly tripled.',
      },
    ],
  },
  {
    id: 'q1-crypto-2022-storm',
    caseNum: 5,
    title: '2022 Crypto Storm',
    eraLabel: '2022 Crypto Winter',
    horizonLabel: 'Next 24 months',
    prompt:
      'Crypto prices are down 70%+. Separate durable networks from yield schemes and thin-liquidity hype traps.',
    keyLesson:
      'If a project promises "guaranteed" 20% yields or relies on thin-pool hype, walk away. In crypto, deep liquidity and battle-tested networks survive winters.',
    options: [
      {
        letter: 'A',
        codename: 'Token A',
        sector: 'Algorithmic "20% Yield" Coin',
        background: [
          'Promised a "safe, guaranteed" 20% yearly interest payout to attract billions.',
          'Relied on a fragile two-token minting loop instead of real cash reserves.',
        ],
        vitals: [
          { label: 'Yield', value: '20% "Fixed"', tone: 'bad' },
          { label: 'Backing', value: 'Circular Loop', tone: 'bad' },
          { label: 'Risk', value: 'Death Spiral', tone: 'bad' },
        ],
        beforeSeries: [34, 42, 54, 68, 74, 62, 78, 92, 104, 96, 88, 82, 76, 72, 68, 64],
        afterSeries: [64, 40, 12, 2, 0.4, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
        returnPct: -99,
        revealedName: 'Terra / LUNA (2022)',
        revealedTicker: 'LUNA',
        outcomeTag: 'Crash',
        whyItHappened:
          'When big withdrawals hit, the algorithmic peg broke and triggered a death spiral that minted trillions of tokens, wiping out $40B in days.',
      },
      {
        letter: 'B',
        codename: 'Token B',
        sector: 'Largest Digital Network',
        background: [
          'Fixed 21M supply, deepest global liquidity, and 13+ years of nonstop uptime.',
          'Crashed from $69K to ~$16.5K after leveraged funds blew up — network kept running normally.',
        ],
        vitals: [
          { label: 'Liquidity', value: 'Deepest #1', tone: 'good' },
          { label: 'Supply', value: 'Capped 21M', tone: 'good' },
          { label: 'Track Record', value: '13+ Years', tone: 'good' },
        ],
        beforeSeries: [100, 92, 82, 74, 68, 60, 48, 42, 38, 36, 34, 30, 28, 26, 25, 25],
        afterSeries: [25, 34, 42, 46, 44, 52, 64, 78, 86, 90, 94, 98],
        returnPct: 290,
        revealedName: 'Bitcoin',
        revealedTicker: 'BTC',
        openSymbol: 'BTCUSDT',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'The crash was caused by bankrupt lenders, not a flaw in Bitcoin itself. Once forced selling ended and spot ETFs arrived, it recovered to new all-time highs.',
      },
      {
        letter: 'C',
        codename: 'Token C',
        sector: 'Viral 1-Week Meme Token',
        background: [
          'Trending on social media after jumping +600% in four days.',
          'Only $28K of pool liquidity backs a $40M headline valuation.',
        ],
        vitals: [
          { label: 'Hype', value: 'Trending #1', tone: 'warn' },
          { label: 'Pool Cash', value: 'Tiny ($28K)', tone: 'bad' },
          { label: 'Insiders', value: 'Top 5 Hold 45%', tone: 'bad' },
        ],
        beforeSeries: [12, 14, 15, 18, 22, 30, 44, 62, 84, 100, 92, 86, 94, 88, 80, 76],
        afterSeries: [76, 48, 30, 20, 14, 11, 9, 8, 7, 6.5, 6.2, 6],
        returnPct: -92,
        revealedName: 'Thin-Pool Hype Meme Coin',
        revealedTicker: 'MEME',
        outcomeTag: 'Crash',
        whyItHappened:
          'With tiny pool liquidity and concentrated early wallets, a handful of insider sells drained the pool and crashed the price over 90%.',
      },
      {
        letter: 'D',
        codename: 'Token D',
        sector: 'Smart-Contract Ecosystem',
        background: [
          'Powers the majority of decentralized apps, stablecoins, and developer tools.',
          'Just completed a major upgrade cutting energy use by 99% and slowing new token supply.',
        ],
        vitals: [
          { label: 'Liquidity', value: 'Deep #2', tone: 'good' },
          { label: 'Developers', value: 'Largest Base', tone: 'good' },
          { label: 'Activity', value: 'High Daily', tone: 'good' },
        ],
        beforeSeries: [100, 90, 80, 72, 64, 52, 40, 34, 38, 36, 32, 30, 28, 27, 26, 26],
        afterSeries: [26, 36, 42, 40, 44, 50, 56, 66, 64, 68, 70, 72],
        returnPct: 175,
        revealedName: 'Ethereum',
        revealedTicker: 'ETH',
        openSymbol: 'ETHUSDT',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Strong developer activity, deep liquidity, and surviving the 2022 deleveraging allowed it to rebound steadily alongside the broader crypto recovery.',
      },
    ],
  },
]

/* ============================================================================
 * QUIZ 2 — REAL DIPS VS. FALLING KNIVES (5 Cases)
 * ============================================================================ */
const QUIZ_2_CASES: QuizSet['cases'] = [
  {
    id: 'q2-ev-auto-wave',
    caseNum: 1,
    title: 'The 2020–2022 EV & Auto Wave',
    eraLabel: 'Mid-2020 · Electric Car Craze',
    horizonLabel: 'Next 24 months',
    prompt:
      'Every electric-vehicle pitch is booming. Separate actual car factories making real profits from hype presentations.',
    keyLesson:
      'Delivering real cars at scale is brutally hard. Always check if a hyped startup actually builds products and earns revenue — never buy a glossy slideshow.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Pre-Revenue Electric Truck Startup',
        background: [
          'Valued at $25B+ on splashy prototype videos before shipping a single commercial truck.',
          'Zero meaningful sales and heavy cash burn with investigations brewing.',
        ],
        vitals: [
          { label: 'Sales', value: 'Near Zero', tone: 'bad' },
          { label: 'Profit', value: 'Burning Cash', tone: 'bad' },
          { label: 'Product', value: 'Prototype Only', tone: 'bad' },
        ],
        beforeSeries: [18, 20, 24, 38, 65, 96, 120, 108, 92, 84, 78, 72, 68, 64, 60, 56],
        afterSeries: [56, 38, 28, 22, 16, 12, 9, 7, 5, 4, 3, 2.5],
        returnPct: -95,
        revealedName: 'Nikola Corp.',
        revealedTicker: 'NKLA',
        outcomeTag: 'Crash',
        whyItHappened:
          'Its famous demo truck turned out to have been rolled downhill without a working engine. With no real factory revenue, the stock collapsed over 95%.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Scaled Electric Car Leader',
        background: [
          'Already delivering hundreds of thousands of EVs per year with its own charging network.',
          'Just achieved four straight profitable quarters as new factories ramped up.',
        ],
        vitals: [
          { label: 'Sales', value: 'Deliveries +50%', tone: 'good' },
          { label: 'Profit', value: 'Turning Profitable', tone: 'good' },
          { label: 'Cash', value: 'Growing Fast', tone: 'good' },
        ],
        beforeSeries: [24, 28, 34, 30, 42, 48, 54, 60, 68, 72, 78, 82, 86, 90, 94, 100],
        afterSeries: [100, 130, 168, 195, 220, 245, 285, 310, 265, 240, 268, 280],
        returnPct: 180,
        revealedName: 'Tesla',
        revealedTicker: 'TSLA',
        openSymbol: 'TSLA',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Mass production scaled smoothly across US and China factories, multiplying operating profits while smaller EV rivals struggled to survive.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Global Hybrid & Auto Giant',
        background: [
          'Sells ~10 million reliable gas & hybrid vehicles worldwide every year.',
          'Steady profits and conservative balance sheet, though slower growth than pure EVs.',
        ],
        vitals: [
          { label: 'Sales', value: 'Massive Scale', tone: 'good' },
          { label: 'Profit', value: 'Steady 8–10%', tone: 'good' },
          { label: 'Cash', value: 'Strong', tone: 'good' },
        ],
        beforeSeries: [82, 84, 80, 74, 78, 82, 84, 86, 88, 90, 92, 91, 94, 96, 98, 100],
        afterSeries: [100, 104, 108, 114, 118, 124, 128, 122, 118, 120, 124, 128],
        returnPct: 28,
        revealedName: 'Toyota Motor',
        revealedTicker: 'TM',
        openSymbol: 'TM',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Hybrid demand stayed remarkably strong worldwide, giving steady profits and calm returns without the wild boom-bust crashes of speculative startups.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Luxury EV Cash-Burner',
        background: [
          'Built sleek luxury electric sedans, but loses over $100,000 per car sold.',
          'Repeatedly sells new shares to raise cash while production targets get cut.',
        ],
        vitals: [
          { label: 'Sales', value: 'Tiny Volume', tone: 'warn' },
          { label: 'Profit', value: 'Deep Cash Burn', tone: 'bad' },
          { label: 'Dilution', value: 'Heavy', tone: 'bad' },
        ],
        beforeSeries: [45, 52, 68, 84, 100, 92, 86, 78, 74, 70, 68, 64, 60, 58, 56, 54],
        afterSeries: [54, 46, 38, 30, 24, 20, 16, 14, 12, 10, 9, 8.5],
        returnPct: -84,
        revealedName: 'Lucid Group',
        revealedTicker: 'LCID',
        openSymbol: 'LCID',
        outcomeTag: 'Crash',
        whyItHappened:
          'High manufacturing costs and tiny delivery volumes forced constant cash raises, diluting shareholders and driving the stock down over 80%.',
      },
    ],
  },
  {
    id: 'q2-chip-wars',
    caseNum: 2,
    title: 'Chip Wars: Turnaround vs. Giant',
    eraLabel: 'Late 2018 · Semiconductor Shift',
    horizonLabel: 'Next 36 months',
    prompt:
      'A fierce battle for PC and data-center chips is underway. Which chipmakers gained market share and who fell behind?',
    keyLesson:
      'In technology, falling behind on core product speed is dangerous even for famous giants. Watch who is winning share with faster, more efficient designs.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Legacy Chip Incumbent',
        background: [
          'Dominated PC and server chips for decades, but repeated factory delays slowed new chips.',
          'Still profitable today, yet losing its fastest cloud customers to nimble rivals.',
        ],
        vitals: [
          { label: 'Sales', value: 'Stalling', tone: 'warn' },
          { label: 'Product', value: 'Delayed Tech', tone: 'bad' },
          { label: 'Cash', value: 'Heavy CapEx', tone: 'warn' },
        ],
        beforeSeries: [72, 76, 80, 84, 88, 92, 96, 94, 90, 94, 98, 96, 92, 95, 97, 96],
        afterSeries: [96, 102, 108, 114, 98, 104, 112, 106, 94, 88, 84, 82],
        returnPct: -15,
        revealedName: 'Intel (2018–21)',
        revealedTicker: 'INTC',
        openSymbol: 'INTC',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Years of manufacturing delays let rivals ship faster, cooler server chips. While the chip industry boomed, its stock stagnated and eventually slid.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'World #1 Chip Foundry',
        background: [
          'Manufactures the world’s most advanced chips for Apple, NVIDIA, and nearly every tech giant.',
          'Leads the planet in cutting-edge chip factories with high margins and steady growth.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing +20%', tone: 'good' },
          { label: 'Profit', value: '38% Margin', tone: 'good' },
          { label: 'Moat', value: 'Unmatched', tone: 'good' },
        ],
        beforeSeries: [64, 68, 70, 74, 72, 76, 80, 82, 85, 84, 88, 90, 92, 95, 97, 100],
        afterSeries: [100, 114, 130, 148, 175, 210, 238, 252, 245, 260, 272, 285],
        returnPct: 185,
        revealedName: 'TSMC',
        revealedTicker: 'TSM',
        openSymbol: 'TSM',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Because virtually every leading chip designer needed its factories, TSMC became the indispensable backbone of global tech and nearly tripled.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Underdog Chip Designer',
        background: [
          'Nearly bankrupt years earlier, now launching faster server and laptop chips under a new CEO.',
          'Outsources factories to the #1 foundry so it can focus 100% on winning designs.',
        ],
        vitals: [
          { label: 'Sales', value: 'Surging +35%', tone: 'good' },
          { label: 'Profit', value: 'Expanding Fast', tone: 'good' },
          { label: 'Debt', value: 'Shrinking Fast', tone: 'good' },
        ],
        beforeSeries: [32, 36, 40, 44, 48, 56, 68, 82, 74, 66, 70, 76, 82, 88, 94, 100],
        afterSeries: [100, 128, 165, 215, 270, 320, 355, 390, 420, 465, 510, 540],
        returnPct: 440,
        revealedName: 'AMD',
        revealedTicker: 'AMD',
        openSymbol: 'AMD',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Its new chip architecture leaped ahead of its much larger rival, taking huge data-center and PC share and turning a former underdog into a 5× winner.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Boom-Bust Memory Chips',
        background: [
          'Sells commodity RAM memory chips where prices swing wildly with supply gluts.',
          'Profits look amazing at cycle peaks, then plunge when rival factories flood supply.',
        ],
        vitals: [
          { label: 'Sales', value: 'Cyclical Swings', tone: 'warn' },
          { label: 'Profit', value: 'Unpredictable', tone: 'warn' },
          { label: 'Pricing', value: 'Commodity', tone: 'warn' },
        ],
        beforeSeries: [62, 70, 82, 94, 106, 112, 98, 88, 76, 72, 68, 74, 70, 68, 66, 64],
        afterSeries: [64, 70, 66, 76, 82, 90, 86, 78, 84, 88, 92, 96],
        returnPct: 50,
        revealedName: 'Micron Technology',
        revealedTicker: 'MU',
        openSymbol: 'MU',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Memory makers do fine over long cycles, but brutal oversupply swings make them far choppier than companies with unique, hard-to-copy chip designs.',
      },
    ],
  },
  {
    id: 'q2-indian-banking-retail',
    caseNum: 3,
    title: 'Indian Banking & Debt Cycles',
    eraLabel: 'Historical India · Quality vs. Debt',
    horizonLabel: 'Next 36 months',
    prompt:
      'Four major Indian businesses — spot the disciplined lenders and steer clear of crushing debt loads.',
    keyLesson:
      'In banking and capital-heavy industries, boring discipline beats flashy growth. Low bad loans and strong cash cushions protect investors when times get tough.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Consumer Finance & EMI Leader',
        background: [
          'Dominates instant point-of-sale financing across hundreds of Indian cities.',
          'Uses strict data screening to keep defaults low while growing loans 25–30% yearly.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing +28%', tone: 'good' },
          { label: 'Profit', value: 'High ROE 22%', tone: 'good' },
          { label: 'Bad Loans', value: 'Very Low', tone: 'good' },
        ],
        beforeSeries: [46, 50, 54, 58, 62, 66, 70, 74, 78, 82, 86, 88, 92, 94, 98, 100],
        afterSeries: [100, 118, 134, 156, 178, 195, 212, 224, 238, 246, 254, 265],
        returnPct: 165,
        revealedName: 'Bajaj Finance',
        revealedTicker: 'BAJFINANCE.NS',
        openSymbol: 'BAJFINANCE.NS',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Fast, disciplined consumer lending paired with tight credit quality compounded profits year after year across India’s growing middle class.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Debt-Heavy Mobile Carrier',
        background: [
          'Lost millions of subscribers after a fierce price war slashed mobile data rates.',
          'Carries massive government spectrum debt while posting steep quarterly losses.',
        ],
        vitals: [
          { label: 'Users', value: 'Shrinking', tone: 'bad' },
          { label: 'Profit', value: 'Heavy Losses', tone: 'bad' },
          { label: 'Debt', value: 'Crushing', tone: 'bad' },
        ],
        beforeSeries: [100, 92, 84, 76, 68, 60, 52, 46, 40, 34, 30, 26, 24, 22, 20, 18],
        afterSeries: [18, 16, 14, 15, 12, 10, 9, 8.5, 8, 7.5, 7, 6.8],
        returnPct: -62,
        revealedName: 'Vodafone Idea',
        revealedTicker: 'IDEA.NS',
        openSymbol: 'IDEA.NS',
        outcomeTag: 'Crash',
        whyItHappened:
          'Massive debt plus constant subscriber losses left it unable to match rivals’ 5G investments, trapping the stock in a long multi-year decline.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Flagship Private Bank',
        background: [
          'India’s largest private bank known for conservative lending and sticky low-cost deposits.',
          'Survived multiple economic slowdowns with minimal bad loans.',
        ],
        vitals: [
          { label: 'Loans', value: 'Steady +16%', tone: 'good' },
          { label: 'Profit', value: 'Consistent', tone: 'good' },
          { label: 'Bad Loans', value: 'Ultra Low', tone: 'good' },
        ],
        beforeSeries: [64, 68, 70, 72, 76, 78, 82, 84, 86, 88, 90, 92, 94, 96, 98, 100],
        afterSeries: [100, 106, 112, 118, 124, 130, 136, 142, 148, 152, 156, 160],
        returnPct: 60,
        revealedName: 'HDFC Bank',
        revealedTicker: 'HDFCBANK.NS',
        openSymbol: 'HDFCBANK.NS',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Clean underwriting and a deep retail deposit franchise produced dependable earnings compounding with far less downside stress.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Struggling Budget Airline',
        background: [
          'Airlines face volatile fuel costs, razor-thin margins, and heavy aircraft lease debt.',
          'Grounded planes and cash shortfalls forced repeated emergency rescue talks.',
        ],
        vitals: [
          { label: 'Sales', value: 'Volatile', tone: 'warn' },
          { label: 'Profit', value: 'Deep Losses', tone: 'bad' },
          { label: 'Debt', value: 'Severe', tone: 'bad' },
        ],
        beforeSeries: [100, 94, 88, 84, 78, 72, 66, 60, 56, 52, 48, 44, 42, 38, 36, 34],
        afterSeries: [34, 30, 26, 22, 20, 18, 16, 15, 14, 13, 12.5, 12],
        returnPct: -65,
        revealedName: 'Cash-Strapped Carrier (SpiceJet Era)',
        revealedTicker: 'AIRLINE',
        outcomeTag: 'Crash',
        whyItHappened:
          'Thin margins leave zero cushion when fuel prices rise or fleets get grounded. High debt quickly turns operational hiccups into permanent value destruction.',
      },
    ],
  },
  {
    id: 'q2-ecommerce-payments',
    caseNum: 4,
    title: 'E-Commerce & Payments Shakeout',
    eraLabel: 'Late 2022 · Fintech Reset',
    horizonLabel: 'Next 24 months',
    prompt:
      'Fintech stocks just got crushed 60–85%. Which payment & commerce platforms bounced back strongest?',
    keyLesson:
      'Toll-booth networks and software platforms that cut bloated costs recover cleanly. Lenders facing rising defaults and fierce competition stay stuck.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Global Card Payment Network',
        background: [
          'Collects a tiny fee on billions of everyday card swipes without taking loan default risk.',
          'Operating margins above 60% — one of the highest-margin toll booths on Earth.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing +12%', tone: 'good' },
          { label: 'Profit', value: '60%+ Margin', tone: 'good' },
          { label: 'Cash', value: 'Fortress', tone: 'good' },
        ],
        beforeSeries: [96, 100, 98, 94, 92, 95, 90, 88, 92, 96, 94, 90, 88, 91, 94, 96],
        afterSeries: [96, 102, 108, 112, 118, 122, 128, 134, 138, 140, 142, 146],
        returnPct: 52,
        revealedName: 'Visa',
        revealedTicker: 'V',
        openSymbol: 'V',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Travel and everyday card spending kept rising worldwide. With zero credit-default exposure and 60%+ margins, Visa compounded calmly.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Legacy Online Checkout Wallet',
        background: [
          'Early online payment pioneer now losing checkout buttons to Apple Pay and rivals.',
          'Still profitable, but user growth stalled and profit margins slowly compressed.',
        ],
        vitals: [
          { label: 'Sales', value: 'Slowing +7%', tone: 'warn' },
          { label: 'Profit', value: 'Squeezed', tone: 'warn' },
          { label: 'Moat', value: 'Eroding', tone: 'bad' },
        ],
        beforeSeries: [100, 92, 84, 72, 64, 58, 52, 48, 44, 40, 38, 36, 34, 32, 30, 30],
        afterSeries: [30, 32, 28, 26, 24, 22, 24, 25, 24, 26, 28, 29],
        returnPct: -3,
        revealedName: 'PayPal',
        revealedTicker: 'PYPL',
        openSymbol: 'PYPL',
        outcomeTag: 'Flat',
        whyItHappened:
          'Even though it looked cheap after falling 75%, fierce checkout competition kept growth sluggish, leaving the stock mostly flat for two years.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Online Store Software Platform',
        background: [
          'Powers millions of independent online stores worldwide via sticky monthly subscriptions.',
          'Sold off its money-losing warehouse experiment to refocus on high-margin software.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing +24%', tone: 'good' },
          { label: 'Profit', value: 'Costs Cut Fast', tone: 'good' },
          { label: 'Cash', value: 'Strong', tone: 'good' },
        ],
        beforeSeries: [100, 90, 78, 66, 56, 48, 42, 36, 32, 28, 26, 24, 23, 24, 25, 26],
        afterSeries: [26, 34, 40, 44, 48, 46, 54, 60, 58, 62, 66, 70],
        returnPct: 169,
        revealedName: 'Shopify',
        revealedTicker: 'SHOP',
        openSymbol: 'SHOP',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Exiting expensive logistics immediately restored strong free cash flow while merchant sales kept growing 20%+, fueling a huge rebound.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Unprofitable "Split-Pay" Lender',
        background: [
          'Grew rapidly during zero-interest-rate shopping sprees by offering installment loans.',
          'Rising interest rates made funding loans far pricier while losses piled up.',
        ],
        vitals: [
          { label: 'Sales', value: 'Cooling', tone: 'warn' },
          { label: 'Profit', value: 'Heavy Losses', tone: 'bad' },
          { label: 'Rates', value: 'Funding Squeeze', tone: 'bad' },
        ],
        beforeSeries: [100, 94, 86, 76, 66, 54, 44, 38, 32, 28, 24, 22, 20, 18, 17, 16],
        afterSeries: [16, 14, 12, 11, 10, 11, 12, 11, 10, 9.5, 9, 9],
        returnPct: -44,
        revealedName: 'High-Burn BNPL Lender',
        revealedTicker: 'BNPL',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'When borrowing costs jumped, thin lending margins turned deeply negative. Unprofitable finance models struggle whenever interest rates stay elevated.',
      },
    ],
  },
  {
    id: 'q2-energy-commodities',
    caseNum: 5,
    title: 'Energy & Commodity Swings',
    eraLabel: 'Late 2020 · Energy Crash',
    horizonLabel: 'Next 24 months',
    prompt:
      'Oil and energy stocks just suffered a historic slump. Which businesses survived and thrived as the world reopened?',
    keyLesson:
      'Commodity booms reward low-debt giants with diverse cash flows — over-leveraged drillers often go bust right before prices recover.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Over-Leveraged Shale Driller',
        background: [
          'Borrowed billions during earlier oil booms to drill expensive shale wells.',
          'When oil plunged in 2020, debt interest crushed cash flow and forced restructuring.',
        ],
        vitals: [
          { label: 'Sales', value: 'Collapsing', tone: 'bad' },
          { label: 'Profit', value: 'Deep Losses', tone: 'bad' },
          { label: 'Debt', value: 'Overloaded', tone: 'bad' },
        ],
        beforeSeries: [100, 92, 82, 70, 58, 46, 36, 30, 26, 22, 19, 17, 15, 14, 13, 12],
        afterSeries: [12, 9, 7, 5, 3, 2, 1.5, 1, 0.8, 0.6, 0.5, 0.5],
        returnPct: -96,
        revealedName: 'Debt-Heavy Shale Driller (Chesapeake Era)',
        revealedTicker: 'SHALE',
        outcomeTag: 'Crash',
        whyItHappened:
          'Even though oil prices eventually rebounded, crippling debt forced bankruptcy before shareholders could ever benefit from the recovery.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Indian Energy, Telecom & Retail Giant',
        background: [
          'Paired steady oil-refining cash flow with India’s #1 telecom and retail networks.',
          'Raised massive global investor cash to become net-debt-free during the downturn.',
        ],
        vitals: [
          { label: 'Sales', value: 'Diversified', tone: 'good' },
          { label: 'Profit', value: 'Resilient', tone: 'good' },
          { label: 'Debt', value: 'Slashed to Zero', tone: 'good' },
        ],
        beforeSeries: [64, 68, 72, 66, 58, 64, 72, 80, 86, 92, 98, 96, 94, 98, 100, 100],
        afterSeries: [100, 104, 110, 116, 122, 128, 134, 132, 138, 142, 146, 150],
        returnPct: 50,
        revealedName: 'Reliance Industries',
        revealedTicker: 'RELIANCE.NS',
        openSymbol: 'RELIANCE.NS',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Diversifying into consumer telecom and retail while wiping out net debt insulated earnings and drove steady multi-year growth.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Fading Thermal Coal Miner',
        background: [
          'Dependent on aging coal power plants being steadily retired across major grids.',
          'High fixed mine maintenance costs and shrinking institutional financing.',
        ],
        vitals: [
          { label: 'Sales', value: 'Long-Term Slide', tone: 'bad' },
          { label: 'Profit', value: 'Erratic', tone: 'bad' },
          { label: 'Debt', value: 'High', tone: 'bad' },
        ],
        beforeSeries: [100, 94, 88, 82, 76, 70, 64, 60, 56, 52, 48, 46, 44, 42, 40, 38],
        afterSeries: [38, 34, 32, 36, 30, 28, 26, 25, 24, 23, 22, 21],
        returnPct: -45,
        revealedName: 'Declining Coal Producer',
        revealedTicker: 'COAL',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Structural industry decline and heavy liabilities made every brief commodity bounce fade into lower lows.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Global Integrated Oil Supermajor',
        background: [
          'Massive scale across global oil, gas, and refining — stock hit a 20-year low in 2020.',
          'Protected its balance sheet and cut drilling costs aggressively right before reopening.',
        ],
        vitals: [
          { label: 'Scale', value: 'Global #1 Tier', tone: 'good' },
          { label: 'Costs', value: 'Cut Sharply', tone: 'good' },
          { label: 'Dividend', value: 'Strong Cash', tone: 'good' },
        ],
        beforeSeries: [100, 96, 92, 84, 70, 62, 66, 60, 56, 52, 48, 46, 44, 46, 48, 48],
        afterSeries: [48, 62, 70, 74, 86, 98, 108, 114, 122, 128, 134, 138],
        returnPct: 187,
        revealedName: 'ExxonMobil',
        revealedTicker: 'XOM',
        openSymbol: 'XOM',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'When global travel roared back and energy supply tightened, disciplined cost structure turned into record cash flow and nearly tripled the stock.',
      },
    ],
  },
]

/* ============================================================================
 * QUIZ 3 — MARKET CYCLES & TOUGH CALLS (5 Cases)
 * ============================================================================ */
const QUIZ_3_CASES: QuizSet['cases'] = [
  {
    id: 'q3-ai-infra-boom',
    caseNum: 1,
    title: 'The 2023–2024 AI Infrastructure Boom',
    eraLabel: 'Mid-2023 · AI Gold Rush',
    horizonLabel: 'Next 18 months',
    prompt:
      'Every company suddenly put "AI" in its press releases. Separate the real infrastructure winners from empty buzzword hype.',
    keyLesson:
      'In every gold rush, the companies selling essential picks and shovels with real profit margins outperform empty hype wrappers.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Buzzword "AI" Software Wrapper',
        background: [
          'Rebranded its ticker and website around AI, tripling on retail buzz.',
          'Revenue barely grew while heavy operating losses continued every quarter.',
        ],
        vitals: [
          { label: 'Sales', value: 'Slow +8%', tone: 'warn' },
          { label: 'Profit', value: 'Deep Losses', tone: 'bad' },
          { label: 'Hype', value: 'Extreme', tone: 'bad' },
        ],
        beforeSeries: [32, 36, 44, 58, 76, 94, 112, 100, 92, 108, 104, 96, 92, 96, 98, 100],
        afterSeries: [100, 84, 72, 66, 70, 58, 52, 48, 44, 42, 40, 38],
        returnPct: -62,
        revealedName: 'Hype-Driven AI Software Play (C3.ai Era)',
        revealedTicker: 'AI',
        openSymbol: 'AI',
        outcomeTag: 'Crash',
        whyItHappened:
          'Buzzwords sparked a short squeeze, but slow real sales and persistent losses couldn’t justify the hype valuation once excitement cooled.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Custom AI Chips & Networking',
        background: [
          'Builds custom AI accelerators and high-speed data-center switches for cloud giants.',
          'Generates massive free cash flow with disciplined acquisitions and rising dividends.',
        ],
        vitals: [
          { label: 'Sales', value: 'AI Chips Surging', tone: 'good' },
          { label: 'Profit', value: '35%+ Cash Flow', tone: 'good' },
          { label: 'Moat', value: 'Deep Switching', tone: 'good' },
        ],
        beforeSeries: [58, 60, 62, 66, 68, 72, 74, 78, 80, 84, 86, 88, 92, 94, 98, 100],
        afterSeries: [100, 112, 126, 144, 162, 178, 195, 212, 224, 232, 240, 248],
        returnPct: 148,
        revealedName: 'Broadcom',
        revealedTicker: 'AVGO',
        openSymbol: 'AVGO',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Big cloud companies needed high-speed networking and custom AI silicon — delivering explosive real orders on top of a rock-solid cash machine.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Stagnating Legacy IT Consulting',
        background: [
          'Relies on traditional hourly IT staffing while clients tighten old software budgets.',
          'Flat sales and modest margins with little direct AI hardware tailwind.',
        ],
        vitals: [
          { label: 'Sales', value: 'Flat +1%', tone: 'warn' },
          { label: 'Profit', value: 'Modest', tone: 'warn' },
          { label: 'Growth', value: 'Slowing', tone: 'bad' },
        ],
        beforeSeries: [98, 96, 94, 92, 90, 92, 94, 92, 90, 88, 90, 91, 90, 89, 90, 90],
        afterSeries: [90, 88, 86, 88, 90, 87, 85, 86, 88, 87, 86, 85],
        returnPct: -6,
        revealedName: 'Legacy IT Outsourcer',
        revealedTicker: 'IT',
        outcomeTag: 'Flat',
        whyItHappened:
          'Without accelerating demand or margin expansion, the business merely treaded water while AI infrastructure leaders surged ahead.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'AI Data-Center GPU Leader',
        background: [
          'Owns ~85% market share in AI training chips plus the software ecosystem developers rely on.',
          'Data-center revenue just jumped +170% year-over-year with 70%+ gross margins.',
        ],
        vitals: [
          { label: 'Sales', value: 'Exploding +170%', tone: 'good' },
          { label: 'Profit', value: '50%+ Net Margin', tone: 'good' },
          { label: 'Moat', value: 'Hardware + Code', tone: 'good' },
        ],
        beforeSeries: [38, 42, 48, 52, 58, 64, 70, 76, 82, 86, 90, 92, 95, 97, 98, 100],
        afterSeries: [100, 118, 136, 168, 205, 240, 275, 290, 270, 305, 325, 342],
        returnPct: 242,
        revealedName: 'NVIDIA',
        revealedTicker: 'NVDA',
        openSymbol: 'NVDA',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Real earnings growth kept outrunning even optimistic forecasts. Because profits grew even faster than the stock price, it kept climbing to new records.',
      },
    ],
  },
  {
    id: 'q3-rising-rates-2023',
    caseNum: 2,
    title: 'The Rising Interest Rates Test',
    eraLabel: 'Early 2023 · Fast Rate Hikes',
    horizonLabel: 'Next 18 months',
    prompt:
      'Interest rates jumped from 0% to 5% in a single year. Which businesses stayed rock-solid and which cracked under pressure?',
    keyLesson:
      'When interest rates jump fast, weak balance sheets break first. Cash-rich businesses with fiercely loyal customers sail right through rate hikes.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Membership Warehouse Club',
        background: [
          'Charges annual membership fees with a 92%+ renewal rate and sells essentials at tiny markups.',
          'When inflation rises, budget-conscious shoppers flock here even more.',
        ],
        vitals: [
          { label: 'Renewal', value: '92%+ Loyal', tone: 'good' },
          { label: 'Profit', value: 'Rock Steady', tone: 'good' },
          { label: 'Cash', value: 'More Cash Than Debt', tone: 'good' },
        ],
        beforeSeries: [82, 86, 88, 92, 90, 86, 90, 94, 92, 96, 94, 96, 98, 97, 99, 100],
        afterSeries: [100, 108, 116, 124, 134, 146, 156, 166, 174, 180, 184, 188],
        returnPct: 88,
        revealedName: 'Costco Wholesale',
        revealedTicker: 'COST',
        openSymbol: 'COST',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Inflation drove even more traffic to its low-priced bulk aisles. Predictable membership fees and zero debt stress powered an 88% climb.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Startup-Focused Regional Bank',
        background: [
          'Held huge uninsured tech startup deposits invested in long-term fixed-rate bonds.',
          'Rapid rate hikes caused massive hidden losses on those bonds as startups withdrew cash.',
        ],
        vitals: [
          { label: 'Deposits', value: 'Uninsured 90%', tone: 'bad' },
          { label: 'Bonds', value: 'Deep Paper Loss', tone: 'bad' },
          { label: 'Risk', value: 'Bank Run', tone: 'bad' },
        ],
        beforeSeries: [100, 94, 88, 82, 76, 70, 64, 58, 52, 48, 44, 42, 40, 38, 36, 34],
        afterSeries: [34, 14, 2, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
        returnPct: -99,
        revealedName: 'Silicon Valley Bank (SVB)',
        revealedTicker: 'SIVBQ',
        outcomeTag: 'Crash',
        whyItHappened:
          'A classic asset-liability mismatch: when depositors panicked and pulled cash in 48 hours, forced bond sales wiped out its equity and regulators seized the bank.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Consumer Tech Ecosystem',
        background: [
          'Sits on tens of billions in net cash — higher interest rates actually EARN it more interest.',
          'Over 2 billion active devices fuel sticky recurring app and cloud revenue.',
        ],
        vitals: [
          { label: 'Sales', value: 'Services +14%', tone: 'good' },
          { label: 'Profit', value: '25%+ Margin', tone: 'good' },
          { label: 'Cash', value: 'Fortress', tone: 'good' },
        ],
        beforeSeries: [96, 92, 88, 84, 88, 92, 96, 90, 86, 82, 84, 88, 92, 94, 98, 100],
        afterSeries: [100, 108, 114, 120, 116, 124, 122, 130, 138, 144, 148, 152],
        returnPct: 52,
        revealedName: 'Apple',
        revealedTicker: 'AAPL',
        openSymbol: 'AAPL',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'With massive cash reserves and high-margin recurring services, higher interest rates barely dented its business while steady buybacks lifted the stock.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Downtown Office Landlord (REIT)',
        background: [
          'Owns older city office towers with rising empty floors due to remote work.',
          'Billions in floating-rate mortgages must be refinanced at much higher interest rates.',
        ],
        vitals: [
          { label: 'Occupancy', value: 'Falling', tone: 'bad' },
          { label: 'Profit', value: 'Interest Squeeze', tone: 'bad' },
          { label: 'Debt', value: 'Very Heavy', tone: 'bad' },
        ],
        beforeSeries: [100, 96, 92, 88, 82, 76, 72, 68, 64, 60, 56, 54, 52, 50, 48, 46],
        afterSeries: [46, 40, 36, 32, 30, 28, 26, 25, 24, 23, 22, 22],
        returnPct: -52,
        revealedName: 'Leveraged Office REIT',
        revealedTicker: 'OFFICE',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Falling rent checks combined with doubled mortgage refinancing costs slashed cash flow and forced dividend cuts.',
      },
    ],
  },
  {
    id: 'q3-brand-comebacks',
    caseNum: 3,
    title: 'Consumer Brand Comebacks',
    eraLabel: 'Historical Retail · Turnaround Test',
    horizonLabel: 'Next 24 months',
    prompt:
      'Consumer brands go in and out of fashion. Spot the genuine operational comeback vs. fading mall chains.',
    keyLesson:
      'A beloved brand fixing an operational problem can rebound fiercely. When shoppers simply stop caring about the product, cheap valuations stay cheap.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Fast-Casual Restaurant Chain',
        background: [
          'Stock dropped 50% after a food-safety scare hurt store traffic temporarily.',
          'New leadership rebuilt food safety, launched digital pickup lanes, and kept zero debt.',
        ],
        vitals: [
          { label: 'Traffic', value: 'Rebounding Fast', tone: 'good' },
          { label: 'Profit', value: 'Store Margins Up', tone: 'good' },
          { label: 'Debt', value: 'Zero Debt', tone: 'good' },
        ],
        beforeSeries: [100, 94, 86, 78, 72, 64, 58, 54, 50, 48, 46, 48, 50, 52, 54, 56],
        afterSeries: [56, 68, 82, 96, 110, 122, 134, 146, 158, 168, 176, 184],
        returnPct: 228,
        revealedName: 'Chipotle Mexican Grill',
        revealedTicker: 'CMG',
        openSymbol: 'CMG',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Digital ordering and drive-thru pickup lanes doubled store efficiency while customers happily returned, turning the dip into a multi-year powerhouse.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Fading Athletic Apparel Brand',
        background: [
          'Once-hot gym gear brand crowded out by stronger running & lifestyle competitors.',
          'Discounting heavily in outlet malls, shrinking profit margins year after year.',
        ],
        vitals: [
          { label: 'Sales', value: 'Flat / Slipping', tone: 'bad' },
          { label: 'Profit', value: 'Heavy Discounts', tone: 'bad' },
          { label: 'Brand', value: 'Losing Heat', tone: 'bad' },
        ],
        beforeSeries: [100, 94, 88, 82, 76, 70, 66, 62, 58, 54, 52, 50, 48, 46, 44, 42],
        afterSeries: [42, 38, 36, 34, 32, 30, 28, 27, 26, 25, 24, 23],
        returnPct: -45,
        revealedName: 'Under Armour',
        revealedTicker: 'UAA',
        openSymbol: 'UAA',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Without standout new footwear hits, heavy outlet discounting eroded brand prestige and kept revenue stuck in reverse.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Global Sportswear Icon',
        background: [
          'World’s largest sneaker brand facing temporary inventory bloat and nimble running rivals.',
          'Still deeply profitable with iconic global distribution, working through a slow reset.',
        ],
        vitals: [
          { label: 'Sales', value: 'Slowing +2%', tone: 'warn' },
          { label: 'Profit', value: '12% Margin', tone: 'good' },
          { label: 'Cash', value: 'Healthy', tone: 'good' },
        ],
        beforeSeries: [100, 96, 92, 86, 82, 78, 80, 84, 82, 80, 78, 76, 78, 76, 75, 74],
        afterSeries: [74, 78, 76, 72, 74, 70, 68, 72, 74, 76, 78, 79],
        returnPct: 7,
        revealedName: 'Nike (Reset Phase)',
        revealedTicker: 'NKE',
        openSymbol: 'NKE',
        outcomeTag: 'Flat',
        whyItHappened:
          'Even iconic brands can stall for years when product innovation slows and wholesale partners pull back — steady survival, but modest stock returns.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Debt-Laden Mall Clothing Chain',
        background: [
          'Relied on shrinking suburban mall foot traffic with hundreds of expensive store leases.',
          'Falling store sales and high debt left zero cash to modernize online.',
        ],
        vitals: [
          { label: 'Sales', value: 'Falling -22%', tone: 'bad' },
          { label: 'Profit', value: 'Losing Money', tone: 'bad' },
          { label: 'Debt', value: 'Critical', tone: 'bad' },
        ],
        beforeSeries: [100, 92, 84, 76, 68, 60, 54, 48, 42, 38, 34, 30, 26, 24, 22, 20],
        afterSeries: [20, 16, 13, 10, 8, 6, 5, 4, 3, 2.5, 2, 1.8],
        returnPct: -91,
        revealedName: 'Declining Mall Retailer',
        revealedTicker: 'MALL',
        outcomeTag: 'Crash',
        whyItHappened:
          'Long-term mall leases combined with online competition and heavy debt created a classic shrinking-ice-cube collapse.',
      },
    ],
  },
  {
    id: 'q3-crypto-altcoins',
    caseNum: 4,
    title: 'Crypto Altcoin Comebacks vs. Traps',
    eraLabel: 'Early 2023 · Post-Crash Altcoins',
    horizonLabel: 'Next 18 months',
    prompt:
      'Altcoins are down 85–95% from 2021 highs. Which ecosystems actually had builders & real usage vs. empty hype?',
    keyLesson:
      'After a crypto crash, check developer activity, active users, and liquidity depth — NOT how high the token used to be in 2021.',
    options: [
      {
        letter: 'A',
        codename: 'Token A',
        sector: '2021 Virtual Land Metaverse Coin',
        background: [
          'Soared in 2021 on virtual real-estate hype, now down 90% with almost empty daily worlds.',
          'Monthly token unlocks keep adding new supply while active users stay tiny.',
        ],
        vitals: [
          { label: 'Users', value: 'Under 1,000/day', tone: 'bad' },
          { label: 'Unlocks', value: 'Heavy Supply', tone: 'bad' },
          { label: 'Hype', value: 'Faded', tone: 'bad' },
        ],
        beforeSeries: [100, 88, 76, 64, 52, 44, 36, 30, 26, 22, 20, 18, 17, 16, 15, 14],
        afterSeries: [14, 15, 13, 11, 10, 9.5, 9, 8.5, 8, 7.5, 7.2, 7],
        returnPct: -50,
        revealedName: 'Faded Metaverse Token',
        revealedTicker: 'META-C',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Being down 90% does not mean it has to bounce. Without real daily users, ongoing token unlocks steadily pushed price lower.',
      },
      {
        letter: 'B',
        codename: 'Token B',
        sector: 'High-Speed Layer-1 Blockchain',
        background: [
          'Crashed 95% after a major exchange sponsor collapsed, dropping to ~$10.',
          'Despite the panic, developers stayed loyal, fees stayed under a penny, and active apps surged.',
        ],
        vitals: [
          { label: 'Developers', value: 'Top 2 Active', tone: 'good' },
          { label: 'Speed', value: 'Sub-Cent Fees', tone: 'good' },
          { label: 'Activity', value: 'Surging Fast', tone: 'good' },
        ],
        beforeSeries: [100, 88, 76, 62, 50, 40, 34, 30, 28, 26, 24, 16, 12, 10, 11, 12],
        afterSeries: [12, 18, 22, 20, 26, 36, 54, 72, 96, 118, 132, 144],
        returnPct: 1100,
        revealedName: 'Solana',
        revealedTicker: 'SOL',
        openSymbol: 'SOLUSDT',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'The crash was tied to a bankrupt backer, not a dead network. Fast low-fee apps brought millions of users back, fueling one of crypto’s biggest rebounds.',
      },
      {
        letter: 'C',
        codename: 'Token C',
        sector: 'Blockchain Data Oracle Network',
        background: [
          'Supplies live price feeds to almost every major DeFi lending and trading protocol.',
          'Deep exchange liquidity and steady real-world bank pilot partnerships.',
        ],
        vitals: [
          { label: 'Usage', value: 'Industry Standard', tone: 'good' },
          { label: 'Liquidity', value: 'Deep Global', tone: 'good' },
          { label: 'Partners', value: 'Growing', tone: 'good' },
        ],
        beforeSeries: [100, 88, 76, 64, 54, 46, 40, 36, 34, 32, 30, 28, 28, 29, 30, 30],
        afterSeries: [30, 32, 34, 38, 46, 58, 64, 72, 68, 70, 74, 78],
        returnPct: 160,
        revealedName: 'Chainlink',
        revealedTicker: 'LINK',
        openSymbol: 'LINKUSDT',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'Essential infrastructure used across DeFi recovered cleanly as on-chain trading and institutional tokenization activity picked back up.',
      },
      {
        letter: 'D',
        codename: 'Token D',
        sector: 'Anonymous DEX Launch Pool',
        background: [
          'Launched yesterday with paid influencer tweets promising "100× by Friday."',
          'Unlocked liquidity pool with $19K cash backing a $15M market cap.',
        ],
        vitals: [
          { label: 'Pool Cash', value: 'Tiny ($19K)', tone: 'bad' },
          { label: 'Lock', value: 'Unlocked', tone: 'bad' },
          { label: 'Team', value: 'Anonymous', tone: 'bad' },
        ],
        beforeSeries: [14, 18, 26, 40, 62, 88, 100, 92, 96, 84, 78, 82, 74, 70, 66, 62],
        afterSeries: [62, 24, 6, 2, 1, 0.5, 0.4, 0.3, 0.2, 0.2, 0.2, 0.2],
        returnPct: -99,
        revealedName: 'Unlocked Rug-Pull DEX Pool',
        revealedTicker: 'RUG',
        outcomeTag: 'Crash',
        whyItHappened:
          'Unlocked shallow liquidity let insiders drain the pool within hours, leaving late buyers unable to sell at any meaningful price.',
      },
    ],
  },
  {
    id: 'q3-post-ipo-reality',
    caseNum: 5,
    title: 'Post-IPO Reality Check',
    eraLabel: '2022–2024 · Newly Public Tech',
    horizonLabel: 'Next 24 months',
    prompt:
      'Four famous newly public brands — spot which businesses actually crossed into real profitability vs. endless cash burn.',
    keyLesson:
      'The market forgives early startup losses ONLY when a company proves it can turn profitable at scale. Endless cash burn eventually catches up.',
    options: [
      {
        letter: 'A',
        codename: 'Company A',
        sector: 'Indian Food & Quick-Commerce App',
        background: [
          'Stock fell 65% after IPO on heavy losses, then management cut waste and grew quick delivery.',
          'Just flipped from deep losses to its first profitable quarters with surging orders.',
        ],
        vitals: [
          { label: 'Sales', value: 'Surging +55%', tone: 'good' },
          { label: 'Profit', value: 'Turned Positive', tone: 'good' },
          { label: 'Cash', value: 'Strong Reserve', tone: 'good' },
        ],
        beforeSeries: [100, 92, 82, 70, 60, 52, 46, 40, 36, 38, 42, 40, 38, 40, 42, 44],
        afterSeries: [44, 56, 68, 82, 96, 114, 128, 140, 152, 160, 168, 174],
        returnPct: 295,
        revealedName: 'Eternal (Zomato)',
        revealedTicker: 'ETERNAL.NS',
        openSymbol: 'ETERNAL.NS',
        outcomeTag: 'Big Winner',
        whyItHappened:
          'Turning profitable while rapid 10-minute commerce exploded completely changed investor perception, driving a massive post-IPO turnaround.',
      },
      {
        letter: 'B',
        codename: 'Company B',
        sector: 'Electric Adventure Truck Maker',
        background: [
          'Beloved electric SUVs, yet burning billions building factories and losing money on every vehicle.',
          'Constantly fighting high parts costs while raising debt to fund production.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing Base', tone: 'warn' },
          { label: 'Profit', value: 'Huge Cash Burn', tone: 'bad' },
          { label: 'Margins', value: 'Deeply Negative', tone: 'bad' },
        ],
        beforeSeries: [100, 88, 76, 62, 50, 42, 38, 34, 32, 30, 28, 26, 25, 24, 23, 22],
        afterSeries: [22, 20, 18, 22, 24, 19, 15, 13, 12, 11.5, 11, 11],
        returnPct: -50,
        revealedName: 'Rivian Automotive',
        revealedTicker: 'RIVN',
        openSymbol: 'RIVN',
        outcomeTag: 'Value Trap',
        whyItHappened:
          'Great vehicles alone aren’t enough when each truck costs far more to build than its sticker price. Persistent cash burn weighed heavily on shares.',
      },
      {
        letter: 'C',
        codename: 'Company C',
        sector: 'Global Travel Home Marketplace',
        background: [
          'Asset-light booking platform — owns zero hotels, takes a clean fee on every stay.',
          'Generates billions in free cash flow with 35%+ cash margins as global travel boomed.',
        ],
        vitals: [
          { label: 'Sales', value: 'Growing +18%', tone: 'good' },
          { label: 'Profit', value: '35% Free Cash', tone: 'good' },
          { label: 'Cash', value: '$10B+ Cushion', tone: 'good' },
        ],
        beforeSeries: [100, 94, 88, 84, 78, 74, 70, 66, 64, 62, 60, 58, 60, 62, 64, 66],
        afterSeries: [66, 74, 82, 86, 84, 92, 96, 100, 98, 102, 106, 110],
        returnPct: 67,
        revealedName: 'Airbnb',
        revealedTicker: 'ABNB',
        openSymbol: 'ABNB',
        outcomeTag: 'Steady Gain',
        whyItHappened:
          'An asset-light marketplace with huge free cash flow and global brand loyalty delivered strong profitability and a clean recovery.',
      },
      {
        letter: 'D',
        codename: 'Company D',
        sector: 'Shared Office Sub-Leasing Chain',
        background: [
          'Signed 15-year skyscraper leases and rented desks month-to-month with trendy lounges.',
          'When hybrid work emptied offices, fixed rent bills stayed due while revenue shrank.',
        ],
        vitals: [
          { label: 'Sales', value: 'Shrinking', tone: 'bad' },
          { label: 'Profit', value: 'Billions Lost', tone: 'bad' },
          { label: 'Leases', value: 'Crushing Fixed', tone: 'bad' },
        ],
        beforeSeries: [100, 90, 80, 72, 62, 54, 46, 40, 34, 30, 26, 22, 18, 15, 13, 12],
        afterSeries: [12, 8, 5, 3, 1.5, 0.8, 0.3, 0.1, 0.1, 0.1, 0.1, 0.1],
        returnPct: -99,
        revealedName: 'WeWork',
        revealedTicker: 'WEWKQ',
        outcomeTag: 'Crash',
        whyItHappened:
          'Borrowing long-term office obligations to sell short-term memberships broke completely in a remote-work world, ending in bankruptcy.',
      },
    ],
  },
]

export const QUIZ_SETS: QuizSet[] = [
  {
    id: 'quiz-1',
    shortTitle: 'Quiz 1',
    title: 'Classics & Hype Traps',
    subtitle: '2022 Tech Crash · Lockdown Peak · Indian Classics · Crypto Winter',
    cases: QUIZ_1_CASES,
  },
  {
    id: 'quiz-2',
    shortTitle: 'Quiz 2',
    title: 'Real Dips vs. Falling Knives',
    subtitle: 'EV Wave · Chip Wars · Indian Banking · Fintech & Energy Swings',
    cases: QUIZ_2_CASES,
  },
  {
    id: 'quiz-3',
    shortTitle: 'Quiz 3',
    title: 'Market Cycles & Tough Calls',
    subtitle: 'AI Infrastructure · Rate Hikes · Brand Comebacks · Post-IPO Reality',
    cases: QUIZ_3_CASES,
  },
]
