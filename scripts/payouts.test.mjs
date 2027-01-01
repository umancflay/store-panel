import { test } from 'node:test'
import assert from 'node:assert/strict'
import { payouts, payDate, withTax, appleMonth, unsettled, monthAmounts, adsToMonthEnd } from '../src/lib/payouts.ts'

test('ödeme günleri: AdMob ertesi ayın 21’i, Play 15’i, Apple ay bitiminden yaklaşık 33 gün sonra', () => {
  assert.equal(payDate('admob', '2026-12'), '2027-01-21')
  assert.equal(payDate('play', '2026-12'), '2027-01-15')
  assert.equal(payDate('apple', '2026-11'), '2026-12-31') // Apple mali takvimi
  assert.equal(payDate('apple', '2027-01'), '2027-03-05')
})

test('Apple mali ayı takvim ayından farklı: 29-30 Kasım Aralık’a sayılır', () => {
  assert.equal(appleMonth('2026-11-23'), '2026-11')
  assert.equal(appleMonth('2026-11-29'), '2026-12')
  assert.equal(appleMonth('2027-03-10'), '2027-03')
})

test('AdMob eşiği: altındaki aylar birikir, eşik geçilince tek ödemede gelir', () => {
  const out = payouts([{ source: 'admob', month: '2026-10', usd: 1 }, { source: 'admob', month: '2026-11', usd: 1 }, { source: 'admob', month: '2026-12', usd: 120 }], '2026-12-26', 4)
  assert.deepEqual(out, [{ source: 'admob', months: ['2026-10', '2026-11', '2026-12'], date: '2027-01-21', usd: 122, status: 'open' }])
})

test('eşik altında kalan bakiye tarihsiz bekler; tarihi geçen ayrı işaretlenir', () => {
  const out = payouts([{ source: 'admob', month: '2026-12', usd: 3 }, { source: 'play', month: '2026-09', usd: 7 }, { source: 'apple', month: '2026-11', usd: 4 }], '2026-12-26', 4)
  assert.deepEqual(out, [
    { source: 'play', months: ['2026-09'], date: '2026-10-15', usd: 7, status: 'past' },
    { source: 'apple', months: ['2026-11'], date: '2026-12-31', usd: 4, status: 'due' },
    { source: 'admob', months: ['2026-12'], date: null, usd: 3, status: 'below' },
  ])
})

test('gelen ödeme, kapsadığı ayları tahminden düşer', () => {
  const amounts = [
    { source: 'admob', month: '2026-11', usd: 5 }, { source: 'admob', month: '2026-12', usd: 9 },
    { source: 'apple', month: '2026-11', usd: 2 }, { source: 'apple', month: '2026-12', usd: 3 },
  ]
  const left = unsettled(amounts, [{ source: 'admob', date: '2026-12-25' }, { source: 'apple', date: '2026-12-31' }])
  assert.deepEqual(left.map((a) => `${a.source} ${a.month}`), ['admob 2026-12', 'apple 2026-12'])
})

test('vergi: stopaj düşülür', () => {
  assert.deepEqual(withTax(200, 15), { gross: 200, tax: 30, net: 170 })
})

test('bekleyen paraya ay sonu tahmini karışmaz: yılın ilk günü ocak için yalnız o günün geliri sayılır', () => {
  const ads = [...Array(7)].map((_, i) => ({ date: `2026-12-${25 + i}`, game_id: 'g', revenue: 10 })).concat({ date: '2027-01-01', game_id: 'g', revenue: 2 })
  const list = payouts(monthAmounts(ads, [], 1, false), '2027-01-01', 1)
  assert.deepEqual(list.map((p) => [p.months[0], p.usd, p.status]), [['2026-12', 70, 'due'], ['2027-01', 2, 'open']])
  assert.equal(Math.round(adsToMonthEnd(ads, '2027-01-01')), 300)
})
