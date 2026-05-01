import { Test, TestingModule } from '@nestjs/testing';
import { IdempotencyService } from '../idempotency/idempotency.service';
import { PaymentService } from '../payment/payment.service';
import { PrismaService } from '../prisma/prisma.service';
import { StripeService } from '../stripe/stripe.service';
import { TripService } from '../trip/trip.service';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { ReservationCommandService } from './reservation-command.service';
import { ReservationCancelService } from './reservation-cancel.service';
import { ReservationCreateTransactionService } from './reservation-create-transaction.service';
import { ReservationCreationService } from './reservation-creation.service';
import { ReservationExpirationService } from './reservation-expiration.service';
import { ReservationNotificationService } from './reservation-notification.service';
import { ReservationPaymentBridgeService } from './reservation-payment-bridge.service';
import { ReservationReadModelService } from './reservation-read-model.service';
import { ReservationSeatService } from './reservation-seat.service';
import { ReservationTransitionService } from './reservation-transition.service';
import { ReservationValidationService } from './reservation-validation.service';

const idempotencyService = {
  execute: jest.fn(),
};

const reservationNotificationService = {
  notifyDriverReservationRequested: jest.fn(),
  notifyPassengerReservationRequested: jest.fn(),
  notifyPassengerReservationAccepted: jest.fn(),
  notifyPassengerReservationDeclined: jest.fn(),
};

const stripeCancelMock = jest.fn();
const stripeService = {
  getClient: jest.fn().mockReturnValue({
    paymentIntents: {
      cancel: stripeCancelMock,
    },
  }),
  isConfigured: jest.fn().mockReturnValue(true),
};
const appLoggerService = {
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  logHttp: jest.fn(),
};

jest.mock('stripe', () =>
  jest.fn().mockImplementation(() => ({
    paymentIntents: {
      cancel: stripeCancelMock,
    },
  })),
);

