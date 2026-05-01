import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../core/guards/jwt-auth.guard';
import { ReservationService } from './reservation.service';
import { PaymentService } from '../payment/payment.service';
import { PaymentStripeClientService } from '../payment/services/payment-stripe-client.service';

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

describe('Reservations (integration service)', () => {
  let app: INestApplication | null = null;
  let prisma: PrismaService | null = null;
  let reservationService: ReservationService;
  let paymentService: PaymentService;
  let paymentStripeClientService: PaymentStripeClientService;

  beforeAll(async () => {
    process.env.AUTO_REFUND_ORPHANED_PAYMENTS = 'true';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(new MockAuthGuard())
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();

    // Override the validated config flag so the orphan-refund pipeline runs
    // end-to-end here (default is false in env.validation; flag-off path is
    // covered by unit tests).
    const configService = moduleFixture.get<ConfigService>(ConfigService);
    const originalGet = configService.get.bind(configService);
    jest
      .spyOn(configService, 'get')
      .mockImplementation((key: string, defaultValue?: unknown) =>
        key === 'AUTO_REFUND_ORPHANED_PAYMENTS'
          ? true
          : originalGet(key, defaultValue as never),
      );

    prisma = moduleFixture.get<PrismaService>(PrismaService);
    reservationService =
      moduleFixture.get<ReservationService>(ReservationService);
    paymentService = moduleFixture.get<PaymentService>(PaymentService);
    paymentStripeClientService = moduleFixture.get<PaymentStripeClientService>(
      PaymentStripeClientService,
    );
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
    delete process.env.AUTO_REFUND_ORPHANED_PAYMENTS;
  });

  beforeEach(async () => {
    await prisma.stripeWebhookEvent.deleteMany();
    await prisma.idempotencyRequest.deleteMany();
    await prisma.seatHold.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.reservation.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(async () => {
    await prisma.stripeWebhookEvent.deleteMany();
    await prisma.idempotencyRequest.deleteMany();
    await prisma.seatHold.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.reservation.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.user.deleteMany();
  });

  it('create -> accept -> cancel keeps bookedSeats unchanged until payment confirmation', async () => {
    const driver = await prisma.user.create({
      data: { email: 'svc-d1@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'svc-p1@example.com', passwordHash: 'x' },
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
        departureTime: new Date(),
        availableSeats: 2,
        totalSeats: 2,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const pending = await reservationService.createReservation(
      passenger.id,
      trip.id,
      1,
    );
    expect(pending.status).toBe('PENDING');

    await reservationService.acceptReservation(pending.id, driver.id);

    let dbTrip = await prisma.trip.findUnique({ where: { id: trip.id } });
    expect(dbTrip?.bookedSeats).toBe(0);

    await reservationService.cancelReservation(pending.id, passenger.id);

    dbTrip = await prisma.trip.findUnique({ where: { id: trip.id } });
    expect(dbTrip?.bookedSeats).toBe(0);
  }, 20000);

  it('late payment after expiration does not confirm reservation', async () => {
    const driver = await prisma.user.create({
      data: { email: 'svc-d2@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'svc-p2@example.com', passwordHash: 'x' },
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
        departureTime: new Date(),
        availableSeats: 2,
        totalSeats: 2,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const pending = await reservationService.createReservation(
      passenger.id,
      trip.id,
      1,
    );
    await reservationService.acceptReservation(pending.id, driver.id);

    await prisma.reservation.update({
      where: { id: pending.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    await reservationService.expireAcceptedReservations(new Date());

    const payment = await prisma.payment.create({
      data: {
        provider: 'stripe',
        status: 'succeeded',
        method: 'card',
        amount: 1500,
        currency: 'cad',
        seats: 1,
        paymentIntentId: 'pi_late_expired_1',
        payerId: passenger.id,
        tripId: trip.id,
        reservationId: pending.id,
      },
    });

    const refundSpy = jest
      .spyOn(paymentStripeClientService, 'createRefund')
      .mockResolvedValue({ id: 're_late_expired_1' } as any);

    await (paymentService as any).ensureReservationForPayment(payment.id);

    const reservationAfter = await prisma.reservation.findUnique({
      where: { id: pending.id },
      select: { status: true },
    });
    const paymentAfter = await prisma.payment.findUnique({
      where: { id: payment.id },
      select: { status: true },
    });

    expect(reservationAfter?.status).toBe('EXPIRED');
    expect(paymentAfter?.status).toBe('refunded');
    expect(refundSpy).toHaveBeenCalledTimes(1);
    refundSpy.mockRestore();
  }, 20000);

  it('payment after expiresAt is rejected by backend webhook confirmation guard', async () => {
    const driver = await prisma.user.create({
      data: { email: 'svc-d3@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'svc-p3@example.com', passwordHash: 'x' },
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
        departureTime: new Date(),
        availableSeats: 2,
        totalSeats: 2,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const pending = await reservationService.createReservation(
      passenger.id,
      trip.id,
      1,
    );
    await reservationService.acceptReservation(pending.id, driver.id);

    await prisma.reservation.update({
      where: { id: pending.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const payment = await prisma.payment.create({
      data: {
        provider: 'stripe',
        status: 'succeeded',
        method: 'card',
        amount: 1500,
        currency: 'cad',
        seats: 1,
        paymentIntentId: 'pi_late_expires_at_1',
        payerId: passenger.id,
        tripId: trip.id,
        reservationId: pending.id,
      },
    });

    const refundSpy = jest
      .spyOn(paymentStripeClientService, 'createRefund')
      .mockResolvedValue({ id: 're_late_expires_at_1' } as any);

    await (paymentService as any).ensureReservationForPayment(payment.id);

    const reservationAfter = await prisma.reservation.findUnique({
      where: { id: pending.id },
      select: { status: true, expiresAt: true },
    });
    const paymentAfter = await prisma.payment.findUnique({
      where: { id: payment.id },
      select: { status: true },
    });

    expect(reservationAfter?.status).toBe('EXPIRED');
    expect(reservationAfter?.expiresAt).toBeNull();
    expect(paymentAfter?.status).toBe('refunded');
    expect(refundSpy).toHaveBeenCalledTimes(1);
    refundSpy.mockRestore();
  }, 20000);

  it('createOrReuseReservationWorkflow returns the same reservation for identical idempotency key', async () => {
    const driver = await prisma.user.create({
      data: { email: 'svc-idem-driver@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'svc-idem-passenger@example.com', passwordHash: 'x' },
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
        departureTime: new Date(),
        availableSeats: 2,
        totalSeats: 2,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const idemKey = 'resv-idem-key-001';
    const first = await reservationService.createOrReuseReservationWorkflow(
      passenger.id,
      trip.id,
      1,
      { idempotencyKey: idemKey },
    );
    const second = await reservationService.createOrReuseReservationWorkflow(
      passenger.id,
      trip.id,
      1,
      { idempotencyKey: idemKey },
    );

    expect(first.reservation?.id).toBeTruthy();
    expect(second.reservation?.id).toBe(first.reservation?.id);
    expect(second.reservation?.status).toBe('PENDING');
    expect(second.reservation?.paymentStatus).toBe('UNPAID');

    const reservations = await prisma.reservation.findMany({
      where: { passengerId: passenger.id, tripId: trip.id },
    });
    expect(reservations).toHaveLength(1);
  }, 20000);

  it('reuses existing reservation instead of creating a duplicate request', async () => {
    const driver = await prisma.user.create({
      data: { email: 'svc-reuse-driver@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'svc-reuse-passenger@example.com', passwordHash: 'x' },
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
        departureTime: new Date(),
        availableSeats: 3,
        totalSeats: 3,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const first = await reservationService.createOrReuseReservationWorkflow(
      passenger.id,
      trip.id,
      1,
    );
    const second = await reservationService.createOrReuseReservationWorkflow(
      passenger.id,
      trip.id,
      2,
    );

    expect(second.reservation?.id).toBe(first.reservation?.id);

    const persisted = await prisma.reservation.findMany({
      where: { passengerId: passenger.id, tripId: trip.id },
      select: { id: true, seatsReserved: true },
    });
    expect(persisted).toHaveLength(1);
    expect(persisted[0].id).toBe(first.reservation?.id);
    expect(persisted[0].seatsReserved).toBe(1);
  }, 20000);

  it('confirmPayment remains a light reader when payment is already succeeded', async () => {
    const driver = await prisma.user.create({
      data: { email: 'svc-confirm-driver@example.com', passwordHash: 'x' },
    });
    const passenger = await prisma.user.create({
      data: { email: 'svc-confirm-passenger@example.com', passwordHash: 'x' },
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
        departureTime: new Date(),
        availableSeats: 2,
        totalSeats: 2,
        bookedSeats: 0,
        driverId: driver.id,
      },
    });

    const reservation = await reservationService.createReservation(
      passenger.id,
      trip.id,
      1,
    );
    await reservationService.acceptReservation(reservation.id, driver.id);

    const payment = await prisma.payment.create({
      data: {
        provider: 'stripe',
        status: 'succeeded',
        method: 'card',
        amount: 1500,
        currency: 'cad',
        seats: 1,
        paymentIntentId: 'pi_confirm_idempotent_1',
        payerId: passenger.id,
        tripId: trip.id,
        reservationId: reservation.id,
      },
    });

    const firstConfirm = await paymentService.confirmPayment(
      payment.id,
      passenger.id,
    );
    const secondConfirm = await paymentService.confirmPayment(
      payment.id,
      passenger.id,
    );

    expect(firstConfirm.payment.status).toBe('succeeded');
    expect(secondConfirm.payment.status).toBe('succeeded');

    const dbReservation = await prisma.reservation.findUnique({
      where: { id: reservation.id },
      select: { status: true },
    });
    const dbTrip = await prisma.trip.findUnique({
      where: { id: trip.id },
      select: { bookedSeats: true, availableSeats: true },
    });

    expect(firstConfirm.reservation?.status).toBe(dbReservation?.status);
    expect(secondConfirm.reservation?.status).toBe(dbReservation?.status);
    expect(dbReservation?.status).not.toBe('CONFIRMED');
    expect(dbTrip?.bookedSeats).toBe(0);
    expect(dbTrip?.availableSeats).toBe(2);
  }, 20000);

  describe('reservation workflow read endpoints', () => {
    function expectWorkflowFields(
      workflow: Awaited<ReturnType<ReservationService['getReservationWorkflowForTrip']>>,
    ): void {
      expect(workflow.displayState).toBeDefined();
      expect(workflow.primaryAction).toBeDefined();
      expect(workflow.blockedMessage).not.toBeUndefined();
    }

    async function createTripContext(seed: string): Promise<{
      driverId: string;
      passengerId: string;
      tripId: string;
    }> {
      const driver = await prisma.user.create({
        data: { email: `wf-driver-${seed}@example.com`, passwordHash: 'x' },
      });
      const passenger = await prisma.user.create({
        data: { email: `wf-passenger-${seed}@example.com`, passwordHash: 'x' },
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
          departureTime: new Date(),
          availableSeats: 3,
          totalSeats: 3,
          bookedSeats: 0,
          driverId: driver.id,
        },
      });

      return {
        driverId: driver.id,
        passengerId: passenger.id,
        tripId: trip.id,
      };
    }

    it('returns explicit workflow fields when reservation is null', async () => {
      const { passengerId, tripId } = await createTripContext('none');

      const workflow = await reservationService.getReservationWorkflowForTrip(
        passengerId,
        tripId,
      );

      expect(workflow.reservation).toBeNull();
      expect(workflow.reservationStatus).toBe('NONE');
      expect(workflow.displayState).toBe('idle');
      expect(workflow.primaryAction).toBe('create_reservation');
      expect(workflow.blockedMessage).toBeNull();
      expectWorkflowFields(workflow);
    }, 20000);

    it('returns explicit workflow fields for pending reservation', async () => {
      const { passengerId, tripId } = await createTripContext('pending');
      const reservation = await reservationService.createReservation(
        passengerId,
        tripId,
        1,
      );

      const byTrip = await reservationService.getReservationWorkflowForTrip(
        passengerId,
        tripId,
      );
      const byId = await reservationService.getReservationWorkflowById(
        passengerId,
        reservation.id,
      );

      expect(byTrip.displayState).toBe('pending');
      expect(byTrip.primaryAction).toBe('none');
      expect(byTrip.blockedMessage).toBe('En attente de la reponse du conducteur');
      expectWorkflowFields(byTrip);

      expect(byId.displayState).toBe('pending');
      expect(byId.primaryAction).toBe('none');
      expect(byId.blockedMessage).toBe('En attente de la reponse du conducteur');
      expectWorkflowFields(byId);
    }, 20000);

    it('returns explicit workflow fields for accepted payable reservation', async () => {
      const { passengerId, driverId, tripId } = await createTripContext('accepted');
      const reservation = await reservationService.createReservation(
        passengerId,
        tripId,
        1,
      );
      await reservationService.acceptReservation(reservation.id, driverId);

      const byTrip = await reservationService.getReservationWorkflowForTrip(
        passengerId,
        tripId,
      );
      const byId = await reservationService.getReservationWorkflowById(
        passengerId,
        reservation.id,
      );

      expect(byTrip.displayState).toBe('payable');
      expect(byTrip.primaryAction).toBe('go_to_payment');
      expect(byTrip.blockedMessage).toBeNull();
      expectWorkflowFields(byTrip);

      expect(byId.displayState).toBe('payable');
      expect(byId.primaryAction).toBe('go_to_payment');
      expect(byId.blockedMessage).toBeNull();
      expectWorkflowFields(byId);
    }, 20000);

    it('returns explicit workflow fields for processing payment state', async () => {
      const { passengerId, driverId, tripId } = await createTripContext('processing');
      const reservation = await reservationService.createReservation(
        passengerId,
        tripId,
        1,
      );
      await reservationService.acceptReservation(reservation.id, driverId);
      await prisma.payment.create({
        data: {
          provider: 'stripe',
          status: 'processing',
          method: 'card',
          amount: 1500,
          currency: 'cad',
          seats: 1,
          paymentIntentId: 'pi_processing_workflow_1',
          payerId: passengerId,
          tripId,
          reservationId: reservation.id,
        },
      });

      const byTrip = await reservationService.getReservationWorkflowForTrip(
        passengerId,
        tripId,
      );
      const byId = await reservationService.getReservationWorkflowById(
        passengerId,
        reservation.id,
      );

      expect(byTrip.displayState).toBe('processing');
      expect(byTrip.primaryAction).toBe('verify_payment');
      expect(byTrip.blockedMessage).toBe('Paiement en cours de verification');
      expectWorkflowFields(byTrip);

      expect(byId.displayState).toBe('processing');
      expect(byId.primaryAction).toBe('verify_payment');
      expect(byId.blockedMessage).toBe('Paiement en cours de verification');
      expectWorkflowFields(byId);
    }, 20000);

    it('returns explicit workflow fields for paid/confirmed reservation', async () => {
      const { passengerId, tripId } = await createTripContext('paid');
      const reservation = await prisma.reservation.create({
        data: {
          passengerId,
          tripId,
          seatsReserved: 1,
          status: 'CONFIRMED',
          expiresAt: null,
        },
      });
      await prisma.payment.create({
        data: {
          provider: 'stripe',
          status: 'succeeded',
          method: 'card',
          amount: 1500,
          currency: 'cad',
          seats: 1,
          paymentIntentId: 'pi_paid_workflow_1',
          payerId: passengerId,
          tripId,
          reservationId: reservation.id,
        },
      });

      const byTrip = await reservationService.getReservationWorkflowForTrip(
        passengerId,
        tripId,
      );
      const byId = await reservationService.getReservationWorkflowById(
        passengerId,
        reservation.id,
      );

      expect(byTrip.displayState).toBe('paid');
      expect(byTrip.primaryAction).toBe('view_confirmation');
      expect(byTrip.blockedMessage).toBe('Reservation deja confirmee et payee');
      expectWorkflowFields(byTrip);

      expect(byId.displayState).toBe('paid');
      expect(byId.primaryAction).toBe('view_confirmation');
      expect(byId.blockedMessage).toBe('Reservation deja confirmee et payee');
      expectWorkflowFields(byId);
    }, 20000);

    it('returns explicit workflow fields for expired/rejected/cancelled states', async () => {
      const cases = [
        {
          suffix: 'expired',
          status: 'EXPIRED' as const,
          expectedDisplayState: 'expired',
          expectedPrimaryAction: 'create_reservation',
          expectedBlockedMessage:
            'Reservation expiree, vous pouvez envoyer une nouvelle demande',
        },
        {
          suffix: 'rejected',
          status: 'REJECTED' as const,
          expectedDisplayState: 'declined',
          expectedPrimaryAction: 'create_reservation',
          expectedBlockedMessage:
            'Demande refusee, vous pouvez envoyer une nouvelle demande',
        },
        {
          suffix: 'cancelled',
          status: 'CANCELLED' as const,
          expectedDisplayState: 'cancelled',
          expectedPrimaryAction: 'create_reservation',
          expectedBlockedMessage:
            'Reservation annulee, vous pouvez envoyer une nouvelle demande',
        },
      ];

      for (const testCase of cases) {
        const { passengerId, tripId } = await createTripContext(testCase.suffix);
        const reservation = await prisma.reservation.create({
          data: {
            passengerId,
            tripId,
            seatsReserved: 1,
            status: testCase.status,
            expiresAt: null,
          },
        });

        const byTrip = await reservationService.getReservationWorkflowForTrip(
          passengerId,
          tripId,
        );
        const byId = await reservationService.getReservationWorkflowById(
          passengerId,
          reservation.id,
        );

        expect(byTrip.displayState).toBe(testCase.expectedDisplayState);
        expect(byTrip.primaryAction).toBe(testCase.expectedPrimaryAction);
        expect(byTrip.blockedMessage).toBe(testCase.expectedBlockedMessage);
        expectWorkflowFields(byTrip);

        expect(byId.displayState).toBe(testCase.expectedDisplayState);
        expect(byId.primaryAction).toBe(testCase.expectedPrimaryAction);
        expect(byId.blockedMessage).toBe(testCase.expectedBlockedMessage);
        expectWorkflowFields(byId);
      }
    }, 30000);
  });
});

