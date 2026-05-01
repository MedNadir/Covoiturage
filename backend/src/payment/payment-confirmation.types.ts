import { PaymentStatus, ReservationStatus } from '@prisma/client';

export type PaymentConfirmationRetryResult =
  | {
      outcome: 'retried';
      paymentStatus: PaymentStatus;
      reservationStatus: ReservationStatus | null;
      paymentIntentId: string;
    }
  | {
      outcome: 'skipped_already_confirmed';
      paymentStatus: PaymentStatus;
      reservationStatus: ReservationStatus | null;
      paymentIntentId: string;
    }
  | {
      outcome: 'skipped_payment_not_found';
      paymentIntentId?: string;
      paymentStatus?: PaymentStatus;
      reservationStatus?: ReservationStatus | null;
    }
  | {
      outcome: 'skipped_missing_payment_intent';
      paymentIntentId?: string;
      paymentStatus?: PaymentStatus;
      reservationStatus?: ReservationStatus | null;
    }
  | {
      outcome: 'skipped_non_retryable_state';
      paymentStatus?: PaymentStatus;
      reservationStatus?: ReservationStatus | null;
      paymentIntentId?: string;
    };
