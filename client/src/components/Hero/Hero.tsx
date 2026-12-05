import { useCallback, useEffect, useState } from 'react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Navigation } from './Navigation'
import { NeonBoltCan, type Flavor } from './NeonBoltCan'
import { FlavorWord, FLAVOR_NAMES } from './FlavorWord'
import { Callouts } from './Callouts'
import { Intro, introSeen, prefersReducedMotion } from './Intro'
import { ScrollCue } from './ScrollCue'
import './Hero.css'

gsap.registerPlugin(ScrollTrigger)

export function Hero() {
  const flavor: Flavor = 'classic'

  const [ready, setReady] = useState(false) // can has rendered its first frames
  const [quick] = useState(introSeen) // seen this session: short cover while loading
  const [revealed, setRevealed] = useState(prefersReducedMotion) // the cover starts fading: can rises now
  const [introDone, setIntroDone] = useState(prefersReducedMotion) // reduced motion: no intro at all
  const play = revealed // word, can and callouts all start together

  const onReady = useCallback(() => setReady(true), [])
  const onReveal = useCallback(() => setRevealed(true), [])
  const onIntroDone = useCallback(() => setIntroDone(true), [])

  // safety net: never leave the user on the intro forever
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 8000)
    return () => window.clearTimeout(id)
  }, [])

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

    return () => {
      gsap.ticker.remove(tick)
      lenis.destroy()
    }
  }, [])

  return (
    <section className="hero" id="hero" data-flavor={flavor}>
      {!introDone && <Intro ready={ready} onReveal={onReveal} onDone={onIntroDone} quick={quick} />}

      <Navigation />

      <div className="hero-layers">
        <FlavorWord word={FLAVOR_NAMES[flavor]} play={play} />
        <div className="hero-floor" />
        <NeonBoltCan flavor={flavor} play={play} onReady={onReady} />
        <Callouts play={play} />
        <div className="hero-vignette" />
        <div className="hero-grain" />
      </div>

      <ScrollCue />
    </section>
  )
}
