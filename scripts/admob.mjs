// AdMob'dan günlük gelir verisini çekip Supabase'deki admob_daily tablosuna yazar.
// Gelir USD olarak istenir; TL tutarı da AdMob'un kendi kuruyla ayrıca istenir (revenue_try),
// böylece panel TL gösterirken AdMob ekranıyla kuruşu kuruşuna aynı olur.

import { db, upsert, setConnection } from './db.mjs'
import { googleApi } from './google.mjs'
import { gameLinker } from './games.mjs'

const API = 'https://admob.googleapis.com/v1'

const ymd = (d) => ({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() })
const daysAgo = (n) => new Date(Date.now() - n * 86400000)

export async function collectAdmob() {
  const { account } = await googleApi(`${API}/accounts`)
  if (!account?.length) throw new Error('Bu Google hesabına bağlı AdMob hesabı bulunamadı.')
  const pub = account[0].name // accounts/pub-123...

  // İlk çalıştırmada son 60 günü, sonra son 3 günü çek (AdMob son günleri sonradan düzeltebilir)
  // TL tutarı olmayan eski satırlar varsa da 60 gün geriye git (bir kerelik doldurma)
  const existing = await db('admob_daily?select=date&limit=1')
  const missingTry = await db(`admob_daily?select=date&revenue_try=is.null&date=gte.${daysAgo(60).toISOString().slice(0, 10)}&limit=1`)
  // Toplam kazanç için bir kerelik bütün geçmiş (2 yıl) çekilir
  const [full] = await db('app_settings?select=value&key=eq.admob_full')
  const fromDays = !full ? 730 : existing.length > 0 && missingTry.length === 0 ? 3 : 60

  const DIMS = ['DATE', 'APP', 'AD_UNIT', 'COUNTRY', 'FORMAT', 'PLATFORM']
  const generate = (currencyCode, metrics) =>
    googleApi(`${API}/${pub}/networkReport:generate`, {
      reportSpec: {
        dateRange: { startDate: ymd(daysAgo(fromDays)), endDate: ymd(daysAgo(0)) },
        dimensions: DIMS,
        metrics,
        localizationSettings: { currencyCode },
      },
    })
  const report = await generate('USD', ['AD_REQUESTS', 'MATCHED_REQUESTS', 'IMPRESSIONS', 'ESTIMATED_EARNINGS'])
  const reportTry = await generate('TRY', ['ESTIMATED_EARNINGS'])

  const keyOf = (d) => DIMS.map((k) => d[k]?.value ?? '').join('|')
  const tryByKey = new Map(
    reportTry.filter((r) => r.row).map(({ row }) => [keyOf(row.dimensionValues), Number(row.metricValues.ESTIMATED_EARNINGS?.microsValue ?? 0) / 1e6]),
  )

  const rows = report.filter((r) => r.row).map((r) => r.row)
  const gameIdFor = await gameMapper(rows)

  const out = rows.map(({ dimensionValues: d, metricValues: m }) => {
    const ds = d.DATE.value
    return {
      date: `${ds.slice(0, 4)}-${ds.slice(4, 6)}-${ds.slice(6, 8)}`,
      game_id: gameIdFor(d.APP.value),
      platform: d.PLATFORM.value.toLowerCase() === 'ios' ? 'ios' : 'android',
      country: d.COUNTRY?.value || 'ZZ',
      ad_unit_id: d.AD_UNIT.value,
      ad_unit_name: d.AD_UNIT.displayLabel ?? null,
      ad_format: (d.FORMAT?.value ?? '').toLowerCase(),
      requests: Number(m.AD_REQUESTS?.integerValue ?? 0),
      matched_requests: Number(m.MATCHED_REQUESTS?.integerValue ?? 0),
      impressions: Number(m.IMPRESSIONS?.integerValue ?? 0),
      revenue: Number(m.ESTIMATED_EARNINGS?.microsValue ?? 0) / 1e6,
      revenue_try: tryByKey.get(keyOf(d)) ?? 0,
    }
  })

  await upsert('admob_daily', out, 'date,game_id,platform,country,ad_unit_id')
  if (!full) await upsert('app_settings', [{ key: 'admob_full', value: { at: new Date().toISOString() } }], 'key')
  const shown = await revealEarning(out)
  await setConnection('admob', 'connected', `${out.length} satır güncellendi (son ${fromDays} gün)${shown.length ? ` · gösterilmeye başlandı: ${shown.join(', ')}` : ''}`)
  console.log(`AdMob: ${out.length} satır yazıldı.`)
}

// AdMob uygulama ID'lerini paneldeki oyunlara bağlar (scripts/games.mjs)
async function gameMapper(rows) {
  const link = await gameLinker()
  const map = new Map()
  for (const { dimensionValues: d } of rows) {
    if (map.has(d.APP.value)) continue
    const platform = d.PLATFORM.value.toLowerCase() === 'ios' ? 'ios' : 'android'
    map.set(d.APP.value, await link({ name: d.APP.displayLabel ?? d.APP.value, platform, admobAppId: d.APP.value }))
  }
  return (appId) => map.get(appId)
}

// Gizlenmiş bir oyun para kazanmaya başladıysa panelde kendiliğinden görünür ve telefona haber gider:
// gizli oyunun geliri hiçbir toplamda sayılmadığı için sessizce kaybolmasın.
// min: kuruşluk gelirler (ör. tek bir test gösterimi) oyunu açmaya yetmez
export function earningHidden(rows, games, min = 0.05) {
  const hidden = new Map(games.filter((g) => g.hidden).map((g) => [g.id, g]))
  const sum = new Map()
  for (const r of rows) if (hidden.has(r.game_id) && r.revenue > 0) sum.set(r.game_id, (sum.get(r.game_id) ?? 0) + r.revenue)
  return [...sum].filter(([, revenue]) => revenue >= min).map(([id, revenue]) => ({ id, name: hidden.get(id).name, revenue }))
}

// Her oyun bir kez açılır (app_settings.revealed_games); sonradan bilerek gizlersen gizli kalır
async function revealEarning(rows) {
  const games = await db('games?select=id,name,hidden&hidden=is.true')
  const done = (await db('app_settings?select=value&key=eq.revealed_games'))[0]?.value?.ids ?? []
  const list = earningHidden(rows, games).filter((g) => !done.includes(g.id))
  if (list.length) await upsert('app_settings', [{ key: 'revealed_games', value: { ids: [...done, ...list.map((g) => g.id)] }, updated_at: new Date().toISOString() }], 'key')
  for (const g of list) {
    await db(`games?id=eq.${encodeURIComponent(g.id)}`, 'PATCH', { hidden: false }, 'return=minimal')
    await db('notify_outbox', 'POST', { title: `${g.name} para kazanmaya başladı`, body: `Gizliydi; son günlerde ${g.revenue.toFixed(2)} $ getirdi, artık panelde görünüyor.`, url: './#/gelir' }, 'return=minimal')
    console.log(`Gizli oyun gösterildi: ${g.name}`)
  }
  return list.map((g) => g.name)
}
