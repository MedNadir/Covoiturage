import { useCallback, useRef, useState } from 'react';
import type {
  PaymentIntent,
  Stripe,
  StripeCardElement,
  StripeElements,
} from '@stripe/stripe-js';
import { toast } from 'sonner@2.0.3';
import { ApiError } from '../lib/api/client';
import { paymentApi, type ReservationPaymentRecoveryResponse } from '../lib/api/payment.api';
import { type ReservationWorkflowResponse } from '../lib/api/reservations.api';
import {
  clearStoredIdempotencyKey,
  createFrontendIdempotencyKey,
  isAlreadyConfirmedError,
  isTerminalPaymentBusinessError,
  readStoredIdempotencyKey,
  writeStoredIdempotencyKey,
} from './payment/paymentIdempotencyPolicy';
import { usePaymentSettlementPolling } from './payment/usePaymentSettlementPolling';
import { useReservationRefreshScheduler } from './payment/useReservationRefreshScheduler';
import type { BookingReservationForPayment } from './useBookingUiState';

function canProceedWithPayment(workflow: ReservationWorkflowResponse | null): boolean {
  if (!workflow) return false;
  return (
    workflow.primaryAction === 'go_to_payment' ||
    workflow.primaryAction === 'retry_payment' ||
    workflow.primaryAction === 'continue_payment'
  );
}

type ConfirmRetryContext = { paymentId: string; reservationId: string };

export type UsePaymentFlowInput = {
  stripe: Stripe | null;
  elements: StripeElements | null;
  stripeReady: boolean;
  cardElement: StripeCardElement | null;
  cardholderName: string;
  reservationWorkflow: ReservationWorkflowResponse | null;
  reservation: BookingReservationForPayment | null;
  reservationIdHint: string | null;
  recoveryClientSecret: string | null;
  recoveryPaymentId: string | null;
  applyWorkflow: (workflow: ReservationWorkflowResponse) => void;
  refreshReservationWorkflow: (options?: {
    force?: boolean;
    silent?: boolean;
  }) => Promise<ReservationWorkflowResponse | null>;
  syncPaymentRecoveryForReservation: (
    reservationId: string,
    options?: { silent?: boolean },
  ) => Promise<ReservationPaymentRecoveryResponse | null>;
  setRecoveryClientSecret: (secret: string | null) => void;
  onNavigateToConfirmation: () => void;
};

