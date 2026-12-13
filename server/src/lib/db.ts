import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// One client per server instance. On Vercel every instance is short-lived, so keep the pool tiny:
// Supabase's pooler (port 6543) does the real pooling.
const g = globalThis as unknown as { __nbPrisma?: PrismaClient }

function make(): PrismaClient {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/')
  const adapter = new PrismaPg({
    connectionString: url,
    max: Number(process.env.DB_POOL_MAX || 3),
    // Supabase needs TLS. (Verifying its certificate chain is on the security-pass list.)
    ssl: local ? false : { rejectUnauthorized: false },
  })
  return new PrismaClient({ adapter })
}

export const prisma: PrismaClient = g.__nbPrisma ?? (g.__nbPrisma = make())
