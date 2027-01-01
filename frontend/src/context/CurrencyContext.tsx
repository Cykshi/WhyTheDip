import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { fetchFxRates } from '../api/client'
import type { CurrencyCode, DisplayCurrencyMode } from '../types'

const STORAGE_KEY = 'whythedip_currency_v1'

export interface CurrencyMeta {
  code: CurrencyCode
  symbol: string
  name: string
  zeroDecimal: boolean
}

export const CURRENCY_LIST: readonly CurrencyMeta[] = [
  { code: 'USD', symbol: '$', name: 'US Dollar', zeroDecimal: false },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', zeroDecimal: false },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', zeroDecimal: false },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', zeroDecimal: true },
  { code: 'EUR', symbol: '€', name: 'Euro', zeroDecimal: false },
  { code: 'GBP', symbol: '£', name: 'British Pound', zeroDecimal: false },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', zeroDecimal: true },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', zeroDecimal: false },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', zeroDecimal: false },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', zeroDecimal: false },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', zeroDecimal: false },
] as const

const CURRENCY_BY_CODE: Record<CurrencyCode, CurrencyMeta> = CURRENCY_LIST.reduce(
  (acc, item) => {
    acc[item.code] = item
    return acc
  },
  {} as Record<CurrencyCode, CurrencyMeta>,
)

const DEFAULT_FALLBACK_RATES: Record<string, number> = {
  USD: 1.0,
  INR: 86.5,
  CNY: 7.25,
  KRW: 1440.0,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 152.0,
  AED: 3.6725,
  SGD: 1.34,
  CAD: 1.42,
  AUD: 1.58,
  CHF: 0.89,
}

export function normalizeCurrencyCode(raw: string | undefined | null): CurrencyCode {
  if (!raw) return 'USD'
  const clean = raw.trim().toUpperCase()
  if (clean === '₹' || clean === 'INR') return 'INR'
  if (clean === '$' || clean === 'USD') return 'USD'
  if (clean in CURRENCY_BY_CODE) return clean as CurrencyCode
  return 'USD'
}

export function getCurrencyMeta(code: CurrencyCode): CurrencyMeta {
  return CURRENCY_BY_CODE[code] ?? CURRENCY_BY_CODE.USD
}

export function getQuickStakePresets(currencyCode: string): number[] {
  const code = normalizeCurrencyCode(currencyCode)
  switch (code) {
    case 'INR':
      return [500, 2000, 5000]
    case 'CNY':
      return [50, 300, 1000]
    case 'KRW':
      return [10000, 50000, 100000]
    case 'JPY':
      return [1500, 5000, 15000]
    case 'AED':
      return [50, 200, 500]
    default:
      return [10, 50, 100]
  }
}

export function getWhatIfPresets(currencyCode: string): number[] {
  const code = normalizeCurrencyCode(currencyCode)
  switch (code) {
    case 'INR':
      return [500, 2000, 10000, 50000]
    case 'CNY':
      return [50, 300, 1000, 5000]
    case 'KRW':
      return [10000, 50000, 200000, 1000000]
    case 'JPY':
      return [1500, 5000, 20000, 100000]
    case 'AED':
      return [50, 200, 1000, 5000]
    default:
      return [10, 50, 100, 1000]
  }
}

export interface FormatMoneyOptions {
  compact?: boolean
  alreadyConverted?: boolean
  signed?: boolean
  targetCode?: CurrencyCode
  kind?: 'price' | 'amount'
}

