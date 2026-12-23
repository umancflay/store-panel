import { test } from 'node:test'
import assert from 'node:assert/strict'
import { totalDownloads } from '../src/lib/downloads.ts'

const none = { android: 0, ios: 0 }

test('toplam: Play sayacı ile App Store indirmeleri toplanır', () => {
  assert.equal(totalDownloads(2746, 3538, { android: 1076, ios: 3538 }), 6284)
})

test('toplam: Play sayacı yoksa Android raporu kullanılır', () => {
  assert.equal(totalDownloads(null, 40, { android: 12, ios: 8 }), 52)
})

test('toplam: iOS toplamı okunamadıysa dönemdeki iOS indirmesi kullanılır', () => {
  assert.equal(totalDownloads(100, null, { android: 5, ios: 7 }), 107)
})

test('toplam: platform seçilince sadece o mağaza sayılır', () => {
  assert.equal(totalDownloads(2746, 3538, none, 'android'), 2746)
  assert.equal(totalDownloads(2746, 3538, none, 'ios'), 3538)
})

test('toplam: hiç veri yoksa boş, Play 0 diyorsa 0', () => {
  assert.equal(totalDownloads(null, null, none), null)
  assert.equal(totalDownloads(0, null, none), 0)
})
