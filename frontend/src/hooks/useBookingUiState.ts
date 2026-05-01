import { useMemo } from 'react';
import type { ReservationWorkflowResponse } from '../lib/api/reservations.api';
import type {
  ReservationDisplayState,
  ReservationPrimaryAction,
} from '../lib/api/reservations.display-state';

export type BookingReservationForPayment = {
  id: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED' | 'PAID';
  paymentStatus: string;
};

export interface BookingUiState {
  displayState: ReservationDisplayState;
  primaryAction: ReservationPrimaryAction;
  blockedMessage: string | null;
  isPayable: boolean;
  isProcessing: boolean;
  isLocked: boolean;
}

type UseBookingUiStateInput = {
  reservationWorkflow: ReservationWorkflowResponse | null;
  reservation: BookingReservationForPayment | null;
  stripeReady: boolean;
  cardholderName: string;
  isSubmitting: boolean;
  isProcessingPayment: boolean;
  isRetrying: boolean;
  isCreatingReservation: boolean;
  isProcessingTimeout: boolean;
  hasConfirmRetryContext: boolean;
  totalPrice: number;
};

export function useBookingUiState(input: UseBookingUiStateInput): {
  uiState: BookingUiState;
  canSubmitPayment: boolean;
  paymentActionLabel: string;
  primaryActionLabel: string;
} {
  const uiState = useMemo<BookingUiState>(() => {
    const workflow = input.reservationWorkflow;
    const displayState = workflow?.displayState ?? 'idle';
    const primaryAction = workflow?.primaryAction ?? 'create_reservation';

    const blockedMessage = workflow?.blockedMessage ?? null;
    const isActive =
      input.isSubmitting ||
      input.isProcessingPayment ||
      input.isRetrying ||
      input.isCreatingReservation;

    const isProcessing =
      displayState === 'processing' ||
      primaryAction === 'verify_payment' ||
      isActive;

    const isPayable =
      primaryAction === 'go_to_payment' ||
      primaryAction === 'retry_payment' ||
      primaryAction === 'continue_payment';

    const isLocked =
      displayState === 'paid' ||
      displayState === 'expired' ||
      displayState === 'declined' ||
      displayState === 'cancelled' ||
      displayState === 'pending' ||
      input.hasConfirmRetryContext ||
      isActive;

    return {
      displayState,
      primaryAction,
      blockedMessage,
      isPayable,
      isProcessing,
      isLocked,
    };
  }, [
    input.reservationWorkflow,
    input.reservation,
    input.isSubmitting,
    input.isProcessingPayment,
    input.isRetrying,
    input.isCreatingReservation,
    input.hasConfirmRetryContext,
  ]);

  const isPayAction =
    uiState.primaryAction === 'go_to_payment' ||
    uiState.primaryAction === 'retry_payment';
  const isContinueAction = uiState.primaryAction === 'continue_payment';
  const isVerifyAction = uiState.primaryAction === 'verify_payment';
  const isBusy = input.isProcessingPayment || input.isSubmitting || input.isRetrying;

  const canSubmitPayment =
    !isBusy &&
    (isVerifyAction ||
      (isContinueAction && input.stripeReady) ||
      (isPayAction && input.stripeReady && !!input.cardholderName.trim()));

  const paymentActionLabel = uiState.isProcessing
    ? 'Traitement en cours...'
    : uiState.primaryAction === 'continue_payment'
      ? 'Continuer le paiement'
      : uiState.primaryAction === 'verify_payment'
        ? 'Verifier le paiement'
        : `Payer ${input.totalPrice}$`;

  const primaryActionLabel = input.isCreatingReservation
    ? 'Envoi de la reservation...'
    : uiState.primaryAction === 'continue_payment'
      ? 'Continuer le paiement'
      : uiState.primaryAction === 'verify_payment'
        ? 'Traitement du paiement...'
        : uiState.primaryAction === 'go_to_payment' || uiState.primaryAction === 'retry_payment'
          ? 'Passer au paiement'
          : uiState.displayState === 'pending'
            ? 'En attente'
            : uiState.displayState === 'paid'
              ? 'Payé'
              : 'Envoyer la reservation';

  return {
    uiState,
    canSubmitPayment,
    paymentActionLabel,
    primaryActionLabel,
  };
}
