import { memo, useState } from 'react'
import {
  Activity,
  Calendar,
  Clock,
  History,
  Loader2,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { formatIsoDate, formatPct } from '../api/client'
import { useCurrency } from '../context/CurrencyContext'
import type { DossierResponse, DossierVital } from '../types'

type DossierTab = 'present' | 'past' | 'catalysts'

interface CompanyDossierProps {
  symbol: string
  dossier: DossierResponse | null
  loading: boolean
  error: string | null
}

function vitalDotClass(status: DossierVital['status']): string {
  if (status === 'healthy') return 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]'
  if (status === 'watch') return 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.7)]'
  if (status === 'risk') return 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.7)]'
  return 'bg-slate-400'
}

function vitalBarClass(status: DossierVital['status']): string {
  if (status === 'healthy') return 'bg-emerald-400'
  if (status === 'watch') return 'bg-amber-400'
  if (status === 'risk') return 'bg-rose-400'
  return 'bg-slate-500'
}

function vitalStatusHint(status: DossierVital['status']): string {
  if (status === 'healthy') return 'Healthy sign'
  if (status === 'watch') return 'Worth watching'
  if (status === 'risk') return 'Higher risk'
  return 'Neutral'
}

function vitalFillPct(status: DossierVital['status']): string {
  if (status === 'healthy') return '84%'
  if (status === 'watch') return '56%'
  if (status === 'risk') return '28%'
  return '14%'
}

function friendlyVitalLabel(vital: DossierVital): string {
  if (vital.id === 'growth') return 'Sales Growth'
  if (vital.id === 'profitability') return 'Profit Margin'
  if (vital.id === 'debt') return 'Debt Level'
  if (vital.id === 'valuation') {
    return vital.value === '30d lag' ? 'Live Valuation (Hidden)' : 'Price vs Profit (P/E)'
  }
  if (vital.id === 'volume24h') return '24h Trading Volume'
  if (vital.id === 'liquidity') return 'Pool Liquidity'
  if (vital.id === 'volatility30d') return '30-Day Price Swings'
  if (vital.id === 'depth') return 'Market Depth'
  return vital.label
}

