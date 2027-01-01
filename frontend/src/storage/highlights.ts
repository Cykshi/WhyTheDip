import type { HighlightItem } from '../types'

export const HIGHLIGHTS_STORAGE_KEY = 'whythedip_highlights_v1'

// Zero default highlights — users pin only the assets they want
export const DEFAULT_HIGHLIGHTS: HighlightItem[] = []

const LEGACY_SEED_ORDER = ['NVDA', 'RELIANCE.NS', 'BTCUSDT', 'AAPL']

export function canonicalHighlightSymbol(symbol: string): string {
  const trimmed = symbol.trim()
  if (trimmed.toUpperCase().startsWith('DEX:')) {
    const parts = trimmed.split(':')
    if (parts.length === 3) {
      return `DEX:${parts[1].toLowerCase()}:${parts[2]}`
    }
  }
  // Convert display formats like "BTC/USDT" -> "BTCUSDT"
  if (trimmed.includes('/')) {
    return trimmed.replace(/\//g, '').toUpperCase()
  }
  return trimmed.toUpperCase()
}

function normalizeKey(symbol: string): string {
  return canonicalHighlightSymbol(symbol)
}

function isLegacyDefaultSeed(items: HighlightItem[]): boolean {
  if (items.length !== LEGACY_SEED_ORDER.length) return false
  return items.every(
    (item, idx) => normalizeKey(item.symbol) === LEGACY_SEED_ORDER[idx],
  )
}

export function getHighlights(): HighlightItem[] {
  try {
    const raw = window.localStorage.getItem(HIGHLIGHTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const valid = parsed.filter(
      (item): item is HighlightItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as HighlightItem).symbol === 'string',
    )
    // Automatically clear untouched legacy pre-seeded defaults so Home starts uncluttered
    if (isLegacyDefaultSeed(valid)) {
      window.localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify([]))
      return []
    }
    return valid
  } catch {
    return []
  }
}

export function saveHighlights(items: HighlightItem[]): void {
  try {
    window.localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(items))
    window.dispatchEvent(new Event('whythedip:local-changed'))
  } catch {
    // ignore storage errors
  }
}

export function isHighlighted(symbol: string, items?: HighlightItem[]): boolean {
  const list = items ?? getHighlights()
  const key = normalizeKey(symbol)
  return list.some((item) => normalizeKey(item.symbol) === key)
}

export function toggleHighlight(item: HighlightItem, current?: HighlightItem[]): HighlightItem[] {
  const list = current ?? getHighlights()
  const key = normalizeKey(item.symbol)
  const exists = list.some((x) => normalizeKey(x.symbol) === key)
  const next = exists
    ? list.filter((x) => normalizeKey(x.symbol) !== key)
    : [{ ...item, symbol: key }, ...list].slice(0, 15)
  saveHighlights(next)
  return next
}

export function reorderOrRemove(
  symbol: string,
  action: 'remove' | 'moveTop',
  current?: HighlightItem[],
): HighlightItem[] {
  const list = current ?? getHighlights()
  const key = normalizeKey(symbol)
  if (action === 'remove') {
    const next = list.filter((x) => normalizeKey(x.symbol) !== key)
    saveHighlights(next)
    return next
  }
  const target = list.find((x) => normalizeKey(x.symbol) === key)
  if (!target) return list
  const next = [target, ...list.filter((x) => normalizeKey(x.symbol) !== key)]
  saveHighlights(next)
  return next
}
