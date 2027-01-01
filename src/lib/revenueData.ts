import { useEffect, useState } from 'react'
import { useData } from './data'
import { supabase } from './supabase'
import { useSetting } from './rows'
import type { AdDay, IapSale } from './earnings'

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
  const usdTry = fx[days[days.length - 1]] ?? 50
  return { ads: supabase ? ads : demoAds, sales: supabase ? iap.rows : demoSales, rate, latest: supabase ? latest : 1, usdTry, tl, failed }
}
