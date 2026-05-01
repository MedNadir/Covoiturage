import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';
import { reservationsApi } from '../lib/api/reservations.api';
import { useBookingWorkflow } from './useBookingWorkflow';

const authState = vi.hoisted(() => ({ isAuthenticated: true }));

vi.mock('../lib/api/reservations.api', () => ({
  reservationsApi: {
    getMyReservationForTrip: vi.fn(),
  },
}));

vi.mock('../lib/api/payment.api', () => ({
  paymentApi: {
    getForReservation: vi.fn(),
  },
}));

vi.mock('../contexts/NotificationContext', () => ({
  subscribe: vi.fn(() => () => {
    /* noop */
  }),
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => authState,
}));

describe('useBookingWorkflow anti-spam', () => {
  const getMyReservationForTripMock = vi.mocked(
    reservationsApi.getMyReservationForTrip,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    authState.isAuthenticated = true;
  });

  it('does not loop fetches after a 429 response', async () => {
    getMyReservationForTripMock.mockRejectedValue(
      new ApiError(429, 'Too many requests', 'endpoint_backoff', {
        retryAfterSeconds: 30,
      }),
    );

    const { result } = renderHook(() =>
      useBookingWorkflow({
        rideId: 'trip-429',
      }),
    );

    await waitFor(() => {
      expect(getMyReservationForTripMock).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
    });

    expect(getMyReservationForTripMock).toHaveBeenCalledTimes(1);
    expect(result.current.rateLimitMessage).toMatch(/Trop de requetes/);
  });

  it('skips reservation fetch when user is not authenticated', async () => {
    authState.isAuthenticated = false;
    getMyReservationForTripMock.mockResolvedValue(null as never);

    const { result } = renderHook(() =>
      useBookingWorkflow({
        rideId: 'trip-auth',
      }),
    );

    await act(async () => {
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
    });

    expect(getMyReservationForTripMock).not.toHaveBeenCalled();
  });

  it('does not refetch when parent re-renders with a new onWorkflowUpdated callback', async () => {
    getMyReservationForTripMock.mockResolvedValue(null as never);

    const { rerender } = renderHook(
      ({ cb }: { cb: () => void }) =>
        useBookingWorkflow({ rideId: 'trip-stable', onWorkflowUpdated: cb }),
      { initialProps: { cb: () => {} } },
    );

    await waitFor(() => {
      expect(getMyReservationForTripMock).toHaveBeenCalledTimes(1);
    });

    // Simule un re-render parent qui passe une NOUVELLE identite de callback
    // (cas typique sans useCallback). Avant le fix, ceci spammait l'API.
    for (let i = 0; i < 5; i += 1) {
      rerender({ cb: () => {} });
    }

    await Promise.resolve();
    expect(getMyReservationForTripMock).toHaveBeenCalledTimes(1);
  });

  it('respects WORKFLOW_REFRESH_MIN_INTERVAL_MS even when force is true', async () => {
    getMyReservationForTripMock.mockResolvedValue(null as never);

    const { result } = renderHook(() =>
      useBookingWorkflow({ rideId: 'trip-throttle' }),
    );

    await waitFor(() => {
      expect(getMyReservationForTripMock.mock.calls.length).toBeGreaterThanOrEqual(1);
    });

    const baseline = getMyReservationForTripMock.mock.calls.length;

    await act(async () => {
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
      await result.current.refreshReservationWorkflow({ force: true, silent: true });
    });

    // 5 force:true rapides ne doivent pas declencher 5 fetchs.
    expect(getMyReservationForTripMock.mock.calls.length).toBe(baseline);
  });
});
