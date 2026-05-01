-- CreateEnum
CREATE TYPE "StripeWebhookProcessingOutcome" AS ENUM (
  'processing',
  'processed',
  'failed_retryable',
  'failed_terminal'
);

-- Migrate existing text outcome values to explicit enum states
ALTER TABLE "StripeWebhookEvent"
ALTER COLUMN "outcome" TYPE "StripeWebhookProcessingOutcome"
USING (
  CASE
    WHEN "outcome" IN ('processed', 'ignored_after_success') THEN 'processed'
    WHEN "outcome" = 'processing' THEN 'processing'
    WHEN "outcome" IN ('processing_failed', 'unknown_payment_intent') THEN 'failed_retryable'
    ELSE 'failed_terminal'
  END
)::"StripeWebhookProcessingOutcome";

ALTER TABLE "StripeWebhookEvent"
ALTER COLUMN "outcome" SET DEFAULT 'processing';
