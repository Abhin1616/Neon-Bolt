import { Router } from "express";
import { PrismaClient } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

router.get("/", async (_req, res) => {
  const products = await prisma.product.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(products);
});

router.get("/:id", async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
  });
  if (!product) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  res.json(product);
});

router.post("/", async (req, res) => {
  const { name, description, price, imageUrl, flavor, stock } = req.body;
  const product = await prisma.product.create({
    data: { name, description, price, imageUrl, flavor, stock },
  });
  res.status(201).json(product);
});

export default router;
