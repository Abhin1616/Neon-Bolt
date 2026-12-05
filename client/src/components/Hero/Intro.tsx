import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'

// false: the full intro plays on every load.
// true: it plays once per browser tab, after that a short steady cover shows while the scene loads.
const ONCE_PER_SESSION = false
const INTRO_KEY = 'nb-intro-seen'

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function introSeen() {
  if (!ONCE_PER_SESSION) return false
  try {
    return sessionStorage.getItem(INTRO_KEY) === '1'
  } catch {
    return false
  }
}

// Black screen, white wordmark. NEONBOLT flickers on like a neon sign, ENERGY fades in, it holds
// while the scene finishes loading behind it, then the cover fades out while the can is already
// rising from the bottom (onReveal starts the can, onDone removes the cover).
export function Intro({
  ready,
  onReveal,
  onDone,
  quick = false,
}: {
  ready: boolean
  onReveal: () => void
  onDone: () => void
  quick?: boolean // seen this session: no flicker, just cover the load
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const brandRef = useRef<HTMLDivElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  const [flickerDone, setFlickerDone] = useState(false)
  const exited = useRef(false)

  // no scrolling while the intro is up
  useEffect(() => {
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prev
    }
  }, [])

  // Escape skips
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      onReveal()
      onDone()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onReveal, onDone])

  // flicker on: off, on, off, on, steady
  useEffect(() => {
    if (ONCE_PER_SESSION) {
      try {
        sessionStorage.setItem(INTRO_KEY, '1')
      } catch {
        /* ignore */
      }
    }
    const brand = brandRef.current!
    const sub = subRef.current!
    if (quick) {
      gsap.set([brand, sub], { opacity: 1 })
      setFlickerDone(true)
      return
    }
    const tl = gsap.timeline({ onComplete: () => setFlickerDone(true) })
    tl.set(brand, { opacity: 0 }, 0)
      .set(brand, { opacity: 1 }, 0.45)
      .set(brand, { opacity: 0 }, 0.58)
      .set(brand, { opacity: 1 }, 0.78)
      .set(brand, { opacity: 0.15 }, 0.86)
      .set(brand, { opacity: 1 }, 1.05)
      .to(sub, { opacity: 1, duration: 0.6, ease: 'power2.out' }, 1.3)
      .to({}, { duration: 0.2 })
    return () => {
      tl.kill()
    }
  }, [quick])

  // slow glow pulse while we wait for the scene
  useEffect(() => {
    if (!flickerDone) return
    const tween = gsap.to(brandRef.current, {
      opacity: 0.86,
      duration: 0.9,
      yoyo: true,
      repeat: -1,
      ease: 'sine.inOut',
    })
    return () => {
      tween.kill()
    }
  }, [flickerDone])

  // exit once the flicker has played AND the scene is ready.
  // The can starts rising at t=0 and the wordmark fades as it appears.
  useEffect(() => {
    if (!flickerDone || !ready || exited.current) return
    exited.current = true
    gsap.killTweensOf(brandRef.current)
    const tl = gsap.timeline({ onComplete: onDone, delay: quick ? 0.3 : 0 })
    tl.call(onReveal, [], 0)
      .to(brandRef.current, { opacity: 0, duration: 0.5, ease: 'power2.in' }, 0.1)
      .to(subRef.current, { opacity: 0, duration: 0.4, ease: 'power2.in' }, 0.1)
      .to(rootRef.current, { opacity: 0, duration: 0.8, ease: 'power2.inOut' }, 0.2)
  }, [flickerDone, ready, onReveal, onDone, quick])

  const skip = () => {
    onReveal()
    onDone()
  }

  return (
    <div ref={rootRef} className="intro">
      <div ref={brandRef} className="intro__brand">
        NEONBOLT
      </div>
      <div ref={subRef} className="intro__sub">
        Energy
      </div>
      <button className="intro__skip" onClick={skip}>
        Skip
      </button>
    </div>
  )
}
