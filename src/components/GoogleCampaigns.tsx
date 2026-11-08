import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, Radio } from 'lucide-react'
import { useData } from '../lib/data'
import { useSetting, trDateTime } from '../lib/rows'
import { supabase, isDemo } from '../lib/supabase'
import { int, localIso, money2 } from '../lib/format'
import { gameById } from '../data/sample'
import { GameLogo } from './ui'

// Google Ads kampanyaları tek tek: durum (yayında, öğreniyor, inceleniyor, bütçe sınırlı …) ve nedenleri,
// günlük bütçe, hedef kurulum maliyeti, reklam onayları, bugün ve son 30 gün sonuçları.
// Veri: betik sürüm 3 → ingest_ads → app_settings.ads_campaigns (supabase/phase15-ads-campaigns.sql). Panel hiçbir şeyi değiştirmez.

type Camp = {
  id: string; name: string; status: string; serving: string | null; primary: string | null; reasons: string[]
  channel: string; subChannel: string | null; appId: string | null; goal: string | null; bidding: string | null
  budget: number | null; targetCpa: number | null; game_id: string | null
}
type AdCount = { campaignId: string; total: number; approved: number; review: number; limited: number; disapproved: number; paused: number }
type Stored = Record<string, { at: string; items: Camp[]; ads: AdCount[] }>
type Day = { external_id: string; date: string; spend: number; impressions: number; clicks: number; installs: number; results: number | null }

// Google'ın ana durumları
const PRIMARY: Record<string, [string, string]> = {
  ELIGIBLE: ['Yayında', 'b-ok'], LEARNING: ['Öğreniyor', 'b-ok'], LIMITED: ['Sınırlı yayında', 'b-warning'],
  PENDING: ['Başlamadı / inceleniyor', 'b-warning'], MISCONFIGURED: ['Ayar hatası', 'b-critical'], NOT_ELIGIBLE: ['Yayında değil', 'b-critical'],
  PAUSED: ['Durduruldu', 'b-muted'], ENDED: ['Bitti', 'b-muted'], REMOVED: ['Silindi', 'b-muted'],
}
// Durumun nedenleri: ne demek, ne yapmalı
const REASON: Record<string, string> = {
  BIDDING_STRATEGY_LEARNING: 'Google teklif stratejisini öğreniyor (ilk 1-2 hafta ya da büyük değişiklikten sonra normal; ayarlara dokunma).',
  BIDDING_STRATEGY_LIMITED: 'Teklif stratejisi sınırlı: hedef kurulum maliyeti düşük kalmış olabilir.',
  BIDDING_STRATEGY_MISCONFIGURED: 'Teklif stratejisinde ayar hatası var.',
  BIDDING_STRATEGY_CONSTRAINED: 'Hedef maliyet çok düşük; Google az gösteriyor. Hedefi biraz yükseltmeyi düşün.',
  BUDGET_CONSTRAINED: 'Bütçe sınırlı: günlük bütçe gün bitmeden tükeniyor.',
  CAMPAIGN_PENDING: 'Kampanyanın başlangıç tarihi henüz gelmedi.',
  CAMPAIGN_PAUSED: 'Kampanya durdurulmuş.',
  CAMPAIGN_ENDED: 'Kampanyanın bitiş tarihi geçti.',
  CAMPAIGN_REMOVED: 'Kampanya silinmiş.',
  CAMPAIGN_DRAFT: 'Kampanya taslak halinde; yayınlanmamış.',
  HAS_ADS_DISAPPROVED: 'Bazı reklamlar reddedildi; Google Ads › Reklamlar’da nedenine bak.',
  HAS_ADS_LIMITED_BY_POLICY: 'Bazı reklamlar politika nedeniyle sınırlı gösteriliyor.',
  MOST_ADS_UNDER_REVIEW: 'Reklamların çoğu Google incelemesinde (genelde 1 iş günü).',
  AD_GROUP_PAUSED: 'Reklam grubu durdurulmuş.',
  AD_GROUP_REMOVED: 'Reklam grubu silinmiş.',
  AD_GROUP_INCOMPLETE: 'Reklam grubu eksik: reklam ya da öğe eklenmemiş.',
  AD_GROUP_ALL_ADS_DISAPPROVED: 'Reklam grubundaki tüm reklamlar reddedildi.',
  AD_GROUPS_PAUSED: 'Reklam grupları durdurulmuş.',
  NO_AD_GROUPS: 'Kampanyada reklam grubu yok.',
  MISSING_INVOICE_SETUP: 'Faturalandırma ayarı eksik.',
  BILLING_SETUP_INCOMPLETE: 'Ödeme bilgisi eksik ya da onaylanmadı (Google Ads › Faturalandırma).',
  BILLING_SETUP_NOT_ATTACHED: 'Hesaba ödeme yöntemi bağlı değil.',
  NO_ELIGIBLE_ADS: 'Gösterilebilecek onaylı reklam yok.',
  MISSING_ASSET: 'Eksik öğe: metin, görsel ya da video ekle.',
  APP_NOT_RELEASED: 'Uygulama mağazada yayında değil; Google gösteremiyor.',
  APP_NOT_ELIGIBLE: 'Uygulama reklam için uygun değil.',
  CAMPAIGN_ELIGIBLE: '',
}
const GOAL: Record<string, string> = {
  OPTIMIZE_INSTALLS_TARGET_INSTALL_COST: 'Kurulum (hedef maliyet)', OPTIMIZE_INSTALLS_WITHOUT_TARGET_INSTALL_COST: 'Kurulum',
  OPTIMIZE_IN_APP_CONVERSIONS_TARGET_CONVERSION_COST: 'Uygulama içi işlem', OPTIMIZE_IN_APP_CONVERSIONS_TARGET_INSTALL_COST: 'Uygulama içi işlem',
  OPTIMIZE_RETURN_ON_ADVERTISING_SPEND: 'Reklam getirisi (ROAS)', OPTIMIZE_PRE_REGISTRATION_CONVERSION_VOLUME: 'Ön kayıt',
  OPTIMIZE_INSTALLS_WITHOUT_TARGET_INSTALL_COST_FOR_APP_PRE_REGISTRATION: 'Ön kayıt',
}
const CHANNEL: Record<string, string> = { MULTI_CHANNEL: 'Uygulama kampanyası', SEARCH: 'Arama', DISPLAY: 'Görüntülü', VIDEO: 'YouTube', PERFORMANCE_MAX: 'Performance Max', DEMAND_GEN: 'Demand Gen' }
const pretty = (s: string) => s.toLowerCase().replace(/_/g, ' ')

