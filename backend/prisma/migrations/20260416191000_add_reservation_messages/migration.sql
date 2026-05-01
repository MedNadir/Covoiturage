-- CreateTable
CREATE TABLE "ReservationMessage" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReservationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReservationMessage_reservationId_createdAt_idx" ON "ReservationMessage"("reservationId", "createdAt");

-- CreateIndex
CREATE INDEX "ReservationMessage_senderId_createdAt_idx" ON "ReservationMessage"("senderId", "createdAt");

-- AddForeignKey
ALTER TABLE "ReservationMessage" ADD CONSTRAINT "ReservationMessage_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationMessage" ADD CONSTRAINT "ReservationMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
