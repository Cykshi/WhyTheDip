import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

interface ErrorBoundaryProps {
  children: ReactNode
  label?: string
  minHeightClass?: string
}

interface ErrorBoundaryState {
  hasError: boolean
}

/**
 * Lightweight dark-glass error boundary for React.lazy() + Suspense chunks.
 * Shows a clean reload card if a lazy chunk fails offline or after a deploy.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error handled gracefully by fallback UI
  }

  private handleReset = () => {
    this.setState({ hasError: false })
  }

  render() {
    if (this.state.hasError) {
      const label = this.props.label || 'This view'
      return (
        <div
          role="alert"
          className={`w-full rounded-[20px] glass-card border border-rose-400/20 p-6 flex flex-col items-center justify-center text-center gap-3 ${
            this.props.minHeightClass ?? 'min-h-[220px]'
          }`}
        >
          <AlertCircle className="w-5 h-5 text-rose-400" strokeWidth={1.75} />
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-white">
              {label} failed to load
            </p>
            <p className="text-xs text-[#94A3B8] max-w-sm">
              Check your connection or reload to fetch the latest app files.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="px-3.5 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-medium text-white transition-colors"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-full bg-white text-[#070B14] hover:bg-slate-100 text-xs font-semibold transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Reload</span>
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export function LazyPanelSkeleton({
  label = 'Loading view…',
  heightClass = 'min-h-[260px]',
}: {
  label?: string
  heightClass?: string
}) {
  return (
    <div
      className={`w-full rounded-[20px] bg-white/[0.025] border border-white/[0.07] flex items-center justify-center gap-2 text-xs text-[#94A3B8] ${heightClass}`}
    >
      <RefreshCw className="w-4 h-4 animate-spin text-sky-400" strokeWidth={1.75} />
      <span>{label}</span>
    </div>
  )
}
