-- Migration: add price column to Trip
-- Ajoute une colonne price (double precision) avec valeur par défaut 0

ALTER TABLE "Trip"
ADD COLUMN IF NOT EXISTS "price" double precision NOT NULL DEFAULT 0;

