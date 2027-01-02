import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { API_BASE, apiFetch, apiRequestJson } from '../api/client'
import {
  getHighlights,
  HIGHLIGHTS_STORAGE_KEY,
} from '../storage/highlights'
import {
  createInitialWallet,
  loadPracticeWallet,
  WALLET_STORAGE_KEY,
} from '../storage/practiceWallet'
import {
  hydrateTestScoresPayload,
  loadTestScoresSyncPayload,
  type TestScoresSyncPayload,
} from '../storage/testScores'
import type { DisplayCurrencyMode, HighlightItem, PracticeWalletState } from '../types'

const LEGACY_AUTH_TOKEN_STORAGE_KEY = 'whythedip_auth_token_v1'
export const CURRENCY_STORAGE_KEY = 'whythedip_currency_v1'
export const PROFILE_HYDRATED_EVENT = 'whythedip:profile-hydrated'
export const PROFILE_LOCAL_CHANGED_EVENT = 'whythedip:local-changed'

export type SyncStatus = 'idle' | 'synced' | 'syncing' | 'offline'

export interface ProfileUser {
  username: string
  createdAt: string
}

export interface ProfilePayload {
  highlights?: HighlightItem[]
  wallet?: Partial<PracticeWalletState>
  testScores?: TestScoresSyncPayload
  preferences?: {
    currency?: DisplayCurrencyMode
  }
  updatedAt?: string
}

interface ProfileContextValue {
  user: ProfileUser | null
  initializing: boolean
  syncStatus: SyncStatus
  lastSyncedAt: string | null
  modalOpen: boolean
  openModal: () => void
  closeModal: () => void
  register: (username: string, password: string) => Promise<void>
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  syncNow: () => Promise<void>
  updatePassword: (currentPassword: string, newPassword: string) => Promise<void>
  deleteProfile: (password: string) => Promise<void>
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

export function notifyProfileDataChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PROFILE_LOCAL_CHANGED_EVENT))
  }
}

