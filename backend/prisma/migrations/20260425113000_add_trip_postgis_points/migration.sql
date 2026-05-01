CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE "Trip"
  ADD COLUMN IF NOT EXISTS "departurePoint" geography(Point, 4326),
  ADD COLUMN IF NOT EXISTS "destinationPoint" geography(Point, 4326);

UPDATE "Trip"
SET
  "departurePoint" = ST_SetSRID(ST_MakePoint("departureLng", "departureLat"), 4326)::geography,
  "destinationPoint" = ST_SetSRID(ST_MakePoint("destinationLng", "destinationLat"), 4326)::geography
WHERE "departurePoint" IS NULL OR "destinationPoint" IS NULL;

CREATE OR REPLACE FUNCTION "sync_trip_geography_points"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."departurePoint" := ST_SetSRID(ST_MakePoint(NEW."departureLng", NEW."departureLat"), 4326)::geography;
  NEW."destinationPoint" := ST_SetSRID(ST_MakePoint(NEW."destinationLng", NEW."destinationLat"), 4326)::geography;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_sync_trip_geography_points" ON "Trip";

CREATE TRIGGER "trg_sync_trip_geography_points"
BEFORE INSERT OR UPDATE OF "departureLat", "departureLng", "destinationLat", "destinationLng"
ON "Trip"
FOR EACH ROW
EXECUTE FUNCTION "sync_trip_geography_points"();

CREATE INDEX IF NOT EXISTS "Trip_departurePoint_gist_idx"
  ON "Trip" USING GIST ("departurePoint");

CREATE INDEX IF NOT EXISTS "Trip_destinationPoint_gist_idx"
  ON "Trip" USING GIST ("destinationPoint");
