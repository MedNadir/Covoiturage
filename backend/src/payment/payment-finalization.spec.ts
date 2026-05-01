import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { PaymentFinalizationService } from './services/payment-finalization.service';

describe('PaymentFinalizationService', () => {
  const buildService = (autoRefundEnabled = false) => {
    const prisma = {
      payment: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      reservation: {
        findUnique: jest.fn(),
      },
      seatHold: {
        count: jest.fn(),
      },
    };
    const logger = {
      logHttp: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const orchestrator = {
      finalizeSucceededPayment: jest.fn(),
    };
    const lockService = {
      withPaymentIntentProcessingLock: jest.fn(),
    };
    const notificationService = {
      notifyDriverPaymentConfirmed: jest.fn(),
      notifyPassengerPaymentSucceeded: jest.fn(),
      notifyPassengerPaymentRefunded: jest.fn(),
      notifyPassengerRefundInProgress: jest.fn(),
    };
    const refundService = {
      refundSucceededPayment: jest.fn(),
    };
    const configService = {
      get: jest.fn((key: string) =>
        key === 'AUTO_REFUND_ORPHANED_PAYMENTS' ? autoRefundEnabled : undefined,
      ),
    };

    const service = new PaymentFinalizationService(
      prisma as any,
      logger as any,
      orchestrator as any,
      lockService as any,
      notificationService as any,
      refundService as any,
      configService as any,
    );

    return {
      service,
      prisma,
      orchestrator,
      notificationService,
      refundService,
      logger,
    };
  };

  it('keeps normal succeeded flow and sends success notifications', async () => {
    const { service, prisma, orchestrator, notificationService, refundService } =
      buildService();
    prisma.payment.findUnique.mockResolvedValue({
      id: 'pay-ok-1',
      status: PaymentStatus.succeeded,
      reservationId: 'res-ok-1',
      paymentIntentId: 'pi_ok_1',
      tripId: 'trip-ok-1',
      payerId: 'user-1',
      amount: 1500,
      currency: 'cad',
      provider: 'stripe',
      method: 'card',
      seats: 1,
      stripeLastEventCreated: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    orchestrator.finalizeSucceededPayment.mockResolvedValue({
      kind: 'confirmed',
      reservationId: 'res-ok-1',
      status: ReservationStatus.CONFIRMED,
    });

    await service.ensureReservationForPayment('pay-ok-1', { emitRealtime: true });

    expect(notificationService.notifyDriverPaymentConfirmed).toHaveBeenCalledWith(
      'res-ok-1',
      true,
    );
    expect(
      notificationService.notifyPassengerPaymentSucceeded,
    ).toHaveBeenCalledWith('res-ok-1', true);
    expect(refundService.refundSucceededPayment).not.toHaveBeenCalled();
  });

  it('refunds automatically when payment succeeded but reservation is expired and flag is enabled', async () => {
    const { service, prisma, orchestrator, notificationService, refundService } =
      buildService(true);
    prisma.payment.findUnique.mockResolvedValue({
      id: 'pay-race-1',
      status: PaymentStatus.succeeded,
      reservationId: 'res-race-1',
      paymentIntentId: 'pi_race_1',
      tripId: 'trip-race-1',
      payerId: 'user-2',
      amount: 1500,
      currency: 'cad',
      provider: 'stripe',
      method: 'card',
      seats: 1,
      stripeLastEventCreated: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    orchestrator.finalizeSucceededPayment.mockResolvedValue({
      kind: 'invalid_reservation',
      reservationId: 'res-race-1',
      reason: 'reservation_expired',
    });
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-race-1',
      status: ReservationStatus.EXPIRED,
    });
    refundService.refundSucceededPayment.mockResolvedValue({
      refunded: true,
      reservationStatus: ReservationStatus.EXPIRED,
    });

    await service.ensureReservationForPayment('pay-race-1', { emitRealtime: true });

    expect(refundService.refundSucceededPayment).toHaveBeenCalledWith({
      paymentId: 'pay-race-1',
      reason: 'invalid_reservation:reservation_expired',
    });
    expect(
      notificationService.notifyPassengerPaymentRefunded,
    ).toHaveBeenCalledWith('res-race-1', true);
    expect(notificationService.notifyDriverPaymentConfirmed).not.toHaveBeenCalled();
    expect(
      notificationService.notifyPassengerPaymentSucceeded,
    ).not.toHaveBeenCalled();
  });

  it('skips auto refund and notifies refund-in-progress when flag is disabled', async () => {
    const { service, prisma, orchestrator, notificationService, refundService, logger } =
      buildService(false);
    prisma.payment.findUnique.mockResolvedValue({
      id: 'pay-flag-1',
      status: PaymentStatus.succeeded,
      reservationId: 'res-flag-1',
      paymentIntentId: 'pi_flag_1',
      tripId: 'trip-flag-1',
      payerId: 'user-3',
      amount: 1500,
      currency: 'cad',
      provider: 'stripe',
      method: 'card',
      seats: 1,
      stripeLastEventCreated: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    orchestrator.finalizeSucceededPayment.mockResolvedValue({
      kind: 'invalid_reservation',
      reservationId: 'res-flag-1',
      reason: 'reservation_expired',
    });
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-flag-1',
      status: ReservationStatus.EXPIRED,
    });

    await service.ensureReservationForPayment('pay-flag-1', { emitRealtime: true });

    expect(refundService.refundSucceededPayment).not.toHaveBeenCalled();
    expect(
      notificationService.notifyPassengerRefundInProgress,
    ).toHaveBeenCalledWith('res-flag-1', true);
    expect(
      notificationService.notifyPassengerPaymentRefunded,
    ).not.toHaveBeenCalled();
    expect(logger.logHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'payment_invalid_reservation_after_success',
        action: 'manual_review_refund_disabled',
        autoRefundEnabled: false,
      }),
    );
  });
});
