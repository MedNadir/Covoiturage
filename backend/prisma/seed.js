const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcrypt');
const { PrismaClient, Role } = require('@prisma/client');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();
const DEV_PASSWORD = 'Admin123!';
const BCRYPT_SALT_ROUNDS = 10;

function normalizeEmail(input) {
  if (typeof input !== 'string') return null;
  const value = input.trim().toLowerCase();
  return value || null;
}

async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

async function createDevUsers() {
  const devPasswordHash = await hashPassword(DEV_PASSWORD);

  const passenger = await prisma.user.upsert({
    where: { email: 'passager@example.com' },
    create: {
      email: 'passager@example.com',
      passwordHash: devPasswordHash,
      firstName: 'Alice',
      lastName: 'Passager',
      role: Role.PASSAGER,
      isDriverMode: false,
    },
    update: {
      passwordHash: devPasswordHash,
      firstName: 'Alice',
      lastName: 'Passager',
      role: Role.PASSAGER,
      isDriverMode: false,
    },
  });

  const driver = await prisma.user.upsert({
    where: { email: 'conducteur@example.com' },
    create: {
      email: 'conducteur@example.com',
      passwordHash: devPasswordHash,
      firstName: 'Bob',
      lastName: 'Conducteur',
      role: Role.CONDUCTEUR,
      isDriverMode: true,
    },
    update: {
      passwordHash: devPasswordHash,
      firstName: 'Bob',
      lastName: 'Conducteur',
      role: Role.CONDUCTEUR,
      isDriverMode: true,
    },
  });

  return { passenger, driver };
}

async function createAdminUser() {
  const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    console.warn(
      '[seed] Admin non configure: ADMIN_EMAIL/ADMIN_PASSWORD manquant.',
    );
    return null;
  }

  const adminPasswordHash = await hashPassword(adminPassword);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    create: {
      email: adminEmail,
      passwordHash: adminPasswordHash,
      firstName: 'Super',
      lastName: 'Admin',
      role: Role.ADMIN,
      isDriverMode: false,
    },
    update: {
      passwordHash: adminPasswordHash,
      firstName: 'Super',
      lastName: 'Admin',
      role: Role.ADMIN,
      isDriverMode: false,
    },
  });

  console.log('[seed] Admin cree:', admin.email);
  return admin;
}

async function main() {
  console.log('Starting seed...');

  // Full reset for local dev/demo consistency.
  await prisma.payment.deleteMany();
  await prisma.seatHold.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.userNotification.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.user.deleteMany();

  const { passenger, driver } = await createDevUsers();
  const admin = await createAdminUser();

  await prisma.trip.create({
    data: {
      departureLabel: 'Centre-ville',
      departureLat: 45.5017,
      departureLng: -73.5673,
      destinationLabel: 'Université',
      destinationLat: 45.5048,
      destinationLng: -73.5772,
      routeGeometry: {},
      departureTime: new Date(Date.now() + 1000 * 60 * 60 * 24),
      availableSeats: 3,
      totalSeats: 3,
      bookedSeats: 0,
      price: 5.0,
      driverId: driver.id,
    },
  });

  console.log(
    'Seed finished. Created passenger:',
    passenger.email,
    'and driver:',
    driver.email,
  );

  if (admin) {
    console.log('[seed] Admin disponible:', admin.email);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


