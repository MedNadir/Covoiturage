import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 *
 */
describe('testeBackend - workflows trajets et reservations', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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

  async function registerUser(isDriverMode = false) {
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const email = `test-${unique}@example.com`;
    const registerRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email,
        password: 'password123',
        firstName: 'Test',
        lastName: 'User',
      })
      .expect(201);

    const cookie = registerRes.headers['set-cookie'];
    if (!cookie) {
      throw new Error("Cookie d'authentification absent");
    }

    if (isDriverMode) {
      await request(app.getHttpServer())
        .patch('/users/me/driver-mode')
        .set('Cookie', cookie)
        .send({ enabled: true })
        .expect(200);
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new Error('Utilisateur introuvable apres inscription');
    }

    return { user, cookie };
  }

  it(
    'couvre la creation, la modification, la recherche, le matching et la suppression de trajet',
    async () => {
      const driver = await registerUser(true);

      const createRes = await request(app.getHttpServer())
        .post('/trips')
        .set('Cookie', driver.cookie)
        .send({
          departureLabel: 'Ottawa',
          departureLat: 45.4215,
          departureLng: -75.6972,
          destinationLabel: 'Montreal',
          destinationLat: 45.5017,
          destinationLng: -73.5673,
          departureTime: '2030-05-10T08:00:00.000Z',
          availableSeats: 3,
          totalSeats: 3,
          price: 20,
        })
        .expect(201);

      const tripId = createRes.body.id as string;
      expect(tripId).toBeDefined();

      await request(app.getHttpServer())
        .patch(`/trips/${tripId}`)
        .set('Cookie', driver.cookie)
        .send({ departureLabel: 'Hull', availableSeats: 2, price: 18 })
        .expect(200);

      const searchRes = await request(app.getHttpServer())
        .get('/trips?from=Hull&to=Montreal&page=1&limit=10')
        .set('Cookie', driver.cookie)
        .expect(200);

      expect(Array.isArray(searchRes.body)).toBe(true);
      expect(searchRes.body.some((trip: { id: string }) => trip.id === tripId)).toBe(true);

      const matchingRes = await request(app.getHttpServer())
        .get('/trips/matching?from=Hull&to=Montreal&page=1&limit=10')
        .set('Cookie', driver.cookie)
        .expect(200);

      expect(Array.isArray(matchingRes.body)).toBe(true);
      expect(matchingRes.body[0]).toHaveProperty('matchScore');

      await request(app.getHttpServer())
        .delete(`/trips/${tripId}`)
        .set('Cookie', driver.cookie)
        .expect(204);
    },
  );

  it(
    'couvre la demande de reservation, l acceptation et le refus',
    async () => {
      const driver = await registerUser(true);
      const passengerA = await registerUser(false);
      const passengerB = await registerUser(false);

      const trip = await prisma.trip.create({
        data: {
          departureLabel: 'A',
          departureLat: 45.4,
          departureLng: -75.7,
          destinationLabel: 'B',
          destinationLat: 45.5,
          destinationLng: -75.6,
          routeGeometry: {},
          departureTime: new Date('2030-06-15T08:00:00.000Z'),
          availableSeats: 2,
          totalSeats: 2,
          bookedSeats: 0,
          price: 15,
          status: 'ACTIVE',
          driverId: driver.user.id,
        },
      });

      const reservationA = await request(app.getHttpServer())
        .post(`/reservations/${trip.id}`)
        .set('Cookie', passengerA.cookie)
        .send({ seats: 1 })
        .expect(200);

      expect(reservationA.body?.reservation?.id).toBeDefined();
      expect(reservationA.body?.reservation?.status).toBe('PENDING');
      expect(reservationA.body?.reservation?.paymentStatus).toBe('UNPAID');
      expect(reservationA.body?.nextAction).toBe('WAIT');

      const reservationB = await request(app.getHttpServer())
        .post(`/reservations/${trip.id}`)
        .set('Cookie', passengerB.cookie)
        .send({ seats: 1 })
        .expect(200);

      expect(reservationB.body?.reservation?.id).toBeDefined();
      expect(reservationB.body?.reservation?.status).toBe('PENDING');
      expect(reservationB.body?.reservation?.paymentStatus).toBe('UNPAID');
      expect(reservationB.body?.nextAction).toBe('WAIT');

      const pendingForDriver = await request(app.getHttpServer())
        .get('/reservations/driver/pending')
        .set('Cookie', driver.cookie)
        .expect(200);

      expect(Array.isArray(pendingForDriver.body)).toBe(true);
      expect(pendingForDriver.body).toHaveLength(2);

      const accepted = await request(app.getHttpServer())
        .patch(`/reservations/${reservationA.body.reservation.id}/accept`)
        .set('Cookie', driver.cookie)
        .expect(200);

      expect(accepted.body.status).toBe('ACCEPTED_PAYMENT_PENDING');

      const rejected = await request(app.getHttpServer())
        .patch(`/reservations/${reservationB.body.reservation.id}/reject`)
        .set('Cookie', driver.cookie)
        .expect(200);

      expect(rejected.body.status).toBe('REJECTED');

      const remainingSeats = await request(app.getHttpServer())
        .get(`/reservations/${trip.id}/seats`)
        .set('Cookie', driver.cookie)
        .expect(200);

      expect(remainingSeats.body.remainingSeats).toBe(1);
    },
  );
});

