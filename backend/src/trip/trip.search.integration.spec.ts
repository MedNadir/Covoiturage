import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../app.module';
import { GeocodingService } from '../geocoding/geocoding.service';
import { PrismaService } from '../prisma/prisma.service';
import { TripService } from './trip.service';

describe('Trips search (integration)', () => {
  let app: INestApplication | null = null;
  let prisma: PrismaService | null = null;
  let tripService: TripService;
  let geocodingService: GeocodingService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);
    tripService = moduleFixture.get<TripService>(TripService);
    geocodingService = moduleFixture.get<GeocodingService>(GeocodingService);
  });

  beforeEach(async () => {
    await prisma.reservation.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await prisma.reservation.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
  });

  it('filtre par depart, arrivee, date, places et prix', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'search-driver@example.com',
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
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 8,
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
          price: 20,
          driverId: driver.id,
          status: 'ACTIVE',
        },
      ],
    });

    const rides = await tripService.findAll({
      from: 'orl',
      to: 'cite',
      date: '2030-05-10',
      seatsMin: 2,
      priceMax: 10,
      page: 1,
      limit: 20,
      sort: 'departure_asc',
    });

    expect(rides).toHaveLength(1);
    expect(rides[0].departureLabel).toBe('Orleans');
  });

  it('applique tri prix et pagination', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'search-pages@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    const baseDate = new Date('2030-06-01T08:00:00.000Z');
    for (let i = 0; i < 12; i += 1) {
      await prisma.trip.create({
        data: {
          departureLabel: `Depart ${i}`,
          departureLat: 45.5,
          departureLng: -75.6,
          destinationLabel: `Destination ${i}`,
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date(baseDate.getTime() + i * 60_000),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: i,
          driverId: driver.id,
          status: 'ACTIVE',
        },
      });
    }

    const page2 = await tripService.findAll({
      page: 2,
      limit: 5,
      sort: 'price_desc',
    });

    expect(page2).toHaveLength(5);
    expect(page2[0].price).toBe(6);
    expect(page2[4].price).toBe(2);
  });

  it('performance: recherche paginee <= 5s sur 300 trajets', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'search-perf@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    const rows = Array.from({ length: 300 }, (_, i) => ({
      departureLabel: `Orleans ${i}`,
      departureLat: 45.5,
      departureLng: -75.6,
      destinationLabel: `College ${i}`,
      destinationLat: 45.42,
      destinationLng: -75.62,
      routeGeometry: {},
      departureTime: new Date(1_901_000_000_000 + i * 60000),
      availableSeats: 1 + (i % 4),
      totalSeats: 4,
      bookedSeats: 0,
      price: i % 25,
      driverId: driver.id,
      status: 'ACTIVE' as const,
    }));

    await prisma.trip.createMany({ data: rows });

    const start = Date.now();
    const rides = await tripService.findAll({
      from: 'orl',
      to: 'college',
      seatsMin: 2,
      priceMax: 15,
      page: 1,
      limit: 50,
      sort: 'departure_asc',
    });
    const durationMs = Date.now() - start;

    expect(rides.length).toBeGreaterThan(0);
    expect(durationMs).toBeLessThan(5000);
  }, 10000);

  it('filtre driver/passenger via le parametre view', async () => {
    const driverA = await prisma.user.create({
      data: {
        email: 'view-driver@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });
    const driverB = await prisma.user.create({
      data: {
        email: 'view-passenger@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: [
        {
          departureLabel: 'A1',
          departureLat: 45.5,
          departureLng: -75.6,
          destinationLabel: 'B1',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-07-01T08:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 10,
          driverId: driverA.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'A2',
          departureLat: 45.5,
          departureLng: -75.6,
          destinationLabel: 'B2',
          destinationLat: 45.42,
          destinationLng: -75.62,
          routeGeometry: {},
          departureTime: new Date('2030-07-02T08:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 12,
          driverId: driverB.id,
          status: 'ACTIVE',
        },
      ],
    });

    const driverView = await tripService.findAll(
      { view: 'driver' },
      driverA.id,
    );
    expect(driverView).toHaveLength(1);
    expect(driverView[0].driver.id).toBe(driverA.id);

    const passengerView = await tripService.findAll(
      { view: 'passenger' },
      driverA.id,
    );
    expect(passengerView.every((trip) => trip.driver.id !== driverA.id)).toBe(
      true,
    );
  });

  it('pagine correctement une recherche texte au-dela de 500 trajets', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'search-overflow@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: Array.from({ length: 650 }, (_, index) => ({
        departureLabel: `Orleans ${index}`,
        departureLat: 45.5,
        departureLng: -75.6,
        destinationLabel: `College ${index}`,
        destinationLat: 45.42,
        destinationLng: -75.62,
        routeGeometry: {},
        departureTime: new Date(1_902_000_000_000 + index * 60000),
        availableSeats: 2,
        totalSeats: 4,
        bookedSeats: 0,
        price: 12,
        driverId: driver.id,
        status: 'ACTIVE',
      })),
    });

    const rides = await tripService.findAll({
      from: 'Orleans',
      to: 'College',
      page: 13,
      limit: 50,
      sort: 'departure_asc',
    });

    expect(rides).toHaveLength(50);
    expect(rides[0].departureLabel).toBe('Orleans 600');
    expect(rides[49].departureLabel).toBe('Orleans 649');
  });

  it('trouve un trajet avec un code postal geocode proche du depart', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'search-postal@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: [
        {
          departureLabel: 'College La Cite',
          departureLat: 45.4219,
          departureLng: -75.6088,
          destinationLabel: 'Ottawa Centre',
          destinationLat: 45.4215,
          destinationLng: -75.6972,
          routeGeometry: {},
          departureTime: new Date('2030-08-10T08:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 10,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Gatineau',
          departureLat: 45.55,
          departureLng: -75.85,
          destinationLabel: 'Ottawa Centre',
          destinationLat: 45.4215,
          destinationLng: -75.6972,
          routeGeometry: {},
          departureTime: new Date('2030-08-10T09:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 12,
          driverId: driver.id,
          status: 'ACTIVE',
        },
      ],
    });

    jest.spyOn(geocodingService, 'suggest').mockResolvedValueOnce([
      {
        label: 'K1K 4R5, Ottawa, Ontario, Canada',
        latitude: 45.4219,
        longitude: -75.6087,
      },
    ]);

    const rides = await tripService.findAll({
      from: 'K1K 4R5',
      page: 1,
      limit: 20,
      sort: 'departure_asc',
    });

    expect(rides).toHaveLength(1);
    expect(rides[0].departureLabel).toBe('College La Cite');
  });

  it('trouve un trajet avec une adresse geocodee proche de la destination', async () => {
    const driver = await prisma.user.create({
      data: {
        email: 'search-address@example.com',
        passwordHash: 'x',
        isDriverMode: true,
      },
    });

    await prisma.trip.createMany({
      data: [
        {
          departureLabel: 'Orleans',
          departureLat: 45.48,
          departureLng: -75.49,
          destinationLabel: 'College La Cite',
          destinationLat: 45.4219,
          destinationLng: -75.6088,
          routeGeometry: {},
          departureTime: new Date('2030-09-10T08:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 9,
          driverId: driver.id,
          status: 'ACTIVE',
        },
        {
          departureLabel: 'Orleans',
          departureLat: 45.48,
          departureLng: -75.49,
          destinationLabel: 'Downtown',
          destinationLat: 45.4215,
          destinationLng: -75.6972,
          routeGeometry: {},
          departureTime: new Date('2030-09-10T09:00:00.000Z'),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          price: 11,
          driverId: driver.id,
          status: 'ACTIVE',
        },
      ],
    });

    jest.spyOn(geocodingService, 'suggest').mockResolvedValueOnce([
      {
        label: '801 Aviation Parkway, Ottawa, Ontario, Canada',
        latitude: 45.4219,
        longitude: -75.6088,
      },
    ]);

    const rides = await tripService.findAll({
      to: '801 Aviation Parkway, Ottawa, ON',
      page: 1,
      limit: 20,
      sort: 'departure_asc',
    });

    expect(rides).toHaveLength(1);
    expect(rides[0].destinationLabel).toBe('College La Cite');
  });
});
