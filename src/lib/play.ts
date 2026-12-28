// Oyunların kendi gönderdiği oyuncu sayıları (supabase/phase16-players.sql › play_overview)
export interface Overview {
  online: number
  last_seen: string | null
  total: number
  days: { date: string; players: number; fresh: number; sessions: number; seconds: number; ios: number; android: number }[]
  countries: { country: string; week: number; today: number }[]
  tutorial: { step: number; players: number }[]
  versions: { version: string; players: number }[]
  actions: { what: string; thing: string; n: number }[]
}

// Sayı gönderen oyunlar: "app" iki platformda da Android paket adıdır. Yeni oyun: buraya ve SQL'deki listeye ekle.
export const PLAY_APPS = [{ app: 'com.voogamestudio.packshop', ios: '6840257983' }]

export const playApp = (g: { android_package: string | null; ios_app_id: string | null } | null) =>
  PLAY_APPS.find((a) => g && (a.app === g.android_package || a.ios === g.ios_app_id))?.app ?? null

const STEPS: [number, string][] = [
  [0, 'Oyunu açtı'],
  [1, 'Karşılamayı geçti'],
  [2, 'İlk ürününü seçti'],
  [3, 'Koliyi açıp rafa dizdi'],
  [4, 'İlk paketini hazırladı'],
  [99, 'Rehberi bitirdi ya da geçti'],
]

// Her adıma en az o kadar ilerlemiş oyuncu sayısı ve ilk adıma göre payı
export function tutorialReached(rows: Overview['tutorial']) {
  const all = rows.reduce((a, r) => a + r.players, 0)
  return STEPS.map(([step, label]) => {
    const players = rows.filter((r) => r.step >= step).reduce((a, r) => a + r.players, 0)
    return { label, players, share: all ? players / all : 0 }
  })
}

export type What = 'tap' | 'app' | 'room' | 'toy' | 'parcel' | 'ad' | 'bought'
export const whatLabels: { value: What; label: string }[] = [
  { value: 'tap', label: 'Düğme' },
  { value: 'app', label: 'Bilgisayar' },
  { value: 'room', label: 'Oda' },
  { value: 'toy', label: 'Oyuncak' },
  { value: 'parcel', label: 'Paket' },
  { value: 'ad', label: 'Reklam' },
  { value: 'bought', label: 'Satın alma' },
]

export function actionLabel(what: string, thing: string) {
  if (what === 'parcel') return thing.replace(/^(\d+) stars?$/, '$1 yıldızlı paket')
  if (what === 'ad') return ({ interstitial: 'Geçiş reklamı', rewarded: 'Ödüllü, sonuna kadar', 'rewarded left early': 'Ödüllü, yarıda bırakıldı' } as Record<string, string>)[thing] ?? thing
  if (what === 'bought') return thing.replace(/^com\.voogamestudio\.packshop\./, '')
  return thing.replace(/^(Btn|Button|App|Tab)_/, '').replace(/_/g, ' ')
}