export function formatValueInCurrency(
  amount: number,
  code: CurrencyCode,
  opts?: { compact?: boolean; signed?: boolean; kind?: 'price' | 'amount' },
): string {
  const meta = getCurrencyMeta(code)
  const sym = meta.symbol
  if (!Number.isFinite(amount)) return `${sym}—`

  const isNeg = amount < 0
  const abs = Math.abs(amount)
  const space = code === 'AED' ? ' ' : ''
  const locale = code === 'INR' ? 'en-IN' : 'en-US'

  if (opts?.compact) {
    const signPrefix = isNeg ? '-' : opts?.signed && amount > 0 ? '+' : ''
    if (abs >= 1_000_000_000_000) {
      return `${signPrefix}${sym}${space}${(abs / 1_000_000_000_000).toFixed(2)}T`
    }
    if (abs >= 1_000_000_000) {
      return `${signPrefix}${sym}${space}${(abs / 1_000_000_000).toFixed(2)}B`
    }
    if (abs >= 1_000_000) {
      return `${signPrefix}${sym}${space}${(abs / 1_000_000).toFixed(2)}M`
    }
    if (abs >= 1_000) {
      return `${signPrefix}${sym}${space}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`
    }
  }

  let decimals = meta.zeroDecimal ? 0 : 2
  if (opts?.kind === 'amount') {
    // Clean 2 decimals for cash, invested amounts, current values & P/L (0 for KRW/JPY),
    // only extending when a non-zero amount is strictly under 0.01
    if (!meta.zeroDecimal && abs > 0 && abs < 0.01) {
      decimals = abs < 0.001 ? 5 : 4
    }
  } else {
    // Smart Micro-Cap Protection for asset prices: never round tiny prices (< 1) to ₩0 / ¥0
    if (abs > 0 && abs < 0.0001) {
      decimals = 7
    } else if (abs > 0 && abs < 0.001) {
      decimals = 6
    } else if (abs > 0 && abs < 0.01) {
      decimals = 5
    } else if (abs > 0 && abs < 1) {
      decimals = 4
    }
  }

  const roundedIsZero = Number(abs.toFixed(decimals)) === 0
  const signPrefix = roundedIsZero
    ? ''
    : isNeg
      ? '-'
      : opts?.signed && amount > 0
        ? '+'
        : ''

  const formatted = (roundedIsZero ? 0 : abs).toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
  return `${signPrefix}${sym}${space}${formatted}`
}

function loadSavedMode(): DisplayCurrencyMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return 'AUTO'
    if (raw === 'AUTO') return 'AUTO'
    if (raw in CURRENCY_BY_CODE) return raw as CurrencyCode
  } catch {
    // ignore storage errors
  }
  return 'AUTO'
}

