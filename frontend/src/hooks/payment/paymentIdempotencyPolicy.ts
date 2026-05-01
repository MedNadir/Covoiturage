import { ApiError } from '../../lib/api/client';

const IDEMPOTENCY_STORAGE_PREFIX = 'payment-idem:';

/**
 * Codes d'erreur metier qui terminent definitivement une tentative de
 * paiement. Sur ces codes uniquement, on peut renouveler la cle
 * d'idempotence Stripe.
 */
const TERMINAL_PAYMENT_ERROR_CODES = new Set<string>([
  'PAYMENT_FAILED',
  'RESERVATION_EXPIRED',
  'RESERVATION_NOT_PAYABLE',
  'INVALID_RESERVATION',
  'NO_SEATS_AVAILABLE',
  'TRIP_EXPIRED',
]);

export function createFrontendIdempotencyKey(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  if (typeof randomUUID === 'function') {
    return randomUUID.call(globalThis.crypto);
  }
  return `booking-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function getStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function readStoredIdempotencyKey(reservationId: string): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(`${IDEMPOTENCY_STORAGE_PREFIX}${reservationId}`);
  } catch {
    return null;
  }
}

export function writeStoredIdempotencyKey(reservationId: string, key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(`${IDEMPOTENCY_STORAGE_PREFIX}${reservationId}`, key);
  } catch {
    /* quota / private mode : best effort */
  }
}

export function clearStoredIdempotencyKey(reservationId: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(`${IDEMPOTENCY_STORAGE_PREFIX}${reservationId}`);
  } catch {
    /* noop */
  }
}

export function getApiErrorCode(error: unknown): string | null {
  if (error instanceof ApiError) return error.code ?? null;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' && code.trim() ? code : null;
  }
  return null;
}

export function isAlreadyConfirmedError(error: unknown): boolean {
  return getApiErrorCode(error) === 'PAYMENT_ALREADY_CONFIRMED';
}

/**
 * Never reset idempotency key on network/timeout/429/5xx errors to avoid
 * duplicate PaymentIntent or double charge: si Stripe a deja accepte la
 * requete et que c'est juste la reponse qui n'est pas revenue, recreer
 * une nouvelle cle ferait un second PaymentIntent.
 */
export function isTerminalPaymentBusinessError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 429 || error.status >= 500) return false;
  return TERMINAL_PAYMENT_ERROR_CODES.has(error.code ?? '');
}
