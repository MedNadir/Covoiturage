import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { AppLoggerService } from '../../../core/logger/app-logger.service';
import {
  StripeWebhookStrategy,
  WebhookStrategyResult,
} from '../webhook-strategy.interface';

/**
 * charge.succeeded est redondant avec payment_intent.succeeded côté finalisation.
 * On accepte gracieusement (200 no-op) pour ne pas provoquer de retry Stripe.
 */
@Injectable()
export class ChargeSucceededStrategy implements StripeWebhookStrategy {
  readonly eventType = 'charge.succeeded';

  constructor(private readonly logger: AppLoggerService) {}

  async handle(event: Stripe.Event): Promise<WebhookStrategyResult> {
    const charge = event.data.object as Stripe.Charge;
    this.logger.logHttp({
      event: 'webhook_charge_succeeded_noop',
      chargeId: charge.id,
      paymentIntentId:
        typeof charge.payment_intent === 'string'
          ? charge.payment_intent
          : charge.payment_intent?.id ?? null,
      stripeEventId: event.id,
    });
    return {
      noOp: true,
      reason: 'charge_succeeded_handled_by_payment_intent_succeeded',
    };
  }
}
