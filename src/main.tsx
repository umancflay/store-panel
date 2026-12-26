import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { applyBackground, readLocal } from './lib/background'
import { applyTheme, readTheme } from './lib/theme'

// Seçili arka plan ilk çizimden önce uygulansın (koyu tema yanıp sönmesin)
applyBackground(readLocal())
applyTheme(readTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// PWA: service worker sadece yayındaki sitede kaydedilir
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
}
