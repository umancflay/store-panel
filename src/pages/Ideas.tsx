import TopCharts from '../components/TopCharts'
import GameIdeas from '../components/GameIdeas'
import { SampleBanner } from '../components/ui'

// Fikirler: şu an popüler oyunlar (App Store listeleri) ve onlara göre Claude'un yeni oyun fikirleri
export default function Ideas() {
  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <SampleBanner />
      <div className="page-head">
        <span className="eyebrow">Fikirler</span>
        <h1>Ne tutuyor, ne yapsak</h1>
        <p>Önce fikirler, altında dayandıkları popüler oyun listesi.</p>
      </div>
      <GameIdeas />
      <TopCharts />
    </div>
  )
}
