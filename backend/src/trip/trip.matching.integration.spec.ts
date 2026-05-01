import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { TripService } from './trip.service';

describe('Trips matching (integration)', () => {
  let app: INestApplication | null = null;
  let prisma: PrismaService | null = null;
  let tripService: TripService | null = null;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = moduleFixture.get(PrismaService);
    tripService = moduleFixture.get(TripService);
  });

  beforeEach(async () => {
    if (!prisma) {
      return;
    }

    await prisma.reservation.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(async () => {
    if (!prisma) {
      return;
    }

    await prisma.reservation.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
  });

  it('retourne les trajets les plus pertinents par score de matching', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'matching-driver@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: [
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-05-10T08:00:00.000Z'),
          availableSeats: 4,
          totalSeats: 4,
          bookedSeats: 0,
          price: 8,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Ottawa Centre',
          departureLat: 45.41,
          departureLng: -75.69,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-05-10T08:30:00.000Z'),
          availableSeats: 2,
          totalSeats: 2,
          bookedSeats: 0,
          price: 7,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Gatineau',
          departureLat: 45.48,
          departureLng: -75.7,
          destinationLabel: 'Downtown',
          destinationLat: 45.41,
          destinationLng: -75.69,
          routeGeometry: {},
          departureTime: new Date('2030-05-10T09:00:00.000Z'),
          availableSeats: 1,
          totalSeats: 1,
          bookedSeats: 0,
          price: 12,
          driverId: driver.id,
          status: 'ACTIVE',
        },
      ],
    });

    const matches = await tripService!.findMatches({
      from: 'Orleans',
      to: 'La Cite',
      date: '2030-05-10',
      seatsMin: 2,
      limit: 10,
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].departureLabel).toBe('Orleans');
    expect(matches[0].destinationLabel).toBe('College La Cite');
    expect(matches[0].matchScore).toBeGreaterThanOrEqual(90);
    expect(matches[0].matchBreakdown.departure).toBeGreaterThanOrEqual(34);
    expect(matches[0].matchBreakdown.destination).toBeGreaterThanOrEqual(30);
  });

  it('exclut les trajets qui n ont pas assez de places', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'matching-seats@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: [
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-06-10T08:00:00.000Z'),
          availableSeats: 1,
          totalSeats: 1,
          bookedSeats: 0,
          price: 8,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-06-10T08:15:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 9,
          driverId: driver.id,
          status: 'ACTIVE',
        },
      ],
    });

    const matches = await tripService!.findMatches({
      from: 'Orleans',
      to: 'La Cite',
      date: '2030-06-10',
      seatsMin: 2,
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].availableSeats).toBe(3);
  });

  it('exclut les trajets annules et ceux hors date demandee', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'matching-date@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: [
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-07-10T08:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 8,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-07-11T08:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 8,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-07-10T09:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 8,
          driverId: driver.id,
          status: 'CANCELLED',
        },
      ],
    });

    const matches = await tripService!.findMatches({
      from: 'Orleans',
      to: 'La Cite',
      date: '2030-07-10',
      seatsMin: 1,
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].status).toBe('ACTIVE');
    expect(matches[0].departureTime.toISOString()).toBe(
      '2030-07-10T08:00:00.000Z',
    );
  });

  it('departage les scores egaux par heure puis par prix', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'matching-tiebreak@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: [
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-08-10T08:00:00.000Z'),
          availableSeats: 2,
          totalSeats: 2,
          bookedSeats: 0,
          price: 9,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-08-10T08:00:00.000Z'),
          availableSeats: 2,
          totalSeats: 2,
          bookedSeats: 0,
          price: 7,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Orleans',
          departureLat: 45.5,
          departureLng: -75.4,
          destinationLabel: 'College La Cite',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-08-10T07:30:00.000Z'),
          availableSeats: 2,
          totalSeats: 2,
          bookedSeats: 0,
          price: 12,
          driverId: driver.id,
          status: 'ACTIVE',
        },
      ],
    });

    const matches = await tripService!.findMatches({
      from: 'Orleans',
      to: 'La Cite',
      date: '2030-08-10',
      seatsMin: 2,
    });

    expect(matches).toHaveLength(3);
    expect(matches[0].departureTime.toISOString()).toBe(
      '2030-08-10T07:30:00.000Z',
    );
    expect(matches[1].price).toBe(7);
    expect(matches[2].price).toBe(9);
  });
});
