import { Router } from 'express'
import type Stripe from 'stripe'
import { z } from 'zod'
import { appUrl } from '../lib/config'
import { prisma } from '../lib/db'
import { HttpError } from '../lib/errors'
import { getStripe } from '../lib/stripe'
import {
  CHECKOUT_EXPIRES_MINUTES,
  MAX_CANS_PER_FLAVOR,
  MAX_CANS_PER_ORDER,
  MAX_CHECKOUT_STARTS_PER_HOUR_PER_IP,
  MAX_CHECKOUT_STARTS_PER_HOUR_PER_PERSON,
  MAX_PAID_ORDERS,
  ORDER_WINDOW_MINUTES,
  OFFER_AT,
  OFFER_PRICE_CENTS,
  SHIPPING_CENTS,
} from '../lib/rules'

const router = Router()
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Orders that count as "placed". A 'review' order was paid but needs a human look, so it still counts.
export const PLACED = ['paid', 'review']

const checkoutBody = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(MAX_CANS_PER_FLAVOR),
      }),
    )
    .min(1)
    .max(20),
})

const orderSelect = {
  id: true,
  total: true,
  status: true,
  createdAt: true,
  orderItems: { select: { quantity: true, price: true, product: { select: { name: true, flavor: true } } } },
} as const

// Your placed orders. The site uses the length of this list for the "orders used" counter,
// so abandoned and cancelled checkouts are deliberately not in it.
router.get('/orders', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: req.guestId, status: { in: PLACED } },
    select: orderSelect,
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  res.set('Cache-Control', 'no-store')
  res.json(orders)
})

// "0 / 5" on the order form
router.get('/limits', async (req, res) => {
  const used = await placedCount(prisma, req.guestId, req.ipHash)
  res.set('Cache-Control', 'no-store')
  const resetsInMinutes = used >= MAX_PAID_ORDERS ? await minutesUntilFree(req.guestId, req.ipHash) : 0
  res.json({ used: Math.min(used, MAX_PAID_ORDERS), limit: MAX_PAID_ORDERS, resetsInMinutes })
})

router.get('/orders/:id', async (req, res) => {
  const id = String(req.params.id)
  if (!UUID.test(id)) throw new HttpError(404, 'NOT_FOUND', 'Order not found')
  const order = await prisma.order.findFirst({ where: { id, userId: req.guestId }, select: orderSelect })
  if (!order) throw new HttpError(404, 'NOT_FOUND', 'Order not found')
  res.set('Cache-Control', 'no-store')
  res.json(order)
})

// How many orders count against this visitor: the higher of their cookie's count and their network's count.
// Only orders paid within the last ORDER_WINDOW_MINUTES count (updatedAt is when the order last changed, i.e. when it was paid).
export const windowStart = () => new Date(Date.now() - ORDER_WINDOW_MINUTES * 60 * 1000)

export async function placedCount(db: Pick<typeof prisma, 'order'>, guestId: string, ipHash: string): Promise<number> {
  const since = windowStart()
  const [byCookie, byIp] = await Promise.all([
    db.order.count({ where: { userId: guestId, status: { in: PLACED }, updatedAt: { gte: since } } }),
    db.order.count({ where: { ipHash, status: { in: PLACED }, updatedAt: { gte: since } } }),
  ])
  return Math.max(byCookie, byIp)
}

// minutes until the oldest counted order ages out (so the person knows when they can order again)
async function minutesUntilFree(guestId: string, ipHash: string): Promise<number> {
  const oldest = await prisma.order.findFirst({
    where: { status: { in: PLACED }, updatedAt: { gte: windowStart() }, OR: [{ userId: guestId }, { ipHash }] },
    orderBy: { updatedAt: 'asc' },
    select: { updatedAt: true },
  })
  if (!oldest) return 0
  return Math.max(1, Math.ceil((oldest.updatedAt.getTime() + ORDER_WINDOW_MINUTES * 60_000 - Date.now()) / 60_000))
}

