ALTER TYPE "ReservationStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';

ALTER TABLE "Reservation"
ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Reservation_status_expiresAt_idx"
ON "Reservation"("status", "expiresAt");

CREATE INDEX IF NOT EXISTS "Reservation_passengerId_status_idx"
ON "Reservation"("passengerId", "status");

CREATE INDEX IF NOT EXISTS "Reservation_tripId_status_expiresAt_idx"
ON "Reservation"("tripId", "status", "expiresAt");
