import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { FLAVORS } from './flavors'
import './order.css'

gsap.registerPlugin(ScrollTrigger)

// ---- tune these ------------------------------------------------------------
// Prices are in cents, so the numbers carry straight into the database later.
const UNIT = 299 // price of one can
const BULK = 249 // price of one can once the order has BULK_AT cans or more
const BULK_AT = 12
const SHIPPING = 499 // under BULK_AT cans. From BULK_AT cans up, shipping is free
const MAX_PER_FLAVOR = 99
const HOLD_DELAY = 420 // ms you hold + or - before it starts repeating
const HOLD_EVERY = 75 // ms between repeats while holding
const REVEAL_STAGGER = 0.1 // seconds between one row appearing and the next
// ----------------------------------------------------------------------------

// Where the can pictures are looked for, in this order (public/cans/classic.png, then public/wrappers/can-classic.png).
// If neither exists the row shows the front of the wrapper art in a can shape instead.
const canSources = (id: string) => [`/cans/${id}.png`, `/wrappers/can-${id}.png`]

const fmt = (cents: number) => `$${(cents / 100).toFixed(2)}`
const unitPrice = (n: number) => (n >= BULK_AT ? BULK : UNIT)
const shippingFor = (n: number) => (n === 0 || n >= BULK_AT ? 0 : SHIPPING)
const totalFor = (n: number) => n * unitPrice(n) + shippingFor(n)
const nice = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
const canWord = (n: number) => (n === 1 ? 'can' : 'cans')

// the line under the table that tells you what the next few cans do to the price
function nudge(n: number): string {
  if (n === 0) return 'Add a flavor to get started.'
  if (n >= BULK_AT) return `Bulk price applied: ${fmt(BULK)} per can, and shipping is free.`
  const more = BULK_AT - n
  const now = totalFor(n)
  const at = totalFor(BULK_AT)
  // from 9 cans up, 12 cans actually cost less than where you are now
  if (now > at) return `Add ${more} more ${canWord(more)} and the total drops by ${fmt(now - at)}.`
  return `Add ${more} more ${canWord(more)} for ${fmt(BULK)} per can and free shipping.`
}

// A price that counts up or down to its new value instead of jumping
function Money({ cents, className }: { cents: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(cents)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || shown.current === cents) {
      shown.current = cents
      el.textContent = fmt(cents)
      return
    }
    const proxy = { v: shown.current }
    const tw = gsap.to(proxy, {
      v: cents,
      duration: 0.45,
      ease: 'power2.out',
      onUpdate: () => {
        shown.current = proxy.v
        el.textContent = fmt(Math.round(proxy.v))
      },
      onComplete: () => {
        shown.current = cents
        el.textContent = fmt(cents)
      },
    })
    return () => {
      tw.kill()
    }
  }, [cents])
  return <span ref={ref} className={className} />
}

// The round + and - buttons. A press steps once; holding keeps stepping.
function Step({ kind, label, onStep }: { kind: 'plus' | 'minus'; label: string; onStep: () => void }) {
  const timers = useRef<{ t?: number; i?: number }>({})
  const stop = useCallback(() => {
    window.clearTimeout(timers.current.t)
    window.clearInterval(timers.current.i)
  }, [])
  useEffect(() => stop, [stop])
  return (
    <button
      type="button"
      className={`order__step order__step--${kind}`}
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        onStep()
        stop()
        window.addEventListener('pointerup', stop, { once: true })
        timers.current.t = window.setTimeout(() => {
          timers.current.i = window.setInterval(onStep, HOLD_EVERY)
        }, HOLD_DELAY)
      }}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // pointer presses already stepped on pointerdown; a click with no pointer is the keyboard
      onClick={(e) => {
        if (e.detail === 0) onStep()
      }}
    />
  )
}

// The can: a still picture, nothing to drag. It leans a little and straightens when you point at the row,
// and it hops whenever you add one.
function Thumb({ id, wrapper, n }: { id: string; wrapper: string; n: number }) {
  const [k, setK] = useState(0) // which of the possible picture files we are trying
  const srcs = canSources(id)
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(n)

  useLayoutEffect(() => {
    const el = ref.current
    const grew = n > prev.current
    prev.current = n
    if (!grew || !el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.animate([{ transform: 'translateY(-9px) scale(1.04)' }, { transform: 'none' }], {
      duration: 340,
      easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)',
    })
  }, [n])

  return (
    <span ref={ref} className="order__can" aria-hidden="true">
      {k >= srcs.length ? (
        <i className="order__label" style={{ backgroundImage: `url(${wrapper})` }} />
      ) : (
        <img src={srcs[k]} alt="" draggable={false} onError={() => setK((v) => v + 1)} />
      )}
    </span>
  )
}

