import cookieParser from 'cookie-parser'
import express from 'express'
import helmet from 'helmet'
import { prisma } from './lib/db'
import { HttpError } from './lib/errors'
import { identity } from './lib/identity'
import { rateLimit } from './lib/rateLimit'
import orderRoutes from './routes/orders'
import productRoutes from './routes/products'
import { webhookHandler } from './routes/webhook'

const app = express()
app.disable('x-powered-by')
app.use(helmet())

// Stripe signs the exact bytes it sends, so this route reads the raw body and must come before express.json()
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json', limit: '1mb' }), webhookHandler)

app.use(express.json({ limit: '10kb' }))
app.use(cookieParser())

app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok' })
  } catch (err) {
    // the details go to the Vercel logs only; the public answer says nothing about the setup
    console.error('Health check failed:', err)
    res.status(503).json({ status: 'db_error' })
  }
})

app.use('/api', identity)
app.use('/api', rateLimit)
app.use('/api/products', productRoutes)
app.use('/api', orderRoutes)

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code })
    return
  }
  // malformed JSON and oversized bodies are the visitor's mistake
  const status = (err as { status?: number })?.status
  if (status && status >= 400 && status < 500) {
    res.status(status).json({ error: 'Bad request' })
    return
  }
  console.error('Unhandled error:', err)
  res.status(500).json({ error: 'Something went wrong' }) // never leak internals
})

export default app
