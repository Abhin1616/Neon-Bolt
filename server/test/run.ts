// Integration tests: the real app and a real Postgres, with Stripe's network calls faked.
// Run:  DATABASE_URL=postgresql://postgres@localhost:5544/nb npm test
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import Stripe from 'stripe'

process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
process.env.NODE_ENV = 'test'
process.env.RATE_LIMIT_PER_MIN = '100000' // the rate-limit test lowers this itself

const realStripe = new Stripe('sk_test_dummy')
let sessionCounter = 0
const created: any[] = []
const refunds: any[] = []
const expired: string[] = []
let failRefund = false

const fake = {
  webhooks: realStripe.webhooks,
  checkout: {
    sessions: {
      create: async (params: any) => {
        const id = `cs_test_${++sessionCounter}`
        created.push({ id, ...params })
        return { id, url: `https://checkout.stripe.test/${id}` }
      },
      expire: async (id: string) => {
        expired.push(id)
        return {}
      },
    },
  },
  refunds: {
    create: async (p: any, o: any) => {
      if (failRefund) throw new Error('stripe down')
      refunds.push({ ...p, key: o?.idempotencyKey })
      return {}
    },
  },
}

async function main() {
  const { setStripeForTests } = await import('../src/lib/stripe')
  setStripeForTests(fake)
  const { default: app } = await import('../src/app')
  const { prisma } = await import('../src/lib/db')
  const server = app.listen(0)
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  await prisma.webhookEvent.deleteMany()
  await prisma.orderItem.deleteMany()
  await prisma.order.deleteMany()
  await prisma.orderItem.deleteMany()
  const seedData = [
    ['Classic', 'classic'],
    ['Blue Razz', 'blue-razz'],
    ['Fruit Punch', 'fruit-punch'],
    ['Grape', 'grape'],
  ]
  for (const [name, flavor] of seedData)
    await prisma.product.upsert({
      where: { flavor },
      update: { stock: 100, price: 2.99, isActive: true },
      create: { name, flavor, price: 2.99, stock: 100 },
    })
  const prods = await prisma.product.findMany({ orderBy: { flavor: 'asc' } })
  const [blue, classic, fruit, grape] = prods

  // a visitor with their own cookie and IP
  let ipCounter = 0
  const visitor = (fixedIp?: string) => {
    const ip = fixedIp ?? `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`
    let cookie = ''
    const call = async (path: string, init: any = {}) => {
      const res = await fetch(base + path, {
        ...init,
        headers: { 'content-type': 'application/json', 'x-real-ip': ip, ...(cookie ? { cookie } : {}), ...init.headers },
      })
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]
      const text = await res.text()
      let body: any = text
      try { body = JSON.parse(text) } catch {}
      return { status: res.status, body, headers: res.headers }
    }
    return { call, ip, get cookie() { return cookie } }
  }
  const checkout = (v: ReturnType<typeof visitor>, items: [any, number][]) =>
    v.call('/api/checkout', { method: 'POST', body: JSON.stringify({ items: items.map(([p, q]) => ({ productId: p.id, quantity: q })) }) })

  let eventN = 0
  const send = async (type: string, session: any, opts: { sig?: string } = {}) => {
    const payload = JSON.stringify({ id: `evt_${++eventN}_${Math.random().toString(36).slice(2)}`, object: 'event', type, data: { object: session } })
    return sendRaw(payload, opts)
  }
  const sendRaw = async (payload: string, opts: { sig?: string } = {}) => {
    const header = opts.sig ?? realStripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_test' })
    const res = await fetch(base + '/api/webhooks/stripe', { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': header }, body: payload })
    return res.status
  }
  const paidSession = async (orderId: string, extra: any = {}) => {
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    return {
      id: o.stripeSessionId, payment_status: 'paid', currency: 'usd', amount_total: Math.round(Number(o.total) * 100),
      payment_intent: `pi_${orderId.slice(0, 8)}`, metadata: { orderId }, ...extra,
    }
  }
  const stock = async (p: any) => (await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).stock
  const status = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id } })).status

  let passed = 0
  const test = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn()
      passed++
      console.log(`  ok   ${name}`)
    } catch (e) {
      console.log(`  FAIL ${name}\n       ${(e as Error).message}`)
      process.exitCode = 1
    }
  }

  await test('products list works and a guest cookie is issued', async () => {
    const v = visitor()
    const r = await v.call('/api/products')
    assert.equal(r.status, 200)
    assert.equal(r.body.length, 4)
    assert.ok(r.headers.get('set-cookie')?.includes('HttpOnly'))
    assert.equal(r.body[0].stripeSessionId, undefined)
  })

  await test('rejects bad orders (too many cans, too many of a flavor, junk, unknown product)', async () => {
    const v = visitor()
    assert.equal((await checkout(v, [[classic, 4], [blue, 4], [fruit, 4], [grape, 4]])).status, 201) // 16 is allowed
    assert.equal((await checkout(v, [[classic, 4], [classic, 1]])).status, 400) // merged 5 of one flavor
    assert.equal((await checkout(v, [[classic, 4], [classic, 4], [blue, 4], [fruit, 4], [grape, 1]])).status, 400) // 17
    assert.equal((await v.call('/api/checkout', { method: 'POST', body: '{nope' })).status, 400)
    assert.equal((await v.call('/api/checkout', { method: 'POST', body: JSON.stringify({ items: [] }) })).status, 400)
    assert.equal((await v.call('/api/checkout', { method: 'POST', body: JSON.stringify({ items: [{ productId: '11111111-1111-4111-8111-111111111111', quantity: 1 }] }) })).status, 400)
    assert.equal((await v.call('/api/checkout', { method: 'POST', body: JSON.stringify({ items: [{ productId: classic.id, quantity: -1 }] }) })).status, 400)
  })

  await test('prices and shipping come from the server (3 cans vs 4 mixed cans)', async () => {
    const v = visitor()
    let r = await checkout(v, [[classic, 2], [blue, 1]])
    assert.equal(r.status, 201)
    let s = created.at(-1)
    assert.equal(s.shipping_options[0].shipping_rate_data.fixed_amount.amount, 499)
    assert.deepEqual(s.line_items.map((l: any) => l.price_data.unit_amount), [299, 299].slice(0, s.line_items.length))
    assert.equal(Number((await prisma.order.findUniqueOrThrow({ where: { id: r.body.orderId } })).total), 3 * 2.99 + 4.99)

    r = await checkout(v, [[classic, 2], [blue, 1], [grape, 1]])
    s = created.at(-1)
    assert.equal(s.shipping_options[0].shipping_rate_data.fixed_amount.amount, 0)
    assert.ok(s.line_items.every((l: any) => l.price_data.unit_amount === 249))
    assert.equal(Number((await prisma.order.findUniqueOrThrow({ where: { id: r.body.orderId } })).total), 9.96)
    assert.ok(s.expires_at > Date.now() / 1000 + 25 * 60)
  })

  await test('paying marks the order paid, takes stock once, and a replayed webhook changes nothing', async () => {
    const v = visitor()
    const before = await stock(classic)
    const r = await checkout(v, [[classic, 2]])
    const sess = await paidSession(r.body.orderId)
    assert.equal(await send('checkout.session.completed', sess), 200)
    assert.equal(await status(r.body.orderId), 'paid')
    assert.equal(await stock(classic), before - 2)
    const payload = JSON.stringify({ id: 'evt_replay', object: 'event', type: 'checkout.session.completed', data: { object: sess } })
    assert.equal(await sendRaw(payload), 200)
    assert.equal(await sendRaw(payload), 200)
    assert.equal(await stock(classic), before - 2)
    const list = await v.call('/api/orders')
    assert.equal(list.body.length, 1)
    assert.equal(list.body[0].orderItems[0].product.name, 'Classic')
    assert.equal(list.body[0].userId, undefined)
    assert.equal((await v.call(`/api/orders/${r.body.orderId}`)).status, 200)
    assert.equal((await visitor().call(`/api/orders/${r.body.orderId}`)).status, 404) // someone else's order
  })

  await test('a bad signature is rejected', async () => {
    assert.equal(await send('checkout.session.completed', { id: 'x', metadata: {} }, { sig: 't=1,v1=deadbeef' }), 400)
  })

  await test('abandoned and replaced checkouts do not count toward the 5 orders', async () => {
    const v = visitor()
    for (let i = 0; i < 6; i++) assert.equal((await checkout(v, [[classic, 1]])).status, 201)
    assert.equal((await v.call('/api/orders')).body.length, 0)
    const pending = await prisma.order.count({ where: { status: 'pending', userId: v.cookie.split('=')[1] } })
    assert.equal(pending, 1) // only the newest stays open
    assert.ok(expired.length >= 5) // the old Stripe sessions were closed
  })

  await test('the 6th paid order is refused (5 orders per person)', async () => {
    const v = visitor()
    for (let i = 0; i < 5; i++) {
      const r = await checkout(v, [[blue, 1]])
      assert.equal(r.status, 201, `order ${i + 1} should start`)
      assert.equal(await send('checkout.session.completed', await paidSession(r.body.orderId)), 200)
    }
    const sixth = await checkout(v, [[blue, 1]])
    assert.equal(sixth.status, 429)
    assert.equal(sixth.body.code, 'ORDER_LIMIT')
    assert.equal((await v.call('/api/orders')).body.length, 5)
    assert.deepEqual((await v.call('/api/limits')).body, { used: 5, limit: 5, resetsInMinutes: 60 })
    // a different person (other cookie, other network) is fine
    assert.equal((await checkout(visitor(), [[blue, 1]])).status, 201)
  })

  await test('after an hour the limit lifts: old orders stop counting', async () => {
    const v = visitor('198.51.100.9') // its own network, so other tests' orders are not counted
    const ids: string[] = []
    for (let i = 0; i < 5; i++) {
      const r = await checkout(v, [[blue, 1]])
      await send('checkout.session.completed', await paidSession(r.body.orderId))
      ids.push(r.body.orderId)
    }
    assert.equal((await checkout(v, [[blue, 1]])).status, 429)
    const limits = (await v.call('/api/limits')).body
    assert.ok(limits.resetsInMinutes > 0 && limits.resetsInMinutes <= 60)
    // make the oldest order 61 minutes old: one slot opens, and only one
    await prisma.order.update({ where: { id: ids[0] }, data: { updatedAt: new Date(Date.now() - 61 * 60_000) } })
    assert.equal((await v.call('/api/limits')).body.used, 4)
    const again = await checkout(v, [[blue, 1]])
    assert.equal(again.status, 201)
    assert.equal(await send('checkout.session.completed', await paidSession(again.body.orderId)), 200)
    assert.equal((await checkout(v, [[blue, 1]])).status, 429) // back at 5 within the hour
  })

  await test('the API rate limit: one IP is cut off, another is not', async () => {
    process.env.RATE_LIMIT_PER_MIN = '5'
    try {
      const noisy = visitor('192.0.2.50')
      const codes: number[] = []
      for (let i = 0; i < 8; i++) codes.push((await noisy.call('/api/limits')).status)
      assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429, 429])
      assert.equal((await visitor('192.0.2.51').call('/api/limits')).status, 200)
    } finally {
      process.env.RATE_LIMIT_PER_MIN = '100000'
    }
  })

  await test('10 checkouts fired at once leave exactly one open, and the 11th start in an hour is refused', async () => {
    const v = visitor()
    await v.call('/api/products') // get the cookie first
    const results = await Promise.all(Array.from({ length: 10 }, () => checkout(v, [[grape, 1]])))
    assert.ok(results.every((r) => r.status === 201), results.map((r) => r.status).join())
    const id = v.cookie.split('=')[1]
    assert.equal(await prisma.order.count({ where: { userId: id, status: 'pending' } }), 1)
    const late = await checkout(v, [[grape, 1]])
    assert.equal(late.status, 429)
    assert.equal(late.body.code, 'TOO_FAST')
  })

  await test('the counter starts at 0 / 5 and follows paid orders only', async () => {
    const v = visitor()
    assert.deepEqual((await v.call('/api/limits')).body, { used: 0, limit: 5, resetsInMinutes: 0 })
    const r = await checkout(v, [[classic, 1]])
    assert.deepEqual((await v.call('/api/limits')).body, { used: 0, limit: 5, resetsInMinutes: 0 }) // pending does not count
    await send('checkout.session.completed', await paidSession(r.body.orderId))
    assert.deepEqual((await v.call('/api/limits')).body, { used: 1, limit: 5, resetsInMinutes: 0 })
  })

  await test('clearing the cookie does not reset the limit: the network is counted too', async () => {
    const ip = '203.0.113.7'
    for (let i = 0; i < 5; i++) {
      const v = visitor(ip) // a brand-new cookie every time
      const r = await checkout(v, [[blue, 1]])
      assert.equal(r.status, 201, `order ${i + 1}`)
      assert.equal(await send('checkout.session.completed', await paidSession(r.body.orderId)), 200)
    }
    const fresh = visitor(ip)
    const lim = (await fresh.call('/api/limits')).body
    assert.equal(lim.used, 5)
    const r = await checkout(fresh, [[blue, 1]])
    assert.equal(r.status, 429)
    assert.equal(r.body.code, 'ORDER_LIMIT')
  })

  await test('many checkouts opened at once from one network cannot all be paid: extras are refunded', async () => {
    const ip = '203.0.113.99'
    const orders: string[] = []
    for (let i = 0; i < 8; i++) {
      const r = await checkout(visitor(ip), [[blue, 1]]) // 8 fresh cookies, all open at the same time
      assert.equal(r.status, 201)
      orders.push(r.body.orderId)
    }
    const n = refunds.length
    await Promise.all(orders.map(async (id) => send('checkout.session.completed', await paidSession(id))))
    const st = await Promise.all(orders.map(status))
    assert.equal(st.filter((x) => x === 'paid').length, 5)
    assert.equal(st.filter((x) => x === 'refunded').length, 3)
    assert.equal(refunds.length, n + 3)
  })

  await test('out of stock is refused at checkout, and refunded if the stock vanished before payment', async () => {
    await prisma.product.update({ where: { id: fruit.id }, data: { stock: 2 } })
    const v = visitor()
    assert.equal((await checkout(v, [[fruit, 3]])).status, 409)
    const r = await checkout(v, [[fruit, 2]])
    assert.equal(r.status, 201)
    await prisma.product.update({ where: { id: fruit.id }, data: { stock: 1 } }) // someone else bought one
    const n = refunds.length
    assert.equal(await send('checkout.session.completed', await paidSession(r.body.orderId)), 200)
    assert.equal(await status(r.body.orderId), 'refunded')
    assert.equal(refunds.length, n + 1)
    assert.equal(await stock(fruit), 1) // untouched, never negative
    await prisma.product.update({ where: { id: fruit.id }, data: { stock: 100 } })
  })

  await test('two buyers racing for the last can: exactly one gets it', async () => {
    await prisma.product.update({ where: { id: grape.id }, data: { stock: 1 } })
    const a = visitor(), b = visitor()
    const ra = await checkout(a, [[grape, 1]]), rb = await checkout(b, [[grape, 1]])
    const codes = await Promise.all([
      send('checkout.session.completed', await paidSession(ra.body.orderId)),
      send('checkout.session.completed', await paidSession(rb.body.orderId)),
    ])
    assert.deepEqual(codes, [200, 200])
    const s = [await status(ra.body.orderId), await status(rb.body.orderId)].sort()
    assert.deepEqual(s, ['paid', 'refunded'])
    assert.equal(await stock(grape), 0)
    await prisma.product.update({ where: { id: grape.id }, data: { stock: 100 } })
  })

  await test('a payment for an order that was replaced is refunded, not lost', async () => {
    const v = visitor()
    const first = await checkout(v, [[classic, 1]])
    await checkout(v, [[classic, 2]]) // replaces the first
    assert.equal(await status(first.body.orderId), 'cancelled')
    const n = refunds.length
    assert.equal(await send('checkout.session.completed', await paidSession(first.body.orderId)), 200)
    assert.equal(await status(first.body.orderId), 'refunded')
    assert.equal(refunds.length, n + 1)
    assert.equal(refunds.at(-1).key, `refund-${first.body.orderId}`)
  })

  await test('an amount that does not match is flagged for review and nothing is decremented', async () => {
    const v = visitor()
    const before = await stock(classic)
    const r = await checkout(v, [[classic, 1]])
    const n = refunds.length
    assert.equal(await send('checkout.session.completed', await paidSession(r.body.orderId, { amount_total: 1 })), 200)
    assert.equal(await status(r.body.orderId), 'review')
    assert.equal(await stock(classic), before)
    assert.equal(refunds.length, n)
  })

  await test('if the refund call fails the order is flagged for review', async () => {
    const v = visitor()
    await prisma.product.update({ where: { id: blue.id }, data: { stock: 0 } })
    await prisma.product.update({ where: { id: blue.id }, data: { stock: 1 } })
    const r = await checkout(v, [[blue, 1]])
    await prisma.product.update({ where: { id: blue.id }, data: { stock: 0 } })
    failRefund = true
    assert.equal(await send('checkout.session.completed', await paidSession(r.body.orderId)), 200)
    failRefund = false
    assert.equal(await status(r.body.orderId), 'review')
    await prisma.product.update({ where: { id: blue.id }, data: { stock: 100 } })
  })

  await test('an expired checkout is cancelled, but a paid order is never touched by it', async () => {
    const v = visitor()
    const a = await checkout(v, [[classic, 1]])
    const sa = await prisma.order.findUniqueOrThrow({ where: { id: a.body.orderId } })
    assert.equal(await send('checkout.session.expired', { id: sa.stripeSessionId, metadata: { orderId: a.body.orderId } }), 200)
    assert.equal(await status(a.body.orderId), 'cancelled')

    const b = await checkout(v, [[classic, 1]])
    await send('checkout.session.completed', await paidSession(b.body.orderId))
    const sb = await prisma.order.findUniqueOrThrow({ where: { id: b.body.orderId } })
    await send('checkout.session.expired', { id: sb.stripeSessionId, metadata: { orderId: b.body.orderId } })
    assert.equal(await status(b.body.orderId), 'paid')
  })

  await test('Stripe being down cancels the pending order and returns 502', async () => {
    const v = visitor()
    const original = fake.checkout.sessions.create
    fake.checkout.sessions.create = async () => { throw new Error('boom') }
    const r = await checkout(v, [[classic, 1]])
    fake.checkout.sessions.create = original
    assert.equal(r.status, 502)
    assert.equal(await prisma.order.count({ where: { userId: v.cookie.split('=')[1], status: 'pending' } }), 0)
  })

  await test('errors never leak internals; unknown routes 404; forged cookies are replaced', async () => {
    const v = visitor()
    assert.equal((await v.call('/api/nope')).status, 404)
    assert.equal((await v.call('/api/products/not-a-uuid')).status, 404)
    const r = await v.call('/api/orders', { headers: { cookie: 'nb_guest=<script>' } })
    assert.equal(r.status, 200)
    assert.ok(r.headers.get('set-cookie')?.startsWith('nb_guest='))
  })

  console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`)
  server.close()
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
