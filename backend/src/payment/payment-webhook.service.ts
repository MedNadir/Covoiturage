import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { MetricsService } from '../metrics/metrics.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentRecoveryService } from '../payment-recovery/payment-recovery.service';
import { PaymentService } from './payment.service';
import type { WebhookProcessingOutcome } from './payment.service';
import { WebhookStrategyRegistry } from './webhook/webhook-strategy.registry';
import { STRIPE_API_VERSION } from '../stripe/stripe.service';
import { WebhookAlertingService } from './webhook/webhook-alerting.service';

export type WebhookResponse = {
  received: true;
  noOp?: boolean;
  reason?: string;
};

/**
 * PaymentWebhookService
 *
 * Responsabilités minimales (délégation totale aux strategies):
 *  1. Vérifie signature Stripe
 *  2. Persiste receipt (dedup via stripeEventId unique)
 *  3. Verrou advisory par paymentIntentId
 *  4. Claim atomique du receipt -> évite le double traitement
 *  5. Dispatch au WebhookStrategyRegistry
 *  6. Marque outcome (processed / failed_retryable / failed_terminal)
 *  7. TOUJOURS renvoie 200 après signature vérifiée (sauf signature invalide -> 403)
 *
 * ⚠️ Aucune erreur métier ne remonte au controller après vérif signature:
 * retryable => enqueue retry via PaymentRecoveryService, terminal => log + 200.
 */