const demoStored: Stored = {
  google_ads: {
    at: new Date(Date.now() - 40 * 60000).toISOString(),
    items: [{ id: '1', name: 'Haul Guys · Android · Kurulum', status: 'ENABLED', serving: 'SERVING', primary: 'LEARNING', reasons: ['BIDDING_STRATEGY_LEARNING', 'MOST_ADS_UNDER_REVIEW'], channel: 'MULTI_CHANNEL', subChannel: 'APP_CAMPAIGN', appId: 'com.haulguys.game', goal: 'OPTIMIZE_INSTALLS_TARGET_INSTALL_COST', bidding: 'TARGET_CPA', budget: 5, targetCpa: 0.4, game_id: 'salgin' }],
    ads: [{ campaignId: '1', total: 4, approved: 1, review: 3, limited: 0, disapproved: 0, paused: 0 }],
  },
}

export default function GoogleCampaigns() {
  const { fx, currency, connections } = useData()
  const [stored] = useSetting<Stored>('ads_campaigns', isDemo ? demoStored : {})
  const [days, setDays] = useState<Day[]>([])
  useEffect(() => {
    if (isDemo) return
    supabase!.from('campaigns').select('external_id,date,spend,impressions,clicks,installs,results').eq('platform', 'google_ads').gte('date', localIso(new Date(Date.now() - 31 * 86400000)))
      .then(({ data }) => setDays((data as Day[]) ?? []))
  }, [])

  const g = stored.google_ads
  const dates = Object.keys(fx).sort()
  const rate = currency === 'TRY' ? (dates.length ? fx[dates[dates.length - 1]] : 1) : 1
  const today = localIso(new Date())
  const list = useMemo(() => (g?.items ?? []).map((c) => {
    const rows = days.filter((d) => d.external_id === c.id)
    const t = rows.filter((d) => d.date === today)
    const sum = (l: Day[], k: keyof Day) => l.reduce((a, d) => a + Number(d[k] ?? 0), 0)
    return {
      c, ads: g!.ads.find((a) => a.campaignId === c.id),
      spend30: sum(rows, 'spend'), inst30: sum(rows, 'results'), imp30: sum(rows, 'impressions'),
      spendToday: sum(t, 'spend'), instToday: sum(t, 'results'), impToday: sum(t, 'impressions'),
    }
  }).sort((a, b) => Number(b.c.status === 'ENABLED') - Number(a.c.status === 'ENABLED') || b.spend30 - a.spend30), [g, days, today])

  const conn = connections.find((x) => x.source === 'google_ads')
  const lastAt = g?.at ?? conn?.last_sync_at ?? null
  const staleH = lastAt ? (Date.now() - Date.parse(lastAt)) / 3600000 : null

  if (!g) return null
  return (
    <section className="card">
      <div className="card-head wrap" style={{ gap: 10 }}>
        <div>
          <div className="card-title flex" style={{ gap: 8 }}><Radio size={16} /> Google Ads kampanyaları</div>
          <div className="card-sub">Durum, bütçe ve reklam onayları · son veri {lastAt ? trDateTime(lastAt) : '—'}</div>
        </div>
        <a className="btn sm" href="https://ads.google.com/aw/campaigns" target="_blank" rel="noreferrer"><ExternalLink size={12} /> Google Ads'te aç</a>
      </div>
      {staleH != null && staleH > 3 && (
        <div className="adc-update small"><Clock size={12} /> Google Ads {Math.round(staleH)} saattir veri göndermedi. Google Ads › Araçlar › Komut Dosyaları'nda "Voo Panel"in <b>Sıklık: Saatlik</b> olduğuna ve son çalışmanın hatasız bittiğine bak.</div>
      )}
      {list.length === 0 ? <div className="empty small">Google Ads hesabında kampanya yok.</div> : (
        <div className="gcamp-list">
          {list.map(({ c, ads, spend30, inst30, imp30, spendToday, instToday, impToday }) => {
            const [label, cls] = c.status === 'PAUSED' ? PRIMARY.PAUSED : PRIMARY[c.primary ?? ''] ?? [c.primary ? pretty(c.primary) : c.status, 'b-muted']
            const reasons = (c.reasons ?? []).filter((r) => r !== 'CAMPAIGN_ELIGIBLE').map((r) => REASON[r] ?? pretty(r)).filter(Boolean)
            const game = c.game_id ? gameById(c.game_id) : null
            return (
              <div key={c.id} className="gcamp">
                <div className="flex between wrap" style={{ gap: 8 }}>
                  <div className="flex" style={{ gap: 10, minWidth: 0 }}>
                    {game && <GameLogo id={game.id} size={30} />}
                    <div style={{ minWidth: 0 }}>
                      <b className="ellipsis">{c.name}</b>
                      <div className="muted small">{CHANNEL[c.channel] ?? pretty(c.channel)}{c.goal ? ` · hedef: ${GOAL[c.goal] ?? pretty(c.goal)}` : ''}{game ? ` · ${game.name}` : c.appId ? ` · ${c.appId}` : ''}</div>
                    </div>
                  </div>
                  <span className={`badge ${cls}`}>{label}</span>
                </div>
                <div className="gcamp-stats">
                  <div><span>Günlük bütçe</span><b>{c.budget != null ? money2(c.budget * rate) : '—'}</b></div>
                  <div><span>Hedef kurulum maliyeti</span><b>{c.targetCpa != null ? money2(c.targetCpa * rate) : 'yok'}</b></div>
                  <div><span>Bugün</span><b>{money2(spendToday * rate)}</b><small>{int(instToday)} kurulum · {int(impToday)} gösterim</small></div>
                  <div><span>Son 30 gün</span><b>{money2(spend30 * rate)}</b><small>{int(inst30)} kurulum{inst30 ? ` · kurulum başı ${money2((spend30 / inst30) * rate)}` : ''} · {int(imp30)} gösterim</small></div>
                </div>
                {ads && ads.total > 0 && (
                  <div className="gcamp-ads small">
                    <span className="muted">Reklamlar ({ads.total}):</span>
                    {ads.approved > 0 && <span className="flex" style={{ gap: 4 }}><CheckCircle2 size={12} color="var(--green)" /> {ads.approved} onaylı</span>}
                    {ads.review > 0 && <span className="flex" style={{ gap: 4 }}><Clock size={12} color="var(--orange, #ffb020)" /> {ads.review} incelemede</span>}
                    {ads.limited > 0 && <span className="flex" style={{ gap: 4 }}><AlertTriangle size={12} color="var(--orange, #ffb020)" /> {ads.limited} sınırlı</span>}
                    {ads.disapproved > 0 && <span className="flex" style={{ gap: 4 }}><AlertTriangle size={12} color="var(--red, #ff6b6b)" /> {ads.disapproved} reddedildi</span>}
                    {ads.paused > 0 && <span className="muted">{ads.paused} durdurulmuş</span>}
                  </div>
                )}
                {reasons.length > 0 && <ul className="gcamp-reasons">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
                {c.status === 'ENABLED' && imp30 === 0 && !reasons.length && (
                  <div className="muted small">Henüz gösterim yok. Yeni kampanyalar genelde birkaç saat ile 1 gün içinde gösterilmeye başlar.</div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <p className="muted" style={{ fontSize: 11, marginTop: 10, lineHeight: 1.5 }}>
        Google Ads saatte bir veri gönderir; bugünün rakamları gün içinde artar ve Google'ın kendi ekranından birkaç saat geride olabilir. Panel kampanyalarda hiçbir şeyi değiştirmez.
      </p>
    </section>
  )
}
