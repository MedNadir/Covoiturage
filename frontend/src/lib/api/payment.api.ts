import { apiRequest } from './client';

export interface CreatePaymentIntentPayload {
  reservationId: string;
  method: 'card' | 'apple-pay' | 'google-pay' | 'wallet';
}

export type CreatePaymentIntentRequest = CreatePaymentIntentPayload;

export interface CreatePaymentIntentResponse {
  paymentId: string;
  paymentIntentId: string;
  clientSecret: string | null;
  reservationId?: string;
  tripId?: string;
  status:
    | 'pending'
    | 'processing'
    | 'requires_action'
    | 'succeeded'
    | 'failed'
    | 'cancelled'
    | 'refunded';
  amount: number;
  currency: string;
}

export interface PaymentRecord {
  id: string;
  status: string;
  amount: number;
  currency: string;
  method: string;
  paymentIntentId: string;
  reservationId?: string;
  tripId?: string;
  createdAt: string;
  updatedAt: string;
  displayStatusLabel: string;
  displayStatusTone: 'success' | 'warning' | 'danger' | 'info' | 'muted';
  isSuccessful: boolean;
}

type PaymentRecordRaw = Omit<
  PaymentRecord,
  'displayStatusLabel' | 'displayStatusTone' | 'isSuccessful'
>;

export interface ReservationPaymentRecoveryResponse {
  paymentId: string;
  paymentIntentId: string;
  status:
    | 'pending'
    | 'processing'
    | 'requires_action'
    | 'succeeded'
    | 'failed'
    | 'cancelled'
    | 'refunded';
  clientSecret: string | null;
}

const PAYMENT_STATUS_PRESENTATION: Record<
  string,
  {
    label: string;
    tone: PaymentRecord['displayStatusTone'];
  }
> = {
  succeeded: { label: 'Complété', tone: 'success' },
  processing: { label: 'En traitement', tone: 'warning' },
  requires_action: { label: 'Action requise', tone: 'warning' },
  pending: { label: 'En attente', tone: 'warning' },
  refunded: { label: 'Remboursé', tone: 'info' },
  failed: { label: 'Échoué', tone: 'danger' },
  cancelled: { label: 'Annulé', tone: 'danger' },
};

const UNKNOWN_PAYMENT_STATUS_PRESENTATION: {
  label: string;
  tone: PaymentRecord['displayStatusTone'];
} = {
  label: 'Statut inconnu',
  tone: 'muted',
};

function resolvePaymentRecordReadModel(payment: PaymentRecordRaw): PaymentRecord {
  const presentation =
    PAYMENT_STATUS_PRESENTATION[payment.status] ??
    UNKNOWN_PAYMENT_STATUS_PRESENTATION;

  return {
    ...payment,
    displayStatusLabel: presentation.label,
    displayStatusTone: presentation.tone,
    isSuccessful: payment.status === 'succeeded',
  };
}

export interface ConfirmPaymentResponse {
  payment: {
    id: string;
    status: string;
    reservationId?: string;
    tripId?: string;
  };
  reservation:
    | {
        id: string;
        status: string;
      }
    | null;
}

export interface IdempotentRequestOptions {
  idempotencyKey?: string;
}

/**
 * paymentApi
 *
 * Rôle : façade typée pour les endpoints `/payments/*`.
 * - `createIntent` accepte une `idempotencyKey` (rejouable côté Stripe + DB).
 * - `confirm` est appelé après que Stripe.js a validé le paiement côté
 *   client : le backend recroise l'état avec Stripe et passe la
 *   réservation en CONFIRMED si tout est OK.
 *
 * Sécurité : aucune donnée carte ne transite par cet API ; seuls le
 *   PaymentIntent.id et le clientSecret circulent (Stripe gère le reste
 *   via Stripe Elements côté frontend).
 */
export const paymentApi = {
  createIntent(
    payload: CreatePaymentIntentRequest,
    options?: IdempotentRequestOptions,
  ) {
    return apiRequest<CreatePaymentIntentResponse>('/payments/intents', {
      method: 'POST',
      body: payload,
      useIdempotencyKey: true,
      idempotencyKey: options?.idempotencyKey,
    });
  },


  getById(paymentId: string) {
    return apiRequest<PaymentRecordRaw>(`/payments/${paymentId}`).then(
      resolvePaymentRecordReadModel,
    );
  },

  getForReservation(reservationId: string) {
    return apiRequest<ReservationPaymentRecoveryResponse | null>(
      `/payments/me/for-reservation/${reservationId}`,
    );
  },

  getMineHistory() {
    return apiRequest<PaymentRecordRaw[]>('/payments/me/history').then((items) =>
      items.map(resolvePaymentRecordReadModel),
    );
  },

  confirm(paymentId: string, options?: IdempotentRequestOptions) {
    return apiRequest<ConfirmPaymentResponse>(`/payments/${paymentId}/confirm`, {
      method: 'POST',
      useIdempotencyKey: Boolean(options?.idempotencyKey),
      idempotencyKey: options?.idempotencyKey,
    });
  },
};
