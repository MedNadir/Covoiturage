-- AddColumns
ALTER TABLE "RefreshToken"
ADD COLUMN "usedAt" TIMESTAMP(3),
ADD COLUMN "familyId" TEXT,
ADD COLUMN "parentId" TEXT,
ADD COLUMN "compromisedAt" TIMESTAMP(3);

-- Backfill existing tokens
UPDATE "RefreshToken"
SET "familyId" = "id"
WHERE "familyId" IS NULL;

-- Enforce non-null familyId after backfill
ALTER TABLE "RefreshToken"
ALTER COLUMN "familyId" SET NOT NULL;

-- Indexes
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");
CREATE INDEX "RefreshToken_familyId_revokedAt_idx" ON "RefreshToken"("familyId", "revokedAt");
CREATE INDEX "RefreshToken_familyId_compromisedAt_idx" ON "RefreshToken"("familyId", "compromisedAt");

-- Self relation
ALTER TABLE "RefreshToken"
ADD CONSTRAINT "RefreshToken_parentId_fkey"
FOREIGN KEY ("parentId") REFERENCES "RefreshToken"("id") ON DELETE SET NULL ON UPDATE CASCADE;

