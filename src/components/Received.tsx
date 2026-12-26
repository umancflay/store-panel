import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useSetting } from '../lib/rows'
import { useStore } from '../lib/store'
import { localIso } from '../lib/format'
import type { Source } from '../lib/payouts'

// Gönderilen ödemeler (TL). Mağazalar bunu API'yle vermediği için elle eklenir.
// pending: mağaza gönderdi ama bankada henüz görünmüyor; toplam "aldığın"a girmez
export type Payment = { id: string; date: string; source: Source; amount: number; pending?: boolean }
const NAMES: Record<Source, string> = { admob: 'AdMob', apple: 'App Store', play: 'Google Play' }
const tl = (v: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(v)
const day = (d: string) => new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })

export const useReceived = () => useSetting<{ items: Payment[] }>('received', { items: [] })

export default function Received() {
  const [data, save] = useReceived()
  const { toast } = useStore()
  const [date, setDate] = useState(localIso(new Date()))
  const [source, setSource] = useState<Source>('admob')
  const [amount, setAmount] = useState('')
  const [pending, setPending] = useState(false)
  const items = [...data.items].sort((a, b) => b.date.localeCompare(a.date))
  const sum = (yolda: boolean) => items.filter((p) => Boolean(p.pending) === yolda).reduce((s, p) => s + p.amount, 0)
  const arrived = (p: Payment) => save({ items: data.items.map((x) => (x.id === p.id ? { ...x, pending: false } : x)) })

  function add() {
    const value = Number(amount.replace(',', '.'))
    if (!date || !(value > 0)) return toast('Tarih ve tutar gir', 'warn')
    save({ items: [...data.items, { id: crypto.randomUUID(), date, source, amount: value, pending }] })
    setAmount('')
    setPending(false)
  }
  const remove = (p: Payment) => {
    if (window.confirm(`${NAMES[p.source]} ${tl(p.amount)} ödemesi silinsin mi?`)) save({ items: data.items.filter((x) => x.id !== p.id) })
  }

  return (
    <section className="card">
      <div className="card-title">Aldığın ödemeler</div>
      <div className="rb-big">{tl(sum(false))}</div>
      <div className="card-sub">Bugüne kadar hesabına geçen.{sum(true) > 0 && <> Yolda: <b>{tl(sum(true))}</b>.</>} Yeni ödemeyi ekle; tahminden düşer.</div>
      <div className="rb-list">
        {items.length === 0 && <div className="card-sub">Henüz kayıt yok.</div>}
        {items.map((p) => (
          <div key={p.id} className="inner">
            <span><b>{NAMES[p.source]}</b><small>{day(p.date)}{p.pending ? ' · gönderildi, hesapta görünmedi' : ''}</small></span>
            <span className="flex" style={{ gap: 8 }}>
              <b>{tl(p.amount)}</b>
              {p.pending && <button type="button" className="btn" style={{ height: 28 }} onClick={() => arrived(p)}>Geldi</button>}
              <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => remove(p)} aria-label="Ödemeyi sil"><Trash2 size={13} /></button>
            </span>
          </div>
        ))}
      </div>
      <div className="rb-add">
        <input className="select" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Ödeme tarihi" />
        <select className="select" value={source} onChange={(e) => setSource(e.target.value as Source)} aria-label="Kaynak">
          {(Object.keys(NAMES) as Source[]).map((k) => <option key={k} value={k}>{NAMES[k]}</option>)}
        </select>
        <input className="select" inputMode="decimal" placeholder="Tutar ₺" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} aria-label="Tutar" />
        <button type="button" className="btn btn-primary" onClick={add}>Ekle</button>
        <label className="flex muted" style={{ gap: 6, fontSize: 11, width: '100%' }}>
          <input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} /> Henüz hesabıma geçmedi (yolda)
        </label>
      </div>
    </section>
  )
}
