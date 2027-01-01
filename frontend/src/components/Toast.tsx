import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  CheckCircle2,
  Cloud,
  Info,
  Sparkles,
  Star,
  Wallet,
} from 'lucide-react'

export type ToastTone = 'emerald' | 'coral' | 'sky' | 'amber' | 'violet' | 'slate'
export type ToastIcon = 'check' | 'star' | 'wallet' | 'cloud' | 'info' | 'sparkles'

export interface ToastOptions {
  tone?: ToastTone
  icon?: ToastIcon
  durationMs?: number
}

interface ToastItem {
  id: number
  text: string
  tone: ToastTone
  icon: ToastIcon
  exiting: boolean
}

interface ToastContextValue {
  showToast: (text: string, opts?: ToastOptions) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const MAX_TOASTS = 3
const DEFAULT_DURATION_MS = 2400

const TONE_STYLES: Record<ToastTone, { box: string; icon: string }> = {
  emerald: {
    box: 'bg-[#0B141D]/95 border-emerald-400/35 text-emerald-100',
    icon: 'text-emerald-300',
  },
  coral: {
    box: 'bg-[#170D14]/95 border-rose-400/35 text-rose-100',
    icon: 'text-rose-300',
  },
  sky: {
    box: 'bg-[#0B1422]/95 border-sky-400/35 text-sky-100',
    icon: 'text-sky-300',
  },
  amber: {
    box: 'bg-[#16130B]/95 border-amber-400/40 text-amber-100',
    icon: 'text-amber-300',
  },
  violet: {
    box: 'bg-[#130E20]/95 border-violet-400/40 text-violet-100',
    icon: 'text-violet-300',
  },
  slate: {
    box: 'bg-[#0D1322]/95 border-white/[0.15] text-[#E2E8F0]',
    icon: 'text-[#94A3B8]',
  },
}

function renderToastIcon(icon: ToastIcon, cls: string, tone: ToastTone) {
  switch (icon) {
    case 'star':
      return (
        <Star
          className={`w-3.5 h-3.5 shrink-0 ${
            tone === 'amber' ? 'fill-amber-300 text-amber-300' : cls
          }`}
          strokeWidth={1.75}
        />
      )
    case 'wallet':
      return <Wallet className={`w-3.5 h-3.5 shrink-0 ${cls}`} strokeWidth={1.75} />
    case 'cloud':
      return <Cloud className={`w-3.5 h-3.5 shrink-0 ${cls}`} strokeWidth={1.75} />
    case 'sparkles':
      return <Sparkles className={`w-3.5 h-3.5 shrink-0 ${cls}`} strokeWidth={1.75} />
    case 'info':
      return <Info className={`w-3.5 h-3.5 shrink-0 ${cls}`} strokeWidth={1.75} />
    default:
      return <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${cls}`} strokeWidth={1.75} />
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextIdRef = useRef(1)
  const timersRef = useRef<Map<number, number[]>>(new Map())

  const dismiss = useCallback((id: number) => {
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, exiting: true } : t)),
    )
    const removeTimer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
      timersRef.current.delete(id)
    }, 180)
    const list = timersRef.current.get(id) ?? []
    list.push(removeTimer)
    timersRef.current.set(id, list)
  }, [])

  const showToast = useCallback(
    (text: string, opts?: ToastOptions) => {
      const id = nextIdRef.current++
      const tone: ToastTone = opts?.tone ?? 'slate'
      const icon: ToastIcon = opts?.icon ?? 'check'
      const durationMs = opts?.durationMs ?? DEFAULT_DURATION_MS

      setToasts((prev) => {
        const next = [...prev, { id, text, tone, icon, exiting: false }]
        return next.slice(-MAX_TOASTS)
      })

      const hideTimer = window.setTimeout(() => {
        dismiss(id)
      }, durationMs)
      timersRef.current.set(id, [hideTimer])
    },
    [dismiss],
  )

  useEffect(() => {
    const timersMap = timersRef.current
    return () => {
      for (const ids of timersMap.values()) {
        for (const t of ids) window.clearTimeout(t)
      }
      timersMap.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      {/* Unified Glass Toast Stack (bottom-right on desktop, bottom-center on mobile) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-5 z-[70] flex flex-col items-center sm:items-end gap-2 pointer-events-none max-w-[calc(100vw-2rem)]"
        >
          {toasts.map((item) => {
            const style = TONE_STYLES[item.tone]
            return (
              <button
                key={item.id}
                type="button"
                role="status"
                onClick={() => dismiss(item.id)}
                className={`pointer-events-auto rounded-full px-4 py-2 text-xs font-semibold border backdrop-blur-xl shadow-2xl inline-flex items-center gap-2 transition-all duration-150 cursor-pointer animate-toast-in ${
                  style.box
                } ${item.exiting ? 'opacity-0 translate-y-1.5 scale-95' : 'opacity-100'}`}
              >
                {renderToastIcon(item.icon, style.icon, item.tone)}
                <span className="truncate max-w-[320px] sm:max-w-[380px]">{item.text}</span>
              </button>
            )
          })}
        </div>
      )}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    return { showToast: () => {} }
  }
  return ctx
}
