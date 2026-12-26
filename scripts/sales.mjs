// Uygulama içi satışların ürün ürün dökümü (app_settings.iap_sales; Gelir sayfasında görünür).
//   App Store: Sales and Trends günlük raporu (brüt = müşterinin ödediği, net = Apple'ın ödeyeceği)
//   Google Play: kovadaki aylık satış raporu (net tahminidir: vergi ve %15 Google payı düşülür)
// Tutarlar USD tutulur; test satın almaları raporlarda yer almaz.
import zlib from 'node:zlib'
import { db, upsert } from './db.mjs'
import { api as appleApi, appStoreReady } from './appstore.mjs'
import { api as playApi, parseCsv, playReady } from './play.mjs'

const r2 = (v) => Math.round(v * 100) / 100
export const toUsd = (amount, currency, rates) => (rates[currency] ? amount / rates[currency] : 0)

export async function usdRates() {
  const r = await fetch('https://open.er-api.com/v6/latest/USD').then((x) => x.json()).catch(() => null)
  return { USD: 1, ...(r?.rates ?? {}) }
}

export function appleSales(tsv, date, gameBySku, rates) {
  const [head, ...lines] = tsv.trim().split('\n').map((l) => l.replace(/\r$/, '').split('\t'))
  return lines.flatMap((l) => {
    const at = (c) => l[head.indexOf(c)]
    const game_id = gameBySku.get(at('Parent Identifier'))
    if (!/^(IA|FI)/.test(at('Product Type Identifier')) || !game_id) return []
    const units = Number(at('Units')) || 0
    return [{
      store: 'ios', date, game_id, product: at('Title'), units,
      gross: r2(toUsd(units * Math.abs(Number(at('Customer Price'))), at('Customer Currency'), rates)),
      // İadede adet eksi gelir; fiyatın işareti ne olursa olsun tutar adedin yönünü izler
      net: r2(toUsd(units * Math.abs(Number(at('Developer Proceeds'))), at('Currency of Proceeds'), rates)),
    }]
  })
}

export function googleSales(rows, gameByPackage, rates) {
  const num = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0
  return rows.flatMap((r) => {
    const game_id = gameByPackage.get(r['Product ID'] ?? r['Product id'] ?? r['Package ID'])
    if (!game_id) return []
    const sign = /refund/i.test(r['Financial Status']) ? -1 : 1
    const gross = toUsd(sign * Math.abs(num(r['Charged Amount'])), r['Currency of Sale'], rates)
    const tax = toUsd(sign * Math.abs(num(r['Taxes Collected'])), r['Currency of Sale'], rates)
    // "Remove Ads (tintura: Color Mixing)" → "Remove Ads"
    return [{ store: 'android', date: r['Order Charged Date'], game_id, product: String(r['Product Title']).replace(/\s*\([^()]*\)\s*$/, ''), units: sign, gross: r2(gross), net: r2((gross - tax) * 0.85) }]
  })
}

export function mergeSales(old, fresh, replaced) {
  return [...old.filter((r) => !replaced.has(`${r.store}|${r.date}`)), ...fresh].sort((a, b) => a.date.localeCompare(b.date))
}

// Tek dosyalı zip: merkez dizinden boyutu ve sıkıştırma yöntemini okuyup açar
export function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  const cd = buf.readUInt32LE(end + 16)
  const method = buf.readUInt16LE(cd + 10)
  const size = buf.readUInt32LE(cd + 20)
  const local = buf.readUInt32LE(cd + 42)
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
  const data = buf.subarray(start, start + size)
  return method === 8 ? zlib.inflateRawSync(data) : data
}

const day = (i) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)

