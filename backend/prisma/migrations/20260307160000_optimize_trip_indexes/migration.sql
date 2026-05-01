-- CreateIndex
CREATE INDEX "Trip_status_departureTime_idx" ON "Trip"("status", "departureTime");

-- CreateIndex
CREATE INDEX "Trip_driverId_status_idx" ON "Trip"("driverId", "status");

