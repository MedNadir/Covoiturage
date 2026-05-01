import type {
  ReservationDisplayState,
  ReservationPrimaryAction,
} from '../../lib/api/reservations.display-state';
import type { BookingPaymentView } from './booking.types';

type ResolveBookingPaymentViewInput = {
  displayState: ReservationDisplayState;
  primaryAction: ReservationPrimaryAction;
  blockedMessage: string | null;
  isProcessingTimeout: boolean;
  hasConfirmRetryContext: boolean;
};

export function resolveBookingPaymentView(
  input: ResolveBookingPaymentViewInput,
): BookingPaymentView {
  const canRunPaymentAction =
    input.primaryAction === 'go_to_payment' ||
    input.primaryAction === 'retry_payment' ||
    input.primaryAction === 'continue_payment' ||
    input.primaryAction === 'verify_payment';

  switch (input.displayState) {
    case 'payable':
    case 'accepted':
      return {
        tone: 'success',
        message: '✅ Paiement disponible',
        showPrimaryCta: canRunPaymentAction,
        showRetryConfirmation: false,
      };
    case 'requires_action':
      return {
        tone: 'warning',
        message: '⏳ Action requise. Cliquez sur Continuer le paiement.',
        showPrimaryCta: input.primaryAction === 'continue_payment',
        showRetryConfirmation: false,
      };
    case 'processing':
      return {
        tone: 'warning',
        message: input.isProcessingTimeout
          ? '⏳ Paiement toujours en traitement. Verifiez l etat.'
          : '⏳ Paiement en cours de validation',
        showPrimaryCta: input.primaryAction === 'verify_payment',
        showRetryConfirmation:
          input.hasConfirmRetryContext && input.primaryAction === 'verify_payment',
      };
    case 'paid':
      return {
        tone: 'success',
        message: '✅ Réservation déjà payée',
        showPrimaryCta: false,
        showRetryConfirmation: false,
      };
    case 'expired':
      return {
        tone: 'danger',
        message: '⛔ Réservation expirée',
        showPrimaryCta: false,
        showRetryConfirmation: false,
      };
    case 'declined':
      return {
        tone: 'danger',
        message: '⛔ Réservation refusée',
        showPrimaryCta: false,
        showRetryConfirmation: false,
      };
    case 'cancelled':
      return {
        tone: 'danger',
        message: '⛔ Réservation annulée',
        showPrimaryCta: false,
        showRetryConfirmation: false,
      };
    case 'pending':
      return {
        tone: 'warning',
        message: '⛔ En attente d’acceptation du chauffeur',
        showPrimaryCta: false,
        showRetryConfirmation: false,
      };
    case 'idle':
    default:
      return {
        tone: 'warning',
        message: input.blockedMessage ?? 'Action indisponible pour le moment',
        showPrimaryCta: false,
        showRetryConfirmation: false,
      };
  }
}
