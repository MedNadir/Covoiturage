-- Migration: add_trip_seat_check_constraints
-- Rationale:
--   Enforce seat invariants at database level to prevent corrupted Trip data.
--
-- Constraints added (idempotent):
--   - bookedSeats >= 0
--   - totalSeats IS NULL OR totalSeats > 0
--   - totalSeats IS NULL OR bookedSeats <= totalSeats
--   - availableSeats >= 0
--   - totalSeats IS NULL OR availableSeats <= totalSeats

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Trip_bookedSeats_non_negative_check'
      AND conrelid = '"Trip"'::regclass
  ) THEN
    ALTER TABLE "Trip"
      ADD CONSTRAINT "Trip_bookedSeats_non_negative_check"
      CHECK ("bookedSeats" >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Trip_totalSeats_positive_check'
      AND conrelid = '"Trip"'::regclass
  ) THEN
    ALTER TABLE "Trip"
      ADD CONSTRAINT "Trip_totalSeats_positive_check"
      CHECK ("totalSeats" IS NULL OR "totalSeats" > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Trip_bookedSeats_lte_totalSeats_check'
      AND conrelid = '"Trip"'::regclass
  ) THEN
    ALTER TABLE "Trip"
      ADD CONSTRAINT "Trip_bookedSeats_lte_totalSeats_check"
      CHECK ("totalSeats" IS NULL OR "bookedSeats" <= "totalSeats");
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Trip_availableSeats_non_negative_check'
      AND conrelid = '"Trip"'::regclass
  ) THEN
    ALTER TABLE "Trip"
      ADD CONSTRAINT "Trip_availableSeats_non_negative_check"
      CHECK ("availableSeats" >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Trip_availableSeats_lte_totalSeats_check'
      AND conrelid = '"Trip"'::regclass
  ) THEN
    ALTER TABLE "Trip"
      ADD CONSTRAINT "Trip_availableSeats_lte_totalSeats_check"
      CHECK ("totalSeats" IS NULL OR "availableSeats" <= "totalSeats");
  END IF;
END $$;
