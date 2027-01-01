import type {
  AssetType,
  ClosedPracticeTrade,
  PracticePosition,
  PracticeWalletState,
  ReasonTag,
} from '../types'

export const WALLET_STORAGE_KEY = 'whythedip_wallet_v1'
export const DEFAULT_USD_BALANCE = 1000
export const DEFAULT_INR_BALANCE = 50000

export function createInitialWallet(): PracticeWalletState {
  return {
    usdBalance: DEFAULT_USD_BALANCE,
    inrBalance: DEFAULT_INR_BALANCE,
    openPositions: [],
    closedTrades: [],
  }
}

export function loadPracticeWallet(): PracticeWalletState {
  try {
    const raw = window.localStorage.getItem(WALLET_STORAGE_KEY)
    if (!raw) return createInitialWallet()
    const parsed = JSON.parse(raw) as Partial<PracticeWalletState>
    return {
      usdBalance:
        typeof parsed.usdBalance === 'number' && Number.isFinite(parsed.usdBalance)
          ? parsed.usdBalance
          : DEFAULT_USD_BALANCE,
      inrBalance:
        typeof parsed.inrBalance === 'number' && Number.isFinite(parsed.inrBalance)
          ? parsed.inrBalance
          : DEFAULT_INR_BALANCE,
      openPositions: Array.isArray(parsed.openPositions) ? parsed.openPositions : [],
      closedTrades: Array.isArray(parsed.closedTrades) ? parsed.closedTrades : [],
    }
  } catch {
    return createInitialWallet()
  }
}

export function savePracticeWallet(state: PracticeWalletState): void {
  try {
    window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(state))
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

export function openVirtualPosition(
  wallet: PracticeWalletState,
  params: {
    symbol: string
    displaySymbol: string
    currency: '$' | '₹'
    assetType: AssetType
    amount: number
    entryPrice: number
    entryTime: number
    reasonTag: ReasonTag
    note: string
    source: 'live' | 'replay'
  },
): { wallet: PracticeWalletState; error?: string } {
  const { amount, entryPrice, currency } = params
  if (!Number.isFinite(amount) || amount <= 0) {
    return { wallet, error: 'Enter a valid amount greater than 0.' }
  }
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    return { wallet, error: 'Valid bar price unavailable.' }
  }

  const available = currency === '₹' ? wallet.inrBalance : wallet.usdBalance
  if (amount > available + 1e-6) {
    return {
      wallet,
      error: `Insufficient virtual ${currency === '₹' ? 'INR' : 'USD'} balance.`,
    }
  }

  const position: PracticePosition = {
    id: makeId(),
    symbol: params.symbol,
    displaySymbol: params.displaySymbol,
    currency,
    assetType: params.assetType,
    amount: Number(amount.toFixed(2)),
    entryPrice,
    shares: amount / entryPrice,
    entryTime: params.entryTime,
    openedAt: Date.now(),
    reasonTag: params.reasonTag,
    note: params.note.trim(),
    source: params.source,
  }

  const next: PracticeWalletState = {
    ...wallet,
    usdBalance:
      currency === '$'
        ? Number((wallet.usdBalance - amount).toFixed(2))
        : wallet.usdBalance,
    inrBalance:
      currency === '₹'
        ? Number((wallet.inrBalance - amount).toFixed(2))
        : wallet.inrBalance,
    openPositions: [position, ...wallet.openPositions],
  }
  savePracticeWallet(next)
  return { wallet: next }
}

export function closeVirtualPosition(
  wallet: PracticeWalletState,
  positionId: string,
  exitPrice: number,
  exitTime: number,
): PracticeWalletState {
  const pos = wallet.openPositions.find((p) => p.id === positionId)
  if (!pos || !Number.isFinite(exitPrice) || exitPrice <= 0) return wallet

  const proceeds = pos.shares * exitPrice
  const profitLoss = proceeds - pos.amount
  const returnPct = (profitLoss / pos.amount) * 100

  const closed: ClosedPracticeTrade = {
    id: pos.id,
    symbol: pos.symbol,
    displaySymbol: pos.displaySymbol,
    currency: pos.currency,
    assetType: pos.assetType,
    amount: pos.amount,
    entryPrice: pos.entryPrice,
    exitPrice,
    shares: pos.shares,
    proceeds: Number(proceeds.toFixed(2)),
    profitLoss: Number(profitLoss.toFixed(2)),
    returnPct: Number(returnPct.toFixed(2)),
    entryTime: pos.entryTime,
    exitTime,
    closedAt: Date.now(),
    reasonTag: pos.reasonTag,
    note: pos.note,
    source: pos.source,
  }

  const next: PracticeWalletState = {
    ...wallet,
    usdBalance:
      pos.currency === '$'
        ? Number((wallet.usdBalance + proceeds).toFixed(2))
        : wallet.usdBalance,
    inrBalance:
      pos.currency === '₹'
        ? Number((wallet.inrBalance + proceeds).toFixed(2))
        : wallet.inrBalance,
    openPositions: wallet.openPositions.filter((p) => p.id !== positionId),
    closedTrades: [closed, ...wallet.closedTrades].slice(0, 100),
  }
  savePracticeWallet(next)
  return next
}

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
    symbol: params.symbol,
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
    closedAt: Date.now(),
    reasonTag: params.reasonTag,
    note: params.note.trim(),
    source: 'replay',
  }

  // Apply simulated net P&L cleanly to the virtual sandbox balance (clamped at 0 floor)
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

export function computeHabitInsights(closedTrades: ClosedPracticeTrade[]): HabitInsight[] {
  const grouped = new Map<ReasonTag, { total: number; wins: number; sumReturn: number }>()
  for (const t of closedTrades) {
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
