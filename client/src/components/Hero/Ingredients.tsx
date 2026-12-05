import { useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import './ingredients.css'

gsap.registerPlugin(ScrollTrigger)

// Numbers come from the wrapper artwork. Change them there first, then here.
const STATS = [
  { value: 0, unit: 'g', label: 'Sugar' },
  { value: 10, unit: '', label: 'Calories' },
  { value: 300, unit: 'mg', label: 'Caffeine' },
]

// The ingredients that matter, in plain language.
const INSIDE: [string, string][] = [
  ['Caffeine', '300mg per can, about three cups of coffee. It is what wakes you up.'],
  ['Taurine', 'An amino acid your body makes on its own and that is also found in meat and fish. Common in energy drinks.'],
  ['B vitamins', 'B3, B5, B6 and B12. They help your body get energy from food.'],
  ['Sucralose and acesulfame potassium', 'Zero-calorie sweeteners. They are why there is no sugar.'],
  ['Citric acid and sodium citrate', 'Citric acid gives the tart citrus bite. Sodium citrate keeps the acidity balanced.'],
  ['Potassium sorbate and sodium benzoate', 'Preservatives that keep it fresh on the shelf.'],
  ['Carbonated water and natural flavors', 'The fizz and the flavor.'],
]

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

// A pale section that slides up over the hero. The can (a separate full-screen canvas) moves to
// the empty right side while this scrolls; everything here sits on the left.
export function Ingredients() {
  const ref = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const ctx = gsap.context(() => {
      // everything fades up in sequence when the section comes into view
      gsap.from('.ing__reveal', {
        opacity: 0,
        y: 28,
        duration: 0.9,
        ease: 'power3.out',
        stagger: 0.08,
        scrollTrigger: { trigger: root, start: 'top 60%', once: true },
      })

      // the big numbers count up
      root.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
        const end = Number(el.dataset.count)
        if (!end) return
        const obj = { v: 0 }
        el.textContent = '0'
        gsap.to(obj, {
          v: end,
          duration: 1.6,
          ease: 'power2.out',
          snap: { v: 1 },
          onUpdate: () => {
            el.textContent = String(obj.v)
          },
          scrollTrigger: { trigger: root, start: 'top 60%', once: true },
        })
      })
    }, root)

    // the hero above is pinned and adds scroll length, so measure again once everything is placed
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => {
      cancelAnimationFrame(id)
      ctx.revert()
    }
  }, [])

  const toggle = () => {
    setOpen((o) => !o)
    window.setTimeout(() => ScrollTrigger.refresh(), 650) // the page height changed
  }

  return (
    <section ref={ref} id="ingredients" className="ingredients">
      <div className="ing__inner">
        <div className="ing__head ing__reveal">
          <span className="ing__eyebrow">Ingredients</span>
          <h2 className="ing__title">What&apos;s in the can</h2>
        </div>

        <div className="ing__stats">
          {STATS.map((s) => (
            <div key={s.label} className="ing__stat ing__reveal">
              <div className="ing__value">
                <span data-count={s.value}>{s.value}</span>
                <small>{s.unit}</small>
              </div>
              <div className="ing__label">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="ing__inside">
          <h3 className="ing__h3 ing__reveal">What&apos;s inside</h3>
          <ul className="ing__list">
            {INSIDE.map(([name, text]) => (
              <li key={name} className="ing__item ing__reveal">
                <strong>{name}</strong>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="ing__warn ing__reveal">{WARNING}</p>

        <div className="ing__reveal">
          <button className="ing__toggle" aria-expanded={open} onClick={toggle}>
            Full nutrition facts
            <span className="ing__plus" aria-hidden="true" />
          </button>
          <div className="ing__factswrap" data-open={open} aria-hidden={!open}>
            <div className="ing__factsinner">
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
