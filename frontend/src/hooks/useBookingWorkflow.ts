import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { paymentApi, type ReservationPaymentRecoveryResponse } from '../lib/api/payment.api';
import {
  reservationsApi,
  type ReservationWorkflowResponse,
} from '../lib/api/reservations.api';
import { ApiError } from '../lib/api/client';
import { subscribe } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import {
  WORKFLOW_REFRESH_MIN_INTERVAL_MS,
  WORKFLOW_EXTERNAL_DEBOUNCE_MS,
  buildRateLimitMessage,
  getWorkflowSignature,
  resolveRateLimitCooldownMs,
} from './booking/reservationWorkflowSignature';
import { useStableCallback } from './useStableCallback';
import type { BookingReservationForPayment } from './useBookingUiState';

type UseBookingWorkflowInput = {
  rideId: string;
  rideReservationId?: string;
  onWorkflowUpdated?: (workflow: ReservationWorkflowResponse | null) => void;
};

export function useBookingWorkflow({
  rideId,
  rideReservationId,
  onWorkflowUpdated,
}: UseBookingWorkflowInput): {
  reservationWorkflow: ReservationWorkflowResponse | null;
  reservation: BookingReservationForPayment | null;
  recoveryClientSecret: string | null;
  recoveryPaymentId: string | null;
  isProcessingTimeout: boolean;
  rateLimitMessage: string | null;
  applyWorkflow: (workflow: ReservationWorkflowResponse | null) => void;
  refreshReservationWorkflow: (options?: {
    force?: boolean;
    silent?: boolean;
  }) => Promise<ReservationWorkflowResponse | null>;
  syncPaymentRecoveryForReservation: (
    reservationId: string,
    options?: { silent?: boolean },
  ) => Promise<ReservationPaymentRecoveryResponse | null>;
  setRecoveryClientSecret: Dispatch<SetStateAction<string | null>>;
} {
  const [reservationWorkflow, setReservationWorkflow] =
    useState<ReservationWorkflowResponse | null>(null);
  const [reservation, setReservation] = useState<BookingReservationForPayment | null>(null);
  const [recoveryClientSecret, setRecoveryClientSecret] = useState<string | null>(null);
  const [recoveryPaymentId, setRecoveryPaymentId] = useState<string | null>(null);
  const [isProcessingTimeout, setIsProcessingTimeout] = useState(false);
  const [rateLimitMessage, setRateLimitMessage] = useState<string | null>(null);
  const { isAuthenticated } = useAuth();

  const inFlightRef = useRef<Promise<ReservationWorkflowResponse | null> | null>(null);
  const lastRefreshAtRef = useRef(0);
  const blockedUntilRef = useRef(0);
  const lastSignatureRef = useRef('null');
  const externalDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stabilise onWorkflowUpdated via useRef : empeche un parent qui ne
  // memoize pas la prop de re-fire le useEffect a chaque render et de
  // spammer GET /reservations/trips/:tripId/me jusqu'au 429.
  const notifyWorkflowUpdated = useStableCallback(onWorkflowUpdated);

  const applyWorkflow = useCallback((workflow: ReservationWorkflowResponse | null) => {
    const nextSignature = getWorkflowSignature(workflow);
    if (lastSignatureRef.current === nextSignature) return;

    lastSignatureRef.current = nextSignature;
    setReservationWorkflow(workflow);
    setReservation(
      workflow?.reservation
        ? {
            id: workflow.reservation.id,
            status: workflow.reservation.status,
            paymentStatus: workflow.reservation.paymentStatus,
          }
        : null,
    );
    notifyWorkflowUpdated(workflow);
  }, [notifyWorkflowUpdated]);

  const syncPaymentRecoveryForReservation = useCallback(
    async (
      reservationId: string,
      options?: { silent?: boolean },
    ): Promise<ReservationPaymentRecoveryResponse | null> => {
      const silent = options?.silent ?? false;
      try {
        const payment = await paymentApi.getForReservation(reservationId);
        if (!payment) {
          setRecoveryPaymentId(null);
          setRecoveryClientSecret(null);
          return null;
        }
        setRecoveryPaymentId(payment.paymentId);
        setRecoveryClientSecret(payment.clientSecret ?? null);
        return payment;
      } catch (error) {
        if (!silent) {
          console.error('Erreur de recuperation paiement reservation:', error);
        }
        return null;
      }
    },
    [],
  );

  const refreshReservationWorkflow = useCallback(
    async (
      options?: { force?: boolean; silent?: boolean },
    ): Promise<ReservationWorkflowResponse | null> => {
      const forceRefresh = options?.force ?? false;
      const silent = options?.silent ?? false;

      if (!rideId || !isAuthenticated) return null;
      if (inFlightRef.current) return inFlightRef.current;

      const now = Date.now();
      if (blockedUntilRef.current > now) return null;
      // Throttle local TOUJOURS applique. force:true sert uniquement a
      // bypasser le cache HTTP cote client, pas a contourner cette garde.
      if (now - lastRefreshAtRef.current < WORKFLOW_REFRESH_MIN_INTERVAL_MS) {
        return null;
      }

      const request = (async () => {
        lastRefreshAtRef.current = Date.now();
        try {
          const workflow = await reservationsApi.getMyReservationForTrip(rideId, {
            bypassCache: forceRefresh,
          });
          blockedUntilRef.current = 0;
          setRateLimitMessage(null);
          applyWorkflow(workflow);
          return workflow;
        } catch (error) {
          if (error instanceof ApiError && error.status === 429) {
            const cooldown = resolveRateLimitCooldownMs(error);
            blockedUntilRef.current = Date.now() + cooldown;
            setRateLimitMessage(buildRateLimitMessage(cooldown));
            if (!silent) console.warn('Reservation rate limited, cooldown active.');
            return null;
          }
          if (!silent) console.error('Erreur de chargement reservation:', error);
          return null;
        } finally {
          inFlightRef.current = null;
        }
      })();

      inFlightRef.current = request;
      return request;
    },
    [applyWorkflow, isAuthenticated, rideId],
  );

  // Debounce des sources externes (notifs, visibility) en un seul fetch.
  const scheduleExternalRefresh = useCallback(
    (silent: boolean) => {
      if (externalDebounceRef.current) clearTimeout(externalDebounceRef.current);
      externalDebounceRef.current = setTimeout(() => {
        externalDebounceRef.current = null;
        void refreshReservationWorkflow({ force: true, silent });
      }, WORKFLOW_EXTERNAL_DEBOUNCE_MS);
    },
    [refreshReservationWorkflow],
  );

  // Reset AVANT le useEffect d'init : sinon le reset s'execute apres et
  // ecrase lastRefreshAt, defaisant la garde anti-spam.
  useEffect(() => {
    lastRefreshAtRef.current = 0;
    blockedUntilRef.current = 0;
    inFlightRef.current = null;
    setRateLimitMessage(null);
  }, [rideId]);

  useEffect(() => {
    if (!rideId || !isAuthenticated) return;
    void refreshReservationWorkflow({ force: true });
  }, [isAuthenticated, refreshReservationWorkflow, rideId]);

  useEffect(() => {
    const reservationId = reservation?.id ?? rideReservationId;
    if (!reservationId) {
      setRecoveryPaymentId(null);
      setRecoveryClientSecret(null);
      return;
    }
    void syncPaymentRecoveryForReservation(reservationId, { silent: true });
  }, [reservation?.id, rideReservationId, syncPaymentRecoveryForReservation]);

  useEffect(() => {
    setIsProcessingTimeout(false);
  }, [reservationWorkflow?.paymentStatus]);

  useEffect(() => {
    if (!isAuthenticated) return;
    return subscribe((notif) => {
      const t = notif.type;
      if (t !== 'batch' && t !== 'booking' && t !== 'payment' && t !== 'reservation.updated') {
        return;
      }
      scheduleExternalRefresh(true);
    });
  }, [isAuthenticated, scheduleExternalRefresh]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') scheduleExternalRefresh(true);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isAuthenticated, scheduleExternalRefresh]);

  useEffect(() => {
    return () => {
      if (externalDebounceRef.current) {
        clearTimeout(externalDebounceRef.current);
        externalDebounceRef.current = null;
      }
    };
  }, []);

  return {
    reservationWorkflow,
    reservation,
    recoveryClientSecret,
    recoveryPaymentId,
    isProcessingTimeout,
    rateLimitMessage,
    applyWorkflow,
    refreshReservationWorkflow,
    syncPaymentRecoveryForReservation,
    setRecoveryClientSecret,
  };
}
