import { useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'
import type { Flavor } from './NeonBoltCan'

export const FLAVOR_NAMES: Record<Flavor, string> = {
  classic: 'CLASSIC',
  'blue-razz': 'BLUE RAZZ',
  'fruit-punch': 'FRUIT PUNCH',
  grape: 'GRAPE',
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Giant word behind the can. Fits the width without stretching, stacks two-word names,
// reveals letter by letter once `play` is true, and drifts opposite to the cursor.
export function FlavorWord({ word, play = true }: { word: string; play?: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const lines = word.split(' ')

  // fit to width
  useLayoutEffect(() => {
    const box = boxRef.current
    const text = textRef.current
    if (!box || !text) return

    const fit = () => {
      text.style.fontSize = '100px'
      const w = text.getBoundingClientRect().width
      if (!w) return
      const byWidth = ((box.clientWidth * 0.92) / w) * 100
      const byHeight = (window.innerHeight * 0.6) / (lines.length * 0.85)
      text.style.fontSize = `${Math.min(byWidth, byHeight)}px`
    }

    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    document.fonts?.ready.then(fit) // re-fit once Anton has loaded
    return () => ro.disconnect()
  }, [word, lines.length])

  // letters hidden until `play`, then slide up from behind their masks
  useLayoutEffect(() => {
    const text = textRef.current
    if (!text || reduced()) return
    const ctx = gsap.context(() => {
      if (!play) {
        gsap.set('.fw-glyph', { yPercent: 115 })
        return
      }
      gsap.fromTo(
        '.fw-glyph',
        { yPercent: 115 },
        { yPercent: 0, duration: 1.1, ease: 'power4.out', stagger: 0.05, delay: 0.15 },
      )
    }, text)
    return () => ctx.revert()
  }, [word, play])

  // cursor parallax
  useLayoutEffect(() => {
    const text = textRef.current
    if (!text || reduced()) return
    const xTo = gsap.quickTo(text, 'x', { duration: 1.4, ease: 'power3.out' })
    const yTo = gsap.quickTo(text, 'y', { duration: 1.4, ease: 'power3.out' })
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1
      const ny = (e.clientY / window.innerHeight) * 2 - 1
      xTo(-nx * window.innerWidth * 0.012)
      yTo(-ny * window.innerHeight * 0.012)
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  return (
    <div ref={boxRef} className="flavor-word" aria-hidden="true">
      <span ref={textRef} className="flavor-word__text">
        {lines.map((line) => (
          <span key={line} className="fw-line">
            {[...line].map((ch, i) => (
              <span key={i} className="fw-char">
                <span className="fw-glyph">{ch}</span>
              </span>
            ))}
          </span>
        ))}
      </span>
    </div>
  )
}