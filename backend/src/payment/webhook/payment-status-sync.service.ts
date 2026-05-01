import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Payment, PaymentStatus } from '@prisma/client';
import Stripe from 'stripe';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  isAllowedPaymentStatusTransition,
  keepRequiresActionStable,
  mapStripeStatusToPaymentStatus,
  paymentStatusRank,
} from '../status/payment-status.rules';

export type SyncContext = {
  eventCreated: number;
  eventType: string;
};

export type SyncResult = {
  payment: Payment;
  statusApplied: boolean;
};

/**
 * PaymentStatusSyncService
 *
 * Responsabilité unique : appliquer (ou ignorer) une transition de statut Payment
 * à partir d'un Stripe.PaymentIntent. Zéro dépendance sur PaymentService (pas de cycle).
 */
@Injectable()
export class PaymentStatusSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
  ) {}

  async syncFromIntent(
    current: Payment,
    intent: Stripe.PaymentIntent,
    ctx: SyncContext,
  ): Promise<SyncResult> {
    if (!current.reservationId) {
      await this.markInvariantFailure(
        current,
        'missing_reservation_link_during_webhook_sync',
      );
      throw new ConflictException(
        'Invariant violation: paiement sans reservation associee',
      );
    }

    const mapped = mapStripeStatusToPaymentStatus(intent.status);
    const nextStatus = keepRequiresActionStable(current.status, mapped);

    if (!isAllowedPaymentStatusTransition(current.status, nextStatus)) {
      this.logger.logHttp({
        event: 'payment_status_sync_skip_invalid_transition',
        paymentId: current.id,
        paymentIntentId: current.paymentIntentId,
        currentStatus: current.status,
        nextStatus,
        stripeEventType: ctx.eventType,
      });
      return { payment: current, statusApplied: false };
    }

    if (!this.shouldApply(current, ctx.eventCreated, nextStatus)) {
      return { payment: current, statusApplied: false };
    }

    const updateData: Partial<Payment> = {
      status: nextStatus,
      clientSecret: intent.client_secret,
      failureReason: intent.last_payment_error?.message ?? null,
      stripeLastEventCreated: ctx.eventCreated,
      stripeLastEventType: ctx.eventType,
    };

    if (nextStatus === PaymentStatus.succeeded && !current.finalizedAt) {
      updateData.finalizedAt = new Date();
    }

    if (nextStatus === PaymentStatus.succeeded) {
      const result = await this.prisma.payment.updateMany({
        where: {
          id: current.id,
          status: {
            in: [
              PaymentStatus.pending,
              PaymentStatus.processing,
              PaymentStatus.requires_action,
            ],
          },
        },
        data: updateData,
      });

      if (result.count === 0) {
        this.logger.logHttp({
          event: 'webhook_sync_race_prevented',
          paymentId: current.id,
          paymentIntentId: intent.id,
          reason: 'concurrent_confirm_already_applied',
        });
        return { payment: current, statusApplied: false };
      }
    } else {
      const result = await this.prisma.payment.updateMany({
        where: { id: current.id, status: current.status },
        data: updateData,
      });

      if (result.count === 0) {
        this.logger.logHttp({
          event: 'webhook_sync_race_prevented',
          paymentId: current.id,
          paymentIntentId: intent.id,
          reason: 'concurrent_status_update_already_applied',
        });
        const reloaded = await this.prisma.payment.findUnique({
          where: { id: current.id },
        });
        return {
          payment: reloaded ?? current,
          statusApplied: false,
        };
      }
    }

    const reloaded = await this.prisma.payment.findUnique({
      where: { id: current.id },
    });
    if (!reloaded) {
      throw new NotFoundException('Paiement introuvable apres sync webhook');
    }

    return { payment: reloaded, statusApplied: true };
  }

  private shouldApply(
    current: Pick<Payment, 'status' | 'stripeLastEventCreated' | 'finalizedAt'>,
    eventCreated: number,
    nextStatus: PaymentStatus,
  ): boolean {
    if (current.status === PaymentStatus.refunded) return false;
    if (current.finalizedAt && nextStatus !== PaymentStatus.succeeded) {
      return false;
    }
    if (
      current.status === PaymentStatus.requires_action &&
      nextStatus === PaymentStatus.pending
    ) {
      return false;
    }
    if (eventCreated < current.stripeLastEventCreated) {
      return false;
    }
    if (eventCreated === current.stripeLastEventCreated) {
      if (paymentStatusRank(nextStatus) <= paymentStatusRank(current.status)) {
        return false;
      }
    }
    return true;
  }

  private async markInvariantFailure(
    payment: Payment,
    reason: string,
  ): Promise<void> {
    await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        status: {
          notIn: [
            PaymentStatus.failed,
            PaymentStatus.cancelled,
            PaymentStatus.refunded,
          ],
        },
      },
      data: {
        status: PaymentStatus.failed,
        failureReason: reason,
      },
    });
    this.logger.logHttp({
      event: 'payment_invariant_failed',
      paymentId: payment.id,
      paymentIntentId: payment.paymentIntentId,
      reason,
    });
  }
}
