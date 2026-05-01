import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { ChargeSucceededStrategy } from './strategies/charge-succeeded.strategy';
import { PaymentIntentCreatedStrategy } from './strategies/payment-intent-created.strategy';
import {
  PaymentIntentCanceledStrategy,
  PaymentIntentFailedStrategy,
} from './strategies/payment-intent-failed.strategy';
import { PaymentIntentSucceededStrategy } from './strategies/payment-intent-succeeded.strategy';
import {
  StripeWebhookStrategy,
  WebhookStrategyResult,
} from './webhook-strategy.interface';

/**
 * Registre d'aiguillage: event.type -> StripeWebhookStrategy.
 * Stratégie absente = event Stripe ignoré (no-op 200).
 */
@Injectable()
export class WebhookStrategyRegistry {
  private readonly registry = new Map<string, StripeWebhookStrategy>();

  constructor(
    created: PaymentIntentCreatedStrategy,
    succeeded: PaymentIntentSucceededStrategy,
    failed: PaymentIntentFailedStrategy,
    canceled: PaymentIntentCanceledStrategy,
    chargeSucceeded: ChargeSucceededStrategy,
  ) {
    for (const s of [created, succeeded, failed, canceled, chargeSucceeded]) {
      this.registry.set(s.eventType, s);
    }
  }

  async dispatch(event: Stripe.Event): Promise<WebhookStrategyResult> {
    const strategy = this.registry.get(event.type);
    if (!strategy) {
      return {
        noOp: true,
        reason: `unhandled_event_type:${event.type}`,
      };
    }
    return strategy.handle(event);
  }
}