describe('ReservationCommandService (unit)', () => {
  let service: ReservationCommandService;
  let prisma: any;
  let tripService: { updateSeatsAfterReservation: jest.Mock };

  beforeEach(async () => {
    prisma = {
      trip: { findUnique: jest.fn(), update: jest.fn() },
      reservation: {
        aggregate: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      payment: {
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (fn) => fn(prisma)),
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    tripService = {
      updateSeatsAfterReservation: jest.fn(),
    };

    idempotencyService.execute.mockReset();
    reservationNotificationService.notifyDriverReservationRequested.mockReset();
    reservationNotificationService.notifyPassengerReservationRequested.mockReset();
    reservationNotificationService.notifyPassengerReservationAccepted.mockReset();
    reservationNotificationService.notifyPassengerReservationDeclined.mockReset();

    stripeCancelMock.mockReset();
    stripeService.getClient.mockReturnValue({
      paymentIntents: {
        cancel: stripeCancelMock,
      },
    });
    stripeService.isConfigured.mockReturnValue(true);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservationCommandService,
        ReservationCreationService,
        ReservationCreateTransactionService,
        ReservationTransitionService,
        ReservationCancelService,
        ReservationExpirationService,
        ReservationPaymentBridgeService,
        ReservationSeatService,
        ReservationReadModelService,
        ReservationValidationService,
        { provide: PrismaService, useValue: prisma },
        { provide: TripService, useValue: tripService },
        { provide: IdempotencyService, useValue: idempotencyService },
        {
          provide: ReservationNotificationService,
          useValue: reservationNotificationService,
        },
        {
          provide: PaymentService,
          useValue: {
            reconcileIntentAfterFailedCancel: jest.fn(),
          },
        },
        { provide: AppLoggerService, useValue: appLoggerService },
        { provide: StripeService, useValue: stripeService },
      ],
    }).compile();

    service = module.get<ReservationCommandService>(ReservationCommandService);
  });

  it('acquires the trip advisory lock before reading trip state (concurrency guard)', async () => {
    const callOrder: string[] = [];
    prisma.$executeRaw = jest.fn(async () => {
      callOrder.push('lock');
      return 0;
    });
    prisma.trip.findUnique.mockImplementation(async () => {
      callOrder.push('trip.findUnique');
      return {
        id: 'trip1',
        status: 'ACTIVE',
        driverId: 'driver1',
        availableSeats: 3,
        totalSeats: 3,
        bookedSeats: 0,
      };
    });
    prisma.reservation.findUnique.mockResolvedValue(null);
    prisma.reservation.aggregate.mockResolvedValue({ _sum: { seatsReserved: 0 } });
    prisma.reservation.create.mockResolvedValue({ id: 'r1', status: 'PENDING' });

    await service.createReservation('passenger1', 'trip1', 1);

    expect(callOrder[0]).toBe('lock');
    expect(callOrder).toContain('trip.findUnique');
    expect(callOrder.indexOf('lock')).toBeLessThan(
      callOrder.indexOf('trip.findUnique'),
    );
  });

  it('rejects creation when remaining seats are insufficient (over-booking guard)', async () => {
    prisma.trip.findUnique.mockResolvedValue({
      id: 'trip1',
      status: 'ACTIVE',
      driverId: 'driver1',
      availableSeats: 0,
      totalSeats: 3,
      bookedSeats: 3,
    });
    prisma.reservation.findUnique.mockResolvedValue(null);
    prisma.reservation.aggregate.mockResolvedValue({
      _sum: { seatsReserved: 3 },
    });

    await expect(
      service.createReservation('passenger1', 'trip1', 1),
    ).rejects.toThrow();
    expect(prisma.reservation.create).not.toHaveBeenCalled();
  });

  it('creates reservation as PENDING', async () => {
    prisma.trip.findUnique.mockResolvedValue({
      id: 'trip1',
      status: 'ACTIVE',
      driverId: 'driver1',
      availableSeats: 3,
      totalSeats: 3,
      bookedSeats: 0,
    });
    prisma.reservation.findUnique.mockResolvedValue(null);
    prisma.reservation.create.mockResolvedValue({
      id: 'r1',
      status: 'PENDING',
    });

    const result = await service.createReservation('passenger1', 'trip1', 1);

    expect(result).toEqual({ id: 'r1', status: 'PENDING' });
    expect(prisma.reservation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PENDING' }),
      }),
    );
  });

  it('accepts pending reservation without updating bookedSeats', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r1',
      tripId: 'trip1',
      passengerId: 'p1',
      seatsReserved: 1,
      status: 'PENDING',
      expiresAt: null,
      trip: {
        id: 'trip1',
        status: 'ACTIVE',
        driverId: 'driver1',
        availableSeats: 3,
        totalSeats: 3,
        bookedSeats: 0,
      },
    });
    prisma.reservation.aggregate.mockResolvedValue({ _sum: { seatsReserved: 0 } });
    prisma.reservation.update.mockResolvedValue({
      id: 'r1',
      status: 'ACCEPTED_PAYMENT_PENDING',
    });

    const result = await service.acceptReservation('r1', 'driver1');

    expect(result).toEqual({ id: 'r1', status: 'ACCEPTED_PAYMENT_PENDING' });
    expect(tripService.updateSeatsAfterReservation).not.toHaveBeenCalled();
  });

  it('accepts even if remaining seats are low because decrement happens at payment', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r1',
      tripId: 'trip1',
      passengerId: 'p1',
      seatsReserved: 2,
      status: 'PENDING',
      expiresAt: null,
      trip: {
        id: 'trip1',
        status: 'ACTIVE',
        driverId: 'driver1',
        availableSeats: 0,
        totalSeats: 2,
        bookedSeats: 2,
      },
    });
    prisma.reservation.aggregate.mockResolvedValue({ _sum: { seatsReserved: 0 } });
    prisma.reservation.update.mockResolvedValue({
      id: 'r1',
      status: 'ACCEPTED_PAYMENT_PENDING',
    });

    await expect(service.acceptReservation('r1', 'driver1')).resolves.toEqual({
      id: 'r1',
      status: 'ACCEPTED_PAYMENT_PENDING',
    });
    expect(tripService.updateSeatsAfterReservation).not.toHaveBeenCalled();
  });

  it('cancels pending payment intent and marks payment as cancelled when reservation is cancelled', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_mock_key';
    let inTransaction = false;
    let stripeCalledInsideTransaction = false;

    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r1',
      passengerId: 'passenger1',
      status: 'PENDING',
      trip: {
        id: 'trip1',
        totalSeats: 3,
        bookedSeats: 0,
        availableSeats: 3,
      },
      payment: {
        id: 'pay1',
        status: 'pending',
        paymentIntentId: 'pi_123',
      },
    });
    prisma.reservation.update.mockResolvedValue({
      id: 'r1',
      status: 'CANCELLED',
    });
    prisma.$transaction.mockImplementationOnce(async (fn) => {
      inTransaction = true;
      try {
        return await fn(prisma);
      } finally {
        inTransaction = false;
      }
    });
    stripeCancelMock.mockImplementation(async () => {
      if (inTransaction) {
        stripeCalledInsideTransaction = true;
      }
      return {
        id: 'pi_123',
        status: 'canceled',
      };
    });

    await service.cancelReservation('r1', 'passenger1');

    expect(stripeCalledInsideTransaction).toBe(false);
    expect(stripeCancelMock).toHaveBeenCalledWith('pi_123');
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay1' },
      data: { status: 'cancelled' },
    });
  });

  it('does not cancel payment intent when payment is not pending', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r2',
      passengerId: 'passenger1',
      status: 'PENDING',
      trip: {
        id: 'trip1',
        totalSeats: 3,
        bookedSeats: 0,
        availableSeats: 3,
      },
      payment: {
        id: 'pay2',
        status: 'succeeded',
        paymentIntentId: 'pi_done',
      },
    });
    prisma.reservation.update.mockResolvedValue({
      id: 'r2',
      status: 'CANCELLED',
    });

    await service.cancelReservation('r2', 'passenger1');

    expect(stripeCancelMock).not.toHaveBeenCalled();
    expect(prisma.payment.update).not.toHaveBeenCalled();
  });

  it('does not throw and keeps payment pending when Stripe cancel fails during reservation cancel', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_mock_key';

    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r3',
      passengerId: 'passenger1',
      status: 'PENDING',
      trip: {
        id: 'trip1',
        totalSeats: 3,
        bookedSeats: 0,
        availableSeats: 3,
      },
      payment: {
        id: 'pay3',
        status: 'pending',
        paymentIntentId: 'pi_ko',
      },
    });
    prisma.reservation.update.mockResolvedValue({
      id: 'r3',
      status: 'CANCELLED',
    });
    stripeCancelMock.mockRejectedValue(new Error('stripe temporary failure'));

    await expect(service.cancelReservation('r3', 'passenger1')).resolves.toEqual({
      id: 'r3',
      status: 'CANCELLED',
    });
    expect(stripeCancelMock).toHaveBeenCalledWith('pi_ko');
    expect(prisma.payment.update).not.toHaveBeenCalled();
  });

  it('expires accepted reservations and cancels pending payment intents', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_mock_key';
    let inTransaction = false;
    let stripeCalledInsideTransaction = false;

    const now = new Date('2026-04-08T12:00:00.000Z');
    prisma.reservation.findMany.mockResolvedValue([
      {
        id: 'resv-expired-1',
        payment: {
          id: 'pay-expired-1',
          status: 'pending',
          paymentIntentId: 'pi_expired_1',
        },
      },
    ]);
    prisma.reservation.updateMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementationOnce(async (fn) => {
      inTransaction = true;
      try {
        return await fn(prisma);
      } finally {
        inTransaction = false;
      }
    });
    stripeCancelMock.mockImplementation(async () => {
      if (inTransaction) {
        stripeCalledInsideTransaction = true;
      }
      return {
        id: 'pi_expired_1',
        status: 'canceled',
      };
    });

    const result = await service.expireAcceptedReservations(now);

    expect(stripeCalledInsideTransaction).toBe(false);
    expect(stripeCancelMock).toHaveBeenCalledWith('pi_expired_1');
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'pay-expired-1',
        status: {
          in: ['pending', 'processing', 'requires_action'],
        },
      },
      data: { status: 'cancelled' },
    });
    expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: 'EXPIRED',
          expiresAt: null,
        },
      }),
    );
    expect(result).toEqual({
      count: 1,
      reservationIds: ['resv-expired-1'],
    });
  });

  it('expires reservation without cancelling Stripe when no pending payment intent exists', async () => {
    const now = new Date('2026-04-08T12:00:00.000Z');
    prisma.reservation.findMany.mockResolvedValue([
      {
        id: 'resv-expired-2',
        payment: null,
      },
    ]);
    prisma.reservation.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.expireAcceptedReservations(now);

    expect(stripeCancelMock).not.toHaveBeenCalled();
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(result).toEqual({
      count: 1,
      reservationIds: ['resv-expired-2'],
    });
  });

  it('reverts reservation to accepted payment pending when Stripe cancel fails', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_mock_key';

    const now = new Date('2026-04-08T12:00:00.000Z');
    prisma.reservation.findMany.mockResolvedValue([
      {
        id: 'resv-expired-3',
        payment: {
          id: 'pay-expired-3',
          status: 'pending',
          paymentIntentId: 'pi_expired_3',
        },
      },
    ]);
    prisma.reservation.updateMany.mockResolvedValue({ count: 1 });
    stripeCancelMock.mockRejectedValue(new Error('stripe temporary failure'));

    const result = await service.expireAcceptedReservations(now);

    expect(stripeCancelMock).toHaveBeenCalledWith('pi_expired_3');
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'resv-expired-3', status: 'EXPIRED' },
        data: expect.objectContaining({
          status: 'ACCEPTED_PAYMENT_PENDING',
        }),
      }),
    );
    expect(result).toEqual({
      count: 1,
      reservationIds: ['resv-expired-3'],
    });
  });
});
