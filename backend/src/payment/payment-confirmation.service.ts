import { Injectable } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { type PaymentRecordDto } from './payment-read.service';
import { PaymentConfirmReadService } from './services/payment-confirm-read.service';
import { PaymentFinalizationService } from './services/payment-finalization.service';
import { type PaymentConfirmationRetryResult } from './payment-confirmation.types';

/**
 * PaymentConfirmationService
 *
 * Rôle :
 *   Façade fine qui expose les opérations de confirmation/finalisation de
 *   paiement aux callers (controller, jobs de recovery). Délègue à deux
 *   services internes :
 *   - `PaymentConfirmReadService` : lecture côté client (le passager
 *     interroge l'état après paiement Stripe).
 *   - `PaymentFinalizationService` : finalisation côté serveur (passe la
 *     réservation en CONFIRMED, sync inventaire, émet les events temps réel).
 *
 * Pourquoi cette séparation : le webhook Stripe et la confirmation côté
 * client doivent suivre la même machine à états sans dupliquer la logique.
 */
@Injectable()
export class PaymentConfirmationService {
  constructor(
    private readonly confirmReadService: PaymentConfirmReadService,
    private readonly finalizationService: PaymentFinalizationService,
  ) {}

  confirmPayment(
    paymentId: string,
    userId: string,
  ): Promise<{
    payment: PaymentRecordDto;
    reservation: { id: string; status: ReservationStatus } | null;
  }> {
    return this.confirmReadService.confirmPayment(paymentId, userId);
  }

  retryPaymentConfirmation(
    paymentId: string,
  ): Promise<PaymentConfirmationRetryResult> {
    return this.finalizationService.retryPaymentConfirmation(paymentId);
  }

  ensureReservationForPayment(
    paymentId: string,
    options?: { emitRealtime?: boolean },
  ): Promise<void> {
    return this.finalizationService.ensureReservationForPayment(
      paymentId,
      options,
    );
  }
}

export type { PaymentConfirmationRetryResult } from './payment-confirmation.types';