export function usePaymentFlow(input: UsePaymentFlowInput) {
  const {
    stripe,
    elements,
    stripeReady,
    cardElement,
    cardholderName,
    reservationWorkflow,
    reservation,
    reservationIdHint,
    recoveryClientSecret,
    recoveryPaymentId,
    applyWorkflow,
    refreshReservationWorkflow,
    syncPaymentRecoveryForReservation,
    setRecoveryClientSecret,
    onNavigateToConfirmation,
  } = input;

  const workflowPrimaryAction = reservationWorkflow?.primaryAction ?? 'none';
  const workflowDisplayState = reservationWorkflow?.displayState ?? 'idle';
  const isRequiresActionFlow =
    workflowPrimaryAction === 'continue_payment' ||
    workflowDisplayState === 'requires_action';
  const isProcessingFlow =
    workflowPrimaryAction === 'verify_payment' ||
    workflowDisplayState === 'processing';

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [confirmRetryContext, setConfirmRetryContext] = useState<ConfirmRetryContext | null>(null);
  const [confirmRetryMessage, setConfirmRetryMessage] = useState<string | null>(null);

  const confirmCalledRef = useRef(false);
  const paymentFlowLockRef = useRef(false);
  const paymentAttemptKeyRef = useRef<string | null>(null);

  const { schedule: scheduleReservationRefresh } =
    useReservationRefreshScheduler(refreshReservationWorkflow);
  const { awaitSettlement } = usePaymentSettlementPolling({
    refreshReservationWorkflow,
    applyWorkflow,
  });

  const acquirePaymentFlowLock = useCallback((step: string): boolean => {
    if (paymentFlowLockRef.current) {
      console.debug('[PaymentFlow] lock_busy', { reason: step });
      return false;
    }
    paymentFlowLockRef.current = true;
    return true;
  }, []);

  const releasePaymentFlowLock = useCallback(() => {
    paymentFlowLockRef.current = false;
  }, []);

  const ensurePaymentAttemptKey = useCallback((reservationId: string): string => {
    if (paymentAttemptKeyRef.current) return paymentAttemptKeyRef.current;
    const stored = readStoredIdempotencyKey(reservationId);
    if (stored) {
      paymentAttemptKeyRef.current = stored;
      return stored;
    }
    const fresh = createFrontendIdempotencyKey();
    writeStoredIdempotencyKey(reservationId, fresh);
    paymentAttemptKeyRef.current = fresh;
    return fresh;
  }, []);

  const resetPaymentAttemptKey = useCallback((reservationId?: string | null) => {
    paymentAttemptKeyRef.current = null;
    if (reservationId) clearStoredIdempotencyKey(reservationId);
  }, []);

  const resetFlowLock = useCallback(() => {
    paymentFlowLockRef.current = false;
  }, []);

  async function finalizeSucceededPayment(
    paymentId: string,
    reservationId: string,
    paymentAttemptKey: string,
  ) {
    if (!confirmCalledRef.current) {
      confirmCalledRef.current = true;
      try {
        await paymentApi.confirm(paymentId, { idempotencyKey: paymentAttemptKey });
      } catch (error) {
        // PAYMENT_ALREADY_CONFIRMED = succès idempotent (webhook a déjà
        // finalisé). On poursuit pour confirmer via le polling.
        if (!isAlreadyConfirmedError(error)) console.warn('Confirm failed', error);
      }
    }

    toast.info('Traitement...');
    const isConfirmed = await awaitSettlement();

    if (isConfirmed) {
      onNavigateToConfirmation();
      setConfirmRetryContext(null);
      setConfirmRetryMessage(null);
      resetPaymentAttemptKey(reservationId);
      toast.success('Paiement confirme');
      return;
    }

    setConfirmRetryContext({ paymentId, reservationId });
    setConfirmRetryMessage('Paiement en cours de validation.');
    toast.info('Paiement en cours de validation.');
  }

  const handleRetryConfirmation = async () => {
    if (!confirmRetryContext || isRetrying) return;
    if (!acquirePaymentFlowLock('handleRetryConfirmation')) return;

    setIsRetrying(true);
    try {
      const workflow = await refreshReservationWorkflow({ force: true, silent: true });
      if (workflow) applyWorkflow(workflow);

      if (workflow?.displayState === 'paid') {
        setConfirmRetryContext(null);
        setConfirmRetryMessage(null);
        onNavigateToConfirmation();
        toast.success('Paiement confirme');
        return;
      }

      setConfirmRetryMessage('Paiement en cours de validation.');
      toast.info('Paiement en cours de validation.');
    } finally {
      setIsRetrying(false);
      releasePaymentFlowLock();
    }
  };

  const handlePayment = async () => {
    if (isProcessingFlow) {
      if (!acquirePaymentFlowLock('handlePayment_processing')) return;
      setIsProcessingPayment(true);
      try {
        scheduleReservationRefresh('processing_state');
        toast.info('Traitement...');
      } finally {
        setIsProcessingPayment(false);
        releasePaymentFlowLock();
      }
      return;
    }

    if (!stripe || !stripeReady) return toast.error('Stripe non initialisé');
    if (!isRequiresActionFlow && (!elements || !cardElement)) {
      return toast.error('Stripe non initialisé');
    }
    if (!isRequiresActionFlow && !cardholderName.trim()) {
      return toast.error('Veuillez saisir le nom du titulaire');
    }
    if (isProcessingPayment) return;
    if (!acquirePaymentFlowLock('handlePayment')) return;

    const initialReservationId =
      reservation?.id ?? reservationWorkflow?.reservation?.id ?? reservationIdHint;
    if (!initialReservationId) {
      releasePaymentFlowLock();
      return toast.error('Réservation introuvable pour ce paiement');
    }

    const paymentAttemptKey = ensurePaymentAttemptKey(initialReservationId);
    confirmCalledRef.current = false;
    setConfirmRetryContext(null);
    setConfirmRetryMessage(null);
    setIsSubmitting(true);
    setIsProcessingPayment(true);

    let paymentIdForRetry: string | null = recoveryPaymentId;
    let reservationIdForPayment: string | null = initialReservationId;

    try {
      // Une seule lecture workflow avant paiement (vs 6+ avant le fix).
      const latest = await refreshReservationWorkflow({ force: true, silent: true });
      const effective = latest ?? reservationWorkflow;
      reservationIdForPayment = effective?.reservation?.id ?? reservationIdForPayment;

      if (!isRequiresActionFlow && !canProceedWithPayment(effective)) {
        return toast.error(effective?.blockedMessage ?? 'Paiement non disponible');
      }
      if (!reservationIdForPayment) {
        return toast.error('Réservation introuvable pour ce paiement');
      }
      if (effective?.displayState === 'paid') {
        onNavigateToConfirmation();
        return toast.info('Reservation deja confirmee');
      }

      let paymentIntent: PaymentIntent | null = null;

      if (isRequiresActionFlow) {
        const recovered = await syncPaymentRecoveryForReservation(
          reservationIdForPayment,
          { silent: true },
        );
        const clientSecret = recovered?.clientSecret ?? recoveryClientSecret;
        paymentIdForRetry = recovered?.paymentId ?? paymentIdForRetry;

        if (!clientSecret) {
          toast.error('Action de paiement indisponible, veuillez actualiser.');
          scheduleReservationRefresh('recovery_missing_secret');
          return;
        }

        const { paymentIntent: resumed, error } =
          await stripe.confirmCardPayment(clientSecret);
        if (error && resumed?.status !== 'succeeded') {
          toast.error(`Paiement échoué: ${error.message}`);
          scheduleReservationRefresh('stripe_recovery_error');
          return;
        }
        paymentIntent = resumed ?? null;
      } else {
        if (!cardElement) return toast.error('Stripe non initialisé');

        const created = await paymentApi.createIntent(
          { reservationId: reservationIdForPayment, method: 'card' },
          { idempotencyKey: paymentAttemptKey },
        );
        paymentIdForRetry = created.paymentId?.trim();
        if (!paymentIdForRetry) throw new Error('paymentId manquant');
        if (!created.clientSecret) throw new Error('clientSecret Stripe manquant');

        const { paymentIntent: confirmed, error } = await stripe.confirmCardPayment(
          created.clientSecret,
          {
            payment_method: {
              card: cardElement,
              billing_details: { name: cardholderName.trim() },
            },
          },
        );
        if (error && confirmed?.status !== 'succeeded') {
          toast.error(`Paiement échoué: ${error.message}`);
          scheduleReservationRefresh('stripe_confirm_error');
          return;
        }
        paymentIntent = confirmed ?? null;
      }

      if (!paymentIntent) throw new Error("Stripe n'a retourné aucun paymentIntent");

      if (paymentIntent.status === 'succeeded') {
        if (!paymentIdForRetry) throw new Error('paymentId manquant pour confirmation backend');
        await finalizeSucceededPayment(
          paymentIdForRetry,
          reservationIdForPayment,
          paymentAttemptKey,
        );
        return;
      }

      if (paymentIntent.status === 'requires_action') {
        setRecoveryClientSecret(paymentIntent.client_secret ?? recoveryClientSecret);
        toast.info('Authentification supplémentaire requise');
        void syncPaymentRecoveryForReservation(reservationIdForPayment, { silent: true });
        scheduleReservationRefresh('requires_action');
        return;
      }

      if (paymentIntent.status === 'processing') {
        toast.info('Traitement...');
        scheduleReservationRefresh('processing');
        if (paymentIdForRetry) {
          setConfirmRetryContext({
            paymentId: paymentIdForRetry,
            reservationId: reservationIdForPayment,
          });
        }
        setConfirmRetryMessage('Paiement en cours de validation.');
        return;
      }

      scheduleReservationRefresh('unknown_status');
      toast.error('Statut de paiement inconnu');
    } catch (error) {
      // Idempotency-Key safety :
      // ne reset que sur erreur metier terminale (cf paymentIdempotencyPolicy).
      // Network / timeout / 429 / 5xx => on conserve la cle pour eviter
      // un double PaymentIntent si Stripe avait deja accepte la demande.
      if (reservationIdForPayment && isTerminalPaymentBusinessError(error)) {
        resetPaymentAttemptKey(reservationIdForPayment);
      }
      if (error instanceof ApiError) {
        console.error('[PaymentFlow] API error', {
          status: error.status,
          code: error.code,
          message: error.message,
        });
      } else {
        console.error('Erreur lors du traitement:', error);
      }
      scheduleReservationRefresh('payment_exception');
      toast.error('Erreur lors du traitement de votre paiement. Veuillez réessayer.');
    } finally {
      setIsSubmitting(false);
      setIsProcessingPayment(false);
      releasePaymentFlowLock();
    }
  };

  return {
    isSubmitting,
    isProcessingPayment,
    isRetrying,
    confirmRetryContext,
    confirmRetryMessage,
    handlePayment,
    handleRetryConfirmation,
    resetPaymentAttemptKey,
    resetFlowLock,
  };
}
