import { toast } from 'sonner@2.0.3';
import type { ReservationWorkflowResponse } from '../../lib/api/reservations.api';
import type { BookingPaymentMethod, BookingStep } from './booking.types';

interface RefreshOptions {
  force?: boolean;
  silent?: boolean;
}

interface SyncRecoveryOptions {
  silent?: boolean;
}

export interface BookingRouterHandlers {
  setPaymentMethod: (method: BookingPaymentMethod | null) => void;
  setStep: (step: BookingStep) => void;
  refreshReservationWorkflow: (
    options?: RefreshOptions,
  ) => Promise<ReservationWorkflowResponse | null>;
  syncPaymentRecoveryForReservation: (
    reservationId: string,
    options?: SyncRecoveryOptions,
  ) => void;
  onClose: () => void;
}

export function routeExistingWorkflow(
  effectiveWorkflow: ReservationWorkflowResponse | null,
  effectiveReservationId: string | null,
  handlers: Omit<BookingRouterHandlers, 'onClose'>,
): 'handled' | 'create' {
  const primaryAction = effectiveWorkflow?.primaryAction ?? 'create_reservation';
  switch (primaryAction) {
    case 'view_confirmation':
      toast.info('Réservation déjà confirmée');
      handlers.setStep('confirmation');
      return 'handled';
    case 'continue_payment':
      if (effectiveReservationId) {
        void handlers.syncPaymentRecoveryForReservation(effectiveReservationId, { silent: true });
      }
      handlers.setPaymentMethod('card');
      handlers.setStep('payment-form');
      return 'handled';
    case 'verify_payment':
      if (!effectiveReservationId) {
        toast.error('Réservation introuvable');
        return 'handled';
      }
      void handlers.refreshReservationWorkflow({ force: true, silent: true });
      toast.info('Paiement en cours de traitement...');
      return 'handled';
    case 'go_to_payment':
    case 'retry_payment':
      handlers.setStep('payment-method');
      return 'handled';
    case 'none':
      toast.info(
        effectiveWorkflow?.blockedMessage ??
          effectiveWorkflow?.message ??
          'Action indisponible pour le moment',
      );
      return 'handled';
    case 'create_reservation':
    default:
      return 'create';
  }
}

export function routeCreatedWorkflow(
  workflow: ReservationWorkflowResponse,
  handlers: BookingRouterHandlers,
): void {
  switch (workflow.primaryAction) {
    case 'view_confirmation':
      toast.info('Reservation deja confirmee');
      handlers.setStep('confirmation');
      return;
    case 'go_to_payment':
    case 'retry_payment':
      toast.success('Reservation acceptee, paiement disponible');
      handlers.setStep('payment-method');
      return;
    case 'continue_payment':
      if (workflow.reservation?.id) {
        void handlers.syncPaymentRecoveryForReservation(workflow.reservation.id, { silent: true });
      }
      handlers.setPaymentMethod('card');
      handlers.setStep('payment-form');
      return;
    case 'verify_payment':
      toast.info('Paiement en cours de traitement...');
      void handlers.refreshReservationWorkflow({ force: true, silent: true });
      return;
    case 'none':
      if (workflow.displayState === 'pending') {
        toast.success('Reservation envoyee, en attente de la reponse du chauffeur');
        handlers.onClose();
        return;
      }
      toast.info(workflow.blockedMessage ?? workflow.message ?? 'Reservation envoyee');
      return;
    case 'create_reservation':
    default:
      toast.success('Reservation envoyee');
      return;
  }
}
