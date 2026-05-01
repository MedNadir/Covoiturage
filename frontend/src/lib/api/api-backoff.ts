const BACKOFF_STEP_MS = 10_000;
const BACKOFF_MAX_MS = 60_000;

type BackoffState = {
  blockedUntil: number;
  consecutive429: number;
};

const endpointBackoffState = new Map<string, BackoffState>();

export function getBackoffRemainingMs(
  endpointKey: string,
  now = Date.now(),
): number {
  const state = endpointBackoffState.get(endpointKey);
  if (!state) {
    return 0;
  }

  if (state.blockedUntil <= now) {
    endpointBackoffState.delete(endpointKey);
    return 0;
  }

  return state.blockedUntil - now;
}

export function clearBackoff(endpointKey: string): void {
  endpointBackoffState.delete(endpointKey);
}

function resolveBackoffDurationMs(
  previousConsecutive429: number,
  retryAfterMs?: number,
): number {
  if (retryAfterMs && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    return Math.max(1_000, Math.floor(retryAfterMs));
  }

  const nextConsecutive429 = previousConsecutive429 + 1;
  return Math.min(nextConsecutive429 * BACKOFF_STEP_MS, BACKOFF_MAX_MS);
}

export function registerBackoff(
  endpointKey: string,
  options?: {
    retryAfterMs?: number;
  },
  now = Date.now(),
): number {
  const previousState = endpointBackoffState.get(endpointKey);
  const previousConsecutive429 = previousState?.consecutive429 ?? 0;
  const durationMs = resolveBackoffDurationMs(
    previousConsecutive429,
    options?.retryAfterMs,
  );
  const nextBlockedUntil = now + durationMs;

  endpointBackoffState.set(endpointKey, {
    blockedUntil: Math.max(previousState?.blockedUntil ?? 0, nextBlockedUntil),
    consecutive429: previousConsecutive429 + 1,
  });

  return durationMs;
}

export function resetApiBackoffStateForTests(): void {
  endpointBackoffState.clear();
}
