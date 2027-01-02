import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { installMockBrowserEnv } from './mockBrowser'
import {
  hydrateTestScoresPayload,
  loadEndlessStats,
  loadTestScores,
  loadTestScoresSyncPayload,
  recordEndlessResult,
  recordModuleScore,
} from '../src/storage/testScores'

const env = installMockBrowserEnv()

describe('testScores: Endless streak sync & legacy profile preservation', () => {
  beforeEach(() => {
    env.reset()
  })

  it('omits endless from loadTestScores() while including it in loadTestScoresSyncPayload()', () => {
    const updated = recordModuleScore({}, 'quiz-1', 4, 5, 18.5)
    assert.equal(updated['quiz-1'].bestScore, 4)

    recordEndlessResult(true)
    recordEndlessResult(true)
    recordEndlessResult(false)

    // Quiz score iteration stays strictly ModuleScoreRecord-only
    const quizOnly = loadTestScores()
    assert.equal(Object.keys(quizOnly).includes('endless'), false)
    assert.equal(quizOnly['quiz-1'].bestScore, 4)

    // Profile sync payload includes both quiz scores AND endless stats
    const syncPayload = loadTestScoresSyncPayload()
    assert.ok(syncPayload['quiz-1'])
    assert.deepEqual(syncPayload.endless, {
      bestStreak: 2,
      currentStreak: 0,
      totalPlayed: 3,
      totalCorrect: 2,
    })

    // Recording endless results dispatches local-changed for auto-sync
    assert.ok(env.dispatchedEvents.includes('whythedip:local-changed'))
  })

  it('preserves local endless stats when hydrating a legacy remote profile without endless', () => {
    recordEndlessResult(true)
    recordEndlessResult(true)
    recordEndlessResult(true)

    // Legacy remote profile contains only quiz-1, no `endless` key
    hydrateTestScoresPayload({
      'quiz-1': { bestScore: 5, total: 5, attempts: 2, updatedAt: 1760000000000 },
    })

    assert.equal(loadTestScores()['quiz-1'].bestScore, 5)
    assert.deepEqual(loadEndlessStats(), {
      bestStreak: 3,
      currentStreak: 3,
      totalPlayed: 3,
      totalCorrect: 3,
    })
  })

  it('updates endless from synced remote profiles and sanitizes malformed numbers cleanly', () => {
    recordEndlessResult(true)

    hydrateTestScoresPayload({
      'mcq-1': { bestScore: 4, total: 5, attempts: 1, updatedAt: 1760000000000 },
      endless: {
        bestStreak: 7.9,
        currentStreak: -3,
        totalPlayed: 12.4,
        totalCorrect: 9,
      },
    })

    assert.equal(loadTestScores()['mcq-1'].bestScore, 4)
    assert.deepEqual(loadEndlessStats(), {
      bestStreak: 7,
      currentStreak: 0,
      totalPlayed: 12,
      totalCorrect: 9,
    })
  })
})
