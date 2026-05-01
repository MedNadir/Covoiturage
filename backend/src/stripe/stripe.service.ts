import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

export const DEFAULT_STRIPE_API_VERSION = '2026-03-25.dahlia' as const;
export const STRIPE_API_VERSION = DEFAULT_STRIPE_API_VERSION;

@Injectable()
export class StripeService {
  private readonly client: Stripe | null;

  constructor(private readonly configService: ConfigService) {
    const nodeEnv = this.configService.get<string>('NODE_ENV') ?? 'development';
    const secretKey = (this.configService.get<string>('STRIPE_SECRET_KEY') ?? '').trim();
    const webhookSecret = (
      this.configService.get<string>('STRIPE_WEBHOOK_SECRET') ?? ''
    ).trim();
    const stripeApiVersion = (
      this.configService.get<string>('STRIPE_API_VERSION') ??
      DEFAULT_STRIPE_API_VERSION
    ).trim();

    if (nodeEnv !== 'test') {
      if (!secretKey) {
        throw new Error(
          'Configuration Stripe invalide: STRIPE_SECRET_KEY est requis.',
        );
      }

      if (!webhookSecret) {
        throw new Error(
          'Configuration Stripe invalide: STRIPE_WEBHOOK_SECRET est requis.',
        );
      }

      if (nodeEnv === 'production' && secretKey.startsWith('sk_test_')) {
        throw new Error(
          'Configuration Stripe invalide: clé test utilisée en production.',
        );
      }
    }

    this.client = secretKey
      ? new Stripe(secretKey, {
          apiVersion:
            (stripeApiVersion || DEFAULT_STRIPE_API_VERSION) as Stripe.LatestApiVersion,
        })
      : null;
  }

  /**
   * Retourne le client Stripe initialisé, ou null si la clé secrète
   * n'est pas configurée (environnement de test / CI sans Stripe).
   */
  getClient(): Stripe | null {
    return this.client;
  }

  /**
   * Vrai si la clé secrète est présente et le client Stripe initialisé.
   * Permet aux consommateurs d'éviter de manipuler une valeur nullable.
   */
  isConfigured(): boolean {
    return this.client !== null;
  }
}
