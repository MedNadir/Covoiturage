ALTER TYPE "PaymentStatus"
ADD VALUE IF NOT EXISTS 'processing';

ALTER TYPE "PaymentStatus"
ADD VALUE IF NOT EXISTS 'requires_action';