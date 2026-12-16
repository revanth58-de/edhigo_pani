-- CreateTable: PaymentOrder (Dinasari Pay custom gateway-agnostic orders)
CREATE TABLE IF NOT EXISTS "payment_orders" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "jobId" TEXT,
    "bookingId" TEXT,
    "paymentId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "commissionAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "workerAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "provider" TEXT NOT NULL DEFAULT 'dinasari_upi',
    "method" TEXT,
    "providerOrderId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'created',
    "idempotencyKey" TEXT,
    "upiUri" TEXT,
    "utr" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Refund (Dispute/Admin triggered refunds)
CREATE TABLE IF NOT EXISTS "refunds" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "providerRefundId" TEXT,
    "initiatedById" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "payment_orders_orderCode_key" ON "payment_orders"("orderCode");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_orders_idempotencyKey_key" ON "payment_orders"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "payment_orders_farmerId_idx" ON "payment_orders"("farmerId");
CREATE INDEX IF NOT EXISTS "payment_orders_jobId_idx" ON "payment_orders"("jobId");
CREATE INDEX IF NOT EXISTS "payment_orders_bookingId_idx" ON "payment_orders"("bookingId");
CREATE INDEX IF NOT EXISTS "payment_orders_status_idx" ON "payment_orders"("status");

CREATE INDEX IF NOT EXISTS "refunds_paymentId_idx" ON "refunds"("paymentId");
CREATE INDEX IF NOT EXISTS "refunds_status_idx" ON "refunds"("status");

-- AddForeignKey (idempotent guards)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_orders_farmerId_fkey') THEN
    ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_farmerId_fkey"
    FOREIGN KEY ("farmerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_orders_jobId_fkey') THEN
    ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_jobId_fkey"
    FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_orders_bookingId_fkey') THEN
    ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_bookingId_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "machinery_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_orders_paymentId_fkey') THEN
    ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refunds_paymentId_fkey') THEN
    ALTER TABLE "refunds" ADD CONSTRAINT "refunds_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refunds_initiatedById_fkey') THEN
    ALTER TABLE "refunds" ADD CONSTRAINT "refunds_initiatedById_fkey"
    FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
