-- Recherche de trajets: indexes pour filtres date/place/prix
CREATE INDEX IF NOT EXISTS "Trip_status_departureTime_availableSeats_idx"
ON "Trip" ("status", "departureTime", "availableSeats");

CREATE INDEX IF NOT EXISTS "Trip_status_price_idx"
ON "Trip" ("status", "price");

CREATE INDEX IF NOT EXISTS "Trip_status_departureLabel_destinationLabel_idx"
ON "Trip" ("status", "departureLabel", "destinationLabel");

