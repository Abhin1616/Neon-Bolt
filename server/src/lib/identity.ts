import { createHash, randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { isProd } from './config'

const COOKIE = 'nb_guest'
const MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000 // browsers cap cookies at about 400 days
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

declare global {
  namespace Express {
    interface Request {
      guestId: string
      ipHash: string
    }
  }
}

function clientIp(req: Request): string {
  // On Vercel these headers are set by Vercel itself and cannot be forged by the visitor.
  const real = req.headers['x-real-ip']
  if (typeof real === 'string' && real) return real.trim()
  const fwd = req.headers['x-forwarded-for']
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim()
  return first || req.socket.remoteAddress || 'unknown'
}

export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT || (isProd() ? '' : 'dev-only-salt')
  // with a known salt the hashes could be reversed by trying every IP address, so production refuses to run without one
  if (!salt) throw new Error('IP_HASH_SALT is not set')
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32)
}

// Gives every visitor an anonymous id (a cookie) and a hashed IP. Nothing here is personal data.
export function identity(req: Request, res: Response, next: NextFunction) {
  let id = req.cookies?.[COOKIE] as string | undefined
  if (!id || !UUID.test(id)) {
    id = randomUUID()
    res.cookie(COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd(),
      maxAge: MAX_AGE_MS,
      path: '/',
    })
  }
  req.guestId = id
  req.ipHash = hashIp(clientIp(req))
  next()
}
