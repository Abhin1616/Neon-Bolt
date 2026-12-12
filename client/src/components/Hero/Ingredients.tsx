import { useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { BEATS } from './beats'
import type { Motion } from './motion'
import './ingredients.css'

gsap.registerPlugin(ScrollTrigger)

// How far you scroll, in screen heights, for each fact
const BEAT_SCROLL_DESKTOP = 0.8
const BEAT_SCROLL_PHONE = 0.5 // phones: shorter pinned stretch, the scroll felt long

const INGREDIENTS =
  'Carbonated water, citric acid, taurine, natural flavors, sodium citrate, caffeine, sucralose, ' +
  'potassium sorbate and sodium benzoate (preservatives), acesulfame potassium, niacinamide (vitamin B3), ' +
  'calcium D-pantothenate (vitamin B5), pyridoxine hydrochloride (vitamin B6), cyanocobalamin (vitamin B12).'

const WARNING =
  'High caffeine content. Not recommended for children, pregnant or nursing women, or people sensitive to ' +
  'caffeine. Do not drink more than one can per day. Do not mix with alcohol.'

const FACTS: [string, string, string][] = [
  ['Total fat', '0g', '0%'],
  ['Sodium', '200mg', '9%'],
  ['Total carbohydrate', '3g', '1%'],
  ['Total sugars', '0g', ''],
  ['Added sugars', '0g', '0%'],
  ['Protein', '0g', ''],
  ['Niacin', '20mg', '125%'],
  ['Vitamin B6', '2mg', '118%'],
  ['Vitamin B12', '6mcg', '250%'],
  ['Pantothenic acid', '10mg', '200%'],
]

const pad = (n: number) => String(n).padStart(2, '0')

// A dark panel that slides up over the hero. The can (a separate full-screen canvas) moves to the
// right while this scrolls, so the text stays on the left. The facts are pinned on screen one at a
// time, each with a huge outlined number behind the can. The full label sits behind a button.
export function Ingredients({ motion }: { motion: Motion }) {
  const ref = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const root = ref.current
    const stage = stageRef.current
    if (!root || !stage) return

    // reduced motion: no pinning, the facts are simply stacked
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.classList.add('ing--static')
      return
    }

    const beats = gsap.utils.toArray<HTMLElement>('.ing__beat', stage)
    const counter = stage.querySelector<HTMLElement>('.ing__count-n')
    const bar = stage.querySelector<HTMLElement>('.ing__bar-fill')
    const N = beats.length
    let lastIdx = 0

    const ctx = gsap.context(() => {
      gsap.set(beats, { opacity: 0, y: 60 })
      gsap.set(beats[0], { opacity: 1, y: 0 })

      // each fact fades up, holds, and slides away as the next one arrives (the last one stays)
      const tl = gsap.timeline()
      beats.forEach((b, i) => {
        if (i > 0) tl.to(b, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }, i - 0.05)
        if (i < N - 1) tl.to(b, { opacity: 0, y: -60, duration: 0.35, ease: 'power2.in' }, i + 0.65)
      })
      tl.to({}, { duration: 0 }, N) // makes the timeline exactly N long

      ScrollTrigger.create({
        trigger: stage,
        start: 'top top',
        end: () => `+=${Math.round(window.innerHeight * (window.matchMedia('(max-aspect-ratio: 1/1)').matches ? BEAT_SCROLL_PHONE : BEAT_SCROLL_DESKTOP) * N)}`,
        pin: true,
        scrub: true, // no extra smoothing: the page scroll is already smoothed, so the text and the can follow it exactly
        animation: tl,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          motion.current.beat = self.progress
          if (bar) bar.style.transform = `scaleX(${self.progress})`
          const idx = Math.min(N - 1, Math.floor(self.progress * N))
          if (idx !== lastIdx && counter) {
            lastIdx = idx
            counter.textContent = pad(idx + 1)
          }
        },
        onLeave: () => {
          motion.current.beat = 1
        },
        onLeaveBack: () => {
          motion.current.beat = 0
        },
      })
    }, root)

    // the page above adds length of its own, so measure again once everything is placed
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => {
      cancelAnimationFrame(id)
      ctx.revert()
    }
  }, [motion])

  const toggle = () => {
    setOpen((o) => !o)
    window.setTimeout(() => ScrollTrigger.refresh(), 650) // the page height changed
  }

  return (
    <section ref={ref} id="ingredients" className="ingredients">
      <div ref={stageRef} className="ing__stage">
        <span className="ing__eyebrow">What&apos;s in the can</span>

        {BEATS.map((b, i) => (
          <div key={b.label} className="ing__beat">
            <span className="ing__echo" aria-hidden="true">
              {pad(i + 1)}
            </span>
            <div className="ing__label">{b.label}</div>
            <div className="ing__big">{b.big}</div>
            <p className="ing__text">{b.text}</p>
          </div>
        ))}

        <div className="ing__count">
          <span className="ing__count-n">01</span> / {pad(BEATS.length)}
        </div>
        <div className="ing__bar">
          <div className="ing__bar-fill" />
        </div>
      </div>

      <div className="ing__end">
        <div className="ing__end-inner">
          <h2 className="ing__h2">Full label</h2>
          <p className="ing__lead">The complete ingredient list and nutrition facts.</p>
          <p className="ing__warn">{WARNING}</p>

          <button className="ing__toggle" aria-expanded={open} onClick={toggle}>
            {open ? 'Hide full label' : 'View full label'}
            <span className="ing__plus" aria-hidden="true" />
          </button>

          <div className="ing__factswrap" data-open={open} aria-hidden={!open}>
            <div className="ing__factsinner">
              <h3 className="ing__h3">Ingredients</h3>
              <p className="ing__list">{INGREDIENTS}</p>

              <h3 className="ing__h3">Nutrition facts</h3>
              <p className="ing__sub">1 serving per container · Serving size 1 can (16 fl oz / 473 mL)</p>
              <div className="ing__row ing__row--big">
                <span>Calories</span>
                <span>10</span>
              </div>
              <div className="ing__row ing__row--head">
                <span />
                <span>% Daily value*</span>
              </div>
              {FACTS.map(([name, amount, dv]) => (
                <div key={name} className="ing__row">
                  <span>
                    {name} <em>{amount}</em>
                  </span>
                  <span>{dv}</span>
                </div>
              ))}
              <p className="ing__foot">
                *The % Daily Value tells you how much a nutrient in a serving of food contributes to a daily diet.
                2,000 calories a day is used for general nutrition advice.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}