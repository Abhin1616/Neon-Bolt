import { Router } from 'express'
import { prisma } from '../lib/db'
import { HttpError } from '../lib/errors'

const router = Router()

const select = { id: true, name: true, description: true, price: true, imageUrl: true, flavor: true, stock: true } as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

router.get('/', async (_req, res) => {
  const products = await prisma.product.findMany({ where: { isActive: true }, select, orderBy: { createdAt: 'asc' } })
  // short CDN cache: protects the database from refresh-spam, and stock is at most seconds stale
  res.set('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30')
  res.json(products)
})

router.get('/:id', async (req, res) => {
  const id = String(req.params.id)
  if (!UUID.test(id)) throw new HttpError(404, 'NOT_FOUND', 'Product not found')
  const product = await prisma.product.findFirst({ where: { id, isActive: true }, select })
  if (!product) throw new HttpError(404, 'NOT_FOUND', 'Product not found')
  res.json(product)
})

export default router
