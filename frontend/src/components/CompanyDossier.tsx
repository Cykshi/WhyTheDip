import { useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  HelpCircle,
  History,
  Loader2,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { formatIsoDate, formatPct, formatPrice } from '../api/client'
import type { DossierResponse, DossierVital } from '../types'

type DossierTab = 'present' | 'past' | 'catalysts'

interface CompanyDossierProps {
  symbol: string
  dossier: DossierResponse | null
  loading: boolean
  error: string | null
}

function vitalStatusStyles(status: DossierVital['status']) {
  switch (status) {
    case 'healthy':
      return {
        dot: 'bg-[#10B981]',
        pill: 'bg-emerald-500/12 text-[#10B981] border-emerald-500/30',
        label: 'Healthy',
      }
    case 'watch':
      return {
        dot: 'bg-amber-400',
        pill: 'bg-amber-500/12 text-amber-300 border-amber-500/30',
        label: 'Watch',
      }
    case 'risk':
      return {
        dot: 'bg-[#F43F5E]',
        pill: 'bg-rose-500/12 text-[#F43F5E] border-rose-500/30',
        label: 'Risk',
      }
    default:
      return {
        dot: 'bg-[#6B7280]',
        pill: 'bg-slate-500/12 text-[#9CA3AF] border-[#374151]',
        label: 'N/A',
      }
  }
}

function VitalCard({ vital }: { vital: DossierVital }) {
  const [open, setOpen] = useState(false)
  const st = vitalStatusStyles(vital.status)

  return (
    <div className="surface-inset interactive-lift relative hover:border-sky-400/35 rounded-xl p-4 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-[#E6EEF9]">{vital.label}</span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-num font-semibold border ${st.pill}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
            {st.label}
          </span>
        </div>

        <p className="font-num text-2xl font-bold text-[#F0F6FF] tracking-tight">
          {vital.value}
        </p>
        <p className="text-[11px] text-[#8DA2C0] mt-1">{vital.detail}</p>
      </div>

      {/* Dotted-underline jargon term with accessible hover/focus popover tooltip */}
      <div className="mt-3 pt-2.5 border-t border-blue-400/15">
        <div
          className="relative inline-block"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
        >
          <button
            type="button"
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[#8DA2C0] hover:text-[#E6EEF9] focus:outline-none focus:text-[#E6EEF9]"
          >
            <span className="border-b border-dotted border-sky-400/45 pb-0.5">
              {vital.jargonTerm}
            </span>
            <HelpCircle className="w-3 h-3 text-[#6F86AA]" />
          </button>

          {open && (
            <div
              role="tooltip"
              className="surface-panel absolute bottom-full left-0 mb-2 w-64 sm:w-72 p-3 rounded-xl text-[11px] text-[#E6EEF9] leading-relaxed z-40"
            >
              <p className="font-semibold text-sky-300 mb-1">{vital.jargonTerm}</p>
              <p>{vital.tooltip}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function CompanyDossier({
  symbol,
  dossier,
  loading,
  error,
}: CompanyDossierProps) {
  const [tab, setTab] = useState<DossierTab>('present')

  const tabs: { key: DossierTab; label: string; icon: typeof Activity }[] = [
    { key: 'present', label: 'Present (60-Sec X-Ray)', icon: Activity },
    { key: 'past', label: 'Past (Biggest Dips & Recoveries)', icon: History },
    { key: 'catalysts', label: 'What Can Move It Next', icon: Flame },
  ]

  return (
    <section
      aria-label="Company and Asset Dossier"
      className="px-3 pb-4"
    >
      <div className="surface-panel max-w-[1680px] mx-auto rounded-2xl overflow-hidden">
        {/* Dossier Header & Tab Bar */}
        <div className="px-5 py-3.5 border-b border-blue-400/15 flex flex-wrap items-center justify-between gap-3 bg-[#0C162A]/60">
          <div className="flex items-center gap-3 flex-wrap">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#E6EEF9] tracking-tight">
                  {dossier ? `${dossier.displaySymbol} Dossier` : `${symbol} Dossier`}
                </h2>
                {dossier?.aiPolished && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-num px-1.5 py-0.5 rounded bg-violet-500/12 text-violet-300 border border-violet-400/30">
                    <Sparkles className="w-3 h-3" />
                    AI-Polished Catalysts
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#8DA2C0]">
                {dossier
                  ? `${dossier.displayName} · ${dossier.present.sector} · ${dossier.present.industry}`
                  : 'Fundamental X-Ray, Historical Crashes & Forward Risk Factors'}
              </p>
            </div>
          </div>

          <div
            className="surface-inset inline-flex flex-wrap items-center gap-1 p-1 rounded-xl"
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 ${
                    active
                      ? 'surface-pill-active'
                      : 'text-[#8DA2C0] hover:text-[#E6EEF9] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-sky-300" />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Dossier Body */}
        <div className="p-5">
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2.5 text-xs font-num text-[#8DA2C0]">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              <span>Building 60-second X-Ray &amp; historical crash analysis…</span>
            </div>
          ) : error ? (
            <div className="py-8 text-center text-xs text-[#8DA2C0]">
              Dossier unavailable for this symbol right now ({error}).
            </div>
          ) : !dossier ? (
            <div className="py-8 text-center text-xs text-[#6F86AA]">
              Select a valid stock, crypto, or DEX pool to inspect its dossier.
            </div>
          ) : tab === 'present' ? (
            <div className="space-y-5">
              {/* Summary + Meta Pills */}
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <p className="text-sm text-[#E6EEF9] leading-relaxed max-w-4xl">
                  {dossier.present.summary}
                </p>
                <div className="flex flex-wrap lg:flex-col items-start lg:items-end gap-1.5 shrink-0">
                  <span className="surface-inset font-num text-xs px-2.5 py-1 rounded-lg text-[#E6EEF9]">
                    <span className="text-[#8DA2C0] mr-1.5">
                      {dossier.assetType === 'DEX' ? 'Pool / FDV:' : 'Market Cap:'}
                    </span>
                    <span className="font-semibold">{dossier.present.marketCapFormatted}</span>
                  </span>
                  {dossier.present.nextEarningsDate && (
                    <span className="surface-glow-amber font-num text-xs px-2.5 py-1 rounded-lg text-amber-200 inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-amber-300" />
                      Next Earnings: {formatIsoDate(dossier.present.nextEarningsDate)}
                    </span>
                  )}
                </div>
              </div>

              {/* 4 Traffic-Light Vitals Cards */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#6F86AA]">
                    Traffic-Light Vitals · Hover dotted terms for plain-English definitions
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  {dossier.present.vitals.map((v) => (
                    <VitalCard key={v.id} vital={v} />
                  ))}
                </div>
              </div>
            </div>
          ) : tab === 'past' ? (
            <div className="space-y-5">
              {/* 52-Week Price Range Bar */}
              {dossier.past.low52w !== null &&
                dossier.past.high52w !== null &&
                dossier.past.currentPrice !== null &&
                dossier.past.positionPct !== null && (
                  <div className="surface-inset rounded-xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div>
                        <p className="text-xs font-semibold text-[#E6EEF9]">
                          52-Week Price Position
                        </p>
                        <p className="text-[11px] text-[#8DA2C0] font-num">
                          Analyzed window: {dossier.past.periodLabel} ({dossier.past.historyBars} daily bars)
                        </p>
                      </div>
                      <span className="surface-pill-active font-num text-xs font-semibold px-2.5 py-1 rounded-lg">
                        At {dossier.past.positionPct.toFixed(0)}% of 52W range
                      </span>
                    </div>

                    <div className="relative h-2.5 rounded-full bg-[#0D1A31] border border-blue-400/15 overflow-visible my-3">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#F43F5E] via-amber-400 to-[#10B981]"
                        style={{ width: `${Math.max(4, dossier.past.positionPct)}%` }}
                      />
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-[#F0F6FF] border-2 border-[#070D1A] shadow-lg"
                        style={{ left: `${dossier.past.positionPct}%` }}
                        title={`Current: ${formatPrice(dossier.past.currentPrice, dossier.currency)}`}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs font-num">
                      <div>
                        <span className="text-[#8DA2C0] text-[10px] block">52W Low</span>
                        <span className="text-[#F43F5E] font-semibold">
                          {formatPrice(dossier.past.low52w, dossier.currency)}
                        </span>
                      </div>
                      <div className="text-center">
                        <span className="text-[#8DA2C0] text-[10px] block">Latest Close</span>
                        <span className="text-[#F0F6FF] font-bold">
                          {formatPrice(dossier.past.currentPrice, dossier.currency)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[#8DA2C0] text-[10px] block">52W High</span>
                        <span className="text-[#10B981] font-semibold">
                          {formatPrice(dossier.past.high52w, dossier.currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

              {/* Top 3 Historical Crashes / Major Drawdowns */}
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#6F86AA] mb-2.5">
                  Top Historical Crashes &amp; Drawdowns (100% computed from real price history)
                </p>
                {dossier.past.topDrawdowns.length === 0 ? (
                  <div className="surface-inset rounded-xl p-4 text-xs text-[#8DA2C0]">
                    No major drawdowns exceeding -5% were found in the available daily history.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {dossier.past.topDrawdowns.map((dd, idx) => (
                      <div
                        key={`${dd.startDate}-${dd.troughDate}-${idx}`}
                        className="surface-glow-bear interactive-lift rounded-xl p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-num uppercase tracking-wider text-[#8DA2C0]">
                              Major Dip #{idx + 1}
                            </span>
                            <p className="font-num text-2xl font-bold text-[#F43F5E] mt-0.5">
                              {formatPct(dd.dropPct, 1)}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-num font-semibold border ${
                              dd.recovered
                                ? 'bg-emerald-500/12 text-[#10B981] border-emerald-400/30'
                                : 'bg-amber-500/12 text-amber-300 border-amber-400/30'
                            }`}
                          >
                            {dd.recovered ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                {dd.recoveryDays}d recovery
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                Still recovering
                              </>
                            )}
                          </span>
                        </div>

                        <div className="space-y-1.5 text-xs font-num border-t border-blue-400/15 pt-2.5">
                          <div className="flex justify-between">
                            <span className="text-[#8DA2C0]">Peak ({formatIsoDate(dd.startDate)})</span>
                            <span className="text-[#E6EEF9]">
                              {formatPrice(dd.peakPrice, dossier.currency)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#8DA2C0]">Trough ({formatIsoDate(dd.troughDate)})</span>
                            <span className="text-[#F43F5E] font-semibold">
                              {formatPrice(dd.troughPrice, dossier.currency)}
                            </span>
                          </div>
                          {dd.recovered && dd.recoveryDate && (
                            <div className="flex justify-between">
                              <span className="text-[#8DA2C0]">Back to Peak</span>
                              <span className="text-[#10B981]">
                                {formatIsoDate(dd.recoveryDate)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {dossier.catalysts.upcomingEvents.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {dossier.catalysts.upcomingEvents.map((ev, idx) => (
                    <div
                      key={`${ev.type}-${idx}`}
                      className="surface-glow-amber inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-num text-amber-200"
                    >
                      <Calendar className="w-3.5 h-3.5 text-amber-300" />
                      <span className="font-semibold">{ev.label}:</span>
                      <span>{formatIsoDate(ev.date)}</span>
                      {ev.daysUntil >= 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-100 text-[10px] font-bold">
                          {ev.daysUntil === 0 ? 'Today' : `in ${ev.daysUntil}d`}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="surface-glow-bull rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4 text-[#10B981]" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#10B981]">
                        Potential Growth Drivers
                      </h3>
                      <p className="text-[11px] text-[#8DA2C0]">
                        Factors that could support upside momentum
                      </p>
                    </div>
                  </div>
                  <ul className="space-y-2.5">
                    {dossier.catalysts.bullishDrivers.map((bullet, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-[#E6EEF9] leading-relaxed"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0 mt-1.5" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="surface-glow-bear rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-400/35 flex items-center justify-center">
                      <TrendingDown className="w-4 h-4 text-[#F43F5E]" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F43F5E]">
                        Dip Triggers &amp; Risks
                      </h3>
                      <p className="text-[11px] text-[#8DA2C0]">
                        Specific risk factors that can spark pullbacks
                      </p>
                    </div>
                  </div>
                  <ul className="space-y-2.5">
                    {dossier.catalysts.dipTriggers.map((bullet, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-[#E6EEF9] leading-relaxed"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#F43F5E] shrink-0 mt-1.5" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-[#8DA2C0] pt-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  Educational risk &amp; catalyst overview only — never buy, sell, or investment advice.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
