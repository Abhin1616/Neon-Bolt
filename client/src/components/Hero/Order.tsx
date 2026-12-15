import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { FLAVORS } from './flavors'
import { api } from '../../api'
import { createPortal } from 'react-dom'
import { markLeavingForCheckout, readResume, takeLastOrderId } from './resume'
import './order.css'

gsap.registerPlugin(ScrollTrigger)

// ---- tune these ------------------------------------------------------------
// Display only. The server decides real prices and shipping; keep offer rules in sync with orders.ts.
const OFFER_AT = 4 // any mix of 4 cans qualifies
const OFFER_PRICE = 249 // $2.49 per can once the order has 4+ cans
const SHIPPING = 499 // cents, charged below the 4-can offer
const MAX_PER_FLAVOR = 4
const MAX_CANS_PER_ORDER = 16
const MAX_ORDERS = 5 // shown until the server answers; the server's number wins
const HOLD_DELAY = 420
const HOLD_EVERY = 75
const REVEAL_STAGGER = 0.1
// ----------------------------------------------------------------------------

const canSources = (id: string) => [`/cans/${id}.png`]

const fmt = (cents: number) => `$${(cents / 100).toFixed(2)}`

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

// Covers the whole page from the moment Checkout is pressed until Stripe takes over, so nothing else gets clicked.
// It is drawn on <body> (not inside the section) so page transforms can't misplace it.
function CheckoutWait() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // swallow scrolling so the page behind stays put (the smooth-scroll library listens on window)
    const stop = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    el.addEventListener('wheel', stop, { passive: false })
    el.addEventListener('touchmove', stop, { passive: false })
    return () => {
      el.removeEventListener('wheel', stop)
      el.removeEventListener('touchmove', stop)
    }
  }, [])
  return createPortal(
    <div ref={ref} className="order__wait" role="alertdialog" aria-live="assertive" aria-label="Taking you to payment">
      <div className="order__wait-box">
        <span className="order__wait-ring" aria-hidden="true" />
        <p className="order__wait-title">Taking you to secure payment</p>
        <p className="order__wait-sub">Please don't refresh, go back or close this tab.</p>
      </div>
    </div>,
    document.body,
  )
}

// The round + and - buttons.
function Step({ kind, label, onStep, disabled }: { kind: 'plus' | 'minus'; label: string; onStep: () => void; disabled?: boolean }) {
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
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0 || disabled) return
        onStep()
        stop()
        window.addEventListener('pointerup', stop, { once: true })
        timers.current.t = window.setTimeout(() => {
          timers.current.i = window.setInterval(onStep, HOLD_EVERY)
        }, HOLD_DELAY)
      }}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={(e) => {
        if (e.detail === 0) onStep()
      }}
    />
  )
}

