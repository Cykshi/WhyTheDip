import { canonicalHighlightSymbol } from './highlights'
import type {
  AssetType,
  ClosedPracticeTrade,
  PracticePosition,
  PracticeTradeMode,
  PracticeWalletState,
  ReasonTag,
} from '../types'

export function getPositionMode(
  pos: Pick<PracticePosition, 'mode' | 'boughtFromPastDate'>,
): PracticeTradeMode {
  if (pos.mode === 'time-machine' || pos.mode === 'live') return pos.mode
  return pos.boughtFromPastDate ? 'time-machine' : 'live'
}

export function getClosedTradeMode(
  trade: Pick<ClosedPracticeTrade, 'mode'>,
): PracticeTradeMode {
  return trade.mode === 'time-machine' ? 'time-machine' : 'live'
}

export const WALLET_STORAGE_KEY = 'whythedip_wallet_v1'
export const DEFAULT_USD_BALANCE = 1000
export const DEFAULT_INR_BALANCE = 50000

export interface PositionValuation {
  currentValue: number
  pnlAmount: number
  pnlPct: number
}

export function unixSecondsToIsoDate(unixSec?: number): string {
  const ms =
    typeof unixSec === 'number' && Number.isFinite(unixSec) && unixSec > 0
      ? unixSec * 1000
      : Date.now()
  return new Date(ms).toISOString().slice(0, 10)
}

export function formatIsoDateShort(isoDate?: string, includeYear = true): string {
  if (!isoDate) return 'Today'
  const parts = isoDate.split('-')
  if (parts.length !== 3) return isoDate
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])))
  if (Number.isNaN(d.getTime())) return isoDate
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  })
}

export function createInitialWallet(): PracticeWalletState {
  return {
    usdBalance: DEFAULT_USD_BALANCE,
    inrBalance: DEFAULT_INR_BALANCE,
    openPositions: [],
    closedTrades: [],
  }
}

function normalizePosition(raw: Partial<PracticePosition>): PracticePosition | null {
  if (!raw || typeof raw.symbol !== 'string' || !raw.symbol.trim()) return null
  const currency: '$' | '₹' =
    raw.currency === '₹' || raw.nativeCurrency === 'INR' ? '₹' : '$'
  const amount =
    typeof raw.investedAmount === 'number' && Number.isFinite(raw.investedAmount) && raw.investedAmount > 0
      ? raw.investedAmount
      : typeof raw.amount === 'number' && Number.isFinite(raw.amount) && raw.amount > 0
        ? raw.amount
        : 0
  const entryPrice =
    typeof raw.entryPrice === 'number' && Number.isFinite(raw.entryPrice) && raw.entryPrice > 0
      ? raw.entryPrice
      : 0
  if (amount <= 0 || entryPrice <= 0) return null

  const shares =
    typeof raw.shares === 'number' && Number.isFinite(raw.shares) && raw.shares > 0
      ? raw.shares
      : amount / entryPrice

  const openedAt =
    typeof raw.openedAt === 'number' && Number.isFinite(raw.openedAt)
      ? raw.openedAt
      : Date.now()
  const entryTime =
    typeof raw.entryTime === 'number' && Number.isFinite(raw.entryTime) && raw.entryTime > 0
      ? raw.entryTime
      : Math.floor(openedAt / 1000)

  const entryDate =
    typeof raw.entryDate === 'string' && raw.entryDate.length >= 8
      ? raw.entryDate
      : unixSecondsToIsoDate(entryTime)

  const canonicalSym = canonicalHighlightSymbol(raw.symbol)
  const inferredMode: PracticeTradeMode =
    raw.mode === 'time-machine' || raw.mode === 'live'
      ? raw.mode
      : raw.boughtFromPastDate
        ? 'time-machine'
        : 'live'

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    symbol: canonicalSym,
    displaySymbol: raw.displaySymbol || canonicalSym,
    name: raw.name || raw.displaySymbol || canonicalSym,
    currency,
    nativeCurrency: currency === '₹' ? 'INR' : 'USD',
    assetType: raw.assetType ?? 'US',
    amount: Number(amount.toFixed(2)),
    investedAmount: Number(amount.toFixed(2)),
    entryPrice,
    shares,
    entryTime,
    entryDate,
    boughtFromPastDate: inferredMode === 'time-machine',
    mode: inferredMode,
    openedAt,
    reasonTag: raw.reasonTag ?? 'Bought the dip',
    note: typeof raw.note === 'string' ? raw.note : '',
    source: raw.source === 'replay' ? 'replay' : 'live',
  }
}

