import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useRevenueData } from '../lib/revenueData'
import { useSetting } from '../lib/rows'
import { earnings } from '../lib/earnings'
import { adsToMonthEnd, monthAmounts, payouts, unsettled, withTax, ADMOB_MIN_TRY, type Payout } from '../lib/payouts'
import Received, { useReceived } from './Received'
import { currencySymbol, dayLabel, int, localIso, money, money2, short } from '../lib/format'
import { ChartTip, GameChip, Seg } from './ui'

type Metric = 'total' | 'ad' | 'iap' | 'impressions' | 'ecpm'
type Range = '30' | '90' | 'all'
const SOURCE = { admob: 'AdMob', apple: 'App Store', play: 'Google Play' }
const STATUS = { past: 'tarihi geçti: geldiyse ekle', due: 'yolda', open: 'ay sürüyor', below: 'eşik bekleniyor' }
const monthName = (m: string) => new Date(m + '-15').toLocaleDateString('tr-TR', { month: 'long' })
const longDate = (d: string) => new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })

function usePayments() {
  const data = useRevenueData()
  const [tax, saveTax] = useSetting<{ rate: number }>('tax', { rate: 15 })
  const [received, saveReceived] = useReceived()
  if (!data.ads) return { ...data, ready: false as const, tax, saveTax }
  const today = localIso(new Date())
  const amounts = monthAmounts(data.ads, data.sales, data.latest, data.tl)
  const projected = adsToMonthEnd(data.ads, today)
  const list = payouts(unsettled(amounts, received.items), today, ADMOB_MIN_TRY / data.usdTry).map((p) => ({ ...p, ...withTax(p.usd * data.latest, tax.rate) }))
  return { ...data, ready: true as const, ads: data.ads, today, list, projected, tax, saveTax, received, saveReceived }
}

const daysTo = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
const label = (p: Payout) => p.months.map(monthName).join(' + ')

