import { ExternalLink, ShieldCheck } from 'lucide-react'

export function Footer() {
  return (
    <footer className="border-t border-blue-400/15 bg-[#060C18]/90 backdrop-blur-md px-4 py-3.5 text-[11px] text-[#8DA2C0]">
      <div className="max-w-[1680px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5 sm:mt-0" />
          <p className="leading-relaxed">
            WhyTheDip is an open-source educational chart simulator. No real money, no
            investment advice, and historical simulations do not predict future outcomes.
          </p>
        </div>

        <a
          href="https://www.tradingview.com"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-[#E6EEF9] hover:text-sky-300 transition-colors shrink-0 font-medium"
        >
          <span>Charting powered by TradingView Lightweight Charts™</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </footer>
  )
}