// The order section: a plain order table (can, name, price, quantity, total) and a summary under it. Any mix of
// flavors and any quantity works. "Place order" is a demo until the back end exists.
export function Order() {
  const rootRef = useRef<HTMLElement>(null)
  const [qty, setQty] = useState<number[]>(() => FLAVORS.map(() => 0))
  const [placed, setPlaced] = useState<string | null>(null) // the demo order number once "Place order" is pressed

  const change = (i: number, d: number) => {
    if (placed) return
    setQty((q) => {
      const next = Math.max(0, Math.min(MAX_PER_FLAVOR, q[i] + d))
      if (next === q[i]) return q
      const copy = [...q]
      copy[i] = next
      return copy
    })
  }
  const clear = () => {
    setPlaced(null)
    setQty(FLAVORS.map(() => 0))
  }
  const place = () => setPlaced('NB-' + Math.random().toString(36).slice(2, 8).toUpperCase())

  const cans = qty.reduce((a, b) => a + b, 0)
  const bulk = cans >= BULK_AT
  const unit = unitPrice(cans)
  const subtotal = cans * unit
  const shipping = shippingFor(cans)
  const total = subtotal + shipping

  // The heading rises in, then each row's line draws and its content rises in, one row after another
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const st = () => ({ trigger: root, start: 'top 62%', once: true })
    const ctx = gsap.context(() => {
      gsap.from(root.querySelectorAll('.order__head > *'), {
        y: 28,
        opacity: 0,
        duration: 0.9,
        ease: 'power3.out',
        stagger: 0.09,
        clearProps: 'transform,opacity',
        scrollTrigger: st(),
      })
      root.querySelectorAll<HTMLElement>('.order__row').forEach((row, i) => {
        const tl = gsap.timeline({ delay: 0.25 + i * REVEAL_STAGGER, scrollTrigger: st() })
        tl.from(
          row.querySelector('.order__rule'),
          { scaleX: 0, transformOrigin: 'left center', duration: 1, ease: 'power3.inOut', clearProps: 'transform' },
          0,
        ).from(
          row.querySelectorAll('.order__reveal'),
          { y: 36, opacity: 0, duration: 0.9, ease: 'power3.out', stagger: 0.06, clearProps: 'transform,opacity' },
          0.1,
        )
      })
      gsap.from(root.querySelectorAll('.order__thead, .order__aside, .order__summary'), {
        opacity: 0,
        y: 20,
        duration: 0.9,
        delay: 0.6,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: st(),
      })
    }, root)
    // the pinned sections above add scroll length, so measure again once everything is placed
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => {
      cancelAnimationFrame(id)
      ctx.revert()
    }
  }, [])

  return (
    <section ref={rootRef} id="order" className="order" data-placed={placed ? 'true' : 'false'}>
      <div className="order__head">
        <h2 className="order__title">Pick your cans</h2>
        <p className="order__terms">
          Any mix of flavors. {fmt(UNIT)} each, or {fmt(BULK)} each from {BULK_AT} cans. Shipping is free from {BULK_AT}{' '}
          cans, otherwise {fmt(SHIPPING)}.
        </p>
      </div>

      <div className="order__layout">
        <div className="order__list">
          <div className="order__thead" aria-hidden="true">
            <span>Flavor</span>
            <span>Quantity</span>
          </div>
          <ul className="order__rows">
            {FLAVORS.map((f, i) => {
              const n = qty[i]
              return (
                <li key={f.id} className="order__row" data-on={n > 0} style={{ '--c': f.accent } as CSSProperties}>
                  <span className="order__rule" />
                  <div className="order__product order__reveal">
                    <Thumb id={f.id} wrapper={f.wrapper} n={n} />
                    <div>
                      <h3 className="order__name">{f.name}</h3>
                      <p className="order__spec">16 fl oz · 0g sugar</p>
                      <p className="order__price">
                        {bulk && <s>{fmt(UNIT)}</s>}
                        <span>{fmt(unit)}</span><small>/ can</small>
                      </p>
                    </div>
                  </div>
                  <div className="order__qty order__reveal">
                    <Step kind="minus" label={'Remove one ' + nice(f.name)} onStep={() => change(i, -1)} />
                    <span key={n} className={'order__count' + (n > 0 ? ' is-on' : '')} aria-live="polite">{n}</span>
                    <Step kind="plus" label={'Add one ' + nice(f.name)} onStep={() => change(i, 1)} />
                  </div>
                </li>
              )
            })}
          </ul>
          {(cans > 0 || placed) && (
            <div className="order__aside">
              <button type="button" className="order__link" onClick={clear}>Clear order</button>
            </div>
          )}
        </div>
        <aside className="order__summary" aria-label="Order summary">
          <h3 className="order__summary-title">Your order</h3>
          <ul className="order__items">
            {FLAVORS.map((f, i) => qty[i] > 0 ? (
              <li key={f.id} style={{ '--c': f.accent } as CSSProperties}>
                <span><b>{qty[i]} ×</b> {f.name}</span>
                <Money cents={qty[i] * unit} />
              </li>
            ) : null)}
          </ul>
          <dl className="order__sum">
            <div><dt>Cans</dt><dd>{cans}</dd></div>
            <div><dt>Subtotal</dt><dd><Money cents={subtotal} /></dd></div>
            <div><dt>Shipping</dt><dd>{cans === 0 ? '—' : shipping === 0 ? 'Free' : fmt(shipping)}</dd></div>
          </dl>
          <div className="order__total"><span>Total</span><Money cents={total} className="order__amount" /></div>
          <p className="order__msg" aria-live="polite">
            {placed
              ? 'Demo order ' + placed + '. Neon Bolt is a fictional product made for a portfolio: nothing was charged and nothing will ship.'
              : nudge(cans)}
          </p>
          {placed ? (
            <button type="button" className="order__place" onClick={clear}>Start a new order</button>
          ) : (
            <button type="button" className="order__place" disabled={cans === 0} onClick={place}>Place order</button>
          )}
        </aside>
      </div>
    </section>
  )
}