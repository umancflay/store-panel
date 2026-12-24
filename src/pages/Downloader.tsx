import { useCallback, useEffect, useState } from 'react'
import { Download, Film, Music, RefreshCw } from 'lucide-react'

// YouTube indirici: indirmeyi bu bilgisayarda çalışan yardımcı yapar (Voo-Indirici.cmd), ekranı burada.
const HELPER = 'http://127.0.0.1:8765'
type Job = { id: string; url: string; type: 'video' | 'ses'; percent: number; file: string | null; error: string | null; done: boolean }

export default function Downloader() {
  const [state, setState] = useState<'checking' | 'ready' | 'off'>('checking')
  const [folder, setFolder] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [jobs, setJobs] = useState<Job[]>([])

  const check = useCallback(async () => {
    try {
      const r = await fetch(HELPER + '/durum')
      const d = await r.json()
      setFolder(d.folder)
      setState('ready')
    } catch {
      setState('off')
    }
  }, [])

  // Yardımcı sonradan açılırsa sayfa kendiliğinden fark eder
  useEffect(() => {
    check()
    if (state === 'ready') return
    const t = setInterval(check, 4000)
    return () => clearInterval(t)
  }, [check, state])

  const running = jobs.some((j) => !j.done)
  useEffect(() => {
    if (!running) return
    const t = setInterval(async () => {
      const next = await Promise.all(jobs.map(async (j) => {
        if (j.done) return j
        try {
          const r = await fetch(`${HELPER}/is?id=${j.id}`)
          return r.ok ? { ...j, ...(await r.json()) } : { ...j, done: true, error: 'İndirici yeniden başlatıldı; tekrar dene.' }
        } catch {
          return { ...j, done: true, error: 'İndirici kapandı.' }
        }
      }))
      setJobs((now) => now.map((j) => next.find((n) => n.id === j.id) ?? j))
    }, 1000)
    return () => clearInterval(t)
  }, [running, jobs])

  async function start(type: Job['type']) {
    setError('')
    try {
      const r = await fetch(HELPER + '/indir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, type }) })
      const d = await r.json()
      if (!r.ok) return setError(d.error)
      setJobs((j) => [{ id: d.id, url, type, percent: 0, file: null, error: null, done: false }, ...j])
      setUrl('')
    } catch {
      setState('off')
    }
  }

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="page-head">
        <span className="eyebrow">İndirici</span>
        <h1>YouTube’dan video ya da ses</h1>
        <p>Linki yapıştır, video (MP4) ya da sadece ses (MP3) olarak indir. Kendi videoların ve serbest lisanslı içerikler için kullan.</p>
      </div>

      {state !== 'ready' && (
        <div className="card">
          <div className="card-title">{state === 'checking' ? 'İndirici aranıyor…' : 'İndirici kapalı'}</div>
          {state === 'off' && (
            <>
              <p className="muted small" style={{ lineHeight: 1.7 }}>
                İndirici Windows açılınca kendiliğinden başlar; kapalı görünüyorsa bilgisayarı yeniden başlat ya da panel klasöründeki <b>Voo-Indirici.cmd</b> dosyasına çift tıkla.
                Tarayıcı “yerel ağa erişim” izni sorarsa izin ver. Telefonda çalışmaz.
              </p>
              <button type="button" className="btn" onClick={check}><RefreshCw size={13} /> Tekrar dene</button>
            </>
          )}
        </div>
      )}

      <form className="card" onSubmit={(e) => e.preventDefault()}>
        <div className="flex wrap" style={{ gap: 10 }}>
          <input className="input" style={{ flex: 1, minWidth: 220 }} type="url" placeholder="https://www.youtube.com/watch?v=…" aria-label="YouTube linki" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button type="button" className="btn btn-primary" disabled={state !== 'ready' || !url.trim()} onClick={() => start('video')}><Film size={14} /> Video indir</button>
          <button type="button" className="btn" disabled={state !== 'ready' || !url.trim()} onClick={() => start('ses')}><Music size={14} /> Ses indir</button>
        </div>
        {error && <p className="small bad">{error}</p>}
        {state === 'ready' && <p className="muted small">Dosyalar buraya iner: {folder}</p>}
      </form>

      {jobs.length > 0 && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 8 }}>Bu oturumda indirilenler</div>
          {jobs.map((j) => (
            <div className="row" key={j.id}>
              <span className="icon-box sm" style={{ width: 36, height: 36 }}>{j.type === 'ses' ? <Music size={16} /> : <Film size={16} />}</span>
              <div className="grow" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                <b>{j.file ?? j.url}</b>
                <div className={`small ${j.error ? 'bad' : 'muted'}`}>{j.error ?? (j.done ? 'İndi' : `%${j.percent}`)}</div>
              </div>
              {j.done && !j.error && <Download size={15} />}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
