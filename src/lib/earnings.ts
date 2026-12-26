// Tüm zamanların kazancı: oyun bazında reklam + uygulama içi satış, gösterilen para biriminde
export type AdDay = { date: string; game_id: string; revenue: number | string; revenue_try?: number | string | null; has_try?: boolean }
export type IapSale = { date: string; game_id: string; net: number }
export type Earning = { game_id: string; ad: number; iap: number; total: number }

// rate(gün): 1 USD o gün kaç birim (USD gösterimde 1)
export function earnings(ads: AdDay[], sales: IapSale[], rate: (date: string) => number, tl: boolean) {
  const byGame = new Map<string, Earning>()
  const of = (id: string) => {
    if (!byGame.has(id)) byGame.set(id, { game_id: id, ad: 0, iap: 0, total: 0 })
    return byGame.get(id)!
  }
  // AdMob'un kendi TL tutarı varsa o kullanılır
  for (const a of ads) of(a.game_id).ad += tl && a.has_try ? Number(a.revenue_try) : Number(a.revenue) * rate(a.date)
  for (const s of sales) of(s.game_id).iap += s.net * rate(s.date)
  const rows = [...byGame.values()].map((g) => ({ ...g, total: g.ad + g.iap })).filter((g) => g.total !== 0).sort((a, b) => b.total - a.total)
  const sum = rows.reduce((t, g) => ({ ad: t.ad + g.ad, iap: t.iap + g.iap, total: t.total + g.total }), { ad: 0, iap: 0, total: 0 })
  return { rows, sum }
}
