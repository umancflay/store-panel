import { useData } from '../lib/data'
import { useSetting } from '../lib/rows'
import { dayLabel, int, money, platformLabel } from '../lib/format'
import { GameChip } from './ui'

// Uygulama içi satışlar ürün ürün (scripts/sales.mjs toplar)
type Sale = { store: 'ios' | 'android'; date: string; game_id: string; product: string; units: number; gross: number; net: number }

export default function Sales() {
  const { fx, currency } = useData()
  const [data] = useSetting<{ at: string | null; rows: Sale[] }>('iap_sales', { at: null, rows: [] })
  const days = Object.keys(fx).sort()
  const latest = fx[days[days.length - 1]] ?? 1
  const rate = (date: string) => (currency === 'TRY' ? fx[date] ?? latest : 1)

  const groups = new Map<string, { game_id: string; store: Sale['store']; product: string; units: number; gross: number; net: number; last: string }>()
  for (const s of data.rows) {
    const k = `${s.game_id}|${s.store}|${s.product}`
    const g = groups.get(k) ?? { game_id: s.game_id, store: s.store, product: s.product, units: 0, gross: 0, net: 0, last: s.date }
    g.units += s.units
    g.gross += s.gross * rate(s.date)
    g.net += s.net * rate(s.date)
    if (s.date > g.last) g.last = s.date
    groups.set(k, g)
  }
  const list = [...groups.values()].sort((a, b) => b.net - a.net)
  const total = list.reduce((a, g) => ({ units: a.units + g.units, gross: a.gross + g.gross, net: a.net + g.net }), { units: 0, gross: 0, net: 0 })

  return (
    <section className="card">
      <div className="card-title">Uygulama içi satışlar</div>
      <div className="card-sub" style={{ marginBottom: 12 }}>
        Kim neyi satın aldı: oyun ve ürün bazında, tüm kayıtlar. Brüt müşterinin ödediği, net sana kalan (Google Play neti tahminidir).
      </div>
      {list.length === 0 ? (
        <div className="empty">Henüz satış verisi yok; bir sonraki veri güncellemesinde dolar.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Oyun</th><th>Ürün</th><th>Mağaza</th><th className="num">Adet</th><th className="num">Brüt</th><th className="num">Net</th><th className="num">Son satış</th></tr></thead>
            <tbody>
              {list.map((g) => (
                <tr key={g.game_id + g.store + g.product}>
                  <td><GameChip id={g.game_id} /></td>
                  <td>{g.product}</td>
                  <td>{platformLabel(g.store)}</td>
                  <td className="num">{int(g.units)}</td>
                  <td className="num">{money(g.gross)}</td>
                  <td className="num">{money(g.net)}</td>
                  <td className="num">{dayLabel(g.last)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={3}><b>Toplam</b></td>
                <td className="num"><b>{int(total.units)}</b></td>
                <td className="num"><b>{money(total.gross)}</b></td>
                <td className="num"><b>{money(total.net)}</b></td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
