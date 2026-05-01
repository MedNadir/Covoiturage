-- Migration: enforce_trip_total_seats_not_null
-- Objectif:
-- 1) Backfill totalSeats lorsqu'il est NULL
-- 2) Verrouiller totalSeats en NOT NULL
-- 3) Renforcer les invariants anti-overbooking au niveau DB

-- Backfill initial des lignes legacy.
UPDATE "Trip"
SET "totalSeats" = GREATEST("bookedSeats" + "availableSeats", 1)
WHERE "totalSeats" IS NULL;

-- Normalisation defensive pour garantir la validite des CHECK avant activation.
UPDATE "Trip"
SET
  "bookedSeats" = GREATEST("bookedSeats", 0),
  "availableSeats" = GREATEST("availableSeats", 0),
  "totalSeats" = GREATEST(COALESCE("totalSeats", 1), "bookedSeats", "availableSeats", 1);

ALTER TABLE "Trip"
ALTER COLUMN "totalSeats" SET NOT NULL;

ALTER TABLE "Trip"
  DROP CONSTRAINT IF EXISTS "Trip_totalSeats_positive_check",
  DROP CONSTRAINT IF EXISTS "Trip_bookedSeats_non_negative_check",
  DROP CONSTRAINT IF EXISTS "Trip_bookedSeats_lte_totalSeats_check",
  DROP CONSTRAINT IF EXISTS "Trip_availableSeats_non_negative_check",
  DROP CONSTRAINT IF EXISTS "Trip_availableSeats_lte_totalSeats_check";

ALTER TABLE "Trip"
  ADD CONSTRAINT "Trip_totalSeats_positive_check"
    CHECK ("totalSeats" > 0),
  ADD CONSTRAINT "Trip_bookedSeats_non_negative_check"
    CHECK ("bookedSeats" >= 0),
  ADD CONSTRAINT "Trip_bookedSeats_lte_totalSeats_check"
    CHECK ("bookedSeats" <= "totalSeats"),
  ADD CONSTRAINT "Trip_availableSeats_non_negative_check"
    CHECK ("availableSeats" >= 0),
  ADD CONSTRAINT "Trip_availableSeats_lte_totalSeats_check"
    CHECK ("availableSeats" <= "totalSeats");

