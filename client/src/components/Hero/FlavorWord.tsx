import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Giant word behind the can. Fits the width without stretching and stacks two-word names.
// When `word` changes the old letters slide up out of their masks, then the new ones slide in.
// dir = 1 (next) staggers left to right, dir = -1 (previous) right to left.
export function FlavorWord({ word, dir = 1, play = true }: { word: string; dir?: number; play?: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const hasPlayed = useRef(false)
  const [shown, setShown] = useState(word)
  const lines = [shown] // always one line: the can covers the middle, so the gap between two words sits behind it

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
  }, [shown, lines.length])

  // the word changed: slide the old letters out, then swap the text
  useEffect(() => {
    if (word === shown) return
    const text = textRef.current
    if (!text || reduced()) {
      setShown(word)
      return
    }
    const tween = gsap.to(text.querySelectorAll('.fw-glyph'), {
      yPercent: -115,
      duration: 0.45,
      ease: 'power3.in',
      stagger: { each: 0.035, from: dir > 0 ? 'start' : 'end' },
      onComplete: () => setShown(word),
    })
    return () => {
      tween.kill()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word])

  // letters hidden until `play`, then slide up from behind their masks (first reveal and every swap)
  useLayoutEffect(() => {
    const text = textRef.current
    if (!text || reduced()) return
    const ctx = gsap.context(() => {
      if (!play) {
        gsap.set('.fw-glyph', { yPercent: 115 })
        return
      }
      const first = !hasPlayed.current
      hasPlayed.current = true
      gsap.fromTo(
        '.fw-glyph',
        { yPercent: 115 },
        {
          yPercent: 0,
          duration: first ? 1.1 : 0.8,
          ease: 'power4.out',
          stagger: { each: first ? 0.05 : 0.04, from: first || dir > 0 ? 'start' : 'end' },
          delay: first ? 0.15 : 0,
        },
      )
    }, text)
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, play])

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
                <span className="fw-glyph">{ch === ' ' ? '\u00A0' : ch}</span>
              </span>
            ))}
          </span>
        ))}
      </span>
    </div>
  )
}