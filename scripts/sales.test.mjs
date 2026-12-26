import { test } from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import { appleSales, googleSales, mergeSales, toUsd, unzip } from './sales.mjs'

const rates = { USD: 1, TRY: 50, EUR: 0.9 }

test('kur: bilinmeyen para birimi 1 dolar sayılmaz', () => {
  assert.equal(toUsd(100, 'TRY', rates), 2)
  assert.equal(toUsd(100, 'XXX', rates), 0)
})

test('App Store: sadece uygulama içi satırlar, adet ile çarpılır', () => {
  const head = 'Product Type Identifier\tTitle\tSKU\tParent Identifier\tUnits\tDeveloper Proceeds\tCurrency of Proceeds\tCustomer Price\tCustomer Currency'
  const tsv = [head, 'IA1\tRemove Ads\tnoads\tapp.sku\t2\t70\tTRY\t100\tTRY', '1F\tOyun\tapp.sku\t\t9\t0\tUSD\t0\tUSD', 'IA1\tBaşka\tx\tbilinmeyen\t1\t1\tUSD\t1\tUSD'].join('\n')
  assert.deepEqual(appleSales(tsv, '2026-12-01', new Map([['app.sku', 'tintura']]), rates), [
    { store: 'ios', date: '2026-12-01', game_id: 'tintura', product: 'Remove Ads', units: 2, gross: 4, net: 2.8 },
  ])
})

test('App Store: iade eksi düşer', () => {
  const head = 'Product Type Identifier\tTitle\tParent Identifier\tUnits\tDeveloper Proceeds\tCurrency of Proceeds\tCustomer Price\tCustomer Currency'
  const [r] = appleSales([head, 'IA1\tRemove Ads\tapp.sku\t-1\t-70\tTRY\t-100\tTRY'].join('\n'), '2026-12-25', new Map([['app.sku', 'tintura']]), rates)
  assert.deepEqual([r.units, r.gross, r.net], [-1, -2, -1.4])
})

test('Google Play: tahsil edilen tutar brüt, vergi ve %15 pay düşülünce net; iade eksi', () => {
  const row = (o) => ({ 'Order Charged Date': '2026-12-07', 'Financial Status': 'Charged', 'Product Title': 'Borsa Pass (Borsa Tycoon)', 'Product ID': 'com.x.borsa', 'Currency of Sale': 'TRY', 'Taxes Collected': '20.00', 'Charged Amount': '1,020.00', ...o })
  const games = new Map([['com.x.borsa', 'borsa']])
  assert.deepEqual(googleSales([row(), row({ 'Financial Status': 'Refund', 'Charged Amount': '-1,020.00', 'Taxes Collected': '-20.00' })], games, rates), [
    { store: 'android', date: '2026-12-07', game_id: 'borsa', product: 'Borsa Pass', units: 1, gross: 20.4, net: 17 },
    { store: 'android', date: '2026-12-07', game_id: 'borsa', product: 'Borsa Pass', units: -1, gross: -20.4, net: -17 },
  ])
})

test('birleştirme: yeniden çekilen günler yenisiyle değişir, diğerleri kalır', () => {
  const old = [{ store: 'ios', date: '2026-12-01', product: 'a' }, { store: 'ios', date: '2026-12-02', product: 'b' }, { store: 'android', date: '2026-12-02', product: 'c' }]
  const merged = mergeSales(old, [{ store: 'ios', date: '2026-12-02', product: 'yeni' }], new Set(['ios|2026-12-02']))
  assert.deepEqual(merged.map((r) => r.product).sort(), ['a', 'c', 'yeni'])
})

test('zip: Play satış raporu açılır', () => {
  const data = Buffer.from('a,b\n1,2\n')
  const packed = zlib.deflateRawSync(data)
  const name = Buffer.from('salesreport.csv')
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(8, 8)
  local.writeUInt16LE(name.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(8, 10)
  central.writeUInt32LE(packed.length, 20)
  central.writeUInt16LE(name.length, 28)
  central.writeUInt32LE(0, 42)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(30 + name.length + packed.length, 16)
  assert.equal(unzip(Buffer.concat([local, name, packed, central, name, end])).toString(), 'a,b\n1,2\n')
})
