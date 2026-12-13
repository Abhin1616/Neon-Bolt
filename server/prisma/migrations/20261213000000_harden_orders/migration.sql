-- Order: who placed it (hashed IP), and why a human should look at it
ALTER TABLE "Order" ADD COLUMN "ipHash" TEXT;
ALTER TABLE "Order" ADD COLUMN "note" TEXT;

CREATE INDEX "Order_userId_status_idx" ON "Order"("userId", "status");
CREATE INDEX "Order_ipHash_status_idx" ON "Order"("ipHash", "status");
CREATE INDEX "Order_createdAt_idx" ON "Order"("createdAt");

-- Stripe events we have already handled (a retried webhook must never run twice)
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- Safety nets in the database itself, in case a bug ever slips through the code
UPDATE "Product" SET "stock" = 0 WHERE "stock" < 0;
ALTER TABLE "Product" ADD CONSTRAINT "Product_stock_nonneg" CHECK ("stock" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_price_positive" CHECK ("price" > 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_status_valid" CHECK ("status" IN ('pending', 'paid', 'cancelled', 'refunded', 'review'));
