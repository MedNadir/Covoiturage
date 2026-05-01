-- CreateEnum
CREATE TYPE "SeatHoldStatus" AS ENUM ('active', 'converted', 'expired', 'cancelled');

-- CreateTable
CREATE TABLE "SeatHold" (
  "id" TEXT NOT NULL,
  "tripId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "seats" INTEGER NOT NULL,
  "paymentIntentId" TEXT,
  "status" "SeatHoldStatus" NOT NULL DEFAULT 'active',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SeatHold_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SeatHold_paymentIntentId_key" ON "SeatHold"("paymentIntentId");
CREATE INDEX "SeatHold_tripId_status_expiresAt_idx" ON "SeatHold"("tripId", "status", "expiresAt");
CREATE INDEX "SeatHold_userId_tripId_status_expiresAt_idx" ON "SeatHold"("userId", "tripId", "status", "expiresAt");
CREATE INDEX "SeatHold_expiresAt_idx" ON "SeatHold"("expiresAt");

-- AddForeignKey
ALTER TABLE "SeatHold"
ADD CONSTRAINT "SeatHold_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SeatHold"
ADD CONSTRAINT "SeatHold_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
