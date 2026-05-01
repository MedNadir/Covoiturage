import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('paymentApi.createIntent', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.restoreAllMocks());

  it('appelle POST /payments/intents avec idempotency activee', async () => {
    const apiRequest = vi.fn().mockResolvedValue({
      paymentId: 'p1',
      paymentIntentId: 'pi_1',
      clientSecret: 'cs_1',
      status: 'requires_action',
      amount: 1500,
      currency: 'cad',
    });
    vi.doMock('./client', () => ({ apiRequest }));

    const { paymentApi } = await import('./payment.api');
    const out = await paymentApi.createIntent({
      reservationId: 'r1',
      method: 'card',
    });

    expect(apiRequest).toHaveBeenCalledWith(
      '/payments/intents',
      expect.objectContaining({
        method: 'POST',
        body: { reservationId: 'r1', method: 'card' },
        useIdempotencyKey: true,
      }),
    );
    expect(out.paymentIntentId).toBe('pi_1');
  });
});
