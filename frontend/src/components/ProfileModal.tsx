import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Check,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  Star,
  Trash2,
  Trophy,
  User,
  Wallet,
  X,
} from 'lucide-react'
import { ApiError } from '../api/client'
import { useCurrency } from '../context/CurrencyContext'
import { useProfile } from '../context/ProfileContext'
import { useToast } from './Toast'
import { getHighlights } from '../storage/highlights'
import { loadPracticeWallet } from '../storage/practiceWallet'
import { loadTestScores } from '../storage/testScores'

type AuthTab = 'login' | 'register'

const ALL_MODULE_IDS = ['quiz-1', 'quiz-2', 'quiz-3', 'mcq-1', 'mcq-2', 'mcq-3']

function formatMemberDate(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return ''
  }
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Just now'
  try {
    const d = new Date(iso)
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return 'Just now'
  }
}

export function ProfileModal() {
  const {
    user,
    syncStatus,
    lastSyncedAt,
    modalOpen,
    closeModal,
    register,
    login,
    logout,
    syncNow,
    updatePassword,
    deleteProfile,
  } = useProfile()
  const { formatMoney } = useCurrency()
  const { showToast } = useToast()

  const [authTab, setAuthTab] = useState<AuthTab>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  // Signed-in sub-panels
  const [showChangePw, setShowChangePw] = useState(false)
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [pwLoading, setPwLoading] = useState(false)

  const [showDelete, setShowDelete] = useState(false)
  const [deletePw, setDeletePw] = useState('')
  const [deleteErr, setDeleteErr] = useState<string | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const [syncFlash, setSyncFlash] = useState(false)
  const [rateLimitSec, setRateLimitSec] = useState(0)

  // Live 1-second countdown when rate-limited (HTTP 429)
  useEffect(() => {
    if (rateLimitSec <= 0) return
    const timer = window.setInterval(() => {
      setRateLimitSec((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [rateLimitSec])

  const formatCountdown = (secs: number): string => {
    const m = Math.floor(secs / 60)
    const s = secs % 60
    return `${m}:${String(s).padStart(2, '0')}`
  }

  // Close on Escape + reliable body scroll lock while modal is open
  useEffect(() => {
    if (!modalOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [modalOpen, closeModal])

  // Reset transient form errors when opening/switching tabs
  useEffect(() => {
    if (!modalOpen) {
      setAuthError(null)
      setShowChangePw(false)
      setShowDelete(false)
      setPwMsg(null)
      setDeleteErr(null)
      setCurPw('')
      setNewPw('')
      setDeletePw('')
      setRateLimitSec(0)
    }
  }, [modalOpen])

  const summary = useMemo(() => {
    if (!modalOpen) return null
    const highlights = getHighlights()
    const wallet = loadPracticeWallet()
    const scores = loadTestScores()
    const totalClosed = wallet.closedTrades.length
    const closedWins = wallet.closedTrades.filter((t) => t.profitLoss >= 0).length
    const winRatePct = totalClosed > 0 ? Math.round((closedWins / totalClosed) * 100) : null
    const completedModules = ALL_MODULE_IDS.filter((id) => Boolean(scores[id])).length
    const totalTrades = wallet.openPositions.length + totalClosed

    return {
      favoritesCount: highlights.length,
      usdBalance: wallet.usdBalance,
      inrBalance: wallet.inrBalance,
      totalTrades,
      totalClosed,
      closedWins,
      winRatePct,
      completedModules,
    }
  }, [modalOpen, user, lastSyncedAt])

  if (!modalOpen) return null

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setAuthError(null)

    const cleanUser = username.trim()
    if (cleanUser.length < 3) {
      setAuthError('User ID must be at least 3 characters (letters, numbers, _ or -).')
      return
    }
    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters long.')
      return
    }
    if (authTab === 'register' && password !== confirmPassword) {
      setAuthError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      if (authTab === 'register') {
        await register(cleanUser, password)
        showToast(`Profile @${cleanUser} created & synced`, {
          tone: 'emerald',
          icon: 'cloud',
        })
      } else {
        await login(cleanUser, password)
        showToast(`Logged in as @${cleanUser}`, {
          tone: 'sky',
          icon: 'cloud',
        })
      }
      setUsername('')
      setPassword('')
      setConfirmPassword('')
      setRateLimitSec(0)
      closeModal()
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        setRateLimitSec(err.retryAfterSeconds ?? 60)
      }
      setAuthError(err instanceof Error ? err.message : 'Unable to continue right now.')
    } finally {
      setSubmitting(false)
    }
  }

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setPwMsg(null)
    if (newPw.length < 6) {
      setPwMsg({ type: 'err', text: 'New password must be at least 6 characters.' })
      return
    }
    setPwLoading(true)
    try {
      await updatePassword(curPw, newPw)
      setCurPw('')
      setNewPw('')
      setRateLimitSec(0)
      setPwMsg({ type: 'ok', text: 'Password updated cleanly.' })
      showToast('Password updated', { tone: 'emerald', icon: 'check' })
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        setRateLimitSec(err.retryAfterSeconds ?? 60)
      }
      setPwMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update password.',
      })
    } finally {
      setPwLoading(false)
    }
  }

  const handleDeleteSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setDeleteErr(null)
    if (!deletePw) {
      setDeleteErr('Enter your password to confirm deletion.')
      return
    }
    setDeleteLoading(true)
    try {
      await deleteProfile(deletePw)
      setRateLimitSec(0)
      showToast('Profile deleted · switched to Guest Mode', {
        tone: 'slate',
        icon: 'info',
      })
      closeModal()
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        setRateLimitSec(err.retryAfterSeconds ?? 60)
      }
      setDeleteErr(err instanceof Error ? err.message : 'Could not delete profile.')
    } finally {
      setDeleteLoading(false)
    }
  }

  const handleSyncNow = async () => {
    setSyncFlash(false)
    await syncNow()
    setSyncFlash(true)
    showToast('Profile synced', { tone: 'emerald', icon: 'cloud' })
    window.setTimeout(() => setSyncFlash(false), 1800)
  }

  const initialLetter = user ? user.username.slice(0, 1).toUpperCase() : 'U'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={closeModal}
    >
      <div
        className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-[24px] bg-[#0D1322]/95 backdrop-blur-xl border border-white/[0.12] shadow-2xl p-6 space-y-5 animate-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ================================================================
         * GUEST VIEW: OPTIONAL LOGIN / CREATE PROFILE
         * ================================================================ */}
        {!user ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
                  <User className="w-5 h-5 text-sky-300" strokeWidth={1.75} />
                </div>
                <div>
                  <h2
                    id="profile-modal-title"
                    className="font-display text-lg font-bold tracking-[-0.02em] text-white"
                  >
                    {authTab === 'login' ? 'Login' : 'Create Profile'}
                  </h2>
                  <p className="text-xs text-[#94A3B8]">
                    Just a User ID &amp; password — no email required.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeModal}
                aria-label="Close profile dialog"
                className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Segmented Pill Toggle */}
            <div className="glass-inset grid grid-cols-2 gap-1 p-1 rounded-full">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login')
                  setAuthError(null)
                }}
                className={`h-8 rounded-full text-xs transition-all ${
                  authTab === 'login'
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register')
                  setAuthError(null)
                }}
                className={`h-8 rounded-full text-xs transition-all ${
                  authTab === 'register'
                    ? 'glass-pill-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Create Profile
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-userid"
                  className="text-xs font-medium text-[#CBD5E1] block"
                >
                  User ID
                </label>
                <input
                  id="profile-userid"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={authTab === 'login' ? 'Enter your User ID' : 'Choose a User ID'}
                  maxLength={24}
                  required
                  className="w-full h-10 px-3.5 rounded-xl bg-black/35 border border-white/[0.10] focus:border-sky-400/50 text-sm text-white placeholder:text-[#64748B] focus:outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-password"
                  className="text-xs font-medium text-[#CBD5E1] block"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="profile-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      authTab === 'login' ? 'Enter your password' : 'At least 6 characters'
                    }
                    maxLength={128}
                    required
                    className="w-full h-10 pl-3.5 pr-10 rounded-xl bg-black/35 border border-white/[0.10] focus:border-sky-400/50 text-sm text-white placeholder:text-[#64748B] focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white p-1"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
              </div>

              {authTab === 'register' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-confirm-password"
                    className="text-xs font-medium text-[#CBD5E1] block"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="profile-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    maxLength={128}
                    required
                    className="w-full h-10 px-3.5 rounded-xl bg-black/35 border border-white/[0.10] focus:border-sky-400/50 text-sm text-white placeholder:text-[#64748B] focus:outline-none transition-colors"
                  />
                </div>
              )}

              {authError && (
                <div className="rounded-xl bg-rose-500/12 border border-rose-400/30 px-3.5 py-2 text-xs text-rose-200">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || rateLimitSec > 0}
                className="w-full h-10 rounded-full bg-white hover:bg-slate-100 disabled:opacity-50 text-[#070B14] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors tabular-nums"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {rateLimitSec > 0
                    ? `Wait ${formatCountdown(rateLimitSec)}`
                    : authTab === 'login'
                      ? 'Login'
                      : 'Create Profile'}
                </span>
              </button>
            </form>

            <p className="text-xs text-[#94A3B8] leading-relaxed text-center px-1">
              {authTab === 'register'
                ? 'Optional — saves your Favorites, Play Money trades, Quiz scores, and Currency. Your current guest progress will be imported automatically.'
                : 'Your saved Favorites, Play Money tracker, and Quiz scores will load right away.'}
            </p>
          </>
        ) : (
          /* ================================================================
           * SIGNED-IN VIEW: PROFILE HUB & SAVED TRACKER SUMMARY
           * ================================================================ */
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500/30 to-emerald-500/25 border border-sky-400/30 flex items-center justify-center font-display text-lg font-bold text-white shrink-0">
                  {initialLetter}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2
                      id="profile-modal-title"
                      className="font-display text-lg font-bold tracking-[-0.02em] text-white truncate"
                    >
                      @{user.username}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                        syncStatus === 'offline'
                          ? 'bg-amber-500/12 border-amber-400/25 text-amber-300'
                          : syncStatus === 'syncing'
                            ? 'bg-sky-500/12 border-sky-400/25 text-sky-300'
                            : 'bg-emerald-500/12 border-emerald-400/25 text-emerald-300'
                      }`}
                    >
                      {syncStatus === 'offline' ? (
                        <CloudOff className="w-3 h-3" />
                      ) : syncStatus === 'syncing' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Cloud className="w-3 h-3" />
                      )}
                      <span>
                        {syncStatus === 'offline'
                          ? 'Offline · saved locally'
                          : syncStatus === 'syncing'
                            ? 'Syncing…'
                            : 'Synced'}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Member since {formatMemberDate(user.createdAt)} · Last sync{' '}
                    {formatSyncTime(lastSyncedAt)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeModal}
                aria-label="Close profile hub"
                className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* 2x2 Saved Tracker Summary Grid */}
            {summary && (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                    <Star className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                    Pinned Favorites
                  </span>
                  <p className="font-display text-base font-bold text-white tabular-nums">
                    {summary.favoritesCount}{' '}
                    <span className="text-xs font-sans font-normal text-[#94A3B8]">
                      {summary.favoritesCount === 1 ? 'asset' : 'assets'}
                    </span>
                  </p>
                </div>

                <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                    <Wallet className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
                    Play Money
                  </span>
                  <p className="font-display text-sm font-bold text-white tabular-nums truncate">
                    {formatMoney(summary.usdBalance, '$')}
                  </p>
                  <p className="text-[11px] text-[#64748B] tabular-nums">
                    {summary.totalTrades} {summary.totalTrades === 1 ? 'trade' : 'trades'} logged
                  </p>
                </div>

                <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-1">
                  <span className="text-[11px] text-[#94A3B8] block">Trade Win Rate</span>
                  {summary.winRatePct !== null ? (
                    <>
                      <p className="font-display text-base font-bold text-emerald-300 tabular-nums">
                        {summary.winRatePct}%
                      </p>
                      <p className="text-[11px] text-[#64748B] tabular-nums">
                        {summary.closedWins} / {summary.totalClosed} closed green
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-[#64748B] pt-0.5">No closed trades yet</p>
                  )}
                </div>

                <div className="rounded-[16px] bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                    <Trophy className="w-3.5 h-3.5 text-sky-400" strokeWidth={1.75} />
                    Learn Progress
                  </span>
                  <p className="font-display text-base font-bold text-white tabular-nums">
                    {summary.completedModules} / 6
                  </p>
                  <p className="text-[11px] text-[#64748B]">Test sets completed</p>
                </div>
              </div>
            )}

            {/* Quick Actions */}
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncStatus === 'syncing'}
                  className="h-9 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  {syncFlash ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2.2} />
                      <span className="text-emerald-300">Saved!</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span>Sync Now</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowChangePw((v) => !v)
                    setShowDelete(false)
                    setPwMsg(null)
                  }}
                  className="h-9 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Change Password</span>
                </button>
              </div>

              {/* Expandable Change Password Form */}
              {showChangePw && (
                <form
                  onSubmit={handlePasswordSubmit}
                  className="rounded-[16px] bg-black/30 border border-white/[0.08] p-3.5 space-y-2.5 animate-fade-soft"
                >
                  <input
                    type="password"
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    placeholder="Current password"
                    required
                    className="w-full h-9 px-3 rounded-xl bg-black/40 border border-white/[0.10] text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-sky-400/50"
                  />
                  <input
                    type="password"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    required
                    className="w-full h-9 px-3 rounded-xl bg-black/40 border border-white/[0.10] text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-sky-400/50"
                  />
                  {pwMsg && (
                    <p
                      className={`text-xs ${
                        pwMsg.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {pwMsg.text}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={pwLoading || rateLimitSec > 0}
                    className="w-full h-8 rounded-full bg-white text-[#070B14] text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 tabular-nums"
                  >
                    {rateLimitSec > 0
                      ? `Wait ${formatCountdown(rateLimitSec)}`
                      : pwLoading
                        ? 'Updating…'
                        : 'Save New Password'}
                  </button>
                </form>
              )}

              {/* Log Out + Subtle Danger Zone */}
              <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await logout()
                    showToast('Logged out · Guest Mode active', {
                      tone: 'slate',
                      icon: 'info',
                    })
                    closeModal()
                  }}
                  className="h-9 px-4 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Log Out</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowDelete((v) => !v)
                    setShowChangePw(false)
                    setDeleteErr(null)
                  }}
                  className="h-9 px-3 rounded-full text-xs font-medium text-rose-300/75 hover:text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Delete Profile</span>
                </button>
              </div>

              {showDelete && (
                <form
                  onSubmit={handleDeleteSubmit}
                  className="rounded-[16px] bg-rose-500/[0.07] border border-rose-400/25 p-3.5 space-y-2.5 animate-fade-soft"
                >
                  <p className="text-xs text-rose-200">
                    This permanently deletes <strong>@{user.username}</strong> and its synced cloud
                    copy. Enter your password to confirm:
                  </p>
                  <input
                    type="password"
                    value={deletePw}
                    onChange={(e) => setDeletePw(e.target.value)}
                    placeholder="Your password"
                    required
                    className="w-full h-9 px-3 rounded-xl bg-black/45 border border-rose-400/30 text-xs text-white placeholder:text-[#64748B] focus:outline-none"
                  />
                  {deleteErr && <p className="text-xs text-rose-300">{deleteErr}</p>}
                  <button
                    type="submit"
                    disabled={deleteLoading || rateLimitSec > 0}
                    className="w-full h-8 rounded-full bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold disabled:opacity-50 transition-colors tabular-nums"
                  >
                    {rateLimitSec > 0
                      ? `Wait ${formatCountdown(rateLimitSec)}`
                      : deleteLoading
                        ? 'Deleting…'
                        : 'Permanently Delete Profile'}
                  </button>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
