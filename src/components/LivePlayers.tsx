import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase, isDemo } from '../lib/supabase'
import { countryName, dayLabel, int, localIso, pct, short } from '../lib/format'
import { BarList, ChartTip, Seg } from './ui'
import { PLAY_APPS, playApp, tutorialReached, actionLabel, whatLabels, type Overview, type What } from '../lib/play'

// gameId yoksa (Canlı veriler sayfası) sayı gönderen ilk oyun gösterilir.
// Canlı oyuncular: oyunun kendi gönderdiği sayılar (supabase/phase16-players.sql). 30 saniyede bir tazelenir.
// Sadece oyunda istatistiğe "Olur" diyenler sayılır. Oyun veri göndermiyorsa kart hiç görünmez.

const REFRESH = 30_000

function demoOverview(): Overview {
  const days = Array.from({ length: 30 }, (_, i) => {
    const players = 60 + i * 7 + ((i * 37) % 40)
    return { date: localIso(new Date(Date.now() - (29 - i) * 86400000)), players, fresh: Math.round(players * 0.45), sessions: Math.round(players * 1.5), seconds: players * 660, ios: Math.round(players * 0.6), android: Math.round(players * 0.4) }
  })
  return {
    online: 14, last_seen: new Date().toISOString(), total: 3120, days,
    countries: [['ID', 410, 96], ['MY', 180, 41], ['PH', 150, 38], ['VN', 70, 12], ['TR', 40, 9]].map(([c, week, today]) => ({ country: String(c), week: Number(week), today: Number(today) })),
    tutorial: [{ step: 0, players: 40 }, { step: 1, players: 25 }, { step: 2, players: 60 }, { step: 3, players: 30 }, { step: 99, players: 700 }],
    versions: [{ version: '1.0.9', players: 800 }],
    actions: [{ what: 'tap', thing: 'Btn_Orders', n: 5200 }, { what: 'tap', thing: 'Btn_Shop', n: 3100 }, { what: 'toy', thing: 'Bubbles', n: 900 }, { what: 'ad', thing: 'interstitial', n: 1400 }, { what: 'ad', thing: 'rewarded', n: 310 }, { what: 'parcel', thing: '3 stars', n: 2600 }],
  }
}

function useOverview(gameId?: string) {
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setData(null)
    setError(null)
    if (isDemo) { setData(demoOverview()); return }
    let stop = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = async (app: string) => {
      if (stop) return
      if (!document.hidden) {
        const { data: d, error: e } = await supabase!.rpc('play_overview', { p_app: app } as never)
        if (stop) return
        if (e) setError(e.message)
        else { setError(null); setData(d as Overview) }
      }
      timer = setTimeout(() => load(app), REFRESH)
    }
    if (!gameId) load(PLAY_APPS[0].app)
    else supabase!.from('games').select('id,android_package,ios_app_id').eq('id', gameId).maybeSingle().then(({ data: g }) => {
      const app = playApp(g as { android_package: string | null; ios_app_id: string | null } | null)
      if (app) load(app)
    })
    return () => { stop = true; clearTimeout(timer) }
  }, [gameId])
  return { data, error }
}

type Chart = 'players' | 'fresh' | 'minutes'

