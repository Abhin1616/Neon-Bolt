import { Router, Request, Response, NextFunction } from "express";
import express from "express";
import { PrismaClient } from "@prisma/client";
import Stripe from "stripe";
import { createOrderSchema, MAX_CANS_PER_ORDER, MAX_CANS_PER_FLAVOR } from "../middleware/orderCaps";
import { orderRateLimitMiddleware, checkoutRateLimitMiddleware } from "../middleware/rateLimit";
import { sessionMiddleware } from "../middleware/session";

const router = Router();
const prisma = new PrismaClient();

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2026-11-18.endive",
});

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// In-memory store for processed webhook event IDs (idempotency)
// In production, use Redis or a database table
const processedWebhookEvents = new Set<string>();

// GET /api/orders - list user's orders
router.get("/", sessionMiddleware, async (req: Request, res: Response) => {
  const sessionId = req.sessionId;
  if (!sessionId) {
    res.status(400).json({ error: "Missing session" });
    return;
  }

  const orders = await prisma.order.findMany({
    where: { userId: sessionId },
    include: {
      orderItems: {
        include: { product: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(orders);
});

// GET /api/orders/:id - get order status
router.get("/:id", sessionMiddleware, async (req: Request, res: Response) => {
  const sessionId = req.sessionId;
  if (!sessionId) {
    res.status(400).json({ error: "Missing session" });
    return;
  }

  const order = await prisma.order.findFirst({
    where: { id: String(req.params.id), userId: sessionId },
    include: {
      orderItems: {
        include: { product: true },
      },
    },
  });
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  res.json(order);
});

// POST /api/checkout - create pending order + Stripe Checkout Session (idempotent)
router.post(
  "/checkout",
  sessionMiddleware,
  checkoutRateLimitMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    await orderRateLimitMiddleware(req, res, next);
  },
  async (req: Request, res: Response) => {
    const sessionId = req.sessionId;
    if (!sessionId) {
      res.status(400).json({ error: "Missing session" });
      return;
    }

    // Validate request body
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid order data",
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const items = parsed.data.items;

    // Check total cans per order
    const totalCans = items.reduce((sum, item) => sum + item.quantity, 0);
    if (totalCans > MAX_CANS_PER_ORDER) {
      res.status(400).json({
        error: "Order too large",
        message: `Maximum ${MAX_CANS_PER_ORDER} cans per order. You requested ${totalCans}.`,
      });
      return;
    }

    // Fetch products server-side to validate and calculate prices
    const productIds = items.map((item) => item.productId);
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, isActive: true },
    });

    if (products.length !== productIds.length) {
      res.status(400).json({ error: "One or more products not found or inactive" });
      return;
    }

    const productMap = new Map(products.map((p) => [p.id, p]));

    // Check per-flavor limits and stock
    const flavorCounts = new Map<string, number>();
    let serverTotal = 0;
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];

    for (const item of items) {
      const product = productMap.get(item.productId);
      if (!product) {
        res.status(400).json({ error: `Product ${item.productId} not found` });
        return;
      }

      if (product.stock < item.quantity) {
        res.status(400).json({
          error: `Insufficient stock for ${product.name}`,
        });
        return;
      }

      const current = flavorCounts.get(item.productId) || 0;
      flavorCounts.set(item.productId, current + item.quantity);

      serverTotal += product.price.toNumber() * item.quantity;

      lineItems.push({
        price_data: {
          currency: "usd",
          product_data: {
            name: product.name,
            description: product.description ?? undefined,
            images: product.imageUrl ? [product.imageUrl] : [],
          },
          unit_amount: Math.round(product.price.toNumber() * 100), // cents
        },
        quantity: item.quantity,
      });
    }

    // Check per-flavor caps
    for (const [productId, count] of flavorCounts.entries()) {
      if (count > MAX_CANS_PER_FLAVOR) {
        res.status(400).json({
          error: "Too many of one flavor",
          message: `Maximum ${MAX_CANS_PER_FLAVOR} cans of any single flavor per order.`,
        });
        return;
      }
    }

    // Idempotency: check if there's already a pending order with a Stripe session for this session
    const existingOrder = await prisma.order.findFirst({
      where: {
        userId: sessionId,
        status: "pending",
        stripeSessionId: { not: null },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingOrder?.stripeSessionId) {
      // Retrieve existing Stripe session to get the URL
      const existingSession = await stripe.checkout.sessions.retrieve(
        existingOrder.stripeSessionId!
      );
      res.json({
        orderId: existingOrder.id,
        checkoutUrl: existingSession.url!,
        status: existingOrder.status,
        message: "Existing checkout session found",
      });
      return;
    }

    // Create the order (pending)
    const order = await prisma.order.create({
      data: {
        userId: sessionId,
        total: serverTotal,
        status: "pending",
        orderItems: {
          create: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            price: productMap.get(item.productId)!.price,
          })),
        },
      },
      include: {
        orderItems: {
          include: { product: true },
        },
      },
    });

    // Create Stripe Checkout Session
    const checkoutSession = await stripe.checkout.sessions.create({
      line_items: lineItems,
      mode: "payment",
      success_url: `${FRONTEND_URL}/order-success?orderId=${order.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${FRONTEND_URL}/order-cancel?orderId=${order.id}`,
      metadata: {
        orderId: order.id,
        userId: sessionId,
      },
    });

    // Update order with Stripe session ID
    await prisma.order.update({
      where: { id: order.id },
      data: { stripeSessionId: checkoutSession.id },
    });

    // Order count is derived from the database for rate limiting (durable)

    res.status(201).json({
      orderId: order.id,
      checkoutUrl: checkoutSession.url!,
      status: order.status,
    });
  }
);

// POST /api/webhooks/stripe - Stripe webhook handler (idempotent)
// Uses raw body for signature verification
router.post(
  "/webhooks/stripe",
  express.raw({ type: "application/json" }),
  async (req: Request, res: Response) => {
    const sigHeader = req.headers["stripe-signature"];
    const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret) {
      res.status(500).json({ error: "Webhook secret not configured" });
      return;
    }

    if (!sig) {
      res.status(400).json({ error: "Missing stripe-signature header" });
      return;
    }

    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch (err) {
      console.error("Webhook signature verification failed:", err);
      res.status(400).json({ error: "Invalid signature" });
      return;
    }

    // Idempotency: skip if we already processed this event
    if (processedWebhookEvents.has(event.id)) {
      res.json({ received: true });
      return;
    }

    try {
      switch (event.type) {
        case "checkout.session.completed": {
          const session = event.data.object as Stripe.Checkout.Session;
          const orderId = session.metadata?.orderId;

          if (orderId) {
            await prisma.order.update({
              where: { id: orderId },
              data: { status: "paid" },
            });
          }
          break;
        }

        case "checkout.session.expired": {
          const session = event.data.object as Stripe.Checkout.Session;
          const orderId = session.metadata?.orderId;

          if (orderId) {
            await prisma.order.update({
              where: { id: orderId },
              data: { status: "cancelled" },
            });
          }
          break;
        }

        default:
          // Ignore other event types
          break;
      }

      // Mark event as processed
      processedWebhookEvents.add(event.id);

      // Cleanup old event IDs to prevent unbounded growth
      if (processedWebhookEvents.size > 10000) {
        const events = Array.from(processedWebhookEvents);
        processedWebhookEvents.clear();
        events.slice(-5000).forEach((id) => processedWebhookEvents.add(id));
      }

      res.json({ received: true });
    } catch (err) {
      console.error("Webhook handler error:", err);
      res.status(500).json({ error: "Webhook handler failed" });
    }
  }
);

export default router;
