import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionLabel, playApp, tutorialReached } from '../src/lib/play.ts'

test('öğretici: her adım, oraya ulaşan ya da geçen herkesi sayar', () => {
  const r = tutorialReached([{ step: 0, players: 2 }, { step: 2, players: 3 }, { step: 99, players: 5 }])
  assert.deepEqual(r.map((x) => x.players), [10, 8, 8, 5, 5, 5])
  assert.equal(r[5].share, 0.5)
  assert.equal(tutorialReached([])[0].share, 0)
})

test('oyun Android paketinden ya da App Store numarasından bulunur', () => {
  assert.equal(playApp({ android_package: 'com.voogamestudio.packshop', ios_app_id: null }), 'com.voogamestudio.packshop')
  assert.equal(playApp({ android_package: null, ios_app_id: '6840257983' }), 'com.voogamestudio.packshop')
  assert.equal(playApp({ android_package: 'com.baska', ios_app_id: null }), null)
  assert.equal(playApp(null), null)
})

test('kullanım adları okunur yazılır', () => {
  assert.equal(actionLabel('parcel', '3 stars'), '3 yıldızlı paket')
  assert.equal(actionLabel('ad', 'interstitial'), 'Geçiş reklamı')
  assert.equal(actionLabel('tap', 'Btn_Orders'), 'Orders')
})
