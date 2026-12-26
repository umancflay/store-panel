import { useEffect, useState } from 'react'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'
import { useSetting } from '../lib/rows'
import { dayLabel, money } from '../lib/format'
import { earnings, type AdDay, type IapSale } from '../lib/earnings'
import { GameChip } from './ui'

// Panelin geri kalanı son 70 günü yükler; toplam için AdMob'un bütün günleri sayfa sayfa okunur
async function loadAllAds() {
  const all: AdDay[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.rpc('admob_by_day', { p_from: '2020-01-01' })
      .order('date').order('game_id').order('platform').range(from, from + 999)
    if (error) throw error
    all.push(...(data as AdDay[]))
    if (data.length < 1000) return all
  }
}

export default function TotalEarnings() {
  const { fx, currency, daily } = useData()
  const [iap] = useSetting<{ rows: IapSale[] }>('iap_sales', { rows: [] })
  const [ads, setAds] = useState<AdDay[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (supabase) loadAllAds().then(setAds, () => setFailed(true))
  }, [])

  // Demo modunda eldeki örnek veri (tutarlar zaten çevrilmiş)
  const tl = currency === 'TRY'
  const days = Object.keys(fx).sort()
  const latest = fx[days[days.length - 1]] ?? 1
  const rate = (date: string) => (tl && supabase ? fx[date] ?? latest : 1)
  const source = supabase ? ads : daily.map((d) => ({ date: d.date, game_id: d.gameId, revenue: d.adRevenue }))
  if (failed) return <section className="card"><div className="empty">Toplam kazanç okunamadı; sayfayı yenile.</div></section>
  if (!source) return <section className="card"><div className="empty">Toplam kazanç hesaplanıyor…</div></section>

  const { rows, sum } = earnings(source, supabase ? iap.rows : daily.map((d) => ({ date: d.date, game_id: d.gameId, net: d.iapRevenue })), rate, tl)
  const first = source.reduce((min, a) => (!min || a.date < min ? a.date : min), '')

  return (
    <section className="card">
      <div className="card-title">Toplam kazanç</div>
      <div className="card-sub">Bugüne kadar, reklam ve uygulama içi satış birlikte{first ? ` (${dayLabel(first)} gününden beri)` : ''}. Tahmini net tutardır.</div>
      <div style={{ fontSize: 'clamp(36px, 6vw, 60px)', fontWeight: 200, letterSpacing: -2, margin: '6px 0 12px' }}>{money(sum.total)}</div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Oyun</th><th className="num">Reklam</th><th className="num">Satış</th><th className="num">Toplam</th></tr></thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.game_id}>
                <td><GameChip id={g.game_id} /></td>
                <td className="num">{money(g.ad)}</td>
                <td className="num">{money(g.iap)}</td>
                <td className="num"><b>{money(g.total)}</b></td>
              </tr>
            ))}
            <tr>
              <td><b>Toplam</b></td>
              <td className="num"><b>{money(sum.ad)}</b></td>
              <td className="num"><b>{money(sum.iap)}</b></td>
              <td className="num"><b>{money(sum.total)}</b></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}
