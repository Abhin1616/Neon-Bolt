import { useEffect } from 'react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Navigation } from './Navigation'
import { NeonBoltCan, type Flavor } from './NeonBoltCan'
import { FlavorWord, FLAVOR_NAMES } from './FlavorWord'
import { Callouts } from './Callouts'
import { ScrollCue } from './ScrollCue'
import './Hero.css'

gsap.registerPlugin(ScrollTrigger)

export function Hero() {
  const flavor: Flavor = 'classic'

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
      <Navigation />

      <div className="hero-layers">
        <FlavorWord word={FLAVOR_NAMES[flavor]} />
        <div className="hero-floor" />
        <NeonBoltCan flavor={flavor} />
        <Callouts />
        <div className="hero-vignette" />
        <div className="hero-grain" />
      </div>

      <ScrollCue />
    </section>
  )
}