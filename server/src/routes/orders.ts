import { Router } from "express";
import { PrismaClient } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

router.post("/", async (req, res) => {
  const userId = req.userId;
  const { items } = req.body;

  if (!userId) {
    res.status(400).json({ error: "Missing user id" });
    return;
  }

  if (!items || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: "Items are required" });
    return;
  }

  let total = 0;
  const orderItemsData = [];

  for (const item of items) {
    const product = await prisma.product.findUnique({
      where: { id: item.productId },
    });
    if (!product) {
      res.status(404).json({ error: `Product ${item.productId} not found` });
      return;
    }
    if (product.stock < item.quantity) {
      res.status(400).json({ error: `Insufficient stock for ${product.name}` });
      return;
    }
    total += product.price.toNumber() * item.quantity;
    orderItemsData.push({
      productId: item.productId,
      quantity: item.quantity,
      price: product.price,
    });
  }

  const order = await prisma.order.create({
    data: {
      userId,
      total,
      orderItems: {
        create: orderItemsData,
      },
    },
    include: {
      orderItems: {
        include: { product: true },
      },
    },
  });

  for (const item of items) {
    await prisma.product.update({
      where: { id: item.productId },
      data: { stock: { decrement: item.quantity } },
    });
  }

  res.status(201).json(order);
});

router.get("/", async (req, res) => {
  const userId = req.userId;
  const orders = await prisma.order.findMany({
    where: { userId },
    include: {
      orderItems: {
        include: { product: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(orders);
});

router.get("/:id", async (req, res) => {
  const userId = req.userId;
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, userId },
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

export default router;
