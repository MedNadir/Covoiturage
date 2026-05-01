UPDATE "Reservation"
SET "status" = 'ACCEPTED_PAYMENT_PENDING'
WHERE "status" = 'ACCEPTED';
