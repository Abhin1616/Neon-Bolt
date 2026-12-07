import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Navigation } from './Navigation'
import { NeonBoltCan } from './NeonBoltCan'
import { FlavorWord } from './FlavorWord'
import { FlavorLabel } from './FlavorLabel'
import { Ingredients } from './Ingredients'
import { Lineup } from './Lineup'
import { Intro, introSeen, prefersReducedMotion } from './Intro'
import { ScrollCue } from './ScrollCue'
import { FLAVORS, MOTION } from './flavors'
import { createMotion } from './motion'
import './Hero.css'

gsap.registerPlugin(ScrollTrigger)

const COLOR_KEYS = ['bg', 'glow', 'accent', 'word', 'panel'] as const
const CSS_VAR = { bg: '--hero-bg', glow: '--glow', accent: '--accent', word: '--word', panel: '--panel' } as const

const pad = (n: number) => String(n).padStart(2, '0')
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

// This component is the whole page: the intro, the hero, the Ingredients section, the Flavors shelf
// and the one full-screen canvas that holds the cans. (It keeps the name Hero so App.tsx doesn't change.)
//
// Scrolling in the hero is stepped: while the page is at the top, one scroll gesture (wheel, swipe or
// arrow key) moves exactly one flavor and further input is ignored until the change has finished.
// A gesture past the last flavor glides down to Ingredients; from there scrolling is normal again,
// and arriving back at the top locks the page into stepped mode again.
export function Hero() {
  const [motion] = useState(() => ({ current: createMotion() }))

  const [ready, setReady] = useState(false) // scene rendered its first frames and all wrappers are uploaded
  const [quick] = useState(introSeen) // seen this session: short cover while loading
  const [revealed, setRevealed] = useState(prefersReducedMotion) // the cover starts fading: can rises now
  const [introDone, setIntroDone] = useState(prefersReducedMotion) // reduced motion: no intro at all
  const play = revealed // word, can and label all start together

  const [active, setActive] = useState(0) // which flavor the hero / main can is showing
  const [selected, setSelected] = useState(0) // the flavor picked on the shelf (page colours follow it). Same as active until you pick another
  const [dir, setDir] = useState(1) // 1 = next, -1 = previous

  const shown = useRef(0)
  const busy = useRef(false)
  const canStep = useRef(false)
  const lockedRef = useRef(false)
  const prevSelected = useRef(0)
  const colorTween = useRef<gsap.core.Tween | null>(null)

  const onReady = useCallback(() => setReady(true), [])
  const onReveal = useCallback(() => setRevealed(true), [])
  const onIntroDone = useCallback(() => setIntroDone(true), [])

  // scroll can change flavors only after the first reveal has played out
  useEffect(() => {
    if (!play) return
    const call = gsap.delayedCall(MOTION.settle, () => {
      canStep.current = true
    })
    return () => {
      call.kill()
    }
  }, [play])

  // the intro lifts its own scroll lock when it ends; put the hero's lock back
  useEffect(() => {
    if (introDone && lockedRef.current) document.documentElement.style.overflow = 'hidden'
  }, [introDone])

  // safety net: never leave the user on the intro forever
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 8000)
    return () => window.clearTimeout(id)
  }, [])

  // first flavor's colours. They live on the page root so every section can use them.
  useLayoutEffect(() => {
    const root = document.documentElement
    COLOR_KEYS.forEach((k) => root.style.setProperty(CSS_VAR[k], FLAVORS[0][k]))
  }, [])

  // colours glide to the selected flavor
  const colorsMounted = useRef(false)
  useEffect(() => {
    if (!colorsMounted.current) {
      colorsMounted.current = true
      return
    }
    const root = document.documentElement
    const from = FLAVORS[prevSelected.current]
    const to = FLAVORS[selected]
    prevSelected.current = selected
    const interps = COLOR_KEYS.map((k) => gsap.utils.interpolate(from[k], to[k]))
    const proxy = { t: 0 }
    colorTween.current?.kill()
    colorTween.current = gsap.to(proxy, {
      t: 1,
      duration: 0.9,
      ease: 'power2.inOut',
      onUpdate: () => COLOR_KEYS.forEach((k, i) => root.style.setProperty(CSS_VAR[k], interps[i](proxy.t))),
    })
  }, [selected])

  // Smooth scrolling, stepped scrolling in the hero, and the triggers that move the can into Ingredients
  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)

    const root = document.documentElement
    const lenis = new Lenis({
      smoothWheel: true,
      syncTouch: true,
      duration: 1.2,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    })

    let locked = false // true = the page is held at the top and scroll input steps through flavors
    const setLocked = (v: boolean) => {
      locked = v
      lockedRef.current = v
    }
    const lock = () => {
      if (locked) return
      setLocked(true)
      lenis.scrollTo(0, { immediate: true, force: true })
      lenis.stop()
      root.style.overflow = 'hidden'
      root.classList.remove('nav-hidden')
      setSelected(shown.current) // back in the hero the page colours match the hero flavor again
    }
    const unlock = () => {
      if (!locked) return
      setLocked(false)
      root.style.overflow = ''
      lenis.start()
    }

    // glide down to a section (used after the last flavor and by the nav links)
    const leaveHero = (to: number | HTMLElement, duration = 1.6) => {
      if (busy.current) return
      busy.current = true
      unlock()
      lenis.scrollTo(to, {
        duration,
        easing: easeInOutCubic,
        lock: true,
        onComplete: () => {
          busy.current = false
        },
      })
    }

    // one step: next / previous flavor, or leave the hero after the last one
    const stepDir = (d: 1 | -1) => {
      if (!locked || busy.current || !canStep.current) return
      const to = shown.current + d
      if (to < 0) return
      if (to >= FLAVORS.length) {
        const ing = document.getElementById('ingredients')
        if (ing) leaveHero(ing)
        return
      }
      busy.current = true
      shown.current = to
      setDir(d)
      setActive(to)
      setSelected(to)
      gsap.delayedCall(MOTION.total, () => {
        busy.current = false
      })
    }

    // wheel: the first event after a short pause starts a step. The rest of the same
    // flick (trackpad inertia, fast mouse wheel) is swallowed, so one gesture is one step.
    let lastWheel = 0
    const onWheel = (e: WheelEvent) => {
      if (!locked) return
      e.preventDefault()
      const now = performance.now()
      const fresh = now - lastWheel > 150
      lastWheel = now
      if (!fresh || Math.abs(e.deltaY) < 4) return
      stepDir(e.deltaY > 0 ? 1 : -1)
    }

    // touch: a swipe of 40px or more is one step
    let touchY = 0
    let touchDone = false
    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches[0].clientY
      touchDone = false
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!locked) return
      e.preventDefault()
      const dy = touchY - e.touches[0].clientY
      if (!touchDone && Math.abs(dy) > 40) {
        touchDone = true
        stepDir(dy > 0 ? 1 : -1)
      }
    }

    const onKey = (e: KeyboardEvent) => {
      if (!locked) return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault()
        stepDir(1)
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault()
        stepDir(-1)
      }
    }

    // where a nav link should scroll to. "Flavors" goes to the end of the shelf, where the cans are in place.
    const sectionTarget = (id: string): number | HTMLElement | null => {
      if (id === 'flavors') {
        const st = ScrollTrigger.getById('lineup')
        return st ? st.end : document.getElementById('flavors')
      }
      return document.getElementById(id)
    }

    // nav links glide instead of jumping, so the can's moves always play
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a[href^="#"]') as HTMLAnchorElement | null
      if (!a) return
      e.preventDefault()
      const id = a.getAttribute('href')!.slice(1)
      if (id !== 'ingredients' && id !== 'flavors') return
      const to = sectionTarget(id)
      if (to == null) return
      const duration = id === 'flavors' ? 2.4 : 1.6
      if (locked) leaveHero(to, duration)
      else lenis.scrollTo(to, { duration, easing: easeInOutCubic })
    }

    lenis.on('scroll', (l: Lenis) => {
      ScrollTrigger.update()
      motion.current.v = l.velocity
      const y = l.scroll
      if (!locked && y < 1 && !busy.current) lock() // arrived back at the top
      // the nav slides away while scrolling down and comes back on any scroll up
      if (y > 120 && l.direction === 1) root.classList.add('nav-hidden')
      else if (l.direction === -1 || y <= 120) root.classList.remove('nav-hidden')
    })
    const tick = (time: number) => lenis.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick)

    lock()

    // as Ingredients slides up from the bottom, the can moves from the hero pose to its Ingredients pose
    const triggers: ScrollTrigger[] = []
    const ing = document.getElementById('ingredients')
    if (ing) {
      triggers.push(
        ScrollTrigger.create({
          trigger: ing,
          start: 'top bottom',
          end: 'top 15%',
          onUpdate: (self) => {
            motion.current.e = self.progress
            root.style.setProperty('--ing-e', String(self.progress)) // fades in the light behind the can
          },
          onLeave: () => {
            motion.current.e = 1
            root.style.setProperty('--ing-e', '1')
          },
          onLeaveBack: () => {
            motion.current.e = 0
            root.style.setProperty('--ing-e', '0')
          },
        }),
      )
      // once the dark panel is under the nav, the nav gets a solid bar
      triggers.push(
        ScrollTrigger.create({
          trigger: ing,
          start: 'top 80px',
          onEnter: () => root.classList.add('on-block'),
          onLeaveBack: () => root.classList.remove('on-block'),
        }),
      )
    }

    // the pinned sections add scroll length, so measure again once fonts and layout have settled
    document.fonts?.ready.then(() => ScrollTrigger.refresh())

    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick)
      triggers.forEach((t) => t.kill())
      root.classList.remove('on-block', 'nav-hidden')
      root.style.overflow = ''
      gsap.ticker.remove(tick)
      lenis.destroy()
    }
  }, [motion])

  const flavor = FLAVORS[active]

  return (
    <>
      {!introDone && <Intro ready={ready} onReveal={onReveal} onDone={onIntroDone} quick={quick} />}

      <section className="hero" id="hero" data-flavor={flavor.id}>
        <Navigation />

        <div className="hero-layers">
          <FlavorWord word={flavor.name} dir={dir} play={play} />
          <div className="hero-floor" />
          <FlavorLabel flavor={flavor} play={play} />
          <div className="hero-vignette" />
        </div>

        <ScrollCue flavorIndex={`${pad(active + 1)} / ${pad(FLAVORS.length)}`} />
      </section>

      <Ingredients motion={motion} />
      <Lineup motion={motion} selected={selected} onSelect={setSelected} />

      <div className="ing-glow" />
      <NeonBoltCan flavor={flavor.id} dir={dir} play={play} motion={motion} onReady={onReady} />
      <div className="page-grain" />
    </>
  )
}