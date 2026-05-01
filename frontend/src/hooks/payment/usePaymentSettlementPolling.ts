import { useCallback } from 'react';
import { ApiError } from '../../lib/api/client';
import type { ReservationWorkflowResponse } from '../../lib/api/reservations.api';

/**
 * Polling progressif post-confirmation Stripe. On lit jusqu'a 3 fois
 * (1s/2s/4s) au lieu d'un sleep fixe :
 * - stop des que displayState === 'paid'
 * - stop sur 429 (le backoff endpoint front prend le relais)
 * - reessaye au delai suivant sur autres erreurs
 */
const SETTLEMENT_POLL_DELAYS_MS = [1_000, 2_000, 4_000];

type RefreshFn = (options?: {
  force?: boolean;
  silent?: boolean;
}) => Promise<ReservationWorkflowResponse | null>;

export function usePaymentSettlementPolling(input: {
  refreshReservationWorkflow: RefreshFn;
  applyWorkflow: (workflow: ReservationWorkflowResponse) => void;
}): { awaitSettlement: () => Promise<boolean> } {
  const { refreshReservationWorkflow, applyWorkflow } = input;

  const awaitSettlement = useCallback(async (): Promise<boolean> => {
    for (const delayMs of SETTLEMENT_POLL_DELAYS_MS) {
      await new Promise<void>((resolve) => {
        globalThis.setTimeout(resolve, delayMs);
      });

      let workflow: ReservationWorkflowResponse | null = null;
      try {
        workflow = await refreshReservationWorkflow({
          force: true,
          silent: true,
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 429) {
          return false;
        }
      }

      if (workflow) {
        applyWorkflow(workflow);
        if (workflow.displayState === 'paid') return true;
      }
    }
    return false;
  }, [applyWorkflow, refreshReservationWorkflow]);

  return { awaitSettlement };
}
