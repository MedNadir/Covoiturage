import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { AppLoggerService } from '../../../core/logger/app-logger.service';
import {
  StripeWebhookStrategy,
  WebhookStrategyResult,
} from '../webhook-strategy.interface';

/**
 * payment_intent.created est juste une confirmation de création — le backend
 * l'a déjà créé via l'API, donc l'event est strictement informationnel.
 */
@Injectable()
export class PaymentIntentCreatedStrategy implements StripeWebhookStrategy {
  readonly eventType = 'payment_intent.created';

  constructor(private readonly logger: AppLoggerService) {}

  async handle(event: Stripe.Event): Promise<WebhookStrategyResult> {
    const intent = event.data.object as Stripe.PaymentIntent;
    this.logger.logHttp({
      event: 'webhook_payment_intent_created_noop',
      paymentIntentId: intent.id,
      stripeEventId: event.id,
    });
    return { noOp: true, reason: 'payment_intent_created_is_noop' };
  }
}
