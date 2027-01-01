// Mağazalardan paranın ne zaman, yaklaşık ne kadar geleceği.
// Kurallar: AdMob ay bitince kesinleşir, eşiği (TL hesapta 200 ₺) geçince ertesi ayın 21'i civarında ödenir (altı devreder);
// Google Play ertesi ayın 15'i; Apple kendi mali ayı bitiminden yaklaşık 33 gün sonra.
import type { AdRow, Sale } from './revenueData'

export type Source = 'admob' | 'play' | 'apple'
export type MonthAmount = { source: Source; month: string; usd: number } // month: '2026-12'
// past: tarihi geçti · due: ay kapandı, ödeme bekliyor · open: ay sürüyor · below: AdMob eşiğinin altında
export type Payout = { source: Source; months: string[]; date: string | null; usd: number; status: 'past' | 'due' | 'open' | 'below' }

export const ADMOB_MIN_TRY = 200
// Apple mali takvimi (yayınlanmış tahmini ödeme günleri); listede olmayan aylar +33 gün
const APPLE: Record<string, string> = { '2026-10': '2026-12-03', '2026-11': '2026-12-31', '2026-12': '2027-02-04' }

export function payDate(source: Source, month: string) {
  const [y, m] = month.split('-').map(Number)
  if (source === 'apple') return APPLE[month] ?? new Date(Date.UTC(y, m, 33)).toISOString().slice(0, 10)
  return new Date(Date.UTC(y, m, source === 'admob' ? 21 : 15)).toISOString().slice(0, 10)
}

const r2 = (v: number) => Math.round(v * 100) / 100

// Apple mali ayları (FY2027 ilk çeyreği) takvim ayından kayar
export const appleMonth = (date: string) => (date >= '2026-11-29' && date <= '2027-01-02' ? '2026-12' : date.slice(0, 7))

// Hesaba geldiği bilinen ödemeler, kapsadıkları ayları tahminden düşer:
// AdMob ve Play ödeme ayından önceki ayları, Apple ödemeden yaklaşık 40 gün öncesinin ayına kadarını
export function unsettled(amounts: MonthAmount[], received: { source: Source; date: string }[]) {
  return amounts.filter((a) => !received.some((r) => {
    if (r.source !== a.source) return false
    if (r.source !== 'apple') return a.month < r.date.slice(0, 7)
    return a.month <= new Date(Date.parse(r.date) - 40 * 86400000).toISOString().slice(0, 7)
  }))
}

export function payouts(amounts: MonthAmount[], today: string, admobMinUsd: number): Payout[] {
  const current = today.slice(0, 7)
  const byKey = new Map<string, MonthAmount>()
  for (const a of amounts) {
    const k = `${a.source}|${a.month}`
    byKey.set(k, { ...a, usd: (byKey.get(k)?.usd ?? 0) + a.usd })
  }
  const list = [...byKey.values()].sort((a, b) => a.month.localeCompare(b.month))
  const status = (date: string, month: string): Payout['status'] => (date < today ? 'past' : month >= current ? 'open' : 'due')
  const out: Payout[] = []
  let carry = 0
  let months: string[] = []
  for (const a of list) {
    if (a.source !== 'admob') {
      if (a.usd > 0) out.push({ source: a.source, months: [a.month], date: payDate(a.source, a.month), usd: r2(a.usd), status: status(payDate(a.source, a.month), a.month) })
      continue
    }
    carry += a.usd
    months.push(a.month)
    if (carry >= admobMinUsd) {
      out.push({ source: 'admob', months, date: payDate('admob', a.month), usd: r2(carry), status: status(payDate('admob', a.month), a.month) })
      carry = 0
      months = []
    }
  }
  if (carry > 0) out.push({ source: 'admob', months, date: null, usd: r2(carry), status: 'below' })
  return out.sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
}

export function withTax(gross: number, rate: number) {
  const tax = r2((gross * rate) / 100)
  return { gross: r2(gross), tax, net: r2(gross - tax) }
}

// Ödeme hesabı için ay ay USD tutarlar: yalnız gerçekten kazanılan para.
// AdMob hesabı TL ödediği için, TL gösterimde AdMob'un kendi TL tutarı korunur (latest: gösterim kuru)
export function monthAmounts(ads: AdRow[], sales: Sale[], latest: number, tl: boolean): MonthAmount[] {
  return [
    ...ads.map((a) => ({ source: 'admob' as const, month: a.date.slice(0, 7), usd: tl && a.has_try ? Number(a.revenue_try) / latest : Number(a.revenue) })),
    ...sales.map((s) => (s.store === 'ios' ? { source: 'apple' as const, month: appleMonth(s.date), usd: s.net } : { source: 'play' as const, month: s.date.slice(0, 7), usd: s.net })),
  ]
}

// Bu hızla ay sonuna kadar gelebilecek reklam geliri (son 7 günün ortalaması). Tahmindir, bekleyen paraya katılmaz
export function adsToMonthEnd(ads: AdRow[], today: string) {
  const t = new Date(today + 'T00:00:00Z')
  const from = new Date(t.getTime() - 7 * 86400000).toISOString().slice(0, 10)
  const avg = ads.filter((a) => a.date >= from && a.date < today).reduce((s, a) => s + Number(a.revenue), 0) / 7
  return avg * (new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate() - t.getUTCDate())
}