function HealthCard({
  vital,
  displayValue,
}: {
  vital: DossierVital
  displayValue: string
}) {
  const [open, setOpen] = useState(false)
  const isLagHidden = vital.value === '30d lag'
  const safeDisplayValue =
    !displayValue || displayValue === 'null' || displayValue === 'undefined' || displayValue.includes('NaN')
      ? isLagHidden
        ? '30d lag'
        : '—'
      : displayValue

  return (
    <div
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      tabIndex={0}
      className="relative rounded-[18px] bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.07] hover:border-white/[0.14] p-4 cursor-help focus:outline-none transition-all space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#94A3B8]">
          {friendlyVitalLabel(vital)}
        </span>
        {isLagHidden ? (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/12 border border-amber-400/25 text-amber-200 shrink-0">
            30d lag
          </span>
        ) : (
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${vitalDotClass(vital.status)}`}
            title={vitalStatusHint(vital.status)}
          />
        )}
      </div>

      <p className="font-display text-2xl font-bold text-white tracking-[-0.03em] tabular-nums">
        {safeDisplayValue}
      </p>

      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${vitalBarClass(vital.status)}`}
          style={{ width: vitalFillPct(vital.status) }}
        />
      </div>

      <p className="text-[11px] text-[#64748B] truncate">
        {isLagHidden ? 'Hidden for 30d lag' : vitalStatusHint(vital.status)} · Hover to learn
      </p>

      {open && (
        <div
          role="tooltip"
          className="absolute bottom-full left-0 mb-2 w-64 p-3.5 rounded-[16px] bg-[#0D1322]/95 backdrop-blur-xl border border-white/[0.14] shadow-2xl text-xs leading-relaxed z-40 pointer-events-none"
        >
          <p className="font-semibold text-sky-300 mb-1">{vital.jargonTerm}</p>
          <p className="text-[#CBD5E1]">{vital.tooltip}</p>
        </div>
      )}
    </div>
  )
}

export const CompanyDossier = memo(function CompanyDossier({
  symbol,
  dossier,
  loading,
  error,
}: CompanyDossierProps) {
  const { formatMoney, formatCompactMoneyString } = useCurrency()
  const [tab, setTab] = useState<DossierTab>('present')
  const [expandedSummary, setExpandedSummary] = useState(false)

  const tabs: { key: DossierTab; label: string; icon: typeof Activity }[] = [
    { key: 'present', label: 'Health', icon: Activity },
    { key: 'past', label: 'Past Drops', icon: History },
    { key: 'catalysts', label: 'What Moves It', icon: Sparkles },
  ]

  const headerName = dossier ? dossier.displayName || dossier.displaySymbol : symbol

  return (
    <section
      aria-label="About this company or asset"
      className="glass-card rounded-[22px] overflow-hidden"
    >
      {/* Header + Pill Tabs */}
      <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-white truncate">
            About {headerName}
          </h2>
          {dossier && (
            <span className="text-xs text-[#94A3B8] hidden sm:inline truncate tabular-nums">
              {dossier.present.sector} ·{' '}
              {dossier.isDelayed30d || dossier.present.marketCapFormatted === '30d lag'
                ? '30d lag'
                : dossier.present.marketCap && dossier.present.marketCap > 0
                  ? formatMoney(dossier.present.marketCap, dossier.currency, { compact: true })
                  : formatCompactMoneyString(dossier.present.marketCapFormatted, dossier.currency)}
            </span>
          )}
          {dossier?.present.nextEarningsDate && (
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-400/20 px-2.5 py-0.5 rounded-full">
              <Calendar className="w-3 h-3" strokeWidth={1.75} />
              Next Earnings {formatIsoDate(dossier.present.nextEarningsDate)}
            </span>
          )}
        </div>

        <div
          className="glass-inset inline-flex items-center gap-1 p-1 rounded-full shrink-0"
          role="tablist"
        >
          {tabs.map((item) => {
            const Icon = item.icon
            const active = tab === item.key
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.key)}
                className={`h-8 px-3.5 rounded-full text-xs inline-flex items-center gap-1.5 transition-all ${
                  active
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Body */}
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#94A3B8]">
          <Loader2 className="w-4 h-4 animate-spin text-sky-400" strokeWidth={1.75} />
          <span>Loading company snapshot…</span>
        </div>
      ) : error ? (
        <div className="py-10 px-5 text-center text-xs text-[#94A3B8]">{error}</div>
      ) : !dossier ? null : tab === 'present' ? (
        <div className="p-5 space-y-5">
          {(dossier.valuationLagNote || dossier.present.valuationLagNote) && (
            <div className="rounded-[14px] bg-amber-500/[0.07] border border-amber-400/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-100/90 leading-relaxed">
              <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{dossier.valuationLagNote || dossier.present.valuationLagNote}</span>
            </div>
          )}

          {/* 4 Visual Health Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {dossier.present.vitals.map((v) => (
              <HealthCard
                key={v.id}
                vital={v}
                displayValue={
                  !v.value
                    ? '—'
                    : v.value === '30d lag'
                      ? '30d lag'
                      : formatCompactMoneyString(v.value, dossier.currency)
                }
              />
            ))}
          </div>

          {dossier.present.summary && (
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
              <p
                className={`text-sm text-[#94A3B8] leading-relaxed max-w-4xl ${
                  expandedSummary ? '' : 'line-clamp-2'
                }`}
              >
                {dossier.present.summary}
              </p>
              <button
                type="button"
                onClick={() => setExpandedSummary((v) => !v)}
                className="text-xs font-semibold text-sky-300 hover:text-white shrink-0 self-start sm:self-end transition-colors"
              >
                {expandedSummary ? 'Show less' : 'Read more'}
              </button>
            </div>
          )}
        </div>
      ) : tab === 'past' ? (
        <div className="p-5 space-y-4">
          {/* 52-Week Price Range */}
          {dossier.past.low52w !== null &&
            dossier.past.high52w !== null &&
            dossier.past.currentPrice !== null &&
            dossier.past.positionPct !== null && (
              <div className="rounded-[18px] bg-white/[0.03] border border-white/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#94A3B8] font-medium">
                    Where price sits in the past 52 weeks
                  </span>
                  <span className="text-sky-300 font-semibold tabular-nums">
                    {dossier.past.positionPct.toFixed(0)}% of yearly range
                  </span>
                </div>

                <div className="relative h-2.5 rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-400 via-sky-400 to-emerald-400"
                    style={{ width: `${Math.max(4, dossier.past.positionPct)}%` }}
                  />
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md border-2 border-[#070B14]"
                    style={{ left: `${dossier.past.positionPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-rose-300">
                    Low {formatMoney(dossier.past.low52w, dossier.currency)}
                  </span>
                  <span className="text-white font-semibold">
                    {dossier.isDelayed30d && dossier.asOfDate
                      ? `As of ${formatIsoDate(dossier.asOfDate)}`
                      : 'Now'}{' '}
                    {formatMoney(dossier.past.currentPrice, dossier.currency)}
                  </span>
                  <span className="text-emerald-300">
                    High {formatMoney(dossier.past.high52w, dossier.currency)}
                  </span>
                </div>
              </div>
            )}

          {/* Past Major Drops & Recoveries */}
          {dossier.past.topDrawdowns.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#94A3B8]">
                Biggest historical dips &amp; how long they took to bounce back
              </p>
              {dossier.past.topDrawdowns.map((dd, idx) => {
                const widthPct = Math.min(100, Math.max(8, Math.abs(dd.dropPct)))
                return (
                  <div
                    key={`${dd.startDate}-${dd.troughDate}-${idx}`}
                    className="rounded-[16px] bg-white/[0.03] border border-white/[0.07] px-4 py-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                      <div className="flex items-center gap-3">
                        <span className="font-display text-base font-bold text-rose-400">
                          {formatPct(dd.dropPct, 1)}
                        </span>
                        <span className="text-[#94A3B8]">
                          {formatIsoDate(dd.startDate)} → {formatIsoDate(dd.troughDate)}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          dd.recovered
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {dd.recovered
                          ? `Bounced back in ${dd.recoveryDays} days`
                          : 'Still recovering'}
                      </span>
                    </div>

                    <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-400"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="p-5 space-y-4">
          {dossier.catalysts.upcomingEvents.length > 0 && (
            <div className="rounded-[16px] bg-amber-500/[0.07] border border-amber-400/20 px-4 py-3 flex flex-wrap items-center gap-4 text-xs">
              {dossier.catalysts.upcomingEvents.map((ev, idx) => (
                <span
                  key={`${ev.type}-${idx}`}
                  className="inline-flex items-center gap-1.5 text-amber-200 tabular-nums"
                >
                  <Calendar className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                  <span className="font-medium">{ev.label}</span>
                  <span className="text-amber-200/70">{formatIsoDate(ev.date)}</span>
                  {ev.daysUntil >= 0 && (
                    <strong className="text-white">
                      ({ev.daysUntil === 0 ? 'Today' : `in ${ev.daysUntil}d`})
                    </strong>
                  )}
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-[18px] bg-emerald-500/[0.04] border border-emerald-400/15 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
                <span>What Helps It Grow</span>
              </div>
              <ul className="space-y-2.5">
                {dossier.catalysts.bullishDrivers.map((bullet, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs text-[#CBD5E1] leading-relaxed"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1.5" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-[18px] bg-rose-500/[0.04] border border-rose-400/15 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                <TrendingDown className="w-4 h-4" strokeWidth={1.75} />
                <span>What Could Pull It Down</span>
              </div>
              <ul className="space-y-2.5">
                {dossier.catalysts.dipTriggers.map((bullet, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs text-[#CBD5E1] leading-relaxed"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0 mt-1.5" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
  )
})
