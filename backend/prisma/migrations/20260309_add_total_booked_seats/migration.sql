-- Migration: add totalSeats and bookedSeats to Trip
BEGIN;

ALTER TABLE "Trip"
  ADD COLUMN "totalSeats" INT;

ALTER TABLE "Trip"
  ADD COLUMN "bookedSeats" INT NOT NULL DEFAULT 0;

COMMIT;

