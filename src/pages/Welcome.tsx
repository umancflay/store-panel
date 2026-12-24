import { Link } from 'react-router-dom'
import { ArrowRight, Bot, Flag, Flame, Megaphone, Rocket, Store } from 'lucide-react'
import { useData, usePeople } from '../lib/data'
import { useStore } from '../lib/store'
import { useInsight } from '../lib/rows'
import { periodRows, totals } from '../lib/metrics'
import { int } from '../lib/format'
import { SampleBanner } from '../components/ui'
import { useGoal } from '../components/GoalCard'
import Decisions from '../components/Decisions'
import LiveStats from '../components/LiveStats'
import LiveDashboard from '../components/LiveDashboard'

// Ana sayfa: büyük karşılama, günün özeti ve iki giriş düğmesi
export default function Welcome() {
  const { daily, hasStore, loading } = useData()
  const { alerts } = useStore()
  const { me } = usePeople()
  const summary = useInsight<{ headline: string; bullets: string[]; focus: string; date: string }>('daily_summary')
  const today = new Date().toISOString().slice(0, 10)
  const fresh = summary && summary.created_at.slice(0, 10) === today ? summary.content : null

  const y = totals(periodRows(daily, 1).cur)
  const goal = useGoal()
  // Görevler çalışma modunda durur; ana sayfa sadece mağaza uyarılarını sayar
  const critical = alerts.filter((a) => a.level === 'critical' && a.status === 'open').length
  const date = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })
  const hour = new Date().getHours()
  const hello = hour < 6 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar'

  return (
    <div className="welcome fade-in">
      <SampleBanner />
      <div>
        <span className="eyebrow">{date}</span>
        <h1>
          {hello},<br />
          <span>{me.name}.</span>
        </h1>
        <p className="welcome-sub">
          {fresh ? `${fresh.headline} ${fresh.focus ? `Bugün ilk iş: ${fresh.focus}` : ''}` : critical > 0
            ? `${critical} kritik uyarı seni bekliyor; önce onlar.`
            : 'Kritik uyarı yok, her şey sakin.'}
        </p>
      </div>

      <div className="flex wrap" style={{ gap: 12 }}>
        <Link to="/komuta" className="btn btn-primary btn-lg">
          Panele gir <ArrowRight size={16} />
        </Link>
        {critical > 0 && <Link to="/uyarilar" className="btn btn-lg btn-hot">Kritik uyarılara bak ({critical})</Link>}
      </div>

      <LiveDashboard compact />

      {/* Sık yapılan işlere tek dokunuş */}
      <div className="quick-actions">
        <Link to="/yayin"><Rocket size={14} /> Build bırak</Link>
        <Link to="/yayin?tab=aso"><Store size={14} /> Mağaza sayfası raporu</Link>
        <Link to="/reklamlar"><Megaphone size={14} /> Reklam panosu</Link>
        <Link to="/studyo"><Flame size={14} /> Reklam videosu hazırla</Link>
        <Link to="/gelir"><Flag size={14} /> {goal.target > 0 ? 'Gelir hedefi' : 'Hedef koy'}</Link>
        <Link to="/asistan"><Bot size={14} /> Asistana sor</Link>
      </div>

      <Decisions />

      <div className="welcome-stats">
        <LiveStats />
        <div>
          <span>Dünkü indirme</span>
          <b>{loading ? '…' : hasStore && y.downloads > 0 ? int(y.downloads) : '—'}</b>
        </div>
        {goal.target > 0 && (
          <Link to="/gelir" className="welcome-goal">
            <span>{goal.monthName} hedefi</span>
            <b>%{Math.round(goal.ratio * 100)}</b>
          </Link>
        )}
      </div>
    </div>
  )
}
