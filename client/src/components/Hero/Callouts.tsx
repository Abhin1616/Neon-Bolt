import { useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'

type Callout = { value: string; label: string; side: 'left' | 'right'; top: string }

// Sugar / calories / fl oz match the can label. Caffeine is a made-up number.
const CALLOUTS: Callout[] = [
  { value: '0g', label: 'Sugar', side: 'left', top: '34%' },
  { value: '10', label: 'Calories', side: 'left', top: '62%' },
  { value: '160mg', label: 'Caffeine', side: 'right', top: '42%' },
  { value: '16', label: 'Fl oz', side: 'right', top: '68%' },
]

export function Callouts() {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // starts after the can has landed
    const ctx = gsap.context(() => {
      gsap.from('.callout__line', { scaleX: 0, duration: 0.8, ease: 'power3.out', stagger: 0.12, delay: 1.5 })
      gsap.from('.callout__text', { opacity: 0, y: 12, duration: 0.8, ease: 'power3.out', stagger: 0.12, delay: 1.6 })
    }, ref)
    return () => ctx.revert()
  }, [])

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