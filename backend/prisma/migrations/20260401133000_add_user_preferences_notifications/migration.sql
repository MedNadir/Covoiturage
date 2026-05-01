-- Profil enrichi
ALTER TABLE "User"
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "bio" TEXT;

-- Preferences utilisateur
ALTER TABLE "User"
  ADD COLUMN "notifBooking" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "notifMessages" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "notifReminders" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "notifPromotions" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "privacyProfilePublic" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "privacyShowPhone" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "privacyRideHistory" BOOLEAN NOT NULL DEFAULT false;

-- Notifications persistantes
CREATE TABLE "UserNotification" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "read" BOOLEAN NOT NULL DEFAULT false,
  "actionUrl" TEXT,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "UserNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UserNotification_userId_createdAt_idx"
  ON "UserNotification"("userId", "createdAt");

ALTER TABLE "UserNotification"
  ADD CONSTRAINT "UserNotification_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

