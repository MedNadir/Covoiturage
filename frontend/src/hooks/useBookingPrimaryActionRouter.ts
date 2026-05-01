import { useCallback, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { reservationsApi, type ReservationWorkflowResponse } from '../lib/api/reservations.api';
import {
  routeCreatedWorkflow,
  routeExistingWorkflow,
  type BookingRouterHandlers,
} from '../components/booking/booking-router-actions';

function createFrontendIdempotencyKey(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  if (typeof randomUUID === 'function') {
    return randomUUID.call(globalThis.crypto);
  }
  return `booking-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

interface BookingRouterRide {
  id: string;
  reservationId?: string | null;
}

interface UseBookingPrimaryActionRouterOptions extends BookingRouterHandlers {
  ride: BookingRouterRide;
  seats: number;
  reservationWorkflow: ReservationWorkflowResponse | null;
  reservation: { id: string } | null;
  applyWorkflow: (workflow: ReservationWorkflowResponse) => void;
}

export function useBookingPrimaryActionRouter({
  ride,
  seats,
  reservationWorkflow,
  reservation,
  applyWorkflow,
  setPaymentMethod,
  setStep,
  refreshReservationWorkflow,
  syncPaymentRecoveryForReservation,
  onClose,
}: UseBookingPrimaryActionRouterOptions) {
  const [isCreatingReservation, setIsCreatingReservation] = useState(false);
  const createReservationInFlightRef = useRef(false);
  const reservationAttemptKeyRef = useRef<string | null>(null);

  const handlers = useMemo<BookingRouterHandlers>(
    () => ({
      setPaymentMethod,
      setStep,
      refreshReservationWorkflow,
      syncPaymentRecoveryForReservation,
      onClose,
    }),
    [
      onClose,
      refreshReservationWorkflow,
      setPaymentMethod,
      setStep,
      syncPaymentRecoveryForReservation,
    ],
  );

  const ensureReservationAttemptKey = useCallback((): string => {
    if (!reservationAttemptKeyRef.current) {
      reservationAttemptKeyRef.current = createFrontendIdempotencyKey();
    }
    return reservationAttemptKeyRef.current;
  }, []);

  const resetAttemptKey = useCallback(() => {
    reservationAttemptKeyRef.current = null;
  }, []);

  const handleContinueToPayment = useCallback(async () => {
    const latestWorkflow = await refreshReservationWorkflow({ force: true, silent: true });
    const effectiveWorkflow = latestWorkflow ?? reservationWorkflow;
    const effectiveReservationId =
      effectiveWorkflow?.reservation?.id ?? reservation?.id ?? ride.reservationId ?? null;

    const outcome = routeExistingWorkflow(effectiveWorkflow, effectiveReservationId, handlers);
    if (outcome === 'handled') return;

    if (createReservationInFlightRef.current) return;
    createReservationInFlightRef.current = true;
    setIsCreatingReservation(true);
    const reservationAttemptKey = ensureReservationAttemptKey();

    try {
      const workflow = await reservationsApi.createReservation(
        ride.id,
        { seats },
        { idempotencyKey: reservationAttemptKey },
      );
      applyWorkflow(workflow);
      routeCreatedWorkflow(workflow, handlers);
    } catch (error) {
      console.error('Erreur lors de la création de réservation:', error);
      toast.error(
        error instanceof Error
          ? error.message
          : 'Impossible de créer la réservation pour le paiement',
      );
    } finally {
      setIsCreatingReservation(false);
      createReservationInFlightRef.current = false;
      reservationAttemptKeyRef.current = null;
    }
  }, [
    applyWorkflow,
    ensureReservationAttemptKey,
    handlers,
    refreshReservationWorkflow,
    reservation,
    reservationWorkflow,
    ride.id,
    ride.reservationId,
    seats,
  ]);

  return {
    isCreatingReservation,
    handleContinueToPayment,
    resetAttemptKey,
  };
}
