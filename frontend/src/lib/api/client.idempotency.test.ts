import { describe, expect, it, vi, afterEach } from 'vitest';
import { paymentApi } from './payment.api';

describe('api client idempotency header', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('attache automatiquement Idempotency-Key pour createIntent', async () => {
    const randomUUID = vi.fn().mockReturnValue('idem-test-uuid-123');
    vi.stubGlobal('crypto', { randomUUID });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        paymentId: 'pay_1',
        paymentIntentId: 'pi_1',
        clientSecret: 'cs_1',
        status: 'pending',
        amount: 1200,
        currency: 'cad',
      }),
      text: async () => '',
    });

    vi.stubGlobal('fetch', fetchMock);

    await paymentApi.createIntent({
      reservationId: '9f6a8c8d-5f4a-4f47-99d5-91f6c81e5f23',
      method: 'card',
    });

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = options.headers;
    const idempotencyHeader =
      headers instanceof Headers
        ? headers.get('Idempotency-Key') ?? headers.get('idempotency-key')
        : (headers as Record<string, string>)?.['Idempotency-Key'] ??
          (headers as Record<string, string>)?.['idempotency-key'];

    expect(idempotencyHeader).toBe('idem-test-uuid-123');
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });
});

