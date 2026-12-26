import { test } from 'node:test'
import assert from 'node:assert/strict'
import { payouts, payDate, withTax } from '../src/lib/payouts.ts'

test('ödeme günleri: AdMob ertesi ayın 21’i, Play 15’i, Apple ay bitiminden yaklaşık 33 gün sonra', () => {
  assert.equal(payDate('admob', '2026-12'), '2027-01-21')
  assert.equal(payDate('play', '2026-12'), '2027-01-15')
  assert.equal(payDate('apple', '2026-11'), '2026-12-31') // Apple mali takvimi
  assert.equal(payDate('apple', '2027-01'), '2027-03-05')
})

test('AdMob 100 dolar eşiği: altındaki aylar birikir, eşik geçilince tek ödemede gelir', () => {
  const out = payouts([{ source: 'admob', month: '2026-10', usd: 5 }, { source: 'admob', month: '2026-11', usd: 3 }, { source: 'admob', month: '2026-12', usd: 120 }], '2026-12-26')
  assert.deepEqual(out, [{ source: 'admob', months: ['2026-10', '2026-11', '2026-12'], date: '2027-01-21', usd: 128, status: 'open' }])
})

test('eşik altında kalan bakiye tarihsiz bekler; geçmiş tarihli ödeme ödenmiş sayılır', () => {
  const out = payouts([{ source: 'admob', month: '2026-12', usd: 40 }, { source: 'play', month: '2026-09', usd: 7 }, { source: 'apple', month: '2026-11', usd: 4 }], '2026-12-26')
  assert.deepEqual(out, [
    { source: 'play', months: ['2026-09'], date: '2026-10-15', usd: 7, status: 'past' },
    { source: 'apple', months: ['2026-11'], date: '2026-12-31', usd: 4, status: 'due' },
    { source: 'admob', months: ['2026-12'], date: null, usd: 40, status: 'below' },
  ])
})

test('vergi: stopaj düşülür', () => {
  assert.deepEqual(withTax(200, 15), { gross: 200, tax: 30, net: 170 })
})
