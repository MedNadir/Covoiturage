import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

const futureDate = (daysFromNow: number): Date =>
  new Date(Date.now() + daysFromNow * 24 * 3600 * 1000);

describe('Reservations (e2e)', () => {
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

  it('passenger creates reservation request and driver accepts', async () => {
    const unique = Date.now();
    const driverEmail = `e2e-driver-${unique}@example.com`;
    const passengerEmail = `e2e-passenger-${unique}@example.com`;

    const driverRegister = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: driverEmail,
        password: 'password123',
        firstName: 'Driver',
        lastName: 'Test',
      })
      .expect(201);
    const driverCookie = driverRegister.headers['set-cookie'];

    const passengerRegister = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: passengerEmail,
        password: 'password123',
        firstName: 'Passenger',
        lastName: 'Test',
      })
      .expect(201);
    const passengerCookie = passengerRegister.headers['set-cookie'];

    const driver = await prisma.user.findUnique({
      where: { email: driverEmail },
    });
    const passenger = await prisma.user.findUnique({
      where: { email: passengerEmail },
    });
    if (!driver || !passenger) {
      throw new Error('Users not created from register flow');
    }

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

    const createRes = await request(app.getHttpServer())
      .post(`/reservations/${trip.id}`)
      .set('Cookie', passengerCookie)
      .send({ seats: 1 })
      .expect(200);

    expect(createRes.body?.reservation?.id).toBeDefined();
    expect(createRes.body?.reservation?.status).toBe('PENDING');
    expect(createRes.body?.reservation?.paymentStatus).toBe('UNPAID');
    expect(createRes.body?.nextAction).toBe('WAIT');

    await request(app.getHttpServer())
      .patch(`/reservations/${createRes.body.reservation.id}/accept`)
      .set('Cookie', driverCookie)
      .expect(200);
  });
});
