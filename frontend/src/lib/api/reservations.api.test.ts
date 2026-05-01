import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('reservationsApi.getRemainingSeats', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.restoreAllMocks());

  it('appelle GET /reservations/:tripId/seats', async () => {
    const apiRequest = vi.fn().mockResolvedValue({ remainingSeats: 3 });
    vi.doMock('./client', () => ({ apiRequest }));

    const { reservationsApi } = await import('./reservations.api');
    const out = await reservationsApi.getRemainingSeats('trip-1');

    expect(apiRequest).toHaveBeenCalledWith('/reservations/trip-1/seats');
    expect(out).toEqual({ remainingSeats: 3 });
  });
});
