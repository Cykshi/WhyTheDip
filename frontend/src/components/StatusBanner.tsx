import { useState } from 'react'
import { Clock, RefreshCw, WifiOff, X } from 'lucide-react'

interface StatusBannerProps {
  variant: 'stale' | 'offline'
  fetchedAt?: number | string | null
  retrying?: boolean
  onRetry: () => void
  dismissible?: boolean
}

function formatRelativeAge(fetchedAt?: number | string | null): string | null {
  if (fetchedAt === undefined || fetchedAt === null || fetchedAt === '') return null
  let tsMs: number | null = null
  if (typeof fetchedAt === 'number' && Number.isFinite(fetchedAt)) {
    tsMs = fetchedAt > 1e12 ? fetchedAt : fetchedAt * 1000
  } else if (typeof fetchedAt === 'string') {
    const parsed = Date.parse(fetchedAt)
    if (!Number.isNaN(parsed)) tsMs = parsed
  }
  if (tsMs === null) return null

  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000))
  if (diffSec < 60) return 'from just now'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `from ${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `from ${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `from ${days}d ago`
}

export function StatusBanner({
  variant,
  fetchedAt,
  retrying = false,
  onRetry,
  dismissible = true,
}: StatusBannerProps) {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed) return null

  const isOffline = variant === 'offline'
  const relAge = !isOffline ? formatRelativeAge(fetchedAt) : null

  return (
    <div
      role="status"
      aria-live="polite"
      className={`w-full rounded-[14px] px-3.5 py-2 backdrop-blur-xl border flex flex-wrap items-center justify-between gap-2.5 text-xs animate-fade-soft ${
        isOffline
          ? 'bg-rose-500/[0.09] border-rose-400/30 text-rose-100'
          : 'bg-amber-500/[0.09] border-amber-400/30 text-amber-100'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isOffline ? (
          <WifiOff className="w-3.5 h-3.5 text-rose-300 shrink-0" strokeWidth={1.75} />
        ) : (
          <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" strokeWidth={1.75} />
        )}
        <span className="truncate sm:whitespace-normal leading-snug">
          {isOffline ? (
            <>
              <strong className="font-semibold text-white">
                Can&apos;t reach the local data server
              </strong>{' '}
              — Learn, Favorites &amp; saved Play Money still work locally.
            </>
          ) : (
            <>
              <strong className="font-semibold text-white">
                Live feed paused — showing saved prices
              </strong>
              {relAge ? ` ${relAge}` : ''}.
            </>
          )}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border transition-all disabled:opacity-60 active:scale-[0.985] ${
            isOffline
              ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/40 text-white'
              : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/40 text-white'
          }`}
        >
          <RefreshCw
            className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`}
            strokeWidth={2}
          />
          <span>{retrying ? 'Retrying…' : 'Retry'}</span>
        </button>

        {dismissible && (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss notice"
            className="w-6 h-6 rounded-full hover:bg-white/[0.10] text-white/60 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>
    </div>
  )
}
