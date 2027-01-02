export const TEST_SCORES_STORAGE_KEY = 'whythedip_test_scores_v1'

export interface ModuleScoreRecord {
  bestScore: number
  total: number
  bestReturnPct?: number
  attempts: number
  updatedAt: number
}

export interface EndlessStats {
  bestStreak: number
  currentStreak: number
  totalPlayed: number
  totalCorrect: number
}

export const DEFAULT_ENDLESS_STATS: EndlessStats = {
  bestStreak: 0,
  currentStreak: 0,
  totalPlayed: 0,
  totalCorrect: 0,
}

export type TestScoresMap = Record<string, ModuleScoreRecord>
export type TestScoresSyncPayload = Record<string, ModuleScoreRecord | EndlessStats>

function normalizeEndlessCandidate(raw: unknown): EndlessStats | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const e = raw as Partial<EndlessStats>
  const hasAnyMetric =
    typeof e.bestStreak === 'number' ||
    typeof e.currentStreak === 'number' ||
    typeof e.totalPlayed === 'number' ||
    typeof e.totalCorrect === 'number'
  if (!hasAnyMetric) return null
  return {
    bestStreak:
      typeof e.bestStreak === 'number' && Number.isFinite(e.bestStreak)
        ? Math.max(0, Math.floor(e.bestStreak))
        : 0,
    currentStreak:
      typeof e.currentStreak === 'number' && Number.isFinite(e.currentStreak)
        ? Math.max(0, Math.floor(e.currentStreak))
        : 0,
    totalPlayed:
      typeof e.totalPlayed === 'number' && Number.isFinite(e.totalPlayed)
        ? Math.max(0, Math.floor(e.totalPlayed))
        : 0,
    totalCorrect:
      typeof e.totalCorrect === 'number' && Number.isFinite(e.totalCorrect)
        ? Math.max(0, Math.floor(e.totalCorrect))
        : 0,
  }
}

function readRawStorageObject(): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(TEST_SCORES_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // ignore storage errors
  }
  return {}
}

function writeRawStorageObject(obj: Record<string, unknown>): void {
  try {
    window.localStorage.setItem(TEST_SCORES_STORAGE_KEY, JSON.stringify(obj))
    window.dispatchEvent(new Event('whythedip:local-changed'))
  } catch {
    // ignore quota errors
  }
}

export function loadTestScores(): TestScoresMap {
  const raw = readRawStorageObject()
  const out: TestScoresMap = {}
  for (const [key, val] of Object.entries(raw)) {
    if (key === 'endless') continue
    if (
      val &&
      typeof val === 'object' &&
      typeof (val as ModuleScoreRecord).bestScore === 'number' &&
      typeof (val as ModuleScoreRecord).total === 'number'
    ) {
      out[key] = val as ModuleScoreRecord
    }
  }
  return out
}

export function saveTestScores(scores: TestScoresMap): void {
  const raw = readRawStorageObject()
  const next: Record<string, unknown> = { ...scores }
  if (raw.endless && typeof raw.endless === 'object') {
    next.endless = raw.endless
  }
  writeRawStorageObject(next)
}

export function loadTestScoresSyncPayload(): TestScoresSyncPayload {
  const raw = readRawStorageObject()
  const out: TestScoresSyncPayload = { ...loadTestScores() }
  const endless = normalizeEndlessCandidate(raw.endless)
  if (endless) {
    out.endless = endless
  }
  return out
}

export function hydrateTestScoresPayload(remote: Record<string, unknown>): void {
  const existingRaw = readRawStorageObject()
  const localEndless = normalizeEndlessCandidate(existingRaw.endless)

  const merged: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(remote)) {
    if (key === 'endless') continue
    if (
      val &&
      typeof val === 'object' &&
      typeof (val as ModuleScoreRecord).bestScore === 'number' &&
      typeof (val as ModuleScoreRecord).total === 'number'
    ) {
      merged[key] = val
    }
  }

  const remoteEndless = normalizeEndlessCandidate(remote.endless)
  if (remoteEndless) {
    merged.endless = remoteEndless
  } else if (localEndless) {
    // Legacy remote profile without `endless`: preserve local Endless streaks instead of wiping them
    merged.endless = localEndless
  }

  try {
    window.localStorage.setItem(TEST_SCORES_STORAGE_KEY, JSON.stringify(merged))
  } catch {
    // ignore quota errors
  }
}

export function loadEndlessStats(): EndlessStats {
  const raw = readRawStorageObject()
  const e = raw.endless as Partial<EndlessStats> | undefined
  if (!e || typeof e !== 'object') return { ...DEFAULT_ENDLESS_STATS }
  return {
    bestStreak:
      typeof e.bestStreak === 'number' && Number.isFinite(e.bestStreak)
        ? Math.max(0, Math.floor(e.bestStreak))
        : 0,
    currentStreak:
      typeof e.currentStreak === 'number' && Number.isFinite(e.currentStreak)
        ? Math.max(0, Math.floor(e.currentStreak))
        : 0,
    totalPlayed:
      typeof e.totalPlayed === 'number' && Number.isFinite(e.totalPlayed)
        ? Math.max(0, Math.floor(e.totalPlayed))
        : 0,
    totalCorrect:
      typeof e.totalCorrect === 'number' && Number.isFinite(e.totalCorrect)
        ? Math.max(0, Math.floor(e.totalCorrect))
        : 0,
  }
}

export function recordEndlessResult(isCorrect: boolean): EndlessStats {
  const raw = readRawStorageObject()
  const prev = loadEndlessStats()
  const nextStreak = isCorrect ? prev.currentStreak + 1 : 0
  const next: EndlessStats = {
    bestStreak: Math.max(prev.bestStreak, nextStreak),
    currentStreak: nextStreak,
    totalPlayed: prev.totalPlayed + 1,
    totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
  }
  writeRawStorageObject({ ...raw, endless: next })
  return next
}

export function recordModuleScore(
  current: TestScoresMap,
  moduleId: string,
  score: number,
  total: number,
  returnPct?: number,
): TestScoresMap {
  const prev = current[moduleId]
  const nextBestScore = prev ? Math.max(prev.bestScore, score) : score
  const nextBestReturn =
    returnPct !== undefined
      ? prev?.bestReturnPct !== undefined
        ? Math.max(prev.bestReturnPct, returnPct)
        : returnPct
      : prev?.bestReturnPct

  const next: TestScoresMap = {
    ...current,
    [moduleId]: {
      bestScore: nextBestScore,
      total,
      ...(nextBestReturn !== undefined ? { bestReturnPct: nextBestReturn } : {}),
      attempts: (prev?.attempts ?? 0) + 1,
      updatedAt: Date.now(),
    },
  }
  saveTestScores(next)
  return next
}

export function clearTestScores(): TestScoresMap {
  try {
    window.localStorage.removeItem(TEST_SCORES_STORAGE_KEY)
    window.dispatchEvent(new Event('whythedip:local-changed'))
  } catch {
    // ignore
  }
  return {}
}
