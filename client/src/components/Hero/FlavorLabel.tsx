import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import type { FlavorDef } from './flavors'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Small readable name + one line, bottom left. The giant word is the visual, this is the legible one.
export function FlavorLabel({ flavor, play = true }: { flavor: FlavorDef; play?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const played = useRef(false)
  const [shown, setShown] = useState(flavor)

  // flavor changed: fade the old text out, then swap it
  useEffect(() => {
    if (flavor.id === shown.id) return
    const el = ref.current
    if (!el || reduced()) {
      setShown(flavor)
      return
    }
    const tween = gsap.to(el, {
      opacity: 0,
      y: -10,
      duration: 0.3,
      ease: 'power2.in',
      onComplete: () => setShown(flavor),
    })
    return () => {
      tween.kill()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flavor])

  // hidden until `play`, then fades up (first reveal after the can lands; later after each swap)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reduced()) return
    if (!play) {
      gsap.set(el, { opacity: 0, y: 12 })
      return
    }
    const first = !played.current
    played.current = true
    const tween = gsap.fromTo(
      el,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out', delay: first ? 1.8 : 0.45 },
    )
    return () => {
      tween.kill()
    }
  }, [shown, play])

  return (
    <div ref={ref} className="flavor-label">
      <div className="flavor-label__name">{shown.name}</div>
      <div className="flavor-label__tag">{shown.tagline}</div>
    </div>
  )
}
