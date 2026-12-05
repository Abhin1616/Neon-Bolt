import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Navigation } from './Navigation'
import { NeonBoltCan } from './NeonBoltCan'
import { FlavorWord } from './FlavorWord'
import { FlavorLabel } from './FlavorLabel'
import { Intro, introSeen, prefersReducedMotion } from './Intro'
import { ScrollCue } from './ScrollCue'
import { FLAVORS, MOTION } from './flavors'
import './Hero.css'

gsap.registerPlugin(ScrollTrigger)

const COLOR_KEYS = ['bg', 'glow', 'accent', 'word'] as const
const CSS_VAR = { bg: '--hero-bg', glow: '--glow', accent: '--accent', word: '--word' } as const

// How far you scroll, in screen heights, to move from one flavor to the next
const SCROLL_PER_FLAVOR = 1

const pad = (n: number) => String(n).padStart(2, '0')

export function Hero() {
  const heroRef = useRef<HTMLElement>(null)

  const [ready, setReady] = useState(false) // scene rendered its first frames and all wrappers are uploaded
  const [quick] = useState(introSeen) // seen this session: short cover while loading
  const [revealed, setRevealed] = useState(prefersReducedMotion) // the cover starts fading: can rises now
  const [introDone, setIntroDone] = useState(prefersReducedMotion) // reduced motion: no intro at all
  const play = revealed // word, can, callouts and label all start together

  const [active, setActive] = useState(0) // which flavor the visuals are showing / moving to
  const [dir, setDir] = useState(1) // 1 = next, -1 = previous

  const shown = useRef(0)
  const target = useRef(0) // which flavor the scroll position asks for
  const busy = useRef(false)
  const canChange = useRef(false)
  const prevActive = useRef(0)
  const colorTween = useRef<gsap.core.Tween | null>(null)

  const onReady = useCallback(() => setReady(true), [])
  const onReveal = useCallback(() => setRevealed(true), [])
  const onIntroDone = useCallback(() => setIntroDone(true), [])

  // Move one flavor at a time toward whatever the scroll position asks for.
  // A change always plays in full, even if you stop scrolling halfway.
  const step = useCallback(() => {
    if (busy.current || !canChange.current) return
    const from = shown.current
    const to = target.current
    if (from === to) return
    const d = to > from ? 1 : -1
    busy.current = true
    shown.current = from + d
    setDir(d)
    setActive(from + d)
    gsap.delayedCall(MOTION.total, () => {
      busy.current = false
      step()
    })
  }, [])

  // scroll can change flavors only after the first reveal has played out
  useEffect(() => {
    if (!play) return
    const call = gsap.delayedCall(MOTION.settle, () => {
      canChange.current = true
      step()
    })
    return () => {
      call.kill()
    }
  }, [play, step])

  // safety net: never leave the user on the intro forever
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 8000)
    return () => window.clearTimeout(id)
  }, [])

  // first flavor's colours
  useLayoutEffect(() => {
    const el = heroRef.current
    if (!el) return
    COLOR_KEYS.forEach((k) => el.style.setProperty(CSS_VAR[k], FLAVORS[0][k]))
  }, [])

  // colours glide to the new flavor
  const colorsMounted = useRef(false)
  useEffect(() => {
    if (!colorsMounted.current) {
      colorsMounted.current = true
      return
    }
    const el = heroRef.current
    if (!el) return
    const from = FLAVORS[prevActive.current]
    const to = FLAVORS[active]
    prevActive.current = active
    const interps = COLOR_KEYS.map((k) => gsap.utils.interpolate(from[k], to[k]))
    const proxy = { t: 0 }
    colorTween.current?.kill()
    colorTween.current = gsap.to(proxy, {
      t: 1,
      duration: 0.9,
      ease: 'power2.inOut',
      onUpdate: () => COLOR_KEYS.forEach((k, i) => el.style.setProperty(CSS_VAR[k], interps[i](proxy.t))),
    })
  }, [active])

  // Smooth scrolling + a pinned hero. Scrolling through the pin moves between flavors.
  useEffect(() => {
    const lenis = new Lenis({
      smoothWheel: true,
      syncTouch: true,
      duration: 1.2,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    })

    // Lenis scrolls the window, so no scrollerProxy is needed
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (time: number) => lenis.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    const el = heroRef.current
    const st =
      el && FLAVORS.length > 1
        ? ScrollTrigger.create({
            trigger: el,
            start: 'top top',
            end: () => `+=${(FLAVORS.length - 1) * window.innerHeight * SCROLL_PER_FLAVOR}`,
            pin: true,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              target.current = Math.round(self.progress * (FLAVORS.length - 1))
              step()
            },
          })
        : null

    return () => {
      st?.kill()
      gsap.ticker.remove(tick)
      lenis.destroy()
    }
  }, [step])

  const flavor = FLAVORS[active]

  return (
    <section ref={heroRef} className="hero" id="hero" data-flavor={flavor.id}>
      {!introDone && <Intro ready={ready} onReveal={onReveal} onDone={onIntroDone} quick={quick} />}

      <Navigation />

      <div className="hero-layers">
        <FlavorWord word={flavor.name} dir={dir} play={play} />
        <div className="hero-floor" />
        <NeonBoltCan flavor={flavor.id} dir={dir} play={play} onReady={onReady} />
        <FlavorLabel flavor={flavor} play={play} />
        <div className="hero-vignette" />
        <div className="hero-grain" />
      </div>

      <ScrollCue flavorIndex={`${pad(active + 1)} / ${pad(FLAVORS.length)}`} />
    </section>
  )
}