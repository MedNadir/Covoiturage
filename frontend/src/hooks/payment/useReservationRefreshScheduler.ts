import { useCallback, useEffect, useRef } from 'react';
import type { ReservationWorkflowResponse } from '../../lib/api/reservations.api';

const REFRESH_DEBOUNCE_MS = 750;

type RefreshFn = (options?: {
  force?: boolean;
  silent?: boolean;
}) => Promise<ReservationWorkflowResponse | null>;

/**
 * Coalesce les multiples demandes de refresh workflow declenchees pendant
 * un paiement (createIntent, confirm, requires_action, retry, exception)
 * en un seul fetch debounced. Evite de saturer le throttler backend.
 */
export function useReservationRefreshScheduler(refresh: RefreshFn): {
  schedule: (reason: string) => void;
} {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshRef = useRef(refresh);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const schedule = useCallback((reason: string) => {
    console.debug('[PaymentFlow] schedule_refresh', { reason });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void refreshRef.current({ force: true, silent: true });
    }, REFRESH_DEBOUNCE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return { schedule };
}
