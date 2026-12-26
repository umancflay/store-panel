import { useEffect, useState } from 'react'
import { useData } from './data'
import { supabase } from './supabase'
import { useSetting } from './rows'
import type { AdDay, IapSale } from './earnings'
import type { MonthAmount } from './payouts'

export type AdRow = AdDay & { impressions?: number | string }
export type Sale = IapSale & { store: 'ios' | 'android' }

// Panelin geri kalanı son 70 günü yükler; toplam ve ödemeler için AdMob'un bütün günleri sayfa sayfa okunur
async function loadAllAds() {
  const all: AdRow[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.rpc('admob_by_day', { p_from: '2020-01-01' })
      .order('date').order('game_id').order('platform').range(from, from + 999)
    if (error) throw error
    all.push(...(data as AdRow[]))
    if (data.length < 1000) return all
  }
}

// Tüm zamanların reklam ve satış satırları + gösterilen para birimine çevirme
export function useRevenueData() {
  const { fx, currency, daily } = useData()
  const [iap] = useSetting<{ rows: Sale[] }>('iap_sales', { rows: [] })
  const [ads, setAds] = useState<AdRow[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (supabase) loadAllAds().then(setAds, () => setFailed(true))
  }, [])

  const tl = currency === 'TRY'
  const days = Object.keys(fx).sort()
  const latest = tl ? fx[days[days.length - 1]] ?? 1 : 1
  // Demo modunda eldeki örnek veri (tutarlar zaten çevrilmiş)
  const demoAds: AdRow[] = daily.map((d) => ({ date: d.date, game_id: d.gameId, revenue: d.adRevenue, impressions: d.impressions }))
  const demoSales: Sale[] = daily.filter((d) => d.iapRevenue).map((d) => ({ date: d.date, game_id: d.gameId, net: d.iapRevenue, store: d.platform === 'ios' ? 'ios' : 'android' }))
  const rate = (date: string) => (tl && supabase ? fx[date] ?? latest : 1)
  return { ads: supabase ? ads : demoAds, sales: supabase ? iap.rows : demoSales, rate, latest: supabase ? latest : 1, tl, failed }
}

// Ödeme hesabı için ay ay USD tutarlar. İçinde bulunulan ayın reklam geliri, son 7 günün ortalamasıyla ay sonuna tamamlanır.
export function monthAmounts(ads: AdRow[], sales: Sale[], today: string) {
  const out: MonthAmount[] = [
    ...ads.map((a) => ({ source: 'admob' as const, month: a.date.slice(0, 7), usd: Number(a.revenue) })),
    ...sales.map((s) => ({ source: s.store === 'ios' ? ('apple' as const) : ('play' as const), month: s.date.slice(0, 7), usd: s.net })),
  ]
  const t = new Date(today + 'T00:00:00Z')
  const from = new Date(t.getTime() - 7 * 86400000).toISOString().slice(0, 10)
  const avg = ads.filter((a) => a.date >= from && a.date < today).reduce((s, a) => s + Number(a.revenue), 0) / 7
  const left = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate() - t.getUTCDate()
  const projected = avg * left
  if (projected > 0) out.push({ source: 'admob', month: today.slice(0, 7), usd: projected })
  return { amounts: out, projected }
}
