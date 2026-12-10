import { Request, Response, NextFunction } from "express";
import { z } from "zod";

// Order limits
export const MAX_CANS_PER_ORDER = 50;
export const MAX_CANS_PER_FLAVOR = 50;

// Validation schema for order creation request body
export const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive().max(MAX_CANS_PER_FLAVOR),
      })
    )
    .min(1)
    .max(20),
});

export function validateOrderBody(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const result = createOrderSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: "Invalid order data",
      details: result.error.flatten().fieldErrors,
    });
    return;
  }

  const items = result.data.items;

  // Check total cans per order
  const totalCans = items.reduce((sum, item) => sum + item.quantity, 0);
  if (totalCans > MAX_CANS_PER_ORDER) {
    res.status(400).json({
      error: "Order too large",
      message: `Maximum ${MAX_CANS_PER_ORDER} cans per order. You requested ${totalCans}.`,
    });
    return;
  }

  // Check per-flavor limits (already enforced by schema max, but double-check)
  const flavorCounts = new Map<string, number>();
  for (const item of items) {
    const current = flavorCounts.get(item.productId) || 0;
    flavorCounts.set(item.productId, current + item.quantity);
  }
  for (const [productId, count] of flavorCounts.entries()) {
    if (count > MAX_CANS_PER_FLAVOR) {
      res.status(400).json({
        error: "Too many of one flavor",
        message: `Maximum ${MAX_CANS_PER_FLAVOR} cans of any single flavor per order.`,
      });
      return;
    }
  }

  next();
}
