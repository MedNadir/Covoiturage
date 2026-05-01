import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { PaymentIntentCreationService } from './services/payment-intent-creation.service';
import { PaymentIntentReconciliationService } from './services/payment-intent-reconciliation.service';
import { PaymentIntentSyncService } from './services/payment-intent-sync.service';
import { PaymentStripeClientService } from './services/payment-stripe-client.service';
import { CreatePaymentIntentInput } from './services/payment-intent.types';

/**
 * PaymentIntentService
 *
 * Rôle :
 *   Façade des opérations Stripe PaymentIntent : création, récupération,
 *   synchronisation locale, réconciliation tardive.
 *
 * Idempotence :
 *   - `createIntent` exige obligatoirement un `idempotencyKey` (header
 *     X-Idempotency-Key côté frontend) → un même clic ne produit jamais
 *     deux PaymentIntent côté Stripe ni deux SeatHold côté DB.
 *
 * Concurrence / paiement :
 *   - La création est protégée par advisory lock + transaction (cf.
 *     SeatHoldService) pour empêcher la double-réservation du dernier siège.
 *   - La réconciliation gère les cas où Stripe et la base divergent (webhook
 *     en retard, perte réseau).
 */
@Injectable()
export class PaymentIntentService {
  constructor(
    private readonly creationService: PaymentIntentCreationService,
    private readonly stripeClient: PaymentStripeClientService,
    private readonly syncService: PaymentIntentSyncService,
    private readonly reconciliationService: PaymentIntentReconciliationService,
  ) {}

  isStripeConfigured(): boolean {
    return this.stripeClient.isConfigured();
  }

  createIntent(
    passengerId: string,
    dto: CreatePaymentIntentInput,
    idempotencyKey: string,
  ): Promise<{
    paymentId: string;
    paymentIntentId: string;
    clientSecret: string | null;
    status: string;
    amount: number;
    currency: string;
  }> {
    return this.creationService.createIntent(passengerId, dto, idempotencyKey);
  }

  retrievePaymentIntentWithRetry(
    paymentIntentId: string,
    context?: { paymentId?: string; reservationId?: string },
    params?: Stripe.PaymentIntentRetrieveParams,
  ): Promise<Stripe.PaymentIntent> {
    return this.stripeClient.retrievePaymentIntent(
      paymentIntentId,
      context,
      params,
    );
  }

  cancelIntent(paymentIntentId: string): Promise<void> {
    return this.stripeClient.cancelPaymentIntent(paymentIntentId);
  }

  reconcileIntentAfterFailedCancel(paymentIntentId: string): Promise<void> {
    return this.reconciliationService.reconcileIntentAfterFailedCancel(
      paymentIntentId,
    );
  }

  syncPaymentWithStripeSnapshot(
    paymentId: string,
    paymentIntentId: string,
    stripeSnapshot?: Stripe.PaymentIntent,
  ): Promise<void> {
    return this.syncService.syncPaymentWithStripeSnapshot(
      paymentId,
      paymentIntentId,
      stripeSnapshot,
    );
  }
}
