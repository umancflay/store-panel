// Mağazalardan paranın ne zaman, yaklaşık ne kadar geleceği.
// Kurallar: AdMob ay bitince kesinleşir, 100 $ eşiğini geçince ertesi ayın 21'inde ödenir (altı devreder);
// Google Play ertesi ayın 15'i; Apple kendi mali ayı bitiminden yaklaşık 33 gün sonra.
export type Source = 'admob' | 'play' | 'apple'
export type MonthAmount = { source: Source; month: string; usd: number } // month: '2026-12'
// past: tarihi geçti · due: ay kapandı, ödeme bekliyor · open: ay sürüyor · below: AdMob eşiğinin altında
export type Payout = { source: Source; months: string[]; date: string | null; usd: number; status: 'past' | 'due' | 'open' | 'below' }

export const ADMOB_MIN_USD = 100
// Apple mali takvimi (yayınlanmış tahmini ödeme günleri); listede olmayan aylar +33 gün
const APPLE: Record<string, string> = { '2026-10': '2026-12-03', '2026-11': '2026-12-31', '2026-12': '2027-02-04' }

export function payDate(source: Source, month: string) {
  const [y, m] = month.split('-').map(Number)
  if (source === 'apple') return APPLE[month] ?? new Date(Date.UTC(y, m, 33)).toISOString().slice(0, 10)
  return new Date(Date.UTC(y, m, source === 'admob' ? 21 : 15)).toISOString().slice(0, 10)
}

const r2 = (v: number) => Math.round(v * 100) / 100

export function payouts(amounts: MonthAmount[], today: string): Payout[] {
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
    if (carry >= ADMOB_MIN_USD) {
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