// Sol: aylık değişim, gelir kaynakları; orta: seçilen ölçünün günlük grafiği; sağ: sıradaki ödeme, takvim, oyunlar
export default function RevenueBoard() {
  const data = usePayments()
  const [metric, setMetric] = useState<Metric>('total')
  const [range, setRange] = useState<Range>('30')
  if (data.failed) return <section className="card"><div className="empty">Gelir okunamadı; sayfayı yenile.</div></section>
  if (!data.ready) return <section className="card"><div className="empty">Gelir hesaplanıyor…</div></section>
  const { ads, sales, rate, tl, list, today, latest } = data
  const { rows, sum } = earnings(ads, sales, rate, tl)

  // Günlük seri
  const byDay = new Map<string, { date: string; admob: number; apple: number; play: number; impressions: number }>()
  const day = (d: string) => {
    if (!byDay.has(d)) byDay.set(d, { date: d, admob: 0, apple: 0, play: 0, impressions: 0 })
    return byDay.get(d)!
  }
  for (const a of ads) {
    const d = day(a.date)
    d.admob += tl && a.has_try ? Number(a.revenue_try) : Number(a.revenue) * rate(a.date)
    d.impressions += Number(a.impressions ?? 0)
  }
  for (const s of sales) day(s.date)[s.store === 'ios' ? 'apple' : 'play'] += s.net * rate(s.date)

  // Aradaki boş günler de görünsün
  const first = [...byDay.keys()].sort()[0] ?? today
  const span = range === 'all' ? daysTo(first, today) + 1 : Number(range)
  const series = Array.from({ length: span }, (_, i) => {
    const date = new Date(Date.parse(today) - (span - 1 - i) * 86400000).toISOString().slice(0, 10)
    const d = byDay.get(date) ?? { date, admob: 0, apple: 0, play: 0, impressions: 0 }
    return { ...d, total: d.admob + d.apple + d.play, iap: d.apple + d.play, ecpm: d.impressions ? (d.admob / d.impressions) * 1000 : 0 }
  })
  const add = (k: 'admob' | 'apple' | 'play' | 'total' | 'iap' | 'impressions') => series.reduce((s, d) => s + d[k], 0)
  const periodEcpm = add('impressions') ? (add('admob') / add('impressions')) * 1000 : 0
  const tiles: { id: Metric; name: string; value: string }[] = [
    { id: 'total', name: 'Toplam', value: money(add('total')) },
    { id: 'ad', name: 'Reklam', value: money(add('admob')) },
    { id: 'iap', name: 'Satış', value: money(add('iap')) },
    { id: 'impressions', name: 'Gösterim', value: short(add('impressions')) },
    { id: 'ecpm', name: 'eCPM', value: money2(periodEcpm) },
  ]
  const bars = metric === 'total'
    ? [['admob', 'AdMob', 'var(--c1)'], ['apple', 'App Store', 'var(--c2)'], ['play', 'Google Play', 'var(--c3)']]
    : metric === 'iap' ? [['apple', 'App Store', 'var(--c2)'], ['play', 'Google Play', 'var(--c3)']]
      : [[metric === 'ad' ? 'admob' : metric, tiles.find((t) => t.id === metric)!.name, 'var(--c1)']]

  // Bu ay / geçen ayın aynı gün sayısı
  const month = today.slice(0, 7)
  const prevMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 2, 1)).toISOString().slice(0, 7)
  const monthSum = (m: string) => [...byDay.values()].filter((d) => d.date.startsWith(m)).reduce((s, d) => s + d.admob + d.apple + d.play, 0)
  const thisMonth = monthSum(month)
  const lastMonth = monthSum(prevMonth)
  const spark = series.slice(-24)
  const sparkMax = Math.max(1, ...spark.map((d) => d.total))

  // Kaynak payları (yarım gösterge)
  const all = [...byDay.values()]
  const sources = [
    { name: 'AdMob', v: all.reduce((s, d) => s + d.admob, 0), color: 'var(--c1)' },
    { name: 'App Store', v: all.reduce((s, d) => s + d.apple, 0), color: 'var(--c2)' },
    { name: 'Play', v: all.reduce((s, d) => s + d.play, 0), color: 'var(--c3)' },
  ]
  let offset = 0
  const arc = 'M 14 100 A 86 86 0 0 1 186 100'

  const upcoming = list.filter((p) => p.date && p.status !== 'past' && p.net >= 1)
  const next = upcoming[0]
  const waiting = list.filter((p) => p.status !== 'past')
  const waitingNet = waiting.reduce((s, p) => s + p.net, 0)
  const waitingTax = waiting.reduce((s, p) => s + p.tax, 0)
  const below = list.find((p) => p.status === 'below')

  return (
    <div className="rb">
      <div className="rb-col">
        <section className="card">
          <div className="card-sub">Bu ay</div>
          <div className="rb-big">{money(thisMonth)}</div>
          <div className="card-sub">Geçen ay {money(lastMonth)}</div>
          <div className="rb-spark" aria-hidden>
            {spark.map((d) => <i key={d.date} style={{ height: `${Math.max(6, (d.total / sparkMax) * 100)}%` }} />)}
          </div>
        </section>
        <section className="card">
          <div className="card-title">Gelir kaynakları</div>
          <svg viewBox="0 0 200 112" style={{ width: '100%', marginTop: 8 }} role="img" aria-label="Gelir kaynaklarının payı">
            <path d={arc} fill="none" stroke="rgba(218,228,240,.08)" strokeWidth={14} strokeLinecap="round" />
            {sources.map((s) => {
              const share = sum.total ? (s.v / sum.total) * 100 : 0
              const el = <path key={s.name} d={arc} fill="none" style={{ stroke: s.color }} strokeWidth={14} pathLength={100} strokeDasharray={`${Math.max(0, share - 1)} 200`} strokeDashoffset={-offset} />
              offset += share
              return el
            })}
            <text x={100} y={86} textAnchor="middle" fill="var(--text)" fontSize={24} fontWeight={300}>{money(sum.total)}</text>
            <text x={100} y={104} textAnchor="middle" fill="var(--muted)" fontSize={10}>toplam kazanç</text>
          </svg>
          <div className="rb-legend">
            {sources.map((s) => (
              <div key={s.name} className="inner">
                <span className="muted"><span className="dot" style={{ background: s.color }} /> {s.name}</span>
                <b>%{sum.total ? Math.round((s.v / sum.total) * 100) : 0}</b>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="card rb-main">
        <div className="rb-tiles">
          {tiles.map((t) => (
            <button key={t.id} type="button" className={`rb-tile ${metric === t.id ? 'on' : ''}`} onClick={() => setMetric(t.id)}>
              <span>{t.name}</span>
              <b>{t.value}</b>
            </button>
          ))}
        </div>
        <div className="flex between wrap" style={{ gap: 8, margin: '12px 0' }}>
          <div className="flex wrap muted" style={{ gap: 14, fontSize: 11 }}>
            {bars.map(([k, name, color]) => <span key={k} className="flex" style={{ gap: 6 }}><span className="dot" style={{ background: color }} /> {name}</span>)}
          </div>
          <Seg<Range> value={range} onChange={setRange} options={[{ value: '30', label: '30 gün' }, { value: '90', label: '90 gün' }, { value: 'all', label: 'Tümü' }]} />
        </div>
        <div className="rb-chart">
          <div style={{ position: 'absolute', inset: 0 }}>
          <ResponsiveContainer>
            <BarChart data={series} margin={{ left: -8, right: 0, top: 6 }} barCategoryGap="18%">
              <CartesianGrid stroke="rgba(218,228,240,0.06)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fill: '#7e8790', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={30} />
              <YAxis tick={{ fill: '#7e8790', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => (metric === 'impressions' ? '' : currencySymbol()) + short(v)} />
              <Tooltip cursor={{ fill: 'rgba(218,228,240,.06)' }} content={<ChartTip fmt={metric === 'impressions' ? int : money2} />} />
              {bars.map(([k, name, color]) => <Bar key={k} dataKey={k} name={name} stackId="1" fill={color} />)}
            </BarChart>
          </ResponsiveContainer>
          </div>
        </div>
      </section>

      <div className="rb-col">
        <section className="card">
          <div className="card-sub">Sıradaki ödeme</div>
          {next ? (
            <>
              <div className="rb-big">{money(next.net)}</div>
              <div style={{ fontSize: 12 }}><b>{longDate(next.date!)}</b> · {daysTo(today, next.date!)} gün sonra · {SOURCE[next.source]}</div>
              <div className="rb-lines">
                <div><span>Gelecek tutar</span><b>{money2(next.gross)}</b></div>
                <div><span>Vergi (%{data.tax.rate})</span><b>−{money2(next.tax)}</b></div>
                <div><span>Sana kalan</span><b>{money2(next.net)}</b></div>
              </div>
            </>
          ) : (
            <div className="card-sub" style={{ marginTop: 8 }}>Tarihi belli bir ödeme yok.</div>
          )}
          {below && (
            <div className="card-sub" style={{ marginTop: 10 }}>
              AdMob eşiği: {money(below.usd * latest)} birikti, eşik {int(ADMOB_MIN_TRY)} ₺
            </div>
          )}
        </section>
        <section className="card">
          <div className="card-title">Bekleyen paran</div>
          <div className="rb-big" style={{ fontSize: 28 }}>{money(waitingNet)}</div>
          <div className="card-sub">vergi {money(waitingTax)} düşülmüş</div>
          <div className="rb-list">
            {upcoming.slice(0, 5).map((p) => (
              <div key={p.source + p.date} className="inner">
                <span><b>{dayLabel(p.date!)}</b><small>{SOURCE[p.source]} · {label(p)}{p.status === 'open' ? ' (şimdiye kadar)' : ''}</small></span>
                <b>{money(p.net)}</b>
              </div>
            ))}
          </div>
          {data.projected > 0 && (
            <div className="card-sub" style={{ marginTop: 10 }}>
              Tahmin, toplama dahil değil: bu hızla {monthName(month)} sonuna kadar reklamdan yaklaşık {money(withTax(data.projected * latest, data.tax.rate).net)} daha gelebilir.
            </div>
          )}
        </section>
      </div>

      <div className="rb-bottom">
        <Received />
        <section className="card">
          <div className="card-title">Oyunlar</div>
          <div className="table-wrap" style={{ marginTop: 10 }}>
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
              </tbody>
            </table>
          </div>
          <div className="card-sub">{tl ? `Kur: 1 $ = ${money2(latest)}. ` : ''}Rakamlar tahminidir.</div>
        </section>
      </div>
    </div>
  )
}

// Ödemeler sekmesi: bütün ödemeler ve vergi oranı
export function PaymentTable() {
  const data = usePayments()
  if (!data.ready) return <section className="card"><div className="empty">{data.failed ? 'Gelir okunamadı; sayfayı yenile.' : 'Hesaplanıyor…'}</div></section>
  const { list, tax, saveTax, projected, latest } = data
  return (
    <>
      <Received />
      <section className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Ödeme takvimi</div>
            <div className="card-sub">Hangi para ne zaman gelir, vergi düşünce ne kalır.</div>
          </div>
          <label className="flex muted" style={{ gap: 8, fontSize: 12 }}>
            Vergi %
            <input className="select" type="number" min={0} max={60} style={{ width: 76 }} key={tax.rate} defaultValue={tax.rate}
              onBlur={(e) => { const rate = Math.min(60, Math.max(0, Number(e.target.value) || 0)); if (rate !== tax.rate) saveTax({ rate }) }} />
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Ödeme günü</th><th>Kaynak</th><th>Hangi ay</th><th className="num">Gelecek</th><th className="num">Vergi</th><th className="num">Sana kalan</th><th>Durum</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.source + p.months[0]} style={p.status === 'past' ? { opacity: 0.55 } : undefined}>
                  <td>{p.date ? longDate(p.date) : `${ADMOB_MIN_TRY} ₺ olunca`}</td>
                  <td>{SOURCE[p.source]}</td>
                  <td>{label(p)}</td>
                  <td className="num">{money2(p.gross)}</td>
                  <td className="num muted">−{money2(p.tax)}</td>
                  <td className="num"><b>{money2(p.net)}</b></td>
                  <td className="muted">{STATUS[p.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <div className="card-title">Nasıl hesaplanıyor?</div>
        <ul className="rb-notes">
          <li><b>Vergi %15:</b> Gelir Vergisi Kanunu mükerrer 20/B. Vergi dairesinden istisna belgesi alıp ödemeleri o belgeyle açılan banka hesabına alırsan banka %15 keser ve iş biter (2026 sınırı 5,3 milyon TL). Bu hesabın yoksa ya da şirketin varsa oran farklıdır; muhasebeciye sorup yukarıdan değiştir.</li>
          <li><b>AdMob:</b> ay bitince kesinleşir, bakiye 200 ₺’yi geçmişse ertesi ayın 21–26’sı arasında ödenir. Bu ayın satırında yalnız şimdiye kadar kazanılan var. Son 7 günün hızıyla ay sonuna kadar {money(projected * latest)} daha gelebilir; bu tahmin toplamlara katılmaz.</li>
          <li><b>Google Play:</b> ertesi ayın 15’i. Tutar, vergi ve %15 Google payı düşülmüş tahmindir.</li>
          <li><b>App Store:</b> Apple’ın mali ayı bitiminden yaklaşık 33 gün sonra.</li>
          <li>Banka kesintisi ve kur farkı hesaba katılmadı. Kesin tutarı mağazaların ödeme sayfaları gösterir.</li>
        </ul>
      </section>
    </>
  )
}