function Thumb({ id, wrapper, n }: { id: string; wrapper: string; n: number }) {
  const [k, setK] = useState(0)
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

// Product info fetched from the backend
interface ProductInfo {
  id: string
  name: string
  price: number // in dollars
  stock: number
}

// The order section
export function Order() {
  const rootRef = useRef<HTMLElement>(null)
  const [products, setProducts] = useState<Map<string, ProductInfo>>(new Map())
  const [qty, setQty] = useState<number[]>(() => readResume(FLAVORS.length)?.cart ?? FLAVORS.map(() => 0))
  const [ordering, setOrdering] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null) // what became of the last checkout
  const [ordersUsed, setOrdersUsed] = useState<number | null>(null)
  const [ordersLimit, setOrdersLimit] = useState(MAX_ORDERS)
  const [resetsIn, setResetsIn] = useState(0) // minutes until an order ages out, shown when the limit is reached
  const [orderLimitLoadFailed, setOrderLimitLoadFailed] = useState(false)

  // The Order links open this same form as a slide-in panel, so nothing has to scroll past. The panel shows the
  // same cart and the same checkout as the section at the bottom of the page: it is one piece of state.
  const [drawer, setDrawer] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const open = () => {
      returnFocus.current = document.activeElement as HTMLElement | null
      setDrawer(true)
    }
    window.addEventListener('nb:open-order', open)
    return () => window.removeEventListener('nb:open-order', open)
  }, [])
  const closeDrawer = useCallback(() => setDrawer(false), [])
  useEffect(() => {
    // tell the page to stop (or resume) scrolling behind the panel
    window.dispatchEvent(new CustomEvent('nb:order-drawer', { detail: drawer }))
    if (!drawer) {
      returnFocus.current?.focus?.()
      returnFocus.current = null
      return
    }
    const t = window.setTimeout(() => closeRef.current?.focus(), 60)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDrawer()
        return
      }
      if (e.key !== 'Tab') return
      // keep Tab inside the panel
      const items = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input')
      if (!items || items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('keydown', onKey)
    }
  }, [drawer, closeDrawer])

  // Fetch real product data from the backend.
  // Each product is stored twice: under its database id and under a slug of its name ("Blue Razz" -> "blue-razz"),
  // so the page finds it whether or not the database ids match the flavor ids in flavors.ts.
  useEffect(() => {
    const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    api
      .getProducts()
      .then((list: any[]) => {
        const map = new Map<string, ProductInfo>()
        for (const p of list) {
          const info: ProductInfo = { id: p.id, name: p.name, price: Number(p.price), stock: p.stock }
          map.set(String(p.id), info)
          if (p.name) map.set(slug(String(p.name)), info)
        }
        setProducts(map)
      })
      .catch((err: unknown) => {
        console.warn('Could not fetch products from backend:', err)
        setLoadError(true)
      })
  }, [])

  // How many of their orders this visitor has used (the server counts paid orders only).
  const loadLimits = useCallback(() => {
    api
      .getLimits()
      .then(({ used, limit, resetsInMinutes }) => {
        setResetsIn(resetsInMinutes ?? 0)
        setOrdersUsed(used)
        setOrdersLimit(limit)
        setOrderLimitLoadFailed(false)
      })
      .catch((err: unknown) => {
        console.warn('Could not load the order limit:', err)
        setOrderLimitLoadFailed(true)
      })
  }, [])
  useEffect(loadLimits, [loadLimits])

  // Back from Stripe: ask the server what became of the checkout (Stripe has told it by webhook if the payment
  // happened) and say so, instead of leaving the visitor guessing. The checkout button is usable again.
  const checkLastCheckout = useCallback(() => {
    const id = takeLastOrderId()
    if (!id) return
    api
      .getOrder(id)
      .then((o: { status: string }) => {
        if (o.status === 'paid') setNotice({ tone: 'ok', text: 'Your payment went through. Thank you!' })
        else if (o.status === 'review') setNotice({ tone: 'ok', text: 'Your payment was received and is being checked.' })
        else if (o.status === 'refunded') setNotice({ tone: 'warn', text: 'That payment was refunded to you.' })
        else setNotice({ tone: 'warn', text: "Payment wasn't completed, so nothing was charged. Your cans are still here: press Checkout when you're ready." })
        loadLimits()
      })
      .catch(() => {})
  }, [loadLimits])
  useEffect(checkLastCheckout, [checkLastCheckout])

  // The browser can bring this page back exactly as it was left (stuck on "Redirecting…") when Back is pressed
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      setOrdering(false)
      checkLastCheckout()
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [checkLastCheckout])

  // prices are only known once the backend has answered
  const ready = products.size > 0

  const change = (i: number, d: number) => {
    if (ordering) return
    setNotice(null)
    setQty((q) => {
      const next = Math.max(0, Math.min(MAX_PER_FLAVOR, q[i] + d))
      if (next === q[i]) return q
      const copy = [...q]
      copy[i] = next
      return copy
    })
  }

  const clear = () => {
    setOrderError(null)
    setQty(FLAVORS.map(() => 0))
  }

  const place = async () => {
    if (ordering || !ready) return

    const items = qty
      .map((q, i) => ({ productId: products.get(FLAVORS[i].id)?.id ?? FLAVORS[i].id, quantity: q }))
      .filter((item) => item.quantity > 0)
    if (items.length === 0) return

    // Client-side caps check (the backend enforces it too)
    const totalCans = items.reduce((sum, item) => sum + item.quantity, 0)
    if (totalCans > MAX_CANS_PER_ORDER) {
      setOrderError(`Maximum ${MAX_CANS_PER_ORDER} cans per order.`)
      return
    }

    setOrdering(true)
    setNotice(null)
    setOrderError(null)
    try {
      const result = await api.createCheckout({ items })
      // On to Stripe Checkout. If they come back, the page returns them here with their cans.
      markLeavingForCheckout(qty, result.orderId)
      window.location.href = result.checkoutUrl
    } catch (err: any) {
      setOrderError(err.message || 'Failed to start checkout. Please try again.')
      setOrdering(false)
    }
  }

  const cans = qty.reduce((a, b) => a + b, 0)
  const offerApplied = cans >= OFFER_AT
  const orderLimitReached = ordersUsed !== null && ordersUsed >= ordersLimit

  // Totals from the backend prices
  let subtotal = 0
  const flavorTotals: number[] = []
  for (let i = 0; i < FLAVORS.length; i++) {
    const p = products.get(FLAVORS[i].id)
    const unitPriceCents = p ? (offerApplied ? OFFER_PRICE : Math.round(p.price * 100)) : 0
    const lineTotal = qty[i] * unitPriceCents
    flavorTotals[i] = lineTotal
    subtotal += lineTotal
  }
  const shipping = cans === 0 ? 0 : offerApplied ? 0 : SHIPPING
  const total = subtotal + shipping

  // Heading reveal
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
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => {
      cancelAnimationFrame(id)
      ctx.revert()
    }
  }, [])

  const nice = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())

  // The line under the table: what the next few cans do to the price.
  const regularCents = Math.round((products.get(FLAVORS[0].id)?.price ?? 2.99) * 100)
  const totalFor = (n: number) => (n >= OFFER_AT ? n * OFFER_PRICE : n * regularCents + SHIPPING)
  const canWord = (n: number) => (n === 1 ? 'can' : 'cans')
  const nudge = () => {
    if (cans === 0) return 'Add a flavor to get started.'
    if (offerApplied) return `Offer applied: ${fmt(OFFER_PRICE)} per can, and shipping is free.`
    const more = OFFER_AT - cans
    const now = totalFor(cans)
    const at = totalFor(OFFER_AT)
    // with 2 or 3 cans the full 4 cans actually cost less than where you are now
    if (now > at) return `Add ${more} more ${canWord(more)} and the total drops by ${fmt(now - at)}.`
    return `Add ${more} more ${canWord(more)} for ${fmt(OFFER_PRICE)} per can and free shipping.`
  }

  const message = notice
    ? notice.text
    : orderLimitLoadFailed
    ? 'Could not check your order limit. Refresh and try again.'
    : ordersUsed === null
      ? 'Checking your order limit…'
      : orderLimitReached
        ? `You have used all ${ordersLimit} orders for now. ${resetsIn > 0 ? `Try again in about ${resetsIn} ${resetsIn === 1 ? 'minute' : 'minutes'}.` : 'Try again in a little while.'}`
        : nudge()

  const head = (
    <div className="order__head">
        <h2 className="order__title">Pick your cans</h2>
        <p className="order__terms">
          Any mix of flavors. {fmt(regularCents)} each, or {fmt(OFFER_PRICE)} each from {OFFER_AT} cans. Shipping is free
          from {OFFER_AT} cans, otherwise {fmt(SHIPPING)}. Up to {MAX_PER_FLAVOR} of one flavor and {MAX_CANS_PER_ORDER} cans
          per order.
        </p>
        {orderError && <p className="order__error">{orderError}</p>}
        {loadError && <p className="order__error">Could not load prices. Refresh the page.</p>}
        {!loadError && products.size > 0 && FLAVORS.some((f) => !products.get(f.id)) && (
          <p className="order__error">Some flavors could not be matched to the store. Check the product names.</p>
        )}
      </div>
  )

  const layout = (
    <div className="order__layout">
        <div className="order__list">
          <div className="order__thead" aria-hidden="true">
            <span>Flavor</span>
            <span>Quantity</span>
          </div>
          <ul className="order__rows">
            {FLAVORS.map((f, i) => {
              const n = qty[i]
              const p = products.get(f.id)
              return (
                <li key={f.id} className="order__row" data-on={n > 0} style={{ '--c': f.accent } as CSSProperties}>
                  <span className="order__rule" />
                  <div className="order__product order__reveal">
                    <Thumb id={f.id} wrapper={f.wrapper} n={n} />
                    <div>
                      <h3 className="order__name">{f.name}</h3>
                      <p className="order__spec">16 fl oz · 0g sugar</p>
                      <p className="order__price">
                        {p
                          ? offerApplied
                            ? <>
                                <span className="order__price--old">
                                  {fmt(Math.round(p.price * 100))}
                                </span>
                                {' '}
                                {fmt(OFFER_PRICE)}
                              </>
                              : fmt(Math.round(p.price * 100))
                            : '—'}
                        {p && <small>/ can</small>}
                        </p>
                        {p && p.stock === 0 && <span className="order__out">Out of stock</span>}
                    </div>
                  </div>
                  <div className="order__qty order__reveal">
                    <Step
                      kind="minus"
                      label={'Remove one ' + nice(f.name)}
                      onStep={() => change(i, -1)}
                      disabled={n === 0 || !p || p.stock === 0}
                    />
                    <span key={n} className={'order__count' + (n > 0 ? ' is-on' : '')} aria-live="polite">
                      {n}
                    </span>
                    <Step
                      kind="plus"
                      label={'Add one ' + nice(f.name)}
                      onStep={() => change(i, 1)}
                      disabled={n >= MAX_PER_FLAVOR || !p || p.stock <= n}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
          {cans > 0 && (
            <div className="order__aside">
              <button type="button" className="order__link" onClick={clear}>
                Clear order
              </button>
            </div>
          )}
        </div>
        <aside className="order__summary" aria-label="Order summary">
          <h3 className="order__summary-title">Your order</h3>
          <ul className="order__items">
            {FLAVORS.map((f, i) =>
              qty[i] > 0 ? (
                <li key={f.id} style={{ '--c': f.accent } as CSSProperties}>
                  <span>
                    <b>{qty[i]} ×</b> {f.name}
                  </span>
                  <Money cents={flavorTotals[i]} />
                </li>
              ) : null,
            )}
          </ul>
          <dl className="order__sum">
            <div>
              <dt>Cans</dt>
              <dd>{cans}</dd>
            </div>
            <div>
              <dt>Subtotal</dt>
              <dd>
                <Money cents={subtotal} />
              </dd>
            </div>
            <div>
              <dt>Shipping</dt>
              <dd>{cans === 0 ? '—' : shipping === 0 ? 'Free' : fmt(shipping)}</dd>
            </div>
          </dl>
          <div className="order__total">
            <span>Total</span>
            <Money cents={total} className="order__amount" />
          </div>
          <div className="order__limit" aria-label={ordersUsed === null ? 'Orders used' : `Orders used: ${ordersUsed} of ${ordersLimit}`}>
            <span>Orders used</span>
            <span className="order__ticks" aria-hidden="true">
              {Array.from({ length: ordersLimit }, (_, i) => (
                <i key={i} className={ordersUsed !== null && i < ordersUsed ? 'is-used' : ''} />
              ))}
            </span>
            <b>
              {ordersUsed ?? '–'} / {ordersLimit}
            </b>
          </div>
          <p className="order__msg" data-tone={notice?.tone} aria-live="polite">
            {message}
          </p>
          <button type="button" className="order__place" disabled={cans === 0 || ordering || !ready || ordersUsed === null || orderLimitLoadFailed || orderLimitReached} onClick={place}>
            {ordering ? 'Redirecting to payment…' : 'Checkout'}
          </button>
        </aside>
      </div>
  )

  return (
    <>
    <section ref={rootRef} id="order" className="order">
      {ordering && <CheckoutWait />}
      {head}

      {layout}
    </section>

    {createPortal(
      <div className={'odrawer' + (drawer ? ' is-open' : '')} aria-hidden={!drawer}>
        <div className="odrawer__backdrop" onClick={closeDrawer} />
        <div
          ref={panelRef}
          className="order odrawer__panel"
          role="dialog"
          aria-modal="true"
          aria-label="Your order"
          data-lenis-prevent
        >
          <button ref={closeRef} type="button" className="odrawer__close" aria-label="Close" onClick={closeDrawer}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" fill="none" />
            </svg>
          </button>
          {head}
          {layout}
        </div>
      </div>,
      document.body,
    )}
    </>
  )
}