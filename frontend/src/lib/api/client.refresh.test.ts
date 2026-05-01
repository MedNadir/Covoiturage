import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ApiError, apiRequest, setAuthRefreshCallback } from './client';
import { resetApiBackoffStateForTests } from './api-backoff';
import { resetRequestCacheForTests } from './api-request-cache';
import { resetInFlightRequestsForTests } from './api-inflight';

// Mock fetch
const mockFetch = vi.fn();
global.fetch = mockFetch as any;

function readHeaderFromFetchCall(callIndex: number, name: string): string | undefined {
  const call = mockFetch.mock.calls[callIndex];
  if (!call) return undefined;

  const options = call[1] as RequestInit | undefined;
  const headers = options?.headers;
  if (!headers) return undefined;

  if (headers instanceof Headers) {
    return headers.get(name) ?? headers.get(name.toLowerCase()) ?? undefined;
  }

  const rawHeaders = headers as Record<string, string>;
  return rawHeaders[name] ?? rawHeaders[name.toLowerCase()];
}

describe('API Client - Refresh Token System', () => {
  beforeEach(() => {
    mockFetch.mockClear();
    setAuthRefreshCallback(null);
    resetApiBackoffStateForTests();
    resetRequestCacheForTests();
    resetInFlightRequestsForTests();
  });

  afterEach(() => {
    mockFetch.mockClear();
  });

  describe('Normal request flow', () => {
    it('should succeed if no 401', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ data: 'success' }),
      });

      const result = await apiRequest('/trips/me', { method: 'GET' });
      expect(result).toEqual({ data: 'success' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should fail if non-401 error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Server error' }),
      });

      await expect(apiRequest('/trips/me')).rejects.toThrow(ApiError);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('401 handling without callback', () => {
    it('should throw 401 if no callback registered', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      await expect(apiRequest('/trips/me')).rejects.toThrow(ApiError);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('401 handling with callback', () => {
    it('should call refresh callback and retry on 401', async () => {
      const refreshCallback = vi.fn(async () => {
        // Simule le refresh
      });
      setAuthRefreshCallback(refreshCallback);

      // First request: 401
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      // Retry request: 200 OK
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ data: 'success' }),
      });

      const result = await apiRequest('/trips/me');

      expect(refreshCallback).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ data: 'success' });
      expect(mockFetch).toHaveBeenCalledTimes(2); // 401 + retry
    });

    it('should not retry /auth/refresh endpoint', async () => {
      const refreshCallback = vi.fn(async () => {
        // Simule le refresh
      });
      setAuthRefreshCallback(refreshCallback);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      await expect(apiRequest('/auth/refresh', { method: 'POST' })).rejects.toThrow(ApiError);

      expect(refreshCallback).not.toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should not retry /auth/logout endpoint', async () => {
      const refreshCallback = vi.fn(async () => {
        // Simule le refresh
      });
      setAuthRefreshCallback(refreshCallback);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      await expect(apiRequest('/auth/logout', { method: 'POST' })).rejects.toThrow(ApiError);

      expect(refreshCallback).not.toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should bubble refresh error if refresh callback throws', async () => {
      const refreshCallback = vi.fn(async () => {
        throw new Error('Refresh failed');
      });
      setAuthRefreshCallback(refreshCallback);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      await expect(apiRequest('/trips/me')).rejects.toThrow('Refresh failed');

      expect(refreshCallback).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledTimes(1); // No retry
    });
  });

  describe('Parallel 401 requests deduplication', () => {
    it('should deduplicate multiple 401 requests', async () => {
      const refreshCallback = vi.fn(async () => {
        // Simule le refresh
      });
      setAuthRefreshCallback(refreshCallback);

      // First request: 401
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      // Second request: 401
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      // Retry 1: 200 OK
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ data: 'success1' }),
      });

      // Retry 2: 200 OK
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ data: 'success2' }),
      });

      // Faire les deux requêtes en parallèle
      const [result1, result2] = await Promise.all([
        apiRequest('/trips/me'),
        apiRequest('/reservations'),
      ]);

      // Refresh callback appelé UNE SEULE FOIS
      expect(refreshCallback).toHaveBeenCalledTimes(1);
      expect(result1).toEqual({ data: 'success1' });
      expect(result2).toEqual({ data: 'success2' });
      expect(mockFetch).toHaveBeenCalledTimes(4); // 2x401 + 2xretry
    });
  });

  describe('Retry with different payload', () => {
    it('should retry with same payload', async () => {
      const refreshCallback = vi.fn(async () => {
        // Simule le refresh
      });
      setAuthRefreshCallback(refreshCallback);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Unauthorized' }),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ id: '123', message: 'created' }),
      });

      const payload = { seats: 2, tripId: 'trip-1' };
      const result = await apiRequest('/reservations', {
        method: 'POST',
        body: payload,
      });

      expect(result).toEqual({ id: '123', message: 'created' });
      expect(mockFetch).toHaveBeenCalledTimes(2);

      // Vérifier que le payload a été envoyé deux fois
      const call1 = mockFetch.mock.calls[0];
      const call2 = mockFetch.mock.calls[1];

      const body1 = JSON.parse(call1[1].body);
      const body2 = JSON.parse(call2[1].body);

      expect(body1).toEqual(payload);
      expect(body2).toEqual(payload);
    });
  });

  describe('CSRF token handling', () => {
    it('should attach CSRF token on POST requests', async () => {
      // Mock readCookie
      Object.defineProperty(document, 'cookie', {
        writable: true,
        value: 'csrf_token=test-csrf-token',
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ data: 'success' }),
      });

      await apiRequest('/trips', {
        method: 'POST',
        body: { name: 'Trip' },
      });

      expect(readHeaderFromFetchCall(0, 'X-CSRF-Token')).toBe('test-csrf-token');
    });
  });

  describe('Idempotency key handling', () => {
    it('should add Idempotency-Key if requested', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ data: 'success' }),
      });

      await apiRequest('/reservations', {
        method: 'POST',
        body: { seats: 2 },
        useIdempotencyKey: true,
      });

      expect(readHeaderFromFetchCall(0, 'Idempotency-Key')).toBeDefined();
    });

    it('should use provided idempotencyKey', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ data: 'success' }),
      });

      const customKey = 'my-idempotency-key';
      await apiRequest('/reservations', {
        method: 'POST',
        body: { seats: 2 },
        useIdempotencyKey: true,
        idempotencyKey: customKey,
      });

      expect(readHeaderFromFetchCall(0, 'Idempotency-Key')).toBe(customKey);
    });
  });

  describe('in-flight deduplication', () => {
    it('deduplicates two identical GET requests into one network call', async () => {
      let resolveFetch: ((value: unknown) => void) | null = null;
      const pendingFetch = new Promise((resolve) => {
        resolveFetch = resolve;
      });

      mockFetch.mockReturnValueOnce(pendingFetch);

      const firstRequest = apiRequest('/reservations/trips/trip-1/me');
      const secondRequest = apiRequest('/reservations/trips/trip-1/me');

      expect(mockFetch).toHaveBeenCalledTimes(1);

      resolveFetch?.({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ id: 'workflow-1' }),
      });

      await expect(Promise.all([firstRequest, secondRequest])).resolves.toEqual([
        { id: 'workflow-1' },
        { id: 'workflow-1' },
      ]);
    });
  });

  describe('rate-limit local cooldown', () => {
    it('blocks immediate re-call locally after a 429 response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({
          'content-type': 'application/json',
          'retry-after': '15',
        }),
        json: async () => ({ message: 'Too many requests' }),
      });

      await expect(
        apiRequest('/reservations/trips/trip-2/me'),
      ).rejects.toThrow(ApiError);

      await expect(
        apiRequest('/reservations/trips/trip-2/me'),
      ).rejects.toMatchObject({
        status: 429,
        code: 'endpoint_backoff',
        details: expect.objectContaining({
          retryAfterSeconds: 15,
        }),
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });
});

