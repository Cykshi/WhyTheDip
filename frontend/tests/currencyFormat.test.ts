import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatValueInCurrency } from '../src/context/CurrencyContext'

describe('CurrencyContext: formatValueInCurrency amount vs price precision', () => {
  it('formats cash and P&L amounts cleanly to 2 decimals (0 for KRW/JPY)', () => {
    assert.equal(formatValueInCurrency(0.6686, 'USD', { kind: 'amount', signed: true }), '+$0.67')
    assert.equal(formatValueInCurrency(-0.45, 'USD', { kind: 'amount', signed: true }), '-$0.45')
    assert.equal(formatValueInCurrency(10, 'USD', { kind: 'amount' }), '$10.00')
    assert.equal(formatValueInCurrency(500, 'INR', { kind: 'amount' }), '₹500.00')
    assert.equal(formatValueInCurrency(14500.75, 'KRW', { kind: 'amount' }), '₩14,501')
    assert.equal(formatValueInCurrency(1500.4, 'JPY', { kind: 'amount' }), '¥1,500')
  })

  it('preserves micro-cap precision for tiny asset prices', () => {
    const micro = formatValueInCurrency(0.000343, 'USD', { kind: 'price' })
    assert.match(micro, /^\$0\.000343/)
  })
})
