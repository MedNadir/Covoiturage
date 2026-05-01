CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "Trip_departureLabel_lower_trgm_idx"
ON "Trip" USING GIN (LOWER("departureLabel") gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Trip_destinationLabel_lower_trgm_idx"
ON "Trip" USING GIN (LOWER("destinationLabel") gin_trgm_ops);