export default function LivePlayers({ gameId }: { gameId?: string }) {
  const { data, error } = useOverview(gameId)
  const [chart, setChart] = useState<Chart>('players')
  const [what, setWhat] = useState<What>('tap')
  if (error) return <section className="card"><div className="card-title">Canlı oyuncular</div><div className="empty">Oyuncu sayıları okunamadı: {error}</div></section>
  if (!data) return null
  const title = gameId ? 'Canlı oyuncular' : 'PackShop · canlı oyuncular'

  const today = data.days.find((d) => d.date === localIso(new Date()))
  const avg = (d?: { seconds: number; players: number }) => (d && d.players ? d.seconds / d.players / 60 : 0)
  const days = data.days.map((d) => ({ ...d, minutes: Math.round(avg(d) * 10) / 10 }))
  const minutes = (v: number) => `${v.toFixed(1).replace('.', ',')} dk`
  const steps = tutorialReached(data.tutorial)
  const kinds = whatLabels.filter((w) => data.actions.some((a) => a.what === w.value))
  const kind = kinds.some((k) => k.value === what) ? what : kinds[0]?.value

  if (!data.total) {
    return (
      <section className="card">
        <div className="card-title">{title}</div>
        <div className="empty">Henüz veri gelmedi. Oyunun 1.0.9 sürümünü yükleyip istatistiğe "Olur" diyen oyuncular burada görünür.</div>
      </section>
    )
  }

  return (
    <>
      <section className="card">
        <div className="card-title">{title}</div>
        <div className="card-sub">Oyunun kendisinden, 30 saniyede bir · sadece istatistiğe "Olur" diyenler sayılır</div>
        <div className="grid g-4" style={{ gap: 10, margin: '14px 0' }}>
          <div><div className="muted small"><span className="live-dot" /> Şu an oynayan</div><b>{int(data.online)}</b></div>
          <div><div className="muted small">Bugün oynayan</div><b>{int(today?.players ?? 0)}</b> <span className="muted small">iOS {int(today?.ios ?? 0)} · Android {int(today?.android ?? 0)}</span></div>
          <div><div className="muted small">Bugün yeni</div><b>{int(today?.fresh ?? 0)}</b></div>
          <div><div className="muted small">Bugün kişi başı süre</div><b>{minutes(avg(today))}</b> <span className="muted small">{int(today?.sessions ?? 0)} oturum</span></div>
        </div>
        <div style={{ marginBottom: 12 }}>
          <Seg value={chart} onChange={setChart} options={[{ value: 'players', label: 'Oyuncu' }, { value: 'fresh', label: 'Yeni' }, { value: 'minutes', label: 'Süre' }]} />
        </div>
        <div style={{ height: 180 }}>
          <ResponsiveContainer>
            <BarChart data={days} margin={{ left: -14, right: 4 }}>
              <CartesianGrid stroke="rgba(218,228,240,0.06)" strokeDasharray="5 5" vertical={false} />
              <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fill: '#7e8790', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={30} />
              <YAxis tick={{ fill: '#7e8790', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={short} allowDecimals={false} />
              <Tooltip content={<ChartTip fmt={chart === 'minutes' ? minutes : int} />} cursor={{ fill: 'rgba(218,228,240,0.04)' }} />
              <Bar dataKey={chart} name={chart === 'players' ? 'Oyuncu' : chart === 'fresh' ? 'Yeni oyuncu' : 'Kişi başı süre'} fill="#C9D3DD" radius={[3, 3, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="grid g-2">
        <div className="card">
          <div className="card-title">Oyuncuların ülkeleri</div>
          <div className="card-sub" style={{ marginBottom: 12 }}>Son 7 gün, kişi sayısı</div>
          <BarList fmt={int} items={data.countries.slice(0, 10).map((c) => ({ label: c.country === '??' ? 'Bilinmiyor' : countryName(c.country), value: c.week, extra: `bugün ${int(c.today)}` }))} />
        </div>
        <div className="card">
          <div className="card-title">Öğreticide nereye kadar geldiler</div>
          <div className="card-sub" style={{ marginBottom: 12 }}>Son 30 günde sayılmaya başlayanlar</div>
          <div className="barlist">
            {steps.map((s) => (
              <div key={s.label} className="barlist-row">
                <div className="barlist-label"><span>{s.label}</span><span><b>{int(s.players)}</b> <span className="muted">{pct(s.share * 100, 0)}</span></span></div>
                <div className="barlist-track"><div className="barlist-fill" style={{ width: `${s.share * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {kind && (
        <section className="card">
          <div className="flex wrap between" style={{ gap: 10, marginBottom: 14 }}>
            <div><div className="card-title">En çok kullanılanlar</div><div className="card-sub">Son 7 gün, kaç kez</div></div>
            <Seg value={kind} onChange={setWhat} options={kinds} />
          </div>
          <BarList fmt={int} items={data.actions.filter((a) => a.what === kind).slice(0, 10).map((a) => ({ label: actionLabel(a.what, a.thing), value: a.n }))} />
        </section>
      )}
    </>
  )
}
