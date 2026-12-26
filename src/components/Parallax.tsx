import { useEffect } from 'react'
import { usePeople } from '../lib/data'
import { useTheme } from '../lib/theme'

// Arkadaki üç renk bulutu fareyle ve kaydırmayla farklı hızlarda kayar (--px, --py, --sy)
export default function Parallax() {
  const { me } = usePeople()
  const [theme] = useTheme(me.email)

  useEffect(() => {
    if (!theme.parallax || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const root = document.documentElement.style
    let frame = 0
    let x = 0
    let y = 0
    const paint = () => {
      frame = 0
      root.setProperty('--px', x.toFixed(3))
      root.setProperty('--py', y.toFixed(3))
      root.setProperty('--sy', String(Math.min(2000, window.scrollY)))
    }
    const queue = () => { frame ||= requestAnimationFrame(paint) }
    const move = (e: PointerEvent) => {
      x = e.clientX / window.innerWidth - 0.5
      y = e.clientY / window.innerHeight - 0.5
      queue()
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('scroll', queue, { passive: true })
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('scroll', queue)
      cancelAnimationFrame(frame)
      for (const p of ['--px', '--py', '--sy']) root.removeProperty(p)
    }
  }, [theme.parallax])

  return <div className="px-layer" aria-hidden><i /><i /><i /></div>
}
