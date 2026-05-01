import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { JwtAuthGuard } from '../src/core/guards/jwt-auth.guard';

const futureDate = (daysFromNow: number): Date =>
  new Date(Date.now() + daysFromNow * 24 * 3600 * 1000);

class MockAuthGuard {
  canActivate(context) {
    const req = context.switchToHttp().getRequest();
    const auth = req.headers?.authorization as string | undefined;
    if (auth && auth.startsWith('Bearer test-')) {
      req.user = { sub: auth.replace('Bearer test-', '') };
    } else {
      req.user = { sub: 'test-user' };
    }
    return true;
  }
}

describe('Reservations (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(new MockAuthGuard())
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await prisma.reservation.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.user.deleteMany();
  });

  it('creates PENDING reservation then driver accepts', async () => {
    const driver = await prisma.user.create({
      data: { email: 'd1@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'p1@example.com', passwordHash: 'x' },
    });

    const trip = await prisma.trip.create({
      data: {
        departureLabel: 'A',
        departureLat: 0,
        departureLng: 0,
        destinationLabel: 'B',
        destinationLat: 0,
        destinationLng: 0,
        routeGeometry: {},
        departureTime: futureDate(30),
        availableSeats: 3,
        totalSeats: 3,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const created = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${passenger.id}`)
      .send({ seats: 1 })
      .expect(200);

    expect(created.body?.reservation?.id).toBeDefined();
    expect(created.body?.reservation?.status).toBe('PENDING');
    expect(created.body?.reservation?.paymentStatus).toBe('UNPAID');
    expect(created.body?.nextAction).toBe('WAIT');

    await request(app.getHttpServer())
      .patch(`/reservations/${created.body.reservation.id}/accept`)
      .set('Authorization', `Bearer test-${driver.id}`)
      .expect(200);

    const dbReservation = await prisma.reservation.findUnique({
      where: { id: created.body.reservation.id },
    });
    expect(dbReservation?.status).toBe('ACCEPTED_PAYMENT_PENDING');
  });

  it('rejects request by driver without changing booked seats', async () => {
    const driver = await prisma.user.create({
      data: { email: 'd2@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'p2@example.com', passwordHash: 'x' },
    });

    const trip = await prisma.trip.create({
      data: {
        departureLabel: 'A',
        departureLat: 0,
        departureLng: 0,
        destinationLabel: 'B',
        destinationLat: 0,
        destinationLng: 0,
        routeGeometry: {},
        departureTime: futureDate(30),
        availableSeats: 2,
        totalSeats: 2,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const created = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${passenger.id}`)
      .send({ seats: 1 })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/reservations/${created.body.reservation.id}/reject`)
      .set('Authorization', `Bearer test-${driver.id}`)
      .expect(200);

    const dbTrip = await prisma.trip.findUnique({ where: { id: trip.id } });
    expect(dbTrip?.bookedSeats).toBe(0);
  });

  it('returns 409 when accepting without enough seats', async () => {
    const driver = await prisma.user.create({
      data: { email: 'd3@example.com', passwordHash: 'x' },
    });
    const p1 = await prisma.user.create({
      data: { email: 'p3a@example.com', passwordHash: 'x' },
    });
    const p2 = await prisma.user.create({
      data: { email: 'p3b@example.com', passwordHash: 'x' },
    });

    const trip = await prisma.trip.create({
      data: {
        departureLabel: 'A',
        departureLat: 0,
        departureLng: 0,
        destinationLabel: 'B',
        destinationLat: 0,
        destinationLng: 0,
        routeGeometry: {},
        departureTime: futureDate(30),
        availableSeats: 1,
        totalSeats: 1,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const r1 = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${p1.id}`)
      .send({ seats: 1 })
      .expect(200);

    const r2 = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${p2.id}`)
      .send({ seats: 1 })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/reservations/${r1.body.reservation.id}/accept`)
      .set('Authorization', `Bearer test-${driver.id}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/reservations/${r2.body.reservation.id}/accept`)
      .set('Authorization', `Bearer test-${driver.id}`)
      .expect(409);
  });

  it('reuses existing reservation workflow for same passenger/trip', async () => {
    const driver = await prisma.user.create({
      data: { email: 'd4@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'p4@example.com', passwordHash: 'x' },
    });

    const trip = await prisma.trip.create({
      data: {
        departureLabel: 'A',
        departureLat: 0,
        departureLng: 0,
        destinationLabel: 'B',
        destinationLat: 0,
        destinationLng: 0,
        routeGeometry: {},
        departureTime: futureDate(30),
        availableSeats: 3,
        totalSeats: 3,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const first = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${passenger.id}`)
      .send({ seats: 1 })
      .expect(200);

    const second = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${passenger.id}`)
      .send({ seats: 1 })
      .expect(200);

    expect(first.body?.reservation?.id).toBeDefined();
    expect(second.body?.reservation?.id).toBe(first.body.reservation.id);
    expect(second.body?.reservation?.status).toBe('PENDING');
    expect(second.body?.reservation?.paymentStatus).toBe('UNPAID');

    const count = await prisma.reservation.count({
      where: {
        passengerId: passenger.id,
        tripId: trip.id,
      },
    });
    expect(count).toBe(1);
  });

  it('returns same workflow response for same idempotency-key and payload', async () => {
    const driver = await prisma.user.create({
      data: { email: 'd5@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'p5@example.com', passwordHash: 'x' },
    });

    const trip = await prisma.trip.create({
      data: {
        departureLabel: 'A',
        departureLat: 0,
        departureLng: 0,
        destinationLabel: 'B',
        destinationLat: 0,
        destinationLng: 0,
        routeGeometry: {},
        departureTime: futureDate(30),
        availableSeats: 3,
        totalSeats: 3,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const idemKey = 'idem-reservation-integration-1';

    const first = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${passenger.id}`)
      .set('Idempotency-Key', idemKey)
      .send({ seats: 1 })
      .expect(200);

    const second = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Authorization', `Bearer test-${passenger.id}`)
      .set('Idempotency-Key', idemKey)
      .send({ seats: 1 })
      .expect(200);

    expect(second.body?.reservation?.id).toBe(first.body?.reservation?.id);
    expect(second.body?.reservation?.status).toBe('PENDING');
    expect(second.body?.reservation?.paymentStatus).toBe('UNPAID');

    const count = await prisma.reservation.count({
      where: {
        passengerId: passenger.id,
        tripId: trip.id,
      },
    });
    expect(count).toBe(1);
  });
});
