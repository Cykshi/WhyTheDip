import { ExternalLink } from 'lucide-react'
import { useCurrency } from '../context/CurrencyContext'

export function Footer() {
  const { fxSource } = useCurrency()

  return (
    <footer className="border-t border-white/[0.06] bg-[#070B14] px-6 py-4 text-xs text-[#64748B]">
      <div className="max-w-[1480px] mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex items-center gap-2">
          <span
            className="w-1.5 h-1.5 rounded-full bg-emerald-400/80 shrink-0"
            aria-hidden="true"
          />
          <span className="text-[#94A3B8]">
            Play Money Sandbox · Zero real money · Educational tool, not financial advice
          </span>
        </div>

        <div className="flex items-center gap-4">
          {fxSource === 'open-er-api' && (
            <a
              href="https://www.exchangerate-api.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#64748B] hover:text-[#CBD5E1] transition-colors"
            >
              FX: ExchangeRate-API
            </a>
          )}
          <a
            href="https://www.tradingview.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[#94A3B8] hover:text-white transition-colors"
          >
            <span>Charts by TradingView Lightweight Charts™</span>
            <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
          </a>
        </div>
      </div>
    </footer>
  )
}
