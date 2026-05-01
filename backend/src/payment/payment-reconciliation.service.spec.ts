import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { PaymentReconciliationService } from './payment-reconciliation.service';

describe('PaymentReconciliationService', () => {
  const buildService = () => {
    const prisma = {
      payment: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    const paymentService = {
      withPaymentIntentProcessingLock: jest.fn(),
      ensureReservationForPayment: jest.fn(),
      cancelIntent: jest.fn(),
      reconcileIntentAfterFailedCancel: jest.fn(),
    };

    const service = new PaymentReconciliationService(
      prisma as any,
      { get: jest.fn() } as any,
      { logHttp: jest.fn(), error: jest.fn() } as any,
      { enqueuePaymentConfirmationRetry: jest.fn() } as any,
      paymentService as any,
    );

    return { service, prisma, paymentService };
  };

  it('recovers succeeded payment linked to non-confirmed reservation through existing finalization path', async () => {
    const { service, prisma, paymentService } = buildService();

    prisma.payment.findMany.mockResolvedValue([
      { id: 'pay_1', paymentIntentId: 'pi_1' },
    ]);
    paymentService.withPaymentIntentProcessingLock.mockImplementation(
      async (_paymentIntentId: string, run: () => Promise<void>) => run(),
    );
    paymentService.ensureReservationForPayment.mockResolvedValue(undefined);
    prisma.payment.findUnique.mockResolvedValue({
      reservationId: 'res_1',
      reservation: { status: ReservationStatus.CONFIRMED },
    });

    const result =
      await service.reconcileSucceededPaymentsWithoutReservation(10);

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: PaymentStatus.succeeded,
          OR: [
            { reservationId: null },
            {
              reservationId: { not: null },
              reservation: {
                status: 'ACCEPTED_PAYMENT_PENDING',
              },
            },
          ],
        },
      }),
    );
    expect(paymentService.withPaymentIntentProcessingLock).toHaveBeenCalledWith(
      'pi_1',
      expect.any(Function),
    );
    expect(paymentService.ensureReservationForPayment).toHaveBeenCalledWith(
      'pay_1',
    );
    expect(result).toEqual({ scanned: 1, recovered: 1, failed: 0 });
  });

  it('marks reconciliation item as failed when finalization path throws', async () => {
    const { service, prisma, paymentService } = buildService();

    prisma.payment.findMany.mockResolvedValue([
      { id: 'pay_2', paymentIntentId: 'pi_2' },
    ]);
    paymentService.withPaymentIntentProcessingLock.mockImplementation(
      async (_paymentIntentId: string, run: () => Promise<void>) => run(),
    );
    paymentService.ensureReservationForPayment.mockRejectedValue(
      new Error('transient failure'),
    );

    const result =
      await service.reconcileSucceededPaymentsWithoutReservation(10);

    expect(paymentService.ensureReservationForPayment).toHaveBeenCalledWith(
      'pay_2',
    );
    expect(result).toEqual({ scanned: 1, recovered: 0, failed: 1 });
  });

  it('reconciles cancelled reservation with live payment intent', async () => {
    const { service, prisma, paymentService } = buildService();

    prisma.payment.findMany.mockResolvedValue([
      { id: 'pay_cancel_1', paymentIntentId: 'pi_cancel_1' },
    ]);
    paymentService.withPaymentIntentProcessingLock.mockImplementation(
      async (_paymentIntentId: string, run: () => Promise<void>) => run(),
    );
    paymentService.cancelIntent.mockResolvedValue(undefined);
    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
    prisma.payment.findUnique.mockResolvedValue({
      status: PaymentStatus.cancelled,
    });

    const result =
      await service.reconcileCancelledReservationsWithLivePaymentIntents(10);

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: {
            in: [
              PaymentStatus.pending,
              PaymentStatus.processing,
              PaymentStatus.requires_action,
            ],
          },
          reservation: { status: ReservationStatus.CANCELLED },
        },
      }),
    );
    expect(paymentService.cancelIntent).toHaveBeenCalledWith('pi_cancel_1');
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'pay_cancel_1',
        status: {
          in: [
            PaymentStatus.pending,
            PaymentStatus.processing,
            PaymentStatus.requires_action,
          ],
        },
      },
      data: { status: PaymentStatus.cancelled },
    });
    expect(result).toEqual({ scanned: 1, recovered: 1, failed: 0 });
  });

  it('ignores already terminal payments safely in cancelled-reservation reconciliation', async () => {
    const { service, prisma, paymentService } = buildService();

    prisma.payment.findMany.mockResolvedValue([]);

    const result =
      await service.reconcileCancelledReservationsWithLivePaymentIntents(10);

    expect(paymentService.cancelIntent).not.toHaveBeenCalled();
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ scanned: 0, recovered: 0, failed: 0 });
  });

  it('keeps DB unchanged and reports failed when Stripe cancel errors', async () => {
    const { service, prisma, paymentService } = buildService();

    prisma.payment.findMany.mockResolvedValue([
      { id: 'pay_cancel_2', paymentIntentId: 'pi_cancel_2' },
    ]);
    paymentService.withPaymentIntentProcessingLock.mockImplementation(
      async (_paymentIntentId: string, run: () => Promise<void>) => run(),
    );
    paymentService.cancelIntent.mockRejectedValue(new Error('stripe failed'));
    paymentService.reconcileIntentAfterFailedCancel.mockResolvedValue(undefined);
    prisma.payment.findUnique.mockResolvedValue({
      status: PaymentStatus.pending,
    });

    const result =
      await service.reconcileCancelledReservationsWithLivePaymentIntents(10);

    expect(paymentService.cancelIntent).toHaveBeenCalledWith('pi_cancel_2');
    expect(paymentService.reconcileIntentAfterFailedCancel).toHaveBeenCalledWith(
      'pi_cancel_2',
    );
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ scanned: 1, recovered: 0, failed: 1 });
  });
});
