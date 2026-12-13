import type { NextFunction, Request, Response } from 'express'

// A small per-IP limiter for the whole API. It keeps its counts in memory, so each Vercel instance counts on its own.
// That is a deliberate trade-off: it stops one client from hammering the site (and burning the free database
// and function quotas) without spending a database query on every request. The limits that protect orders
// (5 per hour, checkout starts) live in the database and are exact.
const WINDOW_MS = 60_000
const hits = new Map<string, { n: number; reset: number }>()

const perMinute = () => Number(process.env.RATE_LIMIT_PER_MIN || 120)

export function rateLimit(req: Request, res: Response, next: NextFunction) {
  const now = Date.now()
  const key = req.ipHash
  let h = hits.get(key)
  if (!h || h.reset <= now) {
    h = { n: 0, reset: now + WINDOW_MS }
    hits.set(key, h)
  }
  h.n++

  // forget old entries so the map cannot grow without bound
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)

  if (h.n > perMinute()) {
    res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)))
    res.status(429).json({ error: 'Too many requests. Slow down a little.', code: 'RATE_LIMITED' })
    return
  }
  next()
}
