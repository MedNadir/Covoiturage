import Stripe from 'stripe';

export type WebhookStrategyResult = {
  noOp: boolean;
  reason?: string;
};

export interface StripeWebhookStrategy {
  /** Type Stripe géré. */
  readonly eventType: string;

  /**
   * Doit être 100% idempotent. Doit toujours résoudre (pas throw) si l'état
   * final est cohérent avec l'event (ex: payment déjà succeeded).
   * Les erreurs réellement retryables doivent être levées (P2034, network, etc.).
   */
  handle(event: Stripe.Event): Promise<WebhookStrategyResult>;
}
