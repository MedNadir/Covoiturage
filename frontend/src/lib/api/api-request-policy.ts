import { buildApiEndpointScopeKey, stripQueryString } from './api-path';

export type ApiRequestPolicy = {
  inFlight: boolean;
  cacheTtlMs: number;
};

type PolicyRule = {
  method: string;
  matcher: RegExp;
  scopeKey: string;
  policy: ApiRequestPolicy;
};

const DEFAULT_POLICY: ApiRequestPolicy = {
  inFlight: true,
  cacheTtlMs: 0,
};

const RULES: PolicyRule[] = [
  {
    method: 'GET',
    matcher: /^\/users\/me$/,
    scopeKey: 'GET /users/me',
    policy: { inFlight: true, cacheTtlMs: 20_000 },
  },
  {
    method: 'GET',
    matcher: /^\/users\/me\/preferences$/,
    scopeKey: 'GET /users/me/preferences',
    policy: { inFlight: true, cacheTtlMs: 20_000 },
  },
  {
    method: 'GET',
    matcher: /^\/reservations\/trips\/[^/]+\/me$/,
    scopeKey: 'GET /reservations/trips/:tripId/me',
    policy: { inFlight: true, cacheTtlMs: 15_000 },
  },
  // Endpoints dashboard: dedup in-flight + cache court + backoff sur 429.
  // Evite l'effet StrictMode (double-mount dev) et les rafales lors d'un
  // changement rapide de driverMode.
  {
    method: 'GET',
    matcher: /^\/trips\/dashboard(\?.*)?$/,
    scopeKey: 'GET /trips/dashboard',
    policy: { inFlight: true, cacheTtlMs: 10_000 },
  },
  {
    method: 'GET',
    matcher: /^\/reservations\/me$/,
    scopeKey: 'GET /reservations/me',
    policy: { inFlight: true, cacheTtlMs: 10_000 },
  },
  {
    method: 'GET',
    matcher: /^\/reservations\/driver\/pending$/,
    scopeKey: 'GET /reservations/driver/pending',
    policy: { inFlight: true, cacheTtlMs: 10_000 },
  },
  {
    method: 'GET',
    matcher: /^\/trips\/me$/,
    scopeKey: 'GET /trips/me',
    policy: { inFlight: true, cacheTtlMs: 10_000 },
  },
  {
    method: 'GET',
    matcher: /^\/trips\/me\/history$/,
    scopeKey: 'GET /trips/me/history',
    policy: { inFlight: true, cacheTtlMs: 15_000 },
  },
  {
    method: 'PATCH',
    matcher: /^\/reservations\/[^/]+\/(accept|reject)$/,
    scopeKey: 'PATCH /reservations/:id/:action',
    policy: { inFlight: true, cacheTtlMs: 0 },
  },
];

export type ResolvedApiRequestPolicy = ApiRequestPolicy & {
  scopeKey: string;
};

export function resolveApiRequestPolicy(
  method: string,
  path: string,
): ResolvedApiRequestPolicy {
  const normalizedMethod = method.toUpperCase();
  const normalizedPath = stripQueryString(path);
  const match = RULES.find((rule) => {
    return rule.method === normalizedMethod && rule.matcher.test(normalizedPath);
  });

  return {
    ...(match?.policy ?? DEFAULT_POLICY),
    scopeKey:
      match?.scopeKey ?? buildApiEndpointScopeKey(normalizedMethod, normalizedPath),
  };
}
