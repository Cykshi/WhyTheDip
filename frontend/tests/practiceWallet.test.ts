import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { installMockBrowserEnv } from './mockBrowser'
import {
  closeVirtualPosition,
  computeHabitInsights,
  computeLiveWalletStats,
  createInitialWallet,
  DEFAULT_INR_BALANCE,
  DEFAULT_USD_BALANCE,
  evaluatePosition,
  getAssetQuantityUnit,
  loadPracticeWallet,
  openVirtualPosition,
  savePracticeWallet,
  WALLET_STORAGE_KEY,
} from '../src/storage/practiceWallet'

const env = installMockBrowserEnv()

describe('practiceWallet: Live vs Time-Machine isolation & math', () => {
  beforeEach(() => {
    env.reset()
  })

  it('keeps Time-Machine buys and closes completely isolated from Live cash & win rate', () => {
    let wallet = createInitialWallet()

    // Open a Time-Machine hindsight pick on a past date
    const opened = openVirtualPosition(wallet, {
      symbol: 'NVDA',
      displaySymbol: 'NVDA',
      name: 'NVIDIA Corp.',
      currency: '$',
      assetType: 'US',
      amount: 250,
      entryPrice: 100,
      entryTime: 1700000000,
      entryDate: '2023-11-14',
      boughtFromPastDate: true,
      mode: 'time-machine',
      reasonTag: 'Bought the dip',
      source: 'live',
    })

    assert.equal(opened.error, undefined)
    assert.ok(opened.position)
    assert.equal(opened.position.mode, 'time-machine')
    assert.equal(opened.wallet.usdBalance, DEFAULT_USD_BALANCE)
    assert.equal(opened.wallet.inrBalance, DEFAULT_INR_BALANCE)

    // Close at a massive 2x gain — Live USD cash & Live win rate MUST stay untouched
    wallet = closeVirtualPosition(opened.wallet, opened.position.id, 200, 1705000000)
    assert.equal(wallet.usdBalance, DEFAULT_USD_BALANCE)
    assert.equal(wallet.openPositions.length, 0)
    assert.equal(wallet.closedTrades.length, 1)
    assert.equal(wallet.closedTrades[0].mode, 'time-machine')
    assert.equal(wallet.closedTrades[0].profitLoss, 250)

    const stats = computeLiveWalletStats(wallet.closedTrades)
    assert.equal(stats.liveClosedCount, 0)
    assert.equal(stats.liveWinRatePct, null)
    assert.equal(stats.timeMachineClosedCount, 1)
    assert.equal(computeHabitInsights(wallet.closedTrades).length, 0)
  })

  it('deducts Live cash accurately, credits proceeds + P&L on close, and rejects insufficient cash', () => {
    const start = createInitialWallet()

    // Rejects buy exceeding available USD balance
    const tooBig = openVirtualPosition(start, {
      symbol: 'AAPL',
      displaySymbol: 'AAPL',
      currency: '$',
      assetType: 'US',
      amount: DEFAULT_USD_BALANCE + 1,
      entryPrice: 200,
      entryTime: 1760000000,
      mode: 'live',
      source: 'live',
    })
    assert.ok(tooBig.error)
    assert.equal(tooBig.wallet.usdBalance, DEFAULT_USD_BALANCE)

    // Valid Live buy ($200 at $100 -> 2 shares, $800 cash left)
    const liveBuy = openVirtualPosition(start, {
      symbol: 'AAPL',
      displaySymbol: 'AAPL',
      currency: '$',
      assetType: 'US',
      amount: 200,
      entryPrice: 100,
      entryTime: 1760000000,
      mode: 'live',
      reasonTag: 'Strong breakout bar',
      source: 'live',
    })
    assert.equal(liveBuy.error, undefined)
    assert.ok(liveBuy.position)
    assert.equal(liveBuy.position.shares, 2)
    assert.equal(liveBuy.wallet.usdBalance, 800)

    // Live valuation check at $125 -> worth $250, +$50 (+25%)
    const val = evaluatePosition(liveBuy.position, 125)
    assert.equal(val.currentValue, 250)
    assert.equal(val.pnlAmount, 50)
    assert.equal(val.pnlPct, 25)

    // Close Live position at $125 -> cash becomes $800 + $250 = $1,050
    const afterClose = closeVirtualPosition(liveBuy.wallet, liveBuy.position.id, 125, 1760086400)
    assert.equal(afterClose.usdBalance, 1050)
    assert.equal(afterClose.closedTrades[0].mode, 'live')
    assert.equal(afterClose.closedTrades[0].profitLoss, 50)

    const stats = computeLiveWalletStats(afterClose.closedTrades)
    assert.equal(stats.liveClosedCount, 1)
    assert.equal(stats.liveWinCount, 1)
    assert.equal(stats.liveWinRatePct, 100)
    assert.equal(computeHabitInsights(afterClose.closedTrades)[0].tag, 'Strong breakout bar')

    // Reset restores default balances cleanly
    const fresh = createInitialWallet()
    savePracticeWallet(fresh)
    const reloaded = loadPracticeWallet()
    assert.equal(reloaded.usdBalance, DEFAULT_USD_BALANCE)
    assert.equal(reloaded.inrBalance, DEFAULT_INR_BALANCE)
    assert.equal(reloaded.openPositions.length, 0)
  })

  it('infers mode cleanly for legacy positions missing mode and formats real asset nouns', () => {
    window.localStorage.setItem(
      WALLET_STORAGE_KEY,
      JSON.stringify({
        usdBalance: 900,
        inrBalance: 50000,
        openPositions: [
          {
            id: 'legacy-past',
            symbol: 'NVDA',
            displaySymbol: 'NVDA',
            currency: '$',
            assetType: 'US',
            amount: 100,
            entryPrice: 50,
            shares: 2,
            entryTime: 1700000000,
            boughtFromPastDate: true,
          },
          {
            id: 'legacy-live',
            symbol: 'BTCUSDT',
            displaySymbol: 'BTC/USDT',
            currency: '$',
            assetType: 'CRYPTO',
            amount: 100,
            entryPrice: 50000,
            shares: 0.002,
            entryTime: 1760000000,
            boughtFromPastDate: false,
          },
        ],
        closedTrades: [],
      }),
    )

    const loaded = loadPracticeWallet()
    const pastPos = loaded.openPositions.find((p) => p.id === 'legacy-past')
    const livePos = loaded.openPositions.find((p) => p.id === 'legacy-live')
    assert.equal(pastPos?.mode, 'time-machine')
    assert.equal(livePos?.mode, 'live')

    assert.equal(getAssetQuantityUnit('NVDA', 'US', 1), 'share')
    assert.equal(getAssetQuantityUnit('NVDA', 'US', 2.5), 'shares')
    assert.equal(getAssetQuantityUnit('BTC/USDT', 'CRYPTO', 0.002), 'BTC')
    assert.equal(getAssetQuantityUnit('SOLUSDT', 'CRYPTO', 1), 'SOL')
  })
})
