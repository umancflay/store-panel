import { useCallback, useEffect, useState } from 'react'
import { supabase, isDemo } from './supabase'

// Renk kombinasyonu ve hareketli (parallax) arka plan. Cihazda tutulur, giriş yapılınca
// app_settings.ui_theme › e-postana da yazılır; renklerin kendisi styles.css'te.
export type Theme = { id: string; parallax: boolean }

export const THEMES = [
  { id: 'obsidyen', name: 'Obsidyen · buz grisi', colors: ['#0a0b0e', '#c9d3dd', '#8fd3ae'] },
  { id: 'kobalt', name: 'Gece siyahı · kobalt · neon yeşil', colors: ['#04050A', '#0245CA', '#D3F51D'] },
  { id: 'orkide', name: 'Orkide pembesi · patlıcan · turuncu', colors: ['#E99CDE', '#310032', '#F94703'] },
  { id: 'bordo', name: 'Adaçayı grisi · sıcak bej · bordo', colors: ['#969588', '#E5C4A9', '#530506'] },
]
const DEFAULT: Theme = { id: 'obsidyen', parallax: true }
const KEY = 'ui-theme'

export function readTheme(): Theme {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULT
  }
}

export function applyTheme(t: Theme) {
  const root = document.documentElement
  if (t.id === 'obsidyen') delete root.dataset.theme
  else root.dataset.theme = t.id
  root.classList.toggle('parallax', t.parallax)
}

export function useTheme(email?: string) {
  const [theme, setTheme] = useState<Theme>(readTheme)

  useEffect(() => {
    if (isDemo || !email) return
    supabase!.from('app_settings').select('value').eq('key', 'ui_theme').maybeSingle().then(({ data }) => {
      const remote = (data as { value?: Record<string, Theme> } | null)?.value?.[email.toLowerCase()]
      if (!remote) return
      try { localStorage.setItem(KEY, JSON.stringify(remote)) } catch { /* yer yok */ }
      applyTheme(remote)
      setTheme(remote)
    })
  }, [email])

  const save = useCallback(async (next: Theme) => {
    setTheme(next)
    applyTheme(next)
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* yer yok */ }
    if (isDemo || !email) return
    const { data } = await supabase!.from('app_settings').select('value').eq('key', 'ui_theme').maybeSingle()
    const all = (data as { value?: Record<string, Theme> } | null)?.value ?? {}
    const { error } = await supabase!.from('app_settings').upsert({ key: 'ui_theme', value: { ...all, [email.toLowerCase()]: next }, updated_at: new Date().toISOString() } as never)
    if (error) throw error
  }, [email])

  return [theme, save] as const
}