function clearLegacyStoredToken(): void {
  try {
    window.localStorage.removeItem(LEGACY_AUTH_TOKEN_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function readStoredCurrency(): DisplayCurrencyMode {
  try {
    const raw = window.localStorage.getItem(CURRENCY_STORAGE_KEY)
    if (raw) return raw.trim().toUpperCase() as DisplayCurrencyMode
  } catch {
    // ignore
  }
  return 'AUTO'
}

function snapshotLocalState(): ProfilePayload {
  return {
    highlights: getHighlights(),
    wallet: loadPracticeWallet(),
    testScores: loadTestScoresSyncPayload(),
    preferences: {
      currency: readStoredCurrency(),
    },
  }
}

function hydrateLocalFromProfile(data: ProfilePayload | undefined | null): void {
  if (!data || typeof data !== 'object') return
  try {
    if (Array.isArray(data.highlights)) {
      window.localStorage.setItem(
        HIGHLIGHTS_STORAGE_KEY,
        JSON.stringify(data.highlights),
      )
    }
    if (data.wallet && typeof data.wallet === 'object' && Object.keys(data.wallet).length > 0) {
      const base = createInitialWallet()
      const merged: PracticeWalletState = {
        usdBalance:
          typeof data.wallet.usdBalance === 'number' && Number.isFinite(data.wallet.usdBalance)
            ? data.wallet.usdBalance
            : base.usdBalance,
        inrBalance:
          typeof data.wallet.inrBalance === 'number' && Number.isFinite(data.wallet.inrBalance)
            ? data.wallet.inrBalance
            : base.inrBalance,
        openPositions: Array.isArray(data.wallet.openPositions)
          ? data.wallet.openPositions
          : [],
        closedTrades: Array.isArray(data.wallet.closedTrades)
          ? data.wallet.closedTrades
          : [],
      }
      window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(merged))
    }
    if (data.testScores && typeof data.testScores === 'object') {
      hydrateTestScoresPayload(data.testScores as Record<string, unknown>)
    }
    if (data.preferences?.currency && typeof data.preferences.currency === 'string') {
      window.localStorage.setItem(
        CURRENCY_STORAGE_KEY,
        data.preferences.currency.trim().toUpperCase(),
      )
    }
  } catch {
    // ignore quota errors
  }

  window.dispatchEvent(new Event(PROFILE_HYDRATED_EVENT))
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ProfileUser | null>(null)
  const [initializing, setInitializing] = useState<boolean>(true)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle')
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState<boolean>(false)

  const userRef = useRef<ProfileUser | null>(user)
  userRef.current = user
  const hydratingRef = useRef<boolean>(false)
  const syncTimerRef = useRef<number | null>(null)

  // Clear any legacy Step 1 localStorage token once and quietly hydrate HttpOnly cookie session
  useEffect(() => {
    clearLegacyStoredToken()

    const controller = new AbortController()
    apiFetch(`${API_BASE}/api/profile/me`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) {
          // Not logged in or expired cookie — stay quietly in Guest Mode
          setUser(null)
          setSyncStatus('idle')
          return
        }
        if (!res.ok) {
          setSyncStatus('offline')
          return
        }
        const json = (await res.json()) as {
          user: ProfileUser
          data: ProfilePayload
        }
        hydratingRef.current = true
        hydrateLocalFromProfile(json.data)
        window.setTimeout(() => {
          hydratingRef.current = false
        }, 60)
        setUser(json.user)
        setSyncStatus('synced')
        setLastSyncedAt(json.data?.updatedAt ?? new Date().toISOString())
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        // Backend temporarily unreachable — stay calm and keep local data untouched
        setSyncStatus('idle')
      })
      .finally(() => {
        setInitializing(false)
      })

    return () => controller.abort()
  }, [])

  const pushSync = useCallback(async () => {
    if (!userRef.current) return

    setSyncStatus('syncing')
    try {
      const res = await apiFetch(`${API_BASE}/api/profile/sync`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(snapshotLocalState()),
      })

      if (res.status === 401) {
        setUser(null)
        setSyncStatus('idle')
        return
      }
      if (!res.ok) {
        setSyncStatus('offline')
        return
      }
      const json = (await res.json()) as { ok: boolean; updatedAt?: string }
      setSyncStatus('synced')
      setLastSyncedAt(json.updatedAt ?? new Date().toISOString())
    } catch {
      setSyncStatus('offline')
    }
  }, [])

  // Debounced (500ms) silent auto-sync whenever local profile data changes + auto-retry on browser 'online'
  useEffect(() => {
    const handleLocalChange = () => {
      if (hydratingRef.current) return
      if (!userRef.current) return

      setSyncStatus('syncing')
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current)
      }
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null
        void pushSync()
      }, 500)
    }

    const handleOnline = () => {
      if (!userRef.current) return
      void pushSync()
    }

    window.addEventListener(PROFILE_LOCAL_CHANGED_EVENT, handleLocalChange)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener(PROFILE_LOCAL_CHANGED_EVENT, handleLocalChange)
      window.removeEventListener('online', handleOnline)
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current)
      }
    }
  }, [pushSync])

  const register = useCallback(async (username: string, password: string) => {
    const initialData = snapshotLocalState()
    const json = await apiRequestJson<{
      user: ProfileUser
      data: ProfilePayload
    }>(`${API_BASE}/api/profile/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username.trim(),
        password,
        initialData,
      }),
    })
    setUser(json.user)
    setSyncStatus('synced')
    setLastSyncedAt(json.data?.updatedAt ?? new Date().toISOString())
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const json = await apiRequestJson<{
      user: ProfileUser
      data: ProfilePayload
    }>(`${API_BASE}/api/profile/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username.trim(),
        password,
      }),
    })
    setUser(json.user)
    hydratingRef.current = true
    hydrateLocalFromProfile(json.data)
    window.setTimeout(() => {
      hydratingRef.current = false
    }, 60)
    setSyncStatus('synced')
    setLastSyncedAt(json.data?.updatedAt ?? new Date().toISOString())
  }, [])

  const logout = useCallback(async () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    setUser(null)
    setSyncStatus('idle')
    setLastSyncedAt(null)

    try {
      await apiFetch(`${API_BASE}/api/profile/logout`, {
        method: 'POST',
      })
    } catch {
      // ignore network errors on logout
    }
  }, [])

  const syncNow = useCallback(async () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    await pushSync()
  }, [pushSync])

  const updatePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!userRef.current) throw new Error('You are not logged in.')
      await apiRequestJson<{
        ok: boolean
        updatedAt?: string
      }>(`${API_BASE}/api/profile/password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
    },
    [],
  )

  const deleteProfile = useCallback(async (password: string) => {
    if (!userRef.current) throw new Error('You are not logged in.')
    await apiRequestJson<{ ok: boolean }>(`${API_BASE}/api/profile/me`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password }),
    })
    setUser(null)
    setSyncStatus('idle')
    setLastSyncedAt(null)
  }, [])

  const value = useMemo<ProfileContextValue>(
    () => ({
      user,
      initializing,
      syncStatus,
      lastSyncedAt,
      modalOpen,
      openModal: () => setModalOpen(true),
      closeModal: () => setModalOpen(false),
      register,
      login,
      logout,
      syncNow,
      updatePassword,
      deleteProfile,
    }),
    [
      user,
      initializing,
      syncStatus,
      lastSyncedAt,
      modalOpen,
      register,
      login,
      logout,
      syncNow,
      updatePassword,
      deleteProfile,
    ],
  )

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext)
  if (!ctx) {
    throw new Error('useProfile must be used within a ProfileProvider')
  }
  return ctx
}
