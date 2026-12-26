import { test } from 'node:test'
import assert from 'node:assert/strict'
import { earnings } from '../src/lib/earnings.ts'

test('toplam kazanç: reklam + satış oyun bazında; AdMob TL tutarı varsa o kullanılır', () => {
  const ads = [
    { date: '2026-12-01', game_id: 'a', revenue: '1', revenue_try: '48', has_try: true },
    { date: '2026-12-02', game_id: 'a', revenue: 2, has_try: false },
    { date: '2026-12-02', game_id: 'bos', revenue: 0 },
  ]
  const { rows, sum } = earnings(ads, [{ date: '2026-12-01', game_id: 'b', net: 3 }, { date: '2026-12-01', game_id: 'a', net: 1 }], () => 50, true)
  assert.deepEqual(rows, [{ game_id: 'a', ad: 148, iap: 50, total: 198 }, { game_id: 'b', ad: 0, iap: 150, total: 150 }])
  assert.deepEqual(sum, { ad: 148, iap: 200, total: 348 })
})
