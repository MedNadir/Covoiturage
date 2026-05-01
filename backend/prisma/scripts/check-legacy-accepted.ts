import { PrismaClient, ReservationStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const total = await prisma.reservation.count({
    where: { status: ReservationStatus.ACCEPTED },
  });

  console.log(`LEGACY_ACCEPTED_COUNT=${total}`);

  if (total === 0) {
    console.log('OK: aucune reservation legacy ACCEPTED detectee.');
    return;
  }

  const samples = await prisma.reservation.findMany({
    where: { status: ReservationStatus.ACCEPTED },
    select: {
      id: true,
      tripId: true,
      passengerId: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  console.log('SAMPLES_START');
  for (const row of samples) {
    console.log(
      `${row.id} trip=${row.tripId} passenger=${row.passengerId} createdAt=${row.createdAt.toISOString()}`,
    );
  }
  console.log('SAMPLES_END');
  process.exitCode = 2;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

