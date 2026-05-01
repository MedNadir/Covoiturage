/**
 * API Client - Centralised request handler
 * Features:
 * - Automatic JWT refresh on 401
 * - CSRF protection
 * - JSON + FormData support
 * - Global error handling
 */

import { API_BASE_URL } from '../config';
import { ApiError, type RequestOptions } from './api-core-types';
import { clearBackoff, getBackoffRemainingMs, registerBackoff } from './api-backoff';
import { runWithInFlight } from './api-inflight';
import { buildApiEndpointScopeKey, buildApiRequestKey } from './api-path';
import { performRequest } from './api-request-executor';
import { readRequestCache, writeRequestCache } from './api-request-cache';
import { resolveApiRequestPolicy } from './api-request-policy';

let isRefreshing = false;
let refreshQueue: Array<{
  resolve: () => void;
  reject: (error: unknown) => void;
}> = [];
let authRefreshCallback: (() => Promise<void>) | null = null;

const DEV = import.meta.env.DEV;

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function getApiBaseUrl(): string {
  const rawBaseUrl = API_BASE_URL;
  if (typeof window === 'undefined' || !DEV) {
    return rawBaseUrl.replace(/\/$/, '');
  }

  try {
    const apiUrl = new URL(rawBaseUrl);
    const frontendHost = window.location.hostname;
    if (
      isLoopbackHost(frontendHost) &&
      isLoopbackHost(apiUrl.hostname) &&
      frontendHost !== apiUrl.hostname
    ) {
      apiUrl.hostname = frontendHost;
    }
    return apiUrl.toString().replace(/\/$/, '');
  } catch {
    return rawBaseUrl.replace(/\/$/, '');
  }
}

export function getApiOrigin(): string {
  try {
    return new URL(getApiBaseUrl()).origin;
  } catch {
    if (typeof window !== 'undefined') {
      return window.location.origin;
    }
    return 'http://localhost:3000';
  }
}

function generateIdempotencyKey(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  if (typeof randomUUID === 'function') {
    return randomUUID.call(globalThis.crypto);
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function createBackoffError(path: string, remainingMs: number): ApiError {
  const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1_000));
  return new ApiError(
    429,
    `Trop de requetes sur cet endpoint. Reessayez dans ${retryAfterSeconds}s.`,
    'endpoint_backoff',
    { path, retryAfterSeconds },
  );
}

function extractRetryAfterMs(error: ApiError): number | undefined {
  const retryAfterSeconds = error.details?.retryAfterSeconds;
  if (typeof retryAfterSeconds !== 'number' || !Number.isFinite(retryAfterSeconds)) {
    return undefined;
  }

  if (retryAfterSeconds <= 0) {
    return undefined;
  }

  return Math.floor(retryAfterSeconds * 1_000);
}

function normalizeRequestOptions(options: RequestOptions): RequestOptions {
  const requestOptions: RequestOptions = {
    ...options,
    headers: options.headers ? { ...options.headers } : undefined,
  };
  const explicitKey = options.idempotencyKey?.trim();

  if (explicitKey) {
    requestOptions.idempotencyKey = explicitKey;
  } else if (options.useIdempotencyKey) {
    requestOptions.idempotencyKey = generateIdempotencyKey();
  }

  if (DEV && requestOptions.idempotencyKey) {
    const method = requestOptions.method || 'GET';
    const source = explicitKey ? 'provided' : 'generated';
    console.debug(`[API Idempotency] ${method}`, {
      idempotencyKey: requestOptions.idempotencyKey,
      source,
    });
  }

  return requestOptions;
}

async function executeWithRefresh(
  path: string,
  requestOptions: RequestOptions,
): Promise<unknown> {
  const baseUrl = getApiBaseUrl();

  try {
    return await performRequest(baseUrl, path, requestOptions, DEV);
  } catch (error) {
    const shouldHandle401 =
      error instanceof ApiError &&
      error.status === 401 &&
      path !== '/auth/refresh' &&
      path !== '/auth/logout' &&
      authRefreshCallback;

    if (!shouldHandle401) {
      throw error;
    }

    if (isRefreshing) {
      return new Promise<void>((resolve, reject) => {
        refreshQueue.push({ resolve, reject });
      }).then(() => performRequest(baseUrl, path, requestOptions, DEV));
    }

    isRefreshing = true;
    try {
      await authRefreshCallback();
      refreshQueue.forEach(({ resolve }) => resolve());
      refreshQueue = [];
      return await performRequest(baseUrl, path, requestOptions, DEV);
    } catch (refreshError) {
      refreshQueue.forEach(({ reject }) => reject(refreshError));
      refreshQueue = [];
      throw refreshError;
    } finally {
      isRefreshing = false;
    }
  }
}

async function executeWithPolicy<T>(
  path: string,
  requestOptions: RequestOptions,
): Promise<T> {
  const method = requestOptions.method || 'GET';
  const policy = resolveApiRequestPolicy(method, path);
  const requestKey = buildApiRequestKey(method, path, requestOptions.body);
  const cacheKey = buildApiRequestKey(method, path);
  const endpointScopeKey =
    policy.scopeKey ||
    buildApiEndpointScopeKey(method, path);
  const canUseCache =
    method === 'GET' &&
    policy.cacheTtlMs > 0 &&
    requestOptions.bypassCache !== true;

  return runWithInFlight(requestKey, policy.inFlight, async () => {
    const remainingBackoff = getBackoffRemainingMs(endpointScopeKey);
    if (remainingBackoff > 0) {
      throw createBackoffError(path, remainingBackoff);
    }

    if (canUseCache) {
      const cacheEntry = readRequestCache<T>(cacheKey);
      if (cacheEntry.hit) {
        return cacheEntry.value;
      }
    }

    try {
      const data = (await executeWithRefresh(path, requestOptions)) as T;
      clearBackoff(endpointScopeKey);
      if (canUseCache) {
        writeRequestCache(cacheKey, data, policy.cacheTtlMs);
      }
      return data;
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        registerBackoff(endpointScopeKey, {
          retryAfterMs: extractRetryAfterMs(error),
        });
      }
      throw error;
    }
  });
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const requestOptions = normalizeRequestOptions(options);
  return executeWithPolicy<T>(path, requestOptions);
}

export function setAuthRefreshCallback(callback: (() => Promise<void>) | null): void {
  authRefreshCallback = callback;
}

export { ApiError };
export type { RequestOptions };
