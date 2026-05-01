import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentStatus, ReservationStatus, SeatHoldStatus } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PaymentService } from '../src/payment/payment.service';
import { PaymentWebhookService } from '../src/payment/payment-webhook.service';
import { PaymentStripeClientService } from '../src/payment/services/payment-stripe-client.service';
import { PrismaService } from '../src/prisma/prisma.service';

const futureIso = (daysFromNow: number): string =>
  new Date(Date.now() + daysFromNow * 24 * 3600 * 1000).toISOString();

const extractAccessToken = (setCookieHeader: string[] | undefined): string => {
  const token = setCookieHeader
    ?.map((entry) => entry.split(';')[0])
    .find((entry) => entry.startsWith('access_token='));
  if (!token) {
    throw new Error('access_token cookie manquant');
  }
  return token.slice('access_token='.length);
};

type AuthUser = {
  id: string;
  token: string;
  email: string;
};

describe('Payment PR3 idempotency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let paymentService: PaymentService;
  let stripeClient: PaymentStripeClientService;
  let webhookService: PaymentWebhookService;

  const stripeMock = {
    paymentIntents: {
      create: jest.fn(),
      retrieve: jest.fn(),
      confirm: jest.fn(),
    },
    webhooks: {
      constructEvent: jest.fn(),
    },
  };

  const register = async (email: string): Promise<AuthUser> => {
    const password = 'Password123!';
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);

    const token = extractAccessToken(
      res.headers['set-cookie'] as unknown as string[],
    );
    return {
      id: (res.body as { user: { id: string } }).user.id,
      token,
      email,
    };
  };

  const enableDriverMode = async (token: string) => {
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/driver-mode')
      .set('Cookie', `access_token=${token}`)
      .send({ enabled: true })
      .expect(200);
  };

  const createTrip = async (driverToken: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${driverToken}`)
      .send({
        departureLabel: 'Campus A',
        departureLat: 45.4215,
        departureLng: -75.6972,
        destinationLabel: 'Campus B',
        destinationLat: 45.4312,
        destinationLng: -75.6089,
        routeGeometry: {},
        departureTime: futureIso(30),
        availableSeats: 3,
        price: 12,
      })
      .expect(201);

    return (res.body as { id: string }).id;
  };

  const createAcceptedReservation = async (
    tripId: string,
    passengerToken: string,
    driverToken: string,
  ) => {
    const reservationRes = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${tripId}`)
      .set('Cookie', `access_token=${passengerToken}`)
      .send({ seats: 1 })
      .expect(200);

    const reservationId = reservationRes.body.reservation.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/reservations/${reservationId}/accept`)
      .set('Cookie', `access_token=${driverToken}`)
      .expect(200);

    return reservationId;
  };

  beforeAll(async () => {
    process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_12345678901234567890';
    process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_12345678901234567890';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();

    prisma = app.get(PrismaService);
    paymentService = app.get(PaymentService);
    stripeClient = app.get(PaymentStripeClientService);
    webhookService = app.get(PaymentWebhookService);
    jest
      .spyOn(stripeClient, 'createPaymentIntent')
      .mockImplementation((...args) => stripeMock.paymentIntents.create(...args));
    jest
      .spyOn(stripeClient, 'retrievePaymentIntent')
      .mockImplementation((...args) =>
        stripeMock.paymentIntents.retrieve(...args),
      );
    jest
      .spyOn(stripeClient, 'updatePaymentIntentMetadata')
      .mockResolvedValue(undefined);
    jest.spyOn(stripeClient, 'safeCancelPaymentIntent').mockResolvedValue();
    (webhookService as unknown as { stripe: unknown }).stripe = {
      webhooks: stripeMock.webhooks,
    };
  }, 30000);

  beforeEach(async () => {
    jest.clearAllMocks();
    await prisma.stripeWebhookEvent.deleteMany({});
    await prisma.idempotencyRequest.deleteMany({});
    await prisma.payment.deleteMany({
      where: { paymentIntentId: { startsWith: 'pi_pr3_' } },
    });
    await prisma.seatHold.deleteMany({
      where: { paymentIntentId: { startsWith: 'pi_pr3_' } },
    });
  });

  afterAll(async () => {
    await prisma.stripeWebhookEvent.deleteMany({});
    await prisma.idempotencyRequest.deleteMany({});
    await prisma.seatHold.deleteMany({
      where: { paymentIntentId: { startsWith: 'pi_pr3_' } },
    });
    await prisma.payment.deleteMany({ where: { method: 'card' } });
    await prisma.reservation.deleteMany({});
    await prisma.trip.deleteMany({ where: { departureLabel: 'Campus A' } });
    await prisma.user.deleteMany({ where: { email: { contains: 'pr3-e2e-' } } });
    await app.close();
  });

  it('POST /payments/intents avec meme Idempotency-Key retourne le meme resultat', async () => {
    const driver = await register(`pr3-e2e-driver-${Date.now()}@example.com`);
    await enableDriverMode(driver.token);
    const tripId = await createTrip(driver.token);
    const passenger = await register(`pr3-e2e-passenger-${Date.now()}@example.com`);
    const reservationId = await createAcceptedReservation(
      tripId,
      passenger.token,
      driver.token,
    );

    const paymentIntentId = `pi_pr3_intent_${Date.now()}`;
    const clientSecret = `cs_pr3_intent_${Date.now()}`;
    stripeMock.paymentIntents.create.mockResolvedValue({
      id: paymentIntentId,
      client_secret: clientSecret,
    });

    const payload = { reservationId, method: 'card' };
    const idemKey = `idem-${Date.now()}-intent`;

    const first = await request(app.getHttpServer())
      .post('/api/v1/payments/intents')
      .set('Cookie', `access_token=${passenger.token}`)
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(200);

    const second = await request(app.getHttpServer())
      .post('/api/v1/payments/intents')
      .set('Cookie', `access_token=${passenger.token}`)
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(200);

    expect(first.body.paymentIntentId).toBe(paymentIntentId);
    expect(second.body.paymentIntentId).toBe(paymentIntentId);
    expect(second.body.paymentId).toBe(first.body.paymentId);
    expect(stripeMock.paymentIntents.create).toHaveBeenCalledTimes(1);

    const paymentCount = await prisma.payment.count({
      where: { paymentIntentId },
    });
    expect(paymentCount).toBe(1);
  }, 20000);

  it('webhook payment_intent.succeeded confirme la reservation et convertit le seat hold', async () => {
    const driver = await register(`pr3-e2e-driver-valid-${Date.now()}@example.com`);
    await enableDriverMode(driver.token);
    const tripId = await createTrip(driver.token);
    const passenger = await register(`pr3-e2e-passenger-valid-${Date.now()}@example.com`);
    const reservationId = await createAcceptedReservation(
      tripId,
      passenger.token,
      driver.token,
    );

    const paymentIntentId = `pi_pr3_valid_${Date.now()}`;
    const clientSecret = `cs_pr3_valid_${Date.now()}`;
    stripeMock.paymentIntents.create.mockResolvedValue({
      id: paymentIntentId,
      client_secret: clientSecret,
    });

    const intentRes = await request(app.getHttpServer())
      .post('/api/v1/payments/intents')
      .set('Cookie', `access_token=${passenger.token}`)
      .set('Idempotency-Key', `idem-${Date.now()}-valid`)
      .send({ reservationId, method: 'card' })
      .expect(200);

    const event = {
      id: `evt_pr3_valid_${Date.now()}`,
      type: 'payment_intent.succeeded',
      created: 1_710_000_500,
      data: {
        object: {
          id: paymentIntentId,
          status: 'succeeded',
          client_secret: clientSecret,
          last_payment_error: null,
        },
      },
    };

    stripeMock.webhooks.constructEvent.mockReturnValueOnce(event);
    await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('stripe-signature', 'sig_test')
      .send({})
      .expect(200);

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: intentRes.body.paymentId as string },
    });
    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
    });
    const hold = await prisma.seatHold.findUniqueOrThrow({
      where: { paymentIntentId },
    });

    expect(payment.status).toBe(PaymentStatus.succeeded);
    expect(reservation.status).toBe(ReservationStatus.CONFIRMED);
    expect(hold.status).toBe(SeatHoldStatus.converted);
  }, 25000);

  it('refuse la creation d intent sur reservation expiree avant appel Stripe', async () => {
    const driver = await register(`pr3-e2e-driver-exp-${Date.now()}@example.com`);
    await enableDriverMode(driver.token);
    const tripId = await createTrip(driver.token);
    const passenger = await register(`pr3-e2e-passenger-exp-${Date.now()}@example.com`);
    const reservationId = await createAcceptedReservation(
      tripId,
      passenger.token,
      driver.token,
    );

    await prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.EXPIRED, expiresAt: null },
    });

    await request(app.getHttpServer())
      .post('/api/v1/payments/intents')
      .set('Cookie', `access_token=${passenger.token}`)
      .set('Idempotency-Key', `idem-${Date.now()}-expired`)
      .send({ reservationId, method: 'card' })
      .expect(409);

    expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
  }, 20000);

  it('POST /reservations/:tripId avec meme key + payload different retourne 409', async () => {
    const driver = await register(`pr3-e2e-driver-b-${Date.now()}@example.com`);
    await enableDriverMode(driver.token);
    const tripId = await createTrip(driver.token);
    const passenger = await register(`pr3-e2e-passenger-b-${Date.now()}@example.com`);

    const idemKey = `idem-${Date.now()}-reservation`;

    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${tripId}`)
      .set('Cookie', `access_token=${passenger.token}`)
      .set('Idempotency-Key', idemKey)
      .send({ seats: 1 })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${tripId}`)
      .set('Cookie', `access_token=${passenger.token}`)
      .set('Idempotency-Key', idemKey)
      .send({ seats: 2 })
      .expect(409);

    const reservations = await prisma.reservation.count({
      where: { passengerId: passenger.id, tripId },
    });
    expect(reservations).toBe(1);
  }, 20000);

  it('POST /payments/webhook ignore replay et protege contre evenement hors ordre', async () => {
    const driver = await register(`pr3-e2e-driver-c-${Date.now()}@example.com`);
    await enableDriverMode(driver.token);
    const tripId = await createTrip(driver.token);
    const passenger = await register(`pr3-e2e-passenger-c-${Date.now()}@example.com`);
    const reservationId = await createAcceptedReservation(
      tripId,
      passenger.token,
      driver.token,
    );
    const paymentIntentId = `pi_pr3_webhook_${Date.now()}`;
    const clientSecret = `cs_pr3_webhook_${Date.now()}`;

    const payment = await prisma.payment.create({
      data: {
        paymentIntentId,
        payerId: passenger.id,
        tripId,
        amount: 1200,
        currency: 'cad',
        seats: 1,
        method: 'card',
        status: 'pending',
        clientSecret,
        reservationId,
      },
    });

    stripeMock.paymentIntents.retrieve.mockResolvedValue({ status: 'succeeded' });

    const succeededEvent = {
      id: `evt_pr3_${Date.now()}_1`,
      type: 'payment_intent.succeeded',
      created: 200,
      data: {
        object: {
          id: paymentIntentId,
          status: 'succeeded',
          client_secret: clientSecret,
          last_payment_error: null,
        },
      },
    };

    stripeMock.webhooks.constructEvent.mockReturnValueOnce(succeededEvent);
    await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('stripe-signature', 'sig_test')
      .send({})
      .expect(200);

    stripeMock.webhooks.constructEvent.mockReturnValueOnce(succeededEvent);
    const replay = await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('stripe-signature', 'sig_test')
      .send({})
      .expect(200);

    expect(replay.body.noOp).toBe(true);
    const duplicatedReceiptCount = await prisma.stripeWebhookEvent.count({
      where: { stripeEventId: succeededEvent.id },
    });
    expect(duplicatedReceiptCount).toBe(1);

    const failedOlderEvent = {
      id: `evt_pr3_${Date.now()}_2`,
      type: 'payment_intent.payment_failed',
      created: 100,
      data: {
        object: {
          id: paymentIntentId,
          status: 'requires_payment_method',
          client_secret: clientSecret,
          last_payment_error: { message: 'card_declined' },
        },
      },
    };

    stripeMock.webhooks.constructEvent.mockReturnValueOnce(failedOlderEvent);
    await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('stripe-signature', 'sig_test')
      .send({})
      .expect(200);

    const persistedPayment = await prisma.payment.findUniqueOrThrow({
      where: { id: payment.id },
    });

    expect(persistedPayment.status).toBe('succeeded');
    expect(persistedPayment.reservationId).toBeTruthy();

    const webhookRows = await prisma.stripeWebhookEvent.findMany({
      where: { paymentIntentId },
      orderBy: { createdAt: 'asc' },
    });

    expect(webhookRows).toHaveLength(2);
    expect(webhookRows[0].stripeEventId).toBe(succeededEvent.id);
    expect(webhookRows[1].stripeEventId).toBe(failedOlderEvent.id);

    const reservations = await prisma.reservation.count({
      where: { passengerId: passenger.id, tripId },
    });
    expect(reservations).toBe(1);
  }, 25000);

  it('webhook succeeded avec seat hold expire ne confirme pas la reservation', async () => {
    const driver = await register(`pr3-e2e-driver-hold-${Date.now()}@example.com`);
    await enableDriverMode(driver.token);
    const tripId = await createTrip(driver.token);
    const passenger = await register(`pr3-e2e-passenger-hold-${Date.now()}@example.com`);
    const reservationId = await createAcceptedReservation(
      tripId,
      passenger.token,
      driver.token,
    );

    const paymentIntentId = `pi_pr3_hold_${Date.now()}`;
    const clientSecret = `cs_pr3_hold_${Date.now()}`;
    stripeMock.paymentIntents.create.mockResolvedValue({
      id: paymentIntentId,
      client_secret: clientSecret,
    });

    const intentRes = await request(app.getHttpServer())
      .post('/api/v1/payments/intents')
      .set('Cookie', `access_token=${passenger.token}`)
      .set('Idempotency-Key', `idem-${Date.now()}-hold`)
      .send({ reservationId, method: 'card' })
      .expect(200);

    await prisma.seatHold.update({
      where: { paymentIntentId },
      data: {
        status: SeatHoldStatus.active,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const event = {
      id: `evt_pr3_hold_${Date.now()}`,
      type: 'payment_intent.succeeded',
      created: 1_710_000_700,
      data: {
        object: {
          id: paymentIntentId,
          status: 'succeeded',
          client_secret: clientSecret,
          last_payment_error: null,
        },
      },
    };

    stripeMock.webhooks.constructEvent.mockReturnValueOnce(event);
    await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('stripe-signature', 'sig_test')
      .send({})
      .expect(200);

    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
      select: { status: true },
    });
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: intentRes.body.paymentId as string },
      select: { status: true, failureReason: true },
    });

    expect(reservation.status).not.toBe(ReservationStatus.CONFIRMED);
    expect(payment.status).toBe(PaymentStatus.succeeded);
    expect(payment.failureReason).not.toBe('auto_refund_invalid_payment');
  }, 25000);
});