interface CurrencyContextValue {
  mode: DisplayCurrencyMode
  setMode: (mode: DisplayCurrencyMode) => void
  rates: Record<string, number>
  fxSource: string
  fxUpdatedAt: string | null
  fxIsFallback: boolean
  getEffectiveCurrency: (nativeCurrency: string) => CurrencyCode
  getConversionFactor: (fromCode: string, toCode?: string) => number
  convertPrice: (value: number, nativeCurrency: string, toCode?: string) => number
  formatMoney: (
    value: number,
    nativeCurrency: string,
    opts?: FormatMoneyOptions,
  ) => string
  formatCompactMoneyString: (rawValue: string, nativeCurrency: string) => string
  isConverted: (nativeCurrency: string) => boolean
  getQuickStakePresets: (currencyCode: string) => number[]
  getWhatIfPresets: (currencyCode: string) => number[]
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null)

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<DisplayCurrencyMode>(() => loadSavedMode())
  const [rates, setRates] = useState<Record<string, number>>(DEFAULT_FALLBACK_RATES)
  const [fxSource, setFxSource] = useState<string>('fallback')
  const [fxUpdatedAt, setFxUpdatedAt] = useState<string | null>(null)
  const [fxIsFallback, setFxIsFallback] = useState<boolean>(true)

  useEffect(() => {
    const controller = new AbortController()
    fetchFxRates(controller.signal)
      .then((res) => {
        if (res?.rates && typeof res.rates === 'object') {
          setRates({ ...DEFAULT_FALLBACK_RATES, ...res.rates, USD: 1.0 })
          setFxSource(res.source || 'frankfurter')
          setFxUpdatedAt(res.updatedAt || null)
          setFxIsFallback(Boolean(res.isFallback))
        }
      })
      .catch(() => {
        // Keep safe reference rates silently if offline
      })
    return () => controller.abort()
  }, [])

  const setMode = useCallback((next: DisplayCurrencyMode) => {
    setModeState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
      window.dispatchEvent(new Event('whythedip:local-changed'))
    } catch {
      // ignore storage errors
    }
  }, [])

  // Live hydration when a signed-in profile loads saved currency preference
  useEffect(() => {
    const onHydrated = () => {
      setModeState(loadSavedMode())
    }
    window.addEventListener('whythedip:profile-hydrated', onHydrated)
    return () => window.removeEventListener('whythedip:profile-hydrated', onHydrated)
  }, [])

  const getEffectiveCurrency = useCallback(
    (nativeCurrency: string): CurrencyCode => {
      const nativeCode = normalizeCurrencyCode(nativeCurrency)
      return mode === 'AUTO' ? nativeCode : mode
    },
    [mode],
  )

  const getConversionFactor = useCallback(
    (fromCode: string, toCode?: string): number => {
      const src = normalizeCurrencyCode(fromCode)
      const dst = toCode ? normalizeCurrencyCode(toCode) : getEffectiveCurrency(src)
      if (src === dst) return 1
      const srcRate = rates[src]
      const dstRate = rates[dst]
      if (!srcRate || !dstRate || srcRate <= 0 || dstRate <= 0) return 1
      return dstRate / srcRate
    },
    [rates, getEffectiveCurrency],
  )

  const convertPrice = useCallback(
    (value: number, nativeCurrency: string, toCode?: string): number => {
      if (!Number.isFinite(value)) return value
      return value * getConversionFactor(nativeCurrency, toCode)
    },
    [getConversionFactor],
  )

  const formatMoney = useCallback(
    (value: number, nativeCurrency: string, opts?: FormatMoneyOptions): string => {
      const targetCode = opts?.targetCode ?? getEffectiveCurrency(nativeCurrency)
      const finalVal = opts?.alreadyConverted
        ? value
        : convertPrice(value, nativeCurrency, targetCode)
      return formatValueInCurrency(finalVal, targetCode, {
        compact: opts?.compact,
        signed: opts?.signed,
        kind: opts?.kind,
      })
    },
    [getEffectiveCurrency, convertPrice],
  )

  const formatCompactMoneyString = useCallback(
    (rawValue: string, nativeCurrency: string): string => {
      if (!rawValue) return rawValue
      const trimmed = rawValue.trim()
      // Match monetary compact strings like "$3.42T", "$12.4M", "₹18.5B", "$450K", "$12,340"
      const match = /^([\$₹€£¥₩])\s*([\d,]+(?:\.\d+)?)\s*([TBMK])?$/i.exec(trimmed)
      if (!match) return rawValue
      const sym = match[1]
      const num = Number(match[2].replace(/,/g, ''))
      if (!Number.isFinite(num)) return rawValue
      const suffix = (match[3] || '').toUpperCase()
      const mult =
        suffix === 'T'
          ? 1_000_000_000_000
          : suffix === 'B'
            ? 1_000_000_000
            : suffix === 'M'
              ? 1_000_000
              : suffix === 'K'
                ? 1_000
                : 1
      const sourceCode = sym === '₹' ? 'INR' : sym === '$' ? 'USD' : normalizeCurrencyCode(nativeCurrency)
      return formatMoney(num * mult, sourceCode, { compact: true })
    },
    [formatMoney],
  )

  const isConverted = useCallback(
    (nativeCurrency: string): boolean => {
      if (mode === 'AUTO') return false
      return normalizeCurrencyCode(nativeCurrency) !== mode
    },
    [mode],
  )

  const value = useMemo<CurrencyContextValue>(
    () => ({
      mode,
      setMode,
      rates,
      fxSource,
      fxUpdatedAt,
      fxIsFallback,
      getEffectiveCurrency,
      getConversionFactor,
      convertPrice,
      formatMoney,
      formatCompactMoneyString,
      isConverted,
      getQuickStakePresets,
      getWhatIfPresets,
    }),
    [
      mode,
      setMode,
      rates,
      fxSource,
      fxUpdatedAt,
      fxIsFallback,
      getEffectiveCurrency,
      getConversionFactor,
      convertPrice,
      formatMoney,
      formatCompactMoneyString,
      isConverted,
    ],
  )

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext)
  if (!ctx) {
    throw new Error('useCurrency must be used within a CurrencyProvider')
  }
  return ctx
}
