import type { Request, Response } from 'express'
import type Stripe from 'stripe'
import { prisma } from '../lib/db'
import { getStripe } from '../lib/stripe'
import { MAX_PAID_ORDERS, ORDER_WINDOW_MINUTES } from '../lib/rules'

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

class OutOfStock extends Error {}

type Outcome = 'duplicate' | 'ignored' | 'done' | { refund: string }

// Writes the event id; returns false if we have seen this event before. (ON CONFLICT DO NOTHING keeps the
// transaction usable, unlike catching a unique-key error.)
async function claim(tx: Tx, event: Stripe.Event): Promise<boolean> {
  const r = await tx.webhookEvent.createMany({ data: [{ id: event.id, type: event.type }], skipDuplicates: true })
  return r.count === 1
}

function paymentIntentId(session: Stripe.Checkout.Session): string | null {
  const pi = session.payment_intent
  return typeof pi === 'string' ? pi : (pi?.id ?? null)
}

// A payment arrived for an order.
async function onPaid(event: Stripe.Event, session: Stripe.Checkout.Session): Promise<Outcome> {
  const orderId = session.metadata?.orderId
  // an async payment method (bank debit) is "complete" but not yet paid: wait for async_payment_succeeded
  if (!orderId || session.payment_status !== 'paid') return 'ignored'

  const run = (failOnStock: boolean) =>
    prisma.$transaction(async (tx): Promise<Outcome> => {
      if (!(await claim(tx, event))) return 'duplicate'
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { orderItems: true } })
      if (!order || order.stripeSessionId !== session.id) return 'ignored'
      if (order.status !== 'pending' && order.status !== 'cancelled') return 'ignored' // already settled

      const cents = Math.round(order.total.toNumber() * 100)
      if (session.currency !== 'usd' || session.amount_total !== cents) {
        // money was taken but it is not the amount we expected: never guess, flag it
        await tx.order.update({
          where: { id: order.id },
          data: { status: 'review', note: `amount mismatch: paid ${session.amount_total} ${session.currency}, expected ${cents} usd` },
        })
        return 'done'
      }

      const refund = async (note: string): Promise<Outcome> => {
        await tx.order.update({ where: { id: order.id }, data: { status: 'refunded', note } })
        return { refund: note }
      }

      if (order.status === 'cancelled') return refund('paid after the checkout was replaced or cancelled')

      // Backstop for the order limit: several checkouts can be open at once from one network (each from a new
      // cookie), so the limit is checked again here, under the same locks the checkout uses.
      for (const k of [`g:${order.userId}`, `i:${order.ipHash}`].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${k}))`
      const since = new Date(Date.now() - ORDER_WINDOW_MINUTES * 60 * 1000)
      const [byCookie, byIp] = await Promise.all([
        tx.order.count({ where: { userId: order.userId, status: { in: ['paid', 'review'] }, updatedAt: { gte: since } } }),
        order.ipHash ? tx.order.count({ where: { ipHash: order.ipHash, status: { in: ['paid', 'review'] }, updatedAt: { gte: since } } }) : 0,
      ])
      if (Math.max(byCookie, byIp) >= MAX_PAID_ORDERS) return refund(`order limit reached (${MAX_PAID_ORDERS} orders)`)

      if (failOnStock) {
        for (const item of order.orderItems) {
          // one atomic statement: the stock can never go below zero, whoever else is buying
          const r = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          })
          if (r.count === 0) throw new OutOfStock()
        }
        await tx.order.update({ where: { id: order.id }, data: { status: 'paid' } })
        return 'done'
      }
      return refund('out of stock')
    })

  try {
    return await run(true)
  } catch (err) {
    if (!(err instanceof OutOfStock)) throw err
    return run(false) // the first attempt rolled back completely; record the refund instead
  }
}

// The checkout ended without payment.
async function onNotPaid(event: Stripe.Event, session: Stripe.Checkout.Session): Promise<Outcome> {
  const orderId = session.metadata?.orderId
  return prisma.$transaction(async (tx) => {
    if (!(await claim(tx, event))) return 'duplicate'
    if (orderId)
      await tx.order.updateMany({
        where: { id: orderId, stripeSessionId: session.id, status: 'pending' }, // never touches a paid order
        data: { status: 'cancelled', note: event.type },
      })
    return 'done'
  })
}

export async function webhookHandler(req: Request, res: Response) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const sig = req.headers['stripe-signature']
  if (!secret) {
    console.error('STRIPE_WEBHOOK_SECRET is not set')
    res.status(500).json({ error: 'Webhook not configured' })
    return
  }
  if (typeof sig !== 'string' || !Buffer.isBuffer(req.body)) {
    res.status(400).json({ error: 'Bad webhook request' })
    return
  }

  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(req.body, sig, secret)
  } catch {
    res.status(400).json({ error: 'Invalid signature' })
    return
  }

  try {
    let outcome: Outcome = 'ignored'
    const obj = event.data.object as Stripe.Checkout.Session
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        outcome = await onPaid(event, obj)
        break
      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed':
        outcome = await onNotPaid(event, obj)
        break
    }

    if (typeof outcome === 'object') {
      // we recorded a refund: now actually send the money back (idempotent per order)
      const orderId = obj.metadata?.orderId as string
      try {
        const pi = paymentIntentId(obj)
        if (!pi) throw new Error('no payment intent on the session')
        await getStripe().refunds.create({ payment_intent: pi }, { idempotencyKey: `refund-${orderId}` })
      } catch (err) {
        console.error(`REFUND FAILED for order ${orderId}: refund it by hand in Stripe.`, err)
        await prisma.order.update({ where: { id: orderId }, data: { status: 'review', note: `refund failed (${outcome.refund})` } })
      }
    }
    res.json({ received: true })
  } catch (err) {
    // nothing was committed, so Stripe's retry will run it again from scratch
    console.error('Webhook failed:', err)
    res.status(500).json({ error: 'Webhook failed' })
  }
}
