type CacheEntry = {
  expiresAt: number;
  value: unknown;
};

type CacheMiss = {
  hit: false;
};

type CacheHit<T> = {
  hit: true;
  value: T;
};

const requestCache = new Map<string, CacheEntry>();

export function readRequestCache<T>(endpointKey: string): CacheMiss | CacheHit<T> {
  const entry = requestCache.get(endpointKey);
  if (!entry) {
    return { hit: false };
  }

  if (entry.expiresAt <= Date.now()) {
    requestCache.delete(endpointKey);
    return { hit: false };
  }

  return {
    hit: true,
    value: entry.value as T,
  };
}

export function writeRequestCache<T>(
  endpointKey: string,
  value: T,
  ttlMs: number,
): void {
  if (ttlMs <= 0) {
    return;
  }

  requestCache.set(endpointKey, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

export function resetRequestCacheForTests(): void {
  requestCache.clear();
}
