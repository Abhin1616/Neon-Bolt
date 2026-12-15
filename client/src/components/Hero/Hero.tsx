import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Navigation } from './Navigation'
import { NeonBoltCan } from './NeonBoltCan'
import { FlavorWord } from './FlavorWord'
import { FlavorLabel } from './FlavorLabel'
import { FlavorArrows } from './FlavorArrows'
import { Ingredients } from './Ingredients'
import { Lineup } from './Lineup'
import { Order } from './Order'
import { Footer } from './Footer'
import { Intro, introSeen, prefersReducedMotion } from './Intro'
import { clearResume, clearSkipIntro, readResume, readSkipIntro, saveFlavor } from './resume'
import { ScrollCue } from './ScrollCue'
import { FLAVORS, MOTION } from './flavors'
import { createMotion } from './motion'
import './Hero.css'

gsap.registerPlugin(ScrollTrigger)

const COLOR_KEYS = ['bg', 'glow', 'accent', 'word', 'panel'] as const
const CSS_VAR = { bg: '--hero-bg', glow: '--glow', accent: '--accent', word: '--word', panel: '--panel' } as const

const pad = (n: number) => String(n).padStart(2, '0')
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

// This component is the whole page: the intro, the hero, the Ingredients section, the Flavors cooler,
// the Order section and the one full-screen canvas that holds the cans and the 3D cooler. (It keeps the name Hero
// so App.tsx doesn't change.)
//
// There is one "active" flavor: the one the hero shows, the main can, and the page colours. Scrolling in the
// hero, the arrows, and picking a can in the cooler all change it, so whatever you pick is what you see when
// you scroll back up.
//
// Scrolling in the hero has two modes:
//  - Tour (the first visit): while the page is at the top, one scroll gesture (wheel, swipe or arrow key)
//    moves exactly one flavor, and a gesture past the last flavor glides down to Ingredients.
//  - Control (as soon as the visitor presses an arrow, uses the left/right keys or swipes sideways):
//    scrolling down leaves the hero straight away with the flavor they chose. Scrolling up still goes back.
// From Ingredients down, scrolling is normal. Arriving back at the top locks the page into the hero again
// and starts a new tour.
export function Hero() {
  const [motion] = useState(() => ({ current: createMotion() }))

  const [ready, setReady] = useState(false) // scene rendered its first frames and all wrappers are uploaded
  // Coming back from Stripe: no intro, straight back to the Order section (see resume.ts)
  const [resume] = useState(() => readResume(FLAVORS.length))
  const [skipIntro] = useState(readSkipIntro) // finished an order and chose "Shop again": start fresh, no intro
  const covered = !!resume || skipIntro // a plain cover hides the page while it loads (instead of the intro)
  const start = resume?.flavor ?? 0
  const [jumped, setJumped] = useState(!resume) // the page has been put back at the Order section
  const [coverGone, setCoverGone] = useState(!covered)
  const [quick] = useState(introSeen) // seen this session: short cover while loading
  const [revealed, setRevealed] = useState(() => prefersReducedMotion() || covered) // the cover starts fading: can rises now
  const [introDone, setIntroDone] = useState(() => prefersReducedMotion() || covered) // reduced motion: no intro at all
  const play = revealed // word, can and label all start together

  const [active, setActive] = useState(start) // the flavor of the hero, the main can and the page colours
  const [dir, setDir] = useState(1) // 1 = next, -1 = previous
  const [instant, setInstant] = useState(false) // the flavor was picked in the cooler: swap the can without the slide
  const [controlled, setControlled] = useState(!!resume) // the visitor has taken over flavor selection with the arrows

  const shown = useRef(start)
  const busy = useRef(false)
  const canStep = useRef(false)
  const lockedRef = useRef(false)
  const prevActive = useRef(start)
  const colorTween = useRef<gsap.core.Tween | null>(null)
  const switchRef = useRef<(d: 1 | -1) => void>(() => {})

  const onReady = useCallback(() => setReady(true), [])
  const onReveal = useCallback(() => setRevealed(true), [])
  const onIntroDone = useCallback(() => setIntroDone(true), [])
  const onSwitch = useCallback((d: 1 | -1) => switchRef.current(d), [])

  // A can was picked in the cooler: that flavor becomes the main can everywhere. The cans trade places
  // without any animation (they look the same), and the hero and Ingredients now show the picked flavor.
  const pickFlavor = useCallback((i: number) => {
    if (i === shown.current) return
    setInstant(true)
    setDir(i > shown.current ? 1 : -1)
    shown.current = i
    setActive(i)
    window.setTimeout(() => setInstant(false), 150)
  }, [])

  // A flavor was picked in the footer: remember it and apply it once the Lineup is on screen, so the page
  // colours (and the footer) don't switch while the visitor is still down in the footer.
  const pendingPick = useRef<{ i: number; t: number } | null>(null)
  const pickFromFooter = useCallback((i: number) => {
    pendingPick.current = { i, t: Date.now() }
  }, [])
  useEffect(() => {
    const el = document.getElementById('flavors')
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        const p = pendingPick.current
        if (!e.isIntersecting || !p) return
        pendingPick.current = null
        if (Date.now() - p.t < 8000) pickFlavor(p.i) // a stale pick (the visitor wandered off) is dropped
      },
      { rootMargin: '-20% 0px -20% 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [pickFlavor])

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
    COLOR_KEYS.forEach((k) => root.style.setProperty(CSS_VAR[k], FLAVORS[start][k]))
  }, [start])

  // remember the flavor, so coming back from Stripe restores it
  useEffect(() => {
    saveFlavor(active)
  }, [active])

  // the plain cover (shown only when coming back from Stripe) lifts once the page is in place and the scene is ready
  useEffect(() => {
    if (!covered) return
    clearResume()
    clearSkipIntro()
    const safety = window.setTimeout(() => setJumped(true), 10000)
    return () => window.clearTimeout(safety)
  }, [covered])
  useEffect(() => {
    if (!covered || !jumped || !ready) return
    const id = window.setTimeout(() => setCoverGone(true), 600)
    return () => window.clearTimeout(id)
  }, [covered, jumped, ready])

  // colours glide to the active flavor
  const colorsMounted = useRef(false)
  useEffect(() => {
    if (!colorsMounted.current) {
      colorsMounted.current = true
      return
    }
    const root = document.documentElement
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
      onUpdate: () => COLOR_KEYS.forEach((k, i) => root.style.setProperty(CSS_VAR[k], interps[i](proxy.t))),
    })
  }, [active])

  // Smooth scrolling, stepped scrolling in the hero, and the triggers that move the can into Ingredients
  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)

    const root = document.documentElement
    const lenis = new Lenis({
      smoothWheel: true,
      syncTouch: false, // phones scroll natively: emulated touch smoothing felt slow
      duration: 1.2,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    })

    let locked = false // true = the page is held at the top and scroll input drives the hero
    let tour = true // true = scrolling steps through the flavors. Becomes false once the visitor takes control
    const setLocked = (v: boolean) => {
      locked = v
      lockedRef.current = v
    }
    const lock = () => {
      if (locked) return
      setLocked(true)
      // Keep arrow control active after returning to the hero; the scroll tour only runs before the first arrow choice.
      lenis.scrollTo(0, { immediate: true, force: true })
      lenis.stop()
      root.style.overflow = 'hidden'
      root.classList.remove('nav-hidden')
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

    // Until the visitor chooses a flavor with an arrow (or a key), vertical scrolling tours the flavors, also when
    // they come back up to the hero later. After they choose, scrolling down just leaves the hero and scrolling up
    // cannot change the selected flavor.
    const stepDir = (d: 1 | -1) => {
      if (!locked || busy.current || !canStep.current) return
      if (!tour) {
        if (d === 1) {
          const ing = document.getElementById('ingredients')
          if (ing) leaveHero(ing)
        }
        return
      }
      const to = shown.current + d
      if (to < 0) return
      if (to >= FLAVORS.length) {
        const ing = document.getElementById('ingredients')
        if (ing) leaveHero(ing)
        return
      }
      busy.current = true
      shown.current = to
      setInstant(false)
      setDir(d)
      setActive(to)
      gsap.delayedCall(MOTION.total, () => {
        busy.current = false
      })
    }

    // the arrows, the left/right keys and a sideways swipe: go to the next / previous flavor (wraps around)
    // and end the tour, because the visitor is choosing now
    const switchFlavor = (d: 1 | -1) => {
      if (!locked || busy.current || !canStep.current) return
      tour = false
      setControlled(true)
      const to = (shown.current + d + FLAVORS.length) % FLAVORS.length
      busy.current = true
      shown.current = to
      setInstant(false)
      setDir(d)
      setActive(to)
      gsap.delayedCall(MOTION.total, () => {
        busy.current = false
      })
    }
    switchRef.current = switchFlavor

    // wheel: one gesture is one step, whatever the device. A mouse wheel sends big, separate notches. A touchpad
    // sends a stream of small movements, then a long tail of tiny ones (1-2px) after the fingers lift, which on some
    // laptops never fully stops until the cursor moves. So:
    //  - tiny movements are ignored completely (they are the tail, or noise);
    //  - the rest is added up with a fast fade-out, and a step happens when the total is big enough;
    //  - after a step, the next one waits until the movement has died down, or until a clearly new push arrives
    //    (a mouse notch, a hard flick, or the other direction). Nothing can stay locked out for good.
    const WHEEL_STEP = 28 // total movement (px) that counts as a step
    const WHEEL_QUIET = 8 // the total must fall below this before the next gentle step can start
    const WHEEL_PUSH = 40 // one single movement this big is always a new, deliberate push
    let wheelSum = 0
    let wheelLast = 0
    let wheelArmed = true
    const dbg = location.search.includes('wheeldebug') ? document.body.appendChild(document.createElement('pre')) : null
    if (dbg) Object.assign(dbg.style, { position: 'fixed', left: '8px', bottom: '8px', zIndex: '99999', margin: '0', padding: '6px 8px', font: '12px monospace', color: '#0f0', background: 'rgba(0,0,0,.8)', pointerEvents: 'none' })
    const onWheel = (e: WheelEvent) => {
      // some browsers (Firefox) report wheel notches in lines or pages, not pixels
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1)
      if (locked) e.preventDefault()
      if (Math.abs(dy) < 3) return
      const now = performance.now()
      const dt = now - wheelLast
      wheelLast = now
      wheelSum = dt > 300 ? 0 : wheelSum * Math.exp(-dt / 140)
      if (wheelSum * dy < 0 || Math.abs(dy) >= WHEEL_PUSH) {
        // the other direction, or a hard push: a new gesture
        wheelSum = 0
        wheelArmed = true
      }
      if (!wheelArmed && Math.abs(wheelSum) < WHEEL_QUIET) wheelArmed = true
      wheelSum += dy
      let result = ''
      if (locked) {
        if (busy.current) {
          wheelArmed = false // a step is playing: wait for the movement to die down first
          result = 'busy'
        } else if (!wheelArmed) result = 'waiting for quiet'
        else if (Math.abs(wheelSum) < WHEEL_STEP) result = 'adding up'
        else {
          const d = wheelSum > 0 ? 1 : -1
          wheelArmed = false
          wheelSum = 0
          result = d > 0 ? 'STEP down' : 'STEP up'
          stepDir(d)
        }
      } else {
        // scrolling the page: when the hero locks again on arrival, the leftover movement must die down first
        wheelArmed = false
        result = 'not locked'
      }
      if (dbg) dbg.textContent = `dy ${dy.toFixed(1)}  total ${wheelSum.toFixed(0)}\narmed ${wheelArmed}  busy ${busy.current}\nlocked ${locked}  tour ${tour}\n${result}`
    }

    // touch: a swipe of 40px or more is one step. Up/down steps or leaves, left/right switches flavor.
    let touchX = 0
    let touchY = 0
    let touchDone = false
    const onTouchStart = (e: TouchEvent) => {
      touchX = e.touches[0].clientX
      touchY = e.touches[0].clientY
      touchDone = false
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!locked) return
      e.preventDefault()
      const dx = touchX - e.touches[0].clientX
      const dy = touchY - e.touches[0].clientY
      if (touchDone || Math.max(Math.abs(dx), Math.abs(dy)) < 40) return
      touchDone = true
      if (Math.abs(dx) > Math.abs(dy)) switchFlavor(dx > 0 ? 1 : -1)
      else stepDir(dy > 0 ? 1 : -1)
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
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        switchFlavor(1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        switchFlavor(-1)
      }
    }

    // where a nav link should scroll to. "Flavors" goes to the end of the cooler section, where the cans are in place.
    const sectionTarget = (id: string): number | HTMLElement | null => {
      if (id === 'flavors') {
        const st = ScrollTrigger.getById('lineup')
        return st ? st.end : document.getElementById('flavors')
      }
      return document.getElementById(id)
    }

    // Walking down to a section in jumps, one section at a time, so every trigger on the way fires exactly as if the
    // visitor had scrolled there (the can ends up where it belongs). Used behind a cover: after Back from Stripe and
    // for the Order link, where a long glide would play every section's animation at once.
    let cancelled = false
    const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))
    const jump = async (y: number) => {
      lenis.scrollTo(y, { immediate: true, force: true })
      ScrollTrigger.update()
      await frame()
      await frame()
    }
    const absTop = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY
    const walkToOrder = async (endTour: boolean) => {
      if (endTour) tour = false // coming back from Stripe the flavor was chosen, so it stays
      busy.current = true // keeps the 'arrived back at the top, lock the hero' rule from firing during the jumps
      unlock()
      for (const id of ['ingredients', 'flavors', 'order']) {
        const el = document.getElementById(id)
        if (!el || cancelled) continue
        const st = id === 'flavors' ? ScrollTrigger.getById('lineup') : undefined
        await jump(st ? st.end : absTop(el))
      }
      busy.current = false
      if (locked) unlock()
      root.classList.remove('nav-hidden')
    }

    // the Order link: fade to dark, jump, fade back in (instead of gliding through every section)
    let veil: HTMLDivElement | null = null
    const fadeToOrder = async () => {
      if (veil || busy.current) return
      const v = document.createElement('div')
      veil = v
      Object.assign(v.style, { position: 'fixed', inset: '0', background: '#0a0b0d', opacity: '0', zIndex: '9998' })
      document.body.appendChild(v)
      await gsap.to(v, { opacity: 1, duration: 0.3, ease: 'power2.out' })
      if (!cancelled) await walkToOrder(false)
      await gsap.to(v, { opacity: 0, duration: 0.55, ease: 'power2.inOut' })
      v.remove()
      veil = null
    }

    // nav links glide instead of jumping, so the can's moves always play
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a[href^="#"]') as HTMLAnchorElement | null
      if (!a) return
      e.preventDefault()
      const id = a.getAttribute('href')!.slice(1)
      if (id !== 'ingredients' && id !== 'flavors' && id !== 'order') return
      const to = sectionTarget(id)
      if (to == null) return
      // already near the order section: a short glide is fine
      if (id === 'order' && Math.abs(window.scrollY - absTop(document.getElementById('order') ?? document.body)) > window.innerHeight * 1.5) {
        void fadeToOrder()
        return
      }
      const duration = id === 'order' ? 1.4 : id === 'flavors' ? 2.4 : 1.6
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

    // Back from Stripe: walk down to the Order section in jumps (hidden behind the cover) so every trigger on
    // the way fires exactly as if the visitor had scrolled there. No tour, no hero lock.
    if (resume) {
      void (async () => {
        await (document.fonts?.ready ?? Promise.resolve())
        ScrollTrigger.refresh()
        await frame()
        if (cancelled) return
        await walkToOrder(true)
        setJumped(true)
      })()
    }

    return () => {
      cancelled = true
      veil?.remove()
      switchRef.current = () => {}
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
  }, [motion, resume])

  const flavor = FLAVORS[active]

  return (
    <>
      {!coverGone && <div className="resume-cover" data-hide={jumped && ready} />}
      {!introDone && <Intro ready={ready} onReveal={onReveal} onDone={onIntroDone} quick={quick} />}

      <section className="hero" id="hero" data-flavor={flavor.id}>
        <Navigation />

        <div className="hero-layers">
          <FlavorWord word={flavor.name} dir={dir} play={play} />
          <div className="hero-floor" />
          <FlavorLabel flavor={flavor} play={play} />
          <div className="hero-vignette" />
        </div>

        <FlavorArrows onSwitch={onSwitch} />
        <ScrollCue flavorIndex={`${pad(active + 1)} / ${pad(FLAVORS.length)}`} showScroll={!controlled} />
      </section>

      <Ingredients motion={motion} />
      <Lineup motion={motion} selected={active} onSelect={pickFlavor} />
      <Order />
      <Footer flavor={flavor.id} onSelect={pickFromFooter} />

      <div className="ing-glow" />
      <NeonBoltCan flavor={flavor.id} dir={dir} play={play} instant={instant} motion={motion} onReady={onReady} />
      <div className="page-grain" />
    </>
  )
}