@Injectable()
export class PaymentWebhookService {
  private readonly stripe: Stripe | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly logger: AppLoggerService,
    private readonly metrics: MetricsService,
    @Inject(forwardRef(() => PaymentRecoveryService))
    private readonly paymentRecoveryService: PaymentRecoveryService,
    private readonly paymentService: PaymentService,
    private readonly registry: WebhookStrategyRegistry,
    private readonly webhookAlerting: WebhookAlertingService,
  ) {
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY') ?? '';
    this.stripe = secretKey
      ? new Stripe(secretKey, { apiVersion: STRIPE_API_VERSION })
      : null;
  }

  async handleWebhook(
    rawBody: Buffer,
    signature?: string,
  ): Promise<WebhookResponse> {
    const event = this.verifySignatureOrThrow(rawBody, signature);

    this.logger.logHttp({
      event: 'stripe_diag_webhook_received',
      stripeEventId: event.id,
      stripeEventType: event.type,
      signaturePresent: Boolean(signature),
      rawBodySize: rawBody.length,
    });

    // Events non-payment_intent et charge.*: filtrage rapide (200 no-op)
    if (
      !event.type.startsWith('payment_intent.') &&
      !event.type.startsWith('charge.')
    ) {
      return { received: true, noOp: true, reason: 'event_type_ignored' };
    }

    const intentId = this.extractPaymentIntentId(event);
    this.paymentService.logPaymentDecision({
      stage: 'stripe_webhook',
      decision: 'received',
      paymentIntentId: intentId,
      stripeEventId: event.id,
      stripeEventType: event.type,
    });

    const receipt = await this.recordWebhookReceipt(event, intentId);

    try {
      return await this.paymentService.withPaymentIntentProcessingLock(
        intentId ?? event.id,
        async () => this.processLocked(event, receipt.id, intentId),
      );
    } catch (error) {
      const outcome = this.classifyFailure(error);
      await this.markOutcome(receipt.id, outcome);

      // DLQ minimal: log structure dedie pour les events terminaux non recuperables.
      // La ligne reste persistee dans StripeWebhookEvent (outcome=failed_terminal)
      // et peut etre rejouee manuellement via un script ops.
      if (outcome === 'failed_terminal') {
        const reason = (error as Error).message;
        this.logger.error(
          `stripe_webhook_dlq event=${event.type} id=${event.id} pi=${intentId ?? 'null'} reason=${reason}`,
          (error as Error).stack,
          PaymentWebhookService.name,
        );
        this.webhookAlerting.emitCriticalDlqAlert({
          eventType: event.type,
          eventId: event.id,
          paymentIntentId: intentId ?? null,
          reason,
        });
      }

      await this.enqueueRetryIfNeeded({
        stripeEventId: event.id,
        stripeEventType: event.type,
        paymentIntentId: intentId ?? null,
        failureOutcome: outcome,
      });

      this.metrics.incrementStripeWebhookFailure(
        outcome === 'failed_retryable'
          ? 'processing_failed_retryable'
          : 'processing_failed_terminal',
      );
      this.logger.error(
        'stripe_webhook_processing_failed',
        (error as Error).stack,
        PaymentWebhookService.name,
      );

      // ⚠️ Contrat: toujours 200 après signature vérifiée.
      // Un retry Stripe côté serveur ne sert à rien — on a pris en charge
      // le retry nous-mêmes (PaymentRecoveryService), et 200 évite de bloquer
      // le pipeline Stripe sur des events retryables.
      return {
        received: true,
        noOp: true,
        reason: `processing_${outcome}`,
      };
    }
  }

  private async processLocked(
    event: Stripe.Event,
    receiptId: string,
    intentId: string | null,
  ): Promise<WebhookResponse> {
    // Relecture dans le lock
    const receiptState = await this.prisma.stripeWebhookEvent.findUnique({
      where: { id: receiptId },
      select: { outcome: true },
    });

    if (!receiptState) {
      throw new NotFoundException('Reception webhook introuvable');
    }

    if (this.normalizeOutcome(receiptState.outcome) === 'processed') {
      this.paymentService.logPaymentDecision({
        stage: 'stripe_webhook',
        decision: 'ignore_already_processed',
        paymentIntentId: intentId,
        stripeEventId: event.id,
        stripeEventType: event.type,
        reason: 'event_already_processed',
      });
      return {
        received: true,
        noOp: true,
        reason: 'event_already_processed',
      };
    }

    const claimed = await this.claim(receiptId);
    if (!claimed) {
      this.paymentService.logPaymentDecision({
        stage: 'stripe_webhook',
        decision: 'ignore_unclaimable_receipt',
        paymentIntentId: intentId,
        stripeEventId: event.id,
        stripeEventType: event.type,
        reason: 'receipt_already_processed_or_terminal',
      });
      return {
        received: true,
        noOp: true,
        reason: 'receipt_already_processed_or_terminal',
      };
    }

    const result = await this.registry.dispatch(event);

    await this.markOutcome(receiptId, 'processed');

    return {
      received: true,
      noOp: result.noOp,
      reason: result.reason,
    };
  }

  private verifySignatureOrThrow(
    rawBody: Buffer,
    signature: string | undefined,
  ): Stripe.Event {
    if (!this.stripe) {
      this.logger.warn('stripe_webhook_ignored_stripe_not_configured');
      this.metrics.incrementStripeWebhookFailure('stripe_not_configured');
      throw new BadRequestException('Stripe non configure (STRIPE_SECRET_KEY)');
    }

    const webhookSecret = this.configService.get<string>(
      'STRIPE_WEBHOOK_SECRET',
    );

    if (!signature || !webhookSecret) {
      this.logger.warn('stripe_webhook_invalid_signature_or_secret');
      this.metrics.incrementStripeWebhookFailure(
        'invalid_signature_or_secret',
      );
      throw new ForbiddenException('Webhook Stripe invalide');
    }

    try {
      if (rawBody.length === 0) {
        this.logger.warn('stripe_diag_webhook_empty_raw_body');
      }

      return this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        webhookSecret,
      );
    } catch (error) {
      this.metrics.incrementStripeWebhookFailure(
        'signature_verification_failed',
      );
      this.logger.error(
        'stripe_webhook_signature_verification_failed',
        (error as Error).stack,
        PaymentWebhookService.name,
      );
      throw new ForbiddenException('Webhook Stripe invalide');
    }
  }

  private extractPaymentIntentId(event: Stripe.Event): string | null {
    const obj = event.data.object as
      | Stripe.PaymentIntent
      | Stripe.Charge
      | { id?: string; payment_intent?: string | Stripe.PaymentIntent };

    if (event.type.startsWith('payment_intent.')) {
      const pi = obj as Stripe.PaymentIntent;
      return pi.id ?? null;
    }
    if (event.type.startsWith('charge.')) {
      const ch = obj as Stripe.Charge;
      if (typeof ch.payment_intent === 'string') return ch.payment_intent;
      return ch.payment_intent?.id ?? null;
    }
    return null;
  }

  private async recordWebhookReceipt(
    event: Stripe.Event,
    paymentIntentId: string | null,
  ): Promise<{ id: string; outcome: WebhookProcessingOutcome }> {
    await this.prisma.stripeWebhookEvent.createMany({
      data: {
        stripeEventId: event.id,
        type: event.type,
        paymentIntentId: paymentIntentId ?? null,
        createdEpoch: event.created,
        outcome: 'processing',
      },
      skipDuplicates: true,
    });

    const row = await this.prisma.stripeWebhookEvent.findUnique({
      where: { stripeEventId: event.id },
      select: { id: true, outcome: true },
    });

    if (!row) {
      throw new NotFoundException('Reception webhook introuvable');
    }

    return {
      id: row.id,
      outcome: this.normalizeOutcome(row.outcome),
    };
  }

  private async claim(receiptId: string): Promise<boolean> {
    const claimed = await this.prisma.stripeWebhookEvent.updateMany({
      where: {
        id: receiptId,
        outcome: { in: ['processing', 'failed_retryable'] },
      },
      data: { outcome: 'processing' },
    });
    return claimed.count === 1;
  }

  private async markOutcome(
    id: string,
    outcome: WebhookProcessingOutcome,
  ): Promise<void> {
    await this.prisma.stripeWebhookEvent.update({
      where: { id },
      data: { outcome },
    });
  }

  private normalizeOutcome(outcome: string): WebhookProcessingOutcome {
    if (outcome === 'processing') return 'processing';
    if (outcome === 'processed' || outcome === 'ignored_after_success') {
      return 'processed';
    }
    if (outcome === 'failed_retryable') return 'failed_retryable';
    if (outcome === 'failed_terminal') return 'failed_terminal';
    if (
      outcome === 'processing_failed' ||
      outcome === 'unknown_payment_intent'
    ) {
      return 'failed_retryable';
    }
    return 'failed_terminal';
  }

  private classifyFailure(error: unknown): WebhookProcessingOutcome {
    if (
      this.isPrismaError(error, 'P2034') ||
      this.isPrismaError(error, 'P2024') ||
      this.isPrismaError(error, 'P1001') ||
      this.isPrismaError(error, 'P1002') ||
      this.isPrismaError(error, 'P1017')
    ) {
      return 'failed_retryable';
    }

    if (error instanceof ConflictException) {
      if (/Conflit concurrent/.test(this.msg(error))) {
        return 'failed_retryable';
      }
    }

    if (error instanceof NotFoundException) {
      if (/Paiement introuvable pour payment intent/.test(this.msg(error))) {
        return 'failed_retryable';
      }
    }

    if (error instanceof Error) {
      if (
        /timeout|temporar|econnreset|etimedout|connection|network/i.test(
          error.message,
        )
      ) {
        return 'failed_retryable';
      }
    }

    return 'failed_terminal';
  }

  private async enqueueRetryIfNeeded(params: {
    stripeEventId: string;
    stripeEventType: string;
    paymentIntentId: string | null;
    failureOutcome: WebhookProcessingOutcome;
  }): Promise<void> {
    if (params.failureOutcome !== 'failed_retryable') return;
    if (params.stripeEventType !== 'payment_intent.succeeded') return;

    const pi = params.paymentIntentId?.trim();
    if (!pi) {
      this.logger.logHttp({
        event: 'payment_confirmation_retry_enqueue_skipped',
        queue: 'payment-confirmation-retry',
        trigger: 'stripe_webhook_failed_retryable',
        stripeEventId: params.stripeEventId,
        stripeEventType: params.stripeEventType,
        reason: 'invalid_payment_intent_id',
      });
      return;
    }

    const payment = await this.prisma.payment.findUnique({
      where: { paymentIntentId: pi },
      select: { id: true },
    });
    if (!payment) {
      this.logger.logHttp({
        event: 'payment_confirmation_retry_enqueue_skipped',
        queue: 'payment-confirmation-retry',
        trigger: 'stripe_webhook_failed_retryable',
        stripeEventId: params.stripeEventId,
        stripeEventType: params.stripeEventType,
        paymentIntentId: pi,
        reason: 'missing_payment_for_payment_intent',
      });
      return;
    }

    try {
      await this.paymentRecoveryService.enqueuePaymentConfirmationRetry({
        paymentId: payment.id,
        paymentIntentId: pi,
        stripeEventId: params.stripeEventId,
        stripeEventType: params.stripeEventType,
        trigger: 'stripe_webhook_failed_retryable',
        reason: 'webhook_succeeded_retryable_failure',
      });
    } catch (err) {
      this.logger.logHttp({
        event: 'payment_confirmation_retry_enqueue_failed',
        queue: 'payment-confirmation-retry',
        stripeEventId: params.stripeEventId,
        stripeEventType: params.stripeEventType,
        paymentIntentId: pi,
        paymentId: payment.id,
        errorMessage: (err as Error).message,
      });
    }
  }

  private isPrismaError(error: unknown, code: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === code
    );
  }

  private msg(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      typeof (error as { message?: unknown }).message === 'string'
    ) {
      return (error as { message: string }).message;
    }
    return '';
  }
}
