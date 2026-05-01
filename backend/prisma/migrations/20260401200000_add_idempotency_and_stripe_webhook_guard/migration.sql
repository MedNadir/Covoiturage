-- CreateEnum
CREATE TYPE "IdempotencyRequestStatus" AS ENUM ('PROCESSING', 'SUCCEEDED', 'FAILED');

-- AlterTable
ALTER TABLE "Payment"
ADD COLUMN "stripeLastEventCreated" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "stripeLastEventType" TEXT,
ADD COLUMN "finalizedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "IdempotencyRequest" (
  "id" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "status" "IdempotencyRequestStatus" NOT NULL DEFAULT 'PROCESSING',
  "responseCode" INTEGER,
  "responseBody" JSONB,
  "errorCode" INTEGER,
  "errorBody" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "IdempotencyRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StripeWebhookEvent" (
  "id" TEXT NOT NULL,
  "stripeEventId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "paymentIntentId" TEXT,
  "createdEpoch" INTEGER NOT NULL,
  "outcome" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StripeWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRequest_scope_key_key" ON "IdempotencyRequest"("scope", "key");
CREATE INDEX "IdempotencyRequest_expiresAt_idx" ON "IdempotencyRequest"("expiresAt");
CREATE INDEX "IdempotencyRequest_scope_createdAt_idx" ON "IdempotencyRequest"("scope", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StripeWebhookEvent_stripeEventId_key" ON "StripeWebhookEvent"("stripeEventId");
CREATE INDEX "StripeWebhookEvent_paymentIntentId_createdEpoch_idx" ON "StripeWebhookEvent"("paymentIntentId", "createdEpoch");

-- CreateIndex
CREATE INDEX "Payment_paymentIntentId_stripeLastEventCreated_idx" ON "Payment"("paymentIntentId", "stripeLastEventCreated");

