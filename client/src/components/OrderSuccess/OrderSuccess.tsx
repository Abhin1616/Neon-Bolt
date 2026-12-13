import { useEffect, useMemo, useState } from 'react'
import { api } from '../../api'
import { FLAVORS } from '../Hero/flavors'
import { clearAfterOrder, markSkipIntro } from '../Hero/resume'
import './success.css'

type ApiOrder = {
  id: string
  status: string
  total: string | number
  orderItems: { quantity: number; price: string | number; product: { name: string; flavor: string } }[]
}

const money = (n: number) => `$${n.toFixed(2)}`
const POLL_EVERY_MS = 2000
const GIVE_UP_AFTER_MS = 45000 // Stripe normally tells the server within a second or two

// Where Stripe sends the visitor after paying. The server learns about the payment from Stripe's webhook, which can
// arrive a moment after this page loads, so the page asks until the order is confirmed.
export function OrderSuccess() {
  const orderId = useMemo(() => new URLSearchParams(window.location.search).get('orderId'), [])
  const [order, setOrder] = useState<ApiOrder | null>(null)
  const [state, setState] = useState<'checking' | 'paid' | 'review' | 'failed' | 'missing' | 'slow'>(orderId ? 'checking' : 'missing')
  const [used, setUsed] = useState<{ used: number; limit: number } | null>(null)

  // this order is done: the next visit to the shop starts fresh
  useEffect(() => {
    clearAfterOrder()
  }, [])

  useEffect(() => {
    if (!orderId) return
    let stopped = false
    const started = Date.now()
    let timer: number | undefined
    const check = async () => {
      try {
        const o: ApiOrder = await api.getOrder(orderId)
        if (stopped) return
        setOrder(o)
        if (o.status === 'paid') {
          setState('paid')
          api.getLimits().then((l) => !stopped && setUsed(l)).catch(() => {})
          return
        }
        if (o.status === 'review') return setState('review')
        if (o.status === 'refunded' || o.status === 'cancelled') return setState('failed')
        // still pending: the webhook has not arrived yet
        if (Date.now() - started > GIVE_UP_AFTER_MS) return setState('slow')
        timer = window.setTimeout(check, POLL_EVERY_MS)
      } catch {
        if (!stopped) setState('missing') // not this browser's order, or the server is down
      }
    }
    check()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [orderId])

  const shopAgain = () => {
    markSkipIntro()
    window.location.assign('/')
  }

  // the page takes its colour from the first flavor in the order
  const first = order?.orderItems[0]?.product.flavor
  const flavor = FLAVORS.find((f) => f.id === first) ?? FLAVORS[0]
  const items = order?.orderItems ?? []
  const subtotal = items.reduce((s, it) => s + Number(it.price) * it.quantity, 0)
  const total = order ? Number(order.total) : 0
  const shipping = Math.max(0, total - subtotal)
  const cans = items.reduce((s, it) => s + it.quantity, 0)
  const ref = orderId ? `NB-${orderId.slice(0, 8).toUpperCase()}` : null

  const copy = {
    checking: { tag: 'Almost done', head: 'Confirming your order', body: 'Hold on a second while we confirm your payment. Please don’t refresh or close this page.' },
    paid: { tag: 'Payment confirmed', head: 'Order placed', body: 'Your payment went through. Here is what you ordered.' },
    review: { tag: 'Payment received', head: 'We’re checking your order', body: 'Your payment arrived, but something needs a quick look on our side. Nothing more is needed from you.' },
    failed: { tag: 'Not completed', head: 'This order didn’t go through', body: 'Nothing was kept from this order. You can start a new one whenever you like.' },
    slow: { tag: 'Still waiting', head: 'Confirmation is taking a while', body: 'Your payment may still be on its way to us. Give it a minute, then reload this page.' },
    missing: { tag: 'Order not found', head: 'We can’t find this order here', body: 'It may have been placed in another browser, or the link is incomplete.' },
  }[state]

  return (
    <main className="osx" style={{ ['--a' as string]: flavor.accent }} data-state={state}>
      <header className="osx__bar">
        <button type="button" className="osx__logo" onClick={shopAgain} aria-label="Neon Bolt, back to the shop">
          Neon <span>Bolt</span>
        </button>
      </header>

      <div className="osx__grid">
        <section className="osx__lead" aria-live="polite">
          <p className="osx__tag">
            {state === 'checking' && <i className="osx__spin" aria-hidden="true" />}
            {copy.tag}
          </p>
          <h1 className="osx__head">{copy.head}</h1>
          <p className="osx__body">{copy.body}</p>
          {ref && state !== 'missing' && <p className="osx__ref">Order {ref}</p>}
          {state !== 'checking' && (
            <button type="button" className="osx__cta" onClick={shopAgain}>
              {state === 'paid' ? 'Shop again' : 'Back to the shop'}
            </button>
          )}
        </section>

        {order && state !== 'missing' && items.length > 0 && (
          <aside className="osx__receipt" aria-label="Order summary">
            <p className="osx__title">Your order</p>
            <ul className="osx__items">
              {items.map((it, i) => {
                const f = FLAVORS.find((x) => x.id === it.product.flavor)
                return (
                  <li key={i} style={{ ['--c' as string]: f?.accent ?? flavor.accent }}>
                    <span>
                      <b>{it.quantity} ×</b> {it.product.name}
                    </span>
                    <span>{money(Number(it.price) * it.quantity)}</span>
                  </li>
                )
              })}
            </ul>
            <dl className="osx__sum">
              <div>
                <dt>Cans</dt>
                <dd>{cans}</dd>
              </div>
              <div>
                <dt>Subtotal</dt>
                <dd>{money(subtotal)}</dd>
              </div>
              <div>
                <dt>Shipping</dt>
                <dd>{shipping === 0 ? 'Free' : money(shipping)}</dd>
              </div>
            </dl>
            <div className="osx__total">
              <span>Total</span>
              <strong>{money(total)}</strong>
            </div>
            {state === 'paid' && used && (
              <div className="osx__limit">
                <span>Orders used</span>
                <span className="osx__ticks" aria-hidden="true">
                  {Array.from({ length: used.limit }, (_, i) => (
                    <i key={i} className={i < used.used ? 'is-used' : ''} />
                  ))}
                </span>
                <b>
                  {used.used} / {used.limit}
                </b>
              </div>
            )}
          </aside>
        )}
      </div>
    </main>
  )
}