function normalizeClosedTrade(raw: Partial<ClosedPracticeTrade>): ClosedPracticeTrade | null {
  if (!raw || typeof raw.symbol !== 'string' || !raw.symbol.trim()) return null
  const currency: '$' | '₹' = raw.currency === '₹' ? '₹' : '$'
  const mode: PracticeTradeMode = raw.mode === 'time-machine' ? 'time-machine' : 'live'
  const entryTime =
    typeof raw.entryTime === 'number' && Number.isFinite(raw.entryTime)
      ? raw.entryTime
      : Math.floor((raw.closedAt ?? Date.now()) / 1000)
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    symbol: canonicalHighlightSymbol(raw.symbol),
    displaySymbol: raw.displaySymbol || raw.symbol,
    currency,
    assetType: raw.assetType ?? 'US',
    amount: Number((raw.amount ?? 0).toFixed(2)),
    entryPrice: Number(raw.entryPrice ?? 0),
    exitPrice: Number(raw.exitPrice ?? 0),
    shares: Number(raw.shares ?? 0),
    proceeds: Number((raw.proceeds ?? 0).toFixed(2)),
    profitLoss: Number((raw.profitLoss ?? 0).toFixed(2)),
    returnPct: Number((raw.returnPct ?? 0).toFixed(2)),
    maxDrawdownPct:
      typeof raw.maxDrawdownPct === 'number' ? Number(raw.maxDrawdownPct.toFixed(2)) : undefined,
    entryTime,
    exitTime:
      typeof raw.exitTime === 'number' && Number.isFinite(raw.exitTime)
        ? raw.exitTime
        : entryTime,
    entryDate:
      typeof raw.entryDate === 'string' && raw.entryDate.length >= 8
        ? raw.entryDate
        : unixSecondsToIsoDate(entryTime),
    mode,
    closedAt:
      typeof raw.closedAt === 'number' && Number.isFinite(raw.closedAt)
        ? raw.closedAt
        : Date.now(),
    reasonTag: raw.reasonTag ?? 'Bought the dip',
    note: typeof raw.note === 'string' ? raw.note : '',
    source: raw.source === 'replay' ? 'replay' : 'live',
  }
}

export function loadPracticeWallet(): PracticeWalletState {
  try {
    const raw = window.localStorage.getItem(WALLET_STORAGE_KEY)
    if (!raw) return createInitialWallet()
    const parsed = JSON.parse(raw) as Partial<PracticeWalletState>
    const normalizedOpen = Array.isArray(parsed.openPositions)
      ? parsed.openPositions
          .map((item) => normalizePosition(item))
          .filter((item): item is PracticePosition => item !== null)
      : []
    const normalizedClosed = Array.isArray(parsed.closedTrades)
      ? parsed.closedTrades
          .map((item) => normalizeClosedTrade(item))
          .filter((item): item is ClosedPracticeTrade => item !== null)
      : []

    return {
      usdBalance:
        typeof parsed.usdBalance === 'number' && Number.isFinite(parsed.usdBalance)
          ? parsed.usdBalance
          : DEFAULT_USD_BALANCE,
      inrBalance:
        typeof parsed.inrBalance === 'number' && Number.isFinite(parsed.inrBalance)
          ? parsed.inrBalance
          : DEFAULT_INR_BALANCE,
      openPositions: normalizedOpen,
      closedTrades: normalizedClosed,
    }
  } catch {
    return createInitialWallet()
  }
}

