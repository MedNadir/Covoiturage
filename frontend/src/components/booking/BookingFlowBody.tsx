import type { RefObject } from 'react';
import { BookingStepConfirmation } from './BookingStepConfirmation';
import { BookingStepPayment } from './BookingStepPayment';
import { BookingStepSelect } from './BookingStepSelect';
import type {
  BookingPaymentMethod,
  BookingPaymentView,
  BookingRide,
  BookingStep,
} from './booking.types';

interface BookingFlowBodyProps {
  step: BookingStep;
  ride: BookingRide;
  seats: number;
  setSeats: (value: number) => void;
  totalPrice: number;
  primaryActionLabel: string;
  isLocked: boolean;
  onContinueToPayment: () => void;
  onSelectCardPayment: () => void;
  onQuickPayment: (method: 'apple-pay' | 'google-pay' | 'wallet') => void;
  paymentMethod: BookingPaymentMethod | null;
  cardElementId: string;
  cardContainerRef: RefObject<HTMLDivElement | null>;
  cardholderName: string;
  setCardholderName: (value: string) => void;
  paymentView: BookingPaymentView;
  reservationMessage?: string;
  confirmRetryMessage: string | null;
  isRetrying: boolean;
  isSubmitting: boolean;
  isProcessingPayment: boolean;
  onRetryConfirmation: () => void;
  canSubmitPayment: boolean;
  isProcessing: boolean;
  paymentActionLabel: string;
  onPay: () => void;
  onCloseFlow: () => void;
}

/**
 * BookingFlowBody
 *
 * Rôle :
 *   Composant central du parcours de réservation côté passager. Affiche
 *   l'étape courante (résumé → choix paiement → paiement → confirmation)
 *   en se basant sur le view-model renvoyé par le backend.
 *
 * Pourquoi un parcours dirigé par le backend :
 *   - L'état affiché (`displayState`) et l'action principale
 *     (`primaryAction`) viennent du backend, qui est seul juge de la
 *     machine à états réservation+paiement. Le frontend ne fait que rendre.
 *   - Garantit la cohérence multi-onglets : si le passager paie dans un
 *     onglet, l'autre se met à jour à la prochaine requête.
 */
export function BookingFlowBody(props: BookingFlowBodyProps) {
  const { step, ride, paymentMethod } = props;

  return (
    <div className="p-4 sm:p-6">
      {(step === 'summary' || step === 'payment-method') && (
        <BookingStepSelect
          step={step}
          ride={ride}
          seats={props.seats}
          onSeatsChange={props.setSeats}
          totalPrice={props.totalPrice}
          primaryActionLabel={props.primaryActionLabel}
          isLocked={props.isLocked}
          onContinueToPayment={props.onContinueToPayment}
          onSelectCardPayment={props.onSelectCardPayment}
          onQuickPayment={props.onQuickPayment}
        />
      )}

      {step === 'payment-form' && paymentMethod === 'card' && (
        <BookingStepPayment
          cardElementId={props.cardElementId}
          cardContainerRef={props.cardContainerRef}
          cardholderName={props.cardholderName}
          onCardholderNameChange={props.setCardholderName}
          totalPrice={props.totalPrice}
          paymentView={props.paymentView}
          reservationMessage={props.reservationMessage}
          confirmRetryMessage={props.confirmRetryMessage}
          showRetryButton={props.paymentView.showRetryConfirmation}
          isRetrying={props.isRetrying}
          isSubmitting={props.isSubmitting}
          isProcessingPayment={props.isProcessingPayment}
          onRetryConfirmation={props.onRetryConfirmation}
          showPrimaryCta={props.paymentView.showPrimaryCta}
          canSubmitPayment={props.canSubmitPayment}
          isProcessing={props.isProcessing}
          paymentActionLabel={props.paymentActionLabel}
          onPay={props.onPay}
        />
      )}

      {step === 'confirmation' && (
        <BookingStepConfirmation
          ride={ride}
          seats={props.seats}
          totalPrice={props.totalPrice}
          onCloseFlow={props.onCloseFlow}
        />
      )}
    </div>
  );
}