// Postgres advisory locks make "check the limit, then create the order" one indivisible step per person.
async function lock(tx: Pick<typeof prisma, '$executeRaw'>, keys: string[]) {
  for (const k of [...keys].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${k}))`
}

router.post('/checkout', async (req, res) => {
  const parsed = checkoutBody.safeParse(req.body)
  if (!parsed.success) throw new HttpError(400, 'INVALID_ORDER', 'Invalid order.')

  // merge repeated products, then check the caps on the merged quantities
  const wanted = new Map<string, number>()
  for (const it of parsed.data.items) wanted.set(it.productId, (wanted.get(it.productId) ?? 0) + it.quantity)
  const totalCans = [...wanted.values()].reduce((a, b) => a + b, 0)
  if (totalCans > MAX_CANS_PER_ORDER)
    throw new HttpError(400, 'TOO_MANY_CANS', `Maximum ${MAX_CANS_PER_ORDER} cans per order.`)
  for (const q of wanted.values())
    if (q > MAX_CANS_PER_FLAVOR)
      throw new HttpError(400, 'TOO_MANY_OF_FLAVOR', `Maximum ${MAX_CANS_PER_FLAVOR} cans of any one flavor.`)

  const products = await prisma.product.findMany({ where: { id: { in: [...wanted.keys()] }, isActive: true } })
  if (products.length !== wanted.size) throw new HttpError(400, 'UNKNOWN_PRODUCT', 'One of those flavors is not available.')
  for (const p of products)
    if (p.stock < wanted.get(p.id)!) throw new HttpError(409, 'OUT_OF_STOCK', `${p.name} is out of stock.`)

  // prices and shipping are decided here, never taken from the browser
  const offer = totalCans >= OFFER_AT
  const shippingCents = offer ? 0 : SHIPPING_CENTS
  const lines = products.map((p) => {
    const regular = Math.round(p.price.toNumber() * 100)
    return { product: p, quantity: wanted.get(p.id)!, unitCents: offer ? Math.min(regular, OFFER_PRICE_CENTS) : regular }
  })
  const totalCents = lines.reduce((s, l) => s + l.unitCents * l.quantity, 0) + shippingCents

  const { guestId, ipHash } = req
  const { order, oldSessionIds } = await prisma.$transaction(async (tx) => {
    await lock(tx, [`g:${guestId}`, `i:${ipHash}`])

    if ((await placedCount(tx, guestId, ipHash)) >= MAX_PAID_ORDERS)
      throw new HttpError(429, 'ORDER_LIMIT', `Order limit reached (${MAX_PAID_ORDERS} orders per hour). Try again later.`)

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
    const startsByPerson = await tx.order.count({ where: { userId: guestId, createdAt: { gte: hourAgo } } })
    const startsByIp = await tx.order.count({ where: { ipHash, createdAt: { gte: hourAgo } } })
    if (startsByPerson >= MAX_CHECKOUT_STARTS_PER_HOUR_PER_PERSON || startsByIp >= MAX_CHECKOUT_STARTS_PER_HOUR_PER_IP)
      throw new HttpError(429, 'TOO_FAST', 'Too many checkouts started. Try again in a while.')

    // a visitor has one open checkout at a time: a new one replaces the old
    const stale = await tx.order.findMany({
      where: { userId: guestId, status: 'pending' },
      select: { id: true, stripeSessionId: true },
    })
    if (stale.length)
      await tx.order.updateMany({
        where: { id: { in: stale.map((s) => s.id) }, status: 'pending' },
        data: { status: 'cancelled', note: 'replaced by a newer checkout' },
      })

    const created = await tx.order.create({
      data: {
        userId: guestId,
        ipHash,
        total: totalCents / 100,
        status: 'pending',
        orderItems: {
          create: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, price: l.unitCents / 100 })),
        },
      },
    })
    return { order: created, oldSessionIds: stale.map((s) => s.stripeSessionId).filter((x): x is string => !!x) }
  })

  const stripe = getStripe()
  const base = appUrl()
  const publicSite = !/localhost|127\.0\.0\.1/.test(base) // Stripe cannot fetch images from localhost
  let session: Stripe.Checkout.Session
  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: order.id,
      expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_EXPIRES_MINUTES * 60,
      line_items: lines.map((l) => ({
        quantity: l.quantity,
        price_data: {
          currency: 'usd',
          unit_amount: l.unitCents,
          product_data: {
            name: l.product.name,
            description: l.product.description ?? undefined,
            images: publicSite && l.product.imageUrl ? [new URL(l.product.imageUrl, base).toString()] : undefined,
          },
        },
      })),
      shipping_options: [
        {
          shipping_rate_data: {
            type: 'fixed_amount',
            fixed_amount: { amount: shippingCents, currency: 'usd' },
            display_name: shippingCents === 0 ? 'Free shipping' : 'Standard shipping',
          },
        },
      ],
      metadata: { orderId: order.id },
      payment_intent_data: { metadata: { orderId: order.id } },
      success_url: `${base}/order-success?orderId=${order.id}`,
      cancel_url: `${base}/order-cancel?orderId=${order.id}`,
    })
  } catch (err) {
    console.error('Stripe could not create the checkout session:', err)
    await prisma.order.updateMany({ where: { id: order.id, status: 'pending' }, data: { status: 'cancelled', note: 'stripe error' } })
    throw new HttpError(502, 'PAYMENT_UNAVAILABLE', 'Payments are unavailable right now. Please try again.')
  }

  await prisma.order.update({ where: { id: order.id }, data: { stripeSessionId: session.id } })

  // close the checkouts this one replaced (best effort: if one was paid in this instant the webhook refunds it)
  for (const id of oldSessionIds) {
    try {
      await stripe.checkout.sessions.expire(id)
    } catch {
      /* already completed or expired */
    }
  }

  res.status(201).json({ orderId: order.id, checkoutUrl: session.url, status: 'pending' })
})

export default router
