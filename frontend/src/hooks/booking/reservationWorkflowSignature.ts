import type { ReservationWorkflowResponse } from '../../lib/api/reservations.api';
import { ApiError } from '../../lib/api/client';

export const WORKFLOW_REFRESH_MIN_INTERVAL_MS = 5_000;
export const WORKFLOW_429_FALLBACK_MS = 10_000;
export const WORKFLOW_EXTERNAL_DEBOUNCE_MS = 750;

export function getWorkflowSignature(
  workflow: ReservationWorkflowResponse | null,
): string {
  if (!workflow) return 'null';
  const reservation = workflow.reservation;
  return [
    workflow.nextAction,
    workflow.reservationStatus,
    workflow.paymentStatus,
    workflow.canPay ? '1' : '0',
    workflow.canRetry ? '1' : '0',
    workflow.canCancel ? '1' : '0',
    workflow.errorCode ?? '',
    workflow.message,
    reservation?.id ?? '',
    reservation?.status ?? '',
    reservation?.paymentStatus ?? '',
  ].join('|');
}

export function resolveRateLimitCooldownMs(error: ApiError): number {
  const retryAfterSeconds = error.details?.retryAfterSeconds;
  if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds)) {
    return Math.max(1_000, Math.floor(retryAfterSeconds * 1_000));
  }
  return WORKFLOW_429_FALLBACK_MS;
}

export function buildRateLimitMessage(cooldownMs: number): string {
  const seconds = Math.max(1, Math.ceil(cooldownMs / 1_000));
  return `Trop de requetes, reessayez dans ${seconds}s.`;
}
