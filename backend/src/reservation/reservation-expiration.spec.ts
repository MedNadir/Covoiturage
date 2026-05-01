import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { ReservationExpirationService } from './reservation-expiration.service';

describe('ReservationExpirationService', () => {
  const buildService = () => {
    const tx = {
      reservation: {
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      payment: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (run: (db: typeof tx) => Promise<unknown>) =>
        run(tx),
      ),
      payment: {
        updateMany: jest.fn(),
      },
      reservation: {
        updateMany: jest.fn(),
      },
      seatHold: {
        updateMany: jest.fn(),
      },
    };
    const paymentBridge = {
      cancelStripePaymentIntent: jest.fn(),
    };
    const logger = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      logHttp: jest.fn(),
    };

    const service = new ReservationExpirationService(
      prisma as any,
      paymentBridge as any,
      logger as any,
    );

    return { service, tx, prisma, paymentBridge };
  };

  it('expires and cancels in-flight payment intent when cancellation succeeds', async () => {
    const { service, tx, prisma, paymentBridge } = buildService();
    const now = new Date('2026-04-30T12:00:00.000Z');

    tx.reservation.findMany
      .mockResolvedValueOnce([
        {
          id: 'res-1',
          status: ReservationStatus.ACCEPTED_PAYMENT_PENDING,
          tripId: 'trip-1',
          seatsReserved: 1,
          expiresAt: new Date('2026-04-30T11:59:00.000Z'),
          trip: {
            departureTime: new Date('2026-05-01T10:00:00.000Z'),
            totalSeats: 3,
            availableSeats: 3,
            bookedSeats: 0,
          },
          payment: {
            id: 'pay-1',
            status: PaymentStatus.pending,
            paymentIntentId: 'pi_1',
          },
        },
      ])
      .mockResolvedValueOnce([]);
    tx.reservation.updateMany.mockResolvedValue({ count: 1 });
    paymentBridge.cancelStripePaymentIntent.mockResolvedValue(true);

    const result = await service.expireAcceptedReservations(now);

    expect(paymentBridge.cancelStripePaymentIntent).toHaveBeenCalledWith('pi_1');
    expect(prisma.payment.updateMany).toHaveBeenCalled();
    expect(prisma.seatHold.updateMany).toHaveBeenCalled();
    expect(prisma.reservation.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ count: 1, reservationIds: ['res-1'] });
  });

  it('reverts reservation when Stripe cancellation fails', async () => {
    const { service, tx, prisma, paymentBridge } = buildService();
    const now = new Date('2026-04-30T12:00:00.000Z');

    tx.reservation.findMany
      .mockResolvedValueOnce([
        {
          id: 'res-2',
          status: ReservationStatus.ACCEPTED_PAYMENT_PENDING,
          tripId: 'trip-2',
          seatsReserved: 1,
          expiresAt: new Date('2026-04-30T11:59:00.000Z'),
          trip: {
            departureTime: new Date('2026-05-01T10:00:00.000Z'),
            totalSeats: 3,
            availableSeats: 3,
            bookedSeats: 0,
          },
          payment: {
            id: 'pay-2',
            status: PaymentStatus.pending,
            paymentIntentId: 'pi_2',
          },
        },
      ])
      .mockResolvedValueOnce([]);
    tx.reservation.updateMany.mockResolvedValue({ count: 1 });
    paymentBridge.cancelStripePaymentIntent.mockResolvedValue(false);

    await service.expireAcceptedReservations(now);

    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(prisma.seatHold.updateMany).not.toHaveBeenCalled();
    expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'res-2', status: ReservationStatus.EXPIRED },
        data: expect.objectContaining({
          status: ReservationStatus.ACCEPTED_PAYMENT_PENDING,
        }),
      }),
    );
  });

  it('does not expire an accepted reservation when payment is already succeeded', async () => {
    const { service, tx, paymentBridge } = buildService();
    const now = new Date('2026-04-30T12:00:00.000Z');

    tx.reservation.findMany
      .mockResolvedValueOnce([
        {
          id: 'res-3',
          status: ReservationStatus.ACCEPTED_PAYMENT_PENDING,
          tripId: 'trip-3',
          seatsReserved: 1,
          expiresAt: new Date('2026-04-30T11:59:00.000Z'),
          trip: {
            departureTime: new Date('2026-05-01T10:00:00.000Z'),
            totalSeats: 3,
            availableSeats: 3,
            bookedSeats: 0,
          },
          payment: {
            id: 'pay-3',
            status: PaymentStatus.succeeded,
            paymentIntentId: 'pi_3',
          },
        },
      ])
      .mockResolvedValueOnce([]);

    const result = await service.expireAcceptedReservations(now);

    expect(tx.reservation.updateMany).not.toHaveBeenCalled();
    expect(paymentBridge.cancelStripePaymentIntent).not.toHaveBeenCalled();
    expect(result).toEqual({ count: 0, reservationIds: [] });
  });
});
