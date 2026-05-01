-- Migration D3: convert all legacy ACCEPTED rows to ACCEPTED_PAYMENT_PENDING
--
-- Context: ACCEPTED was the original canonical status for "accepted but not yet
-- paid". It was superseded by ACCEPTED_PAYMENT_PENDING which carries explicit
-- intent. New code never writes ACCEPTED; this migration converts remaining
-- historical rows so the business logic can drop the dual-status branches.
--
-- The ACCEPTED enum value is retained in the Prisma schema because it is still
-- returned by the API mapping layer (mapReservationStatusForApi) for backward
-- compatibility with existing clients. It is no longer stored in the database.

UPDATE "Reservation"
SET    status = 'ACCEPTED_PAYMENT_PENDING'
WHERE  status = 'ACCEPTED';
