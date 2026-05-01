import { Injectable } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import Stripe from 'stripe';
import { AppLoggerService } from '../../../core/logger/app-logger.service';
import { MetricsService } from '../../../metrics/metrics.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { SeatHoldService } from '../../seat-hold.service';
import { PaymentStatusSyncService } from '../payment-status-sync.service';
import {
  StripeWebhookStrategy,
  WebhookStrategyResult,
} from '../webhook-strategy.interface';

/**
 * Gère payment_intent.payment_failed et payment_intent.canceled.
 * - Si payment déjà succeeded en DB → no-op (Stripe est incohérent ou ordre inversé)
 * - Sinon: transition DB + cancel hold actif
 */
@Injectable()
export class PaymentIntentFailedStrategy implements StripeWebhookStrategy {
  readonly eventType = 'payment_intent.payment_failed';

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
    private readonly metrics: MetricsService,
    private readonly statusSync: PaymentStatusSyncService,
    private readonly seatHolds: SeatHoldService,
  ) {}

  async handle(event: Stripe.Event): Promise<WebhookStrategyResult> {
    return handleFailure(
      event,
      this.prisma,
      this.logger,
      this.metrics,
      this.statusSync,
      this.seatHolds,
      'payment_failed',
    );
  }
}

@Injectable()
export class PaymentIntentCanceledStrategy implements StripeWebhookStrategy {
  readonly eventType = 'payment_intent.canceled';

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
    private readonly metrics: MetricsService,
    private readonly statusSync: PaymentStatusSyncService,
    private readonly seatHolds: SeatHoldService,
  ) {}

  async handle(event: Stripe.Event): Promise<WebhookStrategyResult> {
    return handleFailure(
      event,
      this.prisma,
      this.logger,
      this.metrics,
      this.statusSync,
      this.seatHolds,
      'payment_cancelled',
    );
  }
}

async function handleFailure(
  event: Stripe.Event,
  prisma: PrismaService,
  logger: AppLoggerService,
  metrics: MetricsService,
  statusSync: PaymentStatusSyncService,
  seatHolds: SeatHoldService,
  metric: 'payment_failed' | 'payment_cancelled',
): Promise<WebhookStrategyResult> {
  const intent = event.data.object as Stripe.PaymentIntent;

  const payment = await prisma.payment.findUnique({
    where: { paymentIntentId: intent.id },
  });

  if (!payment) {
    logger.logHttp({
      event: 'webhook_failure_unknown_payment',
      paymentIntentId: intent.id,
      eventType: event.type,
    });
    return { noOp: true, reason: 'payment_not_found' };
  }

  if (payment.status === PaymentStatus.succeeded) {
    logger.logHttp({
      event: 'webhook_failure_ignored_payment_succeeded',
      paymentId: payment.id,
      paymentIntentId: intent.id,
      eventType: event.type,
    });
    return { noOp: true, reason: 'payment_already_succeeded' };
  }

  await statusSync.syncFromIntent(payment, intent, {
    eventCreated: event.created,
    eventType: event.type,
  });

  await seatHolds.cancelSeatHoldForPaymentIntent(intent.id);
  metrics.incrementStripeWebhookFailure(metric);

  return { noOp: false };
}
