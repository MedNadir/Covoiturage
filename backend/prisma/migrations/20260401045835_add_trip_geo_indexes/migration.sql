-- CreateIndex
CREATE INDEX "Trip_status_departureLat_departureLng_idx" ON "Trip"("status", "departureLat", "departureLng");

-- CreateIndex
CREATE INDEX "Trip_status_destinationLat_destinationLng_idx" ON "Trip"("status", "destinationLat", "destinationLng");
