import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { type ReservationWorkflowResponse } from '../lib/api/reservations.api';
import { useStripeCardMount } from '../hooks/useStripeCardMount';
import { useBookingUiState } from '../hooks/useBookingUiState';
import { useBookingWorkflow } from '../hooks/useBookingWorkflow';
import { usePaymentFlow } from '../hooks/usePaymentFlow';
import { useBookingPrimaryActionRouter } from '../hooks/useBookingPrimaryActionRouter';
import { BookingFlowBody } from './booking/BookingFlowBody';
import { BookingFlowHeader } from './booking/BookingFlowHeader';
import { resolveBookingPaymentView } from './booking/booking-payment-view';
import type {
  BookingPaymentMethod,
  BookingPaymentView,
  BookingRide,
  BookingStep,
} from './booking/booking.types';

interface BookingFlowProps {
  ride: BookingRide | null;
  onClose: () => void;
  onWorkflowUpdated?: (workflow: ReservationWorkflowResponse | null) => void;
}

export function BookingFlow({ ride, onClose, onWorkflowUpdated }: BookingFlowProps) {
  if (!ride || !ride.id) {
    return null;
  }

  const [step, setStep] = useState<BookingStep>('summary');
  const [paymentMethod, setPaymentMethod] = useState<BookingPaymentMethod | null>(null);
  const [seats, setSeats] = useState(1);
  const [cardholderName, setCardholderName] = useState('');

  const {
    reservationWorkflow, reservation, recoveryClientSecret, recoveryPaymentId,
    isProcessingTimeout, applyWorkflow, refreshReservationWorkflow,
    syncPaymentRecoveryForReservation, setRecoveryClientSecret,
  } = useBookingWorkflow({ rideId: ride.id, rideReservationId: ride.reservationId, onWorkflowUpdated });

  const cardElementId = useId();
  const { stripe, elements, cardElement, stripeReady, cardContainerRef, unmountCardElement } =
    useStripeCardMount({ step, paymentMethod });

  const totalPrice = ride.price * seats;

  const { isCreatingReservation, handleContinueToPayment, resetAttemptKey } =
    useBookingPrimaryActionRouter({
      ride, seats, reservationWorkflow, reservation, applyWorkflow,
      refreshReservationWorkflow, syncPaymentRecoveryForReservation,
      setPaymentMethod, setStep, onClose,
    });

  const {
    isSubmitting, isProcessingPayment, isRetrying, confirmRetryContext, confirmRetryMessage,
    handlePayment, handleRetryConfirmation, resetPaymentAttemptKey, resetFlowLock,
  } = usePaymentFlow({
    stripe, elements, stripeReady, cardElement, cardholderName,
    reservationWorkflow, reservation, reservationIdHint: ride.reservationId ?? null,
    recoveryClientSecret, recoveryPaymentId, applyWorkflow, refreshReservationWorkflow,
    syncPaymentRecoveryForReservation, setRecoveryClientSecret,
    onNavigateToConfirmation: () => setStep('confirmation'),
  });

  const handleCloseFlow = useCallback(() => {
    unmountCardElement(cardElement);
    resetAttemptKey();
    resetPaymentAttemptKey(reservation?.id ?? null);
    resetFlowLock();
    onClose();
  }, [cardElement, onClose, reservation?.id, resetAttemptKey, resetFlowLock, resetPaymentAttemptKey, unmountCardElement]);

  const hasConfirmRetryContext = Boolean(confirmRetryContext);
  const { uiState, canSubmitPayment, paymentActionLabel, primaryActionLabel } = useBookingUiState({
    reservationWorkflow, reservation, stripeReady, cardholderName,
    isSubmitting, isProcessingPayment, isRetrying, isCreatingReservation,
    isProcessingTimeout, hasConfirmRetryContext, totalPrice,
  });

  const paymentView = useMemo<BookingPaymentView>(
    () => resolveBookingPaymentView({
      displayState: uiState.displayState,
      primaryAction: uiState.primaryAction,
      blockedMessage: uiState.blockedMessage,
      isProcessingTimeout,
      hasConfirmRetryContext,
    }),
    [hasConfirmRetryContext, isProcessingTimeout, uiState.blockedMessage, uiState.displayState, uiState.primaryAction],
  );

  useEffect(() => {
    if (uiState.displayState === 'paid') setStep('confirmation');
  }, [uiState.displayState]);

  const handleBack = () => {
    if (step === 'payment-form') setStep('payment-method');
    else if (step === 'payment-method') setStep('summary');
  };

  const showQuickPaymentToast = () =>
    toast.info(
      'Cette méthode de paiement sera bientôt disponible. Veuillez utiliser une carte bancaire pour le moment.',
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-card shadow-xl">
        <BookingFlowHeader step={step} onBack={handleBack} onClose={handleCloseFlow} />

        <BookingFlowBody
          step={step}
          ride={ride}
          seats={seats}
          setSeats={setSeats}
          totalPrice={totalPrice}
          primaryActionLabel={primaryActionLabel}
          isLocked={uiState.isLocked}
          onContinueToPayment={() => {
            void handleContinueToPayment();
          }}
          onSelectCardPayment={() => {
            setPaymentMethod('card');
            setStep('payment-form');
          }}
          onQuickPayment={showQuickPaymentToast}
          paymentMethod={paymentMethod}
          cardElementId={cardElementId}
          cardContainerRef={cardContainerRef}
          cardholderName={cardholderName}
          setCardholderName={setCardholderName}
          paymentView={paymentView}
          reservationMessage={reservationWorkflow?.message}
          confirmRetryMessage={confirmRetryMessage}
          isRetrying={isRetrying}
          isSubmitting={isSubmitting}
          isProcessingPayment={isProcessingPayment}
          onRetryConfirmation={() => {
            void handleRetryConfirmation();
          }}
          canSubmitPayment={canSubmitPayment}
          isProcessing={uiState.isProcessing}
          paymentActionLabel={paymentActionLabel}
          onPay={() => {
            void handlePayment();
          }}
          onCloseFlow={handleCloseFlow}
        />
      </div>
    </div>
  );
}
