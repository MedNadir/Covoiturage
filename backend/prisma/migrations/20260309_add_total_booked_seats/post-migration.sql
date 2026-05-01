-- Add check constraint to enforce 0 <= bookedSeats <= totalSeats
ALTER TABLE "Trip"
  ADD CONSTRAINT chk_booked_between CHECK ("bookedSeats" >= 0 AND ("totalSeats" IS NULL OR "bookedSeats" <= "totalSeats"));

