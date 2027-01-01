import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, ExternalLink, RefreshCw } from 'lucide-react'
import { fetchNewsFeed } from '../api/client'
import type { NewsCategory, NewsItem } from '../types'

interface NewsFeedSectionProps {
  onOpenSymbol: (symbol: string) => void
}

function formatRelativeTime(unixSeconds: number): string {
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds)
  if (diffSec < 60) return 'Just now'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}

function shortChartLabel(symbol: string): string {
  if (symbol.endsWith('USDT')) return symbol.slice(0, -4)
  if (symbol.endsWith('.NS')) return symbol.slice(0, -3)
  return symbol
}

function NewsCard({
  item,
  onOpenSymbol,
}: {
  item: NewsItem
  onOpenSymbol: (symbol: string) => void
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const isCrypto = item.category === 'crypto'

  return (
    <article className="group rounded-[18px] bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.07] hover:border-white/[0.16] p-5 flex flex-col justify-between gap-4 transition-all duration-200">
      {/* Top Row: Category Pill + Source + Relative Time */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium border shrink-0 ${
              isCrypto
                ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/25'
                : 'bg-sky-500/12 text-sky-300 border-sky-400/25'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isCrypto ? 'bg-emerald-400' : 'bg-sky-400'
              }`}
            />
            {isCrypto ? 'Crypto' : 'Stocks'}
          </span>
          <span className="text-[#94A3B8] font-medium truncate">{item.source}</span>
        </div>

        <span className="text-[#64748B] shrink-0 tabular-nums">
          {formatRelativeTime(item.publishedAt)}
        </span>
      </div>

      {/* Main Body: Headline + Summary + Optional Side Thumbnail */}
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-start justify-between gap-3.5 flex-1"
      >
        <div className="min-w-0 space-y-1.5">
          <h3 className="text-[15px] font-semibold leading-snug text-white/95 group-hover:text-white line-clamp-2 transition-colors">
            {item.title}
          </h3>
          {item.summary && (
            <p className="hidden sm:block text-xs text-[#94A3B8] leading-relaxed line-clamp-1">
              {item.summary}
            </p>
          )}
        </div>

        {item.imageUrl && !imgFailed && (
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-16 h-16 rounded-xl object-cover border border-white/[0.08] shrink-0 bg-white/[0.04]"
          />
        )}
      </a>

      {/* Bottom Row: Optional Chart Jump Chip + Read Link */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
        {item.relatedSymbol ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenSymbol(item.relatedSymbol!)
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white text-xs font-medium text-[#E2E8F0] hover:text-[#070B14] transition-all"
          >
            <span>View {shortChartLabel(item.relatedSymbol)} Chart</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        ) : (
          <span />
        )}

        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8] hover:text-white transition-colors ml-auto"
        >
          <span>Read</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </article>
  )
}

export function NewsFeedSection({ onOpenSymbol }: NewsFeedSectionProps) {
  const [category, setCategory] = useState<NewsCategory>('all')
  const [allItems, setAllItems] = useState<NewsItem[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<boolean>(false)
  const [refreshNonce, setRefreshNonce] = useState<number>(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    fetchNewsFeed('all', controller.signal)
      .then((res) => {
        setAllItems(res.items ?? [])
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof Error ? err.message : 'Unable to load latest headlines')
        setLoading(false)
      })

    return () => controller.abort()
  }, [refreshNonce])

  const filteredItems = useMemo(() => {
    if (category === 'all') return allItems
    return allItems.filter((it) => it.category === category)
  }, [allItems, category])

  const visibleItems = expanded ? filteredItems.slice(0, 18) : filteredItems.slice(0, 6)
  const hasMore = filteredItems.length > 6

  return (
    <section aria-label="Latest Stock and Crypto News" className="space-y-5 pt-2">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-white">
            Latest News
          </h2>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-400/20 text-[11px] font-medium text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 pulse-dot" />
            Live
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.07]"
            role="tablist"
            aria-label="Filter news by category"
          >
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'stocks', label: 'Stocks' },
                { key: 'crypto', label: 'Crypto' },
              ] as const
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                role="tab"
                aria-selected={category === pill.key}
                onClick={() => {
                  setCategory(pill.key)
                  setExpanded(false)
                }}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                  category === pill.key
                    ? 'bg-white text-[#070B14] font-semibold'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            disabled={loading}
            title="Refresh news"
            aria-label="Refresh news"
            className="w-8 h-8 rounded-full bg-white/[0.04] border border-white/[0.07] hover:border-white/[0.18] text-[#94A3B8] hover:text-white flex items-center justify-center transition-colors disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Loading Skeletons / Error / Editorial Grid */}
      {loading && allItems.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-5 space-y-4 animate-pulse"
            >
              <div className="flex justify-between">
                <div className="h-4 w-28 rounded-full bg-white/[0.06]" />
                <div className="h-3 w-12 rounded bg-white/[0.05]" />
              </div>
              <div className="space-y-2">
                <div className="h-4 w-full rounded bg-white/[0.07]" />
                <div className="h-4 w-4/5 rounded bg-white/[0.05]" />
              </div>
              <div className="h-6 w-28 rounded-full bg-white/[0.05]" />
            </div>
          ))}
        </div>
      ) : error && allItems.length === 0 ? (
        <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-6 text-center space-y-2">
          <p className="text-xs text-[#94A3B8]">{error}</p>
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors"
          >
            Retry News
          </button>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-6 text-center text-xs text-[#94A3B8]">
          No recent headlines in this category right now.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleItems.map((item) => (
              <NewsCard key={item.id} item={item} onOpenSymbol={onOpenSymbol} />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="px-5 py-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.09] text-xs font-medium text-[#E2E8F0] hover:text-white transition-all"
              >
                {expanded
                  ? 'Show Less'
                  : `Show More (${Math.min(18, filteredItems.length) - 6} more)`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
