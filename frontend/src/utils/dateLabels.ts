/**
 * Honest date & 30-day educational lag labels for Indian (.NS / .BO) equities.
 * Ensures Indian stocks NEVER display misleading "today" or "two weeks ago" copy.
 */

export const INDIA_LAG_TOOLTIP =
  'Indian stock data uses a 30-day lag for educational use.'

export interface DateLabelAsset {
  symbol?: string | null
  isDelayed30d?: boolean | null
  isLagged?: boolean | null
  assetType?: string | null
  asOfDate?: string | null
}

export function isIndiaDelayed(
  symbol?: string | null,
  isDelayed30d?: boolean | null,
  assetType?: string | null,
): boolean {
  if (isDelayed30d === true) return true
  if (assetType === 'IN') return true
  if (!symbol) return false
  const upper = symbol.trim().toUpperCase()
  return upper.endsWith('.NS') || upper.endsWith('.BO')
}

export function formatUnixToIsoDate(unixSeconds?: number | null): string | null {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) return null
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

/**
 * Formats an ISO date string like "2026-12-02" -> "Dec 02".
 * Parses strictly in UTC so local timezone offsets never shift the date by 1 day.
 */
export function formatShortDate(isoDate?: string | null): string {
  if (!isoDate) return '30d lag'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim())
  if (match) {
    const year = Number(match[1])
    const month = Number(match[2]) - 1
    const day = Number(match[3])
    const d = new Date(Date.UTC(year, month, day))
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        timeZone: 'UTC',
      })
    }
  }
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    timeZone: 'UTC',
  })
}

/**
 * Returns "today" for live US/Crypto/DEX assets,
 * and "on Dec 02" (using asOfDate) for delayed Indian stocks.
 */
export function getSessionPhrase(asset: DateLabelAsset): string {
  const delayed = isIndiaDelayed(
    asset.symbol,
    asset.isDelayed30d ?? asset.isLagged,
    asset.assetType,
  )
  if (!delayed) return 'today'
  return `on ${formatShortDate(asset.asOfDate)}`
}

/**
 * Returns "Today" for live assets,
 * and "Dec 02 (30d lag)" for delayed Indian stocks.
 */
export function getEndLabel(asset: DateLabelAsset): string {
  const delayed = isIndiaDelayed(
    asset.symbol,
    asset.isDelayed30d ?? asset.isLagged,
    asset.assetType,
  )
  if (!delayed) return 'Today'
  return `${formatShortDate(asset.asOfDate)} (30d lag)`
}
