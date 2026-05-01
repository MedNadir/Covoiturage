import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Payment, PaymentStatus, ReservationStatus, SeatHoldStatus } from '@prisma/client';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentLockService } from '../payment-lock.service';
import { PaymentNotificationService } from '../payment-notification.service';
import { PaymentOrchestratorService } from './payment-orchestrator.service';
import { PaymentRefundService } from './payment-refund.service';
import type { PaymentConfirmationRetryResult } from '../payment-confirmation.types';

@Injectable()
export class PaymentFinalizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
    private readonly paymentOrchestrator: PaymentOrchestratorService,
    private readonly paymentLockService: PaymentLockService,
    private readonly paymentNotificationService: PaymentNotificationService,
    private readonly paymentRefundService: PaymentRefundService,
    private readonly configService: ConfigService,
  ) {}

  private isAutoRefundOrphanedEnabled(): boolean {
    return Boolean(
      this.configService.get<boolean>('AUTO_REFUND_ORPHANED_PAYMENTS') ?? false,
    );
  }

  async retryPaymentConfirmation(
    paymentId: string,
  ): Promise<PaymentConfirmationRetryResult> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, paymentIntentId: true },
    });

    if (!payment) {
      return { outcome: 'skipped_payment_not_found' };
    }

    const paymentIntentId = payment.paymentIntentId?.trim();
    if (!paymentIntentId) {
      return { outcome: 'skipped_missing_payment_intent' };
    }

    return this.paymentLockService.withPaymentIntentProcessingLock(
      paymentIntentId,
      async () => {
        const currentPayment = await this.prisma.payment.findUnique({
          where: { id: paymentId },
          select: {
            id: true,
            status: true,
            paymentIntentId: true,
            reservation: { select: { status: true } },
          },
        });

        if (!currentPayment) {
          return { outcome: 'skipped_payment_not_found', paymentIntentId };
        }

        const reservationStatus = currentPayment.reservation?.status ?? null;
        const currentPaymentIntentId = currentPayment.paymentIntentId?.trim();

        if (!currentPaymentIntentId) {
          return {
            outcome: 'skipped_missing_payment_intent',
            paymentStatus: currentPayment.status,
            reservationStatus,
          };
        }

        if (
          currentPayment.status === PaymentStatus.failed ||
          currentPayment.status === PaymentStatus.cancelled ||
          currentPayment.status === PaymentStatus.refunded ||
          currentPayment.status === PaymentStatus.pending ||
          currentPayment.status === PaymentStatus.processing ||
          currentPayment.status === PaymentStatus.requires_action
        ) {
          return {
            outcome: 'skipped_non_retryable_state',
            paymentStatus: currentPayment.status,
            reservationStatus,
            paymentIntentId: currentPaymentIntentId,
          };
        }

        if (
          currentPayment.status === PaymentStatus.succeeded &&
          reservationStatus === ReservationStatus.CONFIRMED
        ) {
          const remainingSeatHoldsToFinalize = await this.prisma.seatHold.count({
            where: {
              paymentIntentId: currentPaymentIntentId,
              status: SeatHoldStatus.active,
            },
          });

          if (remainingSeatHoldsToFinalize === 0) {
            return {
              outcome: 'skipped_already_confirmed',
              paymentStatus: currentPayment.status,
              reservationStatus,
              paymentIntentId: currentPaymentIntentId,
            };
          }
        }

        await this.ensureReservationForPayment(currentPayment.id);

        const refreshedPayment = await this.prisma.payment.findUnique({
          where: { id: currentPayment.id },
          select: {
            status: true,
            reservation: { select: { status: true } },
          },
        });

        return {
          outcome: 'retried',
          paymentStatus: refreshedPayment?.status ?? currentPayment.status,
          reservationStatus:
            refreshedPayment?.reservation?.status ?? reservationStatus,
          paymentIntentId: currentPaymentIntentId,
        };
      },
    );
  }

  async ensureReservationForPayment(
    paymentId: string,
    options?: { emitRealtime?: boolean },
  ): Promise<void> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
    });

    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }

    if (payment.status === PaymentStatus.refunded) {
      return;
    }

    if (payment.status !== PaymentStatus.succeeded) {
      throw new ConflictException('Le paiement n est pas confirme par Stripe');
    }

    if (!payment.reservationId) {
      await this.failPaymentInvariant(payment, 'missing_reservation_link');
      throw new ConflictException(
        'Invariant violation: paiement sans reservation associee',
      );
    }

    const result = await this.paymentOrchestrator.finalizeSucceededPayment(
      payment.id,
      { emitRealtime: Boolean(options?.emitRealtime) },
    );

    if (result.kind === 'invalid_reservation') {
      await this.handleInvalidReservationAfterSuccess(payment, result.reason, {
        emitRealtime: Boolean(options?.emitRealtime),
      });
      return;
    }

    if (result.kind === 'confirmed') {
      await Promise.all([
        this.paymentNotificationService.notifyDriverPaymentConfirmed(
          result.reservationId,
          Boolean(options?.emitRealtime),
        ),
        this.paymentNotificationService.notifyPassengerPaymentSucceeded(
          result.reservationId,
          Boolean(options?.emitRealtime),
        ),
      ]);
    }
  }

  private async failPaymentInvariant(
    payment: Pick<Payment, 'id' | 'status'>,
    reason: string,
  ): Promise<void> {
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.failed,
        failureReason: reason,
      },
    });

    this.logger.logHttp({
      event: 'payment_invariant_failed',
      paymentId: payment.id,
      reason,
      previousStatus: payment.status,
    });
  }

  private async handleInvalidReservationAfterSuccess(
    payment: Pick<Payment, 'id' | 'paymentIntentId' | 'reservationId' | 'tripId'>,
    reason: string,
    options: { emitRealtime: boolean },
  ): Promise<void> {
    const reservation = payment.reservationId
      ? await this.prisma.reservation.findUnique({
          where: { id: payment.reservationId },
          select: { id: true, status: true },
        })
      : null;
    const reservationStatus = reservation?.status ?? null;
    const isRefundEligible =
      reservationStatus === ReservationStatus.EXPIRED ||
      reason === 'trip_departed' ||
      reason === 'not_enough_seats';
    const autoRefundEnabled = this.isAutoRefundOrphanedEnabled();
    const action = !isRefundEligible
      ? 'manual_review'
      : autoRefundEnabled
        ? 'auto_refund'
        : 'manual_review_refund_disabled';

    this.logger.logHttp({
      event: 'payment_invalid_reservation_after_success',
      action,
      reason,
      autoRefundEnabled,
      paymentId: payment.id,
      paymentIntentId: payment.paymentIntentId,
      reservationId: payment.reservationId,
      reservationStatus,
      tripId: payment.tripId,
    });

    if (!isRefundEligible) {
      this.logger.warn(
        `payment_invalid_reservation_manual_review_required:${payment.id}:${payment.paymentIntentId}:${reason}`,
      );
      return;
    }

    if (!autoRefundEnabled) {
      this.logger.error(
        `payment_orphaned_succeeded_refund_pending_manual_review:${payment.id}:${payment.paymentIntentId}:${reason}`,
        undefined,
        PaymentFinalizationService.name,
      );
      if (payment.reservationId) {
        await this.paymentNotificationService.notifyPassengerRefundInProgress(
          payment.reservationId,
          options.emitRealtime,
        );
      }
      return;
    }

    const refund = await this.paymentRefundService.refundSucceededPayment({
      paymentId: payment.id,
      reason: `invalid_reservation:${reason}`,
    });

    if (refund.refunded && payment.reservationId) {
      await this.paymentNotificationService.notifyPassengerPaymentRefunded(
        payment.reservationId,
        options.emitRealtime,
      );
    }
  }
}
