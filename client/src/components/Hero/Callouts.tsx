import { useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'

type Callout = { value: string; label: string; side: 'left' | 'right'; top: string }

// All numbers match the can label (wrapper artwork). Change them there first, then here.
const CALLOUTS: Callout[] = [
  { value: '0g', label: 'Sugar', side: 'left', top: '34%' },
  { value: '10', label: 'Calories', side: 'left', top: '62%' },
  { value: '300mg', label: 'Caffeine', side: 'right', top: '42%' },
  { value: '16', label: 'Fl oz', side: 'right', top: '68%' },
]

// Hidden until `play`, then they draw in after the can has landed. When `trigger` changes
// (a flavor change) they fade out at once and draw in again after the new can has arrived.
export function Callouts({ trigger = 0, play = true }: { trigger?: number; play?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const played = useRef(false)

  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      if (!play) {
        gsap.set('.callout__line', { scaleX: 0 })
        gsap.set('.callout__text', { opacity: 0, y: 12 })
        return
      }
      const first = !played.current
      played.current = true
      const tl = gsap.timeline()
      if (!first) {
        tl.to('.callout__text', { opacity: 0, y: -8, duration: 0.3, ease: 'power2.in', stagger: 0.04 }, 0)
        tl.to('.callout__line', { scaleX: 0, duration: 0.3, ease: 'power2.in', stagger: 0.04 }, 0)
      }
      tl.fromTo(
        '.callout__line',
        { scaleX: 0 },
        { scaleX: 1, duration: 0.8, ease: 'power3.out', stagger: 0.12 },
        first ? 1.5 : 1.45,
      )
      tl.fromTo(
        '.callout__text',
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.12 },
        first ? 1.6 : 1.55,
      )
    }, ref)
    return () => ctx.revert()
  }, [play, trigger])

  return (
    <div ref={ref} className="callouts" aria-hidden="true">
      {CALLOUTS.map((c) => (
        <div key={c.label} className={`callout callout--${c.side}`} style={{ top: c.top }}>
          <div className="callout__text">
            <strong>{c.value}</strong>
            <span>{c.label}</span>
          </div>
          <div className="callout__line" />
        </div>
      ))}
    </div>
  )
}