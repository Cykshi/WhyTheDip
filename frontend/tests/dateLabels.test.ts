import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  formatShortDate,
  getEndLabel,
  getSessionPhrase,
  isIndiaDelayed,
} from '../src/utils/dateLabels'

describe('dateLabels: honest India 30-day lag labels', () => {
  it('identifies Indian .NS / .BO / delayed equities and avoids misleading Today copy', () => {
    assert.equal(isIndiaDelayed('TCS.NS'), true)
    assert.equal(isIndiaDelayed('reliance.bo'), true)
    assert.equal(isIndiaDelayed('INFY', true), true)
    assert.equal(isIndiaDelayed('HDFC', false, 'IN'), true)

    const tcs = {
      symbol: 'TCS.NS',
      isDelayed30d: true,
      assetType: 'IN',
      asOfDate: '2026-12-03',
    }
    const sessionPhrase = getSessionPhrase(tcs)
    const endLabel = getEndLabel(tcs)

    assert.equal(sessionPhrase, 'on Dec 03')
    assert.equal(endLabel, 'Dec 03 (30d lag)')
    assert.doesNotMatch(sessionPhrase, /today|two weeks ago/i)
    assert.doesNotMatch(endLabel, /today|two weeks ago/i)
  })

  it('keeps standard live phrasing for US, Crypto, and DEX assets', () => {
    assert.equal(isIndiaDelayed('NVDA', false, 'US'), false)
    assert.equal(isIndiaDelayed('BTCUSDT', false, 'CRYPTO'), false)
    assert.equal(isIndiaDelayed('DEX:solana:abc123', false, 'DEX'), false)

    assert.equal(getSessionPhrase({ symbol: 'NVDA', isDelayed30d: false, assetType: 'US' }), 'today')
    assert.equal(getEndLabel({ symbol: 'BTCUSDT', isDelayed30d: false, assetType: 'CRYPTO' }), 'Today')
  })

  it('parses ISO dates strictly in UTC without timezone day-shift', () => {
    assert.equal(formatShortDate('2026-12-01'), 'Dec 01')
    assert.equal(formatShortDate('2026-01-01'), 'Jan 01')
    assert.equal(formatShortDate(null), '30d lag')
  })
})