export function savePracticeWallet(state: PracticeWalletState): void {
  try {
    window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(state))
    window.dispatchEvent(new Event('whythedip:local-changed'))
  } catch {
    // ignore storage quota errors
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `pos_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function evaluatePosition(
  pos: PracticePosition,
  currentPrice: number,
): PositionValuation {
  const invested = pos.investedAmount ?? pos.amount
  const shares = pos.shares > 0 ? pos.shares : invested / Math.max(pos.entryPrice, 1e-12)
  const safePrice =
    Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : pos.entryPrice
  const currentValue = shares * safePrice
  const pnlAmount = currentValue - invested
  const pnlPct =
    pos.entryPrice > 0 ? ((safePrice - pos.entryPrice) / pos.entryPrice) * 100 : 0

  return {
    currentValue,
    pnlAmount,
    pnlPct,
  }
}

export function openVirtualPosition(
  wallet: PracticeWalletState,
  params: {
    symbol: string
    displaySymbol: string
    name?: string
    currency: '$' | '₹'
    assetType: AssetType
    amount: number
    entryPrice: number
    entryTime: number
    entryDate?: string
    boughtFromPastDate?: boolean
    mode?: PracticeTradeMode
    reasonTag?: ReasonTag
    note?: string
    source: 'live' | 'replay'
  },
): { wallet: PracticeWalletState; position?: PracticePosition; error?: string } {
  const { amount, entryPrice, currency } = params
  if (!Number.isFinite(amount) || amount <= 0) {
    return { wallet, error: 'Enter an amount greater than 0.' }
  }
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    return { wallet, error: 'Valid price unavailable.' }
  }

  const mode: PracticeTradeMode =
    params.mode ?? (params.boughtFromPastDate ? 'time-machine' : 'live')

  if (mode === 'live') {
    const available = currency === '₹' ? wallet.inrBalance : wallet.usdBalance
    if (amount > available + 1e-6) {
      return {
        wallet,
        error: `Not enough ${currency === '₹' ? 'INR' : 'USD'} Play Money cash left.`,
      }
    }
  }

  const canonicalSym = canonicalHighlightSymbol(params.symbol)
  const roundedAmount = Number(amount.toFixed(2))
  const isoDate = params.entryDate || unixSecondsToIsoDate(params.entryTime)

  const position: PracticePosition = {
    id: makeId(),
    symbol: canonicalSym,
    displaySymbol: params.displaySymbol || canonicalSym,
    name: params.name || params.displaySymbol || canonicalSym,
    currency,
    nativeCurrency: currency === '₹' ? 'INR' : 'USD',
    assetType: params.assetType,
    amount: roundedAmount,
    investedAmount: roundedAmount,
    entryPrice,
    shares: roundedAmount / entryPrice,
    entryTime: params.entryTime,
    entryDate: isoDate,
    boughtFromPastDate: mode === 'time-machine',
    mode,
    openedAt: Date.now(),
    reasonTag: params.reasonTag ?? 'Bought the dip',
    note: (params.note ?? '').trim(),
    source: params.source,
  }

  // Time-Machine hindsight experiments do NOT deduct from Live Play Money cash
  const next: PracticeWalletState = {
    ...wallet,
    usdBalance:
      mode === 'live' && currency === '$'
        ? Number((wallet.usdBalance - roundedAmount).toFixed(2))
        : wallet.usdBalance,
    inrBalance:
      mode === 'live' && currency === '₹'
        ? Number((wallet.inrBalance - roundedAmount).toFixed(2))
        : wallet.inrBalance,
    openPositions: [position, ...wallet.openPositions],
  }
  savePracticeWallet(next)
  return { wallet: next, position }
}

export const buyPosition = openVirtualPosition

export function closeVirtualPosition(
  wallet: PracticeWalletState,
  positionId: string,
  exitPrice: number,
  exitTime: number,
): PracticeWalletState {
  const pos = wallet.openPositions.find((p) => p.id === positionId)
  if (!pos || !Number.isFinite(exitPrice) || exitPrice <= 0) return wallet

  const { currentValue: proceeds, pnlAmount: profitLoss, pnlPct: returnPct } =
    evaluatePosition(pos, exitPrice)
  const invested = pos.investedAmount ?? pos.amount
  const posMode = getPositionMode(pos)

  const closed: ClosedPracticeTrade = {
    id: pos.id,
    symbol: pos.symbol,
    displaySymbol: pos.displaySymbol,
    currency: pos.currency,
    assetType: pos.assetType,
    amount: invested,
    entryPrice: pos.entryPrice,
    exitPrice,
    shares: pos.shares,
    proceeds: Number(proceeds.toFixed(2)),
    profitLoss: Number(profitLoss.toFixed(2)),
    returnPct: Number(returnPct.toFixed(2)),
    entryTime: pos.entryTime,
    exitTime,
    entryDate: pos.entryDate || unixSecondsToIsoDate(pos.entryTime),
    mode: posMode,
    closedAt: Date.now(),
    reasonTag: pos.reasonTag,
    note: pos.note,
    source: pos.source,
  }

  // Only Live trades credit proceeds back to Live Play Money cash;
  // Time-Machine experiments log to history without distorting Live cash balance.
  const next: PracticeWalletState = {
    ...wallet,
    usdBalance:
      posMode === 'live' && pos.currency === '$'
        ? Number((wallet.usdBalance + proceeds).toFixed(2))
        : wallet.usdBalance,
    inrBalance:
      posMode === 'live' && pos.currency === '₹'
        ? Number((wallet.inrBalance + proceeds).toFixed(2))
        : wallet.inrBalance,
    openPositions: wallet.openPositions.filter((p) => p.id !== positionId),
    closedTrades: [closed, ...wallet.closedTrades].slice(0, 100),
  }
  savePracticeWallet(next)
  return next
}

export const sellPosition = closeVirtualPosition

export function logCompletedReplayTrade(
  wallet: PracticeWalletState,
  params: {
    symbol: string
    displaySymbol: string
    currency: '$' | '₹'
    assetType: AssetType
    amount: number
    entryPrice: number
    exitPrice: number
    shares: number
    proceeds: number
    profitLoss: number
    returnPct: number
    maxDrawdownPct: number
    entryTime: number
    exitTime: number
    reasonTag: ReasonTag
    note: string
  },
): PracticeWalletState {
  const closed: ClosedPracticeTrade = {
    id: makeId(),
    symbol: canonicalHighlightSymbol(params.symbol),
    displaySymbol: params.displaySymbol,
    currency: params.currency,
    assetType: params.assetType,
    amount: Number(params.amount.toFixed(2)),
    entryPrice: params.entryPrice,
    exitPrice: params.exitPrice,
    shares: params.shares,
    proceeds: Number(params.proceeds.toFixed(2)),
    profitLoss: Number(params.profitLoss.toFixed(2)),
    returnPct: Number(params.returnPct.toFixed(2)),
    maxDrawdownPct: Number(params.maxDrawdownPct.toFixed(2)),
    entryTime: params.entryTime,
    exitTime: params.exitTime,
    entryDate: unixSecondsToIsoDate(params.entryTime),
    mode: 'live',
    closedAt: Date.now(),
    reasonTag: params.reasonTag,
    note: params.note.trim(),
    source: 'replay',
  }

  const next: PracticeWalletState = {
    ...wallet,
    usdBalance:
      params.currency === '$'
        ? Number(Math.max(0, wallet.usdBalance + params.profitLoss).toFixed(2))
        : wallet.usdBalance,
    inrBalance:
      params.currency === '₹'
        ? Number(Math.max(0, wallet.inrBalance + params.profitLoss).toFixed(2))
        : wallet.inrBalance,
    closedTrades: [closed, ...wallet.closedTrades].slice(0, 100),
  }
  savePracticeWallet(next)
  return next
}

export interface HabitInsight {
  tag: ReasonTag
  total: number
  wins: number
  winRatePct: number
  avgReturnPct: number
}

export interface LiveWalletStats {
  liveClosedCount: number
  liveWinCount: number
  liveWinRatePct: number | null
  timeMachineClosedCount: number
}

export function computeLiveWalletStats(
  closedTrades: ClosedPracticeTrade[],
): LiveWalletStats {
  let liveClosedCount = 0
  let liveWinCount = 0
  let timeMachineClosedCount = 0

  for (const t of closedTrades) {
    if (getClosedTradeMode(t) === 'time-machine') {
      timeMachineClosedCount += 1
    } else {
      liveClosedCount += 1
      if (t.profitLoss >= 0) liveWinCount += 1
    }
  }

  return {
    liveClosedCount,
    liveWinCount,
    liveWinRatePct:
      liveClosedCount > 0 ? Math.round((liveWinCount / liveClosedCount) * 100) : null,
    timeMachineClosedCount,
  }
}

export function computeHabitInsights(closedTrades: ClosedPracticeTrade[]): HabitInsight[] {
  const grouped = new Map<ReasonTag, { total: number; wins: number; sumReturn: number }>()
  for (const t of closedTrades) {
    // Compute Habit Insights strictly from Live trades (exclude hindsight Time-Machine picks)
    if (getClosedTradeMode(t) !== 'live') continue
    const prev = grouped.get(t.reasonTag) ?? { total: 0, wins: 0, sumReturn: 0 }
    prev.total += 1
    if (t.profitLoss >= 0) prev.wins += 1
    prev.sumReturn += t.returnPct
    grouped.set(t.reasonTag, prev)
  }

  const insights: HabitInsight[] = []
  for (const [tag, stats] of grouped.entries()) {
    insights.push({
      tag,
      total: stats.total,
      wins: stats.wins,
      winRatePct: Math.round((stats.wins / stats.total) * 100),
      avgReturnPct: Number((stats.sumReturn / stats.total).toFixed(1)),
    })
  }

  insights.sort((a, b) => b.avgReturnPct - a.avgReturnPct)
  return insights
}

/**
 * Returns a clean, real-world quantity unit for an asset:
 * - Stocks (US / IN): "share" or "shares"
 * - Crypto / DEX: base coin ticker (e.g. "BTC", "SOL", "DOGE", "SKYAI")
 */
export function getAssetQuantityUnit(
  displaySymbol: string,
  assetType: AssetType | string,
  quantity = 2,
): string {
  if (assetType === 'CRYPTO' || assetType === 'DEX') {
    const raw = (displaySymbol || '').trim().split(' ')[0] ?? ''
    if (raw.includes('/')) {
      const base = raw.split('/')[0]?.trim().toUpperCase()
      if (base) return base
    }
    const cleaned = raw
      .replace(/^(DEX:[^:]+:)/i, '')
      .replace(/(USDT|USDC|BUSD|-USD|USD)$/i, '')
      .trim()
      .toUpperCase()
    if (cleaned && cleaned.length <= 12) return cleaned
    return 'coins'
  }
  return Math.abs(quantity - 1) < 1e-6 ? 'share' : 'shares'
}