async function apple(games, rates, days) {
  const vendor = process.env.ASC_VENDOR_NUMBER?.trim()
  if (!appStoreReady || !vendor) return { rows: [], replaced: [] }
  const { data: apps = [] } = await appleApi('/apps?limit=200&fields[apps]=name,sku')
  const gameBySku = new Map(apps.map((a) => [a.attributes.sku, games.find((g) => g.ios_app_id === a.id)?.id]))
  const rows = []
  const replaced = []
  for (let i = days; i >= 1; i--) {
    const date = day(i)
    const url = (v) => `/salesReports?filter[frequency]=DAILY&filter[reportType]=SALES&filter[reportSubType]=SUMMARY&filter[vendorNumber]=${vendor}&filter[reportDate]=${date}&filter[version]=${v}`
    const gz = await appleApi(url('1_1'), { raw: true, allow404: true })
      .catch((e) => (String(e.message).includes(' 400 ') ? appleApi(url('1_0'), { raw: true, allow404: true }) : Promise.reject(e)))
    if (!gz) continue // o gün rapor yok
    replaced.push(`ios|${date}`)
    rows.push(...appleSales(zlib.gunzipSync(gz).toString('utf8'), date, gameBySku, rates))
  }
  return { rows, replaced }
}

async function google(games, rates) {
  const bucket = process.env.PLAY_REPORTS_BUCKET?.trim().replace(/^gs:\/\//, '').split('/')[0]
  if (!playReady || !bucket) return { rows: [], replaced: [] }
  const gameByPackage = new Map(games.filter((g) => g.android_package).map((g) => [g.android_package, g.id]))
  const rows = []
  const replaced = []
  for (let m = 0; m < 4; m++) {
    const d = new Date()
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth() - m)
    const month = d.toISOString().slice(0, 7)
    let zip
    try {
      zip = await playApi(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(`sales/salesreport_${month.replace('-', '')}.zip`)}?alt=media`, { raw: true })
    } catch (e) {
      if (String(e.message).includes(': 404')) continue // o ay satış yok
      throw e
    }
    for (let i = 1; i <= 31; i++) replaced.push(`android|${month}-${String(i).padStart(2, '0')}`)
    rows.push(...googleSales(parseCsv(unzip(zip)), gameByPackage, rates))
  }
  return { rows, replaced }
}

export async function collectSales() {
  const [setting] = await db('app_settings?select=value&key=eq.iap_sales')
  const old = setting?.value?.rows ?? []
  const games = await db('games?select=id,android_package,ios_app_id')
  const rates = await usdRates()
  if (!rates.TRY) throw new Error('döviz kuru alınamadı')
  const errors = []
  const parts = []
  // İlk çalışmada App Store için 90 gün geriye gidilir, sonra son 5 gün yenilenir
  for (const [name, job] of [['App Store', () => apple(games, rates, old.some((r) => r.store === 'ios') ? 5 : 90)], ['Google Play', () => google(games, rates)]]) {
    try {
      parts.push(await job())
    } catch (e) {
      errors.push(`${name}: ${String(e.message).slice(0, 160)}`)
    }
  }
  const fresh = parts.flatMap((p) => p.rows)
  const rows = mergeSales(old, fresh, new Set(parts.flatMap((p) => p.replaced)))
  await upsert('app_settings', [{ key: 'iap_sales', value: { at: new Date().toISOString(), rows }, updated_at: new Date().toISOString() }], 'key')

  // Google Play satışları gelir toplamlarına da girsin (App Store'unkini appstore.mjs yazıyor)
  const byDay = new Map()
  for (const r of rows.filter((x) => x.store === 'android')) {
    const k = `${r.date}|${r.game_id}`
    const e = byDay.get(k) ?? { date: r.date, game_id: r.game_id, platform: 'android', country: 'ALL', iap_revenue: 0 }
    e.iap_revenue = r2(e.iap_revenue + r.net)
    byDay.set(k, e)
  }
  if (byDay.size) await upsert('store_daily', [...byDay.values()], 'date,game_id,platform,country')

  console.log(`Satışlar: ${fresh.length} satır`)
  if (errors.length) throw new Error(errors.join(' · '))
}
