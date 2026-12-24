import { useState } from 'react'
import { Sparkles, PenLine, Send, X, MessageCircleReply, Copy } from 'lucide-react'
import { categoryLabels, reviewClusters, sampleReplyDraft, type Review, type ReviewCategory } from '../data/sample'
import { dayLabel, platformLabel } from '../lib/format'
import { useStore } from '../lib/store'
import { useData } from '../lib/data'
import { GameChip, SampleBanner, Stars } from '../components/ui'
import Needs from '../components/Needs'
import { useInsight, useSetting } from '../lib/rows'
import { supabase } from '../lib/supabase'
import Select from '../components/Select'

type Cluster = { title: string; count: number; category: ReviewCategory; hint: string; game_id: string | null }

const catClass: Record<ReviewCategory, string> = {
  crash: 'b-critical', bug: 'b-warning', ads: 'b-warning', performance: 'b-warning', suggestion: 'b-info', praise: 'b-ok',
}

export default function Reviews() {
  const [game, setGame] = useState('all')
  const [platform, setPlatform] = useState('all')
  const [rating, setRating] = useState(0)
  const [cat, setCat] = useState<ReviewCategory | 'all'>('all')
  const { games, reviews, demo, connected, hasStore, loading } = useData()
  const insight = useInsight<{ clusters: Cluster[] }>('review_clusters')
  const clusters: Omit<Cluster, 'game_id'>[] = demo ? reviewClusters : insight?.content.clusters ?? []

  if (!demo && !hasStore) {
    return (
      <div className="grid g-2">
        <Needs source="google_play" title="Google Play yorumları için Play Console bağlantısı gerekiyor" />
        <Needs source="app_store" title="App Store yorumları için App Store Connect bağlantısı gerekiyor" />
      </div>
    )
  }

  const base = reviews.filter((r) => (game === 'all' || r.gameId === game) && (platform === 'all' || r.platform === platform) && (!rating || r.rating === rating))
  const list = base.filter((r) => cat === 'all' || r.category === cat)
  const cats = (Object.keys(categoryLabels) as ReviewCategory[]).map((c) => ({ c, n: base.filter((r) => r.category === c).length })).filter((x) => x.n > 0)
  const avg = base.length ? base.reduce((a, r) => a + r.rating, 0) / base.length : 0

  return (
    <>
      <SampleBanner />

      <AutoReply />

      {clusters.length > 0 ? (
        <section className="card">
          <div className="card-head">
            <div>
              <div className="card-title flex"><Sparkles size={18} color="var(--green)" /> Sık tekrar eden sorunlar</div>
              <div className="card-sub">Claude yorumları gruplayıp en çok tekrar edenleri üste çıkarır.</div>
            </div>
          </div>
          <div className="grid g-3">
            {clusters.map((c) => (
              <div className="inner cluster" key={c.title}>
                <div className={`cluster-count badge ${catClass[c.category] ?? 'b-muted'}`}>{c.count}</div>
                <div>
                  <b style={{ fontSize: 13, lineHeight: 1.4, display: 'block' }}>{c.title}</b>
                  <p className="muted small" style={{ marginTop: 6, lineHeight: 1.5 }}>{c.hint}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        !demo && !connected.claude && <Needs source="claude" title="Yorumların gruplanması ve cevap taslakları Claude bağlanınca gelecek" />
      )}

      <section className="card">
        <div className="flex between wrap" style={{ marginBottom: 14 }}>
          <div className="flex wrap">
            <Select className="select" value={game} onChange={(e) => setGame(e.target.value)}>
              <option value="all">Tüm oyunlar</option>
              {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
            <Select className="select" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="all">Tüm platformlar</option>
              <option value="android">Android</option>
              <option value="ios">iOS</option>
            </Select>
            <Select className="select" value={rating} onChange={(e) => setRating(+e.target.value)}>
              <option value={0}>Tüm puanlar</option>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
            </Select>
          </div>
          {base.length > 0 && <span className="muted small">{base.length} yorum · ortalama ★ {avg.toFixed(1).replace('.', ',')}</span>}
        </div>
        {cats.length > 0 && (
          <div className="flex wrap" style={{ gap: 6 }}>
            <button className={`badge ${cat === 'all' ? 'b-primary' : 'b-muted'}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setCat('all')}>Tümü ({base.length})</button>
            {cats.map(({ c, n }) => (
              <button key={c} className={`badge ${cat === c ? catClass[c] : 'b-muted'}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setCat(c)}>
                {categoryLabels[c]} ({n})
              </button>
            ))}
          </div>
        )}

        <div className="mt">
          {list.map((r) => <ReviewItem key={r.id} r={r} canDraft={demo} />)}
          {list.length === 0 && <div className="empty">{loading ? 'Yükleniyor…' : reviews.length ? 'Bu filtreye uyan yorum yok.' : 'Henüz yorum gelmedi. Mağazalar her sabah kontrol edilir.'}</div>}
        </div>
      </section>

      {!demo && (!connected.google_play || !connected.app_store) && (
        <section className="grid g-2">
          {!connected.google_play && <Needs source="google_play" />}
          {!connected.app_store && <Needs source="app_store" />}
        </section>
      )}
    </>
  )
}

// Otomatik cevap: açıkken Claude'un taslakları onay beklemeden mağazada yayınlanır (scripts/replies.mjs)
function AutoReply() {
  const { toast } = useStore()
  const [auto, save] = useSetting('auto_reply', { enabled: false, minRating: 4 })
  const set = (v: typeof auto) => save(v).catch((e) => toast('Kaydedilemedi: ' + e.message, 'warn'))
  return (
    <section className="card">
      <div className="flex between wrap" style={{ gap: 12 }}>
        <div>
          <div className="card-title flex"><MessageCircleReply size={18} /> Otomatik cevap</div>
          <div className="card-sub">
            {auto.enabled
              ? 'Açık: Claude’un yazdığı cevaplar sana sorulmadan mağazada herkese açık yayınlanır. Bekleyen taslaklar da gider.'
              : 'Kapalı: cevaplar taslak olarak bekler, sen onaylayınca gider.'}
          </div>
        </div>
        <div className="flex wrap">
          <Select className="select" value={auto.minRating} onChange={(e) => set({ ...auto, minRating: +e.target.value })}>
            <option value={4}>Sadece 4-5 yıldız</option>
            <option value={1}>Tüm yorumlar</option>
          </Select>
          <button type="button" className={`btn ${auto.enabled ? '' : 'btn-primary'}`} onClick={() => set({ ...auto, enabled: !auto.enabled })}>
            {auto.enabled ? 'Kapat' : 'Aç'}
          </button>
        </div>
      </div>
    </section>
  )
}

function ReviewItem({ r, canDraft }: { r: Review; canDraft: boolean }) {
  const { toast } = useStore()
  const [draft, setDraft] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [saved, setSaved] = useState(r.draft ?? null)
  const [queued, setQueued] = useState(r.queued ?? false)

  const approve = async () => {
    const { error } = await supabase!.from('reviews').update({ reply_status: 'approved', reply_draft: saved }).eq('id', r.id)
    setConfirming(false)
    if (error) return toast('Onaylanamadı: ' + error.message, 'warn')
    setQueued(true)
    toast('Onaylandı. Bir sonraki veri güncellemesinde mağazaya gider.')
  }

  const copy = async () => {
    await navigator.clipboard.writeText(saved ?? '').catch(() => {})
    toast('Taslak kopyalandı. Mağaza konsolunda yoruma cevap olarak yapıştırabilirsin.')
  }

  return (
    <div className="review">
      <div className="review-head">
        <GameChip id={r.gameId} />
        <span className="badge b-muted">{platformLabel(r.platform)}</span>
        {r.category && <span className={`badge ${catClass[r.category]}`}>{categoryLabels[r.category]}</span>}
        <span className="muted small" style={{ marginLeft: 'auto' }}>{dayLabel(r.date)}{r.version ? ` · v${r.version}` : ''}</span>
      </div>
      <div className="flex"><Stars n={r.rating} /><b className="small">{r.author}</b></div>
      {r.title && <b style={{ fontSize: 13 }}>{r.title}</b>}
      {r.body && <p style={{ lineHeight: 1.6, color: '#c4cdd6' }}>{r.body}</p>}
      {r.reply && (
        <div className="inner small" style={{ display: 'flex', gap: 8 }}>
          <MessageCircleReply size={15} color="var(--green)" style={{ flexShrink: 0, marginTop: 2 }} />
          <span><b>Senin cevabın:</b> <span className="muted">{r.reply}</span></span>
        </div>
      )}

      {!canDraft && saved !== null && !r.reply && (
        <div className="draft">
          <span className="ai-tag" style={{ justifySelf: 'start' }}><Sparkles size={12} /> {queued ? 'Onaylandı · gönderilmeyi bekliyor' : 'Claude taslağı · mağazaya gönderilmedi'}</span>
          <textarea value={saved} readOnly={queued} onChange={(e) => setSaved(e.target.value)} />
          <div className="flex wrap">
            {!queued && (confirming ? (
              <>
                <span className="small" style={{ fontWeight: 700 }}>Bu cevap mağazada herkese açık yayınlanacak. Emin misin?</span>
                <button className="btn btn-green" onClick={approve}><Send size={14} /> Evet, gönder</button>
                <button className="btn" onClick={() => setConfirming(false)}>Vazgeç</button>
              </>
            ) : (
              <button className="btn btn-primary" disabled={!saved.trim()} onClick={() => setConfirming(true)}><Send size={14} /> Onayla ve gönder</button>
            ))}
            <button className="btn" onClick={copy}><Copy size={14} /> Kopyala</button>
          </div>
        </div>
      )}
      {canDraft && draft === null && !r.reply && (
        <div><button className="btn" onClick={() => setDraft(sampleReplyDraft(r))}><PenLine size={14} /> Cevap taslağı yaz</button></div>
      )}
      {draft !== null && (
        <div className="draft">
          <span className="ai-tag" style={{ justifySelf: 'start' }}><Sparkles size={12} /> Claude taslağı · düzenleyebilirsin</span>
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} />
          {confirming ? (
            <div className="flex wrap">
              <span className="small" style={{ fontWeight: 700 }}>Bu cevap mağazada herkese açık yayınlanacak. Emin misin?</span>
              <button className="btn btn-green" onClick={() => { setConfirming(false); setDraft(null); toast('Demo: cevap gönderilmedi.', 'info') }}>
                <Send size={14} /> Evet, gönder
              </button>
              <button className="btn" onClick={() => setConfirming(false)}>Vazgeç</button>
            </div>
          ) : (
            <div className="flex wrap">
              <button className="btn btn-primary" onClick={() => setConfirming(true)}><Send size={14} /> Gönder…</button>
              <button className="btn" onClick={() => setDraft(null)}><X size={14} /> Kapat</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
