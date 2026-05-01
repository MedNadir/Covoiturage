import { Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import Stripe from 'stripe';
import { AppLoggerService } from '../../../core/logger/app-logger.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentService } from '../../payment.service';
import { PaymentStatusSyncService } from '../payment-status-sync.service';
import {
  StripeWebhookStrategy,
  WebhookStrategyResult,
} from '../webhook-strategy.interface';

/**
 * PaymentIntentSucceededStrategy
 *
 * SOURCE DE VÉRITÉ pour la finalisation paiement.
 *  - Met à jour payment.status -> succeeded (via sync idempotent)
 *  - Délègue à PaymentService.ensureReservationForPayment
 *    (façade unique webhook/retry -> orchestrator)
 *  - Idempotent: multiple appels = même état final, pas de double traitement
 */
@Injectable()
export class PaymentIntentSucceededStrategy implements StripeWebhookStrategy {
  readonly eventType = 'payment_intent.succeeded';

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
    private readonly statusSync: PaymentStatusSyncService,
    private readonly paymentService: PaymentService,
  ) {}

  async handle(event: Stripe.Event): Promise<WebhookStrategyResult> {
    const intent = event.data.object as Stripe.PaymentIntent;

    const payment = await this.prisma.payment.findUnique({
      where: { paymentIntentId: intent.id },
    });

    if (!payment) {
      // Payment non encore persisté côté backend — retryable.
      throw new NotFoundException('Paiement introuvable pour payment intent');
    }

    // Sync idempotent DB status selon Stripe (respecte les transitions, no-op si succeeded).
    await this.statusSync.syncFromIntent(payment, intent, {
      eventCreated: event.created,
      eventType: event.type,
    });

    // Relecture après sync pour obtenir le state à jour.
    const fresh = await this.prisma.payment.findUnique({
      where: { id: payment.id },
    });

    if (!fresh) {
      throw new NotFoundException('Paiement introuvable apres sync webhook');
    }

    if (fresh.status !== PaymentStatus.succeeded) {
      // La sync a refusé la transition (ex: refunded). No-op idempotent.
      this.logger.logHttp({
        event: 'webhook_succeeded_status_not_applied',
        paymentId: fresh.id,
        paymentIntentId: intent.id,
        currentStatus: fresh.status,
      });
      return { noOp: true, reason: `payment_status=${fresh.status}` };
    }

    await this.paymentService.ensureReservationForPayment(fresh.id, {
      emitRealtime: true,
    });

    this.logger.logHttp({
      event: 'webhook_succeeded_processed',
      paymentId: fresh.id,
      paymentIntentId: intent.id,
      outcome: 'processed',
    });

    return {
      noOp: false,
    };
  }
}
