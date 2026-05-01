import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { PaymentConfirmReadService } from './payment-confirm-read.service';

describe('PaymentConfirmReadService', () => {
  const buildService = () => {
    const prisma = {
      payment: {
        findUnique: jest.fn(),
      },
      reservation: {
        findUnique: jest.fn(),
      },
    };

    const logger = {
      logHttp: jest.fn(),
    };

    const paymentIntentService = {
      retrievePaymentIntentWithRetry: jest.fn(),
      syncPaymentWithStripeSnapshot: jest.fn(),
    };

    const paymentReadService = {
      mapPaymentRecord: jest.fn((payment) => payment),
    };

    const service = new PaymentConfirmReadService(
      prisma as any,
      logger as any,
      paymentIntentService as any,
      paymentReadService as any,
    );

    return {
      service,
      prisma,
      paymentIntentService,
      paymentReadService,
    };
  };

  it('returns refreshed reservation when payment is already succeeded', async () => {
    const { service, prisma, paymentReadService } = buildService();

    prisma.payment.findUnique
      .mockResolvedValueOnce({
        id: 'pay_1',
        payerId: 'user_1',
        status: PaymentStatus.succeeded,
        paymentIntentId: 'pi_1',
        reservationId: 'res_1',
        reservation: {
          id: 'res_1',
          status: ReservationStatus.ACCEPTED_PAYMENT_PENDING,
        },
      })
      .mockResolvedValueOnce({
        id: 'pay_1',
        status: PaymentStatus.succeeded,
        amount: 2500,
        currency: 'cad',
        method: 'card',
        paymentIntentId: 'pi_1',
        reservationId: 'res_1',
        tripId: 'trip_1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:01:00.000Z'),
      });
    prisma.reservation.findUnique.mockResolvedValueOnce({
      id: 'res_1',
      status: ReservationStatus.CONFIRMED,
    });
    paymentReadService.mapPaymentRecord.mockReturnValue({
      id: 'pay_1',
      status: PaymentStatus.succeeded,
    });

    const result = await service.confirmPayment('pay_1', 'user_1');

    expect(result).toEqual({
      payment: { id: 'pay_1', status: PaymentStatus.succeeded },
      reservation: { id: 'res_1', status: ReservationStatus.CONFIRMED },
    });
  });

  it('syncs Stripe state then returns refreshed payment when intent becomes succeeded', async () => {
    const { service, prisma, paymentIntentService } = buildService();

    prisma.payment.findUnique
      .mockResolvedValueOnce({
        id: 'pay_2',
        payerId: 'user_2',
        status: PaymentStatus.pending,
        paymentIntentId: 'pi_2',
        reservationId: 'res_2',
        reservation: {
          id: 'res_2',
          status: ReservationStatus.ACCEPTED_PAYMENT_PENDING,
        },
      })
      .mockResolvedValueOnce({
        id: 'pay_2',
        status: PaymentStatus.succeeded,
        amount: 3700,
        currency: 'cad',
        method: 'card',
        paymentIntentId: 'pi_2',
        reservationId: 'res_2',
        tripId: 'trip_2',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:01:00.000Z'),
      });
    prisma.reservation.findUnique.mockResolvedValueOnce({
      id: 'res_2',
      status: ReservationStatus.CONFIRMED,
    });
    paymentIntentService.retrievePaymentIntentWithRetry.mockResolvedValue({
      id: 'pi_2',
      status: 'succeeded',
      client_secret: 'cs_test',
    });

    await service.confirmPayment('pay_2', 'user_2');

    expect(paymentIntentService.syncPaymentWithStripeSnapshot).toHaveBeenCalledWith(
      'pay_2',
      'pi_2',
      expect.objectContaining({ id: 'pi_2', status: 'succeeded' }),
    );
  });
});

