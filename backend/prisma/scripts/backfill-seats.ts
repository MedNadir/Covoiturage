import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const SEAT_CONSUMING_STATUSES = [
  'ACCEPTED',
  'ACCEPTED_PAYMENT_PENDING',
  'CONFIRMED',
] as const;

async function backfill(batchSize = 100) {
  console.log('Starting backfill of bookedSeats and totalSeats...');

  let offset = 0;
  while (true) {
    const trips = await prisma.trip.findMany({
      skip: offset,
      take: batchSize,
      select: { id: true, availableSeats: true },
      orderBy: { id: 'asc' },
    });

    if (trips.length === 0) break;

    for (const trip of trips) {
      // Sum seat-consuming reservations (legacy ACCEPTED inclus).
      const agg = await prisma.reservation.aggregate({
        where: {
          tripId: trip.id,
          status: { in: [...SEAT_CONSUMING_STATUSES] },
        },
        _sum: { seatsReserved: true },
      });

      const consumedSeats = agg._sum?.seatsReserved ?? 0;
      const totalSeats = (trip.availableSeats ?? 0) + consumedSeats;

      // Update trip in a transaction to avoid race with app (should run in maintenance)
      await prisma.$transaction(async (tx) => {
        // Use a parameterized raw SQL update to avoid TypeScript type mismatch with generated Prisma types
        await tx.$executeRaw`
          UPDATE "Trip"
          SET "bookedSeats" = ${consumedSeats}, "totalSeats" = ${totalSeats}
          WHERE id = ${trip.id}
        `;
      });

      console.log(`Backfilled trip ${trip.id}: totalSeats=${totalSeats}, bookedSeats=${consumedSeats}`);
    }

    offset += trips.length;
  }

  console.log('Backfill completed');
}

backfill().catch((e) => {
  console.error(e);
  process.exit(1);
}).finally(() => prisma.$disconnect());

