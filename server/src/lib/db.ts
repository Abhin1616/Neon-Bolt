import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// One client per server instance. On Vercel every instance is short-lived, so keep the pool tiny:
// Supabase's pooler (port 6543) does the real pooling.
const g = globalThis as unknown as { __nbPrisma?: PrismaClient }

// Supabase needs TLS. With DB_CA_CERT set (Supabase's certificate, pasted into the Vercel env var) the connection also
// checks that it is really talking to Supabase. Without it the connection is encrypted but not verified.
function sslOptions() {
  const ca = process.env.DB_CA_CERT?.replace(/\\n/g, '\n').trim()
  if (ca) return { ca, rejectUnauthorized: true }
  console.warn('DB_CA_CERT is not set: the database connection is encrypted but the server is not verified.')
  return { rejectUnauthorized: false }
}

function make(): PrismaClient {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/')
  const adapter = new PrismaPg({
    connectionString: url,
    max: Number(process.env.DB_POOL_MAX || 3),
    ssl: local ? false : sslOptions(),
  })
  return new PrismaClient({ adapter })
}

export const prisma: PrismaClient = g.__nbPrisma ?? (g.__nbPrisma = make())
